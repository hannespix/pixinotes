/**
 * M564 — Einstellungen, zweite Runde: fünf Optionen weniger, Betreiber-Felder nur wo nötig, 175 % am Telefon.
 *
 *   A  Fünf Optionen sind kein Bedienelement mehr: Pfeilschatten, Bewegung beim Ziehen, Text in Bildern, Inhalte
 *      von Dokumenten, KI verbessert Handschrift — ohne und mit eingerichteter KI; die Suche im Fenster findet sie nicht.
 *   B  Pfeile tragen ihren Schatten — auch mit einem früher gespeicherten „aus".
 *   C  Ziehen: Die Karte hebt sich wie gewohnt — auch mit der alten Vorliebe „Bewegung aus". Wünscht das System wenig
 *      Bewegung (prefers-reduced-motion, hier nachgestellt), ruht sie: beim Start und beim Wechsel zur Laufzeit —
 *      ohne Heben und Neigen; Platzmachen und Stapeln durch Stillhalten bleiben (Funktion, keine Bewegung).
 *   D  Suche: EIN Schalter für Bilder und Dokumente. Übernahme alter Stände in allen vier Kombinationen (an, sobald
 *      eines an war; aus nur, wenn beide aus waren) — gemessen an Schalter, Kopfzeile, Treffern im Dokument, dem
 *      Bild-Menü und der Texterkennung. Der Schalter schaltet beides ab und wieder an.
 *   E  Handschrift: „online erkennen" steht nur da, wenn der Browser Schrift nicht selbst erkennt; kann er es, geht
 *      nichts an Google — auch mit früher eingeschaltetem Opt-in. Die KI verbessert, sobald eine KI eingerichtet ist
 *      (auch mit alter Vorliebe „aus"); ohne KI bleibt der Rohtext.
 *   F  Betreiber-Felder: drei Bauten (ohne Werte · alle Werte · nur Supabase und Google). Gezeigt wird nur, was der
 *      Build nicht mitbringt; sind alle da, gibt es keinen Aufklapper. Früher eingetragene Werte gelten weiter.
 *   G  Anzeigegröße am Telefon (100–175 %) und 175 % am Desktop: Kopf ruhig, Segmente ohne Umbruch und gleich breit,
 *      Farbpunkte in einer Zeile, nichts ragt über den Rand, der Stand der Kopfzeile ist ganz zu lesen; Kontraste.
 *   H  Texte: Hilfe deutsch/englisch, Wörterbuch, Meilenstein-Notiz.
 */
// Läuft aus dem Repository: `node pruefungen/m564-einstellungen-runde2.mjs`
// Voraussetzung: `npm run build` und ein Chromium (PW_CHROMIUM). Abschnitt F baut die App zweimal mit eigenen
// Betreiber-Variablen in einen Wegwerf-Ordner (je rund 15 s) — der Ordner dist/ bleibt unberührt.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { BEREICHE, einstBereich, einstOeffnen, syncWeg, zeilenNamen } from '../werkzeug/einstellungen-bedienen.mjs';
import { kontrastScan, randScan } from '../werkzeug/kontrast-pruefen.mjs';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622

const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5564 + Number(process.env.PN_PORT_VERSATZ || 0);
/** Ein kleiner Server je Bau; `port` 0 = irgendein freier (die beiden Wegwerf-Bauten brauchen keinen festen) */
const server = async (ordner, port) => {
  const s = http.createServer((q, r) => {
    let f = path.join(ordner, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
    if (!existsSync(f)) f = path.join(ordner, 'index.html');
    r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
    r.end(readFileSync(f));
  });
  await new Promise((x) => s.listen(port, x));
  return { s, url: `http://localhost:${s.address().port}/` };
};
const haupt = await server(DIST, PORT);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const warteBis = async (P, fn, ms = 8000, takt = 200) => {
  const ende = Date.now() + ms;
  for (;;) { const w = await fn(); if (w || Date.now() > ende) return w; await P.waitForTimeout(takt); }
};

const notiz = (id, x, y, text, farbe = 'yellow', mehr = {}) => ({ id, type: 'note', width: 220, position: { x, y }, data: { color: farbe, blocks: [{ id: `${id}t`, type: 'paragraph', content: text }] }, ...mehr });
const huelle = (nodes, mehr = {}) => ({
  boards: [{ id: 'b1', name: 'Projekt Küche', edges: [], drawings: [], comments: [], nodes, ...(mehr.board ?? {}) }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board', ...(mehr.stand ?? {}),
});
const STAND = huelle([notiz('n1', 60, 60, 'Antrag prüfen')]);

/**
 * Eine frische App. `vorlieben` = Geräte-Vorlieben (auch alte Felder), `lokal` = weitere localStorage-Einträge,
 * `vorab` = Skripte vor dem Start (nachgestellte Browser-Fähigkeiten), `kontext` = Optionen des Browser-Kontexts.
 */
async function seite({ stand = STAND, vorlieben = {}, lokal = {}, vorab = [], kontext = {}, url = haupt.url, breite = 1440, hoehe = 900, warteAuf = '.react-flow__node' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, locale: 'de-DE', ...kontext });
  // nichts geht wirklich außer Haus: fremde Adressen werden gezählt und leer beantwortet (einzelne Abschnitte legen
  // gezielte Antworten darüber)
  const fremd = [];
  await ctx.route((u) => !u.href.startsWith('http://localhost:') && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), (r) => { fremd.push(r.request().url()); r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }); });
  await ctx.addInitScript(({ st, v, lokal }) => {
    if (window !== window.top || localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ...v }));
    for (const [k, w] of Object.entries(lokal)) localStorage.setItem(k, typeof w === 'string' ? w : JSON.stringify(w));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, v: vorlieben, lokal });
  for (const [f, arg] of vorab) await ctx.addInitScript(f, arg);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { bad += 1; console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  const anfragen = [];
  P.on('request', (r) => anfragen.push(r.url()));
  await P.goto(url, { waitUntil: 'networkidle' });
  await P.waitForSelector(warteAuf, { timeout: 20000 });
  await P.waitForTimeout(900);
  return { ctx, P, fremd, anfragen };
}
const vorliebenVon = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-einstellungen') ?? '{}'));
/** Die Einstellungen über das Ereignis öffnen (am Telefon liegt das Zahnrad im Menü) */
const einstAuf = async (P, ...bereiche) => {
  if (!(await P.locator('.einst').count())) await P.evaluate(() => window.dispatchEvent(new CustomEvent('pixinotes:einstellungen', { detail: {} })));
  await einstBereich(P, ...bereiche);
  await P.waitForTimeout(250);
};
const FUENF = /Pfeilschatten|Bewegung beim Ziehen|Text in Bildern|Inhalte von Dokumenten|KI verbessert/;
const FUENF_TASTEN = '[data-taste="pfeil-schatten"], [data-taste="zieh-bewegung"], [data-taste="bild-text-an"], [data-taste="dokument-suche-an"], [data-taste="handschrift-ki"]';
const KI = { provider: 'free', model: 'openai', apiKey: '', baseUrl: '' };

