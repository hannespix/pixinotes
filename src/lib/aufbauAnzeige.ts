// M603: Aufbau-Schritte zeigen — der Teil mit DOM (nachgeladen mit der Rahmen-Reise bzw. dem Aufbau-Modus).
//
// Versteckt heißt nur Anzeige: Ein Stylesheet nennt die versteckten Ziele (Karte, Verbindung samt Schatten und
// Beschriftung, Strich) — keine Daten ändern sich, nichts wird aus- oder eingehängt (M491: feste Plätze). Es wird nur
// neu geschrieben, wenn sich die Menge ändert (ein Schritt = eine Stilrechnung). Bewegung läuft über die Web Animations
// API, nur im Übergang; danach steht nichts mehr an (Leerlauf 0 Bilder, M535). `prefers-reduced-motion`: nur ein kurzes
// Einblenden, keine Wege, kein Zeichnen.
import type { AufbauSchritt } from '../types';
import type { Stroke } from '../store/typen';
import { AUSTRITT, aufbauZeitplan } from './aufbau';

const STIL_ID = 'pn-aufbau-versteckt';
const DEFS_ID = 'pn-aufbau-masken';
const SVG = 'http://www.w3.org/2000/svg';
export const bewegungRuhig = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));

/** Die Elemente eines Ziels im DOM (eine Verbindung hat Linie, Schatten und Beschriftung an drei Stellen) */
function selektoren(schluessel: string): string[] {
  const art = schluessel[0]; const id = css(schluessel.slice(2).split('#')[0]);
  if (art === 'k') return [`.react-flow__node[data-id="${id}"]`];
  if (art === 'e') return [`.react-flow__edge[data-id="${id}"]`, `.pn-kante-schatten[data-kante="${id}"]`, `.edge-label[data-edge-id="${id}"]`];
  if (art === 's') return [`[data-strich="${id}"]`];
  return [];
}
const elemente = (schluessel: string): HTMLElement[] => selektoren(schluessel).flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)]);

/* ---------- Versteckt: ein Stylesheet ---------- */
let zuletzt = new Set<string>();
/** Ziele, die gerade ausblenden — ihr Versteck greift erst, wenn die Bewegung fertig ist */
const laufendRaus = new Set<string>();
let geschrieben = '';
function schreiben(): void {
  const regeln = [...zuletzt].filter((k) => !laufendRaus.has(k)).flatMap(selektoren);
  // !important: Die Hülle einer Karte trägt `pointer-events` inline (React Flow) — versteckt darf nichts angeklickt werden
  const text = regeln.length ? `${regeln.join(',\n')} { opacity: 0 !important; pointer-events: none !important; }` : '';
  if (text === geschrieben) return;
  geschrieben = text;
  let el = document.getElementById(STIL_ID) as HTMLStyleElement | null;
  if (!text) { el?.remove(); return; }
  if (!el) { el = document.createElement('style'); el.id = STIL_ID; document.head.appendChild(el); }
  el.textContent = text;
  document.documentElement.setAttribute('data-aufbau-versteckt', String(zuletzt.size));
}
/** Diese Ziele sind jetzt versteckt (alle anderen zu sehen) */
export function versteckenSetzen(schluessel: Set<string>): void {
  zuletzt = new Set(schluessel);
  schreiben();
  if (!schluessel.size) document.documentElement.removeAttribute('data-aufbau-versteckt');
}
export const versteckt = (): ReadonlySet<string> => zuletzt;

