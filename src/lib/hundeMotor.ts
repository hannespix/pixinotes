/**
 * M570: Mops und Boxer — Zeichnung und Verhalten.
 *
 * Herkunft: aus der Rückläufer-Liste, Mops und Boxer, Dezember 2026 (`pets.js`, Abschnitt „7 Mops und Boxer“). Von
 * Claude im Auftrag des Eigentümers geschrieben, prozedural gezeichnet, ohne fremde Bilder oder Bibliotheken; Übernahme
 * ausdrücklich erwünscht. Zeichnung, Aktionen und Takt (10 Bilder je Sekunde) sind unverändert übernommen, nur:
 *  - als TypeScript-Modul ohne DOM: gezeichnet wird in Farbindizes (`out`), die Karte macht daraus Pixel;
 *  - die Sprechblase ist ein Rückruf (`sagen`), kein Element;
 *  - oben liegen `OBEN` Zeilen Luft: Herzen, Fragezeichen und das Schnarch-Z stiegen im Original über den Rand des
 *    Hundes hinaus (dort lag der ganze Raum dahinter), auf einer Karte würden sie sonst abgeschnitten;
 *  - die Farben, die auf dem Board-Grund stehen (Schatten, Herz, Z/Fragezeichen, Sabber), kommen von außen (Tokens),
 *    damit sie hell wie dunkel lesbar bleiben. Fell, Maske, Augen und Kontur bleiben wie im Original.
 *
 * M587: Kreist der Zeiger um den Hund, wird ihm schwindelig (`schwindelig`, neu im Stil der Hunde), kreist er weiter,
 * kotzt er einen Regenbogen (`kotzen`). Die Regenbogen-Fontäne stammt aus der Eskalations-Edition derselben
 * Rückläufer-Liste (`wild.js`, Aktion `regenbogen` und `hooks.front`/`hooks.back`, Sitzung „Zentraler
 * Email-Verwaltungs-Workflow", geschrieben am 10.12.2026 um 17:45 UTC, Stand nach den Patches bis 18:09 UTC): Ablauf
 * und Takt (8 Bilder Würgen, Fontäne bis Bild 36, Erholung bis 48), Strahl (6 Farben, 5 Pixel je Bild länger, wellt
 * sich mit sin((y + t) · 0,6), drei weiße Spritzer) und Pfütze (zwei Zeilen in Farbbändern, wächst um 2 Pixel je
 * zweitem Bild bis 36/44 breit, weißer Glanz) unverändert. Anders: Strahl und Pfütze tragen eine dunkle Kontur (auf
 * hellem Board-Grund wäre das Gelb sonst kaum zu sehen), die Pfütze trocknet nach 15 s statt 45 s, die Sprüche sind
 * die Büro-Fassung, und das Gesicht wird vorher grünlich.
 * M589: Bauchkraulen. Wischt der Zeiger schnell über den Bauch (`gekitzelt`, Erkennung wie bei Pixi), kichert der
 * Hund: Lachaugen, Zunge raus, das Hinterbein zuckt (Kratzreflex), die Rute wedelt. Kitzelt man weiter, wirft er sich
 * auf den Rücken (`ruecken`: Bauch nach oben, Kopf kopfüber mit hängenden Ohren, alle vier Pfoten strampeln in der
 * Luft, er rollt wohlig hin und her), bleibt nach dem Aufhören kurz liegen, rappelt sich auf, schüttelt sich und
 * fragt „Nochmal?". Zu lange am Stück: Lachanfall mit Niesen (Mops) bzw. Schluckauf (Boxer), danach Pause
 * (`kitzelSperreMs`). Im Original gab es das nicht — neu im Stil der Hunde: dieselbe Palette, dieselbe Kontur, der
 * Kopf ist derselbe, nur kopfüber gesetzt.
 * Bewusst ohne eigene Zeitgeber: Die Karte ruft `schritt()` im gemeinsamen Takt (lib/hundeTakt.ts).
 */

export type Rasse = 'mops' | 'boxer';

// Farbtafel: 0 durchsichtig, 1 Kontur, 2 Fell, 3 Fell hell, 4 Fell dunkel, 5 Maske, 6 schwarz, 7 weiß,
//            8 rosa, 9 rosa dunkel, 10 Schatten, 11 Herz, 12 blau, 13 hellblau, 14 Augenbraun, 15 Maske hell
const O = 1, F = 2, FL = 3, FD = 4, M = 5, K = 6, W = 7, P = 8, PD = 9, SH = 10, HT = 11, BL = 12, BLL = 13, EB = 14, ML = 15;
// M587: Regenbogen (feste Farben wie im Original: rot, orange, gelb, grün, blau, lila — rot und blau eigene Indizes,
//       weil 11/12 je Erscheinungsbild wechseln) und das grünliche Fell, wenn ihm schlecht wird
const RR = 16, RO = 17, RY = 18, RG = 19, RB = 20, RP = 21, GF = 22, GFL = 23, GFD = 24;
const REGENBOGEN = [RR, RO, RY, RG, RB, RP];
/** Kopf-Pixel, die grünlich werden: Fell, helles Fell, dunkles Fell */
const GRUEN = (() => { const m = new Uint8Array(32); for (let i = 0; i < 32; i++) m[i] = i; m[F] = GF; m[FL] = GFL; m[FD] = GFD; return m; })();
/** Indizes der Farben, die auf dem Board-Grund stehen und darum je Erscheinungsbild wechseln */
export const FARBE_SCHATTEN = SH, FARBE_HERZ = HT, FARBE_EFFEKT = BL, FARBE_SABBER = BLL;

/** Luft über dem Hund für Herzen, Fragezeichen und Schnarch-Z (siehe Kopf) */
export const OBEN = 10;

const rgbaWert = (c: string): number => {
  const n = c.slice(1), v = (i: number) => parseInt(n.substr(i, 2), 16);
  return (((n.length > 6 ? v(6) : 255) << 24) | (v(4) << 16) | (v(2) << 8) | v(0)) >>> 0;
};
/** M587: eine Farbe ein Stück zum Übelkeits-Grün hin mischen */
const gruenlich = (c: string, anteil = .45): string => {
  const v = (s: string, i: number) => parseInt(s.slice(1 + i, 3 + i), 16), g = '#9bd84f';
  return '#' + [0, 2, 4].map((i) => Math.round(v(c, i) * (1 - anteil) + v(g, i) * anteil).toString(16).padStart(2, '0')).join('');
};
const palette = (fell: string, hell: string, dunkel: string, maske: string, hellmaske: string): number[] =>
  ['#00000000', '#2a1c1a', fell, hell, dunkel, maske, '#1a1211', '#ffffff',
    '#f48ba3', '#cf5876', '#1c1c3048', '#ee4266', '#8fd0f7', '#e4f5ff', '#9a5a24', hellmaske,
    '#ee4266', '#ff9a3c', '#ffe14d', '#9bd84f', '#8fd0f7', '#a56bf0', gruenlich(fell), gruenlich(hell), gruenlich(dunkel)].map(rgbaWert);
/** RGBA (0…255 je Kanal) in den Wert für Uint32 über ImageData (little endian: ABGR) */
export const rgbaAlsWert = (r: number, g: number, b: number, a: number): number => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

class Layer {
  readonly d: Uint8Array;
  constructor(readonly w: number, readonly h: number) { this.d = new Uint8Array(w * h); }
  clear(): this { this.d.fill(0); return this; }
  get(x: number, y: number): number { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.d[y * this.w + x] : 0; }
  px(x: number, y: number, c: number): void { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = c; }
  rect(x: number, y: number, w: number, h: number, c: number): void { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); }
  dots(cx: number, cy: number, c: number, list: Array<[number, number]>): void { for (const [x, y] of list) this.px(cx + x, cy + y, c); }
  /** gefüllte Ellipse; only: nur diese Farbe übermalen */
  ell(cx: number, cy: number, rx: number, ry: number, c: number, only?: number): void {
    for (let y = Math.ceil(cy - ry); y <= Math.floor(cy + ry); y++) {
      const t = (y - cy) / ry, hw = rx * Math.sqrt(Math.max(0, 1 - t * t));
      for (let x = Math.ceil(cx - hw); x <= Math.floor(cx + hw); x++)
        if (only == null || this.get(x, y) === only) this.px(x, y, c);
    }
  }
  outline(c: number): void {
    const { w, h, d } = this, add: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i] && ((x && d[i - 1]) || (x < w - 1 && d[i + 1]) || (y && d[i - w]) || (y < h - 1 && d[i + w]))) add.push(i);
    }
    for (const i of add) d[i] = c;
  }
  /** Kopieren mit Versatz; k neigt die Ebene um den Punkt (px, py) – zwei Scherungen, dadurch ohne Löcher */
  blit(dst: Layer, dx: number, dy: number, k = 0, px = 0, py = 0, karte?: Uint8Array): void {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let c = this.d[y * this.w + x];
      if (!c) continue;
      if (karte) c = karte[c];   // M587: umfärben (grünlich)
      const nx = x + Math.round((y - py) * k), ny = y - Math.round((nx - px) * k);
      dst.px(nx + dx, ny + dy, c);
    }
  }
  /** M589: kopfüber kopieren — Zeile y landet auf `achse − y`, danach wie `blit` versetzt und geneigt (auf dem Rücken) */
  blitKopfueber(dst: Layer, dx: number, dy: number, achse: number, k = 0, px = 0, py = 0, karte?: Uint8Array): void {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      let c = this.d[y * this.w + x];
      if (!c) continue;
      if (karte) c = karte[c];
      const y2 = achse - y, nx = x + Math.round((y2 - py) * k), ny = y2 - Math.round((nx - px) * k);
      dst.px(nx + dx, ny + dy, c);
    }
  }
  glyph(g: readonly string[], x: number, y: number, c: number): void { g.forEach((row, j) => { for (let i = 0; i < row.length; i++) if (row[i] === '#') this.px(x + i, y + j, c); }); }
}

const GLYPH: Record<string, readonly string[]> = {
  herz: ['.#.#.', '#####', '#####', '.###.', '..#..'],
  z: ['####', '..#.', '.#..', '####'],
  zk: ['###', '.#.', '###'],
  ruf: ['##', '##', '##', '..', '##'],
  frage: ['.##.', '#..#', '..#.', '....', '..#.'],
  tropfen: ['#'],
  wolke: ['.##..', '#####', '.###.'],
  stern: ['.#.', '###', '.#.'],
};

/** Zufall von außen austauschbar (Prüfreihe) — Standard Math.random */
let zufall: () => number = Math.random;
export const zufallSetzen = (f: () => number): void => { zufall = f; };
const rnd = (a: number, b: number) => a + Math.floor(zufall() * (b - a + 1));
const pick = <T,>(a: readonly T[]): T => a[Math.floor(zufall() * a.length)];
const coin = () => (zufall() < .5 ? -1 : 1);
const ramp = (f: number, len: number, n = 3) => Math.max(0, Math.min(1, f / n, (len - f) / n));   // weich rein und raus

