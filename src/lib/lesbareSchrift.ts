/**
 * M494: Schrift auf frei gewählten Farben — automatisch lesbar (≥ 4,5:1, WCAG 1.4.3).
 *
 * Gantt-Balken, Kalender-Streifen und freie Wochenplan-Blöcke tragen eine Farbe, die der Nutzer wählt. Vorher
 * stand darauf fest weiße Schrift (Gantt-Blau über Weiß gemischt: 2,9:1) bzw. die Blockfarbe selbst als Schrift
 * (im Dunkeln kaum lesbar). Hier entscheidet die Helligkeit der tatsächlich gezeichneten Fläche:
 *   - `lesbareSchrift(fläche)` wählt zwischen heller und dunkler Schrift (Tokens `--auf-farbe-*`),
 *   - `farbeAlsSchrift(farbe, grund)` behält den Farbton einer farbigen Schrift und hellt bzw. dunkelt ihn nur so
 *     weit ab, bis er auf seinem Grund lesbar ist.
 * Halbdurchsichtige Flächen (`deckkraft`) werden wie im Browser über ihren Grund gemischt. Den Grund liefert
 * `tokenFarbe('--surface-card')` aus dem aktuellen Thema; `useThema()` zeichnet bei einem Wechsel neu.
 */
import { useSyncExternalStore } from 'react';

export type Rgb = [number, number, number];

/** Schriftfarben auf einer Farbfläche — dieselben Werte wie die Tokens `--auf-farbe-*` in styles/00-tokens.css */
const HELL: Rgb = [255, 255, 255];
const DUNKEL: Rgb = [22, 25, 30];
const SCHWARZ: Rgb = [0, 0, 0];
export const GRENZE = 4.5;

/** „#rgb", „#rrggbb", „#rrggbbaa", „rgb(…)"/„rgba(…)" → [r, g, b] (Alpha zählt hier nicht); sonst null */
export function farbeZuRgb(farbe: string | undefined | null): Rgb | null {
  if (!farbe) return null;
  const s = farbe.trim();
  const h = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (h) {
    const x = h[1];
    if (x.length === 3 || x.length === 4) return [0, 1, 2].map((i) => parseInt(x[i] + x[i], 16)) as Rgb;
    if (x.length === 6 || x.length === 8) return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) as Rgb;
    return null;
  }
  const r = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
  return r ? [Number(r[1]), Number(r[2]), Number(r[3])] : null;
}

export const rgbZuHex = (c: Rgb) => `#${c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')}`;

/** Relative Leuchtdichte nach WCAG 2.x */
export function leuchtdichte([r, g, b]: Rgb): number {
  const k = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b);
}

export function kontrast(a: Rgb, b: Rgb): number {
  const A = leuchtdichte(a); const B = leuchtdichte(b);
  return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
}

/** `oben` mit `anteil` (0…1) über `unten` — so zeichnet der Browser eine halbdurchsichtige Fläche */
export const mischen = (oben: Rgb, unten: Rgb, anteil: number): Rgb =>
  [0, 1, 2].map((i) => oben[i] * anteil + unten[i] * (1 - anteil)) as Rgb;

/** Wert eines Farb-Tokens im aktuellen Thema (z. B. `--surface-card`); ohne DOM oder unbekannt: `ersatz` */
export function tokenFarbe(name: string, ersatz = '#ffffff'): string {
  if (typeof document === 'undefined') return ersatz;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return farbeZuRgb(v) ? v : ersatz;
}

/** Alpha einer Farbangabe („rgba(…, 0.08)", „#rrggbbaa"); deckend = 1 */
export function farbAlpha(farbe: string): number {
  const s = farbe.trim();
  const r = /^rgba?\(([^)]*)\)$/i.exec(s);
  if (r) {
    const t = r[1].split(/[\s,/]+/).filter(Boolean);
    if (t.length < 4) return 1;
    return t[3].endsWith('%') ? parseFloat(t[3]) / 100 : Number(t[3]);
  }
  const h = /^#([0-9a-f]{8})$/i.exec(s);
  return h ? parseInt(h[1].slice(6, 8), 16) / 255 : 1;
}

/**
 * Grund aus mehreren Token-Schichten, unten zuerst — z. B. `['--surface', '--surface-dim']` für eine leicht getönte
 * Fläche über der Karte. Halbdurchsichtige Schichten werden gemischt wie im Browser. Liefert Hex.
 */
export function geschichteterGrund(tokens: string[], ersatz = '#ffffff'): string {
  let c: Rgb = farbeZuRgb(ersatz) ?? HELL;
  for (const t of tokens) {
    if (typeof document === 'undefined') break;
    const v = getComputedStyle(document.documentElement).getPropertyValue(t).trim();
    const f = farbeZuRgb(v);
    if (f) c = mischen(f, c, farbAlpha(v));
  }
  return rgbZuHex(c);
}