// ══ A: Fünf Optionen weniger ═══════════════════════════════════════
console.log('════ A: Fünf Optionen sind kein Bedienelement mehr ════');
for (const [name, stand] of [['ohne KI', STAND], ['mit eingerichteter KI', { ...STAND, ai: KI }]]) {
  const { ctx, P } = await seite({ stand });
  await einstOeffnen(P, ...BEREICHE);
  await P.waitForTimeout(300);
  const m = await P.evaluate(([tasten, muster]) => {
    document.querySelectorAll('.einst details').forEach((d) => { d.open = true; });
    const re = new RegExp(muster);
    return {
      tasten: document.querySelectorAll(tasten).length,
      zeilen: [...document.querySelectorAll('.einst .einst-zeile')].map((z) => z.querySelector('.einst-name')?.textContent.trim() ?? '').filter((t) => re.test(t)),
      schalter: [...document.querySelectorAll('.einst input[role="switch"]')].map((s) => document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent.trim() ?? '').filter((t) => re.test(t)),
    };
  }, [FUENF_TASTEN, FUENF.source]);
  pruefe(`A1 ${name}: keine Zeile, kein Schalter und kein Bedienelement für die fünf Optionen – auch nicht in Aufklappern`, m.tasten === 0 && m.zeilen.length === 0 && m.schalter.length === 0, m);
  if (name === 'ohne KI') {
    const namen = [];
    for (const b of ['board', 'schreiben', 'suche']) namen.push(`${b}: ${(await zeilenNamen(P, b)).join(' · ')}`);
    pruefe('A2 Board · Schreiben & Stift · Suche zeigen genau: Hintergrund, Einrasten, (M614) Weg hervorheben | Rechtschreibung, Vorschlag, Online-Erkennung | Gehirn, Bilder und Dokumente',
      namen.join(' | ') === 'board: Hintergrund · Einrasten · Weg hervorheben | schreiben: Rechtschreibung prüfen · Handschrift vorschlagen · Handschrift online erkennen | suche: Gehirn · Bilder und Dokumente durchsuchen', namen.join(' | '));
    const gefunden = [];
    for (const wort of ['Pfeilschatten', 'Bewegung', 'Text in Bildern', 'KI verbessert']) {
      await P.locator('[data-taste="einst-suche"]').fill(wort);
      await P.waitForTimeout(200);
      if ((await P.locator('.einst-bereich').count()) !== 0) gefunden.push(wort);
    }
    await P.locator('[data-taste="einst-suche"]').fill('dokumente');
    await P.waitForTimeout(200);
    const dok = await P.locator('.einst-bereich').evaluateAll((bs) => bs.map((b) => b.dataset.bereich).join(','));
    const markiert = (await P.locator('.einst-zeile[data-treffer] .einst-name').allTextContents()).join(',');
    pruefe('A3 die Suche im Fenster findet die entfallenen Namen nicht; „dokumente" führt zum neuen Schalter', gefunden.length === 0 && dok === 'suche' && markiert === 'Bilder und Dokumente durchsuchen', { gefunden, dok, markiert });
  }
  await ctx.close();
}

// ══ B: Pfeilschatten ═══════════════════════════════════════════════
console.log('\n════ B: Pfeile tragen ihren Schatten ════');
{
  const karten = [notiz('a', 0, 0, 'Idee'), notiz('b', 420, 160, 'Prüfen', 'sky'), notiz('c', 840, 0, 'Umsetzen', 'mint')];
  const kanten = [{ id: 'e1', source: 'a', target: 'b', type: 'labeled', data: { label: 'weiter' } }, { id: 'e2', source: 'a', target: 'c', type: 'labeled', data: {} }];
  const schatten = (P) => P.evaluate(() => {
    const linien = [...document.querySelectorAll('.pn-schatten-ebene .pn-kante-schatten')];
    const ebene = document.querySelector('svg.pn-schatten-ebene');
    // sichtbar heißt: die Ebene wird gezeichnet und der Schatten liegt in der Mitte tiefer als seine Linie
    const tiefer = linien.map((s) => {
      const l = document.querySelector(`.react-flow__edge[data-id="${s.dataset.kante}"] .react-flow__edge-path`);
      if (!l) return 0;
      return s.getPointAtLength(s.getTotalLength() / 2).y - l.getPointAtLength(l.getTotalLength() / 2).y;
    });
    return { zahl: linien.length, sichtbar: !!ebene && getComputedStyle(ebene).display !== 'none' && getComputedStyle(ebene).visibility !== 'hidden', weich: ebene ? getComputedStyle(ebene).filter : '', tiefer: tiefer.map((t) => Math.round(t)) };
  });
  for (const [name, mehr] of [['frischer Stand', {}], ['früher gespeichertes „Pfeilschatten aus"', { pfeilSchatten: false }]]) {
    const { ctx, P } = await seite({ stand: huelle(karten, { board: { edges: kanten }, stand: mehr }) });
    await P.waitForTimeout(1200);
    const s = await schatten(P);
    pruefe(`B ${name}: beide Pfeile haben einen weichen Schatten, der unter der Linie liegt`, s.zahl === 2 && s.sichtbar && /blur\(/.test(s.weich) && s.tiefer.every((t) => t > 3), s);
    if (mehr.pfeilSchatten === false) await P.screenshot({ path: `${SD}/m564-b-pfeile.png` });
    await ctx.close();
  }
}

// ══ C: Bewegung beim Ziehen ════════════════════════════════════════
console.log('\n════ C: Bewegung beim Ziehen folgt dem System ════');
{
  const nz = (id, x, y, farbe) => ({ id, type: 'note', width: 200, height: 120, autoFit: false, position: { x, y }, data: { color: farbe, blocks: [{ id: `${id}t`, type: 'paragraph', content: id }] } });
  const stand = huelle([nz('a', 0, 0, 'yellow'), nz('b', 360, 0, 'sky'), nz('c', 0, 420, 'green')]);
  const rahmen = (P, id) => P.evaluate((i) => { const r = document.querySelector(`.react-flow__node[data-id="${i}"]`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; }, id);
  const griff = (P, id) => P.evaluate((i) => { const g = document.querySelector(`.react-flow__node[data-id="${i}"] .card-grip`) ?? document.querySelector(`.react-flow__node[data-id="${i}"]`); const r = g.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 12)]; }, id);
  const drehung = (P, id) => P.evaluate((i) => { const s = getComputedStyle(document.querySelector(`.react-flow__node[data-id="${i}"]`)).rotate; return s === 'none' ? 0 : parseFloat(s); }, id);
  /** Karte a greifen und schräg wegziehen (weg von Fanglinien): Breite und größte Neigung unterwegs, dann zurücklegen */
  const ziehen = async (P) => {
    await P.mouse.click(1420, 880); await P.waitForTimeout(200);
    const vorher = await rahmen(P, 'a');
    const g = await griff(P, 'a');
    await P.mouse.move(g[0], g[1]); await P.mouse.down();
    await P.mouse.move(g[0] + 4, g[1] + 1, { steps: 2 }); await P.mouse.move(g[0] + 8, g[1] + 2, { steps: 2 });
    const winkel = [];
    for (let i = 1; i <= 8; i += 1) { await P.mouse.move(g[0] + 8 + i * 28, g[1] + 2 + i * 22); await P.waitForTimeout(16); winkel.push(Math.abs(await drehung(P, 'a'))); }
    await P.waitForTimeout(260);
    const gezogen = await rahmen(P, 'a');
    await P.mouse.move(g[0], g[1], { steps: 6 }); await P.mouse.up(); await P.waitForTimeout(700);
    return { vorher: vorher.w, gezogen: gezogen.w, hub: gezogen.w / vorher.w, neigung: Math.max(...winkel), gefolgt: Math.round(gezogen.x - vorher.x) };
  };
  const gehoben = (z) => z.hub > 1.02 && z.hub < 1.08 && z.gefolgt > 150;
  const ruhig = (z) => Math.abs(z.hub - 1) < 0.003 && z.neigung < 0.01 && z.gefolgt > 150;

  let { ctx, P } = await seite({ stand });
  const normal = await ziehen(P);
  pruefe('C1 ohne Wunsch des Systems: die gezogene Karte hebt sich (gut 2 % größer) und neigt sich', gehoben(normal) && normal.neigung > 0.1, normal);
  await P.emulateMedia({ reducedMotion: 'reduce' }); await P.waitForTimeout(300);
  const zurLaufzeit = await ziehen(P);
  pruefe('C2 das System wünscht wenig Bewegung (zur Laufzeit umgestellt): die Karte folgt dem Zeiger, ohne Heben und Neigen', ruhig(zurLaufzeit), zurLaufzeit);
  await P.emulateMedia({ reducedMotion: 'no-preference' }); await P.waitForTimeout(300);
  const wieder = await ziehen(P);
  pruefe('C3 … und wieder ohne Wunsch: sie hebt und neigt sich sofort wieder (kein Neuladen)', gehoben(wieder) && wieder.neigung > 0.1, wieder);
  await ctx.close();

  ({ ctx, P } = await seite({ stand, vorlieben: { ziehBewegung: false } }));
  const alt = await ziehen(P);
  await einstOeffnen(P, 'board');
  await P.locator('[data-einrasten="aus"]').click(); await P.waitForTimeout(500);   // irgendeine Vorliebe ändern → die Datei wird neu geschrieben
  const v = await vorliebenVon(P);
  pruefe('C4 die alte Vorliebe „Bewegung beim Ziehen aus" zählt nicht mehr: die Karte hebt sich; das Feld wird nicht mehr mitgeschrieben', gehoben(alt) && !('ziehBewegung' in v) && v.gridSnap === false, { alt, v: Object.keys(v).join(',') });
  await ctx.close();

  ({ ctx, P } = await seite({ stand, vorlieben: { ziehBewegung: true }, kontext: { reducedMotion: 'reduce' } }));
  const vonAnfang = await ziehen(P);
  pruefe('C5 System mit „wenig Bewegung" von Anfang an: die Karte ruht – auch mit der alten Vorliebe „an"', ruhig(vonAnfang), vonAnfang);
  // Ruhig heißt: nichts hebt, neigt oder federt sich. Was eine Funktion ist, bleibt: Nachbarn machen weiter Platz
  // (ohne Schwung, m485 W) und Stillhalten legt die Karte auf die andere (m504 G).
  {
    const lagen = () => P.evaluate(() => Object.fromEntries(JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }])));
    await P.mouse.click(1420, 880); await P.waitForTimeout(200);
    const l0 = await lagen();
    const a0 = await rahmen(P, 'a'); const b0 = await rahmen(P, 'b');
    const z = a0.w / 200;
    const g = await griff(P, 'a');
    await P.mouse.move(g[0], g[1]); await P.mouse.down();
    await P.mouse.move(g[0] + 4, g[1] + 1, { steps: 2 });
    const bUnterwegs = [];
    for (let i = 1; i <= 10; i += 1) { await P.mouse.move(g[0] + ((b0.x - a0.x) + 50 * z) * (i / 10), g[1] + 30 * z * (i / 10)); await P.waitForTimeout(20); const r = await rahmen(P, 'b'); bUnterwegs.push(Math.hypot(r.x - b0.x, r.y - b0.y)); }
    let ziel = false;
    try { await P.waitForFunction(() => !!document.querySelector('.react-flow__node[data-id="b"][data-stapel-ziel]'), null, { timeout: 6000 }); ziel = true; } catch { /* bleibt false */ }
    await P.waitForTimeout(350);   // das Ziel gleitet kurz (0,12 s) an seinen Platz zurück
    const bStill = await rahmen(P, 'b');
    const linie = await P.evaluate(() => { const c = getComputedStyle(document.querySelector('.react-flow__node[data-id="b"]')); return `${c.outlineStyle} ${parseFloat(c.outlineWidth) > 0}`; });
    await P.mouse.up();
    let l1 = await lagen();
    for (let i = 0; i < 40 && !(l1.a.x === l0.b.x + 26 && l1.a.y === l0.b.y + 46); i += 1) { await P.waitForTimeout(150); l1 = await lagen(); }
    pruefe('C6 … dabei macht die Karte darunter weiter Platz und kehrt zum Stapeln an ihren Platz zurück (Funktion bleibt, nur ohne Schwung)', Math.max(...bUnterwegs) > 20 * z && Math.hypot(bStill.x - b0.x, bStill.y - b0.y) < 1 && l1.b.x === l0.b.x && l1.b.y === l0.b.y && l1.c.x === l0.c.x && l1.c.y === l0.c.y, { bUnterwegs: Math.max(...bUnterwegs), bStill: Math.hypot(bStill.x - b0.x, bStill.y - b0.y), l0, l1 });
    pruefe('C7 … Stapeln durch Stillhalten bleibt: das Ziel ist gestrichelt umrandet, die Karte liegt danach darauf', ziel && linie === 'dashed true' && l1.a.x === l0.b.x + 26 && l1.a.y === l0.b.y + 46, { ziel, linie, l0, l1 });
  }
  await ctx.close();
}

