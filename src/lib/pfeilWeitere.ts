// M580: Die restlichen Pfeil-Verbindungen aus dem abgestimmten Plan — Leser UND Ziele in einer Datei (nachgeladen erst
// beim ersten passenden Pfeil, Chunk `pfeilWeitere`). Derselbe Mechanismus wie M577–M579 (lib/pfeilUebernahme.ts):
// Paar in der Tabelle, Leser liefert Kandidaten, das Ziel sichtet (Doppel), die Vorschau zeigt, „übernehmen" schreibt
// EIN Rückgängig-Schritt mit Beschriftung des Pfeils. Kein zweiter Weg.
//
//   Kanban / Protokoll  → Notiz        Statusbericht: je Abschnitt (überfällig, offen, erledigt je Person; Beschlüsse)
//                                      ein Kandidat. Leere Notiz: füllen; sonst unten anhängen mit Datum — nie ersetzen.
//   Tabelle             → Diagramm     Zahlenspalten als Balken- bzw. Tortendiagramm (Mermaid xychart-beta / pie).
//                                      Hat das Diagramm schon Inhalt, heißt der Knopf „ersetzen" (Strg+Z holt ihn zurück).
//   Datei (CSV, Excel)  → Tabelle      Zeilen; leere Tabelle füllen, sonst unten anhängen (gleiche Zeilen fallen weg).
//   Notiz / E-Mail      → Protokoll    neue Sitzung (bzw. die schon aus dieser Quelle) mit Datum, Teilnehmenden,
//                                      Beschlüssen und offenen Punkten — nach Marken („Beschluss:", „Teilnehmer:").
//   Kanban              → Zeiterfassung  Fokus-Runde (M574) auf EIN offenes Ticket — der Abschnitt trägt Ticket-Text
//                                      und Rückverweis.
//
// Alles auf dem Gerät, ohne Netz. Was die Regeln nicht sehen (Fließtext, PDF-Tabellen), liest auf Wunsch die KI
// (lib/pfeilKi.ts, nur nach Rückfrage, M579).
import { useBoard } from '../store';
import { doneCol, kanbanCols, uid, type AppNode, type EmailData, type KanbanData, type KanbanItem, type MermaidData, type MinutesData, type MinutesEntry, type SheetData, type TimeData, type TimeSeg } from '../types';
import type { PfeilKandidat } from './pfeilUebernahme';
import type { ListenZiel } from './pfeilListenZiele';
import { blocksToText, inlineText } from './serialize';
import { isoLocal } from './tasks';
import { zahlWort } from './sprache';
import { aufgabeAusZeile, normText, tagKurz } from './pfeilLeser';
import { fokusStarten } from './fokusRunde';

/* ───────────── Felder der Kandidaten ───────────── */

export interface BerichtFelder { art: 'bericht'; abschnitt: string; titel: string; zeilen: string[]; quelle: string }
export interface DiagrammFelder { art: 'diagramm'; spalte: number; name: string; werte: number[]; kategorien: string[]; titel: string; quelle: string }
export interface ZeilenFelder { art: 'zeile'; werte: string[]; kopf?: boolean }
export interface SitzungFelder {
  art: 'sitzung'; teil: 'teilnehmende' | 'beschluss' | 'punkt'; text: string;
  /** Tag und Titel der Sitzung — gleich für alle Kandidaten einer Quelle */
  datum: string; titel?: string; who?: string; due?: string;
}
export interface FokusFelder { art: 'fokus'; text: string; itemId: string; kanbanId: string }

const feld = <T>(k: PfeilKandidat) => k.felder as T;
const liste = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === 'object') : []);
const nodeAuf = (boardId: string, id: string) => useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((n) => n.id === id);
const schreibe = (boardId: string, id: string, patch: Record<string, unknown>) => useBoard.getState().updateNodeDataOnBoard(boardId, id, patch);
/** Kurze Prüfsumme (Herkunft eines Abschnitts: ändert sich der Inhalt, ist es ein neuer Abschnitt) */
const pruef = (s: string): string => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const kurz = (s: string, n: number): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const heuteIso = (): string => isoLocal(new Date());

/** „das Kanban „Projekt Halle"" — Name der Quelle in Überschriften */
function quellTitel(q: AppNode): string {
  const d = q.data as Record<string, unknown>;
  const t = typeof d.title === 'string' && d.title.trim() ? ` „${kurz(d.title, 40)}“` : '';
  return q.type === 'kanban' ? `Kanban${t}` : q.type === 'minutes' ? `Protokoll${t}` : 'Karte';
}

/* ═════════════ Statusbericht (Kanban, Protokoll → Notiz) ═════════════ */

const TAG_MS = 86_400_000;
const tageSeit = (iso: string): number => Math.max(1, Math.round((new Date(`${heuteIso()}T12:00:00`).getTime() - new Date(`${iso}T12:00:00`).getTime()) / TAG_MS));

/** Zeilen „Anna Berg: Angebot einholen; Flyer drucken" — je Person eine (ohne Person am Ende) */
function jePerson(eintraege: Array<{ text: string; who?: string; zusatz?: string }>): string[] {
  const gruppen = new Map<string, string[]>();
  for (const e of eintraege) {
    const p = e.who?.trim() || '';
    const t = `${kurz(e.text, 90)}${e.zusatz ? ` (${e.zusatz})` : ''}`;
    gruppen.set(p, [...(gruppen.get(p) ?? []), t]);
  }
  const namen = [...gruppen.keys()].sort((a, b) => (a ? (b ? a.localeCompare(b, 'de') : -1) : 1));
  return namen.map((p) => {
    const ts = gruppen.get(p) as string[];
    const sichtbar = ts.slice(0, 8);
    const rest = ts.length - sichtbar.length;
    return `${p || 'Ohne Person'}: ${sichtbar.join('; ')}${rest > 0 ? `; … und ${rest} weitere` : ''}`;
  });
}

