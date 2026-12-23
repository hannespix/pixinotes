// M603: Aufbau-Schritte zeigen — der Teil mit DOM (nachgeladen mit der Rahmen-Reise bzw. dem Aufbau-Modus).
//
// Versteckt heißt nur Anzeige: Ein Stylesheet nennt die versteckten Ziele (Karte, Verbindung samt Schatten und
// Beschriftung, Strich) — keine Daten ändern sich, nichts wird aus- oder eingehängt (M491: feste Plätze). Es wird nur
// neu geschrieben, wenn sich die Menge ändert (ein Schritt = eine Stilrechnung). Bewegung läuft über die Web Animations
// API, nur im Übergang; danach steht nichts mehr an (Leerlauf 0 Bilder, M535). `prefers-reduced-motion`: nur ein kurzes
// Einblenden, keine Wege, kein Zeichnen.
import type { AufbauSchritt } from '../types';
import type { Stroke } from '../store/typen';
import { AUSTRITT, BEWEGEN, EINTRITT, HERVORHEBEN, KAMERA, aufbauZeitplan, zielSchluessel } from './aufbau';
import { lageSetzen, lageStand, type AnzeigeVersatz } from './aufbauLage';
import { wegVon } from './kantenWeg';
import { angleichen } from './wegSuche';
import { teilLauf, teilLaeufeEnde, teilVersteckSetzen } from './aufbauTeilStand';

const STIL_ID = 'pn-aufbau-versteckt';
const DUNKEL_ID = 'pn-aufbau-dunkel';
const DEFS_ID = 'pn-aufbau-masken';
const SVG = 'http://www.w3.org/2000/svg';
export const bewegungRuhig = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const css = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&'));

/** Die Elemente eines Ziels im DOM (eine Verbindung hat Linie, Schatten und Beschriftung an drei Stellen) */
function selektoren(schluessel: string): string[] {
  const art = schluessel[0];
  const raute = art === 'k' ? schluessel.indexOf('#') : -1;
  const id = css(raute > 0 ? schluessel.slice(2, raute) : schluessel.slice(2));
  // M605: ein Teil einer Karte — `data-teil` (Diagramm, Kanban, Tabelle, Bubbles), bei Notizen der Block der obersten
  // Ebene (BlockNotes eigenes `data-id`, im Editor wie in der ruhenden Notiz); eine Gruppe nimmt ihre Ideen mit
  if (raute > 0) {
    const roh = schluessel.slice(raute + 1); const t = css(roh); const k = `.react-flow__node[data-id="${id}"]`;
    return [`${k} [data-teil="${t}"]`, `${k} .bn-editor > .bn-block-group > .bn-block-outer[data-id="${t}"]`,
      ...(roh.startsWith('gruppe:') ? [`${k} [data-teil-gruppe="${css(roh.slice(7))}"]`] : [])];
  }
  if (art === 'k') return [`.react-flow__node[data-id="${id}"]`];
  if (art === 'e') return [`.react-flow__edge[data-id="${id}"]`, `.pn-kante-schatten[data-kante="${id}"]`, `.edge-label[data-edge-id="${id}"]`];
  if (art === 's') return [`[data-strich="${id}"]`];
  return [];
}
const elemente = (schluessel: string): HTMLElement[] => selektoren(schluessel).flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)]);
/** M605: die Elemente eines Teils (für die Nummernmarken im Aufbau-Modus) */
export const teilElemente = (karte: string, teil: string): HTMLElement[] => elemente(`k:${karte}#${teil}`);

