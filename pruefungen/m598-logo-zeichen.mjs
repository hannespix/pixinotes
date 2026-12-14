/**
 * M598 — Das Logo zeigt das App-Zeichen, daneben den Namen.
 *
 * Gewünscht: so wie Android die App zeigt – links das App-Zeichen (Verlauf Blau → Violett, weißes P, gelber Zettel,
 * M583), rechts „PixiNotes" in einer ruhigen serifenlosen Schrift. Das Zeichen ist in allen Looks dasselbe Motiv,
 * nur die Wortmarke folgt dem Look: Klassisch die UI-Schrift (Geist, 600), pix·el die Pixelschrift (und ein Zeichen
 * mit harten, gestuften Kanten), Agency die eigene Wortmarke „pixi·notes".
 * M601: Agency zeigt seit M601 genau das Logo von Klassisch (Zeichen gleich gerundet, „PixiNotes" in Geist).
 *
 * Gemessen wird Verhalten: was gezeichnet ist (Pixel, Lage, berechnete Stile), nicht der Quelltext.
 *
 *   A  Je Look × hell/dunkel, breit (1280) und Handy (390, Finger): Zeichen sichtbar, 24 × 24, links vom Namen, auf
 *      ganzen Bildpunkten; Schriftfamilie je Look; nichts läuft über (Name nicht abgeschnitten, Aktionen im Bild,
 *      kein Seitwärtsrollen); Name ≥ 4,5:1 zum Grund (kontrastScan); Zeichen ≥ 3:1 zur Fläche des Knopfs.
 *   B  Dieselbe Quelle wie die PWA-Symbole (werkzeug/app-zeichen.mjs): P-Pfad und Farben gleich; im Bild Blau, Weiß
 *      und Gelb; auf DPR 1, 2 und 3 als Vektor (kein Bild) und mit sattem Weiß im P (scharf, nicht verwaschen).
 *   C  Form je Look: Klassisch Rundung wie das PWA-Symbol (22 %), pix·el eckig mit gestuften Ecken und eckigem P,
 *      Agency (M601) gerundet wie Klassisch; Größe und Rundung kommen aus Tokens.
 *   D  „Besser lesbar": Name in Atkinson (alle Looks); hoher Kontrast: 1-px-Kontur in Textfarbe (alle Looks);
 *      erzwungene Farben: das Zeichen behält seine Farben.
 *   E  Schmal: bei 360 passt jeder Look mit Namen, bei 320 steht nur das Zeichen (der Name im aria-label).
 *   F  Bedienung bleibt: Klick und Enter führen zur Übersicht (aria-current), der Strich steht unter dem Namen;
 *      im Fokus-Modus ist das Logo weg; englische Oberfläche: Name und Beschriftung stimmen; keine Seitenfehler.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m598` (braucht `npm run build`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis, stabil } from './warten.mjs';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';
import { P_PFAD, BLAU, VIOLETT, ZETTEL } from '../werkzeug/app-zeichen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5000 + 598 + Number(process.env.PN_PORT_VERSATZ || 0);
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

const LOOKS = ['klassisch', 'pixel', 'agency'];
const auf = async ({ design = 'klassisch', theme = 'light', breite = 1280, dpr = 1, lesbar = false, kontrast = false, sprache = 'de', farbenErzwungen = false } = {}) => {
  const touch = breite < 500;
  const ctx = await browser.newContext({ viewport: { width: breite, height: 760 }, deviceScaleFactor: dpr, isMobile: touch, hasTouch: touch,
    locale: 'de-DE', colorScheme: theme, serviceWorkers: 'block', forcedColors: farbenErzwungen ? 'active' : 'none' });
  await ctx.addInitScript((o) => {
    try { if (window !== window.top) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    if (o.sprache === 'en') localStorage.setItem('pixinotes-sprache', 'en');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ ui: { design: o.design, theme: o.theme }, navLinks: false, lesbareSchrift: o.lesbar, hoherKontrast: o.kontrast }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
      boards: [{ id: 'b0', name: 'Studio', edges: [], drawings: [], comments: [],
        nodes: [{ id: 'n1', type: 'note', position: { x: 200, y: 220 }, width: 260, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Notiz' }] } }] }],
      spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Einstieg', boardIds: ['b0'] }] }],
      activeId: 'b0', view: 'board', navLinks: false } }));
  }, { design, theme, lesbar, kontrast, sprache });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await P.locator('.logo .logo-zeichen svg').waitFor();
  await P.evaluate(() => document.fonts.ready);
  // das Attribut des Looks steht, die Schrift ist geladen
  await warteBis(() => P.evaluate((d) => (document.documentElement.dataset.design ?? 'klassisch') === d, design));
  // Farben erst messen, wenn der Übergang hell → dunkel durch ist (Fläche und Schrift des Logos stehen still)
  await stabil(() => P.evaluate(() => { const c = getComputedStyle(document.querySelector('.logo')); const n = document.querySelector('.logo-name'); return [c.backgroundColor, c.color, n && getComputedStyle(n).color]; }), { ruhe: 300 });
  return { ctx, P };
};

/** Lage, Stile und Farben rund ums Logo – einmal im Browser gemessen */
const messen = (P) => P.evaluate(() => {
  const logo = document.querySelector('.logo');
  const z = logo.querySelector('.logo-zeichen');
  const name = logo.querySelector('.logo-name');
  const akt = document.querySelector('.top-actions');
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const cs = (e) => (e ? getComputedStyle(e) : null);
  const schriftEl = logo.querySelector('.logo-name');
  return {
    logo: box(logo), zeichen: box(z), name: box(name), akt: box(akt),
    nameText: name ? name.textContent : '', nameSichtbar: !!(name && name.getClientRects().length && cs(name).display !== 'none'),
    schrift: schriftEl ? cs(schriftEl).fontFamily : '', gewicht: schriftEl ? cs(schriftEl).fontWeight : '',
    abgeschnitten: logo.scrollWidth > logo.clientWidth + 1,
    seiteBreit: document.documentElement.scrollWidth, fenster: innerWidth, dpr: devicePixelRatio,
    bild: !!logo.querySelector('img'), svg: !!z?.querySelector('svg'),
    rund: cs(z)?.borderTopLeftRadius, kontur: cs(z) ? `${cs(z).outlineStyle} ${cs(z).outlineWidth} ${cs(z).outlineColor}` : '',
    ring: cs(z)?.boxShadow ?? 'none', ink: cs(logo).color, grund: cs(logo).backgroundColor, ueberlauf: cs(z)?.overflow,
    clip: cs(z?.querySelector('svg'))?.clipPath, farbAnpassung: cs(z)?.forcedColorAdjust,
    pfad: z?.querySelector('path')?.getAttribute('d'), kappe: z?.querySelector('path')?.getAttribute('stroke-linecap'),
    stops: [...(z?.querySelectorAll('stop') ?? [])].map((s) => s.getAttribute('stop-color')),
    zettel: z?.querySelector('rect[fill^="#"]')?.getAttribute('fill'), zettelRund: z?.querySelector('rect[fill^="#"]')?.getAttribute('rx'),
    token: { gr: getComputedStyle(document.documentElement).getPropertyValue('--logo-zeichen').trim(), rsm: getComputedStyle(document.documentElement).getPropertyValue('--r-sm').trim() },
    label: logo.getAttribute('aria-label'),
  };
});

