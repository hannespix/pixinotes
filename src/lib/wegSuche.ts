// M613: Wegesuche für Verbindungen, deren Bogen verstellt ist (nachgeladen von lib/kantenWeg.ts).
// Ein sparsames Raster aus Linien neben den Karten und in der Mitte ihrer Lücken, darauf A* mit Kosten für jeden
// Knick; das Ergebnis wird weich gerundet (Winkel-Pfeile: mit kleinem Radius). Alle freien Seiten der beiden Karten
// dürfen mitspielen — die zugewandte kostet nichts, jede andere einen Aufschlag.
import {
  abtasten, beruehrt, direkt, dock, himmel, kurve, RICHTUNG, trifft, umfang, umkreis,
  type Karte, type Kasten, type Punkte, type Seite, type Weg,
} from './kantenWeg';

/** Wunsch-Abstand zu Karten; in engen Lücken darf es bis `ENG` hinuntergehen */
const LUFT = 16;
const ENG = 5;
/** Kosten in Flächen-Punkten: ein Knick, eine andere als die zugewandte Seite */
const KNICK = 60;
const SEITE = 70;
/** So weit um die beiden Karten herum sucht der erste Anlauf */
const FENSTER = 320;

/* Linien, auf denen Wege laufen dürfen: ein Stück neben jeder Karte und mitten in den Lücken zwischen Nachbarn. Jede
   reicht nur so weit, bis eine Karte sie aufhält — das hält das Raster klein. Gerechnet nur aus den Karten im
   Suchfenster: Im Zug ändert sich der Stand in jedem Bild, Linien fürs ganze Board wären teurer als die Suche. */
interface Linien { x: Linie[]; y: Linie[] }
type Linie = readonly [ort: number, von: number, bis: number];
/** Eine Linie, die auf der Höhe `von`…`bis` gebraucht wird, nach beiden Seiten bis zur nächsten Karte verlängern */
function strecken(ort: number, von: number, bis: number, senkrecht: boolean, karten: readonly Kasten[]): Linie {
  let a = -Infinity; let b = Infinity;
  for (const k of karten) {
    if (ort <= (senkrecht ? k.x1 : k.y1) - ENG || ort >= (senkrecht ? k.x2 : k.y2) + ENG) continue;
    const l1 = senkrecht ? k.y1 : k.x1; const l2 = senkrecht ? k.y2 : k.x2;
    if (l2 <= von + LUFT && l2 > a) a = l2;
    if (l1 >= bis - LUFT && l1 < b) b = l1;
  }
  return [ort, a, b];
}
function linien(karten: readonly Kasten[], tueren: readonly Tuer[]): Linien {
  const x: Linie[] = []; const y: Linie[] = [];
  for (const t of tueren) { x.push(strecken(t.x, t.y, t.y, true, karten)); y.push(strecken(t.y, t.x, t.x, false, karten)); }
  for (const k of karten) {
    x.push(strecken(k.x1 - LUFT, k.y1, k.y2, true, karten), strecken(k.x2 + LUFT, k.y1, k.y2, true, karten));
    y.push(strecken(k.y1 - LUFT, k.x1, k.x2, false, karten), strecken(k.y2 + LUFT, k.x1, k.x2, false, karten));
    // nächste Nachbarin rechts und unten, die der Karte gegenüber liegt
    let r: Kasten | null = null; let u: Kasten | null = null;
    for (const q of karten) {
      if (q.x1 >= k.x2 && (!r || q.x1 < r.x1) && q.y1 < k.y2 + 40 && q.y2 > k.y1 - 40) r = q;
      if (q.y1 >= k.y2 && (!u || q.y1 < u.y1) && q.x1 < k.x2 + 40 && q.x2 > k.x1 - 40) u = q;
    }
    if (r) x.push(strecken((k.x2 + r.x1) / 2, Math.max(k.y1, r.y1), Math.min(k.y2, r.y2), true, karten));
    if (u) y.push(strecken((k.y2 + u.y1) / 2, Math.max(k.x1, u.x1), Math.min(k.x2, u.x2), false, karten));
  }
  return { x, y };
}

/* Arbeitsspeicher der Suche: wächst nach Bedarf, wird nicht geleert (Durchgangs-Nummer statt Nullen) */
let kosten = new Float32Array(0); let vor = new Int32Array(0); let gang = new Int32Array(0); let nr = 0;

