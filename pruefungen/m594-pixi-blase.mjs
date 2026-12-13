/**
 * M594 — Pixis Sprechblase bricht lange Sätze um (wie bei Mops und Boxer) und bleibt ganz sichtbar.
 *
 *   A  Deutsch: lange Kommentare von Pixi, Mops und Boxer (Notiz-Ausschnitt mit 30 Zeichen, Termin morgen, Ideen,
 *      Kontakt mit langem Namen): Text vollständig in der Blase (scrollWidth ≤ clientWidth, nichts abgeschnitten),
 *      höchstens drei Zeilen, Blase im Bild, mittig über der Figur, Pixi bricht um (≥ 2 Zeilen bei 30+ Zeichen).
 *   B  Die sprechende Figur liegt mit Blase über den Karten daneben (vorher deckte die Notiz Pixis Satzende zu).
 *   C  Englisch (oft länger): dieselben Messungen mit übersetztem Text.
 *   D  Jede Zoomstufe: hineingezoomt und herausgezoomt — umgebrochen, ≤ 3 Zeilen, im Bild.
 *   E  Am Rand des Bildes: die Blase rückt nach innen (Spitze bleibt über der Figur), oben ohne Platz klappt sie unter
 *      die Figur — auch unter den schwebenden Leisten oben (Logo, Aktionen, Reiter) liegt sie nie.
 *   F  Überlanger Text: höchstens drei Zeilen sichtbar, kein Überlauf nach rechts, auch ein sehr langes Wort bricht.
 *   G  Hell und dunkel: Schrift der Blase ≥ 4,5:1; Bilder (PN_IDEEN=<ordner>).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m594` (oder direkt `node pruefungen/m594-pixi-blase.mjs`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, statSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const IDEEN = process.env.PN_IDEEN ?? '';
const PORT = 5594 + Number(process.env.PN_PORT_VERSATZ || 0);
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
const HUND = (id, x, y, rasse, k = 2) => ({ id, type: 'hund', position: { x, y }, width: GROESSE[rasse][0] * k, height: GROESSE[rasse][1] * k, autoFit: false, data: { rasse, schlafen: false } });
const PIXI = (id, x, y, w = 96) => ({ id, type: 'pixi', position: { x, y }, width: w, height: w, autoFit: false, data: { schlafen: false } });
const absatz = (text) => ({ id: Math.random().toString(36).slice(2), type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children: [] });
const NOTIZ = (id, x, y, zeilen, w = 240) => ({ id, type: 'note', position: { x, y }, width: w, height: 110, autoFit: false, data: { color: 'yellow', blocks: zeilen.map(absatz) } });
const KONTAKT = (id, x, y) => ({ id, type: 'kontakt', position: { x, y }, width: 260, height: 160, autoFit: false, data: { name: 'Dr. Erika Mustermann-Schneiderhuber', firma: 'Muster GmbH' } });
const GANTT = (id, x, y) => ({ id, type: 'gantt', position: { x, y }, width: 420, height: 160, autoFit: false, data: { title: 'Messe', rows: [{ id: 'r1', name: 'Messeaufbau Halle drei', start: '2026-12-15', end: '2026-12-17' }] } });
const IDEEN_K = (id, x, y) => ({ id, type: 'bubbles', position: { x, y }, width: 320, height: 220, autoFit: false, data: { title: 'Messe-Ideen', frage: 'Was verteilen wir?',
  ideen: { i1: { text: 'Kekse mit Firmenlogo bedruckt', von: 'g:a', t: 1 }, i2: { text: 'Stoffbeutel', von: 'g:a', t: 1 } },
  stimmen: { 'i1|g:a': { n: 2, t: 1 }, 'i2|g:a': { n: 1, t: 1 } }, gruppen: {}, abstimmung: { phase: 'offen', punkte: 3, t: 1 } } });
// Notiz ohne Stichwort, erste Zeile mit vielen langen Wörtern: der Ausschnitt nimmt 2–4 Wörter bis 30 Zeichen
const LANG = ['Standfläche buchen Messeaufbau Prospektdruck'];

/** Fester „Jetzt" (Montag, 14.12.2026, 9:30), kein eigener Takt — die Reihe löst selbst aus */
async function seite(nodes, { dunkel = false, sprache = null, breite = 1440, hoehe = 900 } = {}) {
  const ctx = await browser.newContext({ locale: sprache === 'en' ? 'en-US' : 'de-DE', viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, colorScheme: dunkel ? 'dark' : 'light' });
  await ctx.addInitScript(([st, dunkel, sprache]) => {
    window.__pnKommentarMs = 3_600_000;
    window.__pnKommentarZeit = new Date(2026, 11, 14, 9, 30).getTime();
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    if (sprache) localStorage.setItem('pixinotes-sprache', sprache);
    localStorage.setItem('pixinotes-board', JSON.stringify(st));
  }, [ZUSTAND(nodes), dunkel, sprache]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await P.waitForFunction(() => !!window.__pnKommentar, null, { timeout: 30000 });
  await P.evaluate(() => document.fonts.ready);
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 8000, takt = 80) => {
  const ende = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > ende) return null; await P.waitForTimeout(takt); }
};
/** Ansicht ruhig: zwei Bilder lang dieselbe Lage des Viewports */
const ruhig = (P) => P.evaluate(() => new Promise((fertig) => {
  const vp = document.querySelector('.react-flow__viewport');
  let vor = ''; let gleich = 0;
  const schritt = () => { const t = vp?.style.transform ?? ''; gleich = t === vor ? gleich + 1 : 0; vor = t; if (gleich >= 3) fertig(t); else requestAnimationFrame(schritt); };
  requestAnimationFrame(schritt);
}));
async function einpassen(P) {
  await P.mouse.click(5, 450);
  await P.keyboard.press('f');
  await P.waitForTimeout(80);
  await ruhig(P);
}
/** Fläche mit dem Mausrad schwenken (panOnScroll), bis die Karte dort steht, wo `ziel` sie haben will */
async function schwenkenBis(P, id, ziel) {
  for (let i = 0; i < 10; i++) {
    const lage = await P.evaluate((id) => {
      const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect();
      const f = document.querySelector('.react-flow').getBoundingClientRect();
      // ein Punkt auf der leeren Fläche (Karten schlucken das Rad)
      let leer = null;
      for (let y = f.top + 120; y < f.bottom - 120 && !leer; y += 40) for (let x = f.left + 40; x < f.right - 40 && !leer; x += 40) {
        if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) leer = { x, y };
      }
      return { n: { l: r.left, r: r.right, t: r.top, b: r.bottom }, f: { l: f.left, r: f.right, t: f.top, b: f.bottom }, leer };
    }, id);
    const { dx, dy } = ziel(lage.n, lage.f);
    if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return true;
    if (!lage.leer) return false;
    await P.mouse.move(lage.leer.x, lage.leer.y);
    await P.mouse.wheel(-dx, -dy);
    await ruhig(P);
  }
  return false;
}
const zoom = (P) => P.evaluate(() => { const m = /scale\(([\d.]+)\)/.exec(document.querySelector('.react-flow__viewport')?.style.transform ?? ''); return m ? Number(m[1]) : 1; });
/** Eine Figur zur Karte daneben sprechen lassen — wiederholt, bis sie frei ist */
const ausloesen = (P, karte, von) => warteBis(P, () => P.evaluate(([k, v]) => window.__pnKommentarJetzt(k, v), [karte, von]), 9000, 250);
/** Wartet, bis die Blase steht (sichtbar, eingepasst) und misst sie */
async function blase(P, id) {
  return warteBis(P, () => P.evaluate((id) => new Promise((fertig) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const node = document.querySelector(`.react-flow__node[data-id="${id}"]`);
    const b = node?.querySelector('.pixi-blase, .hund-blase');
    if (!b || !b.hasAttribute('data-an')) return fertig(null);
    const innen = b.firstElementChild;
    const text = b.textContent ?? '';
    const tn = innen?.firstChild;
    const zeilen = new Set();
    if (tn) { const r = document.createRange(); r.selectNodeContents(tn); for (const q of r.getClientRects()) if (q.width > 0.5) zeilen.add(Math.round(q.top)); }
    const lh = parseFloat(getComputedStyle(b).lineHeight) * (b.getBoundingClientRect().height / b.offsetHeight || 1);
    const rb = b.getBoundingClientRect();
    const rf = document.querySelector('.react-flow').getBoundingClientRect();
    // schwebende Leisten oben (Logo, Aktionen, Reiter): die Blase darf nicht darunter liegen
    const unterLeiste = [...document.querySelectorAll('.logo-wrap, .top-actions, .tabs')].map((o) => o.getBoundingClientRect())
      .some((q) => q.width && q.bottom > rb.top && q.top < rb.bottom && q.right > rb.left && q.left < rb.right);
    const figur = node.querySelector('.pixi-svg, .hund-canvas').getBoundingClientRect();
    const spitze = getComputedStyle(b, '::after');
    const zIch = Number(getComputedStyle(node).zIndex) || 0;
    // Karten daneben (andere Maskottchen sprechen vielleicht gerade selbst und liegen dann ebenfalls oben)
    const zAndere = Math.max(...[...document.querySelectorAll('.react-flow__node:not(.react-flow__node-pixi):not(.react-flow__node-hund)')].map((n) => Number(getComputedStyle(n).zIndex) || 0));
    const s = rb.width / b.offsetWidth;
    fertig({
      text, zeilen: zeilen.size, sichtbareZeilen: Math.round((innen.clientHeight * s) / lh),
      sw: innen.scrollWidth, cw: innen.clientWidth, sh: innen.scrollHeight, ch: innen.clientHeight,
      bsw: b.scrollWidth, bcw: b.clientWidth,
      blase: { l: rb.left, r: rb.right, t: rb.top, b: rb.bottom, w: rb.width }, flaeche: { l: rf.left, r: rf.right, t: rf.top, b: rf.bottom },
      figur: { l: figur.left, r: figur.right, t: figur.top, b: figur.bottom, mitte: (figur.left + figur.right) / 2 },
      mitte: (rb.left + rb.right) / 2, spitzeX: rb.left + (parseFloat(spitze.left) + parseFloat(spitze.width) / 2) * s,
      unten: b.hasAttribute('data-unten'), unterLeiste, dx: b.style.getPropertyValue('--blase-dx'), zIch, zAndere, zoom: s,
    });
  }))), id), 6000, 120);
}
const imBild = (m) => !m.unterLeiste && m.blase.l >= m.flaeche.l - 0.5 && m.blase.r <= m.flaeche.r + 0.5 && m.blase.t >= m.flaeche.t - 0.5 && m.blase.b <= m.flaeche.b + 0.5;
const ganz = (m) => m.sw <= m.cw + 0.5 && m.bsw <= m.bcw + 0.5 && m.sh <= m.ch + 1 && m.zeilen <= 3;
const kurz = (m) => ({ text: m.text, zeilen: m.zeilen, sw: m.sw, cw: m.cw, sh: m.sh, ch: m.ch, blase: m.blase, flaeche: m.flaeche, mitte: m.mitte, figur: m.figur.mitte, z: [m.zIch, m.zAndere], dx: m.dx, unten: m.unten, unterLeiste: m.unterLeiste });
/** Kommentar auslösen, warten, bis ein neuer Satz in der Blase steht, und messen */
async function sprechen(P, karte, von) {
  // alte Blase abwarten (eine laufende Aktion lässt die Figur nicht sprechen)
  await warteBis(P, () => P.evaluate((v) => !document.querySelector(`.react-flow__node[data-id="${v}"] [data-an]`), von), 12000, 150);
  const gesagt = await ausloesen(P, karte, von);
  const z = await P.evaluate(() => JSON.parse(JSON.stringify(window.__pnKommentar)));
  const m = gesagt ? await blase(P, von) : null;
  return { m, regel: z.letzte?.regel ?? '', satz: z.letzte?.text ?? '' };
}
/** Prüft eine Blase: ganz sichtbar, ≤ 3 Zeilen, im Bild, über der Figur zentriert, über den Nachbarn */
function blasePruefen(name, e, { umbruch = false } = {}) {
  const m = e.m;
  if (!m) { pruefe(`${name}: Blase erscheint`, false, e); return; }
  pruefe(`${name}: „${m.text}" — ganz sichtbar, ${m.zeilen} Zeile(n)`, ganz(m) && m.zeilen >= 1, kurz(m));
  if (umbruch) pruefe(`${name}: langer Satz bricht um (≥ 2 Zeilen, Blase schmaler als vorher einzeilig)`, m.zeilen >= 2, kurz(m));
  pruefe(`${name}: Blase im Bild`, imBild(m), kurz(m));
  const versatz = m.dx ? 0 : Math.abs(m.mitte - m.figur.mitte);
  pruefe(`${name}: mittig über der Figur, Spitze über ihr`, versatz <= 2 && m.spitzeX >= m.figur.l && m.spitzeX <= m.figur.r, kurz(m));
  pruefe(`${name}: Figur liegt beim Sprechen über den Karten daneben`, m.zIch > m.zAndere, kurz(m));
}

