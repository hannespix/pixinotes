import { useEffect, useLayoutEffect, useRef } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useBoard, useKarteFest } from '../../store';
import type { HundNode } from '../../types';
import {
  FARBE_EFFEKT, FARBE_HERZ, FARBE_SABBER, FARBE_SCHATTEN, KITZEL_AKTIONEN, angeklickt, bauch, duett, einnicken, flaeche, frei, gekitzelt, gekreist,
  getroffen, grundPalette, machen, rgbaAlsWert, schritt, starten, wecken, type Hund, type Rasse,
} from '../../lib/hundeMotor';
import { hundAnmelden, nachbarnReagieren, planen, schlafNachMs, seitAktivitaet, type HundAbo } from '../../lib/hundeTakt';
import { istKitzeln, istKreisen } from '../../lib/kreisGeste';
import { zeigerAbonnieren } from '../../lib/pixiZeiger';
import { zugLaeuft } from '../../lib/zugAnzeige';
import { blaseEinpasser } from '../../lib/blaseLage';
import { blaseDauer, maskottchenAnmelden, planen as kommentarPlanen, type Geste, type Kommentar } from '../../lib/maskottchenNachbarn';
import { KommentarSchalter } from './KommentarSchalter';
import { CardShell } from './CardShell';
import { DragTitle } from './DragTitle';
import { IMond } from '../Icons';

/**
 * M570: Mops und Boxer als Karte (Zeichnung und Verhalten aus der Rückläufer-Liste, lib/hundeMotor.ts).
 *
 * Wie Pixi (M501) rahmenlos: Der Hund steht auf dem Board-Grund, mit Schatten. Gezeichnet wird auf ein kleines Canvas in
 * der Originalgröße (Mops 56×74, Boxer 72×106 Pixel mit Luft oben), vergrößert in ganzen Vielfachen mit
 * `image-rendering: pixelated` — die Pixel bleiben scharf, auch beim Skalieren an den Griffen.
 *
 * Leistung (M491/M525/M535):
 *  - EIN gemeinsamer Takt für alle Hunde (lib/hundeTakt.ts, 10 Bilder je Sekunde wie im Original); er ruht außerhalb
 *    des Sichtfelds, im verdeckten Tab und während eine Karte gezogen wird.
 *  - Je Bild wird gerechnet (die Haltung wechselt mit der Zeit), aber nur gemalt, wenn sich ein Pixel geändert hat.
 *  - Kein React-Render je Bild: Aktion, Schlaf und Blick stehen als data-Attribut am DOM (nur bei Änderung gesetzt), die
 *    Sprechblase ist ein festes Element, dessen Text und Sichtbarkeit wechseln — nichts wird ein- oder ausgehängt.
 *  - Der Blick folgt dem gemeinsamen Zeiger-Beobachter von Pixi (lib/pixiZeiger.ts): ein Listener für alle Figuren.
 *  - M587/M589: Kreisen (schwindelig) und Kitzeln (Bauchkraulen) werden nur im Rahmen dieses Beobachters erkannt, also
 *    nur nach einer Zeigerbewegung, im Sichtfeld, nicht im Zug.
 */

const BLICK_MS = 3000;

/** M590: Wie Mops und Boxer einen Kommentar zu einer Karte daneben spielen (Aktion; `richtung`: zur Karte hin) */
const HUND_GESTE: Record<Geste, Record<Rasse, string>> = {
  lesen: { mops: 'schnuppern', boxer: 'schnuppern' },
  wundern: { mops: 'ratlos', boxer: 'ratlos' },
  kratzen: { mops: 'ratlos', boxer: 'ratlos' },
  nicken: { mops: 'neigen', boxer: 'neigen' },
  staunen: { mops: 'achtung', boxer: 'achtung' },
  freuen: { mops: 'hopsen', boxer: 'freuen' },
  nervoes: { mops: 'achtung', boxer: 'achtung' },
  schwitzen: { mops: 'hecheln', boxer: 'hecheln' },
  begruessen: { mops: 'wedeln', boxer: 'wedeln' },
  hunger: { mops: 'betteln', boxer: 'lecken' },
};   // so lange folgen die Augen dem Zeiger nach seiner letzten Bewegung (Original: 3 s)

