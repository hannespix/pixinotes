/**
 * M596 — Die Tropfen der Ideen-Bubbles mit WebGL (lib/bubblesGl.ts), auf jeder Engine gleich.
 *
 * Gemessen wird Verhalten: Bildschirmfotos (in der Seite dekodiert und verglichen), Zustand der Seite (Klassen,
 * berechnete Stile, Größe der Leinwand), gezählte WebGL-Zeichenbefehle und rAF-Takte.
 *
 *   A  Bildgleichheit: dieselbe Lage einmal mit WebGL, einmal mit dem SVG-Filter (Umschalter) — Gruppen mit Kuppe, freie
 *      Tropfen, hell und dunkel, Zoom 0,5 / 1 / 2, devicePixelRatio 1 und 3; dazu der Hals beim Annähern und der Stand
 *      nach dem Riss. Abweichung im Mittel und Anteil stark abweichender Bildpunkte.
 *   B  Unabhängig vom Filter: Im WebGL-Weg ist der Filter aus (Formen-Schicht unsichtbar, filter: none); ohne das
 *      Filter-Element zeichnet ein neuer Anlauf dasselbe Bild.
 *   C  Scharf: Die Leinwand hat in jeder Zoomstufe so viele Bildpunkte, wie sie auf dem Schirm einnimmt (× DPR).
 *   D  Leerlauf: In Ruhe kein Zeichenbefehl und kein rAF-Takt; beim Ziehen wird gezeichnet, danach wieder Ruhe.
 *   E  Rückfall: ohne WebGL der Filter (Tropfen sichtbar); Kontext verloren → Filter, wieder da → WebGL; Schalter
 *      `pixinotes-bub-render` = filter.
 *   F  Viele Karten: höchstens acht zeichnen mit WebGL, die übrigen mit dem Filter.
 *   G  Export (data-alles-zeigen) und Druck: der Filter zeichnet, die Leinwand ist aus.
 *   H  Bewegung reduzieren: WebGL zeichnet, in Ruhe nichts.
 *   L  Leistung: 50 Ideen, eine Idee 3 s ziehen bei 4-facher CPU-Drosselung — Rechenzeit je Bild (rAF) mit WebGL nicht
 *      schlechter als mit dem Filter.
 *   M  Meilenstein-Datei, keine Seitenfehler.
 * `M596_BILDER=<ordner>` legt Vorher/Nachher-Bilder und ein Video des Verschmelzens ab.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m596`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis, bild, stabil } from './warten.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5596 + Number(process.env.PN_PORT_VERSATZ || 0);
const BILDER = process.env.M596_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const nur = (process.argv[2] ?? '').toUpperCase();
const will = (t) => !nur || nur.includes(t);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 700) : JSON.stringify(info).slice(0, 700)}`); }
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

const T0 = Date.now() - 60_000;
const idee = (text, g = null) => ({ text, von: 'g:a', name: 'Anna', t: T0, ...(g ? { g } : {}) });
const karte = (ideen, gruppen = {}, extra = {}) => ({
  id: 'b1', type: 'bubbles', position: { x: 0, y: 0 }, width: 900, height: 620,
  data: { title: 'Ideen', frage: 'Was brauchen wir?', ideen: Object.fromEntries(Object.entries(ideen).map(([k, [t, g]]) => [k, idee(t, g)])),
    stimmen: {}, gruppen, abstimmung: { phase: 'aus', punkte: 3, t: 0 } },
  ...extra,
});
const TEXTE = {
  i1: ['Messestand', 'g1'], i2: ['Empfangstresen', 'g1'], i3: ['Markenfarben', 'g1'], i4: ['Lounge', 'g1'],
  i5: ['Schaufenster', 'g2'], i6: ['Lichtplanung', 'g2'], i7: ['Eiche geölt'], i8: ['Filz'], i9: ['Podcast'], i12: ['E-Mail-Kampagne vorab'],
};
const GRUPPEN = { g1: { name: 'Messe', farbe: 0, t: T0 }, g2: { name: 'Showroom', farbe: 3, t: T0 } };

/** Seite öffnen: `modus` gl|filter, `ohneGl`: WebGL verweigern, `dpr`, `dunkel`, `reduziert` */
async function auf(knoten, { dunkel = false, reduziert = false, dpr = 1, modus = 'gl', ohneGl = false, viewport = { width: 1400, height: 900 }, video = '' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dpr, locale: 'de-DE', colorScheme: dunkel ? 'dark' : 'light', reducedMotion: reduziert ? 'reduce' : 'no-preference', ...(video ? { recordVideo: { dir: video, size: viewport } } : {}) });
  await ctx.addInitScript(([nodes, d, m, ohne]) => {
    localStorage.setItem('pixinotes-bub-render', m);
    if (!localStorage.getItem('pixinotes-board')) {
      localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
      localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ theme: d ? 'dark' : 'light' }));
      localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
        boards: [{ id: 'x', name: 'Workshop', edges: [], drawings: [], comments: [], nodes }],
        spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['x'] }] }], activeId: 'x', view: 'board',
        cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false } }));
    }
    if (ohne) {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(String(t)) ? null : orig.call(this, t, ...a); };
    }
    // Zähler: rAF-Takte, Änderungen an Blasen/Formen, WebGL-Zeichenbefehle
    const s = { raf: 0, rafMs: 0, mut: 0, gl: 0 };
    window.__m596 = s;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => { s.raf += 1; return orig((t) => { const a = performance.now(); try { f(t); } finally { s.rafMs += performance.now() - a; } }); };
    for (const K of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!K) continue;
      const da = K.prototype.drawArrays;
      K.prototype.drawArrays = function (...a) { s.gl += 1; return da.apply(this, a); };
    }
    new MutationObserver((ms) => { for (const x of ms) { const c = x.target.classList; if (c && (c.contains('bub-blase') || c.contains('bub-form') || c.contains('bub-hals'))) s.mut += 1; } })
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
  }, [Array.isArray(knoten) ? knoten : [knoten], dunkel, modus, ohneGl]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.bub-blase', { timeout: 30000 });
  return { ctx, P };
}
/** bis die Bühne ruht: keine Änderung an Blasen/Formen und kein WebGL-Bild über `ruhe` ms */
const ruhe = (P, r = 700) => stabil(() => P.evaluate(() => [window.__m596.mut, window.__m596.gl]), { ruhe: r, ms: 15000 });
const glAn = (P) => P.evaluate(() => [...document.querySelectorAll('.bub')].map((b) => b.classList.contains('gl')));
/** zwischen WebGL und Filter umschalten (wie der Schalter in localStorage) und warten, bis es greift */
async function modus(P, m) {
  await P.evaluate((m) => { localStorage.setItem('pixinotes-bub-render', m); window.dispatchEvent(new Event('pixinotes:bub-render')); }, m);
  await warteBis(async () => (await glAn(P))[0] === (m === 'gl'));
  await bild(P, 4);
}
/** Zoom der Fläche (Strg + Rad über der Bühne), bis er nahe `z` liegt; zurück: der Zoom */
async function zoom(P, z) {
  const ist = () => P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);
  const b = await P.evaluate(() => { const r = document.querySelector('.bub-buehne').getBoundingClientRect(); return { x: r.left + r.width * 0.25, y: r.top + r.height * 0.4 }; });
  await P.mouse.move(b.x, b.y);
  // M616: Der erste Dreh misst, wie viel ein Rad-Schritt zoomt, der nächste geht in einem Zug ans Ziel. Mit festen kleinen
  // Schritten malte die Leinwand bei DPR 3 bis zu zwanzig Mal – auf dem GitHub-Rechner (kein Grafikchip) lief die Reihe
  // damit ins Zeitlimit von 600 s.
  let jeRad = 0; let rad = 0; let zuvor = 0;
  for (let i = 0; i < 60; i++) {
    const a = await ist();
    if (rad && Math.abs(Math.log(a / zuvor)) > 0.005) jeRad = Math.abs(Math.log(a / zuvor)) / Math.abs(rad);
    const fehlt = Math.log(a / z);
    if (Math.abs(fehlt) < 0.03) break;
    rad = Math.sign(fehlt) * (jeRad ? Math.min(400, Math.max(4, Math.abs(fehlt) / jeRad)) : 40); zuvor = a;
    await P.keyboard.down('Control'); await P.mouse.wheel(0, rad); await P.keyboard.up('Control');
    await stabil(ist, { ruhe: 60, ms: 1500 });
  }
  // der Zoom ruht erst, wenn das Board ihn meldet (90 ms nach dem letzten Schritt) — und die Leinwand neu gemalt hat
  await stabil(() => P.evaluate(() => [window.__m596.gl, document.querySelector('.bub-gl')?.width]), { ruhe: 500 });
  return ist();
}
/** Bildschirmfoto der sichtbaren Bühne */
async function foto(P, name = '') {
  const r = await P.evaluate(() => { const b = document.querySelector('.bub-buehne').getBoundingClientRect(); const x = Math.max(0, b.left); const y = Math.max(0, b.top); return { x, y, width: Math.min(b.right, innerWidth) - x, height: Math.min(b.bottom, innerHeight) - y }; });
  const buf = await P.screenshot({ clip: r });
  if (name && BILDER) writeFileSync(path.join(BILDER, name), buf);
  return buf;
}
/** zwei Bilder vergleichen: mittlere Abweichung (0…255, größter Kanal), Anteil der Bildpunkte über 24 */
function vergleich(P, a, b) {
  return P.evaluate(async ([a, b]) => {
    const lade = async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()); const c = new OffscreenCanvas(i.width, i.height); const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const A = await lade(a); const B = await lade(b);
    const w = Math.min(A.width, B.width); const h = Math.min(A.height, B.height);
    let summe = 0; let stark = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * A.width + x) * 4; const j = (y * B.width + x) * 4;
      const d = Math.max(Math.abs(A.data[i] - B.data[j]), Math.abs(A.data[i + 1] - B.data[j + 1]), Math.abs(A.data[i + 2] - B.data[j + 2]));
      summe += d; if (d > 24) stark += 1;
    }
    return { mittel: +(summe / (w * h)).toFixed(3), stark: +((stark / (w * h)) * 100).toFixed(3), w, h };
  }, [a.toString('base64'), b.toString('base64')]);
}
/** dieselbe Lage mit WebGL und mit dem Filter aufnehmen und vergleichen */
async function gleich(P, name) {
  const g = await foto(P, `m596-${name}-gl.png`);
  await modus(P, 'filter');
  const f = await foto(P, `m596-${name}-filter.png`);
  await modus(P, 'gl');
  return vergleich(P, g, f);
}
/** Mitte und Radius einer Blase auf dem Bildschirm */
const blase = (P, text) => P.evaluate((t) => {
  const e = [...document.querySelectorAll('.bub-blase')].find((x) => x.querySelector('.bub-text')?.textContent === t);
  if (!e) return null;
  const r = e.getBoundingClientRect(); const bu = document.querySelector('.bub-buehne');
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, s: bu.getBoundingClientRect().width / bu.offsetWidth, farbe: e.dataset.farbe ?? null };
}, text);
async function zug(P, von, zu, n = 30) {
  for (let i = 1; i <= n; i++) { await P.mouse.move(von.x + (zu.x - von.x) * i / n, von.y + (zu.y - von.y) * i / n); await bild(P, 1); }
}
/** Grenzen der Bildgleichheit (gemessen: im Mittel 0,2–0,8, stark abweichend 0,1–1,3 % — nur an Kanten, Kantenglättung) */
const GLEICH = (v) => v.mittel < 1.5 && v.stark < 2.5;

