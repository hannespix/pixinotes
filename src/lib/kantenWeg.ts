// M613: Der Weg einer Verbindung — ohne JSX, damit ihn auch andere fragen können (`wegVon(id)`: Hervorheben, Farben,
// Abspielen). Zuerst der weiche Bogen zwischen den zugewandten Seiten; nur wenn eine Karte darauf liegt, sucht
// `lib/wegSuche.ts` (nachgeladen) einen Weg durch die Lücken. Hier steht, was jede Kante bei jedem Stand braucht:
// Kästen der Karten (M486/M491), Bogen, „ist der Weg noch frei?" und wann neu gesucht wird.
import { getSmoothStepPath, Position } from '@xyflow/react';
import { selectActiveBoard, useBoard } from '../store';
import type { AppNode } from '../types';
import { lageStand } from './aufbauLage';
import { drehe, winkelVon } from './drehung';
import { anzeigeRuht, anzeigeStand, anzeigeVon, nachZug, zugLaeuft } from './zugAnzeige';

export interface Kasten { x1: number; y1: number; x2: number; y2: number; id?: string }
/** Eine Karte, wie man sie sieht: linke obere Ecke der geraden Karte, Maße, Winkel (M400) */
export interface Karte { x: number; y: number; w: number; h: number; g: number; rahmen?: boolean; id: string }
/** 0 rechts, 1 unten, 2 links, 3 oben */
export type Seite = 0 | 1 | 2 | 3;
export type Seiten = readonly [von: Seite, nach: Seite];
/** Flache Punktliste x0, y0, x1, y1 … */
export type Punkte = number[];

export interface Weg {
  /** Pfad der Linie und (bei Bögen und gesuchten Wegen) der ihres Schattens (M432) */
  d: string; s?: string;
  /** Platz der Beschriftung */
  x: number; y: number;
  /** M621: Die Beschriftung steht hochkant (die Gasse ist schmaler als ihr Text) */
  hoch?: boolean;
  /** Anfang und Ende */
  e: readonly [sx: number, sy: number, tx: number, ty: number];
  seiten: Seiten;
  /** Der Weg, dicht abgetastet (Prüfen gegen Karten, Überblenden, Abspielen) */
  p: Punkte;
  /** Die Linie läuft unter mindestens einer Karte hindurch — es gibt keinen freien Weg */
  verdeckt?: boolean;
  /** Eckpunkte des gesuchten Wegs (fehlt beim Bogen) und der Radius, mit dem sie gerundet sind */
  ecken?: Punkte; r?: number;
  /** Fläche, in der eine bewegte Karte diesen Weg ändern kann */
  f: Kasten;
  /** Umkreis der Linie selbst (`enge`) */
  eng?: Kasten;
  /** Die Wegesuche ist noch unterwegs: lieber noch nicht zeigen als gleich springen */
  wartet?: boolean;
}

export const RICHTUNG = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** Andockpunkt (Seitenmitte, M134) mit der Richtung aus der Karte heraus — beides dreht sich mit der Karte (M400) */
export function dock(k: Karte, s: Seite): [x: number, y: number, nx: number, ny: number] {
  const [a, b] = RICHTUNG[s];
  const m = { x: k.x + k.w / 2, y: k.y + k.h / 2 };
  const p = drehe({ x: m.x + (a * k.w) / 2, y: m.y + (b * k.h) / 2 }, m, k.g);
  const n = drehe({ x: a, y: b }, { x: 0, y: 0 }, k.g);
  return [p.x, p.y, n.x, n.y];
}
/** Welche der vier Himmelsrichtungen ist das? */
export const himmel = (x: number, y: number): Seite => (Math.abs(x) >= Math.abs(y) ? (x >= 0 ? 0 : 2) : y >= 0 ? 1 : 3);

