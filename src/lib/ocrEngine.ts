/**
 * M452: Die Texterkennung selbst — NUR über `import()` aus textInBildern.ts laden.
 *
 * Hier hängt tesseract.js dran (Apache-2.0). Das Modul darf nie in den Start-Bundle: Die Engine samt
 * Sprachdaten ist rund 9 MB schwer und wird erst gebraucht, wenn ein Bild ohne erkannten Text auf einem
 * Board liegt und der Rechner gerade nichts zu tun hat.
 *
 * Woher die Dateien kommen:
 *   · Web-App (GitHub Pages): aus `ocr/` neben der App — der Build legt Worker, Kern (WASM) und die
 *     Sprachdaten Deutsch + Englisch dorthin (vite.config.ts, `ocrDateienKopieren`). Kein fremdes CDN.
 *   · Portable Datei (file://): Die 9 MB passen nicht sinnvoll in eine HTML-Datei, die man per Mail
 *     weitergibt. Sie holt die Dateien beim ersten Bedarf von der Web-Adresse der App — die Bilder
 *     selbst verlassen das Gerät nie. Ohne Netz bleibt die Erkennung für diese Sitzung aus.
 * Die Sprachdaten legt tesseract.js nach dem ersten Laden in der IndexedDB ab; danach geht es offline.
 */
import { createWorker, type Worker } from 'tesseract.js';

const WEB_ADRESSE = 'https://hannespix.github.io/pixinotes/ocr/';

export function ocrBasis(): string {
  if (import.meta.env.MODE === 'single') return WEB_ADRESSE;
  return new URL('ocr/', document.baseURI).href;
}

let worker: Promise<Worker> | null = null;
let ruhe: ReturnType<typeof setTimeout> | null = null;

function holeWorker(): Promise<Worker> {
  if (!worker) {
    const basis = ocrBasis();
    worker = createWorker(['deu', 'eng'], 1, {
      workerPath: `${basis}worker.min.js`,
      corePath: basis,
      langPath: basis,
      // Ein Blob-Worker lädt das Skript per importScripts — so klappt es auch aus der portablen Datei
      workerBlobURL: true,
      gzip: true,
    });
    worker.catch(() => { worker = null; });
  }
  return worker;
}

/** Nach einer Minute ohne Bild den Worker beenden — er hält gut 100 MB Speicher */
function ruheEinplanen(): void {
  if (ruhe) clearTimeout(ruhe);
  ruhe = setTimeout(() => {
    const w = worker;
    worker = null;
    void w?.then((x) => x.terminate()).catch(() => { /* schon weg */ });
  }, 60_000);
}

/** Erkannten Rohtext aufräumen: leere Zeilen und Zeilen ohne zwei Buchstaben/Ziffern (Rauschen) raus */
export function textAufraeumen(roh: string): string {
  return roh
    .split('\n')
    .map((z) => z.replace(/\s+/g, ' ').trim())
    .filter((z) => (z.match(/[\p{L}\d]/gu) ?? []).length >= 2)
    .join('\n')
    .trim();
}

export async function erkenne(bild: Blob): Promise<string> {
  if (ruhe) clearTimeout(ruhe);
  try {
    const w = await holeWorker();
    const { data } = await w.recognize(bild);
    return textAufraeumen(data.text ?? '');
  } finally {
    ruheEinplanen();
  }
}

/** M575: Eine erkannte Zeile mit Lage, Schrifthöhe (Pixel) und Sicherheit (0–100) */
export interface OcrZeile { text: string; x: number; y: number; breite: number; hoehe: number; conf: number }

/**
 * M575: Text MIT Zeilen-Geometrie (für Visitenkarten: die größte Schrift ist meist der Name). Dieselbe Engine und
 * derselbe Worker wie `erkenne`; `rotateAuto` richtet eine leicht schräge Aufnahme für die Erkennung gerade.
 * Eine Zeile mit großer Lücke zwischen zwei Wörtern sind zwei Spalten („Lindenweg 12      T +49 761 …") — sie kommt
 * als zwei Stücke zurück. `verstreut` liest mit dem Seitenmodus „verstreuter Text" (PSM 11): Er findet einzelne
 * Zeilen, die der normale Modus übersieht (gesperrte Großbuchstaben, Text neben Flächen); danach gilt wieder der
 * normale Modus, den auch die Bild-Karten nutzen.
 */
export async function erkenneZeilen(bild: Blob, opt: { verstreut?: boolean } = {}): Promise<{ text: string; zeilen: OcrZeile[] }> {
  if (ruhe) clearTimeout(ruhe);
  const w = await holeWorker();
  try {
    if (opt.verstreut) await w.setParameters({ tessedit_pageseg_mode: '11' as never });
    const { data } = await w.recognize(bild, { rotateAuto: true }, { text: true, blocks: true });
    const zeilen: OcrZeile[] = [];
    for (const b of data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) {
      const bb = l.bbox;
      // Schrifthöhe: Zeilenhöhe ohne Unterlängen — die Box allein wächst mit „g", „y", „p"
      const hoehe = Math.max(1, l.rowAttributes?.rowHeight ? l.rowAttributes.rowHeight - (l.rowAttributes.descenders ?? 0) : bb.y1 - bb.y0);
      const worte = (l.words ?? []).filter((x) => x.text?.trim());
      if (!worte.length) {
        const text = (l.text ?? '').replace(/\s+/g, ' ').trim();
        if (text) zeilen.push({ text, x: bb.x0, y: bb.y0, breite: bb.x1 - bb.x0, hoehe, conf: l.confidence ?? 0 });
        continue;
      }
      let stueck: typeof worte = [];
      const raus = () => {
        if (!stueck.length) return;
        const x0 = Math.min(...stueck.map((x) => x.bbox.x0)); const x1 = Math.max(...stueck.map((x) => x.bbox.x1));
        const conf = stueck.reduce((a, x) => a + (x.confidence ?? 0), 0) / stueck.length;
        zeilen.push({ text: stueck.map((x) => x.text.trim()).join(' '), x: x0, y: bb.y0, breite: x1 - x0, hoehe, conf });
        stueck = [];
      };
      for (const wo of worte) {
        const vor = stueck[stueck.length - 1];
        if (vor && wo.bbox.x0 - vor.bbox.x1 > hoehe * 1.6) raus();
        stueck.push(wo);
      }
      raus();
    }
    return { text: textAufraeumen(data.text ?? ''), zeilen };
  } finally {
    if (opt.verstreut) await w.setParameters({ tessedit_pageseg_mode: '3' as never }).catch(() => {});
    ruheEinplanen();
  }
}