// ══ A  Bildgleichheit ═══════════════════════════════════════════════════
if (will('A')) {
  console.log('A  Bildgleichheit WebGL ↔ Filter');
  for (const [dunkel, dpr, z] of [[false, 1, 1], [true, 1, 1], [false, 1, 2], [false, 1, 0.51], [false, 3, 1], [true, 3, 2]]) {
    const n = `${dunkel ? 'dunkel' : 'hell'}-dpr${dpr}-zoom${z}`;
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { dunkel, dpr });
    await ruhe(P);
    const zi = z === 1 ? 1 : await zoom(P, z);
    const an = (await glAn(P))[0];
    const v = await gleich(P, n);
    pruefe(`A1 ${n} (Zoom ${zi.toFixed(2)}): WebGL zeichnet dasselbe Bild wie der Filter`, an && GLEICH(v), { an, ...v });
    await ctx.close();
  }
  // Hals beim Annähern und der Stand nach dem Riss (gezogen, gehalten)
  const FREI = { i7: ['Eiche geölt'], i8: ['Filz'], i9: ['Podcast'], i1: ['Messestand', 'g1'], i2: ['Lounge', 'g1'], i3: ['Markenfarben', 'g1'] };
  for (const [dunkel, dpr] of [[false, 1], [true, 1], [false, 3]]) {
    const n = `${dunkel ? 'dunkel' : 'hell'}-dpr${dpr}`;
    const { ctx, P } = await auf(karte(FREI, { g1: GRUPPEN.g1 }), { dunkel, dpr });
    await ruhe(P);
    const A = await blase(P, 'Eiche geölt'); const B = await blase(P, 'Podcast');
    const u = { x: (B.x - A.x) / Math.hypot(B.x - A.x, B.y - A.y), y: (B.y - A.y) / Math.hypot(B.x - A.x, B.y - A.y) };
    const stelle = (l) => ({ x: B.x - u.x * (B.r + A.r + l), y: B.y - u.y * (B.r + A.r + l) });
    await P.mouse.move(A.x, A.y); await P.mouse.down();
    // M616: bei DPR 3 halb so viele Schritte (ein Bild braucht auf dem GitHub-Rechner bis 0,3 s; Weg und Endlage sind gleich)
    const t = dpr > 1 ? 2 : 1;
    await zug(P, A, stelle(A.s * 120), 20 / t);
    await zug(P, stelle(A.s * 120), stelle(A.s * 8), 24 / t);
    // gehalten: bis Hals, Gelee und Nachbarn stehen (die Physik rechnet weiter, ändert aber nichts mehr)
    await stabil(() => P.evaluate(() => [...document.querySelectorAll('.bub-hals, .bub-form')].map((e) => e.style.transform + e.style.width).join()), { ruhe: 600, ms: 12000 });
    const hals = await P.evaluate(() => [...document.querySelectorAll('.bub-hals')].filter((e) => parseFloat(e.style.width) > 1).length);
    const v = await gleich(P, `hals-${n}`);
    pruefe(`A2 Hals zwischen zwei Tropfen (${n}): gleiches Bild`, hals > 0 && GLEICH(v), { hals, ...v });
    // M620: ins Freie, weg von allen anderen. Vorher endete der Zug 79 Punkte neben der unbeteiligten „Filz" — genau auf der
    // Grenze, an der ein Hals zu ihr reißt (Dicke 3,24 bei Grenze 3,2). Zwei Punkte weiter rechts, und er blieb zu Recht stehen.
    await zug(P, stelle(A.s * 8), { x: A.x - A.s * 180, y: A.y + A.s * 70 }, 30 / t);
    await stabil(() => P.evaluate(() => [...document.querySelectorAll('.bub-hals, .bub-form')].map((e) => e.style.transform + e.style.width).join()), { ruhe: 600, ms: 12000 });
    const halsWeg = await P.evaluate(() => [...document.querySelectorAll('.bub-hals')].filter((e) => parseFloat(e.style.width) > 1).length);
    // M616: zwischen welchen beiden Blasen liegt ein Hals noch? (Mitte seiner Scheiben, Abstand zu den Rändern der Blasen)
    const lagen = await P.evaluate(() => { const h = [...document.querySelectorAll('.bub-hals')].filter((e) => parseFloat(e.style.width) > 1).map((e) => e.getBoundingClientRect()); const mx = h.reduce((t, r) => t + r.left + r.width / 2, 0) / h.length; const my = h.reduce((t, r) => t + r.top + r.height / 2, 0) / h.length;
      return [...document.querySelectorAll('.bub-blase')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.querySelector('.bub-text')?.textContent, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), r: Math.round(r.width / 2), rand: h.length ? Math.round(Math.hypot(r.left + r.width / 2 - mx, r.top + r.height / 2 - my) - r.width / 2) : null }; }); });
    const v2 = await gleich(P, `riss-${n}`);
    pruefe(`A3 nach dem Riss (${n}): gleiches Bild, kein Hals`, halsWeg === 0 && GLEICH(v2), { halsWeg, ...v2, lagen });
    await P.mouse.up();
    await ctx.close();
  }
}

