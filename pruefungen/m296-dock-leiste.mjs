/**
 * M296 — Dock, Menüs und Auswahl-Leiste entrümpelt.
 *
 *   A  ＋-Menü: seit M316 eine Modul-Palette (22 Kacheln seit M425, fünf Gruppen).
 *   B  ⋯-Menü: „Anordnen & Hintergrund" bündelt die Varianten (M312: kein zweites „Aufräumen"),
 *      der Physik-Schalter ist weg (⚙ → Bedienung).
 *   C  Auswahl-Leiste: fünf Elemente (M313); Schrift liegt im ⋯, Kopieren im Teilen-Dialog.
 *   D  Sprechblase verschwindet bei einem Tastendruck.
 *   E  Minimap erst ab zehn Karten; Rechtliches am Telefon nicht mehr unter dem Dock.
 */
// Läuft aus dem Repository: `node pruefungen/m296-dock-leiste.mjs`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622

const DIST = path.join(__repo, 'dist');
const PORT = 4516 + Number(process.env.PN_PORT_VERSATZ || 0);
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

/** Board mit n Notizen (Starter-Umgebung ist zu groß und zu wechselhaft) */
const seedBoard = (n) => {
  const nodes = [];
  for (let i = 0; i < n; i += 1) {
    nodes.push({ id: `n${i}`, type: 'note', width: 240, position: { x: 80 + (i % 4) * 300, y: 80 + Math.floor(i / 4) * 220 },
      data: { color: 'yellow', blocks: [{ type: 'paragraph', content: `Notiz ${i + 1}` }] } });
  }
  return {
    boards: [{ id: 'b0', name: 'Test', edges: [], drawings: [], comments: [], nodes }, { id: 'b1', name: 'Zweites', edges: [], drawings: [], comments: [], nodes: [] }],
    spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Einstieg', boardIds: ['b0', 'b1'] }] }],
    activeId: 'b0', view: 'board',
  };
};
async function seite({ karten = 3, viewport = { width: 1440, height: 900 }, mobil = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobil, hasTouch: mobil });
  await ctx.addInitScript((state) => {
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state }));
  }, seedBoard(karten));
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log('    PAGEERROR:', e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(1500);
  return { ctx, P };
}

console.log('════ A: ＋-Menü (M316: eine Modul-Palette) ════');
{
  const { ctx, P } = await seite();
  await P.locator('[aria-label="Objekt hinzufügen"]').click();
  await P.waitForTimeout(300);
  // M316: Statt fünf Einträgen + „Weitere Module" steht EINE Palette mit allen
  // Modulen als Kacheln in Gruppen — die Prüfung folgt der neuen Gestalt.
  const kacheln = await P.locator('.modul-palette .modul-kachel').count();
  const labels = await P.locator('.modul-palette .dock-menu-label').count();
  pruefe('A1 eine Palette: 28 Kacheln (M373 Entscheidungs-Bubbles, M425 Präsentation, M450 Kontakt, M466 Outlook, M500 Flüssige Schrift, M501 Pixi, M570 Mops und Boxer) in sechs Gruppen (M570: „Gute Laune“), kein „Weitere Module"', kacheln === 28 && labels === 6 && (await P.locator('.dock-menu-mehr').count()) === 0, `kacheln=${kacheln} labels=${labels}`);
  const texte = await P.locator('.modul-palette .modul-kachel').allTextContents();
  pruefe('A2 die Kernmodule sind da: Notiz, Kanban, Rechen-Tabelle, Datei oder Bild, Zeitplan', ['Notiz', 'Kanban', 'Rechen-Tabelle', 'Datei oder Bild', 'Zeitplan'].every((t) => texte.some((x) => x.includes(t))), JSON.stringify(texte));
  const hoehe = await P.evaluate(() => document.querySelector('.modul-palette').getBoundingClientRect().height);
  pruefe('A3 die Palette passt in den Bildschirm', hoehe < 900 - 170, `hoehe=${hoehe}`);
  await P.screenshot({ path: `${SD}/m296-a-plus.png` });
  await P.keyboard.press('Escape');
  await ctx.close();
}