interface Punkt { x: number; y: number }
/** Haltung eines Bildes — wird in jedem Bild neu gesetzt (`pose`), Aktionen verändern sie */
interface Haltung {
  hx: number; hy: number; tilt: number; hop: number; tail: number; bx: number; hip: number; earL: number; earR: number;
  tongue: number; side: number; mouth: number; lick: number; nose: number; happy: boolean; lidL: number; lidR: number;
  brow: number; jl: number; jr: number; jx: number; flap: number; pop: number; ps: number; beg: number; box: number;
  snot: number; breath: number; pl: Punkt; pr: Punkt;
  /** M589: Kratzreflex im Stehen — wie weit das Hinterbein (`kickSeite`) hochzuckt */
  kick: number; kickSeite: number;
  /** M589: auf dem Rücken (1), Rollen (Pixel seitwärts), Strampel-Bild der Pfoten (−1: Pfoten ruhen) */
  ruecken: number; roll: number; pfote: number;
}
interface Anker { hy: number; pivot: number; nose: Punkt; rear: Punkt; drool?: Punkt[] }
interface Funke { g: string; c: number; x: number; y: number; vx: number; vy: number; life: number; grav: number }
type Aktion = (f: number) => boolean;

/** M574: ein Schritt im Duett — Aktion, Richtung, Sprechblase, Bilder Pause davor */
export interface Schritt { name: string; richtung?: number; wort?: string; nach?: number }
export interface StartOpt { richtung?: number; wort?: string }

/** M589: `kopf` — Achse, um die der Kopf auf dem Rücken gespiegelt wird (die Ohren liegen dann am Boden) */
interface Def { w: number; h: number; cx: number; g: number; draw: (d: Hund) => Anker; pal: number[]; sh: number; kopf: number }

export interface Hund {
  kind: Rasse; def: Def;
  body: Layer; head: Layer; front: Layer;
  /** fertiges Bild in Farbindizes, Höhe def.h + OBEN */
  out: Layer;
  s: Haltung; parts: Funke[]; act: Aktion | null; actName: string | null; f: number; t: number; wait: number;
  blinkIn: number; blink: number; wink: number;
  look: Punkt | null; eyeMode: string | null; eyeF: number; gaze: Punkt; gazeIn: number;
  faden: Array<{ len: number; wait: number; max: number }>; seite: number;
  drops: Array<{ x: number; y: number; v: number; done?: boolean }>; pfuetzen: Array<{ x: number; w: number; life: number }>;
  anchor: Anker; asleep: boolean; idleNap: boolean;
  /** „Bewegung reduzieren": keine Aktionen, kein Atmen, kein Sabber — nur Blinzeln und Blick */
  ruhig: boolean;
  /** M574: Richtung der gerade gestarteten Aktion (−1 links, 1 rechts; 0: Zufall) — im Duett zum Partner hin */
  richtung: number;
  /** M574: eigener Text der Sprechblase für die gerade gestartete Aktion („Pause?" statt „Leckerli?") */
  wort: string | null;
  /** M574: Duett — was dieser Hund der Reihe nach tut, sobald er frei ist (`folgeIn` Bilder Abstand) */
  folge: Schritt[]; folgeIn: number;
  /** M574: Duett — solange schaut er zum Partner (`partnerBilder` Bilder lang), nicht zum Zeiger */
  partner: Punkt | null; partnerBilder: number;
  /** Sprechblase zeigen */
  sagen: (text: string) => void;
  /** M587: Der Hund meldet etwas, das andere sehen könnten (`kotzt`: der Partner daneben reagiert; M589 `gekitzelt`:
   *  er liegt auf dem Rücken und wird gekrault — der Partner will auch) */
  melden?: (was: 'kotzt' | 'gekitzelt') => void;
  /** M587: in diesem Bild — Sterne um den Kopf, grünliches Gesicht, Länge der Regenbogen-Fontäne (0: keine) */
  sterne: boolean; uebel: boolean; regen: number;
  /** M587: die Regenbogen-Pfütze (trocknet von selbst) */
  regenPfuetze: { x: number; w: number; life: number } | null;
  /** M587: bis wann ein weiteres Kreisen zum Kotzen führt, ab wann es wieder geht (Zeit in ms, von außen) */
  schwindelFenster: number; kotzSperre: number;
  /**
   * M589: Kitzeln — seit wann am Stück (ms, 0: gerade nicht), zuletzt gespürt (ms), Stufe (0 nichts, 1 kichern,
   * 2 auf dem Rücken, 3 Lachanfall), Pause bis (ms), wie viele Bilder das Kitzeln noch „nachklingt" (jede erkannte
   * Geste setzt sie neu), zuletzt „Pause!" gesagt (ms), welches Hinterbein zuckt.
   */
  kitzelSeit: number; kitzelZuletzt: number; kitzelStufe: number; kitzelSperre: number; kitzelFrische: number; kitzelPauseGesagt: number; kitzelSeite: number;
}

/* ----- Auge: weißer Kreis, Pupille (auf das Weiß begrenzt), Lid -----
   o: lid 0..1, happy, lidCol, lineCol, iris, ps (Pupillengröße), flip (rechtes Auge), haw (hängendes Unterlid) */
interface AugeOpt { lid?: number; happy?: boolean; lidCol: number; lineCol?: number; iris?: number; ps?: number; flip?: boolean; haw?: boolean }
function eye(H: Layer, x: number, y: number, r: number, p: Punkt, o: AugeOpt): void {
  H.ell(x, y, r, r, W);
  const n = Math.floor(r), ps = o.ps || 3, a = o.flip ? 1 - Math.ceil(ps / 2) : -Math.floor(ps / 2), iris = o.iris;
  if (iris) H.ell(x + p.x * 1.5, y + p.y * 1.5, r + .2, r + .2, iris, W);    // Hundeauge: Weiß blitzt nur beim Seitenblick hervor
  for (let j = 0; j < ps; j++) for (let i = 0; i < ps; i++) {
    if (ps >= 4 && (i === 0 || i === ps - 1) && (j === 0 || j === ps - 1)) continue;             // runde Pupille
    const X = x + p.x + a + i, Y = y + p.y + a + j, c = H.get(X, Y);
    if (c === W || c === iris) H.px(X, Y, K);
  }
  const gl = ps >= 4 ? 1 : 0, gx = x + p.x + a + gl, gy = y + p.y + a + gl;                      // Glanzlicht
  if (H.get(gx, gy) === K) H.px(gx, gy, W);
  if (ps >= 5) { if (H.get(gx + 1, gy) === K) H.px(gx + 1, gy, W); if (H.get(gx, gy + 1) === K) H.px(gx, gy + 1, W); if (H.get(gx + 2, gy + 2) === K) H.px(gx + 2, gy + 2, W); }
  if (o.haw) for (let i = -1; i <= 1; i++) if (H.get(x + i, y + n) === W) H.px(x + i, y + n, P);
  const rows = o.happy ? 2 * n + 1 : Math.round((o.lid || 0) * (2 * n + 1)), line = o.lineCol || K;
  for (let j = 0; j < rows; j++) for (let i = -n - 1; i <= n + 1; i++) {
    const c = H.get(x + i, y - n + j);
    if (c === W || c === K || c === iris || c === P) H.px(x + i, y - n + j, o.lidCol);
  }
  if (o.happy) { for (let i = -n + 1; i <= n - 1; i++) H.px(x + i, y - (Math.abs(i) < n - 1 ? 1 : 0), line); }
  else if ((o.lid ?? 0) >= 1) for (let i = -n + 1; i <= n - 1; i++) H.px(x + i, y + 1, line);
}

/* ================= M589: auf dem Rücken ================= */
/** Strampeln: wie weit Bein `i` (0, 1 hinten, 2, 3 vorn) gerade in die Luft tritt (0…amp); ruhen die Pfoten, 0 */
const strampel = (p: number, i: number, amp: number): number => (p < 0 ? 0 : Math.round((Math.sin(p * 1.7 + i * 1.9) + 1) / 2 * amp));
/** Ein Bein als dicker Strich von (x0, y0) nach (x1, y1) — Kreise der Dicke `r` entlang der Linie */
function bein(L: Layer, x0: number, y0: number, x1: number, y1: number, r: number, c: number): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) L.ell(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r, r, c);
}
/**
 * Mops auf dem Rücken, von der Kopfseite gesehen: Bauch nach oben, die kurzen Beine stehen schräg in die Luft und
 * strampeln, oben der Ringelschwanz, darunter (in `render`) der Kopf kopfüber. Die Zunge hängt dann nach unten über
 * die Backe — sie wird hier in Bildlage gezeichnet (vorn), im Kopf selbst nicht.
 */
function ruckenPug(d: Hund, B: Layer, T: Layer, cx: number, g: number): void {
  const s = d.s, p = s.pfote;
  // Ringelschwanz oben zwischen den Hinterbeinen
  // (alles bleibt unter Zeile g − 45: darüber steht die Sprechblase)
  B.ell(cx + s.tail, g - 39, 2.6, 2.6, FD); B.ell(cx + s.tail - .4, g - 38.6, 1.4, 1.4, F);
  for (const sx of [-1, 1]) {
    // Hinterbeine: schräg nach oben außen
    const a = strampel(p, sx < 0 ? 0 : 1, 2), hx = cx + sx * (10 + a), hy = g - 40 - a;
    bein(B, cx + sx * 5, g - 33, hx, hy, 2.2, F);
    B.ell(hx + sx * .5, hy - 1, 3.2, 2.4, FL); B.px(hx - 1, hy - 2, FD); B.px(hx + 1, hy - 2, FD);
    // Vorderbeine: seitlich hinaus und hoch
    const b = strampel(p, sx < 0 ? 2 : 3, 3), vx = cx + sx * (17 + (b >> 1)), vy = g - 32 - b;
    bein(B, cx + sx * 8, g - 25, vx, vy, 2.2, F);
    B.ell(vx + sx, vy - 1, 3, 2.4, FL); B.px(vx + sx, vy - 2, FD);
  }
  // Rumpf mit hellem Bauch, Speckfalten und Bauchnabel
  B.ell(cx, g - 29, 11.5, 8.5, F);
  B.ell(cx, g - 29, 7, 6.5, FL);
  B.px(cx, g - 27, FD);
  for (const sx of [-1, 1]) B.dots(cx, g, FD, [[sx * 9, -33], [sx * 10, -31], [sx * 10, -26], [sx * 9, -24]]);
  // Zunge hängt aus dem Maul seitlich nach unten (das Maul liegt kopfüber bei Zeile kopf − (hy + 6))
  if (s.tongue) {
    const x = cx + (s.side || 1) * 3, y = d.def.kopf - (g - 28 + 6);
    T.rect(x - 1, y, 3, s.tongue, P); for (let j = 0; j < s.tongue - 1; j++) T.px(x, y + j, PD);
  }
  s.tongue = 0; s.side = 0;
}
/**
 * Boxer auf dem Rücken: Brustkorb mit weißem Latz, die langen Beine angewinkelt schräg in der Luft (Vorderpfoten
 * hängen locker abgeknickt), weiße Socken — er strampelt wilder als der Mops.
 */