/** Zugewandte Seite in den Achsen der Karte; leicht bevorzugt links/rechts, weil Abläufe meist quer fließen */
const zugewandt = (k: Karte, o: Karte): Seite => {
  const p = drehe({ x: o.x + o.w / 2 - k.x - k.w / 2, y: o.y + o.h / 2 - k.y - k.h / 2 }, { x: 0, y: 0 }, -k.g);
  return himmel(p.x * 1.15, p.y);
};
/** Liegt das Ziel klar rechts oder links, geht es rechts hinaus und links hinein — sonst über die zugewandten Seiten */
export function seitenWahl(a: Karte, b: Karte): Seiten {
  const quer = Math.max(b.x - a.x - a.w, a.x - b.x - b.w);
  const hoch = Math.max(b.y - a.y - a.h, a.y - b.y - b.h);
  if (!a.g && !b.g && Math.max(quer, hoch) > 0) {
    if (quer >= 30 ? quer * 5 >= hoch : hoch <= 0) return b.x > a.x ? [0, 2] : [2, 0];
    return b.y > a.y ? [1, 3] : [3, 1];
  }
  return [zugewandt(a, b), zugewandt(b, a)];
}

/** Umfang einer Punktliste */
export function umfang(p: Punkte, rand: number): Kasten {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    x1 = Math.min(x1, p[i]); x2 = Math.max(x2, p[i]); y1 = Math.min(y1, p[i + 1]); y2 = Math.max(y2, p[i + 1]);
  }
  return { x1: x1 - rand, y1: y1 - rand, x2: x2 + rand, y2: y2 + rand };
}
export const beruehrt = (a: Kasten, b: Kasten): boolean => a.x2 > b.x1 && a.x1 < b.x2 && a.y2 > b.y1 && a.y1 < b.y2;
/** Kommt der Weg einer der Karten näher als `luft`? (negativ: liegt er mindestens so weit darunter)
 *  An den Enden darf es enger sein: Eine Nachbarin, die bündig neben dem Andockpunkt liegt, verstellt nichts. */
export function trifft(p: Punkte, liste: readonly Kasten[], luft: number): boolean {
  const u = umfang(p, luft);
  return liste.some((k) => {
    if (!beruehrt(u, k)) return false;
    for (let i = 0; i < p.length; i += 2) {
      const l = Math.min(luft, 2 * Math.min(i, p.length - 2 - i) - 1);
      if (p[i] > k.x1 - l && p[i] < k.x2 + l && p[i + 1] > k.y1 - l && p[i + 1] < k.y2 + l) return true;
    }
    return false;
  });
}
/** Strecken (`eck`) bzw. kubische Bögen dicht abtasten */
export function abtasten(c: Punkte, eck: boolean): Punkte {
  const p: Punkte = [c[0], c[1]];
  for (let i = 0; i + 3 < c.length; i += eck ? 2 : 6) {
    const e = i + (eck ? 2 : 6);
    const n = Math.max(eck ? 1 : 8, Math.min(200, Math.ceil(Math.hypot(c[e] - c[i], c[e + 1] - c[i + 1]) / 9)));
    for (let k = 1; k <= n; k += 1) {
      const t = k / n; const u = 1 - t;
      for (const j of [i, i + 1]) p.push(eck ? u * c[j] + t * c[j + 2] : u * u * u * c[j] + 3 * u * t * (u * c[j + 2] + t * c[j + 4]) + t * t * t * c[j + 6]);
    }
  }
  return p;
}
export const kurve = (c: Punkte): string => {
  let d = `M ${c[0]},${c[1]}`;
  for (let i = 2; i < c.length; i += 6) d += ` C ${c[i]},${c[i + 1]} ${c[i + 2]},${c[i + 3]} ${c[i + 4]},${c[i + 5]}`;
  return d;
};

