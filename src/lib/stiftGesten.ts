// Stift-Gesten (M324): Umkreisen markiert, Durchstreichen löscht.
// Alle Koordinaten sind Flow-Koordinaten (zoomunabhängig).
import type { Pt } from './strokeShapes';

export interface Box { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number }

export function bboxVon(pts: Pt[]): Box {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function weglaenge(pts: Pt[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i += 1) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

/**
 * Geschlossene Schleife? Anfang und Ende liegen nah beieinander (gemessen an
 * der Weglänge), der Weg ist lang genug und umschließt eine echte Fläche —
 * ein „o" beim Schreiben ist klein, eine Lasso-Schleife um eine Karte groß.
 * M562: Schwellen in Bildschirm-Punkten (`zoom` rechnet um), überschießende
 * Schleifen zählen — siehe `lassoPolygon`.
 */
export function istSchleife(pts: Pt[], mindestFlaeche = 2500, mindestLaenge = 160, zoom = 1): boolean {
  return lassoPolygon(pts, mindestFlaeche, mindestLaenge, zoom) !== null;
}

/** Schnittpunkt der Strecken a1–a2 und b1–b2 (oder null) */
function schnitt(a1: Pt, a2: Pt, b1: Pt, b2: Pt): Pt | null {
  const rx = a2[0] - a1[0], ry = a2[1] - a1[1];
  const sx = b2[0] - b1[0], sy = b2[1] - b1[1];
  const nenner = rx * sy - ry * sx;
  if (Math.abs(nenner) < 1e-12) return null;
  const qx = b1[0] - a1[0], qy = b1[1] - a1[1];
  const t = (qx * sy - qy * sx) / nenner;
  const u = (qx * ry - qy * rx) / nenner;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a1[0] + t * rx, a1[1] + t * ry];
}

/**
 * M562: Die Schleife eines Lasso-Strichs als Polygon (Flow-Koordinaten) — oder null, wenn der Strich keine ist.
 *
 * Vorher galt nur „Ende nah am Anfang" (Lücke ≤ 18 % des Wegs). Zwei natürliche Lasso-Bewegungen fielen dadurch
 * durch: die **überschießende** Schleife (der Stift fährt über den Anfang hinaus und endet weit von ihm) und die
 * **knapp offene** (gut drei Viertel Umlauf). Jetzt:
 *  1. Lücke ≤ 25 % des Wegs (mindestens 24 Punkte) → der ganze Weg ist die Schleife (die Lücke schließt sich gerade).
 *  2. Sonst schneidet der Weg sich selbst → die größte so geschlossene Teilschleife ist das Lasso (Überschießen,
 *     doppelt gefahrene Runde). Kleine Zitter-Schleifen fallen an der Mindestfläche heraus.
 * Alle Schwellen gelten auf dem Bildschirm: `mindestLaenge` Punkte Weg, `mindestFlaeche` Quadratpunkte — vorher
 * waren sie in Board-Einheiten gemessen, weit herausgezoomt wurde so ein kleines „o" beim Schreiben zum Lasso.
 * Für den Treffer-Test `punktImLasso` (Umlaufzahl) nehmen: doppelt umfahrene Flächen zählen als innen.
 */
export function lassoPolygon(pts: Pt[], mindestFlaeche = 2500, mindestLaenge = 160, zoom = 1): Pt[] | null {
  if (pts.length < 12) return null;
  const z = zoom > 0 ? zoom : 1;
  const minL = mindestLaenge / z, minA = mindestFlaeche / (z * z);
  const l = weglaenge(pts);
  if (l < minL) return null;
  const gross = (poly: Pt[]) => { const b = bboxVon(poly); return b.w * b.h >= minA && Math.abs(flaeche(poly)) >= minA * 0.5; };
  const a = pts[0], e = pts[pts.length - 1];
  if (Math.hypot(e[0] - a[0], e[1] - a[1]) <= Math.max(24 / z, l * 0.25) && gross(pts)) return pts;
  // Selbstschnitt: größte geschlossene Teilschleife
  let best: Pt[] | null = null, bestA = 0;
  const n = pts.length;
  for (let i = 0; i < n - 3; i += 1) {
    const a1 = pts[i], a2 = pts[i + 1];
    const minx = Math.min(a1[0], a2[0]), maxx = Math.max(a1[0], a2[0]), miny = Math.min(a1[1], a2[1]), maxy = Math.max(a1[1], a2[1]);
    for (let j = i + 2; j < n - 1; j += 1) {
      const b1 = pts[j], b2 = pts[j + 1];
      if (Math.max(b1[0], b2[0]) < minx || Math.min(b1[0], b2[0]) > maxx || Math.max(b1[1], b2[1]) < miny || Math.min(b1[1], b2[1]) > maxy) continue;
      const x = schnitt(a1, a2, b1, b2);
      if (!x) continue;
      const poly: Pt[] = [x, ...pts.slice(i + 1, j + 1)];
      const f = Math.abs(flaeche(poly));
      if (f > bestA && gross(poly)) { best = poly; bestA = f; }
    }
  }
  return best;
}

/** Umlaufzahl ≠ 0: liegt der Punkt in der (auch mehrfach umfahrenen) Schleife? (M562) */
export function punktImLasso(p: Pt, poly: Pt[]): boolean {
  let w = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xj, yj] = poly[j], [xi, yi] = poly[i];
    const kreuz = (xi - xj) * (p[1] - yj) - (p[0] - xj) * (yi - yj);
    if (yj <= p[1]) { if (yi > p[1] && kreuz > 0) w += 1; } else if (yi <= p[1] && kreuz < 0) w -= 1;
  }
  return w !== 0;
}

