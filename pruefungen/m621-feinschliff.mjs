/**
 * M621 — Feinschliff: nichts blendet, nichts liegt halb verdeckt. Gemessen am Bild und an den Kästen, nicht an Klassennamen.
 *
 *   D  Dunkel (drei Designs): Prozess-Formen, Rahmen und Termine blenden nicht, behalten ihren Farbton, Schrift ≥ 4,5:1;
 *      dunkle eigene Farben bleiben; hell, im Stand und in Aufnahmen gilt weiter genau die gewählte Farbe.
 *   B  Beschriftung eines Pfeils: überdeckt nie eine Karte — breite Lücke, schmale Gasse, übereinander, nach dem Ziehen.
 *   S  Beispiele: keine Karte, kein Rahmentitel, keine Beschriftung überdeckt eine andere; Wörter in Rauten bleiben ganz.
 *   U  Übersicht am Rechner: der Bereich mit drei Projekten steht in einer Zeile, Schrift und Tippfläche bleiben.
 *   P  Frist-Pille in schmalen Tickets: einzeilig und nicht abgeschnitten, in allen Designs.
 *   T  Baum links: das vorige Projekt klappt zu, von Hand geöffnete bleiben, das eigene lässt sich zuklappen.
 *   F  Aufklapper in Fenster und Fehlerkasten haben einen sichtbaren Fokusring.
 *   G  Zielkarte eines Pfeils ausgewählt: nur der Auswahlrahmen, kein Gold dicht darin.
 *   K  Pfeil anklicken: wählt nur aus, Entf löscht sofort, Rückgängig holt ihn zurück; geschrieben wird erst im Schild. Maus
 *      und Finger, mit und ohne Beschriftung; neben der Mitte liegt kein unsichtbarer Knopf.
 *   N  Fristen: „nächster/kommenden <heutiger Wochentag>" ist nie heute, der bloße Wochentag schon (jeder Tag der Woche).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m621`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { warteBis, stabil, ansichtRuhig, gespeichert } from './warten.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const DIST = process.env.PN_DIST ?? path.join(REPO, 'dist');
const PORT = 5621 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M621_NUR ?? 'DBSUPTFGNK';
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const fehler = [];

/* ═══════════════ Aufbau ═══════════════ */
const nz = (id, x, y, w = 200, h = 120) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, data: { color: 'white', blocks: [{ id: `${id}t`, type: 'paragraph', content: id }] } });
const form = (id, shape, color, x, y) => ({ id, type: 'shape', width: 200, height: 100, position: { x, y }, data: { shape, text: 'Prüfen', ...(color ? { color } : {}) } });
const rahmen = (id, color, x, y, w, h) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { name: id, color }, zIndex: -1 });
const kante = (id, source, target, label = '') => ({ id, source, target, type: 'labeled', data: { label, kind: 'arrow' } });
const brett = (id, nodes, edges = []) => ({ id, name: `Board ${id}`, comments: [], drawings: [], nodes, edges });
const stand = (boards, spaces) => ({ boards, spaces: spaces ?? [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board' });

async function seite(st, { dunkel = false, design, einst = {}, breite = 1440, finger = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', colorScheme: dunkel ? 'dark' : 'light', reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: finger, isMobile: finger });
  await ctx.addInitScript(([st, e]) => {
    if (sessionStorage.getItem('da')) return; sessionStorage.setItem('da', '1');
    if (!st) return;
    localStorage.setItem('pixinotes-onboarded', '1'); sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ...e }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, [st, { theme: dunkel ? 'dark' : 'light', ...(design ? { design } : {}), ...einst }]);
  const P = await ctx.newPage(); P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  if (st) { await P.waitForFunction((n) => document.querySelectorAll('.react-flow__node').length >= n, st.view === 'board' ? st.boards[0].nodes.length : 1); await ansichtRuhig(P); }
  return { ctx, P };
}

/* Farben */
const lum = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const kontrast = (a, b) => { const [h, d] = [lum(a), lum(b)].sort((x, y) => y - x); return (h + 0.05) / (d + 0.05); };
const spanne = (c) => Math.max(...c) - Math.min(...c);
const ton = (c) => { const [r, g, b] = c; const m = Math.max(r, g, b); const s = spanne(c); if (!s) return null; const h = m === r ? (g - b) / s : m === g ? 2 + (b - r) / s : 4 + (r - g) / s; return (h * 60 + 360) % 360; };
const tonNah = (a, b, um) => { const d = Math.abs(ton(a) - ton(b)); return Math.min(d, 360 - d) <= um; };
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const rechner = await browser.newPage();
/** Pixel des Bildschirms an mehreren Stellen */
async function pixel(P, punkte) {
  const png = (await P.screenshot()).toString('base64');
  return rechner.evaluate(async ([png, ps]) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0);
    return Object.fromEntries(Object.entries(ps).map(([k, [x, y]]) => [k, [...c.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3)]));
  }, [png, punkte]);
}
const kasten = (P, sel) => P.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);

/* ═══════════════ D: Dunkel ═══════════════ */
const PASTELL = { gruen: '#e6f7ec', blau: '#eef2ff', sand: '#fff4e0', rosa: '#ffe9ef', eis: '#eef7ff' };
const ART = { gruen: 'terminator', blau: 'process', sand: 'decision', rosa: 'process', eis: 'process' };
const DUNKLE = '#4a90d9';
if (NUR.includes('D')) {
  const ids = Object.keys(PASTELL);
  const st = () => stand([brett('b1', [
    ...ids.map((k, i) => form(k, ART[k], PASTELL[k], i * 240, 0)), form('eigen', 'process', DUNKLE, 1200, 0),
    rahmen('blauer', '#dbe7f6', 0, 180, 420, 300), rahmen('sandiger', '#f6ecd8', 480, 180, 420, 300),
    { id: 'woche', type: 'week', width: 460, height: 420, position: { x: 960, y: 180 }, data: { title: 'Woche', days: 5, from: 480, to: 1020, entries: [0, 1, 2, 3, 4].map((c) => ({ id: `e${c}`, day: c, start: 540, dur: 240, text: 'Sport', color: c })) } },
  ])]);
  for (const design of [undefined, 'pixel', 'agency']) {
    console.log(`\n════ D: dunkel, ${design ?? 'klassisch'} ════`);
    const { ctx, P } = await seite(st(), { dunkel: true, design });
    const orte = { grund: [720, 120] };
    for (const k of [...ids, 'eigen']) { const r = await kasten(P, `.react-flow__node[data-id="${k}"]`); orte[k] = [r.x + r.w / 2, r.y + r.h * 0.25]; }
    for (const k of ['blauer', 'sandiger']) { const r = await kasten(P, `.react-flow__node[data-id="${k}"] .frame-body`); orte[k] = [r.x + r.w / 2, r.y + r.h / 2]; }
    const termine = await P.evaluate(() => [...document.querySelectorAll('.week-entry')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.right - 4, y: r.bottom - 5, schrift: getComputedStyle(e.querySelector('.week-entry-text')).color.match(/[\d.]+/g).slice(0, 3).map(Number) }; }));
    termine.forEach((t, i) => { orte[`t${i}`] = [t.x, t.y]; });
    const schrift = await P.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node-shape')].map((n) => [n.dataset.id, getComputedStyle(n.querySelector('.shape-text, .shape-body')).color.match(/[\d.]+/g).slice(0, 3).map(Number)])));
    const f = await pixel(P, orte);
    pruefe('D1 helle Formen blenden nicht (Leuchtdichte ≤ 0,62 statt rund 0,9)', ids.every((k) => lum(f[k]) <= 0.62 && lum(f[k]) >= 0.3), ids.map((k) => [k, f[k], lum(f[k]).toFixed(2)]));
    pruefe('D2 jede bleibt erkennbar ihre Farbe (Ton ±12°, nicht grau)', ids.every((k) => tonNah(f[k], hex(PASTELL[k]), 12) && spanne(f[k]) >= 24), ids.map((k) => [k, f[k], Math.round(ton(f[k])), Math.round(ton(hex(PASTELL[k])))]));
    pruefe('D3 eine dunklere eigene Farbe bleibt genau, wie sie ist', f.eigen.every((x, i) => Math.abs(x - hex(DUNKLE)[i]) <= 2), f.eigen);
    pruefe('D4 Schrift in jeder Form ≥ 4,5:1', [...ids, 'eigen'].every((k) => kontrast(schrift[k], f[k]) >= 4.5), [...ids, 'eigen'].map((k) => [k, kontrast(schrift[k], f[k]).toFixed(1)]));
    pruefe('D5 Rahmen: nur ein Hauch heller als der Hintergrund (1,05–1,6:1), im eigenen Farbton', ['blauer', 'sandiger'].every((k) => { const v = kontrast(f[k], f.grund); return lum(f[k]) > lum(f.grund) && v >= 1.05 && v <= 1.6; }) && f.blauer[2] - f.blauer[0] >= 8 && f.sandiger[0] - f.sandiger[2] >= (f.grund[0] - f.grund[2]) + 8, { grund: f.grund, blauer: f.blauer, sandiger: f.sandiger });
    const tf = termine.map((t, i) => f[`t${i}`]);
    pruefe('D6 Termine im Wochenplan blenden nicht (Leuchtdichte ≤ 0,2), Schrift ≥ 4,5:1, fünf verschiedene Farben', tf.every((c) => lum(c) <= 0.2) && termine.every((t, i) => kontrast(t.schrift, tf[i]) >= 4.5) && new Set(tf.map(String)).size === 5, termine.map((t, i) => [tf[i], kontrast(t.schrift, tf[i]).toFixed(1)]));
    if (!design) {
      const g = await gespeichert(P, null, { ms: 4000 }).catch(() => null);
      pruefe('D7 im Stand steht weiter die gewählte Farbe', ids.every((k) => (g?.boards ?? g?.state?.boards)?.[0].nodes.find((n) => n.id === k)?.data.color === PASTELL[k]), g ? '' : 'kein Stand');
      const auf = await P.evaluate(() => { document.documentElement.setAttribute('data-alles-zeigen', ''); return new Promise((res) => { requestAnimationFrame(() => requestAnimationFrame(res)); }); }).then(() => pixel(P, orte));
      pruefe('D8 Aufnahmen (Bild, PDF) zeigen die gewählten Farben, nicht die des Dunkelmodus', ids.every((k) => auf[k].every((x, i) => Math.abs(x - hex(PASTELL[k])[i]) <= 3)), ids.map((k) => [k, auf[k]]));
    }
    await ctx.close();
  }
  const { ctx, P } = await seite(st()); const o = {};
  for (const k of ids) { const r = await kasten(P, `.react-flow__node[data-id="${k}"]`); o[k] = [r.x + r.w / 2, r.y + r.h * 0.25]; }
  const h = await pixel(P, o);
  pruefe('D9 im Hellen ist alles wie bisher: genau die gewählte Farbe', ids.every((k) => h[k].every((x, i) => Math.abs(x - hex(PASTELL[k])[i]) <= 3)), h);
  await ctx.close();
}

