// M568: Bilder und Dateien von außen — was ein verbundenes KI-Programm über die Schnittstelle auf ein Board legt.
//
// Ein KI-Programm kann einem Werkzeug nur übergeben, was es selbst als Argument schreibt. Darum gibt es mehrere Wege
// zum Inhalt (Text, Base64, Adresse, Upload in zwei Schritten, lokal ein Pfad) — und EINE Prüfung dahinter, gleich für
// alle Wege: Typ aus der Endung des Namens (feste Liste), die ersten Bytes müssen dazu passen, Größe begrenzt, SVG ohne
// Skript. Heraus kommt genau das, was die App selbst anlegt, wenn ein Mensch eine Datei aufs Board zieht
// (lib/importFiles.ts): eine Bild-Karte mit eingebettetem Bild oder eine Datei-Karte, deren Inhalt als Anhang reist.
//
// Ohne Node-Module: Diese Datei gehört auch zum Server für draußen (Edge Function, Deno).

/* ─────────────────────────── Grenzen ─────────────────────────── */

/** Bis hierhin (Bytes) liegt ein Bild als data-Adresse in der Karte — wie in der App (lib/image.ts MAX_RAW_BYTES);
 *  größere Bilder werden, wie dort bei vollem Speicher (M303), eine Datei-Karte, die das Bild zeigt (M392). */
export const BILD_EINBETTEN_MAX = 400_000;
/** Bis hierhin (Bytes) steht der Inhalt einer Datei-Karte zusätzlich im Board — dann reist er auch über Teilen-Link
 *  und Export mit. Die App bettet bis 1,5 MB ein; der Server ist sparsamer, er schreibt bei jeder Änderung das ganze Board. */
export const DATEI_EINBETTEN_MAX = 300_000;
/** Ist das Board (als JSON, mit allen Bildern) schon so groß, wird nichts mehr eingebettet — das Bild wird eine Datei-Karte,
 *  sein Inhalt liegt im Dateispeicher. Die App bettet seit M576 bis 5 Mio. Zeichen je Board ein (store/ablageIdb.ts
 *  BOARD_BUDGET); der Server bleibt darunter, weil er bei jeder Änderung das ganze Board schreibt. Die Tabelle des Kontos
 *  nimmt höchstens 6 MiB je Board (M581, kontoSpeicher.ts prüft das vor dem Schreiben). */
export const BOARD_EINBETTEN_MAX = 3_000_000;
/** Text, den das Modell selbst schreibt (Zeichen) */
export const TEXT_MAX = 1_000_000;
/** Base64: so groß darf die Datei sein (Bytes) — jedes Zeichen kostet das Modell Kontext, mehr ist nicht brauchbar */
export const BASE64_MAX = 1024 * 1024;
/** Von einer Adresse geholt (Bytes) — gezählt beim Lesen, nicht erst danach */
export const ADRESSE_MAX = 20 * 1024 * 1024;
/** Zeit für das Holen von einer Adresse, alles zusammen (ms) */
export const ADRESSE_ZEIT_MS = 20_000;
/** So oft darf eine Adresse weiterleiten */
export const ADRESSE_SPRUENGE = 3;
/** Ein SVG wird ganz gelesen und geprüft — auch wenn es über den Upload in zwei Schritten kam */
export const SVG_MAX = 5 * 1024 * 1024;
/** Titel einer Karte */
const TITEL_MAX = 120;

/* ─────────────────────────── Typen ─────────────────────────── */

type Magie = (b: Uint8Array) => boolean;
const beginnt = (...zahlen: number[]): Magie => (b) => zahlen.every((z, i) => b[i] === z);
const ascii = (text: string, ab = 0): Magie => (b) => [...text].every((c, i) => b[ab + i] === c.charCodeAt(0));
const eins = (...m: Magie[]): Magie => (b) => m.some((f) => f(b));
const ZIP = eins(beginnt(0x50, 0x4b, 0x03, 0x04), beginnt(0x50, 0x4b, 0x05, 0x06));
const FTYP = ascii('ftyp', 4);
const OGG = ascii('OggS');

interface Typ { mime: string; art: 'bild' | 'text' | 'binaer'; magie?: Magie; was: string }
const t = (mime: string, art: Typ['art'], was: string, magie?: Magie): Typ => ({ mime, art, was, magie });

/**
 * Was angenommen wird — nach der Endung des Namens. Bewusst eine feste Liste: Bilder, die die App als Bild zeigt;
 * Dokumente, Text, Ton, Film und Archive, die sie als Datei-Karte führt. Nicht dabei: HTML (dafür gibt es die
 * HTML-App mit ihrem abgeschotteten Rahmen), Programme und Skripte, die ein Doppelklick startet, Office-Formate mit
 * Makros. Ein Mensch darf in der App jede Datei ablegen — ein Programm von außen nur, was hier steht.
 */
