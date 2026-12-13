/**
 * M567 — Karten in Rahmen weichen beim Ziehen wieder aus (ohne die Ordnung der Rahmen zu stören).
 *
 * Gewünscht: „Die coole Ausweich-Funktion der Cards und Module gibt es nicht mehr. Kann man das nicht doch irgendwie
 * sauber (optimal?) wieder einführen?" — seit M481 wich Rahmen-Inhalt gar nicht aus; wer sein Board mit Rahmen
 * gliedert, sah kein Ausweichen mehr.
 *
 *   A  Rahmen-Inhalt weicht aus (Maus), bleibt ganz im Rahmen, nur Anzeige; abgelegt steht es im Stand; EIN Strg+Z.
 *   B  Am Rahmenrand: erst bis an den Rand, dann die andere Richtung (auf freien Platz) — ohne Flattern (G: an der
 *      Rahmengrenze und an der Diagonale, wo beide Achsen gleich weit sind).
 *   C  Ist kein Platz, bleibt die Karte liegen.
 *   D  Eine freie Karte weicht nicht in einen Rahmen hinein.
 *   E  Verschachtelte Rahmen: Wer nur im äußeren liegt, rutscht nicht in den inneren; Inhalt des inneren bleibt drin.
 *   K  Nach dem Ablegen stimmt die Mitgliedschaft im Stand: Rahmen ziehen → dieselben Karten wandern mit.
 *   W  Kette im Rahmen (drei Stufen); am Rand schiebt sie nicht über die Rahmengrenze.
 *   S  Stillhalten = Stapeln und Alt = frei gehen im Rahmen weiter.   F  Finger.   R  Weniger Bewegung.
 *   L  Takt mit 200 Karten in acht Rahmen; nach einem wilden Zug hat keine Karte ihren Rahmen gewechselt.
 *   T  Texte.
 */
// Läuft aus dem Repository: `node pruefungen/m567-ausweichen-im-rahmen.mjs`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { cpuAnteil, ruhigeMaschine, bildGrenze, lastText } from '../werkzeug/maschinen-last.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const PORT = 5567 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const W = 200; const H = 120;
const nz = (id, x, y, farbe = 'yellow') => ({ id, type: 'note', width: W, height: H, autoFit: false, position: { x, y }, data: { color: farbe, blocks: [{ id: id + 't', type: 'paragraph', content: id }] } });
const fr = (id, x, y, w, h) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { name: id } });
const board = (nodes) => ({
  boards: [{ id: 'b1', name: 'Rahmen', comments: [], edges: [], drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});
/**
 * Szene 1: R1 mit a (unten links, wird gezogen), b (Mitte, viel Platz) und c (40 Punkte vor dem rechten Rand);
 * R2 gerade groß genug für g (kein Platz); s frei darunter; R3 mit der freien Karte f links davor (ragt 20 Punkte
 * über den Rand, Mitte außerhalb) und t, die sie schiebt.
 */
const SZENE1 = () => board([
  fr('R1', 0, 0, 900, 560), nz('b', 280, 60, 'sky'), nz('c', 660, 60, 'green'), nz('a', 40, 380),
  fr('R2', 1000, 0, 260, 200), nz('g', 1030, 40, 'pink'), nz('s', 1040, 420),
  fr('R3', 0, 760, 500, 300), nz('f', -180, 820, 'sky'), nz('t', -520, 835),
]);
/** Szene 2: RA mit dem kleineren RI darin; h nur in RA (ragt 30 Punkte in RI), i in RI (40 vor dessen Rand rechts/unten) */
const SZENE2 = () => board([
  fr('RA', 0, 0, 1000, 600), fr('RI', 560, 80, 400, 320),
  nz('h', 390, 100, 'sky'), nz('i', 720, 240, 'green'), nz('a', 40, 420), nz('u', 1100, 200, 'pink'),
]);
/** Szene 3: zwei Reihen im Rahmen — RK mit Platz für die ganze Kette, RT mit 20 Punkten vor dem Rand */
const SZENE3 = () => board([
  fr('RK', 0, 0, 1100, 260), nz('k1', 300, 70, 'sky'), nz('k2', 520, 70, 'sky'), nz('k3', 740, 70, 'sky'), nz('a', 40, 330),
  fr('RT', 0, 600, 960, 260), nz('k4', 300, 670, 'green'), nz('k5', 520, 670, 'green'), nz('k6', 740, 670, 'green'), nz('v', 40, 930),
]);
/** 200 Karten in acht Rahmen (je 5 × 5, Abstand 30 — wie nach „Anordnen") */
const VIELE = () => {
  const nodes = [];
  for (let r = 0; r < 8; r += 1) {
    const rx = (r % 4) * 1260; const ry = Math.floor(r / 4) * 900;
    nodes.push(fr(`F${r}`, rx, ry, 5 * 230 - 30 + 60, 5 * 150 - 30 + 76));
    for (let i = 0; i < 25; i += 1) nodes.push(nz(`k${r * 25 + i}`, rx + 30 + (i % 5) * 230, ry + 46 + Math.floor(i / 5) * 150, i % 3 ? 'yellow' : 'sky'));
  }
  return board(nodes);
};

async function seite(st, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', ...opt });
  await ctx.addInitScript(({ st }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false }));
    localStorage.setItem('pixinotes-stapel-gelernt', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await P.waitForTimeout(1800);
  return { ctx, P };
}
/** Lage der Fläche: Bildschirm = l + x·z */
const flaeche = (P) => P.evaluate(() => {
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport').style.transform);
  const r = document.querySelector('.react-flow').getBoundingClientRect();
  return { l: r.left + Number(m[1]), o: r.top + Number(m[2]), z: Number(m[3]) };
});
/** Kästen der Karten, wie sie zu SEHEN sind, in Flächen-Punkten */
const kaesten = (P, ids) => P.evaluate((ids) => {
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport').style.transform);
  const f = document.querySelector('.react-flow').getBoundingClientRect(); const z = Number(m[3]);
  return Object.fromEntries(ids.map((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return [id, { x: (r.left - f.left - Number(m[1])) / z, y: (r.top - f.top - Number(m[2])) / z, w: r.width / z, h: r.height / z }]; }));
}, ids);
const knoten = (P) => P.evaluate(() => Object.fromEntries(JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, w: n.width, h: n.height }])));
/** Auf den gespeicherten Stand warten, bis `bed` gilt (der Speicher schreibt verzögert) */
const standBis = async (P, bed, ms = 8000) => {
  const bis = Date.now() + ms; let s = await knoten(P);
  while (!bed(s) && Date.now() < bis) { await P.waitForTimeout(150); s = await knoten(P); }
  return s;
};
/** … bzw. bis er eine Weile gleich bleibt */
const standRuhig = async (P) => {
  let alt = ''; let gleich = 0; let s = null;
  for (let i = 0; i < 60 && gleich < 5; i += 1) { await P.waitForTimeout(200); s = await knoten(P); const t = JSON.stringify(s); gleich = t === alt ? gleich + 1 : 0; alt = t; }
  return s;
};
const leer = (P) => P.mouse.click(1425, 885).then(() => P.waitForTimeout(200));
const drin = (k, r, luft = 0.6) => k.x >= r.x - luft && k.y >= r.y - luft && k.x + k.w <= r.x + r.w + luft && k.y + k.h <= r.y + r.h + luft;
const mitteIn = (k, r) => { const cx = k.x + (k.w ?? W) / 2; const cy = k.y + (k.h ?? H) / 2; return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h; };
const deckt = (a, b) => Math.min(a.x + (a.w ?? W), b.x + (b.w ?? W)) - Math.max(a.x, b.x) > 0.6 && Math.min(a.y + (a.h ?? H), b.y + (b.h ?? H)) - Math.max(a.y, b.y) > 0.6;
const nah = (a, b, t) => Math.abs(a.x - b.x) <= t && Math.abs(a.y - b.y) <= t;

