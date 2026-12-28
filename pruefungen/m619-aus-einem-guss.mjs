/**
 * M619 — Aus einem Guss: Begrüßung, Menüs, Spalte. Gemessen wird, was man sieht (Maße, Farben, Texte je Eingabeart).
 *
 *   W  Begrüßung, Willkommens-Notiz und Suchfeld nennen am Finger Gesten, am Rechner Maus und Tasten — DE und EN.
 *   S  Ein Schleier: hinter Begrüßung, Einstellungen, Hilfe, Suche und Navigation dieselbe Farbe, in jedem Design,
 *      hell und dunkel; in Klassisch neutral (kein Braunstich).
 *   T  Titel der Fenster und Seiten stehen in der Titelschrift des Designs, das Logo bleibt.
 *   D  Dock-⋯: Gruppen, jede Zeile einzeilig, Zeilenhöhe wie im Rechtsklick-Menü (Finger ≥ 44), Kürzel rechts,
 *      „Einpassen" trägt überall dasselbe Symbol.
 *   P  Palette: jedes Modul hat ein eigenes Symbol, der Hinweis steht in einer Zeile über die volle Breite; am Telefon
 *      läuft die Liste weich aus und das Suchfeld bleibt stehen.
 *   R  Impressum und Datenschutz: am Fuß der Spalte, ohne Spalte in der Ecke — ganz im Bild, ein Klick.
 *   N  Spalte: genau ein Ort markiert, alle Zahlen auf einer Kante, das ⋯ blendet die Zahl über.
 *   U  Übersicht: beim Öffnen ist jede Schrift der Kacheln ≥ 11 Punkte groß, die Vorschau füllt den Rest der Kachel, die
 *      Kacheln nutzen die Breite; Projekte brechen um; Ziehen in ein Projekt einer anderen Zeile; Handy: ⋯ verdeckt nichts.
 *   H  Hilfe: „Erste Schritte" höchstens sechs Punkte, am Finger ohne Tasten; der Rest klappt auf, die Suche findet ihn.
 *   E  Einstellungen: Zusammenfassung ganz deutsch. G Grund hinter der Spalte ist kühl wie die Fläche.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m619`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { warteBis } from './warten.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5619 + Number(process.env.PN_PORT_VERSATZ || 0);
const BASIS = `http://localhost:${PORT}/`;
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = path.join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const fehler = [];

const GERAET = {
  pc: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true },
  handy: { viewport: { width: 412, height: 820 }, hasTouch: true, isMobile: true },
};
/** Allererster Start (mit Begrüßung); danach „Loslegen" oder „Beispiele laden" */
async function seite(geraet = 'pc', { dunkel = false, design = '', en = false, einst = {} } = {}) {
  const ctx = await browser.newContext({ ...GERAET[geraet], locale: en ? 'en-US' : 'de-DE', colorScheme: dunkel ? 'dark' : 'light', reducedMotion: 'reduce' });
  await ctx.addInitScript(([en, einst]) => {
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    if (en) localStorage.setItem('pixinotes-sprache', 'en');
    if (Object.keys(einst).length) localStorage.setItem('pixinotes-einstellungen', JSON.stringify(einst));
  }, [en, einst]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(BASIS); await P.waitForSelector('.onb');
  if (design) await P.evaluate((d) => { document.documentElement.dataset.design = d; }, design);
  const tipp = (s) => (geraet === 'pc' ? P.locator(s).first().click() : P.locator(s).first().tap());
  return { ctx, P, tipp };
}
const los = async (S, beispiele = false) => {
  await S.tipp(beispiele ? '[data-taste="onb-beispiele"]' : '.onb-primary');
  await S.P.waitForSelector('.onb', { state: 'detached' });
  await S.P.waitForSelector(beispiele ? '.ov-mode' : '.dock');
};
const farbe = (P, sel) => P.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);
const zahlen = (c) => c.match(/[\d.]+/g).map(Number);

