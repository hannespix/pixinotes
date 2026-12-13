/**
 * M583 — Das App-Zeichen ist wieder blau und freundlich.
 *
 * Seit M397 war das Zeichen dunkel (#1b1e24, weißes P, kleines gelbes Quadrat). Jetzt wieder: Verlauf Blau → Violett
 * (#4f7cff → #7c5cff), weißes P, schräg liegender gelber Zettel (#ffd56b). Der Verlauf ist eine Ausnahme nur hier.
 *
 * Gemessen wird, was gezeichnet ist (Pixel der PNGs und des Favicons im Browser), nicht der Quelltext allein.
 *
 *   A  PWA-Symbole aus dist/icons: Grund blau (nicht dunkel), Verlauf (oben links blauer, unten rechts violetter),
 *      weißes P und gelber Zettel vorhanden; 192/512 mit runden Ecken, 180 und maskable randvoll,
 *      maskable: P und Zettel liegen in der sicheren Zone (Kreis mit 40 % Radius).
 *   B  Favicon im gebauten dist/index.html (und mitmachen.html): Verlauf, Blau, Zettel-Gelb, kein dunkler Grund;
 *      im Browser in 16 und 32 px gemalt: blau, mit Weiß und Gelb.
 *   C  Manifest: theme_color #4f7cff, alle Symbole vorhanden.
 *   D  Symbole der Browser-Erweiterung (16/32/48/128): blau, P und Zettel erkennbar.
 *   E  Die App startet mit dem Favicon ohne Seitenfehler.
 */
// Läuft aus dem Repository: `node pruefungen/m583-app-zeichen.mjs` (braucht `npm run build`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5583 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const app = http.createServer((q, r) => {
  const pfad = decodeURIComponent(q.url.split('?')[0]);
  // /erweiterung/… kommt aus dem Repository (die Erweiterung liegt nicht in dist/)
  let f = pfad.startsWith('/erweiterung/') ? path.join(__repo, pfad.slice(1)) : path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': TYP[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const BASIS = `http://localhost:${PORT}`;

const ctx = await browser.newContext();
const P = await ctx.newPage();
await P.goto(`${BASIS}/manifest.webmanifest`);