/**
 * M562: Welcher Anteil eines Kastens liegt in der Schleife? Gemessen an 8 × 8 Proben (Mitten der Rasterfelder) —
 * genau genug für „überwiegend umkreist" und schnell (64 Tests je Karte, nur für Karten, deren Kasten die Schleife
 * überhaupt berührt).
 */
export function anteilImLasso(box: Box, poly: Pt[], pb: Box = bboxVon(poly)): number {
  if (box.maxX < pb.minX || box.minX > pb.maxX || box.maxY < pb.minY || box.minY > pb.maxY) return 0;
  const N = 8;
  let drin = 0;
  for (let i = 0; i < N; i += 1) {
    for (let k = 0; k < N; k += 1) {
      if (punktImLasso([box.minX + (box.w * (i + 0.5)) / N, box.minY + (box.h * (k + 0.5)) / N], poly)) drin += 1;
    }
  }
  return drin / (N * N);
}

/**
 * M562: Gilt eine Karte als umkreist? Ihre Mitte liegt in der Schleife ODER mindestens die Hälfte ihrer Fläche —
 * vorher zählte nur die Mitte: eine große Karte, die das Lasso etwas wacklig, aber überwiegend umfährt, blieb draußen.
 * Rahmen (`rahmen`) zählen nur, wenn sie zu 60 % umkreist sind — nicht schon, weil ihre Mitte in einem Lasso um ein
 * paar ihrer Karten liegt.
 */
export function imLasso(box: Box, poly: Pt[], pb: Box = bboxVon(poly), rahmen = false): boolean {
  if (rahmen) return anteilImLasso(box, poly, pb) >= 0.6;
  if (punktImLasso([box.minX + box.w / 2, box.minY + box.h / 2], poly)) return true;
  return anteilImLasso(box, poly, pb) >= 0.5;
}

/** Vorzeichenbehaftete Fläche (Schnürsenkelformel) */
function flaeche(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Liegt der Punkt im Polygon (Strahlmethode)? */
export function punktInPolygon(p: Pt, poly: Pt[]): boolean {
  let drin = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    const schneidet = (yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / ((yj - yi) || 1e-9) + xi;
    if (schneidet) drin = !drin;
  }
  return drin;
}

/**
 * Kritzel (Durchstreichen)? Der Stift fährt mehrfach hin und her: viele
 * Richtungswechsel in x auf kurzem Raum. Ein „m" oder „w" hat zwei, drei —
 * ein Durchstreichen deutlich mehr. Gemessen auf dem vereinfachten Weg,
 * damit Zittern nicht zählt.
 */
export function istKritzel(pts: Pt[]): boolean {
  if (pts.length < 10) return false;
  const b = bboxVon(pts);
  if (b.w < 20) return false;
  let wechsel = 0;
  let richtung = 0;
  let lauf = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - pts[i - 1][0];
    lauf += dx;
    if (Math.abs(lauf) < Math.max(6, b.w * 0.12)) continue; // erst ab einem echten Stück Weg zählt die Richtung
    const r = Math.sign(lauf);
    if (richtung !== 0 && r !== richtung) wechsel += 1;
    richtung = r;
    lauf = 0;
  }
  // flach und dicht: mindestens fünf Kehren, und der Weg ist viel länger als die Box breit
  return wechsel >= 5 && weglaenge(pts) > b.w * 2.5;
}

/**
 * Gerader, waagerechter Strich (Durchstreichen von getipptem Text)? Alle
 * Punkte liegen nah an der Verbindungsgeraden, die Gerade ist flach.
 */
export function istWaagerechteLinie(pts: Pt[]): boolean {
  if (pts.length < 2) return false;
  const a = pts[0], b = pts[pts.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 24 || Math.abs(dy) > Math.abs(dx) * 0.25) return false;
  let maxAb = 0;
  for (const p of pts) {
    const ab = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / len;
    if (ab > maxAb) maxAb = ab;
  }
  return maxAb < Math.max(4, len * 0.08);
}

/** Welcher Anteil der Fläche von b liegt in a? (0 … 1) */
export function ueberdeckung(a: Box, b: Box): number {
  const bw = Math.max(1, b.w), bh = Math.max(1, b.h);
  const w = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const h = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  return (w * h) / (bw * bh);
}