/* ---------- Versteckt: ein Stylesheet ---------- */
let zuletzt = new Set<string>();
/** Ziele, die gerade ausblenden — ihr Versteck greift erst, wenn die Bewegung fertig ist */
const laufendRaus = new Set<string>();
let geschrieben = '';
function schreiben(): void {
  const regeln = [...zuletzt].filter((k) => !laufendRaus.has(k)).flatMap(selektoren);
  // !important: Die Hülle einer Karte trägt `pointer-events` inline (React Flow) — versteckt darf nichts angeklickt werden
  const text = regeln.length ? `${regeln.join(',\n')} { opacity: 0 !important; pointer-events: none !important; }` : '';
  // M605: dieselbe Menge für Zeichner ohne CSS (WebGL-Tropfen der Bubbles, lib/aufbauTeilStand.ts)
  teilVersteckSetzen(new Set([...zuletzt].filter((k) => k.startsWith('k:') && k.includes('#') && !laufendRaus.has(k)).map((k) => k.slice(2))));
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
  for (const b of beobachter.splice(0)) b.disconnect();
  for (const t of uhren.splice(0)) clearTimeout(t);
  for (const a of [...laufend]) { try { a.cancel(); } catch { /* schon fertig */ } }
  laufend.clear();
  teilLaeufeEnde();
  for (const f of aufraeumen.splice(0)) f();
  if (laufendRaus.size) { laufendRaus.clear(); schreiben(); }
}
/** Am Ende der Reise / des Aufbau-Modus: alles wieder zu sehen, nichts läuft mehr */
export function aufbauAnzeigeEnde(): void {
  anhalten();
  versteckenSetzen(new Set());
  dunkelSetzen(new Set(), false);
  lageSetzen(null);
  document.getElementById(DEFS_ID)?.remove();
}
export const laeuftGerade = (): boolean => laufend.size > 0;
/** M604: Beobachter und Uhren, die eine Bewegung erst noch beginnen (anhalten() räumt sie mit ab) */
const beobachter: MutationObserver[] = [];
const uhren: number[] = [];

const WEICH = 'cubic-bezier(.2,.7,.2,1)';
/** Vorgabe-Dauer je Eintrag (ms) — die Zeichnung eines Strichs richtet sich nach seiner Länge */
export function dauerVon(s: AufbauSchritt, striche?: Map<string, Stroke>): number {
  if (bewegungRuhig()) return 160;
  if (typeof s.dauer === 'number' && s.dauer >= 0) return Math.min(20000, s.dauer);
  if (s.effekt === AUSTRITT) return 380;
  if (s.effekt === BEWEGEN) return 800;          // M604
  if (s.effekt === HERVORHEBEN) return 1000;
  if (s.effekt === KAMERA) return 900;
  if (s.ziel.teil) return s.effekt === 'zeichnen' ? 600 : s.effekt === 'einblenden' ? 360 : 460;     // M605: Teile, etwas zügiger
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

/** M604: Farbe des Leuchtens — das Akzent-Token des Erscheinungsbilds (WAAPI-Bilder lesen keine CSS-Variablen) */
function akzent(): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f7cff'; } catch { return '#4f7cff'; }
}
/** M604: Hervorheben — die Karte pulsiert kurz und leuchtet dabei (Einzeleigenschaft `scale`, React Flows `transform`
 *  bleibt unberührt). Bei reduzierter Bewegung kein Pulsieren; das Abdunkeln (dunkelSetzen) trägt dann allein. */
function hervorheben(el: HTMLElement, ab: number, ms: number): void {
  if (bewegungRuhig()) return;
  const f = akzent();
  const glanz = (r: number) => `drop-shadow(0 0 ${r}px ${f})`;
  merken(el.animate([
    { scale: '1', filter: glanz(0) }, { scale: '1.05', filter: glanz(18), offset: 0.3 },
    { scale: '1', filter: glanz(8), offset: 0.6 }, { scale: '1.025', filter: glanz(14), offset: 0.8 }, { scale: '1', filter: glanz(0) },
  ], { delay: ab, duration: ms, easing: 'ease-in-out' }));
}

/* ---------- M604: Abdunkeln (Hervorheben mit „Rest abdunkeln") ----------
   Ein Stylesheet wie beim Verstecken — ohne !important, damit die Bewegung (WAAPI) es im Übergang überdecken kann:
   Wer abdunkelt, wird von 1 auf die Stufe geführt; wer wieder hell wird, von der Stufe auf 1. */