/** Ein Abschnitt als Kandidat — Herkunft mit Prüfsumme, damit „Neues" erkennt, wenn sich der Stand ändert */
function abschnitt(q: AppNode, key: string, titel: string, wort: [string, string], n: number, zeilen: string[], unter?: string): PfeilKandidat {
  const f: BerichtFelder = { art: 'bericht', abschnitt: key, titel: `${titel} (${n})`, zeilen, quelle: quellTitel(q) };
  return { label: `${titel}: ${zahlWort(n, wort[0], wort[1])}`, unter, schluessel: `${q.id}|b|${key}|${pruef(zeilen.join('\n'))}`, felder: f };
}
const personenUnter = (es: Array<{ who?: string }>): string | undefined => {
  const z = new Map<string, number>();
  for (const e of es) { const p = e.who?.trim() || 'ohne Person'; z.set(p, (z.get(p) ?? 0) + 1); }
  return [...z].slice(0, 4).map(([p, n]) => `${p} ${n}`).join(' · ') || undefined;
};

/** Statusbericht aus einem Kanban: überfällig, offen, erledigt — je Person */
function berichtAusKanban(q: AppNode): PfeilKandidat[] {
  const k = q.data as KanbanData;
  const fertig = doneCol(k);
  const heute = heuteIso();
  const items = liste<KanbanItem>(k.items).filter((it) => typeof it.text === 'string' && it.text.trim());
  const ueber = items.filter((it) => it.col < fertig && typeof it.due === 'string' && it.due < heute);
  const offen = items.filter((it) => it.col < fertig && !ueber.includes(it));
  const erledigt = items.filter((it) => it.col >= fertig);
  const spalten = kanbanCols(k);
  const aus: PfeilKandidat[] = [];
  if (ueber.length) aus.push(abschnitt(q, 'ueber', 'Überfällig', ['Aufgabe', 'Aufgaben'], ueber.length,
    jePerson(ueber.map((it) => ({ text: it.text, who: it.who, zusatz: `seit ${zahlWort(tageSeit(it.due as string), 'Tag', 'Tagen')} überfällig` }))), personenUnter(ueber)));
  if (offen.length) aus.push(abschnitt(q, 'offen', 'Offen', ['Aufgabe', 'Aufgaben'], offen.length,
    jePerson(offen.map((it) => ({ text: it.text, who: it.who, zusatz: it.col > 0 && spalten[it.col] ? spalten[it.col] : undefined }))), personenUnter(offen)));
  if (erledigt.length) aus.push(abschnitt(q, 'erledigt', 'Erledigt', ['Aufgabe', 'Aufgaben'], erledigt.length,
    jePerson(erledigt.map((it) => ({ text: it.text, who: it.who }))), personenUnter(erledigt)));
  return aus;
}

interface Block { id?: string; type?: string; props?: Record<string, unknown>; content?: unknown; children?: Block[] }

/** Statusbericht aus der neuesten Sitzung eines Protokolls: offene und erledigte Punkte, Beschlüsse */
async function berichtAusProtokoll(q: AppNode): Promise<PfeilKandidat[]> {
  const { latestEntry, offeneAufgaben, teilnehmende, personVon } = await import('./minutes');
  const d = q.data as MinutesData;
  const e = latestEntry(d);
  if (!e) return [];
  const heute = heuteIso();
  const offen = offeneAufgaben(d);
  const runde = teilnehmende(e.attendees);
  const erledigt: Array<{ text: string; who?: string }> = [];
  const lauf = (bs: Block[] | undefined) => {
    for (const b of bs ?? []) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'checkListItem' && b.props?.checked) {
        const t = inlineText(b.content).trim();
        if (t) { const { person, rest } = personVon(t, runde); erledigt.push({ text: rest || t, who: person }); }
      }
      lauf(Array.isArray(b.children) ? b.children : undefined);
    }
  };
  lauf(e.blocks as Block[] | undefined);
  const beschluesse = liste<{ text?: unknown }>(e.decisions).map((x) => (typeof x.text === 'string' ? x.text.trim() : '')).filter(Boolean);
  const ueber = offen.filter((a) => a.frist && a.frist < heute);
  const rest = offen.filter((a) => !ueber.includes(a));
  const aus: PfeilKandidat[] = [];
  const tag = tagKurz(e.date);
  if (ueber.length) aus.push(abschnitt(q, 'ueber', 'Überfällig', ['Punkt', 'Punkte'], ueber.length,
    jePerson(ueber.map((a) => ({ text: a.text, who: a.person, zusatz: `seit ${zahlWort(tageSeit(a.frist as string), 'Tag', 'Tagen')} überfällig` }))), personenUnter(ueber.map((a) => ({ who: a.person })))));
  if (rest.length) aus.push(abschnitt(q, 'offen', 'Offen', ['Punkt', 'Punkte'], rest.length,
    jePerson(rest.map((a) => ({ text: a.text, who: a.person }))), personenUnter(rest.map((a) => ({ who: a.person })))));
  if (erledigt.length) aus.push(abschnitt(q, 'erledigt', 'Erledigt', ['Punkt', 'Punkte'], erledigt.length, jePerson(erledigt), personenUnter(erledigt)));
  // Das Datum der Sitzung steht in der Vorschau, nicht im Bericht: ein Datum im Notiztext würde dort zur Frist (Chip „überfällig")
  if (beschluesse.length) aus.push(abschnitt(q, 'beschluesse', 'Beschlüsse', ['Beschluss', 'Beschlüsse'], beschluesse.length,
    beschluesse.slice(0, 20).map((b) => `– ${kurz(b, 200)}`), `Sitzung vom ${tag} · ${beschluesse.length > 1 ? `${kurz(beschluesse[0], 40)} …` : kurz(beschluesse[0], 60)}`));
  return aus;
}

/** Statusbericht: Abschnitte aus Kanban oder Protokoll */
export async function berichtAus(q: AppNode): Promise<PfeilKandidat[]> {
  if (q.type === 'kanban') return berichtAusKanban(q);
  if (q.type === 'minutes') return berichtAusProtokoll(q);
  return [];
}

