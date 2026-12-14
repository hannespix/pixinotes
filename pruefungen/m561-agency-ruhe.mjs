// M561: Ruhende Agency-Wortmarke, Systemzeiger und Zugang zur Übersicht.
// M601: Die Wortmarke „pixi · notes“ ist entfallen – Agency zeigt das Logo von Klassisch (Zeichen + „PixiNotes“ in Geist).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const dist = path.resolve(process.env.PN_DIST ?? fileURLToPath(new URL('../dist/', import.meta.url)));
const typ = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const server = http.createServer(async (anfrage, antwort) => {
  try {
    const name = decodeURIComponent(new URL(anfrage.url, 'http://127.0.0.1').pathname);
    const datei = path.resolve(dist, `.${name === '/' ? '/index.html' : name}`);
    if (datei === dist || !datei.startsWith(dist + path.sep)) { antwort.writeHead(404).end(); return; }
    const inhalt = await readFile(datei);
    antwort.writeHead(200, { 'Content-Type': typ[path.extname(datei)] ?? 'application/octet-stream' });
    antwort.end(inhalt);
  } catch {
    antwort.writeHead(404).end();
  }
});
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium' });
await new Promise((fertig) => server.listen(0, '127.0.0.1', fertig));
const adresse = `http://127.0.0.1:${server.address().port}/`;

