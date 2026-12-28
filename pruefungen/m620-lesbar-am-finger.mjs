/**
 * M620 — Boards sind am Handy und Tablet auf den ersten Blick lesbar. Gemessen wird am Schirm: Schriftgröße in Bildpunkten,
 * Rechtecke, was unter dem Finger liegt, was sich beim Zoomen ändert.
 *
 *   T  Weiter Zoom (unter ~45 %): Jede Karte zeigt ihren Titel in 11 bis 16 Bildpunkten, kein Titel ragt über seine Karte,
 *      Bilder/Diagramme/Formen/Figuren bleiben frei, Karten ohne Titel nennen ihre Art; lesbare Schrift auf jeder Farbe;
 *      Vorleseprogramme lesen weiter die Karte; nicht in Aufnahmen und nicht in der Rahmen-Reise.
 *   Z  Zoomen: Während des Zugs rechnet kein Titel neu; an der Grenze treten alle sofort zurück; 200 Karten.
 *   R  Einpassen am Handy/Tablet: knapper Rand, nichts unter Kopfleiste oder Dock.
 *   F  Tablet: Kein Bedien-Element liegt über dem Text; Farbe der Notiz in der Auswahl-Leiste; der Griff ist leise, greift aber.
 *   W  Handy: Ein Tipp im weiten Zoom führt zur lesbaren Karte und zurück, auch mit zittrigem Finger auf der gewählten Karte.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m620`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5620 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M620_NUR ?? 'TZRFW';
const BILDER = process.env.M620_BILDER;   // Ordner für Bilder (nur zum Ansehen)
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

/* ═══════════════ Aufbau ═══════════════ */
const absatz = (id, text) => ({ id, type: 'paragraph', content: text });
const LANG = 'Ein Satz dazu, der die Karte füllt und am Telefon ohnehin niemand lesen kann.';
const nz = (id, x, y, titel, mehr = {}, w = 270, h = 180) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, ...(mehr.karte ?? {}),
  data: { color: mehr.color ?? 'white', ...(mehr.hex ? { hex: mehr.hex } : {}), blocks: titel === null ? [] : [{ id: `${id}h`, type: 'heading', props: { level: 2 }, content: titel }, absatz(`${id}t`, LANG), absatz(`${id}u`, LANG)] } });
