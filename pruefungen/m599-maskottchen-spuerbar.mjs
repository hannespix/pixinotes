/**
 * M599 — Maskottchen melden sich spürbar. Mit ECHTEN Zeiten (kein `__pnKommentarMs`, keine Abkürzung des Takts).
 *
 *   A  Neu aufs Board gesetzt (Palette): der erste Satz kommt nach höchstens 8 s (Anlass „neu").
 *   B  Neben eine andere Karte gezogen: Kommentar zu dieser Karte erst nach dem Loslassen plus Ruhe, und frühestens 12 s
 *      nach dem letzten Satz derselben Figur (Mindestabstand).
 *   C  Board öffnen: der erste Kommentar kommt nach höchstens 16 s (nicht sofort).
 *   D  Schalter: ein Klick lässt die markierte Figur sofort (≤ 1 s) etwas sagen; „aus" verabschiedet sich mit „Bin still."
 *      und danach kommt nichts mehr (auch nicht nach einem Zug).
 *   E  Während getippt wird, kein Kommentar.
 *   F  In der Präsentation kein Kommentar.
 *   G  Mindestabstand über alle Läufe: zwei Sätze derselben Figur (ohne Schalter) liegen ≥ 12 s auseinander.
 *   H  Bilder und Video aus A, B, D (PN_IDEEN=<ordner>).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m599`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis } from './warten.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const IDEEN = process.env.PN_IDEEN ?? '';
const PORT = 5000 + 599 + Number(process.env.PN_PORT_VERSATZ || 0);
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
/** Alle Verläufe (für G) */
const verlaeufe = [];

const ZUSTAND = (nodes) => ({ version: 5, state: { boards: [{ id: 'b1', name: 'Büro', edges: [], drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false } });
const PIXI = (id, x, y, w = 144) => ({ id, type: 'pixi', position: { x, y }, width: w, height: w, autoFit: false, data: { schlafen: false } });
const absatz = (text) => ({ id: Math.random().toString(36).slice(2), type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children: [] });
const NOTIZ = (id, x, y, zeilen, w = 260) => ({ id, type: 'note', position: { x, y }, width: w, height: 120, autoFit: false, data: { color: 'yellow', blocks: zeilen.map(absatz) } });

async function seite(nodes, { video = null, dunkel = false } = {}) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: dunkel ? 'dark' : 'light',
    ...(video ? { recordVideo: { dir: video, size: { width: 1440, height: 900 } } } : {}) });
  await ctx.addInitScript(([st, dunkel]) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    localStorage.setItem('pixinotes-board', JSON.stringify(st));
  }, [ZUSTAND(nodes), dunkel]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  return { ctx, P };
}
const zaehler = (P) => P.evaluate(() => JSON.parse(JSON.stringify(window.__pnKommentar ?? null)));
const jetzt = (P) => P.evaluate(() => performance.now());
const verlauf = async (P) => (await zaehler(P))?.verlauf ?? [];
/** Auf den nächsten Satz warten, der nach `ab` gesagt wurde (passend zu `filter`) */
const naechster = (P, ab, ms, filter = () => true) => warteBis(async () => (await verlauf(P)).find((v) => v.t > ab && filter(v)), { ms });
const mitte = (P, sel) => P.evaluate((sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, l: b.left, t: b.top }; }, sel);
const blase = (P, id) => P.evaluate((id) => { const b = document.querySelector(`.react-flow__node[data-id="${id}"] .pixi-blase`); return b && b.hasAttribute('data-an') ? b.textContent : ''; }, id);
async function einpassen(P) {
  await P.mouse.click(5, 450);
  await P.keyboard.press('f');
  // Einpassen ist fertig, wenn sich die Lage der ersten Karte nicht mehr ändert
  let vor = '';
  await warteBis(async () => { const n = await P.evaluate(() => JSON.stringify(document.querySelector('.react-flow__node')?.getBoundingClientRect())); const gleich = n === vor; vor = n; return gleich; }, { ms: 4000, takt: 150 });
}
/** Zeiger in eine leere Ecke: wer mit der Figur spielt, bekommt keinen Kommentar (M590) */
const zeigerWeg = (P) => P.mouse.move(1430, 890);
const sichern = async (P, name) => { verlaeufe.push({ name, v: await verlauf(P) }); };