console.log('\n════ W: Worte je Eingabeart ════');
for (const en of [false, true]) {
  const S = await seite('handy', { en });
  const t = await S.P.locator('.onb').innerText();
  pruefe(`W1 Handy ${en ? 'EN' : 'DE'}: Begrüßung ohne Tastatur und Maus`, !/Strg|Ctrl|Alt\+|Mausrad|wheel|Doppelklick|Double-click/i.test(t) && (en ? /Double-tap/ : /Doppeltipp/).test(t), t);
  if (!en) {
    await los(S, true);
    const n = await S.P.evaluate(async () => JSON.stringify(JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}').state?.boards?.find((b) => b.name === 'Schreibtisch')?.nodes ?? []));
    const da = n.length > 10 ? n : await S.P.evaluate(() => new Promise((r) => { setTimeout(() => r(localStorage.getItem('pixinotes-board') ?? ''), 1500); }));   // Entprellen des Speicherns
    pruefe('W2 Handy: die Willkommens-Notiz sagt Doppeltipp und Lupe', /Doppeltipp auf die Fl/.test(da) && /Lupe oben/.test(da) && !/Doppelklick auf die Fl/.test(da));
    await S.tipp('[data-taste="navigator"]'); await S.P.waitForSelector('.nav-panel .side-tree-find');
    pruefe('W3 Handy: das Suchfeld der Navigation zeigt kein „Strg K"', !(await S.P.locator('.nav-panel .side-tree-find kbd').isVisible()));
  }
  await S.ctx.close();
}
{
  const S = await seite('pc');
  const t = await S.P.locator('.onb').innerText();
  pruefe('W4 Rechner: Doppelklick, Mausrad mit Strg, Strg+K', /Doppelklick/.test(t) && /Mausrad/.test(t) && /Strg\+K/.test(t) && !/Finger|tipp\b/.test(t), t);
  await S.ctx.close();
}

console.log('\n════ S/T: ein Schleier, eine Titelschrift ════');
for (const [design, dunkel] of [['klassisch', false], ['klassisch', true], ['pixel', false], ['pixel', true], ['agency', false], ['agency', true]]) {
  const S = await seite('pc', { dunkel, design, einst: { navLinks: false } });
  const { P } = S; const wo = `${design} ${dunkel ? 'dunkel' : 'hell'}`;
  const schleier = {}; const titel = {};
  const familie = (sel) => P.evaluate((s) => getComputedStyle(document.querySelector(s)).fontFamily, sel);
  const nimm = async (name, grund, kopf) => { schleier[name] = await farbe(P, grund); if (kopf) titel[name] = await familie(kopf); };
  await nimm('Begrüßung', '.onb-backdrop', '.onb h2');
  await los(S);
  titel['leeres Board'] = await familie('.leer-titel');
  await S.tipp('[data-taste="einstellungen"]'); await P.waitForSelector('.modal.einst'); await nimm('Einstellungen', '.modal-backdrop', '.modal-head h2'); await P.keyboard.press('Escape'); await P.waitForSelector('.modal.einst', { state: 'detached' });
  await S.tipp('[data-taste="hilfe"]'); await P.waitForSelector('.help-modal'); await nimm('Hilfe', '.modal-backdrop', '.help-modal .modal-head h2'); await P.keyboard.press('Escape'); await P.waitForSelector('.help-modal', { state: 'detached' });
  await P.keyboard.press('Control+k'); await P.waitForSelector('.search-backdrop'); await nimm('Suche', '.search-backdrop'); await P.keyboard.press('Escape'); await P.waitForSelector('.search-backdrop', { state: 'detached' });
  await S.tipp('[data-taste="navigator"]'); await P.waitForSelector('.nav-panel'); await nimm('Navigation', '.nav-backdrop', '.nav-head > b'); await P.keyboard.press('Escape'); await P.waitForSelector('.nav-panel', { state: 'detached' });
  await P.keyboard.press('Alt+t'); await P.waitForSelector('.taskhub'); titel.Aufgaben = await familie('.taskhub-head h2');
  const s = [...new Set(Object.values(schleier))];
  pruefe(`S1 ${wo}: derselbe Schleier hinter fünf Fenstern`, s.length === 1 && zahlen(s[0])[3] > 0.4 && zahlen(s[0])[3] < 0.6, schleier);
  if (design === 'klassisch') { const [r, , b] = zahlen(s[0]); pruefe(`S2 ${wo}: neutral, kein Braunstich`, b >= r, s[0]); }
  const f = [...new Set(Object.values(titel))]; const soll = { klassisch: /^"?Newsreader/, pixel: /^"?PN Jersey/, agency: /^"?PN Readex/ }[design];
  pruefe(`T1 ${wo}: sechs Titel in der Titelschrift`, f.length === 1 && soll.test(f[0]) && Object.keys(titel).length === 6, titel);
  if (design !== 'pixel') pruefe(`T2 ${wo}: das Logo bleibt in Geist (M598/M601)`, /^"?PN Geist/.test(await familie('.logo')));
  await S.ctx.close();
}

console.log('\n════ D: Menü der Leiste ════');
{
  const S = await seite('pc'); await los(S); const { P } = S;
  await P.mouse.click(700, 250, { button: 'right' }); await P.waitForSelector('.kontext-menue');
  const kontext = await P.evaluate(() => { const b = [...document.querySelectorAll('.kontext-menue button')].find((x) => /einpassen/.test(x.textContent)); return { h: b.getBoundingClientRect().height, svg: b.querySelector('svg').innerHTML }; });
  await P.keyboard.press('Escape'); await P.waitForSelector('.kontext-menue', { state: 'detached' });
  await S.tipp('.dock [aria-label="Mehr"]'); await P.waitForSelector('.dock-menu-more');
  const m = await P.evaluate(() => {
    const menu = document.querySelector('.dock-menu-more'); const mr = menu.getBoundingClientRect();
    return {
      gruppen: [...menu.children].reduce((g, e) => { if (e.matches('.dock-menu-label')) g.push([e.textContent]); else g.at(-1).push(e.getAttribute('aria-label')); return g; }, [['']]),
      hoehen: [...menu.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height), breite: mr.width, quer: menu.scrollWidth - menu.clientWidth,
      kuerzel: [...menu.querySelectorAll('kbd')].map((k) => { const r = k.getBoundingClientRect(); return { t: k.textContent, rechts: Math.round(mr.right - r.right), da: r.width > 0 }; }),
      einpassen: menu.querySelector('[aria-label="Alles einpassen"] svg').innerHTML,
    };
  });
  pruefe('D1 Gruppen: (Tun) · Weitergeben · Aufräumen', JSON.stringify(m.gruppen.map((g) => g[0])) === '["","Weitergeben","Aufräumen"]' && m.gruppen[1].includes('Board als PDF') && m.gruppen[2].includes('Anordnen'), m.gruppen);
  pruefe('D2 jede Zeile einzeilig und so hoch wie im Rechtsklick-Menü', m.hoehen.every((h) => Math.abs(h - kontext.h) <= 2) && m.quer <= 0, { ...m, kontext: kontext.h });
  pruefe('D3 Kürzel rechts: Alt+P, F, Alt+B, eine Kante', m.kuerzel.map((k) => k.t).join() === 'Alt+P,F,Alt+B' && m.kuerzel.every((k) => k.da && k.rechts === m.kuerzel[0].rechts && k.rechts < 24), m.kuerzel);
  pruefe('D4 „Alles einpassen" trägt dasselbe Symbol wie im Rechtsklick-Menü', m.einpassen === kontext.svg);
  pruefe('D5 „Als App installieren" steht nicht mehr am Board', !m.gruppen.flat().includes('Als App installieren'));
  await S.ctx.close();
  const H = await seite('handy'); await los(H); await H.tipp('.dock [aria-label="Mehr"]'); await H.P.waitForSelector('.dock-menu-more');
  const h = await H.P.evaluate(() => { const m = document.querySelector('.dock-menu-more'); return { h: [...m.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height), k: [...m.querySelectorAll('kbd')].some((k) => k.getBoundingClientRect().width > 0) }; });
  pruefe('D6 Handy: Zeilen 44 bis 48 Punkte, keine Tastenkürzel', h.h.every((x) => x >= 44 && x <= 48) && !h.k, h);
  await H.ctx.close();
}

console.log('\n════ P: Modul-Palette ════');
{
  const S = await seite('pc'); await los(S); const { P } = S;
  await S.tipp('.dock [aria-label="Objekt hinzufügen"]'); await P.waitForSelector('.modul-palette');
  const p = await P.evaluate(() => {
    const m = document.querySelector('.modul-palette'); const nach = {};
    for (const k of m.querySelectorAll('.modul-kachel')) (nach[k.querySelector('svg').innerHTML] ??= []).push(k.dataset.modul);
    const f = m.querySelector('.dock-menu-foot'); const r = f.getBoundingClientRect(); const s = m.querySelector('.modul-suche').getBoundingClientRect();
    const z = document.createRange(); z.selectNodeContents(f);
    return { doppelt: Object.values(nach).filter((x) => x.length > 1), zeilen: z.getClientRects().length, voll: Math.abs(r.width - s.width) };
  });
  pruefe('P1 jedes Modul hat ein eigenes Symbol', p.doppelt.length === 0, p.doppelt);
  pruefe('P2 der Hinweis steht in einer Zeile, die Linie geht über die volle Breite', p.zeilen === 1 && p.voll <= 2, p);
  await S.ctx.close();
  const H = await seite('handy'); await los(H); await H.tipp('.dock [aria-label="Objekt hinzufügen"]'); await H.P.waitForSelector('.modul-palette');
  const h = await H.P.evaluate(() => {
    const m = document.querySelector('.modul-palette'); const nach = getComputedStyle(m, '::after');
    const vorher = { rollt: m.scrollHeight - m.clientHeight, hoch: parseFloat(nach.height), art: nach.position, bild: nach.backgroundImage };
    m.scrollTop = 9999;
    const mr = m.getBoundingClientRect(); const s = m.querySelector('.modul-suche').getBoundingClientRect(); const l = [...m.querySelectorAll('.modul-kachel')].at(-1).getBoundingClientRect();
    return { ...vorher, suche: s.top - mr.top, frei: mr.bottom - l.bottom };
  });
  pruefe('P3 Handy: die Liste läuft unten weich aus, am Ende ist die letzte Zeile frei', h.rollt > 40 && h.art === 'sticky' && /gradient/.test(h.bild) && h.frei >= h.hoch - 1, h);
  pruefe('P4 Handy: das Suchfeld bleibt beim Rollen stehen', h.suche >= 0 && h.suche <= 10, h);
  await H.ctx.close();
}

console.log('\n════ R: Impressum und Datenschutz ════');
const recht = (P) => P.evaluate(() => {
  const e = [...document.querySelectorAll('.legal-corner')].filter((x) => x.getBoundingClientRect().width > 0);
  const r = e[0]?.getBoundingClientRect(); const s = document.querySelector('.tabs.spalte')?.getBoundingClientRect();
  const k = e[0]?.querySelector('button').getBoundingClientRect();
  const oben = k && document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2);
  return { zahl: e.length, unten: r && innerHeight - r.bottom, rechts: r && innerWidth - r.right, drin: !!(r && s && r.left >= s.left && r.right <= s.right && r.bottom <= s.bottom), frei: oben?.textContent === 'Impressum' };
});
{
  const S = await seite('pc'); await los(S); const { P } = S;
  const a = await recht(P);
  pruefe('R1 Rechner: genau einmal, am Fuß der Spalte', a.zahl === 1 && a.drin && a.frei, a);
  await S.tipp('.legal-corner .link-btn >> visible=true'); await P.waitForSelector('.help-modal #help-impressum');
  pruefe('R2 ein Klick öffnet das Impressum', true);
  await P.keyboard.press('Escape'); await P.waitForSelector('.help-modal', { state: 'detached' });
  await S.tipp('.tab-spalte-zu'); await P.waitForSelector('.tabs.spalte', { state: 'detached' });
  const b = await recht(P);
  pruefe('R3 Spalte eingeklappt: sauber in der Ecke, ganz im Bild', b.zahl === 1 && b.unten >= 5 && b.unten <= 20 && b.rechts >= 10 && b.rechts <= 24 && b.frei, b);
  await S.ctx.close();
  const T = await seite('tablet'); await los(T); const c = await recht(T.P);
  pruefe('R4 Tablet: ebenso', c.zahl === 1 && c.unten >= 5 && c.unten <= 20 && c.rechts <= 24 && c.frei, c);
  await T.ctx.close();
}

console.log('\n════ N/E/G: Spalte, Einstellungen, Grund ════');
for (const dunkel of [false, true]) {
  const S = await seite('pc', { dunkel }); await los(S, true); const { P } = S; const wo = dunkel ? 'dunkel' : 'hell';
  const markiert = () => P.evaluate(() => [...document.querySelectorAll('.tabs.spalte :is(.tab-home, .tab-tasks, .side-board)')].filter((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)').map((e) => e.textContent));
  await P.mouse.move(900, 860);
  const inOv = await markiert();
  pruefe(`N1 ${wo}: in der Übersicht ist nur „Übersicht" markiert`, inOv.length === 1 && /Übersicht/.test(inOv[0]), inOv);
  if (!dunkel) {
    const k = await P.evaluate(() => [...document.querySelectorAll('.tabs.spalte .side-board-count')].map((c) => Math.round(c.getBoundingClientRect().right)));
    pruefe('N2 alle Zahlen (Boards und Projekte) enden auf derselben Kante', k.length > 6 && new Set(k).size === 1, k);
    const zeile = P.locator('.tabs.spalte .side-proj:not(.auf) .side-proj-head').first();
    const z = await zeile.locator('.side-board-count').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.width]; });
    await zeile.hover(); await warteBis(() => P.evaluate(() => [...document.querySelectorAll('.tabs.spalte .side-board-count')].some((e) => getComputedStyle(e).opacity === '0')), { ms: 3000 });
    const m = await zeile.evaluate((e) => { const b = e.querySelector('.ebenen-menu-knopf'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, o: getComputedStyle(b).opacity, zahl: getComputedStyle(e.querySelector('.side-board-count')).opacity }; });
    pruefe('N3 beim Zeigen steht das ⋯ an der Stelle der Zahl', Math.abs(m.x - z[0]) < 8 && Number(m.o) > 0.9 && m.zahl === '0', { m, z });
    await S.tipp('[data-taste="einstellungen"]'); await P.waitForSelector('.modal.einst');
    const stand = await P.locator('[data-bereich="board"] .einst-kopf-stand').innerText();
    pruefe('E1 Einstellungen → Board: „Punktiert · Fanglinien"', /^Punktiert\s*·\s*Fanglinien$/.test(stand), stand);
    pruefe('E2 Einstellungen → Aussehen: „Als App installieren"', await P.locator('[data-taste="einst-app-installieren"]').isVisible());
    await P.keyboard.press('Escape'); await P.waitForSelector('.modal.einst', { state: 'detached' });
  }
  await S.tipp('.tabs.spalte .side-board-name'); await P.waitForSelector('.dock'); await P.mouse.move(900, 860);
  const imBoard = await markiert();
  pruefe(`N4 ${wo}: im Board ist nur das Board markiert (auch für Vorleser)`, imBoard.length === 1 && /Schreibtisch/.test(imBoard[0]) && (await P.locator('.tabs.spalte [aria-current="page"]').count()) === 1, imBoard);
  const px = await P.screenshot({ clip: { x: 5, y: 450, width: 1, height: 1 } }).then((b) => P.evaluate(async (s) => {
    const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(0, 0, 1, 1).data];
  }, b.toString('base64')));
  pruefe(`G1 ${wo}: der Grund hinter der Spalte ist kühl wie die Fläche`, px[2] > px[0], px);
  await S.ctx.close();
}

