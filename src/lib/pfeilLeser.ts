// M578: Leser für Aufgaben, Termine, Vorgänge und Personen — die Quell-Seite der Pfeil-Übernahme (lib/pfeilUebernahme.ts).
//
// Nachgeladen erst beim ersten passenden Pfeil (Notiz → Kanban, Mail → Kalender …). Alles auf dem Gerät, ohne Netz
// und ohne KI: Regeln plus die Datums-Erkennung, die PixiNotes für Fristen ohnehin hat (chrono-node, deutsch).
//
// Was wird eine AUFGABE (→ Kanban)?  Eine Zeile mit
//   · offenem Kästchen als Text („[ ] …", „☐ …") — ein abgehaktes („[x] …", „☑ …") wird NICHT übernommen: es ist
//     erledigt, im Kanban stünde es nur als Rauschen in „Erledigt" (so hält es auch das Aufgaben-Abo seit M169),
//   · Aufgaben-Marke am Anfang („TODO:", „To-do:", „Aufgabe:", „Offener Punkt:", „Action Item:"),
//   · Person („@Anna") oder
//   · Frist („bis Freitag", „spätestens 3.12.", „Frist: 24.07.").
//   Text = die Zeile ohne Marke, Person und Frist-Wendung; Frist und Person kommen in eigene Felder.
//   Checklisten- und Listen-Punkte einer Notiz (bzw. die Checkliste der neuesten Sitzung eines Protokolls) liest
//   dieser Leser NICHT: Die holt das Aufgaben-Abo der Verbindung (M169/M182) sofort und hält sie danach im Abgleich
//   (erledigt ↔ offen). Hier landen nur die Zeilen, die das Abo nie sieht.
//
// Was wird ein TERMIN (→ Kalender, Wochenplan)?  Eine Zeile mit bestimmtem Tag („am 14.12.", „Montag", „12.01.2027")
//   — außer der Tag steht hinter einer Frist-Wendung („bis Freitag" ist eine Aufgabe, kein Termin). Dazu Uhrzeit
//   („10 Uhr", „10:30", „10–11 Uhr"), Dauer („90 Minuten", „2 Std.") und Ort („Ort: …", „in Raum 3.12"). Vergangene
//   Tage werden nicht übernommen. Eine .ics-Einladung im Anhang einer Mail ist eindeutig — sie geht ohne Vorschau.
import type { AppNode, EmailData, GanttData, KanbanData, KontaktData, ParsedAttachment } from '../types';
import { doneCol } from '../types';
import { detectDates, fristenLaden, kurzdaten, nurWortKeinTag } from './dates';
import { ankerFuer, type FristAnker } from './fristAnker';
import { inlineText } from './serialize';
import { isoLocal, sitzungsAnker } from './tasks';
import { sprache, zahlWort } from './sprache';
import type { PfeilKandidat } from './pfeilUebernahme';

/** Eine Textzeile der Quelle — mit dem Tag, an dem sie geschrieben wurde (für „bis Freitag") */
export interface Zeile { text: string; anker?: Date }

export interface AufgabeFelder { art: 'aufgabe'; text: string; due?: string; who?: string; prio?: 1 | 2 | 3 }
export interface TerminFelder {
  art: 'termin';
  /** ISO-Tag; bei `nurWochentag` der nächste solche Tag */
  iso: string;
  zeit?: string;
  ende?: string;
  endIso?: string;
  ort?: string;
  titel: string;
  /** „Montag 10 Uhr" ohne Datum — im Wochenplan passt das in jede Woche */
  nurWochentag?: boolean;
}
export interface VorgangFelder { art: 'vorgang'; name: string; start: string; end: string; who?: string }
export interface PersonFelder { art: 'person'; person: string; itemId: string }
export type ListenFelder = AufgabeFelder | TerminFelder | VorgangFelder | PersonFelder;

/** Zusätzlich gemeldete Zahlen eines Lesevorgangs (für Hinweise in der Vorschau) */
export interface LeseInfo { erledigt: number; vergangen: number }

/* ───────────── Hilfen ───────────── */

/** Vergleichs-Form eines Texts (Doppel-Schutz): klein, ohne Satzzeichen, Leerraum zusammengefasst */
export const normText = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const heuteIso = (): string => isoLocal(new Date());