// ══ B  Unabhängig vom Filter ════════════════════════════════════════════
if (will('B')) {
  console.log('B  Unabhängig vom SVG-Filter');
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
  await ruhe(P);
  const s = await P.evaluate(() => {
    const f = document.querySelector('.bub-formen'); const c = document.querySelector('.bub-gl'); const cs = getComputedStyle(f);
    return { gl: document.querySelector('.bub').classList.contains('gl'), filter: cs.filter, sicht: cs.visibility, leinwand: getComputedStyle(c).visibility, w: c.width, h: c.height };
  });
  pruefe('B1 im WebGL-Weg ist der Filter aus und die Formen-Schicht unsichtbar; die Leinwand malt', s.gl && s.filter === 'none' && s.sicht === 'hidden' && s.leinwand === 'visible' && s.w > 100 && s.h > 100, s);
  const vorher = await foto(P);
  // das Filter-Element unbrauchbar machen (seine Kennung ändern), dann neu anlaufen lassen: dasselbe Bild
  await P.evaluate(() => { for (const f of document.querySelectorAll('.bub-filter filter')) f.id = 'kein-filter'; });
  await modus(P, 'filter'); await modus(P, 'gl');
  await ruhe(P, 400);
  const nachher = await foto(P);
  const v = await vergleich(P, vorher, nachher);
  pruefe('B2 ohne Filter-Element zeichnet ein neuer Anlauf dasselbe Bild (WebGL hängt nicht am Filter)', v.mittel < 0.05 && v.stark < 0.01, v);
  await ctx.close();
}