const DUNKEL = 0.18;
let dunkelJetzt = new Set<string>();
export function dunkelSetzen(schluessel: Set<string>, animiert: boolean, ab = 0): void {
  const vorher = dunkelJetzt;
  dunkelJetzt = new Set(schluessel);
  const regeln = [...dunkelJetzt].flatMap(selektoren).map((sel) => `html[data-aufbau-dunkel] ${sel}`);
  let el = document.getElementById(DUNKEL_ID) as HTMLStyleElement | null;
  if (!regeln.length) { el?.remove(); document.documentElement.removeAttribute('data-aufbau-dunkel'); }
  else {
    if (!el) { el = document.createElement('style'); el.id = DUNKEL_ID; document.head.appendChild(el); }
    const text = `${regeln.join(',\n')} { opacity: ${DUNKEL}; }`;
    if (el.textContent !== text) el.textContent = text;
    document.documentElement.setAttribute('data-aufbau-dunkel', '');
  }
  if (!animiert) return;
  const ms = bewegungRuhig() ? 160 : 420;
  for (const k of dunkelJetzt) if (!vorher.has(k)) for (const e of elemente(k)) merken(e.animate([{ opacity: 1 }, { opacity: DUNKEL }], { delay: ab, duration: ms, easing: 'ease-out', fill: 'backwards' }));
  for (const k of vorher) if (!dunkelJetzt.has(k)) for (const e of elemente(k)) merken(e.animate([{ opacity: DUNKEL }, { opacity: 1 }], { delay: ab, duration: ms, easing: 'ease-out', fill: 'backwards' }));
}

/* ---------- M604: Bewegen — FLIP über React Flow ----------
   Die neue Lage geht an React Flow (lib/aufbauLage.ts); sobald es die Karte dort zeichnet (ein Beobachter merkt die
   neue Lage im selben Bild, vor dem Zeichnen), gleitet sie per `translate` vom alten Platz dorthin. Verbindungen
   zeichnet React Flow ebenfalls neu — ihr Pfad gleitet mit (`d` von alt nach neu), ihre Beschriftung ebenso. Danach
   steht nichts mehr an. Rückwärts genauso, nur andersherum. */
