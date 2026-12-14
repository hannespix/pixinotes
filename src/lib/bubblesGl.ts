// M596: Die Tropfen der Ideen-Bubbles mit WebGL – auf jeder Engine gleich.
//
// Bisher (M415/M591) schmolz ein SVG-Filter die Scheiben der Formen-Schicht (`.bub-formen`) zu Tropfen: Deckkraft
// weichzeichnen und hart abschneiden (Form), Farbe stärker weichzeichnen und deckend machen (Verlauf an der Naht), dazu
// eine dünne Kontur. Chromium rechnet das scharf in Bildschirm-Auflösung. WebKit (jeder Browser auf dem iPhone) rastert
// SVG-Filter auf HTML-Inhalt dagegen grob – vor dem Zoom der Fläche, dann hochgezogen –, zeichnet bei Bewegung oft
// nicht neu, kappt die Filterregion und rechnet auf der CPU. Darum hier derselbe Filter als eigene Rechnung auf der
// Grafikkarte, Schritt für Schritt nachgebaut (Ziel: dasselbe Bild wie heute in Chromium):
//
//   1. Scheiben in ein Feld malen (Bühnen-Koordinaten, ein Texel = H Bühnen-Punkte, Deckkraft je Texel exakt als Anteil
//      des Kreises bzw. der Kuppe) – wie `SourceGraphic`: vormultiplizierte Farbe, „über"-gestapelt in DOM-Reihenfolge.
//   2. Zweimal trennbar weichzeichnen (Gauß, σ 7 für die Deckkraft, σ 10 für die Farbe – wie im Filter).
//   3. Bild in Bildschirm-Punkten × devicePixelRatio (jede Zoomstufe scharf): Form = clamp(26·a − 12) aus dem Feld
//      (bilinear, das Feld ist nach σ 7 glatt – die Kante entsteht hier je Bildpunkt, nicht durch Hochziehen eines
//      kleinen Bildes), Farbe = entmultipliziertes Mittel (Verlauf an der Naht), Kontur = Form um einen Bühnen-Punkt
//      geweitet minus Form (feMorphology dilate, in Bildpunkten gerundet wie Chromium), in --bub-kontur.
//
// Geometrie kommt aus derselben Quelle wie für den Filter: BubblesCard schreibt Lage und Größe jeder Scheibe weiter in
// die (jetzt unsichtbaren) Elemente der Formen-Schicht und merkt dieselben Zahlen in `lage` – hier wird nichts doppelt
// gerechnet. Farben sind die CSS-Farben dieser Elemente, einmal je Wert und Thema aufgelöst; der Farbübergang
// (background-color 1,2 s ease, M591) läuft hier nach der Uhr.
//
// Takt (M535): kein eigener Dauerlauf. Gezeichnet wird, wenn die Karte zeichnet (Physik-Schritt) oder sich etwas an
// Ansicht, Thema oder Farben ändert – und nur, wenn sich das Bild ändert (Vergleich der Zahlen). Außerhalb des Bildes
// nicht. Kontexte sind begrenzt (Browser ~16): höchstens KONTEXTE_MAX Karten zeichnen so, alle weiteren behalten den
// Filter. Geht der Kontext verloren, übernimmt der Filter, bis er wieder da ist.

import { ansichtAbo, BOARD_ZOOM } from './boardZoom';
import { teilAbo, teilAnteil, teilLaeuft, teilRuhig } from './aufbauTeilStand';

/** Lage einer Scheibe, wie BubblesCard sie setzt: links oben, Breite, Höhe (Bühnen-Punkte), Verformung als CSS */
export interface FormLage { x: number; y: number; b: number; h: number; vf: string }

export interface GlQuelle {
  /** die Bühne (Bezug der Koordinaten: ihre Innenkante) */
  buehne: HTMLElement;
  /** die Formen-Schicht – ihre Kinder in Zeichenreihenfolge */
  formen: HTMLElement;
  /** die Karte (`.bub`) – Treppchen blendet Kern und Kuppe aus */
  bub: HTMLElement;
  lage: WeakMap<Element, FormLage>;
  /** Bewegung reduzieren: kein Farbübergang */
  ruhig: boolean;
  /** Kontext verloren / wieder da (dann zeigt die Karte den Filter bzw. wieder das Bild) */
  modus: (an: boolean) => void;
}

export interface TropfenGl {
  /** zeichnen, falls sich etwas geändert hat (aus dem Bild der Karte heraus) */
  zeichnen(): void;
  /** Ansicht (Zoom, Lage, Größe) neu messen – im nächsten Bild */
  ansicht(): void;
  /** Thema gewechselt: Farben neu auflösen */
  thema(): void;
  freigeben(): void;
  /** für Prüfreihen: wie oft gezeichnet, welcher Ausschnitt, welche Auflösung */
  stand(): { bilder: number; s: number; d: number[]; feld: number[]; sichtbar: boolean; verloren: boolean };
}

/** So viele Karten zeichnen gleichzeitig mit WebGL (die übrigen mit dem Filter) */
const KONTEXTE_MAX = 8;
let kontexte = 0;
/** Bildpunkte, die eine Karte höchstens malt (unter der Flächen-Grenze von Safari für Leinwände, 4096²) – passt die
 *  ganze Bühne nicht hinein, nur ihr sichtbarer Teil; ist auch der zu groß (riesiger Schirm), etwas weicher */
