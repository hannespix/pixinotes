/**
 * M590: Pixi, Mops und Boxer schauen ab und zu zu einer Karte neben sich und kommentieren sie — lesen den Anfang vor,
 * wundern sich, kratzen sich am Kopf, freuen sich über erledigte Aufgaben, werden nervös bei überfälligen.
 *
 * Ohne KI, rein lokal: Die Regeln und Sätze liegen in `lib/maskottchenRegeln.ts` (nachgeladen beim ersten Kommentar).
 * Nichts geht in den Store, nichts in den Abgleich, nichts ins Netz; jedes Gerät würfelt selbst — auf einem geteilten
 * Board sieht nur das eigene Gerät, was sein Maskottchen sagt.
 *
 * Leistung (M491/M525/M535):
 *  - EIN Zeitgeber für alle Maskottchen eines Boards. Er steht nur, solange mindestens eins im Bild ist, der Tab sichtbar
 *    ist und die Einstellung nicht „aus" sagt — sonst gibt es keinen.
 *  - Kein Abo auf den Store, keine Schleife über alle Karten je Änderung. Die Nachbarn werden erst im Moment einer
 *    Reaktion bestimmt: die Karten-Elemente desselben Boards, ihre Lage auf dem Bildschirm (eine Messung je Karte, alle
 *    45–120 s). Erst für die EINE gewählte Karte liest die Regel ihren Inhalt aus dem Store.
 *  - Änderungen an einer Karte erfährt der Takt aus `input`/`change`-Ereignissen am Fenster (capture, passiv): je
 *    Ereignis nur eine Zeit und die Kennung der Karte. Danach, nach einer Ruhepause, schaut ein Maskottchen daneben eher
 *    hin — nie, während noch getippt wird.
 */
import { useBoard } from '../store';
import { zugLaeuft } from './zugAnzeige';
import { overlayOffen } from './overlay';
import { reiseStand } from './rahmenReise';

export type MaskottchenArt = 'pixi' | 'mops' | 'boxer';
/** Was das Maskottchen dabei tut — jede Figur setzt es mit ihren eigenen Bewegungen um */
export type Geste = 'lesen' | 'wundern' | 'kratzen' | 'nicken' | 'staunen' | 'freuen' | 'nervoes' | 'schwitzen' | 'begruessen' | 'hunger';
export type KommentarStufe = 'aus' | 'selten' | 'oefter';

export interface Kommentar {
  geste: Geste;
  /** Sprechblase (kurz; Inhalte gekürzt, ohne E-Mail-Adressen und Rufnummern) */
  text: string;
  /** Name der Regel (Prüfreihe) */
  regel: string;
  /** Kennung der Karte, zu der es schaut */
  karte: string;
  /** Weg von der Mitte des Maskottchens zur Mitte der Karte, Bildschirm-Pixel */
  dx: number;
  dy: number;
}

export interface MaskottchenAbo {
  /** Kennung der Karte (nur Maskottchen auf dem Board melden sich an — auf einer Folie nicht) */
  id: string;
  art: MaskottchenArt;
  wurzel: HTMLElement;
  sichtbar: () => boolean;
  /** wach, spielt gerade mit niemandem, keine Reaktion läuft */
  frei: () => boolean;
  reagieren: (k: Kommentar) => void;
}

/* ---------- Einstellung (je Gerät, nicht im Board) ---------- */
const STUFE_KEY = 'pixinotes-maskottchen-kommentar';
export const STUFE_EREIGNIS = 'pixinotes:maskottchen-kommentar';
export const STUFEN: KommentarStufe[] = ['aus', 'selten', 'oefter'];
export function kommentarStufe(): KommentarStufe {
  try {
    const w = localStorage.getItem(STUFE_KEY);
    return w === 'aus' || w === 'oefter' ? w : 'selten';
  } catch { return 'selten'; }
}
export function kommentarStufeSetzen(s: KommentarStufe): void {
  try { if (s === 'selten') localStorage.removeItem(STUFE_KEY); else localStorage.setItem(STUFE_KEY, s); } catch { /* privates Fenster */ }
  window.dispatchEvent(new CustomEvent(STUFE_EREIGNIS, { detail: s }));
  if (timer) { window.clearTimeout(timer); timer = 0; }
  planen();
}