const translateVon = (el: HTMLElement): { x: number; y: number } | null => {
  const m = /translate\(\s*(-?[\d.]+)px\s*,\s*(-?[\d.]+)px/.exec(el.style.transform || '');
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};
/** Wann setzt die Bewegung einer Karte ein, und wie lange dauert sie (aus dem Zeitplan der Gruppe) */
export interface Gleiten { ab: number; ms: number }
/**
 * Die Anzeige-Lage wechseln. `gleiten`: Karten, die dabei gleiten (sonst springen alle); `kanten`: Karte → Kennungen
 * ihrer Verbindungen (die gleiten mit). Bei reduzierter Bewegung springt die Karte und blendet am Ziel kurz ein.
 */
export function lageWechseln(neu: ReadonlyMap<string, AnzeigeVersatz> | null, gleiten?: ReadonlyMap<string, Gleiten>, kanten?: ReadonlyMap<string, string[]>): void {
  const alt = lageStand();
  const gleich = (a: ReadonlyMap<string, AnzeigeVersatz> | null, b: ReadonlyMap<string, AnzeigeVersatz> | null) => {
    if ((a?.size ?? 0) !== (b?.size ?? 0)) return false;
    for (const [k, v] of a ?? []) { const w = b?.get(k); if (!w || w.dx !== v.dx || w.dy !== v.dy) return false; }
    return true;
  };
  if (gleich(alt, neu)) return;
  if (gleiten?.size) {
    const ruhig = bewegungRuhig();
    const kantenPlan = new Map<string, Gleiten>();
    for (const [id, g] of gleiten) {
      const el = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${css(id)}"]`);
      const von = el ? translateVon(el) : null;
      if (el && von) beobachten(el, ['style'], () => {
        const nach = translateVon(el);
        if (!nach || (nach.x === von.x && nach.y === von.y)) return false;
        if (ruhig) merken(el.animate([{ opacity: 0 }, { opacity: 1 }], { delay: g.ab, duration: g.ms, fill: 'backwards' }));
        else merken(el.animate([{ translate: `${von.x - nach.x}px ${von.y - nach.y}px` }, { translate: '0px 0px' }], { delay: g.ab, duration: g.ms, easing: WEICH, fill: 'backwards' }));
        return true;
      });
      for (const k of kanten?.get(id) ?? []) {
        const v = kantenPlan.get(k);
        kantenPlan.set(k, v ? { ab: Math.min(v.ab, g.ab), ms: Math.max(v.ab + v.ms, g.ab + g.ms) - Math.min(v.ab, g.ab) } : g);
      }
    }
    for (const [k, g] of kantenPlan) {
      const w0 = wegVon(k)?.p;
      for (const p of document.querySelectorAll<SVGPathElement>(`.react-flow__edge[data-id="${css(k)}"] path, .pn-kante-schatten[data-kante="${css(k)}"]`)) {
        const d0 = p.getAttribute('d');
        if (!d0) continue;
        beobachten(p, ['d'], () => {
          const d1 = p.getAttribute('d');
          if (!d1 || d1 === d0) return false;
          if (ruhig) merken(p.animate([{ opacity: 0 }, { opacity: 1 }], { delay: g.ab, duration: g.ms, fill: 'backwards' }));
          else {
            // M613: Bogen und gesuchter Weg haben verschieden viele Strecken — der Browser blendet nur gleich gebaute Pfade
            const w1 = wegVon(k)?.p;
            const bau = (d: string) => d.replace(/[^A-Z]/g, '');
            const [a, b] = w0 && w1 && bau(d0) !== bau(d1) ? angleichen(w0, w1) : [`path("${d0}")`, `path("${d1}")`];
            merken(p.animate([{ d: a }, { d: b }] as Keyframe[], { delay: g.ab, duration: g.ms, easing: WEICH, fill: 'backwards' }));
          }
          return true;
        });
      }
      const label = document.querySelector<HTMLElement>(`.edge-label[data-edge-id="${css(k)}"]`);
      const r0 = label?.getBoundingClientRect();
      if (label && r0) beobachten(label, ['style'], () => {
        const r1 = label.getBoundingClientRect();
        const z = flaechenZoom();
        const dx = (r0.left - r1.left) / z; const dy = (r0.top - r1.top) / z;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return false;
        if (ruhig) merken(label.animate([{ opacity: 0 }, { opacity: 1 }], { delay: g.ab, duration: g.ms, fill: 'backwards' }));
        else merken(label.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { delay: g.ab, duration: g.ms, easing: WEICH, fill: 'backwards' }));
        return true;
      });
    }
  }
  lageSetzen(neu);
}
/** Ein Element beobachten, bis `fertig` true meldet — höchstens 600 ms (sonst hat sich nichts geändert) */
function beobachten(el: Element, attribute: string[], fertig: () => boolean): void {
  const mo = new MutationObserver(() => { if (fertig()) mo.disconnect(); });
  mo.observe(el, { attributes: true, attributeFilter: attribute });
  beobachter.push(mo);
  uhren.push(window.setTimeout(() => mo.disconnect(), 600));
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

/* ---------- M605: Teile einer Karte ----------
   Dieselben Effekte wie bei Karten, nur an den Elementen des Teils: ein Knoten im Diagramm (SVG-Gruppe mit eigenem
   `transform`-Attribut), ein Block, ein Ticket, eine Zeile, eine Blase. Wachsen nimmt bei SVG das `transform` des
   Attributs als Basis (sonst überschriebe es die Lage), bei HTML die Einzeleigenschaft `scale` bzw. das Inline-
   `transform` (Blasen) — wie bei Karten. Eine Kante im Diagramm zeichnet sich wie ein Pfeil (Spitze am Ende). */
function wachsenTeil(el: Element, t: KeyframeAnimationOptions): void {
  const svg = el instanceof SVGElement;
  if (svg) {
    // translate(x, y) des Attributs als CSS (mit Einheit); origin 0 0 im Nutzerraum = wie das Attribut selbst
    const m = /translate\(\s*(-?[\d.e-]+)[\s,]+(-?[\d.e-]+)\s*\)/.exec(el.getAttribute('transform') ?? '');
    if (!m) { merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); return; }
    const basis = `translate(${m[1]}px, ${m[2]}px)`;
    merken(el.animate([{ opacity: 0, transform: `${basis} scale(.4)`, transformBox: 'view-box', transformOrigin: '0 0' },
      { opacity: 1, transform: basis, transformBox: 'view-box', transformOrigin: '0 0' }], t));
    return;
  }
  const inline = (el as HTMLElement).style.transform;
  if (inline && inline !== 'none') {
    merken(el.animate([{ opacity: 0, transform: `${inline} scale(.6)` }, { opacity: 1, transform: inline }], t));
    return;
  }
  merken(el.animate([{ opacity: 0, scale: '.6' }, { opacity: 1, scale: '1' }], t));
}
function teilAbspielen(k: string, effekt: string, ab: number, ms: number, zoom: number): void {
  const t = { delay: ab, duration: ms, easing: WEICH, fill: 'backwards' as FillMode };
  const els = elemente(k);
  if (!els.length) return;
  const jetzt = performance.now();
  teilLauf(k.slice(2), jetzt + ab, ms, effekt === AUSTRITT);
  for (const el of els) {
    if (effekt === AUSTRITT) { raus(el, k, t); continue; }
    if (bewegungRuhig() || effekt === 'einblenden') { merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t)); continue; }
    if (effekt === 'zeichnen') {
      if (el instanceof SVGPathElement) {
        const spitzen = ['marker-end', 'marker-start'].map((a) => [a, el.getAttribute(a)] as const).filter(([, v]) => v);
        const zurueck = () => { for (const [a, v] of spitzen) if (v && !el.getAttribute(a)) el.setAttribute(a, v); };
        const anim = linieZeichnen(el, ab, ms);
        if (anim) {
          for (const [a] of spitzen) el.removeAttribute(a);
          anim.addEventListener('finish', zurueck); anim.addEventListener('cancel', zurueck);
          aufraeumen.push(zurueck);
          continue;
        }
      }
      // die Beschriftung einer Kante kommt gegen Ende ihrer Linie
      merken(el.animate([{ opacity: 0 }, { opacity: 1 }], { ...t, delay: ab + ms * 0.7, duration: 260 }));
      continue;
    }
    if (effekt === 'wachsen') { wachsenTeil(el, t); continue; }
    if (effekt.startsWith('von-')) {
      // Teile liegen in der Karte: ein kürzerer Weg als bei ganzen Karten (rund 60 Bildschirmpunkte)
      const w = Math.round(60 / Math.max(0.05, zoom));
      const v = effekt === 'von-links' ? `${-w}px 0` : effekt === 'von-rechts' ? `${w}px 0` : effekt === 'von-oben' ? `0 ${-w}px` : `0 ${w}px`;
      merken(el.animate([{ opacity: 0, translate: v }, { opacity: 1, translate: '0 0' }], t));
      continue;
    }
    merken(el.animate([{ opacity: 0 }, { opacity: 1 }], t));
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
    const k = zielSchluessel(s.ziel);
    if (o.ohne?.has(k)) continue;
    const ms = bis - ab;
    // M604: Bewegen (lageWechseln) und Kamera (RahmenReise) laufen woanders; Hervorheben pulsiert hier
    if (s.effekt === BEWEGEN || s.effekt === KAMERA) continue;
    if (s.effekt === HERVORHEBEN) { for (const el of elemente(k)) hervorheben(el, vorab + ab, ms); continue; }
    if (!EINTRITT.includes(s.effekt) && s.effekt !== AUSTRITT) continue;     // unbekannt (spätere Fassung): neutral
    if (s.effekt === AUSTRITT && elemente(k).length) { laufendRaus.add(k); schreiben(); }
    if (s.ziel.teil) { teilAbspielen(k, s.effekt, vorab + ab, ms, o.zoom); continue; }     // M605
    if (s.ziel.art === 'karte') { for (const el of elemente(k)) karte(el, s.effekt, vorab + ab, ms, o.zoom); }
    else if (s.ziel.art === 'kante') kante(s.ziel.id, s.effekt, vorab + ab, ms);
    else if (s.ziel.art === 'strich') strich(s.ziel.id, s.effekt, vorab + ab, ms, o.striche?.get(s.ziel.id));
  }
  for (const k of o.folgen ?? []) {
    if (o.ohne?.has(k)) continue;
    const ms = bewegungRuhig() ? 120 : 260;
    for (const el of elemente(k)) merken(el.animate([{ opacity: 0 }, { opacity: 1 }], { delay: vorab + ende, duration: ms, fill: 'backwards' }));
    if (k.includes('#')) teilLauf(k.slice(2), performance.now() + vorab + ende, ms);
  }
  return vorab + ende;
}

/** Zoom der Fläche (für den Weg beim Hereingleiten) */
export function flaechenZoom(): number {
  const v = document.querySelector('.react-flow__viewport');
  if (!v) return 1;
  try { return new DOMMatrixReadOnly(getComputedStyle(v).transform).a || 1; } catch { return 1; }
}
