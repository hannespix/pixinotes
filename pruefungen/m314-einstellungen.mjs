/**
 * M314 — Weniger ist mehr, Etappe 3: die Einstellungen.
 *
 * M563: Die Einstellungen sind jetzt ein Blatt aus neun aufklappbaren Bereichen; A–E prüfen dieselben Dinge am
 * neuen Aufbau. Die Beschreibung darunter ist der Stand von M314.
 *
 *   A  Drei Reiter: Darstellung · Daten · Dienste; Darstellung ist beim Öffnen aktiv.
 *   B  Darstellung: genau sechs Zeilen (Erscheinungsbild, Akzentfarbe, Anzeigegröße,
 *      Besser lesbar, Mausrad zoomt, Lebendige Fläche); keine Zeilen mehr für
 *      Milchglas, Navigation links, Karte im Fokus, Stift, Physik, Klick-Zoom, Konfetti.
 *      „Besser lesbar" setzt Schrift UND Kontrast; „Lebendige Fläche" drei Werte.
 *   C  Daten: Sichern & Laden · Synchronisation · Team-Sync · Markdown · OneNote ·
 *      Alles leeren — keine Dateien-Obergrenze, keine Starter-Umgebung.
 *   D  Dienste: Gehirn zeigt einen Schalter; Bereiche/Anbieter liegen unter „Erweitert".
 *   E  Ein Direktsprung „sync" (Status-Chip) landet im Reiter Daten.
 *   F  Automatik: Milchglas ist an, obwohl keine Option mehr existiert; eine alte
 *      Vorliebe „Spalte aus / Stift schiebt" wird einmalig angeglichen.
 *   G  „Was ist neu" nennt M314.
 */
// Läuft aus dem Repository: `node pruefungen/m314-einstellungen.mjs`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
import { chromium } from 'playwright-core';
import { einstBereich, zeilenNamen } from '../werkzeug/einstellungen-bedienen.mjs';   // M563
import http from 'node:http';
import { extname, join } from 'node:path';

const DIST = path.join(__repo, 'dist');
const PORT = 4535 + Number(process.env.PN_PORT_VERSATZ || 0);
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