const SVG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#7aa"/><circle cx="150" cy="100" r="60" fill="#fff"/></svg>')}`;
const heute = '2026-12-28';
/** Alle Arten auf einem Board, Raster 4 Spalten */
const ALLE = [
  nz('gelb', 0, 0, 'Willkommen im Projekt', { color: 'yellow' }),
  nz('weiss', 320, 0, 'Datenschutzbeauftragte'),
  nz('eigen', 640, 0, 'Dunkle eigene Farbe', { hex: '#1f3a5f' }),
  nz('leer', 960, 0, null),
  nz('schmal', 0, 220, 'Zuständigkeitsbereiche der Verwaltungsgemeinschaft', { color: 'mint' }, 200, 90),
  nz('schraeg', 320, 220, 'Schräg gelegt', { color: 'pink', karte: { winkel: 8 } }),
  nz('gross', 640, 220, 'Überschrift', { color: 'sky', karte: { fontSize: 'xl' } }),
  { ...nz('farblos', 1240, 440, 'Ohne Farbe'), data: { blocks: [{ id: 'fh', type: 'heading', props: { level: 2 }, content: 'Ohne Farbe' }] } },
  nz('winzig', 960, 220, 'Klein', {}, 200, 70),
  { id: 'mail', type: 'email', width: 320, height: 200, position: { x: 0, y: 440 }, data: { subject: 'Angebot für die Tagung im März', fromName: 'Sandra Beispiel', fromAddress: 's@example.org', text: LANG, date: `${heute}T08:00:00Z`, attachments: [] } },
  { id: 'kontakt', type: 'kontakt', width: 260, height: 170, position: { x: 360, y: 440 }, data: { name: 'Dr. Karoline Müller-Lüdenscheidt', telefone: [], emails: ['k@example.org'] } },
  { id: 'portal', type: 'portal', width: 220, height: 170, position: { x: 660, y: 440 }, data: { boardId: 'zwei' } },
  { id: 'form', type: 'shape', width: 170, height: 80, position: { x: 960, y: 440 }, data: { shape: 'process', text: 'Antrag prüfen', color: '#eef2ff' } },
  { id: 'kanban', type: 'kanban', width: 460, height: 320, position: { x: 0, y: 680 }, data: { title: 'Offene Punkte aus der Besprechung', cols: ['Offen', 'In Arbeit', 'Fertig'], items: [0, 1, 2, 3].map((i) => ({ id: `k${i}`, text: `Aufgabe ${i} mit etwas Text`, col: i % 3 })) } },
  { id: 'gantt', type: 'gantt', width: 560, height: 320, position: { x: 500, y: 680 }, data: { title: 'Zeitplan', rows: [{ id: 'r1', name: 'Planung', start: '2026-12-01', end: '2026-12-20' }, { id: 'r2', name: 'Bau', start: '2026-12-21', end: '2027-01-20' }] } },
  { id: 'kalender', type: 'calendar', width: 420, height: 320, position: { x: 0, y: 1040 }, data: { month: '2026-12' } },
  { id: 'tabelle', type: 'sheet', width: 420, height: 240, position: { x: 460, y: 1040 }, data: { title: 'Kosten', cells: { A1: 'Posten', B1: 'Euro' } } },
  { id: 'woche', type: 'week', width: 460, height: 320, position: { x: 920, y: 1040 }, data: { title: 'Meine Woche', entries: [] } },
  { id: 'bild', type: 'image', width: 260, height: 180, position: { x: 1120, y: 680 }, data: { src: SVG, name: 'foto.svg', titel: 'Urlaub' } },
  { id: 'diagramm', type: 'mermaid', width: 260, height: 220, position: { x: 1280, y: 0 }, data: { code: 'flowchart TD\nA-->B' } },
  { id: 'pixi', type: 'pixi', width: 120, height: 120, position: { x: 1280, y: 260 }, data: {} },
];
const TITEL = { gelb: 'Willkommen im Projekt', weiss: 'Datenschutzbeauftragte', eigen: 'Dunkle eigene Farbe', leer: 'Notiz', mail: 'Angebot für die Tagung im März', kontakt: 'Dr. Karoline Müller-Lüdenscheidt', portal: 'Zweites Board',
  kanban: 'Offene Punkte aus der Besprechung', gantt: 'Zeitplan', kalender: 'Dezember 2026', tabelle: 'Kosten', woche: 'Meine Woche', schraeg: 'Schräg gelegt', gross: 'Überschrift', farblos: 'Ohne Farbe' };