const BUDGET = 16e6;
/** Felder: Bühnen-Punkte je Texel – die Form (σ 7) fein, die Farbe (σ 10, nur Verlauf) gröber */
const FELD_H = 2;
const FARB_H = 4;
/** Weichzeichnung wie im Filter (Bühnen-Punkte) */
const SIGMA_FORM = 7;
const SIGMA_FARBE = 10;
/** Rand des Feldes um den gezeichneten Ausschnitt: so weit reicht die Weichzeichnung (3σ) */
const FELD_RAND = 3 * SIGMA_FARBE + 4;
/** Filterregion: x/y −4 %, Breite/Höhe 108 % (wie `<filter x="-4%" …>`) */
const REGION = 0.04;
const UEBERGANG_MS = 1200;

const VS_FORM = `
attribute vec2 aPos; attribute vec2 aLokal; attribute vec2 aHalb; attribute vec2 aArt; attribute vec4 aFarbe;
uniform vec4 uFeld; // x, y, w, h (Bühne)
varying vec2 vLokal; varying vec2 vHalb; varying vec2 vArt; varying vec4 vFarbe;
void main() {
  vec2 t = (aPos - uFeld.xy) / uFeld.zw;
  gl_Position = vec4(t * 2.0 - 1.0, 0.0, 1.0);
  vLokal = aLokal; vHalb = aHalb; vArt = aArt; vFarbe = aFarbe;
}`;
const FS_FORM = `
precision highp float;
varying vec2 vLokal; varying vec2 vHalb; varying vec2 vArt; varying vec4 vFarbe;
uniform float uTexel;
void main() {
  float d;
  if (vArt.x < 0.5) {
    // Kreis bzw. Ellipse (border-radius: 50 %)
    vec2 q = vLokal / vHalb;
    float k = length(q);
    d = (k - 1.0) * min(vHalb.x, vHalb.y);
  } else {
    // Kuppe (border-radius: 999px): Rechteck mit Halbkreisen
    float r = min(vHalb.x, vHalb.y);
    vec2 q = abs(vLokal) - vHalb + r;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  d *= vArt.y;
  float a = clamp(0.5 - d / uTexel, 0.0, 1.0) * vFarbe.a;
  gl_FragColor = vec4(vFarbe.rgb * a, a);
}`;
const VS_FLAECHE = `
attribute vec2 aPos; varying vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
// Gauß, trennbar; je zwei Nachbar-Texel in einem bilinearen Zugriff (halb so viele Zugriffe)
const FS_BLUR = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uQuelle; uniform vec2 uSchritt; uniform float uO[24]; uniform float uW[24]; uniform float uN;
void main() {
  vec4 s = texture2D(uQuelle, vUv) * uW[0];
  for (int i = 1; i < 24; i++) {
    if (float(i) >= uN) break;
    vec2 o = uSchritt * uO[i];
    s += (texture2D(uQuelle, vUv + o) + texture2D(uQuelle, vUv - o)) * uW[i];
  }
  gl_FragColor = s;
}`;
const FS_BILD = `
precision highp float;
uniform sampler2D uForm; uniform sampler2D uFarbe;
uniform vec4 uAus;     // gezeichneter Ausschnitt der Bühne: x, y, Bildpunkte je Bühnen-Punkt x/y
uniform float uHoehe;  // Höhe der Zeichenfläche (Bildpunkte)
uniform vec4 uFeld;    // Feld der Form: x, y, w, h (Bühne)
uniform vec4 uFarbFeld; // Feld der Farbe
uniform vec2 uTexel;   // ein Texel des Feldes (uv)
uniform float uH;      // Bühnen-Punkte je Texel
uniform float uWeit;   // Kontur: so weit wird die Form geweitet (Bühnen-Punkte)
uniform vec4 uKontur;  // nicht vormultipliziert
uniform vec4 uRegion;  // Filterregion (Bühne): x0, y0, x1, y1
void main() {
  vec2 p = vec2(uAus.x + gl_FragCoord.x / uAus.z, uAus.y + (uHoehe - gl_FragCoord.y) / uAus.w);
  if (p.x < uRegion.x || p.y < uRegion.y || p.x > uRegion.z || p.y > uRegion.w) { gl_FragColor = vec4(0.0); return; }
  vec2 uv = (p - uFeld.xy) / uFeld.zw;
  float a = texture2D(uForm, uv).a;
  // weit weg von jeder Form (auch mit Kontur): nichts zu tun
  if (a < 0.3) { gl_FragColor = vec4(0.0); return; }
  float gx = (texture2D(uForm, uv + vec2(uTexel.x, 0.0)).a - texture2D(uForm, uv - vec2(uTexel.x, 0.0)).a) / (2.0 * uH);
  float gy = (texture2D(uForm, uv + vec2(0.0, uTexel.y)).a - texture2D(uForm, uv - vec2(0.0, uTexel.y)).a) / (2.0 * uH);
  float form = clamp(26.0 * a - 12.0, 0.0, 1.0);
  // feMorphology dilate (Quadrat): das Größte im Umkreis ≈ Wert + Weite · (|∂x| + |∂y|) – das Feld ist glatt
  float dick = clamp(26.0 * (a + uWeit * (abs(gx) + abs(gy))) - 12.0, 0.0, 1.0);
  float rand = dick * (1.0 - form);
  vec4 c = texture2D(uFarbe, (p - uFarbFeld.xy) / uFarbFeld.zw);
  float fa = clamp(60.0 * c.a, 0.0, 1.0);
  vec3 rgb = c.a > 0.0001 ? c.rgb / c.a : vec3(0.0);
  vec4 fuellung = vec4(rgb * fa, fa) * form;
  vec4 kontur = vec4(uKontur.rgb * uKontur.a, uKontur.a) * rand;
  gl_FragColor = kontur + fuellung * (1.0 - kontur.a);
}`;