// ══ D: Ein Schalter für Bilder und Dokumente ═══════════════════════
console.log('\n════ D: Suche – ein Schalter, Übernahme alter Stände ════');
{
  const hilfsseite = await browser.newPage();
  const BILD = await hilfsseite.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 200;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#111'; g.font = 'bold 56px sans-serif'; g.fillText('Rechnungsnummer 4711', 40, 120);
    return c.toDataURL('image/png');
  });
  await hilfsseite.close();
  const text = Buffer.from('Einkauf\nDas Kassenbuch liegt im Schrank.\n');
  const stand = huelle([
    { id: 'bild', type: 'image', position: { x: 60, y: 60 }, width: 360, data: { src: BILD, name: 'Beleg.png' } },
    { id: 'dok', type: 'file', position: { x: 520, y: 60 }, width: 260, data: { name: 'notizen.txt', mime: 'text/plain', size: text.length, dataUrl: `data:text/plain;base64,${text.toString('base64')}` } },
  ], { stand: { cardFocus: false } });
  const imDokument = async (P) => {
    if (!(await P.locator('.search-box').count())) { await P.keyboard.press('Control+k'); await P.waitForSelector('.search-box input'); }
    await P.fill('.search-box input', ''); await P.fill('.search-box input', 'Kassenbuch'); await P.waitForTimeout(200);
    const marken = await P.evaluate(() => [...document.querySelectorAll('.search-hit')].map((h) => h.querySelector('[data-taste="treffer-im-dokument"]')?.textContent ?? '').filter(Boolean));
    await P.keyboard.press('Escape'); await P.waitForTimeout(150);
    return marken.length > 0;
  };
  const bildMenue = async (P) => {
    await P.mouse.click(1400, 860); await P.waitForTimeout(150);
    const box = await P.locator('.react-flow__node[data-id="bild"]').boundingBox();
    await P.mouse.click(box.x + box.width / 2, box.y + box.height / 2); await P.waitForTimeout(400);
    await werkzeugeHolen(P);
    await P.locator('.sel-toolbar button[aria-label="Mehr"]').first().click(); await P.waitForTimeout(350);
    const eintraege = await P.locator('[data-taste^="bild-text"]').evaluateAll((es) => es.map((e) => e.dataset.taste));
    await P.keyboard.press('Escape'); await P.waitForTimeout(150);
    await P.mouse.click(1400, 860); await P.waitForTimeout(150);
    return eintraege;
  };
  const engine = (anfragen) => anfragen.filter((u) => /ocrEngine|\/ocr\/|tesseract/i.test(u)).length;
  const schalterLage = async (P) => {
    await einstOeffnen(P, 'suche'); await P.waitForTimeout(250);
    const lage = { an: await P.locator('input[data-taste="inhalt-suche-an"]').isChecked(), zahl: await P.locator('#einst-inhalt-suche input[role="switch"]').count(), kopf: (await P.locator('#einst-kopf-suche .einst-kopf-stand').innerText()).trim() };
    await P.keyboard.press('Escape'); await P.waitForTimeout(250);
    return lage;
  };
  // die vier Stände von vor M564: je ein eigener Schlüssel für Bilder und Dokumente („aus" oder nichts/„an")
  const FAELLE = [
    ['beide an (nichts gespeichert)', {}, true],
    ['Bilder aus, Dokumente an', { 'pixinotes-bildtext': 'aus', 'pixinotes-dokumentsuche': 'an' }, true],
    ['Bilder an, Dokumente aus', { 'pixinotes-bildtext': 'an', 'pixinotes-dokumentsuche': 'aus' }, true],
    ['beide aus', { 'pixinotes-bildtext': 'aus', 'pixinotes-dokumentsuche': 'aus' }, false],
  ];
  let n = 0;
  for (const [name, lokal, soll] of FAELLE) {
    n += 1;
    const { ctx, P, anfragen } = await seite({ stand, lokal });
    const lage = await schalterLage(P);
    const gelesen = soll
      ? await warteBis(P, () => imDokument(P), 30000, 600)
      : (await P.waitForTimeout(7000), await imDokument(P));
    const menue = await bildMenue(P);
    const ocr = soll ? await warteBis(P, async () => engine(anfragen) > 0, 30000, 500) : engine(anfragen) > 0;
    pruefe(`D${n} früher „${name}" → der eine Schalter steht auf ${soll ? 'an' : 'aus'} (Kopf: „${lage.kopf}")`, lage.an === soll && lage.zahl === 2 && (soll ? /Bilder und Dokumente/.test(lage.kopf) : /Nur Text/.test(lage.kopf)), lage);
    pruefe(`D${n}b … und es wirkt für beides: ${soll ? 'Treffer im Dokument, das Bild-Menü bietet die Erkennung, die Texterkennung läuft an' : 'kein Treffer im Dokument, kein Eintrag im Bild-Menü, keine Texterkennung geladen'}`,
      soll ? gelesen && menue.length >= 1 && ocr : !gelesen && menue.length === 0 && !ocr, { gelesen, menue, ocr });
    if (!soll) {
      // aus → an, ohne Neuladen: beide Schlüssel, Dokument wird gelesen, das Bild-Menü ist wieder da
      await einstOeffnen(P, 'suche');
      await P.locator('input[data-taste="inhalt-suche-an"]').check(); await P.waitForTimeout(300);
      const kopf = (await P.locator('#einst-kopf-suche .einst-kopf-stand').innerText()).trim();
      const schluessel = await P.evaluate(() => [localStorage.getItem('pixinotes-bildtext'), localStorage.getItem('pixinotes-dokumentsuche')].join('/'));
      await P.keyboard.press('Escape'); await P.waitForTimeout(250);
      const wiederDa = await warteBis(P, () => imDokument(P), 30000, 600);
      pruefe('D5 der Schalter schaltet beides wieder an – ohne Neuladen: Dokument gefunden, Bild-Menü da, Kopf nennt „Bilder und Dokumente"', schluessel === 'an/an' && /Bilder und Dokumente/.test(kopf) && wiederDa && (await bildMenue(P)).length >= 1, { schluessel, kopf, wiederDa });
      await einstOeffnen(P, 'suche');
      await P.locator('input[data-taste="inhalt-suche-an"]').uncheck(); await P.waitForTimeout(300);
      const aus = await P.evaluate(() => [localStorage.getItem('pixinotes-bildtext'), localStorage.getItem('pixinotes-dokumentsuche')].join('/'));
      await P.locator('.einst').screenshot({ path: `${SD}/m564-d-suche.png` });
      await P.keyboard.press('Escape'); await P.waitForTimeout(250);
      const weg = await warteBis(P, async () => !(await imDokument(P)), 10000, 500);
      // (ein Bild, dessen Text inzwischen erkannt ist, behält „Text im Bild kopieren" – wie vor M564; neu erkennen bietet es nicht mehr an)
      const danach = await bildMenue(P);
      pruefe('D6 … und beides wieder ab: kein Treffer im Dokument mehr, das Bild-Menü bietet kein Erkennen mehr an', aus === 'aus/aus' && weg && !danach.includes('bild-text-erkennen'), { aus, weg, danach });
    }
    await ctx.close();
  }
}