console.log('\n════ U: Übersicht ════');
/** Maße auf dem Schirm: Schrift = berechnete Größe × Zoom der Fläche */
const kacheln = (P) => P.evaluate(() => {
  const zoom = new DOMMatrix(getComputedStyle(document.querySelector('.ov-canvas .react-flow__viewport')).transform).a;
  const punkt = (s) => Math.min(...[...document.querySelectorAll(`.ov-canvas ${s}`)].map((e) => parseFloat(getComputedStyle(e).fontSize) * zoom));
  const flaeche = document.querySelector('.ov-canvas').getBoundingClientRect(); const b = [...document.querySelectorAll('.ovc-space')].map((e) => e.getBoundingClientRect());
  const innen = [...document.querySelectorAll('.ovc-tile')].map((t) => { const r = t.getBoundingClientRect(); const v = t.querySelector('.ov-minimap').getBoundingClientRect(); const m = t.querySelector('.ov-board-meta').getBoundingClientRect(); return { rest: (r.bottom - v.bottom) / zoom, fuge: (v.top - m.bottom) / zoom, anteil: v.height / r.height }; });
  return { name: punkt('.ov-board-name'), zeile: punkt('.ov-board-meta'), projekt: punkt('.ov-project-name'), bereich: punkt('.ovc-space-name'),
    breite: b[0].width / flaeche.width, links: b[0].left - flaeche.left, oben: b[0].top, kopf: document.querySelector('.ov-mode').getBoundingClientRect().bottom, gleich: new Set(b.map((x) => Math.round(x.width))).size,
    rest: Math.max(...innen.map((x) => x.rest)), fuge: Math.max(...innen.map((x) => x.fuge)), anteil: Math.min(...innen.map((x) => x.anteil)) };
});
for (const g of ['pc', 'tablet', 'handy']) {
  const S = await seite(g); await los(S, true); const { P } = S; await P.waitForSelector('.ovc-tile');
  const k = await kacheln(P);
  pruefe(`U1 ${g}: Name, Kartenzahl, Projekt und Bereich ≥ 11 Punkte beim Öffnen (17 Boards)`, Math.min(k.name, k.zeile, k.projekt, k.bereich) >= 11, k);
  pruefe(`U2 ${g}: die Vorschau füllt die Kachel bis zum Rand (≥ 35 % der Höhe)`, k.rest <= 16 && k.fuge <= 10 && k.anteil >= 0.35, k);
  pruefe(`U3 ${g}: die Bereiche nutzen die Breite und beginnen unter dem Umschalter`, k.breite > 0.8 && k.oben >= k.kopf && k.oben - k.kopf < 40 && k.gleich === 1, k);
  if (g !== 'pc') {
    const v = await P.evaluate(() => [...document.querySelectorAll('.ovc-tile')].filter((t) => {
      const z = document.createRange(); z.selectNodeContents(t.querySelector('.ov-board-name')); const zeichen = t.querySelector('.ovc-tile-actions svg').getBoundingClientRect();
      return [...z.getClientRects()].some((r) => r.right > zeichen.left && r.bottom > zeichen.top && r.top < zeichen.bottom);
    }).map((t) => t.textContent));
    const knopf = await P.evaluate(() => { const c = getComputedStyle(document.querySelector('.ovc-tile-actions button')); return [c.backgroundColor, c.boxShadow]; });
    pruefe(`U4 ${g}: kein Name liegt unter dem ⋯, das ⋯ ist ein leises Zeichen ohne Fläche`, v.length === 0 && knopf[0] === 'rgba(0, 0, 0, 0)' && knopf[1] === 'none', { v, knopf });
  }
  if (g === 'pc') {
    // M621 (bewusst neu): Bei 1440 passt „Werkzeugkasten" jetzt mit etwas schmaleren Kacheln in die erste Zeile. Umbruch und
    // Zug über die Zeilen hinweg prüft deshalb ein schmaleres Fenster; dass bei 1440 alles in einer Zeile steht, prüft m621.
    await P.setViewportSize({ width: 1120, height: 900 });
    await P.waitForFunction(() => document.querySelector('.ovc-space').getBoundingClientRect().right <= innerWidth);
    // Ziehen über die Zeilen hinweg: „Schreibtisch" (Zeile 1) nach „Werkzeugkasten" (Zeile 2) — das Ziel bleibt dabei stehen
    const lage = (sel, text) => P.locator(sel, { hasText: text }).first().boundingBox();
    const a = await lage('.ovc-tile', 'Schreibtisch'); const vor = await lage('.ovc-project', 'Werkzeugkasten'); const eins = await lage('.ovc-project', 'Täglicher Einstieg');
    const zwei = await lage('.ovc-project', 'Selbstorganisation');
    pruefe('U5 Projekte brechen in Zeilen um', vor.y > eins.y + eins.height && zwei.y > eins.y + eins.height && Math.abs(zwei.x - eins.x) < 2, { vor, zwei, eins });
    await P.mouse.move(a.x + 40, a.y + 60); await P.mouse.down();
    await P.mouse.move(vor.x + 60, vor.y + 100, { steps: 12 }); await P.waitForTimeout(400);
    const im = await lage('.react-flow__node-ovProject.ovc-ziel .ovc-project', 'Werkzeugkasten');
    pruefe('U6 beim Ziehen bleibt das Ziel-Projekt an seiner Stelle und wächst', !!im && Math.abs(im.x - vor.x) < 2 && Math.abs(im.y - vor.y) < 2 && im.width > vor.width, { im, vor });
    await P.mouse.up();
    const da = await warteBis(async () => { const p = await lage('.ovc-project', 'Werkzeugkasten'); const t = await lage('.ovc-tile', 'Schreibtisch'); return p && t && t.x >= p.x && t.y >= p.y && t.x + t.width <= p.x + p.width + 1 && t.y + t.height <= p.y + p.height + 1; }, { ms: 4000 });
    pruefe('U7 losgelassen liegt das Board im Ziel-Projekt', !!da);
    const vorher = await P.evaluate(() => getComputedStyle(document.querySelector('.ov-canvas .react-flow__viewport')).transform);
    await P.mouse.move(900, 500); await P.mouse.wheel(0, 300);
    pruefe('U8 das Mausrad rollt nach unten', !!(await warteBis(async () => (await P.evaluate(() => getComputedStyle(document.querySelector('.ov-canvas .react-flow__viewport')).transform)) !== vorher, { ms: 3000 })));
  }
  await S.ctx.close();
}

