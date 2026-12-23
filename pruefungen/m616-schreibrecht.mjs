/**
 * M616 — Zwei Fenster, ein Speicher: Wer schreibt, solange der Browser über die Schreibrechte noch nicht entschieden hat?
 *
 * Seit M81 hält genau ein Fenster die Schreibrechte (Web Lock). Bis zur Antwort des Browsers galt aber JEDES frische Fenster
 * als Schreiber; kam sie später als der gedrosselte Schreiber (400 ms), überschrieb das zweite Fenster das erste mit dem
 * beim Laden gelesenen Stand (auf dem GitHub-Rechner gesehen: m525 S10). Hier wird die Antwort künstlich verzögert und
 * jedes Schreiben des Boards je Fenster mitgeschrieben (Lage der Karte „k", die das erste Fenster verschiebt).
 *
 *   A  Zweites Fenster, Antwort kommt spät: Es schreibt nichts, zeigt den Stand des ersten und den Mitlese-Hinweis.
 *   B  Das erste Fenster ändert und schließt, während das zweite noch wartet: Das zweite wird Schreiber — mit dem letzten
 *      Stand des ersten, nicht mit dem gelesenen.
 *   C  Nachfolge: Das erste schließt gleich nach einer Änderung, das Übernehmen lädt langsam — das zweite schreibt den
 *      alten Stand nie.
 *   D  „Hier weiterarbeiten": Das zweite übernimmt den Stand und schreibt, das erste schreibt danach nicht mehr.
 *   E  Ein Fenster allein speichert wie immer; bleibt die Antwort ganz aus, wird trotzdem gespeichert.
 *
 * Läuft aus dem Repository (vorher `npm run build`): node pruefungen/m616-schreibrecht.mjs
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { bild, stabil, warteBis } from './warten.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5616 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' };
let bremse = 0;   // ms, die der Server das Nachgeladene (ablageIdb: „Stand übernehmen") zurückhält
const app = http.createServer((q, r) => {
  const weg = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(DIST, weg === '/' ? 'index.html' : weg.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  const senden = () => { r.writeHead(200, { 'Content-Type': TYP[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(readFileSync(f)); };
  if (bremse && /\/ablageIdb-/.test(weg)) setTimeout(senden, bremse); else senden();
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const START = { x: 200, y: 160 };
const STAND = { boards: [{ id: 'b1', name: 'Zwei Fenster', edges: [], drawings: [], nodes: [
  { id: 'k', type: 'note', width: 240, position: START, data: { color: 'yellow', blocks: [{ id: 'a', type: 'paragraph', content: 'Verschieb mich' }] } },
  { id: 'fest', type: 'note', width: 240, position: { x: 700, y: 420 }, data: { color: 'blue', blocks: [{ id: 'b', type: 'paragraph', content: 'Bleibt' }] } }] }],
spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', gridSnap: false, fangLinien: false };

const kontext = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 }, deviceScaleFactor: 1, locale: 'de-DE', reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addInitScript((st) => {
    if (window.top !== window) return;
    // jedes Schreiben des Boards durch DIESES Fenster: Lage von „k"
    window.__geschrieben = [];
    const roh = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(k, v) {
      if (k === 'pixinotes-board' && this === localStorage && window.__zaehlen) { const n = JSON.parse(v).state.boards[0]?.nodes.find((x) => x.id === 'k'); window.__geschrieben.push(n ? Math.round(n.position.x) : null); }
      return roh.call(this, k, v);
    };
    if (!localStorage.getItem('pixinotes-board')) {
      localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-bildtext', 'aus'); localStorage.setItem('pixinotes-dokumentsuche', 'aus');
      localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false }));
      localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
    }
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    window.__zaehlen = true;
  }, STAND);
  return ctx;
};
/** Ein Fenster; `spaet`: So lange braucht der Browser für die Antwort auf die Frage nach den Schreibrechten (Infinity: nie) */
async function fenster(ctx, { spaet = 0, warten = true } = {}) {
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  if (spaet) {
    await P.addInitScript((ms) => {
      const roh = LockManager.prototype.request;
      LockManager.prototype.request = function request(name, opt, f) {
        if (name !== 'pixinotes-writer' || !opt?.ifAvailable) return roh.call(this, name, opt, f);
        return new Promise((r, w) => { if (ms !== null) setTimeout(() => { window.__gefragt = true; roh.call(this, name, opt, f).then(r, w); }, ms); });
      };
    }, Number.isFinite(spaet) ? spaet : null);
  }
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'commit' });
  if (warten) await bereit(P);
  return P;
}
const bereit = async (P) => { await P.waitForSelector('.react-flow__node[data-id="k"]', { state: 'visible', timeout: 30000 }); await stabil(() => P.locator('.react-flow__node[data-id="k"]').boundingBox(), { ruhe: 400 }); };
const gelesen = (P) => warteBis(() => P.evaluate(() => !!window.pixinotesSpeicher), { ms: 15000 });   // der Stand ist gelesen, die Oberfläche noch nicht unbedingt da
const geschrieben = (P) => P.evaluate(() => window.__geschrieben);
const imSpeicher = (P) => P.evaluate(() => Math.round(JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.find((x) => x.id === 'k').position.x));
const gezeigt = (P) => P.evaluate(() => { const e = document.querySelector('.react-flow__node[data-id="k"]'); return e ? Math.round(Number(/translate\(([-\d.]+)px/.exec(e.style.transform)?.[1])) : null; });
const mitleser = (P) => P.getByRole('button', { name: 'Hier weiterarbeiten' }).count().then((n) => n > 0);
/** Karte „k" nach rechts ziehen und warten, bis die neue Lage gespeichert ist; gibt sie zurück */
async function schieben(P, dx = 90) {
  const vor = await imSpeicher(P);
  const b = await P.locator('.react-flow__node[data-id="k"]').boundingBox();
  await P.bringToFront();
  const gx = b.x + 40; const gy = b.y + 5;
  await P.mouse.move(gx, gy); await P.waitForTimeout(300); await P.mouse.down();   // die Griffe blenden beim Darüberfahren ein (M421)
  for (let i = 1; i <= 6; i += 1) { await P.mouse.move(gx + (dx * i) / 6, gy + i * 2); await bild(P, 1); }
  await P.mouse.up();
  await warteBis(async () => (await imSpeicher(P)) !== vor, { ms: 8000 });
  return imSpeicher(P);
}

console.log('\n════ A: Zweites Fenster, die Antwort kommt spät ════');
{
  const ctx = await kontext(); const eins = await fenster(ctx);
  const zwei = await fenster(ctx, { spaet: 3000, warten: false }); await gelesen(zwei);
  const neu = await schieben(eins);
  pruefe('A0 (Aufbau) das erste Fenster hat verschoben und gespeichert, bevor das zweite seine Antwort hat', neu !== START.x && !(await zwei.evaluate(() => !!window.__gefragt)), neu);
  await bereit(zwei); await new Promise((r) => { setTimeout(r, 1200); });   // bewusst fest: länger als der gedrosselte Schreiber
  pruefe('A1 das zweite Fenster hat das Board nie geschrieben', (await geschrieben(zwei)).length === 0, await geschrieben(zwei));
  pruefe('A2 die Änderung des ersten steht im Speicher', (await imSpeicher(eins)) === neu, [await imSpeicher(eins), neu]);
  pruefe('A3 das zweite zeigt sie auch – obwohl es vorher gelesen hatte', await warteBis(async () => (await gezeigt(zwei)) === neu, { ms: 4000 }), [await gezeigt(zwei), neu]);
  pruefe('A4 … und sagt, dass es nur mitliest; das erste nicht', (await mitleser(zwei)) && !(await mitleser(eins)));
  await ctx.close();
}

console.log('\n════ B: Das erste schließt, während das zweite noch wartet ════');
{
  const ctx = await kontext(); const eins = await fenster(ctx);
  const zwei = await fenster(ctx, { spaet: 3000, warten: false }); await gelesen(zwei);
  const neu = await schieben(eins); await eins.close({ runBeforeUnload: false });
  pruefe('B0 (Aufbau) geschlossen vor der Antwort', !(await zwei.evaluate(() => !!window.__gefragt)));
  await bereit(zwei); await new Promise((r) => { setTimeout(r, 1200); });   // bewusst fest (siehe A)
  pruefe('B1 der letzte Stand des ersten gilt: im Speicher und auf dem Schirm', (await imSpeicher(zwei)) === neu && (await gezeigt(zwei)) === neu, { speicher: await imSpeicher(zwei), schirm: await gezeigt(zwei), neu });
  pruefe('B2 der gelesene, ältere Stand ging nie hinaus', !(await geschrieben(zwei)).includes(START.x), await geschrieben(zwei));
  const neu2 = await schieben(zwei);
  pruefe('B3 das zweite Fenster speichert jetzt selbst', neu2 !== neu && !(await mitleser(zwei)), [neu, neu2]);
  await ctx.close();
}

console.log('\n════ C: Nachfolge, das Übernehmen lädt langsam ════');
{
  const ctx = await kontext(); const eins = await fenster(ctx); const zwei = await fenster(ctx);
  pruefe('C0 (Aufbau) das zweite liest mit', await mitleser(zwei));
  bremse = 1500;
  const neu = await schieben(eins); await eins.close({ runBeforeUnload: false });
  const dran = await warteBis(async () => !(await mitleser(zwei)), { ms: 10000 });
  await warteBis(async () => (await gezeigt(zwei)) === neu, { ms: 6000 });
  await new Promise((r) => { setTimeout(r, 900); });   // bewusst fest (siehe A)
  bremse = 0;
  pruefe('C1 das zweite übernimmt Rechte und Stand', dran && (await gezeigt(zwei)) === neu && (await imSpeicher(zwei)) === neu, [await gezeigt(zwei), await imSpeicher(zwei), neu]);
  pruefe('C2 … und schreibt seinen älteren Stand nicht einmal kurz', !(await geschrieben(zwei)).includes(START.x), await geschrieben(zwei));
  await ctx.close();
}

console.log('\n════ D: „Hier weiterarbeiten" ════');
{
  const ctx = await kontext(); const eins = await fenster(ctx); const zwei = await fenster(ctx);
  const neu = await schieben(eins);
  await zwei.bringToFront(); await zwei.getByRole('button', { name: 'Hier weiterarbeiten' }).click();
  await warteBis(async () => !(await mitleser(zwei)) && (await mitleser(eins)), { ms: 8000 });
  pruefe('D1 das zweite schreibt, das erste liest mit', !(await mitleser(zwei)) && (await mitleser(eins)));
  await warteBis(async () => (await gezeigt(zwei)) === neu, { ms: 4000 });
  // Das Mitlesen übernimmt 800 ms nach dem letzten Schreiben des anderen – jetzt darf es das nicht mehr (es baute das Board
  // mitten in der ersten eigenen Bewegung neu auf und setzte sie zurück)
  await zwei.evaluate(() => { document.querySelector('.react-flow__node[data-id="k"]').__marke = true; });
  await new Promise((r) => { setTimeout(r, 1200); });   // bewusst fest: länger als diese 800 ms
  pruefe('D4 nach dem Übernehmen baut kein verspätetes Mitlesen das Board noch einmal auf', await zwei.evaluate(() => document.querySelector('.react-flow__node[data-id="k"]').__marke === true));
  await eins.evaluate(() => { window.__geschrieben.length = 0; });
  const neu2 = await schieben(zwei);
  await new Promise((r) => { setTimeout(r, 1200); });   // bewusst fest (siehe A)
  pruefe('D2 die Änderung des zweiten bleibt stehen, das erste schreibt nicht dagegen', neu2 > neu && (await imSpeicher(zwei)) === neu2 && (await geschrieben(eins)).length === 0, { neu, neu2, eins: await geschrieben(eins) });
  pruefe('D3 der alte Stand ging dabei nie hinaus', !(await geschrieben(zwei)).includes(START.x), await geschrieben(zwei));
  await ctx.close();
}

console.log('\n════ E: Ein Fenster allein ════');
{
  const ctx = await kontext(); const P = await fenster(ctx);
  pruefe('E1 speichert wie immer', (await schieben(P)) !== START.x && !(await mitleser(P)));
  await ctx.close();
  const ctx2 = await kontext(); const Q = await fenster(ctx2, { spaet: Infinity });
  pruefe('E2 bleibt die Antwort des Browsers ganz aus, kommt die Oberfläche trotzdem und speichert', (await schieben(Q)) !== START.x);
  await ctx2.close();
}
pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3));
await browser.close(); app.close();
console.log(`\nM616: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