const TYPEN: Record<string, Typ> = {
  // Bilder, die jede Fassung der App als Bild zeigt
  png: t('image/png', 'bild', 'PNG-Bild', beginnt(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)),
  jpg: t('image/jpeg', 'bild', 'JPEG-Bild', beginnt(0xff, 0xd8, 0xff)),
  jpeg: t('image/jpeg', 'bild', 'JPEG-Bild', beginnt(0xff, 0xd8, 0xff)),
  gif: t('image/gif', 'bild', 'GIF-Bild', eins(ascii('GIF87a'), ascii('GIF89a'))),
  webp: t('image/webp', 'bild', 'WebP-Bild', (b) => ascii('RIFF')(b) && ascii('WEBP', 8)(b)),
  svg: t('image/svg+xml', 'bild', 'SVG-Grafik'),
  // Dokumente
  pdf: t('application/pdf', 'binaer', 'PDF', ascii('%PDF-')),
  docx: t('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'binaer', 'Word-Dokument', ZIP),
  xlsx: t('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'binaer', 'Excel-Tabelle', ZIP),
  pptx: t('application/vnd.openxmlformats-officedocument.presentationml.presentation', 'binaer', 'PowerPoint-Datei', ZIP),
  odt: t('application/vnd.oasis.opendocument.text', 'binaer', 'OpenDocument-Text', ZIP),
  ods: t('application/vnd.oasis.opendocument.spreadsheet', 'binaer', 'OpenDocument-Tabelle', ZIP),
  odp: t('application/vnd.oasis.opendocument.presentation', 'binaer', 'OpenDocument-Präsentation', ZIP),
  epub: t('application/epub+zip', 'binaer', 'E-Book', ZIP),
  rtf: t('application/rtf', 'binaer', 'RTF-Dokument', ascii('{\\rtf')),
  // Text — auch Quellcode: Die App zeigt ihn als Text und führt nichts davon aus
  txt: t('text/plain', 'text', 'Text'), md: t('text/markdown', 'text', 'Markdown'), markdown: t('text/markdown', 'text', 'Markdown'),
  csv: t('text/csv', 'text', 'CSV'), tsv: t('text/tab-separated-values', 'text', 'TSV'), log: t('text/plain', 'text', 'Text'),
  json: t('application/json', 'text', 'JSON'), geojson: t('application/geo+json', 'text', 'GeoJSON'), xml: t('application/xml', 'text', 'XML'),
  yaml: t('text/yaml', 'text', 'YAML'), yml: t('text/yaml', 'text', 'YAML'), toml: t('text/plain', 'text', 'TOML'),
  ini: t('text/plain', 'text', 'Text'), conf: t('text/plain', 'text', 'Text'), cfg: t('text/plain', 'text', 'Text'),
  srt: t('text/plain', 'text', 'Untertitel'), vtt: t('text/vtt', 'text', 'Untertitel'), sql: t('text/plain', 'text', 'SQL'),
  ics: t('text/calendar', 'text', 'Kalender-Datei'), vcf: t('text/vcard', 'text', 'Kontakt-Datei'),
  gpx: t('application/gpx+xml', 'text', 'GPX'), kml: t('application/vnd.google-earth.kml+xml', 'text', 'KML'),
  py: t('text/plain', 'text', 'Quelltext'), js: t('text/plain', 'text', 'Quelltext'), ts: t('text/plain', 'text', 'Quelltext'),
  css: t('text/plain', 'text', 'Quelltext'), sh: t('text/plain', 'text', 'Quelltext'), java: t('text/plain', 'text', 'Quelltext'),
  c: t('text/plain', 'text', 'Quelltext'), h: t('text/plain', 'text', 'Quelltext'), cpp: t('text/plain', 'text', 'Quelltext'),
  rs: t('text/plain', 'text', 'Quelltext'), go: t('text/plain', 'text', 'Quelltext'), php: t('text/plain', 'text', 'Quelltext'),
  rb: t('text/plain', 'text', 'Quelltext'),
  // Ton und Film
  mp3: t('audio/mpeg', 'binaer', 'MP3', eins(ascii('ID3'), (b) => b[0] === 0xff && (b[1] & 0xe0) === 0xe0)),
  wav: t('audio/wav', 'binaer', 'WAV', (b) => ascii('RIFF')(b) && ascii('WAVE', 8)(b)),
  ogg: t('audio/ogg', 'binaer', 'Ogg', OGG), oga: t('audio/ogg', 'binaer', 'Ogg', OGG), opus: t('audio/ogg', 'binaer', 'Opus', OGG),
  flac: t('audio/flac', 'binaer', 'FLAC', ascii('fLaC')),
  m4a: t('audio/mp4', 'binaer', 'M4A', FTYP),
  mp4: t('video/mp4', 'binaer', 'MP4', FTYP), m4v: t('video/mp4', 'binaer', 'MP4', FTYP), mov: t('video/quicktime', 'binaer', 'QuickTime', FTYP),
  webm: t('video/webm', 'binaer', 'WebM', beginnt(0x1a, 0x45, 0xdf, 0xa3)), ogv: t('video/ogg', 'binaer', 'Ogg', OGG),
  // Archive
  zip: t('application/zip', 'binaer', 'ZIP-Archiv', ZIP),
  gz: t('application/gzip', 'binaer', 'gzip-Archiv', beginnt(0x1f, 0x8b)),
  '7z': t('application/x-7z-compressed', 'binaer', '7z-Archiv', beginnt(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)),
  // Bilder, die nicht jeder Browser zeigt — als Datei (die App wandelt sie beim eigenen Import um, der Server kann das nicht)
  bmp: t('image/bmp', 'binaer', 'BMP-Bild', ascii('BM')),
  tif: t('image/tiff', 'binaer', 'TIFF-Bild', eins(beginnt(0x49, 0x49, 0x2a, 0x00), beginnt(0x4d, 0x4d, 0x00, 0x2a))),
  tiff: t('image/tiff', 'binaer', 'TIFF-Bild', eins(beginnt(0x49, 0x49, 0x2a, 0x00), beginnt(0x4d, 0x4d, 0x00, 0x2a))),
  heic: t('image/heic', 'binaer', 'HEIC-Bild', FTYP), heif: t('image/heif', 'binaer', 'HEIF-Bild', FTYP), avif: t('image/avif', 'binaer', 'AVIF-Bild', FTYP),
};
/** Inhaltstyp einer Antwort → Endung, wenn die Adresse keine brauchbare nennt */
const ENDUNG_VON: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf',
  'text/csv': 'csv', 'application/json': 'json', 'text/plain': 'txt', 'text/markdown': 'md', 'application/zip': 'zip',
  'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'text/calendar': 'ics',
};
const ERLAUBT_KURZ = 'Bilder (png, jpg, gif, webp, svg), Dokumente (pdf, docx, xlsx, pptx, odt, ods, odp, epub, rtf), Text (txt, md, csv, tsv, json, xml, yaml, ics, vcf und Quelltext), Ton und Film (mp3, wav, ogg, flac, m4a, mp4, mov, webm), Archive (zip, gz, 7z)';

export const endung = (name: string): string => (/\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1] ?? '').toLowerCase();
/** Der Typ zu einem Dateinamen — oder der Grund, warum es keinen gibt */
export function typVon(name: string): Typ | { grund: string } {
  const e = endung(name);
  if (!e) return { grund: `der Name „${name}" braucht eine Endung, an der die Art der Datei zu erkennen ist (z. B. .png, .svg, .pdf, .csv)` };
  if (e === 'html' || e === 'htm' || e === 'xhtml') return { grund: 'HTML wird nicht als Datei abgelegt – dafür gibt es die HTML-App (pixinotes_bearbeiten, Operation htmlapp), die in einem abgeschotteten Rahmen läuft' };
  const typ = Object.prototype.hasOwnProperty.call(TYPEN, e) ? TYPEN[e] : undefined;
  if (!typ) return { grund: `Dateien mit der Endung .${e} werden nicht angenommen. Erlaubt sind ${ERLAUBT_KURZ}` };
  return typ;
}

