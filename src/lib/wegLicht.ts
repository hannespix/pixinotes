// M614: Den Weg einer Karte hervorheben (nachgeladen, startet sich beim Laden selbst).
//
// Karte antippen → alles, was zu ihr hin- und von ihr wegführt, leuchtet, der Rest tritt zurück, ein Licht läuft den
// Weg entlang. Der Zeiger auf einer Linie hebt nur sie und ihre zwei Karten hervor.
//
// Reine Ansicht dieses Geräts: Nichts davon steht im Store, im Abgleich oder im Export (styles/78-weg-licht.css schaltet
// es für Aufnahmen ab, `data-alles-zeigen`). Die Linien des Boards selbst bleiben unberührt — ihre Ebene tritt als Ganzes
// zurück (EINE Deckkraft), die leuchtenden liegen als eigene Zeichnung darüber. Das Licht sind kleine Elemente, die der
// Browser per `transform` bewegt (ohne Neuzeichnen und ohne Rechenzeit der App); nach drei Durchgängen ist Ruhe (M535).
import { selectActiveBoard, useBoard } from '../store';
import type { AppNode } from '../types';
import { frameMembers } from './arrange';
import { winkelVon } from './drehung';
import { umkreis, wegVon, type Kasten, type Punkte } from './kantenWeg';
import { farbeZuRgb, kontrast, rgbZuHex, tokenFarbe, type Rgb } from './lesbareSchrift';
import { overlayOffen } from './overlay';
import { mitteVon } from './wegSuche';
import { wegSetzen } from './rahmenReise';
import { abspielFolge, wegUm, type Weg } from './wegStufen';
import { zugBeobachten, zugLaeuft } from './zugAnzeige';

const SVG = 'http://www.w3.org/2000/svg';
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Farben: aus dem Bereich der Karte, sonst aus ihr selbst ---------- */
const NOTIZ: Record<string, string> = { yellow: '#f6e58d', pink: '#f5c2d0', mint: '#bfe5cf', sky: '#c3dcf5' };
/** Aus einem (meist blassen) Farbton eine kräftige Linienfarbe, mindestens 3:1 zum Grund und zur
 * Fläche des eigenen Bereichs (im Dunkeln ein mittleres Grau, Deckkraft 55 hex); Grau und Weiß haben keine */
export function linienFarbe(farbe: string | undefined, grund: string): string | null {
  const c = farbeZuRgb(farbe); const g = farbeZuRgb(grund);
  if (!c || !g) return null;
  const [r, gr, b] = c.map((x) => x / 255); const max = Math.max(r, gr, b); const min = Math.min(r, gr, b); const d = max - min;
  if (d < 0.035) return null;
  const feld = c.map((x, i) => (x + 2 * g[i]) / 3) as Rgb;
  let h = 60 * (max === r ? ((gr - b) / d + 6) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4);
  const dunkel = kontrast(g, [0, 0, 0]) < 4;   // dunkler Grund → helle Linie
  if (!dunkel && h > 36 && h < 70) h = 38;     // ein dunkles Gelb wäre Oliv — auf hellem Grund lieber Bernstein
  const l0 = (max + min) / 2; const s = Math.min(0.64, Math.max(0.45, l0 < 1 && l0 > 0 ? d / (1 - Math.abs(2 * l0 - 1)) : 0));
  const hsl = (l: number): Rgb => { const a = s * Math.min(l, 1 - l); return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }) as Rgb; };
  for (let l = dunkel ? 0.62 : 0.5; l > 0.1 && l < 0.95; l += dunkel ? 0.02 : -0.02) { const f = hsl(l); if (kontrast(f, g) >= (dunkel ? 5 : 3.4) && kontrast(f, feld) >= 3.2) return rgbZuHex(f); }
  return null;
}
/** Farbe einer Karte im Weg: der kleinste farbige Rahmen um sie, sonst ihre eigene Farbe */
function farbeVon(n: AppNode, rahmen: { f: AppNode; mit: Set<string> }[], grund: string): string | null {
  const d = n.data as { color?: unknown; hex?: unknown };
  const r = n.type === 'frame' ? undefined : rahmen.find((x) => x.mit.has(n.id));
  const roh = r ? (r.f.data as { color?: string }).color : typeof d.hex === 'string' ? d.hex : typeof d.color === 'string' ? NOTIZ[d.color] ?? d.color : undefined;
  return linienFarbe(roh, grund);
}

