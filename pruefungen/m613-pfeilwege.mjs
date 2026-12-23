/**
 * M613 — Verbindungen finden ihren Weg. Gemessen wird am gezeichneten Pfad (dicht abgetastet, in Flächen-Punkten)
 * gegen die Kästen der Karten im DOM.
 *
 *   A  Volles Board (Sommerfest): kein Pfeil läuft unter einer Karte hindurch, auch nicht unter der eigenen; jeder
 *      beginnt und endet in der Mitte einer Seite seiner Karten. Vor M613 liefen dort 2 von 16 unter Karten hindurch.
 *   Z  Zufalls-Boards: Läuft doch ein Pfeil unter einer Karte, gibt es nachweislich keinen freien Weg (Gegenprobe:
 *      Breitensuche auf einem feinen Raster).
 *   S  Seiten: Ziel klar rechts → rechts hinaus, links hinein; zugestellte Seite → eine andere.
 *   K  Winkel-Pfeile weichen aus und bleiben rechtwinklig.
 *   E  Eingemauerte Karte: der bisherige Bogen bleibt, der Pfeil trägt die Marke „verdeckt".
 *   B  Beschriftung sitzt auf dem Weg und nicht über einer Karte; P mehrere Pfeile liegen nebeneinander;
 *      R Rahmen sind kein Hindernis; G schräge Karte: Pfeil dockt an ihr an und schneidet sie nicht.
 *   D  Ziehen: Der Pfeil weicht der gezogenen Karte aus, springt nicht hin und her, steht still, wenn die Maus nur
 *      zittert, und liegt nach dem Zurückziehen wie zuvor; unbeteiligte Pfeile rühren sich nicht. Nach dem Ablegen
 *      liegt alles wie nach dem Neuladen; der Übergang gleitet und hört auf, bei „weniger Bewegung" bleibt er weg.
 *   N  Nachladen: sind alle Bögen frei, wird die Suche nicht geladen; sonst springt beim ersten Eindruck kein Pfeil.
 *   L  Leistung: 200 bunt verteilte Karten mit 100 Verbindungen, gezogen wird eine Karte mit Verbindung quer hindurch.
 *   H  Hell und dunkel: dieselben Wege, die Linie hebt sich vom Grund ab.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m613`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { cpuAnteil, ruhigeMaschine, bildGrenze, lastText } from '../werkzeug/maschinen-last.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5613 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M613_NUR ?? 'AZSKEBDNLH';
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
let anfragen = [];
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0]; anfragen.push(pfad);
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

/* ═══════════════ Aufbau ═══════════════ */
const nz = (id, x, y, w = 200, h = 120, mehr = {}) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, data: { color: 'sky', blocks: [{ id: `${id}t`, type: 'paragraph', content: id }] }, ...mehr });
const rahmenKarte = (id, x, y, w, h) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { title: id }, zIndex: -1 });
const kante = (id, source, target, data = {}) => ({ id, source, target, type: 'labeled', data: { label: '', kind: 'arrow', ...data } });
const board = (nodes, edges) => ({
  boards: [{ id: 'b1', name: 'Wege', comments: [], edges, drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});
// das Board der freigegebenen Skizze, etwas größer
const M = 1.4;
const FEST_K = [['ideen', 46, 60, 150, 112], ['umfrage', 46, 276, 150, 112], ['ort', 46, 488, 150, 118], ['steht', 244, 376, 150, 118], ['prog', 494, 60, 176, 118], ['buehne', 752, 140, 164, 112],
  ['essen', 494, 290, 176, 116], ['lief', 752, 342, 164, 112], ['helfer', 494, 516, 176, 118], ['schicht', 752, 536, 164, 112], ['fest', 1020, 270, 204, 176]];
const FEST_E = [['ideen', 'prog'], ['umfrage', 'steht'], ['ort', 'steht'], ['steht', 'prog'], ['steht', 'essen'], ['steht', 'helfer'], ['steht', 'lief'], ['prog', 'buehne'], ['essen', 'lief'], ['helfer', 'schicht'],
  ['buehne', 'fest'], ['lief', 'fest'], ['schicht', 'fest'], ['ideen', 'fest'], ['umfrage', 'schicht'], ['prog', 'schicht']];
const FEST = (data = {}) => board(FEST_K.map(([i, ...m]) => nz(i, ...m.map((v) => Math.round(v * M)))), FEST_E.map(([a, b], i) => kante(`e${i}`, a, b, data)));
/** Zufalls-Board mit fester Saat: Karten verschiedener Größe ohne Überdeckung, `luft` Punkte Mindestabstand */
const ZUFALL = (saat, zahl, flaeche, luft, kanten) => {
  let s = saat; const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const n = [];
  for (let v = 0; n.length < zahl && v < 60000; v += 1) {
    const w = Math.round(200 + rnd() * 200); const h = Math.round(100 + rnd() * 180); const x = Math.round(rnd() * flaeche[0]); const y = Math.round(rnd() * flaeche[1]);
    if (n.every((k) => x >= k.position.x + k.width + luft || x + w + luft <= k.position.x || y >= k.position.y + k.height + luft || y + h + luft <= k.position.y)) n.push(nz(`k${n.length}`, x, y, w, h));
  }
  const e = [];
  for (let v = 0; e.length < kanten && v < 9999; v += 1) {
    const a = n[Math.floor(rnd() * n.length)];
    const nah = n.filter((k) => k !== a).sort((p, q) => Math.hypot(p.position.x - a.position.x, p.position.y - a.position.y) - Math.hypot(q.position.x - a.position.x, q.position.y - a.position.y));
    const b = nah[Math.floor(rnd() * Math.min(10, nah.length))];
    if (!e.some((k) => (k.source === a.id && k.target === b.id) || (k.source === b.id && k.target === a.id))) e.push(kante(`e${e.length}`, a.id, b.id));
  }
  return board(n, e);
};

async function seite(st, { dunkel = false, ruhig = false, vorher = null, breite = 1440, hoehe = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, locale: 'de-DE', colorScheme: dunkel ? 'dark' : 'light', reducedMotion: ruhig ? 'reduce' : 'no-preference' });
  if (vorher) await ctx.addInitScript(vorher);
  await ctx.addInitScript(([st, dunkel]) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, [st, dunkel]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  anfragen = [];
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  const zahl = st.boards[0].edges.length;
  await P.waitForFunction((n) => document.querySelectorAll('.react-flow__edge-path').length >= n && document.querySelectorAll('.react-flow__node').length > 0, zahl);
  await ruht(P);
  return { ctx, P };
}
/** Alle Pfade liegen still (Pfad, Deckkraft, laufende Übergänge) */
const ruht = (P) => P.evaluate(async () => {
  const bild = () => [...document.querySelectorAll('.react-flow__edge-path')].map((p) => `${p.getAttribute('d')}${p.style.opacity}${p.getAnimations().length}`).join('|') + document.querySelector('.react-flow__viewport').style.transform + [...document.querySelectorAll('.react-flow__node')].map((n) => n.style.transform + n.style.translate).join('');
  let alt = ''; let seit = performance.now(); const ende = seit + 8000;
  while (performance.now() < ende) { await new Promise((r) => requestAnimationFrame(r)); const b = bild(); if (b !== alt) { alt = b; seit = performance.now(); } else if (performance.now() - seit > 450) return true; }
  return false;
});
/** Je Verbindung: Pfad, Punkte (alle 3 Einheiten), Marke, Beschriftung — und die Kästen der Karten. Alles in Flächen-Punkten. */
const lage = (P) => P.evaluate(() => {
  const karten = Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map((n) => {
    const m = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)/.exec(n.style.transform); const f = n.classList.contains('react-flow__node-frame');
    return [n.dataset.id, { x: +m[1], y: +m[2], w: n.offsetWidth, h: n.offsetHeight, rahmen: f }];
  }));
  const wege = Object.fromEntries([...document.querySelectorAll('.react-flow__edge')].map((g) => {
    const p = g.querySelector('.react-flow__edge-path'); const L = p.getTotalLength(); const punkte = [];
    for (let s = 0; s <= L; s += 3) { const q = p.getPointAtLength(s); punkte.push([q.x, q.y]); }
    const e = p.getPointAtLength(L); punkte.push([e.x, e.y]);
    const l = document.querySelector(`.edge-label[data-edge-id="${g.dataset.id}"]`); const lm = /translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)$/.exec(l?.style.transform ?? '');
    return [g.dataset.id, { d: p.getAttribute('d'), punkte, verdeckt: p.classList.contains('verdeckt'), sichtbar: p.style.opacity !== '0', label: lm && { x: +lm[1], y: +lm[2], w: l.offsetWidth, h: l.offsetHeight } }];
  }));
  return { karten, wege };
});
const drin = ([x, y], k, luft = -1.5) => x > k.x - luft && x < k.x + k.w + luft && y > k.y - luft && y < k.y + k.h + luft;
/** Unter welchen Karten läuft der Weg hindurch? */
const unter = (w, karten) => Object.entries(karten).filter(([, k]) => !k.rahmen && w.punkte.some((p) => drin(p, k))).map(([id]) => id);
const verdeckte = (l) => Object.entries(l.wege).map(([id, w]) => [id, unter(w, l.karten)]).filter(([, u]) => u.length);
/** Welche Seitenmitte der Karte ist dieser Punkt? (null: keine) */
const seiteVon = ([x, y], k) => ['rechts', 'unten', 'links', 'oben'].find((s, i) => Math.hypot(x - (k.x + k.w * [1, 0.5, 0, 0.5][i]), y - (k.y + k.h * [0.5, 1, 0.5, 0][i])) < 1.5) ?? null;
const seiten = (l, id, a, b) => [seiteVon(l.wege[id].punkte[0], l.karten[a]), seiteVon(l.wege[id].punkte.at(-1), l.karten[b])];
/** Gibt es zwischen zwei Karten einen Weg mit `luft` Abstand zu allen? Breitensuche auf einem Raster von 4 Punkten. */
function wegMoeglich(karten, a, b, luft = 8) {
  const S = 4; const alle = Object.values(karten);
  const x0 = Math.min(...alle.map((k) => k.x)) - 60; const y0 = Math.min(...alle.map((k) => k.y)) - 60;
  const nx = Math.ceil((Math.max(...alle.map((k) => k.x + k.w)) + 60 - x0) / S); const ny = Math.ceil((Math.max(...alle.map((k) => k.y + k.h)) + 60 - y0) / S);
  const zu = new Uint8Array(nx * ny);
  for (const k of alle) for (let j = Math.max(0, Math.ceil((k.y - luft - y0) / S)); j < ny && y0 + j * S <= k.y + k.h + luft; j += 1) for (let i = Math.max(0, Math.ceil((k.x - luft - x0) / S)); i < nx && x0 + i * S <= k.x + k.w + luft; i += 1) zu[j * nx + i] = 1;
  const tueren = (k) => [[k.x + k.w + luft + 3, k.y + k.h / 2], [k.x - luft - 3, k.y + k.h / 2], [k.x + k.w / 2, k.y - luft - 3], [k.x + k.w / 2, k.y + k.h + luft + 3]].map(([x, y]) => Math.round((y - y0) / S) * nx + Math.round((x - x0) / S)).filter((o) => !zu[o]);
  const ziel = new Set(tueren(karten[b])); const q = tueren(karten[a]); for (const o of q) zu[o] = 1;
  for (let i = 0; i < q.length; i += 1) { const o = q[i]; if (ziel.has(o)) return true; const x = o % nx; for (const n of [x > 0 && o - 1, x < nx - 1 && o + 1, o - nx, o + nx]) if (n !== false && n >= 0 && n < nx * ny && !zu[n]) { zu[n] = 1; q.push(n); } }
  return false;
}