/* ─────────────────────────── Namen und Texte säubern ─────────────────────────── */

// eslint-disable-next-line no-control-regex
const STEUER = /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g;

/** Ein Dateiname von außen: nur der letzte Teil eines Pfads, keine Steuerzeichen, keine Zeichen, die ein Dateisystem
 *  nicht mag, kein führender Punkt, höchstens 120 Zeichen (die Endung bleibt). Leer, wenn nichts übrig bleibt. */
export function dateiNameSaeubern(roh: unknown): string {
  if (typeof roh !== 'string') return '';
  let n = roh.normalize('NFC').replace(STEUER, '').split(/[\\/]/).pop() ?? '';
  n = n.replace(/[<>:"|?*]/g, '_').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '');
  if (n.length > 120) { const e = endung(n); n = e ? `${n.slice(0, 119 - e.length).trimEnd()}.${e}` : n.slice(0, 120); }
  return n;
}
/** Der Titel einer Karte von außen: eine Zeile Text */
export const titelSaeubern = (roh: unknown): string => (typeof roh === 'string' ? roh.normalize('NFC').replace(STEUER, ' ').replace(/\s+/g, ' ').trim().slice(0, TITEL_MAX) : '');

export function groesseText(bytes: number): string {
  if (bytes < 1024) return `${bytes} Bytes`;
  const komma = (z: number) => (z >= 100 ? String(Math.round(z)) : z.toFixed(1).replace('.', ',').replace(/,0$/, ''));
  return bytes < 1024 * 1024 ? `${komma(bytes / 1024)} KB` : `${komma(bytes / 1024 / 1024)} MB`;
}

/* ─────────────────────────── Base64 (ohne Buffer) ─────────────────────────── */

export function bytesZuB64(bytes: Uint8Array): string {
  let roh = '';
  const BLOCK = 0x8000;
  for (let i = 0; i < bytes.length; i += BLOCK) roh += String.fromCharCode(...bytes.subarray(i, i + BLOCK));
  return btoa(roh);
}
/** Base64 lesen — auch als data-Adresse und in der URL-Schreibweise; `null`, wenn es keins ist */
export function b64ZuBytes(roh: string): Uint8Array | null {
  let s = roh.trim();
  const kopf = /^data:[^,]*;base64,/i.exec(s);
  if (kopf) s = s.slice(kopf[0].length);
  s = s.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!s || /[^A-Za-z0-9+/=]/.test(s) || /=[^=]/.test(s) || /={3,}$/.test(s)) return null;
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) return null;
  try {
    const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
    const aus = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) aus[i] = bin.charCodeAt(i);
    return aus;
  } catch { return null; }
}

/* ─────────────────────────── SVG ─────────────────────────── */

/**
 * Ein SVG von außen. Die App zeigt jedes SVG ausschließlich als <img> (Bild-Karte, Datei-Karte, Lupe, Folie): Dort
 * läuft kein Skript und nichts wird nachgeladen. Trotzdem kommt hier nichts durch, was außerhalb der App Schaden
 * anrichten könnte — heruntergeladen und im Browser geöffnet, ist ein SVG ein Dokument mit Skript-Rechten. Abgelehnt
 * (nicht „bereinigt": Der Server baut kein fremdes Dokument um) wird Skript in jeder Form, eingebettetes HTML,
 * Verweise ins Netz und XML-Entitäten.
 */