const FREI = ['form', 'bild', 'diagramm', 'pixi'];
const stand = (nodes, mehr = {}) => ({
  boards: [{ id: 'eins', name: 'Alles', comments: [], edges: [], drawings: [], nodes, ...mehr }, { id: 'zwei', name: 'Zweites Board', comments: [], edges: [], drawings: [], nodes: [nz('z1', 0, 0, 'Hier')] }],
  spaces: [{ id: 'b', name: 'Arbeit', projects: [{ id: 'p', name: 'Allgemein', boardIds: ['eins', 'zwei'] }] }], activeId: 'eins', view: 'board',
});
const GROESSE = { pc: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, handy: { width: 412, height: 880 } };
async function seite(st, { art = 'pc', design = '', dunkel = false, sprache, dichte = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: GROESSE[art], deviceScaleFactor: dichte, locale: 'de-DE', hasTouch: art !== 'pc', isMobile: art === 'handy' });
  await ctx.addInitScript(({ s, ui, sp }) => {
    if (window !== window.top || localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ui }));
    if (sp) localStorage.setItem('pixinotes-sprache', sp);
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: { ...s, ui } }));
  }, { s: st, ui: { theme: dunkel ? 'dark' : 'light', ...(design ? { design } : {}) }, sp: sprache });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await ruhe(P);
  return { ctx, P };
}
const warte = async (fn, ms = 6000) => { const ende = Date.now() + ms; for (;;) { if (await fn()) return true; if (Date.now() > ende) return false; await new Promise((r) => setTimeout(r, 80)); } };
const ansicht = (P) => P.evaluate(() => { const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return { z: m.a, x: m.e, y: m.f }; });
/** bis sich Ausschnitt und Titel 500 ms nicht mehr ändern */
async function ruhe(P) {
  let alt = ''; let seit = Date.now();
  await warte(async () => {
    const jetzt = JSON.stringify([await ansicht(P), await P.evaluate(() => [...document.querySelectorAll('.weit-titel')].map((e) => e.offsetHeight).join())]);
    if (jetzt !== alt) { alt = jetzt; seit = Date.now(); }
    return Date.now() - seit > 500;
  }, 12000);
}
/** Zoom einstellen: feine Strg-Rad-Schritte an der Bildmitte */
async function zoomAuf(P, ziel, { ruhen = true } = {}) {
  const { width, height } = P.viewportSize();
  await P.keyboard.down('Control');
  for (let i = 0; i < 120; i += 1) {
    const hoch = Math.log2(ziel / (await ansicht(P)).z);
    if (Math.abs(hoch) < 0.004) break;
    await P.mouse.move(width / 2, height / 2);
    await P.mouse.wheel(0, -Math.max(-0.18, Math.min(0.18, hoch)) / 0.01);
    await P.waitForTimeout(16);
  }
  await P.keyboard.up('Control');
  if (ruhen) await ruhe(P);
}
/** Was am Schirm steht: je Titel Schriftgröße, Text, Zeilen und die Lage gegen seine Karte (im Maß der Karte, auch wenn sie schräg liegt) */
const titelLage = (P) => P.evaluate(() => {
  const z = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
  return [...document.querySelectorAll('.react-flow__node')].map((n) => {
    const t = n.querySelector('.weit-titel');
    if (!t || !t.getClientRects().length) return { id: n.dataset.id, b: n.offsetWidth * z, h: n.offsetHeight * z };
    const span = t.querySelector('span'); const cs = getComputedStyle(span);
    const zeile = parseFloat(cs.lineHeight);
    return { id: n.dataset.id, b: n.offsetWidth * z, h: n.offsetHeight * z, px: parseFloat(cs.fontSize) * z, text: span.textContent.replace(/[\u00ad\u2060]/g, ''), zeilen: Math.round(span.clientHeight / zeile),
      rechts: (t.offsetWidth ? span.offsetLeft + span.offsetWidth : 0) * z, unten: (span.offsetTop + span.offsetHeight) * z, gekuerzt: span.scrollHeight > span.clientHeight + 2, breiter: span.scrollWidth > span.clientWidth + 1 };
  });
});
const bild = async (P, name) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, `${name}.png`) }); };