// ══ E: Handschrift ═════════════════════════════════════════════════
console.log('\n════ E: Handschrift – online nur ohne Browser-Erkennung, KI folgt der Einrichtung ════');
{
  /** Nachgestellte Handwriting Recognition API des Browsers: liefert `antwort` (Lesarten) */
  const BROWSER_KANN = ({ antwort }) => {
    window.__hw = { aufrufe: 0 };
    window.HandwritingStroke = class { constructor() { this.p = []; } addPoint(p) { this.p.push(p); } };
    navigator.createHandwritingRecognizer = async () => ({
      startDrawing() { const st = []; return { addStroke(s) { st.push(s); }, async getPrediction() { window.__hw.aufrufe += 1; return antwort.map((text) => ({ text })); } }; },
      finish() {},
    });
  };
  const karten = [
    { id: 'n1', type: 'note', width: 300, height: 170, position: { x: -600, y: -400 }, data: { color: 'yellow', blocks: [
      { id: 'b-titel', type: 'paragraph', content: 'Einkauf Wochenende' }, { id: 'b-brot', type: 'checkListItem', content: 'Brot' }, { id: 'b-butter', type: 'checkListItem', content: 'Butter' },
    ] } },
    notiz('n2', -150, -400, 'Kurze Idee', 'sky'),
  ];
  const stift = { stiftZeichnet: true };
  const werkzeug = async (P, name) => {
    await P.locator('.dock [aria-label="Zeichnen"]').click(); await P.waitForTimeout(250);
    await P.locator('.dock-menu-draw button', { hasText: name }).click(); await P.waitForTimeout(250);
  };
  const zug = (P, punkte, id) => P.evaluate(async ({ punkte, id }) => {
    const mk = (typ, [x, y], extra = {}) => new PointerEvent(typ, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'pen', isPrimary: true, clientX: x, clientY: y, pressure: 0.5, buttons: 1, button: 0, ...extra });
    const start = document.elementFromPoint(punkte[0][0], punkte[0][1]) ?? document.body;
    start.dispatchEvent(mk('pointerdown', punkte[0]));
    for (const pt of punkte.slice(1)) { start.dispatchEvent(mk('pointermove', pt)); await new Promise((r) => setTimeout(r, 8)); }
    start.dispatchEvent(mk('pointerup', punkte[punkte.length - 1], { buttons: 0 }));
  }, { punkte, id });
  const schreiben = async (P, x0, y0, amp = 14) => {
    for (let k = 0; k < 3; k += 1) { await zug(P, Array.from({ length: 18 }, (_, i) => [x0 + k * 60 + i * 3, y0 + Math.sin(i / 1.7) * amp + (i % 3) * 2]), 11 + k); await P.waitForTimeout(120); }
  };
  const chip = async (P) => { const c = P.locator('.schrift-vorschlag button.vorschlag-text'); return (await c.count()) ? (await c.first().textContent()).replace(/^…/, '').trim() : null; };
  const zeileOnline = (P) => P.locator('#einst-inhalt-schreiben .einst-zeile', { hasText: 'Handschrift online erkennen' }).count();
  const lokalStift = { 'pixinotes-stift': '1' };

  // E1/E2: die Zeile je nach Fähigkeit des Browsers
  let { ctx, P } = await seite({ stand: huelle(karten) });
  await einstOeffnen(P, 'schreiben'); await P.waitForTimeout(250);
  const ohne = { kann: await P.evaluate(() => typeof navigator.createHandwritingRecognizer === 'function'), zeile: await zeileOnline(P), schalter: await P.locator('input[data-taste="handschrift-online"][role="switch"]').count(), satz: await P.locator('#einst-inhalt-schreiben .einst-zeile', { hasText: 'Handschrift online erkennen' }).innerText().catch(() => '') };
  pruefe('E1 der Browser erkennt Schrift nicht selbst: „Handschrift online erkennen" steht als Schalter da und sagt, dass die Striche an Google gehen', !ohne.kann && ohne.zeile === 1 && ohne.schalter === 1 && /an Google/.test(ohne.satz), ohne);
  await P.locator('.einst').screenshot({ path: `${SD}/m564-e-schreiben-ohne.png` });
  await ctx.close();

  ({ ctx, P } = await seite({ stand: huelle(karten), vorlieben: { ...stift, handschriftOnline: true }, lokal: lokalStift, vorab: [[BROWSER_KANN, { antwort: ['hallo welt', 'hallo wett'] }]] }));
  let google = 0;
  await ctx.route('https://inputtools.google.com/**', (route) => { google += 1; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['SUCCESS', [['', ['falsch von Google'], [], {}]]]) }); });
  await einstOeffnen(P, 'schreiben'); await P.waitForTimeout(250);
  const mit = { kann: await P.evaluate(() => typeof navigator.createHandwritingRecognizer === 'function'), zeile: await zeileOnline(P), taste: await P.locator('[data-taste="handschrift-online"]').count(), namen: (await zeilenNamen(P, 'schreiben')).join(' · ') };
  await P.locator('[data-taste="einst-suche"]').fill('online'); await P.waitForTimeout(200);
  const gefunden = await P.locator('.einst-bereich').count();
  await P.locator('[data-taste="einst-suche"]').fill(''); await P.waitForTimeout(200);
  pruefe('E2 der Browser erkennt Schrift selbst: die Zeile gibt es nicht – auch nicht mit früher eingeschaltetem Opt-in, auch nicht über die Suche im Fenster', mit.kann && mit.zeile === 0 && mit.taste === 0 && mit.namen === 'Rechtschreibung prüfen · Handschrift vorschlagen' && gefunden === 0, { ...mit, gefunden });
  await P.locator('.einst').screenshot({ path: `${SD}/m564-e-schreiben-mit.png` });
  await P.keyboard.press('Escape'); await P.waitForTimeout(250);
  await werkzeug(P, 'Stift');
  await schreiben(P, 900, 650);
  const vorschlag = await warteBis(P, () => chip(P), 6000);
  const aufrufe = await P.evaluate(() => window.__hw.aufrufe);
  pruefe('E3 … und benutzt wird nur die Erkennung des Browsers: Vorschlag aus dem Browser, kein Aufruf an Google (trotz altem Opt-in)', /^hallo welt$/i.test(vorschlag ?? '') && aufrufe >= 1 && google === 0, { vorschlag, aufrufe, google });
  await ctx.close();

  // E4: ohne Browser-Erkennung bleibt der Online-Weg wie er war (Opt-in → Google)
  ({ ctx, P } = await seite({ stand: huelle(karten), vorlieben: { ...stift, handschriftOnline: true }, lokal: lokalStift }));
  google = 0;
  await ctx.route('https://inputtools.google.com/**', (route) => { google += 1; route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(['SUCCESS', [['', ['Einkaufen', 'Einkaufer'], [], { is_html_escaped: false }]]]) }); });
  await werkzeug(P, 'Stift');
  await schreiben(P, 900, 650);
  const online = await warteBis(P, () => chip(P), 6000);
  pruefe('E4 ohne Browser-Erkennung und mit Opt-in läuft die Erkennung wie bisher online', online === 'Einkaufen' && google >= 1, { online, google });
  await ctx.close();

  // E5: KI eingerichtet → sie verbessert, auch mit der alten Vorliebe „KI verbessert: aus"
  ({ ctx, P } = await seite({ stand: { ...huelle(karten), ai: KI }, vorlieben: { ...stift, handschriftKi: false }, lokal: lokalStift, vorab: [[BROWSER_KANN, { antwort: ['Butler kaufen', 'Butter kaufen'] }]] }));
  let ki = [];
  await ctx.route('https://text.pollinations.ai/openai', (route) => { ki.push(route.request().postData() ?? ''); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'Butter kaufen' } }] }) }); });
  await werkzeug(P, 'Stift');
  let karte = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
  await schreiben(P, karte.x + 20, karte.y + karte.height - 22, 6);
  const verbessert = await warteBis(P, async () => ((await chip(P)) === 'Butter kaufen' ? 'Butter kaufen' : null), 8000) ?? await chip(P);
  await P.keyboard.press('Escape'); await P.waitForTimeout(300);
  await einstOeffnen(P, 'schreiben'); await P.waitForTimeout(250);
  const kiSchalter = await P.locator('[data-taste="handschrift-ki"]').count();
  await P.locator('[data-taste="handschrift-auto"]').uncheck(); await P.waitForTimeout(400);
  const vKi = await vorliebenVon(P);
  pruefe('E5 mit eingerichteter KI verbessert sie die Erkennung („Butler" → „Butter") – ohne Schalter, auch mit der alten Vorliebe „aus"; das Feld wird nicht mehr mitgeschrieben',
    verbessert === 'Butter kaufen' && ki.length === 1 && /Erkannter Text/.test(ki[0]) && kiSchalter === 0 && !('handschriftKi' in vKi) && vKi.handschriftAuto === false, { verbessert, anfragen: ki.length, kiSchalter, v: Object.keys(vKi).join(',') });
  await ctx.close();

  // E6: keine KI eingerichtet → Rohtext, keine Anfrage
  ({ ctx, P } = await seite({ stand: huelle(karten), vorlieben: { ...stift, handschriftKi: true }, lokal: lokalStift, vorab: [[BROWSER_KANN, { antwort: ['Butler kaufen', 'Butter kaufen'] }]] }));
  ki = [];
  await ctx.route('https://text.pollinations.ai/**', (route) => { ki.push(route.request().url()); route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: 'Butter kaufen' } }] }) }); });
  await werkzeug(P, 'Stift');
  karte = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
  await schreiben(P, karte.x + 20, karte.y + karte.height - 22, 6);
  const roh = await warteBis(P, () => chip(P), 6000);
  await P.waitForTimeout(1200);
  pruefe('E6 ohne eingerichtete KI bleibt der Rohtext des Erkenners, es geht keine Anfrage an eine KI', roh === 'Butler kaufen' && (await chip(P)) === 'Butler kaufen' && ki.length === 0, { roh, anfragen: ki.length });
  await ctx.close();
}

