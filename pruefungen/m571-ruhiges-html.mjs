/**
 * M571 — Das Seiten-Erscheinungsbild (<html>) bleibt ruhig, solange sich nichts ändert.
 *
 * Befund aus M570: Beim Ziehen einer Karte meldete ein MutationObserver am <html> je Mausbewegung Änderungen an
 * `data-lesbar`, `data-kontrast` und `data-glas` — mit unverändertem Wert. Ursache: `lib/anzeige.ts` hing am Store und
 * schrieb bei JEDER Store-Änderung alle drei Attribute neu. Wer auf diese Attribute hört (Flüssige Schrift, Hunde),
 * arbeitete je Mausbewegung umsonst.
 *
 * Die Reihe zählt (Meldungen, Lese- und Malvorgänge), sie misst keine Zeit — sie fällt unter Last gleich aus.
 *
 *   A  Im Zug (Maus und Finger): keine einzige Meldung am <html>, die Flüssige Schrift liest weder Farbe noch
 *      Schriftform neu, kein Hund malt.
 *   B  Andere häufige Store-Änderungen (Tippen, Anlegen, Auswählen, Schwenken, Zoomen): ebenso ruhig.
 *   C  Echte Wechsel kommen an — je Attribut GENAU eine Meldung, und zwar mit neuem Wert:
 *      Hell/Dunkel (Karten, Fläche, Diagramm, Hund, Pixi, Flüssige Schrift färben um), Design, „Besser lesbar",
 *      Anzeigegröße, Akzentfarbe (meldet nur noch `data-accent`), „System" folgt dem Gerät, „weniger Transparenz"
 *      des Systems wirkt sofort.
 *   D  Neustart: gemerkte Einstellungen stehen wieder am <html>.
 */
// Läuft aus dem Repository: `node pruefungen/m571-ruhiges-html.mjs` (alter Build zum Vergleich: PN_DIST=<ordner>)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5571 + Number(process.env.PN_PORT_VERSATZ || 0);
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

/* ═══════════════════════ Das Board ═══════════════════════ */
const NOTIZ = (id, x, y, text = id, farbe = 'yellow') => ({ id, type: 'note', width: 200, height: 120, autoFit: false, position: { x, y }, data: { color: farbe, blocks: [{ id: `${id}t`, type: 'paragraph', content: text }] } });
const KARTEN = () => [
  NOTIZ('a', -620, -330, 'Zug'),
  NOTIZ('n1', -340, -330, 'Eins', 'sky'), NOTIZ('n2', -100, -330, 'Zwei'), NOTIZ('n3', 140, -330, 'Drei', 'green'),
  { id: 'h1', type: 'hund', width: 168, height: 222, autoFit: false, position: { x: -620, y: 200 }, data: { rasse: 'mops', schlafen: false } },
  { id: 'h2', type: 'hund', width: 216, height: 318, autoFit: false, position: { x: -400, y: 170 }, data: { rasse: 'boxer', schlafen: false } },
  { id: 'f1', type: 'fluessig', width: 440, height: 220, autoFit: false, position: { x: -140, y: -150 }, data: { text: 'Hallo' } },
  { id: 'm1', type: 'mermaid', width: 356, height: 384, autoFit: false, position: { x: 340, y: -150 }, data: { code: 'flowchart TD\n A[Start] --> B{Frage}\n B -->|ja| C[Ende]' } },
  { id: 'p1', type: 'pixi', width: 192, height: 192, autoFit: false, position: { x: 400, y: -360 }, data: {} },
];
const STAND = (nodes) => ({
  boards: [{ id: 'b1', name: 'Ruhe', comments: [], edges: [], drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});

/**
 * Mitschreiben, was am <html> gemeldet wird — je Meldung alter und neuer Wert. Der neue Wert einer Meldung ist der
 * alte der nächsten Meldung desselben Attributs (bzw. der jetzige), deshalb wird der Stapel von hinten gelesen.
 */
const BEOBACHTER = () => {
  try { if (window !== window.top) return; } catch { return; }
  const z = { an: false, liste: [] };
  window.__m571 = z;
  const mo = new MutationObserver((l) => {
    if (!z.an) return;
    const spaeter = {}; const neu = [];
    for (let i = l.length - 1; i >= 0; i -= 1) {
      const n = l[i].attributeName; const jetzt = n in spaeter ? spaeter[n] : document.documentElement.getAttribute(n);
      neu.unshift({ name: n, alt: l[i].oldValue, neu: jetzt }); spaeter[n] = l[i].oldValue;
    }
    z.liste.push(...neu);
  });
  const haengen = () => {
    if (document.documentElement) mo.observe(document.documentElement, { attributes: true, attributeOldValue: true });
    else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); haengen(); } }).observe(document, { childList: true });
  };
  haengen();
};
async function seite({ nodes = KARTEN(), touch = false, einst = {}, ctx = null } = {}) {
  ctx ??= await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', hasTouch: touch, colorScheme: 'light' });
  await ctx.addInitScript(BEOBACHTER);
  await ctx.addInitScript(([st, einst]) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, theme: 'light', ...einst }));
    localStorage.setItem('pixinotes-stapel-gelernt', '1');
    localStorage.setItem('pixinotes-bildtext', 'aus'); localStorage.setItem('pixinotes-dokumentsuche', 'aus');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, [STAND(nodes), einst]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 15000) => { const ende = Date.now() + ms; for (;;) { const w = await fn(); if (w) return w; if (Date.now() > ende) return null; await P.waitForTimeout(120); } };
