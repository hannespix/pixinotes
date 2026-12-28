/**
 * M622 — Erst lesen, dann bearbeiten: Eine Auswahl zeigt nur ihren Rand; Leiste, Griffe und Punkte kommen, wenn man sie
 * holt. Gemessen wird am Schirm: was zu sehen ist (Rechteck, Deckkraft), was ein Tipp auslöst, wie viel die Bedienung deckt.
 *
 *   A  Finger, offene Karte (412, 820, 1180): Tipp 1 liest, Tipp 2 schreibt, „Bearbeiten" holt und nimmt die Werkzeuge,
 *      Tipp auf die gedimmte Nachbarkarte springt (und löst dort nichts aus), Tipp ins Leere schließt.
 *   B  Finger, Karten, die nicht aufgehen (Form, Verweis, Rahmen): Rand und ⋮, zweiter Tipp holt die Werkzeuge.
 *   C  Maus (1440): Klick ruhig, Griffe am Kartenrand ohne ⋮ greifbar, Rechtsklick, Esc in zwei Stufen, Tastatur, mehrere.
 *   D  ⋮: Größe in jeder Zoomstufe, neben der Karte, im Bild, in allen drei Designs.
 *   E  Nichts davon steht im gespeicherten Stand oder im Verlauf; nur lesen; Diagramm.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m622`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis, bild, stabil, gespeichert } from './warten.mjs';
import { werkzeugeHolen, werkzeugeWeg } from './werkzeuge.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5622 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M622_NUR ?? 'ABCDE';
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const fehler = [];

/* ═══════════════ Aufbau ═══════════════ */
const absatz = (id, text) => ({ id, type: 'paragraph', content: text });
const nz = (id, x, y, titel, w = 240, h = 200, mehr = {}) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, ...mehr,
  data: { color: 'white', blocks: [{ id: `${id}h`, type: 'heading', props: { level: 2 }, content: titel }, absatz(`${id}t`, 'Ein Satz zum Lesen.'), absatz(`${id}u`, 'Noch ein Satz.')] } });
const form = (id, x, y, text, mehr = {}) => ({ id, type: 'shape', width: 190, height: 90, position: { x, y }, ...mehr, data: { shape: 'process', text, color: '#eef2ff' } });
const kanban = (id, x, y) => ({ id, type: 'kanban', width: 420, height: 300, position: { x, y }, data: { title: 'Aufgaben', cols: ['Offen', 'Fertig'], items: [0, 1, 2].map((i) => ({ id: `${id}k${i}`, text: `Aufgabe ${i}`, col: 0 })) } });
const zeitplan = (id, x, y) => ({ id, type: 'gantt', width: 520, height: 260, position: { x, y }, data: { title: 'Plan', rows: [0, 1, 2].map((i) => ({ id: `${id}v${i}`, name: `Vorgang ${i + 1}`, start: '2026-10-05', end: '2026-10-14' })) } });
const diagramm = (id, x, y) => ({ id, type: 'mermaid', width: 300, height: 320, autoFit: false, position: { x, y }, data: { code: 'flowchart TD\nA[Anfang]-->B[Ende]' } });
const stand = (nodes, mehr = {}) => ({
  boards: [{ id: 'eins', name: 'Alles', comments: [], edges: [], drawings: [], nodes, ...mehr }, { id: 'zwei', name: 'Zweites Board', comments: [], edges: [], drawings: [], nodes: [nz('z1', 0, 0, 'Hier')] }],
  spaces: [{ id: 'b', name: 'Arbeit', projects: [{ id: 'p', name: 'Allgemein', boardIds: ['eins', 'zwei'] }] }], activeId: 'eins', view: 'board',
});
const GROESSE = { pc: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, quer: { width: 1180, height: 820 }, handy: { width: 412, height: 880 } };
async function seite(st, { art = 'pc', design = '', dunkel = false } = {}) {
  const ctx = await browser.newContext({ viewport: GROESSE[art], locale: 'de-DE', hasTouch: art !== 'pc', isMobile: art !== 'pc' });
  await ctx.addInitScript(({ s, ui }) => {
    if (window !== window.top || localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ui }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: { ...s, ui } }));
  }, { s: st, ui: { theme: dunkel ? 'dark' : 'light', ...(design ? { design } : {}) } });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await ruhe(P);
  return { ctx, P };
}
const lage = (P) => P.evaluate(() => getComputedStyle(document.querySelector('.react-flow__viewport')).transform);
const ruhe = (P) => stabil(() => lage(P), { ruhe: 450 });
const kasten = (P, sel) => P.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, mx: r.left + r.width / 2, my: r.top + r.height / 2 }; }, sel);
const karte = (P, id) => kasten(P, `.react-flow__node[data-id="${id}"]`);
const gewaehlt = (P) => P.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.dataset.id));
const offen = (P) => P.evaluate(() => document.querySelector('.pn-focused')?.dataset.id ?? null);
/**
 * Was von der Bedienung wirklich zu SEHEN ist (Rechteck im Bild, Deckkraft aller Vorfahren, sichtbar), nach Art gezählt,
 * dazu die Fläche, die sie vom Schirm nimmt (Bildpunkte im Raster von 4, nichts doppelt gezählt).
 */