/* ═══════════════════════ A, B, D: neu setzen, ziehen, Schalter ═══════════════════════ */
const vdir = IDEEN ? path.join(SD, 'm599-video') : null;
if (vdir) mkdirSync(vdir, { recursive: true });
{
  console.log('A  Neu aufs Board gesetzt');
  const { ctx, P } = await seite([
    NOTIZ('n1', 0, 0, ['Messestand planen und Prospekte drucken']),
    NOTIZ('n2', 1500, 650, ['Kaffee für das Team bestellen']),
  ], { video: vdir });
  await einpassen(P);
  await P.locator('.dock .dock-add-wrap').nth(0).locator('button').first().click();
  await P.fill('.modul-suche input', 'maskottchen');
  await P.locator('.modul-kachel[data-modul="pixi"]').waitFor({ timeout: 8000 });
  const t0 = await jetzt(P);
  await P.locator('.modul-kachel[data-modul="pixi"]').click();
  await zeigerWeg(P);
  await P.waitForSelector('.react-flow__node-pixi .pixi', { timeout: 15000 });
  const id = await P.evaluate(() => document.querySelector('.react-flow__node-pixi').dataset.id);
  const a = await naechster(P, t0, 12000);
  pruefe('A1 erster Satz nach dem Setzen nach höchstens 8 s (Anlass „neu")', !!a && a.anlass === 'neu' && a.id === id && a.t - t0 <= 8000, { a, ms: a && Math.round(a.t - t0) });
  pruefe('A2 nicht sofort, sondern nach der Ruhe (≥ 4 s)', !!a && a.t - t0 >= 4000, a && Math.round(a.t - t0));
  const b0 = await warteBis(() => blase(P, id), { ms: 2000 });
  pruefe('A3 die Sprechblase zeigt den Satz', !!b0 && b0 === a?.text, { b0, text: a?.text });
  if (IDEEN) { mkdirSync(IDEEN, { recursive: true }); await P.screenshot({ path: path.join(IDEEN, 'm599-neu-gesetzt.png') }); }

  console.log('B  Neben eine Karte gezogen');
  // Gleich nach dem ersten Satz ziehen: der zweite kommt frühestens 12 s nach dem ersten (Mindestabstand)
  const p = await mitte(P, `.react-flow__node[data-id="${id}"]`);
  const n2 = await mitte(P, '.react-flow__node[data-id="n2"]');
  const zx = n2.l - p.w / 2 - 24, zy = n2.y;
  const tZug = await jetzt(P);
  await P.mouse.move(p.x, p.y);
  await P.mouse.down();
  await P.mouse.move((p.x + zx) / 2, (p.y + zy) / 2, { steps: 8 });
  await P.mouse.move(zx, zy, { steps: 8 });
  await P.mouse.up();
  const tLos = await jetzt(P);
  await zeigerWeg(P);
  const lage = await P.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect().left, id);
  // Einrasten am Raster verschiebt um einige Pixel — es zählt: links neben der Notiz, mit kleiner Lücke
  pruefe('B0 die Figur steht jetzt links neben der zweiten Notiz', lage + p.w <= n2.l + 4 && n2.l - (lage + p.w) < 140, { lage, rechts: lage + p.w, notiz: n2.l });
  const g = await naechster(P, tZug, 20000);
  pruefe('B1 nach dem Ziehen kommentiert sie die Karte, neben der sie jetzt steht', !!g && g.anlass === 'gezogen' && /Kaffee/.test(g.text), g);
  pruefe('B2 erst nach dem Loslassen plus Ruhe (≥ 4,5 s nach dem Loslassen)', !!g && g.t - tLos >= 4500, g && Math.round(g.t - tLos));
  pruefe('B3 Mindestabstand: frühestens 12 s nach dem letzten Satz derselben Figur', !!g && !!a && g.t - a.t >= 11950 && g.t - a.t <= 16000, g && a && Math.round(g.t - a.t));
  if (IDEEN) await P.screenshot({ path: path.join(IDEEN, 'm599-neben-notiz-gezogen.png') });

  console.log('D  Schalter');
  await warteBis(async () => !(await blase(P, id)), { ms: 8000 });
  const pm = await mitte(P, `.react-flow__node[data-id="${id}"]`);
  await P.mouse.click(pm.x, pm.y);
  await P.waitForSelector(`.react-flow__node[data-id="${id}"] .pixi-kommentar`, { timeout: 5000 });
  const k0 = await jetzt(P);
  const w0 = Date.now();
  await P.click(`.react-flow__node[data-id="${id}"] .pixi-kommentar`);
  const s1 = await naechster(P, k0, 3000, (v) => v.anlass === 'schalter');
  const b1 = await warteBis(() => blase(P, id), { ms: 3000 });
  const ms1 = Date.now() - w0;
  const stufe1 = await P.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${id}"] .pixi-kommentar`).dataset.stufe, id);
  pruefe('D1 Klick (öfter): sofort eine Sprechblase (≤ 1 s)', stufe1 === 'oefter' && !!s1 && !!b1 && b1 === s1.text && s1.t - k0 <= 1000 && ms1 <= 1500, { stufe1, s1, b1, ms: Math.round((s1?.t ?? 0) - k0), wand: ms1 });
  pruefe('D2 öfter: Kommentar zur Karte daneben oder „Ich sag jetzt öfter was."', !!s1 && (/Kaffee/.test(s1.text) || s1.text === 'Ich sag jetzt öfter was.'), s1);
  if (IDEEN) await P.screenshot({ path: path.join(IDEEN, 'm599-schalter-oefter.png') });
  const k1 = await jetzt(P);
  await P.click(`.react-flow__node[data-id="${id}"] .pixi-kommentar`);
  const s2 = await naechster(P, k1, 3000, (v) => v.anlass === 'schalter');
  const b2 = await warteBis(async () => { const b = await blase(P, id); return /still/.test(b) ? b : ''; }, { ms: 3000 });
  pruefe('D3 Klick (aus): sofort „Bin still." (≤ 1 s)', !!s2 && s2.text === 'Bin still.' && b2 === 'Bin still.' && s2.t - k1 <= 1000, { s2, b2 });
  const z2 = await zaehler(P);
  pruefe('D4 aus: kein Zeitgeber', z2.laeuft === false, z2);
  // Auch ein Zug weckt sie nicht mehr
  const q = await mitte(P, `.react-flow__node[data-id="${id}"]`);
  await P.mouse.move(q.x, q.y); await P.mouse.down(); await P.mouse.move(q.x - 160, q.y + 120, { steps: 10 }); await P.mouse.up();
  await zeigerWeg(P);
  const vorher = (await verlauf(P)).length;
  await P.waitForTimeout(8000); // M585 bewusst fest: Nachweis, dass nach „aus" (und nach einem Zug) nichts mehr kommt — länger als Ruhe plus Puffer
  const z3 = await zaehler(P);
  pruefe('D5 aus: danach kein Satz mehr, auch nicht nach einem Zug', z3.verlauf.length === vorher && z3.laeuft === false && z3.reaktionen === z2.reaktionen, { vorher, nach: z3.verlauf.length });
  await sichern(P, 'A/B/D');
  if (IDEEN) await P.screenshot({ path: path.join(IDEEN, 'm599-aus.png') });
  const v = P.video();
  await ctx.close();
  if (v && IDEEN) copyFileSync(await v.path(), path.join(IDEEN, 'm599-maskottchen-spuerbar.webm'));
}

