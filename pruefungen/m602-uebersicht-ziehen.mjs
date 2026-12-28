/**
 * M602 — Übersicht: Kacheln überall greifen, am Finger nach kurzem Halten; verschobene Karten sichtbar im Ziel-Board.
 *
 * Fehlerbericht: „Die einzelnen Cards kann man manchmal schwer verschieben. Wenn man ganz oben auf den Rand tippt, kann
 * man das Drag and Drop benutzen. Wenn man auf die Schrift tippt oder so, geht es nicht. Und wenn Karten verschoben
 * wurden von einem in ein anderes Board, dann scheinen sie manchmal nicht richtig, also unsichtbar."
 *
 *   A  Maus: Ziehen startet auf Rand, Titel, Zeile darunter und Vorschau; Klick (auch mit Zucken) öffnet, Klick auf eine
 *      Mini-Karte öffnet das Board, der ⋯-Knopf öffnet sein Menü, Ziehen markiert keinen Text.
 *   B  Finger (Tablet): Halten + Ziehen an Titel, Zeile und Vorschau verschiebt; Tipp öffnet; Wischen über eine Kachel
 *      schwenkt die Übersicht (und verschiebt nichts); ein zweiter Finger bricht den Zug ab, nichts bleibt hängen;
 *      die verschobene Kachel steht sichtbar im Ziel-Projekt.
 *   C  Handy (schmal): senkrechtes Wischen über die Kacheln rollt; Halten + Ziehen ordnet um.
 *   L  Alle drei Looks hell und dunkel: Maus am Titel und Finger an der Vorschau ziehen.
 *   D  Karte in ein anderes Board (Auswahl → In Board verschieben): im Ziel-Board sichtbar im Bild, mit allen Feldern,
 *      ohne fremden `parentId`; Strg+Z holt sie zurück; nach Neuladen weiter sichtbar; Rahmen samt Karte; eine Karte mit
 *      Elternknoten aus dem alten Board.
 *   V  (PN_IDEEN=<ordner>) Video: Kachel am Finger ziehen und öffnen; Bilder vom Ziel-Board.
 *
 * `PN_DIST=<alter Build>` zeigt den Stand davor (rot).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m602`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, statSync, copyFileSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis, bild, gespeichert, ansichtRuhig } from './warten.mjs';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const IDEEN = process.env.PN_IDEEN ?? '';
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);
const PORT = 5000 + 602 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

/* ── Stand: sechs Boards in zwei Projekten; Alpha trägt eine weit entfernte Karte, einen Rahmen und ein Kind ── */
const notiz = (id, x, y, text, mehr = {}) => ({ id, type: 'note', position: { x, y }, width: 240, height: 140, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] }, ...mehr });
const brd = (id, name, extra = []) => ({ id, name, edges: [], drawings: [], comments: [], nodes: [notiz(`${id}1`, 0, 0, `${name} eins`), notiz(`${id}2`, 320, 60, `${name} zwei`), notiz(`${id}3`, 640, 0, `${name} drei`), ...extra] });
const ALPHA_EXTRA = [
  notiz('weit', 2600, 1800, 'Weit draußen', { angelegt: 1700000000000, geaendert: 1700000000500 }),
  { id: 'r', type: 'frame', position: { x: 0, y: 500 }, width: 560, height: 320, data: { name: 'Rahmen' } },
  notiz('rk', 40, 580, 'Im Rahmen'),
  // Ein Kind mit Elternknoten (so kommen Karten aus Importen): Lage relativ zum Rahmen
  notiz('kind', 300, 60, 'Kind des Rahmens', { parentId: 'r' }),
];
const BOARDS = () => [brd('a', 'Alpha', ALPHA_EXTRA), brd('b', 'Beta'), brd('c', 'Gamma'), brd('d', 'Delta'), brd('e', 'Epsilon'), brd('f', 'Zeta')];
const SPACES = [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Eins', boardIds: ['a', 'b', 'c'] }, { id: 'p2', name: 'Zwei', boardIds: ['d', 'e', 'f'] }] }];

async function seite({ breite = 1440, hoehe = 900, finger = false, design = 'klassisch', theme = 'light', view = 'overview', activeId = 'a', video = null } = {}) {
  const ctx = await browser.newContext({
    locale: 'de-DE', viewport: { width: breite, height: hoehe }, hasTouch: finger, isMobile: finger, colorScheme: theme, serviceWorkers: 'block',
    ...(video ? { recordVideo: { dir: video, size: { width: breite, height: hoehe } } } : {}),
  });
  await ctx.addInitScript(([bs, sp, o]) => {
    try { if (window !== window.top) return; } catch { return; }
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ ui: { design: o.design, theme: o.theme }, navLinks: false }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: { boards: bs, spaces: sp, activeId: o.activeId, view: o.view } }));
  }, [BOARDS(), SPACES, { design, theme, view, activeId }]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  if (view === 'overview') await uebersichtDa(P); else { await P.waitForSelector('.react-flow__node'); await ansichtRuhig(P); }
  const cdp = await ctx.newCDPSession(P);
  return { ctx, P, cdp };
}
const uebersichtDa = async (P) => {
  await P.waitForSelector('.ov-canvas .react-flow__node-ovBoard');
  const h = P.locator('.ov-mode button', { hasText: 'Hierarchie' });
  if (await h.count() && !(await h.getAttribute('class'))?.includes('on')) await h.click();
  await P.waitForSelector('.ov-canvas .react-flow__node-ovBoard');
  // Erst nach dem ersten Einpassen gleiten die Kacheln (`ov-weich`, 450 ms) — vorher sprängen gemessene Lagen noch
  await P.waitForSelector('.ov-canvas.ov-weich');
  await stabil(P);
};
/** Lage aller Kacheln ruht (Gleiten nach einem Ablegen ist fertig) */
const stabil = async (P) => {
  let alt = ''; let seit = Date.now();
  await warteBis(async () => {
    const jetzt = await P.evaluate(() => [...document.querySelectorAll('.ov-canvas .react-flow__node')].map((n) => { const r = n.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}`; }).join('|') + document.querySelector('.ov-canvas .react-flow__viewport')?.style.transform);
    if (jetzt !== alt) { alt = jetzt; seit = Date.now(); return false; }
    return Date.now() - seit > 250;
  }, { ms: 8000 });
};
const reihe = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.spaces[0].projects.map((p) => p.boardIds.join('')).join('/'));
const kachel = (P, name) => P.locator('.ov-canvas .react-flow__node-ovBoard', { hasText: name }).first();
const TEILE = { rand: '.ovc-tile', titel: '.ov-board-name', zeile: '.ov-board-meta', vorschau: '.ov-minimap' };
/** Griffpunkt eines Teils der Kachel (Rand: 3 Punkte unter der Oberkante) */
const punkt = async (P, name, teil) => {
  const b = await kachel(P, name).locator(TEILE[teil]).boundingBox();
  return { x: b.x + b.width / 2, y: teil === 'rand' ? b.y + 3 : b.y + b.height / 2 };
};
const zielPunkt = async (P, name) => { const b = await kachel(P, name).boundingBox(); return { x: b.x + 30, y: b.y + 30 }; };
const offen = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.view);
const zurUebersicht = async (P) => {
  await P.locator('[data-taste="uebersicht"]').first().click();
  await uebersichtDa(P);
};
const vp = (P) => P.evaluate(() => document.querySelector('.ov-canvas .react-flow__viewport')?.style.transform ?? '');
/** Hat sich während des Zugs eine Kachel gehoben (Klasse `dragging`)? — die Seite schreibt es je Bild mit */
const hebenBeobachten = (P) => P.evaluate(() => {
  window.__gehoben = 0;
  const f = () => { if (document.querySelector('.ov-canvas .react-flow__node-ovBoard.dragging')) window.__gehoben += 1; if (window.__hebenAn !== false) requestAnimationFrame(f); };
  window.__hebenAn = true; requestAnimationFrame(f);
});
const gehoben = (P) => P.evaluate(() => { window.__hebenAn = false; return window.__gehoben; });

async function mausZug(P, von, nach) {
  await P.mouse.move(von.x, von.y);
  await P.mouse.down();
  for (let i = 1; i <= 16; i += 1) await P.mouse.move(von.x + (nach.x - von.x) * i / 16, von.y + (nach.y - von.y) * i / 16);
  await P.mouse.up();
}
const finger = (cdp) => ({
  auf: (p, id = 1) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id }] }),
  zu: (pts) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i + 1 })) }),
  zwei: (p1, p2) => cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p1.x, y: p1.y, id: 1 }, { x: p2.x, y: p2.y, id: 2 }] }),
  los: () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }),
});
/** Finger: aufsetzen, `halten` ms ruhig halten, in Schritten zum Ziel, loslassen */
async function fingerZug(P, cdp, von, nach, { halten = 420, schritte = 16 } = {}) {
  const f = finger(cdp);
  await f.auf(von);
  // M585 bewusst fest: das Halten IST die Geste (Schwelle 260 ms) — gemessen wird, dass danach gezogen wird
  if (halten) await P.waitForTimeout(halten);
  for (let i = 1; i <= schritte; i += 1) { await f.zu([{ x: von.x + (nach.x - von.x) * i / schritte, y: von.y + (nach.y - von.y) * i / schritte }]); await bild(P, 1); }
  await f.los();
}
const tipp = async (P, cdp, p) => { const f = finger(cdp); await f.auf(p); await f.los(); };
/** Liegt das Element ganz (bzw. großteils) im Bild der Fläche und ist es sichtbar gezeichnet? */
const imBild = (P, sel, flaeche = '.react-flow') => P.evaluate(([s, fl]) => {
  const el = document.querySelector(s); const k = document.querySelector(fl)?.getBoundingClientRect();
  if (!el || !k) return { da: !!el };
  const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
  const breit = Math.max(0, Math.min(r.right, k.right) - Math.max(r.left, k.left));
  const hoch = Math.max(0, Math.min(r.bottom, k.bottom) - Math.max(r.top, k.top));
  const anteil = r.width && r.height ? (breit * hoch) / (r.width * r.height) : 0;
  return { da: true, anteil: Math.round(anteil * 100) / 100, sichtbar: cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.5 && r.width > 4 };
}, [sel, flaeche]);

/* ═══════════════════════ A: Maus ═══════════════════════ */
if (will('A')) {
  console.log('\n════ A: Maus ════');
  const { ctx, P } = await seite();
  for (const teil of ['rand', 'titel', 'zeile', 'vorschau']) {
    const vor = await reihe(P);
    const von = await punkt(P, 'Gamma', teil);
    const nach = await zielPunkt(P, 'Epsilon');
    await hebenBeobachten(P);
    await mausZug(P, von, nach);
    const n = await gehoben(P);
    const r = await warteBis(async () => { const x = await reihe(P); return x !== vor ? x : null; }, { ms: 4000 });
    pruefe(`A1 Ziehen am ${teil === 'rand' ? 'Rand' : teil === 'titel' ? 'Titel' : teil === 'zeile' ? 'Text darunter' : 'Vorschau'} hebt die Kachel und legt sie um`, n > 0 && !!r, { gehoben: n, vor, nach: r });
    await stabil(P);
  }
  pruefe('A2 Ziehen markiert keinen Text', await P.evaluate(() => (getSelection()?.toString() ?? '') === ''), await P.evaluate(() => getSelection()?.toString()));
  pruefe('A3 die Übersicht bleibt offen (kein Zug hat ein Board geöffnet)', (await offen(P)) === 'overview');
  // Klick auf den Titel öffnet
  const t = await punkt(P, 'Beta', 'titel');
  await P.mouse.click(t.x, t.y);
  pruefe('A4 Klick auf den Titel öffnet das Board', !!(await warteBis(async () => (await offen(P)) === 'board')));
  await zurUebersicht(P);
  // Klick mit kleinem Zucken (2 Punkte) bleibt ein Klick
  const z = await punkt(P, 'Delta', 'zeile');
  await P.mouse.move(z.x, z.y); await P.mouse.down(); await P.mouse.move(z.x + 2, z.y + 1); await P.mouse.up();
  pruefe('A5 Klick mit kleinem Zucken öffnet trotzdem', !!(await warteBis(async () => (await offen(P)) === 'board')), await offen(P));
  await zurUebersicht(P);
  // Mini-Karte in der Vorschau
  const mini = await kachel(P, 'Zeta').locator('.ov-mini-karte').first().boundingBox();
  await P.mouse.click(mini.x + mini.width / 2, mini.y + mini.height / 2);
  const st = await warteBis(async () => { const s = await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state); return s.view === 'board' && s.activeId === 'f' ? s : null; });
  pruefe('A6 Klick auf eine Mini-Karte öffnet ihr Board', !!st);
  await zurUebersicht(P);
  // Echte Bedienelemente in der Kachel behalten ihren Klick
  await kachel(P, 'Alpha').hover();
  await kachel(P, 'Alpha').locator('.ebenen-menu-knopf').click();
  pruefe('A7 der ⋯-Knopf der Kachel öffnet weiterhin sein Menü (kein Zug, kein Öffnen)', !!(await warteBis(() => P.locator('.ebenen-menu[role="menu"]').count())) && (await offen(P)) === 'overview');
  await P.keyboard.press('Escape');
  await P.screenshot({ path: path.join(SD, 'm602-a-maus.png') });
  await ctx.close();
}

/* ═══════════════════════ B: Finger (Tablet) ═══════════════════════ */
if (will('B')) {
  console.log('\n════ B: Finger ════');
  const { ctx, P, cdp } = await seite({ breite: 1024, hoehe: 768, finger: true });
  for (const teil of ['titel', 'zeile', 'vorschau']) {
    const vor = await reihe(P);
    await hebenBeobachten(P);
    await fingerZug(P, cdp, await punkt(P, 'Gamma', teil), await zielPunkt(P, 'Epsilon'));
    const n = await gehoben(P);
    const r = await warteBis(async () => { const x = await reihe(P); return x !== vor ? x : null; }, { ms: 4000 });
    pruefe(`B1 Halten und Ziehen am ${teil === 'titel' ? 'Titel' : teil === 'zeile' ? 'Text darunter' : 'Vorschau'} verschiebt die Kachel`, n > 0 && !!r, { gehoben: n, vor, nach: r });
    await stabil(P);
  }
  // Die verschobene Kachel steht sichtbar im Ziel-Projekt
  {
    const projekt = await P.locator('.ov-canvas .react-flow__node[data-id="p-p2"]').boundingBox();
    const g = await kachel(P, 'Gamma').boundingBox();
    const s = await imBild(P, '.ov-canvas .react-flow__node-ovBoard[data-id="b-c"]', '.ov-canvas');
    const innen = g.x >= projekt.x - 1 && g.y >= projekt.y - 1 && g.x + g.width <= projekt.x + projekt.width + 1 && g.y + g.height <= projekt.y + projekt.height + 1;
    pruefe('B2 die verschobene Kachel steht sichtbar im Ziel-Projekt (nicht gehoben, nicht verdeckt)', innen && s.sichtbar && s.anteil > 0.9 && !(await P.locator('.ov-canvas .react-flow__node-ovBoard.dragging').count()), { innen, s });
  }
  // Wischen über eine Kachel schwenkt
  {
    const vor = await reihe(P); const v0 = await vp(P);
    const von = await punkt(P, 'Alpha', 'titel');
    await fingerZug(P, cdp, von, { x: von.x + 140, y: von.y + 60 }, { halten: 0, schritte: 10 });
    await stabil(P);
    pruefe('B3 Wischen über eine Kachel schwenkt die Übersicht und verschiebt nichts', (await vp(P)) !== v0 && (await reihe(P)) === vor && (await offen(P)) === 'overview', { v0, v1: await vp(P) });
  }
  // Tipp öffnet
  await tipp(P, cdp, await punkt(P, 'Beta', 'titel'));
  pruefe('B4 ein Tipp auf den Titel öffnet das Board', !!(await warteBis(async () => (await offen(P)) === 'board')), await offen(P));
  await zurUebersicht(P);
  await tipp(P, cdp, await punkt(P, 'Beta', 'vorschau'));
  pruefe('B5 ein Tipp auf die Vorschau öffnet das Board', !!(await warteBis(async () => (await offen(P)) === 'board')), await offen(P));
  await zurUebersicht(P);
  // Zweiter Finger bricht den Zug ab
  {
    const vor = await reihe(P);
    const f = finger(cdp);
    const von = await punkt(P, 'Beta', 'titel');
    await f.auf(von);
    await P.waitForTimeout(420); // M585 bewusst fest: Halten ist die Geste
    await f.zu([{ x: von.x + 30, y: von.y + 20 }]);
    await warteBis(() => P.locator('.ov-canvas .react-flow__node-ovBoard.dragging').count());
    const gehobenVor = await P.locator('.ov-canvas .react-flow__node-ovBoard.dragging').count();
    await f.zwei({ x: von.x + 30, y: von.y + 20 }, { x: von.x + 200, y: von.y + 120 });
    await f.zu([{ x: von.x + 20, y: von.y + 10, id: 1 }, { x: von.x + 220, y: von.y + 140, id: 2 }]);
    await f.los();
    await stabil(P);
    pruefe('B6 ein zweiter Finger bricht den Zug ab: nichts bleibt gehoben, nichts verschoben', gehobenVor === 1 && !(await P.locator('.ov-canvas .react-flow__node-ovBoard.dragging').count()) && (await reihe(P)) === vor, { gehobenVor, vor, nach: await reihe(P) });
  }
  await P.screenshot({ path: path.join(SD, 'm602-b-finger.png') });
  await ctx.close();
}

/* ═══════════════════════ C: Handy (schmal) ═══════════════════════ */
if (will('C')) {
  console.log('\n════ C: Handy ════');
  const { ctx, P, cdp } = await seite({ breite: 390, hoehe: 844, finger: true });
  {
    const v0 = await vp(P); const vor = await reihe(P);
    const von = await punkt(P, 'Beta', 'vorschau');
    await fingerZug(P, cdp, von, { x: von.x, y: von.y - 220 }, { halten: 0, schritte: 10 });
    await stabil(P);
    const ty = (s) => Number(/translate\([^,]+,\s*([-\d.]+)px/.exec(s)?.[1]);
    pruefe('C1 senkrechtes Wischen über die Kacheln rollt die Übersicht', ty(await vp(P)) < ty(v0) - 100 && (await reihe(P)) === vor, { v0, v1: await vp(P) });
    await fingerZug(P, cdp, von, { x: von.x, y: von.y + 220 }, { halten: 0, schritte: 10 });
    await stabil(P);
  }
  {
    const vor = await reihe(P);
    await fingerZug(P, cdp, await punkt(P, 'Gamma', 'titel'), await zielPunkt(P, 'Alpha'));
    const r = await warteBis(async () => { const x = await reihe(P); return x !== vor ? x : null; }, { ms: 4000 });
    pruefe('C2 Halten und Ziehen am Titel ordnet um', r?.startsWith('c'), { vor, nach: r });
  }
  await P.screenshot({ path: path.join(SD, 'm602-c-handy.png') });
  await ctx.close();
}

/* ═══════════════════════ L: Looks hell und dunkel ═══════════════════════ */
if (will('L')) {
  console.log('\n════ L: Looks ════');
  for (const design of ['klassisch', 'pixel', 'agency']) for (const theme of ['light', 'dark']) {
    const tag = `${design} ${theme === 'dark' ? 'dunkel' : 'hell'}`;
    {
      const { ctx, P } = await seite({ design, theme });
      const vor = await reihe(P);
      await mausZug(P, await punkt(P, 'Gamma', 'titel'), await zielPunkt(P, 'Epsilon'));
      pruefe(`L1 ${tag}: Maus am Titel verschiebt`, !!(await warteBis(async () => (await reihe(P)) !== vor, { ms: 4000 })));
      await ctx.close();
    }
    {
      const { ctx, P, cdp } = await seite({ design, theme, breite: 1024, hoehe: 768, finger: true });
      const vor = await reihe(P);
      await fingerZug(P, cdp, await punkt(P, 'Gamma', 'vorschau'), await zielPunkt(P, 'Epsilon'));
      pruefe(`L2 ${tag}: Finger an der Vorschau verschiebt`, !!(await warteBis(async () => (await reihe(P)) !== vor, { ms: 4000 })));
      if (design === 'agency' && theme === 'dark') await P.screenshot({ path: path.join(SD, 'm602-l-agency-dunkel.png') });
      await ctx.close();
    }
  }
}

/* ═══════════════════════ D: Karte in ein anderes Board ═══════════════════════ */
const brett = (P, id) => P.evaluate((id) => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards.find((b) => b.id === id), id);
const griff = (P, id) => P.evaluate((id) => { const g = document.querySelector(`.react-flow__node[data-id="${id}"] .card-grip`) ?? document.querySelector(`.react-flow__node[data-id="${id}"] .frame-head`); const r = g.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
const waehle = async (P, id) => {
  const g = await griff(P, id);
  await P.mouse.click(g.x, g.y);
  // Weit herausgezoomt ist die ganze Karte Griff (M527) — dann ein Klick in ihre Ecke
  if (!(await P.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.classList.contains('selected'), id))) {
    await P.locator(`.react-flow__node[data-id="${id}"]`).click({ position: { x: 8, y: 6 } });
  }
  return warteBis(() => P.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.classList.contains('selected'), id));
};
const verschiebeNach = async (P, id, ziel, rahmen = false) => {
  await waehle(P, id);
  if (rahmen) {
    await werkzeugeHolen(P);
    await P.click('.sel-toolbar button[title^="Rahmen:"]');
    await P.click('[data-taste="rahmen-verschieben"]');
  } else {
    await werkzeugeHolen(P);
    await P.click('.sel-toolbar [aria-label="Mehr"]');
    await P.click('.sel-more-menu [aria-label="Verschieben"]');
  }
  await P.locator('.sel-move-menu button', { hasText: ziel }).first().click();
};
const oeffne = async (P, name) => {
  await zurUebersicht(P);
  await kachel(P, name).locator('.ov-board-name').click();
  await warteBis(async () => (await offen(P)) === 'board');
  await P.waitForSelector('.react-flow__node');
  await ansichtRuhig(P);
};
if (will('D')) {
  console.log('\n════ D: Karte in ein anderes Board ════');
  // Beta war schon offen (eigener gemerkter Ausschnitt) — so wie beim Hin- und Herwechseln zwischen zwei Boards
  const { ctx, P } = await seite({ view: 'board', activeId: 'b' });
  await oeffne(P, 'Alpha');
  const original = (await brett(P, 'a')).nodes.find((n) => n.id === 'weit');
  await verschiebeNach(P, 'weit', 'Beta');
  const st = await gespeichert(P, (s) => s.boards.find((b) => b.id === 'b').nodes.some((n) => n.id === 'weit'));
  const k = st?.boards.find((b) => b.id === 'b').nodes.find((n) => n.id === 'weit');
  pruefe('D1 die Karte steht im Ziel-Board und nicht mehr im alten', !!k && !st.boards.find((b) => b.id === 'a').nodes.some((n) => n.id === 'weit'));
  pruefe('D2 … mit allen Feldern (Inhalt, Maße, Zeiten), ohne Auswahl', !!k && JSON.stringify(k.data) === JSON.stringify(original.data) && k.width === original.width && k.height === original.height && k.angelegt === original.angelegt && k.geaendert === original.geaendert && !k.selected);
  await oeffne(P, 'Beta');
  const s1 = await imBild(P, '.react-flow__node[data-id="weit"]');
  pruefe('D3 im Ziel-Board ist sie im Bild zu sehen (ganz)', s1.da && s1.sichtbar && s1.anteil > 0.95, s1);
  // Frei, nicht auf einer anderen Karte
  const frei = await P.evaluate(() => {
    const r = document.querySelector('.react-flow__node[data-id="weit"]').getBoundingClientRect();
    return [...document.querySelectorAll('.react-flow__node:not([data-id="weit"])')].every((n) => { const q = n.getBoundingClientRect(); return r.right <= q.left || q.right <= r.left || r.bottom <= q.top || q.bottom <= r.top; });
  });
  pruefe('D4 … an einer freien Stelle (überdeckt keine andere Karte)', frei);
  if (IDEEN) { mkdirSync(IDEEN, { recursive: true }); await P.screenshot({ path: path.join(IDEEN, 'm602-karte-im-ziel-board.png') }); }
  await P.screenshot({ path: path.join(SD, 'm602-d-ziel.png') });
  // Strg+Z holt beides zurück
  await P.keyboard.press('Control+z');
  const st2 = await gespeichert(P, (s) => s.boards.find((b) => b.id === 'a').nodes.some((n) => n.id === 'weit'));
  pruefe('D5 Strg+Z holt die Karte ins alte Board zurück (und aus dem neuen weg)', !!st2 && !st2.boards.find((b) => b.id === 'b').nodes.some((n) => n.id === 'weit'));
  // Noch einmal verschieben, dann neu laden
  if ((await offen(P)) !== 'board' || (await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.activeId)) !== 'a') await oeffne(P, 'Alpha');
  await ansichtRuhig(P);
  await verschiebeNach(P, 'weit', 'Beta');
  await gespeichert(P, (s) => s.boards.find((b) => b.id === 'b').nodes.some((n) => n.id === 'weit'));
  await P.reload({ waitUntil: 'domcontentloaded' });
  await P.waitForSelector('.react-flow__node');
  await oeffne(P, 'Beta');
  const s2 = await imBild(P, '.react-flow__node[data-id="weit"]');
  pruefe('D6 nach dem Neuladen steht sie weiter sichtbar im Ziel-Board', s2.da && s2.sichtbar && s2.anteil > 0.95, s2);
  // Rahmen samt Inhalt
  await oeffne(P, 'Alpha');
  await verschiebeNach(P, 'r', 'Gamma', true);
  const st3 = await gespeichert(P, (s) => s.boards.find((b) => b.id === 'c').nodes.some((n) => n.id === 'r'));
  const g = st3?.boards.find((b) => b.id === 'c');
  pruefe('D7 der Rahmen kommt samt Karte und Kind ins Ziel-Board', !!g && ['r', 'rk', 'kind'].every((id) => g.nodes.some((n) => n.id === id)), g?.nodes.map((n) => n.id));
  const verwaist = st3?.boards.flatMap((b) => b.nodes.filter((n) => n.parentId && !b.nodes.some((m) => m.id === n.parentId)).map((n) => `${b.id}:${n.id}`));
  pruefe('D7b … kein Kind bleibt mit verwaistem Elternknoten zurück', verwaist?.length === 0, verwaist);
  await oeffne(P, 'Gamma');
  const s3 = await Promise.all(['r', 'rk', 'kind'].map((id) => imBild(P, `.react-flow__node[data-id="${id}"]`)));
  pruefe('D8 … und alle drei sind dort im Bild zu sehen', s3.every((s) => s.da && s.sichtbar && s.anteil > 0.9), s3);
  await ctx.close();
  // Eine Karte, deren Elternknoten zurückbleibt
  {
    const { ctx: c2, P: Q } = await seite({ view: 'board', activeId: 'b' });
    await oeffne(Q, 'Alpha');
    const vorher = await Q.evaluate(() => { const r = document.querySelector('.react-flow__node[data-id="kind"]').getBoundingClientRect(); return { x: r.x, y: r.y }; });
    void vorher;
    await verschiebeNach(Q, 'kind', 'Delta');
    const st4 = await gespeichert(Q, (s) => s.boards.find((b) => b.id === 'd').nodes.some((n) => n.id === 'kind'));
    const kd = st4?.boards.find((b) => b.id === 'd').nodes.find((n) => n.id === 'kind');
    pruefe('D9 eine Karte mit Elternknoten im alten Board kommt ohne `parentId` an', !!kd && !kd.parentId, kd);
    await oeffne(Q, 'Delta');
    const s4 = await imBild(Q, '.react-flow__node[data-id="kind"]');
    pruefe('D10 … und ist im Ziel-Board zu sehen', s4.da && s4.sichtbar && s4.anteil > 0.9, s4);
    await c2.close();
  }
}

/* ═══════════════════════ V: Video ═══════════════════════ */
if (will('V') && IDEEN) {
  console.log('\n════ V: Video ════');
  mkdirSync(IDEEN, { recursive: true });
  const vdir = path.join(SD, 'm602-video');
  const { ctx, P, cdp } = await seite({ breite: 1024, hoehe: 768, finger: true, video: vdir });
  await P.screenshot({ path: path.join(IDEEN, 'm602-vorher.png') });
  const vor = await reihe(P);
  await fingerZug(P, cdp, await punkt(P, 'Gamma', 'titel'), await zielPunkt(P, 'Epsilon'), { halten: 600, schritte: 40 });
  await warteBis(async () => (await reihe(P)) !== vor, { ms: 4000 });
  await stabil(P);
  await P.screenshot({ path: path.join(IDEEN, 'm602-nachher.png') });
  await tipp(P, cdp, await punkt(P, 'Gamma', 'titel'));
  await warteBis(async () => (await offen(P)) === 'board');
  await ansichtRuhig(P);
  await P.waitForTimeout(800); // M585 bewusst fest: das Video soll das geöffnete Board kurz zeigen
  const v = P.video();
  await ctx.close();
  if (v) copyFileSync(await v.path(), path.join(IDEEN, 'm602-kachel-finger.webm'));
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