/* ═══════════════ T: Titel im weiten Zoom ═══════════════ */
if (NUR.includes('T')) {
  console.log('\n════ T: Titel im weiten Zoom ════');
  for (const [art, zooms] of [['handy', [null, 0.2, 0.42]], ['pc', [0.3]]]) {
    const { ctx, P } = await seite(stand(ALLE), { art });
    for (const z of zooms) {
      if (z) await zoomAuf(P, z);
      const l = await titelLage(P); const wo = `${art} ${z ? `${z * 100} %` : `eingepasst (${((await ansicht(P)).z * 100).toFixed(0)} %)`}`;
      const mit = l.filter((k) => k.px);
      pruefe(`T1 ${wo}: ${mit.length} Titel, jeder 11 bis 16 Bildpunkte groß`, mit.length >= 12 && mit.every((k) => k.px >= 10.8 && k.px <= 16.6), mit.map((k) => `${k.id} ${k.px.toFixed(1)}`));
      pruefe(`T2 ${wo}: kein Titel ragt über seine Karte (Breite und Höhe)`, mit.every((k) => k.rechts <= k.b + 0.5 && k.unten <= k.h + 0.5 && !k.breiter), mit.filter((k) => k.rechts > k.b + 0.5 || k.unten > k.h + 0.5 || k.breiter));
      const falsch = Object.entries(TITEL).filter(([id, t]) => { const k = l.find((x) => x.id === id); return k.text !== t && !(k.b < 34 || k.h < 19); });
      pruefe(`T3 ${wo}: Es ist der Titel der Karte; ohne Titel der Name ihrer Art`, falsch.length === 0, falsch.map(([id]) => [id, l.find((x) => x.id === id).text]));
      pruefe(`T4 ${wo}: Form, Bild, Diagramm und Pixi bleiben frei`, l.filter((k) => FREI.includes(k.id) && k.px).length === 0);
      const klein = l.filter((k) => !FREI.includes(k.id) && !k.px);
      if (z === 0.3) await bild(P, 'rechner-30');
      pruefe(`T5 ${wo}: nur Karten, auf denen kein Wort Platz hat, bleiben ohne`, klein.every((k) => k.b < 34 || k.h < 19), klein);
    }
    if (art === 'handy') {
      await zoomAuf(P, 0.6);
      pruefe('T6 ab ~50 % steht wieder der Inhalt da, kein Titel', (await titelLage(P)).every((k) => !k.px) && await P.evaluate(() => getComputedStyle(document.querySelector('[data-id="gelb"] .card-body > *')).opacity === '1'));
      await zoomAuf(P, 0.3);
      const vorlesen = await P.evaluate(() => { const k = document.querySelector('[data-id="gelb"]'); const inhalt = k.querySelector('.card-body .bn-inline-content, .card-body h2'); return { versteckt: k.querySelector('.weit-halt').getAttribute('aria-hidden'), da: inhalt.checkVisibility({ visibilityProperty: true }), text: inhalt.textContent }; });
      pruefe('T7 Vorleseprogramme: der Titel steht nicht doppelt im Baum, der Inhalt bleibt darin', vorlesen.versteckt === 'true' && vorlesen.da && vorlesen.text.includes('Willkommen'), vorlesen);
      for (const [attr, was] of [['data-alles-zeigen', 'Aufnahme (Bild/PDF)'], ['data-rahmen-reise', 'Rahmen-Reise']]) {
        const o = await P.evaluate((a) => { const h = document.documentElement; h.setAttribute(a, ''); const r = { t: [...document.querySelectorAll('.weit-titel')].filter((e) => e.getClientRects().length).length, d: getComputedStyle(document.querySelector('[data-id="gelb"] .card-body > *')).opacity }; h.removeAttribute(a); return r; }, attr);
        pruefe(`T8 ${was}: kein Titel, der Inhalt voll deckend`, o.t === 0 && o.d === '1', o);
      }
    }
    await ctx.close();
  }
  // Kontrast auf jeder Notizfarbe, alle Designs
  for (const design of ['', 'pixel', 'agency']) for (const dunkel of [false, true]) {
    const { ctx, P } = await seite(stand(ALLE), { art: 'handy', design, dunkel, dichte: BILDER ? 2 : 1 });
    await bild(P, `alle-${design || 'klassisch'}-${dunkel ? 'dunkel' : 'hell'}`);
    const k = await P.evaluate(() => {
      const zahl = (f) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = f; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
      const ld = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [...document.querySelectorAll('.weit-titel')].map((e) => { const cs = getComputedStyle(e); const g = zahl(cs.backgroundColor); const a = ld(zahl(cs.color)); const b = ld(g); return { id: e.closest('.react-flow__node').dataset.id, k: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), deckt: g[3] === 255 }; });
    });
    pruefe(`T9 ${design || 'klassisch'} ${dunkel ? 'dunkel' : 'hell'}: jeder Titel ≥ 4,5 : 1 auf deckendem Grund`, k.length > 10 && k.every((x) => x.k >= 4.5 && x.deckt), k.filter((x) => x.k < 4.5 || !x.deckt));
    await ctx.close();
  }
  const en = await seite(stand([nz('leer', 0, 0, null), { id: 'woche', type: 'week', width: 460, height: 320, position: { x: 900, y: 900 }, data: { title: '', entries: [] } }, ALLE.find((n) => n.id === 'kalender')]), { art: 'handy', sprache: 'en' });
  const te = Object.fromEntries((await titelLage(en.P)).map((k) => [k.id, k.text]));
  pruefe('T10 englisch: Art-Namen und Monat übersetzt', te.leer === 'Note' && te.kalender === 'December 2026' && !!te.woche && te.woche !== 'Wochenplan', te);
  await en.ctx.close();
}

