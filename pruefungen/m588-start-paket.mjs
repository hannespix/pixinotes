/**
 * M588 — Start-Paket wieder unter die Grenze: Rechtsklick-Menü der Fläche, Backlinks-Leiste, Kartenliste im
 * Navigationsbaum und die Begrüßung beim ersten Start laden nach (bzw. still im Leerlauf).
 *
 *   A  Start: Start-JS ≤ 2 060 000 B (Luft unter der Grenze 2 065 000 B aus m502); keiner der vier Teile ist im Start.
 *   B  Bei Bedarf (Leerlauf-Vorladen abgeschaltet über „Datensparmodus"): Rechtsklick auf die Fläche → Menü,
 *      „Notiz hier" legt eine Notiz an; Rechtsklick auf eine Verbindung → „Verbindung löschen" löscht sie;
 *      Board im Baum aufklappen → Karten mit Symbol je Art; „Alle … zeigen" bei langer Liste.
 *   C  Verweis per [[Wikilink]] → die Backlinks-Leiste kommt und springt zur Quelle; ohne Verweis lädt sie nicht.
 *   D  Allererster Start → Begrüßung erscheint; sonst lädt sie nie (auch nicht im Leerlauf).
 *   E  Leerlauf: Menü, Backlinks-Leiste und Kartenliste kommen ohne Zutun kurz nach dem Start.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m588`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = path.join(__repo, 'dist');
const PORT = 5588 + Number(process.env.PN_PORT_VERSATZ || 0);
/** M588: gemessen 2 058 216 B (vorher 2 066 325 B) — Ziel: einige KB Luft unter 2 065 000 B */
const ZIEL = 2_060_000;
const TEILE = ['KontextmenueBoard', 'BacklinksPanel', 'NavKarten', 'Onboarding'];

let anfragen = [];
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  anfragen.push(pfad);
  let f = join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${info}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

const note = (id, text, x = 0, y = 0) => ({ id, type: 'note', width: 300, position: { x, y }, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });
const stand = (boards) => ({
  boards,
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }],
  activeId: boards[0].id, view: 'board', cardFocus: false, navLinks: true,
});
const board = (id, name, nodes, edges = []) => ({ id, name, edges, drawings: [], comments: [], nodes });
/** `sparen`: Datensparmodus — kein Vorladen im Leerlauf; `neu`: allererster Start (nichts im Speicher) */
async function seite(boards, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`), (r) => r.fulfill({ status: 404, body: '' }));
  await ctx.addInitScript(([st, sparen, neu]) => {
    if (sparen) Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true }) });
    if (neu || localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
    localStorage.setItem('pixinotes:author', 'Tester');
  }, [boards ? stand(boards) : null, !!opt.sparen, !!opt.neu]);
  const P = await ctx.newPage();
  const fehler = [];
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  anfragen = [];
  await P.goto(`http://localhost:${PORT}/`);
  await P.waitForSelector('.react-flow', { state: 'visible' });
  return { ctx, P, fehler };
}
const jsAssets = () => [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
const groesse = (dateien) => dateien.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
const teil = (name) => jsAssets().some((f) => f.startsWith(`${name}-`));
const sichtbar = (P, sel, ms = 8000) => P.waitForSelector(sel, { state: 'visible', timeout: ms }).then(() => true, () => false);
const knotenZahl = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}')?.state?.boards?.[0]?.nodes?.length ?? -1);
/** Ein Punkt, an dem wirklich die freie Fläche liegt (keine Karte, keine Leiste) */
const flaechenPunkt = (P) => P.evaluate(() => {
  for (let y = 840; y > 120; y -= 40) for (let x = 1380; x > 400; x -= 40) {
    if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
  }
  return null;
});

