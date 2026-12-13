// M591: Flüssige Ideen-Blasen — Gelee-Verformung und der Hals zwischen zwei Tropfen.
//
// Der Tropfen-Look (M415) schmilzt Scheiben mit einem SVG-Filter zu flüssigen Formen. Bisher waren die Scheiben
// starre Kreise: Zwei Blasen verbanden sich erst, wenn sie fast aneinanderstießen, und wer eine Idee aus der Gruppe
// zog, sah den Hals nur ein, zwei Bilder lang. Hier kommt dazu, was Flüssigkeit lebendig macht:
//
//   · Gelee: Jede Blase hat eine kleine Verformung (Streckung entlang einer Richtung, Fläche bleibt gleich), die
//     wie eine gedämpfte Feder um null schwingt. Angestoßen wird sie vom Tempo (eine schnelle Blase zieht sich in
//     Flugrichtung lang), vom Quetschen an Nachbarn derselben Gruppe (sie platten sich ab, statt hart abzuprallen),
//     vom Hineinfallen in eine Gruppe (Schwappen) und vom Abreißen eines Halses (Rückschnellen). Gespeichert als
//     symmetrischer, spurfreier Tensor (a, b): Stärke m = √(a²+b²), Richtung θ = ½·atan2(b, a) — so lassen sich
//     mehrere Anstöße einfach addieren.
//   · Hals: Nähert sich eine gezogene Idee einer anderen Blase, wächst zwischen beiden eine Kette kleiner Scheiben
//     (im selben Filter, also verschmolzen) — je näher, desto dicker. Zieht man sie wieder weg, dehnt er sich, wird
//     dünn und reißt; die Reste ziehen sich in beide Tropfen zurück. Der Hals aus kleinen Tropfen ist angeregt vom
//     Zeiger-Tropfen in Liquid Type (github.com/hannespix/liquidtype, src/cursor.mjs; als Kopie in pix-el,
//     site/liquid/cursor.js: „a neck of smaller drops reaching the nearest point of the liquid") — übernommen ist
//     die Idee, nicht der Code (dort WebGL-Umriss, hier Scheiben unter dem vorhandenen Filter).
//
// Alles rechnet in festen Schritten von 1/60 s (M496) und nur, solange die Physik der Karte läuft (M535: kein
// Dauertakt). Bei „Bewegung reduzieren" verformt sich nichts und es gibt keinen Hals.

/** Verformung einer Blase: Tensor (a, b) und seine Geschwindigkeit; za/zb = Ziel aus den Anstößen dieses Schritts */
export interface Gelee { da: number; db: number; vda: number; vdb: number; za: number; zb: number }
export const geleeNeu = (): Gelee => ({ da: 0, db: 0, vda: 0, vdb: 0, za: 0, zb: 0 });

/** Feder und Dämpfung je Schritt: eine Schwingung dauert gut eine Viertelsekunde, nach gut einer Sekunde ist Ruhe */
const FEDER = 0.16;
const DAEMPFUNG = 0.2;
/** Stärkste Verformung (Streckung 1 + m) */
export const GELEE_MAX = 0.26;

/** Streckung entlang des Winkels `w` (rad) um `m` als Tensor-Anteil */
export const streckung = (w: number, m: number): [number, number] => [m * Math.cos(2 * w), m * Math.sin(2 * w)];

/** Einen Anstoß zum Ziel dieses Schritts addieren */
export function anstossen(g: Gelee, w: number, m: number): void { const [a, b] = streckung(w, m); g.za += a; g.zb += b; }
/** Einen Stoß in die Geschwindigkeit (Schwappen, Rückschnellen) */
export function schubsen(g: Gelee, w: number, m: number): void { const [a, b] = streckung(w, m); g.vda += a; g.vdb += b; }

/** Ein Schritt der Feder; liefert, wie viel noch los ist (für die Ruhe der Bühne) */
export function geleeSchritt(g: Gelee): number {
  // das Ziel selbst ist begrenzt (zwei Anstöße addiert dürfen nicht über die Grenze gehen)
  const zm = Math.hypot(g.za, g.zb);
  if (zm > GELEE_MAX) { g.za *= GELEE_MAX / zm; g.zb *= GELEE_MAX / zm; }
  g.vda += (g.za - g.da) * FEDER - g.vda * DAEMPFUNG;
  g.vdb += (g.zb - g.db) * FEDER - g.vdb * DAEMPFUNG;
  g.da += g.vda; g.db += g.vdb;
  const m = Math.hypot(g.da, g.db);
  if (m > GELEE_MAX) { g.da *= GELEE_MAX / m; g.db *= GELEE_MAX / m; }
  g.za = 0; g.zb = 0;
  const rest = Math.max(Math.abs(g.da), Math.abs(g.db), Math.abs(g.vda) * 4, Math.abs(g.vdb) * 4);
  if (rest < 0.0015) { g.da = 0; g.db = 0; g.vda = 0; g.vdb = 0; }
  return rest;
}