/* ---------- Zeiten ---------- */
const g = globalThis as { __pnKommentarMs?: number; __pnKommentarRuheMs?: number; __pnKommentarZeit?: number };
/** Wartezeit bis zum nächsten Kommentar (Prüfreihen setzen `__pnKommentarMs`) */
function warten(stufe: KommentarStufe): number {
  const fest = g.__pnKommentarMs;
  if (typeof fest === 'number' && fest > 0) return fest;
  return stufe === 'oefter' ? 20_000 + Math.random() * 30_000 : 45_000 + Math.random() * 75_000;
}
/** Ruhe nach dem letzten Tippen, bevor ein Maskottchen eine eben geänderte Karte ansieht */
const ruheMs = (): number => { const w = g.__pnKommentarRuheMs; return typeof w === 'number' && w > 0 ? w : 5000; };
/** So nah am letzten Kommentar reagiert niemand auf eine Änderung */
const abstandMs = (stufe: KommentarStufe): number => (typeof g.__pnKommentarMs === 'number' ? 0 : stufe === 'oefter' ? 10_000 : 25_000);
/** Nachbar: Lücke zwischen den Karten höchstens anderthalb Kartenbreiten (Board-Einheiten) */
export const NAH_EINHEITEN = 1.5 * 260;

/* ---------- Zähler für die Prüfreihe ---------- */
export const kommentarZaehler = {
  versuche: 0, reaktionen: 0, gesperrt: 0, ohneNachbarn: 0, gestellt: 0, laeuft: false, karten: 0, regelnGeladen: false,
  letzte: null as null | { art: MaskottchenArt; geste: Geste; regel: string; text: string; karte: string },
};
(globalThis as { __pnKommentar?: typeof kommentarZaehler }).__pnKommentar = kommentarZaehler;

const abos = new Set<MaskottchenAbo>();
let timer = 0;
let ruheTimer = 0;
let letzteEingabe = -Infinity;
let letzterKommentar = -Infinity;
let geaendert: { id: string; t: number } | null = null;
let laeuft = false;
/** Wie ging der letzte Versuch aus? `besetzt`: gesperrt oder niemand frei — bald noch einmal */
let letzterAusgang: 'ok' | 'besetzt' | 'keine' = 'keine';

const einAbo = () => [...abos].some((a) => a.sichtbar());
const zeitgeberStand = () => { kommentarZaehler.laeuft = !!timer; };

/** Takt stellen oder abräumen — nur, wenn jemand im Bild steht und die Einstellung es will */
const soll = () => abos.size > 0 && !document.hidden && kommentarStufe() !== 'aus' && einAbo();
export function planen(): void {
  if (!soll()) {
    if (timer) { window.clearTimeout(timer); timer = 0; }
    if (ruheTimer) { window.clearTimeout(ruheTimer); ruheTimer = 0; }
    zeitgeberStand();
    return;
  }
  if (timer) return;
  timer = window.setTimeout(faellig, warten(kommentarStufe()));
  kommentarZaehler.gestellt += 1;
  zeitgeberStand();
}

function faellig(): void {
  timer = 0;
  zeitgeberStand();
  void versuchen(null).then(() => {
    // Niemand frei oder gerade gesperrt (Tippen, Zug, Fenster): bald noch einmal. Sonst — auch wenn keine Karte daneben
    // steht — die normale Pause, damit ein einsames Maskottchen nicht alle paar Sekunden misst.
    if (timer) return;
    if (letzterAusgang === 'besetzt' && soll()) {
      const fest = g.__pnKommentarMs;
      timer = window.setTimeout(faellig, typeof fest === 'number' && fest > 0 ? fest : 6000);
      kommentarZaehler.gestellt += 1;
      zeitgeberStand();
    } else planen();
  });
}

/** Darf gerade kommentiert werden? */
function gesperrt(): string | null {
  if (document.hidden) return 'verdeckt';
  if (kommentarStufe() === 'aus') return 'aus';
  const s = useBoard.getState();
  if (s.presenting) return 'praesentation';
  if (s.view !== 'board') return 'uebersicht';
  if (s.focusCard) return 'fokus';
  if (reiseStand()) return 'reise';
  if (overlayOffen()) return 'fenster';
  if (zugLaeuft()) return 'zug';
  if (performance.now() - letzteEingabe < ruheMs()) return 'tippen';
  return null;
}

interface Nachbar { id: string; dx: number; dy: number; abstand: number; imBild: boolean }
const KEINE = new Set(['frame', 'shape', 'portal']);

