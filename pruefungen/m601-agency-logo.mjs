/**
 * M601 — Agency zeigt das Logo von Klassisch, ohne Unterstrich.
 *
 * Wunsch des Besitzers: „Das Agency Logo bitte ändern: es soll so aussehen wie bei Classic. Classic ohne Unterstrich?"
 * Im Look Agency steht oben links jetzt dasselbe wie in Klassisch – App-Zeichen (gleiche Rundung) und „PixiNotes" in
 * Geist (Größe, Gewicht, Laufweite wie Klassisch). Die Wortmarke „pixi·notes" (M561) ist weg. Fläche und Hover-Farbe des
 * Knopfs bleiben Agency; in der Übersicht steht in Agency kein Strich unter dem Namen.
 *
 * Gemessen wird Verhalten: gezeichnete Pixel, Lage, berechnete Stile.
 *
 *   A  Agency hell/dunkel × breit (1280)/Handy (390, Finger), DPR 2, je gegen Klassisch im selben Zustand:
 *      Zeichen pixelgleich, Name pixelgleich (Abdeckung der Schrift, unabhängig von Grund- und Textfarbe), Schrift
 *      Geist mit gleicher Größe, Gewicht und Laufweite, gleiche Rundung, Breite des Knopfs gleich (± 2 px);
 *      keine Agency-Wortmarke; Name ≥ 4,5:1, Zeichen ≥ 3:1 zur Fläche (dunkel mit Ring).
 *   B  Ohne Unterstrich: in der Übersicht kein ::before-Strich und keine Linie im Bild unter dem Namen (hell und
 *      dunkel, breit und Handy); auch beim Zeigen und mit Tastaturfokus keine Unterstreichung, kein ::after-Strich.
 *      Klassisch behält seinen Strich. Der Fokusring bleibt sichtbar (≥ 3:1).
 *   C  „Besser lesbar" (Atkinson wie Klassisch), hoher Kontrast (Kontur wie Klassisch), erzwungene Farben (Zeichen bunt).
 *   D  Klick und Enter führen zur Übersicht; keine Seitenfehler.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m601` (braucht `npm run build`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis, stabil } from './warten.mjs';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';
import { BLAU, VIOLETT } from '../werkzeug/app-zeichen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5000 + 601 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const app = http.createServer((q, r) => {
  const pfad = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': TYP[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const auf = async ({ design = 'agency', theme = 'light', breite = 1280, dpr = 2, lesbar = false, kontrast = false, farbenErzwungen = false } = {}) => {
  const touch = breite < 500;
  const ctx = await browser.newContext({ viewport: { width: breite, height: 760 }, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch,
    locale: 'de-DE', colorScheme: theme, serviceWorkers: 'block', forcedColors: farbenErzwungen ? 'active' : 'none', reducedMotion: 'reduce' });
  await ctx.addInitScript((o) => {
    try { if (window !== window.top) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ ui: { design: o.design, theme: o.theme }, navLinks: false, lesbareSchrift: o.lesbar, hoherKontrast: o.kontrast }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
      boards: [{ id: 'b0', name: 'Studio', edges: [], drawings: [], comments: [], nodes: [] }],
      spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Einstieg', boardIds: ['b0'] }] }],
      activeId: 'b0', view: 'board', navLinks: false } }));
  }, { design, theme, lesbar, kontrast });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await P.locator('.logo .logo-zeichen svg').waitFor();
  await P.evaluate(() => document.fonts.ready);
  await warteBis(() => P.evaluate((d) => (document.documentElement.dataset.design ?? 'klassisch') === d, design));
  // die Maus weg vom Logo (der Knopf soll ruhen), dann warten, bis Farben und Lage stillstehen
  await P.mouse.move(breite - 20, 700);
  await stabil(() => P.evaluate(() => {
    const l = document.querySelector('.logo'); const c = getComputedStyle(l); const n = l.querySelector('.logo-name');
    return [c.backgroundColor, c.color, l.getBoundingClientRect().width, n && getComputedStyle(n).fontFamily];
  }), { ruhe: 300 });
  return { ctx, P };
};

const messen = (P) => P.evaluate(() => {
  const logo = document.querySelector('.logo');
  const z = logo.querySelector('.logo-zeichen');
  const n = logo.querySelector('.logo-name');
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const cn = n ? getComputedStyle(n) : null; const cl = getComputedStyle(logo); const cz = getComputedStyle(z);
  const vor = getComputedStyle(logo, '::before'); const nach = getComputedStyle(logo, '::after');
  return {
    logo: box(logo), zeichen: box(z), name: box(n), text: n?.textContent ?? '',
    schrift: cn?.fontFamily ?? '', groesse: cn?.fontSize, gewicht: cn?.fontWeight, laufweite: cn?.letterSpacing, deko: cn?.textDecorationLine,
    rund: cz.borderTopLeftRadius, kontur: `${cz.outlineStyle} ${cz.outlineWidth} ${cz.outlineColor}`, ring: cz.boxShadow, farbAnpassung: cz.forcedColorAdjust,
    grund: cl.backgroundColor, ink: cl.color, logoDeko: cl.textDecorationLine,
    vor: { content: vor.content, h: vor.height, bg: vor.backgroundColor },
    nach: { content: nach.content, bg: nach.backgroundColor, rand: nach.borderBottomWidth },
    wortmarke: logo.querySelectorAll('.agency-wortmarke, .agency-pixi, .agency-notes, .agency-trennpunkt').length,
    aktuell: logo.getAttribute('aria-current'),
  };
});

const rgb = (s) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const verhaeltnis = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** Bildpunkte eines Bereichs als flaches RGB-Feld (aus einem Bildschirmfoto, in der Seite dekodiert) */
const pixel = async (P, clip) => {
  const png = (await P.screenshot({ clip })).toString('base64');
  return P.evaluate(async (src) => {
    const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    return { w: c.width, h: c.height, d: [...g.getImageData(0, 0, c.width, c.height).data] };
  }, png);
};
/** mittlere Abweichung je Kanal (0–255) zweier gleich großer Bilder; `ecke` Bildpunkte an jeder Ecke bleiben außen vor
 *  (dort scheint durch die Rundung der Grund des Looks durch – der ist in Agency ein anderer) */