/**
 * Die Verformung als CSS (nach dem translate): ellipsenförmig gestreckt, Fläche gleich. Ruhig: ''. Gestuft (Stärke in
 * Schritten von 0,004, Richtung in 4°): Was sich nur unmerklich ändert, ergibt dieselbe Zeichenkette und wird nicht neu
 * geschrieben — jede geschriebene Blase kostet eine Stilrechnung und den Filter.
 */
export function verformung(g: Gelee | undefined, ab = 0.006): string {
  if (!g) return '';
  const m = Math.round(Math.hypot(g.da, g.db) / 0.004) * 0.004;
  if (m < ab) return '';
  const w = Math.round(((Math.atan2(g.db, g.da) / 2) * (180 / Math.PI)) / 4) * 4;
  const s = 1 + m;
  return ` rotate(${w.toFixed(1)}deg) scale(${s.toFixed(3)}, ${(1 / s).toFixed(3)}) rotate(${(-w).toFixed(1)}deg)`;
}

/** Ein ganz ruhiges Atmen der Tropfen-Ränder, solange die Bühne noch nachschwingt (anteil 0…1 klingt mit ihr ab) */
export function atmen(g: Gelee, phase: number, zeitMs: number, anteil: number): void {
  if (anteil <= 0) return;
  anstossen(g, phase * 7, 0.018 * anteil * Math.sin((zeitMs / 2600) * 2 * Math.PI + phase * 6.283));
}

// ───── Hals ─────

/** Anzahl der Scheiben, aus denen ein Hals besteht (feste Zahl: nichts wird mitten im Zug ein- oder ausgehängt, M491) */
export const HALS_N = 7;
/** Unter dieser Dicke (Radius in Punkten) frisst der Filter den Hals — dort reißt er */
export const HALS_RISS = 3.2;
/** So lange ziehen sich die Reste nach dem Riss in die Tropfen zurück (ms) */
export const RISS_MS = 260;

export interface Hals {
  a: string; b: string;
  /** verbunden (sichtbarer Hals) */
  an: boolean;
  /** Dicke in der Mitte (Radius), geglättet */
  dicke: number;
  /** wie nah sich die beiden sind (0…1) — auch ohne Hals: Sie strecken sich schon vorher entgegen */
  naehe: number;
  /** Farben beider Enden (CSS) — der Hals läuft von der einen in die andere */
  fa: string; fb: string;
}
export interface Riss { a: string; b: string; t: number; dicke: number; fa: string; fb: string }

/** Reichweiten: ab `ein` verbindet sich ein Hals beim Annähern, erst ab `aus` reißt er beim Wegziehen */
export function reichweite(ra: number, rb: number): { ein: number; aus: number } {
  const r = Math.min(ra, rb);
  const ein = r * 0.7 + 16;
  return { ein, aus: ein * 1.9 + 18 };
}
/** Ziel-Dicke des Halses (Radius in der Mitte) bei Randabstand `luecke` */
export function halsDicke(ra: number, rb: number, luecke: number): number {
  const { aus } = reichweite(ra, rb);
  const f = Math.max(0, Math.min(1, 1 - Math.max(0, luecke) / aus));
  return Math.min(ra, rb) * 0.5 * f ** 1.25;
}

export interface Scheibe { x: number; y: number; r: number; anteil: number }
/**
 * Die Scheiben eines Halses zwischen zwei Kreisen: von innen aus A bis innen in B, in der Mitte am dünnsten. `einzug`
 * 0…1 nach einem Riss: die Scheiben ziehen sich zur näheren Seite zurück und werden kleiner.
 */
export function halsScheiben(ax: number, ay: number, ra: number, bx: number, by: number, rb: number, dicke: number, einzug = 0): Scheibe[] {
  const dx = bx - ax; const dy = by - ay; const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d; const uy = dy / d;
  // Anfang und Ende liegen in den Tropfen (dort verschmilzt der Hals mit ihnen)
  const pa = { x: ax + ux * ra * 0.55, y: ay + uy * ra * 0.55 };
  const pb = { x: bx - ux * rb * 0.55, y: by - uy * rb * 0.55 };
  const aus: Scheibe[] = [];
  for (let i = 0; i < HALS_N; i++) {
    const t = (i + 1) / (HALS_N + 1);
    const ende = ra * 0.42 * (1 - t) + rb * 0.42 * t;
    const w = Math.sin(Math.PI * t) ** 0.7;
    let r = ende + (Math.min(dicke, ende) - ende) * w;
    let x = pa.x + (pb.x - pa.x) * t; let y = pa.y + (pb.y - pa.y) * t;
    if (einzug > 0) {
      const ziel = t < 0.5 ? pa : pb;
      const e = einzug * einzug * (3 - 2 * einzug);
      x += (ziel.x - x) * e; y += (ziel.y - y) * e; r *= 1 - e;
    }
    aus.push({ x, y, r: Math.max(0, r), anteil: t });
  }
  return aus;
}