interface Tuer { s: Seite; x: number; y: number; dx: number; dy: number; preis: number }

function anlauf(ta: Tuer[], tb: Tuer[], alle: readonly Kasten[], f: Kasten, alt?: Punkte): Punkte | null {
  const nah = alle.filter((k) => beruehrt(k, f));
  const netz = linien(nah, [...ta, ...tb]);
  const lx = netz.x.filter((l) => l[0] >= f.x1 && l[0] <= f.x2 && l[2] > f.y1 && l[1] < f.y2);
  const ly = netz.y.filter((l) => l[0] >= f.y1 && l[0] <= f.y2 && l[2] > f.x1 && l[1] < f.x2);
  const orte = (l: Linie[]) => [...new Set(l.map((v) => v[0]))].sort((p, q) => p - q);
  const X = orte(lx); const Y = orte(ly);
  const nx = X.length; const ny = Y.length;
  // Je Punkt die Strecke nach rechts (H) und nach unten (V): 1 etwas nah, 2 nah, 32 sehr nah, 4 versperrt, 8 dort lief der Weg schon, 16 hier läuft eine Linie
  const H = new Uint8Array(nx * ny); const V = new Uint8Array(nx * ny);
  const ab = (l: number[], v: number) => { let i = 0; let j = l.length; while (i < j) { const m = (i + j) >> 1; if (l[m] > v) j = m; else i = m + 1; } return i; };   // erste Linie > v
  const fuellen = (x1: number, x2: number, y1: number, y2: number, bit: number) => {
    const i1 = ab(X, x1); const j1 = ab(Y, y1);
    for (let j = j1; j < ny && Y[j] < y2; j += 1) for (let i = Math.max(0, i1 - 1); i < nx - 1 && X[i] < x2; i += 1) H[j * nx + i] |= bit;
    for (let j = Math.max(0, j1 - 1); j < ny - 1 && Y[j] < y2; j += 1) for (let i = i1; i < nx && X[i] < x2; i += 1) V[j * nx + i] |= bit;
  };
  for (const k of nah) for (const [r, bit] of [[LUFT * 2, 1], [LUFT - 0.5, 2], [ENG * 2, 32], [ENG - 0.01, 4]]) fuellen(k.x1 - r, k.x2 + r, k.y1 - r, k.y2 + r, bit);
  for (const [v, a, b] of lx) { const i = ab(X, v) - 1; for (let j = Math.max(0, ab(Y, a) - 1); j < ny - 1 && Y[j] < b; j += 1) V[j * nx + i] |= 16; }
  for (const [v, a, b] of ly) { const j = ab(Y, v) - 1; for (let i = Math.max(0, ab(X, a) - 1); i < nx - 1 && X[i] < b; i += 1) H[j * nx + i] |= 16; }
  // Im Zug: Wo der Weg schon lief, ist es billiger — so springt er nicht zwischen zwei gleich guten Wegen
  const treu = alt ? 0.8 : 1;
  if (alt) for (let i = 0; i + 3 < alt.length; i += 2) {
    const [p, q, r, s] = [alt[i], alt[i + 1], alt[i + 2], alt[i + 3]];
    fuellen(Math.min(p, r) - 20, Math.max(p, r) + 20, Math.min(q, s) - 20, Math.max(q, s) + 20, 8);
  }
  const n = nx * ny * 4;
  if (kosten.length < n) { kosten = new Float32Array(n); vor = new Int32Array(n); gang = new Int32Array(n); nr = 0; }
  nr += 1;
  const ort = (t: Tuer) => Y.indexOf(t.y) * nx + X.indexOf(t.x);
  const ziele = new Map<number, Tuer[]>();
  for (const t of tb) { const o = ort(t); const l = ziele.get(o); if (l) l.push(t); else ziele.set(o, [t]); }
  // Was mindestens noch fehlt: Strecke und Knicke bis zur günstigsten Tür. Bei vielen Karten zielstrebiger: Der Weg darf
  // dann ein wenig länger sein als der allerkürzeste, dafür läuft die Suche nicht das ganze Board ab.
  const eifer = nah.length > 40 ? 1.15 : 1;
  const rest = (i: number, j: number, r: number) => {
    let m = Infinity;
    for (const t of tb) {
      const dx = t.x - X[i]; const dy = t.y - Y[j]; const zu = (t.s + 2) & 3;
      const [a, b] = RICHTUNG[r]; const vorn = dx * a + dy * b; const quer = Math.abs(dx * b) + Math.abs(dy * a);
      const kn = r === zu ? (quer > 0.01 || vorn < 0 ? 2 : 0) : (r + 2) % 4 === zu ? 2 : vorn < 0 ? 2 : 1;
      const w = (Math.abs(dx) + Math.abs(dy)) * treu + kn * KNICK + t.preis;
      if (w < m) m = w;
    }
    return m * eifer;
  };
  // Halde (kleinste geschätzte Gesamtkosten oben)
  const hw: number[] = []; const hv: number[] = [];
  const tausch = (p: number, q: number) => { const w = hw[p]; hw[p] = hw[q]; hw[q] = w; const v = hv[p]; hv[p] = hv[q]; hv[q] = v; };
  const rein = (w: number, v: number) => { let i = hw.push(w) - 1; hv.push(v); while (i) { const p = (i - 1) >> 1; if (hw[p] <= hw[i]) break; tausch(p, i); i = p; } };
  const raus = () => {
    tausch(0, hw.length - 1); hw.pop(); const v = hv.pop()!;
    for (let i = 0; ;) { let q = 2 * i + 1; if (q >= hw.length) break; if (q + 1 < hw.length && hw[q + 1] < hw[q]) q += 1; if (hw[i] <= hw[q]) break; tausch(i, q); i = q; }
    return v;
  };
  const setzen = (z: number, w: number, von: number, i: number, j: number) => {
    if (gang[z] === nr && kosten[z] <= w) return;
    gang[z] = nr; kosten[z] = w; vor[z] = von; rein(w + rest(i, j, z & 3), z);
  };
  for (const t of ta) { const o = ort(t); setzen(o * 4 + t.s, t.preis, -1, o % nx, (o / nx) | 0); }
  let best = Infinity; let ende = -1; let tuer: Tuer | null = null;
  while (hw.length && hw[0] < best) {
    const z = raus(); const r = z & 3; const o = z >> 2; const i = o % nx; const j = (o - i) / nx; const g = kosten[z];
    for (const t of ziele.get(o) ?? []) {
      // in die Karte hinein heißt: gegen die Richtung ihrer Tür; rückwärts geht nicht
      const w = g + t.preis + (r === ((t.s + 2) & 3) ? 0 : r === t.s ? Infinity : KNICK);
      if (w < best) { best = w; ende = z; tuer = t; }
    }
    for (let q = 0; q < 4; q += 1) {
      if (((q + 2) & 3) === r) continue;
      const i2 = i + RICHTUNG[q][0]; const j2 = j + RICHTUNG[q][1];
      if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue;
      const m = q & 1 ? V[Math.min(j, j2) * nx + i] : H[j * nx + Math.min(i, i2)];
      if ((m & 20) !== 16) continue;
      const lang = Math.abs(X[i2] - X[i]) + Math.abs(Y[j2] - Y[j]);
      setzen((j2 * nx + i2) * 4 + q, g + lang * (m & 32 ? 3 : m & 2 ? 1.5 : m & 1 ? 1.08 : 1) * (m & 8 ? treu : 1) + (q === r ? 0 : KNICK), z, i2, j2);
    }
  }
  if (ende < 0 || !tuer) return null;
  const l: Punkte = [tuer.dx, tuer.dy];
  let z = ende;
  for (; z >= 0; z = vor[z]) { const o = z >> 2; l.unshift(X[o % nx], Y[(o / nx) | 0]); }
  const s = ta.find((t) => t.x === l[0] && t.y === l[1]);
  if (!s) return null;
  l.unshift(s.dx, s.dy);
  // Doppelte Punkte und Punkte mitten auf einer Strecke fallen weg
  const e: Punkte = [];
  for (let k = 0; k < l.length; k += 2) {
    const x = l[k]; const y = l[k + 1]; const m = e.length;
    if (m && Math.abs(e[m - 2] - x) < 0.01 && Math.abs(e[m - 1] - y) < 0.01) continue;
    if (m > 2 && ((Math.abs(e[m - 4] - e[m - 2]) < 0.01 && Math.abs(e[m - 2] - x) < 0.01) || (Math.abs(e[m - 3] - e[m - 1]) < 0.01 && Math.abs(e[m - 1] - y) < 0.01))) { e[m - 2] = x; e[m - 1] = y; } else e.push(x, y);
  }
  return e;
}