/* ---------- Bewegung ---------- */
const laufend = new Set<Animation>();
const aufraeumen: Array<() => void> = [];
/** Alles Laufende sofort an sein Ende (Zurück, Sprung, Ende der Reise) */
export function anhalten(): void {
  for (const a of [...laufend]) { try { a.cancel(); } catch { /* schon fertig */ } }
  laufend.clear();
  for (const f of aufraeumen.splice(0)) f();
  if (laufendRaus.size) { laufendRaus.clear(); schreiben(); }
}
/** Am Ende der Reise / des Aufbau-Modus: alles wieder zu sehen, nichts läuft mehr */
export function aufbauAnzeigeEnde(): void {
  anhalten();
  versteckenSetzen(new Set());
  document.getElementById(DEFS_ID)?.remove();
}
export const laeuftGerade = (): boolean => laufend.size > 0;

const WEICH = 'cubic-bezier(.2,.7,.2,1)';
/** Vorgabe-Dauer je Eintrag (ms) — die Zeichnung eines Strichs richtet sich nach seiner Länge */
export function dauerVon(s: AufbauSchritt, striche?: Map<string, Stroke>): number {
  if (bewegungRuhig()) return 160;
  if (typeof s.dauer === 'number' && s.dauer >= 0) return Math.min(20000, s.dauer);
  if (s.effekt === AUSTRITT) return 380;
  if (s.ziel.art === 'kante') return s.effekt === 'zeichnen' ? 700 : 420;
  if (s.ziel.art === 'strich') {
    const st = striche?.get(s.ziel.id);
    if (s.effekt !== 'zeichnen' || !st) return 380;
    let laenge = 0;
    for (let i = 1; i < st.points.length; i += 1) laenge += Math.hypot(st.points[i][0] - st.points[i - 1][0], st.points[i][1] - st.points[i - 1][1]);
    return Math.round(Math.max(220, Math.min(1100, laenge * 1.6)));
  }
  return s.effekt === 'einblenden' ? 420 : 520;
}

/** Ausblenden: bis zum Ende zu sehen; im selben Augenblick greift das Versteck, und die Bewegung wird verworfen (sonst
 *  hielte ihr letzter Stand das Element weiter fest, auch wenn es später wieder erscheinen soll) */
function raus(el: Element, k: string, t: KeyframeAnimationOptions): void {
  const a = merken(el.animate([{ opacity: 1 }, { opacity: 0 }], { ...t, fill: 'both' }));
  a.addEventListener('finish', () => { if (laufendRaus.delete(k)) schreiben(); a.cancel(); });
}

function merken(a: Animation, nach?: () => void): Animation {
  laufend.add(a);
  const weg = () => { laufend.delete(a); nach?.(); };
  a.addEventListener('finish', weg); a.addEventListener('cancel', weg);
  return a;
}

/** Eine Karte erscheint (oder geht) — an der Hülle von React Flow; deren `transform` bleibt unberührt */
function karte(el: HTMLElement, effekt: string, ab: number, ms: number, zoom: number): void {
  const t = { delay: ab, duration: ms, easing: WEICH, fill: 'backwards' as FillMode };
  if (bewegungRuhig() || effekt === 'einblenden') { merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); return; }
  if (effekt === AUSTRITT) { raus(el, `k:${el.dataset.id}`, t); return; }
  if (effekt === 'wachsen') {
    const basis = el.style.transform || 'none';
    const mit = basis === 'none' ? '' : `${basis} `;
    merken(el.animate([
      { opacity: 0, transform: `${mit}scale(.6)`, transformOrigin: '50% 50%' },
      { opacity: 1, transform: basis, transformOrigin: '50% 50%' },
    ], t));
    return;
  }
  // Hereingleiten: rund 140 Bildschirmpunkte Weg, egal wie weit gezoomt ist (`translate` liegt außen um `transform`)
  const w = Math.round(140 / Math.max(0.05, zoom));
  const v = effekt === 'von-links' ? `${-w}px 0` : effekt === 'von-rechts' ? `${w}px 0` : effekt === 'von-oben' ? `0 ${-w}px` : `0 ${w}px`;
  merken(el.animate([{ opacity: 0, translate: v }, { opacity: 1, translate: '0 0' }], t));
}

