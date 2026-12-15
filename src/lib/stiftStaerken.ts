// M354/M609: Stärken von Stift, Textmarker und Radierer — eine Quelle für das Board (DrawingLayer) und die
// Präsentation (FolienStift). Die Wahl gilt am Gerät überall gleich: wer auf dem Board „Dick" schreibt, schreibt
// auch auf der Folie dick, und umgekehrt.

/**
 * M354: Stärken in BILDSCHIRM-Punkten — so dick, wie man es beim Zeichnen sieht, gleich ob die Karte
 * gerade groß oder klein im Bild ist. Bisher galten feste Board-Punkte: Im Fokus (Zoom 1,25) oder auf
 * einer klein gezogenen PDF wirkte selbst „fein" fett. Je Werkzeug drei Stufen zum schnellen Wechseln
 * und ein Regler für alles dazwischen; die Wahl bleibt am Gerät gespeichert.
 */
export const STAERKEN = {
  pen: { stufen: [{ name: 'Fein', w: 1.2 }, { name: 'Mittel', w: 2.2 }, { name: 'Dick', w: 4 }], min: 0.4, max: 10, schritt: 0.1, vorgabe: 1.2 },
  marker: { stufen: [{ name: 'Schmal', w: 8 }, { name: 'Mittel', w: 14 }, { name: 'Breit', w: 22 }], min: 4, max: 40, schritt: 1, vorgabe: 14 },
  eraser: { stufen: [{ name: 'Klein', w: 6 }, { name: 'Mittel', w: 12 }, { name: 'Groß', w: 24 }], min: 3, max: 48, schritt: 1, vorgabe: 12 },
} as const;
export type StaerkeWerkzeug = keyof typeof STAERKEN;
export type Staerken = Record<StaerkeWerkzeug, number>;

const STAERKEN_KEY = 'pixinotes-stift-staerken';

export function staerkenLesen(): Staerken {
  const v = { pen: STAERKEN.pen.vorgabe as number, marker: STAERKEN.marker.vorgabe as number, eraser: STAERKEN.eraser.vorgabe as number };
  try {
    const g = JSON.parse(localStorage.getItem(STAERKEN_KEY) ?? '{}') as Partial<Staerken>;
    for (const k of Object.keys(v) as StaerkeWerkzeug[]) {
      const x = g[k];
      if (typeof x === 'number' && x >= STAERKEN[k].min && x <= STAERKEN[k].max) v[k] = x;
    }
  } catch { /* Vorgaben */ }
  return v;
}

/** Stärke eines Werkzeugs setzen (auf den Bereich begrenzt) und am Gerät merken; liefert den neuen Stand */
export function staerkeSetzen(alt: Staerken, w: StaerkeWerkzeug, x: number): Staerken {
  const neu = { ...alt, [w]: Math.min(STAERKEN[w].max, Math.max(STAERKEN[w].min, x)) };
  try { localStorage.setItem(STAERKEN_KEY, JSON.stringify(neu)); } catch { /* egal */ }
  return neu;
}

/** Beschriftung je Werkzeug — dieselbe auf dem Board und in der Präsentation */
export const staerkeWas = (w: StaerkeWerkzeug) => (w === 'eraser' ? 'Radierergröße' : w === 'marker' ? 'Markerbreite' : 'Strichstärke');

/** Ist dieser Wert genau eine der drei Stufen? */
export const istStufe = (jetzt: number, w: number) => Math.abs(jetzt - w) < 0.05;