const zuSehen = (P) => P.evaluate(() => {
  const da = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.bottom <= 0 || r.left >= innerWidth || r.top >= innerHeight) return false;
    if (!el.checkVisibility({ visibilityProperty: true })) return false;
    let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o > 0.05;
  };
  const alle = (s) => [...document.querySelectorAll(s)].filter(da);
  const arten = { leiste: '.sel-toolbar', diagramm: '.mm-toolbar', groesse: '.react-flow__resize-control.handle', punkte: '.react-flow__node .pn-handle, .react-flow__node .shape-handle, .react-flow__node .frame-handle',
    drehen: '.dreh-knopf', farbe: '.color-dot', knopf: '.karten-knopf > span', fuss: '.focus-nav' };
  const raster = new Set(); const z = {};
  for (const [k, s] of Object.entries(arten)) {
    const els = alle(s); z[k] = els.length;
    for (const e of els) { const r = e.getBoundingClientRect(); for (let x = Math.max(0, r.left); x < Math.min(innerWidth, r.right); x += 4) for (let y = Math.max(0, r.top); y < Math.min(innerHeight, r.bottom); y += 4) raster.add(`${Math.round(x / 4)},${Math.round(y / 4)}`); }
  }
  z.flaeche = raster.size * 16; z.anteil = Math.round((z.flaeche / (innerWidth * innerHeight)) * 1000) / 10;
  z.fussKnoepfe = alle('.focus-nav button').map((b) => (b.getAttribute('aria-label') || b.innerText).trim());
  return z;
});
const ruhig = (z) => !z.leiste && !z.diagramm && !z.groesse && !z.punkte && !z.drehen && !z.farbe;
const cursorDrin = (P, id) => P.evaluate((i) => !!document.activeElement?.closest(`.react-flow__node[data-id="${i}"]`) && document.activeElement.isContentEditable, id);
const inhalt = async (P) => { const s = await gespeichert(P); return JSON.stringify(s.boards.map((b) => b.nodes.map((n) => [n.id, n.type, n.data]))); };
const zeile = (n, z) => console.log(`     ${n}: Bedienung deckt ${z.flaeche} Bildpunkte (${z.anteil} %)`);