// ══ C  Scharf in jeder Zoomstufe ════════════════════════════════════════
if (will('C')) {
  console.log('C  Scharf in jeder Zoomstufe');
  // M616: je DPR eine Seite, die nacheinander in ihre Zoomstufen geht (vorher fünf Seiten, jede mit eigenem Einschwingen)
  for (const [dpr, stufen] of [[1, [1, 2.5, 0.5]], [3, [1, 2]]]) {
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { dpr });
    await ruhe(P);
    for (const z of stufen) {
      const zi = z === 1 ? 1 : await zoom(P, z);
      const m = await P.evaluate(() => { const c = document.querySelector('.bub-gl'); const r = c.getBoundingClientRect(); return { w: c.width, h: c.height, sw: r.width * devicePixelRatio, sh: r.height * devicePixelRatio }; });
      const fein = Math.abs(m.w / m.sw - 1) < 0.03 && Math.abs(m.h / m.sh - 1) < 0.03;
      pruefe(`C1 DPR ${dpr}, Zoom ${zi.toFixed(2)}: ein Bildpunkt der Leinwand je Bildpunkt des Schirms`, fein && m.w * m.h <= 16.1e6, m);
    }
    await ctx.close();
  }
}

// ══ D  Leerlauf ═════════════════════════════════════════════════════════
if (will('D')) {
  console.log('D  Leerlauf');
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
  await ruhe(P);
  const z0 = await P.evaluate(() => ({ ...window.__m596 }));
  await P.waitForTimeout(1500);   // M585 bewusst fest: Nachweis, dass in Ruhe NICHTS geschieht
  const z1 = await P.evaluate(() => ({ ...window.__m596 }));
  pruefe('D1 in Ruhe: kein WebGL-Bild, kein rAF-Takt', z1.gl === z0.gl && z1.raf - z0.raf <= 2, { gl: z1.gl - z0.gl, raf: z1.raf - z0.raf });
  const b = await blase(P, 'Filz');
  await P.mouse.move(b.x, b.y); await P.mouse.down();
  await zug(P, b, { x: b.x - 120, y: b.y + 40 }, 20);
  const z2 = await P.evaluate(() => ({ ...window.__m596 }));
  await P.mouse.up();
  pruefe('D2 beim Ziehen zeichnet WebGL mit', z2.gl - z1.gl >= 10 * 5, z2.gl - z1.gl);
  await ruhe(P);
  const z3 = await P.evaluate(() => ({ ...window.__m596 }));
  await P.waitForTimeout(1500);   // M585 bewusst fest: Nachweis, dass danach NICHTS mehr geschieht
  const z4 = await P.evaluate(() => ({ ...window.__m596 }));
  pruefe('D3 danach wieder Ruhe (0 Bilder)', z4.gl === z3.gl && z4.raf - z3.raf <= 2, { gl: z4.gl - z3.gl, raf: z4.raf - z3.raf });
  // außerhalb des Bildes: Thema wechseln zeichnet nicht, zurück im Bild schon
  await P.evaluate(() => { const v = document.querySelector('.react-flow__viewport'); v.style.transform = 'translate(-4000px, -4000px) scale(1)'; });
  await bild(P, 4);
  await stabil(() => P.evaluate(() => window.__m596.gl), { ruhe: 400 });
  const a0 = await P.evaluate(() => window.__m596.gl);
  await P.evaluate(() => { localStorage.setItem('pixinotes-bub-render', 'gl'); window.dispatchEvent(new Event('resize')); });
  await P.waitForTimeout(600);   // M585 bewusst fest: Nachweis, dass außerhalb des Bildes nicht gezeichnet wird
  const a1 = await P.evaluate(() => window.__m596.gl);
  pruefe('D4 außerhalb des Bildes zeichnet die Karte nicht', a1 === a0, a1 - a0);
  await ctx.close();
}