/** „Fr 14.12." (englische Oberfläche: „Fri 14/12") */
export function tagKurz(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(sprache() === 'en' ? 'en-GB' : 'de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
}
const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Wendungen, hinter denen ein Datum eine Frist ist (keine Verabredung) */
const FRIST_DAVOR = /(?:\bbis(?:\s+spätestens)?|\bspätestens|\bfrist\s*:?|\bfällig(?:\s+am)?|\bdeadline\s*:?|\babgabe\s*:?|\bdue|\bby|\buntil)\s*(?:zum|zur|am|den|on)?\s*$/i;
const FRIST_WORT = '(?:bis(?:\\s+spätestens)?|spätestens|frist:?|fällig(?:\\s+am)?|deadline:?|abgabe:?|due|by|until|am|zum|ab|on)';

/* ───────────── Zeilen der Quellen ───────────── */

interface Block { id?: string; type?: string; props?: Record<string, unknown>; content?: unknown; children?: Block[] }

/** Textzeilen aus Notiz-Blöcken bestimmter Typen (rekursiv); jede mit ihrem Schreib-Tag (M390) */
function blockZeilen(blocks: unknown, typen: Set<string>, anker?: FristAnker, ref?: (t: string) => Date | undefined): Zeile[] {
  const aus: Zeile[] = [];
  const lauf = (bs: Block[] | undefined) => {
    for (const b of bs ?? []) {
      if (!b || typeof b !== 'object') continue;
      if (b.type && typen.has(b.type)) {
        const text = inlineText(b.content);
        const a = ankerFuer(anker, b.id, text) ?? ref?.(text);
        for (const t of text.split('\n')) if (t.trim()) aus.push({ text: t, anker: a });
      }
      lauf(Array.isArray(b.children) ? b.children : undefined);
    }
  };
  lauf(Array.isArray(blocks) ? (blocks as Block[]) : undefined);
  return aus;
}

/** Fließtext, Überschriften, Zitate — für Aufgaben (Listen und Checklisten holt das Abo, M169/M182) */
const TEXT_TYPEN = new Set(['paragraph', 'heading', 'quote']);
/** Für Termine wie im Kalender (M272): auch Aufzählungen, nie Checklisten (die laufen als Aufgaben mit Frist) */
const TERMIN_TYPEN = new Set(['paragraph', 'heading', 'quote', 'bulletListItem', 'numberedListItem']);

/** Die neueste Sitzung eines Protokolls (sie liefert auch dem Aufgaben-Abo, M186) */
function neuesteSitzung(q: AppNode): { id: string; date: string; blocks?: unknown[]; decisions?: Array<{ text?: unknown }> } | undefined {
  const es = (q.data as { entries?: unknown }).entries;
  if (!Array.isArray(es)) return undefined;
  return [...es].filter((e) => e && typeof e === 'object' && typeof (e as { date?: unknown }).date === 'string')
    .sort((a, b) => String((b as { date: string }).date).localeCompare(String((a as { date: string }).date)))[0] as never;
}

/** Datum einer Mail als Schreib-Tag */
function mailTag(d: EmailData): Date | undefined {
  if (typeof d.date !== 'string' || !d.date) return undefined;
  const t = new Date(d.date);
  return Number.isNaN(t.getTime()) ? undefined : t;
}

/** Zeilen einer Quelle (Notiz, Mail, Protokoll, Datei) — `fuer` wählt die Blocktypen der Notiz */
export async function quellZeilen(q: AppNode, fuer: 'aufgabe' | 'termin'): Promise<Zeile[] | null> {
  const typen = fuer === 'aufgabe' ? TEXT_TYPEN : TERMIN_TYPEN;
  if (q.type === 'note') {
    const d = q.data as { blocks?: unknown; fristAnker?: FristAnker };
    return blockZeilen(d.blocks, typen, d.fristAnker);
  }
  if (q.type === 'email') {
    const d = q.data as unknown as EmailData;
    const { ohneZitat } = await import('./kontaktAusMail');
    const tag = mailTag(d);
    const zeilen: Zeile[] = [];
    if (typeof d.subject === 'string' && d.subject.trim()) zeilen.push({ text: d.subject.replace(/^(?:(?:re|aw|wg|fw|fwd)\s*:\s*)+/i, ''), anker: tag });
    for (const t of ohneZitat(typeof d.text === 'string' ? d.text : '')) if (t.trim()) zeilen.push({ text: t, anker: tag });
    return zeilen;
  }
  if (q.type === 'minutes') {
    const s = neuesteSitzung(q);
    if (!s) return [];
    const ref = (t: string) => sitzungsAnker(t, s.date);
    const zeilen = blockZeilen(s.blocks, typen, undefined, ref);
    for (const b of Array.isArray(s.decisions) ? s.decisions : []) {
      if (b && typeof b.text === 'string' && b.text.trim()) zeilen.push({ text: b.text, anker: ref(b.text) });
    }
    return zeilen;
  }
  if (q.type === 'file') {
    const { dateiTextVonKarte } = await import('./dateiText');
    const text = await dateiTextVonKarte(q);
    if (!text || /^Der Inhalt dieser Datei liegt nicht/.test(text)) return null;
    return text.split('\n').filter((t) => t.trim()).slice(0, 2000).map((t) => ({ text: t }));
  }
  return [];
}

/* ───────────── Aufgaben ───────────── */

const ERLEDIGT = /^(?:\[[xX✓✔]\]|☑|✅|✔|✓)\s*/;
const OFFEN = /^(?:\[\s?\]|☐|□)\s*/;
const MARKE = /^(?:todo|to-?do|to do|aufgabe|offener punkt|offen|action item|action|nächster schritt|next step|task)\s*[:\-–]\s*/i;
const PERSON = /(?:^|\s)@([\p{L}][\p{L}\p{N}._-]*)/u;

/** „@anna.berg" → „Anna Berg" */
const personName = (roh: string): string => roh.replace(/[._]+$/, '').split(/[._]+/).filter(Boolean)
  .map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ');

/** Eine Zeile als Aufgabe lesen — oder null (keine Aufgabe), 'erledigt' (abgehaktes Kästchen) */
export function aufgabeAusZeile(z: Zeile, now: Date = new Date()): AufgabeFelder | 'erledigt' | null {
  let t = z.text.replace(/\s+/g, ' ').trim().replace(/^(?:[-*•·▪◦–]|\d{1,2}[.)])\s+/, '');
  if (ERLEDIGT.test(t)) return 'erledigt';
  let marke = false;
  const k = OFFEN.exec(t);
  if (k) { marke = true; t = t.slice(k[0].length); }
  const m = MARKE.exec(t);
  if (m) { marke = true; t = t.slice(m[0].length); }
  t = t.trim();
  if (t.length < 3 || t.length > 220) return null;
  const person = PERSON.exec(t);
  const datum = detectDates(t, now, z.anker)[0];
  let frist = false;
  if (datum) {
    const i = t.indexOf(datum.label);
    frist = i >= 0 && FRIST_DAVOR.test(t.slice(0, i));
  }
  if (!marke && !person && !frist) return null;
  if (!marke && /\?\s*$/.test(t)) return null;   // eine Frage ist keine Aufgabe
  let text = t;
  let who: string | undefined;
  if (person) { who = personName(person[1]); text = text.replace(person[0], ' '); }
  let prio: 1 | 2 | 3 | undefined;
  const bang = /(?:^|\s)(!{1,3})(?=\s|$)/.exec(text);
  if (bang) { prio = (4 - bang[1].length) as 1 | 2 | 3; text = text.replace(bang[0], ' '); }
  let due: string | undefined;
  if (datum) {
    due = isoLocal(datum.date);
    text = text.replace(new RegExp(`(?:\\b${FRIST_WORT}\\s+(?:zum\\s+|zur\\s+|am\\s+|den\\s+)?)?${escRe(datum.label)}`, 'i'), ' ');
  }
  text = text.replace(/\s{2,}/g, ' ').replace(/^[\s:,;–-]+|[\s:,;.–-]+$/g, '').trim();
  if (text.length < 3) return null;
  return { art: 'aufgabe', text: text.charAt(0).toUpperCase() + text.slice(1), ...(due ? { due } : {}), ...(who ? { who } : {}), ...(prio ? { prio } : {}) };
}

