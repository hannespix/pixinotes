/**
 * M590: Was Pixi, Mops und Boxer zu einer Karte neben sich sagen — Regeln je Kartenart und Inhalt, ohne KI.
 *
 * Nachgeladen erst beim ersten Kommentar (lib/maskottchenNachbarn.ts), nie im Start-Paket. Rechnet nur über die EINE
 * gewählte Karte. Jede Figur hat ihren Ton: Pixi neugierig, der Mops grummelig-gemütlich, der Boxer aufgedreht.
 *
 * Vorlesen: nur kurze Ausschnitte (höchstens 30 Zeichen, an einer Wortgrenze gekürzt, mit „…"), nie E-Mail-Adressen,
 * Rufnummern oder Links — die werden vorher herausgenommen, und der fertige Satz wird noch einmal bereinigt.
 * Englisch: Die Sätze stehen als Muster in src/sprache/en.json („„{0}" … klingt nach Arbeit."); eingesetzte Inhalte
 * bleiben, wie sie sind.
 */
import type { AppNode, KanbanData, GanttData, WeekData, SheetData, KontaktData, EmailData, MinutesData } from '../types';
import { doneCol } from '../types';
import type { BubblesData } from './bubbles';
import { nodeToText } from './serialize';
import type { Geste, MaskottchenArt } from './maskottchenNachbarn';

export interface Antwort { geste: Geste; text: string; regel: string }
export interface Umfeld { jetzt: Date; zufall: () => number }