/* ---------- Zeichnen ---------- */
export interface Hervorhebung extends Pick<Weg, 'karten' | 'linien'> {
  ziele?: ReadonlySet<string>;
  /** Nur leise: der Rest tritt kaum zurück (Zeiger auf einer Linie) */
  leise?: boolean;
  /** Durchgänge des Lichts (Vorgabe 3, 0 = keines) */
  runden?: number;
  /** M615, beim Abspielen: Was zum Weg gehört, aber noch nicht an der Reihe ist — es ist nicht zu sehen */
  noch?: { karten: ReadonlySet<string>; linien: ReadonlySet<string> };
  /** M615: Was mit dieser Stufe dazukommt — die Linien zeichnen sich (nach `ab` ms), dann erscheinen die Karten, dann `rueck` */
  neu?: { linien: ReadonlySet<string>; karten: ReadonlySet<string>; rueck: ReadonlySet<string>; ab: number };
}
/** M615: So lange zeichnet sich eine Linie, so lange erscheint eine Karte (ms) */
export const ZEICHNEN = 560; export const ERSCHEINEN = 420;
/** So viele Lichter laufen höchstens zugleich — jedes ist eine eigene Ebene des Browsers */
const LICHTER = 24;
let jetzt: Hervorhebung | null = null;
let spaeter = 0; let markiert = new Map<Element, string>(); let laeufe: Animation[] = [];
let abgelegt = 0; let gezeichnet = '';

const brett = () => document.querySelector<HTMLElement>('.board-wrap .react-flow');
const neu = <K extends keyof SVGElementTagNameMap>(art: K, attr: Record<string, string | number | undefined>, in_?: Element) => {
  const e = document.createElementNS(SVG, art);
  for (const [k, v] of Object.entries(attr)) if (v !== undefined) e.setAttribute(k, String(v));
  in_?.appendChild(e);
  return e;
};
const SPITZE = {
  arrow: ['path', { d: 'M1,1 L10,6 L1,11 Z' }], open: ['path', { d: 'M2,1.5 L9.5,6 L2,10.5', fill: 'none', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }],
  circle: ['circle', { cx: 6, cy: 6, r: 4 }], diamond: ['path', { d: 'M6,1 L11,6 L6,11 L1,6 Z' }],
} as const;

/* Zwei feste Plätze in der Fläche: `unten` zwischen Linien und Karten, `oben` über den Karten (nur Verdecktes). Beide
   sind Schatten-Bäume: Etwas in die Fläche ein- oder auszuhängen, prüft Chromium gegen jede `:has()`-Regel und rechnet
   den Stil aller Karten neu (200 Karten: gut 40 ms je Mal, M491) — was in einem Schatten-Baum geschieht, nicht. */
const STIL = `
  svg { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; }
  svg > path { fill: none; stroke-linecap: round; stroke-linejoin: round; stroke-width: calc((1 - var(--weit)) * (var(--b) + var(--dick)) * 1px + var(--weit) * var(--pn-kante, 2) * var(--fern) * 1px); }
  .linie { --dick: 1.8; --fern: 1.9; }
  .schein { --dick: 8; --fern: 5; opacity: 0.16; }
  .durch { --dick: 0.8; --fern: 1.5; stroke-dasharray: 2 8; }
  .hof { --dick: 5; --fern: 3.4; stroke: var(--bg); opacity: 0.6; }
  i { position: absolute; left: 0; top: 0; opacity: 0; }
  b { position: absolute; left: -13px; top: -1.4px; width: 26px; height: 2.8px; border-radius: 2px; background: var(--licht-punkt);
    scale: calc(1 - var(--weit) + var(--weit) * var(--pn-kante, 2) / 1.8); }`;
interface Platz { host: HTMLElement; svg: SVGSVGElement; lichter: HTMLElement }
let plaetze: { vp: Element; unten: Platz; oben: Platz } | null = null;
function platz(klasse: string): Platz {
  const host = document.createElement('div'); host.className = klasse; host.setAttribute('aria-hidden', 'true');
  const w = host.attachShadow({ mode: 'open' });
  const stil = document.createElement('style'); stil.textContent = STIL;
  const svg = document.createElementNS(SVG, 'svg'); const lichter = document.createElement('div');
  w.append(stil, svg, lichter);
  return { host, svg, lichter };
}
function plaetzeHolen(): typeof plaetze {
  const vp = brett()?.querySelector('.react-flow__viewport'); const knoten = vp?.querySelector(':scope > .react-flow__nodes');
  if (!vp || !knoten) return null;
  if (plaetze?.vp !== vp || !plaetze.unten.host.isConnected) {
    plaetze = { vp, unten: platz('pn-licht'), oben: platz('pn-licht pn-licht-oben') };
    vp.insertBefore(plaetze.unten.host, knoten); vp.append(plaetze.oben.host);
  }
  return plaetze;
}

