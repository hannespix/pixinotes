// M481: Das Gefühl beim Ziehen — EINE Quelle für die Übersicht (M440) und das Board.
//
// Was sich beim Ziehen der Board-Kacheln in der Übersicht gut anfühlt, lässt sich in vier Teile zerlegen:
//   · Heben   — das Gegriffene wird ein wenig größer und bekommt einen tieferen Schatten (CSS: `.dragging`).
//   · Neigen  — es kippt mit dem Tempo in Zugrichtung, wie ein angehobenes Blatt, und schwingt aus, wenn die
//               Hand stillsteht. Eine gedämpfte Feder (rAF), gedeckelt.
//   · Ausweichen — die anderen machen schon während des Ziehens Platz und gleiten dorthin (CSS-Übergang mit
//               leicht überschwingender Kurve); zieht man weiter, kehren sie zurück.
//   · Landen  — beim Loslassen senkt sich das Gegriffene federnd an seinen Platz.
// Die Kurven und Dauern stehen als Tokens in `styles/00-tokens.css` (`--zieh-*`), die Rechnung hier.
// Übersicht und Board benutzen dieselbe Feder und dasselbe Tempo; das Board außerdem `Ausweichen`
// (die Übersicht weicht über ihr Raster aus, siehe Overview.tsx `vorschau`).

import { anzeigeMelden, anzeigeSetzen, type Anzeige } from './zugAnzeige';

/** Rechtecke in Flächen-Punkten */
export interface Kasten { x: number; y: number; w: number; h: number }

/** Möchte der Mensch wenig Bewegung? Dann weder Feder noch Neigung (nur kurze, ruhige Übergänge). */
export const bewegungArm = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Wie weit sich das Gegriffene höchstens neigt. Kleine Karten und Kacheln wie in der Übersicht (7°), große
 * weniger — eine 800 Punkte breite Gantt-Karte, die um 7° kippt, schwenkt ihre Ecken um fast 50 Punkte.
 */
export const neigungsGrenze = (w: number, h: number): number => Math.max(1.5, Math.min(7, (7 * 260) / Math.max(1, w, h)));

/** Wie stark es sich hebt: wie in der Übersicht (6 %), bei großen Karten höchstens ~14 Punkte mehr je Seite. */
export const hebeSkala = (w: number, h: number): number => 1 + Math.max(0.012, Math.min(0.06, 28 / Math.max(1, w, h)));

/**
 * Tempo in Zugrichtung (x), leicht geglättet — Punkte je Millisekunde. `zeit` in ms (Ereignis- oder
 * performance-Zeit, Hauptsache aus einer Quelle).
 */
export function tempoMesser(x0: number, t0: number) {
  let x = x0; let t = t0; let vx = 0;
  return {
    messen(xNeu: number, tNeu: number): number {
      const dt = Math.max(8, tNeu - t);
      vx = vx * 0.6 + ((xNeu - x) / dt) * 0.4;
      x = xNeu; t = tNeu;
      return vx;
    },
    get vx() { return vx; },
  };
}

/** Grad je (Punkt/ms) — in der Übersicht abgestimmt (M440) */
export const NEIGUNG_JE_TEMPO = 9;

export interface Neigung {
  /** Zielwinkel aus dem Tempo setzen (Punkte/ms in Zugrichtung) */
  tempo(vx: number): void;
  /** Mit 0 bzw. ohne Ziel weiterschwingen (bis Ruhe) — nach dem Loslassen */
  loslassen(): void;
  /** Sofort gerade (Fanglinie hat gegriffen: Kanten müssen dort stehen, wo sie landen) */
  gerade(): void;
  stop(): void;
}

/**
 * Gedämpfte Feder für die Neigung (M440): Das Ziel klingt ab (×0,86 je Bild), der Winkel folgt ihm (×0,22).
 * Schreibt den Winkel als CSS-Variable `variable` an `el`; in Ruhe wird die Variable entfernt.
 */
export function neigungsFeder(ziel1: Element | null | HTMLElement[], variable: string, grenze = 7): Neigung {
  let winkel = 0; let ziel = 0; let raf = 0; let aktiv = true;
  const arm = bewegungArm();
  // M486: auch mehrere Elemente (die gehobenen Karten). Die Variable an der ganzen Fläche zu setzen ließ den Browser
  // je Bild den Stil ALLER Karten neu berechnen (sie erben sie) — mit 200 Karten der größte Posten beim Ziehen.
  const els = (Array.isArray(ziel1) ? ziel1 : ziel1 ? [ziel1] : []) as HTMLElement[];
  const setzen = (w: string | null) => { for (const e of els) if (w === null) e.style.removeProperty(variable); else e.style.setProperty(variable, w); };
  const schreib = () => setzen(`${winkel.toFixed(2)}deg`);
  const schritt = () => {
    ziel *= 0.86;
    winkel += (ziel - winkel) * 0.22;
    schreib();
    if (aktiv || Math.abs(winkel) > 0.05) raf = requestAnimationFrame(schritt);
    else { raf = 0; winkel = 0; setzen(null); }
  };
  const an = () => { if (!raf && !arm) raf = requestAnimationFrame(schritt); };
  an();
  return {
    tempo(vx) { if (arm) return; ziel = Math.max(-grenze, Math.min(grenze, vx * NEIGUNG_JE_TEMPO)); an(); },
    loslassen() { aktiv = false; ziel = 0; an(); },
    gerade() { ziel = 0; winkel = 0; schreib(); },
    stop() { aktiv = false; cancelAnimationFrame(raf); raf = 0; winkel = 0; setzen(null); },
  };
}

/**
 * Minimaler Verschiebe-Vektor, um `andere` aus `schieber` (+`abstand`) herauszudrücken — oder null, wenn sich
 * beide nicht zu nahe kommen. Entlang der Achse mit der geringsten Eindringtiefe (früher lib/physics.ts).
 * M567: `achse` verlangt den Weg auf dieser Achse, auch wenn die andere kürzer wäre (für die Hysterese beim Ausweichen).
 */
export function wegVektor(schieber: Kasten, andere: Kasten, abstand = 12, achse?: 'x' | 'y'): [number, number] | null {
  const ox = Math.min(schieber.x + schieber.w, andere.x + andere.w) - Math.max(schieber.x, andere.x);
  const oy = Math.min(schieber.y + schieber.h, andere.y + andere.h) - Math.max(schieber.y, andere.y);
  const px = ox + abstand;
  const py = oy + abstand;
  if (px <= 0 || py <= 0) return null;
  const cxs = schieber.x + schieber.w / 2; const cys = schieber.y + schieber.h / 2;
  const cxa = andere.x + andere.w / 2; const cya = andere.y + andere.h / 2;
  if (achse ? achse === 'x' : px < py) return [Math.sign(cxa - cxs || 1) * px, 0];
  return [0, Math.sign(cya - cys || 1) * py];
}

/**
 * M567: Was eine ausweichende Karte mit den Rahmen des Boards zu tun hat — einmal beim Greifen gerechnet
 * (`rahmenGrenze`), im Zug nur noch verglichen. Ein Rahmen „hat" die Karten, deren MITTELPUNKT in ihm liegt
 * (M149/M150, `frameMembers`); er zieht sie mit. Ausweichen darf daran nichts ändern.
 *   · `x1…y2`  — diesen Bereich verlässt der Kasten nicht: der Schnitt der Rahmen, in denen die Karte liegt. Ragte sie
 *                vorher schon über einen Rand, darf sie dort so weit ragen wie vorher (nie weiter).
 *   · `mx1…my2` — hier bleibt der Mittelpunkt (dieselben Rahmen, ohne die Zugabe für den Überhang).
 *   · `fremd`   — in diese Rahmen darf der Mittelpunkt nicht hinein (alle übrigen, auch ein kleinerer im eigenen).
 */
export interface Grenze {
  x1: number; y1: number; x2: number; y2: number;
  mx1: number; my1: number; mx2: number; my2: number;
  fremd: readonly Kasten[];
}

export interface Ausweicher { id: string; el: HTMLElement | null; kasten: Kasten; grenze?: Grenze }

/** M485: So viele Stufen tief nimmt eine ausweichende Karte ihre Nachbarn mit (1 = nur die Karten unter der gezogenen) */
export const AUSWEICH_STUFEN = 3;
/** M485: Mit jeder Stufe hält die Kette weniger Abstand (12 → 8 → 5 Punkte) — sie läuft weich aus */
export const STUFEN_DAEMPFUNG = 0.66;
/** M567: So viel Luft (Flächen-Punkte) braucht ein NEU gewählter Weg zum Rahmenrand und zu anderen Karten — behalten
    wird er ohne Luft. Der Unterschied ist die Hysterese: Zittert die Hand an einer Grenze, kippt die Wahl nicht.
    Eine zur Seite gesprungene Karte kehrt erst zurück, wenn die gezogene doppelt so viel weiter weg ist als der
    Ausweich-Abstand (sonst spränge sie an der Berührgrenze hin und her). */