/* ═══════════════ Z: Zoomen ═══════════════ */
if (NUR.includes('Z')) {
  console.log('\n════ Z: Zoomen mit 200 Karten ════');
  const viele = Array.from({ length: 200 }, (_, i) => nz(`v${i}`, (i % 20) * 300, Math.floor(i / 20) * 220, `Karte Nummer ${i} mit einem Titel`, { color: ['yellow', 'white', 'mint', 'sky', 'pink'][i % 5] }));
  const { ctx, P } = await seite(stand(viele), { art: 'pc' });
  await zoomAuf(P, 0.25);
  pruefe('Z0 alle 200 Karten tragen ihren Titel', (await titelLage(P)).filter((k) => k.px).length === 200);
  await P.evaluate(() => {
    window.__m = { neu: 0, lang: [] };
    new MutationObserver((l) => { window.__m.neu += l.filter((r) => (r.type === 'attributes' ? r.target.closest('.weit-titel') : [...r.addedNodes].some((k) => k.classList?.contains('weit-halt')))).length; }).observe(document.querySelector('.react-flow__nodes'), { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class'] });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lang.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
  });
  // Ein Zug von 25 auf ~33 %, je Bild ein Schritt (im Fenster selbst ausgelöst). Auf einer ausgelasteten Maschine kann ein
  // Bild länger dauern als die Ruhezeit des Zooms (90 ms) — dann hat er geruht, und einmal Neuzeichnen ist richtig.
  const mitten = await P.evaluate(async () => {
    const flaeche = document.querySelector('.react-flow__renderer'); let ruhig = 0; let alt = performance.now();
    for (let i = 0; i < 14; i += 1) {
      flaeche.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -3, clientX: 720, clientY: 450 }));
      await new Promise((r) => requestAnimationFrame(r));
      if (performance.now() - alt > 80) ruhig += 1; alt = performance.now();
    }
    return { neu: window.__m.neu, ruhig };
  });
  await ruhe(P);
  const nach = await P.evaluate(() => ({ ...window.__m }));
  pruefe('Z1 während des Zooms ändert sich an den Karten nichts (kein Neuzeichnen je Bild), danach einmal', mitten.neu <= 200 * mitten.ruhig && nach.neu > 0, { ...mitten, nach: nach.neu });
  // Aus dem weiten Zoom herangeholt: Titel weg, sobald 55 % überschritten sind — nicht erst nach dem Zug
  await P.keyboard.down('Control'); await P.mouse.move(720, 450);
  let groesster = 0; let wann = 0;
  for (let i = 0; i < 90; i += 1) {
    await P.mouse.wheel(0, -4); await P.waitForTimeout(16);
    const s = await P.evaluate(() => { const z = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a; const t = [...document.querySelectorAll('.weit-titel')].find((e) => e.getClientRects().length); return { z, px: t ? parseFloat(getComputedStyle(t).fontSize) * z : 0 }; });
    groesster = Math.max(groesster, s.px); if (!s.px && !wann) wann = s.z;
    if (s.z > 0.9) break;
  }
  await P.keyboard.up('Control');
  pruefe('Z2 beim Heranholen treten die Titel an der Grenze zurück, bevor sie riesig werden', wann > 0.4 && wann < 0.72 && groesster < 26, { wann, groesster });
  await ruhe(P);
  await P.evaluate(() => { window.__m.lang = []; });
  await zoomAuf(P, 0.25);
  const lang = await P.evaluate(() => window.__m.lang);
  console.log(`  (längste Aufgaben beim Herauszoomen über die Grenze: ${lang.sort((a, b) => b - a).slice(0, 5).join(', ')} ms)`);
  pruefe('Z3 der Übergang in den weiten Zoom hält die App nicht an (keine Aufgabe über 400 ms)', lang.every((d) => d < 400), lang);
  await ctx.close();
}

