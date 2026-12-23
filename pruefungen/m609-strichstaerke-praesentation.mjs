/**
 * M609 — Strichstärke in der Präsentation.
 *
 * Gewünscht: „Im Präsentationsmodus kann man mit dem Pen schreiben … aber hier kann man die Linienstärke des Stifts
 * und des Markers etc. nicht wählen."
 *
 *   A  Palette der Präsentation: drei Stufen je Werkzeug (Namen wie auf dem Board), Vorgabe wie auf dem Board;
 *      „Fein" zeichnet 1,2 Schirmpunkte (wie „Fein" auf dem Board bei Zoom 1), „Dick" 4, der Marker „Breit" 22.
 *   B  Eine Wahl für beide: was in der Präsentation gewählt ist, steht danach auf dem Board – und umgekehrt.
 *   C  Radierer: „Groß" trifft einen Strich, den „Klein" an derselben Stelle verfehlt.
 *   D  Schon gezeichnete Striche bleiben, wie sie sind (gespeicherte Breite und Bild).
 *   E  Druck des Stifts bleibt erhalten.
 *   F  Tastatur: Stufen erreichbar, aria-pressed/aria-label, Leertaste wählt, ohne zu blättern.
 *   G  Kontraste der neuen Knöpfe (Punkte ≥ 3:1, Fokusring ≥ 3:1) in Klassisch hell/dunkel, Agency, pix·el.
 *   H  Start-Paket bleibt unter der Grenze von m588; „Was ist neu" nennt M609.
 */
// Läuft über `node werkzeug/alle-pruefungen.mjs m609`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import { extname, join } from 'node:path';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { warteBis, bild, gespeichert } from './warten.mjs';
import { fokusScan, trefferZeile } from '../werkzeug/kontrast-pruefen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5609 + Number(process.env.PN_PORT_VERSATZ || 0);
const BILDER = process.env.PN_BILDER;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const START_GRENZE = 2_060_000;

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));

