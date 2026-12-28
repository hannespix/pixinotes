/**
 * M617 — Finden, Öffnen, Aufgaben. Gemessen wird, was zu sehen ist (Lage der Karten, Ausschnitt, gewählte Zeile, Zahlen),
 * nicht, wie es heißt.
 *
 *   A  Aufschlagen: Ein Board ohne gemerkten Ausschnitt öffnet auf jedem Weg (Suche, Spalte, Portal, Übersicht, Tastatur)
 *      genauso eingepasst wie frisch geladen; ein eigener Ausschnitt bleibt; Handy und Tablet ebenso; sehr hohe Karte lesbar.
 *   S  Suche: Der beste Titel steht oben und ist gewählt, Enter öffnet genau ihn; Befehle über ein Schlagwort dahinter;
 *      Pfeiltasten durch alle Arten; Rollen für Vorleseprogramme; Fußzeile; Getipptes geht nicht verloren, solange sie lädt.
 *   T  Aufgaben: mittig auf dem freien Platz neben der Spalte, höchstens zwei Zeilen Filter, Zahlen an beiden Umfängen,
 *      „alle zeigen", die Wahl bleibt; aus der Übersicht heraus alle.
 *   E  Einstellungen gehen gleich im gewünschten Bereich auf (Nachtlauf m563 E4).
 *   H  Handy: ✕ direkt nach dem Öffnen einer Karte schließt sie (Nachtlauf m614 H2); ein Doppeltipp bedient weiter nichts.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m617`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5617 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M617_NUR ?? 'ASTEH';
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
/** Dateien der Suche auf Wunsch spät ausliefern (langsame Leitung) */
let sucheSpaet = 0;
const app = http.createServer(async (q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  if (sucheSpaet && /SearchOverlay.*\.js$/.test(f)) await new Promise((x) => setTimeout(x, sucheSpaet));
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

/* ═══════════════ Aufbau ═══════════════ */
const absatz = (id, text) => ({ id, type: 'paragraph', content: text });
const nz = (id, x, y, text, w = 260, h = 160) => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, data: { color: 'white', blocks: [{ id: `${id}h`, type: 'heading', props: { level: 2 }, content: text }, absatz(`${id}t`, 'Ein Satz dazu.')] } });
const haken = (id, x, y, titel, punkte) => ({ id, type: 'note', width: 280, height: 220, autoFit: false, position: { x, y }, data: { color: 'white', blocks: [{ id: `${id}h`, type: 'heading', props: { level: 2 }, content: titel }, ...punkte.map((t, i) => ({ id: `${id}${i}`, type: 'checkListItem', props: { checked: false }, content: t }))] } });
const kanban = (id, x, y, title, texte) => ({ id, type: 'kanban', width: 560, height: 300, position: { x, y }, data: { title, columns: ['Offen', 'In Arbeit', 'Fertig'], items: texte.map((text, i) => ({ id: `${id}${i}`, text, col: 0 })) } });
const board = (id, name, nodes) => ({ id, name, comments: [], edges: [], drawings: [], nodes });
const stand = (mehr = {}) => ({
  boards: [
    board('start', 'Startseite', [nz('s1', 0, 0, 'Willkommen'), kanban('s2', 320, 0, 'Diese Woche', ['Post öffnen', 'Blumen gießen']),
      { id: 'p1', type: 'portal', width: 220, height: 160, position: { x: 0, y: 220 }, data: { boardId: 'weit' } }]),
    // so groß, dass Zoom 1 am Rechner nicht reicht — und mit Karten, die ihre Höhe erst nach dem Laden kennen
    board('weit', 'Weit verstreut', [nz('w1', 0, 0, 'Oben links'), kanban('w2', 1500, 0, 'Rechts oben', ['Eins']), nz('w3', 0, 1100, 'Unten links'), nz('w4', 1800, 1100, 'Unten rechts')]),
    board('proz', 'Prozesse und Mindmap', [nz('q1', 0, 0, 'Ablauf', 300, 200), kanban('q2', 1300, 700, 'Schritte', ['Prüfen'])]),
    board('reise', 'Dienstreise', [nz('r1', 0, 0, 'Reisekosten'), haken('r2', 900, 700, 'Vor der Reise', ['Zug buchen', 'Hotel anfragen'])]),
    board('einkauf', 'Einkauf und Erledigungen', [haken('e1', 0, 0, 'Zettel', ['Milch', 'Brot', 'Der Einkauf für Sonntag'])]),
    board('hoch', 'Sehr hohe Karte', [nz('h1', 0, 0, 'Lange Liste', 640, 5200)]),
  ],
  spaces: [{ id: 'b', name: 'Arbeit', projects: [{ id: 'p', name: 'Allgemein', boardIds: ['start', 'weit', 'proz', 'reise', 'einkauf', 'hoch'] }] }],
  activeId: 'start', view: 'board', ...mehr,
});
const GROESSE = { pc: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, handy: { width: 412, height: 880 } };
async function seite(st, { art = 'pc', dunkel = false, sprache } = {}) {
  const ctx = await browser.newContext({ viewport: GROESSE[art], deviceScaleFactor: 1, locale: 'de-DE', hasTouch: art !== 'pc', isMobile: art === 'handy', colorScheme: dunkel ? 'dark' : 'light' });
  await ctx.addInitScript(({ s, sprache: sp }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    if (sp) localStorage.setItem('pixinotes-sprache', sp);
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, { s: st, sprache });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'load' });
  return { ctx, P };
}
/** Ausschnitt des Boards und wie viele Karten darüber hinausragen */
const lage = (P) => P.evaluate(() => {
  const v = document.querySelector('.react-flow__viewport'); const f = document.querySelector('.react-flow');
  if (!v || !f) return null;
  const m = new DOMMatrixReadOnly(getComputedStyle(v).transform); const F = f.getBoundingClientRect();
  const ks = [...document.querySelectorAll('.react-flow__node')].map((k) => ({ id: k.dataset.id, r: k.getBoundingClientRect() })).filter((k) => k.r.width > 0);
  return {
    z: m.a, x: m.e, y: m.f, karten: ks.map((k) => k.id).sort().join(','),
    ab: ks.filter(({ r }) => r.left < F.left - 1 || r.top < F.top - 1 || r.right > F.right + 1 || r.bottom > F.bottom + 1).map((k) => k.id),
  };
});
/** … sobald die Karte da ist und sich der Ausschnitt 700 ms nicht mehr bewegt */
async function ruhig(P, karte, max = 9000) {
  await P.waitForSelector(`.react-flow__node[data-id="${karte}"]`, { state: 'attached', timeout: max });
  let vor = null; let seit = Date.now(); const ende = Date.now() + max;
  while (Date.now() < ende) {
    const l = await lage(P); const t = JSON.stringify(l && [l.z.toFixed(4), Math.round(l.x), Math.round(l.y), l.karten, l.ab]);
    if (t !== vor) { vor = t; seit = Date.now(); } else if (Date.now() - seit > 700) return l;
    await P.waitForTimeout(60);
  }
  return lage(P);
}
const warteBis = async (P, f, max = 4000) => { const e = Date.now() + max; for (;;) { if (await f().catch(() => false)) return true; if (Date.now() > e) return false; await P.waitForTimeout(40); } };
const gleich = (a, b) => !!a && !!b && Math.abs(a.z - b.z) < 0.02 && Math.abs(a.x - b.x) < 24 && Math.abs(a.y - b.y) < 24;
const kurz = (l) => l && `Zoom ${l.z.toFixed(3)} bei ${Math.round(l.x)}/${Math.round(l.y)}, abgeschnitten: ${l.ab.join(' ') || 'nichts'}`;
const ERSTE = { start: 's1', weit: 'w1', proz: 'q1', reise: 'r1', einkauf: 'e1', hoch: 'h1' };
const NAME = Object.fromEntries(stand().boards.map((b) => [b.id, b.name]));
const suche = async (P, text) => { if (!(await P.locator('.search-box').count())) await P.keyboard.press('Control+k'); await P.waitForSelector('.search-box input'); if (text !== undefined) { await P.locator('.search-box input').fill(text); await P.waitForFunction((t) => document.querySelector('.search-box input')?.value === t, text); await P.waitForTimeout(120); } };
const zeilen = (P) => P.evaluate(() => [...document.querySelectorAll('.search-results button')].map((e) => ({ titel: e.querySelector('.hit-title')?.textContent ?? '', wahl: e.getAttribute('aria-selected') === 'true', befehl: !!e.closest('.search-cmds') && !/Board öffnen/.test(e.textContent), board: /Board öffnen/.test(e.textContent), id: e.id })));