/* ═══════════════ A – Finger: offene Karte ═══════════════ */
if (NUR.includes('A')) for (const art of ['handy', 'tablet', 'quer']) {
  console.log(`A – Finger, offene Karte (${GROESSE[art].width} breit)`);
  const { ctx, P } = await seite(stand([nz('a', 0, 0, 'Erste'), nz('b', 300, 0, 'Zweite'), kanban('k', 0, 260), diagramm('d', 460, 260), form('f', 600, 0, 'Schritt')]), { art });
  const T = (x, y) => P.touchscreen.tap(x, y);
  let k = await karte(P, 'a');
  await T(k.mx, k.my);
  await warteBis(async () => (await offen(P)) === 'a'); await ruhe(P);
  let z = await zuSehen(P);
  pruefe('A1 der erste Tipp holt die Notiz nach vorn – nur ihr Rand, keine Leiste, keine Griffe', (await offen(P)) === 'a' && ruhig(z), z);
  pruefe('A2 darunter steht EINE Zeile: blättern und „Bearbeiten"', z.fussKnoepfe.length === 3 && z.fussKnoepfe[1] === 'Bearbeiten', z.fussKnoepfe);
  pruefe('A3 zum Lesen fährt keine Tastatur aus (kein Cursor im Text)', !(await cursorDrin(P, 'a')));
  zeile('nach dem ersten Tipp', z);
  const wenig = z.flaeche;
  const b0 = await kasten(P, '[data-taste="fokus-bearbeiten"]');
  pruefe('A4 „Bearbeiten" ist mit dem Finger zu treffen (≥ 44 hoch) und steht in der Mitte', b0.h >= 43.5 && Math.abs(b0.mx - GROESSE[art].width / 2) < 3, b0);

  await T(b0.mx, b0.my);
  await P.waitForSelector('.sel-toolbar'); await ruhe(P); z = await zuSehen(P);
  const b1 = await kasten(P, '[data-taste="fokus-bearbeiten"]');
  pruefe('A5 „Bearbeiten" holt die Werkzeuge samt Präsentieren, keine Größen-Griffe in der offenen Karte', z.leiste === 1 && !z.groesse && z.fussKnoepfe.some((t) => /räsentieren/.test(t)), z);
  pruefe('A6 … der Knopf bleibt unter dem Finger und sagt „Fertig" (aria-expanded)', Math.abs(b1.mx - b0.mx) < 2 && Math.abs(b1.my - b0.my) < 2 && (await P.getAttribute('[data-taste="fokus-bearbeiten"]', 'aria-expanded')) === 'true' && z.fussKnoepfe.includes('Fertig'), [b0, b1, z.fussKnoepfe]);
  pruefe('A7 mit Werkzeugen ist deutlich mehr verdeckt als beim Lesen', z.flaeche > wenig * 1.25, [wenig, z.flaeche]);
  await T(b1.mx, b1.my); await warteBis(async () => ruhig(await zuSehen(P)));
  pruefe('A8 noch ein Tipp nimmt sie wieder weg', ruhig(await zuSehen(P)));
  await ruhe(P);

  const text = await P.evaluate(() => { const r = [...document.querySelectorAll('.pn-focused [data-content-type="paragraph"]')][0].getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; });
  await T(...text); await warteBis(() => cursorDrin(P, 'a'));
  z = await zuSehen(P);
  pruefe('A9 der zweite Tipp in den Text setzt den Cursor – und holt keine Werkzeuge', (await cursorDrin(P, 'a')) && ruhig(z), z);
  await P.evaluate(() => document.activeElement.blur());

  // Nachbarkarte: dort, wo sie neben der offenen hervorschaut
  const kanteFrei = await P.evaluate(() => { const o = document.querySelector('.pn-focused').getBoundingClientRect(); return innerWidth - o.right; });
  const blick = async (id) => { const n = await karte(P, id); const w = GROESSE[art].width; return n && n.x < w - 40 ? [Math.min(w - 26, n.x + 14), n.y + Math.min(n.h, 560) / 2] : null; };
  const zu = await blick('b');
  if (zu && kanteFrei > 60) {
    await T(...zu); await warteBis(async () => (await offen(P)) === 'b'); await ruhe(P);
    z = await zuSehen(P);
    pruefe('A10 ein Tipp auf die gedimmte Nachbarkarte springt direkt zu ihr – wieder nur lesen', (await offen(P)) === 'b' && ruhig(z) && !(await cursorDrin(P, 'b')) && String(await gewaehlt(P)) === 'b', [await offen(P), z]);
  }
  // Tipp ins Leere
  const leer = await P.evaluate(() => { for (let y = 70; y < innerHeight - 70; y += 14) for (let x = 8; x < innerWidth; x += 14) { const e = document.elementFromPoint(x, y); if (!e?.closest('.react-flow__pane')) continue; if (![...document.querySelectorAll('.react-flow__node')].some((n) => { const r = n.getBoundingClientRect(); return x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6; })) return [x, y]; } return null; });
  if (leer) {
    await T(...leer); await warteBis(async () => !(await offen(P)));
    pruefe('A11 ein Tipp auf die leere Fläche schließt die Karte', !(await offen(P)), leer);
  } else await P.click('.focus-head [aria-label="Zurück zum Board"], .focus-head button');
  await warteBis(async () => !(await offen(P))); await ruhe(P);

  // Kanban: Tipp 2 auf ein Ticket öffnet es
  k = await karte(P, 'k'); await T(k.mx, k.my); await warteBis(async () => (await offen(P)) === 'k'); await ruhe(P);
  z = await zuSehen(P);
  pruefe('A12 Kanban geht ebenso ruhig auf (kein „+ Ticket", kein Präsentieren)', ruhig(z) && z.fussKnoepfe.length === 3, z.fussKnoepfe);
  const tk = await P.evaluate(() => { const r = document.querySelector('.pn-focused .kanban-item').getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; });
  await T(...tk);
  const ticket = await warteBis(() => P.evaluate(() => !!document.querySelector('.ticket-editor, .ticket-modal, [role="dialog"]')), { ms: 4000 });
  pruefe('A13 der zweite Tipp auf ein Ticket öffnet das Ticket, keine Werkzeuge', ticket && !(await zuSehen(P)).leiste);
  await ctx.close();
}
if (NUR.includes('A')) for (const art of ['handy', 'tablet']) {
  console.log(`A – Finger: ein Balken im Zeitplan (${GROESSE[art].width} breit)`);
  const { ctx, P } = await seite(stand([zeitplan('g', 0, 0)]), { art });
  const balken = () => P.evaluate(() => { const r = document.querySelector('[data-id="g"] .gantt-bar').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const zeileDa = () => P.evaluate(() => !!document.querySelector('[data-id="g"] button[title="Vorgang löschen"]'));
  const vor = await inhalt(P);
  await P.touchscreen.tap(...await balken()); await warteBis(async () => (await offen(P)) === 'g'); await ruhe(P);
  pruefe('A14 der erste Tipp auf einen Balken öffnet nur den Zeitplan – keine Bearbeiten-Zeile, nichts verändert', (await offen(P)) === 'g' && !(await zeileDa()) && (await inhalt(P)) === vor);
  await P.touchscreen.tap(...await balken());
  pruefe('A15 der zweite Tipp wählt den Vorgang', !!(await warteBis(zeileDa, { ms: 4000 })));
  await ctx.close();
}
if (NUR.includes('A')) for (const [typ, data, bearbeitet] of [
  ['week', { title: 'Plan', entries: [] }, '.week-pop'], ['calendar', {}, '.cal-dayedit'], ['sheet', { title: 'Tabelle', cells: { A1: 'x' } }, 'td input, td textarea']]) {
  console.log(`A – Finger: der Tipp, der öffnet, tut in der Karte nichts (${typ})`);
  const { ctx, P } = await seite(stand([{ id: 'm', type: typ, width: 560, height: 420, position: { x: 0, y: 0 }, data }]), { art: 'tablet' });
  const auf = (q) => P.evaluate((q) => !!document.querySelector(q), q);
  const vor = await inhalt(P); const k = await karte(P, 'm');
  await P.touchscreen.tap(k.mx, k.my); await warteBis(async () => (await offen(P)) === 'm'); await ruhe(P);
  pruefe('A16 die Karte steht vorn, nichts ist angelegt, kein Feld offen', (await offen(P)) === 'm' && !(await auf(bearbeitet)) && (await inhalt(P)) === vor, await inhalt(P));
  const n = await karte(P, 'm'); await P.touchscreen.tap(n.mx, n.my);
  pruefe('A17 der zweite Tipp wirkt (Eintrag, Tag, Zelle)', !!(await warteBis(() => auf(bearbeitet), { ms: 4000 })));
  await ctx.close();
}
if (NUR.includes('A')) {
  console.log('A – Maus: ein Klick neben die offene Karte schließt wie bisher');
  const { ctx, P } = await seite(stand([nz('a', 0, 0, 'Erste'), nz('b', 270, 0, 'Zweite')]), { art: 'pc' });
  let k = await karte(P, 'a'); await P.mouse.dblclick(k.x + k.w / 2, k.y + 4); await warteBis(async () => (await offen(P)) === 'a'); await ruhe(P);
  k = await karte(P, 'b'); await P.mouse.click(Math.min(1380, k.x + 60), k.y + k.h / 2);
  await warteBis(async () => (await offen(P)) !== 'a');
  pruefe('A18 auch auf einer gedimmten Nachbarkarte – kein Sprung', !(await offen(P)) && !(await cursorDrin(P, 'b')), await offen(P));
  await ctx.close();
}
if (NUR.includes('A')) for (const art of ['handy', 'tablet', 'quer']) {
  console.log(`A – Finger: von der offenen Karte zu Größe und Verbinden (${GROESSE[art].width} breit)`);
  // 2000 breit: herausgezoomt ist das Board sehr klein – die Karte muss dafür nah heran
  const { width, height } = GROESSE[art];
  for (const id of ['a', 'k']) {
    const { ctx, P } = await seite(stand([nz('a', 0, 0, 'Erste'), nz('b', 2000, 1500, 'Weit weg'), kanban('k', 300, 0)]), { art });
    let k = await karte(P, id); await P.touchscreen.tap(k.mx, k.my); await warteBis(async () => (await offen(P)) === id); await ruhe(P);
    await werkzeugeHolen(P); await ruhe(P);
    const kn = await kasten(P, '[data-taste="groesse-pfeile"]');
    pruefe(`A19 (${id}) „Größe, Pfeile" steht ganz sichtbar in der Leiste, mit dem Finger zu treffen`, !!kn && kn.x >= 0 && kn.x + kn.w <= width && kn.h >= 34, kn);
    await P.touchscreen.tap(kn.mx, kn.my);
    await warteBis(async () => { const j = await zuSehen(P); return j.leiste && j.groesse === 4; }, { ms: 4000 }); await ruhe(P);
    const z = await zuSehen(P); k = await karte(P, id);
    pruefe(`A20 (${id}) … die Karte ist zu, gewählt, ganz im Bild – mit Leiste, Griffen und ＋`, !(await offen(P)) && String(await gewaehlt(P)) === id && z.leiste === 1 && z.groesse === 4 && z.punkte === 4
      && k.x >= 0 && k.y >= 0 && k.x + k.w <= width && k.y + k.h <= height && (id !== 'a' || z.drehen === 1), [k, z]);
    const frei = await P.evaluate((id) => [...document.querySelectorAll(`[data-id="${id}"] .react-flow__resize-control.handle, [data-id="${id}"] .pn-handle`)].filter((e) => {
      const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === t || e.contains(t); }).length, id);
    pruefe(`A21 (${id}) … jeder der acht Griffe liegt frei unter dem Finger`, frei === 8, frei);
    // Ein Zug an der unteren rechten Ecke ändert die Größe
    const g = await kasten(P, `[data-id="${id}"] .react-flow__resize-control.bottom.right`);
    const breit = async () => (await gespeichert(P)).boards[0].nodes.find((n) => n.id === id).width;
    const w0 = await breit(); const c = await ctx.newCDPSession(P);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g.mx, y: g.my }] });
    for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g.mx - i * 5, y: g.my - i * 2 }] }); await P.waitForTimeout(16); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    pruefe(`A22 (${id}) … und ein Zug an der Ecke ändert die Größe`, !!(await warteBis(async () => (await breit()) < w0 - 5, { ms: 4000 })), [w0, await breit()]);
    await ctx.close();
  }
  const l = await seite(stand([nz('a', 0, 0, 'Erste')], { geteiltRolle: 'lesen' }), { art });
  const k = await karte(l.P, 'a'); await l.P.touchscreen.tap(k.mx, k.my); await warteBis(async () => (await offen(l.P)) === 'a'); await ruhe(l.P);
  await werkzeugeHolen(l.P); await l.P.waitForSelector('.sel-toolbar');
  pruefe('A23 nur zum Lesen geteilt: kein Weg zu Größe und Pfeilen', (await l.P.locator('[data-taste="groesse-pfeile"]').count()) === 0);
  await l.ctx.close();
}
if (NUR.includes('A')) {
  console.log('A – Finger: der Sprung löst in der Zielkarte nichts aus');
  const { ctx, P } = await seite(stand([nz('a', 0, 0, 'Erste'), kanban('k', 270, 0)]), { art: 'quer' });
  const T = (x, y) => P.touchscreen.tap(x, y);
  const vor = await inhalt(P);
  let k = await karte(P, 'a'); await T(k.mx, k.my); await warteBis(async () => (await offen(P)) === 'a'); await ruhe(P);
  k = await karte(P, 'k');
  const x = Math.min(1150, k.x + 60); const y = k.y + k.h * 0.4;
  await T(x, y); await T(x, y);   // Doppeltipp: der zweite träfe schon die aufgehende Karte
  await warteBis(async () => (await offen(P)) === 'k'); await ruhe(P);
  pruefe('A14 Doppeltipp auf ein gedimmtes Kanban: es steht vorn, kein Ticket ist offen, nichts ist verschoben',
    (await offen(P)) === 'k' && !(await P.evaluate(() => !!document.querySelector('.ticket-editor, .ticket-modal, [role="dialog"]'))) && (await inhalt(P)) === vor, await offen(P));
  await ctx.close();
}

