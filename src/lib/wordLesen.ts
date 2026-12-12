// M569: Word-Datei (.docx) → Notiz-Blöcke — der Leser für die Notiz mit Word-Anbindung.
//
// Der ältere Leser (lib/docx.ts, M184) geht den Umweg über HTML und trägt deshalb nur, was der gemeinsame
// HTML-Übersetzer kennt: Links, Bilder im Fluss, Farben, Ausrichtung, verbundene Zellen und Einzüge gingen verloren.
// Für „Als Notiz übernehmen" war das hinnehmbar — die Datei-Karte wurde ersetzt, niemand schrieb zurück. Jetzt wird
// aus der Notiz wieder eine Word-Datei (lib/wordSchreiben.ts): Alles, was der Leser fallen lässt, fehlt danach in der
// Datei. Darum liest dieser hier direkt in Blöcke — und er ist das genaue Gegenstück zum Schreiber: Was der schreibt,
// liest dieser wieder genauso (Word → Notiz → Word → Notiz bleibt stehen; Prüfreihe m569 C).
//
// Zweite Aufgabe: sagen, was NICHT hinüberkommt (`verluste`). Kopf- und Fußzeilen, Fußnoten, Kommentare, nachverfolgte
// Änderungen, Felder, Textfelder, Formeln, eingebettete Objekte kennt die Notiz nicht. Das muss der Nutzer wissen,
// BEVOR aus seinem Dokument eine Notiz wird — nicht erst, wenn er die Datei weitergegeben hat.
import { ZipArchive } from './unzip';
import { EDITOR_GRUND, EDITOR_SCHRIFT } from './editorFarben';
import { EINZUG, GROESSEN, KASTEN_AUF, KASTEN_ZU, SCHRIFTEN, type WordLayout } from './wordSchreiben';

type Satz = Record<string, unknown>;
export type Block = Record<string, unknown>;
interface Stueck { type: 'text'; text: string; styles: Satz }
interface Verweis { type: 'link'; href: string; content: Stueck[] }
type Inline = Stueck | Verweis;

/** Was beim Übernehmen in die Notiz nicht mitkommt — als Kennwort (und Anzahl), der Wortlaut entsteht bei der Anzeige */
export interface WordVerlust { art: string; zahl?: number }
export interface WordGelesen {
  blocks: Block[];
  verluste: WordVerlust[];
  /** Seitenmaß, Ränder, Grundschrift — reist an der Karte mit, damit die abgeleitete Datei aussieht wie das Original */
  layout: WordLayout;
  /** Zeichen in allen eingebetteten Bildern (data:-Adressen) — für das Speicher-Budget des Aufrufers */
  bildZeichen: number;
}

const kids = (el: Element, local: string): Element[] => Array.from(el.children).filter((c) => c.localName === local);
const kid = (el: Element | null | undefined, local: string): Element | null =>
  (el ? Array.from(el.children).find((c) => c.localName === local) ?? null : null);
/** Attribut ohne Namensraum-Gefrickel lesen (w:val, r:embed, …) */
function attr(el: Element | null | undefined, local: string): string | null {
  if (!el) return null;
  for (const a of Array.from(el.attributes)) if (a.localName === local) return a.value;
  return null;
}
function tief(el: Element, local: string): Element | null {
  for (const c of Array.from(el.children)) {
    if (c.localName === local) return c;
    const t = tief(c, local);
    if (t) return t;
  }
  return null;
}
/** Schalter wie <w:b/> oder <w:b w:val="0"/> */
const an = (el: Element | null): boolean => !!el && !/^(0|false|off|none)$/i.test(attr(el, 'val') ?? '1');
const zahl = (s: string | null | undefined): number => { const n = Number(s); return Number.isFinite(n) ? n : 0; };
const xml = (text: string | null): Document | null => {
  if (!text) return null;
  try {
    const d = new DOMParser().parseFromString(text, 'application/xml');
    return d.getElementsByTagName('parsererror').length ? null : d;
  } catch { return null; }
};

const BILD_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };

/* ---------- Farben: Word kennt jede, die Notiz neun ---------- */
const HEX = /^[0-9a-f]{6}$/i;
const rueck = (t: Record<string, string>): Map<string, string> => new Map(Object.entries(t).map(([name, f]) => [f.replace('#', '').toLowerCase(), name]));
const SCHRIFT_NAME = rueck(EDITOR_SCHRIFT);
const GRUND_NAME = rueck(EDITOR_GRUND);
/**
 * Eine Word-Farbe als Farbname der Notiz. Die eigenen Farben (vom Schreiber) treffen genau; fremde gehen auf den
 * nächsten Ton — Rot bleibt Rot, auch wenn es ein anderes Rot ist. Fast Schwarz (Schrift) bzw. fast Weiß (Grund)
 * ist keine Farbe.
 */