/** Die Board-Zeile der Suche (am Text erkannt: den Tooltip nimmt die App beim Zeigen an sich) */
const boardTreffer = (P) => P.locator('.search-results button').filter({ hasText: 'Board öffnen' }).first();

const frisch = {};
const wieFrisch = async (id, art) => {
  const k = `${art}-${id}`;
  if (!frisch[k]) { const { ctx, P } = await seite(stand({ activeId: id }), { art }); frisch[k] = await ruhig(P, ERSTE[id]); await ctx.close(); }
  return frisch[k];
};

// ══ A ═══════════════════════════════════════════════════════════════
if (NUR.includes('A')) {
  console.log('\n════ A: Aufschlagen ════');
  const wege = {
Suche: async (P, id) => { await suche(P, NAME[id]); await boardTreffer(P).click(); },
    Spalte: async (P, id) => { await P.locator('.side-board-name').filter({ hasText: NAME[id] }).first().click(); },
    Tastatur: async (P, id) => { await P.mouse.click(1420, 450); await P.keyboard.press(`Alt+${Object.keys(ERSTE).indexOf(id) + 1}`); },
    Übersicht: async (P, id) => {
      await P.locator('.tab-home').first().click();
      const g = P.locator('.ovc-board, .react-flow__node-ovBoard').filter({ hasText: NAME[id] }).first();
      await g.waitFor({ timeout: 8000 }); await P.waitForTimeout(700);
      await g.getByText(NAME[id], { exact: true }).first().click({ timeout: 5000 }).catch(() => {});
    },
  };
  for (const [weg, los] of Object.entries(wege)) {
    const schlecht = [];
    const { ctx, P } = await seite(stand());
    await ruhig(P, 's1');
    for (const id of ['weit', 'proz', 'reise', 'einkauf']) {
      await los(P, id);
      const l = await ruhig(P, ERSTE[id]).catch(() => null); const s = await wieFrisch(id, 'pc');
      if (!gleich(l, s) || l.ab.length) schlecht.push(`${NAME[id]}: ${kurz(l)} – frisch ${kurz(s)}`);
    }
    if (weg === 'Übersicht') {
      await P.locator('.tab-home').first().click(); const g = P.locator('.react-flow__node-ovBoard').filter({ hasText: NAME.einkauf }).first(); await g.waitFor(); await P.waitForTimeout(700);
      await g.getByText(NAME.einkauf, { exact: true }).first().dblclick(); const l = await ruhig(P, 'e1');
      pruefe('A1b Doppelklick auf die Kachel öffnet nur das Board: keine leere Notiz, keine Karte geht auf', l.karten === 'e1' && gleich(l, await wieFrisch('einkauf', 'pc')) && (await P.locator('.focus-x').count()) === 0, kurz(l) + ' ' + l.karten);
    }
    pruefe(`A1 ${weg}: vier Boards nacheinander, jedes eingepasst wie frisch geladen, keine Karte angeschnitten`, schlecht.length === 0, schlecht);
    await ctx.close();
  }
  {
    const { ctx, P } = await seite(stand()); await ruhig(P, 's1');
    await P.locator('.portal-open').first().click();
    const l = await ruhig(P, 'w1'); const s = await wieFrisch('weit', 'pc');
    pruefe('A2 Portal-Karte: ebenso', gleich(l, s) && l.ab.length === 0, `${kurz(l)} – frisch ${kurz(s)}`);
    // eigener Ausschnitt: hineinzoomen, weg, wieder hin
    await P.mouse.move(900, 500);
    await P.keyboard.down('Control'); for (let i = 0; i < 4; i++) { await P.mouse.wheel(0, -120); await P.waitForTimeout(60); } await P.keyboard.up('Control');
    const mein = await ruhig(P, 'w1');
    await suche(P, NAME.reise); await P.keyboard.press('Enter'); await ruhig(P, 'r1');
    await suche(P, NAME.weit); await P.keyboard.press('Enter');
    const wieder = await ruhig(P, 'w1');
    pruefe('A3 der eigene Ausschnitt bleibt: nach dem Zurückkommen steht das Board, wie man es verlassen hat', Math.abs(mein.z - s.z) > 0.05 && gleich(mein, wieder), `verlassen ${kurz(mein)} – zurück ${kurz(wieder)}`);
    // wer sofort nach dem Öffnen selbst greift, dem fährt nichts mehr dazwischen
    await suche(P, NAME.proz); await P.keyboard.press('Enter');
    await P.waitForSelector('.react-flow__node[data-id="q1"]', { state: 'attached' });
    await P.mouse.move(700, 800); await P.mouse.wheel(0, 240); await P.waitForTimeout(150);
    const nach = await lage(P); await P.waitForTimeout(2500); const spaeter = await lage(P);
    pruefe('A4 wer gleich nach dem Öffnen selbst schwenkt, dem rückt nichts nach', gleich(nach, spaeter) && Math.abs(nach.y - spaeter.y) < 3, `${kurz(nach)} – später ${kurz(spaeter)}`);
    await ctx.close();
  }
  for (const art of ['tablet', 'handy']) {
    const { ctx, P } = await seite(stand(), { art }); await ruhig(P, 's1');
    const schlecht = [];
    for (const id of ['weit', 'proz', 'reise']) {
      await suche(P, NAME[id]); await boardTreffer(P).tap();
      const l = await ruhig(P, ERSTE[id]); const s = await wieFrisch(id, art);
      if (!gleich(l, s) || l.ab.length) schlecht.push(`${NAME[id]}: ${kurz(l)} – frisch ${kurz(s)}`);
    }
    pruefe(`A5 ${art === 'handy' ? 'Handy' : 'Tablet'}: über die Suche eingepasst wie frisch geladen`, schlecht.length === 0, schlecht);
    await suche(P, NAME.hoch); await boardTreffer(P).tap();
    const h = await ruhig(P, 'h1'); const g = GROESSE[art].width;
    const breit = await P.evaluate(() => { const r = document.querySelector('.react-flow__node[data-id="h1"]').getBoundingClientRect(); return { l: r.left, r: r.right, o: r.top }; });
    pruefe('A6 … eine einzelne, sehr hohe Karte füllt die Breite und beginnt oben (nicht als Strich in der Mitte)', breit.r - breit.l > g * 0.45 && breit.l >= -1 && breit.r <= g + 1 && breit.o > 0 && breit.o < 200, { ...breit, z: h.z });
    await ctx.close();
  }
}