/* ═══════════════ Überdeckung ═══════════════ */
/** Kästen in Flächenpunkten: was sich um mehr als einen Punkt überdeckt */
const ueberdeckt = (P) => P.evaluate(() => {
  const z = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
  const lese = (sel, art) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return { n: `${art} ${e.dataset.id ?? ''} ${e.textContent.trim().slice(0, 18)}`, x1: r.left / z, y1: r.top / z, x2: r.right / z, y2: r.bottom / z, el: e }; });
  const karten = lese('.react-flow__node:not(.react-flow__node-frame)', 'Karte'); const rahmen = lese('.react-flow__node-frame .frame-body', 'Rahmen');
  const andere = [...lese('.frame-head', 'Titel'), ...lese('.edge-label:not(.empty)', 'Beschriftung')];
  const s = (a, b) => Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 1 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 1;
  const aus = [];
  karten.forEach((a, i) => {
    for (const b of [...karten.slice(i + 1), ...andere]) if (s(a, b)) aus.push(`${a.n} × ${b.n}`);
    for (const r of rahmen) if (s(a, r) && !(a.x1 >= r.x1 && a.x2 <= r.x2 && a.y1 >= r.y1 && a.y2 <= r.y2)) aus.push(`${a.n} ragt aus ${r.n}`);
  });
  return { aus, zahl: andere.length, karten: karten.length };
});

