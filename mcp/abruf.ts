// M573: Dateien von Karten ABRUFEN — das Gegenstück zum Hochladen (M568).
//
// Anlass: Eine bearbeitete Word-Datei ist seit M569 eine Notiz (`data.word`); ihre aktuelle .docx wird im Browser bei
// Bedarf aus der Notiz errechnet. Über die Schnittstelle sah ein KI-Programm nur den Text. Jetzt kann es die Datei
// selbst abholen — die aktuelle Fassung als .docx, das Original, und ebenso den Inhalt jeder Datei- und Bild-Karte.
//
// Drei Wege hinaus, nach Größe und Art gewählt:
//   · Kleine Textdateien (CSV, Markdown, JSON, SVG …) direkt als Text in der Antwort.
//   · Binäres NICHT als Base64 in den Kontext des Modells (ein Megabyte kostete Hunderttausende Token), sondern
//       – am Konto: als kurzlebige, signierte Lese-Adresse des Dateispeichers (mcp/kontoSpeicher.ts abrufAdresse);
//       – am lokalen Server: als Datei in einem Ordner, den der Nutzer beim Start freigegeben hat (--dateien-nach).
//   · Ein Bild auf Wunsch zum ANSEHEN (`als: "bild"`): als Bild-Inhalt der Antwort — das Modell sieht es, kann es aber
//     nicht weiterreichen.
//
// Was es nur errechnet gibt (die aktuelle .docx, ein im Board eingebettetes Bild), legt der Server am Konto für die
// Adresse an einen eigenen Platz: `abruf-<Karten-Kennung>-<Stempel>`. Warum dort und nicht am Platz der Karte:
//   · `datei-<Kennung>` ist das ORIGINAL (M569) — es darf nie überschrieben werden.
//   · Der Platz gehört zu keiner Karte: Die Umgebung nennt ihn nicht, kein Gerät lädt ihn, der Abgleich kennt ihn
//     nicht. Abgeleitetes löst so kein Hochladen aus und kommt bei keinem Gerät als Änderung an (M524, kein Kreisel).
//   · Der Stempel des Inhalts im Namen: Dieselbe Fassung liegt immer am selben Platz, eine neue an einem neuen —
//     eine Adresse zeigt nie auf eine andere Fassung als die, für die sie ausgestellt wurde.
//   · Aufgeräumt wird doppelt: Der Server löscht bei jedem Abruf, was älter als eine Stunde ist; „Speicher aufräumen"
//     in der App (M529, lib/kontoAufraeumen.ts) nennt `abruf-` nach einem Tag als verwaist.
//
// Die Grenze, offen benannt: Die Adresse läuft durch den Kontext des KI-Programms. Sie taugt nur zum LESEN dieses
// einen Objekts und gilt ABRUF_GILT_S Sekunden; wer sie in dieser Zeit sieht, kann die Datei laden. Der Server
// schreibt sie in keine Protokollzeile.
//
// Ohne Node-Module (läuft auch in der Edge Function).
import type { AppNode } from '../src/types';
import { kennungVon, verweisKennung } from '../src/lib/kontoVerweis';   // M611
import { WORD_MIME, wordVon } from '../src/lib/wordBezug';
import { noteTitle } from '../src/lib/notiz';
import { docxAusBloecken } from '../src/lib/wordSchreiben';
import { verlustTeile } from '../src/lib/wordVerlust';
import type { Speicher } from './ablage';
import { b64ZuBytes, bytesZuB64, dateiNameSaeubern, groesseText } from './hochladen';

/** So lange gilt eine Download-Adresse (Sekunden) — lang genug, dass ein Mensch sie im Gespräch anklickt, nicht länger */
export const ABRUF_GILT_S = 15 * 60;
/** Bereitgelegte Dateien, die älter sind, räumt der nächste Abruf weg (ihre Adressen sind seit 45 Minuten abgelaufen) */
export const ABRUF_AUFRAEUMEN_MS = 60 * 60 * 1000;
/** Bis hierhin kommt eine Textdatei direkt als Text zurück (Bytes) */
export const TEXT_DIREKT_MAX = 100_000;
/** Bis hierhin kann sich das Modell ein Bild ansehen (Bytes) */
export const BILD_ANSEHEN_MAX = 1024 * 1024;