function ruckenBoxer(d: Hund, B: Layer, T: Layer, cx: number, g: number): void {
  const s = d.s, p = s.pfote;
  // Stummelschwanz oben (alles bleibt unter Zeile g − 75: darüber steht die Sprechblase)
  B.rect(cx - 1 + s.tail, g - 59, 3, 4, F);
  for (const sx of [-1, 1]) {
    // Hinterbeine: Oberschenkel schräg hinaus, Unterschenkel hoch, weiße Zehen
    const a = strampel(p, sx < 0 ? 0 : 1, 3), kx = cx + sx * 15, ky = g - 53, fx = cx + sx * (12 + a), fy = g - 66 - a;
    bein(B, cx + sx * 7, g - 46, kx, ky, 3.2, F);
    bein(B, kx, ky, fx, fy, 2.4, F);
    B.ell(fx, fy - 1, 3.4, 2.6, W); B.px(fx - 1, fy - 2, FD); B.px(fx + 1, fy - 2, FD);
    // Vorderbeine: hoch und außen, die Pfoten knicken locker ab (weiße Socken)
    const b = strampel(p, sx < 0 ? 2 : 3, 4), ex = cx + sx * 21, ey = g - 46 - b, px2 = cx + sx * (24 + (b >> 1)), py2 = g - 50 - b;
    bein(B, cx + sx * 11, g - 36, ex, ey, 2.6, F);
    bein(B, ex, ey, px2, py2, 2.4, W);
    B.ell(px2 + sx, py2, 3, 2.4, W); B.px(px2 + sx, py2 - 1, FD);
  }
  // Bauch und Brustkorb, weißer Latz bis zum Bauch
  B.ell(cx, g - 47, 11, 8.5, F);
  B.ell(cx, g - 35, 15, 9.5, F);
  B.ell(cx, g - 35, 7, 7, W); B.ell(cx, g - 46, 3.4, 6.5, W);
  for (const sx of [-1, 1]) B.dots(cx, g, FD, [[sx * 9, -51], [sx * 10, -48], [sx * 13, -39], [sx * 13, -37]]);
  // Zunge hängt aus dem Maul nach unten über die Lefze
  if (s.tongue) {
    const x = cx + (s.side || 1) * 4, y = d.def.kopf - (g - 56 + 11);
    T.rect(x - 2, y, 4, s.tongue, P); T.rect(x - 1, y + s.tongue, 2, 1, P); for (let j = 0; j < s.tongue - 1; j++) T.px(x, y + j, PD);
  }
  s.tongue = 0; s.side = 0;
}

/* ================= Mops ================= */
function drawPug(d: Hund): Anker {
  const s = d.s, B = d.body.clear(), H = d.head.clear(), T = d.front.clear(), cx = 28, g = 61, br = s.breath;
  if (s.ruecken) ruckenPug(d, B, T, cx, g);
  else {
  // Ringelschwanz, doppelt gekringelt
  const tx = cx + 14 + s.tail;
  B.ell(tx, g - 16, 4.2, 4.2, FD); B.ell(tx - .5, g - 15.5, 2.4, 2.4, F); B.px(tx, g - 16, FD); B.px(tx - 1, g - 16, FD);
  // Hinterteil: ein runder Laib mit Hinterpfoten (M589: beim Kitzeln zuckt eine nach außen hoch — Kratzreflex)
  B.ell(cx + s.bx, g - 8, 14.4, 8.4, F);
  for (const sx of [-1, 1]) { const k = s.kickSeite === sx ? s.kick : 0; B.ell(cx + sx * (12.5 + k), g - 2.4 - k, 4.4, 2.4, FL); }
  // Brust mit hellem Latz und Speckfalten
  B.ell(cx + s.bx, g - 13 - br, 10.6, 9, F);
  B.ell(cx + s.bx, g - 10 - br, 5.2, 6, FL);
  for (const sx of [-1, 1]) B.dots(cx + s.bx, g, FD, [[sx * 9, -13], [sx * 10, -12], [sx * 10, -11], [sx * 12, -8], [sx * 13, -7]]);
  // kurze Vorderbeine – oder beim Betteln angewinkelte Pfötchen
  for (const sx of [-1, 1]) {
    const lx = sx < 0 ? cx - 8 : cx + 4;
    if (s.beg) { T.ell(cx + sx * 6, g - 15 - br, 3.4, 3, FL); T.px(cx + sx * 5, g - 13 - br, FD); T.px(cx + sx * 7, g - 13 - br, FD); continue; }
    B.rect(lx, g - 9, 5, 7, F);
    B.rect(sx < 0 ? lx - 1 : lx + 5, g - 9, 1, 6, FD);
    B.rect(lx - 1, g - 3, 7, 3, FL);
    B.px(lx + 1, g - 1, FD); B.px(lx + 3, g - 1, FD);
  }
  }
  B.outline(O); T.outline(O);

  const hy = g - 28, pop = s.pop;
  H.ell(cx, hy, 15.6, 11.4, F);
  H.ell(cx, hy + 4, 16.3, 7, F);                         // Hängebacken
  // kleine schwarze Knickohren
  for (const sx of [-1, 1]) {
    const e = sx < 0 ? s.earL : s.earR;
    for (let j = 0; j < 8; j++) { const a0 = 9 + Math.round(j * .8), w = j < 2 ? 5 : j < 5 ? 4 : j < 7 ? 3 : 2; for (let i = 0; i < w; i++) H.px(cx + sx * (a0 + i), hy - 12 + j + e, M); }
    H.px(cx + sx * 11, hy - 11 + e, ML); H.px(cx + sx * 12, hy - 10 + e, ML);
  }
  // Stirnfalten, Backenfalten, Schönheitsflecken
  H.dots(cx, hy, FD, [[-3, -9], [-2, -8], [-1, -8], [1, -8], [2, -8], [3, -9], [0, -10], [-1, -6], [0, -6], [1, -6]]);
  for (const sx of [-1, 1]) { H.dots(cx, hy, FD, [[sx * 13, 6], [sx * 12, 7], [sx * 11, 8]]); H.px(cx + sx * 11, hy + 5, K); }
  // Maske: Augenringe, Nasenrücken, Schnauze
  const exL = cx - 10, exR = cx + 10, eyL = hy - 1, eyR = hy - 2, rL = 4.6 + pop, rR = 4.2 + pop;
  H.ell(exL, eyL, rL + 1.3, rL + 1.3, M); H.ell(exR, eyR, rR + 1.3, rR + 1.3, M);
  H.ell(cx, hy + 1, 5, 3.2, M);
  H.ell(cx, hy + 5.2, 8.6, 5.2, M);
  const eo = { happy: s.happy, lidCol: M, lineCol: FL, ps: s.ps };
  eye(H, exL, eyL, rL, s.pl, { ...eo, lid: s.lidL });
  eye(H, exR, eyR, rR, s.pr, { ...eo, lid: s.lidR, flip: true });
  // Nasenfalte, Knopfnase, Schnute
  H.dots(cx, hy - s.nose, ML, [[-3, 1], [-2, 0], [-1, -1], [0, -1], [1, -1], [2, 0], [3, 1]]);
  H.rect(cx - 1, hy + 1 - s.nose, 3, 2, K); H.px(cx - 2, hy + 1 - s.nose, K); H.px(cx + 2, hy + 1 - s.nose, K);
  H.px(cx, hy + 3, K);
  if (s.mouth) {
    H.ell(cx, hy + 6.4, 3 + s.mouth * .4, 1.6 + s.mouth, PD);
    if (s.mouth > 1) H.rect(cx - 1, hy + 5, 3, 1, W);
  } else H.dots(cx, hy, ML, [[-1, 4], [-2, 5], [-3, 5], [-4, 5], [-5, 4], [1, 4], [2, 5], [3, 5], [4, 5], [5, 4]]);
  if (s.lick) { H.rect(cx - 1, hy, 3, 4, P); H.px(cx, hy + 2, PD); }
  else if (s.side) { H.rect(cx + s.side * 2 - 1, hy + 5, 3, 3, P); H.rect(cx + s.side * 3 - 1, hy + 7, 3, 2, P); H.px(cx + s.side * 2, hy + 6, PD); }
  else if (s.tongue) { H.rect(cx - 1, hy + 5, 3, s.tongue, P); H.px(cx, hy + 5, PD); if (s.tongue > 2) H.px(cx, hy + 6, PD); }
  H.outline(O);
  return { hy, pivot: hy + 10, nose: { x: cx + 2, y: hy + 3 }, rear: { x: cx + 16, y: g - 6 } };
}