const POS = [Position.Right, Position.Bottom, Position.Left, Position.Top];
/** Der direkte Weg: weicher Bogen, senkrecht aus der Karte und senkrecht in die Karte (bzw. die Winkel-Route) */
export function direkt(a: Karte, b: Karte, seiten: Seiten, winklig: boolean, versatz: number): Weg {
  const [sx, sy, nx, ny] = dock(a, seiten[0]);
  const [tx, ty, mx, my] = dock(b, seiten[1]);
  const dx = tx - sx; const dy = ty - sy; const lang = Math.hypot(dx, dy);
  const e = [sx, sy, tx, ty] as const;
  const weg = (d: string, p: Punkte, x: number, y: number, s?: string): Weg => ({ d, s, x, y, e, seiten, p, f: umfang(p, 24) });
  if (lang < 4) return weg(`M ${sx},${sy} L ${tx},${ty}`, [...e], sx + dx / 2, sy + dy / 2);
  if (winklig) {
    const [d, x, y] = getSmoothStepPath({ sourceX: sx, sourceY: sy, sourcePosition: POS[himmel(nx, ny)], targetX: tx, targetY: ty, targetPosition: POS[himmel(mx, my)] });
    return weg(d, abtasten(d.match(/-?[\d.]+(e-?\d+)?/g)!.map(Number), true), x, y);
  }
  // Griffweite: die halbe Strecke in Austrittsrichtung — lange Bögen schwingen weit aus, kurze bleiben knapp
  const k = (x: number, y: number) => Math.min(lang / 2, Math.max(34, Math.min(170, Math.abs(dx * x + dy * y) / 2)));
  const i = k(nx, ny); const j = k(mx, my);
  let c = [sx, sy, sx + nx * i, sy + ny * i, tx + mx * j, ty + my * j, tx, ty];
  if (versatz) {
    // M132: mehrere Verbindungen zwischen denselben Karten fächern auf. Den Bogen in der Mitte teilen und nur die Mitte
    // samt ihren Griffen seitlich schieben: Aus- und Einlauf bleiben senkrecht, die Kurve bleibt glatt.
    const m = (p: number, q: number) => (p + q) / 2;
    const g = [0, 1].map((o) => { const u = m(c[o], c[2 + o]), v = m(c[2 + o], c[4 + o]), w = m(c[4 + o], c[6 + o]); const l = m(u, v), r = m(v, w); const z = ((o ? dx : -dy) / lang) * versatz; return [u, l + z, m(l, r) + z, r + z, w]; });
    c = [sx, sy, ...g[0].flatMap((x, n) => [x, g[1][n]]), tx, ty];
  }
  const p = abtasten(c, false); const z = Math.floor(p.length / 4) * 2;
  // M432: Der Schatten berührt an den Enden die Karten und wandert zur Mitte hin nach unten
  const hub = Math.min(26, 5 + lang * 0.05);
  return weg(kurve(c), p, p[z], p[z + 1], kurve(c.map((v, n) => (n % 2 && n > 1 && n < c.length - 2 ? v + hub : v))));
}

/* ---------- Kästen aller Karten, denen Verbindungen ausweichen (M486/M491) ----------
   EINMAL je Stand bzw. Anzeige-Stand für alle Kanten gerechnet, mit der angezeigten Lage (ausweichend, gehoben, vom
   Aufbau bewegt). `version` zählt jeden neuen Stand, `geaendert` hält alte und neue Kästen der Karten, die sich seit
   der Vorgänger-Version bewegt haben: Eine Kante hält nur diese gegen ihre Fläche `f`. */
type HKasten = Kasten & { id: string };
const kastenVon = (n: AppNode): HKasten => {
  const a = anzeigeVon(n.id); const l = lageStand()?.get(n.id);
  const b = n.measured?.width ?? (typeof n.width === 'number' ? n.width : 260);
  const h = n.measured?.height ?? (typeof n.height === 'number' ? n.height : 170);
  return umkreis({ x: n.position.x + (a?.[0] ?? 0) + (l?.dx ?? 0), y: n.position.y + (a?.[1] ?? 0) + (l?.dy ?? 0), w: b, h, g: winkelVon(n), id: n.id }, a?.[2]);
};
/** Kasten um eine Karte — auch um eine schräg liegende (ihre Ecken stehen über) */
export function umkreis(k: Karte, skala = 1): HKasten {
  const r = (k.g * Math.PI) / 180; const c = Math.abs(Math.cos(r)) * skala / 2; const s = Math.abs(Math.sin(r)) * skala / 2;
  const b = k.w * c + k.h * s; const h = k.w * s + k.h * c; const x = k.x + k.w / 2; const y = k.y + k.h / 2;
  return { x1: x - b, y1: y - h, x2: x + b, y2: y + h, id: k.id };
}
let stand: { nodes: AppNode[] | null; anz: number; lage: unknown; liste: HKasten[]; je: Map<string, readonly [AppNode, HKasten]>; version: number; geaendert: HKasten[] }
  = { nodes: null, anz: -1, lage: null, liste: [], je: new Map(), version: 0, geaendert: [] };