export const FASSUNGEN = ['aktuell', 'original'] as const;
export type Fassung = (typeof FASSUNGEN)[number];
export const ABRUF_ARTEN = ['auto', 'adresse', 'bild'] as const;
export type AbrufArt = (typeof ABRUF_ARTEN)[number];

export interface AbrufHilfen {
  sp: Speicher;
  /** Datei auf den Rechner schreiben — nur der lokale Server, nur in den Ordner, den der Nutzer mit --dateien-nach freigibt */
  dateiSchreiben?: (name: string, bytes: Uint8Array) => Promise<{ pfad: string } | { grund: string }>;
}

export type AbrufErgebnis = { grund: string } | { text: string; bild?: { data: string; mimeType: string } };

/** Was eine Karte an Datei trägt */
type Quelle =
  /** der Anhang der Karte (`datei-<Kennung>` im Konto, Beipack im Ordner) — bei kleinen Dateien zusätzlich in der Karte */
  | { art: 'anhang'; name: string; mime: string; groesse?: number; was: string; eingebettet?: string }
  /** errechnet oder im Board eingebettet */
  | { art: 'bytes'; name: string; mime: string; bytes: Uint8Array; was: string; hinweis?: string }
  | { art: 'netz'; name: string; url: string }
  | { grund: string };

const ANSEHBAR = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const BILD_ENDUNG: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp' };
const textArtig = (mime: string, name: string): boolean => /^text\//i.test(mime)
  || /(^|[/+])(json|xml|yaml|x-yaml|csv|x-ndjson)$/i.test(mime)
  || /\.(txt|md|markdown|csv|tsv|json|xml|ya?ml|ics|vcf|svg|log|ini|toml)$/i.test(name);

/** Bytes als Text — nur, wenn es wirklich Text ist (gültiges UTF-8, keine Null-Bytes) */
function alsText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); } catch { return null; }
}

/** data-Adresse → Bytes und Typ (Base64 oder Klartext, wie ihn ein SVG trägt) */
function ausDataAdresse(adresse: string): { bytes: Uint8Array; mime: string } | null {
  const m = /^data:([^;,]*)((?:;[^;,]*)*),/i.exec(adresse.slice(0, 300));
  if (!m) return null;
  const mime = (m[1] || 'application/octet-stream').toLowerCase();
  const rest = adresse.slice(m[0].length);
  if (/;base64/i.test(m[2])) { const b = b64ZuBytes(rest); return b ? { bytes: b, mime } : null; }
  try { return { bytes: new TextEncoder().encode(decodeURIComponent(rest)), mime }; } catch { return null; }
}