/* ================= Boxer ================= */
const EO = [11, 13, 14, 15, 16, 17, 18, 18, 18, 18, 17, 17, 16, 15], EI = [7, 8, 9, 10, 11, 12, 13, 13, 14, 14, 14, 14, 15, 15];
function drawBoxer(d: Hund): Anker {
  const s = d.s, B = d.body.clear(), H = d.head.clear(), T = d.front.clear(), cx = 36, g = 93, br = s.breath, hip = s.hip;
  if (s.ruecken) ruckenBoxer(d, B, T, cx, g);
  else {
  // Stummelschwanz – wackelt mit dem ganzen Hintern
  B.rect(cx + 15 + hip + s.tail, g - 20, 4, 3, F); B.px(cx + 19 + hip + s.tail, g - 21, F);
  // Hinterteil, Hinterpfoten mit weißen Zehen (M589: beim Kitzeln zuckt eine nach außen hoch — Kratzreflex)
  B.ell(cx + hip, g - 10, 16.4, 9.4, F);
  for (const sx of [-1, 1]) {
    const k = s.kickSeite === sx ? s.kick : 0;
    B.ell(cx + sx * (15.5 + k), g - 2.6 - k, 5.4, 2.6, F);
    B.rect(sx < 0 ? cx - 20 - k : cx + 16 + k, g - 2 - k, 5, 2, W);
  }
  // schmale Taille, tiefer breiter Brustkorb, weißer Latz
  B.ell(cx + s.bx, g - 20, 10.4, 12, F);
  B.ell(cx + s.bx, g - 32 - br, 13.6, 11, F);
  B.ell(cx + s.bx, g - 33 - br, 6.6, 8.6, W); B.ell(cx + s.bx, g - 21 - br, 3.4, 10, W);
  for (const sx of [-1, 1]) {
    const lx = sx < 0 ? cx - 12 : cx + 7;
    if (s.box) {
      // Boxen: weiße Pfoten als Boxhandschuhe, abwechselnd nach vorn
      const vorn = (s.box === 1) === (sx < 0);
      B.rect(lx, g - 34, 5, 6, F);
      if (!vorn) B.ell(cx + sx * 13, g - 32, 4.4, 3.6, F);
      T.ell(cx + sx * (vorn ? 9 : 15), g - (vorn ? 37 : 31), vorn ? 5 : 3.6, vorn ? 4.6 : 3.4, W);
      T.px(cx + sx * (vorn ? 9 : 15), g - (vorn ? 35 : 30), FL);
      continue;
    }
    // lange Vorderbeine mit weißen Socken
    B.rect(lx, g - 29, 5, 27, F);
    B.rect(sx < 0 ? lx - 1 : lx + 5, g - 27, 1, 16, FD);
    B.rect(sx < 0 ? lx + 5 : lx - 1, g - 18, 1, 14, FD);
    B.rect(lx, g - 8, 5, 6, W);
    B.rect(lx - 1, g - 3, 7, 3, W);
    B.px(lx + 1, g - 1, FD); B.px(lx + 3, g - 1, FD);
  }
  }
  B.outline(O); T.outline(O);

  const hy = g - 56;
  // Schädel: breit und kantig
  H.ell(cx, hy - 2, 13.4, 10.6, F);
  H.rect(cx - 10, hy - 12, 21, 5, F);
  // Ohren: hoch angesetzt, nach vorn geklappt, die Spitzen hängen neben den Backen
  for (const sx of [-1, 1]) {
    const e = sx < 0 ? s.earL : s.earR;
    for (let j = 0; j < 14; j++) for (let i = EI[j]; i <= EO[j] + (j > 4 ? s.flap : 0); i++) H.px(cx + sx * i, hy - 13 + j + e, FD);
    for (let j = 4; j < 10; j++) H.px(cx + sx * (EI[j] + 1), hy - 13 + j + e, O);                 // Knickfalte
  }
  // schwarze Maske um die Augen, weiße Blesse dazwischen
  for (const sx of [-1, 1]) H.ell(cx + sx * 7, hy - 3, 5, 4.6, M);
  H.rect(cx - 1, hy - 12, 3, 13, W); H.ell(cx, hy - 10, 2.7, 3, W);
  // Sorgenfalten: innen hoch, außen tief
  for (const sx of [-1, 1]) H.dots(cx, hy - s.brow, FD, [[sx * 3, -10], [sx * 4, -10], [sx * 5, -9], [sx * 6, -9], [sx * 7, -9], [sx * 8, -8], [sx * 9, -8], [sx * 10, -7], [sx * 4, -12], [sx * 5, -12]]);
  // Augen mit hängendem Unterlid
  const eo = { happy: s.happy, lidCol: M, lineCol: ML, iris: EB, ps: s.ps, haw: true };
  eye(H, cx - 7, hy - 3, 3.3, s.pl, { ...eo, lid: s.lidL });
  eye(H, cx + 7, hy - 3, 3.3, s.pr, { ...eo, lid: s.lidR, flip: true });
  // Schnauzenkasten mit weißer Mitte
  const jl = s.jl, jr = s.jr, jx = s.jx, open = s.mouth, y0 = hy + 11 + open * 2, sp = open ? 1 : 0;
  H.ell(cx, hy + 6, 10.6, 6, M);
  H.ell(cx, hy + 2, 4.6, 3.2, W);
  // Unterkiefer mit Vorbiss, bei offenem Maul darüber der Rachen
  if (open) H.rect(cx - 4, hy + 10, 9, open * 2 + 1, PD);
  H.rect(cx - 4, y0, 9, 5, ML); H.rect(cx - 3, y0 + 5, 7, 1, ML);
  // Lefzen: hängen schwer links und rechts über den Kiefer
  H.ell(cx - 9 + jx - sp, hy + 11 + jl, 6.4, 6.6, M);
  H.ell(cx + 9 + jx + sp, hy + 11 + jr, 6.4, 6.6, M);
  for (const sx of [-1, 1]) {
    const j = sx < 0 ? jl : jr, x0 = cx + jx + sx * sp;
    H.dots(x0, hy + j, K, [[sx * 7, 8], [sx * 10, 9], [sx * 8, 11], [sx * 11, 12]]);                 // Schnurrhaarpunkte
    H.dots(x0, hy + j, ML, [[sx * 14, 13], [sx * 13, 15], [sx * 12, 16], [sx * 11, 17], [sx * 9, 17]]);   // Glanz am Lefzenrand
  }
  // Zähnchen des Vorbisses
  H.px(cx - 2, y0 - 1, W); H.px(cx + 2, y0 - 1, W); H.px(cx - 2, y0, W); H.px(cx + 2, y0, W); H.px(cx, y0, W);
  // große Stupsnase mit Nasenlöchern
  const ny = hy + 1 - s.nose;
  H.rect(cx - 2, ny, 5, 1, K); H.rect(cx - 3, ny + 1, 7, 3, K);
  H.px(cx - 2, ny + 2, ML); H.px(cx + 2, ny + 2, ML); H.px(cx - 1, ny, ML);
  for (let j = 5; j < 10; j++) H.px(cx, hy + j, K);
  // Zunge: leckt über die Schnauze, hängt seitlich heraus oder mittig
  if (s.lick) { const lx = cx - 10 + Math.round(s.lick) * 4; H.rect(lx, hy + 6, 6, 4, P); H.rect(lx + 1, hy + 5, 4, 1, P); H.rect(lx + 2, hy + 7, 2, 2, PD); }
  else if (s.side) {
    const tx = cx + s.side * 3 - 2, n = s.tongue || 6;
    H.rect(tx, y0 - 1, 4, 3, P); H.rect(tx + s.side, y0 + 2, 4, n - 3, P); H.rect(tx + s.side + 1, y0 + n - 1, 2, 1, P);
    for (let j = 1; j < n - 2; j++) H.px(tx + (j > 2 ? s.side : 0) + 1 + (s.side > 0 ? 1 : 0), y0 + j, PD);
  } else if (s.tongue) {
    H.rect(cx - 2, y0 - 1, 5, s.tongue, P); H.rect(cx - 1, y0 - 1 + s.tongue, 3, 1, P);
    for (let j = 0; j < s.tongue - 1; j++) H.px(cx, y0 - 1 + j, PD);
  }
  H.outline(O);
  return { hy, pivot: hy + 14, nose: { x: cx + 3, y: hy + 3 }, rear: { x: cx + 20, y: g - 8 },
    drool: [{ x: cx - 10 + jx - sp, y: hy + 18 + jl }, { x: cx + 10 + jx + sp, y: hy + 18 + jr }] };
}