// ══ E  Rückfall ═════════════════════════════════════════════════════════
if (will('E')) {
  console.log('E  Rückfall');
  {
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { ohneGl: true });
    await ruhe(P);
    await P.waitForTimeout(400);   // M585 bewusst fest: Nachweis, dass WebGL auch nach dem Nachladen nicht anspringt
    const s = await P.evaluate(() => ({ gl: document.querySelector('.bub').classList.contains('gl'), filter: getComputedStyle(document.querySelector('.bub-formen')).filter, sicht: getComputedStyle(document.querySelector('.bub-formen')).visibility }));
    const b = await blase(P, 'Filz');
    const px = await P.evaluate(async ([x, y]) => { const e = document.elementFromPoint(x, y); return !!e; }, [b.x, b.y]);
    const bild0 = await foto(P);
    pruefe('E1 ohne WebGL: der Filter zeichnet die Tropfen (wie bisher)', !s.gl && /url\(/.test(s.filter) && s.sicht === 'visible' && px && bild0.length > 1000, s);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
    await ruhe(P);
    const vorher = await foto(P);
    await P.evaluate(() => { const c = document.querySelector('.bub-gl'); window.__verlust = (c.getContext('webgl2') ?? c.getContext('webgl')).getExtension('WEBGL_lose_context'); window.__verlust.loseContext(); });
    const weg = await warteBis(async () => !(await glAn(P))[0]);
    await bild(P, 3);
    const s = await P.evaluate(() => getComputedStyle(document.querySelector('.bub-formen')).filter);
    const mitFilter = await foto(P);
    const v1 = await vergleich(P, vorher, mitFilter);
    pruefe('E2 Kontext verloren: der Filter übernimmt sofort (gleiches Bild)', weg && /url\(/.test(s) && GLEICH(v1), { weg, s, ...v1 });
    await P.evaluate(() => window.__verlust.restoreContext());
    const wieder = await warteBis(async () => (await glAn(P))[0]);
    await ruhe(P, 400);
    const v2 = await vergleich(P, vorher, await foto(P));
    pruefe('E3 Kontext wieder da: WebGL zeichnet wieder (dasselbe Bild)', wieder && v2.mittel < 0.05, { wieder, ...v2 });
    await ctx.close();
  }
  {
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { modus: 'filter' });
    await ruhe(P);
    await P.waitForTimeout(400);   // M585 bewusst fest: Nachweis, dass WebGL nicht anspringt
    const s = await P.evaluate(() => ({ gl: document.querySelector('.bub').classList.contains('gl'), filter: getComputedStyle(document.querySelector('.bub-formen')).filter, zeichen: window.__m596.gl }));
    pruefe('E4 Schalter pixinotes-bub-render = filter: der Filter wie bisher, kein WebGL-Bild', !s.gl && /url\(/.test(s.filter) && s.zeichen === 0, s);
    await ctx.close();
  }
}

// ══ F  Viele Karten ═════════════════════════════════════════════════════
if (will('F')) {
  console.log('F  Viele Karten');
  const karten = Array.from({ length: 10 }, (_, i) => karte({ [`a${i}`]: ['Eins'], [`b${i}`]: ['Zwei', 'g1'], [`c${i}`]: ['Drei', 'g1'] }, { g1: GRUPPEN.g1 }, { id: `k${i}`, position: { x: (i % 5) * 380, y: Math.floor(i / 5) * 330 }, width: 360, height: 310 }));
  const { ctx, P } = await auf(karten, { viewport: { width: 1900, height: 1000 } });
  await P.waitForFunction(() => document.querySelectorAll('.bub').length === 10, null, { timeout: 30000 });
  await ruhe(P);
  const s = await P.evaluate(() => [...document.querySelectorAll('.bub')].map((b) => ({ gl: b.classList.contains('gl'), filter: getComputedStyle(b.querySelector('.bub-formen')).filter })));
  const mitGl = s.filter((x) => x.gl).length;
  pruefe('F1 höchstens acht Karten zeichnen mit WebGL, die übrigen mit dem Filter', mitGl >= 1 && mitGl <= 8 && s.filter((x) => !x.gl).every((x) => /url\(/.test(x.filter)), { mitGl, s });
  await ctx.close();
}

// ══ G  Export und Druck ═════════════════════════════════════════════════
if (will('G')) {
  console.log('G  Export und Druck');
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
  await ruhe(P);
  const z = () => P.evaluate(() => ({ filter: getComputedStyle(document.querySelector('.bub-formen')).filter, sicht: getComputedStyle(document.querySelector('.bub-formen')).visibility, leinwand: getComputedStyle(document.querySelector('.bub-gl')).visibility, anzeige: getComputedStyle(document.querySelector('.bub-gl')).display }));
  await P.evaluate(() => document.documentElement.setAttribute('data-alles-zeigen', ''));
  const ex = await z();
  pruefe('G1 Export (html-to-image nimmt keine WebGL-Leinwand auf): der Filter zeichnet, die Leinwand ist aus', /url\(/.test(ex.filter) && ex.sicht === 'visible' && ex.leinwand === 'hidden', ex);
  await P.evaluate(() => document.documentElement.removeAttribute('data-alles-zeigen'));
  await P.emulateMedia({ media: 'print' });
  const dr = await z();
  pruefe('G2 Drucken: der Filter zeichnet, die Leinwand ist aus', /url\(/.test(dr.filter) && dr.sicht === 'visible' && dr.anzeige === 'none', dr);
  await P.emulateMedia({ media: 'screen' });
  await ctx.close();
}

// ══ H  Bewegung reduzieren ══════════════════════════════════════════════
if (will('H')) {
  console.log('H  Bewegung reduzieren');
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { reduziert: true });
  await ruhe(P);
  const z0 = await P.evaluate(() => ({ ...window.__m596, gl: window.__m596.gl, an: document.querySelector('.bub').classList.contains('gl') }));
  await P.waitForTimeout(1200);   // M585 bewusst fest: Nachweis, dass in Ruhe nichts gezeichnet wird
  const z1 = await P.evaluate(() => ({ ...window.__m596 }));
  pruefe('H1 bei reduzierter Bewegung zeichnet WebGL die ruhige Form, in Ruhe nichts', z0.an && z0.gl > 0 && z1.gl === z0.gl && z1.raf - z0.raf <= 2, { an: z0.an, gl: z1.gl - z0.gl, raf: z1.raf - z0.raf });
  await ctx.close();
}

// ══ L  Leistung ═════════════════════════════════════════════════════════
if (will('L')) {
  console.log('L  Leistung (50 Ideen, 4× CPU-Drosselung)');
  const W = ['Kaffee', 'Tee', 'Wasser', 'Saft', 'Kuchen', 'Brezel', 'Obst', 'Salat', 'Suppe', 'Pizza'];
  const viele = {};
  for (let i = 0; i < 50; i++) viele[`v${i}`] = [`${W[i % 10]} ${Math.floor(i / 10) + 1}`, i < 40 ? `g${i % 4}` : null];
  const gr = Object.fromEntries([0, 1, 2, 3].map((i) => [`g${i}`, { name: `Gruppe ${i + 1}`, farbe: i, t: T0 }]));
  const k = karte(viele, gr, { width: 1100, height: 760 });
  const RATE = Number(process.env.M596_DROSSEL || 4);
  const messen = async (m) => {
    const { ctx, P } = await auf(k, { modus: m, viewport: { width: 1440, height: 900 } });
    await ruhe(P);
    const cdp = await ctx.newCDPSession(P);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
    const b = await blase(P, 'Kaffee 5');
    await P.evaluate(() => { const s = (window.__f = { t: [], an: true }); const l = (t) => { if (!s.an) return; s.t.push(t); requestAnimationFrame(l); }; requestAnimationFrame(l); });
    await P.mouse.move(b.x, b.y); await P.mouse.down();
    const r0 = await P.evaluate(() => window.__m596.rafMs);
    const t0 = Date.now(); let i = 0;
    while (Date.now() - t0 < 3000) { i += 1; await P.mouse.move(b.x + Math.sin(i / 6) * 160, b.y + Math.cos(i / 9) * 110); await P.waitForTimeout(16); }   // M585 bewusst fest: Zeigertakt beim Messen
    const r1 = await P.evaluate(() => window.__m596.rafMs);
    await P.mouse.up();
    const f = await P.evaluate(() => { const s = window.__f; s.an = false; const d = s.t.slice(1).map((t, j) => t - s.t[j]); return { n: d.length, fps: (d.length / (s.t.at(-1) - s.t[0])) * 1000 }; });
    const an = (await glAn(P))[0];
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await ctx.close();
    return { an, raf: +((r1 - r0) / Math.max(1, f.n)).toFixed(1), fps: +f.fps.toFixed(1), n: f.n };
  };
  const fi = await messen('filter'); const gl = await messen('gl');
  console.log(`     ${RATE}× Drosselung — Filter: rAF ${fi.raf} ms je Bild, ${fi.fps} Bilder/s · WebGL: rAF ${gl.raf} ms je Bild, ${gl.fps} Bilder/s`);
  pruefe('L1 Rechenzeit der Karte je Bild (rAF) mit WebGL nicht schlechter als mit dem Filter (Spielraum 25 % + 3 ms)', gl.an && !fi.an && gl.raf <= fi.raf * 1.25 + 3 && gl.raf < 60 * (RATE / 4), { fi, gl });
}

// ══ M  Meilenstein ══════════════════════════════════════════════════════
if (will('M')) {
  console.log('M  Meilenstein');
  const doku = path.join(__repo, 'docs/meilensteine/M596-bubbles-webgl.md');
  pruefe('M1 Meilenstein-Datei vorhanden', existsSync(doku) && /WebGL/.test(readFileSync(doku, 'utf8')));
  pruefe('M2 keine Seitenfehler', fehler.length === 0, fehler);
}

// ══ Bilder und Video (nur mit M596_BILDER) ══════════════════════════════
if (BILDER && will('V')) {
  console.log('V  Bilder und Video');
  const FREI = { i7: ['Eiche geölt'], i8: ['Filz'], i9: ['Podcast'], i1: ['Messestand', 'g1'], i2: ['Lounge', 'g1'], i3: ['Markenfarben', 'g1'], i4: ['Empfangstresen', 'g1'] };
  const vid = path.join(BILDER, 'video');
  const { ctx, P } = await auf(karte(FREI, { g1: GRUPPEN.g1 }), { video: vid });
  await ruhe(P);
  const A = await blase(P, 'Podcast'); const B = await blase(P, 'Filz'); const G = await blase(P, 'Lounge');
  await P.mouse.move(A.x, A.y); await P.mouse.down();
  await zug(P, A, { x: B.x - B.r * 1.6, y: B.y }, 60);
  await zug(P, { x: B.x - B.r * 1.6, y: B.y }, { x: G.x + G.r * 1.2, y: G.y }, 70);
  await zug(P, { x: G.x + G.r * 1.2, y: G.y }, { x: G.x + G.r * 3, y: G.y - 40 }, 60);
  await zug(P, { x: G.x + G.r * 3, y: G.y - 40 }, { x: G.x + G.r * 0.9, y: G.y }, 50);
  await P.mouse.up();
  await ruhe(P);
  const datei = await P.video()?.path();
  await ctx.close();
  if (datei) renameSync(datei, path.join(BILDER, 'm596-verschmelzen-gl.webm'));
  pruefe('V1 Video des Verschmelzens abgelegt', !!datei);
}

await browser.close();
app.close();
console.log(`\nM596: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