const abweichung = (a, b, ecke = 0) => {
  if (a.w !== b.w || a.h !== b.h) return 255;
  let s = 0; let n = 0;
  for (let i = 0; i < a.d.length; i += 4) {
    const x = (i / 4) % a.w; const y = Math.floor(i / 4 / a.w);
    if ((x < ecke || x >= a.w - ecke) && (y < ecke || y >= a.h - ecke)) continue;
    for (let k = 0; k < 3; k += 1) { s += Math.abs(a.d[i + k] - b.d[i + k]); n += 1; }
  }
  return s / n;
};
/** Abdeckung der Schrift je Bildpunkt (0 = Grund, 1 = volle Textfarbe) – so vergleicht man Schriftbilder unabhängig von den Farben */
const abdeckung = (bildDaten, grund, ink) => {
  const g = rgb(grund); const t = rgb(ink);
  const lg = lum(g); const lt = lum(t);
  const out = [];
  for (let i = 0; i < bildDaten.d.length; i += 4) {
    const l = lum([bildDaten.d[i], bildDaten.d[i + 1], bildDaten.d[i + 2]]);
    out.push(Math.max(0, Math.min(1, (l - lg) / (lt - lg))));
  }
  return out;
};
const abdeckungsAbstand = (a, b) => { if (a.length !== b.length) return 1; let s = 0; for (let i = 0; i < a.length; i += 1) s += Math.abs(a[i] - b[i]); return s / a.length; };

const tagVon = (theme, breite) => `${theme === 'dark' ? 'dunkel' : 'hell'} ${breite === 390 ? 'Handy' : 'breit'}`;