/* ================= Verhalten ================= */
// Jede Aktion ist eine Funktion (Bildnummer) -> false, sobald sie fertig ist. 10 Bilder pro Sekunde.
const hopCurve = [0, 2, 4, 5, 5, 4, 2, 0];
const isBoxer = (d: Hund) => d.kind === 'boxer';
const ACTS: Record<string, (d: Hund) => Aktion> = {
  neigen: (d) => { const dir = d.richtung || coin(), len = rnd(18, 34); return (f) => { d.s.tilt = dir * (isBoxer(d) ? .1 : .12) * ramp(f, len); return f < len; }; },
  zunge: (d) => { const len = rnd(22, 48), side = coin(); return (f) => { if (ramp(f, len, 2) > .5) { d.s.side = side; d.s.tongue = isBoxer(d) ? 7 : 0; } return f < len; }; },
  hecheln: (d) => { const len = rnd(28, 50); return (f) => { const s = d.s; s.mouth = 1; s.tongue = (isBoxer(d) ? 6 : 3) + (f >> 1 & 1); s.breath = f >> 1 & 1; return f < len; }; },
  wedeln: (d) => { const len = rnd(16, 30); return (f) => { const s = d.s; s.tail = (f & 1) * 2 - 1; s.bx = (f >> 1 & 1) * 2 - 1; s.happy = len > 24; return f < len; }; },
  hopsen: (d) => { const n = rnd(1, 3) * 8; return (f) => { d.s.hop = hopCurve[f % 8]; d.s.happy = true; d.s.earL = d.s.earR = d.s.hop > 2 ? -1 : 0; return f < n; }; },
  lecken: (d) => { const n = rnd(1, 2) * 6; return (f) => { d.s.lick = isBoxer(d) ? [.01, 1, 2, 3, 2, 1][f % 6] : (f % 6 < 3 ? 1 : 0); return f < n; }; },
  schnuppern: (d) => { const len = rnd(16, 28), dir = d.richtung || coin(); return (f) => { const s = d.s; s.nose = f >> 1 & 1; s.hy = 1; s.hx = dir * Math.round(2 * ramp(f, len, 4)); return f < len; }; },
  ohren: (d) => { const side = coin(); return (f) => { const up = f % 6 < 2 ? -1 : 0; if (side < 0) d.s.earL = up; else d.s.earR = up; return f < 12; }; },
  // Schlafen mit Schnarchen: Die Schnarchblase an der Nase wächst mit jedem Atemzug und platzt
  schlafen: (d) => {
    const len = rnd(80, 140); d.asleep = true;
    return (f) => {
      const s = d.s, c = f % 26;
      s.lidL = s.lidR = 1; s.hy = 2; s.breath = c < 13 ? 0 : 1; s.earL = s.earR = 1; s.tongue = 0; s.side = 0;
      s.snot = f > 20 ? [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 3, 2, 1, 0][Math.min(14, c >> 1)] || 0 : 0;
      if (f % 16 === 6) spark(d, f % 32 === 6 ? 'z' : 'zk', BL, 11, -20, .4, -.7, 22);
      if (f === 30) d.sagen(isBoxer(d) ? 'Chrrrr …' : 'Chrr-püh …');
      if (isBoxer(d)) s.jl = s.jr = s.breath;
      // M570: Eingenickt wegen langer Ruhe (idleNap) schläft er durch, bis ihn jemand weckt — nicht nur 8–14 s
      if ((f >= len && !d.idleNap) || !d.asleep) { d.asleep = false; return false; }
      return true;
    };
  },
  wuff: (d) => (f) => {
    const s = d.s, on = f % 8 < 4;
    s.mouth = on ? 1 : 0; s.hy = on ? -2 : 0; s.hop = on && f < 4 ? 1 : 0; s.earL = s.earR = on ? -1 : 0;
    if (f === 0) d.sagen(d.wort ?? (isBoxer(d) ? 'WUFF!' : 'Wuff!'));
    return f < 12;
  },
  freuen: (d) => (f) => {
    const s = d.s;
    s.happy = true; s.hop = hopCurve[f % 8]; s.tail = (f & 1) * 2 - 1; s.hip = isBoxer(d) ? ((f >> 1 & 1) * 4 - 2) : 0; s.tongue = isBoxer(d) ? 5 : 2;
    if (f % 5 === 0) spark(d, 'herz', HT, rnd(-13, 13), -21, 0, -1, 14);
    return f < 24;
  },
  // Aufhorchen: Dem Mops quellen dabei die Augen noch weiter heraus
  achtung: (d) => (f) => {
    const s = d.s;
    s.hy = -2; s.earL = s.earR = -1; s.brow = 1; s.tongue = 0;
    if (!isBoxer(d)) { s.pop = Math.min(1.2, f * .6); s.ps = 3; }
    if (f === 0) spark(d, 'ruf', HT, 15, -22, 0, -.3, 14);
    return f < 14;
  },
  // M574, Duett: Er reckt die Schnauze zum anderen hin und schnuppert, der Schwanz geht (im Stil von „schnuppern")
  stupsen: (d) => {
    const dir = d.richtung || coin();
    return (f) => { const s = d.s; s.hx = dir * Math.round(2 * ramp(f, 16, 3)); s.hy = 1; s.nose = f >> 1 & 1; s.tail = (f & 1) * 2 - 1; s.happy = f > 4; return f < 16; };
  },
  ratlos: (d) => { const dir = d.richtung || coin(); return (f) => { d.s.tilt = dir * (isBoxer(d) ? .1 : .13) * ramp(f, 26); d.s.brow = 1; if (f === 2) spark(d, 'frage', BL, dir * 15, -21, 0, -.3, 20); return f < 26; }; },
  // M587: Schwindelig — die Augen drehen sich gegenläufig, Sterne kreisen um den Kopf, er torkelt hin und her
  schwindelig: (d) => {
    const len = 32, dir = coin();
    return (f) => {
      const s = d.s, a = Math.sin(f * .55) * ramp(f, len, 4);
      d.eyeMode = f < len - 2 ? 'spirale' : null; d.eyeF = f; d.sterne = f < len - 2;
      s.hx = Math.round(2 * a); s.tilt = a * (isBoxer(d) ? .1 : .12); s.bx = Math.round(Math.sin(f * .55 + 1.6) * ramp(f, len, 4));
      s.hip = isBoxer(d) ? Math.round(-2 * a) : 0; s.hy = f & 2 ? 1 : 0; s.lidL = .35; s.lidR = .55; s.side = dir; s.tongue = isBoxer(d) ? 6 : 2;
      s.earL = f % 6 < 3 ? -1 : 0; s.earR = f % 6 < 3 ? 0 : -1;
      if (f === 1) d.sagen(d.wort ?? pick(['Mir ist schwindelig …', 'Alles dreht sich …', 'Huiii …']));
      if (f >= len) { d.eyeMode = null; return false; }
      return true;
    };
  },
  // M587: Regenbogen kotzen — Ablauf aus der Eskalations-Edition (`wild.js`, `regenbogen`): erst würgen, dann die
  // Fontäne mit wachsender Pfütze, dann erleichtert. Neu: das Gesicht wird grünlich, solange ihm übel ist.
  kotzen: (d) => (f) => {
    const s = d.s;
    d.uebel = f < 36;
    if (f < 8) { s.lidL = s.lidR = .5; s.hx = (f & 1) * 2 - 1; s.jl = s.jr = -1; s.tongue = 0; if (f === 0) d.sagen(pick(['Urgh …', 'Mir ist übel …', 'Oh oh.'])); }
    else if (f < 36) {
      s.mouth = 2; s.hy = 3; s.pop = 1; s.ps = 2; s.tongue = 0; s.earL = s.earR = -1; d.regen = Math.min(12, f - 7);
      const x = d.def.cx;
      let q = d.regenPfuetze;
      if (!q || Math.abs(q.x - x) >= 8) q = d.regenPfuetze = { x, w: 4, life: PFUETZE_BILDER };
      if (f > 12 && f % 2 === 0) q.w = Math.min(isBoxer(d) ? 44 : 36, q.w + 2);
      q.life = PFUETZE_BILDER;
      if (f === 12) d.melden?.('kotzt');
    } else { s.happy = true; if (f === 36) d.sagen(pick(['Puh.', 'Besser.'])); if (f % 3 === 0) spark(d, 'stern', BL, rnd(-14, 14), rnd(0, 20), 0, -.5, 7); }
    return f < 48;
  },
  // M587: Der Partner sieht zu und ekelt sich (aus der Eskalations-Edition, `ekeln`, Sprüche in der Büro-Fassung)
  ekeln: (d) => (f) => {
    const s = d.s;
    s.hy = -1; s.hx = f < 12 ? (f & 1) * 2 - 1 : 0; s.lidL = s.lidR = .5; s.brow = 1; s.tongue = 0; s.earL = s.earR = 1; s.pl = { x: 0, y: 1 }; s.pr = { x: 0, y: 1 };
    if (f === 0) d.sagen(pick(['Igitt!', 'Bäh!', 'Iiih!']));
    return f < 20;
  },

  // M589: Gekitzelt (im Stehen) — kichert mit Lachaugen und Zunge, das Hinterbein zuckt (Kratzreflex), die Rute wedelt.
  // Läuft, solange gekitzelt wird (`kitzelFrische`), und klingt ein paar Bilder danach aus. Der Mops grunzt beim Lachen.
  gekitzelt: (d) => {
    let still = 0;
    return (f) => {
      const s = d.s, boxer = isBoxer(d), seite = d.kitzelSeite || 1;
      s.happy = true; s.mouth = 1; s.side = seite; s.tongue = boxer ? 7 : 3;
      s.tail = (f & 1) * 2 - 1; s.bx = (f >> 1 & 1) * 2 - 1; s.hy = f % 4 < 2 ? 0 : 1;
      s.kick = [0, 2, 3, 2][f % 4]; s.kickSeite = seite;
      s.earL = f % 6 < 3 ? -1 : 0; s.earR = f % 6 < 3 ? 0 : -1;
      if (boxer) { s.hip = (f & 1) * 4 - 2; s.jl = f & 1; s.jr = 1 - (f & 1); s.hop = f % 8 < 2 ? 1 : 0; }
      else { s.nose = f & 1; s.breath = f & 1; }
      if (f % 15 === 0) d.sagen(f === 0 && d.wort ? d.wort : KICHERN[d.kind][(f / 15) % KICHERN[d.kind].length]);
      still = d.kitzelFrische > 0 ? 0 : still + 1;
      return still < 5 && f < 600;
    };
  },
  // M589: Auf dem Rücken — Bauch nach oben, alle vier Pfoten strampeln, er rollt wohlig hin und her. Hört das Kitzeln
  // auf, bleibt er kurz liegen, rappelt sich auf, schüttelt sich und fragt „Nochmal?" (kitzelt man im Liegen weiter,
  // strampelt er gleich wieder).
  ruecken: (d) => {
    let phase: 'kitzeln' | 'liegen' | 'auf' = 'kitzeln', liegen = 0, auf = 0;
    const dir = coin();
    return (f) => {
      const s = d.s, boxer = isBoxer(d);
      if (phase !== 'auf' && d.kitzelFrische > 0) { phase = 'kitzeln'; liegen = 0; }
      else if (phase === 'kitzeln') phase = 'liegen';
      if (phase === 'auf') return aufrappeln(d, auf++, dir, 'Nochmal?');
      s.ruecken = 1; s.happy = true; s.earL = s.earR = 1; s.side = dir; s.tongue = boxer ? 6 : 4;
      if (phase === 'kitzeln') {
        s.pfote = f; s.mouth = 1 + (f >> 2 & 1); s.tail = (f & 1) * 2 - 1;
        s.roll = Math.round(Math.sin(f * .45) * (boxer ? 2.4 : 1.8));
        if (f % 16 === 0) d.sagen(f === 0 && d.wort ? d.wort : AUF_DEM_RUECKEN[d.kind][(f / 16) % AUF_DEM_RUECKEN[d.kind].length]);
      } else {
        // wohlig liegen: die Pfoten ruhen, die Augen halb zu
        s.happy = false; s.lidL = s.lidR = .5; s.mouth = 1; s.tail = liegen & 2 ? 1 : 0;
        if (++liegen >= 12) { phase = 'auf'; d.kitzelSeit = 0; d.kitzelStufe = 0; }
      }
      return true;
    };
  },
  // M589: Zu lange am Stück gekitzelt — Lachanfall auf dem Rücken, dann Niesen (Mops) bzw. Schluckauf (Boxer); danach
  // rappelt er sich auf und braucht eine Pause (`kitzelSperre`, von `gekitzelt` gesetzt).
  lachanfall: (d) => {
    const dir = coin();
    return (f) => {
      const s = d.s, boxer = isBoxer(d);
      if (f >= 40) return aufrappeln(d, f - 40, dir, 'Puh … Pause.');
      s.ruecken = 1; s.earL = s.earR = 1; s.side = dir;
      if (f < 20) {
        s.happy = true; s.mouth = 2; s.tongue = boxer ? 7 : 4; s.pfote = f * 2; s.tail = (f & 1) * 2 - 1;
        s.roll = (f >> 1 & 1) ? 3 : -3; s.hop = f % 4 === 0 ? 1 : 0;
        if (f === 0) d.sagen(boxer ? 'HAHAHA!' : 'Hö-hö-hö-hö!');
      } else if (!boxer) {
        // Mops: Niesen — erst hoch, dann „Hatschi!" mit Tröpfchen, dann ein Hicks hinterher
        if (f < 26) { s.lidL = s.lidR = Math.min(1, (f - 19) / 5); s.nose = f & 1; s.mouth = 1; if (f === 21) d.sagen('Ha … ha …'); }
        else if (f < 32) { s.lidL = s.lidR = 1; s.mouth = 2; s.hop = f === 26 ? 2 : 0; if (f === 26) { d.sagen('Hatschi!'); for (let i = 0; i < 5; i++) spark(d, 'tropfen', BLL, rnd(-6, 6), 26, rnd(-2, 2), rnd(0, 2), 6); } }
        else { s.mouth = 1; s.pop = .8; s.ps = 2; s.hop = f === 35 ? 2 : 0; if (f === 35) d.sagen('Hicks!'); }
      } else {
        // Boxer: Schluckauf — dreimal ruckt der ganze Körper hoch
        const hicks = f === 22 || f === 28 || f === 34;
        s.mouth = hicks ? 1 : 0; s.pop = 0; s.hop = hicks ? 3 : 0; s.lidL = s.lidR = hicks ? 0 : .3; s.brow = 1; s.pfote = hicks ? f : -1;
        if (hicks) d.sagen('Hicks!');
      }
      return true;
    };
  },

  /* ----- nur Mops ----- */
  schielen: (d) => { const mode = pick(['innen', 'rollen', 'hoch', 'weit', 'rollen']), len = rnd(16, 30); return (f) => { d.eyeMode = mode; d.eyeF = f; if (f >= len) { d.eyeMode = null; return false; } return true; }; },
  niesen: (d) => (f) => {
    const s = d.s;
    if (f < 7) { s.hy = -Math.min(2, f >> 1); s.lidL = s.lidR = Math.min(1, f / 6); s.nose = f & 1; s.tongue = 0; }
    else if (f < 11) { s.hy = 3; s.lidL = s.lidR = 1; s.mouth = 1; if (f === 7) { for (let i = 0; i < 6; i++) spark(d, 'tropfen', BLL, rnd(-7, 7), 9, rnd(-2, 2), rnd(0, 2), 6); d.sagen('Hatschi!'); } }
    else { s.hx = (f & 1) * 2 - 1; s.pop = .8; s.ps = 2; }
    return f < 18;
  },
  // Glupschen: Augen ploppen heraus, Pupillen winzig
  glotzen: (d) => { const len = rnd(16, 26); return (f) => { const s = d.s, a = ramp(f, len, 2); s.pop = 1.4 * a; s.ps = a > .5 ? 2 : 4; s.earL = s.earR = -1; s.tongue = 0; s.mouth = a > .5 ? 1 : 0; return f < len; }; },
  // Betteln: Männchen machen, riesige Kulleraugen – ausnahmsweise schaut er geradeaus
  betteln: (d) => (f) => {
    const s = d.s;
    s.beg = 1; s.ps = 5; s.hy = -1; s.tail = (f >> 1 & 1) * 2 - 1; s.pl = { x: 0, y: 0 }; s.pr = { x: 0, y: 0 }; s.tongue = 0; s.lidL = s.lidR = 0;
    if (f === 3) d.sagen(d.wort ?? 'Leckerli?');
    return f < 36;
  },
  grunzen: (d) => (f) => {
    const s = d.s;
    s.nose = f & 1; s.hy = f % 4 < 2 ? -1 : 0; s.bx = (f & 1) * 2 - 1; s.pop = .6;
    if (f === 0) d.sagen('Grunz!');
    return f < 14;
  },
  pupsen: (d) => (f) => {
    const s = d.s;
    if (f === 3) { spark(d, 'wolke', BLL, 17, 20, .6, -.3, 16); spark(d, 'wolke', BLL, 19, 23, .9, -.1, 12); d.sagen('Pup!'); }
    if (f >= 3) { s.pop = 1.2; s.ps = 2; s.hop = f < 6 ? 2 : 0; s.earL = s.earR = -1; s.tongue = 0; s.pl = { x: 2, y: 1 }; s.pr = { x: 2, y: 1 }; }
    return f < 20;
  },

  /* ----- nur Boxer ----- */
  // Boxen: weiße Pfoten fliegen abwechselnd nach vorn
  boxen: (d) => { const n = rnd(2, 3) * 8; return (f) => { const s = d.s; s.box = 1 + (f >> 1 & 1); s.hop = 1 + (f & 1); s.hy = -1; s.brow = 1; s.jl = f & 1; s.jr = 1 - (f & 1); if (f === 0) d.sagen('Box! Box!'); return f < n; }; },
  // Wackel-Po: Der ganze Hintern schwingt, der Kopf hält dagegen
  wackeln: (d) => { const len = rnd(24, 40); return (f) => { const s = d.s, a = (f >> 1 & 1) * 2 - 1; s.hip = a * 3; s.bx = a; s.hx = -a; s.tail = a; s.happy = true; s.tongue = 5; s.jl = a > 0 ? 1 : 0; s.jr = a > 0 ? 0 : 1; return f < len; }; },
  // Derp: Zunge hängt seitlich heraus, die Augen schauen in verschiedene Richtungen
  derp: (d) => { const len = rnd(26, 46), side = coin(); return (f) => { const s = d.s; s.side = side; s.tongue = 8; s.tilt = side * .08 * ramp(f, len); s.pl = { x: -1, y: -1 }; s.pr = { x: 1, y: 1 }; return f < len; }; },
  // dramatischer Seufzer
  seufzen: (d) => (f) => {
    const s = d.s, a = ramp(f, 34, 6);
    s.hy = Math.round(3 * a); s.lidL = s.lidR = .35 * a; s.brow = 1; s.pl = { x: 0, y: -1 }; s.pr = { x: 0, y: -1 };
    if (f > 10 && f < 18) { s.jl = s.jr = -1; s.nose = 1; }
    if (f === 10) d.sagen('Hmpf …');
    return f < 34;
  },
  schuetteln: (d) => (f) => {
    const s = d.s, a = [-2, -1, 2, 1][f % 4];
    s.hx = a; s.jx = -a; s.jl = f & 1 ? 1 : -1; s.jr = f & 1 ? -1 : 1; s.flap = 1 + (f & 1); s.lidL = s.lidR = 1; s.earL = f & 1 ? -1 : 0; s.earR = f & 1 ? 0 : -1;
    if (f % 2 === 0) spark(d, 'tropfen', BLL, coin() * 14, 12, coin() * rnd(2, 4), -1, 8, .5);
    for (const fd of d.faden) fd.len = 0;
    return f < 18;
  },
  gaehnen: (d) => (f) => {
    const s = d.s, a = ramp(f, 28, 6);
    s.mouth = Math.round(3 * a); s.lidL = s.lidR = Math.min(1, a * 1.5); s.hy = -Math.round(2 * a); s.tongue = a > .8 ? 4 : 0;
    s.jl = s.jr = Math.round(a);
    if (d.wort && f === 9) d.sagen(d.wort);   // M574: gähnt er, weil eine Pause fällig ist, sagt er es auch
    return f < 28;
  },
  prusten: (d) => (f) => { const s = d.s, on = f % 6 < 3; s.jl = s.jr = on ? -1 : 1; s.nose = on ? 1 : 0; if (f === 0) d.sagen('Pfffft'); return f < 12; },
};
const COMMON = ['neigen', 'neigen', 'zunge', 'hecheln', 'wedeln', 'hopsen', 'lecken', 'schnuppern', 'ohren', 'schlafen', 'wuff'];
const REPERTOIRE: Record<Rasse, string[]> = {
  mops: [...COMMON, 'niesen', 'schielen', 'schielen', 'schielen', 'glotzen', 'glotzen', 'betteln', 'betteln', 'grunzen', 'grunzen', 'zunge', 'pupsen'],
  boxer: [...COMMON, 'schuetteln', 'schuetteln', 'gaehnen', 'prusten', 'boxen', 'boxen', 'wackeln', 'wackeln', 'wackeln', 'derp', 'derp', 'seufzen', 'seufzen'],
};
/** Nur als Reaktion, nie aus dem Zufall */
const REAKTIONEN = ['freuen', 'achtung', 'ratlos', 'stupsen', 'schwindelig', 'kotzen', 'ekeln', 'gekitzelt', 'ruecken', 'lachanfall'];
/** M587: so lange liegt die Regenbogen-Pfütze (Bilder, 15 s; im Original 45 s) */
const PFUETZE_BILDER = 150;
/** M587: Nach dem Schwindel führt weiteres Kreisen so lange zum Kotzen (ms) */
export const SCHWINDEL_FENSTER_MS = 10_000;
/** M587: Abklingzeit nach dem Kotzen (ms) — Prüfreihen setzen `__pnHundKotzSperreMs` kürzer */
export const kotzSperreMs = (): number => {
  const w = (globalThis as { __pnHundKotzSperreMs?: number }).__pnHundKotzSperreMs;
  return typeof w === 'number' && w > 0 ? w : 60_000;
};
/** M589: Sprechblasen beim Kitzeln (der Mops grunzt beim Lachen, der Boxer ist lauter) */
const KICHERN: Record<Rasse, string[]> = { mops: ['Hö-hö-hö!', 'Da! Genau da!', 'Hihi!'], boxer: ['Hihi!', 'Da! Genau da!', 'Hahaha!'] };
const AUF_DEM_RUECKEN: Record<Rasse, string[]> = { mops: ['Jaaa … da!', 'Hö-hö-hö!', 'Weiter!'], boxer: ['Waaah, hihi!', 'Jaaa! Da!', 'Hahaha!'] };
/** M589: Kitzeln am Stück — so lange bis auf den Rücken, bis zum Lachanfall; so lange darf es stocken (ms) */
export const KITZEL_RUECKEN_MS = 2000, KITZEL_ANFALL_MS = 7000, KITZEL_LUECKE_MS = 900;
/** M589: so viele Bilder klingt eine erkannte Kitzel-Geste nach */
const KITZEL_FRISCH = 8;
/** M589: Pause nach dem Lachanfall (ms) — Prüfreihen setzen `__pnHundKitzelSperreMs` kürzer */
export const kitzelSperreMs = (): number => {
  const w = (globalThis as { __pnHundKitzelSperreMs?: number }).__pnHundKitzelSperreMs;
  return typeof w === 'number' && w > 0 ? w : 20_000;
};
/**
 * M589: Aufrappeln nach dem Liegen (Bild `n` ab 0): auf die Seite rollen, hochkommen, schütteln, dann mit schiefem
 * Kopf und großen Augen fragen (`frage`). false, sobald er wieder steht und fertig ist.
 */
