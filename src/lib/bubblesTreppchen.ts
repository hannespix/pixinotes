/**
 * M591 (Teil 2): Das Siegertreppchen der Ideen-Bubbles. Nach dem Auswerten stellen sich die besten Ideen auf ein
 * Podest (Platz 2 links, 1 in der Mitte, 3 rechts), die übrigen rücken klein nach oben. Es sind die Blasen selbst, die
 * dorthin fließen (die Physik bekommt nur andere Anker und Radien) — sie bleiben antippbar und ziehbar, nichts wird
 * verdeckt; die Klötze des Podests sind schlichte Flächen darunter. Gleichstand ehrlich: Teilen sich zwei den ersten
 * Platz, stehen beide auf dem höchsten Klotz, und der nächste ist der dritte (wie in rangfolge/platz der Karte).
 */

export interface Klotz {
  platz: number;
  /** Mitte unten (Bühnen-Koordinaten) */
  x: number;
  /** Oberkante */
  y: number;
  breite: number;
  hoehe: number;
  ids: string[];
}

export interface Treppchen {
  kloetze: Klotz[];
  /** Platz und größter Radius je Idee auf dem Podest */
  anker: Map<string, { x: number; y: number; rMax: number }>;
  /** wohin die übrigen rücken */
  rest: { x: number; y: number };
}

/** Höhe der Klötze als Anteil der Bühnenhöhe — Platz 1, 2, 3 */
const HOEHE = [0.25, 0.17, 0.11];

/** Das Treppchen für eine Bühne w × h aus den Plätzen der Ideen (Platz 1…3; mehrere je Platz bei Gleichstand) */
export function treppchenPlan(w: number, h: number, plaetze: ReadonlyMap<string, number>): Treppchen {
  const kloetze: Klotz[] = [];
  const anker = new Map<string, { x: number; y: number; rMax: number }>();
  const nachPlatz = new Map<number, string[]>();
  for (const [id, p] of plaetze) if (p >= 1 && p <= 3) { if (!nachPlatz.has(p)) nachPlatz.set(p, []); nachPlatz.get(p)!.push(id); }
  const breite = Math.max(60, Math.min(w * 0.26, 230));
  const luecke = Math.max(6, w * 0.015);
  const boden = h - 6;
  for (const [p, ids] of [...nachPlatz.entries()].sort((a, b) => a[0] - b[0])) {
    ids.sort();
    const x = p === 1 ? w / 2 : p === 2 ? w / 2 - breite - luecke : w / 2 + breite + luecke;
    const hoehe = Math.max(34, h * HOEHE[p - 1]);
    const y = boden - hoehe;
    kloetze.push({ platz: p, x, y, breite, hoehe, ids });
    const n = ids.length;
    // so groß, wie Platz auf dem Klotz und darüber ist (nebeneinander bei Gleichstand)
    const rMax = Math.max(16, Math.min(breite / (2 * n) - 3, (y - 8) * 0.42, h * 0.2));
    ids.forEach((id, j) => anker.set(id, { x: x - breite / 2 + (breite * (j + 0.5)) / n, y: y - rMax - 3, rMax }));
  }
  return { kloetze, anker, rest: { x: w / 2, y: Math.max(24, h * 0.16) } };
}