// ══ S ═══════════════════════════════════════════════════════════════
if (NUR.includes('S')) {
  console.log('\n════ S: Suche ════');
  const { ctx, P } = await seite(stand()); await ruhig(P, 's1');
  const erste = async (q) => { await suche(P, q); const z = await zeilen(P); return z; };
  let z = await erste('Pro');
  pruefe('S1 „Pro": oben und gewählt steht das Board „Prozesse und Mindmap", nicht ein Befehl mit „pro" im Schlagwort', z[0]?.board && z[0].titel === NAME.proz && z[0].wahl && z.filter((e) => e.wahl).length === 1, z.slice(0, 4));
  z = await erste('reise');
  const rang = (t) => z.findIndex((e) => e.titel.includes(t));
  pruefe('S2 „reise": Wortanfang im Titel („Reisekosten", „Vor der Reise") vor „Dienstreise"', rang('Reisekosten') >= 0 && rang('Dienstreise') > rang('Reisekosten') && z[0].wahl, z.map((e) => e.titel));
  z = await erste('einkauf');
  pruefe('S3 „einkauf": erst das Board mit dem Wort vorn im Namen, der Fund im Text dahinter', z[0].titel === NAME.einkauf && z.length >= 2 && z.findIndex((e) => e.titel === 'Zettel') > 0, z.map((e) => e.titel));
  z = await erste('dunkel');
  pruefe('S4 „dunkel": kein Titel passt – dann ein Befehl über sein Schlagwort', z[0]?.befehl && /Einstellungen/.test(z[0].titel), z.slice(0, 3));
  z = await erste('besprechung');
  pruefe('S5 „besprechung" findet eine Vorlage bzw. einen Befehl', z.length > 0 && z[0].befehl, z.slice(0, 3));
  z = await erste('einstelungen');
  pruefe('S6 Tippfehler: „einstelungen" findet die Einstellungen', /Einstellungen/.test(z[0]?.titel ?? ''), z.slice(0, 3));
  // Pfeile und Rollen
  z = await erste('reise');
  const rollen = () => P.evaluate(() => { const i = document.querySelector('.search-box input'); const a = document.getElementById(i.getAttribute('aria-activedescendant')); return { rolle: i.getAttribute('role'), liste: document.getElementById(i.getAttribute('aria-controls'))?.getAttribute('role'), offen: i.getAttribute('aria-expanded'), option: a?.getAttribute('role'), gewaehlt: a?.getAttribute('aria-selected'), titel: a?.querySelector('.hit-title')?.textContent, fokus: document.activeElement === i }; });
  const r0 = await rollen(); await P.keyboard.press('ArrowDown'); const r1 = await rollen(); await P.keyboard.press('ArrowUp'); const r2 = await rollen();
  pruefe('S7 ↓ und ↑ gehen durch alle Arten; der Fokus bleibt im Feld, die gewählte Zeile ist benannt (combobox/listbox/option)', r0.rolle === 'combobox' && r0.liste === 'listbox' && r0.offen === 'true' && r0.option === 'option' && r0.gewaehlt === 'true' && r0.fokus && r1.fokus && r0.titel === z[0].titel && r1.titel === z[1].titel && r2.titel === z[0].titel, [r0, r1, r2]);
  // ruhender Zeiger nimmt die Vorwahl nicht an sich
  const zweite = await P.locator('.search-results button').nth(1).boundingBox();
  await P.keyboard.press('Escape'); await P.mouse.move(zweite.x + 40, zweite.y + 10);
  z = await erste('reise');
  pruefe('S8 liegt der Zeiger ruhig über der Liste, bleibt beim Tippen die beste Zeile gewählt', z[0].wahl, z.slice(0, 3));
  // Enter tut, was gewählt ist
  await P.locator('.search-box input').fill('Pro'); await P.waitForTimeout(150); await P.keyboard.press('Enter');
  pruefe('S9 Enter bei „Pro" öffnet das Board „Prozesse und Mindmap"', await warteBis(P, async () => (await P.locator('.react-flow__node[data-id="q1"]').count()) === 1) && (await P.locator('.einst').count()) === 0);
  await suche(P, 'dunkel'); await P.keyboard.press('Enter');
  pruefe('S10 Enter bei „dunkel" öffnet die Einstellungen', await warteBis(P, async () => (await P.locator('.einst').count()) === 1));
  await P.keyboard.press('Escape'); await P.waitForSelector('.einst', { state: 'detached' });
  // leere Suche, Fußzeile
  await suche(P, '');
  pruefe('S11 ohne Eingabe: kein Fehler, die Befehle bzw. der Hinweis stehen da', (await P.locator('.search-box').innerText()).trim().length > 10);
  const fuss = (Q) => Q.evaluate(() => { const f = document.querySelector('.search-footer'); const s = (e) => !!e && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'; const zeilenHoehen = [...f.children].filter(s).map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)); return { hoehe: Math.round(f.getBoundingClientRect().height), zeilen: new Set(zeilenHoehen.map((y) => Math.round(y / 8))).size, tasten: s(f.querySelector('.such-tasten')), text: f.innerText }; });
  const f1 = await fuss(P);
  pruefe('S12 Fußzeile am Rechner: eine Zeile mit den Tasten', f1.zeilen === 1 && f1.hoehe <= 48 && f1.tasten, f1);
  await ctx.close();
  {
    const { ctx: c2, P: Q } = await seite(stand(), { art: 'handy' }); await ruhig(Q, 's1');
    await suche(Q, 'Pro'); const f2 = await fuss(Q);
    pruefe('S13 am Handy nennt sie keine Tasten, die es dort nicht gibt', !f2.tasten && !/Esc|Enter|↑/.test(f2.text), f2);
    await c2.close();
  }
  {
    // Strg+K und gleich lostippen, während die Datei der Suche noch lädt (Nachtlauf m382 E3)
    sucheSpaet = 2500;
    const { ctx: c3, P: Q } = await seite(stand()); await Q.waitForSelector('.react-flow__node[data-id="s1"]');
    await Q.mouse.click(1420, 450);
    const vorher = await Q.locator('.react-flow__node').count();
    await Q.keyboard.press('Control+k'); const warDa = await Q.locator('.search-box').count();
    await Q.keyboard.type('nProx'); await Q.keyboard.press('Backspace');
    await Q.waitForSelector('.search-box input', { timeout: 9000 });
    const wert = await Q.locator('.search-box input').inputValue(); await Q.keyboard.type('z');
    pruefe('S14 Getipptes geht nicht verloren, solange die Suche noch lädt – und trifft nicht das Board („n" legt keine Notiz an)', warDa === 0 && wert === 'nPro' && (await Q.locator('.search-box input').inputValue()) === 'nProz' && (await Q.locator('.react-flow__node').count()) === vorher, { warDa, wert });
    await c3.close(); sucheSpaet = 0;
  }
  {
    // … und aus einer Tabelle heraus: Zelle ausgewählt bzw. in Bearbeitung (Nachtlauf m382 E3, „emplate" stand in der Zelle)
    const mitTabelle = stand(); mitTabelle.boards[0].nodes.push({ id: 'tab', type: 'sheet', width: 420, height: 260, position: { x: 320, y: 340 }, data: { title: 'Zahlen', cols: 4, rows: 6, cells: { A1: 'x' } } });
    const { ctx: c5, P: Q } = await seite(mitTabelle); await ruhig(Q, 'tab');
    const erg = [];
    for (const bearbeiten of [false, true, false, true]) {
      await Q.locator('.sheet-zelle').nth(6).click(); await Q.waitForSelector('.sheet-eingabe');
      if (!bearbeiten) { await Q.keyboard.press('Escape'); await Q.waitForSelector('.sheet-eingabe', { state: 'detached' }); }
      await Q.keyboard.press('Control+k'); await Q.keyboard.type('template');
      await Q.waitForSelector('.search-box input', { timeout: 5000 }).catch(() => {}); await Q.waitForTimeout(150);
      erg.push(await Q.locator('.search-box input').inputValue({ timeout: 500 }).catch(() => 'keine Suche'));
      await Q.keyboard.press('Escape'); await Q.waitForSelector('.search-box', { state: 'detached' }).catch(() => {});
    }
    const zellen = await Q.locator('.sheet-zelle').allInnerTexts();
    pruefe('S16 Strg+K und lostippen aus einer Tabellen-Zelle: alles steht in der Suche, nichts in der Tabelle', erg.every((x) => x === 'template') && !zellen.some((x) => /[templa]{2}/.test(x)), { erg, zellen: zellen.filter(Boolean) });
    await c5.close();
  }
  {
    const { ctx: c4, P: Q } = await seite(stand(), { sprache: 'en' }); await ruhig(Q, 's1');
    await suche(Q, 'settings'); const e = await zeilen(Q); const t = await Q.locator('.search-box').innerText();
    pruefe('S15 englische Oberfläche: „settings" oben, Überschriften und Fußzeile englisch', /Settings/.test(e[0]?.titel ?? '') && !/Befehle|wählen|schließt|Zuletzt/.test(t), t.slice(0, 200));
    await c4.close();
  }
}

// ══ T ═══════════════════════════════════════════════════════════════
if (NUR.includes('T')) {
  console.log('\n════ T: Aufgaben ════');
  const { ctx, P } = await seite(stand({ activeId: 'reise' })); await ruhig(P, 'r1');
  const auf = async (Q) => { await Q.locator('[data-taste="aufgaben"]').first().click(); await Q.waitForSelector('.taskhub'); };
  const bild = (Q) => Q.evaluate(() => {
    const r = (e) => e.getBoundingClientRect(); const hub = document.querySelector('.taskhub'); const h = r(hub);
    const spalte = document.querySelector('.tabs.spalte'); const s = spalte ? r(spalte).right : 0;
    const zu = [...hub.querySelectorAll('.taskhub-filters')].filter((e) => r(e).height > 0);
    const inhalt = r(zu[0]); const mitten = new Set(zu.flatMap((e) => [...e.querySelectorAll('button, select, input')]).map((e) => r(e)).filter((x) => x.width > 0).map((x) => Math.round((x.top + x.height / 2) / 12)));
    const zahl = (t) => Number(hub.querySelector(`[data-taste="${t}"] b`)?.textContent ?? NaN); const an = (t) => hub.querySelector(`[data-taste="${t}"]`)?.getAttribute('aria-pressed') === 'true';
    return { spalte: s, hub: [h.left, h.right], links: inhalt.left - Math.max(s, h.left), rechts: innerWidth - inhalt.right, reihen: mitten.size, ueber: hub.scrollWidth - hub.clientWidth,
      hier: zahl('aufgaben-board'), alle: zahl('aufgaben-alle'), hierAn: an('aufgaben-board'), alleAn: an('aufgaben-alle'), zeilen: hub.querySelectorAll('.task-row').length, badge: Number(document.querySelector('[data-taste="aufgaben"] .tab-badge')?.textContent ?? NaN), mehr: hub.querySelectorAll('[data-taste="aufgaben-alle-zeigen"]').length };
  });
  await auf(P);
  let b = await bild(P);
  pruefe('T1 die Ansicht liegt neben der Spalte, der Inhalt mittig auf dem freien Platz', b.spalte > 200 && Math.abs(b.links - b.rechts) <= 12, b);
  pruefe('T2 höchstens zwei Zeilen Filter, nichts läuft über', b.reihen <= 2 && b.ueber <= 0, b);
  pruefe('T3 die Zahl der Spalte findet sich im Fenster wieder: „Alle Boards" trägt dieselbe, das Board seine eigene – und so viele Zeilen stehen da', b.badge === b.alle && b.alle > b.hier && b.hierAn && b.zeilen === b.hier, b);
  pruefe('T4 am Ende der Liste steht, dass es mehr gibt', b.mehr === 1, b);
  await P.locator('[data-taste="aufgaben-alle-zeigen"]').click();
  b = await bild(P);
  pruefe('T5 „alle zeigen": jede Aufgabe steht da, der Umschalter sagt es', b.alleAn && !b.hierAn && b.zeilen === b.alle && b.mehr === 0, b);
  await P.keyboard.press('Escape'); await P.waitForSelector('.taskhub', { state: 'detached' }); await auf(P);
  const c = await bild(P); await P.reload({ waitUntil: 'load' }); await ruhig(P, 'r1'); await auf(P); const d = await bild(P);
  pruefe('T6 die Wahl bleibt: nach dem Schließen und nach dem Neuladen', c.alleAn && d.alleAn, [c.alleAn, d.alleAn]);
  await ctx.close();
  {
    const { ctx: c2, P: Q } = await seite(stand({ activeId: 'reise' })); await ruhig(Q, 'r1');
    await Q.locator('.tab-home').first().click(); await Q.waitForTimeout(500); await auf(Q);
    const e = await bild(Q);
    pruefe('T7 aus der Übersicht heraus (kein Board offen) zeigt sie alle Boards', e.alleAn && e.zeilen === e.alle, e);
    await c2.close();
  }
  for (const art of ['tablet', 'handy']) {
    const { ctx: c3, P: Q } = await seite(stand({ activeId: 'reise' }), { art, dunkel: true }); await ruhig(Q, 'r1');
    await Q.keyboard.press('Alt+t'); await Q.waitForSelector('.taskhub'); await Q.waitForTimeout(300);
    const e = await bild(Q); const klein = await Q.evaluate(() => [...document.querySelectorAll('.taskhub-filters button, .taskhub-filters select')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0 && r.height < 43.5).length);
    pruefe(`T8 ${art === 'handy' ? 'Handy' : 'Tablet'}, dunkel: zwei Zeilen, nichts läuft über, Tippflächen ≥ 44`, e.reihen <= 2 && e.ueber <= 0 && klein === 0, { ...e, klein });
    await c3.close();
  }
}

// ══ E ═══════════════════════════════════════════════════════════════
if (NUR.includes('E')) {
  console.log('\n════ E: Einstellungen im gewünschten Bereich ════');
  const { ctx, P } = await seite(stand()); await ruhig(P, 's1');
  // zuletzt offener Bereich: etwas anderes als „sync"
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('pixinotes:sync-status', { detail: { source: 'ordner', state: 'conflict' } })));
  await suche(P, 'einstellungen'); await P.keyboard.press('Enter'); await P.waitForSelector('.einst');
  await P.locator('.einst-liste [aria-controls="einst-inhalt-daten"]').first().click().catch(() => {}); await P.waitForTimeout(200);
  await P.keyboard.press('Escape'); await P.waitForSelector('.einst', { state: 'detached' });
  // ab jetzt jedes Bild festhalten: welche Bereiche sind offen, sobald das Fenster steht?
  await P.evaluate(() => {
    window.__bilder = [];
    const los = () => { if (document.querySelector('.einst')) window.__bilder.push([...document.querySelectorAll('[id^="einst-inhalt-"]:not([hidden])')].map((e) => e.id.replace('einst-inhalt-', '')).join(',')); requestAnimationFrame(los); };
    new MutationObserver(() => { if (document.querySelector('.einst')) window.__bilder.push([...document.querySelectorAll('[id^="einst-inhalt-"]:not([hidden])')].map((e) => e.id.replace('einst-inhalt-', '')).join(',')); }).observe(document.body, { childList: true, subtree: true });
    requestAnimationFrame(los);
  });
  await P.locator('.sync-status').click({ timeout: 5000 }); await P.waitForSelector('.einst'); await P.waitForTimeout(400);
  const bilder = await P.evaluate(() => [...new Set(window.__bilder)]);
  pruefe('E1 der Status-Chip der Synchronisation öffnet die Einstellungen vom ersten Bild an in „Synchronisation" (kein kurz aufblitzender anderer Bereich)', bilder.join('|') === 'sync', bilder);
  await ctx.close();
}

