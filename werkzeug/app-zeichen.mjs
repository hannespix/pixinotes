// M583: App-Zeichen wieder blau und freundlich – Verlauf Blau→Violett, weißes P, schräg liegender gelber Zettel.
// Der Verlauf ist eine bewusste Ausnahme nur für das App-Zeichen; die Oberfläche bleibt flach (M397). Kein Schatten.
//
//   node werkzeug/app-zeichen.mjs public/icons                     – PWA-Symbole + Favicon in index.html/mitmachen.html
//   node werkzeug/app-zeichen.mjs erweiterung/icons erweiterung    – die Größen der Browser-Erweiterung (M458)
import { chromium } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path';

export const BLAU = '#4f7cff';
export const VIOLETT = '#7c5cff';
export const ZETTEL = '#ffd56b';
/** Das P (Strichmitte). M598: auch die Kopfleiste zeichnet es (src/components/AppZeichen.tsx), Prüfreihe m598 vergleicht. */
export const P_PFAD = 'M33 77V25h19a16.5 16.5 0 0 1 0 33H33';

/**
 * Das Zeichen als SVG (viewBox 0 0 100 100).
 * rund  – Eckenradius des Grunds (0 = eckig, z. B. für apple-touch und maskable)
 * rand  – Anteil, um den P und Zettel schrumpfen (maskable: Inhalt in die sichere Zone)
 * id    – Kennung des Verlaufs; mehrere Zeichen auf einer Seite brauchen verschiedene
 * klein – für 16/32 px: dickerer Strich, Zettel gerade, damit beides im Raster scharf bleibt
 */
export const zeichen = ({ rund = 22, rand = 0, id = 'pnz', klein = false } = {}) => {
  const strich = klein ? 13 : 10.5;
  const zettel = klein
    ? `<rect x="59" y="59" width="31" height="31" rx="5" fill="${ZETTEL}"/>`
    : `<rect x="60" y="59" width="29" height="29" rx="5" fill="${ZETTEL}" transform="rotate(-8 74.5 73.5)"/>`;
  const inhalt = `<path d="${P_PFAD}" fill="none" stroke="#fff" stroke-width="${strich}" stroke-linejoin="round" stroke-linecap="round"/>${zettel}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">`
    + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${BLAU}"/><stop offset="1" stop-color="${VIOLETT}"/></linearGradient></defs>`
    + `<rect width="100" height="100" rx="${rund}" fill="url(#${id})"/>`
    + (rand ? `<g transform="translate(50 50) scale(${1 - rand}) translate(-50 -50)">${inhalt}</g>` : inhalt)
    + `</svg>`;
};

/** Favicon als data-URL (Text, wie bisher in index.html). */
export const faviconUrl = () => 'data:image/svg+xml,' + zeichen({ id: 'pnz' })
  .replace(/%/g, '%25').replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23');

const istHaupt = import.meta.url === `file://${path.resolve(process.argv[1] ?? '')}`;
if (istHaupt) {
  const ZIEL = process.argv[2];
  if (!ZIEL) { console.error('Aufruf: node werkzeug/app-zeichen.mjs <zielordner> [erweiterung]'); process.exit(1); }
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const mal = async (name, px, o) => {
    const p = await b.newPage({ viewport: { width: px, height: px }, deviceScaleFactor: 1 });
    await p.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${px}px;height:${px}px}</style>${zeichen({ ...o, id: `pnz-${px}` })}`);
    await p.screenshot({ path: `${ZIEL}/${name}`, omitBackground: true }); await p.close();
  };
  if (process.argv[3] === 'erweiterung') {
    for (const px of [16, 32, 48, 128]) await mal(`icon-${px}.png`, px, { rund: 22, klein: px <= 32 });
    await b.close();
    process.exit(0);
  }
  await mal('icon-180.png', 180, { rund: 0 });
  await mal('icon-192.png', 192, { rund: 22 });
  await mal('icon-512.png', 512, { rund: 22 });
  // maskable: Verlauf füllt die ganze Fläche, P und Zettel liegen im Kreis der sicheren Zone (Radius 40 %)
  await mal('icon-maskable-512.png', 512, { rund: 0, rand: 0.3 });
  await b.close();
  // Favicon in den Seiten nachziehen (eine Quelle für alle)
  for (const datei of ['index.html', 'mitmachen.html']) {
    if (!fs.existsSync(datei)) continue;
    const alt = fs.readFileSync(datei, 'utf8');
    const neu = alt.replace(/(<link rel="icon" href=")data:image\/svg\+xml,[^"]*(")/, `$1${faviconUrl()}$2`);
    if (neu !== alt) { fs.writeFileSync(datei, neu); console.log(`Favicon in ${datei} erneuert`); }
  }
}
