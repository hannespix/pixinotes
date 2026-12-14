// M604: Anzeige-Lage der Karten, die ein Aufbau-Schritt „bewegen" verschoben hat — nur Anzeige, nie im Store.
// Klein und ohne Abhängigkeiten, weil Board.tsx (Start-Paket) die Lage an React Flow weitergibt: So zeichnet React Flow
// die Karte an der neuen Stelle, und Verbindungen, Griffe und Beschriftungen folgen ihr von selbst. Gespeichert,
// abgeglichen und geteilt wird nichts; endet die Reise, ist die Liste leer und jede Karte steht an ihrem Platz.
// `von` ist die gespeicherte Lage beim Setzen: Zieht jemand die Karte mitten in der Reise, gilt der Versatz nicht mehr
// (sonst klebte sie an der Anzeige-Lage fest).
export interface AnzeigeVersatz { dx: number; dy: number; von: { x: number; y: number } }
let lage: ReadonlyMap<string, AnzeigeVersatz> | null = null;
const hoerer = new Set<() => void>();
export const lageStand = (): ReadonlyMap<string, AnzeigeVersatz> | null => lage;
export function lageAbo(cb: () => void): () => void { hoerer.add(cb); return () => { hoerer.delete(cb); }; }
export function lageSetzen(neu: ReadonlyMap<string, AnzeigeVersatz> | null): void {
  const n = neu && neu.size ? neu : null;
  if (n === lage || (!n && !lage)) return;
  lage = n;
  hoerer.forEach((h) => h());
}