/** Eckpunkte weich runden: Jede Ecke wird ein Bogen, der höchstens `radius` vor ihr beginnt */
function runden(l: Punkte, radius: number): Punkte {
  const n = l.length / 2; const c: Punkte = [l[0], l[1]];
  const gerade = (x: number, y: number) => {
    const m = c.length; const a = c[m - 2]; const b = c[m - 1];
    if (Math.hypot(x - a, y - b) > 0.01) c.push(a + (x - a) / 3, b + (y - b) / 3, a + ((x - a) * 2) / 3, b + ((y - b) * 2) / 3, x, y);
  };
  for (let i = 1; i < n - 1; i += 1) {
    const [x, y] = [l[2 * i], l[2 * i + 1]];
    const arm = (k: number, rand: boolean) => { const dx = l[2 * k] - x; const dy = l[2 * k + 1] - y; const lang = Math.hypot(dx, dy) || 1; return { lang: lang / (rand ? 1 : 2), dx: dx / lang, dy: dy / lang }; };
    const u = arm(i - 1, i === 1); const v = arm(i + 1, i === n - 2);
    // die beiden Arme dürfen verschieden lang sein, aber nicht beliebig — sonst kippt der Bogen
    // Bliebe vor oder nach dem Bogen nur ein Stummel, reicht der Bogen gleich bis dorthin: Die Pfeilspitze richtet sich
    // nach der letzten Strecke — ohne Länge zeigte sie irgendwohin
    const ganz = (r: number, lang: number) => (lang - r < 4 ? lang : r);
    const p = ganz(Math.min(radius, u.lang, v.lang * 2.2), u.lang); const q = ganz(Math.min(radius, v.lang, u.lang * 2.2), v.lang);
    gerade(x + u.dx * p, y + u.dy * p);
    c.push(x + (u.dx * p) / 3, y + (u.dy * p) / 3, x + (v.dx * q) / 3, y + (v.dy * q) / 3, x + v.dx * q, y + v.dy * q);
  }
  gerade(l[2 * n - 2], l[2 * n - 1]);
  return c;
}

