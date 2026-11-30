// M549: Den Text eines Dokuments seitenweise auslesen — nur nachgeladen (dokumentSuche.ts), nie im Start.
//
// Grenzen, die bewusst so sind: höchstens MAX_SEITEN Seiten und MAX_ZEICHEN Zeichen je Dokument. Mehr braucht die
// Suche nicht, um ein Dokument zu finden, und mehr kostete Speicher und Zeit beim Bauen des Such-Index. Was darüber
// hinausgeht, ist als `gekuerzt` vermerkt.
//
// Seiten zählen wie in der Karte: bei der PDF die Seiten des Dokuments, beim Word-Dokument die Seiten, in die
// docx-preview es aufteilt (M337: an Seitenumbrüchen und an den Stellen, an denen Word beim letzten Speichern eine
// neue Seite begonnen hat). So öffnet ein Treffer auf „Seite 2" die Karte auch auf ihrer Seite 2.
import type { DokumentArt, DokumentText } from './dokumentSucheStand';

export const MAX_SEITEN = 300;
export const MAX_ZEICHEN = 250_000;

type Ergebnis = Omit<DokumentText, 'fp' | 'am'>;

/** Seiten auf die Zeichengrenze kürzen */
function begrenzen(seiten: string[], gekuerzt: boolean): { seiten: string[]; gekuerzt: boolean } {
  let rest = MAX_ZEICHEN;
  const aus: string[] = [];
  for (const s of seiten) {
    if (rest <= 0) { gekuerzt = true; break; }
    if (s.length > rest) { aus.push(s.slice(0, rest)); gekuerzt = true; rest = 0; continue; }
    aus.push(s);
    rest -= s.length;
  }
  return { seiten: aus, gekuerzt };
}

async function pdfSeiten(blob: Blob): Promise<Ergebnis> {
  const { getPdfjs } = await import('./pdf');
  const pdfjs = await getPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  try {
    const anzahl = Math.min(doc.numPages, MAX_SEITEN);
    const seiten: string[] = [];
    let zeichen = 0;
    for (let i = 1; i <= anzahl && zeichen < MAX_ZEICHEN; i++) {
      const seite = await doc.getPage(i);
      const inhalt = await seite.getTextContent();
      let zeile = '';
      const zeilen: string[] = [];
      for (const st of inhalt.items) {
        const t = st as { str?: string; hasEOL?: boolean };
        if (typeof t.str !== 'string') continue;
        zeile += t.str;
        if (t.hasEOL) { zeilen.push(zeile.trimEnd()); zeile = ''; }
      }
      if (zeile.trim()) zeilen.push(zeile.trimEnd());
      const text = zeilen.filter((z) => z.trim()).join('\n');
      seiten.push(text);
      zeichen += text.length;
      seite.cleanup();
    }
    const gescannt = doc.numPages > 0 && seiten.every((s) => !s.trim());
    const b = begrenzen(seiten, doc.numPages > seiten.length);
    return { seiten: gescannt ? [] : b.seiten, nummern: true, gescannt: gescannt || undefined, gekuerzt: b.gekuerzt || undefined };
  } finally {
    try { await doc.destroy(); } catch { /* egal */ }
  }
}

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

/** Text eines Word-Elements (Lauf, Link, Tabelle …): w:t, Tabulatoren und Zeilenumbrüche */
function wortText(el: Element): string {
  let t = '';
  const gehe = (k: Element) => {
    for (const c of Array.from(k.children)) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === 't') t += c.textContent ?? '';
      else if (c.localName === 'tab') t += '\t';
      else if (c.localName === 'br' && c.getAttributeNS(W, 'type') !== 'page') t += ' ';
      else if (c.localName === 'p') { gehe(c); t += '\n'; }
      else if (c.localName === 'tc') { gehe(c); t += ' '; }
      else gehe(c);
    }
  };
  gehe(el);
  return t;
}

const istUmbruch = (c: Element): boolean =>
  c.namespaceURI === W && ((c.localName === 'br' && c.getAttributeNS(W, 'type') === 'page') || c.localName === 'lastRenderedPageBreak');

/**
 * Word: Absätze des Dokumentkörpers in Seiten — nach den Regeln von docx-preview (splitBySection): Ein Absatz mit
 * „Seitenumbruch oberhalb" beginnt eine neue Seite; enthält ein Lauf des Absatzes einen Seitenumbruch (oder die Marke
 * „hier begann beim letzten Speichern eine neue Seite"), gehört alles ab dieser Stelle auf die nächste Seite.
 * Abschnittswechsel ohne Umbruch bleiben auf derselben Seite.
 */
