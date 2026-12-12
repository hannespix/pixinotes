import { useEffect, useLayoutEffect, useRef } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useBoard, useKarteFest } from '../../store';
import type { HundNode } from '../../types';
import {
  FARBE_EFFEKT, FARBE_HERZ, FARBE_SABBER, FARBE_SCHATTEN, angeklickt, duett, einnicken, flaeche, frei, getroffen, grundPalette, machen,
  rgbaAlsWert, schritt, starten, wecken, type Hund, type Rasse,
} from '../../lib/hundeMotor';
import { hundAnmelden, planen, schlafNachMs, seitAktivitaet } from '../../lib/hundeTakt';
import { zeigerAbonnieren } from '../../lib/pixiZeiger';
import { zugLaeuft } from '../../lib/zugAnzeige';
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
 */

const BLICK_MS = 3000;   // so lange folgen die Augen dem Zeiger nach seiner letzten Bewegung (Original: 3 s)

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

function beleben(id: string | undefined, rasse: Rasse, wurzel: HTMLDivElement, canvas: HTMLCanvasElement, blase: HTMLSpanElement, schlafen0: boolean): Beleber {
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let schlafen = schlafen0;
  let sichtbar = true;
  let blaseTimer = 0;
  let blickBis = -Infinity;
  let blick: { x: number; y: number } | null = null;
  // M570/M491: EIN Textknoten bleibt in der Blase, nur sein Inhalt wechselt — textContent würde den Knoten jedes Mal
  // aus- und einhängen (childList-Mutation, auch mitten im Zug).
  const blaseText = document.createTextNode(blase.textContent ?? '');
  blase.replaceChildren(blaseText);
  const sagen = (text: string) => {
    if (blaseText.data !== text) blaseText.data = text;
    blase.dataset.an = '';
    window.clearTimeout(blaseTimer);
    blaseTimer = window.setTimeout(() => { delete blase.dataset.an; }, 1400);
  };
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
    hund.look = blick && performance.now() < blickBis ? blick : null;
    if (schlafen && !hund.ruhig && !hund.act && seitAktivitaet() > schlafNachMs()) einnicken(hund);
    schritt(hund, schlafen);
    malen();
    zeigen();
  };

  const abmelden = hundAnmelden({
    id, rasse,
    sichtbar: () => sichtbar,
    schritt: einSchritt,
    // M574: Bei „Bewegung reduzieren" bleibt von einer Reaktion mit eigenem Wort nur die Sprechblase („Pause?")
    reaktion: (name, opt) => { if (!hund.ruhig) { starten(hund, name, opt); zeigen(); } else if (opt?.wort) sagen(opt.wort); },
    frei: () => frei(hund),
    duett: (schritte, blickX, vorlauf) => { duett(hund, schritte, blickX, vorlauf); zeigen(); },
    wecken: () => { if (hund.idleNap) { wecken(hund); zeigen(); } },
    farben,
    rechteck: () => canvas.getBoundingClientRect(),
  });

  // Augen folgen dem Zeiger über das ganze Board (wie im Original: drei Lagen je Achse, Totzone um den Kopf)
  const abmeldenZeiger = zeigerAbonnieren({
    aktiv: () => sichtbar && !document.hidden && !zugLaeuft(),
    rahmen: (punkte) => {
      const p = punkte[punkte.length - 1];
      if (!p) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width) return;
      const dx = p.x - (r.left + r.width / 2), dy = p.y - (r.top + r.height * .45);
      const tot = Math.max(12, r.width * .35);
      blick = { x: Math.abs(dx) < tot ? 0 : Math.sign(dx), y: Math.abs(dy) < tot ? 0 : Math.sign(dy) };
      blickBis = performance.now() + BLICK_MS;
    },
  });

  const sichtWechsel = () => {
    if (sichtbar && !document.hidden) delete wurzel.dataset.ruht; else wurzel.dataset.ruht = '';
    planen();
  };
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((e) => { sichtbar = e.some((x) => x.isIntersecting); sichtWechsel(); })
    : null;
  io?.observe(wurzel);
  document.addEventListener('visibilitychange', sichtWechsel);
  const bewegungWechsel = () => { hund.ruhig = !!mq?.matches; if (hund.ruhig) { hund.act = null; hund.actName = null; hund.idleNap = false; hund.asleep = false; } };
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
      io?.disconnect();
      document.removeEventListener('visibilitychange', sichtWechsel);
      mq?.removeEventListener?.('change', bewegungWechsel);
      window.clearTimeout(blaseTimer);
    },
  };
}

export const RASSE_NAME: Record<Rasse, string> = { mops: 'Mops', boxer: 'Boxer' };
export const rasseVon = (v: unknown): Rasse => (v === 'boxer' ? 'boxer' : 'mops');

/** Der lebende Hund — auf dem Board und auf der Folie */
export function HundFigur({ rasse, schlafen = true, name, id }: { rasse: Rasse; schlafen?: boolean; name?: string; id?: string }) {
  const wurzel = useRef<HTMLDivElement>(null);
  const buehne = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const blase = useRef<HTMLSpanElement>(null);
  const beleber = useRef<Beleber | null>(null);
  const druck = useRef<{ x: number; y: number } | null>(null);
  const { w, h } = flaeche(rasse);

  useEffect(() => {
    if (!wurzel.current || !canvas.current || !blase.current) return;
    const b = beleben(id, rasse, wurzel.current, canvas.current, blase.current, schlafen);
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
        </div>
      )}
    </div>
  );
  return (
    <CardShell id={id} selected={selected} minWidth={28} minHeight={36} seitenverhaeltnis ruhig className="hund-karte" aussen={unten}>
      <HundFigur id={id} rasse={rasse} schlafen={schlafen} name={name} />
    </CardShell>
  );
}