/** Der Statusbericht als Text (für die KI: dieselben Zeilen wie die Regeln, mit Abschnitts-Titeln) */
export async function berichtText(q: AppNode): Promise<string> {
  const ks = await berichtAus(q);
  return ks.map((k) => { const f = feld<BerichtFelder>(k); return [`${f.titel}:`, ...f.zeilen].join('\n'); }).join('\n\n');
}

const STATUS = /^Statusbericht\b/;
const blockText = (b: Block): string => inlineText(b.content);

export const notizZiel: ListenZiel = {
  art: 'note', liste: true, einzahl: 'Abschnitt', mehrzahl: 'Abschnitte', wohin: 'In die Notiz', imZiel: 'in der Notiz',
  etikett: ['Bericht', 'Berichte'],
  titel: (aus, n) => `Statusbericht aus ${aus}: ${zahlWort(n, 'Abschnitt', 'Abschnitte')} – übernehmen?`,

  sichten(ziel, kandidaten) {
    const text = normText(blocksToText(ziel.data.blocks as unknown[] | undefined));
    let schon = 0;
    const neu = kandidaten.filter((k) => {
      const zeilen = feld<BerichtFelder>(k).zeilen;
      const da = zeilen.length > 0 && zeilen.every((z) => text.includes(normText(z)));
      if (da) schon += 1;
      return !da;
    });
    const leer = !text;
    const h = neu.length ? [leer ? 'Die Notiz ist leer – der Bericht füllt sie.' : 'Die Notiz hat schon Text – der Bericht kommt unten dazu, mit Datum. Nichts wird ersetzt.'] : [];
    return { neu, schon, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n || !kandidaten.length) return;
    const alt = (Array.isArray(n.data.blocks) ? n.data.blocks : []) as unknown[];
    const leer = !blocksToText(alt).trim();
    const mehrereQuellen = new Set(kandidaten.map((k) => k.quelleId)).size > 1;
    const stand = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    // Die Überschrift trägt kein Datum: Der Stand steht als eigene Zeile, die NUR ein Datum ist — so gilt sie als
    // Datumsstempel, nicht als Frist (lib/fristAnker.ts); sonst hinge an der Notiz ab morgen „überfällig!"
    const neu: unknown[] = [{ type: 'heading', props: { level: 2 }, content: 'Statusbericht' }, { type: 'heading', props: { level: 3 }, content: `Stand ${stand}` }];
    const quellen = [...new Set(kandidaten.map((k) => feld<BerichtFelder>(k).quelle))];
    if (!mehrereQuellen && quellen[0]) neu.push({ type: 'paragraph', content: `Aus: ${quellen[0]}` });
    for (const k of kandidaten) {
      const f = feld<BerichtFelder>(k);
      neu.push({ type: 'heading', props: { level: 3 }, content: mehrereQuellen ? `${f.titel} – ${f.quelle}` : f.titel });
      // Absätze, keine Aufzählung: Listen-Punkte einer Notiz holt ein verbundenes Kanban als Tickets (M169) —
      // der Bericht soll nicht als Aufgaben zurückfließen
      for (const z of f.zeilen) neu.push({ type: 'paragraph', content: z });
    }
    schreibe(boardId, zielId, { blocks: leer ? neu : [...alt, { type: 'paragraph', content: '' }, ...neu] });
  },

  zaehlen(ziel) {
    return liste<Block>(ziel.data.blocks).filter((b) => b.type === 'heading' && STATUS.test(blockText(b))).length;
  },
};

/* ═════════════ Tabelle → Diagramm ═════════════ */

/** Eine Zelle als Zahl (gerechneter Wert; Text in deutscher Schreibweise) */
async function zahlVon(v: unknown): Promise<number | null> {
  const { zuZahl } = await import('./formel');
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return null;
  return zuZahl(v as never);
}

/** Zahlenspalten einer Tabelle: Beschriftung aus der ersten Text-Spalte, Kopfzeile (wenn Text) als Spaltennamen */
export async function diagrammAus(q: AppNode): Promise<PfeilKandidat[]> {
  const d = q.data as SheetData;
  const zellen = d.cells && typeof d.cells === 'object' ? d.cells : {};
  const { rechneBlatt, adresseZuIndex, indexZuAdresse } = await import('./formel');
  const werte = rechneBlatt(zellen);
  let maxS = -1; let maxZ = -1;
  for (const adr of Object.keys(zellen)) {
    const i = adresseZuIndex(adr);
    if (!i || String(zellen[adr] ?? '').trim() === '') continue;
    maxS = Math.max(maxS, i.spalte); maxZ = Math.max(maxZ, i.zeile);
  }
  if (maxS < 0) return [];
  maxS = Math.min(maxS, 25); maxZ = Math.min(maxZ, 59);
  const wert = (s: number, z: number) => werte[indexZuAdresse(s, z)];
  const text = (s: number, z: number) => { const v = wert(s, z); return v === null || v === undefined ? '' : String(v).trim(); };
  // Kopfzeile: die erste Zeile, wenn sie keine Zahl enthält
  const kopfZeile = typeof d.kopf === 'number' && d.kopf > 0 ? d.kopf - 1 : 0;
  let kopf = true;
  for (let s = 0; s <= maxS; s += 1) if (await zahlVon(wert(s, kopfZeile)) !== null && text(s, kopfZeile) !== '') { kopf = false; break; }
  const ab = kopf ? kopfZeile + 1 : kopfZeile;
  const zeilen: number[] = [];
  for (let z = ab; z <= maxZ; z += 1) { let belegt = false; for (let s = 0; s <= maxS; s += 1) if (text(s, z)) { belegt = true; break; } if (belegt) zeilen.push(z); }
  if (!zeilen.length) return [];
  // Spalte mit Beschriftungen: die erste, deren Werte überwiegend keine Zahlen sind
  const istZahl = async (s: number, z: number) => text(s, z) !== '' && await zahlVon(wert(s, z)) !== null;
  let beschr = -1;
  for (let s = 0; s <= maxS && beschr < 0; s += 1) {
    let t = 0; for (const z of zeilen) if (text(s, z) && !(await istZahl(s, z))) t += 1;
    if (t >= zeilen.length * 0.6) beschr = s;
  }
  const kategorien = zeilen.map((z, i) => kurz(beschr >= 0 ? text(beschr, z) || `Zeile ${z + 1}` : `Zeile ${z + 1}`, 24) || `${i + 1}`);
  const titel = typeof d.title === 'string' && d.title.trim() ? kurz(d.title, 50) : '';
  const aus: PfeilKandidat[] = [];
  for (let s = 0; s <= maxS; s += 1) {
    if (s === beschr) continue;
    const ws: number[] = []; let zahlen = 0;
    for (const z of zeilen) { const n = await zahlVon(wert(s, z)); if (n !== null && text(s, z) !== '') zahlen += 1; ws.push(n !== null && Number.isFinite(n) ? n : 0); }
    if (zahlen < Math.max(1, zeilen.length * 0.6)) continue;
    const name = kurz(kopf && text(s, kopfZeile) ? text(s, kopfZeile) : `Spalte ${indexZuAdresse(s, 0).replace(/\d+$/, '')}`, 30);
    const f: DiagrammFelder = { art: 'diagramm', spalte: s, name, werte: ws, kategorien, titel: titel || name, quelle: q.id };
    const summe = ws.reduce((a, b) => a + b, 0);
    aus.push({
      label: name, unter: `${zahlWort(ws.length, 'Wert', 'Werte')} · Summe ${summe.toLocaleString('de-DE')} · ${kategorien.slice(0, 3).join(', ')}${kategorien.length > 3 ? ' …' : ''}`,
      schluessel: `${q.id}|d|${s}|${pruef(JSON.stringify([ws, kategorien]))}`, felder: f,
    });
    if (aus.length >= 8) break;
  }
  return aus;
}