/** Eine Linie zeichnet sich vom Anfang zum Ende (Strichlänge über stroke-dashoffset) */
function linieZeichnen(p: SVGGeometryElement, ab: number, ms: number): Animation | null {
  let l = 0;
  try { l = p.getTotalLength(); } catch { return null; }
  if (!(l > 0)) return null;
  const d = `${l} ${l}`;
  return merken(p.animate([{ strokeDasharray: d, strokeDashoffset: l }, { strokeDasharray: d, strokeDashoffset: 0 }], { delay: ab, duration: ms, easing: 'ease-in-out', fill: 'backwards' }));
}

/** Eine Verbindung: Linie zeichnet sich, die Spitze kommt am Ende, Schatten und Beschriftung blenden mit */
function kante(id: string, effekt: string, ab: number, ms: number): void {
  const t = { delay: ab, duration: ms, easing: WEICH, fill: 'backwards' as FillMode };
  const [g, schatten, label] = selektoren(`e:${id}`).map((s) => document.querySelector<HTMLElement>(s));
  if (effekt === AUSTRITT) {
    for (const el of [g, schatten, label]) if (el) raus(el, `e:${id}`, t);
    return;
  }
  const pfad = g?.querySelector<SVGPathElement>('.react-flow__edge-path');
  if (!bewegungRuhig() && effekt === 'zeichnen' && pfad) {
    // Die Spitze sitzt als Marker am Pfad — sie stünde sonst von Anfang an am Ziel. Bis zum Ende ab, dann zurück.
    const spitzen = ['marker-end', 'marker-start'].map((a) => [a, pfad.getAttribute(a)] as const).filter(([, v]) => v);
    const zurueck = () => { for (const [a, v] of spitzen) if (v && !pfad.getAttribute(a)) pfad.setAttribute(a, v); };
    const anim = linieZeichnen(pfad, ab, ms);
    if (anim) {
      for (const [a] of spitzen) pfad.removeAttribute(a);
      anim.addEventListener('finish', zurueck); anim.addEventListener('cancel', zurueck);
      aufraeumen.push(zurueck);
      if (schatten) merken(schatten.animate([{ opacity: 0 }, { opacity: 1 }], t));
      if (label) merken(label.animate([{ opacity: 0 }, { opacity: 1 }], { ...t, delay: ab + ms * 0.7, duration: 260 }));
      return;
    }
  }
  for (const el of [g, schatten, label]) if (el) merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t));
}

/** Masken-Ablage für gefüllte Freihand-Striche (ihre Kontur ist eine Fläche — gezeichnet wird über eine Maske) */
function masken(): SVGSVGElement {
  let s = document.getElementById(DEFS_ID) as SVGSVGElement | null;
  if (!s) {
    s = document.createElementNS(SVG, 'svg');
    s.id = DEFS_ID; s.setAttribute('aria-hidden', 'true'); s.setAttribute('width', '0'); s.setAttribute('height', '0');
    s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(s);
  }
  return s;
}
let maskeNr = 0;
/** Ein Strich zeichnet sich Strich für Strich nach: Linien direkt, Freihand-Konturen über eine mitlaufende Maske */
function strich(id: string, effekt: string, ab: number, ms: number, st: Stroke | undefined): void {
  const els = elemente(`s:${id}`) as unknown as SVGPathElement[];
  const t = { delay: ab, duration: ms, easing: WEICH, fill: 'backwards' as FillMode };
  for (const el of els) {
    if (effekt === AUSTRITT) { raus(el, `s:${id}`, t); continue; }
    if (bewegungRuhig() || effekt !== 'zeichnen' || !st || st.points.length < 2) { merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); continue; }
    if (el.getAttribute('fill') === 'none') { if (!linieZeichnen(el, ab, ms)) merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); continue; }
    // Gefüllte Kontur: Maske aus der Mittellinie (in den Punkten des Strichs — dieselben Koordinaten wie der Pfad)
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    for (const [x, y] of st.points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const rand = st.width * 4 + 10;
    const m = document.createElementNS(SVG, 'mask');
    const mid = `pn-aufbau-m${maskeNr++}`;
    m.id = mid; m.setAttribute('maskUnits', 'userSpaceOnUse'); m.setAttribute('maskContentUnits', 'userSpaceOnUse');
    m.setAttribute('x', String(x0 - rand)); m.setAttribute('y', String(y0 - rand));
    m.setAttribute('width', String(x1 - x0 + 2 * rand)); m.setAttribute('height', String(y1 - y0 + 2 * rand));
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', st.points.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' '));
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#fff'); p.setAttribute('stroke-width', String(st.width * 3 + 6));
    p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
    m.appendChild(p); masken().appendChild(m);
    el.setAttribute('mask', `url(#${mid})`);
    const weg = () => { if (el.getAttribute('mask') === `url(#${mid})`) el.removeAttribute('mask'); m.remove(); };
    const anim = linieZeichnen(p, ab, ms);
    if (!anim) { weg(); merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); continue; }
    anim.addEventListener('finish', weg); anim.addEventListener('cancel', weg);
    aufraeumen.push(weg);
  }
}