/* ═══════════════ B – Finger: Karten, die nicht aufgehen ═══════════════ */
if (NUR.includes('B')) for (const art of ['handy', 'tablet']) {
  console.log(`B – Finger: Form, Verweis, Rahmen (${GROESSE[art].width} breit)`);
  const { ctx, P } = await seite(stand([form('f', 0, 0, 'Schritt eins'), form('g', 260, 0, 'Schritt zwei'), { id: 'p', type: 'portal', width: 200, height: 150, position: { x: 0, y: 160 }, data: { boardId: 'zwei' } },
    { id: 'r', type: 'frame', width: 240, height: 200, position: { x: 230, y: 180 }, data: { title: 'Rahmen' } }]), { art });
  const T = (x, y) => P.touchscreen.tap(x, y);
  const stelle = { f: async () => { const k = await karte(P, 'f'); return [k.mx, k.my]; }, p: async () => { const k = await karte(P, 'p'); return [k.x + 8, k.y + 8]; }, r: async () => { const k = await kasten(P, '.frame-head'); const r = await karte(P, 'r'); return [Math.min(k.x + k.w - 6, r.mx), k.my]; } };
  for (const id of ['f', 'p', 'r']) {
    await T(...await stelle[id]()); await warteBis(async () => String(await gewaehlt(P)) === id && (await zuSehen(P)).knopf === 1); await bild(P, 4);
    let z = await zuSehen(P);
    const n = await karte(P, id); const kn = await kasten(P, '.karten-knopf'); const { width, height } = GROESSE[art];
    pruefe(`B1 ${id}: erster Tipp – Rand und ⋮, sonst nichts`, String(await gewaehlt(P)) === id && z.knopf === 1 && ruhig(z), z);
    pruefe(`B2 ${id}: ⋮ ist 44 groß, ganz im Bild und liegt nicht auf der Karte`, kn.w >= 43.5 && kn.h >= 43.5 && kn.x >= 0 && kn.x + kn.w <= width && kn.y >= 0 && kn.y + kn.h <= height
      && !(kn.x + 4 < n.x + n.w && kn.x + kn.w - 4 > n.x && kn.y + 4 < n.y + n.h && kn.y + kn.h - 4 > n.y), [n, kn]);
    // Doppeltipp-Abstand abwarten: Hier zählt ein zweiter, eigener Tipp
    await P.waitForTimeout(450);
    await T(...await stelle[id]()); await warteBis(async () => (await zuSehen(P)).groesse > 0, { ms: 4000 });
    z = await zuSehen(P);
    pruefe(`B3 ${id}: der zweite Tipp holt Leiste und Griffe`, z.leiste === 1 && z.groesse > 0, z);
    const auf = await kasten(P, '.karten-knopf'); await T(auf.mx, auf.my); await warteBis(async () => ruhig(await zuSehen(P)));
    pruefe(`B4 ${id}: ⋮ nimmt sie wieder weg`, ruhig(await zuSehen(P)));
    const kk = await kasten(P, '.karten-knopf'); await T(kk.mx, kk.my); await P.waitForSelector('.sel-toolbar', { timeout: 4000 }).catch(() => {});
    pruefe(`B5 ${id}: … und holt sie`, (await zuSehen(P)).leiste === 1);
  }
  // Die nächste Karte beginnt wieder ruhig
  await T(...await stelle.f()); await warteBis(async () => String(await gewaehlt(P)) === 'f'); await bild(P, 4);
  pruefe('B6 die nächste angetippte Karte ist wieder ruhig', ruhig(await zuSehen(P)), await zuSehen(P));
  // Knopf in der Karte: wirkt beim ersten Tipp
  const o = await kasten(P, '.react-flow__node[data-id="p"] .portal-open');
  await T(o.mx, o.my);
  pruefe('B7 „Öffnen" im Verweis wirkt beim ersten Tipp', await warteBis(() => P.evaluate(() => !!document.querySelector('.react-flow__node[data-id="z1"]')), { ms: 5000 }));
  await ctx.close();
}

