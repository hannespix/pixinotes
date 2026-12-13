/**
 * M501/M587/M589: Gesten an Figuren erkennen — Kreisen (schwindelig) und Kitzeln (schnelles Hin-und-her) bei Pixi,
 * Mops und Boxer.
 *
 * Eigene kleine Datei, damit die Hunde (M587, M589) die Erkennung von Pixi übernehmen, ohne Pixis Hirn mitzuladen.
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

/**
 * Kitzeln: schnelles Hin-und-her über der Figur — mindestens vier Richtungswechsel binnen einer Sekunde.
 *
 * M589: `lueckenlos` (Hunde): Es zählen nur Strecken zwischen zwei Punkten, die direkt nacheinander im Feld lagen.
 * Kreist der Zeiger um den Hund und streift dabei jede Runde einmal den Bauch, gilt der Sprung von einem Durchgang
 * zum nächsten sonst als Richtungswechsel — so beißt sich Kitzeln nicht mit der Kreisgeste (M587). Pixi (M501) rechnet
 * unverändert ohne.
 */
export function istKitzeln(punkte: readonly ZeigerPunkt[], drin: (p: ZeigerPunkt) => boolean, jetzt: number, opt?: { lueckenlos?: boolean }): boolean {
  const lueckenlos = !!opt?.lueckenlos;
  let wechsel = 0; let richtung = 0; let weg = 0; let n = 0;
  let vor: ZeigerPunkt | null = null;
  for (const q of punkte) {
    if (jetzt - q.t > 1000) continue;
    if (!drin(q)) { if (lueckenlos) vor = null; continue; }
    n += 1;
    const v = vor;
    vor = q;
    if (!v) continue;
    const dx = q.x - v.x;
    if (Math.abs(dx) < 2) continue;
    weg += Math.abs(dx);
    const r = Math.sign(dx);
    if (richtung && r !== richtung) wechsel += 1;
    richtung = r;
  }
  if (n < 6) return false;
  return wechsel >= 4 && weg >= 120;
}