/* ═══════════════ A: volles Board ═══════════════ */
if (NUR.includes('A')) {
  console.log('\n════ A: volles Board (Sommerfest) ════');
  const { ctx, P } = await seite(FEST());
  const l = await lage(P); const v = verdeckte(l);
  pruefe('A1 keine der 16 Verbindungen läuft unter einer Karte hindurch (vor M613: 2)', v.length === 0 && Object.keys(l.wege).length === 16, v);
  const lose = FEST_E.map(([a, b], i) => [i, ...seiten(l, `e${i}`, a, b)]).filter(([, s, t]) => !s || !t);
  pruefe('A2 jede beginnt und endet in der Mitte einer Kartenseite', lose.length === 0, lose);
  pruefe('A3 alle sind zu sehen, keine trägt die Marke „verdeckt"', Object.values(l.wege).every((w) => w.sichtbar && !w.verdeckt));
  // Weich: kein Knick — die Richtung ändert sich auf 3 Punkten Weg nie um mehr als 35°
  const knick = Object.entries(l.wege).map(([id, w]) => [id, Math.max(...w.punkte.slice(2, -1).map((p, i) => { const [a, b] = [w.punkte[i], w.punkte[i + 1]]; let d = Math.abs(Math.atan2(p[1] - b[1], p[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (d > Math.PI) d = 2 * Math.PI - d; return Math.round((d * 180) / Math.PI); }))]).filter(([, g]) => g > 35);
  pruefe('A4 weich gerundet, ohne Knick', knick.length === 0, knick);
  // Die Spitze richtet sich nach dem letzten Stück des Pfads: Es muss eine Länge haben und in die Karte zeigen
  const schief = FEST_E.map(([, b], i) => { const w = l.wege[`e${i}`]; const z = w.d.match(/-?[\d.]+(e-?\d+)?/g).map(Number).slice(-4); const s = seiteVon(w.punkte.at(-1), l.karten[b]); const [x, y] = [z[2] - z[0], z[3] - z[1]]; return [`e${i}`, s, x, y]; })
    .filter(([, s, x, y]) => !({ links: x > 1 && Math.abs(y) < 0.1, rechts: x < -1 && Math.abs(y) < 0.1, oben: y > 1 && Math.abs(x) < 0.1, unten: y < -1 && Math.abs(x) < 0.1 })[s]);
  pruefe('A5 jede Pfeilspitze zeigt gerade in die Karte', schief.length === 0, schief);
  await ctx.close();
}

/* ═══════════════ Z: Zufalls-Boards mit Gegenprobe ═══════════════ */
if (NUR.includes('Z')) {
  console.log('\n════ Z: Zufalls-Boards ════');
  let zahl = 0; let versteckt = 0; const falsch = []; const zuViel = []; const stumpf = [];
  for (const [saat, luft] of [[11, 26], [42, 14], [77, 40]]) {
    const st = ZUFALL(saat, 45, [2600, 1700], luft, 40);
    const { ctx, P } = await seite(st);
    const l = await lage(P);
    for (const e of st.boards[0].edges) {
      zahl += 1; const w = l.wege[e.id]; const u = unter(w, l.karten); const geht = wegMoeglich(l.karten, e.source, e.target);
      if (u.length) versteckt += 1;
      const z = w.d.match(/-?[\d.]+(e-?\d+)?/g).map(Number).slice(-4); if (Math.hypot(z[2] - z[0], z[3] - z[1]) < 1) stumpf.push([saat, e.id]);
      if (u.length && geht) falsch.push([saat, e.id, u]);
      if (w.verdeckt !== !!u.length) zuViel.push([saat, e.id, w.verdeckt, u]);
    }
    await ctx.close();
  }
  console.log(`  (${zahl} Verbindungen auf drei Boards, ${versteckt} ohne freien Weg)`);
  pruefe('Z1 kein Pfeil läuft unter einer Karte, solange es einen freien Weg gibt', falsch.length === 0, falsch);
  pruefe('Z2 die Marke „verdeckt" steht genau an den Pfeilen, die unter einer Karte laufen', zuViel.length === 0, zuViel);
  pruefe('Z3 jeder Pfad endet mit einem Stück, nach dem sich die Spitze richten kann', stumpf.length === 0, stumpf);
}

/* ═══════════════ S, K, E: Seiten, Winkel, eingemauert ═══════════════ */
if (NUR.includes('S')) {
  console.log('\n════ S: Seiten ════');
  const { ctx, P } = await seite(board([
    nz('a', 0, 0), nz('b', 420, 260),                       // Ziel rechts unten
    nz('c', 1000, 0), nz('v', 1212, -40, 200, 200), nz('d', 1700, 0),   // rechts neben c steht v, kaum eine Handbreit
    nz('e', 0, 700), nz('f', 60, 1100),                     // darunter
  ], [kante('e1', 'a', 'b'), kante('e2', 'b', 'a', { color: '#d05353' }), kante('e3', 'c', 'd'), kante('e4', 'e', 'f')]));
  const l = await lage(P);
  pruefe('S1 Ziel klar rechts: rechts hinaus, links hinein (auch wenn es tiefer liegt)', String(seiten(l, 'e1', 'a', 'b')) === 'rechts,links', seiten(l, 'e1', 'a', 'b'));
  pruefe('S2 zurück genauso: links hinaus, rechts hinein', String(seiten(l, 'e2', 'b', 'a')) === 'links,rechts', seiten(l, 'e2', 'b', 'a'));
  const s3 = seiten(l, 'e3', 'c', 'd');
  pruefe('S3 rechte Seite zugestellt: der Pfeil geht oben oder unten hinaus und bleibt frei', ['oben', 'unten'].includes(s3[0]) && s3[1] && unter(l.wege.e3, l.karten).length === 0, { s3, unter: unter(l.wege.e3, l.karten) });
  pruefe('S4 Ziel darunter: unten hinaus, oben hinein', String(seiten(l, 'e4', 'e', 'f')) === 'unten,oben', seiten(l, 'e4', 'e', 'f'));
  await ctx.close();
}
if (NUR.includes('K')) {
  console.log('\n════ K: Winkel-Pfeile ════');
  const { ctx, P } = await seite(FEST({ kind: 'step' }));
  const l = await lage(P); const v = verdeckte(l);
  pruefe('K1 keiner läuft unter einer Karte hindurch (vor M613: 4)', v.length === 0, v);
  // schräg sind nur die kleinen Rundungen: je Ecke höchstens 16 Punkte Weg
  const schief = Object.entries(l.wege).map(([id, w]) => { let lauf = 0; let max = 0; w.punkte.slice(1).forEach((p, i) => { const q = w.punkte[i]; const s = Math.min(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])) > 0.15; lauf = s ? lauf + 1 : 0; max = Math.max(max, lauf); }); return [id, max * 3]; }).filter(([, m]) => m > 18);
  pruefe('K2 alle bleiben rechtwinklig mit kleinen Rundungen', schief.length === 0, schief);
  await ctx.close();
}
if (NUR.includes('E')) {
  console.log('\n════ E: eingemauert ════');
  // z steht in einem lückenlosen Ring; a liegt draußen
  const ring = [nz('r1', 700, -4, 640, 100), nz('r2', 700, 396, 640, 100), nz('r3', 700, 92, 200, 310), nz('r4', 1140, 92, 200, 310)];
  const { ctx, P } = await seite(board([nz('a', 0, 180), ...ring, nz('z', 920, 190, 200, 110)], [kante('e1', 'a', 'z')]));
  const l = await lage(P); const w = l.wege.e1;
  pruefe('E1 kein Weg: der Bogen bleibt (rechts → links) und trägt die Marke „verdeckt"', w.verdeckt && w.sichtbar && String(seiten(l, 'e1', 'a', 'z')) === 'rechts,links' && unter(w, l.karten).includes('r3'), { verdeckt: w.verdeckt, seiten: seiten(l, 'e1', 'a', 'z') });
  await ctx.close();
}

/* ═══════════════ B, P, R, G ═══════════════ */
if (NUR.includes('B')) {
  console.log('\n════ B/P/R/G: Beschriftung, mehrere Pfeile, Rahmen, schräge Karte ════');
  const { ctx, P } = await seite(board([
    nz('a', 0, 0), nz('m', 330, -60, 220, 240), nz('b', 700, 0),                                 // m mitten im Weg
    nz('c', 0, 500), nz('n', 330, 440, 220, 240), nz('d', 700, 500),
    rahmenKarte('F', 1150, 420, 300, 280), nz('g', 1000 - 100, 960), nz('h', 1500, 960), rahmenKarte('F2', 1180, 880, 220, 280),
    nz('s', 1100, 0, 220, 140, { winkel: 30 }), nz('t', 1650, 200),
  ], [kante('e1', 'a', 'b', { label: 'gehört zu' }), kante('p1', 'c', 'd'), kante('p2', 'c', 'd'), kante('p3', 'd', 'c'), kante('r1', 'g', 'h'), kante('s1', 's', 't')]));
  const l = await lage(P); const e1 = l.wege.e1;
  const ab = Math.min(...e1.punkte.map(([x, y]) => Math.hypot(x - e1.label.x, y - e1.label.y)));
  pruefe('B1 die Beschriftung sitzt auf dem Weg', ab < 3 && unter(e1, l.karten).length === 0, { ab });
  const kasten = { x1: e1.label.x - e1.label.w / 2, x2: e1.label.x + e1.label.w / 2, y1: e1.label.y - e1.label.h / 2, y2: e1.label.y + e1.label.h / 2 };
  const ueber = Object.entries(l.karten).filter(([, k]) => kasten.x2 > k.x && kasten.x1 < k.x + k.w && kasten.y2 > k.y && kasten.y1 < k.y + k.h).map(([id]) => id);
  pruefe('B2 … und liegt über keiner Karte', ueber.length === 0, { ueber, kasten });
  const abstand = (u, v) => Math.max(...u.punkte.map((p) => Math.min(...v.punkte.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));
  const paare = [['p1', 'p2'], ['p2', 'p3'], ['p1', 'p3']].map(([x, y]) => Math.round(abstand(l.wege[x], l.wege[y])));
  pruefe('P1 drei Verbindungen zwischen denselben Karten liegen sichtbar nebeneinander, keine unter der Karte dazwischen', paare.every((x) => x >= 6) && ['p1', 'p2', 'p3'].every((k) => unter(l.wege[k], l.karten).length === 0), paare);
  const r1 = l.wege.r1; const hoehe = Math.max(...r1.punkte.map((p) => p[1])) - Math.min(...r1.punkte.map((p) => p[1]));
  pruefe('R1 ein Rahmen ist kein Hindernis: die Linie läuft gerade über ihn', hoehe < 3 && r1.punkte.some((p) => drin(p, l.karten.F2)), { hoehe });
  // schräge Karte: der Pfeil beginnt an der gedrehten Seitenmitte und kreuzt die Karte nicht
  const k = l.karten.s; const r = Math.PI / 6; const [mx, my] = [k.x + k.w / 2, k.y + k.h / 2];
  const lokal = l.wege.s1.punkte.map(([x, y]) => [(x - mx) * Math.cos(r) + (y - my) * Math.sin(r), -(x - mx) * Math.sin(r) + (y - my) * Math.cos(r)]);
  pruefe('G1 schräge Karte: der Pfeil beginnt an ihrer Seitenmitte und läuft nicht durch sie', Math.hypot(lokal[0][0] - k.w / 2, lokal[0][1]) < 2 && !lokal.some(([x, y]) => Math.abs(x) < k.w / 2 - 2 && Math.abs(y) < k.h / 2 - 2), lokal[0]);
  await ctx.close();
}

/* ═══════════════ D: Ziehen ═══════════════ */
const kasten = (P, id) => P.evaluate((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, id);
const zoomVon = (P) => P.evaluate(() => Number(/scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport').style.transform)?.[1] ?? 1));
if (NUR.includes('D')) {
  console.log('\n════ D: Ziehen ════');
  // z wird von unten durch die Verbindung a → b gezogen; c → d liegt weit weg
  const st = () => board([nz('a', 0, 0), nz('b', 1100, 0), nz('z', 480, 420), nz('c', 0, 800), nz('d', 1100, 800)], [kante('e1', 'a', 'b'), kante('e2', 'c', 'd')]);
  const { ctx, P } = await seite(st());
  const z = await zoomVon(P); const l0 = await lage(P); const g = await kasten(P, 'z');
  // je Bild: Ausschlag des Wegs (tiefster und höchster Punkt), Pfad der fernen Verbindung, liegt der Weg unter z?
  await P.evaluate(() => {
    window.__spur = []; window.__an = true;
    const f = () => {
      if (!window.__an) return;
      const p = document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path'); const k = document.querySelector('.react-flow__node[data-id="z"]').getBoundingClientRect();
      const m = p.getScreenCTM(); const L = p.getTotalLength(); let unter = 0; let mitte = 0;
      for (let i = 1; i < 60; i += 1) { const q = p.getPointAtLength((L * i) / 60); if (i === 30) mitte = q.y; const x = q.x * m.a + m.e; const y = q.y * m.d + m.f; if (x > k.left + 3 && x < k.right - 3 && y > k.top + 3 && y < k.bottom - 3) unter += 1; }
      window.__spur.push({ d: p.getAttribute('d'), mitte, unter, fern: document.querySelector('.react-flow__edge[data-id="e2"] .react-flow__edge-path').getAttribute('d') });
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const spur = () => P.evaluate(() => { const s = window.__spur; window.__spur = []; return s; });
  await P.mouse.move(g.cx, g.cy); await P.mouse.down();
  await P.mouse.move(g.cx, g.cy - 6, { steps: 3 });
  await P.mouse.move(g.cx, g.cy - 420 * z, { steps: 60 });
  const lMitte = await (async () => { await ruht(P); return lage(P); })();
  const s1 = await spur();
  pruefe('D1 der Pfeil weicht der gezogenen Karte aus', unter(lMitte.wege.e1, lMitte.karten).length === 0 && lMitte.wege.e1.d !== l0.wege.e1.d, unter(lMitte.wege.e1, lMitte.karten));
  const drunter = s1.filter((x) => x.unter).length;
  pruefe('D2 … und ist dabei höchstens in Übergängen kurz unter ihr', drunter <= s1.length * 0.12, { drunter, bilder: s1.length });
  // Seitenwechsel: Vorzeichen des Ausschlags gegenüber der geraden Lage. Ein Zug von unten darf höchstens einmal die Seite wechseln.
  const wechsel = (s, y0) => { let n = 0; let v = 0; for (const x of s) { const w = Math.abs(x.mitte - y0) < 12 ? 0 : Math.sign(x.mitte - y0); if (w && v && w !== v) n += 1; if (w) v = w; } return n; };
  pruefe('D3 … und springt nicht hin und her (höchstens ein Seitenwechsel)', wechsel(s1, 60) <= 1, wechsel(s1, 60));
  // die Maus zittert um 1–2 Punkte: der Weg bleibt stehen, abgesehen vom Mitgehen
  for (let i = 0; i < 24; i += 1) { await P.mouse.move(g.cx + (i % 3) - 1, g.cy - 420 * z + (i % 2)); await P.waitForTimeout(16); }   // M585 bewusst fest: Zeitmaß der Bewegung
  const s2 = await spur(); const m2 = s2.map((x) => x.mitte);
  pruefe('D4 zittert die Maus, bleibt der Weg stehen (Mitte bewegt sich höchstens 6 Punkte)', Math.max(...m2) - Math.min(...m2) <= 6, { von: Math.min(...m2), bis: Math.max(...m2) });
  await P.mouse.move(g.cx, g.cy, { steps: 30 }); await ruht(P);
  const lZurueck = await lage(P); const s3 = await spur();
  pruefe('D5 zurückgezogen (noch in der Hand): der Pfeil liegt wieder wie vorher', lZurueck.wege.e1.d === l0.wege.e1.d);
  await P.mouse.move(g.cx, g.cy - 420 * z, { steps: 20 }); await P.mouse.up(); await ruht(P);
  const s4 = await spur(); await P.evaluate(() => { window.__an = false; });
  pruefe('D6 die ferne Verbindung hat sich den ganzen Zug über nicht gerührt', [...s1, ...s2, ...s3, ...s4].every((x) => x.fern === l0.wege.e2.d));
  const lAb = await lage(P);
  pruefe('D7 abgelegt: der Pfeil liegt frei', unter(lAb.wege.e1, lAb.karten).length === 0 && verdeckte(lAb).length === 0);
  await P.waitForFunction(() => { const n = JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.find((k) => k.id === 'z'); return n.position.y < 200; });
  await P.reload({ waitUntil: 'networkidle' }); await P.waitForSelector('.react-flow__edge-path', { state: 'attached' }); await ruht(P);
  const lNeu = await lage(P);
  pruefe('D8 nach dem Neuladen liegt jeder Pfeil genauso', lNeu.wege.e1.d === lAb.wege.e1.d && lNeu.wege.e2.d === lAb.wege.e2.d, { ab: lAb.wege.e1.d, neu: lNeu.wege.e1.d });
  await ctx.close();

  // die Karte MIT Verbindung ziehen: h wandert unter der Mauer m entlang, der Pfeil muss mit und um m herum
  {
    const { ctx, P } = await seite(board([nz('a', 0, 300), nz('m', 500, 0, 220, 520), nz('h', 1000, 1000)], [kante('e1', 'a', 'h')]));
    const z = await zoomVon(P); const g = await kasten(P, 'h');
    await P.evaluate(() => {
      window.__spur = []; window.__an = true;
      const f = () => {
        if (!window.__an) return;
        const p = document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path'); const L = p.getTotalLength(); const [m, e] = [p.getPointAtLength(L / 2), p.getPointAtLength(L)];
        window.__spur.push([m.x, m.y, e.x, e.y]); requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    await P.mouse.move(g.cx, g.cy); await P.mouse.down(); await P.mouse.move(g.cx, g.cy - 6, { steps: 3 });
    await P.mouse.move(g.cx, g.cy - 960 * z, { steps: 90 }); await ruht(P);
    const oben = await lage(P); const w = oben.wege.e1; const k = oben.karten.m;
    const s = await P.evaluate(() => { window.__an = false; return window.__spur; });
    // Sprung: die Mitte des Wegs springt weiter, als die Karte sich in diesem Bild bewegt hat
    const spruenge = s.slice(1).filter((x, i) => Math.hypot(x[0] - s[i][0], x[1] - s[i][1]) > 60 + 2 * Math.hypot(x[2] - s[i][2], x[3] - s[i][3])).length;
    pruefe('D11 der Pfeil der gezogenen Karte geht mit, bleibt frei und springt höchstens zweimal um', unter(w, { m: k }).length === 0 && spruenge <= 2, { spruenge, unter: unter(w, { m: k }) });
    await P.mouse.up(); await ctx.close();
  }

  // Übergang: Rückgängig stellt die Karte in den Weg — die Linie gleitet, und danach läuft nichts mehr
  for (const ruhig of [false, true]) {
    const { ctx, P } = await seite(board([nz('a', 0, 0), nz('b', 1100, 0), nz('z', 480, 0)], [kante('e1', 'a', 'b')]), { ruhig });
    const z = await zoomVon(P); const g = await kasten(P, 'z');
    await P.mouse.move(g.cx, g.cy); await P.mouse.down(); await P.mouse.move(g.cx, g.cy + 8, { steps: 3 }); await P.mouse.move(g.cx, g.cy + 380 * z, { steps: 12 }); await P.mouse.up();
    await ruht(P); await P.mouse.click(1420, 860);
    await P.evaluate(() => {
      window.__gleiten = 0; const p = document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path'); const ende = performance.now() + 3000;
      const f = () => { window.__gleiten = Math.max(window.__gleiten, p.getAnimations().length); if (performance.now() < ende) requestAnimationFrame(f); }; requestAnimationFrame(f);
    });
    const d0 = (await lage(P)).wege.e1.d;
    await P.keyboard.press('Control+z');
    await P.waitForFunction((d) => document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path').getAttribute('d') !== d, d0);
    await ruht(P);
    const r = await P.evaluate(() => ({ gleiten: window.__gleiten, rest: document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path').getAnimations().length }));
    if (ruhig) pruefe('D10 bei „weniger Bewegung" wechselt der Weg ohne Übergang', r.gleiten === 0, r);
    else pruefe('D9 der Weg gleitet hinüber und kommt zur Ruhe (kein Dauerlauf)', r.gleiten >= 1 && r.rest === 0, r);
    await ctx.close();
  }
}

/* ═══════════════ N: Nachladen ═══════════════ */
if (NUR.includes('N')) {
  console.log('\n════ N: Nachladen ════');
  const geladen = () => anfragen.some((a) => /\/wegSuche-/.test(a));
  // Datensparmodus: kein Vorladen im Leerlauf — was jetzt kommt, kommt aus Bedarf
  const sparen = () => Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true }) });
  const leer = await seite(board([nz('a', 0, 0), nz('b', 500, 0)], [kante('e1', 'a', 'b')]), { vorher: sparen });
  pruefe('N1 freie Verbindung: die Wegesuche ist nicht im Start', !geladen());
  await leer.ctx.close();
  // jeder Pfad, der einmal zu sehen war, bleibt, wo er ist
  const vorher = () => {
    window.__sicht = {}; window.__sprung = [];
    const f = () => {
      for (const p of document.querySelectorAll('.react-flow__edge-path')) {
        if (p.style.opacity === '0') continue;
        const id = p.id; const d = p.getAttribute('d'); const alt = window.__sicht[id];
        if (alt && alt !== d) window.__sprung.push(id);
        window.__sicht[id] = d;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };
  const { ctx, P } = await seite(FEST(), { vorher });
  const r = await P.evaluate(() => ({ zahl: Object.keys(window.__sicht).length, sprung: window.__sprung }));
  pruefe('N2 ist ein Bogen verstellt, kommt sie nach, und kein sichtbarer Pfeil springt beim ersten Eindruck', geladen() && r.zahl === 16 && r.sprung.length === 0, r);
  await ctx.close();
}

/* ═══════════════ H: hell und dunkel ═══════════════ */
if (NUR.includes('H')) {
  console.log('\n════ H: hell und dunkel ════');
  const pfade = {};
  for (const dunkel of [false, true]) {
    const { ctx, P } = await seite(FEST(), { dunkel });
    pfade[dunkel] = Object.values((await lage(P)).wege).map((w) => w.d).join();
    const r = await P.evaluate(() => {
      const zahl = (c) => { const e = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); e.fillStyle = c; e.fillRect(0, 0, 1, 1); return [...e.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const hell = (c) => { const [r, g, b] = zahl(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const g = document.querySelector('.react-flow__edge linearGradient stop:last-child'); let el = document.querySelector('.react-flow'); let grund = 'rgba(0, 0, 0, 0)';
      while (el && /rgba\(0, 0, 0, 0\)|transparent/.test(grund)) { grund = getComputedStyle(el).backgroundColor; el = el.parentElement; }
      const [a, b] = [hell(getComputedStyle(g).stopColor), hell(grund)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05);
    });
    pruefe(`H1 ${dunkel ? 'dunkel' : 'hell'}: die Linie hebt sich vom Grund ab (≥ 3:1)`, r >= 3, r.toFixed(2));
    await ctx.close();
  }
  pruefe('H2 in beiden dieselben Wege', pfade.true === pfade.false);
}

/* ═══════════════ L: Leistung ═══════════════ */
if (NUR.includes('L')) {
  console.log('\n════ L: 200 bunt verteilte Karten, 100 Verbindungen ════');
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? Infinity;
  const st = ZUFALL(5, 200, [5200, 3600], 30, 100); const zug = st.boards[0].edges[0].source;
  const messen = async (mit) => {
    const vor = await ruhigeMaschine(6000);
    const { ctx, P } = await seite(mit ? st : board(st.boards[0].nodes, []));
    const v = mit ? verdeckte(await lage(P)) : [];
    const g = await kasten(P, zug);
    await P.mouse.move(g.cx, g.cy); await P.mouse.down(); await P.mouse.move(g.cx + 5, g.cy + 5, { steps: 4 });
    const takt = P.evaluate(() => new Promise((res) => { const z = []; let l = performance.now(); const f = (t) => { z.push(t - l); l = t; if (z.length < 80) requestAnimationFrame(f); else res(z.slice(4)); }; requestAnimationFrame(f); }));
    const [dx, dy] = [g.cx < 720 ? 1 : -1, g.cy < 450 ? 1 : -1];
    for (let i = 1; i <= 60; i += 1) { await P.mouse.move(g.cx + dx * i * 8, g.cy + dy * i * 4 + Math.sin(i / 5) * 40); await P.waitForTimeout(16); }   // M585 bewusst fest: Zeitmessung
    const bilder = await takt; await P.mouse.up(); await ruht(P);
    const nach = mit ? verdeckte(await lage(P)) : [];
    await ctx.close();
    return { bild: med(bilder), lang: Math.max(...bilder), anteil: Math.min(vor, await cpuAnteil()), v, nach };
  };
  const ohne = []; const mit = [];
  for (let i = 0; i < 2; i += 1) { ohne.push(await messen(false)); mit.push(await messen(true)); }
  const o = Math.min(...ohne.map((m) => m.bild)); const m = Math.min(...mit.map((x) => x.bild)); const ruhigste = Math.max(...mit.map((x) => x.anteil));
  console.log(`  (Bildzeit Median ohne ${o.toFixed(1)} ms · mit 100 Verbindungen ${m.toFixed(1)} ms · längstes Bild ${Math.min(...mit.map((x) => x.lang)).toFixed(0)} ms · ${lastText(ruhigste)})`);
  pruefe('L1 Ziehen quer durchs Board mit 60 Bildern je Sekunde (Median ≤ 20 ms)', m <= bildGrenze(20, ruhigste) || m <= o + 4.5, { mit: m, ohne: o });
  pruefe('L2 vorher und nachher läuft kein Pfeil unter einer Karte', mit[0].v.length === 0 && mit[0].nach.length === 0, { vorher: mit[0].v, nachher: mit[0].nach });
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3));
await browser.close(); app.close();
console.log(`\nM613: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