/** Alles steht: Hunde gemalt, Flüssige Schrift angemeldet, Diagramm gezeichnet */
const bereit = (P) => warteBis(P, () => P.evaluate(() => (window.__pnHundMalen ?? 0) > 0 && (window.pixinotesFluessig?.flaechen ?? 0) >= 1
  && !!document.querySelector('.react-flow__node[data-id="m1"] svg') && !!document.querySelector('.react-flow__node[data-id="p1"] svg')), 30000);
const start = (P) => P.evaluate(() => { window.__m571.liste = []; window.__m571.an = true; });
/** Meldungen seit `start` (Beobachter liefern als Mikroaufgabe — ein Bild abwarten, dann lesen) */
const lese = (P) => P.evaluate(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return window.__m571.liste.slice(); });
const stopp = async (P) => { const l = await lese(P); await P.evaluate(() => { window.__m571.an = false; }); return l; };
const zaehler = (P) => P.evaluate(() => ({ farben: window.pixinotesFluessig?.farben ?? -1, abtastungen: window.pixinotesFluessig?.abtastungen ?? -1, flaechen: window.pixinotesFluessig?.flaechen ?? 0, malen: window.__pnHundMalen ?? 0, hundSchritte: window.__pnHundTakt?.schritte ?? 0 }));
const mitte = (P, id) => P.evaluate((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, o: r.top, w: r.width, h: r.height }; }, id);
const AUSSEHEN = ['data-theme', 'data-design', 'data-lesbar', 'data-kontrast', 'data-glas', 'data-accent'];
const gleiche = (l) => l.filter((m) => m.alt === m.neu);
const kurz = (l) => l.map((m) => `${m.name}:${m.alt}→${m.neu}`).join(' ');
const wurzel = (P) => P.evaluate(() => { const d = document.documentElement; return { theme: d.dataset.theme, design: d.dataset.design ?? null, lesbar: d.dataset.lesbar, kontrast: d.dataset.kontrast, glas: d.dataset.glas, accent: d.dataset.accent, zoom: d.style.zoom || '', anz: d.style.getPropertyValue('--pn-anz'), gegen: d.style.getPropertyValue('--pn-gegen') }; });