/** Liest ein Bild im Browser und zählt Farbklassen; Punkte in Anteilen der Kantenlänge. */
const vermessen = (src, px = 0) => P.evaluate(async ({ src, px }) => {
  const img = new Image(); img.src = src; await img.decode();
  const w = px || img.naturalWidth; const h = px || img.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const an = (fx, fy) => { const x = Math.min(w - 1, Math.round(fx * (w - 1))); const y = Math.min(h - 1, Math.round(fy * (h - 1))); const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
  let blau = 0; let dunkel = 0; let weiss = 0; let gelb = 0; let deckend = 0;
  const gelbOrt = []; const weissOrt = [];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = (y * w + x) * 4; const [r, gg, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
    if (a < 200) continue;
    deckend += 1;
    if (b > 200 && b - r > 50 && b - gg > 60) blau += 1;
    if (r + gg + b < 200) dunkel += 1;
    if (r > 235 && gg > 235 && b > 235) { weiss += 1; weissOrt.push([x / w, y / h]); }
    if (r > 230 && gg > 180 && gg < 235 && b < 150) { gelb += 1; gelbOrt.push([x / w, y / h]); }
  }
  const weitest = (o) => o.reduce((m, [x, y]) => Math.max(m, Math.hypot(x - 0.5, y - 0.5)), 0);
  return { w, h, deckend, blau: blau / deckend, dunkel: dunkel / deckend, weiss: weiss / deckend, gelb: gelb / deckend,
    obenLinks: an(0.08, 0.5), untenRechts: an(0.92, 0.5), eckeOL: an(0, 0), eckeUR: an(1, 1), oben: an(0.5, 0.06),
    gelbMitte: gelbOrt.length ? [gelbOrt.reduce((s, p) => s + p[0], 0) / gelbOrt.length, gelbOrt.reduce((s, p) => s + p[1], 0) / gelbOrt.length] : null,
    weitInhalt: Math.max(weitest(gelbOrt), weitest(weissOrt)) };
}, { src, px });
const blauerGrund = ([r, g, b]) => b > 200 && b - r > 50 && r + g + b > 300;

console.log('A  PWA-Symbole');
for (const [name, rund] of [['icon-192.png', true], ['icon-512.png', true], ['icon-180.png', false], ['icon-maskable-512.png', false]]) {
  const m = await vermessen(`${BASIS}/icons/${name}`);
  pruefe(`${name}: Grund blau, nicht dunkel (blau ${Math.round(m.blau * 100)} %, dunkel ${Math.round(m.dunkel * 100)} %)`, m.blau > 0.5 && m.dunkel < 0.01 && blauerGrund(m.oben), m.oben);
  // Verlauf: links mehr Blau-Anteil im Verhältnis zu Rot, rechts violetter (mehr Rot)
  pruefe(`${name}: Verlauf von Blau nach Violett`, m.untenRechts[0] - m.obenLinks[0] > 15 && m.obenLinks[1] > m.untenRechts[1], { links: m.obenLinks, rechts: m.untenRechts });
  pruefe(`${name}: weißes P und gelber Zettel (#ffd56b) sichtbar`, m.weiss > 0.06 && m.gelb > 0.03, { weiss: m.weiss, gelb: m.gelb });
  pruefe(`${name}: der Zettel liegt unten rechts`, m.gelbMitte && m.gelbMitte[0] > 0.6 && m.gelbMitte[1] > 0.6, m.gelbMitte);
  if (rund) pruefe(`${name}: Ecken abgerundet (Ecke durchsichtig)`, m.eckeOL[3] < 20 && m.eckeUR[3] < 20, m.eckeOL);
  else pruefe(`${name}: randvoll (Ecke deckend blau/violett)`, m.eckeOL[3] === 255 && m.eckeUR[3] === 255 && m.eckeOL[2] > 200, { ol: m.eckeOL, ur: m.eckeUR });
  if (name.includes('maskable')) pruefe(`${name}: P und Zettel in der sicheren Zone (≤ 40 %, gemessen ${Math.round(m.weitInhalt * 100)} %)`, m.weitInhalt <= 0.4, m.weitInhalt);
}

console.log('B  Favicon');
for (const seite of ['index.html', 'mitmachen.html']) {
  const html = readFileSync(path.join(DIST, seite), 'utf8');
  const href = (html.match(/<link rel="icon" href="([^"]+)"/) ?? [])[1] ?? '';
  const svg = decodeURIComponent(href.replace(/^data:image\/svg\+xml,/, ''));
  pruefe(`${seite}: Favicon trägt Verlauf, Blau, Violett und Zettel-Gelb`, /<linearGradient/.test(svg) && /#4f7cff/i.test(svg) && /#7c5cff/i.test(svg) && /#ffd56b/i.test(svg) && /url\(#/.test(svg), svg.slice(0, 160));
  pruefe(`${seite}: kein dunkler Grund mehr`, !/1b1e24/i.test(href), '');
}
{
  const html = readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const href = html.match(/<link rel="icon" href="([^"]+)"/)[1];
  for (const px of [16, 32]) {
    const m = await vermessen(href, px);
    pruefe(`Favicon in ${px} px gemalt: blau mit Weiß und Gelb`, m.blau > 0.35 && m.dunkel < 0.02 && m.weiss > 0.03 && m.gelb > 0.02, { blau: m.blau, weiss: m.weiss, gelb: m.gelb });
  }
}

console.log('C  Manifest');
{
  const man = JSON.parse(readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8'));
  pruefe('theme_color ist #4f7cff', man.theme_color === '#4f7cff', man.theme_color);
  pruefe('alle Symbole des Manifests liegen in dist/', man.icons.length >= 3 && man.icons.every((i) => existsSync(path.join(DIST, i.src))), man.icons.map((i) => i.src));
  pruefe('ein maskable-Symbol ist eingetragen', man.icons.some((i) => i.purpose === 'maskable'));
}

console.log('D  Browser-Erweiterung');
for (const px of [16, 32, 48, 128]) {
  const m = await vermessen(`${BASIS}/erweiterung/icons/icon-${px}.png`);
  pruefe(`icon-${px}.png: blau, P und Zettel erkennbar`, m.w === px && m.blau > 0.35 && m.dunkel < 0.02 && m.weiss > 0.03 && m.gelb > 0.03, { blau: m.blau, weiss: m.weiss, gelb: m.gelb });
}

console.log('E  App mit Favicon');
{
  const fehler = [];
  const S = await ctx.newPage();
  S.on('pageerror', (e) => fehler.push(String(e)));
  await S.goto(`${BASIS}/`);
  await S.waitForSelector('.react-flow, [data-taste="leer-beispiele"], .uebersicht', { timeout: 20000 }).catch(() => {});
  const href = await S.evaluate(() => document.querySelector('link[rel="icon"]')?.getAttribute('href') ?? '');
  pruefe('die laufende App trägt das blaue Favicon', decodeURIComponent(href).includes('#4f7cff'));
  const apple = await S.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href') ?? '');
  pruefe('apple-touch-icon zeigt auf das blaue 180er-Symbol', /icon-180\.png$/.test(apple), apple);
  pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
}

await browser.close();
app.close();
console.log(`\nm583-app-zeichen: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