const absatz = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t, styles: {} }] });
const stand = () => ({
  boards: [{
    id: 'b1', name: 'Vortrag', edges: [], comments: [],
    // ein Strich aus der Zeit vor M609 (feste 3,2 Punkte) – er darf sich nicht ändern
    drawings: [{ id: 'alt', tool: 'pen', color: '#4f7cff', width: 3.6, points: [[100, 470], [500, 480], [900, 470]], anchor: 'n1', seite: -1, seitenBreite: true }],
    nodes: [
      { id: 'n1', type: 'note', position: { x: 40, y: 60 }, width: 320, height: 240, data: { title: 'Einstieg', blocks: [absatz('Erstens: worum es geht.'), absatz('Zweitens: was wir entscheiden.'), absatz('Drittens: wer was übernimmt.')] } },
      { id: 'n2', type: 'note', position: { x: 420, y: 60 }, width: 320, height: 240, data: { title: 'Zweite', blocks: [absatz('Noch eine Folie.')] } },
    ],
  }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board',
});

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];
async function geraet(name, { look = null, anfragen = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', colorScheme: look?.theme === 'dark' ? 'dark' : 'light' });
  await ctx.addInitScript(({ s, look }) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
    localStorage.setItem('pixinotes:author', 'Cleo');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, handschriftAuto: false, ...(look ? { theme: look.theme, ui: { ...look } } : { theme: 'light' }) }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, { s: stand(), look });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(`${name}: ${e.message}`); console.log(`    PAGEERROR ${name}:`, e.message.slice(0, 200)); });
  if (anfragen) P.on('request', (q) => { try { anfragen.push(new URL(q.url()).pathname); } catch { /* */ } });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { state: 'visible', timeout: 30000 });
  await bild(P, 3);
  return { ctx, P };
}
const bilder = async (P, n) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, `m609-${n}.png`) }); };
const brett = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards.find((b) => b.id === 'b1'));
const gemerkt = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-stift-staerken') ?? '{}'));
const vortragAuf = async (P) => {
  await P.keyboard.press('Escape'); await P.mouse.click(1380, 880); await bild(P);
  await P.keyboard.press('Alt+P');
  await P.waitForSelector('.presenter', { timeout: 8000 }); await bild(P, 3);
  for (let i = 0; i < 6 && !(await P.locator('.presenter-slide .slide-note').count()); i++) { await P.locator('[data-taste="vortrag-weiter"]').click(); await bild(P, 3); }
  // auf die erste Folie (n1)
  for (let i = 0; i < 6 && (await P.locator('[data-taste="vortrag-zurueck"][aria-disabled="true"]').count()) === 0; i++) { await P.locator('[data-taste="vortrag-zurueck"]').click(); await bild(P, 3); }
  await P.waitForSelector('.presenter-slide .slide-note', { timeout: 8000 });
};
const vortragZu = async (P) => {
  for (let i = 0; i < 4 && (await P.locator('.presenter').count()); i++) { await P.keyboard.press('Escape'); await bild(P, 2); }
  await warteBis(async () => (await P.locator('.presenter').count()) === 0, { ms: 5000 });
};
/** Schirmpunkte je Einheit der Folien-Striche (scale(k) der Zeichenschicht) */
const kVon = (P) => P.evaluate(() => {
  const g = [...document.querySelectorAll('.folien-stift svg g[transform]')].find((e) => /scale/.test(e.getAttribute('transform')));
  const m = g?.getAttribute('transform').match(/scale\(([\d.]+)\)/);
  return m ? Number(m[1]) : null;
});
const folie = (P) => P.evaluate(() => { const r = document.querySelector('.presenter-slide .slide-note').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
/** Ein Zug mit der Maus; wartet, bis ein neuer Strich gespeichert ist, und liefert ihn */
const zug = async (P, punkte) => {
  const vorher = new Set(((await brett(P)).drawings ?? []).map((s) => s.id));
  await P.mouse.move(punkte[0][0], punkte[0][1]); await P.mouse.down();
  for (const p of punkte.slice(1)) await P.mouse.move(p[0], p[1], { steps: 5 });
  await P.mouse.up();
  const st = await gespeichert(P, (s) => (s.boards[0].drawings ?? []).some((d) => !vorher.has(d.id)), { ms: 8000 });
  return (st?.boards[0].drawings ?? []).find((d) => !vorher.has(d.id)) ?? null;
};
const gedrueckt = (P) => P.evaluate(() => [...document.querySelectorAll('[data-taste="folien-dicke"][aria-pressed="true"]')].map((b) => b.getAttribute('aria-label')));
const stufe = (P, n) => P.locator('[data-taste="folien-dicke"]').nth(n).click().then(() => bild(P, 2));
const nah = (a, b, t = 0.12) => Math.abs(a - b) <= t;
/** Eine Welle (bleibt Freihand – eine gerade Linie würde eingerastet und als Linie gezeichnet) */
const welle = (f, y, amp = 30) => Array.from({ length: 13 }, (_, i) => [f.l + f.w * (0.15 + i * 0.03), y + amp * Math.sin((Math.PI * i) / 12)]);
/**
 * Dicke eines gezeichneten (roten) Strichs am Bild: senkrecht durch seinen tiefsten Punkt die roten Bildpunkte zählen.
 * M612: Nur das Rot des STRICHS (Grün und Blau gleich weit unten, auch an seinen weichen Rändern). Auf dem GitHub-Rechner
 * glättet Chromium Schrift über die Farb-Teilpunkte; die orangen Säume der Buchstaben darunter zählten als „rot" mit
 * (gemessen [3, 4.3] statt [0.9, 2.9] – die Bildpunkte des Strichs selbst sind auf beiden Rechnern dieselben).
 */
const dickeAmBild = async (P, x, y0) => {
  const png = await P.screenshot({ clip: { x: Math.round(x), y: Math.round(y0 - 10), width: 1, height: 70 } });
  return P.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let n = 0; const spalte = [];
    for (let i = 0; i < d.length; i += 4) { if (d[i] > d[i + 1] && Math.abs(d[i + 1] - d[i + 2]) <= 20) n += Math.max(0, Math.min(1, (d[i] - d[i + 1] - 20) / 120)); if (Math.abs(d[i] - d[i + 1]) > 8) spalte.push(`${i / 4}:${d[i]},${d[i + 1]},${d[i + 2]}`); }
    window.__spalte = (window.__spalte ?? []).concat([spalte.join(' ')]);
    return Math.round(n * 10) / 10;
  }, png.toString('base64'));
};