async function docxSeiten(blob: Blob): Promise<Ergebnis> {
  const { ZipArchive } = await import('./unzip');
  const zip = await ZipArchive.open(await blob.arrayBuffer());
  const xml = await zip.text('word/document.xml');
  if (!xml) return { seiten: [], nummern: true };
  const dom = new DOMParser().parseFromString(xml, 'application/xml');
  const body = dom.getElementsByTagNameNS(W, 'body')[0];
  if (!body) return { seiten: [], nummern: true };
  const seiten: string[] = [''];
  const neueSeite = () => { seiten.push(''); };
  const dazu = (t: string) => { seiten[seiten.length - 1] += t; };
  for (const el of Array.from(body.children)) {
    if (el.namespaceURI !== W) continue;
    if (el.localName !== 'p') { dazu(`${wortText(el)}\n`); continue; }
    const pPr = Array.from(el.children).find((c) => c.localName === 'pPr');
    const vorher = pPr && Array.from(pPr.children).some((c) => c.localName === 'pageBreakBefore' && c.getAttributeNS(W, 'val') !== '0' && c.getAttributeNS(W, 'val') !== 'false');
    if (vorher && seiten[seiten.length - 1].trim()) neueSeite();
    let umbrochen = false;
    for (const k of Array.from(el.children)) {
      if (k.localName === 'pPr') continue;
      if (!umbrochen && k.localName === 'r' && k.namespaceURI === W) {
        // Lauf mit Umbruch: was davor steht, bleibt auf dieser Seite
        const kinder = Array.from(k.children);
        const at = kinder.findIndex(istUmbruch);
        if (at >= 0) {
          for (const c of kinder.slice(0, at)) if (c.localName === 't') dazu(c.textContent ?? '');
          neueSeite();
          umbrochen = true;
          for (const c of kinder.slice(at + 1)) if (c.localName === 't') dazu(c.textContent ?? ''); else if (c.localName === 'tab') dazu('\t');
          continue;
        }
      }
      dazu(wortText(k));
    }
    dazu('\n');
    if (seiten.length > MAX_SEITEN) break;
  }
  const roh = seiten.slice(0, MAX_SEITEN).map((s) => s.replace(/\n{3,}/g, '\n\n').trim());
  const b = begrenzen(roh, seiten.length > MAX_SEITEN);
  return { seiten: b.seiten, nummern: true, gekuerzt: b.gekuerzt || undefined };
}

async function xlsxText(blob: Blob): Promise<Ergebnis> {
  const [{ ZipArchive }, { leseXlsx }] = await Promise.all([import('./unzip'), import('./xlsx')]);
  const buf = await blob.arrayBuffer();
  const zip = await ZipArchive.open(buf);
  const blaetter = zip.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).length;
  const teile: string[] = [];
  for (let i = 0; i < Math.min(blaetter, 20); i++) {
    const blatt = await leseXlsx(buf, i);
    const zeilen: string[] = [blatt.name];
    for (let z = 1; z <= Math.min(blatt.zeilen, 2000); z++) {
      const felder: string[] = [];
      for (let sp = 0; sp < Math.min(blatt.spalten, 60); sp++) {
        let name = '';
        for (let n = sp + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
        const w = blatt.zellen[`${name}${z}`] ?? '';
        if (w && !w.startsWith('=')) felder.push(w);
      }
      if (felder.length) zeilen.push(felder.join(' | '));
    }
    teile.push(zeilen.join('\n'));
  }
  const b = begrenzen([teile.join('\n\n')], false);
  return { seiten: b.seiten, nummern: false, gekuerzt: b.gekuerzt || undefined };
}

/** Text eines Dokuments, seitenweise */
export async function dokumentLesen(blob: Blob, art: DokumentArt): Promise<Ergebnis> {
  if (art === 'pdf') return pdfSeiten(blob);
  if (art === 'docx') return docxSeiten(blob);
  if (art === 'xlsx') return xlsxText(blob);
  const roh = await blob.slice(0, MAX_ZEICHEN * 4).text();
  const b = begrenzen([roh], blob.size > MAX_ZEICHEN * 4);
  return { seiten: b.seiten, nummern: false, gekuerzt: b.gekuerzt || undefined };
}