console.log('A  Agency gleich Klassisch – Zeichen, Name, Schrift, Breite');
for (const theme of ['light', 'dark']) for (const breite of [1280, 390]) {
  const tag = tagVon(theme, breite);
  const k = await auf({ design: 'klassisch', theme, breite });
  const a = await auf({ design: 'agency', theme, breite });
  const mk = await messen(k.P); const ma = await messen(a.P);
  pruefe(`A1 ${tag}: keine Agency-Wortmarke, Name „PixiNotes"`, ma.wortmarke === 0 && ma.text === 'PixiNotes', ma);
  pruefe(`A2 ${tag}: Name in Geist wie Klassisch (${ma.groesse}, ${ma.gewicht}, ${ma.laufweite})`, /^"?PN Geist/.test(ma.schrift) && ma.schrift === mk.schrift
    && ma.groesse === mk.groesse && ma.gewicht === mk.gewicht && ma.laufweite === mk.laufweite, { a: ma, k: mk });
  pruefe(`A3 ${tag}: Zeichen gleich groß und gleich gerundet (${ma.rund})`, ma.zeichen.w === mk.zeichen.w && ma.zeichen.h === mk.zeichen.h && ma.rund === mk.rund, { a: ma.rund, k: mk.rund });
  pruefe(`A4 ${tag}: Knopf so breit wie in Klassisch (${ma.logo.w.toFixed(1)} / ${mk.logo.w.toFixed(1)} px)`, Math.abs(ma.logo.w - mk.logo.w) <= 2
    && Math.abs((ma.name.x - ma.logo.x) - (mk.name.x - mk.logo.x)) <= 1, { a: ma.logo, k: mk.logo });
  // Zeichen: Bildpunkte innerhalb des Zeichens (der dunkle Ring liegt außen und zählt nicht); Ecken weichen nur über den Grund ab
  const za = await pixel(a.P, { x: ma.zeichen.x, y: ma.zeichen.y, width: ma.zeichen.w, height: ma.zeichen.h });
  const zk = await pixel(k.P, { x: mk.zeichen.x, y: mk.zeichen.y, width: mk.zeichen.w, height: mk.zeichen.h });
  const dz = abweichung(za, zk, Math.ceil(parseFloat(ma.rund) * 2));   // DPR 2: Rundung in Bildpunkten
  pruefe(`A5 ${tag}: Zeichen pixelgleich mit Klassisch (Abweichung ${dz.toFixed(2)} je Kanal, ohne die runden Ecken)`, dz < 2, dz);
  // Name: Schriftbild als Abdeckung, damit Grund- und Textfarbe des Looks nicht zählen
  const clipA = { x: ma.name.x, y: ma.logo.y + 4, width: Math.ceil(Math.max(ma.name.w, mk.name.w)) + 1, height: ma.logo.h - 8 };
  const clipK = { x: mk.name.x, y: mk.logo.y + 4, width: clipA.width, height: mk.logo.h - 8 };
  const na = abdeckung(await pixel(a.P, clipA), ma.grund, ma.ink);
  const nk = abdeckung(await pixel(k.P, clipK), mk.grund, mk.ink);
  const dn = abdeckungsAbstand(na, nk);
  const tinte = na.reduce((s, v) => s + v, 0) / na.length;
  pruefe(`A6 ${tag}: Name pixelgleich mit Klassisch (Abstand ${dn.toFixed(3)}, Schrift deckt ${(tinte * 100).toFixed(0)} %)`, dn < 0.03 && tinte > 0.05, { dn, tinte });
  const zuWenig = await kontrastScan(a.P, '.logo');
  pruefe(`A7 ${tag}: Name ≥ 4,5:1 zum Grund`, zuWenig.length === 0, zuWenig);
  const ringFarbe = /rgba?\([^)]*\)/.exec(ma.ring)?.[0];
  const ringDa = ringFarbe && !/rgba\([^)]*,\s*0\)/.test(ringFarbe);
  const kz = Math.max(Math.min(verhaeltnis(hex(BLAU), rgb(ma.grund)), verhaeltnis(hex(VIOLETT), rgb(ma.grund))), ringDa ? verhaeltnis(rgb(ringFarbe), rgb(ma.grund)) : 0);
  pruefe(`A8 ${tag}: Zeichen hebt sich von der Fläche ab (${kz.toFixed(2)}:1 ≥ 3:1${ringDa ? ', mit Ring' : ''})`, kz >= 3, ma);
  await k.ctx.close(); await a.ctx.close();
}