if (NUR.includes('B')) {
  console.log('\n════ B: Beschriftung neben den Karten ════');
  const { ctx, P } = await seite(stand([brett('b1', [
    nz('a', 0, 0), nz('b', 360, 0), nz('c', 0, 200, 200, 260), nz('d', 240, 200, 200, 260),
    nz('e', 700, 0), nz('f', 700, 145), nz('g', 1000, 200, 200, 160), nz('h', 1290, 200, 200, 160),
  ], [kante('ab', 'a', 'b', 'liefert'), kante('cd', 'c', 'd', 'Prozess dazu'), kante('ef', 'e', 'f', 'erklärt'), kante('gh', 'g', 'h', 'Prozess dazu')])]));
  const da = () => P.waitForFunction(() => document.querySelectorAll('.edge-label:not(.empty)').length === 4);
  await da(); await stabil(() => ueberdeckt(P).then((x) => x.aus.join()));
  const u = await ueberdeckt(P); pruefe('B1 breite Lücke, schmale Gasse, übereinander: keine Beschriftung überdeckt eine Karte', u.zahl === 4 && u.aus.length === 0, u);
  const lage = await P.evaluate(() => { const p = document.querySelector('.react-flow__edge[data-id="ab"] .react-flow__edge-path'); const m = p.getScreenCTM(); const l = [...document.querySelectorAll('.edge-label')].find((e) => e.textContent.includes('liefert')).getBoundingClientRect(); const q = p.getPointAtLength(p.getTotalLength() / 2); return { dx: Math.abs(q.x * m.a + m.e - (l.left + l.right) / 2), dy: Math.abs(q.y * m.d + m.f - (l.top + l.bottom) / 2) }; });
  pruefe('B2 mit Platz sitzt sie weiter auf der Mitte des Pfeils', lage.dx < 3 && lage.dy < 3, lage);
  const gasse = await P.evaluate(() => { const l = [...document.querySelectorAll('.edge-label')].filter((e) => e.textContent.includes('Prozess dazu')).map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left)[0]; const c = document.querySelector('[data-id="c"]').getBoundingClientRect(); const d = document.querySelector('.react-flow__node[data-id="d"]').getBoundingClientRect(); return { mitte: (l.left + l.right) / 2, von: c.right, bis: d.left, oben: l.top >= c.top - 1 && l.bottom <= c.bottom + 1 }; });
  pruefe('B3 in der schmalen Gasse bleibt sie in der Gasse, bei ihrem Pfeil', gasse.mitte > gasse.von && gasse.mitte < gasse.bis && gasse.oben, gasse);
  const griff = await kasten(P, '.react-flow__node[data-id="h"]'); await P.mouse.move(griff.x + griff.w / 2, griff.y + 5); await P.locator('.react-flow__node[data-id="h"] .card-grip').waitFor();
  const g = await kasten(P, '.react-flow__node[data-id="h"] .card-grip'); await P.mouse.move(g.x + g.w / 2, g.y + g.h / 2); await P.mouse.down(); await P.mouse.move(g.x + g.w / 2 - 30, g.y + g.h / 2 + 4, { steps: 6 }); await P.mouse.up();
  await stabil(() => ueberdeckt(P).then((x) => x.aus.join())); const nach = await ueberdeckt(P); const weg = (await kasten(P, '.react-flow__node[data-id="h"]')).x - griff.x;
  pruefe('B4 rückt eine Karte näher heran, weicht die Beschriftung aus', weg < -10 && nach.aus.length === 0, { weg, nach });
  await ctx.close();
}

