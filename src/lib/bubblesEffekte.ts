/**
 * M591 (Teil 2): kurze Effekte der Ideen-Bubbles — Platzen beim Löschen (und rückwärts beim Zurückholen) und Konfetti
 * beim Ergebnis. Bewusst ohne React und ohne eigene Bildschleife: Jedes Stück ist ein eigenes Element mit einer
 * Web-Animation (läuft nach der Uhr, auf langsamen Geräten nur mit weniger Bildern), eine feste kleine Zahl Elemente,
 * und wenn die letzte Animation endet, sind alle wieder aus dem DOM (M535: nichts rechnet weiter). Aufrufer prüfen
 * „Bewegung reduzieren" und ob die Bühne im Bild liegt; hier wird nur gezeichnet.
 */

/** Zahl 0…1 aus einer Zahl — dieselbe Streuung bei jedem Aufruf (kein Math.random: Prüfreihen sehen immer dasselbe) */
function streu(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function stueck(schicht: HTMLElement, klasse: string, stil: Partial<CSSStyleDeclaration>): HTMLElement {
  const el = document.createElement('i');
  el.className = klasse;
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, stil);
  schicht.appendChild(el);
  return el;
}

/** Wenn alle Animationen fertig sind (oder spätestens nach `ms`), die Stücke entfernen */
function aufraeumen(els: HTMLElement[], anis: Animation[], ms: number): void {
  let weg = false;
  const fort = () => { if (weg) return; weg = true; for (const el of els) el.remove(); };
  Promise.all(anis.map((a) => a.finished)).then(fort, fort);
  window.setTimeout(fort, ms + 400);
}

/** Wie viele Tröpfchen beim Platzen (fest, klein: 6–10 laut Auftrag) */
export const TROPFEN_ZAHL = 8;

/**
 * Eine Blase platzt an (x, y) mit Radius r: ein Ring weitet sich und verblasst, TROPFEN_ZAHL Tröpfchen fliegen
 * auseinander und sinken leicht. `rueck`: dasselbe rückwärts (Strg+Z holt die Idee zurück — die Tröpfchen kommen
 * zusammen, der Ring zieht sich zur Blase).
 */
export function platzen(schicht: HTMLElement, x: number, y: number, r: number, farbe: string, rueck = false): void {
  if (typeof schicht.animate !== 'function') return;
  const dauer = 560;
  const els: HTMLElement[] = []; const anis: Animation[] = [];
  const ring = stueck(schicht, 'bub-fx-ring', { left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px`, borderColor: farbe });
  els.push(ring);
  anis.push(ring.animate([
    { transform: 'scale(0.92)', opacity: 0.85 },
    { transform: 'scale(1.32)', opacity: 0 },
  ], { duration: dauer * 0.8, easing: 'cubic-bezier(.15,.7,.3,1)', direction: rueck ? 'reverse' : 'normal', fill: 'both' }));
  for (let i = 0; i < TROPFEN_ZAHL; i++) {
    const w = (i / TROPFEN_ZAHL) * Math.PI * 2 + (streu(i + r) - 0.5) * 0.6;
    const d = Math.max(4, Math.min(14, r * 0.2)) * (0.7 + streu(i * 3 + r) * 0.6);
    const start = r * 0.55; const ende = r * (1.35 + streu(i * 7 + r) * 0.5);
    const sx = Math.cos(w) * start; const sy = Math.sin(w) * start;
    const ex = Math.cos(w) * ende; const ey = Math.sin(w) * ende + r * 0.25;   // etwas Schwere
    const t = stueck(schicht, 'bub-fx-tropfen', { left: `${x - d / 2}px`, top: `${y - d / 2}px`, width: `${d}px`, height: `${d}px`, background: farbe });
    els.push(t);
    anis.push(t.animate([
      { transform: `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(1)`, opacity: 1 },
      { transform: `translate(${(ex * 0.8).toFixed(1)}px, ${(ey * 0.7).toFixed(1)}px) scale(0.8)`, opacity: 0.85, offset: 0.55 },
      { transform: `translate(${ex.toFixed(1)}px, ${ey.toFixed(1)}px) scale(0.35)`, opacity: 0 },
    ], { duration: dauer + streu(i * 11) * 160, easing: 'cubic-bezier(.2,.65,.35,1)', direction: rueck ? 'reverse' : 'normal', fill: 'both' }));
  }
  aufraeumen(els, anis, dauer + 200);
}

/** Wie viele Konfetti-Stücke (fest, klein) */
export const KONFETTI_ZAHL = 28;
export const KONFETTI_MS = 2000;

/**
 * Konfetti über der Bühne (w × h) in den Farben der Karte: aus der Mitte (bzw. von der Siegerblase bei `von`) nach oben
 * geworfen, dann trudelnd nach unten aus der Bühne — gut zwei Sekunden, danach ist alles wieder weg.
 */
export function konfetti(schicht: HTMLElement, w: number, h: number, farben: string[], von?: { x: number; y: number }): void {
  if (typeof schicht.animate !== 'function' || !farben.length) return;
  const els: HTMLElement[] = []; const anis: Animation[] = [];
  const ox = von?.x ?? w / 2; const oy = von?.y ?? h * 0.45;
  for (let i = 0; i < KONFETTI_ZAHL; i++) {
    const a = streu(i * 5.3); const b = streu(i * 9.1); const c = streu(i * 2.7);
    const breit = 5 + a * 4; const hoch = 8 + b * 6;
    const el = stueck(schicht, 'bub-fx-konfetti', { left: `${ox - breit / 2}px`, top: `${oy - hoch / 2}px`, width: `${breit}px`, height: `${hoch}px`, background: farben[i % farben.length] });
    els.push(el);
    const vx = (a - 0.5) * w * 0.9; const hoch1 = -(h * 0.25 + b * h * 0.3);
    const fall = h - oy + 40; const dreh = (c - 0.5) * 1440;
    const dauer = KONFETTI_MS * (0.8 + c * 0.2);
    anis.push(el.animate([
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${(vx * 0.45).toFixed(0)}px, ${hoch1.toFixed(0)}px) rotate(${(dreh * 0.35).toFixed(0)}deg)`, opacity: 1, offset: 0.3, easing: 'ease-in' },
      { transform: `translate(${vx.toFixed(0)}px, ${fall.toFixed(0)}px) rotate(${dreh.toFixed(0)}deg)`, opacity: 0.2 },
    ], { duration: dauer, easing: 'cubic-bezier(.25,.6,.4,1)', fill: 'both', delay: i * 12 }));
  }
  aufraeumen(els, anis, KONFETTI_MS + KONFETTI_ZAHL * 12);
}