/** Einen Weg durch die Lücken suchen. `alt`: der bisherige Weg im Zug (gibt gleich guten Wegen den Vorzug). */
export function suche(a: Karte, b: Karte, bogen: Weg, eigen: readonly Kasten[], fremd: readonly Kasten[], winklig: boolean, versatz: number, alt?: Weg): Weg | null {
  const alle = [...eigen, ...fremd];
  const lieb = alt?.ecken ? alt.seiten : bogen.seiten;
  const ka = umkreis(a); const kb = umkreis(b);
  // Türen: je Seite der Punkt ein Stück vor der Karte. Steht etwas davor, in der Mitte der Lücke; ist sie zu eng, bleibt die Seite zu.
  const tueren = (k: Karte, box: Kasten, wunsch: Seite): Tuer[] => ([0, 1, 2, 3] as Seite[]).flatMap((seite) => {
    const [dx, dy, x, y] = dock(k, seite); const s = himmel(x, y); const r = RICHTUNG[s];
    const rand = [box.x2, box.y2, box.x1, box.y1][s];
    const waag = !(s & 1); const vz = r[0] + r[1];
    let platz = Infinity;
    for (const q of alle) {
      if (q === eigen.find((e) => e.id === k.id)) continue;
      const quer = waag ? dy > q.y1 - ENG && dy < q.y2 + ENG : dx > q.x1 - ENG && dx < q.x2 + ENG;
      const fern = ((waag ? (vz > 0 ? q.x2 : q.x1) : vz > 0 ? q.y2 : q.y1) - rand) * vz;   // die abgewandte Kante
      if (quer && fern > 1) platz = Math.min(platz, ((waag ? (vz > 0 ? q.x1 : q.x2) : vz > 0 ? q.y1 : q.y2) - rand) * vz);
    }
    const weit = Math.min(LUFT, platz / 2);
    if (weit < ENG) return [];
    const p = rand + weit * vz;
    return [{ s, x: waag ? p : dx, y: waag ? dy : p, dx, dy, preis: seite === wunsch ? 0 : SEITE }];
  });
  const ta = tueren(a, ka, lieb[0]); const tb = tueren(b, kb, lieb[1]);
  if (!ta.length || !tb.length) return null;
  const u = umfang([ka.x1, ka.y1, ka.x2, ka.y2, kb.x1, kb.y1, kb.x2, kb.y2], FENSTER);
  const ueberall = { x1: -Infinity, y1: -Infinity, x2: Infinity, y2: Infinity };
  let f: Kasten = u;
  let l = anlauf(ta, tb, alle, u, alt?.ecken);
  if (!l) { f = ueberall; l = anlauf(ta, tb, alle, f, alt?.ecken); }
  if (!l) return null;
  const n = l.length;
  const seiteVon = (k: Karte, x: number, y: number) => ([0, 1, 2, 3] as Seite[]).find((s) => { const d = dock(k, s); return d[0] === x && d[1] === y; }) ?? 0;
  const seiten = [seiteVon(a, l[0], l[1]), seiteVon(b, l[n - 2], l[n - 1])] as const;
  // Führt der Weg an anderen Seiten hinaus oder hinein, reicht dort vielleicht schon ein Bogen
  if (!winklig && (seiten[0] !== bogen.seiten[0] || seiten[1] !== bogen.seiten[1])) {
    const w = direkt(a, b, seiten, false, versatz);
    if (!trifft(w.p, fremd, alt?.ecken ? 16 : 10) && !trifft(w.p, eigen, -2)) return Object.assign(w, { f });
  }
  // Mehrere Verbindungen zwischen denselben Karten: die inneren Strecken nebeneinander legen
  if (versatz) for (let i = 2; i + 5 < n; i += 2) {
    if (Math.abs(l[i] - l[i + 2]) < 0.01) { l[i] += versatz * 0.6; l[i + 2] = l[i]; } else { l[i + 1] += versatz * 0.6; l[i + 3] = l[i + 1]; }
  }
  return ausEcken(l, winklig, versatz, seiten, f, (p) => !trifft(p, fremd, 3) && !trifft(p, eigen, -2));
}
function ausEcken(l: Punkte, winklig: boolean, versatz: number, seiten: Weg['seiten'], f: Kasten, frei?: (p: Punkte) => boolean, r = 0): Weg {
  const n = l.length;
  let c: Punkte = []; let p: Punkte = [];
  for (const x of frei ? (winklig ? [9, 4] : [46 + versatz, 28, 14, 5]) : [r]) {
    r = x; c = runden(l, r); p = abtasten(c, false);
    if (frei?.(p)) break;
  }
  const m = mitteVon(p);
  return {
    d: kurve(c), s: kurve(c.map((v, i) => (i % 2 && i > 1 && i < c.length - 2 ? v + 7 : v))),
    x: m[0], y: m[1], e: [l[0], l[1], l[n - 2], l[n - 1]], seiten, p, ecken: l, r, f,
  };
}
/** Den bisherigen Weg an die gewanderten Karten hängen, ohne zu suchen — für die Bilder eines Zugs, in denen die
 *  Rechenzeit schon verbraucht ist */