const aufgabeUnter = (f: AufgabeFelder): string | undefined => [f.due ? `bis ${tagKurz(f.due)}` : '', f.who ?? ''].filter(Boolean).join(' · ') || undefined;

/** Aufgaben aus den Zeilen einer Quelle (Doppel innerhalb der Quelle fallen weg) */
export async function aufgabenAus(q: AppNode, info: LeseInfo): Promise<PfeilKandidat[] | null> {
  if (q.type === 'bubbles') return ideenAus(q);
  const zeilen = await quellZeilen(q, 'aufgabe');
  if (!zeilen) return null;
  await fristenLaden().catch(() => {});
  const aus: PfeilKandidat[] = [];
  const gesehen = new Set<string>();
  for (const z of zeilen) {
    const f = aufgabeAusZeile(z);
    if (f === 'erledigt') { info.erledigt += 1; continue; }
    if (!f) continue;
    const n = normText(f.text);
    if (gesehen.has(n)) continue;
    gesehen.add(n);
    aus.push({ label: f.text, unter: aufgabeUnter(f), schluessel: `${q.id}|a|${n.slice(0, 80)}`, felder: f });
    if (aus.length >= 40) break;
  }
  return aus;
}

/** Ideen-Sammlung → Aufgaben: nach Stimmen geordnet; wurde abgestimmt, nur Ideen mit Stimmen */
function ideenAus(q: AppNode): PfeilKandidat[] {
  const d = q.data as { ideen?: Record<string, { text?: unknown; weg?: boolean }>; stimmen?: Record<string, { n?: unknown }> };
  const punkte = new Map<string, number>();
  for (const [k, s] of Object.entries(d.stimmen ?? {})) {
    const idee = k.split('|')[0];
    const n = typeof s?.n === 'number' && Number.isFinite(s.n) ? s.n : 0;
    if (n > 0) punkte.set(idee, (punkte.get(idee) ?? 0) + n);
  }
  const abgestimmt = punkte.size > 0;
  return Object.entries(d.ideen ?? {})
    .filter(([id, i]) => i && !i.weg && typeof i.text === 'string' && i.text.trim() && (!abgestimmt || punkte.has(id)))
    .sort((a, b) => (punkte.get(b[0]) ?? 0) - (punkte.get(a[0]) ?? 0))
    .slice(0, 40)
    .map(([id, i]) => {
      const text = String(i.text).replace(/\s+/g, ' ').trim().slice(0, 200);
      const p = punkte.get(id) ?? 0;
      return { label: text, unter: p ? zahlWort(p, 'Stimme', 'Stimmen') : undefined, schluessel: `${q.id}|i|${id}`, felder: { art: 'aufgabe', text } satisfies AufgabeFelder };
    });
}