console.log('B  Ohne Unterstrich');
/** gibt es unter dem Namen (zwischen Schriftunterkante und Knopfkante) eine Linie? – Bildpunkte, die vom Grund abweichen */
const linieUnterName = async (P, m) => {
  const y0 = m.name.y + m.name.h; const y1 = m.logo.y + m.logo.h - 2;
  if (y1 - y0 < 1) return 0;
  const b = await pixel(P, { x: m.name.x, y: y0, width: m.name.w, height: y1 - y0 });
  const g = rgb(m.grund); let abw = 0;
  for (let i = 0; i < b.d.length; i += 4) if (Math.abs(b.d[i] - g[0]) + Math.abs(b.d[i + 1] - g[1]) + Math.abs(b.d[i + 2] - g[2]) > 40) abw += 1;
  return abw / (b.d.length / 4);
};
for (const theme of ['light', 'dark']) for (const breite of [1280, 390]) {
  const tag = tagVon(theme, breite);
  const { ctx, P } = await auf({ theme, breite });
  const logo = P.locator('.logo');
  if (breite === 390) await logo.tap(); else await logo.click();
  await warteBis(() => logo.evaluate((e) => e.getAttribute('aria-current') === 'page'));
  await P.mouse.move(breite - 20, 700);
  // Übersicht offen, die Fläche des Knopfs (aktiv) steht still
  await stabil(() => P.evaluate(() => getComputedStyle(document.querySelector('.logo')).backgroundColor), { ruhe: 300 });
  const m = await messen(P);
  const linie = await linieUnterName(P, m);
  pruefe(`B1 ${tag}: Übersicht ohne Strich unter dem Namen (::before ${m.vor.content}, Linie im Bild ${(linie * 100).toFixed(1)} %)`,
    m.vor.content === 'none' && linie < 0.02 && m.deko === 'none' && m.logoDeko === 'none', { vor: m.vor, linie });
  await ctx.close();
}
{
  // Klassisch bleibt, wie es ist: der Strich unter dem Namen in der Übersicht
  const { ctx, P } = await auf({ design: 'klassisch' });
  await P.locator('.logo').click();
  await warteBis(() => P.locator('.logo').evaluate((e) => e.getAttribute('aria-current') === 'page'));
  await P.mouse.move(1260, 700);
  await stabil(() => P.evaluate(() => getComputedStyle(document.querySelector('.logo')).backgroundColor), { ruhe: 300 });
  const m = await messen(P);
  pruefe('B2 Klassisch behält seinen Strich in der Übersicht', m.vor.content !== 'none' && m.vor.h === '2px' && (await linieUnterName(P, m)) > 0.05, m.vor);
  await ctx.close();
}
for (const theme of ['light', 'dark']) {
  const { ctx, P } = await auf({ theme });
  const logo = P.locator('.logo');
  await logo.hover();
  await stabil(() => P.evaluate(() => getComputedStyle(document.querySelector('.logo')).backgroundColor), { ruhe: 300 });
  const h = await messen(P);
  pruefe(`B3 ${theme === 'dark' ? 'dunkel' : 'hell'}: beim Zeigen keine Unterstreichung und kein Strich`, h.deko === 'none' && h.logoDeko === 'none' && h.vor.content === 'none'
    && (h.nach.content === 'none' || (/rgba\(0, 0, 0, 0\)/.test(h.nach.bg) && h.nach.rand === '0px')) && (await linieUnterName(P, h)) < 0.02, h);
  await P.mouse.move(1260, 700);
  await P.keyboard.press('Tab');
  await logo.focus();
  await warteBis(() => logo.evaluate((e) => e.matches(':focus-visible')));
  const f = await P.evaluate(() => {
    const l = document.querySelector('.logo'); const c = getComputedStyle(l);
    return { stil: c.outlineStyle, breite: parseFloat(c.outlineWidth), farbe: c.outlineColor, hinter: getComputedStyle(document.querySelector('.react-flow')).backgroundColor };
  });
  const fm = await messen(P);
  const kf = verhaeltnis(rgb(f.farbe), rgb(f.hinter));
  pruefe(`B4 ${theme === 'dark' ? 'dunkel' : 'hell'}: Tastaturfokus als Ring (${f.breite} px, ${kf.toFixed(2)}:1), keine Unterstreichung`,
    f.stil === 'solid' && f.breite >= 2 && kf >= 3 && fm.deko === 'none' && fm.logoDeko === 'none' && fm.vor.content === 'none', { f, kf });
  await ctx.close();
}