/** M587: Zähler für die Prüfreihe — wie oft wurde einem Hund schwindelig, wie oft hat er gekotzt */
const schwindelZaehler = { schwindelig: 0, kotzen: 0, zuschauer: 0 };
(globalThis as { __pnHundSchwindel?: typeof schwindelZaehler }).__pnHundSchwindel = schwindelZaehler;
/** M589: Zähler für die Prüfreihe — Kitzel-Stufen, „Pause!" in der Abklingzeit, eifersüchtige Partner, Gesten geprüft */
const kitzelZaehler = { kichern: 0, ruecken: 0, lachanfall: 0, pause: 0, eifersucht: 0, geprueft: 0 };
(globalThis as { __pnHundKitzeln?: typeof kitzelZaehler }).__pnHundKitzeln = kitzelZaehler;

/** CSS-Farbe → Wert für Uint32 über ImageData (über ein 1×1-Canvas: versteht jede Schreibweise, auch rgba) */
let wandler: CanvasRenderingContext2D | null = null;
function farbWert(css: string, ersatz: number): number {
  if (!css) return ersatz;
  try {
    if (!wandler) { const c = document.createElement('canvas'); c.width = c.height = 1; wandler = c.getContext('2d', { willReadFrequently: true }); }
    if (!wandler) return ersatz;
    wandler.clearRect(0, 0, 1, 1);
    wandler.fillStyle = '#000';
    wandler.fillStyle = css;
    wandler.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = wandler.getImageData(0, 0, 1, 1).data;
    return rgbaAlsWert(r, g, b, a);
  } catch { return ersatz; }
}

interface Beleber {
  tippen: (x: number, y: number) => void;
  optionen: (schlafen: boolean) => void;
  weg: () => void;
}