function farbe(hex: string | null, grund: boolean): string | null {
  if (!hex || !HEX.test(hex)) return null;
  const genau = (grund ? GRUND_NAME : SCHRIFT_NAME).get(hex.toLowerCase());
  if (genau) return genau;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const hell = (max + min) / 2;
  const d = max - min;
  const satt = d === 0 ? 0 : d / (1 - Math.abs(2 * hell - 1));
  if (satt < 0.18 || d < 0.08) return grund ? (hell > 0.93 ? null : 'gray') : (hell < 0.4 ? null : 'gray');
  let ton = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  ton = (ton * 60 + 360) % 360;
  if (ton < 15 || ton >= 345) return 'red';
  if (ton < 45) return !grund && hell < 0.33 ? 'brown' : 'orange';
  if (ton < 70) return 'yellow';
  if (ton < 170) return 'green';
  if (ton < 255) return 'blue';
  if (ton < 290) return 'purple';
  return 'pink';
}
/** Die Textmarker-Farben von Word (w:highlight) */
const MARKER: Record<string, string> = {
  yellow: 'yellow', green: 'green', cyan: 'blue', magenta: 'pink', blue: 'blue', red: 'red', darkBlue: 'blue',
  darkCyan: 'blue', darkGreen: 'green', darkMagenta: 'purple', darkRed: 'red', darkYellow: 'orange', darkGray: 'gray', lightGray: 'gray',
};
const SCHRIFT_KEY = new Map<string, string>([
  ...Object.entries(SCHRIFTEN).map(([k, v]) => [v.toLowerCase(), k] as [string, string]),
  ['cambria', 'serif'], ['times new roman', 'serif'], ['courier new', 'mono'], ['cascadia mono', 'mono'], ['kalam', 'hand'], ['comic sans ms', 'hand'],
]);
/** Wingdings-Zeichen, die als Kästchen gemeint sind (w:sym) */
const WINGDINGS: Record<string, string> = { a8: KASTEN_AUF, '6f': KASTEN_AUF, '71': KASTEN_AUF, fe: KASTEN_ZU, fd: KASTEN_ZU, fc: '✓' };
const KASTEN = /^\s*([☐□❑▢⬜]|[☑☒✔✓■⬛])[  ]?/;
const KASTEN_AN = /[☑☒✔✓■⬛]/;

const ZEICHEN_SCHRIFT = /^(segoe ui symbol|segoe ui emoji|symbol|wingdings( \d)?|webdings|ms gothic|cambria math|arial unicode ms)$/i;

/** Vorlagen, die für die Notiz schlicht „Absatz" sind — alles andere mit eigenem Namen zählt als eigene Formatvorlage */
const SCHLICHT = /^(normal|standard|default|body text.*|textk.rper.*|no spacing|kein leerraum|list paragraph|listenabsatz|list( bullet| number| continue)?( \d)?|plain text|nur text|normal \(web\)|standard \(web\)|subtitle|untertitel|table.*|tabellen.*|header|footer|kopfzeile|fu.zeile|footnote text|fu.notentext|toc.*|verzeichnis.*|index.*|balloon text|sprechblasentext)$/;

interface Vorlage { name: string; basis: string | null; numId: string | null; ilvl: number | null; gliederung: number | null; fett: boolean; kursiv: boolean }
type AbsatzArt = { art: 'heading'; stufe: number } | { art: 'quote' | 'code' | 'caption' | 'absatz' } ;