console.log('C  Lesbar, hoher Kontrast, erzwungene Farben');
{
  const k = await auf({ design: 'klassisch', lesbar: true }); const a = await auf({ lesbar: true });
  const mk = await messen(k.P); const ma = await messen(a.P);
  pruefe('C1 „Besser lesbar": Name in Atkinson wie in Klassisch', /Atkinson/.test(ma.schrift) && ma.schrift === mk.schrift && ma.groesse === mk.groesse && Math.abs(ma.logo.w - mk.logo.w) <= 2, { a: ma.schrift, k: mk.schrift });
  await k.ctx.close(); await a.ctx.close();
}
for (const theme of ['light', 'dark']) {
  const k = await auf({ design: 'klassisch', kontrast: true, theme }); const a = await auf({ kontrast: true, theme });
  const mk = await messen(k.P); const ma = await messen(a.P);
  pruefe(`C2 hoher Kontrast ${theme === 'dark' ? 'dunkel' : 'hell'}: Kontur in Textfarbe wie Klassisch, Name in Geist`, ma.kontur === `solid 1px ${ma.ink}` && mk.kontur === `solid 1px ${mk.ink}`
    && ma.schrift === mk.schrift && (await kontrastScan(a.P, '.logo')).length === 0, { a: ma.kontur, k: mk.kontur });
  await k.ctx.close(); await a.ctx.close();
}
{
  const { ctx, P } = await auf({ farbenErzwungen: true });
  const m = await messen(P);
  const z = await pixel(P, { x: m.zeichen.x, y: m.zeichen.y, width: m.zeichen.w, height: m.zeichen.h });
  let blau = 0; let gelb = 0;
  for (let i = 0; i < z.d.length; i += 4) {
    const [r, g, b] = [z.d[i], z.d[i + 1], z.d[i + 2]];
    if (b > 200 && b - r > 50 && b - g > 60) blau += 1;
    if (r > 230 && g > 180 && g < 235 && b < 150) gelb += 1;
  }
  const n = z.d.length / 4;
  pruefe('C3 erzwungene Farben: das Zeichen behält Blau und Gelb', m.farbAnpassung === 'none' && blau / n > 0.3 && gelb / n > 0.05, { blau: blau / n, gelb: gelb / n });
  await ctx.close();
}

console.log('D  Bedienung');
{
  const { ctx, P } = await auf();
  const logo = P.getByRole('button', { name: 'PixiNotes – zur Übersicht' });
  await logo.click();
  pruefe('D1 Klick führt zur Übersicht', !!(await warteBis(() => logo.evaluate((e) => e.getAttribute('aria-current') === 'page'))));
  await ctx.close();
}
{
  const { ctx, P } = await auf({ theme: 'dark' });
  await P.keyboard.press('Tab');
  await P.locator('.logo').focus();
  await P.keyboard.press('Enter');
  pruefe('D2 Enter führt zur Übersicht', !!(await warteBis(() => P.locator('.logo').evaluate((e) => e.getAttribute('aria-current') === 'page'))));
  await ctx.close();
}
pruefe('D3 keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