/* ---------- Text sicher und kurz ---------- */
const MAIL = /[^\s<>()"„“]+@[^\s<>()"„“]+\.[A-Za-z]{2,}/g;
const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
/** Rufnummern: Ziffernfolgen mit Leer-, Binde-, Schrägstrichen, Klammern oder +, mindestens sechs Ziffern */
const TELEFON = /\+?\(?\d[\d\s/().-]{4,}\d/g;
const zifferZahl = (s: string) => (s.match(/\d/g) ?? []).length;

/** E-Mail-Adressen, Links und Rufnummern herausnehmen */
export function bereinigen(s: string): string {
  return s
    .replace(MAIL, '…')
    .replace(LINK, '…')
    .replace(TELEFON, (m) => (zifferZahl(m) >= 6 && !/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(m.trim()) ? '…' : m))
    .replace(/(?:…\s*){2,}/g, '… ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Ein kurzer Ausschnitt: erste Zeile, höchstens `woerter` Wörter und `max` Zeichen, an einer Wortgrenze gekürzt.
 * `punkte`: gekürzt mit „…" am Ende — ohne, wenn der Satz danach selbst mit „…" weitergeht („„Messestand planen" … klingt
 * nach Arbeit.", sonst stünden zwei Auslassungen hintereinander).
 */
export function auszug(text: string, max = 30, woerter = 4, punkte = true): string {
  const zeile = bereinigen((text.split(/\n/).map((z) => z.trim()).find((z) => z && z !== '…') ?? '').replace(/^[#>*\-–•☐☑\s]+/, ''));
  if (!zeile || /^…+$/.test(zeile)) return '';
  const teile = zeile.split(' ');
  let aus = '';
  let gekuerzt = teile.length > woerter;
  for (const w of teile.slice(0, woerter)) {
    const neu = aus ? `${aus} ${w}` : w;
    if (neu.length > max) { gekuerzt = true; break; }
    aus = neu;
  }
  if (!aus) { aus = zeile.slice(0, max - 1); gekuerzt = true; }
  aus = aus.replace(/[.,;:!?…\s]+$/, '');
  // Gekürzt: kein „und", „der", „mit" … am Ende („Messestand planen und" → „Messestand planen")
  if (gekuerzt) { const rest = aus.replace(/\s+(und|oder|aber|der|die|das|den|dem|des|ein|eine|einen|mit|für|zu|zum|zur|in|im|an|am|auf|von|vom|bis|and|or|the|a|an|of|to|for|with)$/i, ''); if (rest) aus = rest.replace(/[.,;:\s]+$/, ''); }
  return gekuerzt && punkte ? `${aus} …` : aus;
}

const waehle = <T>(liste: T[], z: () => number): T => liste[Math.floor(z() * liste.length) % liste.length];
/** Satz je Figur: Pixi neugierig, Mops grummelig-gemütlich, Boxer aufgedreht */
const je = (art: MaskottchenArt, s: Record<MaskottchenArt, string[]>, z: () => number) => waehle(s[art], z);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusTage = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/* ---------- Zahlen in Tabellen ---------- */
function zahl(roh: string | undefined): number | null {
  if (!roh) return null;
  const t = roh.trim();
  if (!t || t.startsWith('=')) return null;
  const s = t.replace(/[\s€%$]/g, '');
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}
/** Steigt oder fällt eine Zahlenreihe (erste Spalte mit mindestens drei Zahlen untereinander)? */
function tendenz(cells: Record<string, string>): 'steigt' | 'faellt' | 'gleich' | null {
  const spalten = new Map<string, Array<[number, number]>>();
  for (const [k, v] of Object.entries(cells)) {
    const m = /^([A-Z]+)(\d+)$/.exec(k);
    const n = zahl(v);
    if (!m || n === null) continue;
    const l = spalten.get(m[1]) ?? [];
    l.push([Number(m[2]), n]);
    spalten.set(m[1], l);
  }
  for (const s of [...spalten.keys()].sort()) {
    const reihe = spalten.get(s)!.sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    if (reihe.length < 3) continue;
    const a = reihe[0], b = reihe[reihe.length - 1];
    if (b > a * 1.02 + 1e-9) return 'steigt';
    if (b < a * 0.98 - 1e-9) return 'faellt';
    return 'gleich';
  }
  return null;
}

/* ---------- Regeln je Kartenart ---------- */
type Regel = (art: MaskottchenArt, node: AppNode, u: Umfeld) => Antwort | null;
const A = (geste: Geste, text: string, regel: string): Antwort => ({ geste, text, regel });

const STICHWORTE: Array<{ re: RegExp; geste: Geste; regel: string; s: Record<MaskottchenArt, string[]> }> = [
  { re: /urlaub|ferien|vacation|holiday/i, geste: 'freuen', regel: 'notiz-urlaub', s: { pixi: ['Urlaub? Nimmst du mich mit?'], mops: ['Urlaub? Ich pack schon mal.'], boxer: ['URLAUB! Ich komm mit!'] } },
  { re: /kaffee|coffee/i, geste: 'freuen', regel: 'notiz-kaffee', s: { pixi: ['Kaffee? Gute Idee.'], mops: ['Kaffee? Ich nehm einen Keks.'], boxer: ['Kaffee! Noch mehr Energie!'] } },
  { re: /dringend|sofort|asap|urgent/i, geste: 'nervoes', regel: 'notiz-dringend', s: { pixi: ['Dringend? Oh oh.'], mops: ['Dringend … auch das noch.'], boxer: ['Dringend! Schnell, schnell!'] } },
  { re: /geburtstag|birthday/i, geste: 'freuen', regel: 'notiz-geburtstag', s: { pixi: ['Geburtstag? Kuchen!'], mops: ['Geburtstag? Gibt es Kuchen?'], boxer: ['Party! Gibt es Kuchen?'] } },
  { re: /meeting|besprechung|jour fixe|termin/i, geste: 'kratzen', regel: 'notiz-meeting', s: { pixi: ['Schon wieder ein Meeting?'], mops: ['Noch ein Meeting … gähn.'], boxer: ['Meeting! Darf ich mit?'] } },
];

const notiz: Regel = (art, node, u) => {
  const text = nodeToText(node).trim();
  if (!text) return A('wundern', je(art, { pixi: ['Ein leeres Blatt!', 'Hier fehlt noch was.'], mops: ['Hier fehlt noch was.'], boxer: ['Leer! Soll ich was malen?'] }, u.zufall), 'notiz-leer');
  if (text.length > 600) return A('schwitzen', je(art, { pixi: ['Puh, das ist lang.'], mops: ['Puh, das ist lang. Später.'], boxer: ['So viel Text! Puh!'] }, u.zufall), 'notiz-lang');
  const stich = STICHWORTE.find((w) => w.re.test(text));
  if (stich && u.zufall() < 0.6) return A(stich.geste, je(art, stich.s, u.zufall), stich.regel);
  const a = auszug(text, 30, 2 + Math.floor(u.zufall() * 3), false);
  if (!a) return A('wundern', 'Was steht da wohl?', 'notiz-ohne-text');
  const erste = text.split('\n').find((z) => z.trim()) ?? '';
  if (erste.includes('?')) return A('kratzen', je(art, { pixi: [`„${a}" … hmmm?`], mops: [`„${a}" … keine Ahnung.`], boxer: [`„${a}"? Gute Frage!`] }, u.zufall), 'notiz-frage');
  if (erste.includes('!')) return A('staunen', je(art, { pixi: [`„${a}"! Wow.`], mops: [`„${a}"! Na gut.`], boxer: [`„${a}"! JAWOLL!`] }, u.zufall), 'notiz-ausruf');
  return A('lesen', je(art, {
    pixi: [`„${a}" … spannend!`, `„${a}" … und dann?`],
    mops: [`„${a}" … klingt nach Arbeit.`, `„${a}" … hm, na ja.`],
    boxer: [`„${a}"! Los geht's!`, `„${a}"! Klingt super!`],
  }, u.zufall), 'notiz-lesen');
};

const kanban: Regel = (art, node, u) => {
  const k = node.data as KanbanData;
  const items = Array.isArray(k.items) ? k.items : [];
  if (!items.length) return A('wundern', je(art, { pixi: ['Noch keine Aufgaben?'], mops: ['Keine Aufgaben. Herrlich.'], boxer: ['Keine Aufgaben? Gib mir eine!'] }, u.zufall), 'kanban-leer');
  const dc = doneCol(k);
  const offen = items.filter((i) => i.col < dc);
  const heute = iso(u.jetzt), gestern = iso(plusTage(u.jetzt, -1));
  const ueber = offen.filter((i) => typeof i.due === 'string' && i.due < heute).sort((a, b) => (b.due ?? '').localeCompare(a.due ?? ''));
  if (ueber.length) {
    const t = ueber[0];
    if (t.due === gestern) return A('nervoes', je(art, { pixi: ['Das war gestern fällig!'], mops: ['Das war gestern fällig …'], boxer: ['Das war gestern fällig! Hilfe!'] }, u.zufall), 'kanban-ueberfaellig');
    const a = auszug(t.text, 24, 3);
    return A('nervoes', a ? `„${a}" ist überfällig!` : 'Da ist was überfällig!', 'kanban-ueberfaellig');
  }
  if (!offen.length) return A('freuen', je(art, { pixi: ['Alles erledigt! Super!'], mops: ['Alles erledigt. Feierabend?'], boxer: ['ALLES ERLEDIGT! Jaaa!'] }, u.zufall), 'kanban-erledigt');
  const heuteFaellig = offen.find((i) => i.due === heute);
  if (heuteFaellig) {
    const a = auszug(heuteFaellig.text, 24, 3);
    return A('nervoes', a ? `„${a}" ist heute dran!` : 'Heute ist was fällig!', 'kanban-heute');
  }
  if (offen.length >= 8) return A('schwitzen', je(art, { pixi: ['So viel zu tun …'], mops: ['So viel zu tun … ich leg mich hin.'], boxer: ['So viel zu tun! Packen wir an!'] }, u.zufall), 'kanban-viel');
  return A('nicken', `Offen: ${offen.length}, erledigt: ${items.length - offen.length}.`, 'kanban-stand');
};

const gantt: Regel = (art, node, u) => {
  const rows = Array.isArray((node.data as GanttData).rows) ? (node.data as GanttData).rows : [];
  if (!rows.length) return A('wundern', 'Ein leerer Zeitplan?', 'gantt-leer');
  const heute = iso(u.jetzt), morgen = iso(plusTage(u.jetzt, 1));
  const hinkt = rows.find((r) => r.end < heute && (r.progress ?? 0) < 100);
  if (hinkt) { const a = auszug(hinkt.name, 24, 3); if (a) return A('nervoes', `„${a}" hinkt hinterher.`, 'gantt-verzug'); }
  const h = rows.find((r) => r.start === heute);
  if (h) { const a = auszug(h.name, 24, 3); if (a) return A('staunen', `Heute geht „${a}" los!`, 'gantt-heute'); }
  const m = rows.find((r) => r.start === morgen || (r.start === r.end && r.end === morgen));
  if (m) { const a = auszug(m.name, 24, 3); if (a) return A('staunen', `Morgen ist „${a}" dran!`, 'gantt-morgen'); }
  if (rows.every((r) => (r.progress ?? 0) >= 100)) return A('freuen', 'Alles im Plan!', 'gantt-fertig');
  return A('nicken', je(art, { pixi: ['Ein Zeitplan! Ordnung muss sein.'], mops: ['Ein Zeitplan. Ordnung muss sein.'], boxer: ['Zeitplan! Wann geht es los?'] }, u.zufall), 'gantt-lesen');
};

const woche: Regel = (art, node, u) => {
  const w = node.data as WeekData;
  const e = Array.isArray(w.entries) ? w.entries : [];
  if (!e.length) return A('wundern', 'Eine leere Woche? Schön!', 'woche-leer');
  if (!w.cols?.length && w.axis !== 'slots') {
    const tag = (u.jetzt.getDay() + 6) % 7;   // 0 = Montag
    const minuten = u.jetzt.getHours() * 60 + u.jetzt.getMinutes();
    const gleich = e.filter((x) => x.day === tag && x.start >= minuten).sort((a, b) => a.start - b.start)[0];
    if (gleich) {
      const a = auszug(gleich.text, 24, 3);
      const uhr = `${Math.floor(gleich.start / 60)}:${String(gleich.start % 60).padStart(2, '0')}`;
      if (a) return A('staunen', `Gleich: „${a}" um ${uhr}.`, 'woche-gleich');
    }
    const morgen = e.filter((x) => x.day === (tag + 1) % 7).sort((a, b) => a.start - b.start)[0];
    if (morgen) { const a = auszug(morgen.text, 24, 3); if (a) return A('staunen', `Morgen ist „${a}" dran!`, 'woche-morgen'); }
  }
  if (e.length > 12) return A('schwitzen', je(art, { pixi: ['Volle Woche!'], mops: ['Volle Woche … puh.'], boxer: ['Volle Woche! Yeah!'] }, u.zufall), 'woche-voll');
  return A('nicken', 'Ein Wochenplan. Schön ordentlich.', 'woche-lesen');
};

const tabelle: Regel = (art, node, u) => {
  const t = tendenz((node.data as SheetData).cells ?? {});
  if (t === 'steigt') return A('freuen', je(art, { pixi: ['Läuft!', 'Die Zahlen steigen!'], mops: ['Läuft. Gut so.'], boxer: ['Läuft! Höher, höher!'] }, u.zufall), 'tabelle-steigt');
  if (t === 'faellt') return A('nervoes', je(art, { pixi: ['Oh oh.', 'Das geht bergab …'], mops: ['Oh oh. Das geht bergab.'], boxer: ['Oh oh! Das geht bergab!'] }, u.zufall), 'tabelle-faellt');
  return A('kratzen', je(art, { pixi: ['Viele Zahlen …'], mops: ['Zahlen. Ich hab Hunger.'], boxer: ['Zahlen! Ich kann bis drei!'] }, u.zufall), 'tabelle-lesen');
};

const bubbles: Regel = (art, node, u) => {
  const b = node.data as BubblesData;
  const ideen = Object.entries(b.ideen ?? {}).filter(([, i]) => i && !i.weg && typeof i.text === 'string');
  if (!ideen.length) return A('wundern', je(art, { pixi: ['Noch keine Ideen? Ich hätte eine!'], mops: ['Keine Ideen? Ich hätte eine: Kekse.'], boxer: ['Keine Ideen? Ballspielen!'] }, u.zufall), 'ideen-leer');
  const punkte = new Map<string, number>();
  for (const [k, s] of Object.entries(b.stimmen ?? {})) { const id = k.split('|')[0]; punkte.set(id, (punkte.get(id) ?? 0) + (s?.n ?? 0)); }
  const vorne = ideen.map(([id, i]) => ({ i, p: punkte.get(id) ?? 0 })).sort((x, y) => y.p - x.p)[0];
  if (vorne && vorne.p > 0) {
    const a = auszug(vorne.i.text, 24, 3);
    if (a) return A('staunen', `Ideen: ${ideen.length}. Vorne liegt „${a}".`, 'ideen-vorne');
  }
  return A('kratzen', `Ideen: ${ideen.length}. Welche gewinnt?`, 'ideen-zaehlen');
};

const kontakt: Regel = (art, node, u) => {
  const name = auszug((node.data as KontaktData).name ?? '', 26, 3, false);
  if (!name) return A('wundern', 'Wer ist das?', 'kontakt-ohne-name');
  return A('nicken', je(art, { pixi: [`Ruf doch mal ${name} an.`], mops: [`Ruf doch mal ${name} an. Ich warte.`], boxer: [`Ruf ${name} an! Jetzt!`] }, u.zufall), 'kontakt-anrufen');
};

const email: Regel = (art, node, u) => {
  const a = auszug((node.data as EmailData).subject ?? '', 30, 4, false);
  if (!a) return A('wundern', 'Post ohne Betreff?', 'mail-ohne-betreff');
  return A('lesen', je(art, { pixi: [`Betreff: „${a}" … aha.`], mops: [`Betreff: „${a}" … später.`], boxer: [`Post! „${a}"!`] }, u.zufall), 'mail-betreff');
};

const protokoll: Regel = (art, node, u) => {
  const a = auszug((node.data as MinutesData).title ?? '', 24, 3);
  return A('lesen', a ? `„${a}" – wer schreibt mit?` : je(art, { pixi: ['Wer schreibt mit?'], mops: ['Ein Protokoll. Gähn.'], boxer: ['Protokoll! Ich schreib mit!'] }, u.zufall), 'protokoll');
};

const maskottchen: Regel = (art, node, u) => {
  const d = node.data as { name?: unknown; rasse?: unknown };
  const name = typeof d.name === 'string' && d.name.trim() ? auszug(d.name, 20, 3, false)
    : node.type === 'pixi' ? 'Pixi' : d.rasse === 'boxer' ? 'Boxer' : 'Mops';
  if (!name) return null;
  return A('begruessen', je(art, { pixi: [`Hallo, ${name}!`], mops: [`Na, ${name}. Auch wach?`], boxer: [`Hallo, ${name}! Spielen?`] }, u.zufall), 'begruessen');
};

const EINFACH: Record<string, { geste: Geste; s: Record<MaskottchenArt, string[]>; regel: string }> = {
  image: { geste: 'wundern', regel: 'bild', s: { pixi: ['Was ist da drauf?'], mops: ['Ein Bild. Ist da ein Keks drauf?'], boxer: ['Ein Bild! Bin ich da drauf?'] } },
  file: { geste: 'wundern', regel: 'datei', s: { pixi: ['Was steht da wohl drin?'], mops: ['Was steht da wohl drin?'], boxer: ['Aufmachen! Was ist da drin?'] } },
  mermaid: { geste: 'kratzen', regel: 'diagramm', s: { pixi: ['Ein Diagramm! Ich verstehe nur Bahnhof.'], mops: ['Pfeile überall … zu anstrengend.'], boxer: ['Pfeile! Wo geht es lang?'] } },
  calendar: { geste: 'nicken', regel: 'kalender', s: { pixi: ['Ein Kalender! Was steht an?'], mops: ['Ein Kalender. Wann ist Pause?'], boxer: ['Kalender! Wann ist Gassi?'] } },
  time: { geste: 'nicken', regel: 'zeit', s: { pixi: ['Tick, tack …'], mops: ['Tick, tack … gähn.'], boxer: ['Tick, tack! Schneller!'] } },
  htmlapp: { geste: 'staunen', regel: 'app', s: { pixi: ['Eine App! Darf ich mal drücken?'], mops: ['Eine App. Macht die Kaffee?'], boxer: ['Eine App! Drücken! Drücken!'] } },
  fluessig: { geste: 'staunen', regel: 'fluessig', s: { pixi: ['Ui, flüssige Buchstaben!'], mops: ['Flüssige Buchstaben … nicht schlecken?'], boxer: ['Flüssige Buchstaben! Schlabbern!'] } },
};

const REGELN: Record<string, Regel> = {
  note: notiz, kanban, gantt, week: woche, sheet: tabelle, bubbles, kontakt, email, minutes: protokoll, pixi: maskottchen, hund: maskottchen,
};

/** Uhrzeit-Gag, nur wenn es passt: um die Mittagszeit ab und zu „Hunger?" statt eines Kommentars */
function uhrzeit(art: MaskottchenArt, u: Umfeld): Antwort | null {
  const min = u.jetzt.getHours() * 60 + u.jetzt.getMinutes();
  if (min >= 11 * 60 + 45 && min <= 13 * 60 + 15 && u.zufall() < 0.2) {
    return A('hunger', je(art, { pixi: ['Mittag! Hunger?'], mops: ['Mittag! Leckerli?'], boxer: ['Mittag! Futter! Futter!'] }, u.zufall), 'mittag');
  }
  return null;
}

/** Was sagt dieses Maskottchen zu dieser Karte? null: nichts (Rahmen, Form, unbekannte Art) */
export function kommentieren(art: MaskottchenArt, node: AppNode, u: Umfeld): Antwort | null {
  const typ = node.type ?? '';
  const regel = REGELN[typ];
  const einfach = EINFACH[typ];
  if (!regel && !einfach) return null;
  if (typ !== 'pixi' && typ !== 'hund') { const m = uhrzeit(art, u); if (m) return m; }
  let a: Antwort | null = null;
  try { a = regel ? regel(art, node, u) : A(einfach.geste, je(art, einfach.s, u.zufall), einfach.regel); } catch { a = null; }
  if (!a) return null;
  // zur Sicherheit noch einmal: keine Adressen, Nummern, Links in der Blase
  return { ...a, text: bereinigen(a.text) };
}

/** M599: Neu aufs Board gesetzt, aber keine passende Karte daneben — das erste Lebenszeichen */
export function gruss(art: MaskottchenArt, z: () => number): Antwort {
  return A('begruessen', je(art, {
    pixi: ['Hallo! Schön hier.', 'Oh, ein neuer Platz!'],
    mops: ['Hm. Neuer Platz. Geht so.', 'Na gut, dann wohne ich jetzt hier.'],
    boxer: ['Neuer Platz! Was gibt es hier?', 'Hallo! Hallo! Wer spielt mit?'],
  }, z), 'gruss');
}

/** M599: Antwort auf den Sprechblasen-Schalter, wenn keine Karte daneben steht (bei „aus" immer) */
const SCHALTER: Record<'aus' | 'selten' | 'oefter', Record<MaskottchenArt, string[]>> = {
  oefter: { pixi: ['Ich sag jetzt öfter was.'], mops: ['Na gut, ich rede mehr.'], boxer: ['Juhu! Ich rede jetzt öfter!'] },
  selten: { pixi: ['Ich sag ab und zu was.'], mops: ['Ab und zu ein Wort. Reicht.'], boxer: ['Ab und zu was, versprochen!'] },
  aus: { pixi: ['Bin still.'], mops: ['Bin still. Endlich Ruhe.'], boxer: ['Bin still. Ganz still!'] },
};
export function schalterSatz(art: MaskottchenArt, stufe: 'aus' | 'selten' | 'oefter', z: () => number): Antwort {
  return A(stufe === 'oefter' ? 'freuen' : 'nicken', je(art, SCHALTER[stufe], z), `schalter-${stufe}`);
}