/* ═══════════════════════ C: Board öffnen ═══════════════════════ */
console.log('C  Board öffnen');
{
  const { ctx, P } = await seite([PIXI('px', 0, 0), NOTIZ('n1', 190, 10, ['Messestand planen und Prospekte drucken'])]);
  await P.waitForSelector('.react-flow__node[data-id="px"] .pixi', { timeout: 15000 });
  await zeigerWeg(P);
  const t0 = await jetzt(P);
  const c = await naechster(P, 0, 20000);
  pruefe('C1 beim Öffnen kommt der erste Kommentar nach höchstens 16 s', !!c && c.id === 'px' && c.anlass === 'takt' && c.t - t0 <= 16000, { c, ms: c && Math.round(c.t - t0) });
  pruefe('C2 nicht gleich beim Öffnen (frühestens nach ~7 s)', !!c && c.t - t0 >= 6000, c && Math.round(c.t - t0));
  await sichern(P, 'C');
  await ctx.close();
}

/* ═══════════════════════ E: Tippen ═══════════════════════ */
console.log('E  Tippen');
{
  const { ctx, P } = await seite([PIXI('px', 0, 0), NOTIZ('n1', 190, 10, ['Messestand planen und Prospekte drucken'])]);
  await P.waitForSelector('.react-flow__node[data-id="px"] .pixi', { timeout: 15000 });
  await zeigerWeg(P);
  const t0 = await jetzt(P);
  // 20 s lang tippen (über den ersten Takt nach dem Öffnen hinaus): je 400 ms eine Taste in der Notiz
  const ende = Date.now() + 20000;
  while (Date.now() < ende) {
    await P.evaluate(() => {
      const el = document.querySelector('.react-flow__node[data-id="n1"] .card-shell') ?? document.querySelector('.react-flow__node[data-id="n1"]');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await P.waitForTimeout(400); // M585 bewusst fest: Takt des Tippens
  }
  const z = await zaehler(P);
  pruefe('E1 während getippt wird, kein Kommentar', z.verlauf.filter((v) => v.t > t0).length === 0 && z.gesperrt > 0, { verlauf: z.verlauf, gesperrt: z.gesperrt, grund: z.grund });
  await sichern(P, 'E');
  await ctx.close();
}

/* ═══════════════════════ F: Präsentation ═══════════════════════ */
console.log('F  Präsentation');
{
  const { ctx, P } = await seite([PIXI('px', 0, 0), NOTIZ('n1', 190, 10, ['Messestand planen und Prospekte drucken'])]);
  await P.waitForSelector('.react-flow__node[data-id="px"] .pixi', { timeout: 15000 });
  await P.mouse.click(5, 450);
  await P.keyboard.press('Alt+p');
  await P.waitForSelector('.presenter', { timeout: 10000 });
  await zeigerWeg(P);
  await P.waitForTimeout(18000); // M585 bewusst fest: Nachweis, dass in der Präsentation über den ersten Takt (8–15 s) hinaus nichts kommt
  const z = await zaehler(P);
  const blasen = await P.evaluate(() => [...document.querySelectorAll('.pixi-blase[data-an], .hund-blase[data-an]')].map((b) => b.textContent));
  pruefe('F1 in der Präsentation kein Kommentar', (z?.verlauf ?? []).length === 0 && !blasen.length, { z, blasen });
  await sichern(P, 'F');
  await ctx.close();
}

/* ═══════════════════════ G: Mindestabstand über alle Läufe ═══════════════════════ */
{
  const zuNah = [];
  for (const { name, v } of verlaeufe) {
    const je = new Map();
    for (const e of v.filter((x) => x.anlass !== 'schalter')) {
      const vor = je.get(e.id);
      if (vor && e.t - vor.t < 11950) zuNah.push({ name, vor, e });
      je.set(e.id, e);
    }
  }
  pruefe('G1 zwei Sätze derselben Figur liegen mindestens 12 s auseinander', zuNah.length === 0, zuNah);
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