/**
 * Was die Verbindung zum Kanban von selbst bringt (M169/M182): offene Checklisten- und Listen-Punkte einer Notiz,
 * die offenen Checklisten-Punkte der neuesten Protokoll-Sitzung — soweit sie noch nicht im Kanban stehen.
 */
export function vomAboNoch(q: AppNode, ziel: AppNode): number {
  const k = ziel.data as KanbanData;
  if ((k.collectExcludeNodes ?? []).includes(q.id)) return 0;
  let n = 0;
  const lauf = (bs: Block[] | undefined, liste: boolean) => {
    for (const b of bs ?? []) {
      if (!b || typeof b !== 'object') continue;
      const offen = b.type === 'checkListItem' ? !b.props?.checked : liste && (b.type === 'bulletListItem' || b.type === 'numberedListItem');
      if (offen && inlineText(b.content).trim()) n += 1;
      lauf(Array.isArray(b.children) ? b.children : undefined, liste);
    }
  };
  if (q.type === 'note') lauf((q.data as { blocks?: Block[] }).blocks, true);
  else if (q.type === 'minutes') lauf(neuesteSitzung(q)?.blocks as Block[] | undefined, false);
  else return 0;
  const schon = [...(Array.isArray(k.items) ? k.items : []), ...(Array.isArray(k.archiv) ? k.archiv : [])].filter((it) => it?.link?.nodeId === q.id && it.link.itemId).length;
  return Math.max(0, n - schon);
}

/* ───────────── Termine ───────────── */