const mitEndung = (name: string, e: string): string => (new RegExp(`\\.${e}$`, 'i').test(name) ? name : `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}.${e}`);
/** Der Name eines eingebetteten Bildes — mit der Endung, die zu seinem Typ gehört */
const bildName = (roh: string, mime: string): string => {
  const e = BILD_ENDUNG[mime];
  if (!e) return roh || 'Bild';
  if (roh && (new RegExp(`\\.${e}$`, 'i').test(roh) || (e === 'jpg' && /\.jpeg$/i.test(roh)))) return roh;
  return mitEndung(roh || 'Bild', e);
};
const stempelBytes = (b: Uint8Array): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i += 1) { h ^= b[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(16).padStart(8, '0')}${b.length.toString(36)}`;
};

/** Welche Datei trägt diese Karte? Rein rechnend (die aktuelle Word-Fassung wird hier errechnet, lib/wordSchreiben.ts). */
async function quelleVon(n: AppNode, fassung: Fassung): Promise<Quelle> {
  const d = (n.data ?? {}) as Record<string, unknown>;
  if (n.type === 'note') {
    const w = wordVon(n);
    if (fassung === 'original') {
      if (!w) return { grund: 'diese Notiz entstand nicht aus einer Word-Datei – ein Original gibt es nicht. Die Notiz selbst liefert „fassung": „aktuell" als Word-Datei' };
      const punkt = w.name.lastIndexOf('.');
      const name = punkt > 0 ? `${w.name.slice(0, punkt)} (Original)${w.name.slice(punkt)}` : `${w.name} (Original)`;
      return { art: 'anhang', name: dateiNameSaeubern(name) || 'Original.docx', mime: w.mime || WORD_MIME, groesse: w.size, was: 'das unveränderte Original der Word-Datei' };
    }
    const bloecke = Array.isArray(d.blocks) ? d.blocks : [];
    // derselbe Schreiber wie in der App — derselbe Stand der Notiz ergibt dieselben Bytes wie „Herunterladen" dort
    const bytes = await docxAusBloecken(bloecke, w?.layout ?? {});
    const titel = noteTitle(bloecke, 'Notiz');
    const verluste = (w?.verluste ?? []).map((v) => { const t = verlustTeile(String(v)); return t.zahl ? `${t.text} (${t.zahl})` : t.text; });
    return {
      art: 'bytes', name: mitEndung(dateiNameSaeubern(w?.name ?? titel) || 'Notiz', 'docx'), mime: WORD_MIME, bytes,
      was: w ? 'die aktuelle Fassung als Word-Datei, errechnet aus der Notiz' : 'die Notiz als Word-Datei',
      ...(verluste.length ? { hinweis: `Die Notiz trägt nicht alles, was im Original stand: ${verluste.join('; ')}. Das unveränderte Original liefert „fassung": „original".` } : {}),
    };
  }
  if (n.type === 'file') {
    const name = dateiNameSaeubern(d.name) || 'Datei';
    return {
      art: 'anhang', name, mime: typeof d.mime === 'string' && d.mime ? d.mime : 'application/octet-stream', was: 'der Inhalt der Datei-Karte',
      ...(typeof d.size === 'number' && Number.isFinite(d.size) ? { groesse: d.size } : {}),
      ...(typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:') ? { eingebettet: d.dataUrl } : {}),
    };
  }
  if (n.type === 'image') {
    const src = typeof d.src === 'string' ? d.src : '';
    const roh = dateiNameSaeubern(d.name);
    if (/^https?:\/\//i.test(src)) return { art: 'netz', name: roh || 'Bild', url: src };
    const b = src.startsWith('data:') ? ausDataAdresse(src) : null;
    if (!b) return { grund: 'diese Bild-Karte hat keinen Inhalt' };
    return { art: 'bytes', name: bildName(roh, b.mime), mime: b.mime, bytes: b.bytes, was: 'das Bild der Karte' };
  }
  if (n.type === 'htmlapp') return { grund: `den Quelltext einer HTML-App liefert pixinotes_board_lesen mit „karte": „${n.id}"` };
  return { grund: `eine Karte der Art „${n.type ?? '?'}" trägt keine Datei – ihren Inhalt liefert pixinotes_board_lesen. Abrufen lassen sich Datei-Karten, Bild-Karten und Notizen (als Word-Datei)` };
}

/**
 * M611: Im Board des Kontos steht für ein großes eingebettetes Bild (oder eine eingebettete Datei) nur ein Verweis —
 * der Inhalt liegt im Dateispeicher (src/lib/kontoInhalte.ts). Zum Abrufen wird er geholt und geprüft; ist er nicht zu
 * bekommen, gilt die Karte als „ohne Inhalt in dieser Ablage" (nie wird das Platzhalter-Bild des Verweises geliefert).
 * Der Server ändert an den Boards dabei nichts: Was er schreibt, trägt den Verweis unverändert weiter.
 */