const BOARD = () => [
  PIXI('px', 0, 0), NOTIZ('n1', 120, -10, LANG), GANTT('g', -480, -30),
  HUND('m', -60, 320, 'mops'), KONTAKT('c', -360, 330),
  HUND('b', 520, 300, 'boxer'), IDEEN_K('i', 700, 300),
];

async function reihe(sprache, kennung) {
  const { ctx, P } = await seite(BOARD(), { sprache });
  await einpassen(P);
  const lang = await P.evaluate(() => document.documentElement.lang);
  if (sprache === 'en') pruefe(`${kennung}0 englische Oberfläche`, lang === 'en', lang);
  // Pixi: Notiz-Ausschnitt (mehrmals, 2–4 Wörter), Termin morgen
  let laengste = null;
  for (let i = 0; i < 3; i++) {
    const e = await sprechen(P, 'n1', 'px');
    if (e.m && (!laengste || e.m.text.length > laengste.m.text.length)) laengste = e;
  }
  blasePruefen(`${kennung}1 Pixi zur Notiz`, laengste ?? { m: null }, { umbruch: (laengste?.m?.text.length ?? 0) >= 28 });
  const termin = await sprechen(P, 'g', 'px');
  pruefe(`${kennung}2 Regel „Termin morgen"`, termin.regel === 'gantt-morgen', termin);
  blasePruefen(`${kennung}2 Pixi zum Termin`, termin, { umbruch: true });
  if (sprache !== 'en') pruefe(`${kennung}2 kein Satzende fehlt („dran!")`, /dran!$/.test(termin.m?.text ?? ''), termin.m?.text);
  else pruefe(`${kennung}2 englischer Satz vollständig („tomorrow!")`, /tomorrow!$/.test(termin.m?.text ?? ''), termin.m?.text);
  // Mops: Kontakt mit langem Namen
  const mops = await sprechen(P, 'c', 'm');
  pruefe(`${kennung}3 Mops nennt den Kontakt`, /Erika/.test(mops.m?.text ?? ''), mops);
  blasePruefen(`${kennung}3 Mops zum Kontakt`, mops);
  // Boxer: Ideen mit langer führender Idee
  const boxer = await sprechen(P, 'i', 'b');
  blasePruefen(`${kennung}4 Boxer zu den Ideen`, boxer);
  if (IDEEN && sprache !== 'en') {
    await sprechen(P, 'g', 'px');
    await P.waitForTimeout(350);
    await P.screenshot({ path: path.join(IDEEN, 'm594-nachher-pixi-termin-hell.png') });
  }
  return { ctx, P };
}