/** Farbklassen im gezeichneten Zeichen (Bildschirmfoto des Elements) */
const farben = async (P) => {
  const png = (await P.locator('.logo .logo-zeichen').screenshot()).toString('base64');
  return P.evaluate(async (src) => {
    const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
    let blau = 0; let weiss = 0; let gelb = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const [r, gg, b] = [d[i], d[i + 1], d[i + 2]];
      if (b > 200 && b - r > 50 && b - gg > 60) blau += 1;
      if (r > 245 && gg > 245 && b > 245) weiss += 1;
      if (r > 230 && gg > 180 && gg < 235 && b < 150) gelb += 1;
    }
    return { blau: blau / n, weiss: weiss / n, gelb: gelb / n, w: c.width };
  }, png);
};

const rgb = (s) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const verhaeltnis = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// M601: Agency setzt den Namen wie Klassisch in Geist (nicht mehr Readex)
const SCHRIFT = { klassisch: /^"?PN Geist/, pixel: /^"?PN Jersey/, agency: /^"?PN Geist/ };

console.log('A  Je Look, hell und dunkel, breit und Handy');
for (const design of LOOKS) for (const theme of ['light', 'dark']) for (const breite of [1280, 390]) {
  const { ctx, P } = await auf({ design, theme, breite });
  const m = await messen(P);
  const tag = `${design} ${theme === 'dark' ? 'dunkel' : 'hell'} ${breite}`;
  const ganz = (v) => Math.abs(v * m.dpr - Math.round(v * m.dpr)) < 0.01;
  pruefe(`A1 ${tag}: Zeichen sichtbar, 24 × 24, links vom Namen, auf ganzen Bildpunkten`,
    m.zeichen && m.zeichen.w === 24 && m.zeichen.h === 24 && m.name && m.zeichen.r <= m.name.l && ganz(m.zeichen.l) && ganz(m.zeichen.t)
    && m.zeichen.l >= m.logo.l && m.zeichen.t >= m.logo.t && m.zeichen.b <= m.logo.b, m);
  pruefe(`A2 ${tag}: Schrift des Looks (${m.schrift.split(',')[0]} ${m.gewicht})`, SCHRIFT[design].test(m.schrift) && !/Newsreader/.test(m.schrift)
    && (design === 'pixel' || Number(m.gewicht) === 600), m.schrift);
  pruefe(`A3 ${tag}: nichts läuft über`, m.nameSichtbar && !m.abgeschnitten && m.name.r <= m.logo.r && m.akt.r <= breite - 4 && m.seiteBreit <= m.fenster
    && /PixiNotes|pixinotes/.test(m.nameText.replace(/\s/g, '')), m);
  const zuWenig = await kontrastScan(P, '.logo');
  pruefe(`A4 ${tag}: Name ≥ 4,5:1 zum Grund`, zuWenig.length === 0, zuWenig);
  // das Zeichen selbst oder – wo der Verlauf zu dunkel ist – sein feiner Ring (Token --logo-zeichen-ring)
  const ringFarbe = /rgba?\([^)]*\)/.exec(m.ring)?.[0];
  const ringDa = ringFarbe && !/rgba\([^)]*,\s*0\)/.test(ringFarbe);
  const kz = Math.max(Math.min(verhaeltnis(hex(BLAU), rgb(m.grund)), verhaeltnis(hex(VIOLETT), rgb(m.grund))), ringDa ? verhaeltnis(rgb(ringFarbe), rgb(m.grund)) : 0);
  pruefe(`A5 ${tag}: Zeichen hebt sich von der Fläche ab (${kz.toFixed(2)}:1 ≥ 3:1${ringDa ? ', mit Ring' : ''})`, kz >= 3, m);
  await ctx.close();
}