const ZEIT_SPANNE = /(?:\bvon\s+)?\b(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\s*)?(?:-|–|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*uhr\b/i;
const ZEIT_SPANNE_DOPPELPUNKT = /\b(\d{1,2}):(\d{2})\s*(?:-|–|bis)\s*(\d{1,2}):(\d{2})\b/;
const ZEIT_EINZEL = /(?:\bum\s+|\bab\s+)?\b(\d{1,2})(?:[:.](\d{2}))?\s*uhr\b|(?:\bum\s+|\bab\s+)?\b(\d{1,2}):(\d{2})\b/i;
const DAUER = /\(?\b(\d+(?:[.,]\d+)?)\s*(std\.?|stunden?|h|min\.?|minuten)\b\)?/i;
const ORT = /\b(?:ort|raum|treffpunkt|location)\s*:\s*([^,;|]+)/i;
const RAUM = /\b(?:in|im)\s+((?:raum|saal|zimmer|besprechungsraum|sitzungssaal|sitzungszimmer|konferenzraum)\s+[\p{L}\p{N}.\-/]+)/iu;

const hhmm = (h: number, m: number): string => `${String(Math.min(23, h)).padStart(2, '0')}:${String(Math.min(59, m)).padStart(2, '0')}`;
const minuten = (z: string): number => Number(z.slice(0, 2)) * 60 + Number(z.slice(3, 5));

/** Ein Termin aus einer Zeile — oder null; 'vergangen' (Tag schon vorbei) */
export function terminAusZeile(z: Zeile, chrono: { parse: (t: string, r: Date, o: { forwardDate: boolean }) => Array<{ index: number; text: string; start: { isCertain: (k: string) => boolean; get: (k: string) => number | null; date: () => Date }; end?: { isCertain: (k: string) => boolean; get: (k: string) => number | null; date: () => Date } | null }> }, now: Date = new Date()): TerminFelder | 'vergangen' | null {
  const t = z.text.replace(/\s+/g, ' ').trim().replace(/^(?:[-*•·▪◦–]|\d{1,2}[.)])\s+/, '').replace(OFFEN, '');
  if (t.length < 5 || t.length > 240 || ERLEDIGT.test(t)) return null;
  const ref = z.anker ?? now;
  type Fund = { index: number; label: string; date: Date; zeit?: string; ende?: string; endIso?: string; nurWochentag: boolean };
  const funde: Fund[] = [];
  let ergebnisse: ReturnType<typeof chrono.parse> = [];
  try { ergebnisse = chrono.parse(t, ref, { forwardDate: true }); } catch { ergebnisse = []; }
  for (const r of ergebnisse) {
    if (!r.start.isCertain('day') && !r.start.isCertain('weekday')) continue;
    if (nurWortKeinTag(t, r)) continue;
    const zeit = r.start.isCertain('hour') ? hhmm(r.start.get('hour') ?? 0, r.start.get('minute') ?? 0) : undefined;
    let ende: string | undefined; let endIso: string | undefined;
    if (r.end) {
      if (r.end.isCertain('hour')) ende = hhmm(r.end.get('hour') ?? 0, r.end.get('minute') ?? 0);
      if (r.end.isCertain('day')) { const e = isoLocal(r.end.date()); if (e !== isoLocal(r.start.date())) endIso = e; }
    }
    funde.push({ index: r.index, label: r.text, date: r.start.date(), zeit, ende, endIso, nurWochentag: !r.start.isCertain('day') && r.start.isCertain('weekday') });
  }
  for (const k of kurzdaten(t, ref)) {
    if (funde.some((f) => f.index <= k.index && k.index < f.index + f.label.length)) continue;
    funde.push({ index: k.index, label: k.text, date: k.date, zeit: k.mitZeit ? hhmm(k.date.getHours(), k.date.getMinutes()) : undefined, nurWochentag: false });
  }
  funde.sort((a, b) => a.index - b.index);
  const f = funde[0];
  if (!f) return null;
  // „bis Freitag" ist eine Frist (Aufgabe), keine Verabredung
  if (FRIST_DAVOR.test(t.slice(0, f.index))) return null;
  const iso = isoLocal(f.date);
  if (!f.nurWochentag && iso < isoLocal(now)) return 'vergangen';
  let rest = t.slice(0, f.index) + ' ' + t.slice(f.index + f.label.length);
  let { zeit, ende } = f;
  const sp = ZEIT_SPANNE.exec(rest) ?? ZEIT_SPANNE_DOPPELPUNKT.exec(rest);
  if (sp) {
    if (!zeit) zeit = hhmm(Number(sp[1]), Number(sp[2] ?? 0));
    if (!ende) ende = hhmm(Number(sp[3]), Number(sp[4] ?? 0));
    rest = rest.replace(sp[0], ' ');
  } else {
    const e = ZEIT_EINZEL.exec(rest);
    if (e) {
      if (!zeit) zeit = hhmm(Number(e[1] ?? e[3]), Number(e[2] ?? e[4] ?? 0));
      rest = rest.replace(e[0], ' ');
    }
  }
  const dauer = DAUER.exec(rest);
  if (dauer) {
    const wert = Number(dauer[1].replace(',', '.'));
    const min = /^m/i.test(dauer[2]) ? wert : wert * 60;
    if (zeit && !ende && min > 0 && min <= 24 * 60) {
      const bis = Math.min(23 * 60 + 59, minuten(zeit) + Math.round(min));
      ende = hhmm(Math.floor(bis / 60), bis % 60);
    }
    rest = rest.replace(dauer[0], ' ');
  }
  if (ende && zeit && minuten(ende) <= minuten(zeit)) ende = undefined;
  let ort: string | undefined;
  const o = ORT.exec(rest) ?? RAUM.exec(rest);
  if (o) { ort = o[1].trim().replace(/[.)]+$/, '').slice(0, 60); rest = rest.replace(o[0], ' '); }
  let titel = rest.replace(/\s{2,}/g, ' ')
    .replace(/^[\s:,;–-]+|[\s:,;(–-]+$/g, '')
    .replace(/\b(?:am|um|ab|vom|von|den|im|in|zum|zur)\s*$/i, '')
    .replace(/^(?:am|um|ab|vom|von|den)\b\s*/i, '')
    .replace(/[\s:,;(–-]+$/g, '')
    .trim();
  if (titel.length < 3) titel = t.slice(0, 80);
  if (titel.length > 80) titel = `${titel.slice(0, 79)}…`;
  return {
    art: 'termin', iso, titel: titel.charAt(0).toUpperCase() + titel.slice(1),
    ...(zeit ? { zeit } : {}), ...(ende ? { ende } : {}), ...(f.endIso ? { endIso: f.endIso } : {}), ...(ort ? { ort } : {}),
    ...(f.nurWochentag ? { nurWochentag: true } : {}),
  };
}

export function terminUnter(f: TerminFelder): string {
  const tag = f.nurWochentag ? WOCHENTAGE[new Date(`${f.iso}T12:00:00`).getDay()] : tagKurz(f.iso);
  const zeit = f.zeit ? `${f.zeit}${f.ende ? `–${f.ende}` : ''}` : 'ganztägig';
  return [f.endIso ? `${tag} – ${tagKurz(f.endIso)}` : tag, zeit, f.ort ?? ''].filter(Boolean).join(' · ');
}

const terminSchluessel = (qId: string, f: TerminFelder): string =>
  `${qId}|t|${f.nurWochentag ? `wt${new Date(`${f.iso}T12:00:00`).getDay()}` : f.iso}|${f.zeit ?? ''}|${normText(f.titel).slice(0, 40)}`;

/** .ics-Anhänge einer Mail — eindeutige Termine */
async function icsTermine(q: AppNode): Promise<PfeilKandidat[]> {
  const anh = (q.data as { attachments?: unknown }).attachments;
  if (!Array.isArray(anh)) return [];
  const aus: PfeilKandidat[] = [];
  for (const a of anh as ParsedAttachment[]) {
    if (!a || typeof a.dataUrl !== 'string' || !(/\.ics$/i.test(String(a.name ?? '')) || /text\/calendar/i.test(String(a.mime ?? '')))) continue;
    const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(a.dataUrl);
    if (!m) continue;
    let text = '';
    try {
      text = m[1] ? new TextDecoder().decode(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))) : decodeURIComponent(m[2]);
    } catch { continue; }
    const { parseIcs } = await import('./ics');
    for (const e of parseIcs(text).slice(0, 10)) {
      if (!e.title || !/^\d{4}-\d{2}-\d{2}$/.test(e.start)) continue;
      const f: TerminFelder = {
        art: 'termin', iso: e.start, titel: e.title.slice(0, 80),
        ...(e.startTime ? { zeit: e.startTime } : {}), ...(e.endTime ? { ende: e.endTime } : {}),
        ...(e.end && e.end !== e.start ? { endIso: e.end } : {}), ...(e.place ? { ort: e.place.slice(0, 60) } : {}),
      };
      aus.push({ label: f.titel, unter: `${terminUnter(f)} · Einladung`, schluessel: `${q.id}|ics|${e.uid ?? `${e.start}|${normText(e.title)}`}`, eindeutig: true, felder: f });
    }
  }
  return aus;
}