/* ═══════════════ C – Maus ═══════════════ */
if (NUR.includes('C')) {
  console.log('C – Maus');
  const { ctx, P } = await seite(stand([nz('a', 0, 0, 'Erste'), nz('b', 420, 0, 'Zweite'), form('f', 0, 300, 'Schritt'), form('g', 420, 320, 'Ziel')]));
  let k = await karte(P, 'a');
  const mitte = async (id) => { const n = await karte(P, id); await P.mouse.click(n.mx, n.my); };
  const text = async (id) => { const r = await kasten(P, `.react-flow__node[data-id="${id}"] [data-content-type="paragraph"]`); return [r.x + 20, r.my]; };
  await P.mouse.move(k.mx, k.my, { steps: 3 }); await P.waitForTimeout(400);   // so lange, dass eine verzögerte Einblendung da wäre
  pruefe('C1 mit der Maus auf einer Karte lesen: keine Punkte, kein Farbpunkt', ruhig(await zuSehen(P)), await zuSehen(P));
  await P.mouse.click(...await text('a')); await P.waitForSelector('.karten-knopf'); await warteBis(() => cursorDrin(P, 'a'));
  let z = await zuSehen(P);
  pruefe('C2 ein Klick: nur Rand und ⋮ – und der Cursor steht im Text', z.knopf === 1 && ruhig(z) && (await cursorDrin(P, 'a')), z);
  zeile('nach dem Klick', z);
  await P.keyboard.type('xyz');
  pruefe('C3 … Schreiben geht sofort', await warteBis(() => P.evaluate(() => document.querySelector('.react-flow__node[data-id="a"]').innerText.includes('xyz'))));
  await mitte('b'); await warteBis(async () => String(await gewaehlt(P)) === 'b'); await bild(P, 4);
  pruefe('C4 die nächste Karte: wieder ruhig', ruhig(await zuSehen(P)), await zuSehen(P));

  // Kartenrand
  k = await karte(P, 'b');
  await P.mouse.move(k.x + k.w - 4, k.y + 60, { steps: 4 });
  await warteBis(async () => (await zuSehen(P)).groesse === 4); z = await zuSehen(P);
  pruefe('C5 am Kartenrand stehen Größe, Punkte, Drehknopf und Farbpunkt da – ohne ⋮, ohne Leiste', z.groesse === 4 && z.punkte === 4 && z.drehen === 1 && z.farbe === 1 && !z.leiste, z);
  await P.mouse.move(k.mx, k.my, { steps: 4 }); await warteBis(async () => ruhig(await zuSehen(P)));
  pruefe('C6 zurück in der Mitte ist die Karte wieder ruhig', ruhig(await zuSehen(P)), await zuSehen(P));
  // Größe in einem Zug, ohne Umweg – auch wer schnell zugreift
  await P.mouse.move(k.x + k.w, k.y + k.h); await P.mouse.down(); await P.mouse.move(k.x + k.w + 60, k.y + k.h + 40, { steps: 5 }); await P.mouse.up();
  await warteBis(async () => (await karte(P, 'b')).w > k.w + 40);
  pruefe('C7 Größe ändern an der Ecke: in einem Zug, ohne ⋮', (await karte(P, 'b')).w > k.w + 40, [k.w, (await karte(P, 'b')).w]);
  // Verbinden von einer NICHT gewählten Karte
  k = await karte(P, 'a'); const zielB = await karte(P, 'b');
  await P.mouse.move(k.mx, k.my); await P.mouse.move(k.x + k.w, k.my, { steps: 5 }); await P.mouse.down(); await P.mouse.move(zielB.x + 30, zielB.my, { steps: 8 }); await P.mouse.up();
  pruefe('C8 Verbinden vom Kartenrand: in einem Zug, auch von einer nicht gewählten Karte', await warteBis(() => P.evaluate(() => document.querySelectorAll('.react-flow__edge').length === 1)));
  await P.keyboard.press('Escape');

  // ⋮, Esc in zwei Stufen
  await mitte('f'); await P.waitForSelector('.karten-knopf'); await P.click('.karten-knopf'); await warteBis(async () => { const j = await zuSehen(P); return j.leiste && j.groesse === 4; }, { ms: 4000 });
  z = await zuSehen(P);
  pruefe('C9 ⋮ holt Leiste, Griffe und Punkte', z.leiste === 1 && z.groesse === 4 && z.punkte >= 4, z);
  zeile('mit Werkzeugen', z);
  await P.keyboard.press('Escape'); await warteBis(async () => !(await zuSehen(P)).leiste);
  await P.mouse.move(5, 400); await bild(P, 4);
  pruefe('C10 Esc nimmt erst die Werkzeuge …', !(await zuSehen(P)).leiste && String(await gewaehlt(P)) === 'f', await gewaehlt(P));
  await P.keyboard.press('Escape'); await warteBis(async () => !(await gewaehlt(P)).length);
  pruefe('C11 … dann die Auswahl', !(await gewaehlt(P)).length, await gewaehlt(P));

  // Rechtsklick
  k = await karte(P, 'f'); await P.mouse.click(k.mx, k.my, { button: 'right' });
  await P.waitForSelector('.sel-menu-fixed', { timeout: 4000 }).catch(() => {});
  pruefe('C12 Rechtsklick auf eine Karte: Menü und Leiste sind sofort da', (await P.locator('.sel-menu-fixed').count()) > 0 && (await zuSehen(P)).leiste === 1 && String(await gewaehlt(P)) === 'f');
  await P.keyboard.press('Escape'); await warteBis(async () => !(await P.locator('.sel-menu-fixed').count()));
  pruefe('C13 Esc schließt zuerst das Menü, die Leiste bleibt', (await zuSehen(P)).leiste === 1);

  // Mit den Werkzeugen arbeiten: Untermenü bleibt offen, Farbe greift
  await P.click('.sel-toolbar [data-taste="form-farbe"], .sel-toolbar button[aria-label*="Form"], .sel-toolbar button[aria-label*="Farbe"]'); await P.waitForTimeout(500);   // steht es nach einer halben Sekunde noch?
  pruefe('C14 ein Untermenü der Leiste bleibt offen', (await P.locator('.sel-menu-fixed').count()) > 0 && (await zuSehen(P)).leiste === 1);
  await P.keyboard.press('Escape'); await P.keyboard.press('Escape');

  // Tastatur: ruhige Auswahl, ⋮ ist ein echter Knopf
  // Der eigene Klick auf ⋮ öffnet die Leiste – keine Sprechblase darüber, bis die Maus den Knopf verlassen hat
  await mitte('g'); await P.waitForSelector('.karten-knopf'); await P.waitForTimeout(300);
  const tipp = () => P.locator('.tipbox').count();
  k = await kasten(P, '.karten-knopf'); await P.mouse.move(k.mx, k.my); await P.waitForTimeout(150); await P.mouse.down(); await P.mouse.up();
  await P.waitForSelector('.sel-toolbar'); await P.mouse.move(k.mx + 2, k.my + 2, { steps: 3 }); await P.waitForTimeout(900);
  pruefe('C14a nach dem Klick auf ⋮ steht kein Hinweis über der Leiste', (await tipp()) === 0);
  await P.mouse.move(k.mx, k.my + 90, { steps: 3 }); k = await kasten(P, '.karten-knopf'); await P.mouse.move(k.mx, k.my, { steps: 3 });
  pruefe('C14b … wer später wieder darauf zeigt, bekommt ihn', !!(await warteBis(async () => (await tipp()) === 1, { ms: 3000 })));
  await P.mouse.move(k.mx, k.my + 90); await werkzeugeWeg(P);
  await mitte('g'); await P.waitForSelector('.karten-knopf');
  await P.focus('.karten-knopf'); await P.keyboard.press('Enter'); await P.waitForSelector('.sel-toolbar');
  pruefe('C15 ⋮ geht mit der Tastatur (Enter) und meldet aria-expanded', (await P.getAttribute('.karten-knopf', 'aria-expanded')) === 'true');
  await P.focus('.sel-toolbar button'); await P.keyboard.press('Escape'); await warteBis(async () => !(await P.locator('.sel-toolbar').count()));
  pruefe('C16 Esc aus der Leiste: der Tastatur-Fokus steht wieder auf ⋮', await P.evaluate(() => document.activeElement?.classList.contains('karten-knopf')));
  const zahl = () => P.locator('.react-flow__node').count(); const vorher = await zahl();
  await P.keyboard.press('Control+d'); await warteBis(async () => (await zahl()) === vorher + 1);
  pruefe('C17 Strg+D wirkt auf die ruhige Auswahl', (await zahl()) === vorher + 1 && !(await zuSehen(P)).leiste);
  await P.keyboard.press('Delete'); await warteBis(async () => (await zahl()) === vorher);
  pruefe('C18 Entf ebenso', (await zahl()) === vorher);

  // Mehrere
  await mitte('f'); k = await karte(P, 'g'); await P.keyboard.down('Shift'); await P.mouse.click(k.mx, k.my); await P.keyboard.up('Shift');
  await warteBis(async () => (await gewaehlt(P)).length === 2 && (await zuSehen(P)).leiste === 1);
  z = await zuSehen(P);
  pruefe('C19 zwei gewählte Karten: die Leiste steht sofort da, ohne ⋮', z.leiste === 1 && z.knopf === 0, z);
  await P.keyboard.press('Escape'); await warteBis(async () => !(await gewaehlt(P)).length);
  await P.mouse.click(8, 450); await P.keyboard.press('Control+a'); await warteBis(async () => (await gewaehlt(P)).length === 4);
  pruefe('C20 Strg+A ebenso', (await zuSehen(P)).leiste === 1);
  await P.keyboard.press('Escape'); await warteBis(async () => !(await gewaehlt(P)).length);
  pruefe('C21 ein Esc löst die Auswahl mehrerer', !(await gewaehlt(P)).length);

  // Drehen vom Rand her
  await mitte('b'); k = await karte(P, 'b'); await P.mouse.move(k.x + k.w - 4, k.y + 30, { steps: 3 }); await warteBis(async () => (await zuSehen(P)).drehen === 1);
  const dk = await kasten(P, '.dreh-knopf'); await P.mouse.move(dk.mx, dk.my, { steps: 6 }); await bild(P, 4);
  pruefe('C22 der Drehknopf bleibt auf dem Weg zu ihm stehen', (await zuSehen(P)).drehen === 1);
  await P.mouse.down(); await P.mouse.move(dk.mx + 60, dk.my + 90, { steps: 6 }); await P.mouse.up();
  pruefe('C23 Drehen greift', await warteBis(async () => (await gespeichert(P)).boards[0].nodes.find((n) => n.id === 'b').winkel));
  await ctx.close();
}

