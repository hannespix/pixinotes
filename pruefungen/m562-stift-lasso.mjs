/**
 * M562 — Stift-Lasso: Umkreisen markiert zuverlässig.
 *
 * Rückmeldung: „das multi markieren mit dem einkreisen mit dem pen funktioniert nicht immer sauber". Je
 * bestätigter Ursache ein Prüfpunkt (gegen den Stand vor M562 rot), dazu die Gesten, die bleiben müssen.
 *
 *   A  Sauberes Umkreisen markiert zwei Karten (bleibt).
 *   B  Überschießende Schleife (Ende fährt über den Anfang hinaus) markiert.
 *   C  Knapp offene Schleife markiert.
 *   D  Wackliges Lasso: große Karte überwiegend umkreist, Mitte knapp draußen → markiert; gestreift → nicht.
 *   E  Umkreister Rahmen wird markiert (samt Inhalt); Karten in einem Rahmen allein markieren den Rahmen nicht.
 *   F  Innehalten beim Kreisen rastet keine Form ein — das Lasso markiert; Halten am Ende rastet weiter ein.
 *   G  Zoom: Schwellen in Bildschirm-Maßen (kleines „o" weit herausgezoomt bleibt Schrift; Lasso bei 50 %/200 %).
 *   H  Großes Lasso, dessen Mitte über einer Notiz mit Text liegt, markiert Karten statt Wörter.
 *   I  Bleibt: Kreis ohne Karten = Zeichnung, kleine Schleife um ein Wort = Text-Geste, Durchstreichen löscht.
 */
// Läuft aus dem Repository: `node pruefungen/m562-stift-lasso.mjs` (gegen einen anderen Build: PN_DIST=…)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5562 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${info}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