// ───── Farben ─────

/** CSS-Farbe → [r, g, b, a] (0…1). Über eine 2D-Fläche: versteht jede Schreibweise, die der Browser kennt. */
let pinsel: CanvasRenderingContext2D | null = null;
function rgbaAus(css: string): [number, number, number, number] {
  if (!pinsel) {
    const c = document.createElement('canvas'); c.width = 1; c.height = 1;
    pinsel = c.getContext('2d', { willReadFrequently: true });
  }
  if (!pinsel) return [0, 0, 0, 0];
  pinsel.clearRect(0, 0, 1, 1);
  pinsel.fillStyle = '#000';
  pinsel.fillStyle = css;
  pinsel.fillRect(0, 0, 1, 1);
  const d = pinsel.getImageData(0, 0, 1, 1).data;
  return d[3] ? [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255] : [0, 0, 0, 0];
}

/** CSS `ease` = cubic-bezier(.25, .1, .25, 1) */
function ease(t: number): number {
  if (t <= 0) return 0; if (t >= 1) return 1;
  const bx = (u: number) => 3 * (1 - u) * (1 - u) * u * 0.25 + 3 * (1 - u) * u * u * 0.25 + u * u * u;
  const by = (u: number) => 3 * (1 - u) * (1 - u) * u * 0.1 + 3 * (1 - u) * u * u + u * u * u;
  let lo = 0; let hi = 1; let u = t;
  for (let i = 0; i < 20; i++) { u = (lo + hi) / 2; if (bx(u) < t) lo = u; else hi = u; }
  return by(u);
}

/** Verformung (CSS aus lib/bubblesFluessig.ts `verformung`) → Matrix [a, b, c, d] um die Mitte, dazu die größte Streckung */
const matrizen = new Map<string, [number, number, number, number, number]>();
function matrix(vf: string): [number, number, number, number, number] {
  if (!vf) return [1, 0, 0, 1, 1];
  let m = matrizen.get(vf);
  if (m) return m;
  const r = /rotate\(([-\d.]+)deg\)\s*scale\(([-\d.]+),\s*([-\d.]+)\)/.exec(vf);
  if (!r) m = [1, 0, 0, 1, 1];
  else {
    const w = (parseFloat(r[1]) * Math.PI) / 180; const sx = parseFloat(r[2]); const sy = parseFloat(r[3]);
    const c = Math.cos(w); const s = Math.sin(w);
    // R(w) · S(sx, sy) · R(−w)
    m = [c * c * sx + s * s * sy, c * s * sx - s * c * sy, s * c * sx - c * s * sy, s * s * sx + c * c * sy, Math.max(sx, sy)];
  }
  if (matrizen.size > 4000) matrizen.clear();
  matrizen.set(vf, m);
  return m;
}

// ───── WebGL ─────

type GL = WebGLRenderingContext | WebGL2RenderingContext;
interface Ziel { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }

function shader(gl: GL, art: number, quelle: string): WebGLShader {
  const s = gl.createShader(art)!;
  gl.shaderSource(s, quelle); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'Shader');
  return s;
}
function programm(gl: GL, vs: string, fs: string, attribute: string[]): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
  attribute.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'Programm');
  return p;
}

/**
 * Gauß-Gewichte (Mitte + eine Seite), auf 1 normiert; Radius 3σ wie die Weichzeichnung im Browser. Je zwei Nachbarn
 * werden zu einem Zugriff zwischen ihnen zusammengefasst (bilinear gefiltert ergibt das genau ihre gewichtete Summe).
 */
interface Kern { o: Float32Array; w: Float32Array; n: number }
function gauss(sigma: number): Kern {
  const r = Math.min(45, Math.ceil(sigma * 3));
  const g0: number[] = [];
  let s = 0;
  for (let i = 0; i <= r; i++) { g0[i] = Math.exp(-(i * i) / (2 * sigma * sigma)); s += i ? 2 * g0[i] : g0[i]; }
  const o = new Float32Array(24); const w = new Float32Array(24);
  w[0] = g0[0] / s;
  let n = 1;
  for (let i = 1; i <= r; i += 2) {
    const a = g0[i] / s; const b = i + 1 <= r ? g0[i + 1] / s : 0;
    w[n] = a + b; o[n] = (i * a + (i + 1) * b) / (a + b); n += 1;
  }
  return { o, w, n };
}

/**
 * Den Zeichner für eine Karte anlegen. `null`: kein WebGL, kein Kontext mehr frei oder ein Fehler – dann bleibt der
 * Filter. Der Kontext gehört der Leinwand (eine je Karte); `freigeben` gibt ihn zurück.
 */
