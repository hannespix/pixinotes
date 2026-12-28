/**
 * M521 — Audit Board und Präsentation: was beim Durchspielen falsch lief, als Verhalten gemessen.
 *
 *   A  Gewählter Rahmen im weiten Zoom: Der Titel bleibt der Griff (verschiebt den Rahmen samt Inhalt) — die
 *      Anfass-Linie der Oberkante lag darüber und zog stattdessen die Größe. Eck-Griff zieht weiter die Größe.
 *   B  Radierer trifft die gezeichnete Linie, nicht nur ihre Stützpunkte: begradigte Linie (2 Punkte) und
 *      eingerastetes Rechteck (5 Punkte) mitten auf der Strecke; Freihand wird weiter geteilt; Entferntes bleibt.
 *   C  Rahmen-Reise: Nach Aufgaben-Zentrale / Präsentation mitten in der Reise stellt Esc die Ansicht von VOR der
 *      Reise wieder her (vorher: 0/0 bei 100 %); die Reise läuft nach der Rückkehr weiter.
 *   D  Karten-Fokus: N legt keine (verdeckte) Notiz an, Strg+A wählt nicht das ganze Board dahinter. Ohne Fokus
 *      tun beide Tasten, was sie sollen.
 *   E  Einfügen (Strg+V) legt hinter einem offenen Fenster nichts an; auf der Fläche weiter eine Notiz.
 *   F  F2 benennt keinen Rahmen hinter einem offenen Fenster um; ohne Fenster öffnet F2 das Namensfeld.
 *   G  Eine Verbindung, die auf der eigenen Karte losgelassen wird, entsteht nicht; zur Nachbarkarte weiter schon.
 *   H  Entf mit Karte UND Verbindung gewählt: beide weg, EIN Strg+Z bringt beide zurück.
 *   I  Reihenfolge: Ein leerer Rahmen steht in der Lesefolge seiner Zeile (Rahmen-Reise beginnt links, nicht beim
 *      leeren Rahmen in der Mitte; eine Karte links kommt vor dem leeren Rahmen rechts von ihr).
 *   K  Pfeiltasten am gewählten Rahmen: Der Inhalt wandert mit, Strg+Z nimmt den Schritt zurück.
 *   L  Rahmen (mit Karte gewählt) auf ein anderes Board: archivierte Karten im Rahmen kommen mit.
 *   M  Präsentation: Der schlichte Text einer Form steht in ihrer Mitte (vorher oben, in der Raute über den Rand).
 *   N  Telefon: Der zweite Tipp eines Doppeltipps trifft nicht den Inhalt der Karte, die gerade im Fokus aufgeht.
 *   O  Die Auswahl-Leiste bleibt über einer Karte am Bildrand waagerecht im Bild.
 */