function aufrappeln(d: Hund, n: number, dir: number, frage: string): boolean {
  const s = d.s;
  if (n < 3) { s.ruecken = 1; s.roll = dir * (n + 2); s.earL = s.earR = 1; s.lidL = s.lidR = .3; s.pfote = -1; return true; }
  if (n < 6) { s.hy = 6 - n; s.earL = s.earR = 1; s.lidL = s.lidR = .3; s.bx = dir; return true; }
  if (n < 15) {
    const a = [-2, -1, 2, 1][n % 4];
    s.hx = a; s.jx = -a; s.jl = n & 1 ? 1 : -1; s.jr = n & 1 ? -1 : 1; s.flap = 1 + (n & 1); s.lidL = s.lidR = 1;
    s.earL = n & 1 ? -1 : 0; s.earR = n & 1 ? 0 : -1; s.bx = n & 1 ? 1 : -1;
    for (const fd of d.faden) fd.len = 0;
    return true;
  }
  if (n === 15) d.sagen(frage);
  s.tilt = dir * (isBoxer(d) ? .1 : .12) * ramp(n - 15, 14, 3); s.ps = isBoxer(d) ? 3 : 5; s.tail = (n & 1) * 2 - 1; s.tongue = isBoxer(d) ? 0 : 2;
  s.pl = { x: 0, y: 0 }; s.pr = { x: 0, y: 0 };
  return n < 29;
}
/** M570: alle Aktionen, die ein Hund dieser Rasse kennt (Repertoire ohne Doppel plus Reaktionen) */
export const aktionenVon = (rasse: Rasse): string[] => [...new Set([...REPERTOIRE[rasse], ...REAKTIONEN])];
/** Klick auf den Hund: wie im Original */
const KLICK = ['freuen', 'freuen', 'wuff', 'hopsen', 'wedeln'];

function spark(d: Hund, g: string, c: number, x: number, y: number, vx: number, vy: number, life: number, grav = 0): void {
  d.parts.push({ g, c, x: d.def.cx + x, y: d.anchor.hy + y + OBEN, vx, vy, life, grav });
}

const DEFS: Record<Rasse, Def> = {
  mops: { w: 56, h: 64, cx: 28, g: 61, draw: drawPug, pal: palette('#e7c189', '#f6dfb6', '#c8995c', '#463430', '#7a5d52'), sh: 15, kopf: 81 },
  boxer: { w: 72, h: 96, cx: 36, g: 93, draw: drawBoxer, pal: palette('#cf8843', '#e6ad6b', '#a8672e', '#40302c', '#6e554c'), sh: 19, kopf: 116 },
};
/** Größe der Zeichenfläche (mit Luft oben) */
export const flaeche = (rasse: Rasse): { w: number; h: number } => ({ w: DEFS[rasse].w, h: DEFS[rasse].h + OBEN });
/** Grundpalette (Uint32 für ImageData); die Karte setzt die Board-Farben (Schatten, Herz, Effekt, Sabber) darüber */
export const grundPalette = (rasse: Rasse): number[] => DEFS[rasse].pal.slice();

export function machen(kind: Rasse, sagen: (text: string) => void, ruhig = false): Hund {
  const def = DEFS[kind];
  const d: Hund = {
    kind, def,
    body: new Layer(def.w, def.h), head: new Layer(def.w, def.h), front: new Layer(def.w, def.h), out: new Layer(def.w, def.h + OBEN),
    s: {} as Haltung, parts: [], act: null, actName: null, f: 0, t: rnd(0, 40), wait: rnd(15, 40), blinkIn: rnd(10, 40), blink: -1, wink: 0,
    look: null, eyeMode: null, eyeF: 0, gaze: { x: 0, y: 0 }, gazeIn: 0,
    faden: [0, 1].map(() => ({ len: 0, wait: rnd(20, 60), max: rnd(9, 13) })), seite: 0, drops: [], pfuetzen: [], anchor: { hy: def.g - 30, pivot: 0, nose: { x: 0, y: 0 }, rear: { x: 0, y: 0 } },
    asleep: false, idleNap: false, ruhig, sagen,
    richtung: 0, wort: null, folge: [], folgeIn: 0, partner: null, partnerBilder: 0,
    sterne: false, uebel: false, regen: 0, regenPfuetze: null, schwindelFenster: 0, kotzSperre: 0,
    kitzelSeit: 0, kitzelZuletzt: -Infinity, kitzelStufe: 0, kitzelSperre: 0, kitzelFrische: 0, kitzelPauseGesagt: -Infinity, kitzelSeite: 1,
  };
  pose(d); render(d);
  return d;
}