/* ═══════════════════════ A: Ziehen ═══════════════════════ */
console.log('════ A: Karte ziehen ════');
{
  const { ctx, P } = await seite();
  pruefe('A0 Board steht (Hunde gemalt, Flüssige Schrift angemeldet, Diagramm und Pixi gezeichnet)', !!(await bereit(P)), await zaehler(P));
  await P.waitForTimeout(800);
  const m0 = await mitte(P, 'a');
  // am Griff greifen (anlaufen: React Flow verschluckt den ersten Schritt über der Schwelle)
  const gr = await P.evaluate(() => { const e = document.querySelector('.react-flow__node[data-id="a"]'); const k = e.querySelector('.card-grip') ?? e; const r = k.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; });
  const g = { x: gr[0], o: gr[1] - 10 };
  await P.mouse.move(gr[0], gr[1]); await P.mouse.down();
  await P.mouse.move(gr[0] + 4, gr[1] + 3, { steps: 2 }); await P.mouse.move(gr[0], gr[1], { steps: 2 });
  await P.mouse.move(gr[0] + 8, gr[1] + 8, { steps: 3 });
  await P.waitForTimeout(250);
  const zugAn = await P.evaluate(() => !!document.querySelector('.react-flow__node[data-id="a"].dragging'));
  const vor = await zaehler(P);
  await start(P);
  // quer über das Board, über Flüssige Schrift und Diagramm hinweg — an den Hunden vorbei: über einen Hund, auf den eine
  // Karte gezogen wird, darf er weiterspielen (hundeTakt, Ausnahme im Zug) und malt dann zu Recht
  for (let i = 1; i <= 45; i += 1) { await P.mouse.move(g.x + i * 20, g.o + 60 + Math.sin(i / 5) * 160); await P.waitForTimeout(16); }
  const l = await stopp(P);
  const nach = await zaehler(P);
  const weg = await mitte(P, 'a');
  await P.mouse.up();
  pruefe('A1 die Karte wird wirklich gezogen (45 Bewegungen, ≥ 600 px Weg)', zugAn && weg.x - m0.x > 600, { zugAn, weg: weg.x - m0.x });
  pruefe('A2 im Zug keine einzige Meldung am <html> (vorher: drei je Mausbewegung)', l.length === 0, `${l.length}: ${kurz(l.slice(0, 6))}`);
  pruefe('A3 die Flüssige Schrift liest im Zug weder Farbe noch Schriftform neu (vorher: beides je Bewegung)', nach.farben === vor.farben && nach.abtastungen === vor.abtastungen && vor.farben >= 0, { vor, nach });
  pruefe('A4 im Zug malt kein Hund', nach.malen === vor.malen, { vor: vor.malen, nach: nach.malen });
  await ctx.close();
}
console.log('════ A: mit dem Finger ════');
{
  const { ctx, P } = await seite({ touch: true });
  await bereit(P); await P.waitForTimeout(800);
  const cdp = await ctx.newCDPSession(P);
  const g = await mitte(P, 'n2');
  const tipp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await tipp('touchStart', g.x, g.y);
  await P.waitForTimeout(450);                       // halten, bis die Karte greift
  await tipp('touchMove', g.x + 6, g.y + 6); await P.waitForTimeout(60);
  const vor = await zaehler(P);
  await start(P);
  for (let i = 1; i <= 30; i += 1) { await tipp('touchMove', g.x + 6 + i * 6, g.y + 6 + i * 9); await P.waitForTimeout(16); }
  const l = await stopp(P);
  const nach = await zaehler(P);
  const weg = await mitte(P, 'n2');
  await tipp('touchEnd', 0, 0);
  pruefe('A5 Finger: die Karte folgt', weg.y - g.y > 150, { dy: weg.y - g.y });
  pruefe('A6 Finger: keine Meldung am <html>, kein Neulesen in der Flüssigen Schrift', l.length === 0 && nach.farben === vor.farben && nach.abtastungen === vor.abtastungen, `${l.length}: ${kurz(l.slice(0, 6))} ${JSON.stringify({ vor, nach })}`);
  await ctx.close();
}

/* ═══════════════════════ B: andere häufige Änderungen ═══════════════════════ */
console.log('════ B: Tippen, Anlegen, Auswählen, Schwenken, Zoomen ════');
{
  const { ctx, P } = await seite();
  await bereit(P); await P.waitForTimeout(800);
  const vor = await zaehler(P);
  await start(P);
  // Auswählen (Klick), Mehrfachauswahl (Umschalt), neue Notiz (Doppelklick auf freie Fläche) und tippen
  const n1 = await mitte(P, 'n1'); const n2 = await mitte(P, 'n2');
  await P.mouse.click(n1.x, n1.o + 10);
  await P.keyboard.down('Shift'); await P.mouse.click(n2.x, n2.o + 10); await P.keyboard.up('Shift');
  await P.mouse.click(1380, 840);
  const zahlVor = await P.locator('.react-flow__node').count();
  await P.mouse.dblclick(1150, 760);
  await warteBis(P, async () => (await P.locator('.react-flow__node').count()) > zahlVor);
  await P.keyboard.type('Ruhe im Karton, bitte sehr', { delay: 15 });
  await P.keyboard.press('Escape');
  const angelegt = (await P.locator('.react-flow__node').count()) > zahlVor;
  // Schwenken (freie Fläche ziehen) und Zoomen (Strg + Rad)
  await P.mouse.move(1300, 830); await P.mouse.down();
  for (let i = 1; i <= 12; i += 1) { await P.mouse.move(1300 - i * 8, 830 - i * 4); await P.waitForTimeout(16); }
  await P.mouse.up();
  await P.keyboard.down('Control');
  for (let i = 0; i < 6; i += 1) { await P.mouse.wheel(0, i < 3 ? -80 : 80); await P.waitForTimeout(40); }
  await P.keyboard.up('Control');
  await P.waitForTimeout(300);
  const l = await stopp(P);
  const nach = await zaehler(P);
  pruefe('B1 eine Notiz wurde angelegt und beschrieben', angelegt);
  pruefe('B2 keine Meldung an den Attributen des Erscheinungsbilds', l.filter((m) => AUSSEHEN.includes(m.name)).length === 0, kurz(l.filter((m) => AUSSEHEN.includes(m.name)).slice(0, 8)));
  pruefe('B3 keine Meldung mit unverändertem Wert (kein Attribut wird gleich neu geschrieben)', gleiche(l).length === 0, kurz(gleiche(l).slice(0, 8)));
  pruefe('B4 die Flüssige Schrift liest die Schriftform nicht neu', nach.abtastungen === vor.abtastungen, { vor, nach });
  await ctx.close();
}