async function mitInhalt(n: AppNode, sp: Speicher): Promise<AppNode> {
  const d = (n.data ?? {}) as Record<string, unknown>;
  for (const feld of ['src', 'dataUrl']) {
    const k = verweisKennung(d[feld]);
    if (!k) continue;
    const t = (await sp.inhaltLesen?.(k).catch(() => null)) ?? null;
    const gut = typeof t === 'string' && t.startsWith('data:') && kennungVon(t) === k;
    return { ...n, data: { ...d, [feld]: gut ? t : '' } } as AppNode;
  }
  return n;
}

/**
 * Den Inhalt einer Karte abrufen. `fassung` zählt nur bei Notizen (aktuell = als Word-Datei errechnet, original = die
 * Datei, aus der eine Word-Notiz entstand); `als`: auto = kleine Textdateien als Text, sonst Download-Adresse bzw.
 * Datei auf dem Rechner; adresse = immer die Adresse; bild = das Bild zum Ansehen in der Antwort.
 */
export async function karteAbrufen(n0: AppNode, fassung: Fassung, als: AbrufArt, h: AbrufHilfen): Promise<AbrufErgebnis> {
  const n = await mitInhalt(n0, h.sp);
  const q = await quelleVon(n, fassung);
  if ('grund' in q) return q;
  if (q.art === 'netz') return { text: `Das Bild „${q.name}" ist von einer Internet-Adresse eingebunden – sein Inhalt liegt nicht in PixiNotes. Adresse: ${q.url}` };
  const { sp } = h;
  const fehlt = { grund: `der Inhalt von „${q.name}" liegt in dieser Ablage nicht vor – er wurde auf einem Gerät eingefügt und noch nicht hochgeladen (PixiNotes dort öffnen, dann erneut abrufen)` };
  /** Die Bytes der Quelle, höchstens `max` — für Text, Ansehen und das Schreiben auf den Rechner */
  const bytesHolen = async (max: number): Promise<Uint8Array | null | 'gross'> => {
    if (q.art === 'bytes') return q.bytes.byteLength > max ? 'gross' : q.bytes;
    const ausAblage = await sp.anhangBytes(n.id, max);
    if (ausAblage) return ausAblage;
    const b = q.eingebettet ? ausDataAdresse(q.eingebettet)?.bytes ?? null : null;
    return b && b.byteLength > max ? 'gross' : b;
  };
  const beschreibung = (groesse: number | undefined) => `„${q.name}" (${q.was} · ${q.mime}${groesse !== undefined ? ` · ${groesseText(groesse)}` : ''})`;
  const hinweis = q.art === 'bytes' && q.hinweis ? `\n${q.hinweis}` : '';

  // 1) Ansehen: Das Modell bekommt das Bild als Bild — nicht als Zeichenkette
  if (als === 'bild') {
    if (!ANSEHBAR.has(q.mime)) return { grund: `„als": „bild" geht nur bei Bildern (png, jpg, gif, webp) – „${q.name}" ist ${q.mime}${q.mime === 'image/svg+xml' ? '; ein SVG kommt ohne „als" als Text' : ''}` };
    const b = await bytesHolen(BILD_ANSEHEN_MAX);
    if (b === 'gross') return { grund: `„${q.name}" ist zum Ansehen zu groß (erlaubt sind ${groesseText(BILD_ANSEHEN_MAX)}) – ohne „als" gibt es die Datei zum Herunterladen` };
    if (!b) return fehlt;
    return { text: `${beschreibung(b.byteLength)} – als Bild angehängt. Weiterreichen kannst du es so nicht; zum Herunterladen ohne „als" abrufen.`, bild: { data: bytesZuB64(b), mimeType: q.mime } };
  }

  // 2) Kleine Textdateien direkt als Text
  const bekannt = q.art === 'bytes' ? q.bytes.byteLength : q.groesse;
  if (als === 'auto' && textArtig(q.mime, q.name) && (bekannt === undefined || bekannt <= TEXT_DIREKT_MAX)) {
    const b = await bytesHolen(TEXT_DIREKT_MAX);
    const t = b && b !== 'gross' ? alsText(b) : null;
    if (!b) return fehlt;
    if (t !== null && b !== 'gross') return { text: `${beschreibung(b.byteLength)} – Inhalt:\n${t}` };
  }

  // 3) Der lokale Server: als Datei in den freigegebenen Ordner
  if (h.dateiSchreiben && als !== 'adresse') {
    const b = await bytesHolen(sp.anhangMax);
    if (b === 'gross') return { grund: `„${q.name}" ist zu groß (erlaubt sind ${groesseText(sp.anhangMax)})` };
    if (!b) return fehlt;
    const r = await h.dateiSchreiben(q.name, b);
    if ('grund' in r) return { grund: r.grund };
    return { text: `${beschreibung(b.byteLength)} liegt als Datei auf diesem Rechner:\n${r.pfad}${hinweis}` };
  }

  // 4) Das Konto: eine kurzlebige Adresse zum Lesen genau dieser einen Datei
  if (sp.abrufAdresse && sp.abrufAblegen) {
    let adresse: string; let groesse: number | undefined;
    const liegt = q.art === 'anhang' ? await sp.anhangAuskunft?.(n.id) ?? null : null;
    if (liegt) {
      // Die Datei liegt schon im Dateispeicher (Anhang der Karte): Die Adresse zeigt direkt darauf, nichts wird kopiert
      groesse = liegt.groesse || (q.art === 'anhang' ? q.groesse : undefined);
      adresse = await sp.abrufAdresse('datei', n.id, q.name, ABRUF_GILT_S);
    } else {
      const b = q.art === 'bytes' ? q.bytes : q.eingebettet ? ausDataAdresse(q.eingebettet)?.bytes ?? null : null;
      if (!b) return fehlt;
      if (b.byteLength > sp.anhangMax) return { grund: `„${q.name}" ist zu groß zum Bereitlegen (${groesseText(b.byteLength)}, erlaubt sind ${groesseText(sp.anhangMax)})` };
      const kennung = `${n.id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60)}-${stempelBytes(b)}`;
      await sp.abrufAblegen(kennung, b, q.mime);
      adresse = await sp.abrufAdresse('abruf', kennung, q.name, ABRUF_GILT_S);
      groesse = b.byteLength;
      // hinter sich aufräumen: was längst abgelaufen ist, fällt weg (die eben bereitgelegte Datei nie)
      await sp.abrufAufraeumen?.(ABRUF_AUFRAEUMEN_MS, kennung).catch(() => 0);
    }
    return {
      text: [
        `${beschreibung(groesse)} – Download-Adresse, gültig ${Math.round(ABRUF_GILT_S / 60)} Minuten:`,
        adresse,
        `Die Adresse ist ein Schlüssel auf Zeit: Sie öffnet genau diese eine Datei, nur zum Lesen. Gib sie dem Nutzer zum Herunterladen – oder hole die Datei selbst, wenn du eine Befehlszeile hast (curl -sS -L -o "${q.name.replace(/["\\$`]/g, '_')}" "<Adresse>"). Nicht speichern, nicht an Dritte geben; nach Ablauf einfach neu abrufen.`,
      ].join('\n') + hinweis,
    };
  }

  // 5) Sync-Ordner ohne freigegebenen Ordner: Es gibt keinen Weg, Binäres hinauszugeben
  return { grund: `„${q.name}" (${q.mime}) lässt sich hier nicht als Text zurückgeben, und dieser Server darf keine Datei auf den Rechner schreiben. Der Nutzer startet ihn dafür mit --dateien-nach "<Ordner>" – dann legt er abgerufene Dateien dort ab` };
}
