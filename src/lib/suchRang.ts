// M617: Reihenfolge der Suche — eine Regel für alles, was sie findet (Boards, Befehle, Karten).
//
// Vorher standen die Befehle immer oben (auch wenn nur ein verstecktes Schlagwort passte), die Boards darunter, und
// vorgewählt war stets die erste KARTE: „Pro" + Enter öffnete eine Notiz, in der irgendwo „pro" steht, obwohl das Board
// „Prozesse & Mindmap" darüber lag. Jetzt bekommt jeder Treffer einen Rang nach der Stelle, an der er passt; der beste
// steht oben, ist vorgewählt, und Enter tut genau das.
import { falte } from './suchFalten';

/** Kleiner ist besser. Bis TITEL gilt: der Name passt (Anfang, Wortanfang, irgendwo) */
export const RANG = { gleich: 0, anfang: 1, wortanfang: 2, titel: 3, schlagwort: 4, text: 5, umfeld: 6, aehnlich: 7 } as const;

/** Zeichen vor dem ersten Buchstaben zählen nicht zum Titel („＋ Notiz", „▶ Präsentieren", „⟳ Dieses Board …") */
const nackt = (s: string): string => falte(s).replace(/^[^\p{L}\p{N}#@]+/u, '').trim();

/** Beginnt eines der Wörter des (gefalteten) Texts mit `w`? */
const wortBeginnt = (text: string, w: string): boolean => {
  for (let at = text.indexOf(w); at !== -1; at = text.indexOf(w, at + 1)) if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) return true;
  return false;
};

export const worteVon = (q: string): string[] => q.trim().split(/\s+/).map(falte).filter(Boolean);

/** Wie gut passt der Name? `null`, wenn eines der Wörter darin nicht vorkommt. */
export function titelRang(titel: string, q: string): number | null {
  const t = nackt(titel); const ganz = falte(q.trim()); const worte = worteVon(q);
  if (!t || !worte.length) return null;
  if (t === ganz) return RANG.gleich;
  if (t.startsWith(ganz)) return RANG.anfang;
  if (worte.every((w) => wortBeginnt(t, w))) return RANG.wortanfang;
  return worte.every((w) => t.includes(w)) ? RANG.titel : null;
}

/** Passt jedes Wort am Anfang eines der Schlagwörter? */
export const schlagwortPasst = (text: string, q: string): boolean => { const t = falte(text); return worteVon(q).every((w) => wortBeginnt(t, w)); };

export const enthaeltAlle = (gefaltet: string, q: string): boolean => worteVon(q).every((w) => gefaltet.includes(w));