function raeumen(): void {
  clearTimeout(abgelegt); abgelegt = 0;
  leeren(); markieren(new Map());
  plaetze?.unten.host.removeAttribute('data-esc-zuerst');
}
/** Nur Geändertes anfassen: Nähme man alle Marken ab und setzte sie neu, liefen die Übergänge aller Karten noch einmal */
function markieren(neue: Map<Element, string>): void {
  for (const el of markiert.keys()) if (!neue.has(el)) el.removeAttribute('data-licht');
  for (const [el, wert] of neue) if (el.getAttribute('data-licht') !== wert) el.setAttribute('data-licht', wert);
  markiert = neue;
}
function leeren(): void {
  clearTimeout(spaeter);
  for (const l of laeufe) l.cancel();
  laeufe = [];
  if (!plaetze) return;
  for (const p of [plaetze.unten, plaetze.oben]) { p.svg.replaceChildren(); p.lichter.replaceChildren(); }
}

/** Die Teile eines Wegs, die unter einer Karte liegen — sie scheinen gestrichelt durch */
function darunter(p: Punkte, karten: readonly Kasten[]): string {
  let d = ''; let drin = false;
  for (let i = 0; i < p.length; i += 2) {
    const x = p[i]; const y = p[i + 1];
    const unter = karten.some((k) => x > k.x1 + 1 && x < k.x2 - 1 && y > k.y1 + 1 && y < k.y2 - 1);
    if (unter) d += `${drin ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    drin = unter;
  }
  return d;
}

/** Genau diese Karten und Linien hervorheben (auch für M615). Bleibt, bis `aus()` oder die nächste Handlung sie löst. */
export function zeige(h: Hervorhebung): void {
  const rf = brett(); const orte = plaetzeHolen();
  if (!rf || !orte) return;
  const b = selectActiveBoard(useBoard.getState());
  const frisch = jetzt !== h;
  clearTimeout(abgelegt); abgelegt = 0; leeren();
  jetzt = h; gezeichnet = zeichenStand(h);
  const grund = tokenFarbe('--bg', '#f3f4f6'); const akzent = tokenFarbe('--accent', '#4f7cff'); const gold = tokenFarbe('--licht-ziel', '#a9720a');
  const flaeche = (n: AppNode) => (n.measured?.width ?? n.width ?? 0) * (n.measured?.height ?? n.height ?? 0);
  const rahmen = b.nodes.filter((n) => n.type === 'frame' && (n.data as { color?: string }).color).sort((x, y) => flaeche(x) - flaeche(y))
    .map((f) => ({ f, mit: new Set(frameMembers(f, b.nodes).map((n) => n.id)) }));
  const je = new Map(b.nodes.map((n) => [n.id, n]));
  const farbe = (id: string) => { const n = je.get(id); return (n && farbeVon(n, rahmen, grund)) ?? (h.ziele?.has(id) ? gold : akzent); };

  // Leuchtet ein Rahmen, leuchtet auch, was darin liegt (und fehlt er noch, fehlt es mit ihm)
  const mitInhalt = (ids: ReadonlySet<string>) => {
    const aus = new Set(ids);
    for (const id of ids) { const n = je.get(id); if (n?.type === 'frame') for (const m of frameMembers(n, b.nodes)) aus.add(m.id); }
    return aus;
  };
  const an = mitInhalt(h.karten); const noch = h.noch && mitInhalt(h.noch.karten); const neueKarten = h.neu && mitInhalt(h.neu.karten);
  const marken = new Map<Element, string>(); const erscheinen: Element[] = [];
  for (const el of orte.unten.host.nextElementSibling?.children ?? []) {
    const id = el.getAttribute('data-id') ?? '';
    if (an.has(id)) { marken.set(el, h.ziele?.has(id) ? 'ziel' : 'an'); if (neueKarten?.has(id)) erscheinen.push(el); } else if (noch?.has(id)) marken.set(el, 'noch');
  }
  // Auch ein zurückgenommener Pfeil bleibt weg, solange die Karte fehlt, auf die er zeigt
  const ohne = new Set(h.noch?.linien);
  if (noch) for (const e of b.edges) if (!h.linien.has(e.id) && (noch.has(e.source) || noch.has(e.target))) ohne.add(e.id);
  const erstNachher = new Set<string>(); const warten: Element[] = [];
  if (neueKarten) for (const e of b.edges) if (!h.linien.has(e.id) && !ohne.has(e.id) && (neueKarten.has(e.source) || neueKarten.has(e.target))) erstNachher.add(e.id);
  for (const el of orte.vp.querySelectorAll('.edge-label')) {
    const id = el.getAttribute('data-edge-id') ?? '';
    if (h.linien.has(id)) marken.set(el, 'an'); else if (ohne.has(id)) marken.set(el, 'noch'); else if (erstNachher.has(id)) warten.push(el);
  }
  // Beim Abspielen zeichnet sich der Pfeil hier oben: Der des Boards darunter ist solange weg (sonst sähe man ihn schon blass liegen)
  if (h.noch) for (const el of orte.vp.querySelectorAll('.react-flow__edge, .pn-kante-schatten')) {
    const id = el.getAttribute('data-id') ?? el.getAttribute('data-kante') ?? '';
    if (ohne.has(id)) marken.set(el, 'noch'); else if (h.linien.has(id)) marken.set(el, 'gedeckt'); else if (erstNachher.has(id)) warten.push(el);
  }
  // M615: Neue Karten kommen erst, wenn ihre Pfeile da sind. Bis dahin bleiben sie weg, statt als wartende Animation schon
  // eine eigene Ebene zu belegen (und ein Klick dorthin träfe eine Karte, die man nicht sieht)
  const bewegt = !!h.neu && !ruhig.matches;
  markieren(bewegt ? new Map([...marken, ...[...erscheinen, ...warten].map((el) => [el, 'noch'] as const)]) : marken);

  // Unter den Karten die Linien und Lichter, über ihnen nur, was verdeckt ist
  const linien = orte.unten.svg; const oben = orte.oben.svg;
  if (!h.noch) orte.unten.host.setAttribute('data-esc-zuerst', '');   // M608: Esc löst erst die Hervorhebung (beim Abspielen hört WegSpiel selbst)
  const defs = neu('defs', {}, linien);
  const spitzen = new Map<string, string>();
  const spitze = (form: keyof typeof SPITZE, f: string) => {
    let id = spitzen.get(form + f);
    if (!id) {
      id = `pn-licht-s${spitzen.size}`; spitzen.set(form + f, id);
      const m = neu('marker', { id, viewBox: '0 0 12 12', refX: form === 'circle' ? 7 : 9, refY: 6, markerWidth: 4.9, markerHeight: 4.9, orient: 'auto-start-reverse' }, defs);
      const [art, attr] = SPITZE[form]; neu(art, { fill: f, stroke: 'fill' in attr ? f : undefined, ...attr }, m);
    }
    return `url(#${id})`;
  };
  let kaesten: Kasten[] | null = null;
  const lauf: { p: Punkte; um: boolean; stufe: number; oben: boolean }[] = [];
  let nr = 0;
  // M615: Neues kommt der Reihe nach — Linien, dann ihre Karten, dann Pfeile zurück
  const ab0 = h.neu?.ab ?? 0;
  const abKarten = ab0 + (h.neu?.linien.size ? ZEICHNEN * 0.85 : 0); const abRueck = abKarten + (h.neu?.karten.size ? ERSCHEINEN * 0.7 : 0);
  const rein = (el: Element, delay: number, duration: number) => { laeufe.push(el.animate([{ opacity: 0 }, { opacity: 1 }], { delay, duration, fill: 'backwards', easing: 'ease-out' })); };
  for (const e of b.edges) {
    const l = h.linien.get(e.id); const w = l && wegVon(e.id);
    if (!w) continue;
    const d = (e.data ?? {}) as Record<string, unknown>;
    const eigen = typeof d.color === 'string' && CSS.supports('color', d.color) ? d.color : '';
    const [von, nach] = eigen ? [eigen, eigen] : [farbe(e.source), farbe(e.target)];
    const [x1, y1, x2, y2] = w.e;
    let strich = von;
    if (von !== nach) {
      const id = `pn-licht-v${nr}`; nr += 1;
      // je Schatten-Baum ein eigener Verlauf: Verweise reichen nicht über seine Grenze
      for (const in_ of w.verdeckt ? [defs, oben] : [defs]) {
        const v = neu('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1, y1, x2: Math.abs(x2 - x1) + Math.abs(y2 - y1) < 1 ? x1 + 1 : x2, y2 }, in_);
        neu('stop', { offset: 0.12, 'stop-color': von }, v); neu('stop', { offset: 0.88, 'stop-color': nach }, v);
      }
      strich = `url(#${id})`;
    }
    const breit = typeof d.width === 'number' ? d.width : 2;
    const form = (typeof d.shape === 'string' && d.shape in SPITZE ? d.shape : 'arrow') as keyof typeof SPITZE;
    const kopf = typeof d.head === 'boolean' ? d.head : d.kind !== 'line';
    const ende = kopf ? spitze(form, nach) : undefined; const anfang = d.headStart === true ? spitze(form, von) : undefined;
    const stil = `--b:${breit}`;
    const zuege = [neu('path', { d: w.d, class: 'schein', stroke: strich, style: stil }, linien),
      neu('path', { d: w.d, class: 'linie', stroke: strich, style: stil, 'data-kante': e.id, 'marker-end': ende, 'marker-start': anfang, 'stroke-dasharray': d.kind === 'dashed' ? '7 7' : undefined }, linien)];
    const rueck = !!h.neu?.rueck.has(e.id); const zeichnet = bewegt && (rueck || h.neu!.linien.has(e.id)); const abLinie = rueck ? abRueck : ab0;
    if (zeichnet) {
      // Die Spitze kommt mit dem Ende der Linie; Gestricheltes zeichnet sich über eine Maske (seine Striche bleiben stehen)
      const linie = zuege[1]; const spitzen = ['marker-end', 'marker-start'].map((a) => [a, linie.getAttribute(a)] as const);
      for (const [a] of spitzen) linie.removeAttribute(a);
      let ziehen: SVGElement[] = zuege;
      if (d.kind === 'dashed') {
        const m = neu('mask', { id: `pn-licht-m${nr}`, maskUnits: 'userSpaceOnUse', x: -1e6, y: -1e6, width: 2e6, height: 2e6 }, defs);
        ziehen = [zuege[0], neu('path', { d: w.d, fill: 'none', stroke: '#fff', 'stroke-width': 40 }, m)]; linie.setAttribute('mask', `url(#pn-licht-m${nr})`); nr += 1;
      }
      const seite = l.um ? -1 : 1;
      for (const z of ziehen) { z.setAttribute('pathLength', '1'); laeufe.push(z.animate([{ strokeDasharray: '1 1', strokeDashoffset: seite }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { delay: abLinie, duration: ZEICHNEN, fill: 'backwards' })); }
      laeufe[laeufe.length - 1].onfinish = () => { linie.removeAttribute('mask'); for (const [a, v] of spitzen) if (v) linie.setAttribute(a, v); };
    }
    if (w.verdeckt) {
      kaesten ??= b.nodes.filter((n) => n.type !== 'frame' && !n.archived).map((n) => umkreis({ x: n.position.x, y: n.position.y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0, g: winkelVon(n), id: n.id }));
      const u = darunter(w.p, kaesten);
      for (const t of [neu('path', { d: u, class: 'hof', style: stil }, oben), neu('path', { d: u, class: 'durch', stroke: strich, style: stil, 'data-kante': e.id }, oben)]) if (zeichnet) rein(t, abLinie + ZEICHNEN * 0.5, ZEICHNEN * 0.5);
    }
    if (zeichnet) for (const el of marken.keys()) if (el.getAttribute('data-edge-id') === e.id && !el.classList.contains('empty')) rein(el, abLinie + ZEICHNEN * 0.7, 260);
    if (!h.neu || (zeichnet && !rueck)) lauf.push({ p: w.p, um: l.um, stufe: h.neu ? 0 : l.stufe, oben: !!w.verdeckt });
  }
  rf.setAttribute('data-weg-licht', h.leise ? 'leise' : 'an');
  if (bewegt) {
    if (erscheinen.length) spaeter = window.setTimeout(() => {
      markieren(marken);
      for (const el of erscheinen) {
        laeufe.push(el.animate([{ opacity: 0, scale: '0.94' }, { opacity: 1, scale: '1' }], { duration: ERSCHEINEN, easing: 'cubic-bezier(.2,.7,.2,1)' }));
        if (marken.get(el) === 'ziel') laeufe.push(el.animate([{ scale: '1' }, { scale: '1.035' }, { scale: '1' }], { delay: ERSCHEINEN, duration: 520, easing: 'ease-in-out' }));
      }
    }, abKarten);
    lichtLauf(lauf, 1, orte.unten.lichter, orte.oben.lichter, ZEICHNEN, ab0);
  } else if (frisch && !h.noch && !ruhig.matches) {
    laeufe.push(...[orte.unten.host, orte.oben.host].map((t) => t.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })));
    lichtLauf(lauf, h.runden ?? 3, orte.unten.lichter, orte.oben.lichter);
  }
}

/** Ein Licht je Linie, nach Stufen gestaffelt: Kommt es an einer Karte an, läuft es auf den nächsten Linien weiter */
function lichtLauf(lauf: { p: Punkte; um: boolean; stufe: number; oben: boolean }[], runden: number, unten: Element, oben: Element, reise = 1100, warten = 180): void {
  if (!runden || !lauf.length) return;
  const reihe = [...lauf].sort((x, y) => x.stufe - y.stufe).slice(0, LICHTER);
  const letzte = reihe[reihe.length - 1].stufe;
  const takt = Math.min(800, 5000 / (letzte + 1)); const ganz = letzte * takt + reise + 900;
  for (const { p, um, stufe, oben: o } of reihe) {
    const licht = document.createElement('i'); licht.appendChild(document.createElement('b'));
    (o ? oben : unten).appendChild(licht);
    let lang = 0; for (let i = 2; i < p.length; i += 2) lang += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    const n = Math.max(8, Math.min(40, Math.round(lang / 24)));
    const orte = Array.from({ length: n + 1 }, (_, i) => mitteVon(p, um ? 1 - i / n : i / n));
    const ab = (stufe * takt) / ganz; const bis = ab + reise / ganz;
    let g = 0;
    const bilder: Keyframe[] = orte.map(([x, y], i) => {
      const [x0, y0] = orte[Math.max(0, i - 1)]; const [x9, y9] = orte[Math.min(n, i + 1)];
      const roh = (Math.atan2(y9 - y0, x9 - x0) * 180) / Math.PI;
      g = i ? g + (((roh - g + 540) % 360) + 360) % 360 - 180 : roh;   // immer den kurzen Weg herum drehen
      return { offset: ab + ((bis - ab) * i) / n, transform: `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${g.toFixed(1)}deg)`, opacity: i < 1 || i === n ? 0 : 1 };
    });
    if (ab > 0) bilder.unshift({ ...bilder[0], offset: 0 });
    bilder.push({ ...bilder[bilder.length - 1], offset: 1 });
    laeufe.push(licht.animate(bilder, { duration: ganz, delay: warten, iterations: runden, fill: 'backwards' }));
  }
  if (document.hidden) for (const l of laeufe) l.pause();
}

/** Hervorhebung lösen. `sofort`: ohne Ausblenden (beim Ziehen; aufgeräumt wird dann nach dem Ablegen) */
export function aus(sofort = false): void {
  if (!jetzt) return;
  jetzt = null; art = null;
  const rf = brett();
  if (sofort || !rf) { rf?.removeAttribute('data-weg-licht'); return; }
  rf.setAttribute('data-weg-licht', 'aus');
  clearTimeout(abgelegt);
  abgelegt = window.setTimeout(() => { if (!jetzt) { rf.removeAttribute('data-weg-licht'); raeumen(); } }, ruhig.matches ? 0 : 280);
}

/** M615: Während der Weg abgespielt wird (components/WegSpiel.tsx), ruhen alle Auslöser hier — er stellt selbst ein, was leuchtet */
let spielt = false;
export function spielSetzen(an: boolean): void { spielt = an; clearTimeout(gleich); clearTimeout(zeiger); art = null; if (!an) aus(); }
/** M615: Mitten im Zug liegen die leuchtenden Linien nicht mehr auf den Karten — so lange stehen die des Boards wieder da */
export const zugZeigen = (an: boolean): void => { brett()?.toggleAttribute('data-weg-zug', an && !!jetzt); };

/* ---------- Auslöser ---------- */
/** `tipp`: an die Auswahl der Karte gebunden · `frei`: bis zur nächsten Handlung (Menü, Rückkehr aus der offenen Karte) · `linie`: Zeiger */
let art: { was: 'tipp' | 'frei' | 'linie'; id: string } | null = null;

/** Was gezeichnet ist, hängt an diesen Wegen — ändert sich einer (Live-Team, Rückgängig), wird neu gezeichnet */
const zeichenStand = (h: Hervorhebung) => [...h.linien.keys()].map((k) => wegVon(k)?.d ?? '').join('|');
const sichtbareKanten = () => selectActiveBoard(useBoard.getState()).edges.filter((e) => wegVon(e.id));

/** Den ganzen Weg einer Karte hervorheben. false: Sie hat keine Verbindung */
export function zeigeWeg(id: string, was: 'tipp' | 'frei' = 'frei'): boolean {
  const w = wegUm(sichtbareKanten(), id);
  if (!w.linien.size) return false;
  zeige(w); art = { was, id };
  return true;
}
/** M615: Den Weg ab dieser Karte abspielen. false: Sie hat keine Verbindung */
export function spieleWeg(id: string): boolean {
  if (!abspielFolge(sichtbareKanten(), id)) return false;
  wegSetzen({ boardId: useBoard.getState().activeId, karte: id });
  return true;
}
/** Nur eine Linie und ihre zwei Karten */
export function zeigeLinie(id: string): void {
  const e = sichtbareKanten().find((x) => x.id === id);
  if (!e) return;
  zeige({ karten: new Set([e.source, e.target]), linien: new Map([[id, { stufe: 0, um: e.data?.headStart === true && e.data?.head === false }]]), leise: true, runden: 1 });
  art = { was: 'linie', id };
}

const schreibfeld = (t: EventTarget | null) => t instanceof Element && !!t.closest('input:not([type=checkbox], [type=radio], [type=button]), textarea, select, [contenteditable="true"]');
const BEDIENUNG = 'button, a[href], input, textarea, select, label, summary, video, audio, iframe, [role="button"], [role="checkbox"], [role="tab"], [role="switch"], [role="slider"], .react-flow__handle, .react-flow__resize-control';
/** Darf gerade etwas leuchten? Nur auf dem ruhigen Board mit dem Auswahl-Werkzeug */
function darf(): boolean {
  if (spielt) return false;
  const s = useBoard.getState(); const w = document.documentElement;
  return s.wegLicht && s.view === 'board' && !s.presenting && !s.focusCard && s.tool === 'select' && !zugLaeuft() && !overlayOffen()
    && !w.hasAttribute('data-aufbau-modus') && !w.hasAttribute('data-punkte-modus') && !!brett();
}
const gewaehlt = () => selectActiveBoard(useBoard.getState()).nodes.filter((n) => n.selected);

let druck: { id: string | null; x: number; y: number; t: number; vorher: boolean; auf: Element } | null = null;
let gleich = 0;      // der Tipp wartet einen Augenblick: Doppelklick und Ziehen lösen nichts aus
let zeiger = 0; let ueber: string | null = null;

window.addEventListener('pointerdown', (e) => {
  clearTimeout(gleich); clearTimeout(zeiger); ueber = null;
  if (art?.was === 'linie') aus();
  const t = e.target as Element | null; const id = t?.closest?.('.board-wrap .react-flow__node')?.getAttribute('data-id') ?? null;
  druck = t && e.isPrimary && !e.button && !e.shiftKey && !e.ctrlKey && !e.metaKey && (id || t.closest('.react-flow__pane, .react-flow__edge'))   // Leisten, Zoom und Übersicht lösen nichts
    ? { id, x: e.clientX, y: e.clientY, t: e.timeStamp, vorher: !!id && gewaehlt().some((n) => n.id === id), auf: t } : null;
}, { capture: true, passive: true });
window.addEventListener('pointercancel', () => { druck = null; }, { capture: true, passive: true });
window.addEventListener('pointerup', (e) => {
  const d = druck; druck = null;
  if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || e.timeStamp - d.t > 500) return;
  // Ein Tipp in die leuchtende Karte (jetzt arbeitet man darin) oder ins Leere löst den Weg
  if (spielt) return;
  if (jetzt && (!d.id || d.id === art?.id)) { aus(); return; }
  if (!d.id) return;
  // Knöpfe, Links und Felder tun ihre eigene Sache; in einer schon gewählten Karte setzt der Tipp die Schreibmarke
  if (d.auf.closest(BEDIENUNG) || (d.vorher && schreibfeld(d.auf))) return;
  const id = d.id;
  gleich = window.setTimeout(() => {
    const g = gewaehlt();
    if (darf() && g.length === 1 && g[0].id === id) { if (!zeigeWeg(id, 'tipp') && jetzt) aus(); }
  }, 230);
}, { capture: true, passive: true });