export const WAHL_SPIEL = 8;
/** M567: Die Hand zittert in Bildschirm-Punkten — im weiten Zoom sind 8 Flächen-Punkte nur zwei davon. Darum
    mindestens 6 Bildschirm-Punkte, höchstens 24 Flächen-Punkte (der Innenabstand eines angeordneten Rahmens ist 30). */
export const wahlSpiel = (zoom: number): number => Math.min(24, Math.max(WAHL_SPIEL, 6 / Math.max(0.05, zoom)));

const verschoben = (k: Kasten, v: [number, number]): Kasten => ({ x: k.x + v[0], y: k.y + v[1], w: k.w, h: k.h });

/** M567: Die Grenze einer Karte aus den Rahmen des Boards (vor dem Zug); ohne Rahmen gibt es keine (alles wie M481) */
export function rahmenGrenze(k: Kasten, rahmen: readonly Kasten[]): Grenze | undefined {
  if (!rahmen.length) return undefined;
  const cx = k.x + k.w / 2; const cy = k.y + k.h / 2;
  const drin = rahmen.filter((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h);
  const g = { x1: -Infinity, y1: -Infinity, x2: Infinity, y2: Infinity, mx1: -Infinity, my1: -Infinity, mx2: Infinity, my2: Infinity };
  for (const r of drin) {
    g.x1 = Math.max(g.x1, Math.min(r.x, k.x)); g.y1 = Math.max(g.y1, Math.min(r.y, k.y));
    g.x2 = Math.min(g.x2, Math.max(r.x + r.w, k.x + k.w)); g.y2 = Math.min(g.y2, Math.max(r.y + r.h, k.y + k.h));
    g.mx1 = Math.max(g.mx1, r.x); g.my1 = Math.max(g.my1, r.y); g.mx2 = Math.min(g.mx2, r.x + r.w); g.my2 = Math.min(g.my2, r.y + r.h);
  }
  return { ...g, fremd: drin.length ? rahmen.filter((r) => !drin.includes(r)) : rahmen };
}

/**
 * M567: Passt der Weg `v` zur Grenze? `spiel` verlangt Luft in Zugrichtung (für neu gewählte Wege) — quer dazu
 * ändert sich nichts, dort wird auch nichts verlangt (eine Karte, die 5 Punkte unter dem oberen Rand liegt, darf
 * trotzdem nach rechts).
 */
function gilt(g: Grenze, k: Kasten, v: [number, number], spiel: number): boolean {
  const x = k.x + v[0]; const y = k.y + v[1];
  if (v[0] > 0 ? x + k.w > g.x2 - spiel : v[0] < 0 && x < g.x1 + spiel) return false;
  if (v[1] > 0 ? y + k.h > g.y2 - spiel : v[1] < 0 && y < g.y1 + spiel) return false;
  const cx = x + k.w / 2; const cy = y + k.h / 2;
  if (cx < g.mx1 || cx > g.mx2 || cy < g.my1 || cy > g.my2) return false;
  for (const r of g.fremd) {
    const in0 = cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
    if (in0) return false;
    if (!spiel) continue;
    const nah = (px: number, py: number) => px >= r.x - spiel && px <= r.x + r.w + spiel && py >= r.y - spiel && py <= r.y + r.h + spiel;
    if (nah(cx, cy) && !nah(k.x + k.w / 2, k.y + k.h / 2)) return false;
  }
  return true;
}

/**
 * M567: Der Weg, der `andere` auf EINER Seite ganz aus `schieber` (+`abstand`) herausbringt —
 * 0 rechts, 1 links, 2 unten, 3 oben. Null, wenn sie auf dieser Seite schon frei liegt.
 */
function seitenWeg(schieber: Kasten, andere: Kasten, abstand: number, seite: number): [number, number] | null {
  const v = seite === 0 ? schieber.x + schieber.w + abstand - andere.x
    : seite === 1 ? schieber.x - abstand - andere.x - andere.w
      : seite === 2 ? schieber.y + schieber.h + abstand - andere.y
        : schieber.y - abstand - andere.y - andere.h;
  if (seite % 2 ? v > -0.5 : v < 0.5) return null;
  return seite < 2 ? [v, 0] : [0, v];
}

/** M567: Was eine Karte in diesem Zug zuletzt gewählt hat — 'x'/'y' = kürzester Weg (`wegVektor`) auf dieser Achse,
    0…3 = eine Seite (`seitenWeg`), 'aus' = es gab keinen Weg, sie liegt an ihrem Platz */
type Wahl = 'x' | 'y' | 'aus' | number;

/**
 * Ausweichen während eines Zugs (M481): Wer unter dem gezogenen Kasten liegt, gleitet beiseite — nur als
 * Anzeige (`translate` am Knoten, der Übergang kommt aus dem CSS), ohne den Stand anzufassen. Erst beim
 * Ablegen wird übernommen, was dann noch ausweicht (`ende`). So schreibt ein Zug nichts Zusätzliches in den
 * Verlauf oder an das Live-Team, und wer nur darüber hinwegzieht, findet alles, wie es war.
 *
 * M485: Kettenreaktion — trifft eine ausweichende Karte ihrerseits eine Nachbarin, gleitet die mit (bis
 * `stufen` tief, mit kleiner werdendem Abstand und je Stufe etwas später: `--zieh-stufe` verzögert den Übergang).
 * Nie angestoßen wird, was schon vor dem Zug an der Schiebenden lag (Stapel bleiben Stapel), und nie in die
 * gezogene Karte hinein.
 *
 * M567: Karten mit `grenze` (es gibt Rahmen auf dem Board) weichen nur so aus, dass sich nicht ändert, zu welchen
 * Rahmen sie gehören, und sie nicht (weiter) über einen Rahmenrand ragen. Bis M566 wich Rahmen-Inhalt deshalb gar
 * nicht aus — wer sein Board mit Rahmen gliedert, sah kein Ausweichen mehr. Jetzt:
 *   1. Der kürzeste Weg (wie M481), wenn er zur Grenze passt.
 *   2. Sonst eine der vier Seiten (ganz aus der Schiebenden heraus), die kürzeste zuerst — aber nur auf einen
 *      FREIEN Platz (`hindernisse` = wo die anderen Karten liegen): ein Sprung über eine ganze Kartenlänge soll
 *      Platz schaffen, nicht die nächste Karte verdrängen.
 *   3. Sonst bleibt die Karte liegen ('aus').
 * (Genau, mit Begründung der Abweichungen vom ersten Entwurf: docs/meilensteine/M567-ausweichen-im-rahmen.md.)
 * Ohne Flattern: Eine gewählte Seite bleibt, solange sie passt und die Schiebende nah ist (Nachlauf 2 × `spiel`); neu
 * gewählt wird nur mit Luft (`spiel`), und wer liegen blieb, nimmt auch den kürzesten Weg erst mit Luft wieder.
 * Die Kette rechnet je Karte genauso.
 * Für ALLE Karten (auch ohne Rahmen) neu: An der Diagonale — beide Achsen des kürzesten Wegs fast gleich weit —
 * bleibt die Achse des vorigen Durchgangs, bis die andere um mehr als `spiel` kürzer ist. Vorher sprang die Nachbarin
 * dort bei jedem Zittern der Hand zwischen „zur Seite" und „nach oben" hin und her. Sonst läuft ohne `grenze` alles
 * wie in M481/M485.
 */
export function ausweichen(kandidaten: Ausweicher[], abstand = 12, stufen = 1, hindernisse: ReadonlyArray<{ id: string; k: Kasten }> = [], spiel = WAHL_SPIEL) {
  const versatz = new Map<string, [number, number]>();
  /** M485: wer in diesem Zug je verschoben wurde (gleitet womöglich noch zurück) — die Kanten schauen dorthin */
  const beruehrt = new Set<string>();
  /** M567: Wahl des vorigen Durchgangs je Karte (nur solange sie Kontakt hat) */
  let wahl = new Map<string, Wahl>();
  const setzen = (k: Ausweicher, v: [number, number] | undefined, stufe = 1) => {
    const alt = versatz.get(k.id);
    if (!v) {
      if (!alt) return;
      versatz.delete(k.id);
      if (k.el) { k.el.style.removeProperty('translate'); k.el.style.removeProperty('--zieh-stufe'); stoeren(k.el); }
      return;
    }
    beruehrt.add(k.id);
    if (alt && Math.abs(alt[0] - v[0]) < 0.5 && Math.abs(alt[1] - v[1]) < 0.5) return;
    versatz.set(k.id, v);
    if (k.el) {
      if (stufe > 1) k.el.style.setProperty('--zieh-stufe', String(stufe - 1)); else k.el.style.removeProperty('--zieh-stufe');
      k.el.style.setProperty('translate', `${v[0].toFixed(1)}px ${v[1].toFixed(1)}px`);
      stoeren(k.el);
    }
  };
  /** M567: Liegt dort schon eine andere Karte (an ihrem Platz, mit etwas Luft) oder ist in diesem Durchgang schon
      jemand dorthin ausgewichen? */
  const platzFrei = (k: Ausweicher, v: [number, number], liegt: Kasten[]): boolean => {
    const z = verschoben(k.kasten, v);
    for (const h of hindernisse) if (h.id !== k.id && wegVektor(z, h.k, spiel)) return false;
    for (const b of liegt) if (wegVektor(z, b, 0)) return false;
    return true;
  };
  /**
   * M567: Der Weg von `k` vor `schieber` — [Weg, Wahl], null (Kontakt, aber kein Weg) oder undefined (kein Kontakt).
   * `p` = kürzester Weg (oder null: nur noch im Nachlauf), `tabu` = die gezogene Karte (für die Kette),
   * `w` = Wahl des vorigen Durchgangs.
   */
  const weg = (k: Ausweicher, schieber: Kasten, ab: number, p: [number, number] | null, tabu: Kasten | null, liegt: Kasten[], w: Wahl | undefined): [[number, number], Wahl] | null | undefined => {
    const g = k.grenze;
    const darf = (v: [number, number], luft: number): boolean =>
      (!g || gilt(g, k.kasten, v, luft)) && !(tabu && wegVektor(tabu, verschoben(k.kasten, v), 0));
    // Die einmal gewählte Seite bleibt, solange sie passt — auch noch kurz nach dem Kontakt (Nachlauf)
    if (typeof w === 'number' && (p || wegVektor(schieber, k.kasten, ab + 2 * spiel))) {
      const v = seitenWeg(schieber, k.kasten, ab, w);
      if (v && darf(v, 0)) return [v, w];
    }
    if (!p) return undefined;
    // Kürzester Weg. An der Diagonale bleibt die Achse von eben, solange sie höchstens `spiel` länger ist
    let kurz = p;
    if ((w === 'x' && p[0] === 0) || (w === 'y' && p[1] === 0)) {
      const q = wegVektor(schieber, k.kasten, ab, w);
      if (q && Math.abs(q[0] + q[1]) - Math.abs(p[0] + p[1]) < spiel && darf(q, 0)) kurz = q;
    }
    if (kurz !== p || darf(p, w === 'aus' ? spiel : 0)) return [kurz, kurz[0] !== 0 ? 'x' : 'y'];
    if (!g) return null;
    let best: [[number, number], Wahl] | null = null; let bestL = Infinity;
    for (let s = 0; s < 4; s += 1) {
      const v = seitenWeg(schieber, k.kasten, ab, s);
      if (!v) continue;
      const l = Math.abs(v[0] + v[1]);
      if (l >= bestL || !darf(v, spiel) || !platzFrei(k, v, liegt)) continue;
      best = [v, s]; bestL = l;
    }
    return best;
  };
  return {
    /** Der gezogene Kasten steht jetzt hier */
    setze(kasten: Kasten): void {
      const neu = new Map<string, [[number, number], number]>();
      const merk = new Map<string, Wahl>();
      /** M567: wohin in diesem Durchgang schon jemand ausgewichen ist */
      const liegt: Kasten[] = [];
      let front: Array<[Ausweicher, Kasten]> = [];
      for (const k of kandidaten) {
        const w = wahl.size ? wahl.get(k.id) : undefined;
        const p = wegVektor(kasten, k.kasten, abstand);
        if (!p && typeof w !== 'number') continue;
        const e = weg(k, kasten, abstand, p, null, liegt, w);
        if (e === undefined) continue;
        merk.set(k.id, e ? e[1] : 'aus');
        if (!e) continue;
        const ziel = verschoben(k.kasten, e[0]);
        neu.set(k.id, [e[0], 1]); front.push([k, ziel]); liegt.push(ziel);
      }
      // M485: weitere Stufen — nur, wer noch nicht ausweicht, und nur von einer Nachbarin, mit der er vorher nichts zu tun hatte
      for (let st = 2; st <= stufen && front.length; st += 1) {
        const ab = abstand * STUFEN_DAEMPFUNG ** (st - 1);
        const naechste: Array<[Ausweicher, Kasten]> = [];
        for (const k of kandidaten) {
          if (neu.has(k.id)) continue;
          const w = wahl.size ? wahl.get(k.id) : undefined;
          for (const [f, r] of front) {
            if (wegVektor(f.kasten, k.kasten, 0)) continue;
            const p = wegVektor(r, k.kasten, ab);
            if (!p && typeof w !== 'number') continue;
            // nie in die gezogene Karte hinein (`tabu`); M567: und nur, wie es die Grenze der Karte erlaubt
            const e = weg(k, r, ab, p, kasten, liegt, w);
            if (e === undefined) continue;
            if (!e) { if (!merk.has(k.id)) merk.set(k.id, 'aus'); continue; }
            merk.set(k.id, e[1]);
            const ziel = verschoben(k.kasten, e[0]);
            neu.set(k.id, [e[0], st]); naechste.push([k, ziel]); liegt.push(ziel);
            break;
          }
        }
        front = naechste;
      }
      wahl = merk;
      for (const k of kandidaten) { const n = neu.get(k.id); setzen(k, n?.[0], n?.[1]); }
    },
    /** Was ausweicht, als [id, x, y] in Flächen-Punkten (neue Lage) */
    ende(): Array<[string, number, number]> {
      const raus: Array<[string, number, number]> = [];
      for (const k of kandidaten) {
        const v = versatz.get(k.id);
        if (v) raus.push([k.id, k.kasten.x + v[0], k.kasten.y + v[1]]);
      }
      return raus;
    },
    /** Alle zurück an ihren Platz (gleitend) */
    zurueck(): void { wahl = new Map(); for (const k of kandidaten) setzen(k, undefined); },
    /**
     * M572: Feste Lagen statt Ausweichen (Platz tauschen) — je Karte [dx, dy, Stufe]; wer nicht im Plan steht, gleitet
     * an seinen Platz zurück. Läuft über dasselbe `setzen` wie das Ausweichen: `ende`, `beruehrt` und `zurueck`
     * gelten unverändert, und geschrieben wird nur, was sich ändert.
     */
    lege(plan: ReadonlyMap<string, readonly [number, number, number]>): void {
      wahl = new Map();
      for (const k of kandidaten) { const v = plan.get(k.id); setzen(k, v ? [v[0], v[1]] : undefined, v ? v[2] || 1 : 1); }
    },
    /**
     * M572: Geht das Ausweichen des letzten Durchgangs NICHT auf? — eine Karte blieb liegen, obwohl sie weichen müsste
     * ('aus'), oder eine ausgewichene liegt jetzt auf einer anderen, auf der sie vorher nicht lag (die Kette endet
     * nach `stufen`, am Rahmenrand ist Schluss). Nur gerechnet, wenn jemand fragt — der Zug fragt nur, wenn die
     * gezogene Karte über einer Nachbarin im selben Rahmen steht.
     */
    ungeloest(): boolean {
      for (const w of wahl.values()) if (w === 'aus') return true;
      for (const k of kandidaten) {
        const v = versatz.get(k.id);
        if (!v) continue;
        const z = verschoben(k.kasten, v);
        for (const h of hindernisse) {
          if (h.id === k.id) continue;
          const hv = versatz.get(h.id);
          if (ueberlappt(z, hv ? verschoben(h.k, hv) : h.k) && !ueberlappt(k.kasten, h.k)) return true;
        }
      }
      return false;
    },
    get anzahl() { return versatz.size; },
    beruehrt,
  };
}

/* ───────────────────────── M572: Platz tauschen ───────────────────────── */

/** M572: Überdecken sich zwei Kästen (mehr als `luft` in beiden Richtungen)? */
const ueberlappt = (a: Kasten, b: Kasten, luft = 0.5): boolean =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > luft && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > luft;

/** M572: Ab dieser Deckung (Anteil an der kleineren Fläche) ist ein Platz „gemeint" */
export const TAUSCH_AB = 0.3;
/** M572: Ein anderer Platz löst den gemeinten erst ab, wenn er um so viel mehr gedeckt ist (kein Flattern zwischen zwei
    Plätzen, auch nicht an der Ecke zwischen vieren) … */
export const TAUSCH_WECHSEL = 0.15;
/** M572: … und aufgegeben wird er erst, wenn die gezogene Karte ihn fast ganz verlassen hat */
export const TAUSCH_LOS = 0.08;
/** M572: Zwei Karten liegen „in einer Reihe" (bzw. Spalte), wenn sie sich quer dazu mindestens so weit decken */
export const REIHE_DECKUNG = 0.5;

/** M572: Ein Platz im Rahmen — der Kasten einer Karte vor dem Zug. `id` leer = der Platz, den die gezogene Karte beim
    Greifen frei gemacht hat (ihr „Heimplatz"). */
export interface Platz { id: string; k: Kasten; grenze?: Grenze }
/** M572: Wer wohin gleitet ([dx, dy, Stufe] je Karte) und wo die gezogene Karte beim Ablegen einrastet */
export interface TauschPlan { lagen: Map<string, [number, number, number]>; landung: [number, number]; art: 'reihe' | 'raster' | 'tausch' | 'heim' }

/** M572: Deckung zweier Kästen quer zur Achse (Anteil an der kleineren Ausdehnung) */
const quer = (a: Kasten, b: Kasten, achse: 'x' | 'y'): number => achse === 'x'
  ? (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / Math.max(1, Math.min(a.h, b.h))
  : (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) / Math.max(1, Math.min(a.w, b.w));

/**
 * M572: Die Plätze in Lesereihenfolge — Zeilen sind Karten, die sich senkrecht mindestens zur Hälfte decken; die Zeilen
 * von oben nach unten, in der Zeile von links nach rechts. So liest man ein Raster (und so sortiert die Übersicht).
 */
function leseFolge(plaetze: readonly Platz[]): Platz[] {
  const zeilen: Platz[][] = [];
  for (const p of [...plaetze].sort((a, b) => a.k.y - b.k.y || a.k.x - b.k.x)) {
    const z = zeilen.find((r) => quer(r[0].k, p.k, 'x') >= REIHE_DECKUNG);
    if (z) z.push(p); else zeilen.push([p]);
  }
  return zeilen.flatMap((r) => r.sort((a, b) => a.k.x - b.k.x));
}

/**
 * M572: Der Plan, wenn die gezogene Karte (Heimplatz `heim`) auf den Platz `ziel` soll — in dieser Reihenfolge:
 *   1. **Aufrücken in der Reihe:** Liegen Heimplatz und Ziel in einer Zeile, rücken das Ziel und alles dazwischen um
 *      einen Platz zum Heimplatz hin auf, wie beim Umsortieren einer Liste. Die Reihe wird dabei neu gesetzt: in der
 *      neuen Folge, mit den alten Lücken, vom alten Anfang an — sie ist danach genau so lang wie vorher, darum passt
 *      das auch mit ungleich breiten Karten. Quer zur Reihe behält jede Karte ihre Lage.
 *   2. **Aufrücken im Raster:** Sonst wird in Lesereihenfolge umsortiert (Zeile für Zeile): Wer zwischen Heimplatz und
 *      Ziel liegt, rückt einen Platz weiter und nimmt dort genau die Ecke ein, an der die Karte davor lag. Passt nur bei
 *      Plätzen, die groß genug sind — sonst greift
 *   3. **Aufrücken in der Spalte** (wie 1., senkrecht), und zuletzt
 *   4. **Tauschen:** Die Karte am Ziel gleitet auf den Heimplatz, die gezogene rastet an ihrer Stelle ein (jeweils linke
 *      obere Ecke auf linke obere Ecke).
 * Ein Plan gilt nur, wenn danach nichts übereinander liegt (`andere` = alle Karten an ihrem Platz), jede bewegte Karte in
 * ihren Rahmen bleibt (`gilt`) und die gezogene im selben Rahmen landet (`daheim`). Sonst null — dann bleibt es beim
 * Ausweichen. Reine Rechnung; gerufen nur, wenn ein neuer Platz gemeint ist.
 */
export function tauschPlan(heim: Kasten, ziel: Platz, geschwister: readonly Platz[], andere: ReadonlyArray<{ id: string; k: Kasten }>, daheim: (k: Kasten) => boolean): TauschPlan | null {
  if (!ziel.id) return { lagen: new Map(), landung: [heim.x, heim.y], art: 'heim' };
  const pruefe = (lagen: Map<string, [number, number, number]>, landung: [number, number], art: TauschPlan['art']): TauschPlan | null => {
    const a: Kasten = { x: landung[0], y: landung[1], w: heim.w, h: heim.h };
    if (!daheim(a)) return null;
    const neu: Kasten[] = [a];
    for (const g of geschwister) {
      const v = lagen.get(g.id);
      if (!v) continue;
      if (g.grenze && !gilt(g.grenze, g.k, [v[0], v[1]], 0)) return null;
      neu.push(verschoben(g.k, [v[0], v[1]]));
    }
    for (const o of andere) { if (lagen.has(o.id)) continue; for (const k of neu) if (ueberlappt(k, o.k)) return null; }
    for (let i = 0; i < neu.length; i += 1) for (let j = i + 1; j < neu.length; j += 1) if (ueberlappt(neu[i], neu[j])) return null;
    return { lagen, landung, art };
  };
  const linie = (achse: 'x' | 'y'): TauschPlan | null => {
    const lg = achse === 'x' ? 'w' : 'h';
    const mitte = (k: Kasten): number => k[achse] + k[lg] / 2;
    const b = ziel.k;
    if (quer(heim, b, achse) < REIHE_DECKUNG) return null;
    const vor = mitte(heim) < mitte(b);                      // der Heimplatz liegt vor dem Ziel (links bzw. oben)
    const von = Math.min(mitte(heim), mitte(b)); const bis = Math.max(mitte(heim), mitte(b));
    const reihe = geschwister.filter((g) => g.id === ziel.id
      || (mitte(g.k) > von && mitte(g.k) < bis && quer(g.k, heim, achse) >= REIHE_DECKUNG && quer(g.k, b, achse) >= REIHE_DECKUNG));
    reihe.sort((m, n) => m.k[achse] - n.k[achse]);
    const alt: Kasten[] = vor ? [heim, ...reihe.map((r) => r.k)] : [...reihe.map((r) => r.k), heim];
    const luecken: number[] = [];
    for (let i = 1; i < alt.length; i += 1) {
      const l = alt[i][achse] - alt[i - 1][achse] - alt[i - 1][lg];
      if (l < -0.5) return null;                              // überlappt schon vorher: keine saubere Reihe
      luecken.push(l);
    }
    // neue Folge: die gezogene Karte ans andere Ende, alle anderen rücken zum Heimplatz hin auf
    const folge: Array<Platz | null> = vor ? [...reihe, null] : [null, ...reihe];
    const lagen = new Map<string, [number, number, number]>();
    let pos = alt[0][achse]; let landung = pos;
    folge.forEach((p, i) => {
      if (p) {
        const d = pos - p.k[achse];
        // Stufe: wer dem Ziel am nächsten liegt, gleitet zuerst (höchstens drei Stufen, wie die Kette aus M485)
        const stufe = Math.min(AUSWEICH_STUFEN, vor ? folge.length - 1 - i : i);
        if (Math.abs(d) > 0.5) lagen.set(p.id, achse === 'x' ? [d, 0, stufe] : [0, d, stufe]);
      } else landung = pos;
      pos += (p ? p.k : heim)[lg] + (luecken[i] ?? 0);
    });
    return pruefe(lagen, achse === 'x' ? [landung, heim.y] : [heim.x, landung], 'reihe');
  };
  const raster = (): TauschPlan | null => {
    const HEIM: Platz = { id: '', k: heim };
    const folge = leseFolge([HEIM, ...geschwister]);
    const i = folge.indexOf(HEIM); const j = folge.findIndex((p) => p.id === ziel.id);
    if (i < 0 || j < 0) return null;
    const neu = folge.filter((p) => p !== HEIM); neu.splice(j, 0, HEIM);
    const lagen = new Map<string, [number, number, number]>();
    let landung: [number, number] = [heim.x, heim.y];
    for (let t = Math.min(i, j); t <= Math.max(i, j); t += 1) {
      const p = neu[t]; const platz = folge[t].k;
      if (p === HEIM) { landung = [platz.x, platz.y]; continue; }
      const d: [number, number] = [platz.x - p.k.x, platz.y - p.k.y];
      if (Math.abs(d[0]) > 0.5 || Math.abs(d[1]) > 0.5) lagen.set(p.id, [d[0], d[1], Math.min(AUSWEICH_STUFEN, Math.abs(t - j) + 1)]);
    }
    return pruefe(lagen, landung, 'raster');
  };
  return linie('x') ?? raster() ?? linie('y')
    ?? pruefe(new Map([[ziel.id, [heim.x - ziel.k.x, heim.y - ziel.k.y, 1] as [number, number, number]]]), [ziel.k.x, ziel.k.y], 'tausch');
}

/**
 * Übernommene Ausweich-Lage ohne Ruck: Der Knoten trägt noch `translate`; sobald React Flow ihn an die neue
 * Lage gesetzt hat (Inline-`transform`), fällt `translate` weg — im selben Bild und ohne Übergang.
 */
export function versatzAufloesen(el: HTMLElement, x: number, y: number, id?: string): void {
  let n = 0;
  const pruefen = () => {
    const tr = el.style.transform;
    const m = /translate\(\s*(-?[\d.e+-]+)px\s*,\s*(-?[\d.e+-]+)px/.exec(tr);
    const da = !!m && Math.abs(Number(m[1]) - x) < 0.6 && Math.abs(Number(m[2]) - y) < 0.6;
    if (da || ++n > 30) {
      const tr0 = el.style.transition;
      el.style.transition = 'none';
      el.style.removeProperty('translate');
      el.style.removeProperty('--zieh-stufe');
      stoeren(el);
      // M485: die Kanten im selben Bild zurück auf den Stand — der trägt jetzt die neue Lage
      if (id) { anzeigeSetzen(id); anzeigeMelden(); }
      void el.offsetWidth; // Stil jetzt anwenden, bevor der Übergang zurückkommt
      el.style.transition = tr0;
      return;
    }
    requestAnimationFrame(pruefen);
  };
  pruefen();
}

/**
 * M485: Die Kanten folgen der sichtbaren Karte. Gehoben, geneigt und ausgewichen wird über CSS am Knoten (mit
 * Übergängen); was davon gerade zu sehen ist, liest dieser Beobachter je Bild aus dem berechneten Stil (`translate`,
 * `scale`, `rotate` — mitten im Übergang der aktuelle Zwischenwert) und gibt es über lib/zugAnzeige.ts an die
 * Kanten. Nur, solange sich etwas bewegt — ohne Kanten auf dem Board läuft er gar nicht. M486: auch Karten ohne
 * eigene Verbindung (mit dem Ziel ihres Ausweichens), denn Kanten weichen ihnen aus (LabeledEdge).
 * Geschrieben wird dabei nichts (kein Stand, kein Verlauf, kein Live-Team).
 */
/**
 * M491: Was eine Karte zeigen SOLL, wenn kein Übergang mehr läuft — aus ihrem Inline-Stil und denselben Regeln wie
 * im CSS (34-praesentation.css, „Ziehen"): `translate` steht inline, die gehobene Karte trägt `--zieh-skala` und
 * `--zieh-neigung` (die Neigung hat keinen Übergang, ihre Feder rechnet in JS), flach bei „weniger Bewegung".
 * M505: An der Fanglinie wird sie nicht mehr schlagartig flach — `--zieh-hub` (1 = gehoben, 0 = flach) gleitet,
 * Skala und Neigung im CSS sind damit gewichtet.
 */
function erwartet(e: HTMLElement, arm: boolean): Anzeige {
  const tr = e.style.translate || 'none';
  const t = tr === 'none' ? [] : tr.split(' ').map(parseFloat);
  const g = e.dataset.gehoben;
  const h = parseFloat(e.style.getPropertyValue('--zieh-hub'));
  const hub = Number.isNaN(h) ? 1 : h;
  const s = g === 'an' && !arm ? 1 + ((parseFloat(e.style.getPropertyValue('--zieh-skala')) || 1) - 1) * hub : 1;
  const w = g && !arm ? (parseFloat(e.style.getPropertyValue('--zieh-neigung')) || 0) * hub : 0;
  return [t[0] || 0, t[1] || 0, s, w];
}
const gleich = (a: Anzeige, b: Anzeige): boolean =>
  Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[2] - b[2]) < 1e-4 && Math.abs(a[3] - b[3]) < 0.01;
/**
 * M491: Wie oft hintereinander der berechnete Stil einer Karte schon genau dem erwarteten entsprach. Ab zwei Mal
 * (einmal könnte ein überschwingender Übergang zufällig durchs Ziel laufen) ist sie „ruhig": Dann liest der
 * Beobachter nicht mehr `getComputedStyle` (das erzwang je Bild eine Stil-Rechnung mitten im Bild, im Profil der
 * größte JS-Posten beim Ziehen mit Verbindungen), sondern nimmt das Erwartete. Jede Änderung, die einen Übergang
 * startet, stört die Ruhe wieder (`stoeren`).
 */
const ruhe = new WeakMap<HTMLElement, number>();
const stoeren = (e: HTMLElement | null | undefined): void => { if (e) ruhe.delete(e); };

export function kantenBeobachter(elVon: (id: string) => HTMLElement | null, beobachtet: () => Iterable<string>, verbunden: ReadonlySet<string>) {
  const zuletzt = new Map<string, Anzeige>();
  const els = new Map<string, HTMLElement | null>();
  const arm = bewegungArm();
  let raf = 0; let bis = Infinity;
  const lesen = () => {
    raf = 0;
    let bewegt = false; let geaendert = false;
    for (const id of beobachtet()) {
      let e = els.get(id);
      if (e === undefined) { e = elVon(id); els.set(id, e); }
      if (!e?.isConnected) continue;
      // M486: Karten ohne eigene Verbindung sind für die Kanten nur Hindernis — dafür reicht das Ziel des Ausweichens
      // (Inline-Stil, kostet nichts). Den berechneten Stil zu lesen erzwingt eine Stil-Rechnung mitten im Bild.
      let a: Anzeige;
      if (!verbunden.has(id)) {
        const tr = e.style.translate || 'none';
        const t = tr === 'none' ? [] : tr.split(' ').map(parseFloat);
        a = [t[0] || 0, t[1] || 0, 1, 0];
      } else if ((ruhe.get(e) ?? 0) >= 2) a = erwartet(e, arm);
      else {
        const cs = getComputedStyle(e);
        const t = cs.translate === 'none' ? [] : cs.translate.split(' ').map(parseFloat);
        a = [t[0] || 0, t[1] || 0, cs.scale === 'none' ? 1 : parseFloat(cs.scale) || 1, cs.rotate === 'none' ? 0 : parseFloat(cs.rotate) || 0];
        ruhe.set(e, gleich(a, erwartet(e, arm)) ? (ruhe.get(e) ?? 0) + 1 : 0);
      }
      const alt = zuletzt.get(id);
      if (Math.abs(a[0]) < 0.05 && Math.abs(a[1]) < 0.05 && Math.abs(a[2] - 1) < 1e-4 && Math.abs(a[3]) < 0.01) {
        if (alt) { zuletzt.delete(id); anzeigeSetzen(id); geaendert = true; }
        continue;
      }
      bewegt = true;
      if (alt && a.every((v, i) => Math.abs(v - alt[i]) < 0.01)) continue;
      zuletzt.set(id, a); anzeigeSetzen(id, a); geaendert = true;
    }
    if (bewegt || performance.now() < bis) raf = requestAnimationFrame(lesen);
    else if (zuletzt.size) { for (const id of zuletzt.keys()) anzeigeSetzen(id); zuletzt.clear(); geaendert = true; }   // nichts hängen lassen
    if (geaendert) anzeigeMelden();
  };
  const an = () => { if (!raf) raf = requestAnimationFrame(lesen); };
  an();
  return {
    /** Zug vorbei: noch so lange schauen, bis Landen und Zurückgleiten vorbei sind */
    nachlauf(ms: number) { bis = performance.now() + ms; an(); },
  };
}

/* ───────────────────────── M505: weich einrasten ───────────────────────── */

/** M505: Welcher Zug eine Karte gerade führt — ein spät aufräumender alter Zug fasst die des neuen nicht an */
const weichBesitzer = new WeakMap<HTMLElement, object>();

/**
 * M505: Einrasten ohne Ruck. Die Fanglinie (bzw. das Raster) setzt die Lage im Stand hart — dort soll die Karte
 * landen, und Kanten, Linien, Speicher rechnen damit. Gesehen wird aber die Lage im Stand PLUS ein Versatz
 * (`translate` an der gehobenen Karte): Springt die Lage im Stand, weil die Karte einrastet, sich löst oder zum
 * nächsten Rasterpunkt wechselt, nimmt der Versatz den Sprung auf (die Karte steht im selben Bild noch dort, wo
 * sie war) und klingt nach der Uhr ab (`e^(−dt/τ)`, gleich schnell bei 30 und 60 Bildern je Sekunde). Bleibt die
 * Karte an derselben Stelle eingerastet, ändert sich nichts — sie haftet, auch wenn der Zeiger weiterwandert.
 *
 * Dazu `--zieh-hub` (1 = gehoben, 0 = flach): An der Fanglinie klingen Heben und Neigung damit ab statt
 * abzubrechen, beim Lösen kommen sie ebenso zurück. Die Neigungs-Feder rechnet derweil unsichtbar weiter.
 *
 * Bei „weniger Bewegung" nichts davon (wie bisher: kein Gleiten, keine Feder).
 */
function weichesEinrasten(els: HTMLElement[]) {
  const arm = bewegungArm();
  const ich = {};
  for (const e of els) { weichBesitzer.set(e, ich); e.style.removeProperty('--zieh-hub'); e.removeAttribute('data-hub'); }
  let ox = 0; let oy = 0;             // Versatz der Anzeige gegenüber dem Stand (Flächen-Punkte)
  let dx = 0; let dy = 0;             // aktueller Fang-Versatz (Stand − Zeiger)
  let zx: number | null = null; let zy: number | null = null;
  let rx: number | null = null; let ry: number | null = null;   // Lage unter dem Zeiger beim letzten Ereignis
  let hub = 1; let hubZiel = 1; let hubAn = false;
  let raf = 0; let t = 0; let vorbei = false; const beginn = performance.now();
  const schreibVersatz = () => {
    const leer = Math.abs(ox) < 0.05 && Math.abs(oy) < 0.05;
    if (leer) { ox = 0; oy = 0; }
    for (const e of els) {
      if (leer) e.style.removeProperty('translate');
      else e.style.setProperty('translate', `${ox.toFixed(2)}px ${oy.toFixed(2)}px`);
    }
  };
  const schreibHub = () => {
    if (!hubAn && hub < 1 && !vorbei) {
      // die Skala folgt dem Hub ab jetzt Bild für Bild — ohne CSS-Übergang (der liefe sonst jedes Bild neu an)
      hubAn = true;
      for (const e of els) { e.setAttribute('data-hub', ''); stoeren(e); }
    }
    for (const e of els) e.style.setProperty('--zieh-hub', hub.toFixed(3));
  };
  const lauf = (jetzt: number) => {
    raf = 0;
    const dt = Math.min(100, Math.max(0, jetzt - t)); t = jetzt;
    if (!vorbei && (ox || oy)) {
      const k = Math.exp(-dt / FANG_TAU_MS);
      ox *= k; oy *= k;
      schreibVersatz();
    }
    if (hub !== hubZiel) {
      hub = hubZiel + (hub - hubZiel) * Math.exp(-dt / HUB_TAU_MS);
      if (Math.abs(hub - hubZiel) < 0.002) hub = hubZiel;
      schreibHub();
    }
    // Während des Zugs läuft der Rückruf durchgehend (kostet nichts, wenn nichts gleitet): So bleibt er in jedem Bild
    // vor dem Kanten-Beobachter, der dieselbe Lage liest (zugStarten legt ihn zuerst an). Sicherheitsnetz: Karte weg
    // oder nie beendet (kein `ende`) — dann hört er auf
    if (!vorbei && els.some((e) => e.isConnected) && jetzt - beginn < 600_000) raf = requestAnimationFrame(lauf);
    else if (hub !== hubZiel) raf = requestAnimationFrame(lauf);
  };
  const an = () => { if (!raf) { t = performance.now(); raf = requestAnimationFrame(lauf); } };
  an();
  return {
    fang(e: Einrasten): void {
      if (vorbei) return;
      // Sprung je Achse nur, wenn sich die Fangstelle ändert (einrasten, lösen, andere Stelle). Bleibt sie, ändert
      // sich der Fang-Versatz nur, weil der Zeiger wandert — die Karte haftet, es gibt nichts aufzunehmen.
      const gleichX = e.zx === null ? zx === null : zx !== null && Math.abs(e.zx - zx) < 0.01;
      const gleichY = e.zy === null ? zy === null : zy !== null && Math.abs(e.zy - zy) < 0.01;
      // Geht der Sprung in der Bewegung des Zeigers unter (höchstens halb so groß wie sein Schritt in diesem
      // Ereignis), rastet die Karte direkt ein: Sie bewegt sich in diesem Bild dann zwischen dem halben und dem
      // anderthalbfachen Schritt, hält nie an und kehrt nie um — und es gibt kein Gleiten, das Bilder kostet, in
      // denen sich sonst nichts bewegt (jedes bewegte Bild lässt alle betroffenen Kanten neu zeichnen, m491).
      const schrittX = rx === null ? 0 : Math.abs(e.rx - rx); const schrittY = ry === null ? 0 : Math.abs(e.ry - ry);
      if (!arm) {
        if (!gleichX && Math.abs(e.dx - dx) > schrittX / 2) ox -= e.dx - dx;
        if (!gleichY && Math.abs(e.dy - dy) > schrittY / 2) oy -= e.dy - dy;
      }
      dx = e.dx; dy = e.dy; zx = e.zx; zy = e.zy; rx = e.rx; ry = e.ry;
      if (!gleichX || !gleichY) { schreibVersatz(); if (ox || oy) an(); }
    },
    flach(gerastet: boolean): void {
      if (arm) return;
      const ziel = gerastet ? 0 : 1;
      if (ziel !== hubZiel) { hubZiel = ziel; an(); }
    },
    versatz: (): [number, number] => [dx, dy],
    /** Loslassen: den Rest des Versatzes übernimmt der CSS-Übergang (Lande-Feder), der Hub klingt zu Ende */
    ende(): void {
      vorbei = true;
      if (ox || oy) { ox = 0; oy = 0; for (const e of els) { e.style.removeProperty('translate'); stoeren(e); } }
      for (const e of els) { e.removeAttribute('data-hub'); stoeren(e); }
      if (hub !== hubZiel) an();
      window.setTimeout(() => {
        for (const e of els) if (weichBesitzer.get(e) === ich) { e.style.removeProperty('--zieh-hub'); weichBesitzer.delete(e); stoeren(e); }
      }, LANDEN_MS + 50);
    },
  };
}

/* ───────────────────────── Ein Zug auf dem Board ───────────────────────── */

/** M481: Bis zu so vielen gezogenen Karten heben sie sich und lassen Nachbarn ausweichen (darüber: ruhig, Leistung) */
export const ZIEH_HEBEN_MAX = 6;
/** Abstand, den ausweichende Nachbarn zur gezogenen Karte halten (Flächen-Punkte) */
export const AUSWEICH_ABSTAND = 12;
/** So lange hält die abgelegte Karte ihre Neigung als Anzeige (Feder schwingt aus, Skala landet) */
export const LANDEN_MS = 650;

/* M504: Bewusst stapeln. Ausweichen ist der Normalfall; wer eine Karte aber AUF eine andere legen will, hält kurz
   still (Verweilen = Absicht) oder hält Alt (⌥) gedrückt (niemand weicht aus, frei übereinander). */
/** So lange muss die gezogene Karte über einer anderen stillstehen, bis diese zum Stapel-Ziel wird */
export const VERWEILEN_MS = 450;
/** So viel Zittern (Bildschirm-Punkte) zählt noch als Stillhalten — Finger zittern mehr als die Maus */
export const RUHE_PX = 10;
/** Wer sich so weit (Bildschirm-Punkte) vom Verweil-Punkt entfernt, hebt das Ziel wieder auf */
export const LOESEN_PX = 28;
/** Kaskaden-Versatz eines Stapels — derselbe wie Dock → Anordnen → „Stapeln (überlappend)" (lib/arrange.ts
    `layoutStack`): die Kopfzeile der Karte darunter bleibt lesbar */
export const STAPEL_DX = 26;
export const STAPEL_DY = 46;
/** So lange (ms) muss jemand über derselben Karte hin und her ziehen, bis einmal der Hinweis aufs Stapeln kommt */
export const JAGD_MS = 1600;
const GELERNT = 'pixinotes-stapel-gelernt';
const merk = (k: string): boolean => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
const merken = (k: string): void => { try { localStorage.setItem(k, '1'); } catch { /* privat: dann eben nicht */ } };
/** Der einmalige Hinweis (deutsch; die Oberfläche übersetzt ihn über src/sprache/en.json) */
export const STAPEL_HINWEIS = 'Halte die Karte kurz still, dann legt sie sich auf die andere (Stapel). Mit Alt weicht nichts aus.';
export const STAPEL_HINWEIS_FINGER = 'Halte die Karte kurz still, dann legt sie sich auf die andere (Stapel).';

/** Wie viel von der kleineren Fläche zwei Kästen gemeinsam haben (0…1) */
const deckung = (a: Kasten, b: Kasten): number => {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (ox <= 0 || oy <= 0) return 0;
  return (ox * oy) / Math.max(1, Math.min(a.w * a.h, b.w * b.h));
};

/** Was der Zug von einer Karte wissen muss (passt auf die Knoten von React Flow) */
export interface ZugKnoten {
  id: string; type?: string; selected?: boolean; hidden?: boolean; archived?: boolean; zIndex?: number;
  position: { x: number; y: number };
  measured?: { width?: number; height?: number }; width?: number | null; height?: number | null;
}
/**
 * M505: Was das Einrasten (Fanglinie oder Raster) mit der Lage im Stand macht — `dx`/`dy` = Versatz gegenüber der
 * Lage unter dem Zeiger, `zx`/`zy` = Stelle, an der die Achse einrastet (null = frei), `rx`/`ry` = Lage unter dem
 * Zeiger (ungefangen), daraus der Schritt dieses Ereignisses.
 */
export interface Einrasten { dx: number; dy: number; zx: number | null; zy: number | null; rx: number; ry: number }
/** M505: Zeitkonstante, mit der die Karte an die Fangstelle gleitet (95 % nach ~105 ms) */
export const FANG_TAU_MS = 35;
/** M505: … und mit der Heben und Neigung an der Fanglinie abklingen bzw. zurückkommen */
export const HUB_TAU_MS = 40;

export interface Zug {
  /** Die gegriffene Karte steht jetzt bei (x, y); `zoom` für das Tempo am Bildschirm, `gerastet` = Fanglinie greift.
      M504: `alt` = Alt/⌥ gedrückt (frei übereinander), `finger` = Touch (für den Hinweis), `zeiger` = Maus bzw. Finger
      in Flächen-Punkten (das Stapel-Ziel ist die Karte darunter) */
  schritt(x: number, y: number, zoom: number, gerastet: boolean, art?: { alt?: boolean; finger?: boolean; zeiger?: { x: number; y: number } }): void;
  /** M504: Alt gedrückt bzw. losgelassen, auch ohne Mausbewegung */
  frei(an: boolean): void;
  /**
   * M505: Das Einrasten hat die Lage im Stand verschoben (Board.tsx `onNodesChangeFang`, VOR `schritt`). Springt sie
   * dabei (einrasten, lösen, nächster Rasterpunkt), übernimmt die Anzeige den Sprung als Versatz und gleitet ihn ab.
   */
  fang(e: Einrasten): void;
  /** Loslassen (oder abbrechen): liefert, was ausgewichen bleibt — als [id, x, y] zum Übernehmen. M504: mit Stapel-Ziel
      die neue Lage der gezogenen Karten auf dem Stapel (und kein Ausweichen) */
  ende(abbrechen?: boolean): Array<[string, number, number]>;
  /** M504: nach `ende` — die gestapelten Karten von unten nach oben (leer ohne Stapel-Ziel) */
  readonly gestapelt: string[];
  /** Nach dem Übernehmen: Versatz an genau diesen Karten ohne Ruck auflösen */
  aufloesen(lagen: Array<[string, number, number]>): void;
}

const masse = (n: ZugKnoten) => ({ w: n.measured?.width ?? n.width ?? 260, h: n.measured?.height ?? n.height ?? 120 });

/**
 * Beginnt einen Zug mit Gefühl (Board.tsx ruft es aus `onNodeDragStart`). Null, wenn nichts zu tun ist: große
 * Auswahl, Rahmen dabei. Ausweichen nur, was beim Greifen NICHT schon unter der Karte lag (Stapel bleiben Stapel),
 * keine Rahmen, nichts Archiviertes. M567: Rahmen-Inhalt weicht jetzt mit aus — jede Karte innerhalb ihrer
 * `Grenze` (bleibt in ihren Rahmen, rutscht in keinen fremden; `ausweichen`).
 */
export function zugStarten(wurzel: HTMLElement, gegriffen: ZugKnoten, alle: ZugKnoten[], zoom: number, verbunden?: ReadonlySet<string>, melden?: (text: string) => void): Zug | null {
  const bewegt = gegriffen.selected ? alle.filter((n) => n.selected) : alle.filter((n) => n.id === gegriffen.id);
  if (bewegt.length === 0 || bewegt.length > ZIEH_HEBEN_MAX || bewegt.some((n) => n.type === 'frame')) return null;
  const el = (id: string) => wurzel.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
  let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
  for (const n of bewegt) { const m = masse(n); x1 = Math.min(x1, n.position.x); y1 = Math.min(y1, n.position.y); x2 = Math.max(x2, n.position.x + m.w); y2 = Math.max(y2, n.position.y + m.h); }
  const kasten: Kasten = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  const x0 = gegriffen.position.x; const y0 = gegriffen.position.y;
  const gehoben: Array<{ el: HTMLElement; dx: number; dy: number }> = [];
  for (const n of bewegt) {
    const e = el(n.id);
    if (!e) continue;
    const m = masse(n);
    e.style.setProperty('--zieh-skala', String(hebeSkala(m.w, m.h)));
    e.style.setProperty('--zieh-x', `${n.position.x}px`);
    e.style.setProperty('--zieh-y', `${n.position.y}px`);
    e.dataset.gehoben = 'an';
    stoeren(e);
    gehoben.push({ el: e, dx: n.position.x - x0, dy: n.position.y - y0 });
  }
  const ids = new Set(bewegt.map((n) => n.id));
  // M567: Die Rahmen einmal vor dem Zug — je Kandidat wird daraus seine Grenze (im Zug nur noch Vergleiche, nichts
  // wird je Bild neu aus dem Stand gelesen)
  const rahmen: Kasten[] = alle.filter((n) => n.type === 'frame' && !n.archived).map((f) => ({ x: f.position.x, y: f.position.y, ...masse(f) }));
  const kandidaten: Ausweicher[] = [];
  /* M504: Stapel-Ziel kann jede sichtbare Karte sein, die nicht mitgezogen wird. M567: dieselbe Liste sagt dem
     Ausweichen, wo schon eine Karte liegt (ein Sprung zur Seite geht nur auf einen freien Platz). */
  interface Stapelbar { id: string; z: number; i: number; k: Kasten }
  const stapelbar: Stapelbar[] = [];
  alle.forEach((n, i) => {
    if (ids.has(n.id) || n.type === 'frame' || n.archived || n.hidden) return;
    const k = { x: n.position.x, y: n.position.y, ...masse(n) };
    stapelbar.push({ id: n.id, z: n.zIndex ?? 0, i, k });
    if (wegVektor(kasten, k, 0)) return;
    kandidaten.push({ id: n.id, el: el(n.id), kasten: k, grenze: rahmenGrenze(k, rahmen) });
  });
  // M485: Kettenreaktion über mehrere Stufen — nicht bei „weniger Bewegung"
  const aus = kandidaten.length ? ausweichen(kandidaten, AUSWEICH_ABSTAND, bewegungArm() ? 1 : AUSWEICH_STUFEN, stapelbar, wahlSpiel(zoom)) : null;
  // M505: Fang-Gleiten und Neigung VOR dem Kanten-Beobachter anlegen — ihre Bild-Rückrufe laufen dann in jedem Bild
  // vor seinem, und die Kanten lesen schon die Lage dieses Bilds (sonst hinkten sie ein Bild hinterher)
  const weich = weichesEinrasten(gehoben.map((g) => g.el));
  const beob = verbunden?.size
    ? kantenBeobachter(el, function* () { for (const n of bewegt) yield n.id; if (aus) yield* aus.beruehrt; }, verbunden)
    : null;
  const neigung = neigungsFeder(gehoben.map((g) => g.el), '--zieh-neigung', neigungsGrenze(kasten.w, kasten.h));
  const tempo = tempoMesser(x0 * zoom, performance.now());
  /* ── M504: Stapeln ──
     Ziel kann jede sichtbare Karte sein, die nicht mitgezogen wird (`stapelbar`, auch was schon beim Greifen
     darunter lag). Gerechnet wird mit der Lage VOR dem Zug: Das Ziel ist ja gerade ausgewichen, gemeint ist die
     Stelle, an der es lag. Alles nur Anzeige — in den Stand kommt erst das Ablegen. */
  const ausweichend = new Set(kandidaten.map((k) => k.id));
  /* ── M572: Platz tauschen ──
     Nur eine einzelne Karte, die aus einem Rahmen gegriffen wurde, und nur mit ihren „Geschwistern" (genau denselben
     Rahmen zugehörig). Der Heimplatz ist der Kasten beim Greifen. Alles einmal hier gerechnet; im Zug je Ereignis eine
     Schleife über die Geschwister (Deckung) — mehr nur, wenn ein Platz gemeint ist. */
  const zuRahmen = (k: Kasten): string => {
    const cx = k.x + k.w / 2; const cy = k.y + k.h / 2; let s = '';
    for (let i = 0; i < rahmen.length; i += 1) { const r = rahmen[i]; if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) s += `${i},`; }
    return s;
  };
  const heimRahmen = aus && bewegt.length === 1 && rahmen.length ? zuRahmen(kasten) : '';
  const HEIM: Platz = { id: '', k: kasten };
  const geschwister: Platz[] = heimRahmen ? kandidaten.filter((k) => zuRahmen(k.kasten) === heimRahmen).map((k) => ({ id: k.id, k: k.kasten, grenze: k.grenze })) : [];
  const daheim = (k: Kasten): boolean => zuRahmen(k) === heimRahmen;
  let tZiel: Platz | null = null; let tPlan: TauschPlan | null = null;
  const tauschAus = (): void => { tZiel = null; tPlan = null; };
  let box: Kasten = kasten;
  /**
   * M572: Ausweichen — und wo es nicht aufgeht, Platz tauschen. Solange ein Platz gemeint ist (`tZiel`), liegt der Plan
   * fest; er wechselt nur, wenn ein anderer Platz klar mehr gedeckt ist, und endet, wenn die Karte ihn verlässt.
   */
  const ordnen = (): void => {
    if (!aus) return;
    if (!geschwister.length) { aus.setze(box); return; }
    let best: Platz | null = null; let bd = 0;
    { const d = deckung(box, HEIM.k); if (d > bd) { bd = d; best = HEIM; } }
    for (const p of geschwister) { const d = deckung(box, p.k); if (d > bd) { bd = d; best = p; } }
    if (tZiel) {
      const jetzt = deckung(box, tZiel.k);
      if (best && best !== tZiel && bd >= TAUSCH_AB && bd > jetzt + TAUSCH_WECHSEL) {
        const p = tauschPlan(kasten, best, geschwister, stapelbar, daheim);
        if (p) { tZiel = best; tPlan = p; aus.lege(p.lagen); return; }
      }
      if (jetzt >= TAUSCH_LOS) return;
      tauschAus(); aus.zurueck();
    }
    aus.setze(box);
    if (best && best.id && bd >= TAUSCH_AB && aus.ungeloest()) {
      const p = tauschPlan(kasten, best, geschwister, stapelbar, daheim);
      if (p) { tZiel = best; tPlan = p; aus.lege(p.lagen); }
    }
  };
  let sx = x0 * zoom; let sy = y0 * zoom;
  let ruheX = sx; let ruheY = sy; let uhr = 0;
  let ziel: Stapelbar | null = null; let zielEl: HTMLElement | null = null; let zielX = 0; let zielY = 0;
  let frei = false; let vorbei = false; let gestapelt: string[] = [];
  let hinweisNoch = !!melden && !merk(GELERNT); let jagdId = ''; let jagd = 0; let jagdT = 0; let finger = false;
  let zeiger: { x: number; y: number } | null = null;
  /**
   * Das Ziel ist die Karte unter dem Zeiger (Maus bzw. Finger) — wie bei jedem Ablegen: man zeigt, wohin. Liegen dort
   * mehrere (ein Stapel), die oberste. Ohne Zeiger: die Karte, die die gezogene am meisten überdeckt (mindestens ein
   * Viertel der kleineren Fläche).
   */
  const zielFinden = (k: Kasten): Stapelbar | null => {
    let best: Stapelbar | null = null;
    if (zeiger) {
      const p = zeiger;
      for (const s of stapelbar) {
        if (p.x < s.k.x || p.x > s.k.x + s.k.w || p.y < s.k.y || p.y > s.k.y + s.k.h) continue;
        if (!best || s.z > best.z || (s.z === best.z && s.i > best.i)) best = s;
      }
      return best;
    }
    let bestD = 0.25;
    for (const s of stapelbar) { const d = deckung(k, s.k); if (d > bestD) { bestD = d; best = s; } }
    return best;
  };
  const zielWeg = () => {
    if (zielEl) { delete zielEl.dataset.stapelZiel; zielEl = null; }
    ziel = null;
  };
  const verweilt = () => {
    uhr = 0;
    if (vorbei || frei || ziel) return;
    const t = zielFinden(box);
    if (!t) return;
    ziel = t; zielX = sx; zielY = sy;
    tauschAus();                          // M572: Stillhalten = Stapeln geht vor — auch ein Tausch wird zurückgenommen
    aus?.zurueck();                       // das Ziel (und wer sonst auswich) gleitet zurück an seinen Platz
    zielEl = el(t.id);
    if (zielEl) zielEl.dataset.stapelZiel = '';   // Attribut am Ziel, nichts wird ein- oder ausgehängt (M491)
    hinweisNoch = false; merken(GELERNT);
  };
  const uhrNeu = () => { if (uhr) clearTimeout(uhr); uhr = window.setTimeout(verweilt, VERWEILEN_MS); };
  const freiSetzen = (an: boolean) => {
    if (vorbei || an === frei) return;
    frei = an;
    if (an) { if (uhr) clearTimeout(uhr); uhr = 0; zielWeg(); tauschAus(); aus?.zurueck(); wurzel.setAttribute('data-frei', ''); return; }
    wurzel.removeAttribute('data-frei');
    ruheX = sx; ruheY = sy; uhrNeu();
    ordnen();
  };
  uhrNeu();

  /**
   * M504: Auf den Stapel legen. Zum Stapel gehört, was mit dem Ziel (auch über Ecken) überlappt; obenauf liegt, was
   * zuletzt gezeichnet wird (höchster zIndex, dann Reihenfolge). Die gezogenen Karten kommen in derselben Kaskade
   * darauf wie bei „Stapeln (überlappend)" — so bleibt jede Kopfzeile lesbar und das Ablegen ist vorhersagbar.
   */
  const stapeln = (t: Stapelbar): Array<[string, number, number]> => {
    const im = new Set([t.id]); const offen = [t];
    while (offen.length && im.size < 40) {
      const a = offen.pop()!;
      for (const s of stapelbar) if (!im.has(s.id) && wegVektor(a.k, s.k, 0)) { im.add(s.id); offen.push(s); }
    }
    let oben = t;
    for (const s of stapelbar) if (im.has(s.id) && (s.z > oben.z || (s.z === oben.z && s.i > oben.i))) oben = s;
    const folge = [...bewegt].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);
    gestapelt = folge.map((n) => n.id);
    return folge.map((n, i) => [n.id, oben.k.x + STAPEL_DX * (i + 1), oben.k.y + STAPEL_DY * (i + 1)]);
  };

  return {
    schritt(x, y, z, gerastet, art) {
      const vx = tempo.messen(x * z, performance.now());
      // M344/M349: Greift eine Fanglinie, liegt die Karte flach — ihre Kanten stehen dann genau dort, wo sie
      // landen, und die Linie stimmt mit dem, was man sieht. M505: nicht mehr schlagartig — Heben und Neigung
      // klingen ab (die Neigung rechnet unsichtbar weiter und kommt beim Lösen weich zurück)
      weich.flach(gerastet);
      neigung.tempo(vx);
      // Drehpunkt = Lage im Stand (React Flows `transform`), also mit dem Fang-Versatz
      const [fx, fy] = weich.versatz();
      for (const g of gehoben) {
        g.el.style.setProperty('--zieh-x', `${x + g.dx + fx}px`);
        g.el.style.setProperty('--zieh-y', `${y + g.dy + fy}px`);
      }
      box = { ...kasten, x: kasten.x + x - x0, y: kasten.y + y - y0 };
      sx = x * z; sy = y * z;
      if (art?.finger) finger = true;
      if (art?.zeiger) zeiger = art.zeiger;
      if (art && !!art.alt !== frei) freiSetzen(!!art.alt);
      if (frei) return;
      // M504: Verweilen messen — wer sich weiter als RUHE_PX bewegt, fängt neu an; wer vom Ziel weggeht, hebt es auf
      if (ziel && Math.hypot(sx - zielX, sy - zielY) > LOESEN_PX) zielWeg();
      if (Math.hypot(sx - ruheX, sy - ruheY) > RUHE_PX) { ruheX = sx; ruheY = sy; uhrNeu(); }
      if (ziel) return;
      ordnen();
      // M504: Einmal-Hinweis — jemand zieht lange über derselben Karte hin und her (sie weicht immer wieder aus)
      if (hinweisNoch) {
        const jetzt = performance.now();
        if (jetzt - jagdT > 90) {
          const t = zielFinden(box);
          const id = t && ausweichend.has(t.id) ? t.id : '';
          if (id && id === jagdId) jagd += Math.min(250, jetzt - jagdT); else jagd = 0;
          jagdId = id; jagdT = jetzt;
          if (jagd > JAGD_MS) { hinweisNoch = false; merken(GELERNT); melden?.(finger ? STAPEL_HINWEIS_FINGER : STAPEL_HINWEIS); }
        }
      }
    },
    fang(e) { weich.fang(e); },
    frei: freiSetzen,
    ende(abbrechen = false) {
      if (uhr) clearTimeout(uhr); uhr = 0;
      const t = frei ? null : ziel;
      zielWeg();
      vorbei = true;
      wurzel.removeAttribute('data-frei');
      neigung.loslassen();
      beob?.nachlauf(LANDEN_MS + 400);
      for (const g of gehoben) {
        g.el.dataset.gehoben = 'landet'; stoeren(g.el);
        window.setTimeout(() => { if (g.el.dataset.gehoben === 'landet') { delete g.el.dataset.gehoben; stoeren(g.el); } }, LANDEN_MS);
      }
      // M505: im selben Stil-Wechsel wie „landet" — der Rest des Fang-Versatzes gleitet mit der Lande-Feder (CSS)
      weich.ende();
      if (abbrechen) { aus?.zurueck(); return []; }
      if (t) return stapeln(t);
      if (!aus) return [];
      const lagen = aus.ende();
      // M572: Platz getauscht — die gezogene Karte rastet in den frei gewordenen Platz ein (selber Schritt wie der Zug)
      if (tZiel && tPlan) lagen.push([bewegt[0].id, tPlan.landung[0], tPlan.landung[1]]);
      return lagen;
    },
    get gestapelt() { return gestapelt; },
    aufloesen(lagen) {
      for (const [id, x, y] of lagen) {
        const k = kandidaten.find((c) => c.id === id);
        if (k) { if (k.el) versatzAufloesen(k.el, x, y, id); continue; }
        const g = ids.has(id) ? el(id) : null;
        if (g) aufStapelGleiten(g, x, y);
      }
    },
  };
}