/** Zeichen-Entitäten auflösen und Leerraum entfernen — „java&#115;cript:" und „java\tscript:" sind auch Skript-Adressen */
function ohneVerkleidung(text: string): string {
  const zeichen = (n: number) => { try { return String.fromCodePoint(n); } catch { return ''; } };
  return text.replace(/&#x([0-9a-f]{1,6});?/gi, (_, h: string) => zeichen(parseInt(h, 16))).replace(/&#(\d{1,7});?/g, (_, d: string) => zeichen(Number(d)))
    .replace(/&colon;/gi, ':').replace(/&(?:tab|newline);/gi, '').replace(/\s+/g, '');
}
export function svgPruefen(text: string): string | null {
  if (!/<svg[\s>]/i.test(text)) return 'das ist kein SVG (das Element <svg> fehlt)';
  // gelesen wird das SVG hier als UTF-8 — nennt es selbst eine andere Kodierung, läse ein Browser etwas anderes als geprüft wurde
  const kodierung = /<\?xml[^>]*\sencoding\s*=\s*["']([^"']*)["']/i.exec(text.slice(0, 400))?.[1];
  if (kodierung !== undefined && !/^utf-?8$/i.test(kodierung.trim())) return 'das SVG nennt eine andere Kodierung als UTF-8 – das wird nicht angenommen';
  if (/<!ENTITY/i.test(text)) return 'das SVG erklärt XML-Entitäten (<!ENTITY) – das wird nicht angenommen';
  // ein Stilblatt per Verarbeitungsanweisung kann (als XSLT) aus dem SVG beim Öffnen ein ganz anderes Dokument machen
  if (/<\?xml-stylesheet/i.test(text)) return 'das SVG bindet ein Stilblatt per <?xml-stylesheet ein – das wird nicht angenommen';
  if (/<\s*(?:[a-z0-9]+:)?script[\s>/]/i.test(text)) return 'das SVG enthält Skript (<script>) – das wird nicht angenommen';
  if (/<\s*(?:[a-z0-9]+:)?(foreignObject|iframe|embed|object|audio|video|handler|listener)[\s>/]/i.test(text)) return 'das SVG bettet fremde Inhalte ein (foreignObject, iframe, object …) – das wird nicht angenommen';
  if (/[\s"'/]on[a-z]{2,}\s*=/i.test(text)) return 'das SVG enthält Ereignis-Attribute (onload, onclick …) – das wird nicht angenommen';
  // … und eingebettete Dokumente (data:text/html, data:…xml) oder ein <use>, das sein Ziel aus einer data-Adresse holt
  if (/(?:java|vb|live)script:/i.test(ohneVerkleidung(text)) || /data:(?:text\/html|application\/xhtml\+xml|text\/xml|application\/xml)/i.test(ohneVerkleidung(text))
    || /<\s*(?:[a-z0-9]+:)?use\b[^>]*data:/i.test(text)) return 'das SVG enthält eine Skript-Adresse (javascript:) oder ein eingebettetes Dokument (data:text/html …) – das wird nicht angenommen';
  if (/(?:href|src)\s*=\s*["']?\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(text) || /url\(\s*["']?\s*(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(text) || /@import/i.test(text)) return 'das SVG verweist ins Netz (href, src, url(…) oder @import mit einer Adresse) – bitte alles einbetten';
  return null;
}

/* ─────────────────────────── Maße eines Bildes ─────────────────────────── */

const be16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const be32 = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const le16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const le24 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);

/** Breite und Höhe in Bildpunkten aus dem Kopf der Datei — für die Größe der Karte (die App misst im Browser nach) */
export function bildMasse(mime: string, b: Uint8Array): { w: number; h: number } | null {
  let m: { w: number; h: number } | null = null;
  if (mime === 'image/png' && b.length >= 24) m = { w: be32(b, 16), h: be32(b, 20) };
  else if (mime === 'image/gif' && b.length >= 10) m = { w: le16(b, 6), h: le16(b, 8) };
  else if (mime === 'image/jpeg') {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const marke = b[i + 1];
      if (marke === 0xff) { i += 1; continue; }
      if (marke >= 0xc0 && marke <= 0xcf && marke !== 0xc4 && marke !== 0xc8 && marke !== 0xcc) { m = { w: be16(b, i + 7), h: be16(b, i + 5) }; break; }
      if (marke === 0xd8 || (marke >= 0xd0 && marke <= 0xd7) || marke === 0x01) { i += 2; continue; }
      i += 2 + be16(b, i + 2);
    }
  } else if (mime === 'image/webp' && b.length >= 30) {
    const art = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (art === 'VP8 ') m = { w: le16(b, 26) & 0x3fff, h: le16(b, 28) & 0x3fff };
    else if (art === 'VP8L') { const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; m = { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
    else if (art === 'VP8X') m = { w: le24(b, 24) + 1, h: le24(b, 27) + 1 };
  } else if (mime === 'image/svg+xml') {
    const text = new TextDecoder().decode(b.subarray(0, 20_000));
    const wurzel = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
    const zahl = (name: string) => { const x = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([0-9.]+)\\s*(px)?\\s*["']`, 'i').exec(wurzel); return x ? Number(x[1]) : NaN; };
    const w = zahl('width'); const h = zahl('height');
    if (w > 0 && h > 0) m = { w, h };
    else {
      const vb = /\sviewBox\s*=\s*["']\s*[-0-9.e]+[\s,]+[-0-9.e]+[\s,]+([0-9.e]+)[\s,]+([0-9.e]+)\s*["']/i.exec(wurzel);
      if (vb) m = { w: Number(vb[1]), h: Number(vb[2]) };
    }
  }
  return m && Number.isFinite(m.w) && Number.isFinite(m.h) && m.w > 0 && m.h > 0 && m.w <= 100_000 && m.h <= 100_000 ? { w: Math.round(m.w), h: Math.round(m.h) } : null;
}

/* ─────────────────────────── Der geprüfte Inhalt ─────────────────────────── */

/**
 * Was nach der Prüfung feststeht. `bytes` fehlt nur beim Upload in zwei Schritten: Dann liegt die Datei schon im
 * Dateispeicher des Kontos (`liegt` = ihre Größe dort), und der Server hat nur ihren Anfang gelesen.
 */
export interface Inhalt {
  name: string;
  mime: string;
  /** „bild": png, jpeg, gif, webp, svg — die App zeigt es als Bild */
  bild: boolean;
  groesse: number;
  bytes?: Uint8Array;
  liegt?: number;
  masse?: { w: number; h: number } | null;
  /** Karten-Kennung, wenn sie schon feststeht (Upload in zwei Schritten: der Platz im Dateispeicher heißt nach ihr) */
  kennung?: string;
}
export type Geprueft = { inhalt: Inhalt } | { grund: string };

/**
 * Passt der Inhalt zu seinem Namen? `kopf` = die Datei oder (beim Upload in zwei Schritten) ihr Anfang;
 * `ganz` sagt, ob `kopf` die ganze Datei ist.
 */
export function inhaltPruefen(nameRoh: unknown, kopf: Uint8Array, groesse: number, max: number, ganz = true): Geprueft {
  const name = dateiNameSaeubern(nameRoh);
  if (!name) return { grund: 'der Name der Datei fehlt ("name", mit Endung – z. B. "skizze.svg")' };
  const typ = typVon(name);
  if ('grund' in typ) return typ;
  if (groesse <= 0) return { grund: 'die Datei ist leer' };
  if (groesse > max) return { grund: `die Datei ist zu groß (${groesseText(groesse)}, erlaubt sind hier ${groesseText(max)})` };
  if (typ.magie && !typ.magie(kopf)) return { grund: `der Inhalt ist kein(e) ${typ.was} – er passt nicht zur Endung .${endung(name)}` };
  if (typ.art === 'text' || typ.mime === 'image/svg+xml') {
    // Text ohne Null-Bytes; UTF-16 fiele daran auf (und ließe sich hier nicht prüfen)
    if (kopf.subarray(0, 65_536).includes(0)) return { grund: `der Inhalt ist kein Text (${typ.was} wird als UTF-8-Text erwartet)` };
  }
  if (typ.mime === 'image/svg+xml') {
    if (!ganz || groesse > SVG_MAX) return { grund: `ein SVG wird ganz geprüft und darf höchstens ${groesseText(SVG_MAX)} haben` };
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(kopf); } catch { return { grund: 'das SVG ist kein gültiger UTF-8-Text' }; }
    const grund = svgPruefen(text);
    if (grund) return { grund };
  }
  return { inhalt: { name, mime: typ.mime, bild: typ.art === 'bild', groesse, masse: typ.art === 'bild' ? bildMasse(typ.mime, kopf) : null, ...(ganz ? { bytes: kopf } : {}) } };
}

/* ─────────────────────────── Adressen (der Server holt die Datei) ─────────────────────────── */

/** Eine IPv4-Adresse, die nicht ins öffentliche Netz zeigt: dieser Rechner, private Netze, Link-Local (auch die
 *  Metadaten-Adresse der Cloud-Anbieter), Netze hinter dem Anbieter, Dokumentations- und reservierte Bereiche */
function v4Gesperrt(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}
/** IPv6 als acht Gruppen (auch mit „::" und angehängter IPv4-Schreibweise); null = keine IPv6-Adresse */
function v6Gruppen(roh: string): number[] | null {
  let s = roh.replace(/^\[|\]$/g, '').replace(/%.*$/, '').toLowerCase();
  const v4 = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s);
  if (v4) { const z = v4.slice(2).map(Number); if (z.some((x) => x > 255)) return null; s = `${v4[1]}${((z[0] << 8) | z[1]).toString(16)}:${((z[2] << 8) | z[3]).toString(16)}`; }
  if (!/^[0-9a-f:]+$/.test(s) || !s.includes(':')) return null;
  const haelften = s.split('::');
  if (haelften.length > 2) return null;
  const teil = (x: string) => (x ? x.split(':').map((g) => (g.length > 0 && g.length <= 4 ? parseInt(g, 16) : NaN)) : []);
  const vorn = teil(haelften[0]); const hinten = haelften.length === 2 ? teil(haelften[1]) : [];
  if ([...vorn, ...hinten].some((g) => Number.isNaN(g))) return null;
  if (haelften.length === 1) return vorn.length === 8 ? vorn : null;
  if (vorn.length + hinten.length > 7) return null;
  return [...vorn, ...new Array<number>(8 - vorn.length - hinten.length).fill(0), ...hinten];
}
/** Zeigt diese IP-Adresse (v4 oder v6, als Text) NICHT ins öffentliche Netz? Unlesbares gilt als gesperrt. */
export function ipGesperrt(ip: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (v4) { const z = v4.slice(1).map(Number); return z.some((x) => x > 255) || v4Gesperrt(z[0], z[1], z[2]); }
  const g = v6Gruppen(ip.trim());
  if (!g) return true;
  const v4Aus = (hoch: number, tief: number) => v4Gesperrt(hoch >> 8, hoch & 0xff, tief >> 8);
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return g[5] === 0 && g[6] === 0 ? true : v4Aus(g[6], g[7]);   // ::, ::1, ::ffff:a.b.c.d, ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return g.slice(2, 6).some((x) => x !== 0) || v4Aus(g[6], g[7]);   // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true;                 // fc00::/7 privat
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true;   // Link-Local, Site-Local
  if ((g[0] & 0xff00) === 0xff00) return true;                 // Multicast
  if (g[0] === 0x2001 && (g[1] === 0x0db8 || g[1] === 0)) return true;   // Dokumentation, Teredo
  if (g[0] === 0x2002) return true;                            // 6to4 (trägt eine IPv4-Adresse)
  return false;
}
const istIp = (host: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');
const INNEN = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|home\.arpa|test|invalid|example|onion)$/;

/** Darf der Server diese Adresse holen? Gibt die geprüfte Adresse zurück — oder den Grund der Ablehnung. */
export function adressePruefen(roh: unknown): { url: URL } | { grund: string } {
  if (typeof roh !== 'string' || !roh.trim() || roh.length > 2000) return { grund: 'die Adresse fehlt oder ist zu lang' };
  let url: URL;
  try { url = new URL(roh.trim()); } catch { return { grund: 'das ist keine gültige Adresse' }; }
  if (url.protocol !== 'https:') return { grund: 'nur https-Adressen werden geholt' };
  if (url.username || url.password) return { grund: 'Adressen mit Zugangsdaten (benutzer:passwort@…) werden nicht geholt' };
  if (url.port && url.port !== '443') return { grund: 'nur der übliche https-Anschluss (443) wird angesprochen' };
  // `new URL` hat Schreibweisen wie 2130706433 oder 0x7f.1 schon in die übliche IPv4-Form gebracht
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return { grund: 'das ist keine gültige Adresse' };
  if (istIp(host)) return ipGesperrt(host) ? { grund: 'private, lokale und interne Adressen werden nicht geholt' } : { url };
  if (!host.includes('.') || INNEN.test(host)) return { grund: 'private, lokale und interne Adressen werden nicht geholt' };
  return { url };
}

export interface HolOptionen {
  /** für Prüfreihen und Laufzeiten ohne globales fetch */
  fetch?: typeof fetch;
  /** Namen auflösen (A und AAAA), wo die Laufzeit es kann — zeigt eine der Adressen ins private Netz, wird nicht geholt */
  aufloesen?: (host: string) => Promise<string[]>;
  max?: number;
  zeitMs?: number;
}
export type Geholt = { bytes: Uint8Array; typ: string; name: string } | { grund: string };

/**
 * Eine Datei von einer Adresse holen — vorsichtig:
 *   · nur https, kein Zugang im Namen, kein anderer Anschluss; private, lokale und interne Ziele sind gesperrt
 *     (als Zahl geschrieben, als Name wie „localhost" — und, wo die Laufzeit Namen auflösen kann, auch Namen, die
 *     auf solche Adressen zeigen);
 *   · Weiterleitungen folgt der Server selbst, höchstens drei, und prüft jedes Ziel genauso;
 *   · es reist nichts mit: kein Cookie, keine Anmeldung, kein Schlüssel — nur „hol mir das";
 *   · Zeitlimit über alles, Größe wird beim Lesen gezählt (eine Antwort ohne Längenangabe läuft nicht endlos);
 *   · eine Webseite (HTML) ist keine Datei.
 * Was bleibt: Zwischen dem Auflösen des Namens und dem Holen kann ein feindlicher Namensdienst umschalten
 * (die Laufzeit holt über den Namen, nicht über die geprüfte Zahl); das lässt sich mit `fetch` nicht schließen.
 */
export async function adresseHolen(roh: unknown, o: HolOptionen = {}): Promise<Geholt> {
  const hole: typeof fetch = o.fetch ?? ((...a) => fetch(...a));
  const max = o.max ?? ADRESSE_MAX;
  const steuer = new AbortController();
  const uhr = setTimeout(() => steuer.abort(), o.zeitMs ?? ADRESSE_ZEIT_MS);
  try {
    let ziel = roh;
    for (let sprung = 0; ; sprung += 1) {
      const p = adressePruefen(ziel);
      if ('grund' in p) return { grund: sprung ? `die Adresse leitet weiter auf ein Ziel, das nicht geholt wird (${p.grund})` : p.grund };
      const host = p.url.hostname.toLowerCase().replace(/\.$/, '');
      if (o.aufloesen && !istIp(host)) {
        let ips: string[] = [];
        try { ips = await o.aufloesen(host); } catch { ips = []; }   // nicht auflösbar oder hier nicht prüfbar: das Holen selbst entscheidet
        if (ips.some(ipGesperrt)) return { grund: sprung ? 'die Adresse leitet weiter auf ein Ziel im privaten Netz' : 'der Name der Adresse zeigt ins private Netz – das wird nicht geholt' };
      }
      let res: Response;
      try {
        res = await hole(p.url.href, { method: 'GET', redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer', signal: steuer.signal, headers: { accept: '*/*', 'user-agent': 'PixiNotes-MCP' } });
      } catch { return { grund: steuer.signal.aborted ? 'die Adresse hat nicht rechtzeitig geantwortet' : 'die Adresse ist nicht erreichbar' }; }
      if (res.status >= 300 && res.status < 400) {
        const weiter = res.headers.get('location');
        await res.body?.cancel().catch(() => {});
        if (!weiter) return { grund: `die Adresse antwortet mit einer Weiterleitung ohne Ziel (HTTP ${res.status})` };
        if (sprung >= ADRESSE_SPRUENGE) return { grund: 'die Adresse leitet zu oft weiter' };
        try { ziel = new URL(weiter, p.url).href; } catch { return { grund: 'die Adresse leitet auf ein ungültiges Ziel weiter' }; }
        continue;
      }
      if (!res.ok) { await res.body?.cancel().catch(() => {}); return { grund: `die Adresse liefert keine Datei (HTTP ${res.status})` }; }
      const typ = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const laenge = Number(res.headers.get('content-length') ?? '');
      if (/^(text\/html|application\/xhtml\+xml)$/.test(typ)) { await res.body?.cancel().catch(() => {}); return { grund: 'die Adresse liefert eine Webseite (HTML), keine Datei – gebraucht wird die Adresse der Datei selbst' }; }
      if (Number.isFinite(laenge) && laenge > max) { await res.body?.cancel().catch(() => {}); return { grund: `die Datei ist zu groß (${groesseText(laenge)}, über eine Adresse höchstens ${groesseText(max)})` }; }
      const leser = res.body?.getReader();
      if (!leser) return { grund: 'die Adresse liefert keinen Inhalt' };
      const teile: Uint8Array[] = []; let groesse = 0;
      try {
        for (;;) {
          const { value, done } = await leser.read();
          if (done) break;
          groesse += value.byteLength;
          if (groesse > max) { await leser.cancel().catch(() => {}); return { grund: `die Datei ist zu groß (mehr als ${groesseText(max)})` }; }
          teile.push(value);
        }
      } catch { return { grund: steuer.signal.aborted ? 'die Adresse hat die Datei nicht rechtzeitig geliefert' : 'die Übertragung ist abgebrochen' }; }
      const bytes = new Uint8Array(groesse); let ab = 0;
      for (const x of teile) { bytes.set(x, ab); ab += x.byteLength; }
      let name = '';
      try { name = dateiNameSaeubern(decodeURIComponent(p.url.pathname.split('/').pop() ?? '')); } catch { name = ''; }
      return { bytes, typ, name };
    }
  } finally { clearTimeout(uhr); }
}

/** Der Name einer geholten Datei: der gewünschte, sonst der aus der Adresse; fehlt die Endung, die zum Inhaltstyp */
export function nameFuerGeholtes(wunsch: unknown, ausAdresse: string, typ: string): string {
  const basis = dateiNameSaeubern(wunsch) || ausAdresse || 'Datei';
  const e = endung(basis);
  if (e && (Object.prototype.hasOwnProperty.call(TYPEN, e) || /^x?html?$/.test(e))) return basis;
  const aus = ENDUNG_VON[typ];
  return aus ? `${basis}.${aus}` : basis;
}

/* ─────────────────────────── Quelle → geprüfter Inhalt ─────────────────────────── */

/** Was der Motor braucht, um eine Quelle zu lesen — je nach Server und Ablage ist nicht alles da */
export interface Hilfen {
  /** größter Anhang, den die Ablage nimmt (Bytes) */
  anhangMax?: number;
  /** Datei von einer Adresse holen (nur das Werkzeug pixinotes_hochladen) */
  holen?: (url: unknown) => Promise<Geholt>;
  /** Datei vom Rechner lesen (nur der lokale Server, nur aus freigegebenen Ordnern) */
  pfadLesen?: (pfad: string, max: number) => Promise<{ bytes: Uint8Array; name: string } | { grund: string }>;
  /** Upload in zwei Schritten (nur Konto): Was liegt unter dieser Kennung? `null` = nichts, 'vergeben' = gehört schon zu einer Karte */
  uploadPruefen?: (id: string, bis: number) => Promise<{ groesse: number; mime: string; kopf: Uint8Array } | null | 'vergeben'>;
  /** … und ein hochgeladenes Objekt wieder entfernen, das die Prüfung nicht besteht */
  uploadVerwerfen?: (id: string) => Promise<void>;
}
export const QUELLEN = ['text', 'base64', 'url', 'pfad', 'upload_kennung'] as const;
/** So sieht eine Upload-Kennung aus (lib/types.ts uid) — nichts, was im Pfad des Dateispeichers etwas anderes hieße */
export const UPLOAD_KENNUNG = /^[a-z0-9]{8,20}$/;

/** Eine Operation „hochladen" auflösen: genau eine Quelle lesen und prüfen. Wirft nicht — der Grund steht im Ergebnis. */
export async function quelleLesen(o: Record<string, unknown>, h: Hilfen): Promise<Geprueft> {
  const da = QUELLEN.filter((q) => o[q] !== undefined && o[q] !== null && o[q] !== '');
  if (da.length !== 1) return { grund: da.length ? `genau EINE Quelle angeben (gefunden: ${da.join(', ')})` : 'die Quelle fehlt: "text", "base64" – oder über das Werkzeug pixinotes_hochladen eine Adresse ("url") bzw. den Upload in zwei Schritten' };
  const max = h.anhangMax ?? ADRESSE_MAX;
  const quelle = da[0];
  if (quelle === 'text') {
    if (typeof o.text !== 'string') return { grund: '"text" muss Text sein' };
    if (o.text.length > TEXT_MAX) return { grund: `der Text ist zu lang (${o.text.length} Zeichen, erlaubt sind ${TEXT_MAX})` };
    const name = dateiNameSaeubern(o.name);
    const typ = name ? typVon(name) : null;
    if (typ && !('grund' in typ) && typ.art === 'binaer') return { grund: `„${name}" ist keine Text-Datei – ${typ.was} als "base64", über eine Adresse ("url") oder den Upload in zwei Schritten übergeben` };
    if (typ && !('grund' in typ) && typ.art === 'bild' && typ.mime !== 'image/svg+xml') return { grund: `„${name}" ist ein Rasterbild – als "text" geht nur SVG; ${typ.was} als "base64", über eine Adresse ("url") oder den Upload in zwei Schritten übergeben` };
    const bytes = new TextEncoder().encode(o.text);
    return inhaltPruefen(o.name, bytes, bytes.byteLength, Math.min(max, TEXT_MAX * 4));
  }
  if (quelle === 'base64') {
    if (typeof o.base64 !== 'string') return { grund: '"base64" muss Text sein' };
    const zuGross = { grund: `zu groß für Base64 (erlaubt sind Dateien bis ${groesseText(BASE64_MAX)}) – größere Dateien über eine Adresse ("url") oder den Upload in zwei Schritten` };
    if (o.base64.length > BASE64_MAX * 1.4 + 200) return zuGross;   // gar nicht erst entpacken
    const bytes = b64ZuBytes(o.base64);
    if (!bytes) return { grund: 'das ist kein gültiges Base64' };
    if (bytes.byteLength > BASE64_MAX) return zuGross;
    return inhaltPruefen(o.name, bytes, bytes.byteLength, Math.min(max, BASE64_MAX));
  }
  if (quelle === 'url') {
    if (!h.holen) return { grund: 'eine Adresse ("url") holt nur das Werkzeug pixinotes_hochladen' };
    const g = await h.holen(o.url);
    if ('grund' in g) return g;
    return inhaltPruefen(nameFuerGeholtes(o.name, g.name, g.typ), g.bytes, g.bytes.byteLength, Math.min(max, ADRESSE_MAX));
  }
  if (quelle === 'pfad') {
    if (!h.pfadLesen) return { grund: 'einen Pfad ("pfad") liest nur der lokale Server, gestartet mit --dateien-aus <Ordner>' };
    if (typeof o.pfad !== 'string') return { grund: '"pfad" muss Text sein' };
    const g = await h.pfadLesen(o.pfad, max);
    if ('grund' in g) return g;
    return inhaltPruefen(dateiNameSaeubern(o.name) || g.name, g.bytes, g.bytes.byteLength, max);
  }
  // Upload in zwei Schritten: Die Datei liegt schon im Dateispeicher des Kontos
  if (!h.uploadPruefen) return { grund: 'den Upload in zwei Schritten gibt es nur mit dem PixiNotes-Konto und über das Werkzeug pixinotes_hochladen' };
  const id = typeof o.upload_kennung === 'string' ? o.upload_kennung.trim() : '';
  if (!UPLOAD_KENNUNG.test(id)) return { grund: 'das ist keine Upload-Kennung (sie steht in der Antwort auf "upload_anfordern")' };
  const name = dateiNameSaeubern(o.name);
  const typ = name ? typVon(name) : { grund: 'der Name der Datei fehlt ("name", derselbe wie beim Anfordern)' };
  if ('grund' in typ) return typ;
  const svg = typ.mime === 'image/svg+xml';
  let liegt: Awaited<ReturnType<NonNullable<Hilfen['uploadPruefen']>>>;
  try { liegt = await h.uploadPruefen(id, svg ? SVG_MAX + 1 : 4096); } catch (e) { return { grund: `der Dateispeicher ließ sich nicht prüfen (${(e as Error).message})` }; }
  if (liegt === 'vergeben') return { grund: 'diese Upload-Kennung gehört schon zu einer Karte' };
  if (!liegt) return { grund: 'unter dieser Upload-Kennung liegt keine Datei – erst die Datei an die Upload-Adresse schicken (der Befehl steht in der Antwort auf "upload_anfordern"), dann diesen Schritt wiederholen' };
  const p = inhaltPruefen(name, liegt.kopf, liegt.groesse, max, liegt.kopf.byteLength >= liegt.groesse);
  // Der Inhaltstyp am Objekt zählt, wo ein Gerät die Datei direkt aus dem Dateispeicher zeigt (ein Bild in <img>) —
  // bei einem Bild muss er stimmen. Bei allem anderen darf er fehlen (curl ohne Header schickt keinen): Die Karte
  // trägt den geprüften Typ, und geladen wird die Datei dort nur als Download oder in der eigenen Vorschau.
  const gemeldet = (liegt.mime ?? '').split(';')[0].trim().toLowerCase();
  const falscherTyp = gemeldet !== typ.mime && (typ.art === 'bild' || !/^(|application\/octet-stream|binary\/octet-stream)$/.test(gemeldet));
  if ('grund' in p || falscherTyp) {
    // Was die Prüfung nicht besteht, bleibt nicht im Dateispeicher liegen
    await h.uploadVerwerfen?.(id).catch(() => {});
    return 'grund' in p ? { grund: `${p.grund} – die hochgeladene Datei wurde wieder entfernt` }
      : { grund: `die Datei wurde als „${(gemeldet || 'ohne Typ').slice(0, 60)}" hochgeladen, erwartet wird „${typ.mime}" (Content-Type beim Hochladen so setzen, wie es der Befehl vorgibt) – die hochgeladene Datei wurde wieder entfernt` };
  }
  // Die Datei bleibt, wo sie ist: Die Karte verweist auf sie (auch ein Bild wird so eine Datei-Karte, die das Bild zeigt)
  return { inhalt: { ...p.inhalt, bytes: undefined, liegt: liegt.groesse, kennung: id } };
}
