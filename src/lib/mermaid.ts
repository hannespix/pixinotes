// Mermaid als KOMPLETT-Bundle einbetten (M90): Die normale ESM-Variante lädt
// Diagrammtypen (Mindmap, Kreis, Status …) zur Laufzeit als gehashte Chunks
// nach — nach jedem Deploy existieren die alten Chunk-Namen nicht mehr, und
// laufende/PWA-gecachte Sitzungen bekommen beim Vorlagen-Klick „Failed to
// fetch dynamically imported module" (User-Screenshots).
//
// Deshalb: das IIFE-Vollbundle als ROHTEXT mitliefern (?raw) und beim ersten
// Bedarf als klassisches <script> injizieren. Warum nicht einfach importieren?
// Das IIFE endet mit `globalThis.__esbuild_esm_mermaid_nm…` — als ES-Modul
// gebündelt ist diese var aber modul-scoped statt global und der Zugriff
// crasht. Als klassisches Script sind var-Deklarationen global, genau wie
// vom Bundle erwartet.
//
// M321: Der Rohtext (3,5 MB — mehr als die halbe App) kommt erst, wenn
// wirklich ein Diagramm gebraucht wird: EIN dynamischer Import, EINE Datei,
// die nach dem Laden wie bisher synchron ausgeführt wird. Boards ohne
// Diagramme laden so beim Start weniger als die Hälfte. Fehlt die Datei nach
// einem Deploy (alte Sitzung, neue Chunk-Namen), lädt main.tsx die Seite
// einmal neu (vite:preloadError) — der Stand liegt ohnehin im Speicher.
// In der Ein-Datei-Fassung ist der Import eingebettet, nichts wird nachgeladen.
import kalamWoff2 from '../assets/kalam-latin.woff2?inline';
import { askAi } from './ai';
import { farbeZuRgb, kontrast, leuchtdichte, mischen, rgbZuHex, tokenFarbe, type Rgb } from './lesbareSchrift';

type MermaidApi = typeof import('mermaid').default;

let initializedTheme: string | null = null;
let laden: Promise<MermaidApi> | null = null;

function ensureLoaded(): Promise<MermaidApi> {
  const w = globalThis as unknown as { mermaid?: MermaidApi };
  if (w.mermaid) return Promise.resolve(w.mermaid);
  if (!laden) {
    laden = import('mermaid/dist/mermaid.min.js?raw').then(({ default: mermaidSource }) => {
      if (!w.mermaid) {
        const s = document.createElement('script');
        s.textContent = mermaidSource;
        document.head.appendChild(s); // führt synchron aus und setzt globalThis.mermaid
        s.remove();
      }
      return w.mermaid!;
    }).catch((e) => { laden = null; throw e; });
  }
  return laden;
}

/** Promise-API beibehalten (Karte + Presenter-Folien nutzen sie bereits) */
export async function getMermaid(): Promise<MermaidApi> {
  const m = await ensureLoaded();
  // Theme folgt dem App-Design; bei Wechsel neu initialisieren (dark ⇄ neutral)
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'neutral';
  if (theme !== initializedTheme) {
    // M519: suppressErrorRendering — bei kaputtem Code hängte mermaid sonst eine „Syntax error in text"-Grafik
    // ans Ende des Dokuments und ließ sie dort; die Karte zeigt den Fehler selbst (Fehler-Chip).
    m.initialize({ startOnLoad: false, theme, securityLevel: 'strict', suppressErrorRendering: true });
    initializedTheme = theme;
  }
  return m;
}

/**
 * M519: Was ein gescheiterter `render(id, …)` im Dokument zurücklässt, wegräumen. mermaid hängt sein Arbeits-Element
 * (`d<id>`, darin das SVG `<id>`) an `document.body` und entfernt es nur nach Erfolg. Je ungültigem Zwischenstand im
 * Code-Editor blieb so eines stehen: Das Dokument wurde höher als das Fenster, die Fehlergrafik rutschte ins Bild,
 * sobald etwas das Dokument rollte, und stand im Ausdruck. Sicherheitsnetz zu `suppressErrorRendering` oben.
 */
export function mermaidResteWeg(renderId: string): void {
  for (const id of [`d${renderId}`, `i${renderId}`, renderId]) {
    const el = document.getElementById(id);
    if (!el) continue;
    // nur, was lose am Dokument hängt — nie das angezeigte Diagramm einer Karte
    if (el.parentElement === document.body) el.remove();
    else if (el.parentElement?.parentElement === document.body && el.parentElement.id === `d${renderId}`) el.parentElement.remove();
  }
}