const notiz = (id, x, y, text, w = 200) => ({ id, type: 'note', width: w, position: { x, y }, data: { color: 'yellow', blocks: [{ id: `b-${id}`, type: 'paragraph', content: text }] } });
const stand = () => ({
  boards: [{ id: 'b1', name: 'Lasso', edges: [], drawings: [], comments: [], nodes: [
    notiz('a', 0, 0, 'Karte A'),
    notiz('b', 260, 0, 'Karte B'),
    notiz('c', 130, 170, 'Karte C'),
    notiz('gross', 0, 330, 'Große Karte mit viel Text. ' + 'Hier steht ein längerer Absatz, der über mehrere Zeilen läuft, damit die Karte hoch wird. '.repeat(7), 560),
    { id: 'f', type: 'frame', width: 420, height: 300, position: { x: 760, y: 0 }, data: { label: 'Rahmen' } },
    notiz('d', 830, 90, 'Im Rahmen'),
    notiz('e', 830, 200, 'Auch drin'),
    notiz('t', 760, 420, 'Rote Äpfel und grüne Birnen liegen hier'),
    notiz('klein', 1400, 0, 'k', 160),
  ] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board',
});
async function seite() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: true });
  await ctx.addInitScript(({ st }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, stiftZeichnet: true, handschriftAuto: false }));
    localStorage.setItem('pixinotes-stift', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand() });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log('    PAGEERROR:', e.message));
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node[data-id="a"]');
  await P.waitForTimeout(900);
  await zoomAuf(P, 1);
  // Hinweise mitschreiben (Toasts sind flüchtig)
  await P.evaluate(() => {
    window.__toasts = [];
    new MutationObserver(() => { const t = document.querySelector('.toast')?.textContent; if (t && window.__toasts.at(-1) !== t) window.__toasts.push(t); })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  return { ctx, P };
}
const warteBis = async (P, fn, arg, ms = 6000) => { try { await P.waitForFunction(fn, arg, { timeout: ms }); return true; } catch { return false; } };
const zoomVon = (P) => P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);
const karte = (P, id) => P.evaluate((id) => { const e = document.querySelector(`.react-flow__node[data-id="${id}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, u: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, id);
async function zoomAuf(P, ziel) {
  await P.keyboard.down('Control');
  for (let i = 0; i < 120; i++) {
    const hoch = Math.log2(ziel / await zoomVon(P));
    if (Math.abs(hoch) < 0.003) break;
    await P.mouse.move(720, 450);
    await P.mouse.wheel(0, -Math.max(-0.18, Math.min(0.18, hoch)) / 0.01);
    await P.waitForTimeout(25);
  }
  await P.keyboard.up('Control');
  await P.waitForTimeout(350);
}
/** Punkt (Mitte mehrerer Karten) in die Bildmitte holen */
async function mitte(P, ids, ziel = [720, 450]) {
  for (let i = 0; i < 8; i++) {
    const ks = await Promise.all(ids.map((id) => karte(P, id)));
    const cx = (Math.min(...ks.map((k) => k.x)) + Math.max(...ks.map((k) => k.r))) / 2;
    const cy = (Math.min(...ks.map((k) => k.y)) + Math.max(...ks.map((k) => k.u))) / 2;
    const dx = ziel[0] - cx; const dy = ziel[1] - cy;
    if (Math.abs(dx) < 3 && Math.abs(dy) < 3) break;
    await P.mouse.move(1420, 500); await P.mouse.wheel(-dx, -dy); await P.waitForTimeout(150);
  }
}
const werkzeug = async (P, name) => {
  await P.locator('.dock [aria-label="Zeichnen"]').click(); await P.waitForTimeout(250);
  await P.locator('.dock-menu-draw button', { hasText: name }).click(); await P.waitForTimeout(250);
};
/** Stift-Zug aus echten Zeiger-Ereignissen (wie die Stift-Reihen m319/m324) */
const zug = (P, punkte, o = {}) => P.evaluate(async ({ punkte, o }) => {
  const id = o.id ?? 7;
  const mk = (typ, [x, y], extra = {}) => new PointerEvent(typ, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: 0.5, buttons: 1, button: 0, ...extra });
  const start = document.elementFromPoint(punkte[0][0], punkte[0][1]) ?? document.body;
  start.dispatchEvent(mk('pointerdown', punkte[0]));
  for (let i = 1; i < punkte.length; i += 1) {
    start.dispatchEvent(mk('pointermove', punkte[i]));
    await new Promise((r) => setTimeout(r, o.pauseBei === i ? o.pause : (o.takt ?? 8)));
  }
  if (o.halten) await new Promise((r) => setTimeout(r, o.halten));
  start.dispatchEvent(mk('pointerup', punkte[punkte.length - 1], { buttons: 0 }));
}, { punkte, o });
/** Ellipse um einen Bildschirm-Kasten: `umlauf` Umdrehungen ab `start` (Bogenmaß), Ende optional nach außen */
const ellipse = (k, { rand = 40, umlauf = 1, start = -Math.PI / 2, n = 64, spirale = 0 } = {}) => {
  const cx = k.x + k.w / 2, cy = k.y + k.h / 2, rx = k.w / 2 + rand, ry = k.h / 2 + rand;
  const m = Math.round(n * umlauf);
  return Array.from({ length: m + 1 }, (_, i) => {
    const t = start + (i / n) * Math.PI * 2;
    const f = 1 + spirale * Math.max(0, i / m - 0.75) * 4; // im letzten Viertel nach außen
    return [cx + rx * f * Math.cos(t), cy + ry * f * Math.sin(t)];
  });
};
const umschliessend = (ks) => { const x = Math.min(...ks.map((k) => k.x)), y = Math.min(...ks.map((k) => k.y)); const r = Math.max(...ks.map((k) => k.r)), u = Math.max(...ks.map((k) => k.u)); return { x, y, w: r - x, h: u - y, r, u }; };
const markiert = (P) => P.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.dataset.id).sort().join(','));
const striche = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].drawings ?? []);
const toasts = (P) => P.evaluate(() => window.__toasts.join(' | '));
/** Freie Fläche links neben Karte A (Bildschirm) */
const frei = async (P) => { const a = await karte(P, 'a'); return [a.x - 230, a.cy + 60]; };
/** Auswahl aufheben: Zeichenmodus verlassen, auf die freie Fläche klicken */
const abwaehlen = async (P) => {
  if ((await P.locator('.draw-palette').count()) > 0) { await P.keyboard.press('Escape'); await P.waitForTimeout(200); }
  const [x, y] = await frei(P);
  await P.mouse.click(x, y); await P.waitForTimeout(200);
  await P.evaluate(() => { window.__toasts = []; });
};
const zeichenmodus = async (P) => { if ((await P.locator('.draw-palette').count()) === 0) await werkzeug(P, 'Stift'); };

// ══ A–E: Lasso-Formen ═════════════════════════════════════════════
console.log('\n════ A–E: Lasso ════');
{
  const { ctx, P } = await seite();
  await mitte(P, ['a', 'b', 'c']);
  await zeichenmodus(P);
  // A: sauber
  let k = umschliessend([await karte(P, 'a'), await karte(P, 'b')]);
  await zug(P, ellipse(k, { rand: 45, umlauf: 1.02 }), { id: 11 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('A1 sauberes Umkreisen markiert genau die zwei Karten', (await markiert(P)) === 'a,b', await markiert(P));
  pruefe('A2 Hinweis „2 Karten markiert", die Schleife ist kein Strich', /2 Karten markiert/.test(await toasts(P)) && (await striche(P)).length === 0, await toasts(P));

  // B: überschießend — eineinhalb Umläufe gegen die Uhr wäre zu viel; realistisch: 1,4 Umläufe, Ende driftet nach außen
  await abwaehlen(P); await zeichenmodus(P);
  k = umschliessend([await karte(P, 'a'), await karte(P, 'b'), await karte(P, 'c')]);
  const ueber = ellipse(k, { rand: 40, umlauf: 1.4, spirale: 0.25 });
  await zug(P, ueber, { id: 12 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('B1 überschießende Schleife markiert alle drei Karten', (await markiert(P)) === 'a,b,c', `${await markiert(P)} · ${await toasts(P)} · Striche ${(await striche(P)).length}`);
  pruefe('B2 kein Strich bleibt liegen', (await striche(P)).length === 0, String((await striche(P)).length));
  // Bild für den Bericht: Schleife einzeichnen, markierte Karten
  await P.evaluate((pts) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('style', 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:99999');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', 'M' + pts.map((q) => q.join(' ')).join(' L'));
    p.setAttribute('fill', 'none'); p.setAttribute('stroke', '#c33'); p.setAttribute('stroke-width', '3'); p.setAttribute('stroke-dasharray', '6 4');
    svg.appendChild(p); svg.id = 'lasso-spur'; document.body.appendChild(svg);
  }, ueber);
  await P.screenshot({ path: path.join(SD, 'm562-ueberschiessend.png') });
  if (process.env.M562_BILD) await P.screenshot({ path: process.env.M562_BILD });
  await P.evaluate(() => document.getElementById('lasso-spur')?.remove());

  // C: knapp offen (gut drei Viertel Umlauf)
  await abwaehlen(P); await zeichenmodus(P);
  k = umschliessend([await karte(P, 'a'), await karte(P, 'b')]);
  await zug(P, ellipse(k, { rand: 45, umlauf: 0.87 }), { id: 13 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('C1 knapp offene Schleife (gut sieben Achtel) markiert die zwei Karten', (await markiert(P)) === 'a,b', `${await markiert(P)} · Striche ${(await striche(P)).length}`);

  // C2: ein offener Bogen (halber Kreis) um Karten bleibt eine Zeichnung
  await abwaehlen(P); await zeichenmodus(P);
  const vorC2 = (await striche(P)).length;
  await zug(P, ellipse(k, { rand: 45, umlauf: 0.5, start: Math.PI / 2 }), { id: 14 });
  await P.waitForTimeout(700);
  pruefe('C2 ein halber Bogen um Karten bleibt eine Zeichnung', (await markiert(P)) === '' && (await striche(P)).length === vorC2 + 1, `${await markiert(P)} · Striche ${(await striche(P)).length}`);
  await P.keyboard.press('Control+z'); await P.waitForTimeout(300);

  // D: wackliges Lasso — die Schleife taucht von oben bis unter die Mitte der großen Karte ein
  await abwaehlen(P); await mitte(P, ['gross']); await zeichenmodus(P);
  const g = await karte(P, 'gross');
  const delle = [];
  const L = g.x - 40, R = g.r + 40, O = g.y - 40, U = g.u + 40;
  for (let x = L; x <= R; x += 16) {
    // obere Kante mit einer schmalen Delle bis knapp unter die Mitte
    const naehe = Math.abs(x - g.cx);
    delle.push([x, naehe < 20 ? g.cy + 8 : naehe < 40 ? g.y + g.h * 0.3 : O]);
  }
  for (let y = O; y <= U; y += 16) delle.push([R, y]);
  for (let x = R; x >= L; x -= 16) delle.push([x, U]);
  for (let y = U; y >= O; y -= 16) delle.push([L, y]);
  delle.push([L + 10, O]);
  await zug(P, delle, { id: 15 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('D1 überwiegend umkreiste große Karte (Mitte knapp draußen) ist markiert', (await markiert(P)) === 'gross', `${await markiert(P)} · ${await toasts(P)}`);
  // D2: nur gestreift — ein Lasso über das linke Drittel der großen Karte und Karte C
  await abwaehlen(P); await mitte(P, ['c', 'gross']); await zeichenmodus(P);
  const c = await karte(P, 'c'); const g2 = await karte(P, 'gross');
  await zug(P, ellipse({ x: c.x - 160, y: c.y, w: c.w + 160, h: (g2.y + g2.h * 0.35) - c.y, r: c.r, u: g2.y + g2.h * 0.35 }, { rand: 30, umlauf: 1.02 }), { id: 16 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('D2 eine nur gestreifte große Karte bleibt unmarkiert', !(await markiert(P)).includes('gross') && (await markiert(P)).includes('c'), await markiert(P));

  // E: Rahmen
  await abwaehlen(P); await mitte(P, ['f']); await zeichenmodus(P);
  await zug(P, ellipse(await karte(P, 'f'), { rand: 70, umlauf: 1.02 }), { id: 17 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('E1 umkreister Rahmen ist markiert, samt seinem Inhalt', (await markiert(P)) === 'd,e,f', `${await markiert(P)} · ${await toasts(P)}`);
  // Ziehen: Rahmen und Inhalt bewegen sich genau einmal
  const fv = await karte(P, 'f'); const dv = await karte(P, 'd');
  await P.mouse.move(fv.x + 30, fv.y + 12); await P.mouse.down(); await P.mouse.move(fv.x + 90, fv.y + 52, { steps: 8 }); await P.mouse.up();
  await P.waitForTimeout(400);
  const fn = await karte(P, 'f'); const dn = await karte(P, 'd');
  const dfx = fn.x - fv.x, ddx = dn.x - dv.x;
  pruefe('E2 Ziehen am Rahmen nimmt den Inhalt genau einmal mit', Math.abs(dfx - 60) < 4 && Math.abs(ddx - dfx) < 2, `Rahmen ${dfx.toFixed(1)}, Karte ${ddx.toFixed(1)}`);
  await abwaehlen(P); await zeichenmodus(P);
  await zug(P, ellipse(umschliessend([await karte(P, 'd'), await karte(P, 'e')]), { rand: 25, umlauf: 1.02 }), { id: 18 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('E3 Karten im Rahmen umkreist: nur die Karten, nicht der Rahmen', (await markiert(P)) === 'd,e', await markiert(P));
  await ctx.close();
}

// ══ F: Innehalten ════════════════════════════════════════════════════
console.log('\n════ F: Innehalten beim Kreisen ════');
{
  const { ctx, P } = await seite();
  await mitte(P, ['a', 'b']);
  await zeichenmodus(P);
  const k = umschliessend([await karte(P, 'a'), await karte(P, 'b')]);
  const pts = ellipse(k, { rand: 45, umlauf: 1.03 });
  await zug(P, pts, { id: 21, pauseBei: Math.round(pts.length * 0.55), pause: 700 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('F1 Innehalten mitten im Kreisen: keine Form eingerastet, das Lasso markiert', (await markiert(P)) === 'a,b' && !/eingerastet/.test(await toasts(P)), `${await markiert(P)} · ${await toasts(P)} · Striche ${(await striche(P)).length}`);
  pruefe('F2 kein Strich bleibt liegen', (await striche(P)).length === 0, String((await striche(P)).length));
  // F3: Halten am Ende der Schleife (Stift noch auf dem Glas) — keine Form, beim Absetzen markiert
  await abwaehlen(P); await zeichenmodus(P);
  await zug(P, ellipse(k, { rand: 45, umlauf: 1.02 }), { id: 22, halten: 700 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('F3 Halten am Ende der Schleife rastet keine Form ein, das Lasso markiert', (await markiert(P)) === 'a,b' && !/eingerastet/.test(await toasts(P)) && (await striche(P)).length === 0, `${await markiert(P)} · ${await toasts(P)} · Striche ${(await striche(P)).length}`);
  // F4: Halten am Ende eines Kreises auf freier Fläche rastet sofort (noch mit dem Stift auf dem Glas) ein
  await abwaehlen(P); await zeichenmodus(P);
  const [fx, fy] = await frei(P);
  const kreisFrei = Array.from({ length: 40 }, (_, i) => { const t = (i / 40) * Math.PI * 2 * 0.92; return [fx + 60 * Math.cos(t), fy + 60 * Math.sin(t)]; });
  const vorher = (await striche(P)).length;
  await P.evaluate(() => { window.__toasts = []; });
  await zug(P, kreisFrei, { id: 23, halten: 600 });
  await P.waitForTimeout(400);
  pruefe('F4 Kreis auf freier Fläche: Halten rastet ein (unverändert)', /eingerastet/.test(await toasts(P)) && (await striche(P)).length === vorher + 1, `${await toasts(P)}`);
  await ctx.close();
}

// ══ G: Zoom ══════════════════════════════════════════════════════════
console.log('\n════ G: Zoom ════');
for (const z of [0.5, 2]) {
  const { ctx, P } = await seite();
  await mitte(P, ['a', 'b']); await zoomAuf(P, z); await mitte(P, ['a', 'b']);
  await zeichenmodus(P);
  const k = umschliessend([await karte(P, 'a'), await karte(P, 'b')]);
  await zug(P, ellipse(k, { rand: 36, umlauf: 1.3, spirale: 0.2 }), { id: 31 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe(`G1 Zoom ${Math.round(z * 100)} %: überschießendes Lasso markiert die zwei Karten`, (await markiert(P)) === 'a,b', `${await markiert(P)} · Zoom ${(await zoomVon(P)).toFixed(2)}`);
  await ctx.close();
}
{
  // G2: weit herausgezoomt ist eine Karte winzig; ein kleines „o" beim Schreiben (24 px) mitten auf ihr bleibt Schrift
  const { ctx, P } = await seite();
  await mitte(P, ['klein']); await zoomAuf(P, 0.25); await mitte(P, ['klein']);
  await zeichenmodus(P);
  const kl = await karte(P, 'klein');
  const o = Array.from({ length: 28 }, (_, i) => { const t = (i / 26) * Math.PI * 2; return [kl.cx + 11 * Math.cos(t), kl.cy + 11 * Math.sin(t)]; });
  await zug(P, o, { id: 32 });
  await P.waitForTimeout(700);
  pruefe('G2 Zoom 25 %: ein kleines „o" auf einer Karte bleibt Schrift, markiert nichts', (await markiert(P)) === '' && (await striche(P)).length === 1, `${await markiert(P)} · Striche ${(await striche(P)).length} · Zoom ${(await zoomVon(P)).toFixed(2)}`);
  await ctx.close();
}
{
  // G3: weit hineingezoomt — Lasso um eine kleine Karte (gut 300 px auf dem Schirm) markiert
  const { ctx, P } = await seite();
  await mitte(P, ['klein']); await zoomAuf(P, 3); await mitte(P, ['klein']);
  await zeichenmodus(P);
  const kl = await karte(P, 'klein');
  await zug(P, ellipse(kl, { rand: 30, umlauf: 1.02, n: 48 }), { id: 33 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0, null, 3000);
  pruefe('G3 Zoom 300 %: Lasso um eine Karte markiert sie', (await markiert(P)) === 'klein', `${await markiert(P)} · Karte ${kl.w.toFixed(0)}×${kl.h.toFixed(0)} · Zoom ${(await zoomVon(P)).toFixed(2)}`);
  await ctx.close();
}

// ══ H: Lasso-Mitte über einer Notiz mit Text ═════════════════════════
console.log('\n════ H: Lasso-Mitte über Text ════');
{
  const { ctx, P } = await seite();
  await mitte(P, ['c', 'gross']);
  await zeichenmodus(P);
  // Eckige Schleife um Karte C und das linke Drittel der hohen Text-Notiz: ihre Mitte liegt über dem Text der Notiz
  const c = await karte(P, 'c'); const g = await karte(P, 'gross');
  const L = g.x - 25, R = c.cx + 8, O = c.y - 15, U = g.u + 20;
  const rechteck = [];
  for (let x = L; x <= R; x += 14) rechteck.push([x, O]);
  for (let y = O; y <= U; y += 14) rechteck.push([R, y]);
  for (let x = R; x >= L; x -= 14) rechteck.push([x, U]);
  for (let y = U; y >= O; y -= 14) rechteck.push([L, y]);
  const mitteUeberText = await P.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.react-flow__node[data-id="gross"]'), [(L + R) / 2, (O + U) / 2]);
  pruefe('H0 (Aufbau) die Mitte der Schleife liegt über der Text-Notiz', mitteUeberText);
  await zug(P, rechteck, { id: 41 });
  await warteBis(P, () => document.querySelectorAll('.react-flow__node.selected').length > 0 || window.__toasts.length > 0, null, 3000);
  const sel = await markiert(P);
  pruefe('H1 großes Lasso über einem Teil der Text-Notiz markiert Karte C, keine Wörter', sel === 'c' && !/Wörter markiert|„.*" markiert/.test(await toasts(P)), `${sel} · ${await toasts(P)}`);
  await ctx.close();
}

// ══ I: Gesten, die bleiben ═══════════════════════════════════════════
console.log('\n════ I: Was bleibt ════');
{
  const { ctx, P } = await seite();
  await mitte(P, ['a', 'b']);
  await zeichenmodus(P);
  // I1: Kreis auf leerer Fläche bleibt Zeichnung
  const [fx, fy] = await frei(P);
  const leer = Array.from({ length: 50 }, (_, i) => { const t = (i / 48) * Math.PI * 2; return [fx + 80 * Math.cos(t), fy + 60 * Math.sin(t)]; });
  await zug(P, leer, { id: 51 });
  await P.waitForTimeout(600);
  pruefe('I1 Kreis ohne Karten bleibt eine Zeichnung', (await striche(P)).length === 1 && (await markiert(P)) === '', `Striche ${(await striche(P)).length} · ${await markiert(P)}`);
  // I2: Durchstreichen löscht ihn
  const kritzel = [];
  for (let i = 0; i < 14; i += 1) kritzel.push([fx - 70 + (i % 2 ? 140 : 0), fy - 40 + i * 6]);
  const dicht = [];
  for (let i = 1; i < kritzel.length; i += 1) for (let s = 0; s < 6; s += 1) dicht.push([kritzel[i - 1][0] + (kritzel[i][0] - kritzel[i - 1][0]) * s / 6, kritzel[i - 1][1] + (kritzel[i][1] - kritzel[i - 1][1]) * s / 6]);
  await zug(P, dicht, { id: 52 });
  await P.waitForTimeout(600);
  pruefe('I2 Durchstreichen löscht den Kreis (unverändert)', (await striche(P)).length === 0 && /Durchgestrichen/.test(await toasts(P)), `Striche ${(await striche(P)).length} · ${await toasts(P)}`);
  // I3: kleine Schleife um ein Wort bleibt Text-Geste
  await mitte(P, ['t']);
  await P.evaluate(() => { window.__toasts = []; });
  const w = await P.evaluate(() => {
    const el = document.querySelector('.react-flow__node[data-id="t"] .bn-block-content');
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let tn;
    while ((tn = tw.nextNode()) && !tn.data.includes('Äpfel'));
    const i = tn.data.indexOf('Äpfel');
    const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 5);
    const b = r.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, r: b.right, u: b.bottom };
  });
  await zug(P, ellipse(w, { rand: 9, umlauf: 1.02, n: 36 }), { id: 53 });
  await warteBis(P, () => window.__toasts.length > 0, null, 3000);
  pruefe('I3 kleine Schleife um ein Wort markiert das Wort (Text-Geste bleibt)', /„Äpfel" markiert/.test(await toasts(P)), await toasts(P));
  await ctx.close();
}

// ══ J: Texte ═════════════════════════════════════════════════════════
console.log('\n════ J: Hilfe ════');
{
  const js = (await import('node:fs')).readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
  pruefe('J1 die Hilfe nennt das Lasso auch für Rahmen und überschießende Schleifen', js.includes('Die Schleife darf über den Anfang hinausfahren') && js.includes('The loop may overshoot its start'));
}

await browser.close();
app.close();
console.log(`\nm562-stift-lasso: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
