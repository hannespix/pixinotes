/**
 * M590 — Pixi, Mops und Boxer reagieren auf benachbarte Karten.
 *
 *   A  Notiz neben Pixi: Sprechblase mit dem Anfang der Notiz, Pixi schaut zur Karte (Blick nach rechts, data-schaut-zu),
 *      spielt eine Geste.
 *   B  Kanban mit überfälliger Aufgabe neben dem Mops: nervöser Satz („gestern fällig"), Aktion, der Hund schaut zur
 *      Karte (data-blick nach links).
 *   C  Keine E-Mail-Adressen, Rufnummern, Links in der Blase (Notiz mit Telefon und Adresse, Kontakt-Karte); Ausschnitt
 *      höchstens 30 Zeichen.
 *   D  Weitere Regeln: Termin morgen (Zeitplan), gleich im Wochenplan, Ideen, alles erledigt, Begrüßung.
 *   E  Einstellung: Schalter unter der markierten Figur schaltet selten → öfter → aus (gilt für alle, im Gerät, nicht im
 *      Board); „aus": kein Kommentar, kein Zeitgeber.
 *   F  Präsentation: kein Kommentar, kein Vorlesen.
 *   G  Takt: läuft von selbst (kurzer Takt der Prüfreihe); außerhalb des Bildes kein Zeitgeber, kein Kommentar.
 *   H  Nichts geschrieben: der gespeicherte Stand bleibt gleich; Tippen misst keine Karten, erst nach der Ruhe schaut ein
 *      Maskottchen zur geänderten Karte.
 *   I  „Bewegung reduzieren": nur die Sprechblase, keine Aktion.
 *   J  Bilder und Video hell und dunkel (PN_IDEEN=<ordner>).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m590` (oder direkt `node pruefungen/m590-maskottchen-nachbarn.mjs`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, copyFileSync, statSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const IDEEN = process.env.PN_IDEEN ?? '';
const PORT = 5590 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f) || statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const ZUSTAND = (nodes) => ({ version: 5, state: { boards: [{ id: 'b1', name: 'Büro', edges: [], drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false } });
const GROESSE = { mops: [56, 74], boxer: [72, 106] };
const HUND = (id, x, y, rasse, data = {}, k = 2) => ({ id, type: 'hund', position: { x, y }, width: GROESSE[rasse][0] * k, height: GROESSE[rasse][1] * k, autoFit: false, data: { rasse, schlafen: false, ...data } });
const PIXI = (id, x, y, data = {}, w = 96) => ({ id, type: 'pixi', position: { x, y }, width: w, height: w, autoFit: false, data: { schlafen: false, ...data } });
const absatz = (text) => ({ id: Math.random().toString(36).slice(2), type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children: [] });
const NOTIZ = (id, x, y, zeilen, w = 240) => ({ id, type: 'note', position: { x, y }, width: w, height: 110, autoFit: false, data: { color: 'yellow', blocks: zeilen.map(absatz) } });
const KANBAN = (id, x, y, items) => ({ id, type: 'kanban', position: { x, y }, width: 280, height: 220, autoFit: false, data: { title: 'Messe', items } });
const KONTAKT = (id, x, y) => ({ id, type: 'kontakt', position: { x, y }, width: 260, height: 160, autoFit: false, data: { name: 'Erika Muster', firma: 'Muster GmbH', telefone: [{ art: 'Mobil', nummer: '+49 170 1234567' }], emails: ['erika@muster.de'] } });
const GANTT = (id, x, y) => ({ id, type: 'gantt', position: { x, y }, width: 420, height: 160, autoFit: false, data: { title: 'Messe', rows: [{ id: 'r1', name: 'Messeaufbau', start: '2026-12-15', end: '2026-12-17' }] } });
const WOCHE = (id, x, y) => ({ id, type: 'week', position: { x, y }, width: 420, height: 220, autoFit: false, data: { title: 'Woche', days: 5, from: 480, to: 1080, entries: [{ id: 'w1', day: 0, start: 600, dur: 60, text: 'Teamrunde' }] } });
const IDEEN_K = (id, x, y) => ({ id, type: 'bubbles', position: { x, y }, width: 320, height: 220, autoFit: false, data: { title: 'Messe-Ideen', frage: 'Was verteilen wir?',
  ideen: { i1: { text: 'Kekse mit Logo', von: 'g:a', t: 1 }, i2: { text: 'Stoffbeutel', von: 'g:a', t: 1 }, i3: { text: 'Kugelschreiber', von: 'g:a', t: 1 } },
  stimmen: { 'i1|g:a': { n: 2, t: 1 }, 'i2|g:a': { n: 1, t: 1 } }, gruppen: {}, abstimmung: { phase: 'offen', punkte: 3, t: 1 } } });

/** Fester „Jetzt" (Montag, 14.12.2026, 9:30) und lange Pause zwischen den Kommentaren — die Reihe löst selbst aus */
async function seite(nodes, { dunkel = false, reduziert = false, video = null, takt = 3_600_000, ruhe = 0, stufe = null, breite = 1440, hoehe = 900 } = {}) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, reducedMotion: reduziert ? 'reduce' : 'no-preference', colorScheme: dunkel ? 'dark' : 'light',
    ...(video ? { recordVideo: { dir: video, size: { width: breite, height: hoehe } } } : {}) });
  await ctx.addInitScript(([st, dunkel, takt, ruhe, stufe]) => {
    window.__pnKommentarMs = takt;
    if (ruhe) window.__pnKommentarRuheMs = ruhe;
    window.__pnKommentarZeit = new Date(2026, 11, 14, 9, 30).getTime();
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    if (stufe) localStorage.setItem('pixinotes-maskottchen-kommentar', stufe);
    localStorage.setItem('pixinotes-board', JSON.stringify(st));
  }, [ZUSTAND(nodes), dunkel, takt, ruhe, stufe]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await P.waitForFunction(() => !!window.__pnKommentar, null, { timeout: 30000 });
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 8000, takt = 80) => {
  const ende = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > ende) return null; await P.waitForTimeout(takt); }
};
/** Board einpassen (Taste F), damit alle Karten im Bild stehen */
async function einpassen(P) {
  await P.mouse.click(5, 450);
  await P.keyboard.press('f');
  await P.waitForTimeout(500);
}
const zaehler = (P) => P.evaluate(() => JSON.parse(JSON.stringify(window.__pnKommentar)));
/** Einen Kommentar auslösen (Karte, Maskottchen) — wiederholt, bis das Maskottchen frei ist */
async function ausloesen(P, karte, von) {
  return warteBis(P, () => P.evaluate(([k, v]) => window.__pnKommentarJetzt(k, v), [karte, von]), 9000, 250);
}
const pixi = (P, id) => P.evaluate((id) => {
  const p = document.querySelector(`.react-flow__node[data-id="${id}"] .pixi`);
  const b = p.querySelector('.pixi-blase');
  return { anim: p.dataset.anim, schautZu: p.dataset.schautZu ?? '', blase: b.hasAttribute('data-an') ? b.textContent : '', blick: p.querySelector('.pixi-blick').getAttribute('transform') ?? '' };
}, id);
const hund = (P, id) => P.evaluate((id) => {
  const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`);
  const b = h.querySelector('.hund-blase');
  return { aktion: h.dataset.aktion, blick: h.dataset.blick, schautZu: h.dataset.schautZu ?? '', blase: b.hasAttribute('data-an') ? b.textContent : '' };
}, id);
const SICHER = (t) => !/@/.test(t) && !/\d[\d\s/().-]{4,}\d/.test(t) && !/https?:|www\./.test(t);

const BOARD = () => [
  PIXI('px', 0, 0), NOTIZ('n1', 130, -10, ['Messestand planen und Prospekte drucken', 'Danach Flyer falten']),   // ohne Stichwort (Kaffee, Urlaub …): sonst sagt Pixi mit 60 % den Stichwort-Satz
  HUND('m', -60, 320, 'mops'), KANBAN('k', -390, 300, [
    { id: 't1', text: 'Standfläche buchen', col: 0, due: '2026-12-13' },
    { id: 't2', text: 'Flyer drucken', col: 1 },
    { id: 't3', text: 'Budget klären', col: 2 },
  ]),
  HUND('b', 520, 300, 'boxer'), KONTAKT('c', 700, 300),
  NOTIZ('n2', 520, 560, ['Ruf an: +49 761 208-1234 oder max@example.org, siehe https://example.org/messe']),
];

/* ═══════════════════════ A–C ═══════════════════════ */
console.log('A  Notiz neben Pixi');
{
  const { ctx, P } = await seite(BOARD());
  await einpassen(P);
  await P.waitForFunction(() => window.__pnKommentar?.laeuft === true, null, { timeout: 15000 }).catch(() => {});
  pruefe('A0 Zeitgeber steht, solange Maskottchen im Bild sind', (await zaehler(P)).laeuft === true, await zaehler(P));
  const a = await ausloesen(P, 'n1', 'px');
  const z = await zaehler(P);
  pruefe('A1 Pixi kommentiert die Notiz daneben', !!a && z.letzte?.karte === 'n1' && z.letzte?.art === 'pixi', z.letzte);
  const s = await warteBis(P, async () => { const x = await pixi(P, 'px'); return x.blase ? x : null; }, 4000);
  pruefe('A2 Sprechblase liest den Anfang der Notiz vor', !!s && /Messestand planen/.test(s.blase) && /^„/.test(s.blase), s);
  const ausschnitt = (s?.blase ?? '').match(/„([^"]*)"/)?.[1] ?? '';
  pruefe('A3 Ausschnitt höchstens 30 Zeichen', ausschnitt.length > 0 && ausschnitt.length <= 30, ausschnitt);
  pruefe('A4 Pixi schaut zur Karte (data-schaut-zu, Blick nach rechts)', s?.schautZu === 'n1' && /translate\((1|2) /.test(s.blick), s);
  pruefe('A5 Pixi spielt eine Geste', ['lesen', 'kratzen', 'staunen', 'kopfschief', 'freudensprung', 'erschrecken', 'nervoes', 'huepfen', 'winken'].includes(s?.anim), s);

  console.log('B  Kanban mit überfälliger Aufgabe neben dem Mops');
  const b = await ausloesen(P, 'k', 'm');
  const zb = await zaehler(P);
  pruefe('B1 der Mops kommentiert das Kanban', !!b && zb.letzte?.karte === 'k' && zb.letzte?.art === 'mops', zb.letzte);
  pruefe('B2 nervöser Satz: gestern fällig', zb.letzte?.regel === 'kanban-ueberfaellig' && /gestern fällig/.test(zb.letzte?.text ?? ''), zb.letzte);
  const h = await warteBis(P, async () => { const x = await hund(P, 'm'); return x.blase && x.blick?.startsWith('-1') ? x : null; }, 4000);
  pruefe('B3 Sprechblase und Aktion (aufhorchen)', !!h && /gestern fällig/.test(h.blase) && h.aktion === 'achtung', h ?? await hund(P, 'm'));
  pruefe('B4 der Mops schaut zur Karte links (data-blick, data-schaut-zu)', h?.schautZu === 'k' && h?.blick?.startsWith('-1'), h);

  console.log('C  Keine Adressen und Nummern');
  const texte = [];
  for (let i = 0; i < 4; i++) {
    await warteBis(P, () => P.evaluate(() => !document.querySelector('.react-flow__node[data-id="b"] .hund')?.dataset.aktion), 6000);
    const c = await ausloesen(P, 'n2', 'b');
    const zc = await zaehler(P);
    if (c && zc.letzte?.karte === 'n2') texte.push(zc.letzte.text);
  }
  for (let i = 0; i < 2; i++) {
    await warteBis(P, () => P.evaluate(() => !document.querySelector('.react-flow__node[data-id="b"] .hund')?.dataset.aktion), 6000);
    const c = await ausloesen(P, 'c', 'b');
    const zc = await zaehler(P);
    if (c && zc.letzte?.karte === 'c') texte.push(zc.letzte.text);
  }
  pruefe('C1 der Boxer kommentiert Notiz und Kontakt', texte.length >= 4, texte);
  pruefe('C2 keine E-Mail-Adresse, Rufnummer oder Link in der Blase', texte.every(SICHER), texte);
  pruefe('C3 Kontakt: der Name, ohne Nummer', texte.some((t) => /Erika Muster/.test(t)), texte);
  await ctx.close();
}

/* ═══════════════════════ D: weitere Regeln ═══════════════════════ */
console.log('D  Termine, Wochenplan, Ideen, erledigt, Begrüßung');
{
  const { ctx, P } = await seite([
    PIXI('px', 0, 0), GANTT('g', 140, -40),
    HUND('m', 0, 300, 'mops'), WOCHE('w', -470, 260),
    HUND('b', 640, 0, 'boxer'), IDEEN_K('i', 820, -20),
    PIXI('p2', 640, 320), KANBAN('k2', 780, 330, [{ id: 'x', text: 'Alles', col: 2 }]),
  ]);
  await einpassen(P);
  const fall = async (karte, von, re, regel) => {
    const ok1 = await ausloesen(P, karte, von);
    const z = await zaehler(P);
    pruefe(`D ${regel}: ${z.letzte?.text}`, !!ok1 && z.letzte?.karte === karte && z.letzte?.regel === regel && re.test(z.letzte?.text ?? ''), z.letzte);
  };
  await fall('g', 'px', /Morgen ist „Messeaufbau" dran!/, 'gantt-morgen');
  await fall('w', 'm', /Gleich: „Teamrunde" um 10:00/, 'woche-gleich');
  await fall('i', 'b', /Ideen: 3\. Vorne liegt „Kekse mit Logo"/, 'ideen-vorne');
  await fall('k2', 'p2', /erledigt|ERLEDIGT/, 'kanban-erledigt');
  await fall('b', 'p2', /Boxer/, 'begruessen');
  await ctx.close();
}

/* ═══════════════════════ E: Einstellung ═══════════════════════ */
console.log('E  Einstellung');
{
  const { ctx, P } = await seite(BOARD());
  await einpassen(P);
  // Pixi markieren: der Schalter steht unter der Figur
  const r = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="px"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await P.mouse.click(r.x, r.y);
  await P.waitForSelector('.react-flow__node[data-id="px"] .pixi-kommentar', { timeout: 5000 });
  const lies = () => P.evaluate(() => { const k = document.querySelector('.react-flow__node[data-id="px"] .pixi-kommentar'); return { label: k.getAttribute('aria-label'), stufe: k.dataset.stufe, ls: localStorage.getItem('pixinotes-maskottchen-kommentar') }; });
  const e0 = await lies();
  pruefe('E1 Standard: selten', e0.stufe === 'selten' && e0.ls === null, e0);
  const vorher = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  await P.click('.react-flow__node[data-id="px"] .pixi-kommentar');
  const e1 = await lies();
  pruefe('E2 Klick: öfter (gemerkt im Gerät)', e1.stufe === 'oefter' && e1.ls === 'oefter', e1);
  await P.click('.react-flow__node[data-id="px"] .pixi-kommentar');
  const e2 = await lies();
  pruefe('E3 Klick: aus', e2.stufe === 'aus' && e2.ls === 'aus' && /aus/.test(e2.label), e2);
  const aus = await zaehler(P);
  pruefe('E4 aus: kein Zeitgeber', aus.laeuft === false, aus);
  const r0 = aus.reaktionen;
  const versuch = await P.evaluate(() => window.__pnKommentarJetzt('n1', 'px'));
  await P.waitForTimeout(800); // M585 bewusst fest: Nachweis, dass nach „aus" kein Kommentar kommt
  const nachher = await zaehler(P);
  const blase = (await pixi(P, 'px')).blase;
  // M599: der Schalter antwortet sofort — bei „aus" mit einem Abschied („Bin still."); das ist kein Kommentar zur Karte
  pruefe('E5 aus: kein Kommentar, keine Sprechblase (außer dem Abschied des Schalters)', versuch === false && nachher.reaktionen === r0 && (!blase || /still/.test(blase)) && !/Messestand/.test(blase), { versuch, nachher, blase });
  pruefe('E6 die Einstellung steht nicht im Board', (await P.evaluate(() => localStorage.getItem('pixinotes-board'))) === vorher || !/kommentar/.test(await P.evaluate(() => localStorage.getItem('pixinotes-board'))));
  // der Hund zeigt denselben Stand (gilt für alle Maskottchen)
  const rm = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="m"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 3 }; });
  await P.mouse.click(rm.x, rm.y);
  await P.waitForSelector('.react-flow__node[data-id="m"] .hund-kommentar', { timeout: 5000 });
  const hs = await P.evaluate(() => document.querySelector('.react-flow__node[data-id="m"] .hund-kommentar').dataset.stufe);
  pruefe('E7 der Schalter am Hund zeigt denselben Stand', hs === 'aus', hs);
  await P.click('.react-flow__node[data-id="m"] .hund-kommentar');
  const wieder = await warteBis(P, async () => (await zaehler(P)).laeuft, 3000);
  pruefe('E8 wieder an (selten): der Zeitgeber steht wieder', !!wieder, await zaehler(P));
  await ctx.close();
}

/* ═══════════════════════ F: Präsentation ═══════════════════════ */
console.log('F  Präsentation');
{
  const { ctx, P } = await seite(BOARD(), { takt: 600 });
  await einpassen(P);
  await P.keyboard.press('Alt+p');
  await P.waitForSelector('.presenter', { timeout: 10000 });
  const z0 = await zaehler(P);
  const v = await P.evaluate(() => window.__pnKommentarJetzt('n1', 'px'));
  await warteBis(P, async () => (await zaehler(P)).gesperrt >= z0.gesperrt + 3, 6000);
  const z1 = await zaehler(P);
  const blasen = await P.evaluate(() => [...document.querySelectorAll('.pixi-blase[data-an], .hund-blase[data-an]')].map((b) => b.textContent));
  pruefe('F1 in der Präsentation kein Kommentar, kein Vorlesen', v === false && z1.reaktionen === z0.reaktionen && z1.gesperrt > z0.gesperrt && !blasen.some((t) => /Messestand/.test(t)), { z0, z1, blasen });
  await ctx.close();
}

/* ═══════════════════════ G: Takt ═══════════════════════ */
console.log('G  Takt im Bild, kein Zeitgeber außerhalb');
{
  const { ctx, P } = await seite(BOARD(), { takt: 900 });
  await einpassen(P);
  const lauf = await warteBis(P, async () => (await zaehler(P)).reaktionen >= 2, 15000, 200);
  const z = await zaehler(P);
  pruefe('G1 mit kurzem Takt kommentieren sie von selbst', !!lauf, z);
  pruefe('G2 alle Sätze sicher', SICHER(z.letzte?.text ?? ''), z.letzte);
  await ctx.close();
}
{
  // Maskottchen aus dem Bild geschoben (Rad schiebt das Board): kein Zeitgeber, kein Kommentar
  const { ctx, P } = await seite(BOARD(), { takt: 600 });
  await einpassen(P);
  await warteBis(P, async () => (await zaehler(P)).laeuft, 5000);
  await P.mouse.move(30, 450);
  for (let i = 0; i < 8; i++) { await P.mouse.wheel(0, 900); await P.waitForTimeout(60); }
  const weg = await warteBis(P, () => P.evaluate(() => [...document.querySelectorAll('.pixi, .hund')].every((e) => e.hasAttribute('data-ruht'))), 5000);
  const z1 = await warteBis(P, async () => { const z = await zaehler(P); return z.laeuft === false ? z : null; }, 3000);
  await P.waitForTimeout(2000); // M585 bewusst fest: Nachweis, dass außerhalb des Bildes kein Zeitgeber gestellt wird
  const z2 = await zaehler(P);
  pruefe('G3 außerhalb des Bildes kein Zeitgeber und kein Kommentar', !!weg && !!z1 && z2.laeuft === false && z2.reaktionen === z1.reaktionen && z2.gestellt === z1.gestellt, { weg, z1, z2 });
  await ctx.close();
}

/* ═══════════════════════ H: nichts geschrieben, Tippen ═══════════════════════ */
console.log('H  Nichts in den Store, Tippen');
{
  const { ctx, P } = await seite(BOARD(), { ruhe: 900 });
  await einpassen(P);
  // Stand ruht?
  let st = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  await warteBis(P, async () => { const n = await P.evaluate(() => localStorage.getItem('pixinotes-board')); const gleich = n === st; st = n; return gleich; }, 5000, 700);
  await P.evaluate(() => { window.__setzen = 0; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'pixinotes-board') window.__setzen += 1; return o.call(this, k, v); }; });
  for (const [k, v] of [['n1', 'px'], ['k', 'm'], ['c', 'b']]) await ausloesen(P, k, v);
  await P.waitForTimeout(1500); // M585 bewusst fest: Nachweis, dass Kommentare nichts in den Stand schreiben
  const geschrieben = await P.evaluate(() => window.__setzen);
  pruefe('H1 Kommentare schreiben nichts in den gespeicherten Stand', geschrieben === 0, geschrieben);
  // Tippen in einer Karte: je Taste wird nichts gemessen; nach der Ruhe schaut einer zur Karte
  await warteBis(P, () => P.evaluate(() => !document.querySelector('.pixi[data-anim="lesen"], .pixi[data-anim="kratzen"]')), 5000);
  const k0 = (await zaehler(P)).karten;
  const r0 = (await zaehler(P)).reaktionen;
  for (let i = 0; i < 12; i++) {
    await P.evaluate(() => {
      const el = document.querySelector('.react-flow__node[data-id="n2"] .card-shell') ?? document.querySelector('.react-flow__node[data-id="n2"]');
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await P.waitForTimeout(60);
  }
  const k1 = (await zaehler(P)).karten;
  pruefe('H2 Tippen misst keine Karten', k1 === k0, { k0, k1 });
  // M616: Neben n2 steht nur der Boxer. Spielt er gerade eine eigene Aktion (er fängt von sich aus an, wann er will), versucht
  // es die App dreimal in rund fünf Sekunden und lässt es dann – mit Absicht (M599). Auf dem GitHub-Rechner traf das oft zu.
  // Sagt der Zähler „besetzt", wird darum noch einmal getippt; bleibt der Hinschauer ohne diesen Grund aus, ist die Reihe rot.
  let nach = null; const gruende = [];
  for (let runde = 0; runde < 4 && !nach; runde++) {
    await P.evaluate(() => { window.__pnKommentar.grund = ''; });
    if (runde) await P.evaluate(() => document.querySelector('.react-flow__node[data-id="n2"]').dispatchEvent(new Event('input', { bubbles: true })));
    nach = await warteBis(P, async () => { const z = await zaehler(P); return z.reaktionen > r0 ? z : null; }, 10000, 150);
    if (!nach) { const g = (await zaehler(P)).grund; gruende.push(g); if (g !== 'besetzt') break; }
  }
  if (gruende.length) console.log(`    vorher vergeblich: ${gruende.join(', ')}`);
  pruefe('H3 nach der Ruhe schaut ein Maskottchen zur geänderten Karte', !!nach && nach.letzte?.karte === 'n2', nach?.letzte ?? await zaehler(P));
  await ctx.close();
}

/* ═══════════════════════ I: Bewegung reduzieren ═══════════════════════ */
console.log('I  Bewegung reduzieren');
{
  const { ctx, P } = await seite(BOARD(), { reduziert: true });
  await einpassen(P);
  const ok1 = await ausloesen(P, 'k', 'm');
  const h = await warteBis(P, async () => { const x = await hund(P, 'm'); return x.blase ? x : null; }, 3000);
  pruefe('I1 nur die Sprechblase, keine Aktion', !!ok1 && !!h && !h.aktion && /fällig/.test(h.blase), h);
  const ok2 = await ausloesen(P, 'n1', 'px');
  const p = await warteBis(P, async () => { const x = await pixi(P, 'px'); return x.blase ? x : null; }, 3000);
  pruefe('I2 Pixi: nur die Sprechblase', !!ok2 && !!p && !['lesen', 'kratzen', 'nervoes'].includes(p.anim), p);
  await ctx.close();
}

/* ═══════════════════════ J: Bilder und Video ═══════════════════════ */
if (IDEEN) {
  console.log('J  Bilder und Video');
  mkdirSync(IDEEN, { recursive: true });
  for (const dunkel of [false, true]) {
    const art = dunkel ? 'dunkel' : 'hell';
    const vdir = path.join(SD, `m590-video-${art}`);
    mkdirSync(vdir, { recursive: true });
    const { ctx, P } = await seite([
      PIXI('px', 0, 0, {}, 144), NOTIZ('n1', 190, 10, ['Messestand planen und Prospekte drucken', 'Danach Kaffee']),
      HUND('m', 20, 380, 'mops', {}, 3), KANBAN('k', -320, 360, [
        { id: 't1', text: 'Standfläche buchen', col: 0, due: '2026-12-13' }, { id: 't2', text: 'Flyer drucken', col: 1 }, { id: 't3', text: 'Budget klären', col: 2 }]),
      HUND('b', 560, 360, 'boxer', {}, 3), IDEEN_K('i', 800, 380), GANTT('g', 520, 30),
    ], { dunkel, video: vdir });
    await einpassen(P);
    const bild = async (name) => { await P.waitForTimeout(450); await P.screenshot({ path: path.join(IDEEN, `m590-${name}-${art}.png`) }); };
    await ausloesen(P, 'n1', 'px'); await bild('pixi-notiz');
    await ausloesen(P, 'k', 'm'); await bild('mops-kanban');
    await ausloesen(P, 'i', 'b'); await bild('boxer-ideen');
    await P.waitForTimeout(2500); // M585 bewusst fest: nur für das Video (PN_IDEEN), die Blase steht
    await ausloesen(P, 'g', 'px'); await bild('pixi-termin');
    await ausloesen(P, 'b', 'm'); await bild('mops-begruesst');
    await P.waitForTimeout(3000); // M585 bewusst fest: nur für das Video (PN_IDEEN), Ausklang
    const v = P.video();
    await ctx.close();
    if (v) { const p = await v.path(); copyFileSync(p, path.join(IDEEN, `m590-maskottchen-nachbarn-${art}.webm`)); }
  }
  pruefe('J1 Bilder und Videos geschrieben', readdirSync(IDEEN).filter((f) => f.startsWith('m590-')).length >= 12, readdirSync(IDEEN));
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