/**
 * Eine Gruppe abspielen (ein Weiter bzw. die automatische Gruppe beim Betreten). Die Sichtbarkeit hat der Aufrufer
 * schon gesetzt (versteckenSetzen, im selben Bild): Erscheinende sind nicht mehr versteckt — bis zu ihrem Beginn hält
 * sie die Bewegung unsichtbar (`fill: backwards`); Ausblendende bleiben zu sehen, bis ihre Bewegung fertig ist.
 * `folgen`: Verbindungen und Striche ohne eigenen Eintrag, die mit ihrer Karte erscheinen — sie blenden danach ein.
 * `ohne`: Ziele, die schon zu sehen sind (per Auswahl oder Suche aufgedeckt) — kein Blinken.
 */
export function gruppeAbspielen(gruppe: AufbauSchritt[], o: { striche?: Map<string, Stroke>; zoom: number; verzoegerung?: number; folgen?: string[]; ohne?: ReadonlySet<string> }): number {
  const plan = aufbauZeitplan(gruppe, (s) => dauerVon(s, o.striche));
  const vorab = o.verzoegerung ?? 0;
  let ende = 0;
  for (const { s, ab, bis } of plan) {
    ende = Math.max(ende, bis);
    const k = `${s.ziel.art === 'kante' ? 'e' : s.ziel.art === 'strich' ? 's' : 'k'}:${s.ziel.id}`;
    if (o.ohne?.has(k) || s.ziel.teil) continue;
    const ms = bis - ab;
    if (s.effekt === AUSTRITT && elemente(k).length) { laufendRaus.add(k); schreiben(); }
    if (s.ziel.art === 'karte') { for (const el of elemente(k)) karte(el, s.effekt, vorab + ab, ms, o.zoom); }
    else if (s.ziel.art === 'kante') kante(s.ziel.id, s.effekt, vorab + ab, ms);
    else if (s.ziel.art === 'strich') strich(s.ziel.id, s.effekt, vorab + ab, ms, o.striche?.get(s.ziel.id));
  }
  for (const k of o.folgen ?? []) {
    if (o.ohne?.has(k)) continue;
    for (const el of elemente(k)) merken(el.animate([{ opacity: 0 }, { opacity: 1 }], { delay: vorab + ende, duration: bewegungRuhig() ? 120 : 260, fill: 'backwards' }));
  }
  return vorab + ende;
}

/** Zoom der Fläche (für den Weg beim Hereingleiten) */
export function flaechenZoom(): number {
  const v = document.querySelector('.react-flow__viewport');
  if (!v) return 1;
  try { return new DOMMatrixReadOnly(getComputedStyle(v).transform).a || 1; } catch { return 1; }
}