/** Termine aus einer Quelle (Notiz, Mail samt .ics-Anhang, Protokoll) */
export async function termineAus(q: AppNode, info: LeseInfo): Promise<PfeilKandidat[] | null> {
  const aus: PfeilKandidat[] = q.type === 'email' ? await icsTermine(q) : [];
  const zeilen = await quellZeilen(q, 'termin');
  if (!zeilen) return aus.length ? aus : null;
  await fristenLaden().catch(() => {});
  const { chronoDe } = await import('./chronoKern');
  const gesehen = new Set(aus.map((k) => k.schluessel));
  for (const z of zeilen) {
    const f = terminAusZeile(z, chronoDe as never);
    if (f === 'vergangen') { info.vergangen += 1; continue; }
    if (!f) continue;
    const s = terminSchluessel(q.id, f);
    // Derselbe Termin aus dem Anhang und aus dem Text: einmal (der Anhang ist genauer)
    if (gesehen.has(s) || aus.some((k) => (k.felder as TerminFelder).iso === f.iso && normText((k.felder as TerminFelder).titel) === normText(f.titel))) continue;
    gesehen.add(s);
    aus.push({ label: f.titel, unter: terminUnter(f), schluessel: s, felder: f });
    if (aus.length >= 30) break;
  }
  return aus;
}