export function mitziehen(alt: Weg, a: Karte, b: Karte, winklig: boolean, versatz: number): Weg {
  if (!alt.ecken) return direkt(a, b, alt.seiten, winklig, versatz);
  const l = [...alt.ecken]; const n = l.length;
  for (const [i, j, k, s] of [[0, 2, a, alt.seiten[0]], [n - 2, n - 4, b, alt.seiten[1]]] as const) {
    const [x, y] = dock(k, s);
    if (n > 4) { if (Math.abs(l[i] - l[j]) < 0.01) l[j] = x; else l[j + 1] = y; }
    l[i] = x; l[i + 1] = y;
  }
  return ausEcken(l, winklig, versatz, alt.seiten, alt.f, undefined, alt.r);   // Radius bleibt: Ecken, die mal weich, mal spitz sind, flackern
}

/** Punkt bei einem Anteil der Länge */
export function mitteVon(p: Punkte, anteil = 0.5): [number, number] {
  let ganz = 0;
  for (let i = 2; i < p.length; i += 2) ganz += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  let r = ganz * anteil;
  for (let i = 2; i < p.length; i += 2) {
    const s = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (r <= s) { const t = s ? r / s : 0; return [p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t]; }
    r -= s;
  }
  return [p[p.length - 2], p[p.length - 1]];
}