/** Karten neben diesem Maskottchen — eine Messung je Karte desselben Boards, nur jetzt */
function nachbarn(a: MaskottchenAbo): Nachbar[] {
  const el = a.wurzel.closest<HTMLElement>('.react-flow__node');
  const flaeche = el?.closest('.react-flow');
  if (!el || !flaeche) return [];
  const r0 = el.getBoundingClientRect();
  if (!r0.width || !el.offsetWidth) return [];
  const zoom = r0.width / el.offsetWidth;
  const grenze = NAH_EINHEITEN * zoom;
  const mx = r0.left + r0.width / 2, my = r0.top + r0.height / 2;
  const vw = window.innerWidth, vh = window.innerHeight;
  const aus: Nachbar[] = [];
  for (const n of flaeche.querySelectorAll<HTMLElement>('.react-flow__node')) {
    if (n === el) continue;
    kommentarZaehler.karten += 1;
    const id = n.getAttribute('data-id');
    if (!id || [...n.classList].some((k) => KEINE.has(k.replace('react-flow__node-', '')))) continue;
    const r = n.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const lx = Math.max(0, Math.max(r0.left, r.left) - Math.min(r0.right, r.right));
    const ly = Math.max(0, Math.max(r0.top, r.top) - Math.min(r0.bottom, r.bottom));
    const abstand = Math.hypot(lx, ly);
    if (abstand > grenze) continue;
    // Ein Rahmen, in dem das Maskottchen steht, ist keine Nachbarkarte (oben schon ausgeschlossen); eine Karte, die das
    // Maskottchen ganz umschließt, auch nicht
    if (r.left <= r0.left && r.right >= r0.right && r.top <= r0.top && r.bottom >= r0.bottom) continue;
    const imBild = r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh;
    aus.push({ id, dx: r.left + r.width / 2 - mx, dy: r.top + r.height / 2 - my, abstand: abstand / zoom, imBild });
  }
  // Am liebsten die nächste Karte, die gerade im Bild ist
  return aus.sort((x, y) => Number(y.imBild) - Number(x.imBild) || x.abstand - y.abstand);
}

type Regeln = typeof import('./maskottchenRegeln');
let regelnLaden: Promise<Regeln> | null = null;

/**
 * Ein Maskottchen kommentiert eine Karte. `bevorzugt`: Kennung einer eben geänderten Karte — dann nur Maskottchen, die
 * neben ihr stehen, und nur sie. `nurVon`: nur dieses Maskottchen (Prüfreihe). Liefert, ob jemand reagiert hat.
 */
export async function versuchen(bevorzugt: string | null, nurVon?: string): Promise<boolean> {
  if (laeuft) return false;
  kommentarZaehler.versuche += 1;
  letzterAusgang = 'besetzt';
  const grund = gesperrt();
  if (grund) { kommentarZaehler.gesperrt += 1; return false; }
  const bereit = [...abos].filter((a) => (!nurVon || a.id === nurVon) && a.sichtbar() && a.frei() && !a.wurzel.closest('[data-weit]'));
  if (!bereit.length) return false;
  // Reihenfolge würfeln: nicht immer derselbe
  for (let i = bereit.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bereit[i], bereit[j]] = [bereit[j], bereit[i]]; }
  laeuft = true;
  try {
    for (const a of bereit) {
      let liste = nachbarn(a);
      if (bevorzugt) liste = liste.filter((n) => n.id === bevorzugt);
      if (!liste.length) continue;
      // Meist die nächste, ab und zu die zweite oder dritte (Abwechslung)
      const wahl = liste.slice(0, 3);
      const reihe = Math.random() < 0.6 ? wahl : [...wahl].sort(() => Math.random() - 0.5);
      regelnLaden ??= import('./maskottchenRegeln');
      const R = await regelnLaden;
      kommentarZaehler.regelnGeladen = true;
      if (gesperrt() || !abos.has(a) || !a.sichtbar() || !a.frei()) return false;
      const s = useBoard.getState();
      const board = s.boards.find((b) => b.id === s.activeId);
      if (!board) return false;
      for (const n of reihe) {
        const karte = board.nodes.find((k) => k.id === n.id);
        if (!karte || karte.archived) continue;
        const k = R.kommentieren(a.art, karte, { jetzt: new Date(typeof g.__pnKommentarZeit === 'number' ? g.__pnKommentarZeit : Date.now()), zufall: Math.random });
        if (!k) continue;
        const kommentar: Kommentar = { ...k, karte: n.id, dx: n.dx, dy: n.dy };
        letzterKommentar = performance.now();
        kommentarZaehler.reaktionen += 1;
        kommentarZaehler.letzte = { art: a.art, geste: k.geste, regel: k.regel, text: k.text, karte: n.id };
        a.reagieren(kommentar);
        letzterAusgang = 'ok';
        return true;
      }
    }
    kommentarZaehler.ohneNachbarn += 1;
    letzterAusgang = 'keine';
    return false;
  } finally { laeuft = false; }
}

