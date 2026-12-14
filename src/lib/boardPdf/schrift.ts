// M607: Schrift für das Board-PDF — Atkinson Hyperlegible (die Lese-Schrift der App, @fontsource, SIL OFL) in vier
// Schnitten, eingebettet als Teilmenge. Je Schnitt zwei Dateien: „latin" (Grundschrift samt Umlauten, ß, €, „“, –)
// und „latin-ext" (ā, ł, ő …). Die Dateien kommen als data:-Adressen im nachgeladenen Teil mit (`?inline`) — so
// braucht der Export kein Netz und läuft auch in der portablen Datei (file://).
//
// Was keine der Dateien kennt (Pfeile, Kästchen, Emojis), zeichnet der Setzer als kleine Vektorform (SYMBOLE) —
// ein Zeichen, das auch dort fehlt, wird ein leeres Kästchen statt eines falschen Buchstabens.
import type { PDFDocument, PDFFont } from 'pdf-lib';
import latin400 from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-normal.woff?inline';
import latin400i from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-400-italic.woff?inline';
import latin700 from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff?inline';
import latin700i from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-italic.woff?inline';
import ext400 from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-ext-400-normal.woff?inline';
import ext400i from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-ext-400-italic.woff?inline';
import ext700 from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-ext-700-normal.woff?inline';
import ext700i from '@fontsource/atkinson-hyperlegible/files/atkinson-hyperlegible-latin-ext-700-italic.woff?inline';

export type Schnitt = 'normal' | 'fett' | 'kursiv' | 'fettKursiv';
interface Datei { font: PDFFont; zeichen: Set<number> }
export type Schriften = Record<Schnitt, Datei[]>;

const DATEIEN: Record<Schnitt, string[]> = {
  normal: [latin400, ext400], kursiv: [latin400i, ext400i], fett: [latin700, ext700], fettKursiv: [latin700i, ext700i],
};

function bytesAus(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const aus = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) aus[i] = bin.charCodeAt(i);
  return aus;
}

/** Alle vier Schnitte in das Dokument einbetten (nur die gebrauchten Zeichen landen in der Datei) */
export async function schriftenEinbetten(doc: PDFDocument): Promise<Schriften> {
  const fontkit = (await import('@pdf-lib/fontkit')).default;
  doc.registerFontkit(fontkit);
  const aus = {} as Schriften;
  for (const s of Object.keys(DATEIEN) as Schnitt[]) {
    aus[s] = [];
    for (const url of DATEIEN[s]) {
      const font = await doc.embedFont(bytesAus(url), { subset: true });
      aus[s].push({ font, zeichen: new Set(font.getCharacterSet()) });
    }
  }
  return aus;
}