/* ═══════════════ D – der Knopf ═══════════════ */
if (NUR.includes('D')) for (const design of ['', 'pixel', 'agency']) {
  const { ctx, P } = await seite(stand([form('f', 0, 0, 'Schritt'), form('g', 500, 300, 'Ziel')]), { design, dunkel: design === 'agency' });
  let k = await karte(P, 'f'); await P.mouse.click(k.mx, k.my); await P.waitForSelector('.karten-knopf');
  const masse = [];
  for (const [n, delta] of [['Start', 0], ['weit', 2400], ['nah', -4200]]) {
    if (delta) { k = await karte(P, 'f'); await P.mouse.move(k.mx, k.my); await P.keyboard.down('Control'); for (let i = 0; i < 24; i += 1) await P.mouse.wheel(0, delta / 24); await P.keyboard.up('Control'); await ruhe(P); await bild(P, 4); }
    k = await karte(P, 'f'); const b = await kasten(P, '.karten-knopf'); const sichtbar = k.x < 1440 && k.x + k.w > 0;
    masse.push({ n, w: Math.round(b.w), h: Math.round(b.h), imBild: b.x >= 0 && b.x + b.w <= 1440 && b.y >= 0 && b.y + b.h <= 900, daneben: k.w > 1200 || b.x >= k.x + k.w || b.y + b.h <= k.y || b.x + b.w <= k.x, sichtbar });
  }
  pruefe(`D1 ⋮ ist in jeder Zoomstufe 28 × 28, im Bild und neben der Karte (${design || 'klassisch'})`, masse.every((m) => m.w === 28 && m.h === 28 && m.imBild && m.daneben), masse);
  await ctx.close();
}

