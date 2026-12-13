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
 *
 * M574 — Hunde mit Aufgabe (alles nur, solange mindestens ein Hund auf dem Board steht):
 *  - `pixinotes:arbeit` (lib/arbeitsEreignis.ts), gemeldet an den Stellen, an denen der Nutzer handelt:
 *      · Fokus-Runde zu Ende (`pause`) → der Mops bettelt („Pause?"), der Boxer gähnt
 *      · 50 Minuten Arbeit ohne Pause (`phase` liefert den Beginn; EIN Zeitgeber bis dahin) → dasselbe, einmal je Phase
 *      · Ticket in „Erledigt" (`erledigt`) → der Boxer freut sich oder boxt, der Mops hopst
 *      · Pause vorbei (`weiter`) → der Mops ruft „Weiter!", der Boxer schüttelt sich
 *  - Duett: Stehen zwei Hunde nah beieinander, spielen sie alle paar Minuten kurz miteinander (lib/hundeDuett.ts).
 *    Wer nah beieinander steht, wird nach dem Ablegen und Einfügen gemessen (eine Messung je Hund) und gemerkt —
 *    nie je Bild.
 */
import { zugBeobachten, zugLaeuft } from './zugAnzeige';
import { ARBEIT_EREIGNIS, phasen, type ArbeitDetail } from './arbeitsEreignis';
import { duettWaehlen } from './hundeDuett';
import type { Schritt, StartOpt } from './hundeMotor';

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
  /** eine Aktion von außen (Ereignis); M574: mit Richtung und eigener Sprechblase */
  reaktion: (name: string, opt?: StartOpt) => void;
  /** M574: frei für ein Duett (wach, ohne Aktion, nicht „Bewegung reduzieren") */
  frei: () => boolean;
  /** M587: kann zusehen, was der andere tut (wach, nicht „Bewegung reduzieren" — eine laufende Aktion darf er abbrechen) */
  kannZusehen?: () => boolean;
  /** M574: seinen Teil eines Duetts spielen (zum Partner schauen, Schritte der Reihe nach) */
  duett: (schritte: Schritt[], blickX: number, vorlauf: number) => void;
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
    paare = null;   // M574: etwas wurde abgelegt — wer nah beieinander steht, wird vor dem nächsten Duett neu gemessen
  }
  planen();
}

/* ----- M574, Duett: wer steht nah beieinander? ----- */
/** Bilder bis zum nächsten Duett: das erste nach einer halben bis anderthalb Minuten, danach alle anderthalb bis vier */
const duettWarten = (erstes: boolean): number => {
  const fest = (globalThis as { __pnHundDuettBilder?: number }).__pnHundDuettBilder;
  if (typeof fest === 'number' && fest > 0) return fest;
  return erstes ? 300 + Math.floor(Math.random() * 600) : 900 + Math.floor(Math.random() * 1500);
};
let duettIn = duettWarten(true);
/** Paare naher Hunde — gemessen nach dem Ablegen/Einfügen, sobald ein Duett ansteht; null: neu messen */
let paare: Array<[HundAbo, HundAbo]> | null = null;
export const duettZaehler = { gespielt: 0, gemessen: 0 };
(globalThis as { __pnHundDuett?: typeof duettZaehler }).__pnHundDuett = duettZaehler;