// Zeiger auf einer Linie (nur Maus und Stift): erst wenn er dort verweilt — wer das Board nur überquert, löst nichts aus
window.addEventListener('pointerover', (e) => {
  if (spielt || e.pointerType === 'touch' || e.buttons || zugLaeuft()) return;
  const t = e.target as Element | null;
  const id = t?.closest?.('.board-wrap .react-flow__edge')?.getAttribute('data-id') ?? t?.closest?.('.board-wrap .edge-label')?.getAttribute('data-edge-id') ?? null;
  if (id === ueber) return;
  ueber = id; clearTimeout(zeiger);
  if (art && art.was !== 'linie') return;
  if (!id) { if (art) zeiger = window.setTimeout(() => { if (art?.was === 'linie') aus(); }, 120); return; }
  zeiger = window.setTimeout(() => {
    const b = selectActiveBoard(useBoard.getState());
    if (ueber === id && darf() && !schreibfeld(document.activeElement) && !b.edges.some((k) => k.selected)) zeigeLinie(id);
  }, art ? 60 : 160);
}, { capture: true, passive: true });

window.addEventListener('keydown', (e) => {
  if (spielt || overlayOffen()) return;
  if (e.key === 'Escape' && jetzt) aus();
  // M615: W spielt den Weg der gewählten Karte ab — auch mit ausgeblendeter Oberfläche und in der Rahmen-Reise
  else if ((e.key === 'w' || e.key === 'W') && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.isComposing && !schreibfeld(e.target)
    && !(e.target instanceof Element && e.target.closest('[role="menu"], [role="dialog"]'))) {
    const s = useBoard.getState(); const id = art && art.was !== 'linie' ? art.id : gewaehlt().length === 1 ? gewaehlt()[0].id : null;
    if (id && s.view === 'board' && !s.presenting && !s.focusCard && !s.tasksOpen && spieleWeg(id)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
}, true);
let geschrieben = false;
window.addEventListener('beforeinput', () => { geschrieben = true; if (spielt) return; clearTimeout(gleich); if (jetzt) aus(); }, { capture: true, passive: true });
// Beim Ziehen ist sofort Schluss; ausgehängt wird erst, wenn die Karte liegt
zugBeobachten(() => { if (spielt) return; if (zugLaeuft()) { clearTimeout(gleich); clearTimeout(zeiger); aus(true); } else if (!jetzt) raeumen(); });
document.addEventListener('visibilitychange', () => { for (const l of laeufe) { if (document.hidden) l.pause(); else if (l.playState === 'paused') l.play(); } });
new MutationObserver(() => { if (!spielt) aus(); }).observe(document.documentElement, { attributeFilter: ['data-theme', 'data-design', 'data-accent'] });

// Die Plätze gleich anlegen, solange niemand wartet (und nach einem Board-Wechsel wieder)
let anlegen = 0;
const vorbereiten = () => { clearTimeout(anlegen); anlegen = window.setTimeout(() => { if (zugLaeuft()) vorbereiten(); else if (useBoard.getState().view === 'board') plaetzeHolen(); }, 900); };
vorbereiten();

let blick = 0;
useBoard.subscribe((s, v) => {
  if (spielt) return;
  // Am Handy (und mit „Mit einem Klick öffnen") geht die Karte beim Tipp auf. Wer sie nur gelesen hat, sieht danach ihren Weg.
  if (s.focusCard !== v.focusCard) {
    if (s.focusCard) geschrieben = false;
    else if (v.focusCard && !geschrieben && (matchMedia('(pointer: coarse)').matches || s.fokusEinKlick)) {
      const id = v.focusCard; clearTimeout(gleich);
      gleich = window.setTimeout(() => { if (darf()) zeigeWeg(id); }, 480);
    }
  }
  if (s.activeId !== v.activeId || s.view !== v.view) vorbereiten();
  if (!jetzt) return;
  if (s.view !== v.view || s.activeId !== v.activeId || s.focusCard || s.presenting || s.tool !== 'select' || s.wegLicht !== v.wegLicht) { aus(); return; }
  if (s.boards === v.boards) return;
  if (art?.was === 'tipp') { const g = gewaehlt(); if (g.length !== 1 || g[0].id !== art.id) { aus(); return; } }
  if (art?.was === 'linie' && selectActiveBoard(s).edges.some((k) => k.selected)) { aus(); return; }
  // Hat sich der Weg selbst geändert (jemand anderes zieht, eine Verbindung kam dazu)? Einmal nachsehen, wenn Ruhe ist
  clearTimeout(blick);
  blick = window.setTimeout(() => {
    if (!jetzt || !art) return;
    const { was, id } = art; const alt = jetzt;
    const w = was === 'linie' ? null : wegUm(sichtbareKanten(), id);
    if (w && !w.linien.size) { aus(); return; }
    const gleichViele = !w || (w.karten.size === alt.karten.size && w.linien.size === alt.linien.size && [...w.linien.keys()].every((k) => alt.linien.has(k)));
    if (gleichViele && zeichenStand(alt) === gezeichnet) return;
    // ohne neuen Lichtlauf: dieselbe Hervorhebung, nur nachgezeichnet
    const h = Object.assign(alt, w ?? {}); zeige(h); art = { was, id };
  }, 120);
});