const { ctx, P } = await geraet('haupt');

console.log('\n════ A: Stufen in der Palette der Präsentation ════');
let k = 1; let fein = null; let dick = null;
{
  await vortragAuf(P);
  await P.keyboard.press('p');
  await P.waitForSelector('.folien-palette', { timeout: 5000 });
  const knoepfe = await P.evaluate(() => [...document.querySelectorAll('[data-taste="folien-dicke"]')].map((b) => ({ l: b.getAttribute('aria-label'), t: b.getAttribute('title'), p: b.getAttribute('aria-pressed') })));
  pruefe('A1 drei Stufen mit den Namen des Boards (fein, mittel, dick), „Fein" ist wie auf dem Board vorgewählt',
    knoepfe.length === 3 && knoepfe.map((x) => x.l).join('|') === 'Strichstärke fein|Strichstärke mittel|Strichstärke dick'
    && knoepfe[0].p === 'true' && knoepfe[1].p === 'false' && /Fein \(1\.2 Pt\.\)/.test(knoepfe[0].t), knoepfe);
  pruefe('A2 die Gruppe ist beschriftet (Strichstärke)', (await P.locator('.folien-staerken[role="group"][aria-label="Strichstärke"]').count()) === 1);
  const f = await folie(P);
  k = await kVon(P);
  fein = await zug(P, welle(f, f.t + 50));
  pruefe('A3 „Fein" zeichnet 1,2 Schirmpunkte – wie „Fein" auf dem Board bei Zoom 1', !!fein && !!k && nah(fein.width * k, 1.2), fein && { width: fein.width, k, schirm: fein.width * k });
  await stufe(P, 2);
  pruefe('A4 ein Klick auf „Dick" wählt es (aria-pressed)', (await gedrueckt(P)).join() === 'Strichstärke dick', await gedrueckt(P));
  dick = await zug(P, welle(f, f.t + 95));
  pruefe('A5 der nächste Strich ist 4 Schirmpunkte breit (gespeicherte Breite)', !!dick && nah(dick.width * k, 4), dick && { width: dick.width, schirm: dick.width * k });
  const mitte = f.l + f.w * (0.15 + 6 * 0.03);
  const breiten = [await dickeAmBild(P, mitte, f.t + 50), await dickeAmBild(P, mitte, f.t + 95)];
  pruefe('A6 und steht dicker auf der Folie als der feine (gezeichnetes Bild, gemessen quer zum Strich)', breiten[0] > 0.4 && breiten[1] > breiten[0] * 1.8, { breiten, spalten: await P.evaluate(() => window.__spalte) });
  await P.keyboard.press('m'); await bild(P, 2);
  const mk = await P.evaluate(() => [...document.querySelectorAll('[data-taste="folien-dicke"]')].map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-pressed')}`));
  pruefe('A7 Textmarker: Schmal / Mittel / Breit, „Mittel" vorgewählt', mk.join('|') === 'Markerbreite schmal:false|Markerbreite mittel:true|Markerbreite breit:false', mk);
  await stufe(P, 2);
  const m = await zug(P, [[f.l + f.w * 0.15, f.t + 160], [f.l + f.w * 0.6, f.t + 160]]);
  pruefe('A8 „Breit" zeichnet einen Marker-Strich von 22 Schirmpunkten', !!m && m.tool === 'marker' && nah(m.width * k, 22, 0.3), m && { width: m.width, schirm: m.width * k });
  await P.keyboard.press('e'); await bild(P, 2);
  const er = await P.evaluate(() => [...document.querySelectorAll('[data-taste="folien-dicke"]')].map((b) => `${b.getAttribute('aria-label')}:${b.getAttribute('aria-pressed')}`));
  pruefe('A9 Radierer: Klein / Mittel / Groß, „Mittel" vorgewählt; keine Farben', er.join('|') === 'Radierergröße klein:false|Radierergröße mittel:true|Radierergröße groß:false' && (await P.locator('[data-taste="folien-farbe"]').count()) === 0, er);
  await P.keyboard.press('p'); await bild(P, 2);
  await bilder(P, 'a-palette');
}

console.log('\n════ B: eine Wahl für Board und Präsentation ════');
{
  const g = await gemerkt(P);
  pruefe('B1 die Wahl ist am Gerät gemerkt (Stift 4, Marker 22) – im Speicher des Boards', g.pen === 4 && g.marker === 22, g);
  await vortragZu(P);
  await P.locator('.dock [aria-label="Zeichnen"]').click(); await bild(P, 2);
  await P.locator('.dock-menu-draw button', { hasText: 'Stift' }).click();
  await P.waitForSelector('.draw-palette .draw-dicke', { timeout: 5000 });
  const an = await P.evaluate(() => [...document.querySelectorAll('.draw-palette .draw-dicke')].map((b) => b.classList.contains('on')));
  pruefe('B2 auf dem Board ist danach „Dick" gewählt', an.join() === 'false,false,true', an);
  await P.locator('.draw-palette .draw-dicke').nth(1).click(); await bild(P, 2);
  pruefe('B3 auf dem Board „Mittel" gewählt → gemerkt', (await gemerkt(P)).pen === 2.2, await gemerkt(P));
  await P.keyboard.press('Escape'); await bild(P, 2);
  await vortragAuf(P);
  await P.keyboard.press('p');
  await P.waitForSelector('.folien-palette', { timeout: 5000 });
  pruefe('B4 die Präsentation übernimmt „Mittel" vom Board', (await gedrueckt(P)).join() === 'Strichstärke mittel', await gedrueckt(P));
  const f = await folie(P);
  const s = await zug(P, [[f.l + f.w * 0.15, f.t + 130], [f.l + f.w * 0.5, f.t + 135]]);
  pruefe('B5 … und zeichnet damit 2,2 Schirmpunkte', !!s && nah(s.width * (await kVon(P)), 2.2), s && { width: s.width });
}

console.log('\n════ C: Radierer-Größe wirkt ════');
{
  const f = await folie(P);
  const y = f.t + 200;
  const ziel = await zug(P, [[f.l + f.w * 0.2, y], [f.l + f.w * 0.4, y], [f.l + f.w * 0.6, y]]);
  await P.keyboard.press('e'); await bild(P, 2);
  await stufe(P, 0);
  // senkrecht unterhalb des Strichs, 15 Punkte Abstand: „Klein" (Radius ~7) reicht nicht hin
  const vorbei = async () => {
    await P.mouse.move(f.l + f.w * 0.4, y + 15); await P.mouse.down();
    await P.mouse.move(f.l + f.w * 0.4, y + 40, { steps: 6 }); await P.mouse.up(); await bild(P, 3);
  };
  await vorbei();
  // M585 bewusst fest: Nachweis, dass NICHTS gelöscht wird (der Speicher schreibt verzögert)
  await P.waitForTimeout(700);
  pruefe('C1 „Klein" verfehlt einen Strich 15 Punkte daneben', ((await brett(P)).drawings ?? []).some((d) => d.id === ziel?.id), ziel?.id);
  await stufe(P, 2);
  pruefe('C2 „Groß" ist gewählt und gemerkt', (await gedrueckt(P)).join() === 'Radierergröße groß' && (await gemerkt(P)).eraser === 24, await gemerkt(P));
  await vorbei();
  const weg = await gespeichert(P, (s) => !(s.boards[0].drawings ?? []).some((d) => d.id === ziel?.id), { ms: 6000 });
  pruefe('C3 „Groß" trifft ihn an derselben Stelle', !!weg && !(weg.boards[0].drawings ?? []).some((d) => d.id === ziel?.id));
  await P.locator('[data-taste="folien-zurueck"]').click();
  await gespeichert(P, (s) => (s.boards[0].drawings ?? []).some((d) => d.id === ziel?.id), { ms: 6000 });
  await P.keyboard.press('p'); await bild(P, 2);
}

console.log('\n════ D: alte Striche bleiben ════');
{
  const alt = ((await brett(P)).drawings ?? []).find((d) => d.id === 'alt');
  pruefe('D1 der Strich von vorher behält seine Breite 3,6', alt?.width === 3.6, alt);
  const hoehe = () => P.evaluate(() => { const e = document.querySelector('.folien-stift [data-strich="alt"]'); return e ? Math.round(e.getBoundingClientRect().height * 10) / 10 : 0; });
  await stufe(P, 0); const h1 = await hoehe();
  await stufe(P, 2); const h2 = await hoehe();
  pruefe('D2 sein Bild ändert sich nicht, wenn man die Stärke wechselt', h1 > 0 && h1 === h2, { h1, h2 });
  await stufe(P, 1);
}

console.log('\n════ E: Druck des Stifts ════');
{
  const f = await folie(P);
  const vorher = new Set(((await brett(P)).drawings ?? []).map((s) => s.id));
  await P.evaluate(async ({ f }) => {
    const el = document.querySelector('.folien-stift.an');
    const mk = (typ, x, y, p) => new PointerEvent(typ, { bubbles: true, cancelable: true, composed: true, pointerId: 41, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: p, buttons: typ === 'pointerup' ? 0 : 1, button: 0 });
    const y = f.t + 225;
    el.dispatchEvent(mk('pointerdown', f.l + f.w * 0.2, y, 0.2));
    for (let i = 1; i <= 20; i++) { el.dispatchEvent(mk('pointermove', f.l + f.w * (0.2 + i * 0.02), y + (i % 2 ? 24 : 0), 0.2 + i * 0.035)); await new Promise((r) => setTimeout(r, 8)); }
    el.dispatchEvent(mk('pointerup', f.l + f.w * 0.6, y, 0.9));
  }, { f });
  const st = await gespeichert(P, (s) => (s.boards[0].drawings ?? []).some((d) => !vorher.has(d.id)), { ms: 6000 });
  const s = (st?.boards[0].drawings ?? []).find((d) => !vorher.has(d.id));
  pruefe('E1 ein Stift-Strich trägt seinen Druck weiter (und die gewählte Stärke Mittel)', !!s && Array.isArray(s.druck) && s.druck.length > 3 && Math.max(...s.druck) > Math.min(...s.druck) && nah(s.width * k, 2.2), s && { druck: s.druck?.length, width: s.width });
}

console.log('\n════ F: Tastatur ════');
{
  const folieVor = await P.evaluate(() => document.querySelector('.presenter-count')?.textContent ?? '');
  await P.locator('[data-taste="folien-dicke"]').nth(0).focus();
  await P.keyboard.press('Tab'); await bild(P, 2);
  const fokus = await P.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  pruefe('F1 Tab führt von Stufe zu Stufe', fokus === 'Strichstärke mittel', fokus);
  await P.keyboard.press('Tab'); await P.keyboard.press(' '); await bild(P, 2);
  pruefe('F2 Leertaste wählt „Dick" (aria-pressed)', (await gedrueckt(P)).join() === 'Strichstärke dick', await gedrueckt(P));
  await P.keyboard.press('Shift+Tab'); await P.keyboard.press('Enter'); await bild(P, 2);
  pruefe('F3 Enter wählt „Mittel"', (await gedrueckt(P)).join() === 'Strichstärke mittel', await gedrueckt(P));
  const folieNach = await P.evaluate(() => document.querySelector('.presenter-count')?.textContent ?? '');
  pruefe('F4 dabei wird nicht geblättert', folieVor === folieNach && (await P.locator('.presenter-slide .slide-note').count()) === 1, { folieVor, folieNach });
  await bilder(P, 'f-striche');
}
await ctx.close();

console.log('\n════ G: Kontraste ════');
{
  const fehlt = [];
  for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['agency', 'light'], ['pixel', 'dark']]) {
    const B = await geraet(`G-${design}-${theme}`, { look: { design, theme } });
    await vortragAuf(B.P);
    await B.P.keyboard.press('p');
    await B.P.waitForSelector('.folien-palette', { timeout: 5000 });
    for (const w of [null, 'm', 'e']) {
      if (w) { await B.P.keyboard.press(w); await bild(B.P, 2); }
      // der Punkt jeder Stufe gegen die Fläche der Palette; die gewählte Stufe: Ring gegen die Palette
      const werte = await B.P.evaluate(() => {
        const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
        const lum = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const kontrast = (a, b) => { const A = lum(a); const B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
        const grund = rgb(getComputedStyle(document.querySelector('.folien-palette')).backgroundColor);
        return [...document.querySelectorAll('[data-taste="folien-dicke"]')].map((b) => {
          const i = b.querySelector('i'); const cs = getComputedStyle(i);
          const farbe = i.classList.contains('ring') ? rgb(cs.borderTopColor) : rgb(cs.backgroundColor);
          const deck = Number(cs.opacity);
          const misch = farbe.slice(0, 3).map((c, n) => c * deck + grund[n] * (1 - deck));
          const ring = b.getAttribute('aria-pressed') === 'true' ? kontrast(rgb(getComputedStyle(b).boxShadow.match(/rgba?\([^)]*\)/)?.[0] ?? 'rgb(0,0,0)'), grund) : null;
          return { name: b.getAttribute('aria-label'), punkt: Math.round(kontrast(misch, grund) * 100) / 100, ring: ring && Math.round(ring * 100) / 100 };
        });
      });
      for (const x of werte) if (x.punkt < 3 || (x.ring !== null && x.ring < 3)) fehlt.push(`${design}/${theme} ${x.name}: Punkt ${x.punkt}:1, Ring ${x.ring}:1`);
    }
    const fk = await fokusScan(B.P, '.folien-staerken', { schritte: 12 });
    for (const t of fk) fehlt.push(`${design}/${theme} Fokus: ${trefferZeile(t)}`);
    if (design === 'klassisch') await bilder(B.P, `g-${theme}`);
    await B.ctx.close();
  }
  pruefe('G1 Punkte, gewählte Stufe und Fokusring ≥ 3:1 in Klassisch hell/dunkel, Agency und pix·el', fehlt.length === 0, fehlt.join('\n      '));
}

console.log('\n════ H: Start-Paket, Hilfe ════');
{
  const anfragen = [];
  const B = await geraet('H', { anfragen });
  await B.P.waitForLoadState('networkidle');
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
  console.log(`  Start-JS ${summe} B in ${js.length} Dateien`);
  pruefe(`H1 Start-JS ≤ ${START_GRENZE} B`, summe <= START_GRENZE && summe > 1_000_000, String(summe));
  pruefe('H2 die Zeichenschicht der Präsentation (FolienStift) lädt nicht beim Start', !js.some((f) => f.startsWith('FolienStift-')), js.join(' '));
  await B.ctx.close();
  const de = readFileSync(join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const en = readFileSync(join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  pruefe('H3 „Was ist neu" nennt M609 (deutsch und englisch)', /\(M609\)/.test(de) && /\(M609\)/.test(en));
}

pruefe('Z keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
await browser.close();
app.close();
console.log(`\nm609-strichstaerke-praesentation: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
