// M575: Das Foto einer Visitenkarte vorbereiten — fürs Ansehen auf der Kontakt-Karte und für die Texterkennung.
//
// Ein Handy-Foto ist 12 Megapixel groß, zeigt Tisch und Schatten um die Karte und liegt selten ganz gerade. Hier,
// ohne Bibliothek und ohne Perspektiv-Zauberei:
//   1. Karte im Foto finden: Hintergrundfarbe aus dem Rand schätzen, die Fläche, die sich davon abhebt und dicht ist,
//      ist die Karte (`kartenRahmen`). Findet sich keine klare Fläche (weiße Karte auf weißem Tisch, schon
//      zugeschnittenes Bild), bleibt das Bild, wie es ist — lieber nichts abschneiden als Text.
//   2. Schräglage messen: Die Textzeilen werfen bei richtiger Drehung die schärfsten Schatten auf die Senkrechte
//      (Projektionsprofil, `schraeglage`, ±12°). Ab 0,6° wird das Bild gerade gedreht und die Karte noch einmal gesucht.
//   3. Verkleinern: höchstens 1200 Punkte an der langen Seite, JPEG; Ziel deutlich unter 400 KB (`ZIEL_ZEICHEN`).
//   4. Für die Erkennung eine eigene Fassung: groß genug für kleine Schrift, Graustufen, Kontrast gestreckt, und eine
//      dunkle Karte mit heller Schrift umgekehrt (die Engine liest dunkel auf hell am besten).
// Was hier entsteht, ist ein Vorschlag; von Hand zuschneiden geht danach mit dem Bild-Editor (M395).

export interface VkBild {
  /** Das Bild für die Karte (data:image/jpeg) */
  dataUrl: string;
  breite: number;
  hoehe: number;
  /** Fassung für die Texterkennung (PNG) */
  ocr: Blob;
  /** Ränder abgeschnitten? Gerade gedreht um … Grad? (für Hinweise und Prüfreihen) */
  beschnitten: boolean;
  winkel: number;
}

/** Lange Seite des gespeicherten Bildes */
export const VK_MAX = 1200;
/** So lang darf die data-Adresse höchstens werden (≈ 300 KB Bilddaten) */
export const ZIEL_ZEICHEN = 400_000;

type Quelle = HTMLCanvasElement | HTMLImageElement | ImageBitmap;
const leinwand = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
};
const masse = (q: Quelle): { w: number; h: number } => (q instanceof HTMLImageElement ? { w: q.naturalWidth, h: q.naturalHeight } : { w: q.width, h: q.height });
const ctx2d = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Kein Canvas');
  return g;
};

/** Bild laden — Fotos vom Handy in der Lage, in der sie aufgenommen wurden (EXIF-Drehung) */
export async function bildLaden(quelle: Blob | string): Promise<HTMLCanvasElement> {
  let q: Quelle;
  if (typeof quelle !== 'string' && typeof createImageBitmap === 'function') {
    try { q = await createImageBitmap(quelle, { imageOrientation: 'from-image' }); }
    catch { q = await bildElement(URL.createObjectURL(quelle), true); }
  } else q = await bildElement(typeof quelle === 'string' ? quelle : URL.createObjectURL(quelle), typeof quelle !== 'string');
  const { w, h } = masse(q);
  if (!(w > 0 && h > 0)) throw new Error('Leeres Bild');
  // Arbeitsfassung: höchstens 2400 Punkte (12 Megapixel brauchen niemand — und kosten Speicher)
  const f = Math.min(1, 2400 / Math.max(w, h));
  const c = leinwand(w * f, h * f);
  const g = ctx2d(c);
  g.fillStyle = '#fff';   // Durchsichtiges (PNG) auf Weiß, wie auf Papier
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(q, 0, 0, c.width, c.height);
  if ('close' in q && typeof q.close === 'function') q.close();
  return c;
}
async function bildElement(url: string, frei: boolean): Promise<HTMLImageElement> {
  const i = new Image();
  i.decoding = 'async';
  i.src = url;
  try { await i.decode(); return i; } finally { if (frei) setTimeout(() => URL.revokeObjectURL(url), 0); }
}