console.log('\n════ H: Hilfe ════');
for (const [g, en] of [['pc', false], ['handy', false], ['handy', true]]) {
  const S = await seite(g, { en }); await los(S); const { P } = S;
  await S.tipp('[data-taste="hilfe"]'); await P.waitForSelector('.help-modal #help-start');
  const punkte = await P.locator('#help-start li:visible').allInnerTexts(); const text = punkte.join(' ');
  const wo = `${g}${en ? ' EN' : ''}`;
  pruefe(`H1 ${wo}: „Erste Schritte" zeigt höchstens sechs Punkte mit Symbol, unter einer Minute Lesezeit`, punkte.length === 6 && (await P.locator('#help-start .help-kurz li > svg').count()) === 6 && text.split(/\s+/).length < 130, punkte);
  pruefe(`H2 ${wo}: ${g === 'pc' ? 'mit Maus und Tasten' : 'ohne Tastatur und Maus'}`, g === 'pc' ? /Strg\+K/.test(text) && /Doppelklick/.test(text) : !/Strg|Ctrl|Alt\+|Maus|wheel|klick|click/i.test(text), text);
  pruefe(`H3 ${wo}: der Rest liegt vollständig darunter, zugeklappt`, (await P.locator('#help-start details').count()) === 4 && (await P.locator('#help-start details li').count()) === 18 && (await P.locator('#help-start details[open]').count()) === 0);
  if (g === 'pc') {
    await P.locator('.help-modal input').first().fill('Minimap');
    pruefe('H4 die Hilfe-Suche findet Zugeklapptes und klappt es auf', !!(await warteBis(() => P.locator('#help-start li:visible', { hasText: 'Minimap' }).count(), { ms: 4000 })));
    await P.locator('.help-modal input').first().fill('');
    pruefe('H5 ohne Suche ist es wieder zu', !!(await warteBis(async () => (await P.locator('#help-start details[open]').count()) === 0, { ms: 4000 })));
  }
  await S.ctx.close();
}

pruefe('X keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
await browser.close(); app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