/* ═══════════════ S: Beispiele, U: Übersicht ═══════════════ */
if (/[SU]/.test(NUR)) {
  const { ctx, P } = await seite(null);
  await P.locator('.onb').getByText('Beispiele laden').click();
  await P.locator('.onb').waitFor({ state: 'detached' });
  await gespeichert(P, null).catch(() => null);
  const roh = (await ctx.storageState()).origins[0].localStorage.find((k) => k.name === 'pixinotes-board').value; await ctx.close();
  const beispiele = JSON.parse(roh).state;
  if (NUR.includes('S')) {
    console.log('\n════ S: Beispiele ════');
    for (const design of [undefined, 'agency']) {
      const s = await seite({ ...beispiele, view: 'board' }, { design }); const schlecht = []; let n = 0;
      for (const b of beispiele.boards.filter((x) => x.nodes.length)) {
        await s.P.keyboard.press('Control+k'); await s.P.keyboard.type(b.name); await warteBis(() => s.P.locator('[role="option"]', { hasText: b.name }).count()); await s.P.keyboard.press('Enter');
        await s.P.waitForFunction((ids) => ids.every((i) => document.querySelector(`.board-wrap .react-flow__node[data-id="${i}"]`)), b.nodes.slice(0, 3).map((x) => x.id)); await ansichtRuhig(s.P);
        const u = await ueberdeckt(s.P); n += 1; if (u.aus.length) schlecht.push(b.name, ...u.aus);
        if (!design) {
          const um = await s.P.evaluate(() => [...document.querySelectorAll('.shape-decision .shape-text')].flatMap((e) => { const t = e.firstChild; if (!t || t.nodeType !== 3) return []; return e.textContent.split(/\s+/).filter(Boolean).filter((w) => { const i = e.textContent.indexOf(w); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1; }); }));
          if (um.length) schlecht.push(`${b.name}: „${um.join()}" bricht mitten im Wort`);
        }
      }
      pruefe(`S${design ? 2 : 1} ${design ?? 'klassisch'}: ${n} Beispiel-Boards ohne Überdeckung${design ? '' : ', kein Wort in einer Raute bricht'}`, n >= 15 && schlecht.length === 0, schlecht);
      await s.ctx.close();
    }
  }
  if (NUR.includes('U')) {
    console.log('\n════ U: Übersicht ════');
    for (const breite of [1440, 1280, 1600]) {
      const s = await seite({ ...beispiele, view: 'overview' }, { breite, einst: { navLinks: true } });
      await s.P.locator('.ov-board').first().waitFor(); await ansichtRuhig(s.P);
      const m = await s.P.evaluate(() => {
        const z = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
        const k = [...document.querySelectorAll('.ov-board')].map((e) => { const r = e.getBoundingClientRect(); const t = e.querySelector('.ov-board-name'); return { name: t.textContent, o: Math.round(r.top), l: r.left, w: r.width, schrift: parseFloat(getComputedStyle(t).fontSize) * z, zu: t.scrollWidth - t.clientWidth }; });
        return { k, rechts: Math.max(...k.map((x) => x.l + x.w)), b: innerWidth };
      });
      const o = m.k.find((x) => x.name.startsWith('Schreibtisch')).o; const erste = m.k.filter((x) => x.o === o);
      if (breite === 1440) pruefe('U1 1440: alle sechs Kacheln von „Arbeitsplatz" in einer Zeile', erste.length === 6 && erste.some((x) => x.name.startsWith('Eigene Apps')), erste.map((x) => x.name));
      pruefe(`U${{ 1440: 2, 1280: 3, 1600: 4 }[breite]} ${breite}: Titel so groß wie vorher (≥ 12,3 px), nichts abgeschnitten, alles im Bild`, m.k.every((x) => x.schrift >= 12.3 && x.zu <= 1 && x.w >= 140) && m.rechts <= m.b, { klein: Math.min(...m.k.map((x) => x.schrift)), zu: m.k.filter((x) => x.zu > 1).map((x) => x.name), rechts: m.rechts });
      await s.ctx.close();
    }
  }
}