/* ═══════════════ R: Einpassen auf schmaler Fläche ═══════════════ */
if (NUR.includes('R')) {
  console.log('\n════ R: Einpassen auf Handy und Tablet ════');
  const breit = [nz('a', 0, 0, 'Links'), nz('b', 1100, 0, 'Rechts'), nz('c', 550, 260, 'Mitte')];
  const hoch = Array.from({ length: 9 }, (_, i) => nz(`h${i}`, (i % 2) * 300, i * 260, `Reihe ${i}`));
  for (const [art, rand] of [['handy', 18], ['tablet', 32]]) {
    for (const [name, karten] of [['breites', breit], ['hohes', hoch]]) {
      const { ctx, P } = await seite(stand(karten), { art });
      const messen = () => P.evaluate(() => {
        const ks = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect());
        const u = (q) => document.querySelector(q)?.getBoundingClientRect();
        return { l: Math.min(...ks.map((r) => r.left)), r: innerWidth - Math.max(...ks.map((r) => r.right)), o: Math.min(...ks.map((r) => r.top)) - Math.max(u('.topbar').bottom, u('.tabs:not(.spalte)')?.bottom ?? 0), u: u('.dock').top - Math.max(...ks.map((r) => r.bottom)) };
      });
      const m = await messen();
      pruefe(`R1 ${art}, ${name} Board: höchstens ${rand} Punkte Rand in der engen Richtung, nichts unter Kopfleiste oder Dock`, Math.min(m.l, m.r, m.o, m.u) >= 0 && (name === 'breites' ? Math.max(m.l, m.r) <= rand : Math.max(m.o, m.u) <= 24), m);
      // „Alles einpassen" zeigt dasselbe Bild
      await zoomAuf(P, 0.9);
      await P.locator('.dock [aria-label="Mehr"], .dock [data-taste="dock-mehr"]').first().tap().catch(() => {});
      await P.locator('button[aria-label="Alles einpassen"]').first().tap(); await ruhe(P);
      const n = await messen();
      pruefe(`R2 ${art}, ${name} Board: „Alles einpassen" ergibt denselben Ausschnitt`, Math.abs(n.l - m.l) < 3 && Math.abs(n.o - m.o) < 3, { m, n });
      await ctx.close();
    }
  }
}