/** Eine Aktion starten (unbekannte oder rassefremde Namen werden übergangen). true: läuft jetzt */
function beginnen(d: Hund, name: string, opt?: StartOpt): boolean {
  if (!ACTS[name] || !aktionenVon(d.kind).includes(name)) return false;
  d.asleep = false; d.eyeMode = null; d.idleNap = false;
  d.richtung = opt?.richtung ?? 0; d.wort = opt?.wort ?? null;
  d.act = ACTS[name](d); d.f = 0; d.actName = name;
  d.richtung = 0;
  return true;
}
/**
 * Eine Aktion von außen starten (Klick, Ereignis). M574: `opt` gibt Richtung und Sprechblase vor; ein laufendes Duett
 * endet für diesen Hund (der andere spielt seinen Teil zu Ende).
 */
export function starten(d: Hund, name: string, opt?: StartOpt): boolean {
  if (!beginnen(d, name, opt)) return false;
  d.folge = []; d.partnerBilder = 0;
  return true;
}
/** M574: Ist der Hund frei für ein Duett — wach, ohne laufende Aktion, nicht schon in einem, nicht „Bewegung reduzieren"? */
export const frei = (d: Hund): boolean => !d.ruhig && !d.act && !d.asleep && !d.idleNap && !d.folge.length;
/**
 * M574, Duett: Der Hund schaut zum Partner (`blickX` −1 links, 1 rechts) und spielt seine Schritte der Reihe nach, jeden,
 * sobald der vorige zu Ende ist. `vorlauf`: Bilder, bis der erste Schritt beginnt (der andere fängt an).
 */
export function duett(d: Hund, schritte: Schritt[], blickX: number, vorlauf = 0): void {
  if (d.ruhig) return;
  d.folge = schritte.filter((x) => ACTS[x.name] && aktionenVon(d.kind).includes(x.name));
  d.folgeIn = vorlauf;
  d.partner = { x: Math.sign(blickX), y: 0 };
  d.partnerBilder = 30 + vorlauf + d.folge.length * 30;
}
/**
 * M587: Der Zeiger hat um den Hund gekreist (`jetzt` in ms). Das erste Mal wird ihm schwindelig; kreist er weiter oder
 * bald noch einmal (binnen `SCHWINDEL_FENSTER_MS`), kotzt er einen Regenbogen. Danach greift die Abklingzeit: so lange
 * wird ihm nur schwindelig. Bei „Bewegung reduzieren" bleibt von beidem nur die Sprechblase.
 */
export function gekreist(d: Hund, jetzt: number): 'schwindelig' | 'kotzen' | null {
  if (d.actName === 'kotzen') return null;
  if (jetzt < d.schwindelFenster && jetzt >= d.kotzSperre) {
    d.kotzSperre = jetzt + kotzSperreMs(); d.schwindelFenster = 0;
    if (d.ruhig) d.sagen('Mir ist übel …'); else starten(d, 'kotzen');
    return 'kotzen';
  }
  d.schwindelFenster = jetzt + SCHWINDEL_FENSTER_MS;
  const wort = jetzt < d.kotzSperre ? 'Nicht schon wieder …' : undefined;
  if (d.ruhig) d.sagen(wort ?? 'Mir ist schwindelig …'); else starten(d, 'schwindelig', { wort });
  return 'schwindelig';
}
/** M589: Aktionen, in denen der Hund gerade gekitzelt wird (Kitzeln geht dort weiter, der Partner sieht dann nicht zu) */
export const KITZEL_AKTIONEN = ['gekitzelt', 'ruecken', 'lachanfall'];
export type KitzelStufe = 'kichern' | 'ruecken' | 'lachanfall' | 'pause';
/**
 * M589: Der Zeiger kitzelt den Hund am Bauch (`jetzt` in ms; die Karte ruft das bei jeder erkannten Geste, solange
 * gekitzelt wird). Am Stück: erst kichert er (`gekitzelt`), nach `KITZEL_RUECKEN_MS` wirft er sich auf den Rücken,
 * nach `KITZEL_ANFALL_MS` bekommt er einen Lachanfall und braucht eine Pause (`kitzelSperreMs`) — so lange sagt er nur
 * höchstens alle 4 s „Pause!". Stockt das Kitzeln länger als `KITZEL_LUECKE_MS`, beginnt es von vorn (liegt er noch
 * auf dem Rücken, strampelt er gleich weiter). Schwindel und Kotzen unterbricht es nicht. Bei „Bewegung reduzieren"
 * bleibt von allem nur die Sprechblase. Rückgabe: welche Stufe eben begonnen hat (sonst null).
 */
export function gekitzelt(d: Hund, jetzt: number, seite = 0): KitzelStufe | null {
  if (d.actName === 'kotzen' || d.actName === 'schwindelig' || d.actName === 'lachanfall') return null;
  if (jetzt < d.kitzelSperre) {
    if (jetzt - d.kitzelPauseGesagt < 4000) return null;
    d.kitzelPauseGesagt = jetzt;
    d.sagen(isBoxer(d) ? 'Pause! Hicks.' : 'Pause!');
    return 'pause';
  }
  const liegt = d.actName === 'ruecken';
  if (jetzt - d.kitzelZuletzt > KITZEL_LUECKE_MS || !d.kitzelSeit) {
    // neu: liegt er noch, geht es auf dem Rücken weiter (die Zeit bis zum Lachanfall zählt von dort)
    d.kitzelSeit = liegt ? jetzt - KITZEL_RUECKEN_MS : jetzt;
    d.kitzelStufe = liegt ? 2 : 0;
  }
  d.kitzelZuletzt = jetzt;
  d.kitzelFrische = KITZEL_FRISCH;
  if (seite) d.kitzelSeite = seite;
  const dauer = jetzt - d.kitzelSeit;
  let neu: KitzelStufe | null = null;
  if (d.kitzelStufe < 1) { d.kitzelStufe = 1; neu = 'kichern'; }
  else if (d.kitzelStufe < 2 && dauer >= KITZEL_RUECKEN_MS) { d.kitzelStufe = 2; neu = 'ruecken'; }
  else if (d.kitzelStufe < 3 && dauer >= KITZEL_ANFALL_MS) { d.kitzelStufe = 3; neu = 'lachanfall'; d.kitzelSperre = jetzt + kitzelSperreMs(); d.kitzelPauseGesagt = jetzt; }
  if (d.ruhig) {
    if (neu) d.sagen(neu === 'kichern' ? KICHERN[d.kind][0] : neu === 'ruecken' ? 'Da! Genau da!' : (isBoxer(d) ? 'Hahaha! Hicks!' : 'Hö-hö-hö! Hatschi!'));
    if (neu === 'lachanfall') { d.kitzelSeit = 0; d.kitzelStufe = 0; }
    return neu;
  }
  if (neu === 'kichern' && d.actName !== 'gekitzelt') { starten(d, 'gekitzelt'); d.kitzelFrische = KITZEL_FRISCH; }
  else if (neu === 'ruecken') { starten(d, 'ruecken'); d.kitzelFrische = KITZEL_FRISCH; d.melden?.('gekitzelt'); }
  else if (neu === 'lachanfall') { starten(d, 'lachanfall'); d.kitzelSeit = 0; d.kitzelStufe = 0; }
  else if (!d.act || !KITZEL_AKTIONEN.includes(d.actName ?? '')) {
    // eine andere Aktion (Klick, Zufall, Duett) kam dazwischen — er kichert wieder
    starten(d, d.kitzelStufe >= 2 ? 'ruecken' : 'gekitzelt'); d.kitzelFrische = KITZEL_FRISCH;
  }
  return neu;
}
/** M589: Wo der Bauch liegt (Zeichenfläche mit Luft oben): im Stehen unten am Rumpf, wird er schon gekitzelt, der ganze Hund */
export function bauch(d: Hund): { x0: number; y0: number; x1: number; y1: number } {
  const { cx, g, w } = d.def, boxer = isBoxer(d);
  if (d.kitzelSeit || (d.actName && KITZEL_AKTIONEN.includes(d.actName))) return { x0: 2, y0: OBEN + 2, x1: w - 2, y1: OBEN + g + 2 };
  return boxer ? { x0: cx - 22, y0: OBEN + g - 42, x1: cx + 22, y1: OBEN + g + 1 } : { x0: cx - 17, y0: OBEN + g - 20, x1: cx + 17, y1: OBEN + g + 1 };
}
/** Eingenickt wegen langer Ruhe (wacht beim nächsten Lebenszeichen auf, `wecken`) */
export function einnicken(d: Hund): void { if (starten(d, 'schlafen')) d.idleNap = true; }
export function wecken(d: Hund): void { if (d.idleNap) { d.idleNap = false; d.asleep = false; } }
/** Reaktion auf einen Klick/Tipp: wie im Original freuen, wuff, hopsen oder wedeln */
export function angeklickt(d: Hund): string {
  const name = pick(KLICK);
  if (d.ruhig) { d.sagen(isBoxer(d) ? 'WUFF!' : 'Wuff!'); return 'wuff'; }   // ruhig: nur die Sprechblase, kein Sprung
  starten(d, name);
  return name;
}
/** Trifft der Punkt (Zeichenfläche) einen gezeichneten Pixel des Hundes? (Schatten und Pfütze zählen nicht) */
export function getroffen(d: Hund, x: number, y: number): boolean {
  const c = d.out.get(Math.floor(x), Math.floor(y));
  return c > 0 && c !== SH && c !== BL && c !== BLL && !(c >= RR && c <= RP);   // M587: der Regenbogen zählt nicht
}

