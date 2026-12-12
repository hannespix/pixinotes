/**
 * M570: Ein gemeinsamer Takt für alle Hunde (Mops, Boxer) auf dem Board — und was im Board um sie herum passiert.
 *
 * Takt: Das Original zeichnet 10 Bilder je Sekunde. Hier läuft EIN setTimeout-Kette für alle Hunde, und nur, solange
 * mindestens einer im Sichtfeld steht, der Tab sichtbar ist und gerade keine Karte gezogen wird (M491/M525/M535: im Zug
 * hat das Ziehen Vorrang). Ausnahme im Zug: Ein Hund, über den gerade eine Karte gezogen wird, darf weitermachen (er
 * horcht auf) — das ist höchstens einer, und er zeichnet nur sein kleines Canvas.
 *
 * Lebenszeichen: pointermove/pointerdown/keydown (capture, passiv) setzen nur eine Zeit. Nach zwei Minuten ohne
 * Lebenszeichen nicken die Hunde ein (wie im Original), das nächste Lebenszeichen weckt sie.
 *
 * Ereignisse aus PixiNotes (statt der Werkzeug-Ereignisse des Originals), alles ohne Blick in den Store:
 *  - Datei oder Mail wird ins Fenster gezogen (dragenter mit Dateien) → achtung   (Original: „Mail gezogen")
 *  - Datei abgelegt (drop mit Dateien) → freuen                                   (Original: „gespeichert")
 *  - eine Karte wird über einen Hund gezogen → dieser Hund horcht auf (achtung)
 *  - eine Karte wird auf einem Hund abgelegt → Mops hopst, Boxer wedelt            (Original: „Adresse eingetragen")
 *  - `pixinotes:hund` (CustomEvent { name, id? }) startet eine Aktion bei allen oder einem Hund (Prüfreihe, künftige
 *    Auslöser). Die Lage der Hunde wird nur zu Beginn eines Zugs gelesen (eine Messung je Hund), nie im Zug.
 */
import { zugBeobachten, zugLaeuft } from './zugAnzeige';

export const TAKT_MS = 100;
/** Ruhe, nach der die Hunde einnicken (Prüfreihen setzen `__pnHundSchlafMs` kürzer) */
export const schlafNachMs = (): number => {
  const w = (globalThis as { __pnHundSchlafMs?: number }).__pnHundSchlafMs;
  return typeof w === 'number' && w > 0 ? w : 120_000;
};
export const HUND_EREIGNIS = 'pixinotes:hund';

export interface HundAbo {
  /** Kennung der Karte (für gezielte Ereignisse) */
  id?: string;
  /** steht im Sichtfeld */
  sichtbar: () => boolean;
  /** ein Bild weiter */
  schritt: () => void;
  /** eine Aktion von außen (Ereignis) */
  reaktion: (name: string) => void;
  /** Lebenszeichen nach langer Ruhe */
  wecken: () => void;
  /** Farben neu lesen (Hell/Dunkel, Design gewechselt) */
  farben: () => void;
  /** Lage auf dem Bildschirm — nur zu Beginn eines Zugs gefragt */
  rechteck: () => DOMRect | null;
  /** welche Rasse (Ablegen: Mops hopst, Boxer wedelt) */
  rasse: 'mops' | 'boxer';
}

const abos = new Set<HundAbo>();
let timer = 0;
let letzteAktivitaet = typeof performance !== 'undefined' ? performance.now() : 0;
let zeiger: { x: number; y: number } | null = null;
/** Zählt Bilder des gemeinsamen Takts (Prüfreihe: ruht er wirklich?) */
export const taktZaehler = { bilder: 0, schritte: 0 };
(globalThis as { __pnHundTakt?: typeof taktZaehler }).__pnHundTakt = taktZaehler;

export const seitAktivitaet = (): number => performance.now() - letzteAktivitaet;

/* ----- Zug: über welchem Hund steht der Zeiger? ----- */
interface ZugLage { abo: HundAbo; r: DOMRect; selbst: boolean; drin: boolean; gemeldet: boolean }
let zugLagen: ZugLage[] | null = null;
const drin = (r: DOMRect, p: { x: number; y: number }) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
/** Darf dieser Hund im Zug weiterlaufen? Nur, wenn gerade eine Karte über ihn gezogen wird */
const imZugErlaubt = (a: HundAbo) => !!zugLagen?.some((z) => z.abo === a && z.drin && !z.selbst);

function zugWechsel(): void {
  if (zugLaeuft()) {
    // Eine Messung je Hund zu Beginn des Zugs; wer unter dem Zeiger steht, wird gerade selbst gezogen
    zugLagen = [...abos].filter((a) => a.sichtbar()).map((abo) => {
      const r = abo.rechteck();
      return r ? { abo, r, selbst: !!zeiger && drin(r, zeiger), drin: false, gemeldet: false } : null;
    }).filter((z): z is ZugLage => !!z);
  } else {
    const l = zugLagen; zugLagen = null;
    for (const z of l ?? []) {
      if (z.drin && !z.selbst) z.abo.reaktion(z.abo.rasse === 'mops' ? 'hopsen' : 'wedeln');   // auf ihm abgelegt
    }
  }
  planen();
}