/** Vektor-Zeichen für Symbole, die die Schrift nicht kennt — Pfade in einem Feld 10 × 10 (oben 0, Grundlinie ~7,8) */
export interface Symbol { pfad: string; breite: number; fuellen?: boolean }
const kasten = 'M1 1.6 H7.4 V7.8 H1 Z';
export const SYMBOLE: Record<string, Symbol> = {
  kasten: { pfad: kasten, breite: 9 },
  kastenHaken: { pfad: `${kasten} M2.2 4.9 L3.8 6.5 L6.4 2.9`, breite: 9 },
  haken: { pfad: 'M1.2 4.9 L3.4 7.1 L7.6 2', breite: 9 },
  kreuz: { pfad: 'M1.8 2.2 L7 7.4 M7 2.2 L1.8 7.4', breite: 9 },
  raute: { pfad: 'M4.4 1.4 L7.6 4.6 L4.4 7.8 L1.2 4.6 Z', breite: 9, fuellen: true },
  balken: { pfad: 'M0.6 3.6 H8.6 V5.8 H0.6 Z', breite: 9.4, fuellen: true },
  rechts: { pfad: 'M0.8 4.7 H8 M5.4 2.2 L8.1 4.7 L5.4 7.2', breite: 9.2 },
  links: { pfad: 'M8.4 4.7 H1.2 M3.8 2.2 L1.1 4.7 L3.8 7.2', breite: 9.2 },
  punkt: { pfad: 'M4.4 2 A2.7 2.7 0 1 0 4.4 7.4 A2.7 2.7 0 1 0 4.4 2 Z', breite: 8.8, fuellen: true },
  kreis: { pfad: 'M4.4 2 A2.7 2.7 0 1 0 4.4 7.4 A2.7 2.7 0 1 0 4.4 2 Z', breite: 8.8 },
  quadrat: { pfad: 'M1.4 2.2 H7.2 V7.6 H1.4 Z', breite: 8.6, fuellen: true },
  stern: { pfad: 'M4.6 1.2 L5.6 3.9 L8.4 4 L6.2 5.7 L7 8.4 L4.6 6.8 L2.2 8.4 L3 5.7 L0.8 4 L3.6 3.9 Z', breite: 9.2, fuellen: true },
  fehlt: { pfad: 'M1.6 2 H6.6 V7.8 H1.6 Z', breite: 8.2 },
};
/** Zeichen → Symbol (was die Schrift nicht hat und häufig vorkommt); Emoji als Escape, M397 sucht Emojis im Quelltext */
const ZU_SYMBOL: Record<string, string> = {
  '☐': 'kasten', '□': 'kasten', '☑': 'kastenHaken', '☒': 'kastenHaken', '\u2705': 'kastenHaken',
  '✓': 'haken', '✔': 'haken', '✗': 'kreuz', '✘': 'kreuz', '\u274C': 'kreuz',
  '◆': 'raute', '♦': 'raute', '▬': 'balken', '→': 'rechts', '⇒': 'rechts', '➜': 'rechts', '➔': 'rechts', '⟶': 'rechts',
  '←': 'links', '⇐': 'links', '●': 'punkt', '\u26AB': 'punkt', '○': 'kreis', '◯': 'kreis', '■': 'quadrat', '▪': 'quadrat',
  '★': 'stern', '\u2B50': 'stern', '☆': 'stern',
};
/** Unsichtbare Zeichen und Steuerzeichen, die nichts zeichnen sollen */
// eslint-disable-next-line no-control-regex
const UNSICHTBAR = /[\u0000-\u0008\u000b-\u001f\u007f​-‍⁠︀-️﻿]/u;

export interface Stueck { text: string; font: PDFFont | null; symbol?: Symbol }

/**
 * Text in Stücke zerlegen, die je mit einer Datei (oder als Symbol) gezeichnet werden. Tabulatoren werden zu
 * Leerzeichen, Unsichtbares fällt weg.
 */
export function stuecke(text: string, s: Schriften, schnitt: Schnitt): Stueck[] {
  const dateien = s[schnitt];
  const aus: Stueck[] = [];
  let lauf: Stueck | null = null;
  for (const roh of text.replace(/\t/g, '    ')) {
    if (UNSICHTBAR.test(roh)) continue;
    const cp = roh.codePointAt(0)!;
    const datei = dateien.find((d) => d.zeichen.has(cp));
    if (datei) {
      if (lauf && lauf.font === datei.font) lauf.text += roh;
      else { lauf = { text: roh, font: datei.font }; aus.push(lauf); }
      continue;
    }
    lauf = null;
    // Emoji-Varianten, Hautfarben: gehören zum Zeichen davor
    if (/[\u{1f3fb}-\u{1f3ff}]/u.test(roh)) continue;
    aus.push({ text: roh, font: null, symbol: SYMBOLE[ZU_SYMBOL[roh] ?? 'fehlt'] });
  }
  return aus;
}

/** Breite eines Stücks in Punkt */
export function stueckBreite(st: Stueck, groesse: number): number {
  if (st.symbol) return (st.symbol.breite / 10) * groesse;
  return st.font ? st.font.widthOfTextAtSize(st.text, groesse) : 0;
}