/** Nah: Der Abstand zwischen den Figuren ist höchstens gut eine halbe Hundebreite (die Größere zählt) */
function nah(a: DOMRect, b: DOMRect): boolean {
  const dx = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
  const dy = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom));
  return Math.hypot(dx, dy) <= 0.6 * Math.max(a.width, b.width);
}
function paareMessen(): Array<[HundAbo, HundAbo]> {
  duettZaehler.gemessen += 1;
  const lagen = [...abos].filter((a) => a.sichtbar()).map((abo) => ({ abo, r: abo.rechteck() })).filter((x): x is { abo: HundAbo; r: DOMRect } => !!x.r && x.r.width > 0);
  const aus: Array<[HundAbo, HundAbo]> = [];
  for (let i = 0; i < lagen.length; i++) for (let j = i + 1; j < lagen.length; j++) {
    if (!nah(lagen[i].r, lagen[j].r)) continue;
    // links zuerst: so steht fest, in welche Richtung sie sich ansehen
    aus.push(lagen[i].r.left + lagen[i].r.width / 2 <= lagen[j].r.left + lagen[j].r.width / 2 ? [lagen[i].abo, lagen[j].abo] : [lagen[j].abo, lagen[i].abo]);
  }
  return aus;
}
/** Ein Duett beginnen, wenn ein nahes Paar gerade frei ist. Liefert: gespielt, oder ob es überhaupt nahe Paare gibt */
function duettVersuchen(): 'gespielt' | 'besetzt' | 'keins' {
  if (!paare) paare = paareMessen();
  if (!paare.length) return 'keins';
  const bereit = paare.filter(([a, b]) => abos.has(a) && abos.has(b) && a.sichtbar() && b.sichtbar() && a.frei() && b.frei());
  if (!bereit.length) return 'besetzt';
  const [links, rechts] = bereit[Math.floor(Math.random() * bereit.length)];
  const linksBeginnt = Math.random() < 0.5;
  const [erst, zweit] = linksBeginnt ? [links, rechts] : [rechts, links];
  const richtung = linksBeginnt ? 1 : -1;   // vom Anfangenden aus: wo der andere steht
  const d = duettWaehlen(erst.rasse, zweit.rasse, richtung);
  erst.duett(d.a, richtung, 0);
  zweit.duett(d.b, -richtung, d.vorlauf);
  duettZaehler.gespielt += 1;
  return 'gespielt';
}

/**
 * M587: Was ein Hund tut, sehen die nahen Hunde (dieselbe Nähe wie beim Duett) — der Kotzende meldet es, der Partner
 * reagiert, wenn er wach ist (eine laufende Kleinigkeit bricht er dafür ab, wie bei einem Klick). Eine Messung je Ereignis (selten), nie je Bild und nie im Zug.
 */
export function nachbarnReagieren(von: HundAbo, was: (a: HundAbo) => [string, StartOpt?]): number {
  if (zugLaeuft() || !abos.has(von)) return 0;
  const r0 = von.rechteck();
  if (!r0 || !r0.width) return 0;
  let n = 0;
  for (const a of abos) {
    if (a === von || !a.sichtbar() || !(a.kannZusehen ?? a.frei)()) continue;
    const r = a.rechteck();
    if (!r || !r.width || !nah(r0, r)) continue;
    const [name, opt] = was(a);
    a.reaktion(name, opt);
    n += 1;
  }
  if (n) planen();
  return n;
}