/* ═══════════════ E – Stand, nur lesen, Diagramm ═══════════════ */
if (NUR.includes('E')) {
  console.log('E – Stand, nur lesen, Diagramm');
  const { ctx, P } = await seite(stand([form('f', 0, 0, 'Schritt'), diagramm('d', 360, 0)]));
  let k = await karte(P, 'f'); await P.mouse.click(k.mx, k.my); await P.waitForSelector('.karten-knopf');
  await gespeichert(P); const vor = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  await P.click('.karten-knopf'); await P.waitForSelector('.sel-toolbar'); await P.click('.karten-knopf');
  await warteBis(async () => !(await P.locator('.sel-toolbar').count())); await gespeichert(P);
  const ohneWahl = (s) => JSON.stringify(JSON.parse(s).state.boards.map((b) => b.nodes.map(({ selected, measured, ...n }) => n)));
  pruefe('E1 Werkzeuge holen und wegnehmen ändert den Stand nicht', ohneWahl(await P.evaluate(() => localStorage.getItem('pixinotes-board'))) === ohneWahl(vor) && !(await P.evaluate(() => localStorage.getItem('pixinotes-board'))).includes('werkzeug'));
  pruefe('E2 … und ist kein Schritt für „Rückgängig"', await P.evaluate(() => { const b = document.querySelector('[aria-label^="Rückgängig"]'); return !b || b.disabled || b.getAttribute('aria-disabled') === 'true'; }));

  // Diagramm: erster Klick ruhig, Klick auf einen Schritt im gewählten Diagramm bearbeitet ihn
  await P.waitForSelector('.react-flow__node[data-id="d"] g.node', { timeout: 20000 });
  const s = await kasten(P, '.react-flow__node[data-id="d"] g.node');
  await P.mouse.click(s.mx, s.my); await P.waitForSelector('.karten-knopf'); await bild(P, 4);
  let z = await zuSehen(P);
  pruefe('E3 Klick ins Diagramm: keine Leiste über und keine unter ihm', ruhig(z) && z.knopf === 1, z);
  await P.waitForTimeout(500);   // kein Doppelklick (der öffnet das Umbenennen)
  await P.mouse.click(s.mx, s.my); await P.waitForSelector('.mm-toolbar', { timeout: 4000 }).catch(() => {});
  pruefe('E4 ein weiterer Klick auf einen Schritt holt die Leiste für ihn', (await P.locator('.mm-toolbar').innerText().catch(() => '')).includes('Umbenennen'));
  await ctx.close();

  const g = await seite(stand([form('f', 0, 0, 'Schritt'), form('g', 300, 0, 'Fest', { fest: true })], { geteiltRolle: 'lesen' }));
  k = await karte(g.P, 'f'); await g.P.mouse.click(k.mx, k.my);
  const da = await g.P.waitForSelector('.karten-knopf', { timeout: 3000 }).catch(() => null);
  pruefe('E5 in einem Board nur zum Lesen heißt der Knopf „Mehr" (oder es gibt ihn nicht)', !da || (await da.getAttribute('aria-label')) === 'Mehr');
  await g.ctx.close();
}

pruefe('keine Fehler auf der Seite', fehler.length === 0, fehler.slice(0, 3));
console.log(`${ok} bestanden, ${bad} durchgefallen`);
await browser.close(); app.close();
process.exit(bad ? 1 : 0);
