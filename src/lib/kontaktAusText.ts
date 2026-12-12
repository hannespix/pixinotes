// M577: Kontaktdaten aus freiem Text (Notiz, erkannter Bildtext) — ohne KI, ohne Store, ohne DOM.
//
// Gleicher Leser wie Visitenkarte und Mail-Signatur (lib/visitenkarteText.ts, lib/kontaktMuster.ts), aber im
// Notiz-Modus (`visitenkarteLesen(…, { notiz: true })`): In einer Notiz steht Fließtext zwischen den Angaben, deutsche
// Hauptwörter sehen wie Namen aus. Darum hier vorher:
//   · Zeilen säubern (Aufzählungszeichen, Kästchen, Anführungszeichen) und an Kommas teilen,
//   · ganze Sätze und Überschriften („Kontakt:") weglassen,
//   · „Name:", „Firma:", „Funktion:" … als sichere Angaben lesen,
//   · einen Namen mitten in einer Zeile („Rückruf von Anna Berg") herauslösen, wenn der Vorname bekannt ist,
//   · nach Personen trennen: Ein neuer sicherer Name beginnt einen neuen Kontakt, damit zwei Personen in einer Notiz
//     nie vermischt werden.
// Unsicheres wird nicht geraten — was keinem Feld sicher gehört, fällt weg (die Notiz bleibt ja die Quelle).
import type { KontaktData } from '../types';
import { kurz, rufnummern, ziffern } from './kontaktMuster';
import { VORNAMEN, visitenkarteLesen, wieName } from './visitenkarteText';

export interface KontaktKandidat {
  /** Kurz für die Auswahl: Name, sonst Firma, sonst E-Mail oder Rufnummer */
  label: string;
  /** Zusatz für die Auswahl (Funktion · Firma) */
  unter?: string;
  felder: Partial<KontaktData>;
}

/** Enthält eine E-Mail-Adresse (ohne /g — MAIL_RE aus kontaktMuster ist global und merkt sich die Stelle) */
const HAT_MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;

const LABEL_FELD: Array<[RegExp, 'name' | 'firma' | 'funktion']> = [
  [/^(name|ansprechpartner(?:in)?|kontaktperson|person|contact)\s*:\s*/i, 'name'],
  [/^(firma|unternehmen|organisation|organization|arbeitgeber|company|behörde)\s*:\s*/i, 'firma'],
  [/^(funktion|position|rolle|stelle|job(?:titel)?|title|role)\s*:\s*/i, 'funktion'],
];
/** Bezeichnungen, deren Wert der Leser selbst erkennt — nur das Etikett fällt weg */
const LABEL_WEG = /^(adresse|anschrift|address|postanschrift)\s*:\s*/i;

