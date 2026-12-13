/**
 * M501/M587: Kreisen erkennen — der Zeiger kreist schnell um eine Figur (Pixi, Mops, Boxer).
 *
 * Eigene kleine Datei, damit die Hunde (M587) die Erkennung von Pixi übernehmen, ohne Pixis Hirn mitzuladen.
 */
import type { ZeigerPunkt } from './pixiVerhalten';

/** Schwindelig: der Zeiger kreist schnell um die Figur — fast zwei volle Runden binnen zweieinhalb Sekunden */
export function istKreisen(punkte: ZeigerPunkt[], mitte: { x: number; y: number }, groesse: number, jetzt: number): boolean {
  const p = punkte.filter((q) => jetzt - q.t <= 2500 && Math.hypot(q.x - mitte.x, q.y - mitte.y) < groesse * 4 && Math.hypot(q.x - mitte.x, q.y - mitte.y) > groesse * 0.2);
  if (p.length < 12) return false;
  let summe = 0;
  for (let i = 1; i < p.length; i++) {
    let d = Math.atan2(p[i].y - mitte.y, p[i].x - mitte.x) - Math.atan2(p[i - 1].y - mitte.y, p[i - 1].x - mitte.x);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    summe += d;
  }
  return Math.abs(summe) >= Math.PI * 3.5;
}