// ---------------------------------------------------------------------------
// M535: Diagramme abseits des Board-Dokuments zeichnen.
//
// mermaid misst beim Zeichnen: Es hängt sein Arbeits-Element an `document.body`, setzt Schritt für Schritt Kästen und
// Beschriftungen ein und liest ihre Maße (einhängen, messen, einhängen …). Im Board-Dokument macht jedes eingehängte
// Element über die `:has()`-Regeln den Stil des GANZEN Dokuments ungültig — beim Öffnen eines Boards mit neun
// Diagrammen gemessen 180 Stil-Rechnungen über rund 27 000 Elemente (M525, Grenzen; derselbe Mechanismus wie M491).
// Jetzt zeichnet mermaid in einem unsichtbaren Rahmen (iframe, gleiche Herkunft) mit einem eigenen, winzigen
// Dokument; nur das fertige SVG kommt in die Karte. Damit es dort genauso aussieht wie bisher, misst der Rahmen unter
// denselben Bedingungen: dieselben Stylesheets, dieselben Merkmale an <html> und <body>, dieselbe Fenstergröße und die
// Handschrift (Kalam). Geht etwas schief (kein Rahmen möglich), zeichnet mermaid wie bisher im Board-Dokument.
type Rahmen = { win: Window & { mermaid?: MermaidApi }; doc: Document; stil: HTMLStyleElement; blaetter: string; theme: string | null; el: HTMLIFrameElement; schriften: Set<string>; laden: Promise<unknown> };
let rahmen: Promise<Rahmen> | null = null;

function rahmenHolen(): Promise<Rahmen> {
  if (!rahmen) {
    rahmen = import('mermaid/dist/mermaid.min.js?raw').then(({ default: quelle }) => {
      const el = document.createElement('iframe');
      el.setAttribute('aria-hidden', 'true');
      el.tabIndex = -1;
      el.title = 'Diagramm-Werkstatt';
      el.dataset.mermaidWerkstatt = '';
      el.style.cssText = 'position:fixed;top:0;left:-30000px;border:0;visibility:hidden;pointer-events:none;contain:strict';
      document.body.appendChild(el);   // einmal je Sitzung
      const win = el.contentWindow as (Window & { mermaid?: MermaidApi }) | null;
      const doc = el.contentDocument;
      if (!win || !doc) throw new Error('mermaid-rahmen');
      doc.open(); doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>'); doc.close();
      const stil = doc.createElement('style');
      doc.head.appendChild(stil);
      const s = doc.createElement('script');
      s.textContent = quelle;
      doc.head.appendChild(s);   // läuft im Rahmen und setzt dort `mermaid`
      s.remove();
      if (!win.mermaid) throw new Error('mermaid-rahmen-leer');
      return { win, doc, stil, blaetter: '', theme: null, el, schriften: new Set<string>(), laden: Promise.resolve() };
    }).catch((e) => { rahmen = null; throw e; });
  }
  return rahmen;
}