/* ═══════════════ F: Tablet ═══════════════ */
const TIPP = async (P, x, y, zittern = 0) => {
  const c = await P.context().newCDPSession(P);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  if (zittern) for (let i = 1; i <= 3; i += 1) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (zittern * i) / 3, y: y + (zittern * i) / 4 }] }); await P.waitForTimeout(12); }
  await P.waitForTimeout(40);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await c.detach();
};
const lage = (P, id) => P.evaluate((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }, id);
const position = (P, id) => P.evaluate((id) => { const t = new DOMMatrixReadOnly(getComputedStyle(document.querySelector(`.react-flow__node[data-id="${id}"]`)).transform); return [Math.round(t.e), Math.round(t.f)]; }, id);
if (NUR.includes('F')) {
  console.log('\n════ F: Tablet – nichts über dem Text ════');
  const ZEILE = 'Hotline -4444 · it-support@rp.example · Mo bis Fr 7:30 bis 16:30 und nach Absprache';
  const notizen = ['yellow', 'white', 'sky', 'mint'].map((c, i) => { const n = nz(`n${i}`, (i % 2) * 340, Math.floor(i / 2) * 240, 'Ansprechpartner für alle Fragen', { color: c }, 300, 190); n.data.blocks[1].content = ZEILE; return n; });
  const { ctx, P } = await seite(stand(notizen), { art: 'tablet', dichte: BILDER ? 2 : 1 });
  await bild(P, 'tablet-notizen');
  const verdeckt = await P.evaluate(() => {
    const aus = [];
    for (const n of document.querySelectorAll('.react-flow__node')) for (const p of n.querySelectorAll('.bn-inline-content')) {
      const rg = document.createRange(); rg.selectNodeContents(p);
      for (const r of rg.getClientRects()) for (let x = r.left + 2; x < r.right; x += 6) { const e = document.elementFromPoint(x, r.top + r.height / 2); if (e && !e.closest('.bn-editor, .note-editor')) aus.push(`${n.dataset.id} ${e.className}`); }
    }
    return aus;
  });
  pruefe('F1 kein Bedien-Element liegt auf dem Text einer Notiz (vorher der Farbpunkt)', verdeckt.length === 0, [...new Set(verdeckt)]);
  const griff = await P.evaluate(() => [...document.querySelectorAll('.card-grip')].map((g) => { const cs = getComputedStyle(g); const r = g.getBoundingClientRect(); return { flaeche: cs.backgroundColor, schatten: cs.boxShadow, b: r.width, h: r.height, punkte: g.querySelector('svg').getClientRects().length }; }));
  pruefe('F2 der Griff ruhender Karten ist ein leiser Strich: keine Fläche, kein Schatten; greifbar bleibt er wie bisher (56 × 22)', griff.every((g) => g.flaeche === 'rgba(0, 0, 0, 0)' && g.schatten === 'none' && g.punkte === 0 && g.b >= 54 && g.h >= 21), griff[0]);
  // … und er greift: Zug am Griff verschiebt die Notiz, sie ist danach gewählt
  const vor = await position(P, 'n3');
  const g = await P.evaluate(() => { const r = document.querySelector('[data-id="n3"] .card-grip').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  const c = await ctx.newCDPSession(P);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g[0], y: g[1] }] });
  for (let i = 1; i <= 12; i += 1) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: g[0] + i * 4, y: g[1] + i * 8 }] }); await P.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  pruefe('F3 ein Zug am Griff verschiebt die Notiz', await warte(async () => { const n = await position(P, 'n3'); return n[1] - vor[1] > 40; }), [vor, await position(P, 'n3')]);
  pruefe('F3b nach dem Ablegen bleibt der Griff ein Strich – die Pille kommt mit den Werkzeugen (M622)', await P.evaluate(() => getComputedStyle(document.querySelector('[data-id="n3"] .card-grip')).boxShadow === 'none'));
  await werkzeugeHolen(P);
  pruefe('F4 mit den Werkzeugen (⋮) zeigt die gewählte Karte die Griff-Pille und die Leiste mit „Farbe"', await warte(async () => (await P.locator('.sel-toolbar [data-taste="notiz-farbe"]').count()) === 1) && await P.evaluate(() => document.querySelector('[data-id="n3"] .card-grip svg').getClientRects().length === 1));
  await werkzeugeHolen(P);
  await P.locator('[data-taste="notiz-farbe"]').tap(); await P.waitForSelector('.sel-form-menu .sel-farbe');
  await P.waitForTimeout(250);
  await bild(P, 'tablet-farbe');
  const ziele = await P.evaluate(() => [...document.querySelectorAll('.sel-form-menu .sel-farbe, .sel-form-menu .sel-form-eigen')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight]; }));
  pruefe('F5 fünf Farben und „Eigene Farbe", jedes Ziel mindestens 36 Punkte und im Bild', ziele.length === 6 && ziele.every((z) => z[0] >= 36 && z[1] >= 36 && z[2]), ziele);
  const papier = () => P.evaluate(() => getComputedStyle(document.querySelector('[data-id="n3"] .note-card')).backgroundColor);
  const vorher = await papier();
  await P.locator('.sel-form-menu [aria-label="Farbe Rosa"]').tap();
  pruefe('F6 ein Tipp färbt die Notiz', await warte(async () => (await papier()) !== vorher), await papier());
  await P.locator('[data-taste="auswahl-mehr"]').tap(); await P.waitForSelector('.sel-more-menu');
  pruefe('F7 im ⋯ steht die Farbe am Finger nicht noch einmal', (await P.locator('.sel-more-menu .sel-farbe').count()) === 0);
  await ctx.close();
  const m = await seite(stand(notizen), { art: 'pc' });
  // M622: am Kartenrand – mitten auf der Karte (Lesen) steht nichts
  await m.P.locator('[data-id="n0"]').hover({ position: { x: 4, y: 150 } });
  pruefe('F8 mit der Maus bleibt der Farbpunkt beim Zeigen auf den Kartenrand', await warte(() => m.P.evaluate(() => { const d = document.querySelector('[data-id="n0"] .color-dot'); return getComputedStyle(d).visibility === 'visible' && getComputedStyle(d).opacity === '1'; })));
  await m.ctx.close();
}