// ══ F: Betreiber-Felder ════════════════════════════════════════════
console.log('\n════ F: Betreiber-Felder nur, wenn der Build die Werte nicht mitbringt ════');
{
  const WERTE = { VITE_SUPABASE_URL: 'https://betreiber.example', VITE_SUPABASE_ANON_KEY: 'anon-aus-dem-bau', VITE_GOOGLE_CLIENT_ID: 'bau-google.apps.googleusercontent.com', VITE_MS_CLIENT_ID: 'bau-ms-app-id', VITE_MS_TENANT: 'bau-tenant' };
  const ALLE_NAMEN = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_GOOGLE_CLIENT_ID', 'VITE_MS_CLIENT_ID', 'VITE_MS_TENANT'];
  const wegwerf = mkdtempSync(path.join(tmpdir(), 'pn-m564-'));
  /** Die App noch einmal bauen – mit genau diesen Betreiber-Variablen (alle anderen ausdrücklich leer) */
  const bauen = (name, werte) => {
    const ziel = path.join(wegwerf, name);
    const env = { ...process.env };
    for (const k of ALLE_NAMEN) env[k] = werte[k] ?? '';
    const lauf = spawnSync(process.execPath, [path.join(__repo, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', ziel, '--emptyOutDir', '--logLevel', 'error'], { cwd: __repo, env, encoding: 'utf8' });
    if (lauf.status !== 0) console.log('    Bau fehlgeschlagen:', (lauf.stderr || lauf.stdout || '').slice(-600));
    return lauf.status === 0 && existsSync(path.join(ziel, 'index.html')) ? ziel : null;
  };
  const t0 = Date.now();
  const bauAlle = bauen('alle', WERTE);
  const bauTeil = bauen('teil', { VITE_SUPABASE_URL: WERTE.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: WERTE.VITE_SUPABASE_ANON_KEY, VITE_GOOGLE_CLIENT_ID: WERTE.VITE_GOOGLE_CLIENT_ID });
  pruefe(`F0 zwei Bauten mit Betreiber-Variablen stehen (${Math.round((Date.now() - t0) / 1000)} s)`, !!bauAlle && !!bauTeil);
  const alle = bauAlle ? await server(bauAlle, 0) : null;
  const teil = bauTeil ? await server(bauTeil, 0) : null;

  const FELDER = '[data-taste="sb-url"], [data-taste="sb-key"], input[data-taste="konto-gid"], input[data-taste="konto-msid"], input[data-taste="konto-tenant"], input[data-taste="ms-app-id"], input[data-taste="ms-tenant"]';
  /** Was die Einstellungen zum Betreiber zeigen: Synchronisation (Weg „Konto") und Konten & Kalender */
  const bild = async (P) => {
    await einstOeffnen(P, 'sync', 'konten');
    await syncWeg(P, 'Konto');
    await P.waitForTimeout(500);
    return P.evaluate((felder) => {
      const da = (s) => document.querySelectorAll(s).length;
      const auf = document.querySelector('[data-taste="konto-betreiber"]');
      if (auf) auf.open = true;
      document.querySelectorAll('[data-taste="google-betreiber"], [data-taste="ms-betreiber"]').forEach((d) => { d.open = true; });
      const namen = (wurzel) => [...(wurzel?.querySelectorAll('.einst-zeile .einst-name') ?? [])].map((n) => n.textContent.trim());
      return {
        syncAufklapper: da('[data-taste="konto-betreiber"]'), syncFelder: namen(auf), variablen: [...(auf?.querySelectorAll('.einst-notiz code') ?? [])].map((c) => c.textContent).filter((t) => /^VITE_/.test(t)),
        mail: da('[data-taste="konto-mail"]'), googleKnopf: !document.querySelector('[data-taste="konto-google"]')?.disabled, msKnopf: !document.querySelector('[data-taste="konto-ms"]')?.disabled,
        kontenGoogle: da('[data-taste="google-betreiber"]'), kontenMs: da('[data-taste="ms-betreiber"]'), kontenMsFelder: namen(document.querySelector('[data-taste="ms-betreiber"]')),
        googleStand: document.querySelector('#einst-inhalt-konten [data-taste^="google-"]')?.dataset.taste, msStand: document.querySelector('#einst-inhalt-konten [data-taste^="ms-"]')?.dataset.taste,
        felder: da(felder), fuerBetreiber: [...document.querySelectorAll('#einst-inhalt-sync summary, #einst-inhalt-konten summary')].map((s) => s.textContent.trim()).filter((t) => /Betreiber/.test(t)),
        msWert: document.querySelector('input[data-taste="ms-app-id"]')?.value ?? null,
      };
    }, FELDER);
  };
  /** „Mit Microsoft verbinden" (Konten & Kalender): welche Adresse öffnet die Anmeldung? */
  const POPUP = () => { window.__auf = []; window.open = (u) => { window.__auf.push(String(u)); return null; }; };
  const msAnmeldung = async (P) => {
    await P.locator('[data-taste="ms-oeffnen"]').click();
    await P.locator('[data-taste="ms-verbinden"]').click();
    await warteBis(P, () => P.evaluate(() => window.__auf.length > 0), 5000);
    const u = await P.evaluate(() => window.__auf[0] ?? '');
    if (!u) return null;
    const a = new URL(u);
    return { tenant: a.pathname.split('/')[1], client: a.searchParams.get('client_id') };
  };
  const host = (fremd, h) => fremd.filter((u) => u.startsWith(h)).length;

  // F1: der Prüf-Bau ohne Werte
  {
    const { ctx, P } = await seite({ vorab: [[POPUP]] });
    const b = await bild(P);
    pruefe('F1 Build ohne Werte: der Aufklapper „Für Betreiber" zeigt alle fünf Felder und nennt die vier Variablen', b.syncAufklapper === 1 && b.syncFelder.join('|') === 'Supabase-URL|Anon-Key|Google Client-ID|Microsoft App-ID|Tenant'
      && b.variablen.join(',') === 'VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY,VITE_GOOGLE_CLIENT_ID,VITE_MS_CLIENT_ID' && b.mail === 0 && !b.googleKnopf && !b.msKnopf, b);
    pruefe('F2 … Konten & Kalender: beide „noch nicht eingerichtet", je ein Aufklapper „Für Betreiber" (Microsoft mit App-ID und Tenant)', b.kontenGoogle === 1 && b.kontenMs === 1 && b.kontenMsFelder.join('|') === 'App-ID (Client)|Tenant (optional)' && b.googleStand === 'google-nicht-eingerichtet' && b.msStand === 'ms-nicht-eingerichtet', b);
    await P.locator('.einst').screenshot({ path: `${SD}/m564-f-ohne.png` });
    await ctx.close();
  }
  // F3/F4: der Build bringt alles mit
  if (alle) {
    const { ctx, P, fremd } = await seite({ url: alle.url, vorab: [[POPUP]] });
    const b = await bild(P);
    pruefe('F3 Build mit allen Werten: kein Aufklapper „Für Betreiber", kein einziges Betreiber-Feld – weder in der Synchronisation noch bei den Konten', b.syncAufklapper === 0 && b.kontenGoogle === 0 && b.kontenMs === 0 && b.felder === 0 && b.fuerBetreiber.length === 0, b);
    const anm = await msAnmeldung(P);
    pruefe('F4 … die Werte des Builds gelten: E-Mail-Anmeldung da, Google und Microsoft „Nicht verbunden" mit Knopf, das Konto-Backend des Builds wird gefragt, Microsoft meldet mit App-ID und Tenant des Builds an',
      b.mail === 1 && b.googleKnopf && b.msKnopf && b.googleStand === 'google-stand' && b.msStand === 'ms-stand' && host(fremd, WERTE.VITE_SUPABASE_URL) >= 1 && anm?.client === WERTE.VITE_MS_CLIENT_ID && anm?.tenant === WERTE.VITE_MS_TENANT, { b, anm, backend: host(fremd, WERTE.VITE_SUPABASE_URL) });
    await P.locator('.einst').screenshot({ path: `${SD}/m564-f-alle.png` });
    await ctx.close();
  }
  // F5: der Build bringt nur Supabase und Google mit
  if (teil) {
    const { ctx, P } = await seite({ url: teil.url, vorab: [[POPUP]] });
    const b = await bild(P);
    pruefe('F5 Build nur mit Supabase und Google: der Aufklapper zeigt allein die Microsoft-Felder und nennt allein VITE_MS_CLIENT_ID', b.syncAufklapper === 1 && b.syncFelder.join('|') === 'Microsoft App-ID|Tenant' && b.variablen.join(',') === 'VITE_MS_CLIENT_ID' && b.mail === 1 && b.googleKnopf && !b.msKnopf, b);
    pruefe('F6 … Konten & Kalender: Google ohne Aufklapper (Knopf „Verbinden"), Microsoft mit Aufklapper', b.kontenGoogle === 0 && b.kontenMs === 1 && b.googleStand === 'google-stand' && b.msStand === 'ms-nicht-eingerichtet', b);
    await ctx.close();
  }
  // F7–F9: früher von Hand eingetragene Werte gelten weiter
  const ALT = { 'pixinotes-supabase': { url: 'https://frueher.example', key: 'anon-von-hand' }, 'pixinotes-cal-accounts': { google: { clientId: 'hand-google.apps.googleusercontent.com' }, ms: { clientId: 'hand-ms-app-id', tenant: 'hand-tenant' } } };
  {
    const { ctx, P, fremd } = await seite({ lokal: ALT, vorab: [[POPUP]] });
    const b = await bild(P);
    const anm = await msAnmeldung(P);
    pruefe('F7 Build ohne Werte, aber früher eingetragen: Backend und IDs gelten – E-Mail-Anmeldung da, das eingetragene Backend wird gefragt, Google- und Microsoft-Knopf bedienbar, kein Aufklapper in der Synchronisation (nichts fehlt)',
      b.mail === 1 && host(fremd, 'https://frueher.example') >= 1 && b.googleKnopf && b.msKnopf && b.syncAufklapper === 0, { b, backend: host(fremd, 'https://frueher.example') });
    pruefe('F8 … Konten & Kalender: „Nicht verbunden" mit Knopf; Microsoft meldet mit der eingetragenen App-ID und dem eingetragenen Tenant an; die Felder bleiben erreichbar (der Build bringt sie nicht mit) und zeigen den Wert',
      b.googleStand === 'google-stand' && b.msStand === 'ms-stand' && anm?.client === 'hand-ms-app-id' && anm?.tenant === 'hand-tenant' && b.kontenGoogle === 1 && b.kontenMs === 1 && b.msWert === 'hand-ms-app-id', { b, anm });
    await ctx.close();
  }
  if (alle) {
    const { ctx, P, fremd } = await seite({ url: alle.url, lokal: ALT, vorab: [[POPUP]] });
    const b = await bild(P);
    const anm = await msAnmeldung(P);
    pruefe('F9 Build mit allen Werten UND früher eingetragen: die Reihenfolge ist wie vorher – beim Konto-Backend gilt der Build, bei den Kalender-Konten die eingetragene App-ID samt Tenant; Felder zeigt niemand',
      host(fremd, WERTE.VITE_SUPABASE_URL) >= 1 && host(fremd, 'https://frueher.example') === 0 && anm?.client === 'hand-ms-app-id' && anm?.tenant === 'hand-tenant' && b.felder === 0 && b.syncAufklapper === 0 && b.kontenGoogle === 0 && b.kontenMs === 0, { b, anm, bau: host(fremd, WERTE.VITE_SUPABASE_URL), hand: host(fremd, 'https://frueher.example') });
    await ctx.close();
  }
  alle?.s.close(); teil?.s.close();
  rmSync(wegwerf, { recursive: true, force: true });
}

// ══ G: Anzeigegröße ════════════════════════════════════════════════
console.log('\n════ G: Anzeigegröße am Telefon und 175 % am Desktop ════');
{
  /** Was im Fenster der Einstellungen steht – alles in den Koordinaten des Fensters gemessen */
  const messen = (P) => P.evaluate(() => {
    const einst = document.querySelector('.einst');
    const f = einst.getBoundingClientRect();
    const r = (el) => el.getBoundingClientRect();
    const sichtbar = (el) => { const b = r(el); return b.width > 0 && b.height > 0; };
    const zeilen = (el) => { const bereich = document.createRange(); bereich.selectNodeContents(el); return new Set([...bereich.getClientRects()].filter((q) => q.width > 0.5).map((q) => Math.round(q.top))).size; };
    // Kopf des Fensters
    const titel = r(einst.querySelector('.einst-kopfleiste h2')); const zu = r(einst.querySelector('.modal-x')); const such = r(einst.querySelector('.einst-suche'));
    const kopf = {
      eineZeile: Math.abs((titel.top + titel.bottom) / 2 - (zu.top + zu.bottom) / 2) < 8 && titel.right <= zu.left + 1,
      suchDarunter: such.top >= titel.bottom - 1, suchDaneben: such.left >= titel.right - 1 && such.right <= zu.left + 1 && such.top < titel.bottom,
      suchBreite: Math.round((such.width / f.width) * 100), titelZeilen: zeilen(einst.querySelector('.einst-kopfleiste h2')),
    };
    // Segmente
    const segmente = [...einst.querySelectorAll('.seg')].filter(sichtbar).map((s) => {
      const k = [...s.querySelectorAll('button')].map((b) => ({ top: Math.round(r(b).top), w: r(b).width, h: r(b).height, zeilen: zeilen(b), text: b.textContent.trim(), quer: b.scrollWidth - b.clientWidth }));
      const reihen = [...new Set(k.map((x) => x.top))].length;
      const zeile = s.closest('.einst-zeile');
      const innen = zeile ? r(zeile).width - parseFloat(getComputedStyle(zeile).paddingLeft) - parseFloat(getComputedStyle(zeile).paddingRight) : 0;
      return {
        name: s.dataset.taste ?? s.className, teile: k.length, reihen, umbruch: k.filter((x) => x.zeilen > 1 || x.quer > 1).map((x) => x.text),
        breiten: k.map((x) => Math.round(x.w * 10) / 10), spanne: Math.round((Math.max(...k.map((x) => x.w)) - Math.min(...k.map((x) => x.w))) * 10) / 10,
        hoehen: [...new Set(k.map((x) => Math.round(x.h)))], anteil: innen ? Math.round((r(s).width / innen) * 100) : 0,
      };
    });
    // Farbpunkte
    const punkte = [...einst.querySelectorAll('.accent-swatch')].filter(sichtbar).map((p) => ({ top: Math.round(r(p).top), w: Math.round(r(p).width), h: Math.round(r(p).height), rechts: r(p).right }));
    // nichts ragt hinaus
    const raus = [...einst.querySelectorAll('.einst-zeile, .einst-name, .einst-hinweis, .einst-notiz, .seg, .seg button, .einst-knopf, .einst-auswahl, .einst-feld, .einst-schalter, .einst-kopf, .einst-kopf-titel, .einst-kopf-stand, .accent-swatch, .einst-suche, .modal-x, .einst-kopfleiste h2')]
      .filter((el) => sichtbar(el) && (r(el).right > f.right + 1 || r(el).left < f.left - 1)).map((el) => `${el.className}:${Math.round(r(el).right - f.right)}`);
    // Texte, die in ihrem Kasten abgeschnitten sind (ohne Auslassungspunkte)
    const abgeschnitten = [...einst.querySelectorAll('.einst-name, .einst-hinweis, .einst-knopf, .seg button, .einst-kopf-titel')].filter((el) => sichtbar(el) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis').map((el) => el.textContent.trim().slice(0, 30));
    // Stand in den Kopfzeilen der Bereiche
    const staende = [...einst.querySelectorAll('.einst-kopf')].filter((k) => k.querySelector('.einst-kopf-stand')).map((k) => {
      const t = r(k.querySelector('.einst-kopf-titel')); const s = k.querySelector('.einst-kopf-stand'); const sr = r(s);
      const ueberlappt = !(sr.left >= t.right - 1 || sr.top >= t.bottom - 1 || sr.bottom <= t.top + 1);
      return { bereich: k.id.replace('einst-kopf-', ''), text: s.textContent.trim(), unter: sr.top >= t.bottom - 1, ueberlappt, ganz: s.scrollWidth <= s.clientWidth + 1, punkte: getComputedStyle(s).textOverflow === 'ellipsis', zeilen: zeilen(s), imKopf: sr.right <= r(k).right + 1 && sr.left >= r(k).left - 1 };
    });
    const liste = einst.querySelector('.einst-liste');
    return { breite: Math.round(f.width), fenster: window.innerWidth, quer: liste.scrollWidth - liste.clientWidth, seite: document.documentElement.scrollWidth - document.documentElement.clientWidth, kopf, segmente, punkte, raus, abgeschnitten, staende };
  });
  /** Schrift und Ränder über die ganze Liste: Der Scan zählt nur, was im Bild steht – also Stück für Stück rollen */
  const kontraste = async (P) => {
    const schrift = new Map(); const rand = new Map();
    const hoehe = await P.evaluate(() => { const l = document.querySelector('.einst-liste'); return { ganz: l.scrollHeight, sicht: l.clientHeight }; });
    for (let y = 0; y < hoehe.ganz; y += Math.max(80, Math.floor(hoehe.sicht * 0.8))) {
      await P.evaluate((oben) => { document.querySelector('.einst-liste').scrollTop = oben; }, y);
      await P.waitForTimeout(90);
      for (const t of await kontrastScan(P, '.einst', { alle: true })) schrift.set(`${t.pfad}|${t.text}`, t);
      for (const t of await randScan(P, '.einst', { alle: true })) rand.set(`${t.pfad}|${t.text}`, t);
    }
    await P.evaluate(() => { document.querySelector('.einst-liste').scrollTop = 0; });
    const zuSchwach = [...[...schrift.values()].filter((x) => x.v < 4.5), ...[...rand.values()].filter((x) => x.v < 3)].slice(0, 5).map((x) => `${x.v} „${x.text ?? ''}" ${x.pfad}`);
    return { schrift: schrift.size, rand: rand.size, zuSchwach };
  };
  const telefon = { hasTouch: true, isMobile: true };
  const FAELLE = [
    ['Telefon 100 %', 1, 390, 800, telefon, 'breit'], ['Telefon 115 %', 1.15, 390, 800, telefon, 'breit'], ['Telefon 130 %', 1.3, 390, 800, telefon, 'schmal'],
    ['Telefon 150 %', 1.5, 390, 800, telefon, 'schmal'], ['Telefon 175 %', 1.75, 390, 800, telefon, 'schmal'], ['Desktop 175 %', 1.75, 1440, 900, {}, 'desktop'],
  ];
  for (const [name, anzeige, breite, hoehe, kontext, art] of FAELLE) {
    const { ctx, P } = await seite({ vorlieben: { anzeige }, breite, hoehe, kontext, warteAuf: '.react-flow' });
    await einstAuf(P, ...BEREICHE);
    await P.locator('[data-taste="sync-verbinden"]').click();
    await P.waitForSelector('[data-taste="sync-formular"]');
    await P.waitForTimeout(400);
    const m = await messen(P);
    const kurz = name.replace(/\s/g, '').replace('%', '');
    // Kopf: am Desktop Titel · Suche · ✕ in einer Zeile; am Telefon mindestens Titel + ✕ in einer Zeile, die Suche daneben
    // oder in voller Breite darunter
    const kopfGut = m.kopf.eineZeile && m.kopf.titelZeilen === 1 && (art === 'schmal' ? m.kopf.suchDarunter && m.kopf.suchBreite >= 80 : m.kopf.suchDaneben || (m.kopf.suchDarunter && m.kopf.suchBreite >= 80));
    pruefe(`G ${name} · Kopf: Titel und Schließen in einer Zeile, die Suche ${art === 'schmal' ? 'in voller Breite darunter' : 'daneben'}`, kopfGut, m.kopf);
    // Segmente: nie ein Umbruch im Wort; alle Teile gleich breit und gleich hoch; am Telefon volle Breite; ein Segment mit
    // vier Teilen darf im engen Fenster zwei mal zwei stehen, sonst eine Reihe
    const segSchlecht = m.segmente.filter((s) => s.umbruch.length || s.hoehen.length !== 1
      || (art !== 'desktop' && (s.spanne > 1.5 || s.anteil < 97))
      || !(s.reihen === 1 || (art === 'schmal' && s.teile === 4 && s.reihen === 2)));
    pruefe(`G ${name} · Segmente (${m.segmente.length}): kein Umbruch, gleich hohe${art === 'desktop' ? '' : ' und gleich breite'} Teile${art === 'desktop' ? '' : ' über die volle Breite'}`, m.segmente.length >= 5 && segSchlecht.length === 0, segSchlecht.length ? segSchlecht : m.segmente.map((s) => `${s.name}:${s.teile}/${s.reihen}`));
    pruefe(`G ${name} · Farbpunkte: fünf in einer Zeile, rund`, m.punkte.length === 5 && new Set(m.punkte.map((p) => p.top)).size === 1 && m.punkte.every((p) => Math.abs(p.w - p.h) <= 1 && p.w >= 20), m.punkte);
    pruefe(`G ${name} · nichts ragt über den Rand, nichts rollt quer, kein Text ist abgeschnitten`, m.raus.length === 0 && m.quer <= 0 && m.seite <= 0 && m.abgeschnitten.length === 0, { raus: m.raus.slice(0, 6), quer: m.quer, seite: m.seite, abgeschnitten: m.abgeschnitten.slice(0, 6) });
    const standSchlecht = m.staende.filter((s) => s.ueberlappt || !s.imKopf || !(s.ganz || s.punkte) || (art === 'schmal' && !s.unter));
    pruefe(`G ${name} · der Stand der Kopfzeilen (${m.staende.length}) steht ${art === 'schmal' ? 'unter dem Titel' : 'neben dem Titel'}, überdeckt nichts und ist ganz zu lesen oder sauber gekürzt`, m.staende.length >= 6 && standSchlecht.length === 0, standSchlecht.length ? standSchlecht : m.staende.map((s) => `${s.bereich}:${s.ganz ? 'ganz' : '…'}`).join(' '));
    if (anzeige >= 1.5) {
      const k = await kontraste(P);
      pruefe(`G ${name} · Kontraste: ${k.schrift} Texte ≥ 4,5:1, ${k.rand} Ränder ≥ 3:1`, k.schrift > 80 && k.rand >= 8 && k.zuSchwach.length === 0, k.zuSchwach);
    }
    await P.screenshot({ path: `${SD}/m564-g-${kurz}.png` });
    await ctx.close();
  }
  // 175 % am Telefon in den beiden anderen Designs (Agency setzt Segmente und Ränder anders) und dunkel
  for (const [name, ui] of [['pix·el dunkel', { theme: 'dark', accent: 'blau', design: 'pixel' }], ['Agency hell', { theme: 'light', accent: 'blau', design: 'agency' }]]) {
    const { ctx, P } = await seite({ vorlieben: { anzeige: 1.75, ui }, breite: 390, hoehe: 800, kontext: telefon, warteAuf: '.react-flow' });
    await einstAuf(P, ...BEREICHE);
    await P.waitForTimeout(400);
    const m = await messen(P);
    const segSchlecht = m.segmente.filter((s) => s.umbruch.length || s.hoehen.length !== 1 || s.spanne > 1.5 || s.anteil < 97 || !(s.reihen === 1 || (s.teile === 4 && s.reihen === 2)));
    const k = await kontraste(P);
    pruefe(`G Telefon 175 % · ${name}: Kopf ruhig, Segmente ohne Umbruch, nichts ragt hinaus, Kontraste halten (${k.schrift} Texte, ${k.rand} Ränder)`, m.kopf.eineZeile && m.kopf.suchDarunter && segSchlecht.length === 0 && m.raus.length === 0 && m.quer <= 0 && m.abgeschnitten.length === 0 && k.schrift > 80 && k.rand >= 8 && k.zuSchwach.length === 0,
      { kopf: m.kopf, segSchlecht, raus: m.raus.slice(0, 5), abgeschnitten: m.abgeschnitten.slice(0, 5), k });
    await P.screenshot({ path: `${SD}/m564-g-Telefon175-${ui.design}.png` });
    await ctx.close();
  }
}

// ══ H: Texte ═══════════════════════════════════════════════════════
console.log('\n════ H: Hilfe, Wörterbuch, Notiz ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 „Was ist neu" nennt M564 – deutsch und englisch', /Einstellungen, zweite Runde \(M564\)/.test(hilfe) && /\(M564\)/.test(hilfeEn));
  const neu = ['Bilder und Dokumente durchsuchen', 'Bilder und Dokumente'];
  pruefe('H2 der neue Schalter und sein Stand stehen im englischen Wörterbuch', neu.every((t) => typeof en[t] === 'string' && en[t].length > 0), neu.filter((t) => !en[t]).join(', '));
  const weg = ['Pfeilschatten', 'Bewegung beim Ziehen', 'Text in Bildern', 'Inhalte von Dokumenten', 'KI verbessert Handschrift'];
  pruefe('H3 … die Namen der entfallenen Schalter nicht mehr', weg.every((t) => !(t in en)), weg.filter((t) => t in en).join(', '));
  pruefe('H4 die Meilenstein-Notiz liegt vor', existsSync(path.join(__repo, 'docs/meilensteine/M564-einstellungen-runde2.md')));
}

await browser.close();
haupt.s.close();
console.log(`\n${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad ? 1 : 0);