interface Rahmen { x: number; y: number; w: number; h: number }

/** Kleine Fassung für die Analyse (Pixel als Graustufe und Farbe) */
function klein(c: HTMLCanvasElement, max = 480): { d: Uint8ClampedArray; w: number; h: number; f: number } {
  const f = Math.min(1, max / Math.max(c.width, c.height));
  const k = leinwand(c.width * f, c.height * f);
  const g = ctx2d(k);
  g.drawImage(c, 0, 0, k.width, k.height);
  return { d: g.getImageData(0, 0, k.width, k.height).data, w: k.width, h: k.height, f: k.width / c.width };
}
const median = (a: number[]): number => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/** Hintergrund aus dem Bildrand: mittlere Farbe und wie einheitlich der Rand ist */
function randFarbe(d: Uint8ClampedArray, w: number, h: number): { r: number; g: number; b: number; einheitlich: number } {
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.04));
  const r: number[] = []; const gg: number[] = []; const b: number[] = [];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    if (x >= band && x < w - band && y >= band && y < h - band) continue;
    const i = (y * w + x) * 4;
    r.push(d[i]); gg.push(d[i + 1]); b.push(d[i + 2]);
  }
  const m = { r: median(r), g: median(gg), b: median(b) };
  let nah = 0;
  for (let i = 0; i < r.length; i += 1) if (Math.abs(r[i] - m.r) + Math.abs(gg[i] - m.g) + Math.abs(b[i] - m.b) < 60) nah += 1;
  return { ...m, einheitlich: r.length ? nah / r.length : 0 };
}

/**
 * Die Karte im Foto: die dichte Fläche, die sich vom Hintergrund abhebt. null = keine klare Karte (dann nicht schneiden).
 */
export function kartenRahmen(c: HTMLCanvasElement): Rahmen | null {
  const { d, w, h, f } = klein(c);
  const bg = randFarbe(d, w, h);
  if (bg.einheitlich < 0.55) return null;   // Rand ist selbst unruhig: kein Tisch zu sehen, schon zugeschnitten
  const maske = new Uint8Array(w * h);
  for (let i = 0, p = 0; p < w * h; p += 1, i += 4) {
    maske[p] = Math.abs(d[i] - bg.r) + Math.abs(d[i + 1] - bg.g) + Math.abs(d[i + 2] - bg.b) > 70 ? 1 : 0;
  }
  const spalten = new Array<number>(w).fill(0);
  const zeilen = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (maske[y * w + x]) { spalten[x] += 1; zeilen[y] += 1; }
  const lauf = (a: number[]): [number, number] | null => {
    const grenze = Math.max(...a) * 0.5;
    if (grenze < 3) return null;
    let best: [number, number] | null = null; let start = -1;
    for (let i = 0; i <= a.length; i += 1) {
      if (i < a.length && a[i] >= grenze) { if (start < 0) start = i; continue; }
      if (start >= 0 && (!best || i - start > best[1] - best[0])) best = [start, i];
      start = -1;
    }
    return best;
  };
  const sx = lauf(spalten); const sy = lauf(zeilen);
  if (!sx || !sy) return null;
  const r = { x: sx[0], y: sy[0], w: sx[1] - sx[0], h: sy[1] - sy[0] };
  // Eine Karte im Foto liegt ringsum frei. Reicht die Fläche an einen Bildrand, ist es eine farbige Fläche AUF der
  // Karte (Logo-Feld, Farbbalken) — die Karte ist dann schon zugeschnitten und wird nicht weiter beschnitten.
  const rx = Math.max(2, w * 0.015); const ry = Math.max(2, h * 0.015);
  if (r.x < rx || r.y < ry || r.x + r.w > w - rx || r.y + r.h > h - ry) return null;
  const anteil = (r.w * r.h) / (w * h);
  if (anteil < 0.1 || anteil > 0.94) return null;
  let dicht = 0;
  for (let y = r.y; y < r.y + r.h; y += 1) for (let x = r.x; x < r.x + r.w; x += 1) dicht += maske[y * w + x];
  if (dicht / (r.w * r.h) < 0.6) return null;   // nur Schrift hebt sich ab, keine Kartenfläche: nicht schneiden
  const seite = r.w / r.h;
  if (seite < 0.4 || seite > 2.6) return null;
  // zurück in die volle Größe, einen Hauch nach innen (Kante und Schatten weg)
  const innen = 0.006;
  return {
    x: Math.round((r.x / f) + c.width * innen), y: Math.round((r.y / f) + c.height * innen),
    w: Math.round((r.w / f) - 2 * c.width * innen), h: Math.round((r.h / f) - 2 * c.height * innen),
  };
}

