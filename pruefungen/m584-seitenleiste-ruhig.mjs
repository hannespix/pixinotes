/**
 * M584 — Seitenleiste ruhiger: Karten nicht mehr automatisch aufgeklappt.
 *
 *   A  Ein geöffnetes Board zeigt im Baum keine Karten, nur die Zahl. Der Pfeil klappt auf;
 *      lange Listen zeigen acht Karten und „Alle 45 Karten zeigen" / „Weniger zeigen".
 *      Ein Boardwechsel klappt nichts auf; was man aufgeklappt hat, bleibt offen – auch nach dem Neuladen.
 *      Dateien und Bilder stehen ohne „Datei: "/„Bild: " da, die Art trägt ein Symbol.
 *   B  Tastatur: → klappt ein Board auf, ↓ läuft über die Karten bis „Alle … zeigen", ← zurück zum Board.
 *   C  Schmal (Ausstülpung hinter der Brotkrume): dieselben Regeln.
 */
// Läuft aus dem Repository: `node pruefungen/m584-seitenleiste-ruhig.mjs`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import { extname, join } from 'node:path';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const DIST = path.join(__repo, 'dist');
const PORT = 5584 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });

const PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const note = (id, t, i) => ({ id, type: 'note', width: 240, position: { x: (i % 6) * 280, y: Math.floor(i / 6) * 220 }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: t }] } });
const ablage = [];
for (let i = 0; i < 45; i += 1) {
  const position = { x: (i % 8) * 280, y: Math.floor(i / 8) * 260 };
  if (i % 3 === 0) ablage.push({ id: `f${i}`, type: 'file', width: 240, position, data: { name: `Protokoll_${String(i).padStart(2, '0')}.pdf`, size: 120000, mime: 'application/pdf' } });
  else if (i % 3 === 1) ablage.push({ id: `i${i}`, type: 'image', width: 240, position, data: { src: PX, name: `Foto ${String(i).padStart(2, '0')}.png` } });
  else ablage.push(note(`n${i}`, `Notiz ${String(i).padStart(2, '0')}`, i));
}
const state = {
  boards: [
    { id: 'b1', name: 'Ablage', edges: [], drawings: [], comments: [], nodes: ablage },
    { id: 'b2', name: 'Woche', edges: [], drawings: [], comments: [], nodes: Array.from({ length: 19 }, (_, i) => note(`w${i}`, `Aufgabe ${String(i + 1).padStart(2, '0')}`, i)) },
    { id: 'b3', name: 'Ideen', edges: [], drawings: [], comments: [], nodes: [note('x1', 'Sammlung', 0), note('x2', 'Skizze', 1)] },
  ],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Referat', boardIds: ['b1', 'b2', 'b3'] }] }],
  activeId: 'b1', view: 'board',
};

