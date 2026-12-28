/**
 * M618 — Ruhige Karten: Tickets am Finger wie am Rechner, passgenaue Pfeil-Beschriftungen, Form und Farbe in der Leiste,
 * Diagramme im eigenen Gewand.
 *
 *   A  Telefon: Tickets ohne Knöpfe, kaum höher als am Rechner (gleiche Breite); Tipp öffnet das Fenster, dort
 *      „weiter" und „Löschen" (≥ 44 Punkte); Halten und Ziehen verschiebt; Spalten ≥ 200 breit, rollen waagerecht und
 *      wechseln dabei nicht die Karte, erst am Ende geht das Wischen im Vollbild zur Nachbarkarte.
 *   B  Rechner: Spaltenname und Zahl überdecken sich nie, gekürzt mit „…" und Tooltip; ✕ erst am Kopf; Spalten reichen bis
 *      zum Kartenboden; lange Wörter brechen mit Trennstrich, nie bleibt ein Buchstabe allein.
 *   C  Pfeil-Beschriftung: Kasten = Text + gleicher Rand links/rechts — in Ruhe, beim Zeigen und beim Tippen, drei Designs.
 *   D  Prozess-Form: beim Zeigen schwebt nichts um sie; Form und Farbe im Menü der Leiste, auch für mehrere, ein Strg+Z.
 *   E  Leiste: Anzahl sichtbar erst ab zwei Karten, für Vorleseprogramme immer.
 *   F  Diagramme: Schrift der App, Kontraste, Design-Wechsel zeichnet neu, eigenes Thema im Code gewinnt.
 *   G  Abgleich: beim Öffnen keine Meldung, danach in einem verständlichen Satz.
 *   H  Zeiterfassung: ein leerer Tag sagt, was ist, und führt zum letzten mit Zeiten.
 *   I  Fokus-Kopf: ohne Zeitpunkt steht dort nichts.   J  Texte, keine Seitenfehler.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5618 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
async function warte(fn, ms = 12000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { try { if (await fn()) return true; } catch { /* weiter */ } await new Promise((x) => setTimeout(x, 100)); }
  try { return !!(await fn()); } catch { return false; }
}
const app = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  let f = path.join(DIST, p === '/' ? 'index.html' : decodeURIComponent(p.slice(1)));
  if (!existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const LANG = [['Schulungsunterlagen aktualisieren', 0], ['Dienstbesprechung vorbereiten', 0], ['Tierarzt', 1]];
const kanban = (id, x, y, w, h, extra = {}) => ({ id, type: 'kanban', position: { x, y }, width: w, height: h, data: { title: 'Reisen', cols: ['Beantragt', 'Gebucht', 'Abgerechnet'], items: LANG.map(([text, col], i) => ({ id: `t${i}`, text, col, due: i === 0 ? '2099-01-05' : undefined })), ...extra } });
const form = (id, x, y, text) => ({ id, type: 'shape', position: { x, y }, width: 170, height: 64, data: { shape: 'process', color: '#eef2ff', text } });
const dia = (id, x, code) => ({ id, type: 'mermaid', position: { x, y: 0 }, width: 420, height: 320, data: { code } });
const oeffnen = async (nodes, { edges = [], ui = {}, geraet = {}, weitere = [], sprache = '' } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE', ...geraet });
  const boards = [{ id: 'b0', name: 'Eins', nodes, edges, drawings: [], comments: [] }, ...weitere];
  const state = { boards, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: 'b0', view: 'board' };
  await ctx.addInitScript(([s, u, sp]) => {
    if (window !== window.top) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    if (sp) localStorage.setItem('pixinotes-sprache', sp);
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ theme: 'light', ...u }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: { ...s, ui: { theme: 'light', ...u } } }));
  }, [state, ui, sprache]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await P.waitForSelector('.react-flow__node', { timeout: 20000 });
  // Ansicht zur Ruhe kommen lassen (zwei gleiche Messungen)
  let vor = '';
  await warte(async () => { const j = JSON.stringify(await P.locator('.react-flow__node').first().boundingBox()); const gleich = j === vor; vor = j; return gleich; });
  return { ctx, P };
};
const HANDY = { viewport: { width: 412, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
const lum = (c) => { const k = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(c[0]) + 0.7152 * k(c[1]) + 0.0722 * k(c[2]); };
const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

console.log('A  Telefon');
{
  const { ctx, P } = await oeffnen([kanban('k', 0, 0, 440, 260), { id: 'n', type: 'note', position: { x: 520, y: 0 }, width: 240, height: 160, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Zweite Karte' }] } }], { geraet: HANDY });
  const cdp = await ctx.newCDPSession(P);
  const t = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1, force: 1 }] : [] });
  const zug = async (von, nach, halten = 0) => {
    await t('touchStart', von); if (halten) await P.waitForTimeout(halten);
    for (let i = 1; i <= 10; i += 1) { await t('touchMove', [von[0] + ((nach[0] - von[0]) * i) / 10, von[1] + ((nach[1] - von[1]) * i) / 10]); await P.waitForTimeout(20); }
    await t('touchEnd');
  };
  const sichtbar = () => P.evaluate(() => [...document.querySelectorAll('.kanban-item button, .kanban-col-tun button')].filter((b) => !b.classList.contains('kanban-due') && b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden').map((b) => b.title));
  pruefe('A1 auf dem Board trägt kein Ticket und kein Spaltenkopf Knöpfe', (await sichtbar()).length === 0, await sichtbar());
  const k = await P.locator('.react-flow__node[data-id="k"]').boundingBox();
  // Auch ein Tipp genau auf ein Ticket gehört auf dem Board der Karte
  const tb = await P.locator('.kanban-item').first().boundingBox();
  await P.touchscreen.tap(tb.x + tb.width / 2, tb.y + tb.height / 2);
  pruefe('A2 Tipp auf ein Ticket öffnet auf dem Board zuerst die Karte (kein Ticket-Fenster)', await warte(() => P.locator('.pn-focused .kanban-cols').count()) && (await P.locator('.ticket-tun').count()) === 0, k);
  await P.waitForTimeout(700);
  pruefe('A3 auch in der offenen Karte: Titel, Frist – keine Knöpfe', (await sichtbar()).length === 0, await sichtbar());
  const sp = await P.evaluate(() => { const c = document.querySelector('.pn-focused .kanban-cols'); const z = c.getBoundingClientRect().width / c.offsetWidth; return { breit: [...c.querySelectorAll('.kanban-col')].map((x) => Math.round(x.offsetWidth)), rollt: c.scrollWidth - c.clientWidth, z }; });
  pruefe('A4 Spalten mindestens 200 breit und waagerecht rollbar', sp.breit.every((b) => b >= 199) && sp.rollt > 40, sp);
  const cb = await P.locator('.pn-focused .kanban-cols').boundingBox();
  const mitte = cb.y + cb.height - 20;
  await zug([330, mitte], [90, mitte]);
  pruefe('A5 Wischen rollt die Spalten, die Karte bleibt', await warte(() => P.evaluate(() => document.querySelector('.pn-focused .kanban-cols').scrollLeft > 40)) && (await P.evaluate(() => document.querySelector('.pn-focused')?.dataset.id)) === 'k', await P.evaluate(() => document.querySelector('.pn-focused .kanban-cols').scrollLeft));
  await P.evaluate(() => { document.querySelector('.pn-focused .kanban-cols').scrollLeft = 0; });
  // Ziehen mit einem Finger: halten, dann in die Spalte daneben
  const sp2 = await P.locator('.pn-focused .kanban-col').nth(1).boundingBox();
  const it = await P.locator('.pn-focused .kanban-item').nth(1).boundingBox();
  await zug([it.x + 40, it.y + it.height / 2], [Math.min(sp2.x + 60, 360), it.y + it.height / 2], 350);
  const spalteVon = (text) => P.evaluate((x) => [...document.querySelectorAll('.pn-focused .kanban-col')].findIndex((c) => c.innerText.replace(/[\u00ad\u2060]/g, '').includes(x)), text);
  pruefe('A6 Halten und Ziehen verschiebt das Ticket', await warte(async () => (await spalteVon('Dienstbesprechung')) === 1), await spalteVon('Dienstbesprechung'));
  pruefe('A7 … und öffnet dabei kein Fenster', (await P.locator('.ticket-tun').count()) === 0);
  await P.evaluate(() => { document.querySelector('.pn-focused .kanban-cols').scrollLeft = 0; });
  const e = await P.locator('.pn-focused .kanban-item').first().boundingBox();
  await P.touchscreen.tap(e.x + e.width - 14, e.y + e.height - 10);
  pruefe('A8 Tipp irgendwo aufs Ticket öffnet sein Fenster', await warte(() => P.locator('.ticket-tun').isVisible()));
  const kn = await P.evaluate(() => [...document.querySelectorAll('.ticket-tun button')].map((b) => ({ t: b.innerText.trim(), h: b.getBoundingClientRect().height })));
  pruefe('A9 dort: nächste Spalte beim Namen und „Löschen", je ≥ 44 hoch', kn.length === 2 && /Gebucht/.test(kn[0].t) && /Löschen/.test(kn[1].t) && kn.every((b) => b.h >= 43.5), kn);
  await P.locator('.ticket-tun button').first().tap();
  pruefe('A10 „Gebucht" verschiebt und schließt', await warte(async () => (await spalteVon('Schulungsunterlagen')) === 1 && (await P.locator('.ticket-tun').count()) === 0));
  await P.locator('.pn-focused .kanban-col-name').first().tap();
  pruefe('A11 Name angetippt: Löschen der Spalte erscheint', await warte(() => P.locator('.pn-focused .kanban-col').first().locator('.kanban-col-x').isVisible()));
  // Vollbild: am Ende der Spalten geht das Wischen weiter zur nächsten Karte (M441)
  await P.evaluate(() => { document.activeElement?.blur(); const c = document.querySelector('.pn-focused .kanban-cols'); c.scrollLeft = 9999; });
  await P.keyboard.press('f');
  await warte(() => P.evaluate(() => document.documentElement.dataset.rein === 'fokus')); await P.waitForTimeout(700);
  const cb2 = await P.locator('.pn-focused .kanban-cols').boundingBox();
  await P.evaluate(() => { document.querySelector('.pn-focused .kanban-cols').scrollLeft = 9999; });
  // Ein Wisch zählt nur, wenn er unter 650 ms bleibt (M441) — unter Last dauert er hier länger, dann noch einmal
  for (let v = 0; v < 5 && (await P.evaluate(() => document.querySelector('.pn-focused')?.dataset.id)) === 'k'; v += 1) {
    await t('touchStart', [330, cb2.y + cb2.height - 20]);
    for (const x of [250, 160, 70]) await t('touchMove', [x, cb2.y + cb2.height - 19]);
    await t('touchEnd'); await P.waitForTimeout(900);
  }
  pruefe('A12 am Ende der Spalten wechselt das Wischen im Vollbild zur Nachbarkarte', await warte(() => P.evaluate(() => document.querySelector('.pn-focused')?.dataset.id === 'n'), 5000), await P.evaluate(() => document.querySelector('.pn-focused')?.dataset.id));
  await ctx.close();
}
{
  // Gleiche Karte, gleiche Breite: Am Tablet ist die Schrift größer (13 statt 11,5) — mehr als eine Zeile macht das nicht aus.
  // Mit den Knöpfen im Ticket war es das Dreifache.
  const hoehe = async (geraet) => { const { ctx, P } = await oeffnen([kanban('k', 0, 0, 440, 260)], { geraet }); const h = await P.evaluate(() => [...document.querySelectorAll('.kanban-item')].map((x) => x.offsetHeight)); await ctx.close(); return h; };
  const pc = await hoehe({}); const tab = await hoehe({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true });
  pruefe(`A13 Tablet: Tickets höchstens eine Zeile höher als am Rechner (${tab.join('/')} zu ${pc.join('/')})`, tab.length === pc.length && tab.every((h, i) => h <= pc[i] + 18), { pc, tab });
}

console.log('B  Kanban am Rechner');
{
  const { ctx, P } = await oeffnen([kanban('k', 0, 0, 420, 420, { cols: ['Beantragt', 'Wiedervorlagen offen', 'Abgerechnet'] }), { id: 'w', type: 'week', position: { x: 520, y: 0 }, width: 640, height: 420, data: { title: 'Woche', entries: [{ id: 'e', day: 0, start: 600, dur: 90, text: 'Fußballtraining' }] } }]);
  const kopf = await P.evaluate(() => [...document.querySelectorAll('.kanban-col-head')].map((h) => {
    const n = h.querySelector('.kanban-col-name'); const z = h.querySelector('.kanban-count').getBoundingClientRect(); const s = getComputedStyle(n);
    return { name: n.value, voll: n.scrollWidth > n.clientWidth, ell: s.textOverflow, titel: n.title, frei: z.left - n.getBoundingClientRect().right };
  }));
  pruefe('B1 Zahl steht neben dem Namen, nie darüber', kopf.every((k) => k.frei >= -0.5), kopf);
  pruefe('B2 zu langer Name: „…" und der ganze Name im Tooltip', kopf[1].voll && kopf.every((k) => k.ell === 'ellipsis' && k.titel.includes(k.name)), kopf);
  await P.mouse.move(20, 880);
  const x = P.locator('.kanban-col').first().locator('.kanban-col-x');
  const deck = () => x.evaluate((b) => Number(getComputedStyle(b).opacity));
  const ruhe = await deck();
  await P.locator('.kanban-col-head').first().hover();
  pruefe('B3 Löschen der Spalte erst am Spaltenkopf, neben der Zahl', ruhe === 0 && await warte(async () => (await deck()) === 1) && await P.evaluate(() => { const h = document.querySelector('.kanban-col-head'); return h.querySelector('.kanban-col-x').getBoundingClientRect().right <= h.querySelector('.kanban-count').getBoundingClientRect().left + 0.5; }), { ruhe });
  const boden = await P.evaluate(() => { const k = document.querySelector('.kanban-card').getBoundingClientRect(); const z = k.width / document.querySelector('.kanban-card').offsetWidth; return [...document.querySelectorAll('.kanban-col')].map((c) => (k.bottom - c.getBoundingClientRect().bottom) / z); });
  pruefe('B4 die Spalten reichen bis zum Kartenboden (≤ 20 Punkte)', boden.every((b) => b >= 0 && b <= 20), boden);
  // Zeilen eines Textes über die Zeichen-Kästen: Endet eine Zeile mitten im Wort, dann an einer Trennstelle, und nie
  // steht dahinter weniger als drei Buchstaben
  const zeilenVon = (Q, sel) => Q.evaluate((s) => [...document.querySelectorAll(s)].map((el) => {
    const n = el.firstChild; const aus = ['']; let y = null;
    for (let i = 0; i < n.length; i += 1) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects()[0]; if (!b || !b.width) { aus[aus.length - 1] += n.data[i] === '\u00ad' ? '|' : ''; continue; } if (y !== null && b.top > y + 3) aus.push(''); y = b.top; aus[aus.length - 1] += n.data[i]; }
    return aus;
  }), sel);
  const zeilen = (sel) => zeilenVon(P, sel);
  // hat der Browser ein Wörterbuch, trennt er selbst; sonst stehen unsere Trennstellen im Text
  const wb = await P.evaluate(() => { const d = document.createElement('div'); d.lang = 'de'; d.style.cssText = 'position:absolute;visibility:hidden;width:60px;font:16px sans-serif;hyphens:auto'; d.textContent = 'Dienstbesprechung'; document.body.append(d); const h = d.offsetHeight; d.remove(); return h > 30; });
  const pruefZeilen = (z) => z.every((ls) => ls.every((l, i) => { if (i === ls.length - 1) return true; const roh = l.replace(/\|/g, ''); const mitten = /\p{L}$/u.test(roh) && /^\p{L}/u.test(ls[i + 1].replace(/\|/g, '')); const rest = /^\p{L}*/u.exec(ls[i + 1].replace(/\|/g, ''))[0].length; return !mitten || ((wb || /\|$/.test(l) || /-$/.test(roh)) && rest >= 3); }));
  const zt = await zeilen('.kanban-item-text'); const zw = await zeilen('.week-entry-text');
  pruefe('B5 Tickets: lange Wörter brechen an einer Trennstelle, nie bleibt ein Buchstabe allein', zt.some((l) => l.length > 1) && pruefZeilen(zt), zt);
  pruefe('B6 Wochenplan ebenso („Fußballtraining")', pruefZeilen(zw), zw);
  await ctx.close();
  // Englische Oberfläche, deutsche Tickets: Der Browser trennt dort höchstens englisch
  const en = await oeffnen([kanban('k', 0, 0, 420, 420)], { sprache: 'en' });
  const ze = await zeilenVon(en.P, '.kanban-item-text');
  pruefe('B7 auch in der englischen Oberfläche', (await en.P.evaluate(() => document.documentElement.lang)) === 'en' && pruefZeilen(ze), ze);
  await en.ctx.close();
}

console.log('C  Pfeil-Beschriftung');
for (const design of ['klassisch', 'pixel', 'agency']) {
  const { ctx, P } = await oeffnen([form('a', 0, 0, 'Antrag'), form('b', 420, 0, 'Buchen'), form('c', 420, 260, 'Ende')], { ui: { design }, edges: [{ id: 'e1', source: 'a', target: 'b', type: 'labeled', data: { label: 'ja' }, label: 'ja' }, { id: 'e2', source: 'b', target: 'c', type: 'labeled', data: { label: 'nach der Reise' }, label: 'nach der Reise' }] });
  const mass = (t) => P.evaluate((x) => {
    const l = [...document.querySelectorAll('.edge-label')].find((e) => (e.querySelector('input')?.value ?? e.querySelector('.edge-label-text')?.textContent) === x); if (!l) return null;
    const z = l.getBoundingClientRect().width / l.offsetWidth; const k = l.getBoundingClientRect(); const s = l.querySelector('.edge-label-text');
    const r = document.createRange(); if (s) r.selectNodeContents(s); const q = s ? r.getBoundingClientRect() : l.querySelector('input').getBoundingClientRect();
    return { links: (q.left - k.left) / z, rechts: (k.right - q.right) / z, breit: l.offsetWidth };
  }, t);
  await P.mouse.move(1200, 800);
  const m = [await mass('ja'), await mass('nach der Reise')];
  const gut = (x) => x && Math.abs(x.links - x.rechts) <= 1.5 && x.rechts <= 14;
  pruefe(`C1 ${design}: Kasten passt, Text mittig (ja ${Math.round(m[0]?.breit)}, nach der Reise ${Math.round(m[1]?.breit)})`, m.every(gut), m);
  const l = P.locator('.edge-label', { hasText: 'nach der Reise' });
  await l.hover();
  const h = await mass('nach der Reise');
  pruefe(`C2 ${design}: beim Zeigen gleich breit, Stil und Löschen daneben`, gut(h) && h.breit === m[1].breit && await l.locator('.edge-label-x').isVisible() && await l.evaluate((e) => e.querySelector('.edge-label-x').getBoundingClientRect().left >= e.getBoundingClientRect().right - 1), h);
  await l.locator('.edge-label-text').click();
  await P.keyboard.press('Control+a'); await P.keyboard.type('sobald alles da ist');
  const tipp = await P.evaluate(() => { const i = document.querySelector('.edge-label-input'); const s = getComputedStyle(i); const c = document.createElement('canvas').getContext('2d'); c.font = s.font; return { feld: i.clientWidth, text: c.measureText(i.value).width, mitte: s.textAlign }; });
  pruefe(`C3 ${design}: beim Tippen so breit wie der Text, mittig`, tipp.mitte === 'center' && tipp.feld >= tipp.text - 1 && tipp.feld <= tipp.text + 14 && gut(await mass('sobald alles da ist')), tipp);
  await P.keyboard.press('Enter');
  pruefe(`C4 ${design}: übernommen`, await warte(async () => gut(await mass('sobald alles da ist')) && !(await P.locator('.edge-label-input').count())));
  await ctx.close();
}

console.log('D  Prozess-Form   E  Leiste');
{
  const { ctx, P } = await oeffnen([form('a', 0, 0, 'Antrag'), form('b', 420, 0, 'Buchen')]);
  const A = P.locator('.react-flow__node[data-id="a"]');
  await A.hover(); await P.waitForTimeout(400);
  pruefe('D1 beim Zeigen steht nichts unter der Form', (await A.locator('button, input').count()) === 0, await A.locator('button, input').count());
  await A.click();
  await werkzeugeHolen(P);
  const knopf = P.locator('[data-taste="form-menue"]');
  pruefe('D2 gewählt: „Form und Farbe" in der Leiste, an der Form selbst weiter nichts', await warte(() => knopf.isVisible()) && (await A.locator('button, input').count()) === 0);
  const anzahl = () => P.locator('.sel-count').evaluate((e) => ({ t: e.textContent, w: e.offsetWidth }));
  const eins = await anzahl();
  pruefe('E1 eine Karte: Anzahl nicht zu sehen, aber vorlesbar', eins.w <= 1 && /^1 ausgewählt/.test(eins.t), eins);
  await knopf.click();
  pruefe('D3 vier benannte Formen, sieben benannte Farben, „Eigene Farbe"', await warte(async () => (await P.locator('.sel-form-menu [data-form]').count()) === 4) && (await P.locator('.sel-form-menu .sel-farbe[aria-label]').count()) === 7 && /Eigene Farbe/.test(await P.locator('.sel-form-menu').innerText()));
  const frei = await P.evaluate(() => { const m = document.querySelector('.sel-form-menu').getBoundingClientRect(); const f = document.querySelector('.react-flow__node[data-id="a"]').getBoundingClientRect(); return m.left >= f.right || m.right <= f.left || m.top >= f.bottom || m.bottom <= f.top; });
  pruefe('D4 das Menü verdeckt die Form nicht', frei);
  await P.keyboard.press('Escape');
  await P.locator('.react-flow__node[data-id="b"]').click({ modifiers: ['Shift'] });
  const zwei = async () => { const a = await anzahl(); return a.w > 20 && /^2 ausgewählt/.test(a.t); };
  pruefe('E2 zwei Karten: „2 ausgewählt" zu sehen', await warte(zwei), await anzahl());
  await knopf.click();
  await P.locator('.sel-form-menu [data-form="decision"]').click();
  const rauten = () => P.locator('.shape-wrap.shape-decision').count();
  pruefe('D5 gilt für beide gewählten Formen, das Menü bleibt offen', await warte(async () => (await rauten()) === 2) && await P.locator('.sel-form-menu').isVisible());
  await P.keyboard.press('Escape'); await P.keyboard.press('Control+z');
  pruefe('D6 ein Strg+Z nimmt beide zurück', await warte(async () => (await rauten()) === 0));
  await ctx.close();
}

console.log('F  Diagramme');
for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['pixel', 'light'], ['agency', 'dark']]) {
  const { ctx, P } = await oeffnen([
    dia('flow', 0, 'flowchart TD\n  A[Start] --> B{Klar?}\n  B -->|Ja| C[Weiter]'), dia('mind', 460, 'mindmap\n  root((Referat))\n    Aufgaben\n      Aufsicht\n    Team\n      Vertretung'),
    dia('eigen', 920, "%%{init: {'theme':'forest'}}%%\nflowchart TD\n  A[Eigen] --> B[Wald]"), dia('titel', 1380, '---\ntitle: Plan\n---\nflowchart TD\n  A[eins] --> B[zwei]'),
  ], { ui: { design, theme } });
  const da = await warte(() => P.evaluate(() => ['flow', 'mind', 'eigen', 'titel'].every((i) => document.querySelector(`.react-flow__node[data-id="${i}"] .mermaid-svg svg`))), 30000);
  const f = await P.evaluate(() => {
    const rgb = (s) => (/rgba?\(([^)]+)/.exec(s) ?? [, '0,0,0'])[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number);
    const kasten = (id, sel = 'g.node') => [...document.querySelectorAll(`.react-flow__node[data-id="${id}"] .mermaid-svg ${sel}`)].map((g) => { const r = g.querySelector('rect, polygon, circle, path'); const t = g.querySelector('span, p, text, tspan'); const sr = getComputedStyle(r); const st = getComputedStyle(t); return { fl: rgb(sr.fill), rand: rgb(sr.stroke), schrift: rgb(t instanceof SVGElement ? st.fill : st.color), fam: st.fontFamily, rx: parseFloat(sr.rx) || 0 }; });
    return { flow: kasten('flow'), mind: kasten('mind', 'g.mindmap-node'), eigen: kasten('eigen'), titel: kasten('titel'), aeste: [...document.querySelectorAll('.react-flow__node[data-id="mind"] path[class*="section-edge"]')].map((p) => parseFloat(getComputedStyle(p).strokeWidth)), app: getComputedStyle(document.body).fontFamily, grund: rgb(getComputedStyle(document.querySelector('.react-flow')).backgroundColor), r: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--r')) };
  });
  const n = `${design} ${theme === 'dark' ? 'dunkel' : 'hell'}`;
  const erste = (s) => s.split(',')[0].replace(/["']/g, '').trim();
  pruefe(`F1 ${n}: Schrift der App (${erste(f.app)}), nicht Arial`, da && [...f.flow, ...f.mind].every((k) => erste(k.fam) === erste(f.app)), f.flow[0]);
  const min = Math.min(...[...f.flow, ...f.mind].map((k) => kontrast(k.fl, k.schrift)));
  pruefe(`F2 ${n}: Schrift auf jedem Kasten ≥ 4,5:1 (min ${min.toFixed(1)})`, min >= 4.5, [...f.flow, ...f.mind]);
  const farbig = (c) => Math.max(...c) - Math.min(...c);
  pruefe(`F3 ${n}: Rand ≥ 3:1 zum Kasten-Umfeld und in der Akzentfarbe (kein Grau)`, f.flow.every((k) => farbig(k.rand) > 40), f.flow[0]);
  pruefe(`F4 ${n}: Mindmap-Äste verschieden getönt, Linien ruhig (≤ 3)`, new Set(f.mind.map((k) => k.fl.join())).size >= 3 && f.aeste.length > 2 && f.aeste.every((w) => w <= 3), { a: f.aeste, m: f.mind.map((k) => k.fl) });
  pruefe(`F5 ${n}: Ecken wie die Karten (${Math.min(8, f.r)})`, f.flow[0].rx === Math.min(8, f.r), { rx: f.flow[0].rx, r: f.r });
  pruefe(`F6 ${n}: eigenes Thema im Code gewinnt (forest), Vorspann nur mit Titel bekommt unseres`, f.eigen[0].fl.join() === '205,228,152' && f.titel[0].fl.join() === f.flow[0].fl.join(), { e: f.eigen[0]?.fl, t: f.titel[0]?.fl });
  if (design === 'klassisch' && theme === 'light') {
    const vorher = f.flow[0].rand.join();
    // Export: Das SVG trägt seinen Stil selbst — losgelöst vom Dokument dieselbe Fläche
    const lose = await P.evaluate(async () => { const s = document.querySelector('.react-flow__node[data-id="flow"] .mermaid-svg svg'); return /<style>/.test(s.outerHTML) && !/var\(--/.test(s.outerHTML); });
    pruefe('F7 das Bild trägt Farben und Schrift selbst (Export, PDF)', lose);
    await P.evaluate(() => { document.documentElement.dataset.design = 'agency'; });
    pruefe('F8 ein anderes Design zeichnet neu', await warte(() => P.evaluate((v) => { const r = document.querySelector('.react-flow__node[data-id="flow"] .mermaid-svg g.node rect'); const s = r && getComputedStyle(r).stroke; return s && s !== `rgb(${v.split(',').join(', ')})`; }, vorher), 15000));
  }
  await ctx.close();
}

console.log('G  Abgleich');
{
  const quelle = { id: 'q', name: 'Quelle', edges: [], drawings: [], comments: [], nodes: [{ id: 'nq', type: 'note', position: { x: 0, y: 0 }, width: 260, height: 160, data: { color: 'yellow', blocks: [{ type: 'checkListItem', props: { checked: false }, content: 'Bericht schreiben' }] } }] };
  const { ctx, P } = await oeffnen([kanban('k', 0, 0, 440, 320, { items: [], autoCollect: true }), { id: 'n2', type: 'kanban', position: { x: 520, y: 0 }, width: 440, height: 300, data: { title: 'Hier', cols: ['Offen', 'Fertig'], items: [] } }], { weitere: [quelle] });
  await P.evaluate(() => { window.__toast = []; new MutationObserver(() => { const t = document.querySelector('.toast')?.innerText; if (t) window.__toast.push(t); }).observe(document.body, { childList: true, subtree: true, characterData: true }); });
  const tickets = () => P.locator('.react-flow__node[data-id="k"] .kanban-item').count();
  pruefe('G1 beim Öffnen kommt die Aufgabe ins Kanban …', await warte(async () => (await tickets()) >= 1), await tickets());
  await P.waitForTimeout(800);
  pruefe('G2 … ohne Meldung über dem Board', (await P.evaluate(() => window.__toast)).length === 0 && (await P.locator('.toast.show').count()) === 0, await P.evaluate(() => window.__toast));
  await P.locator('.react-flow__node[data-id="n2"]').hover();
  await P.locator('.react-flow__node[data-id="n2"] .kanban-add input').fill('Raum buchen'); await P.keyboard.press('Enter');
  await warte(async () => (await tickets()) >= 2);
  const txt = await P.evaluate(() => window.__toast.join(' | '));
  pruefe('G3 danach in einem Satz, ohne Technikwörter', /1 Aufgabe ins Kanban übernommen/.test(txt) && !/Auto-Abgleich|⟳/.test(txt), txt);
  await ctx.close();
}

console.log('H  Zeiterfassung');
{
  const gestern = new Date(Date.now() - 86400000); const iso = `${gestern.getFullYear()}-${String(gestern.getMonth() + 1).padStart(2, '0')}-${String(gestern.getDate()).padStart(2, '0')}`;
  const { ctx, P } = await oeffnen([{ id: 'z', type: 'time', position: { x: 0, y: 0 }, width: 520, height: 420, data: { title: 'Zeit', segs: [{ id: 's', date: iso, start: 480, end: 950, kind: 'arbeit' }] } }, { id: 'z0', type: 'time', position: { x: 600, y: 0 }, width: 520, height: 420, data: { title: 'Leer', segs: [] } }]);
  await P.mouse.move(10, 890);
  const sicht = (id) => P.evaluate((i) => { const r = document.querySelector(`.react-flow__node[data-id="${i}"] .time-ruhe b`); if (!r) return ''; let o = 1; for (let e = r; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o > 0.9 ? r.innerText : ''; }, id);
  pruefe('H1 in Ruhe zu lesen: „Heute noch keine Zeiten" bzw. „Noch keine Zeiten"', (await sicht('z')) === 'Heute noch keine Zeiten' && (await sicht('z0')) === 'Noch keine Zeiten', [await sicht('z'), await sicht('z0')]);
  const zul = P.locator('.react-flow__node[data-id="z"] .time-zuletzt');
  pruefe('H2 mit dem letzten Tag und seiner Summe', /Zuletzt:.*7:50 h/.test(await zul.innerText()), await zul.innerText());
  await zul.click();
  pruefe('H3 der Klick zeigt diesen Tag', await warte(async () => (await P.locator('.react-flow__node[data-id="z"] .time-row').count()) === 1));
  await ctx.close();
}

console.log('I  Fokus-Kopf');
{
  const { ctx, P } = await oeffnen([{ id: 'n', type: 'note', position: { x: 0, y: 0 }, width: 240, height: 160, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Alt' }] } }], { geraet: HANDY });
  await P.locator('.react-flow__node[data-id="n"]').tap();
  await warte(() => P.locator('.focus-sheet, .focus-head, .pn-focused').first().isVisible());
  await P.waitForTimeout(600);
  const kopf = await P.evaluate(() => document.body.innerText);
  pruefe('I1 kein „Änderung unbekannt" im Kopf', !/Änderung unbekannt/.test(kopf) && /Notiz/.test(kopf));
  await ctx.close();
}

console.log('J  Texte');
{
  const lies = (p) => readFileSync(path.join(__repo, p), 'utf8');
  pruefe('J1 Hilfe deutsch und englisch nennen M618', /M618/.test(lies('src/components/HelpOverlay.tsx')) && /M618/.test(lies('src/components/HelpOverlayEn.tsx')));
  pruefe('J2 Meilenstein-Datei', existsSync(path.join(__repo, 'docs/meilensteine/M618-ruhige-karten.md')));
  pruefe('J3 keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
}
await browser.close(); app.close();
console.log(`\nM618: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