/**
 * Die Beschriftung sitzt auf dem Weg, nah an seiner Mitte, und nie über einer Karte. M621: Ist die Lücke dafür zu schmal
 * (sie lag dann halb unter der Karte: „ozess dazu"), steht sie neben der Linie; geht auch das nicht, hochkant auf ihr
 * (`hoch`) — zwischen zwei hohen Karten ist oft nur eine Gasse frei. Zuletzt der nächste freie Fleck.
 */
export function labelPlatz(w: Weg, alle: readonly Kasten[], breite: number): void {
  const b = breite / 2; const H = 12;
  // Eine Karte, die der Beschriftung nahe kommt, ändert ihren Platz — auch wenn sie die Linie selbst nicht berührt
  const u = umfang(w.p, b + 16);
  w.f = { x1: Math.min(w.f.x1, u.x1), y1: Math.min(w.f.y1, u.y1), x2: Math.max(w.f.x2, u.x2), y2: Math.max(w.f.y2, u.y2) };
  const nah = umfang(w.p, b + 220);
  const karten = alle.filter((k) => beruehrt(k, nah));
  const passt = (x: number, y: number, hoch = false): boolean => {
    const i = hoch ? H : b; const j = hoch ? b : H;
    if (karten.some((k) => beruehrt(k, { x1: x - i, x2: x + i, y1: y - j, y2: y + j }))) return false;
    w.x = x; w.y = y; w.hoch = hoch;
    return true;
  };
  if (passt(w.x, w.y)) return;
  const orte: Array<[number, number]> = [];
  for (let t = 0; t <= 0.36; t += 0.04) orte.push(mitteVon(w.p, 0.5 - t), mitteVon(w.p, 0.5 + t));
  if (orte.some(([x, y]) => passt(x, y))) return;
  if (orte.some(([x, y]) => passt(x, y - H - 5) || passt(x, y + H + 5) || passt(x - b - 6, y) || passt(x + b + 6, y))) return;
  if (orte.some(([x, y]) => passt(x, y, true))) return;
  const [[mx, my]] = orte;
  for (let r = 20; r <= 200; r += 20) for (let i = 0; i < 16; i += 1) if (passt(mx + r * Math.cos((i * Math.PI) / 8), my + r * Math.sin((i * Math.PI) / 8))) return;
}

/** Zwei Pfade auf dieselbe Form bringen (gleich viele Strecken), damit einer in den anderen gleiten kann */
export function angleichen(p0: Punkte, p1: Punkte): [string, string] {
  // die Punkte liegen dicht und fast gleich weit auseinander: jeder soundsovielte genügt
  const f = (p: Punkte) => `path("M${Array.from({ length: 61 }, (_, i) => { const k = Math.round(((p.length / 2 - 1) * i) / 60) * 2; return `${p[k].toFixed(1)},${p[k + 1].toFixed(1)}`; }).join('L')}")`;
  return [f(p0), f(p1)];
}
const wenigerBewegung = matchMedia('(prefers-reduced-motion: reduce)');
/** Weicher Übergang: Die Linie gleitet in ihren neuen Weg. Der Browser rechnet das (`d` als CSS-Eigenschaft) und hört von selbst auf. */
export function gleiten(el: SVGPathElement, von: Weg, nach: Weg): void {
  const enden = Math.max(...nach.e.map((v, i) => Math.abs(v - von.e[i])));
  // Folgt die Linie ihrer bewegten Karte, geht sie ohnehin Bild für Bild mit
  const ort = (p: Punkte, t: number) => Math.floor((p.length / 2) * t) * 2;
  const sprung = Math.max(...[0.25, 0.5, 0.75].map((t) => { const i = ort(von.p, t); const j = ort(nach.p, t); return Math.hypot(von.p[i] - nach.p[j], von.p[i + 1] - nach.p[j + 1]); }));
  if (enden > 6 || sprung < 14 || wenigerBewegung.matches) return;
  const [d0, d1] = angleichen(von.p, nach.p);
  el.animate([{ d: d0 }, { d: d1 }] as Keyframe[], { duration: 220, easing: 'cubic-bezier(.3,.7,.3,1)', id: 'pn-weg' });
}