export function tropfenGl(canvas: HTMLCanvasElement, q: GlQuelle): TropfenGl | null {
  if (kontexte >= KONTEXTE_MAX) return null;
  const opts: WebGLContextAttributes = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };
  let gl: GL | null = null;
  try { gl = (canvas.getContext('webgl2', opts) as WebGL2RenderingContext | null) ?? (canvas.getContext('webgl', opts) as WebGLRenderingContext | null); } catch { gl = null; }
  if (!gl || gl.isContextLost()) return null;
  const g = gl;
  const ist2 = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
  kontexte += 1;
  let frei = false;

  // ── Ressourcen (bei Kontextverlust neu) ──
  let pForm: WebGLProgram; let pBlur: WebGLProgram; let pBild: WebGLProgram;
  let puffer: WebGLBuffer; let flaeche: WebGLBuffer;
  let uForm: Record<string, WebGLUniformLocation | null> = {};
  let uBlur: Record<string, WebGLUniformLocation | null> = {};
  let uBild: Record<string, WebGLUniformLocation | null> = {};
  /** Texturformat: halbe Gleitkommazahlen, wo der Browser sie malen kann (glatter beim Entmultiplizieren), sonst 8 Bit */
  let halb: { intern: number; typ: number } | null = null;
  let ziele: { maske: Ziel; quer: Ziel; form: Ziel; maskeF: Ziel; querF: Ziel; farbe: Ziel } | null = null;
  let blur7 = gauss(SIGMA_FORM / FELD_H);
  let blur10 = gauss(SIGMA_FARBE / FARB_H);
  let blurH = [FELD_H, FARB_H];
  let maxTextur = 4096;
  /** größte Zeichenfläche je Seite (MAX_VIEWPORT_DIMS) */
  let maxBild = 4096;

  const aufbauen = (): boolean => {
    try {
      pForm = programm(g, VS_FORM, FS_FORM, ['aPos', 'aLokal', 'aHalb', 'aArt', 'aFarbe']);
      pBlur = programm(g, VS_FLAECHE, FS_BLUR, ['aPos']);
      pBild = programm(g, VS_FLAECHE, FS_BILD, ['aPos']);
    } catch { return false; }
    const u = (p: WebGLProgram, n: string[]) => Object.fromEntries(n.map((k) => [k, g.getUniformLocation(p, k)]));
    uForm = u(pForm, ['uFeld', 'uTexel']);
    uBlur = u(pBlur, ['uQuelle', 'uSchritt', 'uO', 'uW', 'uN']);
    uBild = u(pBild, ['uForm', 'uFarbe', 'uAus', 'uHoehe', 'uFeld', 'uFarbFeld', 'uTexel', 'uH', 'uWeit', 'uKontur', 'uRegion']);
    maxTextur = Math.min(4096, (g.getParameter(g.MAX_TEXTURE_SIZE) as number) || 2048);
    const vp = g.getParameter(g.MAX_VIEWPORT_DIMS) as Int32Array | null;
    maxBild = Math.min(8192, vp ? Math.min(vp[0], vp[1]) : 4096);
    puffer = g.createBuffer()!;
    flaeche = g.createBuffer()!;
    g.bindBuffer(g.ARRAY_BUFFER, flaeche);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), g.STATIC_DRAW);
    halb = null;
    if (ist2) {
      const g2 = g as WebGL2RenderingContext;
      if (g2.getExtension('EXT_color_buffer_half_float') || g2.getExtension('EXT_color_buffer_float')) halb = { intern: g2.RGBA16F, typ: g2.HALF_FLOAT };
    } else {
      const h = g.getExtension('OES_texture_half_float');
      if (h && g.getExtension('OES_texture_half_float_linear') && g.getExtension('EXT_color_buffer_half_float')) halb = { intern: g.RGBA, typ: h.HALF_FLOAT_OES };
    }
    ziele = null;
    return true;
  };
  const zielNeu = (w: number, h: number): Ziel => {
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    const fb = g.createFramebuffer()!;
    const anlegen = (intern: number, typ: number) => {
      g.texImage2D(g.TEXTURE_2D, 0, intern, w, h, 0, g.RGBA, typ, null);
      g.bindFramebuffer(g.FRAMEBUFFER, fb);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
      return g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE;
    };
    if (!(halb && anlegen(halb.intern, halb.typ))) { halb = null; anlegen(g.RGBA, g.UNSIGNED_BYTE); }
    return { tex, fb, w, h };
  };
  const zieleLoeschen = () => {
    if (!ziele) return;
    for (const z of Object.values(ziele)) { g.deleteTexture(z.tex); g.deleteFramebuffer(z.fb); }
    ziele = null;
  };
  if (!aufbauen()) { kontexte -= 1; return null; }

  // ── Ansicht ──
  /** Bildpunkte je Bühnen-Punkt, gezeichneter Ausschnitt der Bühne (x, y, w, h), Innenmaß der Bühne */
  let s = 1; let sollS = 1; let d = [0, 0, 0, 0]; let innen = [0, 0];
  let messen = true; let sichtbar = true; let verloren = false;
  let geaendert = true;   // etwas außerhalb der Formen (Ansicht, Thema, Kontext) verlangt ein neues Bild
  let bilder = 0;
  let feldStand = [0, 0, 0, 0, 0, 0];
  const ansichtMessen = () => {
    messen = false;
    const b = q.buehne;
    const r = b.getBoundingClientRect();
    const bw = b.offsetWidth; const cw = b.clientWidth; const ch = b.clientHeight;
    if (!bw || !cw || !ch || !r.width) { d = [0, 0, 0, 0]; return; }
    const k = r.width / bw;
    const vv = (window as { visualViewport?: VisualViewport }).visualViewport;
    const s0 = k * (window.devicePixelRatio || 1) * (vv?.scale && vv.scale > 1 ? vv.scale : 1);
    innen = [cw, ch]; sollS = s0;
    const ox = r.left + b.clientLeft * k; const oy = r.top + b.clientTop * k;
    let nd: number[];
    let sn = s0;
    if (cw * ch * s0 * s0 <= BUDGET && cw * s0 <= maxBild && ch * s0 <= maxBild) nd = [0, 0, cw, ch];
    else {
      // nur der sichtbare Teil – mit einem Saum (so weit das Budget reicht), damit kleines Verschieben kein neues Bild braucht
      const vx0 = Math.max(0, -ox / k); const vy0 = Math.max(0, -oy / k);
      const vx1 = Math.min(cw, (window.innerWidth - ox) / k); const vy1 = Math.min(ch, (window.innerHeight - oy) / k);
      if (vx1 <= vx0 || vy1 <= vy0) nd = [0, 0, 0, 0];
      else {
        const vw = vx1 - vx0; const vh = vy1 - vy0;
        // ein riesiger Schirm: lieber etwas weicher als gar nicht (Grenzen der Grafikkarte)
        sn = Math.min(s0, Math.sqrt(BUDGET / (vw * vh)), maxBild / vw, maxBild / vh);
        const f = Math.max(0, Math.min(0.12, (Math.sqrt(BUDGET / (vw * vh * sn * sn)) - 1) / 2));
        const x0 = Math.max(0, vx0 - vw * f); const y0 = Math.max(0, vy0 - vh * f);
        const x1 = Math.min(cw, vx1 + vw * f); const y1 = Math.min(ch, vy1 + vh * f);
        nd = [x0, y0, x1 - x0, y1 - y0];
      }
    }
    if (nd.some((v, i) => Math.abs(v - d[i]) > 0.01) || Math.abs(sn - s) > 1e-4) { d = nd; s = sn; geaendert = true; }
    const pw = Math.max(1, Math.ceil(d[2] * s - 0.01)); const ph = Math.max(1, Math.ceil(d[3] * s - 0.01));
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    const st = canvas.style;
    const tf = `translate(${d[0]}px, ${d[1]}px)`;
    if (st.transform !== tf) st.transform = tf;
    if (st.width !== `${d[2]}px`) st.width = `${d[2]}px`;
    if (st.height !== `${d[3]}px`) st.height = `${d[3]}px`;
  };

  // ── Farben ──
  let farbCache = new Map<string, [number, number, number, number]>();
  let kontur: [number, number, number, number] = [0, 0, 0, 0];
  let konturStand = '';
  const aufloesen = (css: string): [number, number, number, number] => {
    let f = farbCache.get(css);
    if (f) return f;
    // im Zusammenhang der Karte auflösen (var(--bub-grund) & Co. hängen am Thema): `color` der Leinwand malt nichts
    const st = canvas.style; const vor = st.color;
    st.color = css;
    const wert = getComputedStyle(canvas).color;
    st.color = vor;
    f = rgbaAus(wert);
    if (farbCache.size > 600) farbCache.clear();
    farbCache.set(css, f);
    return f;
  };
  /**
   * Hals: color-mix(in srgb, A p%, B) aus den beiden Enden selbst mischen. Die Enden sind die Farben der Formen, die
   * schon aufgelöst sind – so löst ein neuer Hals mitten im Ziehen keine Stilrechnung aus (getComputedStyle).
   */
  const halsCache = new Map<string, [number, number, number, number]>();
  const halsFarbe = (el: HTMLElement, css: string): [number, number, number, number] | null => {
    const fa = el.dataset.fa; const fb = el.dataset.fb;
    if (!fa || !fb) return null;
    let f = halsCache.get(css);
    if (f) return f;
    const p = Number(el.dataset.p) / 100;
    if (!Number.isFinite(p)) return null;
    f = mischen(aufloesen(fb), aufloesen(fa), p);
    if (halsCache.size > 300) halsCache.clear();
    halsCache.set(css, f);
    return f;
  };
  /** je Element: Ziel-Farbe und laufender Übergang */
  const farben = new WeakMap<Element, { css: string; ziel: [number, number, number, number]; von: [number, number, number, number] | null; t0: number }>();
  let uebergangBis = 0;
  const farbeVon = (el: HTMLElement, jetzt: number, uebergang: boolean): [number, number, number, number] => {
    // die Farbe steht als Wert am Element (data-f, wie style.background – ohne Stil-Lesen je Bild)
    const css = el.dataset.f || el.style.backgroundColor || el.style.background;
    const ziel = halsFarbe(el, css) ?? aufloesen(css);
    let f = farben.get(el);
    if (!f) { f = { css, ziel, von: null, t0: 0 }; farben.set(el, f); }
    else if (f.css !== css || f.ziel !== ziel) {
      const jetztFarbe = f.von ? mischen(f.von, f.ziel, ease((jetzt - f.t0) / UEBERGANG_MS)) : f.ziel;
      f.von = uebergang && !q.ruhig && !sameRgba(jetztFarbe, ziel) ? jetztFarbe : null;
      f.css = css; f.ziel = ziel; f.t0 = jetzt;
    }
    if (!f.von) return f.ziel;
    const t = (jetzt - f.t0) / UEBERGANG_MS;
    if (t >= 1) { f.von = null; return f.ziel; }
    uebergangBis = Math.max(uebergangBis, f.t0 + UEBERGANG_MS);
    return mischen(f.von, f.ziel, ease(t));
  };

  // ── Zeichnen ──
  let daten = new Float32Array(0);
  let letzte = new Float32Array(0);
  let letzteN = -1;
  let nachlauf: number | null = null;
  const PRO = 12; // Gleitkommazahlen je Ecke: Pos 2, Lokal 2, Halb 2, Art 2, Farbe 4

  const zeichnenJetzt = (): void => {
    if (frei || verloren || !sichtbar) return;
    if (messen) ansichtMessen();
    if (!d[2] || !d[3]) return;
    const jetzt = performance.now();
    uebergangBis = 0;
    // Kontur aus dem Thema (nur beim ersten Bild und nach einem Wechsel des Themas gelesen)
    if (!konturStand) {
      konturStand = getComputedStyle(q.bub).getPropertyValue('--bub-kontur').trim() || 'rgba(34, 38, 48, .72)';
      kontur = rgbaAus(konturStand); geaendert = true;
    }

    // Felder: der gezeichnete Ausschnitt plus Rand für die Weichzeichnung
    const fx = d[0] - FELD_RAND; const fy = d[1] - FELD_RAND;
    const fw0 = d[2] + 2 * FELD_RAND; const fhh0 = d[3] + 2 * FELD_RAND;
    const fh = Math.max(FELD_H, fw0 / maxTextur, fhh0 / maxTextur);
    const ch = Math.max(FARB_H, fh);
    const tw = Math.max(1, Math.ceil(fw0 / fh)); const th = Math.max(1, Math.ceil(fhh0 / fh));
    const cw = Math.max(1, Math.ceil(fw0 / ch)); const chh = Math.max(1, Math.ceil(fhh0 / ch));
    const fw = tw * fh; const fhh = th * fh;
    const region = [-REGION * innen[0], -REGION * innen[1], (1 + REGION) * innen[0], (1 + REGION) * innen[1]];

    // Scheiben sammeln (DOM-Reihenfolge = Stapel wie im Filter)
    const trepp = q.bub.classList.contains('treppchen');
    const aufbauRuhig = teilRuhig();
    const kinder = q.formen.children;
    if (daten.length < kinder.length * 6 * PRO) daten = new Float32Array(kinder.length * 6 * PRO + 6 * PRO * 8);
    let n = 0;
    const uebergang = bilder > 0;
    for (let i = 0; i < kinder.length; i++) {
      const el = kinder[i] as HTMLElement;
      const l = q.lage.get(el);
      if (!l || l.b < 0.5 || l.h < 0.5) continue;
      const hals = el.classList.contains('bub-hals');
      if (trepp && !hals && !el.dataset.idee) continue;   // Treppchen: Kern und Kuppe treten zurück (opacity 0 im Filter)
      const kuppe = el.classList.contains('kuppe');
      const [a, b, c, dd, st] = matrix(l.vf);
      const hx = l.b / 2; const hy = l.h / 2;
      const cx = l.x + hx; const cy = l.y + hy;
      // Hülle der verformten Scheibe (plus ein Texel für die Kantenglättung)
      const ex = Math.abs(a) * hx + Math.abs(b) * hy + ch; const ey = Math.abs(c) * hx + Math.abs(dd) * hy + ch;
      if (cx + ex < fx || cx - ex > fx + fw || cy + ey < fy || cy - ey > fy + fhh) continue;
      let farbe = farbeVon(el, jetzt, uebergang && !hals);   // der Hals hat keinen Farbübergang (nur .bub-form)
      // M605: Aufbau in Schritten — eine versteckte Idee (bzw. Gruppe) malt nichts, eine erscheinende mit ihrem Anteil
      if (!aufbauRuhig && !hals) {
        const t = el.dataset.teil; const tg = el.dataset.teilGruppe;
        const a = (t ? teilAnteil(`${karte()}#${t}`, jetzt) : 1) * (tg ? teilAnteil(`${karte()}#gruppe:${tg}`, jetzt) : 1);
        if (a <= 0) continue;
        if (a < 1) { farbe = [farbe[0], farbe[1], farbe[2], farbe[3] * a]; uebergangBis = Math.max(uebergangBis, jetzt + 1); }
      }
      if (farbe[3] <= 0) continue;
      // Ecken im Lokalen (um einen Texel erweitert, durch die Streckung geteilt), dann über die Matrix auf die Bühne
      const mx = hx + ch * 1.5; const my = hy + ch * 1.5;
      for (let e = 0; e < 6; e++) {
        // zwei Dreiecke: (−,−) (+,−) (−,+) · (−,+) (+,−) (+,+)
        const lx = e === 1 || e === 4 || e === 5 ? mx : -mx; const ly = e >= 2 && e !== 4 ? my : -my;
        const o = n * PRO; n += 1;
        daten[o] = cx + a * lx + b * ly; daten[o + 1] = cy + c * lx + dd * ly;
        daten[o + 2] = lx; daten[o + 3] = ly; daten[o + 4] = hx; daten[o + 5] = hy;
        daten[o + 6] = kuppe ? 1 : 0; daten[o + 7] = st;
        daten[o + 8] = farbe[0]; daten[o + 9] = farbe[1]; daten[o + 10] = farbe[2]; daten[o + 11] = farbe[3];
      }
    }
    // nur neu zeichnen, wenn sich etwas geändert hat
    const len = n * PRO;
    let gleich = !geaendert && n === letzteN;
    if (gleich) for (let i = 0; i < len; i++) if (daten[i] !== letzte[i]) { gleich = false; break; }
    if (uebergangBis > jetzt || (!aufbauRuhig && teilLaeuft(jetzt))) planeNachlauf();
    if (gleich) return;
    if (letzte.length < len) letzte = new Float32Array(daten.length);
    letzte.set(daten.subarray(0, len)); letzteN = n; geaendert = false;
    bilder += 1;
    feldStand = [fx, fy, fw, fhh, fh, ch];

    // Ziele (Texturen) passend
    if (!ziele || ziele.maske.w !== tw || ziele.maske.h !== th || ziele.maskeF.w !== cw || ziele.maskeF.h !== chh) {
      zieleLoeschen();
      ziele = { maske: zielNeu(tw, th), quer: zielNeu(tw, th), form: zielNeu(tw, th), maskeF: zielNeu(cw, chh), querF: zielNeu(cw, chh), farbe: zielNeu(cw, chh) };
    }
    if (fh !== blurH[0] || ch !== blurH[1]) { blurH = [fh, ch]; blur7 = gauss(SIGMA_FORM / fh); blur10 = gauss(SIGMA_FARBE / ch); }
    g.disable(g.DEPTH_TEST);

    // 1. Scheiben in beide Felder (nur in der Filterregion)
    const B = PRO * 4;
    g.bindBuffer(g.ARRAY_BUFFER, puffer);
    g.bufferData(g.ARRAY_BUFFER, daten.subarray(0, len), g.DYNAMIC_DRAW);
    const malen = (z: Ziel, h: number) => {
      g.bindFramebuffer(g.FRAMEBUFFER, z.fb);
      g.viewport(0, 0, z.w, z.h);
      g.disable(g.SCISSOR_TEST);
      g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
      const rx0 = Math.max(0, Math.floor((region[0] - fx) / h)); const ry0 = Math.max(0, Math.floor((region[1] - fy) / h));
      const rx1 = Math.min(z.w, Math.ceil((region[2] - fx) / h)); const ry1 = Math.min(z.h, Math.ceil((region[3] - fy) / h));
      if (!n || rx1 <= rx0 || ry1 <= ry0) return;
      g.enable(g.SCISSOR_TEST); g.scissor(rx0, ry0, rx1 - rx0, ry1 - ry0);
      g.uniform4f(uForm.uFeld, fx, fy, z.w * h, z.h * h);
      g.uniform1f(uForm.uTexel, h);
      g.drawArrays(g.TRIANGLES, 0, n);
      g.disable(g.SCISSOR_TEST);
    };
    g.useProgram(pForm);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, B, 0);
    g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 2, g.FLOAT, false, B, 8);
    g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 2, g.FLOAT, false, B, 16);
    g.enableVertexAttribArray(3); g.vertexAttribPointer(3, 2, g.FLOAT, false, B, 24);
    g.enableVertexAttribArray(4); g.vertexAttribPointer(4, 4, g.FLOAT, false, B, 32);
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    malen(ziele.maske, fh);
    malen(ziele.maskeF, ch);
    g.disable(g.BLEND);
    for (let i = 1; i < 5; i++) g.disableVertexAttribArray(i);

    // 2. Weichzeichnen (quer, dann längs) – für die Form σ 7, für die Farbe σ 10
    g.useProgram(pBlur);
    g.bindBuffer(g.ARRAY_BUFFER, flaeche);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.uniform1i(uBlur.uQuelle, 0);
    g.activeTexture(g.TEXTURE0);
    const blur = (von: Ziel, nach: Ziel, k: Kern, quer: boolean) => {
      g.bindFramebuffer(g.FRAMEBUFFER, nach.fb);
      g.viewport(0, 0, nach.w, nach.h);
      g.bindTexture(g.TEXTURE_2D, von.tex);
      g.uniform2f(uBlur.uSchritt, quer ? 1 / von.w : 0, quer ? 0 : 1 / von.h);
      g.uniform1fv(uBlur.uO, k.o); g.uniform1fv(uBlur.uW, k.w); g.uniform1f(uBlur.uN, k.n);
      g.drawArrays(g.TRIANGLES, 0, 6);
    };
    blur(ziele.maske, ziele.quer, blur7, true); blur(ziele.quer, ziele.form, blur7, false);
    blur(ziele.maskeF, ziele.querF, blur10, true); blur(ziele.querF, ziele.farbe, blur10, false);

    // 3. Das Bild in Bildpunkten
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    // der Browser darf die Zeichenfläche kleiner anlegen als verlangt (Speicher) – dann zählt, was er hat
    const dbw = g.drawingBufferWidth; const dbh = g.drawingBufferHeight;
    g.viewport(0, 0, dbw, dbh);
    g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
    g.useProgram(pBild);
    g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, ziele.form.tex);
    g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, ziele.farbe.tex);
    g.uniform1i(uBild.uForm, 0); g.uniform1i(uBild.uFarbe, 1);
    const sx = dbw / d[2]; const sy = dbh / d[3];
    g.uniform4f(uBild.uAus, d[0], d[1], sx, sy);
    g.uniform1f(uBild.uHoehe, dbh);
    g.uniform4f(uBild.uFeld, fx, fy, fw, fhh);
    g.uniform4f(uBild.uFarbFeld, fx, fy, cw * ch, chh * ch);
    g.uniform2f(uBild.uTexel, 1 / tw, 1 / th);
    g.uniform1f(uBild.uH, fh);
    // Kontur: 1,3 Bühnen-Punkte, auf ganze Bildpunkte gerundet, mindestens einer – so breit, wie Chromium sie bei 100 %
    // zeichnet (gemessen bei devicePixelRatio 1 und 3: 1 bzw. 4 Bildpunkte); sie wächst mit dem Zoom
    g.uniform1f(uBild.uWeit, Math.max(1, Math.round(1.3 * sx)) / sx);
    g.uniform4f(uBild.uKontur, kontur[0], kontur[1], kontur[2], kontur[3]);
    g.uniform4f(uBild.uRegion, region[0], region[1], region[2], region[3]);
    g.drawArrays(g.TRIANGLES, 0, 6);
    g.activeTexture(g.TEXTURE0);
  };
  /** M605: Kennung der Karte (für den Aufbau in Schritten, lib/aufbauTeilStand.ts) */
  let karteId: string | null = null;
  const karte = (): string => (karteId ??= q.bub.closest('.react-flow__node')?.getAttribute('data-id') ?? '');
  const planeNachlauf = () => {
    if (nachlauf != null) return;
    nachlauf = requestAnimationFrame(() => { nachlauf = null; zeichnenJetzt(); });
  };
  let messBild: number | null = null;
  const ansicht = () => {
    messen = true;
    if (messBild != null) return;
    messBild = requestAnimationFrame(() => { messBild = null; geaendert = true; zeichnenJetzt(); });
  };

  // ── Ereignisse: Sichtbarkeit, Größe, Kontext ──
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((e) => {
      const vorher = sichtbar;
      sichtbar = e.some((x) => x.isIntersecting);
      if (sichtbar) { messen = true; if (!vorher) geaendert = true; ansicht(); }
    }, { rootMargin: '160px', threshold: [0, 0.25, 0.5, 0.75, 1] })
    : null;
  io?.observe(q.buehne);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => ansicht()) : null;
  ro?.observe(q.buehne);
  // Zoom ruht (Board meldet es, M392), Fenster: neu messen. Verschieben zählt nur, wenn nur ein Teil gezeichnet ist
  // (tief hineingezoomt) – sonst wandert die Leinwand mit der Fläche und bleibt gültig.
  const teil = () => d[0] > 0.01 || d[1] > 0.01 || Math.abs(d[2] - innen[0]) > 0.01 || Math.abs(d[3] - innen[1]) > 0.01 || s < sollS;
  const beiVerschieben = () => { if (teil()) ansicht(); };
  const abmelden = ansichtAbo(beiVerschieben);
  // M605: Teile versteckt oder erscheinend (Aufbau-Schritte) — neu malen
  const aufbauAb = teilAbo(() => { geaendert = true; planeNachlauf(); });
  window.addEventListener(BOARD_ZOOM, ansicht);
  window.addEventListener('resize', ansicht);
  const beiVerlust = (e: Event) => { e.preventDefault(); verloren = true; ziele = null; q.modus(false); };
  const beiRueckkehr = () => {
    verloren = false;
    if (!aufbauen()) return;
    farbCache = new Map(); halsCache.clear(); konturStand = ''; geaendert = true; messen = true; letzteN = -1;
    q.modus(true);
    ansicht();
  };
  canvas.addEventListener('webglcontextlost', beiVerlust);
  canvas.addEventListener('webglcontextrestored', beiRueckkehr);

  return {
    zeichnen: () => { try { zeichnenJetzt(); } catch { /* ein Fehler im Bild: der Filter bleibt als Rückfall */ if (!verloren) { verloren = true; q.modus(false); } } },
    ansicht,
    thema: () => { farbCache = new Map(); halsCache.clear(); konturStand = ''; geaendert = true; ansicht(); },
    freigeben: () => {
      if (frei) return;
      frei = true; kontexte -= 1;
      io?.disconnect(); ro?.disconnect(); abmelden(); aufbauAb();
      window.removeEventListener(BOARD_ZOOM, ansicht);
      window.removeEventListener('resize', ansicht);
      if (nachlauf != null) cancelAnimationFrame(nachlauf);
      if (messBild != null) cancelAnimationFrame(messBild);
      canvas.removeEventListener('webglcontextlost', beiVerlust);
      canvas.removeEventListener('webglcontextrestored', beiRueckkehr);
      zieleLoeschen();
      // den Kontext sofort zurückgeben (sonst hält der Browser ihn bis zur Speicherbereinigung)
      g.getExtension('WEBGL_lose_context')?.loseContext();
    },
    stand: () => ({ bilder, s, d: [...d], feld: [...feldStand], sichtbar, verloren }),
  };
}

function mischen(a: [number, number, number, number], b: [number, number, number, number], t: number): [number, number, number, number] {
  // wie CSS: vormultipliziert mischen
  const aa = a[3] + (b[3] - a[3]) * t;
  if (aa <= 0) return [0, 0, 0, 0];
  const m = (i: number) => (a[i] * a[3] + (b[i] * b[3] - a[i] * a[3]) * t) / aa;
  return [m(0), m(1), m(2), aa];
}
const sameRgba = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-4);
