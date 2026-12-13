/**
 * M572 — Platz tauschen in vollen Rahmen: Wo im Rahmen kein Platz zum Ausweichen ist, rücken die Karten auf (wie beim
 * Umsortieren einer Liste bzw. eines Rasters) oder tauschen den Platz; die gezogene Karte rastet beim Ablegen in den frei
 * gewordenen Platz ein.
 *
 *   R  Volle Reihe (Maus): Aufrücken im Zug (nur Anzeige), abgelegt im Stand, keine Überdeckung, alle im Rahmen, EIN Strg+Z.
 *   G  Volles Raster 3 × 3: Umsortieren in Lesereihenfolge.
 *   U  Ungleich breite Karten in einer Reihe: die Reihe wird neu gesetzt, Lücken bleiben.
 *   H  Zurück auf den Heimplatz: alle gleiten zurück, die Karte rastet dort wieder ein.
 *   K  Passt kein Plan (ungleiche Größen, kein Platz), bleibt es beim Ausweichen aus M567.
 *   V  Kein Flattern: genau zwischen zwei Plätzen zitternd wechselt der Plan nicht.
 *   S  Stillhalten = Stapeln geht vor.   A  Alt = frei übereinander.   F  Finger.
 *   M  Mitgliedschaft: Rahmen danach ziehen → dieselben Karten wandern mit; der Rahmen wächst nicht von selbst.
 *   P  Mit Platz im Rahmen bleibt es beim Ausweichen (M567), kein Tausch.
 *   L  Takt mit 200 Karten in acht vollen Rahmen; danach keine Überdeckung, kein Rahmenwechsel.
 *   T  Texte.
 */