let zuletzt = 0; let folge = 0; let uhr = 0;
function auffrischen(): void {
  const nodes = selectActiveBoard(useBoard.getState()).nodes; const anz = anzeigeStand(); const lage = lageStand();
  if (stand.nodes === nodes && stand.anz === anz && stand.lage === lage) return;
  const ruhig = stand.anz === anz && stand.lage === lage;
  const je: typeof stand.je = new Map(); const geaendert: HKasten[] = [];
  for (const n of nodes) {
    // Rahmen sind Hintergrund-Flächen — Kanten dürfen ruhig darüberlaufen (M150)
    if (n.archived || n.type === 'frame') continue;
    const alt = stand.je.get(n.id);
    if (alt && ruhig && alt[0] === n) { je.set(n.id, alt); continue; }
    let r = kastenVon(n); const v = alt?.[1];
    if (v && v.x1 === r.x1 && v.y1 === r.y1 && v.x2 === r.x2 && v.y2 === r.y2) r = v;
    else { geaendert.push(r); if (v) geaendert.push(v); }
    je.set(n.id, [n, r]);
  }
  for (const [id, [, v]] of stand.je) if (!je.has(id)) geaendert.push(v);
  // Kommen Änderungen dicht an dicht (jemand anderes zieht, ein Programm schiebt), gilt dasselbe wie im eigenen Zug
  if (geaendert.length) {
    const t = Date.now(); folge = t - zuletzt < 250 ? folge + 1 : 0; zuletzt = t;
    if (folge > 3) { clearTimeout(uhr); uhr = window.setTimeout(() => { folge = 0; melden(); }, 300); }
  }
  stand = { nodes, anz, lage, liste: [...je.values()].map((x) => x[1]), je, version: stand.version + 1, geaendert };
}
/** Bewegt sich gerade etwas? Dann bleibt jeder Weg, solange er frei ist; genau gerechnet wird, wenn Ruhe ist. */
const unruhig = (): boolean => zugLaeuft() || !anzeigeRuht() || folge > 3;

/* ---------- Die Suche: nachgeladen, sobald ein Bogen verstellt ist (sonst still im Leerlauf, App.tsx) ---------- */
type Suche = typeof import('./wegSuche');
export const nachgeladen: { suche?: Suche; da: boolean } = { da: false };
let laedt = false;
export function sucheLaden(): void {
  if (laedt) return;
  laedt = true;
  const fertig = (m?: Suche) => { nachgeladen.suche = m; nachgeladen.da = true; stand.version += 2; melden(); };   // +2: jede Kante sieht nach
  import('./wegSuche').then(fertig, () => fertig());
}

/** Rechenzeit je Bild deckeln: Nach dem Ablegen rechnen viele Kanten genau nach — verteilt statt auf einen Schlag */
let verbraucht = 0; let bild = 0; let wecken = false; let wecker = 0;
/** In diesem Bild schon gesucht? Im Zug höchstens eine Suche je Bild, die übrigen Kanten kommen im nächsten dran */
let suchte = false;
/** Andrang: wie viele Suchen zuletzt anfielen (baut sich je Bild um eine ab). Eine einzelne Linie weicht sofort aus;
 *  müssen viele zugleich weichen, pausiert jede bis zu 120 ms — ruhiger fürs Auge, und das Ziehen bleibt flüssig */
let andrang = 0; let andrangSeit = 0;
const pause = () => Math.min(120, andrang * 30);
/** Nur die Verbindungen wecken, nicht jede Karte (`anzeigeMelden`) */
const wartende = new Set<() => void>();
export const wegHoeren = (f: () => void) => { wartende.add(f); return () => { wartende.delete(f); }; };
const melden = () => wartende.forEach((f) => f());
const weiterImNaechstenBild = (nochmal = true) => {
  wecken ||= nochmal;
  bild ||= requestAnimationFrame(() => { bild = 0; verbraucht = 0; suchte = false; if (wecken) { wecken = false; melden(); } });
};
let nachZugBestellt = false;
/** Von `rechnen` gemeldet: dann noch einmal hinsehen (Zeitpunkt, 0 = nicht nötig); es wurde wirklich gesucht */
let nochmal = 0; let gesucht = false;

const weckenUm = (t: number) => { wecker ||= window.setTimeout(() => { wecker = 0; melden(); }, t - performance.now() + 1); };