function beleben(id: string | undefined, rasse: Rasse, wurzel: HTMLDivElement, canvas: HTMLCanvasElement, blase: HTMLSpanElement, schlafen0: boolean, aufBoard: boolean): Beleber {
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let schlafen = schlafen0;
  let sichtbar = true;
  let blaseTimer = 0;
  let blickBis = -Infinity;
  let blick: { x: number; y: number } | null = null;
  // M570/M491: EIN Textknoten bleibt in der Blase, nur sein Inhalt wechselt — textContent würde den Knoten jedes Mal
  // aus- und einhängen (childList-Mutation, auch mitten im Zug).
  // M594: im inneren Span, der auf drei Zeilen kürzt (die Blase selbst schneidet nicht ab — sonst fiele die Spitze weg)
  const blaseText = document.createTextNode(blase.textContent ?? '');
  const blaseInnen = document.createElement('span');
  blaseInnen.className = 'hund-blase-text';
  blaseInnen.append(blaseText);
  blase.replaceChildren(blaseInnen);
  const einpasser = blaseEinpasser(blase);
  // M590: Ein Kommentar steht länger (Zeit zum Lesen); sagt die Aktion denselben Satz gleich noch einmal (`d.wort`),
  // bleibt die längere Zeit. Lange Sätze brechen um (M594: höchstens drei Zeilen).
  let blaseBis = 0;
  const sagen = (text: string, ms = 1400) => {
    const jetzt = performance.now();
    if (text === blaseText.data && 'an' in blase.dataset && blaseBis - jetzt > ms) return;
    if (blaseText.data !== text) blaseText.data = text;
    blase.dataset.an = '';
    einpasser.planen();
    blaseBis = jetzt + ms;
    window.clearTimeout(blaseTimer);
    blaseTimer = window.setTimeout(() => { delete blase.dataset.an; }, ms);
  };
  /** M590: Blick zur kommentierten Karte bis `kommentarBis`; zuletzt hat jemand mit dem Hund gespielt bis `gespieltBis` */
  let kommentarBlick: { x: number; y: number } | null = null;
  let kommentarBis = -Infinity;
  let gespieltBis = -Infinity;
  const hund: Hund = machen(rasse, sagen, !!mq?.matches);
  const { w, h } = flaeche(rasse);
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const bild = ctx?.createImageData(w, h) ?? null;
  const puffer = bild ? new Uint32Array(bild.data.buffer) : null;
  const zuletzt = new Uint8Array(w * h);
  let pal = grundPalette(rasse);
  let gemalt = false;

  const farben = () => {
    const st = getComputedStyle(wurzel);
    const g = grundPalette(rasse);
    g[FARBE_SCHATTEN] = farbWert(st.getPropertyValue('--hund-schatten').trim(), g[FARBE_SCHATTEN]);
    g[FARBE_HERZ] = farbWert(st.getPropertyValue('--hund-herz').trim(), g[FARBE_HERZ]);
    g[FARBE_EFFEKT] = farbWert(st.getPropertyValue('--hund-effekt').trim(), g[FARBE_EFFEKT]);
    g[FARBE_SABBER] = farbWert(st.getPropertyValue('--hund-sabber').trim(), g[FARBE_SABBER]);
    pal = g;
    malen(true);
  };
  /** Nur malen, wenn sich ein Pixel geändert hat (oder die Farben) */
  const malen = (immer = false) => {
    if (!ctx || !bild || !puffer) return;
    const src = hund.out.d;
    if (!immer && gemalt) {
      let gleich = true;
      for (let i = 0; i < src.length; i++) if (src[i] !== zuletzt[i]) { gleich = false; break; }
      if (gleich) return;
    }
    zuletzt.set(src);
    for (let i = 0; i < src.length; i++) puffer[i] = pal[src[i]];
    ctx.putImageData(bild, 0, 0);
    gemalt = true;
    const z = (window as { __pnHundMalen?: number }).__pnHundMalen;
    (window as { __pnHundMalen?: number }).__pnHundMalen = (z ?? 0) + 1;
  };
  const zeigen = () => {
    const ds = wurzel.dataset;
    const aktion = hund.actName ?? '';
    if (ds.aktion !== aktion) ds.aktion = aktion;
    const schlaf = hund.idleNap ? 'tief' : hund.asleep ? 'nickerchen' : '';
    if (ds.schlaf !== schlaf) ds.schlaf = schlaf;
    const b = hund.look ? `${hund.look.x},${hund.look.y}` : '';
    if (ds.blick !== b) ds.blick = b;
    // M574: im Duett (schaut zum Partner, spielt seine Schritte)
    const du = hund.partnerBilder > 0 || hund.folge.length ? '1' : '';
    if ((ds.duett ?? '') !== du) { if (du) ds.duett = du; else delete ds.duett; }
  };
  const einSchritt = () => {
    const t = performance.now();
    hund.look = kommentarBlick && t < kommentarBis ? kommentarBlick : blick && t < blickBis ? blick : null;
    if (schlafen && !hund.ruhig && !hund.act && seitAktivitaet() > schlafNachMs()) einnicken(hund);
    schritt(hund, schlafen);
    malen();
    zeigen();
  };

  const abo: HundAbo = {
    id, rasse,
    sichtbar: () => sichtbar,
    schritt: einSchritt,
    // M574: Bei „Bewegung reduzieren" bleibt von einer Reaktion mit eigenem Wort nur die Sprechblase („Pause?")
    reaktion: (name, opt) => { if (!hund.ruhig) { starten(hund, name, opt); zeigen(); } else if (opt?.wort) sagen(opt.wort); },
    frei: () => frei(hund),
    kannZusehen: () => !hund.ruhig && !hund.asleep && !hund.idleNap && hund.actName !== 'kotzen' && hund.actName !== 'schwindelig'
      && !KITZEL_AKTIONEN.includes(hund.actName ?? ''),
    duett: (schritte, blickX, vorlauf) => { duett(hund, schritte, blickX, vorlauf); zeigen(); },
    wecken: () => { if (hund.idleNap) { wecken(hund); zeigen(); } },
    farben,
    rechteck: () => canvas.getBoundingClientRect(),
  };
  const abmelden = hundAnmelden(abo);
  // M587: Kotzt er, sieht der Partner daneben zu (glotzt, horcht auf oder ekelt sich) — wie in der Eskalations-Edition
  hund.melden = (was) => {
    // M589: Liegt er auf dem Rücken und wird gekrault, will der Partner daneben auch („Ich auch!")
    if (was === 'gekitzelt') {
      kitzelZaehler.eifersucht += nachbarnReagieren(abo, (a) => [a.rasse === 'mops' ? 'betteln' : 'wuff', { wort: 'Ich auch!' }]);
      return;
    }
    schwindelZaehler.zuschauer += nachbarnReagieren(abo, (a) => [a.rasse === 'mops'
      ? (Math.random() < .5 ? 'glotzen' : 'ekeln')
      : (Math.random() < .5 ? 'achtung' : 'ekeln')]);
  };
  /** M589: Liegt der Bildschirmpunkt auf dem Bauch (im Stehen unten am Rumpf; wird er schon gekitzelt, der ganze Hund)? */
  const imBauch = (x: number, y: number, r: DOMRect = canvas.getBoundingClientRect()): boolean => {
    if (!r.width) return false;
    const fx = (x - r.left) / r.width * w, fy = (y - r.top) / r.height * h, z = bauch(hund);
    return fx >= z.x0 && fx <= z.x1 && fy >= z.y0 && fy <= z.y1;
  };
  /** M587: Gesten erst ab hier auswerten — nach einer Reaktion zählen nur neue Runden */
  let gestenAb = 0;

  // Augen folgen dem Zeiger über das ganze Board (wie im Original: drei Lagen je Achse, Totzone um den Kopf)
  const abmeldenZeiger = zeigerAbonnieren({
    aktiv: () => sichtbar && !document.hidden && !zugLaeuft(),
    rahmen: (punkte) => {
      const p = punkte[punkte.length - 1];
      if (!p) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      const mitte = { x: r.left + r.width / 2, y: r.top + r.height * .45 };
      const dx = p.x - mitte.x, dy = p.y - mitte.y;
      const tot = Math.max(12, r.width * .35);
      blick = { x: Math.abs(dx) < tot ? 0 : Math.sign(dx), y: Math.abs(dy) < tot ? 0 : Math.sign(dy) };
      const jetzt = performance.now();
      if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) gespieltBis = jetzt + 4000;
      blickBis = jetzt + BLICK_MS;
      // M587: Kreist der Zeiger um den Hund (Erkennung von Pixi, lib/kreisGeste.ts), wird ihm schwindelig — kreist er
      // weiter, kotzt er einen Regenbogen. Gerechnet wird nur hier, im Rahmen nach einer Zeigerbewegung (kein Takt).
      if (jetzt >= gestenAb) {
        const frisch = punkte.filter((q) => q.t >= gestenAb);
        if (!hund.asleep && istKreisen(frisch, mitte, r.width * .5, jetzt)) {
          const was = gekreist(hund, jetzt);
          if (was) {
            schwindelZaehler[was] += 1;
            gestenAb = jetzt + 600;
            zeigen();
            planen();
          }
        } else if (imBauch(p.x, p.y, r)) {
          // M589: Kitzeln am Bauch — nur, wenn der Zeiger gerade auf dem Bauch ist; gezählt werden nur Wege, die ohne
          // Unterbrechung über den Bauch gehen (so zählt das Streifen beim Kreisen nicht mit)
          kitzelZaehler.geprueft += 1;
          if (istKitzeln(frisch, (q) => imBauch(q.x, q.y, r), jetzt, { lueckenlos: true })) {
            const stufe = gekitzelt(hund, jetzt, p.x < mitte.x ? -1 : 1);
            if (stufe) kitzelZaehler[stufe] += 1;
            zeigen();
            planen();
          }
        }
      }
    },
  });

  /**
   * M589: Kitzeln mit dem Finger. Ein Finger, der auf dem Bauch aufsetzt, kitzelt statt die Karte zu verschieben: die
   * touchmove-Ereignisse dieses Fingers erreichen React Flow und das Board nicht (Zeigerereignisse laufen weiter, die
   * Geste wird wie mit der Maus erkannt). Verschoben wird der Hund mit dem Finger am Kopf. Im weiten Zoom (M343: die
   * Karte ist dort nur Griff, der Finger schwenkt das Board) kitzelt der Finger nicht. Die Fenster-Listener hängen nur,
   * solange so ein Finger liegt.
   */
  let finger = -1;
  const touchHalten = (e: TouchEvent) => { if (finger >= 0 && e.touches.length === 1) e.stopPropagation(); };
  const fingerHoch = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    finger = -1;
    window.removeEventListener('touchmove', touchHalten, true);
    window.removeEventListener('pointerup', fingerHoch, true);
    window.removeEventListener('pointercancel', fingerHoch, true);
  };
  const fingerRunter = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || finger >= 0 || zugLaeuft()) return;
    if (wurzel.closest('[data-weit]')) return;
    if (!imBauch(e.clientX, e.clientY)) return;
    finger = e.pointerId;
    window.addEventListener('touchmove', touchHalten, { capture: true, passive: true });
    window.addEventListener('pointerup', fingerHoch, true);
    window.addEventListener('pointercancel', fingerHoch, true);
  };
  wurzel.addEventListener('pointerdown', fingerRunter);

  // M590: Ab und zu schaut der Hund zu einer Karte daneben und kommentiert sie (nur auf dem Board, nicht auf der Folie)
  const abmeldenKommentar = id && aufBoard ? maskottchenAnmelden({
    id, art: rasse, wurzel,
    sichtbar: () => sichtbar && !document.hidden,
    frei: () => !hund.asleep && !hund.idleNap && !hund.act && !hund.folge.length && hund.partnerBilder <= 0
      && performance.now() >= gespieltBis,
    sagen,
    reagieren: (k: Kommentar) => {
      const ms = blaseDauer(k.text);
      const r = canvas.getBoundingClientRect();
      const richtung = Math.abs(k.dx) < r.width * .3 ? 0 : Math.sign(k.dx);
      kommentarBlick = { x: richtung, y: Math.abs(k.dy) < r.height * .3 ? 0 : Math.sign(k.dy) };
      kommentarBis = performance.now() + Math.min(ms, 4000);
      // M599: ein Gruß oder eine Schalter-Antwort gilt keiner Karte
      if (k.karte) {
        wurzel.dataset.schautZu = k.karte;
        window.setTimeout(() => { if (wurzel.dataset.schautZu === k.karte) delete wurzel.dataset.schautZu; }, ms);
      }
      // „Bewegung reduzieren": nur die Sprechblase
      if (!hund.ruhig) starten(hund, HUND_GESTE[k.geste][rasse], { richtung, wort: k.text });
      sagen(k.text, ms);
      zeigen();
      planen();
    },
  }) : null;

  const sichtWechsel = () => {
    if (sichtbar && !document.hidden) delete wurzel.dataset.ruht; else wurzel.dataset.ruht = '';
    planen();
    kommentarPlanen();   // M590: außerhalb des Bildes steht kein Kommentar-Zeitgeber
  };
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((e) => { sichtbar = e.some((x) => x.isIntersecting); sichtWechsel(); })
    : null;
  io?.observe(wurzel);
  document.addEventListener('visibilitychange', sichtWechsel);
  const bewegungWechsel = () => { hund.ruhig = !!mq?.matches; if (hund.ruhig) { hund.act = null; hund.actName = null; hund.idleNap = false; hund.asleep = false; hund.regenPfuetze = null; hund.eyeMode = null; } };
  mq?.addEventListener?.('change', bewegungWechsel);

  farben();
  zeigen();

  return {
    tippen: (x, y) => {
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      const fx = (x - r.left) / r.width * w, fy = (y - r.top) / r.height * h;
      if (!getroffen(hund, fx, fy)) return;
      wecken(hund);
      angeklickt(hund);
      zeigen();
      planen();
    },
    optionen: (s) => { schlafen = s; if (!s && hund.idleNap) { wecken(hund); zeigen(); } },
    weg: () => {
      abmelden();
      abmeldenZeiger();
      abmeldenKommentar?.();
      wurzel.removeEventListener('pointerdown', fingerRunter);
      if (finger >= 0) fingerHoch({ pointerId: finger } as PointerEvent);
      io?.disconnect();
      document.removeEventListener('visibilitychange', sichtWechsel);
      mq?.removeEventListener?.('change', bewegungWechsel);
      window.clearTimeout(blaseTimer);
      einpasser.weg();
    },
  };
}