/** Schräglage der Textzeilen in Grad (positiv: Zeilen fallen nach rechts ab). 0, wenn unklar. */
export function schraeglage(c: HTMLCanvasElement, r: Rahmen | null): number {
  const rr = r ?? { x: 0, y: 0, w: c.width, h: c.height };
  // innerer Bereich: Ecken eines schräg liegenden Kartenrahmens sollen nicht als „Schrift" zählen
  const ix = rr.x + rr.w * 0.08; const iy = rr.y + rr.h * 0.08; const iw = rr.w * 0.84; const ih = rr.h * 0.84;
  const f = Math.min(1, 640 / Math.max(iw, ih));
  const k = leinwand(iw * f, ih * f);
  const g = ctx2d(k);
  g.drawImage(c, ix, iy, iw, ih, 0, 0, k.width, k.height);
  const d = g.getImageData(0, 0, k.width, k.height).data;
  const lum: number[] = [];
  for (let i = 0; i < d.length; i += 4) lum.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  const m = median(lum);
  const px: number[] = []; const py: number[] = [];
  for (let y = 0; y < k.height; y += 1) for (let x = 0; x < k.width; x += 1) if (Math.abs(lum[y * k.width + x] - m) > 70) { px.push(x - k.width / 2); py.push(y - k.height / 2); }
  if (px.length < 200 || px.length > lum.length * 0.45) return 0;
  const schritt = Math.max(1, Math.floor(px.length / 40000));
  const guete = (grad: number): number => {
    const a = (grad * Math.PI) / 180; const s = Math.sin(a); const co = Math.cos(a);
    const hist = new Map<number, number>();
    for (let i = 0; i < px.length; i += schritt) { const v = Math.round(py[i] * co - px[i] * s); hist.set(v, (hist.get(v) ?? 0) + 1); }
    let q = 0; for (const n of hist.values()) q += n * n;
    return q;
  };
  let best = 0; let bestQ = guete(0); const null0 = bestQ;
  for (let a = -12; a <= 12; a += 0.5) { const q = guete(a); if (q > bestQ) { bestQ = q; best = a; } }
  for (let a = best - 0.4; a <= best + 0.4; a += 0.1) { const q = guete(a); if (q > bestQ) { bestQ = q; best = a; } }
  if (Math.abs(best) < 0.6 || bestQ < null0 * 1.08) return 0;
  return Math.round(best * 10) / 10;
}

/** Um `grad` gegen die Schräglage drehen; die frei werdenden Ecken in der Farbe des Hintergrunds */
function gerade(c: HTMLCanvasElement, grad: number): HTMLCanvasElement {
  const a = (grad * Math.PI) / 180;
  const w = Math.abs(c.width * Math.cos(a)) + Math.abs(c.height * Math.sin(a));
  const h = Math.abs(c.width * Math.sin(a)) + Math.abs(c.height * Math.cos(a));
  const { d, w: kw, h: kh } = klein(c, 200);
  const bg = randFarbe(d, kw, kh);
  const n = leinwand(w, h);
  const g = ctx2d(n);
  g.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
  g.fillRect(0, 0, n.width, n.height);
  g.translate(n.width / 2, n.height / 2);
  g.rotate(-a);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return n;
}