const note = (id, text) => ({ id, type: 'note', width: 240, position: { x: 60, y: 60 }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const stand = {
  boards: [{ id: 'b1', name: 'Planung', edges: [], drawings: [], comments: [], nodes: [note('n1', 'Antrag prüfen')] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board',
};
async function seite(vorlieben = null) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(({ st, v }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    if (v) localStorage.setItem('pixinotes-einstellungen', JSON.stringify(v));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, v: vorlieben });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log('    PAGEERROR:', e.message));
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(1500);
  return { ctx, P };
}
const oeffne = async (P) => { await P.locator('[data-taste="einstellungen"]').click(); await P.waitForSelector('.einst'); await P.waitForTimeout(300); };
const vorlieben = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-einstellungen') ?? '{}'));

// ══ A/B: Bereiche, Aussehen und Board (M563: aufklappbare Bereiche statt Reiter) ══════════════════════
console.log('\n════ A: Bereiche ════');
{
  const { ctx, P } = await seite();
  await oeffne(P);
  const titel = await P.locator('.einst-kopf-titel').allTextContents();
  pruefe('A1 neun Bereiche, Aussehen zuerst, Zurücksetzen zuletzt', titel.length === 9 && titel[0] === 'Aussehen' && titel[8] === 'Zurücksetzen', titel.join(' | '));
  const offen = await P.locator('.einst-kopf[aria-expanded="true"] .einst-kopf-titel').allTextContents();
  pruefe('A2 Aussehen ist beim Öffnen aufgeklappt, sonst nichts', offen.join(',') === 'Aussehen', offen.join(','));

  console.log('\n════ B: Aussehen · Board · Schreiben & Stift ════');
  await einstBereich(P, 'board', 'schreiben');
  const z = [...await zeilenNamen(P, 'aussehen'), ...await zeilenNamen(P, 'board'), ...await zeilenNamen(P, 'schreiben')];
  // M563: Vier Schalter sind entfallen (Mausrad zoomt, Konfetti beim Erledigen, Finger-Gesten, Eingehendes im Eingang
  // sammeln) — ihr Verhalten ist fest. Rechtschreibung steht bei „Schreiben & Stift", Hintergrund und Einrasten bei „Board".
  // M564: „Bewegung beim Ziehen" (folgt dem System) und „Pfeilschatten" (fest an) sind keine Schalter mehr; „Handschrift
  // online erkennen" steht nur da, wenn der Browser Schrift nicht selbst erkennt (dieser Prüf-Browser kann es nicht)
  const selbst = await P.evaluate(() => typeof navigator.createHandwritingRecognizer === 'function');
  pruefe('B2 Aussehen sieben (M619: „Als App installieren"), Board drei (M614: „Weg hervorheben"), Schreiben & Stift zwei oder drei Zeilen', JSON.stringify(z) === JSON.stringify([
    'Erscheinungsbild', 'Design', 'Akzentfarbe', 'Anzeigegröße', 'Besser lesbar', 'Sprache', 'Als App installieren',
    'Hintergrund', 'Einrasten', 'Weg hervorheben',
    'Rechtschreibung prüfen', 'Handschrift vorschlagen', ...(selbst ? [] : ['Handschrift online erkennen'])]), JSON.stringify(z));
  pruefe('B3 keine Zeilen mehr für Milchglas, Navigation, Fokus, Physik, Klick-Zoom, Lebendige Fläche, Mausrad, Konfetti, Finger-Gesten, Eingang, Bewegung, Pfeilschatten',
    !z.some((t) => /Milchglas|Navigation|Fokus|Physik|Klick|Lebendig|Kontrast|lesbare Schrift|Mausrad|Konfetti|Finger|Eingang|Bewegung|Pfeilschatten|KI verbessert/.test(t)));
  const check = (taste) => P.locator(`input[data-taste="${taste}"]`);
  await check('besser-lesbar').check();
  await P.waitForTimeout(600);
  const v = await vorlieben(P);
  pruefe('B4 „Besser lesbar" setzt klare Schrift UND Kontrast', v.lesbareSchrift === true && v.hoherKontrast === true, JSON.stringify({ s: v.lesbareSchrift, k: v.hoherKontrast }));
  pruefe('B5 … und die App trägt beides', (await P.evaluate(() => [document.documentElement.dataset.lesbar, document.documentElement.dataset.kontrast].join('/'))) === 'an/hoch');
  await check('besser-lesbar').uncheck();
  await P.waitForTimeout(400);
  pruefe('B6 die Vorlieben kennen die entfallenen Schalter nicht mehr (M563)', !('konfetti' in v) && !('wheelZoom' in v) && !('fingerGesten' in v) && v.physicsEnabled === undefined && v.clickZoom === undefined, JSON.stringify(v));
  pruefe('B7 kein Erklärtext hat mehr als zwei Sätze', (await P.evaluate(() => [...document.querySelectorAll('.einst .einst-hinweis, .einst .einst-notiz')].map((e) => e.textContent.trim()).filter((t) => (t.match(/[.!?](\s|$)/g) ?? []).length > 2).length)) === 0);
  await P.locator('.modal').screenshot({ path: `${SD}/m314-b-darstellung.png` });

  console.log('\n════ C: Sichern & Export · Synchronisation ════');
  await einstBereich(P, 'daten', 'sync', 'leeren');
  const d = await zeilenNamen(P, 'daten');
  pruefe('C1 Sichern & Export: Alles sichern · Sicherung einspielen · Automatisch sichern · Markdown-Export · OneNote-Import',
    d.join(',') === 'Alles sichern,Sicherung einspielen,Automatisch sichern,Markdown-Export,OneNote-Import', d.join(' | '));
  pruefe('C2 keine Dateien-Obergrenze und keine Starter-Umgebung mehr', !d.some((t) => /Dateien mitsynchronisieren|Starter/.test(t)) && (await P.locator('.seg-obergrenze').count()) === 0);
  await P.locator('[data-taste="sync-verbinden"]').click();
  pruefe('C3 der Weg-Umschalter (Konto · Ordner · WebDAV) erscheint nach „Verbinden"', (await P.locator('.seg-weg button').count()) >= 2);
  pruefe('C4 „Alles leeren" steht für sich im Bereich „Zurücksetzen"', (await zeilenNamen(P, 'leeren')).join(',') === 'Alles leeren');
  await P.locator('.modal').screenshot({ path: `${SD}/m314-c-daten.png` });

  console.log('\n════ D: Suche ════');
  await einstBereich(P, 'suche');
  const s = await zeilenNamen(P, 'suche');
  // M452: Text in Bildern, M549: Inhalte von Dokumenten — seit M563 zusammen mit dem Gehirn im Bereich „Suche",
  // seit M564 ein gemeinsamer Schalter
  pruefe('D1 Suche: Gehirn · Bilder und Dokumente durchsuchen', s.join(',') === 'Gehirn,Bilder und Dokumente durchsuchen', s.join(' | '));
  await P.locator('input[data-taste="gehirn-an"]').check();
  await P.waitForTimeout(500);
  const mehr = P.locator('[data-taste="gehirn-erweitert"]');
  pruefe('D2 eingeschaltet zeigt das Gehirn seinen Aufklapper eingeklappt', (await mehr.count()) === 1 && !(await mehr.evaluate((el) => el.open)));
  pruefe('D3 … Bereiche und Anbieter liegen darin', (await mehr.locator('.brain-scope').count()) === 1 && (await mehr.locator('select').count()) >= 1);
  await P.locator('input[data-taste="gehirn-an"]').uncheck();
  await P.keyboard.press('Escape');
  await P.waitForTimeout(300);

  console.log('\n════ E: Direktsprung ════');
  await P.evaluate(() => { window.dispatchEvent(new CustomEvent('pixinotes:sync-status', { detail: { source: 'ordner', state: 'conflict' } })); });
  await P.waitForTimeout(400);
  const wolke = P.locator('.sync-status');
  if (await wolke.count()) {
    await wolke.click();
    await P.waitForSelector('.einst');
    await P.waitForTimeout(500);
    const auf = await P.locator('.einst-kopf[aria-expanded="true"] .einst-kopf-titel').allTextContents();
    pruefe('E1 der Status-Chip klappt genau den Bereich „Synchronisation" auf', auf.join(',') === 'Synchronisation', auf.join(','));
    await P.keyboard.press('Escape');
  } else {
    pruefe('E1 der Status-Chip klappt den Bereich „Synchronisation" auf', false, 'kein Status-Chip sichtbar');
  }
  await ctx.close();
}

// ══ F: Automatik ══════════════════════════════════════════════════════
console.log('\n════ F: Automatik statt Option ════');
{
  // Alte Vorlieben: Milchglas aus, Spalte aus, Stift schiebt, Fokus formatfüllend
  const { ctx, P } = await seite({ milchglas: false, navLinks: false, stiftZeichnet: false, fokusVollbild: true, schliff: 1 });
  const glas = await P.evaluate(() => document.documentElement.dataset.glas);
  pruefe('F1 Milchglas ist an, obwohl die alte Vorliebe „aus" sagte', glas === 'an', String(glas));
  pruefe('F2 die eingeklappte Spalte bleibt eingeklappt (‹ und Anheften regeln das weiter)', (await P.locator('.tabs.spalte').count()) === 0 && (await P.locator('.tab-nav').count()) === 1);
  const v = await vorlieben(P);
  pruefe('F3 die Vorlieben sind einmalig angeglichen (Stift zeichnet, Blatt statt formatfüllend, Marke 2)', v.stiftZeichnet === true && v.fokusVollbild === false && v.navLinks === false && v.schliff === 2, JSON.stringify(v));
  await ctx.close();
}

// ══ G: Changelog ══════════════════════════════════════════════════════
console.log('\n════ G: Was ist neu ════');
{
  const js = readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
  pruefe('G1 „Was ist neu" nennt M314', js.includes('Etappe 3 – die Einstellungen (M314)'));
}

console.log(`\n  ${ok} bestanden, ${bad} durchgefallen`);
await browser.close();
app.close();
process.exit(bad ? 1 : 0);