/** Die Fläche, wie sie gezeichnet wird: mit `deckkraft` < 1 über den `grund` gemischt */
export function gezeichneteFlaeche(flaeche: string, opt: { grund?: string; deckkraft?: number } = {}): Rgb | null {
  const f = farbeZuRgb(flaeche);
  if (!f) return null;
  const d = opt.deckkraft ?? 1;
  if (d >= 1) return f;
  return mischen(f, farbeZuRgb(opt.grund ?? '#ffffff') ?? HELL, d);
}

/** Welche der drei Schriften auf der Fläche steht: 'hell', 'dunkel' oder — wenn beide knapp scheitern — 'schwarz' */
export function schriftArt(flaeche: Rgb): 'hell' | 'dunkel' | 'schwarz' {
  const h = kontrast(HELL, flaeche); const d = kontrast(DUNKEL, flaeche);
  if (Math.max(h, d) >= GRENZE) return h >= d ? 'hell' : 'dunkel';
  // Mittlere Helligkeit (Leuchtdichte um 0,2): Weiß und Tinte bleiben beide knapp unter 4,5:1, reines Schwarz
  // erreicht dort immer mindestens 4,58:1
  return kontrast(SCHWARZ, flaeche) >= h ? 'schwarz' : 'hell';
}

const SCHRIFT: Record<ReturnType<typeof schriftArt>, string> = {
  hell: 'var(--auf-farbe-hell, #ffffff)',
  dunkel: 'var(--auf-farbe-dunkel, #16191e)',
  schwarz: 'var(--auf-farbe-schwarz, #000000)',
};
const SCHRIFT_RGB: Record<ReturnType<typeof schriftArt>, Rgb> = { hell: HELL, dunkel: DUNKEL, schwarz: SCHWARZ };

/** CSS-Farbe (Token) zu einer Schrift-Art aus `schriftArt` */
export const schriftFarbe = (art: ReturnType<typeof schriftArt>) => SCHRIFT[art];

/**
 * Schriftfarbe (CSS, als Token) für Text auf der Fläche `flaeche` — ≥ 4,5:1, solange die Fläche deckend gezeichnet
 * wird; mit `deckkraft` < 1 wird sie über `grund` gemischt. Unbekannte Farbe: dunkle Schrift.
 */
export function lesbareSchrift(flaeche: string | undefined, opt: { grund?: string; deckkraft?: number } = {}): string {
  const f = flaeche ? gezeichneteFlaeche(flaeche, opt) : null;
  return SCHRIFT[f ? schriftArt(f) : 'dunkel'];
}

/** BlockNotes Standardschrift (#3f3f3f) — sie steht in Formen und Notizen, solange nichts anderes gesetzt ist */
const EDITOR_GRAU: Rgb = [63, 63, 63];

/**
 * M515: Schrift für eine Fläche, auf der sonst die Vorgabe des Papiers steht (dunkle Tinte #16191e bzw. BlockNotes
 * Grau #3f3f3f). Solange beide Vorgaben auf der GEZEICHNETEN Füllung ≥ 4,5:1 haben, liefert sie `null` — dann bleibt
 * alles, wie es war (helles Pastell, Haftnotiz). Erst eine dunkle oder mittlere Füllung (eigene Farbe) bekommt die
 * lesbare Schrift (Token `--auf-farbe-*`). Unbekannte Farbe: `null`.
 */
export function schriftAufFuellung(fuellung: string | undefined | null): string | null {
  const f = farbeZuRgb(fuellung);
  if (!f) return null;
  const art = schriftArt(f);
  if (art === 'dunkel' && kontrast(EDITOR_GRAU, f) >= GRENZE) return null;
  return SCHRIFT[art];
}

/**
 * M515: Klassen und Stil einer Fläche mit eigener Füllung (Form, Notiz in eigener Farbe; Board und Folie gleich) —
 * eigene Schrift nur, wo die Füllung sie braucht: ` schrift-eigen` (+ ` schrift-hell` für helle Schrift, dort gelten
 * die Nachtstufen der Editor-Farben) und die Schrift als CSS-Variable `name`.
 */