function ausschnitt(c: HTMLCanvasElement, r: Rahmen | null, max: number): HTMLCanvasElement {
  const rr = r ?? { x: 0, y: 0, w: c.width, h: c.height };
  const f = Math.min(1, max / Math.max(rr.w, rr.h));
  const n = leinwand(rr.w * f, rr.h * f);
  const g = ctx2d(n);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, rr.x, rr.y, rr.w, rr.h, 0, 0, n.width, n.height);
  return n;
}

/** JPEG, das unter ZIEL_ZEICHEN bleibt: erst die Qualität, dann die Größe senken */
export function alsJpeg(c0: HTMLCanvasElement, ziel = ZIEL_ZEICHEN): { url: string; c: HTMLCanvasElement } {
  let c = c0;
  for (let runde = 0; runde < 6; runde += 1) {
    for (const q of [0.86, 0.78, 0.68]) {
      const url = c.toDataURL('image/jpeg', q);
      if (url.length <= ziel) return { url, c };
    }
    c = ausschnitt(c, null, Math.max(c.width, c.height) * 0.8);
  }
  return { url: c.toDataURL('image/jpeg', 0.6), c };
}

/** Fassung für die Erkennung: ~1800 Punkte breit, Graustufen, Kontrast gestreckt, helle Schrift auf Dunkel umgekehrt */
export async function ocrFassung(c0: HTMLCanvasElement): Promise<Blob> {
  const f = Math.min(2, Math.max(0.5, 1800 / Math.max(c0.width, c0.height)));
  const c = leinwand(c0.width * f, c0.height * f);
  const g = ctx2d(c);
  g.imageSmoothingQuality = 'high';
  g.drawImage(c0, 0, 0, c.width, c.height);
  const bild = g.getImageData(0, 0, c.width, c.height);
  const d = bild.data;
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < d.length; i += 4) {
    const l = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = l; hist[l] += 1;
  }
  const n = d.length / 4;
  const perz = (p: number) => { let s = 0; for (let v = 0; v < 256; v += 1) { s += hist[v]; if (s >= n * p) return v; } return 255; };
  const unten = perz(0.02); const oben = perz(0.98); const mitte = perz(0.5);
  const umkehren = mitte < 115;   // überwiegend dunkel: helle Schrift auf dunkler Karte
  const spanne = Math.max(30, oben - unten);
  for (let i = 0; i < d.length; i += 4) {
    let v = ((d[i] - unten) * 255) / spanne;
    v = Math.max(0, Math.min(255, v));
    if (umkehren) v = 255 - v;
    d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
  }
  g.putImageData(bild, 0, 0);
  return new Promise((ok, fehler) => c.toBlob((b) => (b ? ok(b) : fehler(new Error('Kein PNG'))), 'image/png'));
}

/** Foto oder Bild → Visitenkarte (zugeschnitten, gerade, verkleinert) und Fassung für die Erkennung */
export async function visitenkarteVorbereiten(quelle: Blob | string, opt: { zuschneiden?: boolean } = {}): Promise<VkBild> {
  let c = await bildLaden(quelle);
  const auto = opt.zuschneiden !== false;
  let r = auto ? kartenRahmen(c) : null;
  const winkel = auto ? schraeglage(c, r) : 0;
  if (winkel) {
    c = gerade(c, winkel);
    r = kartenRahmen(c);
  }
  const voll = ausschnitt(c, r, 2400);
  const { url, c: klein2 } = alsJpeg(ausschnitt(voll, null, VK_MAX));
  return { dataUrl: url, breite: klein2.width, hoehe: klein2.height, ocr: await ocrFassung(voll), beschnitten: !!r, winkel };
}