// Läuft aus dem Repository: `node pruefungen/m521-audit-board.mjs` (gegen einen anderen Build: PN_DIST=…)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const PORT = 5521 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const nz = (id, x, y, farbe = 'yellow', w = 200, h = 120) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, data: { color: farbe, blocks: [{ id: id + 't', type: 'paragraph', content: id }] } });
const fr = (id, x, y, w, h, name = id) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { name } });
const kt = (id, s, t) => ({ id, source: s, target: t, type: 'labeled', data: { label: '', kind: 'arrow' } });
const stand = (nodes, edges = [], drawings = []) => ({
  boards: [{ id: 'b1', name: 'Audit', comments: [], edges, drawings, nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});

async function seite(st, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', ...opt });
  await ctx.addInitScript(({ st }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
    localStorage.setItem('pixinotes-stapel-gelernt', '1');
  }, { st });
  const P = await ctx.newPage(); await P.addInitScript(()=>{document.addEventListener('scroll',(e)=>console.log('ST-scroll',Math.round(performance.now()),e.target.className||e.target.nodeName,e.target.scrollLeft,JSON.stringify((()=>{const r=document.querySelector('.karten-knopf')?.getBoundingClientRect();return r&&[r.left,r.right]})())),true)}); P.on('console',m=>/^ST/.test(m.text())&&console.log(m.text()));
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await P.waitForTimeout(1200);
  return { ctx, P };
}
const brett = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0]);
/** Der Speicher schreibt verzögert: warten, bis `bed` gilt (höchstens `ms`), dann den Stand liefern */
const standBis = async (P, bed, ms = 9000) => {
  const bis = Date.now() + ms; let b = await brett(P);
  while (!bed(b) && Date.now() < bis) { await P.waitForTimeout(150); b = await brett(P); }
  return b;
};
/** … bzw. bis er eine Weile gleich bleibt (für „es ist NICHTS passiert") */
const standRuhig = async (P, ms = 6000) => {
  let alt = JSON.stringify(await brett(P)); const bis = Date.now() + ms;
  for (let gleich = 0; gleich < 5 && Date.now() < bis;) { await P.waitForTimeout(200); const neu = JSON.stringify(await brett(P)); gleich = neu === alt ? gleich + 1 : 0; alt = neu; }
  return JSON.parse(alt);
};
const k = (b, id) => b.nodes.find((n) => n.id === id);
const kasten = (P, sel) => P.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, sel);
const karte = (P, id) => kasten(P, `.react-flow__node[data-id="${id}"]`);
const zoomVon = (P) => P.evaluate(() => Number(/scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport')?.style.transform ?? '')?.[1] ?? 0));
const ansicht = (P) => P.evaluate(() => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport')?.style.transform ?? ''); return m ? { x: +m[1], y: +m[2], zoom: +m[3] } : null; });
const griff = (P, id) => P.evaluate((id) => { const g = document.querySelector(`.react-flow__node[data-id="${id}"] .card-grip`) ?? document.querySelector(`.react-flow__node[data-id="${id}"] .frame-head`); const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id);
const leer = (P) => P.mouse.click(1415, 780).then(() => P.waitForTimeout(250));
const gewaehlt = async (P) => (await brett(P)).nodes.filter((n) => n.selected).map((n) => n.id).sort().join(',');
const warteBis = async (P, fn, arg, ms = 8000) => { try { await P.waitForFunction(fn, arg, { timeout: ms }); return true; } catch { return false; } };
const waehle = async (P, id) => { const g = await griff(P, id); await P.mouse.click(g[0], g[1]); return warteBis(P, (id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.classList.contains('selected'), id); };
/** Ziehen mit Anlauf (React Flow verschluckt den ersten Schritt über der Schwelle) */
async function ziehen(P, x, y, dx, dy) {
  await P.mouse.move(x, y); await P.mouse.down();
  await P.mouse.move(x + 3, y + 3, { steps: 2 }); await P.mouse.move(x, y, { steps: 2 });
  await P.mouse.move(x + dx, y + dy, { steps: 10 });
  await P.mouse.up();
}
const einfuegen = (P, text) => P.evaluate((text) => {
  const dt = new DataTransfer(); dt.setData('text/plain', text);
  const ziel = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
  ziel.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, text);
const nah = (a, b, t = 1.5) => Math.abs(a - b) <= t;

/* ═══════════════════════ O: Auswahl-Leiste am Rand ═══════════════════════ */
console.log('\n════ O: die Auswahl-Leiste bleibt über einer Karte am rechten Rand im Bild ════');
{
  const leiste = (P) => P.evaluate(() => { const l = document.querySelector('.sel-toolbar:not(.sel-toolbar-dock)'); if (!l) return null; const r = l.getBoundingClientRect(); const k = [...l.querySelectorAll('button')].map((b) => b.getBoundingClientRect()); return { links: r.left, rechts: r.right, breite: innerWidth, letzterRechts: Math.max(...k.map((q) => q.right)), ersterLinks: Math.min(...k.map((q) => q.left)) }; });
  const karten = [nz('a', 0, 0), nz('b', 700, 0, 'sky'), nz('c', 0, 500, 'pink')];
  // Telefon: Tipp öffnet den Fokus; nach dem Schließen bleibt die Karte gewählt, die Leiste steht über ihr
  {
    const { ctx, P } = await seite(stand(karten), { hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
    const r = await karte(P, 'b');
    await P.touchscreen.tap(r.cx, r.cy);
    await P.waitForSelector('.focus-head'); await P.waitForTimeout(900);
    const zu = await kasten(P, '.focus-head button'); await P.touchscreen.tap(zu.cx, zu.cy);
    await warteBis(P, () => !document.querySelector('.focus-head'));
    await werkzeugeHolen(P);
    await warteBis(P, () => !!document.querySelector('.sel-toolbar:not(.sel-toolbar-dock)'));
    await P.waitForTimeout(900);
    const l = await leiste(P);
    pruefe('O1 Telefon: die Leiste über der Karte am rechten Rand endet im Bild', !!l && l.rechts <= l.breite && l.links >= 0, l);
    pruefe('O2 … der letzte Knopf (Löschen) ist ganz zu sehen', !!l && l.letzterRechts <= l.breite && l.ersterLinks >= 0, l);
    await ctx.close();
  }
  // Schmales Fenster mit Maus: wählen, dann die Karte halb aus dem Bild schieben
  {
    const { ctx, P } = await seite(stand(karten), { viewport: { width: 390, height: 780 } });
    const r = await karte(P, 'b');
    await P.mouse.click(r.x + 5, r.y + 5);
    await werkzeugeHolen(P);
    await P.waitForSelector('.sel-toolbar:not(.sel-toolbar-dock)'); await P.waitForTimeout(500);
    let l = await leiste(P);
    pruefe('O3 Maus, 390 breit: die Leiste ragt nicht über den rechten Rand', !!l && l.letzterRechts <= l.breite, l);
    await P.keyboard.down('Space'); await P.mouse.move(150, 600); await P.mouse.down(); await P.mouse.move(210, 600, { steps: 5 }); await P.mouse.up(); await P.keyboard.up('Space');
    await P.waitForTimeout(600);
    l = await leiste(P);
    pruefe('O4 … auch nicht, wenn die Karte halb aus dem Bild geschoben ist', !!l && l.letzterRechts <= l.breite && l.ersterLinks >= 0, l);
    // nach links hinaus
    const ra = await karte(P, 'a'); await P.mouse.click(ra.x + 5, ra.y + 5); await werkzeugeHolen(P); await P.waitForTimeout(400);
    await P.keyboard.down('Space'); await P.mouse.move(250, 600); await P.mouse.down(); await P.mouse.move(120, 600, { steps: 5 }); await P.mouse.up(); await P.keyboard.up('Space');
    await P.waitForTimeout(600);
    l = await leiste(P);
    pruefe('O5 … und links ebenso', !!l && l.ersterLinks >= 0 && l.letzterRechts <= l.breite, l);
    await ctx.close();
  }
  // Breites Fenster: mitten im Bild bleibt die Leiste mittig über der Karte (kein Versatz)
  {
    const { ctx, P } = await seite(stand(karten));
    const r = await karte(P, 'a');
    await P.mouse.click(r.x + 5, r.y + 5);
    await werkzeugeHolen(P);
    await P.waitForSelector('.sel-toolbar:not(.sel-toolbar-dock)'); await P.waitForTimeout(500);
    const l = await leiste(P); const ra = await karte(P, 'a');
    pruefe('O6 mitten im Bild steht die Leiste wie bisher mittig über der Karte', !!l && nah((l.links + l.rechts) / 2, ra.cx, 2), { l, mitte: ra.cx });
    await ctx.close();
  }
}

await browser.close();
app.close();
if (fehler.length) { bad += 1; console.log('  ✗ Fehler auf der Seite:', fehler.slice(0, 5)); } else console.log('\n  ✓ keine Fehler auf der Seite');
console.log(`\n${ok} ✓, ${bad} ✗`);
process.exit(bad ? 1 : 0);