console.log('════ B: ⋯-Menü des Docks ════');
{
  const { ctx, P } = await seite({ karten: 4 });
  await P.locator('.dock [aria-label="Mehr"]').click();
  await P.waitForTimeout(300);
  // M619: „Aufräumen" steht als Überschrift einer Gruppe (UMBAU §2) — gemeint ist hier: kein zweiter EINTRAG dieses Namens
  const text = (await P.locator('.dock-menu-more button').allTextContents()).join(' ');
  pruefe('B1 kein zweites „Aufräumen" neben „Anordnen" (M312)', (await P.locator('.dock-menu-more [aria-label="Board aufräumen"]').count()) === 0 && !/Aufräumen/.test(text), text);
  pruefe('B2 die Varianten liegen hinter „Anordnen & Hintergrund"', /Anordnen & Hintergrund/.test(text), text);
  pruefe('B3 kein Physik-Schalter mehr im Dock', !/Physik/.test(text), text);
  await P.locator('.dock-menu-more [aria-label="Anordnen"]').click();
  await P.waitForTimeout(300);
  await P.locator('.dock-menu-arrange button', { hasText: 'Fluss horizontal' }).click();
  await P.waitForTimeout(1600);
  const toast = await P.locator('.toast.show').textContent().catch(() => '');
  pruefe('B4 die Voreinstellung (Fluss horizontal) ordnet sofort', /Aufgeräumt|angeordnet|Anordnung/i.test(toast), toast);
  await ctx.close();
}

console.log('════ C: Auswahl-Leiste ════');
{
  const { ctx, P } = await seite();
  await P.locator('.react-flow__node').first().click({ position: { x: 30, y: 6 } });
  await P.waitForTimeout(500);
  await werkzeugeHolen(P);
  const knoepfe = await P.locator('.sel-toolbar button:not(.sel-menu-fixed button)').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.textContent.trim()));
  pruefe('C1 fünf Elemente (M313): Duplizieren, Teilen, Mehr, Löschen + Zähler', JSON.stringify(knoepfe) === JSON.stringify(['Duplizieren', 'Teilen', 'Mehr', '']), JSON.stringify(knoepfe));
  pruefe('C2 kein „Kopieren" und keine Schrift-Taste in der Leiste', !knoepfe.some((k) => /Kopieren|Schrift/.test(k)));
  await P.locator('.sel-toolbar [aria-label="Mehr"]').click();
  await P.waitForTimeout(300);
  const mehr = await P.locator('.sel-more-menu').textContent();
  pruefe('C3 im ⋯ liegt „Schrift & Größe", „Formatiert kopieren" nicht mehr (Teilen-Dialog)', !/Formatiert kopieren/.test(mehr) && /Schrift & Größe/.test(mehr), mehr);
  await P.locator('.sel-more-menu [aria-label="Schrift & Größe"]').click();
  await P.waitForTimeout(300);
  pruefe('C4 „Schrift & Größe" öffnet das Schrift-Menü', (await P.locator('.sel-font-menu').count()) === 1);
  await P.screenshot({ path: `${SD}/m296-c-leiste.png` });
  await P.keyboard.press('Escape');
  await ctx.close();
}

console.log('════ D: Sprechblase ════');
{
  const { ctx, P } = await seite();
  await P.locator('.react-flow__node').first().click({ position: { x: 30, y: 6 } });
  await P.waitForTimeout(400);
  await werkzeugeHolen(P);
  await P.locator('.sel-toolbar [aria-label="Mehr"]').hover();
  await P.waitForTimeout(700);
  pruefe('D1 die Sprechblase erscheint beim Zeigen', (await P.locator('.tipbox').count()) === 1);
  await P.keyboard.press('Alt+T');
  await P.waitForTimeout(400);
  pruefe('D2 … und verschwindet beim Tastendruck (Aufgaben-Zentrale offen)', (await P.locator('.tipbox').count()) === 0);
  await ctx.close();
}

console.log('════ E: Minimap und Telefon ════');
{
  const { ctx, P } = await seite({ karten: 4 });
  pruefe('E1 vier Karten: keine Minimap', (await P.locator('.pn-minimap').count()) === 0);
  await ctx.close();
  const b = await seite({ karten: 12 });
  pruefe('E2 zwölf Karten: Minimap da', (await b.P.locator('.pn-minimap').count()) === 1);
  await b.ctx.close();
  const c = await seite({ viewport: { width: 390, height: 844 }, mobil: true });
  const legal = await c.P.evaluate(() => { const el = document.querySelector('.legal-corner'); return el ? getComputedStyle(el).display : 'fehlt'; });
  pruefe('E3 am Telefon liegen Impressum/Datenschutz nicht auf der Fläche', legal === 'none' || legal === 'fehlt', legal);
  await c.ctx.close();
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad ? 1 : 0);