/** Karte greifen (anlaufen: React Flow verschluckt den ersten Schritt über der Schwelle) */
async function greifen(P, id) {
  await leer(P);
  const fl = await flaeche(P);
  const st = (await kaesten(P, [id]))[id];
  const g = await P.evaluate((id) => { const e = document.querySelector(`.react-flow__node[data-id="${id}"]`); const k = e.querySelector('.card-grip') ?? e; const r = k.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; }, id);
  await P.mouse.move(g[0], g[1]); await P.mouse.down();
  await P.mouse.move(g[0] + 4, g[1] + 3, { steps: 2 }); await P.mouse.move(g[0], g[1], { steps: 2 });
  /** Maus so, dass die Karte mit ihrer linken oberen Ecke bei (x, y) der Fläche steht */
  const ort = (x, y) => [g[0] + (x - st.x) * fl.z, g[1] + (y - st.y) * fl.z];
  return { ort, z: fl.z, zu: async (x, y, steps = 12) => { const o = ort(x, y); await P.mouse.move(o[0], o[1], { steps }); return o; } };
}
/**
 * Mitten im Zug messen: Die Seite wartet selbst, bis die Karten `ids` einige Bilder stillstehen, und liefert ihre
 * Kästen. Derweil bleibt die Maus in Bewegung (alle 100 ms 12 Punkte entlang `achse` hin und her) — Stillhalten wäre
 * seit M504 ein Stapeln, und unter Last dauert jede Abfrage von außen womöglich länger als das Verweilen.
 */
