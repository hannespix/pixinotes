// M607: Bilder für das Board-PDF — Aufnahmen der Fläche (Deckblatt, Rahmen, einzelne Karten) und Bilder aus den
// Karten. Nur Eingebettetes (data:, blob:, Geräte-Ablage) wird gelesen; eine Webadresse holt der Export nicht (er
// läuft ohne Netz). PNG und JPEG gehen unverändert hinein, alles andere (WebP, GIF, SVG) über eine Leinwand als PNG.
import type { AppNode } from '../../types';
import { bereichAlsBild } from '../exporter';
import { loadFile } from '../fileStore';
import type { BildDaten } from './satz';

export function bytesAusDataUrl(url: string): { bytes: Uint8Array; mime: string } | null {
  const komma = url.indexOf(',');
  if (!/^data:/i.test(url) || komma < 0) return null;
  const kopf = url.slice(5, komma);
  const mime = (kopf.split(';')[0] || 'application/octet-stream').toLowerCase();
  try {
    if (/;base64/i.test(kopf)) {
      const bin = atob(url.slice(komma + 1));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return { bytes, mime };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(url.slice(komma + 1))), mime };
  } catch { return null; }
}

const istPng = (b: Uint8Array) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const istJpg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Bild über eine Leinwand in PNG wandeln (höchstens `max` Pixel an der längeren Seite) */
async function ueberLeinwand(src: string, max = 2400): Promise<BildDaten | null> {
  const img = new Image();
  try {
    await new Promise<void>((ok, fehler) => { img.onload = () => ok(); img.onerror = () => fehler(new Error('Bild')); img.src = src; });
  } catch { return null; }
  const w0 = img.naturalWidth || img.width || 600; const h0 = img.naturalHeight || img.height || 400;
  const f = Math.min(1, max / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * f)); c.height = Math.max(1, Math.round(h0 * f));
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  try {
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
    return blob ? { bytes: new Uint8Array(await blob.arrayBuffer()), typ: 'png' } : null;
  } catch { return null; }
}

/** Bild aus Bytes: PNG und JPEG direkt, sonst über die Leinwand */
export async function bildAusBytes(bytes: Uint8Array, mime = ''): Promise<BildDaten | null> {
  if (istPng(bytes)) return { bytes, typ: 'png' };
  if (istJpg(bytes)) return { bytes, typ: 'jpg' };
  if (!/^image\//.test(mime) && mime) return null;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime || 'image/png' }));
  try { return await ueberLeinwand(url); } finally { URL.revokeObjectURL(url); }
}

/** Bild aus einer Quelle einer Karte — nur data: und blob: (kein Netz) */
export async function bildAusQuelle(src: unknown): Promise<BildDaten | null> {
  if (typeof src !== 'string' || !src) return null;
  if (/^data:image\//i.test(src)) {
    const d = bytesAusDataUrl(src);
    if (!d) return null;
    return bildAusBytes(d.bytes, d.mime);
  }
  if (/^blob:/i.test(src)) {
    try { const b = await (await fetch(src)).blob(); return bildAusBytes(new Uint8Array(await b.arrayBuffer()), b.type); } catch { return null; }
  }
  return null;
}

/** Inhalt einer Datei- oder Bild-Karte: Geräte-Ablage, sonst eingebettet. Nie aus dem Netz. */
export async function dateiInhalt(n: AppNode): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const d = (n.data ?? {}) as { dataUrl?: unknown; src?: unknown; mime?: unknown };
  const blob = await loadFile(n.id).catch(() => undefined);
  if (blob) return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || (typeof d.mime === 'string' ? d.mime : '') };
  const url = typeof d.dataUrl === 'string' ? d.dataUrl : typeof d.src === 'string' ? d.src : '';
  if (/^data:/i.test(url)) return bytesAusDataUrl(url);
  if (/^blob:/i.test(url)) {
    try { const b = await (await fetch(url)).blob(); return { bytes: new Uint8Array(await b.arrayBuffer()), mime: b.type }; } catch { return null; }
  }
  return null;
}

/** Aufnahme eines Ausschnitts der Fläche als JPEG (Faktor 2 — scharf auf Papier) */
export async function aufnahme(nodes: AppNode[], o: { edges?: Array<{ id: string; source: string; target: string }>; rand?: number; maxPx?: number; fontEmbedCSS?: string }): Promise<BildDaten | null> {
  if (!nodes.length) return null;
  try {
    const b = await bereichAlsBild({ nodes, edges: o.edges, nurDiese: true, scale: 2, rand: o.rand ?? 40, format: 'jpeg', maxPx: o.maxPx ?? 2200, wach: true, fontEmbedCSS: o.fontEmbedCSS });
    const d = bytesAusDataUrl(b.url);
    return d && istJpg(d.bytes) ? { bytes: d.bytes, typ: 'jpg' } : d && istPng(d.bytes) ? { bytes: d.bytes, typ: 'png' } : null;
  } catch { return null; }
}