/** Was eine Kante sich merkt */
export interface Merk {
  a: Karte; b: Karte; winklig: boolean; versatz: number; breite: number;
  /** Stand, gegen den der Weg geprüft ist */
  version: number;
  weg: Weg;
  /** Der Weg von vor dem Zug (gleiche Enden) */
  ruhe: Weg;
  /** Nur so gut, wie es im Zug ging — in Ruhe genau nachrechnen */
  offen: boolean;
  /** Ab dann im Zug noch einmal hinsehen (0 = nicht nötig) */
  wieder: number;
  /** Frühestens dann wieder suchen (fünfmal so lange Pause, wie die letzte Suche dauerte), und wann das war */
  ab: number; gesucht: number;
  /** Seit wann der Weg so liegt */
  seit: number;
}
/**
 * Der Weg einer Kante zum jetzigen Stand. Gleiches Ergebnis → dasselbe Objekt (die Kante zeichnet sich dann nicht neu).
 * In Ruhe hängt der Weg nur an den Lagen (gleiches Board, gleicher Weg — auch nach Strg+Z und Neuladen). Während sich
 * etwas bewegt, bleibt ein Weg, solange er frei ist; das hält die Linien ruhig und spart die Suche.
 */
export function wegHolen(merk: { current: Merk | null }, a: Karte, b: Karte, winklig: boolean, versatz: number, breite: number): Weg {
  auffrischen();
  const v = merk.current; const eilig = unruhig();
  const gleich = !!v && v.a === a && v.b === b && v.winklig === winklig && v.versatz === versatz && v.breite === breite;
  if (gleich) {
    // Bewegt sich eine der eigenen Karten, zeichnet React Flow die Kante gleich mit der neuen Lage — erst dann lohnt es
    if (eilig && v.version !== stand.version && stand.geaendert.some((k) => k.id === a.id || k.id === b.id)) { v.version = stand.version; v.offen = true; return v.weg; }
    const neu = v.version !== stand.version; const luecke = v.version !== stand.version - 1;
    v.version = stand.version;
    const fremde = (f: Kasten) => stand.geaendert.some((k) => k.id !== a.id && k.id !== b.id && beruehrt(k, f));
    let nah = neu && (luecke || fremde(v.weg.f));
    if (nah) v.offen = true;
    // Im Zug zählt nur, was der Linie selbst nahe kommt (bzw. dem Weg von vor dem Zug), nicht das ganze Suchfenster
    if (nah && eilig && !luecke && !v.weg.verdeckt) nah = fremde(enge(v.weg)) || (v.ruhe !== v.weg && fremde(enge(v.ruhe)));
    if (!nah && (eilig ? !v.wieder || performance.now() < v.wieder : !v.offen) && !(v.weg.wartet && nachgeladen.da)) {
      if (eilig && v.wieder) weckenUm(v.wieder);
      return v.weg;
    }
  }
  if (eilig && !nachZugBestellt) { nachZugBestellt = true; nachZug(() => { nachZugBestellt = false; melden(); }); }
  const los = performance.now();
  if (gleich && !eilig && verbraucht > 8) { weiterImNaechstenBild(); return v.weg; }
  // Rechenzeit dieses Bildes verbraucht, letzte Suche teuer (lange Wege über volle Boards) oder eben erst gewesen? Die
  // gezogene Karte liegt so lange (0,1 s) vielleicht über der Linie — ruhiger, als vor ihr herzuspringen
  const knapp = eilig && !!v && (suchte || los < v.ab || los < v.gesucht + (v.weg.verdeckt ? 240 : pause()));
  const spaeter = !v && verbraucht > 60;
  nochmal = spaeter ? los : 0; gesucht = false;
  const weg = spaeter ? { ...direkt(a, b, seitenWahl(a, b), winklig, versatz), wartet: true }
    : rechnen(eilig ? v : null, a, b, winklig, versatz, breite, gleich, knapp);
  suchte ||= gesucht;
  if (gesucht) { andrang = Math.max(0, andrang - (los - andrangSeit) / 16) + 1; andrangSeit = los; }
  const dauer = performance.now() - los;
  verbraucht += dauer;
  // Im Zug kommt die nächste Bewegung von selbst — wecken nur, falls die Karte stehen bleibt
  if (eilig && v && nochmal) weckenUm(Math.max(nochmal, los + 50));
  const bald = !!nochmal && !(eilig && v);
  if (bald || suchte || verbraucht > 0.5) weiterImNaechstenBild(bald);
  const w = v && v.weg.d === weg.d && v.weg.x === weg.x && v.weg.y === weg.y && !v.weg.hoch === !weg.hoch && !v.weg.wartet === !weg.wartet ? Object.assign(v.weg, { f: weg.f, verdeckt: weg.verdeckt }) : weg;
  merk.current = { a, b, winklig, versatz, breite, version: stand.version, weg: w, ruhe: eilig && gleich ? v.ruhe : w, offen: eilig, wieder: nochmal, ab: gesucht || !v ? los + dauer * 5 : v.ab, gesucht: gesucht || !v ? los : v.gesucht, seit: v && w === v.weg ? v.seit : los };
  return w;
}
/** Der Umkreis der Linie selbst, je Weg einmal gerechnet */
const enge = (w: Weg): Kasten => (w.eng ??= umfang(w.p, 24));
function rechnen(v: Merk | null, a: Karte, b: Karte, winklig: boolean, versatz: number, breite: number, gleich: boolean, knapp: boolean): Weg {
  const eigen = eigene(a, b);
  const fremd = stand.liste.filter((k) => k.id !== a.id && k.id !== b.id);
  const frei = (w: Weg, luft: number) => !trifft(w.p, fremd, luft) && !trifft(w.p, eigen, -2);
  // Im Zug: der Weg von vor dem Zug, sonst der jetzige — beide mit etwas Spiel, damit nichts hin und her springt
  if (v && gleich) for (const w of v.ruhe === v.weg ? [v.weg] : [v.ruhe, v.weg]) {
    if (w.verdeckt || w.wartet || !frei(w, w === v.weg ? 4 : 14)) continue;
    // Gerade erst ausgewichen? Dann kurz warten — Nachbarinnen, die hin und her rücken, scheuchen den Pfeil sonst mit
    if (w === v.weg || performance.now() - v.seit > 250) return w;
    nochmal = v.seit + 251;
  }
  const bogen = direkt(a, b, seitenWahl(a, b), winklig, versatz);
  const verstellt = !frei(bogen, v ? (v.weg.ecken ? 16 : 6) : 10);
  if (verstellt || breite) sucheLaden();
  const s = nachgeladen.suche;
  let weg = bogen;
  if (verstellt && v && s && (knapp || performance.now() - v.gesucht < 240)) {
    // Im Zug folgt der Weg seiner Karte, ohne zu suchen, solange er so frei bleibt; gesucht wird alle 240 ms (und sofort,
    // wenn eine Karte im Weg liegt) — das ist ruhiger und spart Rechenzeit
    const m = s.mitziehen(v.weg, a, b, winklig, versatz);
    const gut = frei(m, 4);
    if (knapp || gut) { nochmal = suchte ? 1 : Math.max(v.ab, v.gesucht + (gut || v.weg.verdeckt ? 240 : pause())); return m; }
  }
  if (verstellt) {
    gesucht = true;
    weg = s?.suche(a, b, bogen, eigen, fremd, winklig, versatz, v?.weg) ?? bogen;
    if (weg === bogen) {
      weg.verdeckt = !frei(bogen, -1);
      // Beim ersten Zeichnen lieber einen Augenblick warten als gleich springen
      weg.wartet = !v && !nachgeladen.da;
      // Kein Weg: Jede Karte, die sich bewegt, könnte einen öffnen
      weg.f = { x1: -Infinity, y1: -Infinity, x2: Infinity, y2: Infinity };
    }
  }
  if (breite) s?.labelPlatz(weg, stand.liste, breite);
  return weg;
}
/** Die eigenen Karten zählen mit: Der Pfeil soll nicht unter ihnen hindurch. Ausnahme: Rahmen, in dem die andere liegt. */
function eigene(a: Karte, b: Karte): Kasten[] {
  const ka = umkreis(a); const kb = umkreis(b);
  return [[ka, a], [kb, b]].filter(([, k]) => !((k as Karte).rahmen && beruehrt(ka, kb))).map(([k]) => k as Kasten);
}

/* ---------- Für andere: der gezeichnete Weg je Verbindung ---------- */
const wege = new Map<string, Weg>();
export const wegMerken = (id: string, w?: Weg): void => { if (w) wege.set(id, w); else wege.delete(id); };
/** Der Weg, den eine Verbindung des offenen Boards gerade nimmt (Pfad, Punkte, Seiten, `verdeckt`) */
export const wegVon = (id: string): Weg | undefined => wege.get(id);