async function imZug(P, ids, o, achse = 'y') {
  let fertig = false;
  const mess = P.evaluate(async (ids) => {
    const lage = () => {
      const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport').style.transform);
      const f = document.querySelector('.react-flow').getBoundingClientRect(); const z = Number(m[3]);
      return ids.map((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: (r.left - f.left - Number(m[1])) / z, y: (r.top - f.top - Number(m[2])) / z, w: r.width / z, h: r.height / z }; });
    };
    const t0 = performance.now(); let alt = lage(); let ruhe = 0;
    for (;;) {
      await new Promise((r) => requestAnimationFrame(r));
      const neu = lage();
      ruhe = neu.every((k, i) => Math.abs(k.x - alt[i].x) < 0.25 && Math.abs(k.y - alt[i].y) < 0.25) ? ruhe + 1 : 0;
      alt = neu;
      const t = performance.now() - t0;
      if ((ruhe >= 12 && t > 500) || t > 6000) return Object.fromEntries(ids.map((id, i) => [id, neu[i]]));
    }
  }, ids).then((r) => { fertig = true; return r; });
  let i = 0;
  while (!fertig) { i += 1; const d = i % 2 ? 12 : 0; await P.mouse.move(o[0] + (achse === 'x' ? d : 0), o[1] + (achse === 'y' ? d : 0)); await P.waitForTimeout(100); }
  await P.mouse.move(o[0], o[1]);
  return mess;
}
/** Jede Änderung des Ausweich-Ziels einer Karte mitschreiben (die Seite misst selbst) … */
const zieleMitschreiben = (P, id) => P.evaluate((id) => {
  const e = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  window.__ziele = [];
  const lesen = () => { const t = (e.style.translate || '0px 0px').split(' ').map(parseFloat); const z = [t[0] || 0, t[1] || 0]; const l = window.__ziele[window.__ziele.length - 1]; if (!l || Math.abs(l[0] - z[0]) > 0.2 || Math.abs(l[1] - z[1]) > 0.2) window.__ziele.push(z); };
  lesen();
  window.__zielBeob = new MutationObserver(lesen); window.__zielBeob.observe(e, { attributes: true, attributeFilter: ['style'] });
}, id);
const zieleLesen = (P) => P.evaluate(() => { window.__zielBeob.disconnect(); return window.__ziele; });
/** … und daraus die Folge der Richtungen: x = zur Seite, y = hoch/runter, 0 = an ihrem Platz */
const folgeVon = (ziele) => ziele.map((z) => (Math.abs(z[0]) < 0.3 && Math.abs(z[1]) < 0.3 ? '0' : Math.abs(z[0]) >= Math.abs(z[1]) ? 'x' : 'y')).filter((a, i, l) => i === 0 || a !== l[i - 1]).join('');
/** Loslassen und warten, bis alles gelandet ist */
const los = async (P) => { await P.mouse.up(); await P.waitForTimeout(1100); };
/** Rahmen an seinem Titel um (dx, dy) Bildschirm-Punkte ziehen */
async function rahmenZiehen(P, id, dx, dy) {
  await leer(P);
  const k = await P.evaluate((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"] .frame-head`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id);
  await P.mouse.move(k[0], k[1]); await P.mouse.down();
  await P.mouse.move(k[0] + 4, k[1] + 3, { steps: 2 });
  await P.mouse.move(k[0] + dx, k[1] + dy, { steps: 10 }); await P.waitForTimeout(150);
  await P.mouse.up(); await P.waitForTimeout(500);
}
/** Wer ist nach dem Rahmen-Zug um denselben Weg gewandert wie der Rahmen? */
const mitgewandert = (vor, nach, rahmenId) => {
  const dx = nach[rahmenId].x - vor[rahmenId].x; const dy = nach[rahmenId].y - vor[rahmenId].y;
  const mit = []; const fest = [];
  for (const id of Object.keys(vor)) {
    if (id === rahmenId) continue;
    const ex = nach[id].x - vor[id].x; const ey = nach[id].y - vor[id].y;
    if (Math.abs(ex - dx) < 0.6 && Math.abs(ey - dy) < 0.6) mit.push(id);
    else if (Math.abs(ex) < 0.6 && Math.abs(ey) < 0.6) fest.push(id);
  }
  return { dx, dy, mit: mit.sort(), fest: fest.sort() };
};

/* ═══════════════════════ Szene 1: ein Rahmen, Rand, kein Platz, freie Karte ═══════════════════════ */
{
  const { ctx, P } = await seite(SZENE1());
  const s0 = await knoten(P);
  const R1 = s0.R1; const R2 = s0.R2; const R3 = s0.R3;
  console.log(`  (Zoom ${(await flaeche(P)).z})`);
  const k0 = await kaesten(P, ['a', 'b', 'c', 'g', 'f']);

  console.log('\n════ A: Rahmen-Inhalt weicht aus ════');
  // a über die linke Hälfte von b: 40 Punkte Überdeckung in x, 80 in y → b weicht nach rechts (40 + 12 Abstand)
  let h = await greifen(P, 'a');
  let o = await h.zu(120, 100);
  let m = await imZug(P, ['b', 'c'], o, 'y');
  pruefe('A1 die Nachbarin im Rahmen gleitet beiseite (rund 52 Punkte nach rechts)', Math.abs(m.b.x - k0.b.x - 52) < 16 && Math.abs(m.b.y - k0.b.y) < 1.5, { vorher: k0.b, jetzt: m.b });
  pruefe('A2 … und bleibt dabei ganz im Rahmen', drin(m.b, R1), m.b);
  pruefe('A3 … nur als Anzeige: im Stand liegt sie noch an ihrem Platz', nah(await knoten(P).then((s) => s.b), s0.b, 0.01));
  await P.mouse.move(o[0], o[1] + 6); await P.mouse.move(o[0], o[1]);
  await los(P);
  let s1 = await standBis(P, (s) => Math.abs(s.b.x - s0.b.x) > 20);
  pruefe('A4 abgelegt: die Nachbarin steht im Stand dort, wohin sie auswich — ohne Überdeckung, im Rahmen', Math.abs(s1.b.x - s0.b.x - 52) < 16 && s1.b.y === s0.b.y && !deckt(s1.a, s1.b) && drin({ ...s1.b, w: W, h: H }, R1), { a: s1.a, b: s1.b });
  const kA = await kaesten(P, ['b']);
  pruefe('A5 Anzeige und Stand stimmen überein (kein Rest-Versatz)', nah(kA.b, s1.b, 1.5), { anzeige: kA.b, stand: s1.b });
  await leer(P);
  await P.keyboard.press('Control+z');
  s1 = await standBis(P, (s) => nah(s.b, s0.b, 0.01) && nah(s.a, s0.a, 0.01));
  pruefe('A6 EIN Strg+Z nimmt Zug und Ausweichen zurück', nah(s1.b, s0.b, 0.01) && nah(s1.a, s0.a, 0.01), { a: s1.a, b: s1.b });

  console.log('\n════ G: an der Diagonale kein Hin und Her ════');
  // a von unten links an b: Wo die Überdeckung in x und y gleich ist, sind beide Wege gleich weit (nach rechts und
  // nach oben). Genau dort zittern (± 3 Punkte, 16 Mal) — ohne Hysterese spränge b bei jedem Schritt um.
  h = await greifen(P, 'a');
  await P.keyboard.down('Control');
  o = await h.zu(115, 151);
  m = await imZug(P, ['b'], o, 'x');
  // wo die Karte wirklich steht (der Anlauf beim Greifen kostet ein paar Punkte): Mitte des gehobenen Kastens
  const aIst = (await kaesten(P, ['a'])).a;
  const vx = aIst.x + aIst.w / 2 - 100 - 115; const vy = aIst.y + aIst.h / 2 - 60 - 151;
  const yDiag = 260 - (115 + vx) - vy;      // dort gilt: a.x + 200 − 280 = 180 − a.y
  await zieleMitschreiben(P, 'b');
  for (let i = 0; i < 16; i += 1) { const p = h.ort(115, yDiag + (i % 2 ? -3 : 3)); await P.mouse.move(p[0], p[1], { steps: 2 }); await P.waitForTimeout(60); }
  const diag = await zieleLesen(P);
  await P.keyboard.up('Control');
  pruefe('G3 an der Diagonale bleibt die Richtung (16 Mal über die Grenze gezittert, kein Wechsel)', folgeVon(diag).length === 1 && diag.length >= 4, { folge: folgeVon(diag), ziele: diag.length });
  await los(P);
  await leer(P);
  await P.keyboard.press('Control+z');
  s1 = await standBis(P, (s) => nah(s.b, s0.b, 0.01) && nah(s.a, s0.a, 0.01));
  pruefe('G4 … und der Stand ist nach Strg+Z wieder der alte', nah(s1.b, s0.b, 0.01) && nah(s1.a, s0.a, 0.01), { a: s1.a, b: s1.b });

  console.log('\n════ B/G: am Rahmenrand die andere Richtung, ohne Flattern ════');
  // c liegt 40 Punkte vor dem rechten Rand. a kommt von links: erst weicht c bis an den Rand, dann nach unten.
  h = await greifen(P, 'a');
  o = await h.zu(455, 100);           // 7 Punkte Abstand → c ist 5 Punkte nach rechts gewichen (Platz bis 40)
  m = await imZug(P, ['c'], o, 'y');
  pruefe('B1 solange Platz ist, weicht die Karte am Rand zum Rand hin', m.c.x - k0.c.x > 2 && m.c.x - k0.c.x < 30 && Math.abs(m.c.y - k0.c.y) < 1.5 && drin(m.c, R1), m.c);
  // Über die Grenze (a.x = 488: c bräuchte mehr als die 40 Punkte) hin und her — 14 Mal, je 30 Punkte.
  // Strg hält die Fanglinien heraus (M344), sonst rückten sie die Karte um ein paar Punkte.
  await P.keyboard.down('Control');
  await zieleMitschreiben(P, 'c');
  for (let i = 0; i < 14; i += 1) { const p = h.ort(i % 2 ? 473 : 503, 100 + (i % 3)); await P.mouse.move(p[0], p[1], { steps: 3 }); await P.waitForTimeout(60); }
  const ziele = await zieleLesen(P);
  await P.keyboard.up('Control');
  pruefe('G1 an der Rahmengrenze wechselt die Richtung genau einmal (rechts → unten), kein Hin und Her', folgeVon(ziele) === 'xy', { folge: folgeVon(ziele), ziele: ziele.length });
  const maxRechts = Math.max(...ziele.map((z) => z[0]));
  pruefe('G2 nach rechts ging es nie weiter als bis an den Rand (40 Punkte)', maxRechts <= 40.5 && maxRechts > 20, maxRechts);
  o = await h.zu(510, 100);
  m = await imZug(P, ['c', 'b'], o, 'x');
  // unten = a.y + 120 + 12 − c.y = 172
  pruefe('B2 reicht der Platz am Rand nicht, weicht die Karte nach unten (rund 172 Punkte) statt über den Rand', Math.abs(m.c.x - k0.c.x) < 1.5 && Math.abs(m.c.y - k0.c.y - 172) < 16, { vorher: k0.c, jetzt: m.c });
  pruefe('B3 … und liegt ganz im Rahmen', drin(m.c, R1), m.c);
  await los(P);
  s1 = await standBis(P, (s) => Math.abs(s.c.y - s0.c.y) > 50);
  pruefe('B4 abgelegt: keine Überdeckung, alles im Rahmen', !deckt(s1.a, s1.c) && !deckt(s1.c, s1.b) && drin({ ...s1.c, w: W, h: H }, R1) && Math.abs(s1.c.y - s0.c.y - 172) < 16, { a: s1.a, c: s1.c });

  console.log('\n════ C: kein Platz – die Karte bleibt liegen ════');
  // R2 lässt g 30 Punkte Luft links/rechts und 40 oben/unten; s kommt von unten und deckt g fast ganz
  h = await greifen(P, 's');
  o = await h.zu(1050, 70, 20);
  m = await imZug(P, ['g'], o, 'x');
  pruefe('C1 ohne Platz im Rahmen weicht die Karte nicht aus (sie liegt an ihrem Platz)', nah(m.g, k0.g, 1), { vorher: k0.g, jetzt: m.g });
  await los(P);
  let s2 = await standBis(P, (s) => Math.abs(s.s.y - s0.s.y) > 100);
  pruefe('C2 abgelegt: unverändert im Stand, die gezogene Karte liegt darauf', nah(s2.g, s0.g, 0.01) && deckt(s2.s, s2.g) && drin({ ...s2.g, w: W, h: H }, R2), { g: s2.g, s: s2.s });

  console.log('\n════ D: freie Karte weicht nicht in den Rahmen ════');
  // f liegt links vor R3 (Mitte 80 Punkte außerhalb). t schiebt von links: 82 Punkte nach rechts brächten die Mitte hinein
  h = await greifen(P, 't');
  o = await h.zu(-310, 835);
  m = await imZug(P, ['f'], o, 'x');
  pruefe('D1 die freie Karte weicht aus', Math.hypot(m.f.x - k0.f.x, m.f.y - k0.f.y) > 60, { vorher: k0.f, jetzt: m.f });
  pruefe('D2 … aber nicht in den Rahmen hinein (ihre Mitte bleibt außerhalb)', !mitteIn(m.f, R3), m.f);
  await los(P);
  s2 = await standBis(P, (s) => Math.abs(s.f.y - s0.f.y) + Math.abs(s.f.x - s0.f.x) > 30);
  pruefe('D3 abgelegt: Mitte außerhalb, keine Überdeckung mit der gezogenen Karte', !mitteIn(s2.f, R3) && !deckt(s2.f, s2.t), { f: s2.f, t: s2.t });

  console.log('\n════ K: Mitgliedschaft im gespeicherten Stand ════');
  let vor = await standRuhig(P);
  await rahmenZiehen(P, 'R3', 70, 45);
  let nach = await standBis(P, (s) => Math.abs(s.R3.x - vor.R3.x) > 10);
  let mw = mitgewandert(vor, nach, 'R3');
  pruefe('K1 Rahmen R3 gezogen: die freie Karte davor bleibt liegen (sie gehört nicht dazu)', mw.fest.includes('f') && mw.fest.includes('t') && mw.mit.length === 0, mw);
  vor = await standRuhig(P);
  await rahmenZiehen(P, 'R1', 55, -30);
  nach = await standBis(P, (s) => Math.abs(s.R1.x - vor.R1.x) > 10);
  mw = mitgewandert(vor, nach, 'R1');
  pruefe('K2 Rahmen R1 gezogen: a, b und c (ausgewichen) wandern mit, sonst niemand', mw.mit.join() === 'a,b,c', mw);
  vor = await standRuhig(P);
  await rahmenZiehen(P, 'R2', 40, 50);
  nach = await standBis(P, (s) => Math.abs(s.R2.x - vor.R2.x) > 10);
  mw = mitgewandert(vor, nach, 'R2');
  pruefe('K3 Rahmen R2 gezogen: g wandert mit (und s, das hineingelegt wurde)', mw.mit.join() === 'g,s', mw);
  await ctx.close();
}

/* ═══════════════════════ Szene 2: verschachtelte Rahmen ═══════════════════════ */
console.log('\n════ E: verschachtelte Rahmen ════');
{
  const { ctx, P } = await seite(SZENE2());
  const s0 = await knoten(P);
  const RA = s0.RA; const RI = s0.RI;
  const k0 = await kaesten(P, ['h', 'i']);
  // h liegt nur im äußeren Rahmen; 82 Punkte nach rechts brächten seine Mitte in den inneren
  let h = await greifen(P, 'a');
  let o = await h.zu(260, 110);
  let m = await imZug(P, ['h'], o, 'x');
  pruefe('E1 die Karte im äußeren Rahmen weicht aus', Math.hypot(m.h.x - k0.h.x, m.h.y - k0.h.y) > 60, { vorher: k0.h, jetzt: m.h });
  pruefe('E2 … rutscht dabei nicht in den inneren Rahmen und bleibt ganz im äußeren', !mitteIn(m.h, RI) && mitteIn(m.h, RA) && drin(m.h, RA), m.h);
  await los(P);
  let s1 = await standBis(P, (s) => Math.abs(s.h.y - s0.h.y) + Math.abs(s.h.x - s0.h.x) > 30);
  pruefe('E3 abgelegt: h gehört weiter nur zum äußeren Rahmen, keine Überdeckung', !mitteIn(s1.h, RI) && mitteIn(s1.h, RA) && !deckt(s1.h, s1.a), { h: s1.h, a: s1.a });
  // i liegt im inneren Rahmen, 40 Punkte vor dessen rechtem und unterem Rand; u kommt von rechts oben
  h = await greifen(P, 'u');
  o = await h.zu(822, 190);
  m = await imZug(P, ['i'], o, 'y');
  pruefe('E4 die Karte im inneren Rahmen weicht aus', Math.hypot(m.i.x - k0.i.x, m.i.y - k0.i.y) > 60, { vorher: k0.i, jetzt: m.i });
  pruefe('E5 … und bleibt ganz im inneren Rahmen', drin(m.i, RI), m.i);
  await los(P);
  s1 = await standBis(P, (s) => Math.abs(s.i.y - s0.i.y) + Math.abs(s.i.x - s0.i.x) > 30);
  pruefe('E6 abgelegt: i liegt ganz im inneren Rahmen, ohne Überdeckung mit u und h', drin({ ...s1.i, w: W, h: H }, RI) && !deckt(s1.i, s1.u) && !deckt(s1.i, s1.h), { i: s1.i, u: s1.u, h: s1.h });
  let vor = await standRuhig(P);
  await rahmenZiehen(P, 'RI', 30, 40);
  let nach = await standBis(P, (s) => Math.abs(s.RI.x - vor.RI.x) > 5);
  let mw = mitgewandert(vor, nach, 'RI');
  pruefe('E7 innerer Rahmen gezogen: i (und u, das hineingelegt wurde) wandern mit, h und a nicht', mw.mit.join() === 'i,u' && mw.fest.includes('h') && mw.fest.includes('a'), mw);
  vor = await standRuhig(P);
  await rahmenZiehen(P, 'RA', -45, 35);
  nach = await standBis(P, (s) => Math.abs(s.RA.x - vor.RA.x) > 5);
  mw = mitgewandert(vor, nach, 'RA');
  pruefe('E8 äußerer Rahmen gezogen: alles darin wandert mit (auch der innere Rahmen)', mw.mit.join() === 'RI,a,h,i,u', mw);
  await ctx.close();
}

/* ═══════════════════════ Szene 3: Kette ═══════════════════════ */
console.log('\n════ W: Kette im Rahmen ════');
{
  const { ctx, P } = await seite(SZENE3());
  const s0 = await knoten(P);
  const RK = s0.RK; const RT = s0.RT;
  const k0 = await kaesten(P, ['k1', 'k2', 'k3', 'k4', 'k5', 'k6']);
  let h = await greifen(P, 'a');
  let o = await h.zu(160, 110);
  let m = await imZug(P, ['k1', 'k2', 'k3'], o, 'y');
  const d = (id) => m[id].x - k0[id].x;
  pruefe('W1 die Kette läuft im Rahmen drei Stufen weit, mit jeder Stufe weniger', d('k1') > 55 && d('k2') > 40 && d('k3') > 25 && d('k1') > d('k2') && d('k2') > d('k3'), { k1: d('k1'), k2: d('k2'), k3: d('k3') });
  pruefe('W2 … alle bleiben ganz im Rahmen und decken sich nicht', drin(m.k1, RK) && drin(m.k2, RK) && drin(m.k3, RK) && !deckt(m.k1, m.k2) && !deckt(m.k2, m.k3), m);
  await los(P);
  let s1 = await standBis(P, (s) => Math.abs(s.k3.x - s0.k3.x) > 10);
  pruefe('W3 abgelegt: die ganze Kette steht im Stand, im Rahmen', ['k1', 'k2', 'k3'].every((id) => s1[id].x > s0[id].x + 20 && drin({ ...s1[id], w: W, h: H }, RK)), { k1: s1.k1, k2: s1.k2, k3: s1.k3 });
  await leer(P);
  await P.keyboard.press('Control+z');
  s1 = await standBis(P, (s) => ['a', 'k1', 'k2', 'k3'].every((id) => nah(s[id], s0[id], 0.01)));
  pruefe('W4 EIN Strg+Z nimmt Zug und Kette zurück', ['a', 'k1', 'k2', 'k3'].every((id) => nah(s1[id], s0[id], 0.01)), s1);
  // RT: k6 hat nur 20 Punkte bis zum Rand — die dritte Stufe bräuchte 45
  h = await greifen(P, 'v');
  o = await h.zu(160, 710);
  m = await imZug(P, ['k4', 'k5', 'k6'], o, 'y');
  pruefe('W5 am Rand: die ersten Stufen weichen aus …', m.k4.x - k0.k4.x > 55 && m.k5.x - k0.k5.x > 40, m);
  pruefe('W6 … die letzte wird nicht über den Rahmenrand geschoben (sie bleibt liegen)', drin(m.k6, RT) && nah(m.k6, k0.k6, 1), { vorher: k0.k6, jetzt: m.k6 });
  await los(P);
  s1 = await standBis(P, (s) => Math.abs(s.k4.x - s0.k4.x) > 10);
  pruefe('W7 abgelegt: alle drei liegen im Rahmen', ['k4', 'k5', 'k6'].every((id) => drin({ ...s1[id], w: W, h: H }, RT)), { k4: s1.k4, k5: s1.k5, k6: s1.k6 });
  const vor = await standRuhig(P);
  await rahmenZiehen(P, 'RT', 50, 40);
  const nach = await standBis(P, (s) => Math.abs(s.RT.x - vor.RT.x) > 5);
  const mw = mitgewandert(vor, nach, 'RT');
  pruefe('W8 Rahmen gezogen: k4, k5, k6 wandern mit (v, hineingelegt, ebenso)', mw.mit.join() === 'k4,k5,k6,v', mw);
  await ctx.close();
}

/* ═══════════════════════ Stapeln und Alt im Rahmen ═══════════════════════ */
console.log('\n════ S: Stillhalten = Stapeln, Alt = frei ════');
{
  const { ctx, P } = await seite(SZENE1());
  const s0 = await knoten(P);
  const k0 = await kaesten(P, ['b', 'c']);
  let h = await greifen(P, 'a');
  let o = await h.zu(150, 100);
  // der Zeiger muss über b stehen (Stapel-Ziel = Karte unter dem Zeiger): a so, dass sein Griff über b liegt
  o = await h.zu(250, 110);
  await P.waitForFunction(() => document.querySelector('.react-flow__node[data-id="b"]').hasAttribute('data-stapel-ziel'), null, { timeout: 8000 }).catch(() => {});
  await P.waitForTimeout(700);
  let m = await kaesten(P, ['b']);
  pruefe('S1 stillgehalten: die Nachbarin im Rahmen gleitet zurück an ihren Platz (Stapel-Ziel)', nah(m.b, k0.b, 1), { vorher: k0.b, jetzt: m.b });
  await los(P);
  let s1 = await standBis(P, (s) => Math.abs(s.a.x - (s0.b.x + 26)) < 1);
  pruefe('S2 abgelegt: a liegt im Stapel-Versatz auf b (26/46), b unverändert', nah(s1.a, { x: s0.b.x + 26, y: s0.b.y + 46 }, 0.6) && nah(s1.b, s0.b, 0.01), { a: s1.a, b: s1.b });
  // Alt: c über b ziehen, niemand weicht aus
  h = await greifen(P, 'c');
  await P.keyboard.down('Alt');
  o = await h.zu(430, 96);
  m = await imZug(P, ['b', 'a'], o, 'y');
  pruefe('S3 mit Alt weicht im Rahmen niemand aus', nah(m.b, k0.b, 1), { vorher: k0.b, jetzt: m.b });
  await P.mouse.up(); await P.keyboard.up('Alt'); await P.waitForTimeout(1000);
  s1 = await standBis(P, (s) => Math.abs(s.c.x - 430) < 12);
  pruefe('S4 abgelegt: c liegt frei über b, b unverändert', nah(s1.c, { x: 430, y: 96 }, 12) && nah(s1.b, s0.b, 0.01) && deckt(s1.c, s1.b), { c: s1.c, b: s1.b });
  await ctx.close();
}

/* ═══════════════════════ Finger ═══════════════════════ */
console.log('\n════ F: Finger ════');
{
  const { ctx, P } = await seite(SZENE1(), { hasTouch: true, isMobile: false });
  const cdp = await ctx.newCDPSession(P);
  const s0 = await knoten(P);
  const fl = await flaeche(P);
  const k0 = await kaesten(P, ['a', 'b']);
  const g = await P.evaluate(() => { const e = document.querySelector('.react-flow__node[data-id="a"]'); const k = e.querySelector('.card-grip') ?? e; const r = k.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; });
  const dx = (120 - k0.a.x) * fl.z; const dy = (80 - k0.a.y) * fl.z;   // 100 Punkte Überdeckung in y: klar „zur Seite"
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g[0], y: g[1], id: 1 }] });
  await P.waitForTimeout(80);
  for (let i = 1; i <= 14; i += 1) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g[0] + (dx * i) / 14, y: g[1] + (dy * i) / 14, id: 1 }] }); await P.waitForTimeout(20); }
  // in Bewegung bleiben (Stillhalten wäre Stapeln), bis b ausgewichen ist
  let b1 = null;
  for (let i = 0; i < 40; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g[0] + dx, y: g[1] + dy + (i % 2 ? 14 : 0), id: 1 }] });
    await P.waitForTimeout(90);
    b1 = (await kaesten(P, ['b'])).b;
    if (i > 7 && b1.x - k0.b.x > 40) break;
  }
  pruefe('F1 mit dem Finger gezogen weicht die Nachbarin im Rahmen aus und bleibt darin', b1.x - k0.b.x > 30 && drin(b1, s0.R1), { vorher: k0.b, jetzt: b1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g[0] + dx, y: g[1] + dy, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await P.waitForTimeout(900);
  const s1 = await standBis(P, (s) => Math.abs(s.b.x - s0.b.x) > 20);
  pruefe('F2 abgelegt: ausgewichen im Stand, ohne Überdeckung, im Rahmen', s1.b.x - s0.b.x > 30 && !deckt(s1.a, s1.b) && drin({ ...s1.b, w: W, h: H }, s0.R1), { a: s1.a, b: s1.b });
  await ctx.close();
}

/* ═══════════════════════ Weniger Bewegung ═══════════════════════ */
console.log('\n════ R: weniger Bewegung ════');
{
  const { ctx, P } = await seite(SZENE1(), { reducedMotion: 'reduce' });
  const s0 = await knoten(P);
  const k0 = await kaesten(P, ['b']);
  const h = await greifen(P, 'a');
  const o = await h.zu(120, 100);
  const m = await imZug(P, ['b'], o, 'y');
  pruefe('R1 auch bei „weniger Bewegung" macht die Nachbarin im Rahmen Platz (im Rahmen)', m.b.x - k0.b.x > 30 && drin(m.b, s0.R1), m.b);
  await los(P);
  await ctx.close();
}

/* ═══════════════════════ Leistung ═══════════════════════ */
console.log('\n════ L: 200 Karten in acht Rahmen ════');
{
  /** Rahmen (Kennungen), in denen die Mitte jeder Karte liegt — aus dem gespeicherten Stand */
  const zugehoerig = (s) => {
    const rahmen = Object.entries(s).filter(([id]) => id.startsWith('F'));
    return Object.fromEntries(Object.entries(s).filter(([id]) => id.startsWith('k')).map(([id, k]) => [id, rahmen.filter(([, r]) => mitteIn(k, r)).map(([rid]) => rid).join()]));
  };
  const zug = async (erster) => {
    const { ctx, P } = await seite(VIELE());
    const s0 = await knoten(P);
    const n = await P.evaluate(() => document.querySelectorAll('.react-flow__node').length);
    const r = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="k31"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const g = r;   // weiter Zoom: die ganze Karte ist der Griff (M343)
    await P.mouse.move(g[0], g[1]); await P.mouse.down();
    await P.mouse.move(g[0] + 3, g[1] + 3, { steps: 2 }); await P.mouse.move(g[0] + 6, g[1] + 6, { steps: 2 });
    if (erster) console.log(`  (Zoom ${(await flaeche(P)).z}, gehoben: ${await P.evaluate(() => document.querySelectorAll('[data-gehoben]').length)})`);
    const takt = P.evaluate(() => new Promise((res) => { const z = []; let l = performance.now(); let k = 0; const f = (t) => { z.push(t - l); l = t; if (++k < 90) requestAnimationFrame(f); else res(z); }; requestAnimationFrame(f); }));
    let meist = 0;
    for (let i = 1; i <= 50; i += 1) {
      await P.mouse.move(g[0] + i * 14, g[1] + Math.sin(i / 4) * 120); await P.waitForTimeout(16);
      if (i % 10 === 0) meist = Math.max(meist, await P.evaluate(() => [...document.querySelectorAll('.react-flow__node:not([data-gehoben])')].filter((e) => e.style.translate && e.style.translate !== 'none').length));
    }
    const zt = (await takt).slice(3).sort((x, y) => x - y);
    await P.mouse.move(g[0] + 50 * 14 + 9, g[1] + Math.sin(50 / 4) * 120 + 7);
    await P.mouse.up(); await P.waitForTimeout(900);
    const s1 = await standRuhig(P);
    const z0 = zugehoerig(s0); const z1 = zugehoerig(s1);
    const gewechselt = Object.keys(z0).filter((id) => id !== 'k31' && z0[id] !== z1[id]);
    const bewegt = Object.keys(z0).filter((id) => id !== 'k31' && !nah(s0[id], s1[id], 0.01));
    const draussen = bewegt.filter((id) => !drin({ ...s1[id], w: W, h: H }, s1[z1[id]] ?? { x: 0, y: 0, w: 0, h: 0 }));
    await ctx.close();
    return { n, meist, bewegt: bewegt.length, gewechselt, draussen, median: zt[Math.floor(zt.length / 2)], p90: zt[Math.floor(zt.length * 0.9)] };
  };
  // Zeit-Messung: auf einen ruhigen Moment warten, bis zu dreimal messen (werkzeug/maschinen-last.mjs, wie m481 I2)
  let m = null; let anteil = 1; let gut = false;
  for (let versuch = 1; versuch <= 3 && !gut; versuch += 1) {
    const vor = await ruhigeMaschine(versuch === 1 ? 8000 : 15000);
    m = await zug(versuch === 1);
    anteil = Math.min(vor, await cpuAnteil());
    gut = m.median <= bildGrenze(18, anteil);
    console.log(`  (Median ${m.median.toFixed(1)} ms, p90 ${m.p90.toFixed(1)} ms · ${lastText(anteil)} · bis zu ${m.meist} zugleich ausgewichen, ${m.bewegt} nach dem Ablegen verschoben)`);
  }
  pruefe(`L1 ${m.n} Knoten (200 Karten in 8 Rahmen), beim Ziehen weichen Karten in den Rahmen aus`, m.n >= 208 && m.meist >= 1, { n: m.n, meist: m.meist });
  pruefe('L2 der Takt hält (Median ≤ 18 ms je Bild, also ~60 fps)', gut, { median: m.median, p90: m.p90, grenze: bildGrenze(18, anteil), anteil });
  pruefe('L3 nach dem wilden Zug hat keine Karte ihren Rahmen gewechselt', m.gewechselt.length === 0, m.gewechselt);
  pruefe('L4 … und was verschoben wurde, liegt ganz in seinem Rahmen', m.draussen.length === 0, m.draussen);
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
console.log('\n════ T: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  pruefe('T1 Hilfe deutsch und englisch nennen M567', /M567/.test(hilfe) && /M567/.test(hilfeEn));
  pruefe('T2 Meilenstein-Datei liegt vor', existsSync(path.join(__repo, 'docs/meilensteine/M567-ausweichen-im-rahmen.md')));
}
await browser.close(); app.close();
console.log(`\nM567: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