/** Text für Mermaid: keine Anführungszeichen, keine Zeilenumbrüche */
const mm = (s: string): string => s.replace(/["\n\r\\]/g, (c) => (c === '"' ? '″' : ' ')).replace(/[{}[\]<>]/g, ' ').trim();
const zahlMm = (n: number): string => String(Math.round(n * 1000) / 1000);

/** Diagrammart zu den gewählten Spalten: eine Spalte mit nur positiven Werten und höchstens 10 Zeilen → Torte, sonst Balken */
export function diagrammArt(ks: DiagrammFelder[]): 'torte' | 'balken' {
  return ks.length === 1 && ks[0].werte.every((w) => w >= 0) && ks[0].werte.some((w) => w > 0) && ks[0].werte.length <= 10 ? 'torte' : 'balken';
}

/** Mermaid-Code aus den gewählten Spalten — mit Kommentar, der die Herkunft trägt („%% pfeil:<Tabelle>") */
export function diagrammCode(ks: DiagrammFelder[]): string {
  if (!ks.length) return '';
  const art = diagrammArt(ks);
  const marke = `%% pfeil:${ks[0].quelle}`;
  if (art === 'torte') {
    const f = ks[0];
    return [`pie title ${mm(f.titel)}`, ...f.kategorien.map((k, i) => `  "${mm(k)}" : ${zahlMm(f.werte[i])}`), marke].join('\n');
  }
  const kat = ks[0].kategorien;
  const alle = ks.flatMap((k) => k.werte);
  const min = Math.min(0, ...alle); const max = Math.max(...alle, 1);
  const zeilen = ['xychart-beta', `  title "${mm(ks.length === 1 ? ks[0].titel : ks.map((k) => k.name).join(', '))}"`,
    `  x-axis [${kat.map((k) => `"${mm(k)}"`).join(', ')}]`, `  y-axis "${mm(ks.length === 1 ? ks[0].name : 'Werte')}" ${zahlMm(min)} --> ${zahlMm(max * 1.1)}`];
  ks.forEach((k, i) => zeilen.push(`  ${i === 0 ? 'bar' : 'line'} [${k.werte.map(zahlMm).join(', ')}]`));
  zeilen.push(marke);
  return zeilen.join('\n');
}

/** Ist das Diagramm noch „leer"? (leer, alte Vorgabe oder eine Vorlage) */
async function diagrammLeer(code: string): Promise<boolean> {
  if (!code.trim()) return true;
  const { MERMAID_TEMPLATES, LEGACY_MERMAID_DEFAULT } = await import('./mermaidTemplates');
  return code === LEGACY_MERMAID_DEFAULT || Object.values(MERMAID_TEMPLATES as Record<string, string>).includes(code);
}
/** Wurde das Diagramm schon aus dieser Tabelle gebaut? (Marke im Code) */
const ausTabelle = (code: string, quelle?: string): boolean => (quelle ? code.includes(`%% pfeil:${quelle}`) : /%% pfeil:/.test(code));
const diagrammLeerMerker = new Map<string, boolean>();

export const diagrammZiel: ListenZiel = {
  art: 'mermaid', liste: true, einzahl: 'Zahlenspalte', mehrzahl: 'Zahlenspalten', wohin: 'Ins Diagramm', imZiel: 'im Diagramm',
  etikett: ['Diagramm', 'Diagramme'],
  titel: (aus, n) => `Aus ${aus}: Diagramm aus ${zahlWort(n, 'Zahlenspalte', 'Zahlenspalten')} – übernehmen?`,
  knopf: (ziel, n) => (diagrammLeerMerker.get(ziel.id) === false ? `Mit ${n} ersetzen` : `${n} übernehmen`),

  sichten(ziel, kandidaten) {
    const code = String((ziel.data as MermaidData).code ?? '');
    const fs = kandidaten.map((k) => feld<DiagrammFelder>(k));
    if (!fs.length) return { neu: [], schon: 0, hinweise: [] };
    if (diagrammCode(fs) === code) return { neu: [], schon: kandidaten.length, hinweise: [] };
    // „Leer" erst asynchron sicher (Vorlagen) — hier: leer oder schon aus einer Tabelle gebaut gilt als ersetzbar ohne Rückfrage
    const leer = !code.trim();
    diagrammLeerMerker.set(ziel.id, leer || ausTabelle(code));
    const h = [`Diagrammart: ${fs.length === 1 && diagrammArt(fs) === 'torte' ? 'Tortendiagramm' : 'Balkendiagramm'} (eine Spalte mit positiven Werten und höchstens 10 Zeilen: Torte; mehrere Spalten: Balken und Linien) · Beschriftung: ${fs[0]?.kategorien.slice(0, 4).join(', ') ?? ''}${(fs[0]?.kategorien.length ?? 0) > 4 ? ' …' : ''}.`];
    if (!leer && !ausTabelle(code)) h.push('Das Diagramm hat schon eigenen Inhalt – „ersetzen" überschreibt ihn (Strg+Z holt ihn zurück).');
    return { neu: kandidaten, schon: 0, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const code = diagrammCode(kandidaten.map((k) => feld<DiagrammFelder>(k)));
    if (code) schreibe(boardId, zielId, { code });
  },

  zaehlen(ziel, quelle) {
    return ausTabelle(String((ziel.data as MermaidData).code ?? ''), quelle.id) ? 1 : 0;
  },
};
/** Vorab (asynchron): Ist das Ziel-Diagramm eine unberührte Vorlage? — dann heißt der Knopf nicht „ersetzen" */
export async function diagrammVorab(ziel: AppNode): Promise<void> {
  const code = String((ziel.data as MermaidData).code ?? '');
  diagrammLeerMerker.set(ziel.id, (await diagrammLeer(code)) || ausTabelle(code));
}

/* ═════════════ Datei (CSV, Excel) → Tabelle ═════════════ */

/** CSV/TSV lesen: Trenner raten (Semikolon, Komma, Tab), Anführungszeichen beachten */
export function csvZeilen(text: string, max = 500): string[][] {
  const erste = text.split(/\r?\n/).find((z) => z.trim()) ?? '';
  const trenner = [';', '\t', ','].map((t) => [t, erste.split(t).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const aus: string[][] = [];
  let zeile: string[] = []; let zelle = ''; let inQ = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { zelle += '"'; i += 1; } else if (c === '"') inQ = false; else zelle += c;
      continue;
    }
    if (c === '"' && zelle === '') { inQ = true; continue; }
    if (c === trenner) { zeile.push(zelle); zelle = ''; continue; }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      zeile.push(zelle); zelle = '';
      if (zeile.some((x) => x.trim())) aus.push(zeile);
      zeile = [];
      if (aus.length >= max) return aus;
      continue;
    }
    zelle += c;
  }
  zeile.push(zelle);
  if (zeile.some((x) => x.trim())) aus.push(zeile);
  return aus;
}

const istCsv = (name: string, mime?: string) => /\.(csv|tsv|txt)$/i.test(name) || /text\/(csv|tab-separated-values)/i.test(mime ?? '');
const istXlsx = (name: string) => /\.xlsx$/i.test(name);
/** Zelle von außen: eine Zeile, höchstens 500 Zeichen; was mit „=" beginnt, ist hier Text (keine Formel aus einer CSV) */
const zelleVonAussen = (v: string): string => {
  const t = v.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/\s*\n\s*/g, ' ').slice(0, 500);
  return /^[=]/.test(t.trim()) ? `＝${t.trim().slice(1)}` : t;
};
/** Zuletzt gelesene Zeilen je Datei (für die Beschriftung des Pfeils) */
const dateiZeilenMerker = new Map<string, string[]>();
const zeilenSchluessel = (werte: string[]): string => normText(werte.join(' | '));

/** Zeilen einer Datei-Karte (CSV, Excel). PDF: keine Zeilen — die liest die KI („Mit KI genauer lesen") */
export async function zeilenAus(q: AppNode): Promise<PfeilKandidat[] | null> {
  const d = q.data as { name?: string; mime?: string; dataUrl?: string };
  const name = String(d.name ?? '');
  if (!istCsv(name, d.mime) && !istXlsx(name)) return null;
  const { loadFile } = await import('./fileStore');
  let blob = await loadFile(q.id).catch(() => undefined);
  if (!blob && typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:')) blob = await (await fetch(d.dataUrl)).blob();
  if (!blob) return null;
  let roh: string[][] = [];
  if (istXlsx(name)) {
    const { leseXlsx } = await import('./xlsx');
    const { indexZuAdresse } = await import('./formel');
    const b = await leseXlsx(await blob.arrayBuffer(), 0);
    for (let z = 0; z < Math.min(b.zeilen, 500); z += 1) {
      const r: string[] = [];
      for (let s = 0; s < Math.min(b.spalten, 26); s += 1) r.push(String(b.zellen[indexZuAdresse(s, z)] ?? ''));
      while (r.length && !r[r.length - 1].trim()) r.pop();
      if (r.some((x) => x.trim())) roh.push(r);
    }
  } else {
    roh = csvZeilen(await blob.text()).map((r) => r.slice(0, 26).map(zelleVonAussen));
  }
  dateiZeilenMerker.set(q.id, roh.map(zeilenSchluessel));
  return roh.slice(0, 200).map((werte, i) => ({
    label: kurz(werte.filter((w) => w.trim()).join(' · '), 120) || '(leer)',
    unter: i === 0 ? 'erste Zeile (Kopf)' : undefined,
    schluessel: `${q.id}|z|${pruef(werte.join('\u0001'))}`,
    felder: { art: 'zeile', werte, ...(i === 0 ? { kopf: true } : {}) } satisfies ZeilenFelder,
  }));
}

/** Belegte Zeilen der Tabelle (Vergleichsform je Zeile) und die letzte belegte Zeile */
async function tabellenStand(d: SheetData): Promise<{ zeilen: Set<string>; letzte: number; spalten: number }> {
  const { adresseZuIndex, indexZuAdresse } = await import('./formel');
  const zellen = d.cells && typeof d.cells === 'object' ? d.cells : {};
  let letzte = -1; let spalten = 0;
  const jeZeile = new Map<number, string[]>();
  for (const [adr, v] of Object.entries(zellen)) {
    const i = adresseZuIndex(adr);
    if (!i || !String(v ?? '').trim()) continue;
    letzte = Math.max(letzte, i.zeile); spalten = Math.max(spalten, i.spalte + 1);
  }
  for (let z = 0; z <= letzte; z += 1) {
    const r: string[] = [];
    for (let s = 0; s < spalten; s += 1) r.push(String(zellen[indexZuAdresse(s, z)] ?? ''));
    while (r.length && !r[r.length - 1].trim()) r.pop();
    jeZeile.set(z, r);
  }
  return { zeilen: new Set([...jeZeile.values()].filter((r) => r.length).map(zeilenSchluessel)), letzte, spalten };
}
const tabellenMerker = new Map<string, { zeilen: Set<string>; letzte: number; spalten: number; cells: unknown }>();

export const tabellenZiel: ListenZiel = {
  art: 'sheet', liste: true, einzahl: 'Zeile', mehrzahl: 'Zeilen', wohin: 'In die Tabelle', imZiel: 'in der Tabelle',

  sichten(ziel, kandidaten) {
    const m = tabellenMerker.get(ziel.id);
    const vorhanden = m && m.cells === (ziel.data as SheetData).cells ? m.zeilen : new Set<string>();
    let schon = 0;
    const neu = kandidaten.filter((k) => { const da = vorhanden.has(zeilenSchluessel(feld<ZeilenFelder>(k).werte)); if (da) schon += 1; return !da; });
    const h = neu.length ? [vorhanden.size ? 'Die Tabelle hat schon Zeilen – die neuen kommen darunter, gleiche Zeilen fallen weg.' : 'Die Tabelle ist leer – die Zeilen füllen sie.'] : [];
    return { neu, schon, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const d = n.data as SheetData;
    const m = tabellenMerker.get(zielId);
    const letzte = m && m.cells === d.cells ? m.letzte : Math.max(-1, ...Object.keys(d.cells ?? {}).map((a) => Number(/\d+$/.exec(a)?.[0] ?? 0) - 1));
    const cells = { ...(d.cells ?? {}) };
    let z = letzte + 1; let spalten = 0;
    for (const k of kandidaten) {
      const w = feld<ZeilenFelder>(k).werte;
      w.forEach((v, s) => { if (v.trim()) cells[`${String.fromCharCode(65 + s)}${z + 1}`] = v; });
      spalten = Math.max(spalten, w.length);
      z += 1;
    }
    // Merker gleich nachführen: die Beschriftung des Pfeils zählt im selben Schritt (zaehlen ist synchron)
    const vorher = m && m.cells === d.cells ? m.zeilen : new Set<string>();
    tabellenMerker.set(zielId, { zeilen: new Set([...vorher, ...kandidaten.map((k) => zeilenSchluessel(feld<ZeilenFelder>(k).werte))]), letzte: z - 1, spalten: Math.max(spalten, m?.spalten ?? 0), cells });
    schreibe(boardId, zielId, {
      cells,
      ...(typeof d.rows !== 'number' || d.rows < z + 1 ? { rows: Math.max(z + 1, typeof d.rows === 'number' ? d.rows : 0) } : {}),
      ...(typeof d.cols !== 'number' || d.cols < spalten ? { cols: Math.max(spalten, typeof d.cols === 'number' ? d.cols : 0) } : {}),
    });
  },

  zaehlen(ziel, quelle) {
    const zeilen = dateiZeilenMerker.get(quelle.id);
    const m = tabellenMerker.get(ziel.id);
    if (!zeilen || !m) return 0;
    return zeilen.filter((z) => m.zeilen.has(z)).length;
  },
};
/** Vorab (asynchron): belegte Zeilen der Tabelle merken — `sichten`/`zaehlen` sind synchron */
export async function tabelleVorab(ziel: AppNode): Promise<void> {
  const d = ziel.data as SheetData;
  tabellenMerker.set(ziel.id, { ...(await tabellenStand(d)), cells: d.cells });
}

/* ═════════════ Notiz / E-Mail → Protokoll (neue Sitzung) ═════════════ */

const TEILNEHMER = /^(?:teilnehmer(?:innen)?|teilnehmende|anwesend|dabei|attendees|participants)\s*[:\-–]\s*(.+)$/i;
const BESCHLUSS = /^(?:beschluss|beschlossen|entscheidung|entschieden|vereinbart|decision|agreed)\s*[:\-–]\s*(.+)$/i;
const DATUM = /^(?:datum|sitzung vom|sitzung am|besprechung am|meeting on|date)\s*[:\-–]?\s*(.+)$/i;

/** Zeilen einer Quelle für die Sitzung: Notiz (alle Blöcke, offene Kästchen als Punkte), E-Mail (Betreff, Text ohne Verlauf) */
async function sitzungsZeilen(q: AppNode): Promise<{ zeilen: Array<{ text: string; kaestchen?: boolean; erledigt?: boolean }>; titel: string; tag?: Date }> {
  if (q.type === 'email') {
    const d = q.data as unknown as EmailData;
    const { ohneZitat } = await import('./kontaktAusMail');
    const tag = typeof d.date === 'string' && d.date && !Number.isNaN(new Date(d.date).getTime()) ? new Date(d.date) : undefined;
    const titel = typeof d.subject === 'string' ? d.subject.replace(/^(?:(?:re|aw|wg|fw|fwd)\s*:\s*)+/i, '').trim() : '';
    return { zeilen: ohneZitat(typeof d.text === 'string' ? d.text : '').filter((t) => t.trim()).map((text) => ({ text })), titel, tag };
  }
  const zeilen: Array<{ text: string; kaestchen?: boolean; erledigt?: boolean }> = [];
  let titel = '';
  const lauf = (bs: Block[] | undefined) => {
    for (const b of bs ?? []) {
      if (!b || typeof b !== 'object') continue;
      const t = inlineText(b.content);
      if (!titel && b.type === 'heading' && t.trim()) titel = t.trim();
      for (const z of t.split('\n')) if (z.trim()) zeilen.push({ text: z, ...(b.type === 'checkListItem' ? { kaestchen: true, erledigt: !!b.props?.checked } : {}) });
      lauf(Array.isArray(b.children) ? b.children : undefined);
    }
  };
  lauf(q.data.blocks as Block[] | undefined);
  if (!titel) titel = zeilen[0]?.text.trim() ?? '';
  return { zeilen, titel: kurz(titel, 60), tag: undefined };
}

/** Teile einer Sitzung aus Notiz oder E-Mail: Teilnehmende, Beschlüsse, offene Punkte — nach Marken (Regeln) */
export async function sitzungAus(q: AppNode): Promise<PfeilKandidat[]> {
  const { zeilen, titel, tag } = await sitzungsZeilen(q);
  const { detectDates, fristenLaden } = await import('./dates');
  await fristenLaden().catch(() => {});
  let datum = '';
  const teile: Array<Omit<SitzungFelder, 'datum' | 'titel'>> = [];
  const gesehen = new Set<string>();
  const dazu = (t: Omit<SitzungFelder, 'datum' | 'titel'>) => {
    const k = `${t.teil}|${normText(t.text)}`;
    if (!t.text.trim() || gesehen.has(k)) return;
    gesehen.add(k); teile.push(t);
  };
  for (const z of zeilen) {
    const t = z.text.replace(/\s+/g, ' ').trim().replace(/^(?:[-*•·▪◦–]|\d{1,2}[.)])\s+/, '');
    let m: RegExpExecArray | null;
    if ((m = TEILNEHMER.exec(t))) { dazu({ art: 'sitzung', teil: 'teilnehmende', text: kurz(m[1], 200) }); continue; }
    if ((m = BESCHLUSS.exec(t))) { dazu({ art: 'sitzung', teil: 'beschluss', text: kurz(m[1], 200) }); continue; }
    if ((m = DATUM.exec(t)) && !datum) { const f = detectDates(m[1], new Date(), tag)[0]; if (f) { datum = isoLocal(f.date); continue; } }
    if (z.erledigt) continue;
    const a = aufgabeAusZeile({ text: z.kaestchen ? `[ ] ${t}` : t, anker: tag });
    if (a && a !== 'erledigt') dazu({ art: 'sitzung', teil: 'punkt', text: a.text, ...(a.who ? { who: a.who } : {}), ...(a.due ? { due: a.due } : {}) });
  }
  if (!datum && tag) datum = isoLocal(tag);
  if (!datum) datum = heuteIso();
  return teile.slice(0, 40).map((t) => {
    const f: SitzungFelder = { ...t, datum, ...(titel ? { titel } : {}) };
    const label = t.teil === 'teilnehmende' ? `Teilnehmende: ${t.text}` : t.teil === 'beschluss' ? `Beschluss: ${t.text}` : `Offener Punkt: ${t.text}`;
    const unter = t.teil === 'punkt' ? [t.due ? `bis ${tagKurz(t.due)}` : '', t.who ?? ''].filter(Boolean).join(' · ') || undefined : undefined;
    return { label, unter, schluessel: `${q.id}|s|${t.teil}|${normText(t.text).slice(0, 60)}`, felder: f };
  });
}

/** Text eines offenen Punkts in der Sitzung — Person und Frist stehen im Text (M489) */
const punktText = (f: SitzungFelder): string => `${f.text}${f.who ? ` @${f.who.split(/\s+/)[0]}` : ''}${f.due ? ` bis ${new Date(`${f.due}T12:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}` : ''}`;
/** Die Sitzung, die schon aus dieser Quelle entstand */
const sitzungVon = (d: MinutesData, quelleId: string): MinutesEntry | undefined =>
  liste<MinutesEntry>(d.entries).find((e) => (e as { herkunft?: unknown }).herkunft === `${quelleId}|s`);
/** Alle Texte einer Sitzung (Punkte und Beschlüsse) in Vergleichsform */
function sitzungsTexte(e: MinutesEntry | undefined): Set<string> {
  const s = new Set<string>();
  if (!e) return s;
  for (const b of liste<{ text?: unknown }>(e.decisions)) if (typeof b.text === 'string') s.add(normText(b.text));
  const lauf = (bs: Block[] | undefined) => { for (const b of bs ?? []) { if (!b || typeof b !== 'object') continue; const t = inlineText(b.content).replace(/\s@\S+.*$/, '').replace(/\sbis\s.*$/, ''); if (t.trim()) s.add(normText(t)); lauf(b.children); } };
  lauf(e.blocks as Block[] | undefined);
  return s;
}

export const protokollZiel: ListenZiel = {
  art: 'minutes', liste: true, einzahl: 'Punkt', mehrzahl: 'Punkte', wohin: 'Ins Protokoll', imZiel: 'im Protokoll',
  etikett: ['Sitzung', 'Sitzungen'],

  sichten(ziel, kandidaten) {
    const d = ziel.data as MinutesData;
    const neu: PfeilKandidat[] = [];
    let schon = 0;
    const quellen = [...new Set(kandidaten.map((k) => k.quelleId ?? ''))];
    for (const q of quellen) {
      const e = sitzungVon(d, q);
      const texte = sitzungsTexte(e);
      for (const k of kandidaten.filter((x) => (x.quelleId ?? '') === q)) {
        const f = feld<SitzungFelder>(k);
        const da = f.teil === 'teilnehmende' ? !!e?.attendees?.trim() : texte.has(normText(f.text));
        if (da) schon += 1; else neu.push(k);
      }
    }
    const h: string[] = [];
    const f0 = neu[0] ? feld<SitzungFelder>(neu[0]) : null;
    if (f0) {
      const e = sitzungVon(d, neu[0].quelleId ?? '');
      h.push(e ? `Kommt in die Sitzung vom ${tagKurz(e.date)}, die schon aus dieser Quelle entstand.` : `Neue Sitzung am ${tagKurz(f0.datum)}${f0.titel ? ` „${f0.titel}“` : ''}.`);
    }
    return { neu, schon, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const d = n.data as MinutesData;
    let entries = liste<MinutesEntry>(d.entries);
    let current = d.current;
    for (const q of [...new Set(kandidaten.map((k) => k.quelleId ?? ''))]) {
      const ks = kandidaten.filter((k) => (k.quelleId ?? '') === q).map((k) => feld<SitzungFelder>(k));
      if (!ks.length) continue;
      const teilnehmer = ks.find((f) => f.teil === 'teilnehmende')?.text;
      const beschluesse = ks.filter((f) => f.teil === 'beschluss').map((f) => ({ id: uid(), text: f.text }));
      const punkte = ks.filter((f) => f.teil === 'punkt').map((f) => ({ type: 'checkListItem', props: { checked: false }, content: punktText(f) }));
      const alt = sitzungVon({ ...d, entries }, q);
      if (alt) {
        const blocks = [...(Array.isArray(alt.blocks) ? alt.blocks : []), ...punkte];
        entries = entries.map((e) => (e === alt ? {
          ...e, blocks, decisions: [...liste<{ id: string; text: string }>(e.decisions), ...beschluesse],
          ...(teilnehmer && !e.attendees?.trim() ? { attendees: teilnehmer } : {}), extEpoch: (e.extEpoch ?? 0) + 1,
        } : e));
        current = alt.id;
      } else {
        const f0 = ks[0];
        const blocks: unknown[] = punkte.length ? [{ type: 'heading', props: { level: 3 }, content: 'Offene Punkte' }, ...punkte] : [{ type: 'paragraph', content: '' }];
        const neu = { id: uid(), date: f0.datum, ...(f0.titel ? { title: f0.titel } : {}), ...(teilnehmer ? { attendees: teilnehmer } : {}), blocks, decisions: beschluesse, herkunft: `${q}|s` } as MinutesEntry;
        entries = [neu, ...entries].sort((a, b) => String(b.date).localeCompare(String(a.date)));
        current = neu.id;
      }
    }
    schreibe(boardId, zielId, { entries, ...(current ? { current } : {}) });
  },

  zaehlen(ziel, quelle) {
    return sitzungVon(ziel.data as MinutesData, quelle.id) ? 1 : 0;
  },
};

/* ═════════════ Kanban → Zeiterfassung (Fokus-Runde auf ein Ticket) ═════════════ */

/** Offene Tickets als Aufgabe einer Fokus-Runde — nichts vorgewählt, eins wird gewählt */
export function ticketsAus(q: AppNode): PfeilKandidat[] {
  const k = q.data as KanbanData;
  const fertig = doneCol(k);
  const spalten = kanbanCols(k);
  return liste<KanbanItem>(k.items).filter((it) => typeof it.text === 'string' && it.text.trim() && it.col < fertig)
    .sort((a, b) => b.col - a.col)   // „In Arbeit" zuerst
    .slice(0, 40)
    .map((it) => ({
      label: kurz(it.text, 120), unter: [spalten[it.col] ?? '', it.due ? `bis ${tagKurz(it.due)}` : '', it.who ?? ''].filter(Boolean).join(' · ') || undefined,
      schluessel: `${q.id}|f|${it.id}`, vorgewaehlt: false,
      felder: { art: 'fokus', text: kurz(it.text, 200), itemId: it.id, kanbanId: q.id } satisfies FokusFelder,
    }));
}

/** Rückverweis eines Abschnitts der Zeiterfassung auf sein Ticket */
export interface TicketBezug { boardId: string; nodeId: string; itemId: string }
export const FOKUS_MIN = 25;

export const zeitZiel: ListenZiel = {
  art: 'time', liste: true, einzahl: 'Ticket', mehrzahl: 'Tickets', wohin: 'In die Zeiterfassung', imZiel: 'in der Zeiterfassung',
  etikett: ['Fokus-Runde', 'Fokus-Runden'], nurEins: true,
  titel: () => 'Fokus-Runde auf ein Ticket – woran arbeitest du?',
  knopf: () => `Fokus-Runde starten (${FOKUS_MIN} min)`,

  sichten(ziel, kandidaten) {
    const laeuft = (ziel.data as TimeData).fokus;
    if (!kandidaten.length) return { neu: [], schon: 0, hinweise: [] };
    const h = [`Wähle ein Ticket: ${FOKUS_MIN} Minuten Arbeit, gebucht als Abschnitt mit dem Ticket als Bemerkung und Rückverweis.`];
    if (laeuft) h.push('Eine Fokus-Runde läuft schon – die neue löst sie ab.');
    return { neu: kandidaten, schon: 0, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    const k = kandidaten[0];
    if (!n || !k) return;
    const f = feld<FokusFelder>(k);
    // Synchron im Rückgängig-Schritt des Ablaufs: die Runde startet (M574), der laufende Abschnitt trägt das Ticket
    const p = fokusStarten(n.data as TimeData, FOKUS_MIN, f.text);
    const ticket: TicketBezug = { boardId, nodeId: f.kanbanId, itemId: f.itemId };
    const segs = p.segs.map((s: TimeSeg) => (s.end === undefined && s.kind === 'arbeit' ? { ...s, ticket } : s));
    schreibe(boardId, zielId, { segs, fokus: p.fokus });
  },

  meldung: (wahl) => `Fokus-Runde läuft: ${FOKUS_MIN} Minuten an „${kurz(feld<FokusFelder>(wahl[0]).text, 60)}“ – gebucht auf das Ticket.`,

  zaehlen(ziel, quelle) {
    return liste<TimeSeg & { ticket?: TicketBezug }>((ziel.data as TimeData).segs).filter((s) => s.ticket?.nodeId === quelle.id).length;
  },
};

export const WEITERE_ZIELE: Record<string, ListenZiel> = { note: notizZiel, mermaid: diagrammZiel, sheet: tabellenZiel, minutes: protokollZiel, time: zeitZiel };