// Läuft aus dem Repository: `node pruefungen/m572-platz-tauschen.mjs`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { cpuAnteil, ruhigeMaschine, bildGrenze, lastText } from '../werkzeug/maschinen-last.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5572 + Number(process.env.PN_PORT_VERSATZ || 0);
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
const nz = (id, x, y, farbe = 'yellow', w = W) => ({ id, type: 'note', width: w, height: H, autoFit: false, position: { x, y }, data: { color: farbe, blocks: [{ id: id + 't', type: 'paragraph', content: id }] } });
const fr = (id, x, y, w, h, data = {}) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { name: id, ...data } });
const board = (nodes) => ({
  boards: [{ id: 'b1', name: 'Rahmen', comments: [], edges: [], drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});
/** Eine volle Reihe: fünf Karten im Abstand 30, Innenabstand wie nach „Anordnen" (30, oben 46) */
const REIHE = () => board([fr('RR', 0, 0, 5 * 230 - 30 + 60, H + 76), ...[0, 1, 2, 3, 4].map((i) => nz(`r${i}`, 30 + i * 230, 46, i % 2 ? 'sky' : 'yellow'))]);
/** Ein volles Raster 3 × 3 */
const RASTER = () => board([fr('RG', 0, 0, 3 * 230 - 30 + 60, 3 * 150 - 30 + 76), ...Array.from({ length: 9 }, (_, i) => nz(`g${i}`, 30 + (i % 3) * 230, 46 + Math.floor(i / 3) * 150, i % 2 ? 'sky' : 'yellow'))]);
/** Eine Reihe mit einer breiten Karte in der Mitte */
const UNGLEICH = () => board([fr('RU', 0, 0, 30 + 200 + 30 + 300 + 30 + 200 + 30, H + 76), nz('u0', 30, 46), nz('uw', 260, 46, 'sky', 300), nz('u2', 590, 46, 'green')]);
/** Ein voller Rahmen, in dem nichts passt: eine hohe Karte links, zwei kleine rechts übereinander */
const KLEMME = () => board([fr('RK', 0, 0, 30 + 200 + 30 + 200 + 30, 46 + 270 + 30), { ...nz('kb', 30, 46, 'sky'), height: 270 }, nz('ks1', 260, 46), nz('ks2', 260, 196, 'green')]);
/** Rahmen mit viel Platz: dort weicht die Nachbarin aus (M567), es wird nicht getauscht */
const LUFTIG = () => board([fr('RL', 0, 0, 1000, 560), nz('l0', 40, 60), nz('l1', 400, 60, 'sky')]);
/** 200 Karten in acht vollen Rahmen (je 5 × 5) */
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

const ueberdeckt = (s, ids) => { const l = []; for (let i = 0; i < ids.length; i += 1) for (let j = i + 1; j < ids.length; j += 1) if (deckt(s[ids[i]], s[ids[j]])) l.push(`${ids[i]}/${ids[j]}`); return l; };
const gleich = (a, b, ids, t = 0.6) => ids.every((id) => nah(a[id], b[id], t));
const undo = async (P) => { await leer(P); await P.keyboard.press('Control+z'); };

/* ═══════════════════════ R: volle Reihe ═══════════════════════ */
console.log('════ R: volle Reihe ════');
{
  const { ctx, P } = await seite(REIHE());
  const s0 = await knoten(P);
  const ids = ['r0', 'r1', 'r2', 'r3', 'r4'];
  const h = await greifen(P, 'r0');
  await h.zu(260, 46, 8);
  const o = await h.zu(490, 46, 10);
  const m = await imZug(P, ['r1', 'r2', 'r3', 'r4'], o, 'y');
  const zs = await knoten(P);
  pruefe('R1 im Zug rücken r1 und r2 um einen Platz auf (r1 → 30, r2 → 260), r3 und r4 bleiben', nah(m.r1, { x: 30, y: 46 }, 2) && nah(m.r2, { x: 260, y: 46 }, 2) && nah(m.r3, s0.r3, 1) && nah(m.r4, s0.r4, 1), m);
  pruefe('R2 … nur als Anzeige: im Stand hat sich noch nichts bewegt', gleich(zs, s0, ['r1', 'r2', 'r3', 'r4']), { r1: zs.r1, r2: zs.r2 });
  await los(P);
  const s1 = await standBis(P, (s) => Math.abs(s.r0.x - 490) < 1 && Math.abs(s.r1.x - 30) < 1);
  pruefe('R3 abgelegt: r0 rastet in den frei gewordenen Platz (490, 46), r1/r2 aufgerückt, r3/r4 unverändert', nah(s1.r0, { x: 490, y: 46 }, 0.6) && nah(s1.r1, { x: 30, y: 46 }, 0.6) && nah(s1.r2, { x: 260, y: 46 }, 0.6) && gleich(s1, s0, ['r3', 'r4']), { r0: s1.r0, r1: s1.r1, r2: s1.r2 });
  pruefe('R4 keine Überdeckung, alle ganz im Rahmen', ueberdeckt(s1, ids).length === 0 && ids.every((id) => drin(s1[id], s1.RR)), ueberdeckt(s1, ids));
  const k1 = await kaesten(P, ids);
  pruefe('R5 zu sehen ist der Stand (kein Versatz bleibt hängen)', ids.every((id) => nah(k1[id], s1[id], 1.5)), k1);
  await undo(P);
  const s2 = await standBis(P, (s) => Math.abs(s.r0.x - 30) < 1);
  pruefe('R6 EIN Strg+Z: alles wie vorher', gleich(s2, s0, [...ids, 'RR']), { r0: s2.r0, r1: s2.r1, r2: s2.r2 });
  // M: Mitgliedschaft — erneut tauschen, dann den Rahmen ziehen
  const h2 = await greifen(P, 'r4');
  await h2.zu(720, 46, 8);
  const o2 = await h2.zu(490, 46, 10);
  await imZug(P, ['r2', 'r3'], o2, 'y');
  await los(P);
  const s3 = await standBis(P, (s) => Math.abs(s.r4.x - 490) < 1);
  pruefe('M1 von rechts nach links: r4 landet bei 490, r2/r3 rücken nach rechts', nah(s3.r4, { x: 490, y: 46 }, 0.6) && nah(s3.r2, { x: 720, y: 46 }, 0.6) && nah(s3.r3, { x: 950, y: 46 }, 0.6) && gleich(s3, s0, ['r0', 'r1']), { r2: s3.r2, r3: s3.r3, r4: s3.r4 });
  pruefe('M2 der Rahmen ist nicht gewachsen', nah(s3.RR, s0.RR, 0.01) && s3.RR.w === s0.RR.w && s3.RR.h === s0.RR.h, s3.RR);
  await rahmenZiehen(P, 'RR', 0, 120);
  const s4 = await standRuhig(P);
  const mw = mitgewandert(s3, s4, 'RR');
  pruefe('M3 Rahmen ziehen: alle fünf Karten wandern mit (Mitgliedschaft unverändert)', mw.mit.join() === ids.join(), mw);
  await ctx.close();
}

/* ═══════════════════════ G: volles Raster ═══════════════════════ */
console.log('\n════ G: volles Raster 3 × 3 ════');
{
  const { ctx, P } = await seite(RASTER());
  const s0 = await knoten(P);
  const ids = Array.from({ length: 9 }, (_, i) => `g${i}`);
  const h = await greifen(P, 'g0');
  await h.zu(140, 120, 8);
  const o = await h.zu(260, 196, 10);
  const m = await imZug(P, ['g1', 'g2', 'g3', 'g4', 'g5'], o, 'x');
  pruefe('G1 im Zug: Lesereihenfolge rückt auf (g1 → Platz 0, g2 → 1, g3 → 2, g4 → 3), g5 bleibt', nah(m.g1, s0.g0, 2) && nah(m.g2, s0.g1, 2) && nah(m.g3, s0.g2, 2) && nah(m.g4, s0.g3, 2) && nah(m.g5, s0.g5, 1), m);
  await los(P);
  const s1 = await standBis(P, (s) => Math.abs(s.g0.x - 260) < 1 && Math.abs(s.g0.y - 196) < 1);
  pruefe('G2 abgelegt: g0 auf Platz 4, die anderen aufgerückt, Rest unverändert', nah(s1.g0, s0.g4, 0.6) && nah(s1.g1, s0.g0, 0.6) && nah(s1.g4, s0.g3, 0.6) && gleich(s1, s0, ['g5', 'g6', 'g7', 'g8']), { g0: s1.g0, g1: s1.g1, g4: s1.g4 });
  pruefe('G3 keine Überdeckung, alle im Rahmen, Rahmen gleich groß', ueberdeckt(s1, ids).length === 0 && ids.every((id) => drin(s1[id], s1.RG)) && s1.RG.w === s0.RG.w && s1.RG.h === s0.RG.h, ueberdeckt(s1, ids));
  await undo(P);
  const s2 = await standBis(P, (s) => Math.abs(s.g0.x - 30) < 1 && Math.abs(s.g0.y - 46) < 1);
  pruefe('G4 EIN Strg+Z: alles wie vorher', gleich(s2, s0, ids));
  await ctx.close();
}

/* ═══════════════════════ U: ungleich breit ═══════════════════════ */
console.log('\n════ U: ungleich breite Karten ════');
{
  const { ctx, P } = await seite(UNGLEICH());
  const s0 = await knoten(P);
  const h = await greifen(P, 'u0');
  await h.zu(300, 46, 8);
  const o = await h.zu(590, 46, 10);
  const m = await imZug(P, ['uw', 'u2'], o, 'y');
  pruefe('U1 im Zug: die breite Karte rückt an den Anfang (30), u2 dahinter mit derselben Lücke (360)', nah(m.uw, { x: 30, y: 46 }, 2) && nah(m.u2, { x: 360, y: 46 }, 2), m);
  await los(P);
  const s1 = await standBis(P, (s) => Math.abs(s.u0.x - 590) < 1);
  pruefe('U2 abgelegt: u0 am Ende (590), keine Überdeckung, alle im Rahmen', nah(s1.u0, { x: 590, y: 46 }, 0.6) && ueberdeckt(s1, ['u0', 'uw', 'u2']).length === 0 && ['u0', 'uw', 'u2'].every((id) => drin(s1[id], s1.RU)), { u0: s1.u0, uw: s1.uw, u2: s1.u2 });
  await ctx.close();
}

/* ═══════════════════════ H: zurück auf den Heimplatz ═══════════════════════ */
console.log('\n════ H: zurück auf den Heimplatz ════');
{
  const { ctx, P } = await seite(REIHE());
  const s0 = await knoten(P);
  const h = await greifen(P, 'r0');
  await h.zu(260, 46, 8);
  let o = await h.zu(490, 46, 10);
  const m1 = await imZug(P, ['r1', 'r2'], o, 'y');
  await h.zu(260, 46, 8);
  o = await h.zu(42, 52, 8);
  const m2 = await imZug(P, ['r1', 'r2'], o, 'y');
  pruefe('H1 erst aufgerückt, dann zurück über dem Heimplatz: r1 und r2 gleiten an ihren Platz', nah(m1.r2, { x: 260, y: 46 }, 2) && nah(m2.r1, s0.r1, 1.5) && nah(m2.r2, s0.r2, 1.5), { m1, m2 });
  await los(P);
  const s1 = await standRuhig(P);
  pruefe('H2 abgelegt (12/6 Punkte neben dem Heimplatz): r0 rastet wieder genau dort ein, sonst bleibt alles', nah(s1.r0, s0.r0, 0.6) && gleich(s1, s0, ['r1', 'r2', 'r3', 'r4']), s1.r0);
  await ctx.close();
}

/* ═══════════════════════ K: nichts passt ═══════════════════════ */
console.log('\n════ K: nichts passt — es bleibt beim Ausweichen ════');
{
  const { ctx, P } = await seite(KLEMME());
  const s0 = await knoten(P);
  const h = await greifen(P, 'ks2');
  await h.zu(140, 190, 8);
  const o = await h.zu(30, 150, 8);
  const m = await imZug(P, ['kb', 'ks1'], o, 'y');
  pruefe('K1 im Zug gleitet niemand auf einen fremden Platz (kein Plan passt)', nah(m.kb, s0.kb, 1.5) && nah(m.ks1, s0.ks1, 1.5), m);
  await los(P);
  const s1 = await standRuhig(P);
  pruefe('K2 abgelegt: ks2 liegt, wo sie losgelassen wurde (wie M567), kb und ks1 unverändert, alle im Rahmen', nah(s1.ks2, { x: 30, y: 150 }, 2) && gleich(s1, s0, ['kb', 'ks1']) && ['kb', 'ks1', 'ks2'].every((id) => mitteIn(s1[id], s1.RK)), s1.ks2);
  await ctx.close();
}

/* ═══════════════════════ V: kein Flattern ═══════════════════════ */
console.log('\n════ V: kein Flattern zwischen zwei Plätzen ════');
{
  const { ctx, P } = await seite(REIHE());
  const h = await greifen(P, 'r0');
  await h.zu(260, 46, 8);
  const o = await h.zu(375, 46, 6);     // genau zwischen r1 (260) und r2 (490): beide zu 42 % gedeckt
  await imZug(P, ['r1', 'r2'], o, 'y');
  await zieleMitschreiben(P, 'r2');
  for (let i = 0; i < 16; i += 1) { await P.mouse.move(o[0] + (i % 2 ? 7 : -7), o[1] + (i % 3) * 3); await P.waitForTimeout(110); }
  const z = await zieleLesen(P);
  pruefe('V1 16 Mal hin und her um die Mitte zwischen zwei Plätzen: r2 wechselt sein Ziel nicht', z.length <= 1, z);
  await los(P);
  await ctx.close();
}

/* ═══════════════════════ S / A: Stapeln und Alt ═══════════════════════ */
console.log('\n════ S/A: Stillhalten = Stapeln, Alt = frei ════');
{
  const { ctx, P } = await seite(REIHE());
  const s0 = await knoten(P);
  const h = await greifen(P, 'r0');
  await h.zu(260, 46, 8);
  // Stapel-Ziel ist die Karte unter dem Zeiger — r0 so tief, dass ihr Griff über r2 liegt (sonst zeigt er knapp darüber)
  const o = await h.zu(490, 76, 10);
  await imZug(P, ['r1', 'r2'], o, 'x');
  await P.waitForFunction(() => document.querySelector('.react-flow__node[data-id="r2"]').hasAttribute('data-stapel-ziel'), null, { timeout: 8000 }).catch(() => {});
  await P.waitForTimeout(700);          // still: die Karte darunter wird Stapel-Ziel, der Tausch zurückgenommen
  const k = await kaesten(P, ['r1', 'r2']);
  pruefe('S1 still gehalten: r1 und r2 gleiten zurück an ihren Platz', nah(k.r1, s0.r1, 1.5) && nah(k.r2, s0.r2, 1.5), k);
  await los(P);
  const s1 = await standBis(P, (s) => Math.abs(s.r0.x - 30) > 1);
  pruefe('S2 abgelegt: r0 liegt als Stapel auf r2 (versetzt), niemand ist aufgerückt', nah(s1.r0, { x: 490 + 26, y: 46 + 46 }, 1) && gleich(s1, s0, ['r1', 'r2', 'r3', 'r4']), { r0: s1.r0 });
  await undo(P);
  await standBis(P, (s) => Math.abs(s.r0.x - 30) < 1);
  const h2 = await greifen(P, 'r0');
  await h2.zu(260, 46, 8);
  const o2 = await h2.zu(490, 46, 10);
  await imZug(P, ['r1', 'r2'], o2, 'y');
  await P.keyboard.down('Alt');
  await P.mouse.move(o2[0] + 4, o2[1]); await P.waitForTimeout(500);
  const k2 = await kaesten(P, ['r1', 'r2']);
  pruefe('A1 mit Alt: niemand rückt auf (r1, r2 an ihrem Platz)', nah(k2.r1, s0.r1, 1.5) && nah(k2.r2, s0.r2, 1.5), k2);
  await P.mouse.up(); await P.waitForTimeout(900);
  await P.keyboard.up('Alt');
  const s2 = await standRuhig(P);
  pruefe('A2 abgelegt mit Alt: r0 liegt frei über r2, sonst bleibt alles', deckt(s2.r0, s2.r2) && gleich(s2, s0, ['r1', 'r2', 'r3', 'r4']), { r0: s2.r0 });
  await ctx.close();
}

/* ═══════════════════════ F: Finger ═══════════════════════ */
console.log('\n════ F: Finger ════');
{
  const { ctx, P } = await seite(REIHE(), { hasTouch: true, isMobile: false });
  const cdp = await ctx.newCDPSession(P);
  const s0 = await knoten(P);
  const fl = await flaeche(P);
  const k0 = await kaesten(P, ['r4']);
  const g = await P.evaluate(() => { const e = document.querySelector('.react-flow__node[data-id="r4"]'); const k = e.querySelector('.card-grip') ?? e; const r = k.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; });
  const dx = (490 - k0.r4.x) * fl.z;
  const tipp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await tipp('touchStart', g[0], g[1]);
  await P.waitForTimeout(80);
  for (let i = 1; i <= 16; i += 1) { await tipp('touchMove', g[0] + (dx * i) / 16, g[1]); await P.waitForTimeout(25); }
  let k = null;
  for (let i = 0; i < 30; i += 1) {
    await tipp('touchMove', g[0] + dx, g[1] + (i % 2 ? 14 : 0)); await P.waitForTimeout(90);
    k = await kaesten(P, ['r2', 'r3']);
    if (i > 6 && nah(k.r2, { x: 720, y: 46 }, 2)) break;
  }
  pruefe('F1 mit dem Finger: r2 und r3 rücken nach rechts auf', nah(k.r2, { x: 720, y: 46 }, 2) && nah(k.r3, { x: 950, y: 46 }, 2), k);
  await tipp('touchMove', g[0] + dx, g[1]);
  await tipp('touchEnd');
  await P.waitForTimeout(900);
  const s1 = await standBis(P, (s) => Math.abs(s.r4.x - 490) < 1);
  pruefe('F2 abgelegt: r4 bei 490, r2/r3 aufgerückt, keine Überdeckung', nah(s1.r4, { x: 490, y: 46 }, 0.6) && nah(s1.r2, { x: 720, y: 46 }, 0.6) && nah(s1.r3, { x: 950, y: 46 }, 0.6) && ueberdeckt(s1, ['r0', 'r1', 'r2', 'r3', 'r4']).length === 0 && gleich(s1, s0, ['r0', 'r1']), { r2: s1.r2, r3: s1.r3, r4: s1.r4 });
  await ctx.close();
}

/* ═══════════════════════ P: mit Platz bleibt es beim Ausweichen ═══════════════════════ */
console.log('\n════ P: mit Platz weicht die Nachbarin aus (kein Tausch) ════');
{
  const { ctx, P } = await seite(LUFTIG());
  const s0 = await knoten(P);
  const h = await greifen(P, 'l0');
  const o = await h.zu(330, 100, 12);
  const m = await imZug(P, ['l1'], o, 'y');
  pruefe('P1 l1 weicht aus (M567) statt auf den Platz von l0 zu gleiten', !nah(m.l1, s0.l1, 20) && !nah(m.l1, s0.l0, 40) && drin(m.l1, s0.RL), m.l1);
  await los(P);
  const s1 = await standRuhig(P);
  pruefe('P2 abgelegt: l0 liegt, wo es losgelassen wurde (kein Einrasten auf einen Platz)', nah(s1.l0, { x: 330, y: 100 }, 2), s1.l0);
  await ctx.close();
}

/* ═══════════════════════ L: Leistung ═══════════════════════ */
console.log('\n════ L: 200 Karten in acht vollen Rahmen ════');
{
  const zugehoerig = (s) => {
    const rahmen = Object.entries(s).filter(([id]) => id.startsWith('F'));
    return Object.fromEntries(Object.entries(s).filter(([id]) => id.startsWith('k')).map(([id, k]) => [id, rahmen.filter(([, r]) => mitteIn(k, r)).map(([rid]) => rid).join()]));
  };
  const zug = async (erster) => {
    const { ctx, P } = await seite(VIELE());
    const s0 = await knoten(P);
    const n = await P.evaluate(() => document.querySelectorAll('.react-flow__node').length);
    const g = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="k31"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    const fl = await flaeche(P);
    await P.mouse.move(g[0], g[1]); await P.mouse.down();
    await P.mouse.move(g[0] + 3, g[1] + 3, { steps: 2 }); await P.mouse.move(g[0] + 6, g[1] + 6, { steps: 2 });
    if (erster) console.log(`  (Zoom ${fl.z})`);
    const takt = P.evaluate(() => new Promise((res) => { const z = []; let l = performance.now(); let k = 0; const f = (t) => { z.push(t - l); l = t; if (++k < 90) requestAnimationFrame(f); else res(z); }; requestAnimationFrame(f); }));
    // innerhalb von F1 quer über die Plätze (230 × 150 Punkte), am Ende auf einem fremden Platz
    let meist = 0;
    for (let i = 1; i <= 50; i += 1) {
      await P.mouse.move(g[0] + (i / 50) * 690 * fl.z, g[1] + Math.sin(i / 6) * 150 * fl.z); await P.waitForTimeout(16);
      if (i % 10 === 0) meist = Math.max(meist, await P.evaluate(() => [...document.querySelectorAll('.react-flow__node:not([data-gehoben])')].filter((e) => e.style.translate && e.style.translate !== 'none').length));
    }
    const zt = (await takt).slice(3).sort((x, y) => x - y);
    await P.mouse.up(); await P.waitForTimeout(900);
    const s1 = await standRuhig(P);
    const z0 = zugehoerig(s0); const z1 = zugehoerig(s1);
    const gewechselt = Object.keys(z0).filter((id) => z0[id] !== z1[id]);
    const imF1 = Object.keys(z1).filter((id) => z1[id] === 'F1');
    const bewegt = Object.keys(z0).filter((id) => id !== 'k31' && !nah(s0[id], s1[id], 0.01));
    await ctx.close();
    return { n, meist, bewegt: bewegt.length, gewechselt, ueber: ueberdeckt(s1, imF1), median: zt[Math.floor(zt.length / 2)], p90: zt[Math.floor(zt.length * 0.9)] };
  };
  let m = null; let anteil = 1; let gut = false;
  for (let versuch = 1; versuch <= 3 && !gut; versuch += 1) {
    const vor = await ruhigeMaschine(versuch === 1 ? 8000 : 15000);
    m = await zug(versuch === 1);
    anteil = Math.min(vor, await cpuAnteil());
    gut = m.median <= bildGrenze(18, anteil);
    console.log(`  (Median ${m.median.toFixed(1)} ms, p90 ${m.p90.toFixed(1)} ms · ${lastText(anteil)} · bis zu ${m.meist} zugleich verschoben, ${m.bewegt} nach dem Ablegen verschoben)`);
  }
  pruefe(`L1 ${m.n} Knoten (200 Karten in 8 Rahmen), beim Ziehen rücken Karten auf`, m.n >= 208 && m.meist >= 1 && m.bewegt >= 1, { n: m.n, meist: m.meist, bewegt: m.bewegt });
  pruefe('L2 der Takt hält (Median ≤ 18 ms je Bild)', gut, { median: m.median, p90: m.p90, grenze: bildGrenze(18, anteil), anteil });
  pruefe('L3 nach dem Zug hat keine Karte ihren Rahmen gewechselt (auch die gezogene nicht)', m.gewechselt.length === 0, m.gewechselt);
  pruefe('L4 … und im vollen Rahmen überdeckt sich nichts', m.ueber.length === 0, m.ueber);
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
console.log('\n════ T: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  pruefe('T1 Hilfe deutsch und englisch nennen M572', /M572/.test(hilfe) && /M572/.test(hilfeEn));
  pruefe('T2 Meilenstein-Datei liegt vor', existsSync(path.join(__repo, 'docs/meilensteine/M572-platz-tauschen.md')));
}
await browser.close(); app.close();
console.log(`\n${bad ? '✗' : '✓'} M572: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