/* ═══════════════ P: Frist-Pille ═══════════════ */
if (NUR.includes('P')) {
  console.log('\n════ P: Frist-Pille ════');
  const tag = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const kanban = (id, w, x) => ({ id, type: 'kanban', width: w, height: 420, position: { x, y: 0 }, data: { title: 'Aufgaben', cols: ['A', 'B', 'C'], items: [-3, 0, 1, 14, 29, 120].map((n) => ({ id: `${id}i${n}`, col: 0, text: 'Pilotbetrieb', due: tag(n) })) } });
  for (const design of [undefined, 'pixel', 'agency']) {
    const { ctx, P } = await seite(stand([brett('b1', [kanban('schmal', 400, 0), kanban('mittel', 440, 440), kanban('breit', 640, 920)])]), { design });
    const m = await P.evaluate(() => [...document.querySelectorAll('.kanban-due')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); const c = e.getBoundingClientRect(); const i = e.closest('.kanban-item').getBoundingClientRect(); return { t: e.innerText, k: e.closest('.react-flow__node').dataset.id, zeilen: new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top / 6))).size, h: Math.round(c.height), drin: c.right <= i.right + 0.5 && e.scrollWidth <= e.clientWidth + 1 }; }));
    const h = Math.min(...m.map((x) => x.h));
    pruefe(`P ${design ?? 'klassisch'}: ${m.length} Pillen einzeilig, ganz im Ticket`, m.length === 18 && m.every((x) => x.zeilen === 1 && x.h <= h + 2 && x.drin), m.filter((x) => x.zeilen !== 1 || x.h > h + 2 || !x.drin));
    pruefe(`P ${design ?? 'klassisch'}: mit Platz steht der Wochentag dabei`, m.filter((x) => x.k === 'breit').every((x) => /^(Mo|Di|Mi|Do|Fr|Sa|So)|heute|morgen/i.test(x.t)), m.filter((x) => x.k === 'breit').map((x) => x.t));
    await ctx.close();
  }
}