const vorname = (w: string): boolean => VORNAMEN.has(w.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss'));
/** Großgeschriebenes Namenswort (auch mit Bindestrich: „Müller-Lüdenscheidt") */
const GROSS = /^\p{Lu}[\p{L}'’-]+$/u;

/** „… von Anna Berg am Montag" → „Anna Berg" (bekannter Vorname + ein bis zwei großgeschriebene Wörter) */
function nameDarin(t: string): string | null {
  const w = t.split(/\s+/);
  for (let i = 0; i < w.length - 1; i += 1) {
    const a = w[i].replace(/^[(„"']+/, '');
    if (!GROSS.test(a) || !vorname(a)) continue;
    const teil = [a];
    for (let j = i + 1; j < w.length && teil.length < 3; j += 1) {
      const x = w[j].replace(/[)“",;:.!?]+$/, '');
      if (/^(von|van|de|der|zu)$/.test(x) && j + 1 < w.length) { teil.push(x); continue; }
      if (!GROSS.test(x)) break;
      teil.push(x);
      if (x !== w[j]) break;   // Satzzeichen danach beendet den Namen
    }
    if (teil.length >= 2 && GROSS.test(teil[teil.length - 1])) return teil.join(' ');
  }
  return null;
}

/** Ein ganzer Satz (Fließtext) — gehört nicht in ein Kontaktfeld */
const istSatz = (t: string): boolean => !/@|\d{3}|www\.|https?:/i.test(t)
  && (t.split(/\s+/).length >= 6 || (/[.!?]$/.test(t) && t.split(/\s+/).length >= 4 && !/\b(gmbh|ag|kg|e\.\s?v\.|co\.)$/i.test(t)));

interface Stueck { text: string; feld?: 'name' | 'firma' | 'funktion'; name?: boolean }

/** Zeilen einer Notiz in Stücke: gesäubert, an Kommas geteilt, Sätze und Überschriften weg */
function stuecke(text: string): Stueck[] {
  const aus: Stueck[] = [];
  for (const roh of text.replace(/\r\n?/g, '\n').split('\n')) {
    let z = kurz(roh.normalize('NFC')
      .replace(/^\s*(?:[•·▪◦‣*-]|☐|☑|\d+[.)])\s+/, '')
      .replace(/^[„"“]+|[“"”]+$/g, ''));
    if (!z || z.length > 160) continue;
    if (/^[^:]{1,30}:$/.test(z)) continue;   // Überschrift „Kontakt:" ohne Wert
    let feld: Stueck['feld'];
    for (const [re, f] of LABEL_FELD) if (re.test(z)) { feld = f; z = z.replace(re, ''); break; }
    z = z.replace(LABEL_WEG, '');
    if (feld) { if (z) aus.push({ text: z, feld, name: feld === 'name' }); continue; }
    // Kommas trennen Angaben („Anna Berg, Leiterin Einkauf, Beispiel GmbH") — nicht in Rufnummern
    const teile = z.split(/\s*,\s+/);
    for (const t0 of teile) {
      const t = kurz(t0);
      if (!t || istSatz(t)) {
        // Auch in einem Satz kann ein Name stehen („Rückruf von Anna Berg wegen Angebot") — nur der wird genommen
        const n = t && nameDarin(t);
        if (n) aus.push({ text: n, name: true });
        continue;
      }
      if (wieName(t)) { aus.push({ text: t, name: vorname(t.replace(/^((dr|prof|dipl|mag|ing)\.?\s+)+/i, '').split(/\s+/)[0]) }); continue; }
      const n = !HAT_MAIL.test(t) && !rufnummern(t).length ? nameDarin(t) : null;
      if (n) {
        aus.push({ text: n, name: true });
        const rest = kurz(t.replace(n, ' ').replace(/^[\s(–-]+|[\s)–-]+$/g, ''));
        if (rest && /\p{L}{3}/u.test(rest)) aus.push({ text: rest });
        continue;
      }
      aus.push({ text: t });
    }
  }
  return aus;
}

const hatDaten = (f: Partial<KontaktData>): boolean => !!(f.name || f.emails?.length || f.telefone?.length);

/**
 * Alle Personen in einem Text — je Person ein Kandidat mit den Feldern, die sicher zu ihr gehören. Ein neuer sicherer
 * Name (bekannter Vorname oder „Name:") beginnt eine neue Person; was vor dem ersten Namen steht und keine eigene
 * Rufnummer oder E-Mail hat (z. B. die Firma darüber), gehört zur ersten Person.
 */
export function kontakteInText(text: string): KontaktKandidat[] {
  const st = stuecke(text);
  const gruppen: Stueck[][] = [];
  let akt: Stueck[] = [];
  let mitName = false;
  for (const s of st) {
    if (s.name && mitName) { gruppen.push(akt); akt = []; mitName = false; }
    akt.push(s);
    if (s.name) mitName = true;
  }
  if (akt.length) gruppen.push(akt);
  // Vorspann ohne Namen und ohne eigene Erreichbarkeit → zur ersten Person
  if (gruppen.length > 1 && !gruppen[0].some((s) => s.name)
    && !gruppen[0].some((s) => HAT_MAIL.test(s.text) || rufnummern(s.text).length)) {
    gruppen[1] = [...gruppen[0], ...gruppen[1]];
    gruppen.shift();
  }

  const aus: KontaktKandidat[] = [];
  for (const g of gruppen) {
    const sicher: Partial<KontaktData> = {};
    for (const s of g) if (s.feld && !sicher[s.feld]) sicher[s.feld] = s.text;
    const gelesen = visitenkarteLesen(g.filter((s) => !s.feld).map((s) => ({ text: s.text })), { notiz: true }).felder;
    // Ein sicherer Name aus dem Vorlauf zählt, auch wenn der Leser ihn als Zeile allein nicht nimmt
    const name = sicher.name ?? gelesen.name ?? g.find((s) => s.name && !s.feld)?.text;
    const felder: Partial<KontaktData> = { ...gelesen, ...sicher, ...(name ? { name } : {}) };
    if (!hatDaten(felder)) continue;
    const doppelt = aus.find((k) => (felder.name && k.felder.name === felder.name)
      || (felder.emails?.length && felder.emails.some((m) => k.felder.emails?.includes(m))));
    if (doppelt) {
      // Dieselbe Person zweimal genannt: Fehlendes ergänzen, nichts ersetzen
      for (const [k, v] of Object.entries(felder)) if ((doppelt.felder as Record<string, unknown>)[k] === undefined) (doppelt.felder as Record<string, unknown>)[k] = v;
      continue;
    }
    aus.push({ label: '', felder });
  }
  for (const k of aus) {
    const f = k.felder;
    k.label = f.name || f.firma || f.emails?.[0] || f.telefone?.[0]?.nummer || 'Kontakt';
    const unter = [f.funktion, f.firma !== k.label ? f.firma : '', !f.name && f.telefone?.length ? '' : f.emails?.[0] !== k.label ? f.emails?.[0] : ''].filter(Boolean).join(' · ');
    if (unter) k.unter = unter;
  }
  return aus;
}

/** Ist dies dieselbe Person? Gleicher Name (normalisiert), gleiche E-Mail oder gleiche Rufnummer */
export function gleichePerson(a: Partial<KontaktData>, b: Partial<KontaktData>, personSchluessel: (n: string) => string): boolean {
  const ma = new Set((a.emails ?? []).map((m) => m.trim().toLowerCase()).filter(Boolean));
  if ((b.emails ?? []).some((m) => ma.has(m.trim().toLowerCase()))) return true;
  const ta = new Set((a.telefone ?? []).map((t) => ziffern(t.nummer).slice(-8)).filter((x) => x.length >= 6));
  if ((b.telefone ?? []).some((t) => ta.has(ziffern(t.nummer).slice(-8)))) return true;
  const na = personSchluessel(a.name ?? ''); const nb = personSchluessel(b.name ?? '');
  return !!na && na === nb;
}