/** Messbedingungen des Board-Dokuments in den Rahmen übernehmen (nur, was sich geändert hat) */
function bedingungenAbgleichen(r: Rahmen): void {
  const blaetter = Array.from(document.styleSheets);
  const kennung = blaetter.map((b) => `${b.href ?? 'inline'}:${(() => { try { return b.cssRules.length; } catch { return -1; } })()}`).join('|');
  if (kennung !== r.blaetter) {
    let css = '';
    for (const b of blaetter) {
      // Adressen in url(…) gelten relativ zum Stylesheet (Schriften liegen neben der CSS-Datei) — im Rahmen steht der
      // Text in einem <style>, also absolut machen; sonst lädt die Schrift dort nicht und gemessen wird die Ersatzschrift
      const basis = b.href ?? document.baseURI;
      const absolut = (t: string) => t.replace(/url\((["']?)([^"')]+)\1\)/g, (ganz, q: string, u: string) => {
        if (/^(data:|blob:|[a-z][a-z0-9+.-]*:|#)/i.test(u)) return ganz;
        try { return `url(${q}${new URL(u, basis).href}${q})`; } catch { return ganz; }
      });
      try { for (const regel of Array.from(b.cssRules)) css += `${absolut(regel.cssText)}\n`; } catch { /* fremdes Blatt */ }
    }
    r.stil.textContent = css;
    r.blaetter = kennung;
  }
  const kopieren = (von: Element, nach: Element) => {
    for (const a of Array.from(nach.attributes)) if (!von.hasAttribute(a.name)) nach.removeAttribute(a.name);
    for (const a of Array.from(von.attributes)) if (nach.getAttribute(a.name) !== a.value) nach.setAttribute(a.name, a.value);
  };
  kopieren(document.documentElement, r.doc.documentElement);
  kopieren(document.body, r.doc.body);
  const w = `${window.innerWidth}px`; const h = `${window.innerHeight}px`;
  if (r.el.style.width !== w) r.el.style.width = w;
  if (r.el.style.height !== h) r.el.style.height = h;
}

/**
 * Schriften, die das Board-Dokument geladen hat, auch im Rahmen laden, bevor gemessen wird. Manche Diagramme (etwa
 * Sequenzen) messen Text in der Schrift der Seite; ohne geladene Schrift misst der Rahmen die Ersatzschrift (gemessen:
 * 4 Punkte Unterschied in der Höhe).
 */
async function schriftenLaden(r: Rahmen): Promise<void> {
  const neu: string[] = [];
  document.fonts.forEach((f) => {
    if (f.status !== 'loaded') return;
    const name = `${f.style === 'normal' ? '' : `${f.style} `}${String(f.weight).split(' ')[0]} 16px "${f.family.replace(/["']/g, '')}"`;
    if (!r.schriften.has(name)) { r.schriften.add(name); neu.push(name); }
  });
  // Gemeinsames Versprechen: Zeichnen mehrere Diagramme zugleich, warten alle auf dieselben Schriften (mermaid merkt sich
  // gemessene Textgrößen – einmal mit Ersatzschrift gemessen, bliebe es dabei)
  if (neu.length) r.laden = Promise.all([r.laden, ...neu.map((n) => r.doc.fonts.load(n).catch(() => []))]);
  await r.laden;
}

/** Reste eines Zeichenversuchs im Rahmen wegräumen (wie mermaidResteWeg im Board-Dokument) */
function rahmenReste(doc: Document, renderId: string): void {
  for (const id of [`d${renderId}`, `i${renderId}`, renderId]) doc.getElementById(id)?.remove();
}

/**
 * Ein Diagramm zeichnen und das SVG als Text liefern — im Rahmen, sonst wie bisher im Board-Dokument. Wirft bei
 * ungültigem Code (wie `mermaid.render`). `source` kommt aus buildMermaidSource.
 */
export async function mermaidZeichnen(renderId: string, source: string): Promise<string> {
  let r: Rahmen | null = null;
  try { r = await rahmenHolen(); } catch { r = null; }
  if (!r || !r.win.mermaid) {
    const m = await getMermaid();
    if (/Kalam/.test(source)) await preloadHandFont();
    return (await m.render(renderId, source)).svg;
  }
  // Handschrift: erst im Board-Dokument anmelden (das Stylesheet kommt so mit in den Rahmen), dort laden
  const hand = /Kalam/.test(source);
  if (hand) await preloadHandFont();
  bedingungenAbgleichen(r);
  await schriftenLaden(r);
  const m = r.win.mermaid;
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'neutral';
  if (theme !== r.theme) {
    m.initialize({ startOnLoad: false, theme, securityLevel: 'strict', suppressErrorRendering: true });
    r.theme = theme;
  }
  try {
    return (await m.render(renderId, source)).svg;
  } finally {
    rahmenReste(r.doc, renderId);
  }
}

// ---------------------------------------------------------------------------
// Farbschemata (M91): pro Diagramm wählbar, hell/dunkel je eigene Werte.
// Umgesetzt als init-Direktive (theme base + themeVariables) — der Code der
// Karte bleibt sauber, der Stil liegt als eigenes Datenfeld daneben.
export const MERMAID_STYLES: Record<string, { label: string; dot: string; light: Record<string, string>; dark: Record<string, string> }> = {
  blau: {
    label: 'Blau', dot: '#4a7dbd',
    light: { primaryColor: '#dbe9f8', primaryBorderColor: '#4a7dbd', primaryTextColor: '#1c3350', lineColor: '#4a7dbd', secondaryColor: '#eef4fb', tertiaryColor: '#f6f9fd' },
    dark: { primaryColor: '#243b57', primaryBorderColor: '#6fa3dd', primaryTextColor: '#dce9f8', lineColor: '#6fa3dd', secondaryColor: '#1d2c40', tertiaryColor: '#182433' },
  },
  gruen: {
    label: 'Grün', dot: '#4d8f5a',
    light: { primaryColor: '#ddf0e0', primaryBorderColor: '#4d8f5a', primaryTextColor: '#1e3a25', lineColor: '#4d8f5a', secondaryColor: '#edf7ef', tertiaryColor: '#f6fbf7' },
    dark: { primaryColor: '#25422b', primaryBorderColor: '#72b981', primaryTextColor: '#dcf0e0', lineColor: '#72b981', secondaryColor: '#1d3322', tertiaryColor: '#18281c' },
  },
  bernstein: {
    label: 'Bernstein', dot: '#c08a2d',
    light: { primaryColor: '#faeecf', primaryBorderColor: '#c08a2d', primaryTextColor: '#4a3510', lineColor: '#c08a2d', secondaryColor: '#fcf5e3', tertiaryColor: '#fefaf1' },
    dark: { primaryColor: '#4a3a17', primaryBorderColor: '#dfa94a', primaryTextColor: '#f8ecd0', lineColor: '#dfa94a', secondaryColor: '#3a2e14', tertiaryColor: '#2c2310' },
  },
  violett: {
    label: 'Violett', dot: '#7d5bb8',
    light: { primaryColor: '#e9e1f7', primaryBorderColor: '#7d5bb8', primaryTextColor: '#32234f', lineColor: '#7d5bb8', secondaryColor: '#f2edfa', tertiaryColor: '#f9f6fd' },
    dark: { primaryColor: '#3a2b57', primaryBorderColor: '#a181e0', primaryTextColor: '#e9e1f7', lineColor: '#a181e0', secondaryColor: '#2d2244', tertiaryColor: '#231a35' },
  },
  kontrast: {
    label: 'Kontrast', dot: '#2b2a27',
    light: { primaryColor: '#ffffff', primaryBorderColor: '#2b2a27', primaryTextColor: '#111111', lineColor: '#2b2a27', secondaryColor: '#f0f0f0', tertiaryColor: '#fafafa' },
    dark: { primaryColor: '#111111', primaryBorderColor: '#e8e5df', primaryTextColor: '#f4f2ee', lineColor: '#e8e5df', secondaryColor: '#1f1f1f', tertiaryColor: '#181818' },
  },
};

// ---------------------------------------------------------------------------
// Handschrift zum handDrawn-Look (M96): „Kalam" (© Indian Type Foundry,
// SIL Open Font License 1.1), latin-Subset als data:-URL eingebettet —
// offline/PWA-sicher, keine Nachlade-Chunks (Lehre aus M90).
// BEWUSST ohne Anführungszeichen um die Namen: mermaids %%{init}%%-Parser
// ersetzte einfache Anführungszeichen durch doppelte und verwarf dadurch die
// GANZE Direktive (Look + Farben tot, Audit M98) — und auch im Frontmatter
// bleiben unquotierte CSS-Familiennamen die robusteste Form.
const HAND_FONT = 'Kalam, Segoe Print, Comic Sans MS, cursive';
let handFontInjected = false;

/** @font-face einmalig injizieren und die Schrift VOR dem Rendern laden —
 *  mermaid misst Textbreiten; mit Fallback-Metriken liefen Beschriftungen
 *  sonst aus den handgezeichneten Kästen. */
export function preloadHandFont(): Promise<unknown> {
  if (!handFontInjected) {
    handFontInjected = true;
    const s = document.createElement('style');
    s.textContent = `@font-face { font-family: 'Kalam'; font-style: normal; font-weight: 400; font-display: swap; src: url(${kalamWoff2}) format('woff2'); }`;
    document.head.appendChild(s);
  }
  try {
    return document.fonts.load('16px Kalam').catch(() => undefined);
  } catch {
    return Promise.resolve();
  }
}

/** Hexfarben mischen (t=0 → a, t=1 → b) — für abgeleitete Reihenfarben */
function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [ar, ag, ab] = p(a);
  const [br, bg, bb] = p(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(ar, br)}${c(ag, bg)}${c(ab, bb)}`;
}

// ---------------------------------------------------------------------------
// M582: Reihenfarben, die man sieht. Mermaid malt Balken, Linien und Tortenstücke im neutralen Thema fast weiß
// (Balken #eee auf Weiß 1,2:1, Linie #6bb8e4 2,2:1, Tortenstücke #f4f4f4 mit 70 % Deckkraft), im dunklen Thema die
// Tortenstücke fast schwarz auf dem dunklen Grund; die Farbschemata (M91) gaben Kreis und xychart Pastelltöne, das
// xychart im Dunkeln sogar eine helle Fläche mit heller Schrift. Jetzt gilt für jede Reihe: ≥ 3:1 gegen jeden Grund,
// auf dem die Karte stehen kann (Board, Karte, Folie), und die Prozentzahl darauf ≥ 4,5:1.

/** Schrift auf einem Tortenstück: Weiß im Hellen, die dunkle Kartenschrift im Dunkeln */
const AUF_REIHE_HELL: Rgb = [255, 255, 255];
const AUF_REIHE_DUNKEL: Rgb = [22, 25, 30];

type Reihenrahmen = { dunkel: boolean; gruende: Rgb[]; schrift: Rgb; ink: string; leise: string };
function reihenrahmen(dunkel: boolean): Reihenrahmen {
  const gruende = ['--bg', '--surface-card', '--surface'].map((t) => farbeZuRgb(tokenFarbe(t, dunkel ? '#141618' : '#ffffff'))!);
  return {
    dunkel, gruende, schrift: dunkel ? AUF_REIHE_DUNKEL : AUF_REIHE_HELL,
    ink: tokenFarbe('--ink', dunkel ? '#e9ebee' : '#16191e'), leise: tokenFarbe('--muted', dunkel ? '#a3aab5' : '#5a616d'),
  };
}
const reichtReihe = (c: Rgb, r: Reihenrahmen) => r.gruende.every((g) => kontrast(c, g) >= 3) && kontrast(c, r.schrift) >= 4.5;
/** Farbton behalten, nur so weit abdunkeln (hell) bzw. aufhellen (dunkel), bis die Reihe die Grenzen hält */
function reiheHaelt(c: Rgb, r: Reihenrahmen): Rgb {
  if (reichtReihe(c, r)) return c;
  const ziel: Rgb = r.dunkel ? [255, 255, 255] : [0, 0, 0];
  for (let t = 0.05; t <= 1.0001; t += 0.05) { const m = mischen(ziel, c, t); if (reichtReihe(m, r)) return m; }
  return ziel;
}
/** Farbe mit Farbton `c` auf die Leuchtdichte `ziel` bringen (zu Schwarz bzw. Weiß gemischt) */
function aufLeuchte(c: Rgb, ziel: number): Rgb {
  const zuWeiss = leuchtdichte(c) < ziel;
  let lo = 0; let hi = 1;
  for (let i = 0; i < 18; i += 1) {
    const t = (lo + hi) / 2; const l = leuchtdichte(mischen(zuWeiss ? [255, 255, 255] : [0, 0, 0], c, t));
    if (zuWeiss ? l < ziel : l > ziel) lo = t; else hi = t;
  }
  return mischen(zuWeiss ? [255, 255, 255] : [0, 0, 0], c, hi);
}
/** Ohne Farbschema: die sechs Reihen-Tokens (--diagramm-1…6), nachgeprüft */
function standardReihen(r: Reihenrahmen): string[] {
  const ersatz = r.dunkel ? ['#8eabff', '#f0a35e', '#4cc38a', '#b48cf2', '#f07fa0', '#a3aab5'] : ['#456de0', '#b0531a', '#23794d', '#7a4cc2', '#bb3a62', '#5f6672'];
  return ersatz.map((e, i) => rgbZuHex(reiheHaelt(farbeZuRgb(tokenFarbe(`--diagramm-${i + 1}`, e))!, r)));
}
/** Mit Farbschema: eine Helligkeitsleiter im Farbton des Schemas — sechs Stufen innerhalb der erlaubten Spanne */
function leiterReihen(akzent: string, r: Reihenrahmen): string[] {
  const c = farbeZuRgb(akzent) ?? [79, 124, 255];
  // Spanne der Leuchtdichte, in der eine Reihe beide Grenzen hält (an Grau gemessen; danach jede Stufe nachgeprüft)
  const ok: number[] = [];
  for (let l = 0.01; l <= 0.95; l += 0.01) if (reichtReihe(aufLeuchte(c, l), r)) ok.push(l);
  if (!ok.length) return standardReihen(r);
  // Nicht bis Schwarz (hell) bzw. Weiß (dunkel): dort verliert die Stufe ihren Farbton
  const lo = r.dunkel ? ok[0] : Math.max(ok[0], 0.03); const hi = r.dunkel ? Math.min(ok[ok.length - 1], 0.7) : ok[ok.length - 1];
  // Erste Stufe = der kräftigste Ton an der Grenze zum Grund (hell: die hellste erlaubte, dunkel: die dunkelste
  // erlaubte), danach weit auseinander: die ersten drei (Balken und zwei Linien im xychart) über die ganze Spanne,
  // Nachbarstücke im Kreis mindestens 0,4 der Spanne
  const stufen = [0, 0.55, 1, 0.25, 0.8, 0.4];
  return stufen.map((s) => rgbZuHex(reiheHaelt(aufLeuchte(c, r.dunkel ? lo + (hi - lo) * s : hi - (hi - lo) * s), r)));
}
/** Variablen für Kreis und xychart aus den Reihenfarben */
function reihenVars(reihen: string[], r: Reihenrahmen, ink = r.ink, linie = r.leise): Record<string, unknown> {
  const auf = rgbZuHex(r.schrift);
  const grund = rgbZuHex(r.gruende[0]);
  const v: Record<string, unknown> = {};
  for (let i = 0; i < 12; i += 1) v[`pie${i + 1}`] = reihen[i % reihen.length];
  // volle Deckkraft (vorher 0,7: die Fläche mischte sich mit dem Grund), Trennlinie in der Farbe des Grunds
  v.pieOpacity = '1';
  v.pieStrokeColor = grund; v.pieStrokeWidth = '2px';
  v.pieOuterStrokeColor = grund; v.pieOuterStrokeWidth = '1px';
  v.pieSectionTextColor = auf; v.pieTitleTextColor = ink; v.pieLegendTextColor = ink;
  v.xyChart = {
    backgroundColor: 'transparent', titleColor: ink, dataLabelColor: ink, legendTextColor: ink,
    xAxisTitleColor: ink, xAxisLabelColor: ink, xAxisTickColor: linie, xAxisLineColor: linie,
    yAxisTitleColor: ink, yAxisLabelColor: ink, yAxisTickColor: linie, yAxisLineColor: linie,
    plotColorPalette: reihen.join(','),
  };
  return v;
}
/** M618: Ecken der Kästen wie an den Karten des Designs (Entscheidungen, Kreise und Zylinder haben kein rect), Äste der
 *  Mindmap als ruhige Linien statt fingerdicker Balken. */
function ruheCss(): string {
  const r = Math.min(8, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--r')) || 0);
  const css = `.node rect.basic, .mindmap-node rect, rect.actor, rect.task, .cluster rect { rx: ${r}px; ry: ${r}px; } .edge.section-edge-0, [class*=section-edge-] { stroke-width: 2.5px !important; }`;
  return css;
}

/** Vollständiger Variablen-Satz eines Farbschemas für ALLE Diagrammtypen:
 *  flowchart/state/sequence (primary…), Kreis (pie1…), Zeitstrahl/Journey
 *  (cScale…), Quadrant und Gantt. Vorher deckten die Schemata nur die
 *  primary-Variablen ab — Kreis & Co. blieben in Standardfarben (Audit M98). */
function fullVars(base: Record<string, string>, accent: string, dark: boolean): Record<string, unknown> {
  const bg = dark ? '#16150f' : '#ffffff';
  const ink = base.primaryTextColor;
  // 8 abgeleitete Reihenfarben rund um den Akzent — hell/dunkel gestaffelt
  const series = [
    base.primaryColor,
    mixHex(accent, bg, 0.55),
    base.secondaryColor,
    mixHex(accent, bg, 0.25),
    base.tertiaryColor,
    mixHex(accent, ink, 0.3),
    mixHex(accent, bg, 0.72),
    mixHex(accent, ink, 0.5),
  ];
  const v: Record<string, unknown> = { ...base };
  series.forEach((c, i) => {
    v[`pie${i + 1}`] = c;
    v[`cScale${i}`] = c;
    v[`cScaleLabel${i}`] = ink;
  });
  // M582: Kreis und xychart bekommen kräftige Stufen im Farbton des Schemas statt der Pastelltöne
  const rr = reihenrahmen(dark);
  Object.assign(v, reihenVars(leiterReihen(accent, rr), rr, ink, base.primaryBorderColor));
  // Quadrant
  v.quadrant1Fill = series[1];
  v.quadrant2Fill = base.tertiaryColor;
  v.quadrant3Fill = base.secondaryColor;
  v.quadrant4Fill = series[6];
  v.quadrant1TextFill = ink;
  v.quadrant2TextFill = ink;
  v.quadrant3TextFill = ink;
  v.quadrant4TextFill = ink;
  v.quadrantPointFill = accent;
  v.quadrantPointTextFill = ink;
  v.quadrantXAxisTextFill = ink;
  v.quadrantYAxisTextFill = ink;
  v.quadrantTitleFill = ink;
  v.quadrantInternalBorderStrokeFill = base.primaryBorderColor;
  v.quadrantExternalBorderStrokeFill = base.primaryBorderColor;
  // Gantt
  v.sectionBkgColor = base.secondaryColor;
  v.sectionBkgColor2 = base.tertiaryColor;
  v.altSectionBkgColor = bg;
  v.taskBkgColor = base.primaryColor;
  v.taskBorderColor = base.primaryBorderColor;
  v.taskTextColor = ink;
  v.taskTextOutsideColor = ink;
  v.activeTaskBkgColor = mixHex(accent, bg, 0.45);
  v.activeTaskBorderColor = accent;
  v.doneTaskBkgColor = mixHex(accent, bg, 0.75);
  v.doneTaskBorderColor = base.primaryBorderColor;
  v.todayLineColor = accent;
  return v;
}

/**
 * M618: Ohne Farbschema zeichnet ein Diagramm wie der Rest von PixiNotes. Mermaids „neutral"/„dark" malte graue Kästen in
 * Arial — auf dem Board sah das nach einem anderen Programm aus. Jetzt kommen Flächen, Linien, Schrift und ein leiser
 * Akzentton aus den Tokens des Dokuments, also je Design und Hell/Dunkel. Konturen ≥ 3:1 auf jedem Grund, Schrift --ink.
 */
function ruheVars(dark: boolean): Record<string, unknown> {
  const r = reihenrahmen(dark);
  const papier = farbeZuRgb(tokenFarbe('--surface-card', dark ? '#21252a' : '#ffffff'))!;
  const mitGrund = (c: Rgb, grenze: number) => {
    for (let t = 0; t < 1; t += 0.05) { const m = mischen(dark ? [255, 255, 255] : [0, 0, 0], c, t); if (r.gruende.every((g) => kontrast(m, g) >= grenze)) return m; }
    return c;
  };
  const akzent = mitGrund(farbeZuRgb(tokenFarbe('--accent', '#4f7cff'))!, 3.05);
  const linie = rgbZuHex(mitGrund(farbeZuRgb(r.leise) ?? [90, 97, 109], 3.05));
  const ton = (c: Rgb, t: number) => rgbZuHex(mischen(c, papier, t));
  const grau = farbeZuRgb(linie)!;
  const flaeche = ton(akzent, dark ? 0.2 : 0.1);
  const base = {
    primaryColor: flaeche, primaryBorderColor: rgbZuHex(akzent), primaryTextColor: r.ink, lineColor: linie,
    secondaryColor: ton(grau, dark ? 0.16 : 0.09), tertiaryColor: ton(grau, dark ? 0.08 : 0.04),
  };
  const reihen = standardReihen(r);
  const v: Record<string, unknown> = { ...fullVars(base, base.primaryBorderColor, dark), ...reihenVars(reihen, r) };
  Object.assign(v, {
    darkMode: dark, background: rgbZuHex(papier), mainBkg: flaeche, nodeTextColor: r.ink, textColor: r.ink, titleColor: r.ink,
    secondaryTextColor: r.ink, tertiaryTextColor: r.ink, secondaryBorderColor: linie, tertiaryBorderColor: linie,
    clusterBkg: base.tertiaryColor, clusterBorder: ton(grau, 0.45), edgeLabelBackground: rgbZuHex(papier),
    noteBkgColor: base.secondaryColor, noteBorderColor: ton(grau, 0.55), noteTextColor: r.ink,
    actorLineColor: linie, signalColor: r.ink, signalTextColor: r.ink, labelBoxBkgColor: base.secondaryColor, labelBoxBorderColor: linie,
    altSectionBkgColor: rgbZuHex(papier), gridColor: ton(grau, 0.35), relationColor: linie, relationLabelBackground: rgbZuHex(papier),
    critBkgColor: ton(farbeZuRgb(reihen[4])!, 0.3), critBorderColor: reihen[4],
  });
  // Äste der Mindmap, Abschnitte des Zeitstrahls: dieselben sechs Farben wie in den Karten, stark verdünnt
  for (let i = 0; i < 12; i += 1) {
    v[`cScale${i}`] = ton(farbeZuRgb(reihen[i % 6])!, dark ? 0.26 : 0.14);
    v[`cScaleLabel${i}`] = r.ink;
    v[`cScalePeer${i}`] = ton(farbeZuRgb(reihen[i % 6])!, 0.6);
    v[`cScaleInv${i}`] = reihen[i % 6];
    if (i < 8) { v[`git${i}`] = reihen[i % 6]; v[`gitBranchLabel${i}`] = rgbZuHex(r.schrift); }
  }
  return v;
}
/** M618: Schrift der App. Namen mit Bindestrich (system-ui, sans-serif) lässt mermaids Prüfung der Variablen nicht durch */
const ERSATZ = 'Arial';
function appSchrift(): string {
  const n = getComputedStyle(document.body).fontFamily.split(',').map((x) => x.replace(/["']/g, '').trim()).filter((x) => /^[\w ]+$/.test(x));
  return n.slice(0, 4).concat(ERSATZ).join(', ');
}

/** Vollständige Render-Quelle: Stil/Look als YAML-Frontmatter + Code.
 *  Frontmatter statt %%{init}%%-Direktive: der Direktiven-Parser stolpert
 *  über Anführungszeichen im JSON und verwirft dann ALLES still (M98). */
export function buildMermaidSource(code: string, style?: string, look?: string): string {
  const dark = document.documentElement.dataset.theme === 'dark';
  const cfg: Record<string, unknown> = {};
  const s = style ? MERMAID_STYLES[style] : undefined;
  if (s) {
    cfg.theme = 'base';
    const base = dark ? s.dark : s.light;
    cfg.themeVariables = fullVars(base, dark ? base.primaryBorderColor : s.dot, dark);
  } else if (!/^\s*%%\{\s*init[\s\S]*?\btheme['"]?\s*:/m.test(code)) {
    // Wählt der Code selbst ein Thema (`%%{init: {'theme': …}}%%`), gilt nur das — unsere Farben mischten sich sonst hinein
    cfg.theme = 'base';
    cfg.themeVariables = ruheVars(dark);
    cfg.themeCSS = ruheCss();
  }
  if (look === 'hand') {
    cfg.look = 'handDrawn';
    cfg.fontFamily = HAND_FONT;
    if (cfg.themeVariables) (cfg.themeVariables as Record<string, unknown>).fontFamily = HAND_FONT;
  } else if (cfg.themeVariables) {
    cfg.fontFamily = appSchrift();
    (cfg.themeVariables as Record<string, unknown>).fontFamily = cfg.fontFamily;
  }
  if (Object.keys(cfg).length === 0) return code;
  // Bringt der Code schon eigene Frontmatter mit Einstellungen mit, gelten die; nur mit `title:` kommen unsere dazu
  const vorspann = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(code);
  if (vorspann && !/^\s*(config|theme)\s*:/m.test(vorspann[1])) return code.replace(/^\s*---\r?\n/, () => `---\nconfig: ${JSON.stringify(cfg)}\n`);
  if (/^\s*---/.test(code)) return code;
  // JSON ist gültiges YAML (Flow-Stil) — robust gegen Sonderzeichen
  return `---\nconfig: ${JSON.stringify(cfg)}\n---\n${code}`;
}

/** ```-Zäune und Geplauder aus KI-Antworten entfernen — es zählt nur der Code */
function stripFences(raw: string): string {
  const fenced = raw.match(/```(?:mermaid)?\s*([\s\S]*?)```/);
  return (fenced ? fenced[1] : raw).trim();
}

/** KI-Diagramm (M91): Beschreibung/Anweisung → validierter Mermaid-Code.
 *  Ungültige Antworten werden EINMAL mit der Fehlermeldung zur Reparatur
 *  zurückgegeben (gleiches Muster wie der JSON-Reparatur-Retry, M42). */
export async function aiMermaid(instruction: string, currentCode: string): Promise<string> {
  const hasCode = currentCode.trim().length > 0;
  const prompt = [
    'Du bist Experte für Mermaid-Diagramme (Version 11).',
    hasCode
      ? `Ändere das folgende Mermaid-Diagramm gemäß der Anweisung.\nAktueller Code:\n\`\`\`mermaid\n${currentCode}\n\`\`\``
      : 'Erstelle ein Mermaid-Diagramm gemäß der Beschreibung. Wähle selbst den passendsten Typ (flowchart TD, sequenceDiagram, gantt, mindmap, pie, stateDiagram-v2, timeline, quadrantChart).',
    `Anweisung: ${instruction}`,
    'Antworte AUSSCHLIESSLICH mit dem vollständigen, gültigen Mermaid-Code – ohne Erklärungen, ohne ```-Zaun. Beschriftungen auf Deutsch, kompakt und fachlich sauber.',
  ].join('\n\n');
  const m = await getMermaid();
  let code = stripFences(await askAi(prompt));
  try {
    await m.parse(code);
  } catch (e) {
    const err = String((e as Error)?.message ?? e).split('\n').slice(0, 3).join(' ');
    code = stripFences(await askAi(
      `Dieser Mermaid-Code ist fehlerhaft.\nCode:\n\`\`\`mermaid\n${code}\n\`\`\`\nFehlermeldung: ${err}\nGib den korrigierten, vollständigen Mermaid-Code zurück – NUR den Code, ohne Erklärungen.`,
    ));
    await m.parse(code); // wirft bei erneutem Fehler → Karte zeigt die Meldung
  }
  return code;
}

export { MERMAID_TEMPLATES, LEGACY_MERMAID_DEFAULT } from './mermaidTemplates';