export const RASSE_NAME: Record<Rasse, string> = { mops: 'Mops', boxer: 'Boxer' };
export const rasseVon = (v: unknown): Rasse => (v === 'boxer' ? 'boxer' : 'mops');

/** Der lebende Hund — auf dem Board und auf der Folie */
export function HundFigur({ rasse, schlafen = true, name, id, aufBoard = false }: { rasse: Rasse; schlafen?: boolean; name?: string; id?: string; aufBoard?: boolean }) {
  const wurzel = useRef<HTMLDivElement>(null);
  const buehne = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const blase = useRef<HTMLSpanElement>(null);
  const beleber = useRef<Beleber | null>(null);
  const druck = useRef<{ x: number; y: number } | null>(null);
  const { w, h } = flaeche(rasse);

  useEffect(() => {
    if (!wurzel.current || !canvas.current || !blase.current) return;
    const b = beleben(id, rasse, wurzel.current, canvas.current, blase.current, schlafen, aufBoard);
    beleber.current = b;
    return () => { b.weg(); beleber.current = null; };
  }, [rasse]);
  useEffect(() => { beleber.current?.optionen(schlafen); }, [schlafen]);

  // Ganze Vielfache der Originalgröße: die Pixel bleiben scharf (unter 1 wird stufenlos verkleinert)
  useLayoutEffect(() => {
    const el = wurzel.current, b = buehne.current;
    if (!el || !b) return;
    const messen = () => {
      const k0 = Math.min(el.clientWidth / w, el.clientHeight / h);
      const k = k0 >= 1 ? Math.floor(k0) : Math.max(0.1, k0);
      b.style.width = `${Math.round(w * k)}px`;
      b.style.height = `${Math.round(h * k)}px`;
      el.style.setProperty('--hund-k', String(k));
    };
    messen();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);

  const titel = name?.trim();
  return (
    <div
      ref={wurzel}
      className="hund"
      data-rasse={rasse}
      data-aktion=""
      onPointerDown={(e) => { druck.current = { x: e.clientX, y: e.clientY }; }}
      onClick={(e) => {
        const d = druck.current;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;   // war ein Ziehen, kein Tipp
        beleber.current?.tippen(e.clientX, e.clientY);
      }}
    >
      <div ref={buehne} className="hund-buehne">
        <canvas
          ref={canvas}
          className="hund-canvas"
          width={w}
          height={h}
          role="img"
          aria-label={titel ? `${RASSE_NAME[rasse]} „${titel}“` : RASSE_NAME[rasse]}
        />
        <span ref={blase} className="hund-blase" aria-hidden="true" />
      </div>
    </div>
  );
}

export function HundCard({ id, data, selected }: NodeProps<HundNode>) {
  const fest = useKarteFest((data as { von?: string }).von);
  const rasse = rasseVon(data.rasse);
  const name = typeof data.name === 'string' ? data.name : '';
  const schlafen = data.schlafen !== false;
  const setzen = (neu: Partial<HundNode['data']>) => useBoard.getState().updateNodeData(id, neu);
  const unten = (
    <div className="hund-unten">
      {(name || selected) && (
        <div className="meta hund-name">
          <DragTitle className="hund-titel" value={name} placeholder={rasse === 'boxer' ? 'Boxer benennen' : 'Mops benennen'} onChange={(v) => setzen({ name: v.trim() || undefined })} />
        </div>
      )}
      {!fest && (
        <div className="hund-tools nodrag" role="group" aria-label={rasse === 'boxer' ? 'Boxer einstellen' : 'Mops einstellen'}>
          <button
            className={`hund-schlaf${schlafen ? ' gewaehlt' : ''}`}
            aria-pressed={schlafen}
            aria-label="Schlafen erlauben"
            title={schlafen ? 'Nickt nach langer Ruhe ein – klicken: bleibt immer wach' : 'Bleibt immer wach – klicken: darf nach langer Ruhe einnicken'}
            onClick={(e) => { e.stopPropagation(); setzen({ schlafen: schlafen ? false : undefined }); }}
          ><IMond size={14} /></button>
          <KommentarSchalter klasse="hund-kommentar" id={id} />
        </div>
      )}
    </div>
  );
  return (
    <CardShell id={id} selected={selected} minWidth={28} minHeight={36} seitenverhaeltnis ruhig className="hund-karte" aussen={unten}>
      <HundFigur id={id} aufBoard rasse={rasse} schlafen={schlafen} name={name} />
    </CardShell>
  );
}