/* ═══════════════════════ C: echte Wechsel ═══════════════════════ */
console.log('════ C: echte Wechsel kommen an ════');
{
  const { ctx, P } = await seite();
  await bereit(P); await P.waitForTimeout(1200);
  const w0 = await wurzel(P);
  pruefe('C0 Start: hell, klassisch, lesbar aus, Kontrast normal, Glas an, Größe 1', w0.theme === 'light' && w0.design === null && w0.lesbar === 'aus' && w0.kontrast === 'normal' && w0.glas === 'an' && w0.zoom === '' && w0.anz === '1' && w0.gegen === '1', w0);
  /** Was zu SEHEN ist: Farben und Bilder der Karten */
  const bild = (P) => P.evaluate(() => {
    const k = (id) => document.querySelector(`.react-flow__node[data-id="${id}"]`);
    const farbe = (el, was = 'backgroundColor') => (el ? getComputedStyle(el)[was] : '');
    const pixel = (c) => { if (!c) return ''; try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0; return String(h); } catch { return 'x'; } };
    const flCanvas = k('f1').querySelector('canvas');
    return {
      flaeche: farbe(document.querySelector('.react-flow')),
      // die Fläche der Notiz: das erste Element in der Karte, das wirklich eine Farbe malt
      notiz: (() => { for (const e of [k('n2'), ...k('n2').querySelectorAll('*')]) { const f = farbe(e); if (f && !/rgba\(0, 0, 0, 0\)|transparent/.test(f)) return f; } return ''; })(),
      notizSchrift: farbe(k('n2').querySelector('.bn-editor, [contenteditable], p') ?? k('n2'), 'color'),
      schrift: getComputedStyle(k('n2').querySelector('.bn-editor, [contenteditable], p') ?? k('n2')).fontFamily,
      diagramm: k('m1').querySelector('svg')?.outerHTML.length ?? 0, diagrammFarbe: (() => { const t = k('m1').querySelector('svg .node rect, svg .node polygon, svg rect'); return t ? getComputedStyle(t).fill : ''; })(),
      pixi: (() => { const f = k('p1').querySelector('svg .pixi-fill'); return f ? getComputedStyle(f).fill : ''; })(),
      hund: pixel(k('h1').querySelector('canvas')), fluessigTinte: flCanvas ? getComputedStyle(flCanvas).color : '',
      marke: document.querySelector('.brand, [class*="wortmarke"], [data-taste="marke"]')?.textContent ?? '',
    };
  });
  const einst = async () => { if (!(await P.locator('[data-taste="erscheinungsbild"]').count())) await P.locator('[data-taste="einstellungen"]').first().click(); await P.waitForSelector('[data-taste="erscheinungsbild"]'); };
  const b0 = await bild(P); const z0 = await zaehler(P);

  // — Hell → Dunkel —
  await einst();
  await start(P);
  await P.locator('[data-taste="erscheinungsbild"] button', { hasText: 'Dunkel' }).click();
  await warteBis(P, async () => (await wurzel(P)).theme === 'dark');
  // Diagramm zeichnet neu, Hunde malen neu — darauf warten
  await warteBis(P, async () => { const b = await bild(P); return b.hund !== b0.hund && b.diagrammFarbe !== b0.diagrammFarbe; }, 20000);
  let l = await stopp(P);
  const b1 = await bild(P); const z1 = await zaehler(P);
  pruefe('C1 Dunkel: genau EINE Meldung, `data-theme` light → dark', l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-theme' && m.alt === 'light' && m.neu === 'dark'), kurz(l));
  pruefe('C2 Dunkel: Fläche und Karten färben um', b1.flaeche !== b0.flaeche && (b1.notiz !== b0.notiz || b1.notizSchrift !== b0.notizSchrift), { vor: [b0.flaeche, b0.notiz, b0.notizSchrift], nach: [b1.flaeche, b1.notiz, b1.notizSchrift] });
  pruefe('C3 Dunkel: das Diagramm zeichnet im dunklen Thema neu', b1.diagrammFarbe !== b0.diagrammFarbe && b1.diagramm > 0, { vor: b0.diagrammFarbe, nach: b1.diagrammFarbe });
  pruefe('C4 Dunkel: der Hund malt mit den neuen Farben', b1.hund !== b0.hund && z1.malen > z0.malen, { vor: b0.hund, nach: b1.hund, malen: [z0.malen, z1.malen] });
  pruefe('C5 Dunkel: die Flüssige Schrift liest ihre Tinte neu und färbt um', z1.farben > z0.farben && b1.fluessigTinte !== b0.fluessigTinte, { farben: [z0.farben, z1.farben], tinte: [b0.fluessigTinte, b1.fluessigTinte] });
  pruefe('C6 Dunkel: Pixi färbt um', b1.pixi !== b0.pixi && b1.pixi !== '', { vor: b0.pixi, nach: b1.pixi });

  // — Akzentfarbe: meldet nur data-accent —
  await start(P);
  const tupfer = P.locator('.accent-swatch:not(.on)').first();
  await tupfer.click();
  await warteBis(P, async () => (await wurzel(P)).accent !== w0.accent);
  l = await stopp(P);
  pruefe('C7 Akzentfarbe: eine Meldung `data-accent`, keine an `data-theme`/`data-design` (vorher: beide mit gleichem Wert)', l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-accent' && m.alt !== m.neu), kurz(l));

  // — Design pix·el und zurück —
  const z2 = await zaehler(P);
  await start(P);
  await P.locator('[data-design-wahl="pixel"]').click();
  await warteBis(P, async () => (await wurzel(P)).design === 'pixel');
  await warteBis(P, async () => (await zaehler(P)).abtastungen > z2.abtastungen);
  l = await stopp(P);
  const b2 = await bild(P); const z3 = await zaehler(P);
  pruefe('C8 pix·el: genau eine Meldung `data-design` (kein Attribut) → pixel', l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-design' && m.alt === null && m.neu === 'pixel'), kurz(l));
  pruefe('C9 pix·el: die Fläche bekommt den Grund des Designs, die Flüssige Schrift fließt in die neue Form (tastet neu ab)', b2.flaeche !== b1.flaeche && z3.abtastungen > z2.abtastungen, { flaeche: [b1.flaeche, b2.flaeche], abt: [z2.abtastungen, z3.abtastungen] });
  await start(P);
  await P.locator('[data-design-wahl="klassisch"]').click();
  await warteBis(P, async () => (await wurzel(P)).design === null);
  l = await stopp(P);
  pruefe('C10 zurück zu Klassisch: eine Meldung `data-design` pixel → (kein Attribut)', l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-design' && m.alt === 'pixel' && m.neu === null), kurz(l));

  // — Besser lesbar —
  const b3 = await bild(P); const z4 = await zaehler(P);
  await start(P);
  await P.locator('[data-taste="besser-lesbar"]').click();
  await warteBis(P, async () => (await wurzel(P)).lesbar === 'an');
  await warteBis(P, async () => (await zaehler(P)).abtastungen > z4.abtastungen);
  l = await stopp(P);
  const b4 = await bild(P); const z5 = await zaehler(P); const w4 = await wurzel(P);
  const je = (n) => l.filter((m) => m.name === n);
  pruefe('C11 Besser lesbar: je eine Meldung `data-lesbar` aus → an, `data-kontrast` normal → hoch, `data-glas` an → aus', je('data-lesbar').length === 1 && je('data-kontrast').length === 1 && je('data-glas').length === 1 && gleiche(l).length === 0
    && w4.lesbar === 'an' && w4.kontrast === 'hoch' && w4.glas === 'aus', kurz(l));
  pruefe('C12 Besser lesbar: die Schrift wechselt, die Flüssige Schrift tastet neu ab', b4.schrift !== b3.schrift && z5.abtastungen > z4.abtastungen, { schrift: [b3.schrift, b4.schrift], abt: [z4.abtastungen, z5.abtastungen] });
  await P.locator('[data-taste="besser-lesbar"]').click();
  await warteBis(P, async () => (await wurzel(P)).lesbar === 'aus');

  // — Anzeigegröße —
  await start(P);
  await P.locator('[data-taste="anzeige"]').selectOption('1.3');
  await warteBis(P, async () => (await wurzel(P)).zoom === '1.3');
  l = await stopp(P);
  const w5 = await wurzel(P);
  pruefe('C13 Anzeigegröße 130 %: zoom und beide Variablen stehen, kein Attribut des Erscheinungsbilds gemeldet', w5.zoom === '1.3' && w5.anz === '1.3' && Math.abs(Number(w5.gegen) - 1 / 1.3) < 1e-9 && l.filter((m) => AUSSEHEN.includes(m.name)).length === 0, { w5, l: kurz(l) });
  await P.locator('[data-taste="anzeige"]').selectOption('1');
  const w6 = await warteBis(P, async () => { const w = await wurzel(P); return w.zoom === '' ? w : null; });
  pruefe('C14 zurück auf 100 %: zoom entfernt, Variablen 1', !!w6 && w6.anz === '1' && w6.gegen === '1', w6 ?? await wurzel(P));

  // — „System" folgt dem Gerät —
  await P.locator('[data-taste="erscheinungsbild"] button', { hasText: 'System' }).click();
  await warteBis(P, async () => (await wurzel(P)).theme === 'light');
  await start(P);
  await P.emulateMedia({ colorScheme: 'dark' });
  await warteBis(P, async () => (await wurzel(P)).theme === 'dark');
  l = await stopp(P);
  pruefe('C15 System: wechselt das Gerät auf dunkel, folgt die App — eine Meldung `data-theme`', (await wurzel(P)).theme === 'dark' && l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-theme' && m.neu === 'dark'), kurz(l));
  await P.emulateMedia({ colorScheme: 'light' });
  pruefe('C16 System: und zurück auf hell', !!(await warteBis(P, async () => (await wurzel(P)).theme === 'light')));

  // — „weniger Transparenz" des Systems wirkt sofort, ohne dass der Store sich ändert —
  await P.keyboard.press('Escape');
  await P.waitForTimeout(300);
  const cdp = await ctx.newCDPSession(P);
  await start(P);
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
  const glasAus = await warteBis(P, async () => (await wurzel(P)).glas === 'aus', 5000);
  l = await stopp(P);
  pruefe('C17 „weniger Transparenz" am Gerät: Milchglas geht sofort aus (eine Meldung `data-glas` an → aus)', !!glasAus && l.filter((m) => AUSSEHEN.includes(m.name)).length === 1 && l.some((m) => m.name === 'data-glas' && m.alt === 'an' && m.neu === 'aus'), kurz(l));
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] });
  pruefe('C18 … und wieder an', !!(await warteBis(P, async () => (await wurzel(P)).glas === 'an', 5000)));
  await ctx.close();
}

/* ═══════════════════════ D: Neustart ═══════════════════════ */
console.log('════ D: Neustart mit gemerkten Einstellungen ════');
{
  const { ctx, P } = await seite({ nodes: [NOTIZ('a', -100, -60)] });
  await P.locator('[data-taste="einstellungen"]').first().click();
  await P.waitForSelector('[data-taste="erscheinungsbild"]');
  await P.locator('[data-taste="erscheinungsbild"] button', { hasText: 'Dunkel' }).click();
  await P.locator('[data-design-wahl="agency"]').click();
  await P.locator('[data-taste="besser-lesbar"]').click();
  await P.locator('[data-taste="anzeige"]').selectOption('1.15');
  await warteBis(P, async () => { const w = await wurzel(P); return w.theme === 'dark' && w.design === 'agency' && w.lesbar === 'an' && w.zoom === '1.15'; });
  await P.keyboard.press('Escape');
  await P.waitForTimeout(1500);          // der Speicher schreibt verzögert
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  const w = await warteBis(P, async () => { const w = await wurzel(P); return w.lesbar === 'an' ? w : null; });
  pruefe('D1 nach dem Neuladen steht alles wieder am <html> (dunkel, Agency, lesbar, Kontrast hoch, Glas aus, 115 %)', !!w && w.theme === 'dark' && w.design === 'agency' && w.lesbar === 'an' && w.kontrast === 'hoch' && w.glas === 'aus' && w.zoom === '1.15' && w.anz === '1.15', w ?? await wurzel(P));
  await ctx.close();
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
await browser.close(); app.close();
console.log(`\n${bad ? '✗' : '✓'} M571: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