// Grundhaltung eines Bildes: Atmen, Blinzeln, Blick
function pose(d: Hund): void {
  const s = d.s, mops = d.kind === 'mops';
  Object.assign(s, { hx: 0, hy: 0, tilt: 0, hop: 0, tail: 0, bx: 0, hip: 0, earL: 0, earR: 0, tongue: mops ? 2 : 0, side: 0, mouth: 0, lick: 0, nose: 0,
    happy: false, lidL: 0, lidR: 0, brow: 0, jl: 0, jr: 0, jx: 0, flap: 0, pop: 0, ps: mops ? 4 : 3, beg: 0, box: 0, snot: 0,
    kick: 0, kickSeite: 0, ruecken: 0, roll: 0, pfote: -1 });
  d.sterne = false; d.uebel = false; d.regen = 0;   // M587: setzt die laufende Aktion je Bild neu
  const len = mops ? 22 : 30;
  s.breath = d.ruhig ? 0 : (d.t % len < len / 2 ? 0 : 1);
  if (mops && !d.ruhig && d.t % 120 > 100) s.tongue = 0;           // zieht das Zünglein ab und zu ein (M570: ruhig nicht)
  // Blinzeln (der Mops gern auch mal mit nur einem Auge oder nacheinander)
  if (d.blink < 0 && --d.blinkIn <= 0) { d.blink = 0; d.blinkIn = rnd(18, 60); d.wink = mops && zufall() < .3 ? coin() : 0; }
  if (d.blink >= 0) {
    const v = [.5, 1, 1, .5][d.blink] || 0, late = [0, .5, 1, 1, .5][d.blink] || 0;
    s.lidL = d.wink > 0 ? 0 : v; s.lidR = d.wink < 0 ? 0 : (d.wink > 0 ? v : (mops ? late : v));
    if (++d.blink > 4) d.blink = -1;
  }
  // Blick
  // M570: Bei „Bewegung reduzieren" wandert der Blick nicht von selbst — nur Blinzeln und der Zeiger bewegen die Augen
  if (d.ruhig) d.gaze = { x: 0, y: 0 };
  else if (--d.gazeIn <= 0) { d.gazeIn = rnd(12, 45); d.gaze = { x: rnd(-1, 1), y: rnd(-1, 1) }; }
  const L = d.look || d.gaze;
  if (mops) {
    // schielt nach außen: Ein Auge schaut hin, das andere macht, was es will
    s.pl = { x: -2, y: d.gaze.y < 0 ? -1 : 1 };
    s.pr = { x: Math.max(0, L.x) + 1, y: L.y };
    if (!d.ruhig && d.t % 90 < 45) { s.pl = { x: Math.min(0, L.x) - 1, y: L.y }; s.pr = { x: 2, y: d.gaze.y > 0 ? 1 : -1 }; }
    const m = d.eyeMode, f = d.eyeF;
    if (m === 'innen') { s.pl = { x: 2, y: 1 }; s.pr = { x: -2, y: 1 }; }
    if (m === 'weit') { s.pl = { x: -2, y: -2 }; s.pr = { x: 2, y: 2 }; }
    if (m === 'hoch') { s.pl = { x: -2, y: -2 }; s.pr = { x: 2, y: -2 }; }
    if (m === 'rollen') { const c = [[0, -2], [2, -1], [2, 1], [0, 2], [-2, 1], [-2, -1]]; const a = c[(f >> 1) % 6], b = c[((f >> 1) + 3) % 6]; s.pl = { x: a[0], y: a[1] }; s.pr = { x: b[0], y: b[1] }; }
  } else {
    s.pl = { x: Math.sign(L.x), y: Math.sign(L.y) }; s.pr = { x: Math.sign(L.x), y: Math.sign(L.y) };
  }
  // M587: Spiralaugen — beide Pupillen kreisen, gegenläufig (beim Boxer kleiner, seine Augen sind kleiner)
  if (d.eyeMode === 'spirale') {
    const c = [[0, -2], [2, -1], [2, 1], [0, 2], [-2, 1], [-2, -1]], k = mops ? 1 : .5, i = d.eyeF % 6;
    const a = c[i], b = c[(6 - i) % 6];
    s.pl = { x: Math.round(a[0] * k), y: Math.round(a[1] * k) }; s.pr = { x: Math.round(b[0] * k), y: Math.round(b[1] * k) };
  }
}

/** Zeichnet das Bild nach `out` (Farbindizes) */
function render(d: Hund): void {
  const { def, out, s } = d, cx = def.cx, g = def.g + OBEN;
  const a = d.anchor = def.draw(d), hx = s.hx, hyOff = s.hy - s.breath - s.hop;
  out.clear();
  out.ell(cx, g, def.sh + (s.ruecken ? 4 : 0) - s.hop * .8, 2.6, SH);
  for (const q of d.pfuetzen) {                               // Sabberpfützen
    const w = q.life < 16 ? Math.max(1, q.w - 2) : q.w, x0 = Math.round(q.x - w / 2);
    out.rect(x0, g + 1, w, 1, q.life < 16 ? BLL : BL);
  }
  if (s.ruecken) {
    // M589: auf dem Rücken — Körper und Kopf (kopfüber) rollen gemeinsam um die Mitte am Boden
    const k = s.roll * .03;
    d.body.blit(out, s.roll, OBEN - s.hop, k, cx, def.g);
    d.head.blitKopfueber(out, s.roll, OBEN - s.hop, def.kopf, k, cx, def.g, d.uebel ? GRUEN : undefined);
    d.front.blit(out, s.roll, OBEN - s.hop, k, cx, def.g);
  } else {
    d.body.blit(out, 0, OBEN - s.hop);
    d.head.blit(out, hx, OBEN + hyOff, s.tilt, cx, a.pivot, d.uebel ? GRUEN : undefined);
    d.front.blit(out, 0, OBEN - s.hop);
  }
  // M587: die Regenbogen-Pfütze vor den Pfoten (im Original dahinter, dort ragte sie seitlich heraus; hier steht die
  // Mitte sonst ganz unter dem Hund und die Farben in der Mitte — gelb, grün — wären nie zu sehen)
  if (d.regenPfuetze) regenPfuetze(out, d.regenPfuetze, g);
  // Sabberfaden an der Lefze (M589: nicht auf dem Rücken — die Lefzen hängen dann nach unten)
  if (a.drool && !s.ruecken) a.drool.forEach((p, i) => {
    const n = d.faden[i].len, x = p.x + hx, y = p.y + hyOff + OBEN;
    for (let j = 0; j < n; j++) out.px(x, y + j, j === n - 1 ? W : BLL);
    if (n > 3) { out.px(x - 1, y + n - 1, BLL); out.px(x + 1, y + n - 1, BLL); out.px(x, y + n, BLL); }
  });
  for (const q of d.drops) { out.px(q.x, Math.round(q.y) + OBEN, BLL); out.px(q.x, Math.round(q.y) - 1 + OBEN, W); }
  // Schnarchblase
  if (s.snot > 0 && !s.ruecken) { const r = s.snot * .9, x = a.nose.x + hx + r, y = a.nose.y + hyOff + OBEN; out.ell(x, y, r + .9, r + .9, BL); out.ell(x, y, r, r, BLL); out.px(Math.round(x - r * .4), Math.round(y - r * .4), W); }
  for (const p of d.parts) out.glyph(GLYPH[p.g], Math.round(p.x) - (GLYPH[p.g][0].length >> 1), Math.round(p.y), p.c);
  // M587: Sterne kreisen um den Kopf (Farbe der Effekte, hell wie dunkel lesbar)
  if (d.sterne) {
    const dim = isBoxer(d) ? { hw: 14, top: -13 } : { hw: 16, top: -12 }, my = a.hy + hyOff + dim.top - 3 + OBEN;
    for (let i = 0; i < 3; i++) {
      const w = d.t * .6 + i * 2.09;
      out.glyph(GLYPH.stern, cx + hx + Math.round(Math.cos(w) * dim.hw) - 1, Math.round(my + Math.sin(w) * 2) - 1, BL);
    }
  }
  // M587: Regenbogen-Fontäne aus dem Maul bis zum Boden (Original: hooks.front in wild.js), hier mit Kontur
  if (d.regen) {
    const y0 = a.hy + hyOff + (isBoxer(d) ? 13 : 7) + OBEN, y1 = Math.min(g, y0 + d.regen * 5), hcx = cx + hx, t = d.t;
    for (let y = y0; y <= y1; y++) {
      const wob = Math.round(Math.sin((y + t) * .6));
      out.px(hcx - 4 + wob, y, O); out.px(hcx + 3 + wob, y, O);
      for (let i = 0; i < 6; i++) out.px(hcx - 3 + i + wob, y, REGENBOGEN[i]);
    }
    for (let i = 0; i < 3; i++) out.px(hcx + rnd(-8, 8), rnd(y0, y1), W);
  }
}

/** M587: Regenbogen-Pfütze — zwei Zeilen in Farbbändern (Original: `puddle` in wild.js), hier mit Kontur rundum */
function regenPfuetze(out: Layer, q: { x: number; w: number; life: number }, g: number): void {
  const fade = q.life < 14, reihen: Array<[number, number]> = [];
  for (let r = 0; r < 2; r++) { const ww = Math.max(1, q.w - r * 2 - (fade ? 2 : 0)); reihen.push([Math.round(q.x - ww / 2), ww]); }
  // eine Zeile höher als im Original (g, g+1 statt g+1, g+2): darunter bleibt Platz für die Kontur
  reihen.forEach(([x0, ww], r) => out.rect(x0 - 1, g - 1 + r, ww + 2, 3, O));
  reihen.forEach(([x0, ww], r) => { for (let i = 0; i < ww; i++) out.px(x0 + i, g + r, REGENBOGEN[Math.floor(i * 6 / ww)]); });
  if (q.w > 6 && !fade) out.px(Math.round(q.x - q.w / 4), g, W);
}

/**
 * Ein Bild weiter (1/10 s). `aktionErlaubt`: darf jetzt eine zufällige Aktion beginnen (nein bei „Bewegung reduzieren").
 * `schlafErlaubt`: darf der Zufall ein Nickerchen wählen (Option „Schlafen erlauben").
 */
export function schritt(d: Hund, schlafErlaubt = true): void {
  d.t++;
  // M574, Duett: Solange es läuft, schaut er zum Partner — danach wieder zum Zeiger oder wohin er will
  if (d.partnerBilder > 0) { d.partnerBilder--; if (d.partner) d.look = d.partner; if (!d.folge.length && !d.act) d.partnerBilder = Math.min(d.partnerBilder, 8); }
  pose(d);
  if (d.act) { if (d.act(d.f++) === false) { d.act = null; d.actName = null; d.wait = rnd(10, 45); } }
  else if (d.folge.length) {
    if (--d.folgeIn <= 0) { const x = d.folge.shift()!; beginnen(d, x.name, x); d.folgeIn = d.folge[0]?.nach ?? 2; }
  }
  else if (!d.ruhig && --d.wait <= 0) {
    let name = pick(REPERTOIRE[d.kind]);
    if (name === 'schlafen' && !schlafErlaubt) name = 'wuff';
    starten(d, name);
  }
  // Der Boxer sabbert: Ein Faden wächst langsam an einer Lefze, reißt ab, tropft und hinterlässt eine kleine Pfütze
  if (d.kind === 'boxer' && !d.ruhig) {
    const fd = d.faden[d.seite];
    if (!d.drops.length && --fd.wait <= 0) { fd.len++; fd.wait = fd.len < 4 ? rnd(4, 10) : rnd(2, 5); }
    if (fd.len > fd.max && d.anchor.drool) {
      const p = d.anchor.drool[d.seite];
      d.drops.push({ x: p.x + d.s.hx, y: p.y + d.s.hy + fd.len, v: 1 });
      fd.len = 0; fd.max = rnd(9, 13); d.seite = 1 - d.seite; d.faden[d.seite].wait = rnd(25, 90);
    }
    for (const q of d.drops) { q.y += q.v; q.v += .8; if (q.y >= d.def.g) { q.done = true; d.pfuetzen = [{ x: q.x, w: 5, life: 40 }]; } }
    d.drops = d.drops.filter((q) => !q.done);
    for (const z of d.pfuetzen) z.life--;
    d.pfuetzen = d.pfuetzen.filter((z) => z.life > 0);
  }
  for (const p of d.parts) { p.x += p.vx; p.y += p.vy; p.vy += p.grav; p.life--; }
  d.parts = d.parts.filter((p) => p.life > 0);
  // M589: Eine Kitzel-Geste klingt nach; ist sie verklungen und läuft nichts mehr dazu, ist das Kitzeln vorbei
  if (d.kitzelFrische > 0) d.kitzelFrische--;
  else if (d.kitzelSeit && !(d.actName && KITZEL_AKTIONEN.includes(d.actName))) { d.kitzelSeit = 0; d.kitzelStufe = 0; }
  // M587: Die Regenbogen-Pfütze trocknet von selbst
  if (d.regenPfuetze && --d.regenPfuetze.life <= 0) d.regenPfuetze = null;
  render(d);
}