let bestanden = 0;
let fehlgeschlagen = 0;
function pruefe(name, ok) {
  if (ok) bestanden++;
  else fehlgeschlagen++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}`);
}

async function oeffnen({ theme = 'light', touch = false, design = 'agency', lesbar = false } = {}) {
  const seite = await browser.newPage({ viewport: { width: touch ? 390 : 1280, height: 800 },
    colorScheme: theme, isMobile: touch, hasTouch: touch, serviceWorkers: 'block',
    reducedMotion: lesbar ? 'reduce' : 'no-preference', locale: 'de-DE' });
  await seite.addInitScript(({ theme, design, lesbar }) => {
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ ui: { design, theme }, navLinks: false, lesbareSchrift: lesbar }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
      boards: [{ id: 'b0', name: 'Studio', nodes: [], edges: [], drawings: [], comments: [] }],
      spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Einstieg', boardIds: ['b0'] }] }],
      activeId: 'b0', view: 'board', navLinks: false,
    } }));
  }, { theme, design, lesbar });
  const anfragen = [];
  seite.on('request', (anfrage) => anfragen.push(anfrage.url()));
  await seite.goto(adresse, { waitUntil: 'networkidle' });
  const logo = seite.getByRole('button', { name: 'PixiNotes – zur Übersicht' });
  await logo.waitFor();
  return { seite, logo, anfragen };
}

// M601: Name wie in Klassisch (.logo-name), keine Agency-Wortmarke mehr
function erscheinung(logo) {
  return logo.evaluate((knopf) => {
    const name = knopf.querySelector('.logo-name');
    return { name: name?.textContent, schrift: name ? getComputedStyle(name).fontFamily : '',
      sichtbar: !!name && getComputedStyle(name).visibility === 'visible' && name.getClientRects().length > 0,
      wortmarke: knopf.querySelectorAll('.agency-wortmarke, .agency-pixi, .agency-trennpunkt').length,
      // Zeichen und Name bewegen sich nicht (der Übergang der Knopf-Fläche beim Zeigen zählt nicht – er war auch vorher da)
      ruhe: !knopf.querySelector('[data-agency-frame]') && [...knopf.children].every((e) => e.getAnimations({ subtree: true }).length === 0) };
  });
}

try {
  const { seite, logo, anfragen } = await oeffnen();
  const hell = await erscheinung(logo);
  pruefe('Agency zeigt „PixiNotes“ in Geist wie Klassisch, ohne Wortmarke pixi · notes (M601)',
    hell.name === 'PixiNotes' && hell.sichtbar && /^"?PN Geist/.test(hell.schrift) && hell.wortmarke === 0);
  await logo.hover();
  pruefe('Logo steht im Leerlauf und beim Zeigen still', hell.ruhe && (await erscheinung(logo)).ruhe);
  const hilfe = seite.locator('.topbar [data-taste="hilfe"]');
  await hilfe.hover();
  pruefe('Die Leiste zeigt den nativen Handzeiger', await hilfe.evaluate((e) => getComputedStyle(e).cursor === 'pointer')
    && await seite.locator('.agency-zeiger').count() === 0);
  pruefe('Agency lädt keine Logo-Animation', !anfragen.some((url) => /\/assets\/(?:agencyLogo|lottie)/i.test(url)));

  await seite.locator('.tab-name').first().dblclick();
  const feld = seite.locator('.tab input').first();
  await feld.hover();
  pruefe('Beim Umbenennen eines Boards bleibt der native Textzeiger', await feld.evaluate((e) => getComputedStyle(e).cursor === 'text'));
  await seite.keyboard.press('Escape');
  await seite.keyboard.press('Tab');
  await logo.focus();
  pruefe('Das Logo hat sichtbaren Tastaturfokus', await logo.evaluate((e) => e.matches(':focus-visible')
    && getComputedStyle(e).outlineStyle === 'solid'));
  await seite.keyboard.press('Enter');
  await seite.waitForFunction(() => document.querySelector('.logo')?.getAttribute('aria-current') === 'page');
  pruefe('Enter öffnet die Übersicht mit dem Logo als aktueller Seite', await logo.getAttribute('aria-current') === 'page');
  pruefe('Die aktive Übersicht zeigt das Logo ohne Unterstrich (M601)',
    await logo.evaluate((e) => getComputedStyle(e, '::before').content === 'none'));
  await seite.close();

  const dunkel = await oeffnen({ theme: 'dark', touch: true });
  const mobil = await erscheinung(dunkel.logo);
  // M601: am Telefon so breit wie das Logo in Klassisch (Zeichen + „PixiNotes“ 15 px)
  const klassischMobil = await oeffnen({ design: 'klassisch', theme: 'dark', touch: true });
  const breiteKlassisch = (await klassischMobil.logo.boundingBox()).width;
  await klassischMobil.seite.close();
  pruefe('Auf Touch in Dunkel bleibt das vollständige Logo sichtbar, so breit wie in Klassisch', mobil.sichtbar && mobil.ruhe
    && mobil.name === 'PixiNotes' && Math.abs((await dunkel.logo.boundingBox()).width - breiteKlassisch) <= 2);
  pruefe('In Agency Dunkel steht die hellere Logofläche auf Anthrazit', await dunkel.logo.evaluate((e) =>
    getComputedStyle(e).backgroundColor === 'rgb(48, 51, 44)'
    && getComputedStyle(document.querySelector('.react-flow')).backgroundColor === 'rgb(40, 43, 37)'));
  await dunkel.logo.tap();
  await dunkel.seite.waitForFunction(() => document.querySelector('.logo')?.getAttribute('aria-current') === 'page');
  pruefe('Der erste Tipp öffnet die Übersicht', await dunkel.logo.getAttribute('aria-current') === 'page');
  await dunkel.seite.close();

  const lesbar = await oeffnen({ lesbar: true });
  const ruhig = await erscheinung(lesbar.logo);
  pruefe('Mit „Besser lesbar“ und reduzierter Bewegung bleibt der Text in Atkinson lesbar',
    ruhig.sichtbar && ruhig.ruhe && /Atkinson/.test(ruhig.schrift));
  await lesbar.seite.close();

  const pixel = await oeffnen({ design: 'pixel' });
  // M598: vor dem Namen steht das App-Zeichen; der Name ist ein Wort („PixiNotes") statt Pixi<span>Notes</span>
  pruefe('pix·el zeigt seinen eigenen Schriftzug', await pixel.logo.locator('.logo-name').textContent() === 'PixiNotes'
    && await pixel.logo.locator('.agency-wortmarke').count() === 0);
  await pixel.seite.close();
} finally {
  await browser.close();
  server.close();
}
console.log(`M561 Agency: ${bestanden} bestanden, ${fehlgeschlagen} fehlgeschlagen`);
assert.equal(fehlgeschlagen, 0);