/* ═══════════════ T: Baum ═══════════════ */
if (NUR.includes('T')) {
  console.log('\n════ T: Baum links ════');
  const bs = ['1', '2', '3', '4', '5', '6'].map((i) => brett(`b${i}`, [nz(`k${i}`, 0, 0)]));
  const { ctx, P } = await seite(stand(bs, [{ id: 's1', name: 'Bereich', projects: [['p1', 'Eins', ['b1', 'b2']], ['p2', 'Zwei', ['b3', 'b4']], ['p3', 'Drei', ['b5', 'b6']]].map(([id, name, boardIds]) => ({ id, name, boardIds })) }]), { einst: { navLinks: true } });
  await P.locator('.side-proj').first().waitFor();
  const offen = () => P.evaluate(() => [...document.querySelectorAll('.side-proj')].filter((e) => e.querySelector('.side-proj-boards')).map((e) => e.querySelector('.side-proj-text').textContent).join());
  const warte = (soll) => warteBis(async () => (await offen()) === soll, { ms: 4000 });
  const projekt = (n) => P.locator('.side-proj', { has: P.locator('.side-proj-text', { hasText: n }) });
  pruefe('T1 offen ist das Projekt, in dem man ist', await warte('Eins'), await offen());
  await projekt('Zwei').locator('.side-proj-name').click(); pruefe('T2 beim Wechsel klappt das vorige wieder zu', await warte('Zwei'), await offen());
  await projekt('Drei').locator('.side-board-arrow').first().click(); await warte('Zwei,Drei');
  await projekt('Eins').locator('.side-proj-name').click(); pruefe('T3 am Pfeil geöffnet: bleibt über Wechsel hinweg offen', await warte('Eins,Drei'), await offen());
  await projekt('Eins').locator('.side-board-arrow').first().click(); pruefe('T4 das eigene Projekt lässt sich zuklappen', await warte('Drei'), await offen());
  await projekt('Drei').locator('.side-board-arrow').first().click(); pruefe('T5 am Pfeil wieder zu', await warte(''), await offen());
  await projekt('Zwei').locator('.side-proj-name').click(); await warte('Zwei'); await projekt('Eins').locator('.side-proj-name').click(); pruefe('T6 zurück im eigenen Projekt ist es wieder offen', await warte('Eins'), await offen());
  await ctx.close();
}