export function flaechenSchrift(fuellung: string | undefined | null, name: string): { klasse: string; stil: Record<string, string> } {
  const s = schriftAufFuellung(fuellung);
  if (!s) return { klasse: '', stil: {} };
  return { klasse: s === SCHRIFT.hell ? ' schrift-eigen schrift-hell' : ' schrift-eigen', stil: { [name]: s } };
}
/** M621: Denselben Farbton kräftiger: die Spanne der Kanäle auf `spanne` dehnen, höchstens fünffach (Grau bleibt Grau) */
const satter = (c: Rgb, spanne: number, hoechstens = 5): Rgb => {
  const m = Math.max(...c); const s = Math.max(1, Math.min(hoechstens, spanne / Math.max(1, m - Math.min(...c))));
  return c.map((x) => Math.max(0, m - (m - x) * s)) as Rgb;
};
/** M621: So hell ist eine Form im Dunkeln höchstens (Leuchtdichte) — einen Hauch ruhiger als die Haftnotizen dort (M338) */
const NACHT_PAPIER = 0.54;
/**
 * M621: Eine helle Füllung, wie sie im Dunkeln erscheint: bis zum Papier der Nacht abgedunkelt und dabei etwas satter,
 * sonst bliebe von fast weißem Pastell nur Grau. Dunklere Farben: `null` (sie bleiben, wie sie sind). In JS, weil Chromium
 * bei so blassen Farben in `oklch(from …)` den Farbton verliert (Hellblau wurde Rosa).
 */
export function nachtPapier(farbe: string | undefined | null): string | null {
  const f = farbeZuRgb(farbe); const l = f ? leuchtdichte(f) : 0;
  if (!f || l <= NACHT_PAPIER) return null;
  const t = Math.min(1, (l - NACHT_PAPIER) / 0.12);
  const s = mischen(satter(f, 52), f, t);
  let lo = 0; let hi = 1;
  for (let i = 0; i < 12; i += 1) { const m = (lo + hi) / 2; if (leuchtdichte(s.map((x) => x * m) as Rgb) < NACHT_PAPIER) lo = m; else hi = m; }
  return rgbZuHex(s.map((x) => x * lo) as Rgb);
}
/** M621: Ton eines getönten Rahmens im Dunkeln (liegt dort nur als Hauch auf dem Grund, `--nacht-rahmen-anteil`) */
export const nachtTon = (farbe: string): string => { const f = farbeZuRgb(farbe); return f ? rgbZuHex(satter(f, 130)) : farbe; };

/** M515: Schrift einer Prozess-Form nach ihrer Füllung (`--shape-schrift`); M621: dazu ihre Fassung im Dunkeln */
export const formSchrift = (fuellung: string | undefined | null) => {
  const r = flaechenSchrift(fuellung, '--shape-schrift'); const n = nachtPapier(fuellung);
  return n ? { ...r, stil: { ...r.stil, '--shape-nacht': n } } : r;
};
/** M515: Schrift einer Notiz in eigener Farbe (`--notiz-schrift`) */
export const notizSchrift = (hex: string | undefined | null) => flaechenSchrift(hex, '--notiz-schrift');

/** Dieselbe Entscheidung als Farbwert (für Messungen und Fälle ohne CSS-Variablen) */
export function lesbareSchriftRgb(flaeche: Rgb): Rgb { return SCHRIFT_RGB[schriftArt(flaeche)]; }

/**
 * Eine farbige Schrift (Nutzerfarbe, Palettenfarbe) auf `grund` lesbar machen, ohne den Farbton zu verlieren:
 * Reicht der Kontrast nicht, wird die Farbe in kleinen Schritten zu Schwarz (heller Grund) bzw. zu Weiß
 * (dunkler Grund) gemischt, bis sie ≥ `grenze` hat. Liefert Hex.
 */
export function farbeAlsSchrift(farbe: string, grund: string | string[], grenze = GRENZE): string {
  const f = farbeZuRgb(farbe);
  // Mehrere Gründe (z. B. Menü- und Kartenfläche): die Schrift muss auf jedem lesbar sein
  const gruende = (Array.isArray(grund) ? grund : [grund]).map(farbeZuRgb).filter((g): g is Rgb => !!g);
  if (!f || !gruende.length) return farbe;
  const reicht = (c: Rgb) => gruende.every((g) => kontrast(c, g) >= grenze);
  if (reicht(f)) return farbe;
  const hellerGrund = gruende.reduce((s, g) => s + leuchtdichte(g), 0) / gruende.length > 0.18;
  const ziel = hellerGrund ? SCHWARZ : HELL;
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mischen(ziel, f, t);
    if (reicht(c)) return rgbZuHex(c);
  }
  return rgbZuHex(ziel);
}

/** Ob eine (berechnete) Schriftfarbe hell ist — dann gehört eine Marke darunter dunkel, nicht weiß */
export const istHell = (farbe: string) => { const c = farbeZuRgb(farbe); return !!c && leuchtdichte(c) > 0.18; };

// ---------- Thema beobachten (Hell/Dunkel wechselt zur Laufzeit) ----------
const themaJetzt = () => (typeof document === 'undefined' ? 'light' : document.documentElement.dataset.theme ?? 'light');
function themaAbonnieren(neu: () => void) {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return () => {};
  const mo = new MutationObserver(neu);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}
/** Aktuelles Thema ('light' | 'dark'); die Komponente zeichnet neu, sobald es wechselt */
export const useThema = () => useSyncExternalStore(themaAbonnieren, themaJetzt, () => 'light');