/* ---------- Änderungen an Karten, Tippen ---------- */
const OPT = { passive: true, capture: true } as const;
function getippt(): void { letzteEingabe = performance.now(); }
function eingabe(e: Event): void {
  letzteEingabe = performance.now();
  const ziel = e.target instanceof Element ? e.target.closest('.react-flow__node') : null;
  const id = ziel?.getAttribute('data-id');
  if (!id) return;
  geaendert = { id, t: letzteEingabe };
  // Nach einer Ruhepause schaut ein Maskottchen daneben eher hin. Nur ein Zeitgeber, bei jedem Tippen neu gestellt —
  // und nur, wenn überhaupt eines im Bild steht.
  if (ruheTimer) window.clearTimeout(ruheTimer);
  ruheTimer = 0;
  if (!einAbo() || kommentarStufe() === 'aus') return;
  ruheTimer = window.setTimeout(nachAenderung, ruheMs() + 50);
}
function nachAenderung(): void {
  ruheTimer = 0;
  const g0 = geaendert;
  if (!g0) return;
  if (performance.now() - letzteEingabe < ruheMs()) { ruheTimer = window.setTimeout(nachAenderung, ruheMs()); return; }
  geaendert = null;
  if (performance.now() - letzterKommentar < abstandMs(kommentarStufe())) return;
  // Die Hälfte der Male (Prüfreihen mit festem Takt: immer) — sonst wirkte es wie Überwachung
  if (typeof g.__pnKommentarMs !== 'number' && Math.random() < 0.5) return;
  nachAenderungVersuchen(g0.id, 3);
}
/** Ist gerade niemand daneben frei (eine Aktion läuft), noch zweimal im Abstand von zwei Sekunden versuchen */
function nachAenderungVersuchen(id: string, rest: number): void {
  void versuchen(id).then((ok) => {
    if (ok) { if (timer) { window.clearTimeout(timer); timer = 0; planen(); } return; }
    if (letzterAusgang !== 'besetzt' || rest <= 1 || ruheTimer || !soll()) return;
    ruheTimer = window.setTimeout(() => { ruheTimer = 0; nachAenderungVersuchen(id, rest - 1); }, 2000);
  });
}
const sichtWechsel = () => planen();
const stufeWechsel = () => planen();

/** Ein Maskottchen meldet sich an (nur auf dem Board, mit Kennung) */
export function maskottchenAnmelden(a: MaskottchenAbo): () => void {
  if (!abos.size) {
    window.addEventListener('input', eingabe, OPT);
    window.addEventListener('change', eingabe, OPT);
    window.addEventListener('keydown', getippt, OPT);
    document.addEventListener('visibilitychange', sichtWechsel);
    window.addEventListener(STUFE_EREIGNIS, stufeWechsel);
  }
  abos.add(a);
  planen();
  return () => {
    abos.delete(a);
    if (abos.size) { planen(); return; }
    window.removeEventListener('input', eingabe, OPT);
    window.removeEventListener('change', eingabe, OPT);
    window.removeEventListener('keydown', getippt, OPT);
    document.removeEventListener('visibilitychange', sichtWechsel);
    window.removeEventListener(STUFE_EREIGNIS, stufeWechsel);
    if (timer) { window.clearTimeout(timer); timer = 0; }
    if (ruheTimer) { window.clearTimeout(ruheTimer); ruheTimer = 0; }
    zeitgeberStand();
  };
}

/** Prüfreihe: sofort einen Kommentar versuchen (statt auf den Takt zu warten) */
(globalThis as { __pnKommentarJetzt?: (karte?: string | null, von?: string) => Promise<boolean> }).__pnKommentarJetzt = (karte, von) => versuchen(karte ?? null, von);

/** Wie lange die Sprechblase eines Kommentars steht: Zeit zum Lesen, 2,5 bis 6 s */
export const blaseDauer = (text: string): number => Math.max(2500, Math.min(6000, 1800 + text.length * 60));