/* ═══════════════ F: Fokusring, G: Ziel gewählt ═══════════════ */
if (NUR.includes('F')) {
  console.log('\n════ F: Fokusring der Aufklapper ════');
  for (const [design, dunkel] of [[undefined, false], [undefined, true], ['pixel', false], ['agency', false], ['agency', true]]) {
    const { ctx, P } = await seite(stand([brett('b1', [nz('a', 0, 0)])]), { design, dunkel });
    // Die beiden Stellen stehen sonst nur nach einem Absturz bzw. ohne eingerichtete Anmeldung da; geprüft wird ihr Aussehen
    await P.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:300px;top:300px;width:420px;z-index:99999;background:var(--surface-card);padding:20px'; d.innerHTML = '<div class="modal" style="position:static"><details class="modal-details"><summary id="z1">Für Betreiber</summary>x</details></div><div class="err-box"><details><summary id="z2">Technische Einzelheiten</summary>x</details></div><button id="vor">x</button>'; document.body.append(d); });
    const r = [];
    for (const id of ['z1', 'z2']) {
      await P.evaluate(() => document.getElementById('vor').focus()); for (let i = 0; i < 4 && !(await P.evaluate((i) => document.activeElement?.id === i, id)); i += 1) await P.keyboard.press('Shift+Tab');
      r.push(await P.evaluate((id) => { const e = document.getElementById(id); const c = getComputedStyle(e); return { da: e.matches(':focus-visible'), art: c.outlineStyle, w: parseFloat(c.outlineWidth), f: c.outlineColor.match(/[\d.]+/g).slice(0, 3).map(Number), g: getComputedStyle(e.closest('.modal, .err-box')).backgroundColor.match(/[\d.]+/g).map(Number) }; }, id));
    }
    const grund = dunkel ? [32, 34, 40] : [255, 255, 255];
    pruefe(`F ${design ?? 'klassisch'} ${dunkel ? 'dunkel' : 'hell'}: beide Aufklapper mit Ring (≥ 2 px, ≥ 3:1)`, r.every((x) => x.da && x.art !== 'none' && x.w >= 2 && kontrast(x.f, x.g.length === 4 && x.g[3] < 1 ? grund : x.g.slice(0, 3)) >= 3), r);
    await ctx.close();
  }
}
if (NUR.includes('G')) {
  console.log('\n════ G: Zielkarte gewählt ════');
  const { ctx, P } = await seite(stand([brett('b1', [nz('a', 0, 0), nz('z', 400, 0)], [kante('az', 'a', 'z')])]));
  await P.waitForFunction(() => document.querySelectorAll('.pn-licht').length === 2, null, { timeout: 15000 });
  const licht = async (id) => { const r = await kasten(P, `.react-flow__node[data-id="${id}"]`); await P.mouse.click(r.x + r.w / 2, r.y + r.h - 14); await P.waitForFunction(() => document.querySelector('.board-wrap .react-flow').getAttribute('data-weg-licht') === 'an'); await P.mouse.move(720, 850); await P.waitForFunction(() => document.querySelectorAll('.react-flow__node').length && ![...document.querySelectorAll('.react-flow__node')].some((n) => n.getAnimations().length)); };
  const rand = async () => { const r = await kasten(P, '.react-flow__node[data-id="z"]'); return pixel(P, { k: [r.x + r.w * 0.3, r.y + r.h + 1] }).then((x) => x.k); };
  const gold = (c) => spanne(c) > 60 && ton(c) > 25 && ton(c) < 60;
  await licht('a'); const vonA = await rand(); await P.keyboard.press('Escape'); await P.mouse.click(720, 850);
  await P.waitForFunction(() => !document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-licht'));
  await licht('z'); const vonZ = await rand();
  pruefe('G1 von der ersten Karte aus trägt das Ziel den goldenen Rand; selbst gewählt nur den Auswahlrahmen', gold(vonA) && !gold(vonZ), { vonA, vonZ });
  await ctx.close();
}

/* ═══════════════ K: Pfeil anklicken ═══════════════ */
if (NUR.includes('K')) {
  console.log('\n════ K: Pfeil anklicken, Entf, Rückgängig ════');
  for (const finger of [false, true]) {
    const wer = finger ? 'Finger' : 'Maus';
    const { ctx, P } = await seite(stand([brett('b1', [nz('a', 0, 0), nz('b', 480, 0), nz('c', 0, 240), nz('d', 480, 240)], [kante('leer', 'a', 'b'), kante('text', 'c', 'd', 'ja')])]), { finger, breite: finger ? 820 : 1440 });
    await P.waitForFunction(() => document.querySelectorAll('.react-flow__edge-path').length === 2);
    const druck = async (x, y) => { if (finger) await P.touchscreen.tap(x, y); else { await P.mouse.move(x - 40, y); await P.mouse.move(x, y, { steps: 8 }); await P.mouse.click(x, y); } };
    /** Punkt auf dem Pfeil: Anteil seiner Länge, dazu Bildschirm-Punkte nach rechts */
    const auf = (id, t, dx = 0) => P.evaluate(([id, t, dx]) => { const p = document.querySelector(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`); const m = p.getScreenCTM(); const q = p.getPointAtLength(p.getTotalLength() * t); return [q.x * m.a + m.e + dx, q.y * m.d + m.f]; }, [id, t, dx]);
    const lage = () => P.evaluate(() => ({ da: [...document.querySelectorAll('.react-flow__edge')].map((e) => e.dataset.id).sort().join(), gewaehlt: [...document.querySelectorAll('.react-flow__edge.selected')].map((e) => e.dataset.id).join(), tippt: document.activeElement?.matches('input, textarea, [contenteditable="true"]') ?? false }));
    const bis = (soll) => warteBis(async () => (await lage()).da === soll, { ms: 4000 });
    const loesen = async () => { await P.keyboard.press('Escape'); await druck(finger ? 410 : 720, 700); await warteBis(async () => !(await lage()).gewaehlt, { ms: 4000 }); };
    // Mitte, neben der Mitte (dort lagen unsichtbare Knöpfe), nahe am Ende; am beschrifteten Pfeil neben dem Schild
    for (const [id, t, dx, wo] of [['leer', 0.5, 0, 'Mitte, ohne Beschriftung'], ['leer', 0.5, 16, 'neben der Mitte, ohne Beschriftung'], ['leer', 0.2, 0, 'am Anfang, ohne Beschriftung'], ['text', 0.25, 0, 'neben dem Schild, mit Beschriftung'], ...(finger ? [['text', 0.5, 0, 'aufs Schild, mit Beschriftung']] : [])]) {
      await druck(...await auf(id, t, dx)); await warteBis(async () => (await lage()).gewaehlt === id, { ms: 4000 }); await stabil(() => lage().then((x) => JSON.stringify(x)), { ruhe: 250 });
      const l = await lage();
      await P.keyboard.press('Delete'); await bis(id === 'leer' ? 'text' : 'leer'); const weg = await lage();
      await P.keyboard.press('Control+z'); await bis('leer,text'); const zurueck = await lage();
      pruefe(`K1 ${wer}, ${wo}: wählt nur aus, Entf löscht, Rückgängig holt zurück`, l.da === 'leer,text' && l.gewaehlt === id && !l.tippt && weg.da === (id === 'leer' ? 'text' : 'leer') && zurueck.da === 'leer,text', { l, weg, zurueck });
      await loesen();
    }
    // Geschrieben wird im Schild des gewählten Pfeils
    await druck(...await auf('leer', 0.5)); await warteBis(async () => (await lage()).gewaehlt === 'leer', { ms: 4000 }); const vorher = (await lage()).tippt;
    const plus = await P.locator('.edge-label.selected .edge-label-text').boundingBox(); await P.waitForTimeout(500);   // zwei einzelne Tipps, kein Doppeltipp
    await druck(plus.x + plus.width / 2, plus.y + plus.height / 2); await P.locator('.edge-label-input').waitFor({ timeout: 4000 }).catch(() => null);
    await P.keyboard.type('nein'); await P.keyboard.press('Enter');
    pruefe(`K2 ${wer}: ein Klick ins Schild des gewählten Pfeils beschriftet ihn`, !vorher && !!(await warteBis(() => P.locator('.edge-label', { hasText: 'nein' }).count(), { ms: 4000 })));
    if (!finger) { await loesen(); await druck(...await auf('text', 0.5)); pruefe('K3 Maus: ein Klick auf die sichtbare Beschriftung ändert sie sofort (M618)', !!(await warteBis(async () => (await lage()).tippt, { ms: 4000 }))); }
    await ctx.close();
  }
}

/* ═══════════════ N: Wochentage lesen (an jedem Tag der Woche, unabhängig von heute) ═══════════════ */
if (NUR.includes('N')) {
  console.log('\n════ N: „nächster Montag" am Montag ════');
  const b = await build({ entryPoints: [path.join(REPO, 'src/lib/chronoKern.ts')], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent' });
  const { chronoDe, chronoEn } = await import(`data:text/javascript;base64,${Buffer.from(b.outputFiles[0].text).toString('base64')}`);
  const DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']; const EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const falsch = [];
  for (let i = 0; i < 7; i += 1) for (const std of [1, 15]) {
    const ref = new Date(2026, 11, 27 + i, std);   // über den Jahreswechsel
    const lies = (c, t) => { const r = c.parse(t, ref, { forwardDate: true }).findLast((x) => x.start.isCertain('weekday')); return r && [r.start, r.end].filter(Boolean).map((s) => { const d = s.date(); return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(2026, 11, 27 + i)) / 864e5); }).join(); };
    const soll = (c, t, tage) => { const ist = lies(c, t); if (ist !== tage) falsch.push(`${DE[i]} ${std} Uhr: „${t}" → ${ist} statt ${tage}`); };
    const w = DE[i]; const e = EN[i]; const morgen = DE[(i + 1) % 7];
    for (const t of [`nächster ${w}`, `am nächsten ${w}`, `kommenden ${w} 10 Uhr`, `am kommenden ${w}`, `Kommender ${w}`, `nächste Woche ${w}`]) soll(chronoDe, t, '7');
    soll(chronoDe, `Workshop am nächsten ${w} 9:00-12:00`, '7,7'); soll(chronoDe, `Workshop kommenden ${w} 9:00-12:00`, '7,7');
    for (const t of [w, `am ${w}`, `bis ${w}`, `diesen ${w}`]) soll(chronoDe, t, std < 12 ? '0' : '7');   // ohne Uhrzeit gilt Mittag; vorbei = in einer Woche (wie bisher)
    for (const t of [`nächster ${morgen}`, `kommenden ${morgen}`, morgen]) soll(chronoDe, t, '1');
    soll(chronoEn, `next ${e}`, '7'); soll(chronoEn, `this coming ${e} at 9am`, '7'); soll(chronoEn, `on ${e}`, std < 12 ? '0' : '7'); soll(chronoDe, `${w} 17 Uhr`, '0');
  }
  pruefe('N1 „nächster/kommenden <heutiger Tag>" = in einer Woche, der bloße Tag = heute, solange nicht vorbei; morgen bleibt morgen (alle Wochentage, deutsch und englisch)', falsch.length === 0, falsch.slice(0, 6));
}

pruefe('keine Fehler der Seite', fehler.length === 0, fehler.slice(0, 3));
console.log(`\nM621: ${ok} bestanden, ${bad} fehlgeschlagen`);
await browser.close(); app.close(); process.exit(bad ? 1 : 0);