async function seite({ viewport = { width: 1440, height: 900 }, mobil = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobil, hasTouch: mobil });
  // Nur beim ersten Laden setzen — das Neuladen in A soll den gemerkten Stand sehen
  await ctx.addInitScript((st) => {
    if (sessionStorage.getItem('m584')) return;
    sessionStorage.setItem('m584', '1');
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, state);
  const P = await ctx.newPage();
  P.fehler = [];
  P.on('pageerror', (e) => { P.fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(1500);
  return { ctx, P };
}
/** Was der Baum unter einem Board zeigt (nur Sichtbares) */
const unter = (P, name, wurzel = '.tabs.spalte') => P.evaluate(({ name, wurzel }) => {
  const zeile = [...document.querySelectorAll(`${wurzel} .side-board`)].find((z) => z.querySelector('.side-board-name')?.textContent.trim() === name);
  const liste = zeile?.nextElementSibling?.matches('.side-cards') ? zeile.nextElementSibling : null;
  const sicht = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const karten = liste ? [...liste.querySelectorAll('.side-card')].filter(sicht) : [];
  const mehr = liste?.querySelector('.side-card-mehr');
  return {
    da: !!zeile,
    aktiv: !!zeile?.classList.contains('active'),
    pfeil: zeile?.querySelector('.side-board-arrow')?.getAttribute('aria-expanded') ?? null,
    zahl: zeile?.querySelector('.side-board-count')?.textContent.trim() ?? null,
    karten: karten.map((k) => k.textContent.trim()),
    arten: karten.map((k) => k.querySelector('svg[role="img"]')?.getAttribute('aria-label') ?? null),
    mehr: mehr && sicht(mehr) ? mehr.textContent.trim() : null,
    mehrAuf: mehr?.getAttribute('aria-expanded') ?? null,
  };
}, { name, wurzel });
const fokus = (P) => P.evaluate(() => ({ k: document.activeElement?.className?.toString() ?? '', t: document.activeElement?.textContent?.trim() ?? '' }));
const taste = async (P, t, n = 1) => { for (let i = 0; i < n; i += 1) { await P.keyboard.press(t); await P.waitForTimeout(120); } };

console.log('════ A: Zu, bis man aufklappt ════');
{
  const { ctx, P } = await seite();
  let a = await unter(P, 'Ablage');
  pruefe('A1 das aktive Board zeigt keine Karten, nur die Zahl', a.aktiv && a.karten.length === 0 && a.zahl === '45' && a.pfeil === 'false' && a.mehr === null, a);
  pruefe('A2 im ganzen Baum steht keine Karte', (await P.locator('.tabs.spalte .side-card').count()) === 0);
  await P.locator('.tabs.spalte .side-board', { hasText: 'Ablage' }).locator('.side-board-arrow').click();
  await P.waitForTimeout(300);
  a = await unter(P, 'Ablage');
  pruefe('A3 der Pfeil klappt auf: acht Karten und „Alle 45 Karten zeigen"', a.pfeil === 'true' && a.karten.length === 8 && a.mehr === 'Alle 45 Karten zeigen' && a.mehrAuf === 'false', a);
  pruefe('A4 Reihenfolge wie auf dem Board', a.karten[0] === 'Protokoll_00.pdf' && a.karten[1] === 'Foto 01.png' && a.karten[2] === 'Notiz 02', a.karten.slice(0, 3));
  pruefe('A5 Dateien und Bilder ohne „Datei: "/„Bild: " – die Art trägt das Symbol',
    a.karten.every((k) => !/^(Datei|Bild):/.test(k)) && a.arten[0] === 'Datei' && a.arten[1] === 'Bild' && a.arten[2] === 'Notiz', [a.karten.slice(0, 3), a.arten.slice(0, 3)]);
  await P.screenshot({ path: `${SD}/m584-a-aufgeklappt.png`, clip: { x: 0, y: 0, width: 300, height: 900 } });
  await P.locator('.tabs.spalte .side-card-mehr').click();
  await P.waitForTimeout(300);
  a = await unter(P, 'Ablage');
  pruefe('A6 „Alle 45 Karten zeigen" zeigt alle – darunter „Weniger zeigen"', a.karten.length === 45 && a.mehr === 'Weniger zeigen' && a.mehrAuf === 'true', [a.karten.length, a.mehr]);
  await P.locator('.tabs.spalte .side-card-mehr').click();
  await P.waitForTimeout(300);
  a = await unter(P, 'Ablage');
  pruefe('A7 „Weniger zeigen" kürzt wieder auf acht', a.karten.length === 8 && a.mehr === 'Alle 45 Karten zeigen', [a.karten.length, a.mehr]);

  // Boardwechsel: das neue Board bleibt zu, das aufgeklappte bleibt offen
  await P.locator('.tabs.spalte .side-board-name', { hasText: 'Woche' }).click();
  await P.waitForTimeout(800);
  const w = await unter(P, 'Woche');
  a = await unter(P, 'Ablage');
  pruefe('A8 Boardwechsel: das geöffnete Board klappt nicht auf', w.aktiv && w.karten.length === 0 && w.zahl === '19', w);
  pruefe('A9 … das aufgeklappte Board bleibt offen', !a.aktiv && a.karten.length === 8, a.karten.length);
  await P.locator('.tabs.spalte .side-board-name', { hasText: 'Ideen' }).click();
  await P.waitForTimeout(800);
  pruefe('A10 auch ein kurzes Board bleibt beim Öffnen zu', (await unter(P, 'Ideen')).karten.length === 0);
  await P.locator('.tabs.spalte .side-board', { hasText: 'Ideen' }).locator('.side-board-arrow').click();
  await P.waitForTimeout(300);
  const i = await unter(P, 'Ideen');
  pruefe('A11 kurze Listen werden nicht gekürzt', i.karten.length === 2 && i.mehr === null, i);
  await P.locator('.tabs.spalte .side-board', { hasText: 'Ideen' }).locator('.side-board-arrow').click();
  await P.waitForTimeout(300);
  pruefe('A12 der Pfeil klappt wieder zu', (await unter(P, 'Ideen')).karten.length === 0);

  // Ein Klick auf eine Karte jenseits der ersten acht (über „Alle zeigen") – sie bleibt im gekürzten Baum sichtbar
  await P.locator('.tabs.spalte .side-board-name', { hasText: 'Ablage' }).click();
  await P.waitForTimeout(800);
  await P.locator('.tabs.spalte .side-card-mehr').click();
  await P.waitForTimeout(300);
  await P.locator('.tabs.spalte .side-card', { hasText: 'Notiz 29' }).click();
  await P.waitForTimeout(900);
  await P.locator('.tabs.spalte .side-card-mehr').click();
  await P.waitForTimeout(300);
  a = await unter(P, 'Ablage');
  const gewaehlt = await P.evaluate(() => [...document.querySelectorAll('.react-flow__node.selected')].map((n) => n.dataset.id));
  pruefe('A13 die gewählte Karte bleibt im gekürzten Baum sichtbar', gewaehlt.includes('n29') ? (a.karten.length === 9 && a.karten[8] === 'Notiz 29') : a.karten.length === 8, { gewaehlt, karten: a.karten.length, letzte: a.karten.at(-1) });

  // Neu laden: gemerkt ist, was aufgeklappt war – nicht, was gerade aktiv ist
  const gemerkt = await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-baum-offen') ?? 'null'));
  pruefe('A14 gemerkt je Gerät (localStorage), nicht im Board-Stand', JSON.stringify(gemerkt) === '["b1"]'
    && !(await P.evaluate(() => localStorage.getItem('pixinotes-board'))).includes('baum'), gemerkt);
  await P.locator('.tabs.spalte .side-board-name', { hasText: 'Woche' }).click();
  await P.waitForTimeout(1200);
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForTimeout(1500);
  a = await unter(P, 'Ablage');
  const w2 = await unter(P, 'Woche');
  // (die gewählte „Notiz 29" bleibt gewählt und darum als neunte sichtbar, siehe A13)
  pruefe('A15 nach dem Neuladen: das aufgeklappte Board ist offen (gekürzt), das aktive zu', a.karten[7] === 'Foto 07.png' && a.karten.length <= 9 && a.mehr === 'Alle 45 Karten zeigen' && w2.aktiv && w2.karten.length === 0, [a.karten.length, a.mehr, w2]);
  pruefe('A16 keine Skriptfehler', P.fehler.length === 0, P.fehler);
  await ctx.close();
}

console.log('════ B: Tastatur ════');
{
  const { ctx, P } = await seite();
  await P.locator('.tabs.spalte .side-board-name', { hasText: 'Woche' }).focus();
  await taste(P, 'ArrowRight');
  const w = await unter(P, 'Woche');
  let f = await fokus(P);
  pruefe('B1 → klappt das Board auf, der Fokus bleibt auf dem Board', w.pfeil === 'true' && w.karten.length === 8 && w.mehr === 'Alle 19 Karten zeigen' && f.t === 'Woche', [w, f]);
  await taste(P, 'ArrowDown');
  f = await fokus(P);
  pruefe('B2 ↓ geht zur ersten Karte', /side-card/.test(f.k) && f.t === 'Aufgabe 01', f);
  await taste(P, 'ArrowDown', 8);
  f = await fokus(P);
  pruefe('B3 ↓ erreicht „Alle 19 Karten zeigen"', /side-card-mehr/.test(f.k) && f.t === 'Alle 19 Karten zeigen', f);
  await taste(P, 'Enter');
  f = await fokus(P);
  pruefe('B4 Enter zeigt alle – der Fokus bleibt auf der Zeile', (await unter(P, 'Woche')).karten.length === 19 && f.t === 'Weniger zeigen', f);
  await taste(P, 'ArrowLeft');
  f = await fokus(P);
  pruefe('B5 ← springt zurück zum Board', /side-board-name/.test(f.k) && f.t === 'Woche', f);
  await taste(P, 'ArrowLeft');
  pruefe('B6 ← klappt zu', (await unter(P, 'Woche')).pfeil === 'false' && (await unter(P, 'Woche')).karten.length === 0);
  pruefe('B7 keine Skriptfehler', P.fehler.length === 0, P.fehler);
  await ctx.close();
}

console.log('════ C: Schmal – Ausstülpung ════');
{
  const { ctx, P } = await seite({ viewport: { width: 390, height: 760 }, mobil: true });
  await P.locator('.tab-nav').click();
  await P.waitForTimeout(600);
  let a = await unter(P, 'Ablage', '.nav-panel');
  pruefe('C1 auch in der Ausstülpung ist das aktive Board zu', a.da && a.aktiv && a.karten.length === 0 && a.zahl === '45', a);
  await P.locator('.nav-panel .side-board', { hasText: 'Ablage' }).locator('.side-board-arrow').click();
  await P.waitForTimeout(300);
  a = await unter(P, 'Ablage', '.nav-panel');
  pruefe('C2 aufklappen: acht Karten und „Alle 45 Karten zeigen"', a.karten.length === 8 && a.mehr === 'Alle 45 Karten zeigen', [a.karten.length, a.mehr]);
  await P.screenshot({ path: `${SD}/m584-c-schmal.png` });
  await P.locator('.nav-panel .side-board-name', { hasText: 'Woche' }).click();
  await P.waitForTimeout(800);
  await P.locator('.tab-nav').click();
  await P.waitForTimeout(600);
  a = await unter(P, 'Ablage', '.nav-panel');
  const w = await unter(P, 'Woche', '.nav-panel');
  pruefe('C3 wieder geöffnet: das aufgeklappte Board bleibt offen, das neue zu', a.karten.length === 8 && w.aktiv && w.karten.length === 0, [a.karten.length, w]);
  pruefe('C4 keine Skriptfehler', P.fehler.length === 0, P.fehler);
  await ctx.close();
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad ? 1 : 0);
