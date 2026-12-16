// M611: Kennung und Verweis eines Inhalts im Dateispeicher des Kontos — der Teil von lib/kontoInhalte.ts, der nichts
// weiter braucht (kein Store, keine Ablage). Der MCP-Server (mcp/abruf.ts) bindet nur diese Datei ein.
// Was ein Verweis ist und warum er die Gestalt eines kleinen Bildes hat, steht in lib/kontoInhalte.ts.
import { PLATZHALTER_FRUEHER, PLATZHALTER_PNG } from './kontoPlatzhalter';

/** Ab dieser Länge wird eine data-URL ausgelagert — wie AUSLAGERN_AB (store/speicher.ts, M532) */
export const INHALT_AB = 10_000;
/** Objektname im Dateispeicher: `inhalt-<Kennung>`. Ältere Fassungen von „Speicher aufräumen" kennen den Anfang nicht
 *  und lassen solche Objekte in Ruhe (lib/kontoAufraeumen.ts) */
export const INHALT_PREFIX = 'inhalt-';
/** Größer wird nichts ausgelagert (der Dateispeicher nimmt 50 MB je Objekt) */
const INHALT_MAX = 45_000_000;
const MARKE = 'pixinotes-inhalt:1:';
const KENNUNG = /^[0-9a-z]{1,12}-[0-9a-z]{1,12}-(\d{1,10})$/;
const KOPF = 'data:image/png;base64,';
const ANFANG = KOPF + PLATZHALTER_PNG;
const ANFAENGE = [ANFANG, ...PLATZHALTER_FRUEHER.map((p) => KOPF + p)];
/** Länger ist kein Verweis (Bild + Marke + Kennung) */
const VERWEIS_MAX = ANFAENGE.reduce((m, a) => Math.max(m, a.length), 0) + 200;

// ---------- Kennung und Verweis ----------
/** cyrb53 — dieselbe Rechnung wie die Ablage des Geräts (store/ablage.ts): Die Kennung eines Inhalts ist dort und hier
 *  dieselbe, das Gerät findet einen Inhalt des Kontos darum auch in seiner eigenen Ablage. Zusätzlich: Enthält der
 *  Text Zeichen außerhalb von ASCII, gibt es keine Kennung (`null`) — der Dateispeicher hält Text als UTF-8, ein
 *  einzelnes halbes Zeichenpaar käme verändert zurück und der Inhalt wäre nie wieder prüfbar. Solche data-URLs
 *  (praktisch nur von Hand gebaute) bleiben im Board. */
function streu(s: string, seed: number): number | null {
  let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
  let hoch = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    hoch |= c;
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  if (hoch > 127) return null;
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
/** Kennung eines Inhalts — `null`: wird nicht ausgelagert */
export function kennungVon(daten: string): string | null {
  if (daten.length > INHALT_MAX) return null;
  const a = streu(daten, 1);
  if (a === null) return null;
  const b = streu(daten, 7) as number;
  return `${a.toString(36)}-${b.toString(36)}-${daten.length}`;
}
export const laengeAus = (kennung: string): number => Number(KENNUNG.exec(kennung)?.[1] ?? -1);
const verweisMerk = new Map<string, string>();
/** Der Verweis auf einen Inhalt: das Platzhalter-Bild, dahinter Marke und Kennung */
export function verweisVon(kennung: string): string {
  let v = verweisMerk.get(kennung);
  if (!v) {
    v = ANFANG + btoa(MARKE + kennung);
    if (verweisMerk.size > 5000) verweisMerk.clear();
    verweisMerk.set(kennung, v);
  }
  return v;
}
/** Ist das ein Verweis? Dann seine Kennung */
export function verweisKennung(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > VERWEIS_MAX || !v.startsWith(KOPF)) return null;
  const anfang = ANFAENGE.find((a) => v.startsWith(a));
  if (!anfang) return null;
  let rest: string;
  try { rest = atob(v.slice(anfang.length)); } catch { return null; }
  if (!rest.startsWith(MARKE)) return null;
  const k = rest.slice(MARKE.length);
  return KENNUNG.test(k) ? k : null;
}