/**
 * M504: Die abgelegte Karte gleitet von der Stelle, an der sie losgelassen wurde, auf ihren Platz im Stapel — wie
 * `versatzAufloesen`, nur umgekehrt: Sobald React Flow sie an die neue Lage gesetzt hat, steht sie per `translate`
 * noch an der alten (im selben Bild, kein Sprung) und gleitet über den Feder-Übergang zurück auf 0.
 */
function aufStapelGleiten(el: HTMLElement, x: number, y: number): void {
  const lage = (): [number, number] | null => {
    const m = /translate\(\s*(-?[\d.e+-]+)px\s*,\s*(-?[\d.e+-]+)px/.exec(el.style.transform);
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  const von = lage();
  if (!von) return;
  let n = 0;
  const pruefen = () => {
    const l = lage();
    if (l && Math.abs(l[0] - x) < 0.6 && Math.abs(l[1] - y) < 0.6) {
      const tr0 = el.style.transition;
      el.style.transition = 'none';
      el.style.setProperty('translate', `${(von[0] - x).toFixed(1)}px ${(von[1] - y).toFixed(1)}px`);
      stoeren(el);
      void el.offsetWidth;   // Stil jetzt anwenden, bevor der Übergang zurückkommt
      el.style.transition = tr0;
      requestAnimationFrame(() => { el.style.removeProperty('translate'); stoeren(el); });
      return;
    }
    if (++n <= 30) requestAnimationFrame(pruefen);
  };
  pruefen();
}