/* ----- Takt ----- */
function bild(): void {
  timer = 0;
  if (document.hidden) return;
  taktZaehler.bilder++;
  const zug = zugLaeuft();
  for (const a of abos) {
    if (!a.sichtbar() || (zug && !imZugErlaubt(a))) continue;
    taktZaehler.schritte++;
    a.schritt();
  }
  planen();
}

/** Takt anstoßen, wenn jemand laufen darf; sonst ruht er (kein Zeitgeber) */
export function planen(): void {
  if (timer || typeof document === 'undefined' || document.hidden) return;
  const zug = zugLaeuft();
  for (const a of abos) {
    if (a.sichtbar() && (!zug || imZugErlaubt(a))) { timer = window.setTimeout(bild, TAKT_MS); return; }
  }
}

/* ----- Lebenszeichen und Ereignisse ----- */
const OPT = { passive: true, capture: true } as const;
function aktivitaet(e: Event): void {
  letzteAktivitaet = performance.now();
  if (e instanceof PointerEvent) {
    zeiger = { x: e.clientX, y: e.clientY };
    if (zugLagen) {
      for (const z of zugLagen) {
        const war = z.drin;
        z.drin = drin(z.r, zeiger);
        if (z.drin && !war && !z.selbst && !z.gemeldet) { z.gemeldet = true; z.abo.reaktion('achtung'); planen(); }
      }
    }
  }
  for (const a of abos) a.wecken();
}
const hatDateien = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types ?? []).includes('Files');
let dateiZug = false;
function dateiRein(e: DragEvent): void {
  if (!hatDateien(e) || dateiZug) return;
  dateiZug = true;
  letzteAktivitaet = performance.now();
  alleReagieren('achtung');
}
function dateiRaus(e: DragEvent): void {
  // Verlässt die Datei das Fenster (kein Ziel mehr), darf das nächste Hereinziehen wieder melden
  if (!e.relatedTarget) dateiZug = false;
}
function dateiAb(e: DragEvent): void {
  const war = dateiZug || hatDateien(e);
  dateiZug = false;
  if (war && e.dataTransfer?.files?.length) alleReagieren('freuen');
}
/** Wie im Original: alle Hunde, leicht versetzt (220 ms), damit sie nicht im Gleichschritt reagieren */
function alleReagieren(name: string): void {
  let i = 0;
  for (const a of abos) { const n = i++; if (n === 0) a.reaktion(name); else window.setTimeout(() => a.reaktion(name), n * 220); }
  planen();
}
function vonAussen(e: Event): void {
  const d = (e as CustomEvent<{ name?: unknown; id?: unknown }>).detail;
  if (!d || typeof d.name !== 'string') return;
  if (typeof d.id === 'string') { for (const a of abos) if (a.id === d.id) a.reaktion(d.name); planen(); }
  else alleReagieren(d.name);
}
const sichtWechsel = () => planen();
let farbBeobachter: MutationObserver | null = null;
let ohneZug: (() => void) | null = null;

export function hundAnmelden(abo: HundAbo): () => void {
  if (!abos.size) {
    window.addEventListener('pointermove', aktivitaet, OPT);
    window.addEventListener('pointerdown', aktivitaet, OPT);
    window.addEventListener('keydown', aktivitaet, OPT);
    window.addEventListener('dragenter', dateiRein as EventListener, OPT);
    window.addEventListener('dragleave', dateiRaus as EventListener, OPT);
    window.addEventListener('drop', dateiAb as EventListener, OPT);
    window.addEventListener(HUND_EREIGNIS, vonAussen);
    document.addEventListener('visibilitychange', sichtWechsel);
    ohneZug = zugBeobachten(zugWechsel);
    // Hell/Dunkel und Design wechseln die Board-Farben (Schatten, Herz, Effekte, Sabber)
    // Nur bei echtem Wechsel: Die App setzt diese Attribute auch mit gleichem Wert neu (im Zug bei jeder Bewegung) —
    // jedes Mal neu zu färben hieße, jeden Hund mitten im Zug neu zu malen.
    const farbSchluessel = () => { const d = document.documentElement.dataset; return `${d.theme}|${d.design}|${d.lesbar}`; };
    let farbStand = farbSchluessel();
    farbBeobachter = new MutationObserver(() => {
      const neu = farbSchluessel();
      if (neu === farbStand) return;
      farbStand = neu;
      for (const a of abos) a.farben();
    });
    farbBeobachter.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-design', 'data-lesbar'] });
    letzteAktivitaet = performance.now();
  }
  abos.add(abo);
  planen();
  return () => {
    abos.delete(abo);
    if (abos.size) return;
    window.removeEventListener('pointermove', aktivitaet, OPT);
    window.removeEventListener('pointerdown', aktivitaet, OPT);
    window.removeEventListener('keydown', aktivitaet, OPT);
    window.removeEventListener('dragenter', dateiRein as EventListener, OPT);
    window.removeEventListener('dragleave', dateiRaus as EventListener, OPT);
    window.removeEventListener('drop', dateiAb as EventListener, OPT);
    window.removeEventListener(HUND_EREIGNIS, vonAussen);
    document.removeEventListener('visibilitychange', sichtWechsel);
    ohneZug?.(); ohneZug = null;
    farbBeobachter?.disconnect(); farbBeobachter = null;
    if (timer) { window.clearTimeout(timer); timer = 0; }
  };
}