/** Word-Dokument lesen: Blöcke für die Notiz, was verloren ginge, und das Seitenbild */
export async function wordLesen(buf: ArrayBuffer): Promise<WordGelesen> {
  const zip = await ZipArchive.open(buf);
  const doc = xml(await zip.text('word/document.xml'));
  if (!doc) throw new Error('Das ist keine lesbare Word-Datei (word/document.xml fehlt oder ist beschädigt).');
  const body = tief(doc.documentElement, 'body');
  if (!body) throw new Error('Das Word-Dokument enthält keinen Textkörper.');

  const verlust = new Map<string, number>();
  const merke = (art: string, n = 1): void => { if (n > 0) verlust.set(art, (verlust.get(art) ?? 0) + n); };

  /* ---------- Beziehungen: Bilder und Links ---------- */
  const bilder = new Map<string, string | null>();   // rId → data:-Adresse (null: Format, das die Notiz nicht zeigt)
  const ziele = new Map<string, string>();           // rId → Adresse
  let bildZeichen = 0;
  const rels = xml(await zip.text('word/_rels/document.xml.rels'));
  for (const r of rels ? Array.from(rels.getElementsByTagName('Relationship')) : []) {
    const typ = r.getAttribute('Type') ?? ''; const ziel = r.getAttribute('Target') ?? ''; const id = r.getAttribute('Id') ?? '';
    if (!id || !ziel) continue;
    if (/\/hyperlink$/.test(typ)) { if (/^(https?:|mailto:|tel:)/i.test(ziel.trim())) ziele.set(id, ziel.trim()); continue; }
    if (!/\/image$/.test(typ) || /^https?:/i.test(ziel) || r.getAttribute('TargetMode') === 'External') continue;
    const pfad = (ziel.startsWith('/') ? ziel.slice(1) : `word/${ziel}`).replace(/\/\.\//g, '/').replace(/^word\/\.\.\//, '');
    const mime = BILD_MIME[pfad.split('.').pop()?.toLowerCase() ?? ''];
    const url = mime ? await zip.dataUrl(pfad, mime).catch(() => null) : null;
    bilder.set(id, url);
    if (url) bildZeichen += url.length;
  }

  /* ---------- Vorlagen und Grundschrift ---------- */
  const vorlagen = new Map<string, Vorlage>();
  let grundSchrift = '';
  let grundGroesse = 0;
  const themaSchrift = async (): Promise<string> => {
    const t = xml(await zip.text('word/theme/theme1.xml'));
    return (t && attr(kid(tief(t.documentElement, 'minorFont'), 'latin'), 'typeface')) || '';
  };
  const stile = xml(await zip.text('word/styles.xml'));
  if (stile) {
    const schriftAus = async (rPr: Element | null): Promise<void> => {
      const f = kid(rPr, 'rFonts');
      const name = attr(f, 'ascii') ?? attr(f, 'hAnsi');
      if (name) grundSchrift = name;
      else if (f && /minor/i.test(attr(f, 'asciiTheme') ?? '')) grundSchrift = (await themaSchrift()) || grundSchrift;
      const g = zahl(attr(kid(rPr, 'sz'), 'val'));
      if (g) grundGroesse = g;
    };
    await schriftAus(kid(kid(kid(stile.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr'));
    for (const s of kids(stile.documentElement, 'style')) {
      const id = attr(s, 'styleId');
      if (!id) continue;
      const pPr = kid(s, 'pPr'); const numPr = kid(pPr, 'numPr'); const rPr = kid(s, 'rPr');
      const og = attr(kid(pPr, 'outlineLvl'), 'val');
      vorlagen.set(id, {
        name: (attr(kid(s, 'name'), 'val') ?? id).toLowerCase(), basis: attr(kid(s, 'basedOn'), 'val'),
        numId: attr(kid(numPr, 'numId'), 'val'), ilvl: numPr && kid(numPr, 'ilvl') ? zahl(attr(kid(numPr, 'ilvl'), 'val')) : null,
        gliederung: og === null ? null : zahl(og), fett: an(kid(rPr, 'b')), kursiv: an(kid(rPr, 'i')),
      });
      if (attr(s, 'type') === 'paragraph' && /^(1|true|on)$/i.test(attr(s, 'default') ?? '')) await schriftAus(rPr);
    }
  }
  if (!grundGroesse) grundGroesse = stile ? 20 : 22;   // Word ohne Angabe: 10 pt

  const kette = (id: string | null): Vorlage[] => {
    const aus: Vorlage[] = [];
    for (let v = id ? vorlagen.get(id) : undefined, n = 0; v && n < 12; v = v.basis ? vorlagen.get(v.basis) : undefined, n++) aus.push(v);
    return aus;
  };
  const eigeneVorlagen = new Set<string>();
  const absatzArt = (id: string | null): AbsatzArt => {
    const k = kette(id);
    for (const v of k) {
      const m = /^(?:heading|.berschrift|rubrik)\s*(\d)$/.exec(v.name);
      if (m) return { art: 'heading', stufe: Math.min(3, Math.max(1, Number(m[1]))) };
      if (/^(title|titel)$/.test(v.name)) return { art: 'heading', stufe: 1 };
      if (/^(quote|intense quote|zitat|intensives zitat|block text|blocktext)$/.test(v.name)) return { art: 'quote' };
      if (/^(code|quelltext|html preformatted|html vorformatiert|macro text|makrotext|source code)$/.test(v.name)) return { art: 'code' };
      if (/^(caption|beschriftung)$/.test(v.name)) return { art: 'caption' };
    }
    // Ohne styles.xml (schlanke Dateien): die Kennung selbst sagt es meist
    if (id && k.length === 0) {
      const m = /(?:heading|berschrift|rubrik)\s*(\d)/i.exec(id);
      if (m) return { art: 'heading', stufe: Math.min(3, Math.max(1, Number(m[1]))) };
      if (/^(title|titel)$/i.test(id)) return { art: 'heading', stufe: 1 };
    }
    const gl = k.find((v) => v.gliederung !== null)?.gliederung;
    if (gl !== null && gl !== undefined && gl <= 8) return { art: 'heading', stufe: Math.min(3, gl + 1) };
    if (k.length && !SCHLICHT.test(k[0].name)) eigeneVorlagen.add(k[0].name);
    return { art: 'absatz' };
  };

  /* ---------- Nummerierungen: numId → Zeichen je Ebene und Startwert ---------- */
  const listen = new Map<string, { arten: string[]; start: number[] }>();
  const num = xml(await zip.text('word/numbering.xml'));
  if (num) {
    const abstrakt = new Map<string, { arten: string[]; start: number[] }>();
    for (const a of kids(num.documentElement, 'abstractNum')) {
      const arten: string[] = []; const start: number[] = [];
      for (const l of kids(a, 'lvl')) {
        const i = zahl(attr(l, 'ilvl'));
        arten[i] = attr(kid(l, 'numFmt'), 'val') ?? 'bullet';
        start[i] = zahl(attr(kid(l, 'start'), 'val')) || 1;
      }
      abstrakt.set(attr(a, 'abstractNumId') ?? '', { arten, start });
    }
    for (const n of kids(num.documentElement, 'num')) {
      const a = abstrakt.get(attr(kid(n, 'abstractNumId'), 'val') ?? '');
      const id = attr(n, 'numId');
      if (!a || !id) continue;
      const start = [...a.start];
      for (const o of kids(n, 'lvlOverride')) {
        const s = kid(o, 'startOverride');
        if (s) start[zahl(attr(o, 'ilvl'))] = zahl(attr(s, 'val')) || 1;
      }
      listen.set(id, { arten: a.arten, start });
    }
  }

  /* ---------- Grundschrift: was (fast) der ganze Text ausdrücklich trägt ---------- */
  // Manche Programme (Google Docs, LibreOffice) schreiben Schrift und Größe an JEDEN Lauf statt in die Vorlage. Dann
  // ist das die Grundschrift der Datei — sonst gälte jeder Absatz als „eigene Schrift" und in der Notiz als „groß".
  const istUeberschrift = (p: Element | null): boolean => !!p && absatzArt(attr(kid(kid(p, 'pPr'), 'pStyle'), 'val')).art === 'heading';
  {
    const zaehler = new Map<string, number>();
    let gesamt = 0;
    for (const r of Array.from(body.getElementsByTagName('*')).filter((e) => e.localName === 'r')) {
      const text = kids(r, 't').reduce((n, t) => n + (t.textContent ?? '').trim().length, 0);
      if (!text) continue;
      let p: Element | null = r.parentElement;
      while (p && p.localName !== 'p') p = p.parentElement;
      if (istUeberschrift(p)) continue;
      gesamt += text;
      const rPr = kid(r, 'rPr'); const f = kid(rPr, 'rFonts');
      const schrift = attr(f, 'ascii') ?? attr(f, 'hAnsi') ?? '';
      const groesse = zahl(attr(kid(rPr, 'sz'), 'val'));
      if (schrift || groesse) { const k = `${schrift}|${groesse}`; zaehler.set(k, (zaehler.get(k) ?? 0) + text); }
    }
    for (const [k, n] of zaehler) {
      if (n < gesamt * 0.6) continue;
      const [sch, g] = k.split('|');
      if (sch) grundSchrift = sch;
      if (Number(g)) grundGroesse = Number(g);
    }
  }

  /* ---------- Zeichen: ein Lauf (w:r) → Stück mit Stilen ---------- */
  let fremdeSchrift = false;
  interface Zustand { href: string | null; ueberschrift: boolean }
  const laufStile = (rPr: Element | null, z: Zustand): Satz => {
    const st: Satz = {};
    if (!rPr) return st;
    if (attr(kid(rPr, 'rStyle'), 'val') === 'InlineCode') st.code = true;
    if (an(kid(rPr, 'b'))) st.bold = true;
    if (an(kid(rPr, 'i'))) st.italic = true;
    if (an(kid(rPr, 'strike')) || an(kid(rPr, 'dstrike'))) st.strike = true;
    // In einem Link sind Blau und Unterstrich die Vorlage „Hyperlink", keine eigene Auszeichnung
    if (!z.href && an(kid(rPr, 'u'))) st.underline = true;
    const tc = z.href ? null : farbe(attr(kid(rPr, 'color'), 'val'), false);
    if (tc) st.textColor = tc;
    const marker = attr(kid(rPr, 'highlight'), 'val');
    const bc = st.code ? null : farbe(attr(kid(rPr, 'shd'), 'fill'), true) ?? (marker ? MARKER[marker] ?? null : null);
    if (bc) st.backgroundColor = bc;
    if (/super|sub/.test(attr(kid(rPr, 'vertAlign'), 'val') ?? '')) merke('hochtief');
    if (st.code || z.ueberschrift) return st;   // Überschriften haben ihre eigene Größe, Quelltext seine eigene Schrift
    // Größe: die Notiz kennt vier Stufen — was dazwischen liegt, rückt auf die nächste (und zählt als Verlust)
    const groesse = zahl(attr(kid(rPr, 'sz'), 'val'));
    if (groesse) {
      const v = groesse / grundGroesse;
      const stufe = v <= 0.92 ? 'klein' : v >= 1.5 ? 'riesig' : v >= 1.17 ? 'gross' : null;
      if (stufe) st.textSize = stufe;
      if (Math.abs(v - (stufe ? GROESSEN[stufe] : 1)) > 0.04) fremdeSchrift = true;
    }
    const f = kid(rPr, 'rFonts');
    const schrift = attr(f, 'ascii') ?? attr(f, 'hAnsi') ?? '';
    if (schrift && schrift.toLowerCase() !== grundSchrift.toLowerCase()) {
      const key = SCHRIFT_KEY.get(schrift.toLowerCase());
      // Zeichen-Schriften (Kästchen, Sonderzeichen) sind keine Auszeichnung
      if (key) st.textFont = key; else if (!ZEICHEN_SCHRIFT.test(schrift)) fremdeSchrift = true;
    }
    return st;
  };

  /* ---------- Absatz: Läufe, Links, Felder, Bilder ---------- */
  interface Gelesen { inline: Inline[]; bilder: Block[]; nurUmbruch: boolean }
  const maxBildPx = (() => {
    const s = kid(body, 'sectPr'); const g = kid(s, 'pgSz'); const m = kid(s, 'pgMar');
    const breite = (zahl(attr(g, 'w')) || 11906) - (zahl(attr(m, 'left')) || 1417) - (zahl(attr(m, 'right')) || 1417);
    return Math.max(120, Math.floor(Math.max(2000, breite) / 15));
  })();

  const absatzInhalt = (p: Element, ueberschrift: boolean, inZelle: boolean): Gelesen => {
    const roh: Array<{ text: string; stile: Satz; href: string | null }> = [];
    const bildBloecke: Block[] = [];
    let umbruch = false; let anderes = false;
    /** Felder: zwischen „begin" und „separate" steht die Anweisung, danach das Ergebnis; HYPERLINK-Felder sind Links */
    const felder: Array<{ anweisung: string; ergebnis: boolean; href: string | null }> = [];
    const feldHref = (): string | null => { for (let i = felder.length - 1; i >= 0; i--) if (felder[i].href) return felder[i].href; return null; };
    const hrefAus = (anweisung: string): string | null => {
      const m = /^\s*HYPERLINK\s+"([^"]+)"/i.exec(anweisung);
      return m && /^(https?:|mailto:|tel:)/i.test(m[1]) ? m[1] : null;
    };
    const bildVon = (c: Element): void => {
      const blip = tief(c, 'blip') ?? tief(c, 'imagedata');
      const rid = attr(blip, 'embed') ?? attr(blip, 'id') ?? attr(blip, 'link');
      if (!blip || !rid) return;   // Form, Textfeld, Diagramm — zählt die Bestandsaufnahme unten
      const url = bilder.get(rid);
      if (!url) { merke('bilder'); return; }
      if (inZelle) { merke('zellbilder'); return; }
      const ext = tief(c, 'extent');
      const breite = Math.round(zahl(attr(ext, 'cx')) / 9525);
      const name = attr(tief(c, 'docPr'), 'descr') || '';
      bildBloecke.push({ type: 'image', props: { url, ...(breite > 0 ? { previewWidth: Math.max(8, Math.min(maxBildPx, breite)) } : {}), ...(name ? { name } : {}) } });
    };
    const lauf = (r: Element, href: string | null): void => {
      const rPr = kid(r, 'rPr');
      let text = '';
      for (const c of Array.from(r.children)) {
        const n = c.localName;
        if (n === 'fldChar') {
          const t = attr(c, 'fldCharType');
          if (t === 'begin') felder.push({ anweisung: '', ergebnis: false, href: null });
          else if (t === 'separate') { const f = felder[felder.length - 1]; if (f) { f.ergebnis = true; f.href = hrefAus(f.anweisung); if (!f.href) merke('felder'); } }
          else if (t === 'end') { const f = felder.pop(); if (f && !f.ergebnis && !hrefAus(f.anweisung)) merke('felder'); }
          continue;
        }
        if (n === 'instrText') { const f = felder[felder.length - 1]; if (f) f.anweisung += c.textContent ?? ''; continue; }
        if (felder.length && !felder[felder.length - 1].ergebnis) continue;   // noch in der Anweisung
        if (n === 't') text += c.textContent ?? '';
        else if (n === 'tab' || n === 'ptab') text += '\t';
        else if (n === 'br') { if (/^(page|column)$/.test(attr(c, 'type') ?? '')) umbruch = true; else text += '\n'; }
        else if (n === 'cr') text += '\n';
        else if (n === 'noBreakHyphen') text += '‑';
        else if (n === 'sym') {
          const z = (attr(c, 'char') ?? '').toLowerCase().slice(-2);
          text += /wingdings/i.test(attr(c, 'font') ?? '') ? WINGDINGS[z] ?? '' : (z ? String.fromCharCode(parseInt(z, 16) & 0xff) : '');
        } else if (n === 'drawing' || n === 'pict' || n === 'object') { bildVon(c); anderes = true; }
        else if (n === 'AlternateContent') { const w = kid(c, 'Choice') ?? kid(c, 'Fallback'); if (w) bildVon(w); anderes = true; }
        else if (n === 'footnoteReference' || n === 'endnoteReference' || n === 'commentReference') anderes = true;
      }
      if (!text) return;
      const h = href ?? feldHref();
      roh.push({ text, stile: laufStile(rPr, { href: h, ueberschrift }), href: h });
    };
    const geh = (el: Element, href: string | null): void => {
      for (const c of Array.from(el.children)) {
        const n = c.localName;
        if (n === 'r') lauf(c, href);
        else if (n === 'hyperlink') geh(c, ziele.get(attr(c, 'id') ?? '') ?? href);
        else if (n === 'fldSimple') { const h = hrefAus(attr(c, 'instr') ?? ''); if (!h) merke('felder'); geh(c, h ?? href); }
        // Eingefügtes (nachverfolgt) gilt als angenommen, Gelöschtes (w:del) als gelöscht
        else if (n === 'ins' || n === 'moveTo' || n === 'sdt' || n === 'sdtContent' || n === 'smartTag' || n === 'customXml') geh(c, href);
        else if (n === 'oMath' || n === 'oMathPara') { merke('formeln'); anderes = true; }
      }
    };
    geh(p, null);

    // Nachbarn mit gleichem Stil und Ziel verschmelzen; aufeinanderfolgende Stücke eines Ziels werden EIN Link
    const inline: Inline[] = [];
    const gleich = (a: Satz, b: Satz): boolean => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
    for (const s of roh) {
      const stueck: Stueck = { type: 'text', text: s.text, styles: s.stile };
      const letzter = inline[inline.length - 1];
      if (s.href) {
        if (letzter?.type === 'link' && letzter.href === s.href) {
          const l = letzter.content[letzter.content.length - 1];
          if (l && gleich(l.styles, stueck.styles)) l.text += stueck.text; else letzter.content.push(stueck);
        } else inline.push({ type: 'link', href: s.href, content: [stueck] });
      } else if (letzter?.type === 'text' && gleich(letzter.styles, stueck.styles)) letzter.text += stueck.text;
      else inline.push(stueck);
    }
    return { inline, bilder: bildBloecke, nurUmbruch: umbruch && !inline.length && !bildBloecke.length && !anderes };
  };

  const klartext = (inline: Inline[]): string => inline.map((s) => (s.type === 'link' ? s.content.map((t) => t.text).join('') : s.text)).join('');
  /** Inline-Inhalt in der schlanken Form der Notiz: Text, solange nichts ausgezeichnet ist */
  const inhalt = (inline: Inline[]): string | Inline[] =>
    (inline.every((s) => s.type === 'text' && Object.keys(s.styles).length === 0) ? klartext(inline) : inline);
  /** Das Kästchen am Zeilenanfang abnehmen (es steht im ersten Stück) */
  const ohneKasten = (inline: Inline[]): Inline[] => {
    const aus = inline.map((s) => (s.type === 'link' ? { ...s, content: s.content.map((t) => ({ ...t })) } : { ...s }));
    const erstes = aus[0]?.type === 'link' ? aus[0].content[0] : aus[0] as Stueck | undefined;
    if (erstes) erstes.text = erstes.text.replace(KASTEN, '');
    return aus.filter((s) => (s.type === 'link' ? s.content.some((t) => t.text) : s.text)).map((s) => (s.type === 'link' ? { ...s, content: s.content.filter((t) => t.text) } : s));
  };

  /* ---------- Rumpf: flache Liste (Tiefe, Block) → Baum ---------- */
  const flach: Array<{ tiefe: number; block: Block; code?: boolean }> = [];

  const ausrichtung = (pPr: Element | null): string | null => {
    const jc = attr(kid(pPr, 'jc'), 'val');
    return jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : jc === 'both' || jc === 'distribute' ? 'justify' : null;
  };

  const absatz = (p: Element): void => {
    const pPr = kid(p, 'pPr');
    const stilId = attr(kid(pPr, 'pStyle'), 'val');
    const art = absatzArt(stilId);
    const g = absatzInhalt(p, art.art === 'heading', false);
    if (g.nurUmbruch) return;                                     // ein Absatz, der nur die Seite wechselt
    if (kid(pPr, 'sectPr') && !g.inline.length && !g.bilder.length) return;   // Abschnittswechsel ohne Inhalt

    const numPr = kid(pPr, 'numPr');
    const ausVorlage = kette(stilId).find((v) => v.numId !== null);
    const numId = numPr ? attr(kid(numPr, 'numId'), 'val') : ausVorlage?.numId ?? null;
    const ilvl = numPr && kid(numPr, 'ilvl') ? zahl(attr(kid(numPr, 'ilvl'), 'val')) : (ausVorlage?.ilvl ?? kette(stilId).find((v) => v.ilvl !== null)?.ilvl ?? 0);
    const ind = kid(pPr, 'ind');
    const links = zahl(attr(ind, 'left') ?? attr(ind, 'start')) - zahl(attr(ind, 'hanging'));
    const istListe = !!numId && numId !== '0' && art.art !== 'heading';
    // Die eingebauten Vorlagen „List Bullet 2", „Listennummer 3" … stehen auf Ebene 0 einer eigenen Liste und rücken nur
    // über ihren Einzug ein — gemeint ist die Unterebene, die ihr Name nennt.
    const nachName = istListe && !ilvl ? /^(?:list(?: bullet| number)?|aufzählungszeichen|listennummer|liste)\s+([2-5])$/i.exec(kette(stilId)[0]?.name ?? '') : null;
    const tiefe = istListe ? (nachName ? Number(nachName[1]) - 1 : ilvl) : Math.max(0, Math.round(links / EINZUG));

    const props: Satz = {};
    const a = ausrichtung(pPr);
    if (a) props.textAlignment = a;
    const fuellung = farbe(attr(kid(pPr, 'shd'), 'fill'), true);
    if (fuellung && art.art !== 'code') props.backgroundColor = fuellung;
    const blockFarbe = farbe(attr(kid(kid(pPr, 'rPr'), 'color'), 'val'), false);
    let inline = g.inline;
    if (blockFarbe) {
      // Die Farbe der Absatzmarke ist die Farbe des Blocks; Stücke in derselben Farbe tragen sie nicht noch einmal
      props.textColor = blockFarbe;
      const ohne = (s: Stueck): Stueck => { if (s.styles.textColor !== blockFarbe) return s; const { textColor: _t, ...rest } = s.styles; return { ...s, styles: rest }; };
      inline = inline.map((s) => (s.type === 'link' ? { ...s, content: s.content.map(ohne) } : ohne(s)));
    }
    const text = klartext(inline);
    const mit = (type: string, mehr: Satz = {}, c: string | Inline[] = inhalt(inline)): Block => {
      const pr = { ...mehr, ...props };
      return { type, ...(Object.keys(pr).length ? { props: pr } : {}), content: c };
    };

    if (text || !g.bilder.length) {
      if (art.art === 'code') {
        // Quelltext: aufeinanderfolgende Zeilen sind EIN Block (Word-Dateien anderer Programme schreiben je Zeile einen Absatz)
        const vor = flach[flach.length - 1];
        if (vor?.code && vor.tiefe === tiefe) vor.block.content = `${vor.block.content as string}\n${text}`;
        else flach.push({ tiefe, block: { type: 'codeBlock', content: text }, code: true });
      } else if (art.art === 'caption' && flach[flach.length - 1]?.block.type === 'image' && !g.bilder.length) {
        const bild = flach[flach.length - 1].block;
        bild.props = { ...(bild.props as Satz), caption: text };
      } else if (KASTEN.test(text) && art.art !== 'heading') {
        flach.push({ tiefe, block: mit('checkListItem', { checked: KASTEN_AN.test(KASTEN.exec(text)![1]) }, inhalt(ohneKasten(inline))) });
      } else if (istListe) {
        const l = listen.get(numId!);
        const zeichen = l?.arten[ilvl] ?? l?.arten[0] ?? 'bullet';
        const nummer = !(zeichen === 'bullet' || zeichen === 'none');
        const start = nummer ? (l?.start[ilvl] ?? 1) : 1;
        // Der Startwert gilt für den ERSTEN Punkt einer Liste — ob dieser der erste ist, klärt der Baum unten (`_num`)
        flach.push({ tiefe, block: { ...mit(nummer ? 'numberedListItem' : 'bulletListItem'), _num: nummer ? `${numId}/${ilvl}/${start}` : undefined } });
      } else if (art.art === 'heading') flach.push({ tiefe, block: mit('heading', { level: art.stufe }) });
      else if (art.art === 'quote') flach.push({ tiefe, block: mit('quote') });
      else flach.push({ tiefe, block: mit('paragraph') });
    }
    for (const b of g.bilder) {
      if (a) b.props = { ...(b.props as Satz), textAlignment: a };
      flach.push({ tiefe, block: b });
    }
  };

  const zellText = (tc: Element): { inline: Inline[]; ausrichtung: string | null } => {
    const aus: Inline[] = [];
    let richtung: string | null = null;
    let erster = true;
    const anhaengen = (teile: Inline[]): void => {
      if (!erster) {
        const l = aus[aus.length - 1];
        if (l?.type === 'text' && Object.keys(l.styles).length === 0) l.text += '\n'; else aus.push({ type: 'text', text: '\n', styles: {} });
      }
      erster = false;
      for (const t of teile) {
        const l = aus[aus.length - 1];
        if (t.type === 'text' && l?.type === 'text' && JSON.stringify(l.styles) === JSON.stringify(t.styles)) l.text += t.text; else aus.push(t);
      }
    };
    for (const c of Array.from(tc.children)) {
      if (c.localName === 'p') {
        const g = absatzInhalt(c, false, true);
        if (g.nurUmbruch) continue;
        if (erster) richtung = ausrichtung(kid(c, 'pPr'));
        anhaengen(g.inline);
      } else if (c.localName === 'tbl') {
        // Tabelle in der Zelle: Die Notiz kennt das nicht — der Text bleibt, die Form nicht
        merke('tabellen');
        const zeilen = kids(c, 'tr').map((tr) => kids(tr, 'tc').map((z) => klartext(zellText(z).inline).replace(/\n/g, ' ')).join(' | '));
        anhaengen([{ type: 'text', text: zeilen.join('\n'), styles: {} }]);
      } else if (c.localName === 'sdt') { const innen = kid(c, 'sdtContent'); if (innen) { const z = zellText(innen); anhaengen(z.inline); } }
    }
    // ein einzelner leerer Absatz ist eine leere Zelle
    while (aus.length && aus[aus.length - 1].type === 'text' && (aus[aus.length - 1] as Stueck).text === '') aus.pop();
    return { inline: aus, ausrichtung: richtung };
  };

  const tabelle = (tbl: Element): void => {
    interface Zelle { inline: Inline[]; colspan: number; rowspan: number; fuellung: string | null; ausrichtung: string | null }
    const zeilen: Zelle[][] = [];
    const offen = new Map<number, Zelle>();   // Rasterspalte → Zelle, die von oben weiterläuft
    let kopf = 0; let kopfZu = false;
    let breiteMax = 0;
    for (const tr of kids(tbl, 'tr')) {
      const trPr = kid(tr, 'trPr');
      if (!kopfZu && an(kid(trPr, 'tblHeader'))) kopf += 1; else kopfZu = true;
      const reihe: Zelle[] = [];
      let s = zahl(attr(kid(trPr, 'gridBefore'), 'val'));
      for (let i = 0; i < s; i++) reihe.push({ inline: [], colspan: 1, rowspan: 1, fuellung: null, ausrichtung: null });
      for (const tc of kids(tr, 'tc')) {
        const tcPr = kid(tc, 'tcPr');
        const breit = Math.max(1, zahl(attr(kid(tcPr, 'gridSpan'), 'val')) || 1);
        const vm = kid(tcPr, 'vMerge');
        if (vm && attr(vm, 'val') !== 'restart' && offen.get(s)) { offen.get(s)!.rowspan += 1; s += breit; continue; }
        const z = zellText(tc);
        const zelle: Zelle = { inline: z.inline, colspan: breit, rowspan: 1, fuellung: farbe(attr(kid(tcPr, 'shd'), 'fill'), true), ausrichtung: z.ausrichtung };
        if (vm) offen.set(s, zelle); else offen.delete(s);
        reihe.push(zelle);
        s += breit;
      }
      breiteMax = Math.max(breiteMax, s);
      zeilen.push(reihe);
    }
    if (!zeilen.length || !breiteMax) return;
    const besonders = zeilen.some((r) => r.some((z) => z.colspan > 1 || z.rowspan > 1 || z.fuellung || z.ausrichtung));
    const leer = (): unknown => (besonders ? { type: 'tableCell', props: {}, content: [] } : []);
    const rows = zeilen.map((r, ri) => {
      const cells: unknown[] = r.map((z) => {
        if (!besonders) return z.inline;
        const props: Satz = {};
        if (z.colspan > 1) props.colspan = z.colspan;
        if (z.rowspan > 1) props.rowspan = z.rowspan;
        if (z.fuellung) props.backgroundColor = z.fuellung;
        if (z.ausrichtung) props.textAlignment = z.ausrichtung;
        return { type: 'tableCell', props, content: z.inline };
      });
      // Auf gleiche Spaltenzahl auffüllen — ungleiche Zeilen lehnt der Editor ab. Zellen, die von oben weiterlaufen, zählen mit.
      let belegt = r.reduce((n, z) => n + z.colspan, 0);
      for (let vor = 0; vor < ri; vor++) for (const z of zeilen[vor]) if (z.rowspan > ri - vor) belegt += z.colspan;
      for (; belegt < breiteMax; belegt++) cells.push(leer());
      return { cells };
    });
    const tblInd = kid(kid(tbl, 'tblPr'), 'tblInd');
    const tiefe = attr(tblInd, 'type') === 'dxa' || !attr(tblInd, 'type') ? Math.max(0, Math.round(zahl(attr(tblInd, 'w')) / EINZUG)) : 0;
    // Spaltenbreiten nur, wenn sie sich unterscheiden (gleich breite Spalten verteilt die Notiz selbst); nie breiter als der Satz
    const gitter = kid(tbl, 'tblGrid');
    const raster = (gitter ? kids(gitter, 'gridCol') : []).map((g) => zahl(attr(g, 'w')));
    let weiten: number[] | null = null;
    if (raster.length === breiteMax && raster.every((w) => w > 0) && Math.max(...raster) - Math.min(...raster) > 0.03 * Math.max(...raster)) {
      const px = raster.map((w) => w / 15);
      const summe = px.reduce((a, c) => a + c, 0);
      const f = summe > maxBildPx ? maxBildPx / summe : 1;
      weiten = px.map((w) => Math.max(20, Math.round(w * f)));
    }
    flach.push({ tiefe, block: { type: 'table', content: { type: 'tableContent', ...(kopf > 0 && kopf < zeilen.length ? { headerRows: kopf } : {}), ...(weiten ? { columnWidths: weiten } : {}), rows } } });
  };

  const rumpf = (el: Element): void => {
    for (const c of Array.from(el.children)) {
      const n = c.localName;
      if (n === 'p') absatz(c);
      else if (n === 'tbl') tabelle(c);
      else if (n === 'sdt' || n === 'sdtContent' || n === 'customXml' || n === 'ins' || n === 'moveTo') rumpf(c);
      else if (n === 'altChunk') merke('objekte');
    }
  };
  rumpf(body);

  // Baum: Ein Block hängt unter dem letzten Block mit geringerer Tiefe; Tabellen, Bilder und Quelltext tragen keine Kinder
  const blocks: Block[] = [];
  const stapel: Array<{ tiefe: number; block: Block }> = [];
  for (const f of flach) {
    while (stapel.length && stapel[stapel.length - 1].tiefe >= f.tiefe) stapel.pop();
    const eltern = stapel[stapel.length - 1];
    if (eltern) ((eltern.block.children ??= []) as Block[]).push(f.block);
    else blocks.push(f.block);
    if (!['table', 'image', 'codeBlock'].includes(f.block.type as string)) stapel.push({ tiefe: eltern ? Math.min(f.tiefe, eltern.tiefe + 1) : 0, block: f.block });
  }
  // Startwert einer Nummernliste: nur am ersten Punkt eines Laufs (aufeinanderfolgende Punkte derselben Ebene)
  const startSetzen = (liste: Block[]): void => {
    let vor: Block | null = null;
    for (const b of liste) {
      const marke = b._num as string | undefined;
      delete b._num;
      if (marke && vor?.type !== 'numberedListItem') {
        const start = Number(marke.split('/')[2]);
        if (start > 1) b.props = { ...(b.props as Satz ?? {}), start };
      }
      vor = b;
      if (Array.isArray(b.children)) startSetzen(b.children as Block[]);
    }
  };
  startSetzen(blocks);
  // Leere Absätze am Ende sind in Word Gewohnheit, in der Notiz nur der Schreibplatz
  while (blocks.length && blocks[blocks.length - 1].type === 'paragraph' && !blocks[blocks.length - 1].content && !blocks[blocks.length - 1].children) blocks.pop();

  if (fremdeSchrift || eigeneVorlagen.size) merke('schrift');

  /* ---------- Bestandsaufnahme: was die Notiz nicht kennt ---------- */
  // Elemente des Textes zählen nur im Namensraum von Word — `moveTo` und `ins` gibt es auch in Zeichnungen
  const W_NS = /wordprocessingml\/2006\/main$/;
  const namen = new Map<string, number>();
  for (const e of Array.from(doc.getElementsByTagName('*'))) {
    const k = W_NS.test(e.namespaceURI ?? '') ? `w:${e.localName}` : e.localName;
    namen.set(k, (namen.get(k) ?? 0) + 1);
  }
  const hat = (...n: string[]): number => n.reduce((s2, k) => s2 + (namen.get(k) ?? 0), 0);
  const teile = zip.names;
  const mitInhalt = async (muster: RegExp): Promise<boolean> => {
    for (const name of teile.filter((t) => muster.test(t))) {
      const d = xml(await zip.text(name));
      if (!d) continue;
      if (Array.from(d.getElementsByTagName('*')).some((e) => (e.localName === 't' && (e.textContent ?? '').trim()) || e.localName === 'blip' || e.localName === 'imagedata' || e.localName === 'fldSimple' || e.localName === 'instrText')) return true;
    }
    return false;
  };
  if (await mitInhalt(/^word\/(header|footer)\d*\.xml$/)) merke('kopf');
  const noten = async (datei: string, element: string): Promise<number> => {
    const d = xml(await zip.text(datei));
    return d ? kids(d.documentElement, element).filter((n) => !attr(n, 'type') || attr(n, 'type') === 'normal').length : 0;
  };
  merke('fussnoten', hat('w:footnoteReference', 'w:endnoteReference') ? (await noten('word/footnotes.xml', 'footnote')) + (await noten('word/endnotes.xml', 'endnote')) || hat('w:footnoteReference', 'w:endnoteReference') : 0);
  merke('kommentare', hat('w:commentReference') ? (await noten('word/comments.xml', 'comment')) || hat('w:commentReference') : 0);
  if (hat('w:ins', 'w:del', 'w:moveFrom', 'w:moveTo', 'w:rPrChange', 'w:pPrChange')) merke('aenderungen');
  if (hat('w:txbxContent', 'wsp', 'wgp', 'wpc', 'textbox')) merke('textfelder');
  if (hat('chart', 'relIds', 'OLEObject', 'w:object', 'w:control')) merke('objekte');
  const abschnitte = Array.from(doc.getElementsByTagName('*')).filter((e) => e.localName === 'sectPr');
  if (abschnitte.length > 1 || abschnitte.some((s) => zahl(attr(kid(s, 'cols'), 'num')) > 1)) merke('spalten');

  const letzter = kid(body, 'sectPr');
  const g = kid(letzter, 'pgSz'); const m = kid(letzter, 'pgMar');
  const layout: WordLayout = {};
  if (zahl(attr(g, 'w')) > 0 && zahl(attr(g, 'h')) > 0) layout.seite = [zahl(attr(g, 'w')), zahl(attr(g, 'h'))];
  if (m) layout.rand = [zahl(attr(m, 'top')), zahl(attr(m, 'right')), zahl(attr(m, 'bottom')), zahl(attr(m, 'left'))].map((n) => Math.max(0, Math.round(n))) as [number, number, number, number];
  if (grundSchrift) layout.schrift = grundSchrift;
  if (grundGroesse) layout.groesse = grundGroesse;

  // Feste Reihenfolge — dieselbe Datei nennt auf jedem Gerät dieselbe Liste
  const REIHE = ['kopf', 'fussnoten', 'kommentare', 'aenderungen', 'felder', 'textfelder', 'objekte', 'formeln', 'bilder', 'zellbilder', 'tabellen', 'spalten', 'hochtief', 'schrift'];
  const ZAEHLBAR = new Set(['fussnoten', 'kommentare', 'bilder', 'zellbilder']);
  const verluste = REIHE.filter((a) => verlust.has(a)).map((a) => (ZAEHLBAR.has(a) ? { art: a, zahl: verlust.get(a)! } : { art: a }));
  return { blocks, verluste, layout, bildZeichen };
}