/* ----- Takt ----- */
function bild(): void {
  timer = 0;
  if (document.hidden) return;
  taktZaehler.bilder++;
  const zug = zugLaeuft();
  let n = 0;
  for (const a of abos) {
    if (!a.sichtbar() || (zug && !imZugErlaubt(a))) continue;
    taktZaehler.schritte++;
    n++;
    a.schritt();
  }
  // M574: Stehen mindestens zwei im Bild, zählt die Zeit bis zum nächsten Duett (nie im Zug)
  if (n >= 2 && !zug && --duettIn <= 0) {
    const e = duettVersuchen();
    duettIn = e === 'besetzt' ? 5 : duettWarten(false);   // gerade beschäftigt: gleich noch einmal; sonst bis zum nächsten Mal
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

/* ----- M574: Arbeit ----- */
/** Reaktion je Hund, leicht versetzt (wie `alleReagieren`), mit Aktion und Sprechblase je Rasse */
function jeHund(was: (a: HundAbo) => [string, StartOpt?]): void {
  let i = 0;
  for (const a of abos) {
    const [name, opt] = was(a);
    const n = i++;
    if (n === 0) a.reaktion(name, opt); else window.setTimeout(() => { if (abos.has(a)) a.reaktion(name, opt); }, n * 220);
  }
  planen();
}
const pauseBetteln = () => jeHund((a) => (a.rasse === 'mops' ? ['betteln', { wort: 'Pause?' }] : ['gaehnen', { wort: 'Uaaah …' }]));

/** So lange Arbeit ohne Pause, bis der Mops von sich aus bettelt (Prüfreihen setzen `__pnHundPhaseMs` kürzer) */
export const langePhaseMs = (): number => {
  const w = (globalThis as { __pnHundPhaseMs?: number }).__pnHundPhaseMs;
  return typeof w === 'number' && w > 0 ? w : 50 * 60_000;
};
let phaseTimer = 0;
/** Phasen, für die schon gebettelt wurde (Karte|Beginn) — höchstens einmal je Phase */
const gebettelt = new Set<string>();
/** Prüfreihe: gestellte Zeitgeber der langen Phase */
export const phaseZaehler = { gestellt: 0, laeuft: false };
(globalThis as { __pnHundPhase?: typeof phaseZaehler }).__pnHundPhase = phaseZaehler;
function phasePlanen(): void {
  if (phaseTimer) { window.clearTimeout(phaseTimer); phaseTimer = 0; }
  phaseZaehler.laeuft = false;
  if (!abos.size) return;
  const jetzt = Date.now(); const lang = langePhaseMs();
  let naechst = Infinity;
  for (const [id, seit] of phasen()) {
    const k = `${id}|${seit}`;
    if (gebettelt.has(k)) continue;
    // Längst drüber (Seite neu geladen, der Hund kam erst später aufs Board): nicht nachträglich betteln
    if (seit + lang < jetzt - 90_000) { gebettelt.add(k); continue; }
    naechst = Math.min(naechst, seit + lang);
  }
  if (naechst === Infinity) return;
  phaseTimer = window.setTimeout(phaseFaellig, Math.min(2_000_000_000, Math.max(0, naechst - jetzt) + 40));
  phaseZaehler.gestellt += 1; phaseZaehler.laeuft = true;
}
function phaseFaellig(): void {
  phaseTimer = 0;
  const jetzt = Date.now(); const lang = langePhaseMs();
  let faellig = false;
  for (const [id, seit] of phasen()) {
    const k = `${id}|${seit}`;
    if (!gebettelt.has(k) && seit + lang <= jetzt) { gebettelt.add(k); faellig = true; }
  }
  if (gebettelt.size > 200) gebettelt.clear();
  if (faellig) pauseBetteln();
  phasePlanen();
}
let letztesErledigt = -Infinity;
function arbeit(e: Event): void {
  const d = (e as CustomEvent<ArbeitDetail>).detail;
  if (!d) return;
  if (d.anlass === 'phase') { phasePlanen(); return; }
  if (d.anlass === 'pause') {
    // Die Fokus-Runde hat die Pause schon angemahnt: Für die laufende Phase bettelt der Zeitgeber nicht noch einmal
    for (const [id, seit] of phasen()) gebettelt.add(`${id}|${seit}`);
    phasePlanen();
    pauseBetteln();
    return;
  }
  if (d.anlass === 'weiter') { jeHund((a) => (a.rasse === 'mops' ? ['wuff', { wort: 'Weiter!' }] : ['schuetteln'])); return; }
  if (d.anlass === 'erledigt') {
    // Mehrere Tickets kurz hintereinander: einmal freuen genügt
    const jetzt = performance.now();
    if (jetzt - letztesErledigt < 1500) return;
    letztesErledigt = jetzt;
    if (d.klein) jeHund(() => ['wedeln']);
    else jeHund((a) => (a.rasse === 'boxer' ? [Math.random() < 0.35 ? 'boxen' : 'freuen'] : [Math.random() < 0.35 ? 'freuen' : 'hopsen']));
  }
}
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
    window.addEventListener(ARBEIT_EREIGNIS, arbeit);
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
  paare = null;   // M574: ein Hund ist dazugekommen — Nähe neu messen, wenn das nächste Duett ansteht
  if (abos.size === 1) phasePlanen();   // läuft schon eine Arbeitsphase? Dann zählt sie ab ihrem Beginn
  planen();
  return () => {
    abos.delete(abo);
    paare = null;
    if (abos.size) return;
    window.removeEventListener(ARBEIT_EREIGNIS, arbeit);
    if (phaseTimer) { window.clearTimeout(phaseTimer); phaseTimer = 0; phaseZaehler.laeuft = false; }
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