// ══ A: Start ═══════════════════════════════════════════════════════
console.log('\n════ A: Start ════');
{
  const { P, fehler, ctx } = await seite([board('b1', 'Skizze', [note('n1', 'Hallo Welt'), note('n2', 'Zweite Karte', 420, 0)])]);
  await P.waitForSelector('.react-flow__node', { state: 'visible' });
  await P.waitForLoadState('networkidle');
  const geladen = jsAssets();
  const summe = groesse(geladen);
  console.log(`  Start-JS ${summe} B in ${geladen.length} Dateien`);
  pruefe(`A1 Start-JS ≤ ${ZIEL} B (ist ${summe} B; vorher 2 066 325 B)`, summe <= ZIEL && summe > 1_000_000, String(summe));
  const imStart = TEILE.filter((n) => teil(n));
  pruefe('A2 Rechtsklick-Menü, Backlinks-Leiste, Kartenliste und Begrüßung nicht im Start', imStart.length === 0, imStart.join(', '));
  pruefe('A3 der Baum steht trotzdem (Board-Zeile mit Zahl, Karten zu)', await sichtbar(P, '.tabs.spalte .side-board') && await P.locator('.side-card').count() === 0);
  pruefe('A4 keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  await ctx.close();
}

// ══ B: Bei Bedarf ══════════════════════════════════════════════════
console.log('\n════ B: bei Bedarf ════');
{
  const viele = Array.from({ length: 12 }, (_, i) => note(`k${i}`, `Karte ${i + 1}`, (i % 4) * 340, 300 + Math.floor(i / 4) * 200));
  const nodes = [note('n1', 'Start'), note('n2', 'Ziel', 420, 0), { id: 'f1', type: 'file', width: 260, position: { x: 840, y: 0 }, data: { name: 'Bericht.pdf', size: 10 } }, ...viele];
  const edges = [{ id: 'e1', source: 'n1', target: 'n2', type: 'labeled' }];
  const { P, fehler, ctx } = await seite([board('b1', 'Skizze', nodes, edges), board('b2', 'Ablage', [note('a1', 'Eins')])], { sparen: true });
  await P.waitForSelector('.react-flow__node', { state: 'visible' });
  const vorher = await knotenZahl(P);
  const pt = await flaechenPunkt(P);
  if (pt) await P.mouse.click(pt.x, pt.y, { button: 'right' });
  const menue = await sichtbar(P, '.kontext-menue[aria-label="Board"]');
  pruefe('B1 Rechtsklick auf die Fläche: das Menü kommt (nachgeladen)', menue && teil('KontextmenueBoard'), JSON.stringify(pt));
  if (menue) await P.locator('.kontext-menue button', { hasText: 'Notiz hier' }).click();
  const angelegt = await P.waitForFunction((n) => (JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}')?.state?.boards?.[0]?.nodes?.length ?? 0) > n, vorher, { timeout: 8000 }).then(() => true, () => false);
  pruefe('B2 „Notiz hier" legt eine Notiz an, das Menü geht zu', angelegt && await P.locator('.kontext-menue').count() === 0);
  // Verbindung: Rechtsklick auf die Kante
  const kante = P.locator('.react-flow__edge[data-id="e1"] path').first();
  const kb = await kante.boundingBox();
  if (kb) await P.mouse.click(kb.x + kb.width / 2, kb.y + kb.height / 2, { button: 'right' });
  const kMenue = await sichtbar(P, '.kontext-menue[aria-label="Verbindung"]');
  pruefe('B3 Rechtsklick auf die Verbindung: Menü „Verbindung"', kMenue);
  if (kMenue) await P.locator('.kontext-menue button', { hasText: 'Verbindung löschen' }).click();
  const weg = await P.waitForFunction(() => document.querySelectorAll('.react-flow__edge[data-id="e1"]').length === 0, null, { timeout: 8000 }).then(() => true, () => false);
  pruefe('B4 „Verbindung löschen" löscht sie', weg);
  // Kartenliste im Baum
  pruefe('B5 vor dem Aufklappen keine Kartenliste geladen', !teil('NavKarten'));
  await P.locator('.tabs.spalte .side-board', { hasText: 'Skizze' }).locator('.side-board-arrow').click();
  const karten = await sichtbar(P, '.tabs.spalte .side-card');
  const z = await P.evaluate(() => {
    const k = [...document.querySelectorAll('.tabs.spalte .side-card')];
    return { zahl: k.length, datei: k.some((x) => x.querySelector('.side-card-art')?.getAttribute('aria-label') === 'Datei' && x.textContent.includes('Bericht.pdf')), mehr: document.querySelector('.tabs.spalte .side-card-mehr')?.textContent ?? '' };
  });
  pruefe('B6 Board aufgeklappt: Karten mit Symbol je Art (nachgeladen)', karten && teil('NavKarten') && z.datei, JSON.stringify(z));
  pruefe('B7 lange Liste gekürzt mit „Alle … zeigen"', z.zahl >= 8 && z.zahl < 16 && /^Alle 16 Karten zeigen$/.test(z.mehr), JSON.stringify(z));
  await P.locator('.tabs.spalte .side-card-mehr').click();
  const alle = await P.waitForFunction(() => document.querySelectorAll('.tabs.spalte .side-card').length === 16, null, { timeout: 5000 }).then(() => true, () => false);
  pruefe('B8 „Alle zeigen" zeigt alle 16 Karten', alle);
  await P.locator('.tabs.spalte .side-card', { hasText: 'Bericht.pdf' }).click();
  const gewaehlt = await P.waitForFunction(() => document.querySelector('.react-flow__node[data-id="f1"]')?.classList.contains('selected') ?? false, null, { timeout: 5000 }).then(() => true, () => false);
  pruefe('B9 Klick auf eine Karte springt zu ihr', gewaehlt);
  pruefe('B10 Backlinks-Leiste ohne Verweis nicht geladen, Begrüßung nie', !teil('BacklinksPanel') && !teil('Onboarding'));
  pruefe('B11 keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  await ctx.close();
}

// ══ C: Backlinks ═══════════════════════════════════════════════════
console.log('\n════ C: Backlinks ════');
{
  const { P, fehler, ctx } = await seite([board('b1', 'Skizze', [note('n1', 'Hier')]), board('b2', 'Ablage', [note('q1', 'Siehe [[Skizze]]')])], { sparen: true });
  const pille = await sichtbar(P, '.backlinks-pill');
  pruefe('C1 Verweis auf das Board: die Backlinks-Leiste kommt (nachgeladen) und zählt 1', pille && teil('BacklinksPanel') && (await P.locator('.backlinks-pill').innerText()).includes('1'));
  await P.locator('.backlinks-pill').click();
  await P.locator('.backlinks-row').first().click();
  const gesprungen = await P.waitForFunction(() => JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}')?.state?.activeId === 'b2', null, { timeout: 8000 }).then(() => true, () => false);
  pruefe('C2 Klick springt zur Quelle (Board „Ablage")', gesprungen);
  pruefe('C3 keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  await ctx.close();
}

// ══ D: Begrüßung ═══════════════════════════════════════════════════
console.log('\n════ D: Begrüßung ════');
{
  const { P, fehler, ctx } = await seite(null, { neu: true, sparen: true });
  const onb = await sichtbar(P, '.onb');
  pruefe('D1 allererster Start: die Begrüßung erscheint (nachgeladen)', onb && teil('Onboarding'));
  await P.locator('.onb-primary').click();
  pruefe('D2 schließt und merkt es sich', await P.waitForSelector('.onb', { state: 'detached', timeout: 5000 }).then(() => true, () => false)
    && await P.evaluate(() => localStorage.getItem('pixinotes-onboarded') === '1'));
  pruefe('D3 keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  await ctx.close();
}

// ══ E: Leerlauf ════════════════════════════════════════════════════
console.log('\n════ E: still im Leerlauf nachgeladen ════');
{
  const { P, fehler, ctx } = await seite([board('b1', 'Skizze', [note('n1', 'Hallo Welt')])]);
  const imLeerlauf = ['KontextmenueBoard', 'BacklinksPanel', 'NavKarten'];
  const bis = Date.now() + 20000;
  while (Date.now() < bis && !imLeerlauf.every((n) => teil(n))) await P.waitForTimeout(300);
  const fehlt = imLeerlauf.filter((n) => !teil(n));
  pruefe('E1 ohne Zutun kommen Rechtsklick-Menü, Backlinks-Leiste und Kartenliste kurz nach dem Start', fehlt.length === 0, fehlt.join(', '));
  pruefe('E2 die Begrüßung lädt im Leerlauf nicht (nur beim ersten Start)', !teil('Onboarding'));
  pruefe('E3 keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  await ctx.close();
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