/* ───────────── Kanban → Zeitplan ───────────── */

/** Offene Tickets mit Frist als Vorgänge: Start heute (eine schon verstrichene Frist: Meilenstein am Fristtag) */
export function vorgaengeAus(q: AppNode, ziel: AppNode): PfeilKandidat[] {
  const k = q.data as KanbanData;
  if (!Array.isArray(k.items)) return [];
  const fertig = doneCol(k);
  const heute = heuteIso();
  return k.items
    .filter((it) => it && typeof it.text === 'string' && it.text.trim() && typeof it.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(it.due)
      && it.col < fertig && it.link?.nodeId !== ziel.id)   // Echo-Schutz: was das Kanban aus diesem Zeitplan hat
    .slice(0, 60)
    .map((it) => {
      const due = it.due as string;
      const f: VorgangFelder = { art: 'vorgang', name: it.text.trim().slice(0, 120), start: due < heute ? due : heute, end: due, ...(it.who?.trim() ? { who: it.who.trim() } : {}) };
      return { label: f.name, unter: [`bis ${tagKurz(due)}`, f.who ?? ''].filter(Boolean).join(' · '), schluessel: `${q.id}|${it.id}`, felder: f };
    });
}

/* ───────────── Kontakt → Kanban / Zeitplan ───────────── */

/** Der Name des Kontakts als Person — angeboten für offene Tickets bzw. Vorgänge ohne Person (nichts überschreiben) */
export function personAus(q: AppNode, ziel: AppNode): PfeilKandidat[] {
  const name = typeof (q.data as Partial<KontaktData>).name === 'string' ? (q.data as KontaktData).name.replace(/\s+/g, ' ').trim() : '';
  if (!name) return [];
  if (ziel.type === 'kanban') {
    const k = ziel.data as KanbanData;
    const fertig = doneCol(k);
    return (Array.isArray(k.items) ? k.items : []).filter((it) => it && it.col < fertig && !it.who?.trim() && typeof it.text === 'string')
      .slice(0, 60)
      .map((it) => ({ label: it.text, unter: it.due ? `bis ${tagKurz(it.due)}` : undefined, schluessel: `${q.id}|p|${it.id}`, vorgewaehlt: false, felder: { art: 'person', person: name, itemId: it.id } satisfies PersonFelder }));
  }
  if (ziel.type === 'gantt') {
    const g = ziel.data as GanttData;
    return (Array.isArray(g.rows) ? g.rows : []).filter((r) => r && !r.who?.trim() && (r.progress ?? 0) < 100 && typeof r.name === 'string' && r.name.trim())
      .slice(0, 60)
      .map((r) => ({ label: r.name, unter: `${tagKurz(r.start)} – ${tagKurz(r.end)}`, schluessel: `${q.id}|p|${r.id}`, vorgewaehlt: false, felder: { art: 'person', person: name, itemId: r.id } satisfies PersonFelder }));
  }
  return [];
}

/** Der Name eines Kontakts (für Hinweise) */
export const kontaktName = (q: AppNode): string => (typeof (q.data as Partial<KontaktData>).name === 'string' ? (q.data as KontaktData).name.trim() : '');

/** Minuten seit Mitternacht aus „HH:MM" */
export { minuten };