/* ═══════════════ W: Handy – vom Überblick zum Lesen ═══════════════ */
if (NUR.includes('W')) {
  console.log('\n════ W: Handy – vom Überblick zum Lesen ════');
  const { ctx, P } = await seite(stand(ALLE), { art: 'handy' });
  const offen = () => P.evaluate(() => {
    const k = document.querySelector('.react-flow__node.pn-focused'); if (!k) return null;
    const z = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
    const t = k.querySelector('.bn-inline-content, .kanban-item, .kontakt-name, .email-body, h3, .kachel-titel') ?? k; const r = k.getBoundingClientRect();
    return { id: k.dataset.id, px: parseFloat(getComputedStyle(t).fontSize) * z, l: r.left, r: innerWidth - r.right, titel: [...k.querySelectorAll('.weit-titel')].filter((e) => e.getClientRects().length).length };
  });
  for (const id of ['gelb', 'schmal', 'kanban', 'mail', 'kontakt']) {
    const vorher = await position(P, id); const a = await ansicht(P); const k = await lage(P, id);
    const t0 = Date.now(); await TIPP(P, k.cx, k.cy);
    const da = await warte(async () => { const o = await offen(); return o?.id === id && o.px >= 11.5 && o.titel === 0 && o.l > -6 && o.r > -6; }, 4000);
    const dauer = Date.now() - t0; const o = await offen();
    pruefe(`W1 ${id}: ein Tipp auf die ${Math.round(k.w)} × ${Math.round(k.h)} große Karte öffnet sie lesbar (${o?.px?.toFixed(1)} Punkte, nach ${dauer} ms)`, da, o);
    await P.waitForTimeout(550); await bild(P, `offen-${id}`);
    await P.locator('.focus-head .focus-x').tap();
    const zurueck = await warte(async () => !(await offen()) && Math.abs((await ansicht(P)).z - a.z) < 0.01, 3000);
    await ruhe(P);
    pruefe(`W2 ${id}: ✕ führt zum selben Überblick zurück, mit Titeln, die Karte blieb liegen`, zurueck && (await titelLage(P)).filter((x) => x.px).length >= 12 && String(await position(P, id)) === String(vorher), { a, b: await ansicht(P), vorher, jetzt: await position(P, id) });
    // Zweiter Besuch: Die Karte ist noch gewählt (Finger zieht sie jetzt) — ein zittriger Tipp muss trotzdem öffnen und darf sie nicht verschieben
    await TIPP(P, (await lage(P, id)).cx, (await lage(P, id)).cy, 5);
    const wieder = await warte(async () => (await offen())?.id === id, 2500);
    pruefe(`W3 ${id}: derselbe Tipp mit zittrigem Finger (5 Punkte) öffnet sie wieder`, wieder);
    if (wieder) { await P.waitForTimeout(550); await P.locator('.focus-head .focus-x').tap(); await warte(async () => !(await offen())); await ruhe(P); }
    pruefe(`W4 ${id}: … und verschiebt sie nicht`, String(await position(P, id)) === String(vorher), [vorher, await position(P, id)]);
    // Auswahl lösen: Tipp ins Freie
    await TIPP(P, 300, 700); await P.waitForTimeout(250);
  }
  // Farbe in der offenen Karte: derselbe Knopf in der Leiste unten, das Menü ganz im Bild
  { const k = await lage(P, 'gelb'); await TIPP(P, k.cx, k.cy); }
  await werkzeugeHolen(P);
  await P.locator('[data-taste="notiz-farbe"]').tap(); await P.waitForSelector('.sel-form-menu .sel-farbe'); await P.waitForTimeout(250);
  await bild(P, 'handy-farbe');
  const f = await P.evaluate(() => [...document.querySelectorAll('.sel-form-menu .sel-farbe, .sel-form-menu .sel-form-eigen')].map((e) => { const r = e.getBoundingClientRect(); const o = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [Math.round(r.width), Math.round(r.height), r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && (o === e || e.contains(o))]; }));
  pruefe('W5 „Farbe" in der offenen Notiz: alle Ziele im Bild, obenauf und groß genug', f.length === 6 && f.every((z) => z[0] >= 36 && z[1] >= 36 && z[2]), f);
  await ctx.close();
}

pruefe('keine Fehler im Browser', fehler.length === 0, fehler.slice(0, 3));
await browser.close(); app.close();
console.log(`\n${ok} grün, ${bad} rot`);
process.exit(bad ? 1 : 0);