/* ═══════════════════════ A, B: Deutsch ═══════════════════════ */
console.log('A/B  Deutsch: Pixi, Mops und Boxer mit langen Sätzen');
{
  const { ctx, P } = await reihe(null, 'A');

  /* ═══════════════════════ D: Zoomstufen ═══════════════════════ */
  console.log('D  Zoomstufen');
  const rf = await P.evaluate(() => { const r = document.querySelector('.react-flow').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  for (const [name, delta] of [['hineingezoomt', -400], ['herausgezoomt', 700]]) {
    await einpassen(P);
    const px = await P.evaluate(() => { const r = document.querySelector('.react-flow__node[data-id="px"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await P.mouse.move(delta < 0 ? px.x : rf.x, delta < 0 ? px.y : rf.y);
    const z0 = await zoom(P);
    await P.keyboard.down('Control');
    for (let i = 0; i < 8; i++) {
      await P.mouse.wheel(0, delta / 4);
      await ruhig(P);
      const zi = await zoom(P);
      if (delta < 0 ? zi > z0 * 1.6 : zi < z0 * 0.75) break;
    }
    await P.keyboard.up('Control');
    const z = await zoom(P);
    const e = await sprechen(P, 'g', 'px');
    pruefe(`D ${name}: Zoom ${z0.toFixed(2)} → ${z.toFixed(2)}`, delta < 0 ? z > z0 * 1.3 : z < z0 * 0.85, { z0, z });
    if (e.m) {
      pruefe(`D ${name}: ganz sichtbar, ≤ 3 Zeilen (${e.m.zeilen})`, ganz(e.m), kurz(e.m));
      pruefe(`D ${name}: Blase im Bild`, imBild(e.m), kurz(e.m));
    } else pruefe(`D ${name}: Pixi spricht (im Bild)`, false, e);
  }
  await ctx.close();
}

/* ═══════════════════════ C: Englisch ═══════════════════════ */
console.log('C  Englisch');
{ const { ctx } = await reihe('en', 'C'); await ctx.close(); }

/* ═══════════════════════ E: Rand des Bildes ═══════════════════════ */
console.log('E  Rand des Bildes');
{
  // Pixi an den rechten Rand schwenken: seine Blase ist breiter als er und liefe hinaus
  const { ctx, P } = await seite([NOTIZ('n0', -600, 0, ['Links']), GANTT('g', -440, 200), PIXI('px', 0, 220, 96)], { breite: 900, hoehe: 700 });
  await einpassen(P);
  await schwenkenBis(P, 'px', (n, f) => ({ dx: f.r - 4 - n.r, dy: 0 }));
  const e = await sprechen(P, 'g', 'px');
  if (e.m) {
    pruefe('E1 rechts: Blase im Bild', imBild(e.m), kurz(e.m));
    pruefe('E2 rechts: Blase nach innen gerückt (--blase-dx), Spitze über Pixi', !!e.m.dx && e.m.spitzeX >= e.m.figur.l && e.m.spitzeX <= e.m.figur.r, kurz(e.m));
    pruefe('E3 rechts: ganz sichtbar', ganz(e.m), kurz(e.m));
  } else pruefe('E1 Pixi spricht', false, e);
  // Pixi an die Oberkante: über ihm ist kein Platz
  await schwenkenBis(P, 'px', (n, f) => ({ dx: (f.l + f.r) / 2 - (n.l + n.r) / 2, dy: f.t + 4 - n.t }));
  const e2 = await sprechen(P, 'g', 'px');
  if (e2.m) {
    pruefe('E4 oben: Blase klappt unter die Figur, Spitze nach oben', e2.m.unten && e2.m.blase.t >= e2.m.figur.t, kurz(e2.m));
    pruefe('E5 oben: Blase im Bild, ganz sichtbar', imBild(e2.m) && ganz(e2.m), kurz(e2.m));
  } else pruefe('E4 Pixi spricht', false, e2);
  await ctx.close();
}

/* ═══════════════════════ F: überlanger Text ═══════════════════════ */
console.log('F  Überlanger Text');
{
  const { ctx, P } = await seite([PIXI('px', 0, 0), HUND('m', 300, 0, 'mops')]);
  await einpassen(P);
  for (const id of ['px', 'm']) {
    for (const t of ['Das ist ein sehr, sehr langer Satz, den keine Regel so sagen würde, und er geht immer weiter und weiter bis zum Ende der Welt.',
      'Donaudampfschifffahrtsgesellschaftskapitänswitwenrentenbescheid!']) {
      const m = await P.evaluate(([id, t]) => {
        const b = document.querySelector(`.react-flow__node[data-id="${id}"] .pixi-blase, .react-flow__node[data-id="${id}"] .hund-blase`);
        const innen = b.firstElementChild;
        innen.firstChild.data = t; b.dataset.an = '';
        const lh = parseFloat(getComputedStyle(b).lineHeight);
        const r = { sw: innen.scrollWidth, cw: innen.clientWidth, bsw: b.scrollWidth, bcw: b.clientWidth, zeilen: Math.round(innen.clientHeight / lh), klemme: getComputedStyle(innen).webkitLineClamp };
        delete b.dataset.an; innen.firstChild.data = '';
        return r;
      }, [id, t]);
      pruefe(`F ${id === 'px' ? 'Pixi' : 'Mops'} „${t.slice(0, 24)} …": höchstens drei Zeilen sichtbar, kein Überlauf zur Seite`, m.zeilen <= 3 && m.sw <= m.cw + 0.5 && m.bsw <= m.bcw + 0.5 && String(m.klemme) === '3', m);
    }
  }
  await ctx.close();
}

/* ═══════════════════════ G: hell und dunkel ═══════════════════════ */
console.log('G  Hell und dunkel');
const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const dunkel of [false, true]) {
  const art = dunkel ? 'dunkel' : 'hell';
  const { ctx, P } = await seite([
    // eine Karte weiter oben, damit über Pixi Platz bleibt (unter die Figur klappen prüft E)
    NOTIZ('n0', 760, -330, ['Ablage']), PIXI('px', 0, 0, 144), NOTIZ('n1', 190, 10, ['Messestand planen und Prospekte drucken', 'Danach Flyer falten']),
    HUND('m', 20, 380, 'mops', 3), HUND('b', 560, 360, 'boxer', 3), IDEEN_K('i', 800, 380), GANTT('g', 520, 30),
  ], { dunkel });
  await einpassen(P);
  const e = await sprechen(P, 'g', 'px');
  blasePruefen(`G ${art}: Pixi (groß) zum Termin`, e, { umbruch: true });
  const farben = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="px"] .pixi-blase'); const s = getComputedStyle(b); return { schrift: s.color, grund: s.backgroundColor }; });
  pruefe(`G ${art}: Schrift der Blase ≥ 4,5:1`, kontrast(farben.schrift, farben.grund) >= 4.5, farben);
  if (IDEEN) {
    mkdirSync(IDEEN, { recursive: true });
    await P.waitForTimeout(300);
    await P.screenshot({ path: path.join(IDEEN, `m594-nachher-pixi-termin-${art}.png`) });
    await sprechen(P, 'n1', 'px'); await P.waitForTimeout(300);
    await P.screenshot({ path: path.join(IDEEN, `m594-nachher-pixi-notiz-${art}.png`) });
    await sprechen(P, 'i', 'b'); await P.waitForTimeout(300);
    await P.screenshot({ path: path.join(IDEEN, `m594-nachher-boxer-ideen-${art}.png`) });
  }
  await ctx.close();
}
if (IDEEN) pruefe('G Bilder geschrieben', readdirSync(IDEEN).filter((f) => f.startsWith('m594-nachher-')).length >= 6, readdirSync(IDEEN));

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