console.log('B  Dieselbe Quelle, scharf auf jeder Pixeldichte');
{
  const { ctx, P } = await auf();
  const m = await messen(P);
  pruefe('B1 P-Pfad und Farben wie in werkzeug/app-zeichen.mjs', m.pfad === P_PFAD && m.stops.join() === [BLAU, VIOLETT].join() && m.zettel === ZETTEL, m);
  await ctx.close();
}
for (const dpr of [1, 2, 3]) {
  const { ctx, P } = await auf({ dpr });
  const m = await messen(P);
  const f = await farben(P);
  pruefe(`B2 DPR ${dpr}: Vektor statt Bild, ${f.w} px gezeichnet, Blau, sattes Weiß und Gelb (${Math.round(f.blau * 100)} / ${Math.round(f.weiss * 100)} / ${Math.round(f.gelb * 100)} %)`,
    m.svg && !m.bild && f.w === 24 * dpr && f.blau > 0.3 && f.weiss > 0.08 && f.gelb > 0.05, f);
  await ctx.close();
}

console.log('C  Form je Look');
{
  const k = await auf({ design: 'klassisch' }); const mk = await messen(k.P);
  pruefe('C1 Klassisch: Rundung wie das PWA-Symbol (22 % von 24 px), Größe aus dem Token', Math.abs(parseFloat(mk.rund) - 24 * 0.22) < 0.05 && mk.token.gr === '24px' && mk.ueberlauf === 'hidden', mk);
  await k.ctx.close();
  const p = await auf({ design: 'pixel', dpr: 2 }); const mp = await messen(p.P); const fp = await farben(p.P);
  pruefe('C2 pix·el: harte Kante, gestufte Ecken, eckiges P, gerader Zettel ohne Rundung – Farben gleich',
    parseFloat(mp.rund) === 0 && /polygon/.test(mp.clip) && mp.kappe === 'square' && mp.pfad !== P_PFAD && !mp.zettelRund && mp.stops.join() === [BLAU, VIOLETT].join() && mp.zettel === ZETTEL && fp.blau > 0.3 && fp.gelb > 0.05, mp);
  // die Ecke ist ausgespart (Grund scheint durch), ein Rahmen-Pixel daneben schon Blau
  const ecke = await p.P.evaluate(async () => {
    const z = document.querySelector('.logo .logo-zeichen').getBoundingClientRect();
    return { x: z.left, y: z.top };
  });
  const png = await p.P.screenshot({ clip: { x: ecke.x, y: ecke.y, width: 24, height: 24 } });
  const px = await p.P.evaluate(async (src) => {
    const img = new Image(); img.src = `data:image/png;base64,${src}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const an = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3);
    return { ecke: an(1, 1), innen: an(6, 6) };
  }, png.toString('base64'));
  const blau = ([r, g, b]) => b > 200 && b - r > 50;
  pruefe('C3 pix·el: die Ecke ist um ein Rahmen-Pixel gestuft', !blau(px.ecke) && blau(px.innen), px);
  await p.ctx.close();
  const a = await auf({ design: 'agency' }); const ma = await messen(a.P);
  // M601: Agency hat das Logo von Klassisch – gleiche Rundung, „PixiNotes" statt der Wortmarke pixi·notes
  pruefe('C4 Agency: gerundet wie Klassisch (22 %), Name „PixiNotes", keine Agency-Wortmarke', Math.abs(parseFloat(ma.rund) - 24 * 0.22) < 0.05
    && (await a.P.locator('.logo .agency-wortmarke').count()) === 0 && ma.nameText === 'PixiNotes', ma);
  await a.ctx.close();
}

console.log('D  Lesbar, hoher Kontrast, erzwungene Farben');
for (const design of LOOKS) {
  const l = await auf({ design, lesbar: true }); const ml = await messen(l.P);
  pruefe(`D1 ${design} „Besser lesbar": Name in Atkinson, Zeichen bleibt`, /Atkinson/.test(ml.schrift) && ml.zeichen?.w === 24, ml.schrift);
  await l.ctx.close();
  const k = await auf({ design, kontrast: true }); const mk = await messen(k.P);
  pruefe(`D2 ${design} hoher Kontrast: 1-px-Kontur in Textfarbe um das Zeichen`, mk.kontur === `solid 1px ${mk.ink}`, mk.kontur + ' / ' + mk.ink);
  await k.ctx.close();
}
{
  const { ctx, P } = await auf({ farbenErzwungen: true });
  const m = await messen(P); const f = await farben(P);
  pruefe('D3 erzwungene Farben: das Zeichen behält Blau, Weiß und Gelb', m.farbAnpassung === 'none' && f.blau > 0.3 && f.gelb > 0.05, { f, a: m.farbAnpassung });
  await ctx.close();
}

console.log('E  Schmal');
for (const design of LOOKS) {
  const s = await auf({ design, breite: 360 }); const ms = await messen(s.P);
  pruefe(`E1 ${design} 360: Zeichen und Name passen neben die Aktionen`, ms.nameSichtbar && ms.akt.r <= 356 && !ms.abgeschnitten && ms.seiteBreit <= 360, ms);
  await s.ctx.close();
  const t = await auf({ design, breite: 320 }); const mt = await messen(t.P);
  pruefe(`E2 ${design} 320: nur das Zeichen, der Name steht im aria-label`, !mt.nameSichtbar && mt.zeichen?.w === 24 && mt.akt.r <= 316 && mt.label === 'PixiNotes – zur Übersicht' && mt.logo.h >= 40, mt);
  await t.ctx.close();
}

console.log('F  Bedienung bleibt');
{
  const { ctx, P } = await auf();
  const logo = P.getByRole('button', { name: 'PixiNotes – zur Übersicht' });
  await logo.click();
  await warteBis(() => logo.evaluate((e) => e.getAttribute('aria-current') === 'page'));
  const strich = await P.evaluate(() => {
    const l = document.querySelector('.logo'); const c = getComputedStyle(l, '::before'); const z = l.querySelector('.logo-zeichen').getBoundingClientRect();
    return { da: c.content !== 'none', hoch: c.height, links: l.getBoundingClientRect().left + parseFloat(c.left), zeichenRechts: z.right };
  });
  pruefe('F1 Klick führt zur Übersicht; der Strich steht unter dem Namen, nicht unter dem Zeichen', strich.da && strich.hoch === '2px' && strich.links >= strich.zeichenRechts, strich);
  await ctx.close();
}
{
  const { ctx, P } = await auf({ design: 'agency' });
  await P.locator('.logo').focus();
  await P.keyboard.press('Enter');
  pruefe('F2 Agency: Enter führt zur Übersicht', !!(await warteBis(() => P.locator('.logo').evaluate((e) => e.getAttribute('aria-current') === 'page'))));
  await ctx.close();
}
{
  const { ctx, P } = await auf();
  await P.locator('.react-flow__node[data-id="n1"]').waitFor();
  // Fokus-Modus: die App setzt die Klasse am Rahmen, wenn eine Karte im Fokus steht (App.tsx) – hier direkt gesetzt
  await P.evaluate(() => document.querySelector('.app').classList.add('focus-mode'));
  pruefe('F3 Fokus-Modus: das Logo samt Zeichen ist ausgeblendet', await P.locator('.logo-wrap').evaluate((e) => getComputedStyle(e).display === 'none'));
  await ctx.close();
}
{
  const { ctx, P } = await auf({ sprache: 'en', design: 'pixel' });
  const m = await messen(P);
  pruefe('F4 englische Oberfläche: Name bleibt „PixiNotes", Beschriftung übersetzt, Zeichen da', m.nameText === 'PixiNotes' && m.label === 'PixiNotes – go to overview' && m.zeichen?.w === 24, m.label);
  await ctx.close();
}
pruefe('F5 keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