// ══ H ═══════════════════════════════════════════════════════════════
if (NUR.includes('H')) {
  console.log('\n════ H: Handy – schließen, kaum dass die Karte offen ist ════');
  const { ctx, P } = await seite(stand(), { art: 'handy' }); await ruhig(P, 's1');
  const tippe = async (cdp, x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const cdp = await ctx.newCDPSession(P);
  const offen = () => P.locator('.focus-sheet, [data-taste="fokus-zu"], .fokus-kopf').count();
  const k = await P.locator('.react-flow__node[data-id="s1"]').boundingBox();
  // Wo ist der Schließen-Knopf? Einmal in Ruhe öffnen und nachsehen
  await tippe(cdp, k.x + k.width / 2, k.y + k.height / 2);
  const zuKnopf = P.locator('button[aria-label^="Schließen"], button[title^="Schließen"], button[title^="Zurück zum Board"]').first();
  await zuKnopf.waitFor({ timeout: 6000 }); await P.waitForTimeout(900);
  const z = await zuKnopf.boundingBox(); await zuKnopf.tap(); await zuKnopf.waitFor({ state: 'detached', timeout: 6000 }).catch(() => {}); await P.waitForTimeout(900);
  const k2 = await P.locator('.react-flow__node[data-id="s1"]').boundingBox();
  const uhr = Date.now(); await tippe(cdp, k2.x + k2.width / 2, k2.y + k2.height / 2);
  await zuKnopf.waitFor({ timeout: 4000 }); const nach = Date.now() - uhr;
  await tippe(cdp, z.x + z.width / 2, z.y + z.height / 2);
  const zu = await warteBis(P, async () => (await zuKnopf.count()) === 0, 2500);
  console.log(`    ✕ kam ${nach} ms nach dem ersten Tipp`);
  pruefe('H1 ✕ direkt nach dem Öffnen schließt die Karte (der Tipp wird nicht verschluckt)', zu && nach < 500, { zu, nach });
  void offen;
  await ctx.close();
}

pruefe('Z keine Fehler der Seite', fehler.length === 0, fehler.slice(0, 3));
await browser.close(); app.close();
console.log(`\n  m617-finden-oeffnen-aufgaben: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
