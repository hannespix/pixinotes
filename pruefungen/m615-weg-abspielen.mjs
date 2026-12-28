/**
 * M615 — Weg abspielen. Gemessen wird, was zu sehen ist: Deckkraft der Karten, Pixel auf den Pfeilen, Lage der Kamera.
 *
 *   R  Rechnung (lib/wegStufen.ts `abspielFolge`): Reihenfolge, Abkürzung, Kreis, rückwärts, Karte am Ende, ohne Weg.
 *   A  Stufe für Stufe (hell und dunkel): Was kommt, ist vorher nicht da; erst der Pfeil, dann die Karte; Ziel zuletzt, golden.
 *   G  Beginn, Bild für Bild: Stufe 1 sofort (auch beim ersten Laden), nichts Späteres blitzt auf, volle Schrittlänge.
 *   T  Tasten: → Leertaste Bild↓ / ← Umschalt+Leertaste Bild↑ / Pos1 Ende / P / Esc; beim Schreiben schreiben sie.
 *   L  Von selbst: eine Stufe alle 1,5 s, anhalten, noch einmal; ein Klick auf die Fläche geht weiter und legt nichts an.
 *   E  Bearbeiten beim Abspielen: Karte ziehen, neue Verbindung, Karte gelöscht.
 *   K  Kamera: steht, wo alles im Bild ist; passt ein; fährt mit, wo der Weg zu groß ist; danach die Ansicht von vorher.
 *   V  Vorführen: ohne Oberfläche und in der Rahmen-Reise (mit eigenem Aufbau); Leiste unsichtbar, Esc endet zuerst hier.
 *   U  Als Aufbau übernehmen: Rahmen oder Board, rückgängig, Rückfrage bei vorhandenem Aufbau (anhängen/ersetzen/abbrechen).
 *   B  Weniger Bewegung: ohne Zeichnen und Fahrt. H Handy: 44 px, Tippen. M Menü. X Nichts davon steht im Board.
 *   P  200 Karten, 100 Verbindungen: flüssig.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m615`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { transform } from 'esbuild';
import { chromium } from 'playwright-core';
import { cpuAnteil, ruhigeMaschine, lastText } from '../werkzeug/maschinen-last.mjs';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5615 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M615_NUR ?? 'RAGTLEKVUBHMXP';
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
const nz = (id, x, y, w = 200, h = 120, color = 'white') => ({ id, type: 'note', width: w, height: h, autoFit: false, position: { x, y }, data: { color, blocks: [{ id: `${id}t`, type: 'paragraph', content: id }] } });
const rahmen = (id, x, y, w, h, color) => ({ id, type: 'frame', width: w, height: h, position: { x, y }, data: { name: id, color }, zIndex: -1 });
const kante = (id, source, target, data = {}) => ({ id, source, target, type: 'labeled', data: { label: '', kind: 'arrow', ...data } });
const board = (nodes, edges) => ({
  boards: [{ id: 'b1', name: 'Wege', comments: [], edges, drawings: [], nodes }],
  spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board',
});
/** Grüner Bereich → blauer Bereich → Ziel; dazu eine Karte und ein Pfeil, die nicht zum Weg von „b" gehören */
const WEG = () => board([
  rahmen('gruen', 0, 0, 560, 620, '#dcedde'), rahmen('blau', 660, 0, 320, 620, '#dbe7f6'),
  nz('a', 40, 60), nz('b', 320, 260), nz('fremd', 40, 460), nz('c', 720, 60), nz('d', 720, 460), nz('ziel', 1120, 260), nz('allein', 1120, 480),
], [kante('ab', 'a', 'b'), kante('bc', 'b', 'c'), kante('bd', 'b', 'd'), kante('cz', 'c', 'ziel'), kante('dz', 'd', 'ziel'), kante('fd', 'fremd', 'd')]);

async function seite(st, { dunkel = false, ruhig = false, handy = false, einst = {} } = {}) {
  const ctx = await browser.newContext({
    viewport: handy ? { width: 412, height: 820 } : { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE', isMobile: handy, hasTouch: handy,
    colorScheme: dunkel ? 'dark' : 'light', reducedMotion: ruhig ? 'reduce' : 'no-preference',
  });
  await ctx.addInitScript(([st, e]) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false, ...e }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, [st, { ...(dunkel ? { theme: 'dark' } : {}), ...einst }]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForFunction((n) => document.querySelectorAll('.react-flow__edge-path').length >= n, st.boards[0].edges.length);
  // Das Modul lädt im Leerlauf und legt dann seine zwei Plätze an
  await P.waitForFunction(() => document.querySelectorAll('.pn-licht').length === 2, null, { timeout: 15000 });
  return { ctx, P };
}
const ort = (P, id) => P.evaluate((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - Math.min(14, r.height / 4), l: r.left, o: r.top, r: r.right, u: r.bottom }; }, id);
const tipp = async (P, id, mehr = {}) => { const k = await ort(P, id); await P.mouse.click(k.x, k.y, mehr); };
const zustand = (P) => P.evaluate(() => document.querySelector('.board-wrap .react-flow').getAttribute('data-weg-licht'));
/** Warten, bis es leuchtet und alles eingeblendet ist (nur die Lichter laufen dann noch) */
const steht = (P, was = 'an') => P.waitForFunction((was) => {
  const rf = document.querySelector('.board-wrap .react-flow');
  return rf.getAttribute('data-weg-licht') === was && !rf.getAnimations({ subtree: true }).some((a) => a.playState === 'running' && !(a.effect.target.getRootNode() instanceof ShadowRoot));
}, was, { timeout: 5000 }).then(() => true, () => false);
const geloest = (P) => P.waitForFunction(() => !document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-licht'), null, { timeout: 3000 }).then(() => true, () => false);
/** Der Tipp wartet 230 ms auf einen zweiten; danach muss klar sein, ob etwas leuchtet */
const nachWartezeit = (P) => P.waitForTimeout(420);   // M585 bewusst fest: Es soll sich zeigen, dass NICHTS geschieht
const deckkraft = (P) => P.evaluate(() => Object.fromEntries([...document.querySelectorAll('.board-wrap .react-flow__node')].map((n) => [n.dataset.id, Number(getComputedStyle(n).opacity)])));
/** Bildschirm-Punkte auf einem Weg: Anteil `t` seiner Länge, dazu die Richtung quer dazu */
const auf = (P, id, t) => P.evaluate(([id, t]) => {
  const p = document.querySelector(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`); const m = p.getScreenCTM(); const L = p.getTotalLength();
  const s = (x) => { const q = p.getPointAtLength(x); return [q.x * m.a + m.e, q.y * m.d + m.f]; };
  const [x, y] = s(L * t); const [a, b] = s(L * t - 1); const [c, d] = s(L * t + 1); const n = Math.hypot(c - a, d - b) || 1;
  return { x, y, qx: -(d - b) / n, qy: (c - a) / n };
}, [id, t]);
/** Bild ohne laufende Lichter (sie sind ein eigener Prüfpunkt) als Pixel-Leser */
const rechner = await browser.newPage();
async function bild(P, lichter = false) {
  if (!lichter) await P.evaluate(() => { for (const h of document.querySelectorAll('.pn-licht')) for (const d of h.shadowRoot.querySelectorAll('div')) d.style.display = 'none'; });
  const png = (await P.screenshot()).toString('base64');
  if (!lichter) await P.evaluate(() => { for (const h of document.querySelectorAll('.pn-licht')) for (const d of h.shadowRoot.querySelectorAll('div')) d.style.display = ''; });
  const { b, w } = await rechner.evaluate(async (png) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0);
    const d = c.getImageData(0, 0, i.width, i.height).data; let s = ''; for (let k = 0; k < d.length; k += 8192) s += String.fromCharCode(...d.subarray(k, k + 8192)); return { b: btoa(s), w: i.width };
  }, png);
  const d = Buffer.from(b, 'base64');
  return { bei: (x, y) => { const o = (Math.round(y - 0.5) * w + Math.round(x - 0.5)) * 4; return [d[o], d[o + 1], d[o + 2]]; } };
}
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hell = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const kontrast = (a, b) => { const [x, y] = [hell(a), hell(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const ton = ([r, g, b]) => { const m = Math.max(r, g, b); const d = m - Math.min(r, g, b); if (d < 18) return null; const h = m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60; };
/** Schnitt quer über den Weg: Farbe in der Mitte, Grund daneben, Breite der Linie (Pixel, die klar zur Mitte gehören) */
async function schnitt(P, B, id, t) {
  const p = await auf(P, id, t); const an = (s) => B.bei(p.x + p.qx * s, p.y + p.qy * s);
  const mitte = an(0); const grund = an(11); let breit = 0;
  for (let s = -8; s <= 8; s += 0.25) if (abstand(an(s), grund) > abstand(mitte, grund) * 0.5) breit += 0.25;
  return { mitte, grund, breit, k: kontrast(mitte, grund), ton: ton(mitte) };
}


/* ── Abspielen ── */
/** Stand der Leiste: [Stufe, von], null = läuft nicht */
const stand = (P) => P.evaluate(() => { const e = document.querySelector('[data-taste="weg-stand"]'); return e && [Number(e.dataset.stufe), Number(e.dataset.stufen)]; });
/** Warten auf Stufe `s`, bis nichts mehr läuft (Zeichnen, Erscheinen, Kamera) */
const stufe = (P, s, ruhe = true) => P.waitForFunction(([s, ruhe]) => {
  const e = document.querySelector('[data-taste="weg-stand"]'); if (Number(e?.dataset.stufe) !== s) return false;
  if (!ruhe) return true;
  const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); return false; }
  return performance.now() - window.VT > 120 && document.querySelector('.board-wrap .react-flow').getAttribute('data-weg-licht') === 'an'
    && !document.querySelector('.board-wrap .react-flow').getAnimations({ subtree: true }).some((a) => a.playState === 'running') && ![...document.querySelectorAll('.pn-licht')].some((h) => h.shadowRoot.getAnimations().some((a) => a.playState === 'running'));
}, [s, ruhe], { timeout: 8000 }).then(() => true, () => false);
/** Karte wählen, W drücken, auf Stufe 1 warten; `halten`: nicht von selbst weiterlaufen */
async function abspielen(P, id, halten = true) {
  await tipp(P, id); await P.keyboard.press('w');
  await P.locator('.weg-leiste').waitFor({ timeout: 8000 });
  if (halten && await P.locator('[data-taste="weg-lauf"][aria-pressed="true"]').count()) await P.keyboard.press('p');
  return stufe(P, 1);
}
const vorbei = (P) => P.waitForFunction(() => !document.querySelector('.weg-leiste') && !document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-licht')
  && !document.querySelector('.board-wrap .react-flow').getAnimations({ subtree: true }).some((a) => a.playState === 'running'), null, { timeout: 5000 }).then(() => true, () => false);
const sicht = async (P) => { const d = await deckkraft(P); return Object.keys(d).filter((k) => d[k] === 1).sort().join(); };
const kamera = (P) => P.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return { x: m.e, y: m.f, z: m.a }; });
const gleichK = (a, b, t = 2) => Math.hypot(a.x - b.x, a.y - b.y) < t && Math.abs(a.z - b.z) < 0.005;
const imBild = async (P, ids) => { const g = P.viewportSize(); for (const id of ids) { const r = await ort(P, id); if (r.l < 0 || r.o < 0 || r.r > g.width || r.u > g.height) return false; } return true; };
/** Ist auf dem Weg ein Pfeil zu sehen? (Abstand zum Grund daneben) */
const linieDa = async (P, B, id, t = 0.4) => { const q = await auf(P, id, t); return abstand(B.bei(q.x, q.y), B.bei(q.x + q.qx * 12, q.y + q.qy * 12)); };
const gespeichert = (P) => P.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0]; });
const AUFGEBAUT = ['b', 'b,c,d', 'b,c,d,ziel'].map((s) => ['blau', 'gruen', ...s.split(',')].sort().join());

/* ═══════════════ R: Rechnung ═══════════════ */
if (NUR.includes('R')) {
  console.log('\n════ R: Reihenfolge (ohne Oberfläche) ════');
  const { code } = await transform(readFileSync(path.join(__repo, 'src/lib/wegStufen.ts'), 'utf8'), { loader: 'ts', format: 'esm' });
  const { abspielFolge } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const k = (id, s, t, data = {}) => ({ id, source: s, target: t, data });
  const text = (f) => f && f.stufen.map((s) => `${[...s.linien].sort().join('')}>${[...s.karten].sort().join('')}${s.rueck.length ? `<${s.rueck.join('')}` : ''}`).join(' ');
  const g = [k('1', 'a', 'b'), k('2', 'b', 'c'), k('3', 'c', 'd'), k('4', 'a', 'd'), k('5', 'x', 'c')];
  pruefe('R1 eine Karte kommt erst, wenn alle da sind, die zu ihr führen (Abkürzung a → d zeichnet sich mit der letzten Stufe)', text(abspielFolge(g, 'a')) === '>a 1>b 2>c 34>d', text(abspielFolge(g, 'a')));
  pruefe('R2 steht die Karte am Ende, kommt der Weg zu ihr von den Anfängen her', text(abspielFolge(g, 'd')) === '>ax 1>b 25>c 34>d', text(abspielFolge(g, 'd')));
  pruefe('R3 in der Mitte: nach vorn, nicht was davor liegt', text(abspielFolge(g, 'b')) === '>b 2>c 3>d', text(abspielFolge(g, 'b')));
  const kreis = [k('1', 'a', 'b'), k('2', 'b', 'c'), k('3', 'c', 'a'), k('4', 'c', 'd'), k('5', 'a', 'a')];
  pruefe('R4 Kreis: der Pfeil zurück kommt mit seiner späteren Karte, nichts hängt', text(abspielFolge(kreis, 'a')) === '>a 1>b 2>c<3 4>d', text(abspielFolge(kreis, 'a')));
  pruefe('R5 reiner Kreis: läuft einmal herum', text(abspielFolge(kreis.slice(0, 3), 'b')) === '>b 2>c 3>a<1', text(abspielFolge(kreis.slice(0, 3), 'b')));
  const ohne = [k('1', 'b', 'a', { kind: 'line' }), k('2', 'c', 'b', { head: false, headStart: true })]; const o = abspielFolge(ohne, 'a');
  pruefe('R6 Linie ohne Spitze und Spitze am Anfang: in Leserichtung, gegen die Zeichenrichtung', text(o) === '>a 1>b 2>c' && o.um.has('1') && o.um.has('2'), text(o));
  pruefe('R7 ohne Verbindung gibt es nichts abzuspielen', abspielFolge(g, 'allein') === null);
  const viele = Array.from({ length: 4000 }, (_, i) => k(`k${i}`, `n${i % 900}`, `n${(i * 7 + 1) % 900}`)); const t = performance.now(); const v = abspielFolge(viele, 'n0');
  const karten = v.stufen.flatMap((s) => s.karten); const linien = v.stufen.flatMap((s) => [...s.linien, ...s.rueck]);
  pruefe('R8 4000 Verbindungen: jede Karte und jeder Pfeil genau einmal, schnell (≤ 80 ms)', performance.now() - t < 80 && new Set(karten).size === karten.length && new Set(linien).size === linien.length && linien.length > 100 && linien.length === viele.filter((e) => e.source !== e.target && karten.includes(e.source) && karten.includes(e.target)).length, `${(performance.now() - t).toFixed(1)} ms, ${linien.length}`);
}

/* ═══════════════ A: Stufe für Stufe ═══════════════ */
if (NUR.includes('A')) for (const dunkel of [false, true]) {
  console.log(`\n════ A: Stufe für Stufe (${dunkel ? 'dunkel' : 'hell'}) ════`);
  const { ctx, P } = await seite(WEG(), { dunkel }); const k0 = await kamera(P);
  pruefe('A1 am Anfang steht nur die Karte selbst', (await abspielen(P, 'b')) && (await sicht(P)) === AUFGEBAUT[0], await sicht(P));
  await P.mouse.move(700, 700);
  const d = await deckkraft(P); let B = await bild(P);
  pruefe('A2 was noch kommt, ist nicht da; was nicht zum Weg gehört, tritt zurück', ['c', 'd', 'ziel'].every((i) => d[i] === 0) && ['a', 'fremd', 'allein'].every((i) => d[i] > 0.2 && d[i] < 0.5), d);
  const weg = [await linieDa(P, B, 'bc'), await linieDa(P, B, 'cz'), await linieDa(P, B, 'fd', 0.7)];
  pruefe('A3 auch ihre Pfeile fehlen, ebenso ein fremder, der auf eine fehlende Karte zeigt', weg.every((x) => x < 9), weg);
  await P.waitForTimeout(1500);   // M585 bewusst fest: das Abwählen am Anfang zieht die Zeichnung einmal nach — hier soll nur der Schritt laufen
  // Mitten im Zeichnen anhalten: Der Pfeil ist halb da, die Karte noch nicht
  await P.evaluate(() => { window.CHIP = 0; const f = () => { for (const l of document.querySelectorAll('.edge-label.empty')) CHIP = Math.max(CHIP, Number(getComputedStyle(l).opacity)); requestAnimationFrame(f); }; f(); });
  await P.keyboard.press('ArrowRight'); await stufe(P, 2, false);
  const halb = await P.evaluate(() => new Promise((res) => { const f = () => {
    const al = [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()).filter((a) => a.effect.getKeyframes().some((x) => x.strokeDashoffset !== undefined));
    if (!al.length) { requestAnimationFrame(f); return; }
    window.AL = al; const o = (i) => Number(getComputedStyle(document.querySelector(`.react-flow__node[data-id="${i}"]`)).opacity);
    for (const a of AL) { a.pause(); a.currentTime = 280; }
    res({ linien: al.length, c: o('c'), d: o('d'), fd: getComputedStyle(document.querySelector('.react-flow__edge[data-id="fd"]')).opacity });
  }; f(); }));
  B = await bild(P); const h = [await linieDa(P, B, 'bc', 0.3), await linieDa(P, B, 'bc', 0.8)]; const fremd = halb.fd;
  pruefe('A4 der Pfeil zeichnet sich von der Quelle zum Ziel; die Karte wartet so lange', h[0] > 90 && h[1] < 9 && halb.c === 0 && halb.d === 0 && fremd === '0', { h, halb });
  await P.evaluate(() => { for (const a of AL) a.play(); });
  await P.waitForFunction(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="c"]')).opacity === '1'); await stufe(P, 2); B = await bild(P);
  pruefe('A5 danach stehen Pfeil und Karten da, das Ziel fehlt noch', (await sicht(P)) === AUFGEBAUT[1] && (await linieDa(P, B, 'bc', 0.8)) > 90 && (await linieDa(P, B, 'cz')) < 9, await sicht(P));
  await P.keyboard.press('ArrowRight'); await stufe(P, 3); B = await bild(P);
  const z = await ort(P, 'ziel'); const rand = B.bei((z.l + z.r) / 2, z.o - 1); const kc = await ort(P, 'c'); const randC = B.bei((kc.l + kc.r) / 2, kc.o - 1); const gold = (c) => { const t = ton(c); return t !== null && t > 30 && t < 55; };
  pruefe('A6 das Ziel kommt zuletzt, mit goldenem Rand', (await sicht(P)) === AUFGEBAUT[2] && gold(rand) && !gold(randC) && (await stand(P)).join() === '3,3', { rand, randC });
  const chip = await P.evaluate(() => CHIP); pruefe('A6b der leere Platz für eine Beschriftung blitzt dabei nicht auf', chip === 0, chip);
  await P.keyboard.press('ArrowLeft'); await stufe(P, 2);
  pruefe('A7 zurück nimmt die letzte Stufe wieder weg', (await sicht(P)) === AUFGEBAUT[1] && (await deckkraft(P)).ziel === 0);
  await P.keyboard.press('Escape'); const aus = await vorbei(P);
  const alles = await P.evaluate(() => ({ marken: document.querySelectorAll('[data-licht], [data-weg-spiel], [data-weg-licht], [data-weg-zug]').length, pfade: [...document.querySelectorAll('.pn-licht')].reduce((n, h) => n + h.shadowRoot.querySelectorAll('path').length, 0) }));
  pruefe('A8 Esc stellt alles wieder her: Karten, Pfeile, Kamera, keine Reste', aus && Object.values(await deckkraft(P)).every((v) => v === 1) && alles.marken === 0 && alles.pfade === 0 && gleichK(await kamera(P), k0) && (await linieDa(P, await bild(P), 'cz')) > 25, alles);
  await ctx.close();
}

/* ═══════════════ G: Der Beginn ═══════════════ */
if (NUR.includes('G')) {
  console.log('\n════ G: Der Beginn nimmt nichts vorweg ════');
  /** Bild für Bild, unmittelbar vor dem Tastendruck gestartet: Deckkraft der späteren Karten, Leiste, Stufe, Zustand der Fläche */
  const film = (P, ids, ms) => P.evaluate(([ids, ms]) => { window.FILM = new Promise((res) => {
    const t0 = performance.now(); const l = [];
      const f = () => { const t = performance.now() - t0; const s = document.querySelector('[data-taste="weg-stand"]'); const rf = document.querySelector('.board-wrap .react-flow');
        l.push({ t, s: s ? Number(s.dataset.stufe) : 0, an: rf.getAttribute('data-weg-licht'), o: Math.max(...ids.map((i) => Number(getComputedStyle(document.querySelector(`.react-flow__node[data-id="${i}"]`)).opacity))), da: Number(getComputedStyle(document.querySelector('.react-flow__node[data-id="b"]')).opacity) });
        if (t < ms) requestAnimationFrame(f); else res(l); }; requestAnimationFrame(f); }); }, [ids, ms]);
  const spaeter = ['c', 'd', 'ziel'];
  const lesen = (l) => { const ab = l.find((x) => x.s === 1); const zwei = l.find((x) => x.s === 2); const weg = l.find((x) => x.s && x.o === 0); return { leiste: Math.round(ab?.t ?? -1), weg: Math.round(weg?.t ?? -1), zwei: Math.round(zwei?.t ?? -1),
    wieder: l.some((x) => weg && x.t > weg.t && (!zwei || x.t < zwei.t) && x.o > 0), um400: l.find((x) => x.t >= 400)?.o, luecke: l.some((x) => ab && x.t >= ab.t && x.an !== 'an'), start: l.every((x) => x.da === 1) }; };
  const gut = (r) => r.leiste >= 0 && r.weg >= 0 && r.weg - r.leiste <= 300 && r.um400 === 0 && !r.wieder && !r.luecke && r.start;
  { const { ctx, P } = await seite(WEG()); await tipp(P, 'b'); await film(P, spaeter, 2600); await P.keyboard.press('w'); const r = lesen(await P.evaluate(() => FILM));
    pruefe('G1 beim allerersten Mal, gleich nach dem Antippen: nach 400 ms ist nur noch die erste Karte da, nichts kommt zurück', gut(r), r);
    pruefe('G2 von selbst bleibt Stufe 1 danach eine volle Schrittlänge stehen (≥ 1,5 s)', r.zwei - r.weg >= 1480 && r.zwei - r.weg < 2400, r);
    await P.keyboard.press('Escape'); await vorbei(P); await P.mouse.click(1300, 820);
    await tipp(P, 'b'); await steht(P); await film(P, spaeter, 900); await P.keyboard.press('w'); const l = await P.evaluate(() => FILM); const h = lesen(l);
    pruefe('G3 aus der Hervorhebung geht es ohne Zwischenstand in Stufe 1 über', gut(h) && l.every((x) => x.an === 'an'), h);
    await P.keyboard.press('Escape'); await vorbei(P); await P.keyboard.press('Alt+b'); await P.waitForFunction(() => document.documentElement.hasAttribute('data-nur-board')); await P.mouse.click(1300, 700);
    await tipp(P, 'b'); await film(P, spaeter, 900); await P.keyboard.press('w'); const v = lesen(await P.evaluate(() => FILM)); pruefe('G4 ohne Oberfläche ebenso', gut(v), v);
    await ctx.close(); }
  { // Das Paket kommt spät: Bis dahin bleibt es, wie es ist; Leiste und Stufe 1 erscheinen zusammen
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'de-DE' }); let frei; const tor = new Promise((x) => { frei = x; });
    await ctx.route(/WegSpiel-.*\.js/, async (q) => { await tor; await q.continue(); });
    await ctx.addInitScript((st) => { localStorage.setItem('pixinotes-onboarded', '1'); sessionStorage.setItem('pixinotes-hint-shown', '1'); localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false })); localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st })); }, WEG());
    const P = await ctx.newPage(); await P.goto(`http://localhost:${PORT}/`); await P.waitForFunction(() => document.querySelectorAll('.pn-licht').length === 2, null, { timeout: 15000 });
    await tipp(P, 'b'); await steht(P); await film(P, spaeter, 2400); await P.keyboard.press('w'); await P.waitForTimeout(700); frei();   // M585 bewusst fest: so lange fehlt das Paket
    const l = await P.evaluate(() => FILM); const r = lesen(l);
    pruefe('G5 lädt es langsam, steht „1 von n" erst da, wenn das Bild dazu passt', r.leiste > 600 && r.weg - r.leiste <= 300 && !r.wieder && l.every((x) => x.an === 'an'), r);
    await ctx.close(); }
  { // In der Rahmen-Reise: „c" ist im Aufbau noch versteckt und darf beim Beginn nicht aufblitzen
    const st = board([{ ...rahmen('r1', 0, 0, 1000, 560, '#dcedde'), data: { name: 'Eins', color: '#dcedde', aufbau: [{ id: 's1', ziel: { art: 'karte', id: 'c' }, effekt: 'einblenden', start: 'klick' }] } }, nz('b', 60, 80), nz('c', 400, 80), nz('d', 740, 80)], [kante('bc', 'b', 'c'), kante('cd', 'c', 'd')]);
    const { ctx, P } = await seite(st); await P.locator('.react-flow__node[data-id="r1"] .frame-head').dblclick();
    await P.waitForFunction(() => { if (!document.documentElement.hasAttribute('data-rahmen-reise') || document.querySelector('[data-reise-flug]')) return false; const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 400; }, null, { timeout: 10000 });
    await tipp(P, 'b'); await film(P, ['c'], 900); await P.keyboard.press('w'); const c = await P.evaluate(() => FILM);
    pruefe('G6 in der Rahmen-Reise blitzt eine noch versteckte Karte nicht auf', c.every((x) => x.o === 0) && c.at(-1).s === 1, Math.max(...c.map((x) => x.o)));
    await P.keyboard.press('Escape'); await vorbei(P); await tipp(P, 'b'); await film(P, ['d'], 900); await P.keyboard.press('w'); const d = lesen(await P.evaluate(() => FILM)); pruefe('G7 und die übrigen sind nach 400 ms weg', gut(d), d);
    await ctx.close(); }
}

/* ═══════════════ T: Tasten · L: von selbst und Klicken · X ═══════════════ */
if (/[TLX]/.test(NUR)) {
  console.log('\n════ T, L, X: Tasten, Ablauf, Stand ════');
  const { ctx, P } = await seite(WEG()); const vorher = await gespeichert(P);
  await abspielen(P, 'b'); const s = async (t) => { await P.keyboard.press(t); await P.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return (await stand(P))?.[0]; };
  const folge = []; for (const t of ['ArrowRight', 'Space', 'PageDown', 'ArrowLeft', 'Shift+Space', 'PageUp', 'End', 'Home', 'PageDown']) folge.push(await s(t));
  pruefe('T1 → Leertaste Bild↓ vor, ← Umschalt+Leertaste Bild↑ zurück, Ende, Pos1; an den Rändern bleibt es stehen', folge.join() === '2,3,3,2,1,1,3,1,2', folge);
  pruefe('T2 keine Karte ist dabei ausgewählt oder verschoben worden', (await P.locator('.react-flow__node.selected').count()) === 0);
  const text = P.locator('.react-flow__node[data-id="c"] [data-content-type]').first(); await stufe(P, 2); const t = await text.boundingBox();
  await P.mouse.dblclick(t.x + 8, t.y + t.height / 2); await P.waitForFunction(() => document.activeElement?.closest('[data-id="c"]'), null, { timeout: 5000 }).catch(() => null);
  await P.keyboard.press('End'); await P.keyboard.type(' p w  q', { delay: 20 }); await P.keyboard.press('ArrowLeft'); await P.keyboard.press('Home');
  const sch = await P.locator('.react-flow__node[data-id="c"] [data-content-type]').first().textContent();
  pruefe('T3 wer schreibt, schreibt: Leertaste, Pfeile, P und W gehören dem Text', /^c p w\s{1,2}q/.test(sch) && (await stand(P)).join() === '2,3', { sch, s: await stand(P) });
  await P.keyboard.press('Escape'); pruefe('T4 Esc im Text verlässt nur den Text', (await stand(P))?.join() === '2,3', await stand(P));
  await P.keyboard.press('Escape'); pruefe('T5 das nächste Esc beendet das Abspielen', await vorbei(P));
  await P.keyboard.press('Control+z'); await P.mouse.click(1300, 820);

  // von selbst
  await tipp(P, 'b'); await P.keyboard.press('w'); await stufe(P, 1, false); const t0 = Date.now();
  await stufe(P, 2, false); const t1 = Date.now(); await stufe(P, 3, false); const t2 = Date.now();
  pruefe('L1 auf dem Board läuft es von selbst los, etwa alle 1,5 s eine Stufe', t2 - t1 > 1350 && t2 - t1 < 2600 && t1 - t0 < 2600, [t1 - t0, t2 - t1]);
  await P.waitForFunction(() => document.querySelector('[data-taste="weg-lauf"]')?.getAttribute('aria-pressed') === 'false');
  await P.keyboard.press('p'); await stufe(P, 1, false); await stufe(P, 2, false); await P.keyboard.press('p'); await P.waitForTimeout(1900);   // M585 bewusst fest: Es soll sich zeigen, dass es NICHT weiterläuft
  pruefe('L2 am Ende heißt P „noch einmal", danach „anhalten"', (await stand(P)).join() === '2,3', await stand(P));
  const n0 = (await gespeichert(P)).nodes.length;
  await P.keyboard.press('Home'); await P.mouse.click(1300, 820); await P.mouse.click(1300, 820); await stufe(P, 3); const kl = await stand(P);
  pruefe('L3 ein Klick auf die freie Fläche geht weiter; zwei schnelle legen keine Notiz an', kl.join() === '3,3' && (await gespeichert(P)).nodes.length === n0, kl);
  await P.keyboard.press('ArrowLeft'); await stufe(P, 2);
  await P.mouse.move(1300, 780); await P.mouse.down(); await P.mouse.move(1240, 740, { steps: 5 }); await P.mouse.up();
  pruefe('L4 wer das Board verschiebt, blättert nicht', (await stand(P)).join() === '2,3');
  await P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 200; });
  await tipp(P, 'allein'); const wahl = await P.waitForFunction(() => document.querySelector('.react-flow__node.selected')?.dataset.id === 'allein', null, { timeout: 2000 }).then(() => true, () => false);
  pruefe('L5 ein Klick auf eine Karte gehört der Karte', (await stand(P)).join() === '2,3' && wahl, { s: await stand(P), wahl });
  const ansage = await P.locator('.weg-ansage').evaluate((e) => [e.getAttribute('aria-live'), e.textContent]);
  pruefe('L6 Vorleseprogramme hören höflich Stufe und neue Karten', ansage.join() === 'polite,Stufe 2 von 3: c, d', ansage);
  await P.locator('[data-taste="weg-ende"]').click(); pruefe('L7 der Knopf beendet', await vorbei(P));
  const ohne = (b) => JSON.stringify([b.nodes.map((n) => [n.id, n.position, n.width, n.height, n.data]), b.edges.map((e) => [e.id, e.data]), b.aufbau]);
  const nach = await gespeichert(P);
  pruefe('X1 im gespeicherten Board steht nichts davon', ohne(nach) === ohne(vorher), { nach: ohne(nach).slice(0, 300) });
  await ctx.close();
}

/* ═══════════════ E: Bearbeiten beim Abspielen · M: Menü ═══════════════ */
if (/[EM]/.test(NUR)) {
  console.log('\n════ E, M: Bearbeiten, Menü ════');
  const { ctx, P } = await seite(WEG());
  const k = await ort(P, 'b'); await P.mouse.click(k.x, k.y, { button: 'right' });
  const eintrag = P.locator('[data-taste="weg-abspielen"]'); await eintrag.waitFor({ timeout: 5000 }).catch(() => null);
  await eintrag.press('Enter').catch(() => null); await P.locator('.weg-leiste').waitFor({ timeout: 5000 }).catch(() => null);
  pruefe('M1 „Weg abspielen" im Menü der Karte, mit der Tastatur', (await stand(P))?.[1] === 3);
  await P.keyboard.press('ArrowRight'); await stufe(P, 2);
  const c = await ort(P, 'c'); await P.mouse.move(c.x, c.y); await P.mouse.down(); await P.mouse.move(c.x + 30, c.y + 30, { steps: 5 });
  await P.waitForFunction(() => document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-zug'), null, { timeout: 1500 }).catch(() => null);
  await P.mouse.move(c.x + 40, c.y + 120, { steps: 6 });
  // M617: Die Pfeile des Boards blenden im Zug WIEDER EIN (Übergang) – sofort gemessen standen sie auf GitHub bei 0,90 bzw.
  // 0,93 statt über 0,95. Also warten, bis sie da sind; die Maus hält die Karte dabei weiter fest.
  await P.waitForFunction(() => Number(getComputedStyle(document.querySelector('.react-flow__edge[data-id="bc"]').closest('.react-flow__edges')).opacity) > 0.99, null, { timeout: 3000 }).catch(() => null);
  const zug = await P.evaluate(() => ({ licht: [...document.querySelectorAll('.pn-licht')].some((h) => getComputedStyle(h).display !== 'none'), kante: getComputedStyle(document.querySelector('.react-flow__edge[data-id="bc"]').closest('.react-flow__edges')).opacity, ziel: getComputedStyle(document.querySelector('.react-flow__node[data-id="ziel"]')).opacity }));
  await P.mouse.up();
  pruefe('E1 beim Ziehen bleiben Stufe und Unsichtbares, der Pfeil des Boards folgt der Karte', !zug.licht && Number(zug.kante) > 0.95 && zug.ziel === '0' && (await stand(P)).join() === '2,3', zug);
  await P.waitForFunction(() => { const p = document.querySelector('.react-flow__edge[data-id="bc"] .react-flow__edge-path')?.getAttribute('d'); return [...document.querySelectorAll('.pn-licht')].some((h) => h.shadowRoot.querySelector('.linie[data-kante="bc"]')?.getAttribute('d') === p) && !document.querySelector('[data-weg-zug]'); }, null, { timeout: 4000 }).catch(() => null);
  const B = await bild(P); const da = await schnitt(P, B, 'bc', 0.5); const c2 = await ort(P, 'c');
  pruefe('E2 danach leuchtet der Pfeil an der neuen Stelle', c2.y - c.y > 80 && da.k >= 3 && da.breit >= 2.5, da);
  // Verbindung dazu: c → allein (über den Store nicht möglich, also von Hand ziehen: Punkt rechts an der Karte)
  await tipp(P, 'c'); const p = await P.locator('.react-flow__node[data-id="c"] .react-flow__handle-right').first().boundingBox(); const q = await ort(P, 'allein');
  await P.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await P.mouse.down(); await P.mouse.move(q.x - 60, q.y - 20, { steps: 8 }); await P.mouse.move(q.x, q.y - 20, { steps: 4 }); await P.mouse.up();
  const neu = await P.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 7, null, { timeout: 3000 }).then(() => true, () => false);
  await P.waitForFunction(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="allein"]')).opacity === '0', null, { timeout: 4000 }).catch(() => null);
  await P.keyboard.press('ArrowRight'); await P.waitForFunction(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="allein"]')).opacity === '1', null, { timeout: 4000 }).catch(() => null);
  pruefe('E3 eine neue Verbindung gehört sofort zum Weg: ihre Karte kommt mit der nächsten Stufe', neu && (await deckkraft(P)).allein === 1, { neu, d: await deckkraft(P) });
  await tipp(P, 'b'); await P.keyboard.press('Delete');
  pruefe('E4 ist die Karte am Anfang weg, ist das Abspielen vorbei', await vorbei(P));
  await P.keyboard.press('Control+z'); await P.mouse.click(1300, 820);
  const allein = board([nz('a', 40, 60), nz('b', 340, 60)], [kante('ab', 'a', 'b')]); allein.boards[0].nodes.push(nz('solo', 40, 340));
  const z = await seite(allein); await tipp(z.P, 'solo'); await z.P.keyboard.press('w'); await nachWartezeit(z.P);
  pruefe('M2 eine Karte ohne Verbindung hat nichts abzuspielen', (await stand(z.P)) === null && (await z.P.locator('.weg-leiste').count()) === 0);
  await abspielen(z.P, 'b'); pruefe('M3 von der letzten Karte aus: der Weg zu ihr, vom Anfang her', (await sicht(z.P)) === 'a' && (await stand(z.P)).join() === '1,2', await sicht(z.P));
  await z.ctx.close(); await ctx.close();
}

/* ═══════════════ K: Kamera ═══════════════ */
if (NUR.includes('K')) {
  console.log('\n════ K: Kamera ════');
  const { ctx, P } = await seite(WEG()); const k0 = await kamera(P); await abspielen(P, 'b');
  const lagen = [await kamera(P)]; for (const x of [2, 3]) { await P.keyboard.press('ArrowRight'); await stufe(P, x); lagen.push(await kamera(P)); }
  pruefe('K1 ist alles im Bild, steht die Kamera still', lagen.every((k) => gleichK(k, k0)), lagen);
  await P.keyboard.press('Escape'); await vorbei(P);
  // hineingezoomt, das Ziel liegt draußen: einmal einpassen, dann still
  await P.mouse.move(300, 420); for (let i = 0; i < 4; i += 1) { await P.keyboard.down('Control'); await P.mouse.wheel(0, -160); await P.keyboard.up('Control'); }
  await P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 250; });
  const nah = await kamera(P); const draussen = !(await imBild(P, ['ziel'])); await abspielen(P, 'b'); const e1 = await kamera(P); const da = await imBild(P, ['b', 'c', 'd', 'ziel']);
  await P.keyboard.press('End'); await stufe(P, 3); const e2 = await kamera(P);
  pruefe('K2 passt der ganze Weg lesbar ins Bild, fährt sie einmal und steht dann', draussen && da && e1.z >= 0.54 && gleichK(e1, e2), { nah, e1, e2, draussen, da });
  await P.keyboard.press('Escape'); await vorbei(P); await P.waitForFunction((z) => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a - z) < 0.002, nah.z, { timeout: 3000 }).catch(() => null);
  pruefe('K3 danach ist die Ansicht von vorher wieder da', gleichK(await kamera(P), nah), { nah, jetzt: await kamera(P) });
  await ctx.close();
  // langer Weg: mitfahren
  const lang = Array.from({ length: 8 }, (_, i) => nz(`k${i}`, i * 420, (i % 2) * 260)); const w = await seite(board(lang, lang.slice(1).map((n, i) => kante(`e${i}`, `k${i}`, n.id))));
  await w.P.keyboard.press('0'); await w.P.waitForFunction(() => Math.abs(new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a - 1) < 0.01, null, { timeout: 4000 }).catch(() => null);
  await w.P.keyboard.press('Home'); await w.P.waitForFunction(() => document.querySelector('.react-flow__node.selected')?.dataset.id === 'k0', null, { timeout: 3000 }).catch(() => null);
  await w.P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 300; });
  const a0 = await kamera(w.P); await w.P.keyboard.press('w'); await w.P.locator('.weg-leiste').waitFor({ timeout: 8000 }); await w.P.keyboard.press('p'); await stufe(w.P, 1);
  const alle = []; const ks = [await kamera(w.P)]; for (let i = 1; i < 8; i += 1) { await w.P.keyboard.press('ArrowRight'); await stufe(w.P, i + 1); alle.push(await imBild(w.P, [`k${i}`])); ks.push(await kamera(w.P)); }
  const fahrten = ks.filter((x, i) => i && !gleichK(x, ks[i - 1])).length;
  pruefe('K4 ein langer Weg: jede neue Karte ist zu sehen, lesbar groß; gefahren wird nur, wenn nötig', alle.every(Boolean) && ks.every((x) => x.z >= 0.54) && fahrten > 1 && fahrten < 7, { alle, fahrten, z: ks.map((x) => x.z.toFixed(2)) });
  await w.P.keyboard.press('Escape'); await vorbei(w.P); await w.P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 500; });
  pruefe('K5 und zurück an den Anfang', gleichK(await kamera(w.P), a0), { a0, jetzt: await kamera(w.P) });
  await w.ctx.close();
}

/* ═══════════════ V: Vorführen ═══════════════ */
if (NUR.includes('V')) {
  console.log('\n════ V: Vorführen ════');
  const { ctx, P } = await seite(WEG());
  await P.keyboard.press('Alt+b'); await P.waitForFunction(() => document.documentElement.hasAttribute('data-nur-board')); await P.mouse.click(1300, 700);
  await tipp(P, 'b'); await P.keyboard.press('w'); await P.locator('.weg-leiste').waitFor({ timeout: 8000 }); const lauf = await P.locator('[data-taste="weg-lauf"]').getAttribute('aria-pressed');
  await stufe(P, 1); await P.mouse.move(700, 200);
  const weg = await P.waitForFunction(() => getComputedStyle(document.querySelector('.weg-leiste')).opacity === '0', null, { timeout: 5000 }).then(() => true, () => false);
  pruefe('V1 ohne Oberfläche wartet es auf die Hand, und die Leiste verschwindet ganz', lauf === 'false' && weg && (await stand(P)).join() === '1,3', { lauf, weg });
  await P.keyboard.press('Space'); await stufe(P, 2); pruefe('V2 die Leertaste geht weiter, ohne die Leiste zu holen', (await sicht(P)) === AUFGEBAUT[1] && (await P.locator('.weg-leiste').evaluate((e) => getComputedStyle(e).opacity)) === '0');
  await P.mouse.move(740, 260, { steps: 3 }); pruefe('V3 der Zeiger holt sie', await P.waitForFunction(() => getComputedStyle(document.querySelector('.weg-leiste')).opacity === '1', null, { timeout: 2000 }).then(() => true, () => false));
  await P.keyboard.press('Escape'); await vorbei(P);
  pruefe('V4 Esc beendet zuerst das Abspielen, die Oberfläche bleibt aus', await P.evaluate(() => document.documentElement.hasAttribute('data-nur-board')));
  await P.keyboard.press('Escape'); pruefe('V5 das nächste Esc holt sie zurück', await P.waitForFunction(() => !document.documentElement.hasAttribute('data-nur-board'), null, { timeout: 2000 }).then(() => true, () => false));
  await ctx.close();

  // Rahmen-Reise mit eigenem Aufbau: „y" ist dort noch versteckt
  const auf1 = [{ id: 's1', ziel: { art: 'karte', id: 'y' }, effekt: 'einblenden', start: 'klick' }, { id: 's2', ziel: { art: 'karte', id: 'u' }, effekt: 'einblenden', start: 'klick' }];
  const st = board([{ ...rahmen('r1', 0, 0, 1000, 560, '#dcedde'), data: { name: 'Eins', color: '#dcedde', aufbau: auf1 } }, rahmen('r2', 0, 700, 1000, 400, '#dbe7f6'), nz('x', 60, 80), nz('y', 400, 80), nz('z', 740, 80), nz('u', 60, 340), nz('v', 60, 780)], [kante('xy', 'x', 'y'), kante('yz', 'y', 'z')]);
  const r = await seite(st); await r.P.locator('.react-flow__node[data-id="r1"] .frame-head').dblclick();
  const ruht = () => r.P.waitForFunction(() => { if (!document.documentElement.hasAttribute('data-rahmen-reise') || document.querySelector('[data-reise-flug]')) return false; const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 400; }, null, { timeout: 10000 });
  await ruht(); const vor = await deckkraft(r.P); const k0 = await kamera(r.P);
  await tipp(r.P, 'x'); await r.P.keyboard.press('w'); await r.P.locator('.weg-leiste').waitFor({ timeout: 8000 }); await stufe(r.P, 1);
  const eins = await deckkraft(r.P); await r.P.keyboard.press('ArrowRight'); await stufe(r.P, 2); const zwei = await deckkraft(r.P); await r.P.keyboard.press('ArrowRight'); await stufe(r.P, 3); const drei = await deckkraft(r.P);
  pruefe('V6 in der Rahmen-Reise: der Weg baut sich auf, auch über Karten, die der Aufbau noch versteckt', vor.y === 0 && eins.x === 1 && eins.y === 0 && eins.z === 0 && zwei.y === 1 && zwei.z === 0 && drei.z === 1 && drei.u === 0, { vor, eins, zwei, drei });
  const reiseLeiste = await r.P.evaluate(() => getComputedStyle(document.querySelector('.rahmen-reise-leiste:not(.weg-leiste)')).visibility);
  pruefe('V7 nur eine Leiste; die Reise blättert währenddessen nicht', reiseLeiste === 'hidden' && gleichK(await kamera(r.P), k0), { reiseLeiste });
  await r.P.keyboard.press('Escape'); await vorbei(r.P); const danach = await deckkraft(r.P);
  pruefe('V8 Esc: zurück zur Reise, die Stufe ihres Aufbaus gilt wieder', (await r.P.evaluate(() => document.documentElement.hasAttribute('data-rahmen-reise'))) && danach.y === 0 && danach.x === 1 && danach.z === 1, danach);
  await r.P.keyboard.press('ArrowRight'); const y = await r.P.waitForFunction(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="y"]')).opacity === '1', null, { timeout: 3000 }).then(() => true, () => false);
  pruefe('V9 und → geht dort weiter, wo der Vortrag stand', y && (await deckkraft(r.P)).u === 0);
  await r.ctx.close();
}

/* ═══════════════ U: Als Aufbau übernehmen ═══════════════ */
if (NUR.includes('U')) {
  console.log('\n════ U: Als Aufbau übernehmen ════');
  const kurz = (l) => (l ?? []).map((s) => `${s.ziel.id}:${s.effekt}:${s.start}`).join(' ');
  const { ctx, P } = await seite(WEG());
  await abspielen(P, 'b'); await P.locator('[data-taste="weg-aufbau"]').click(); await vorbei(P);
  const g = await gespeichert(P); const soll = 'b:einblenden:klick bc:zeichnen:klick bd:zeichnen:mit c:einblenden:nach d:einblenden:mit cz:zeichnen:klick dz:zeichnen:mit ziel:wachsen:nach';
  pruefe('U1 der Weg wird zum Aufbau des Boards: eine Stufe je Klick, erst die Pfeile, dann die Karten', kurz((g.aufbau ?? []).filter((s) => s.effekt !== 'kamera')) === soll, kurz(g.aufbau));
  pruefe('U2 er öffnet sich gleich zum Ansehen und Ändern', await P.locator('[data-taste="aufbau-liste"]').waitFor({ timeout: 5000 }).then(() => true, () => false));
  await P.locator('.toast button', { hasText: 'Rückgängig' }).first().click({ timeout: 3000 }).catch(() => P.keyboard.press('Control+z'));
  pruefe('U3 rückgängig nimmt ihn in einem Schritt zurück', await P.waitForFunction(() => { window.dispatchEvent(new Event('pagehide')); return !JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].aufbau?.length; }, null, { timeout: 4000 }).then(() => true, () => false));
  await ctx.close();

  // vorhandener Aufbau am Rahmen: anhängen, ersetzen, abbrechen; ein Pfeil des Wegs steht im Aufbau des Boards
  const alt = [{ id: 's1', ziel: { art: 'karte', id: 'u' }, effekt: 'einblenden', start: 'klick' }, { id: 's2', ziel: { art: 'karte', id: 'y' }, effekt: 'einblenden', start: 'klick' }];
  const bau = () => { const s = board([{ ...rahmen('r1', 0, 0, 1000, 560, '#dcedde'), data: { name: 'Eins', color: '#dcedde', aufbau: alt } }, nz('x', 60, 80), nz('y', 400, 80), nz('z', 740, 80), nz('u', 60, 340)], [kante('xy', 'x', 'y'), kante('yz', 'y', 'z')]);
    s.boards[0].aufbau = [{ id: 'q1', ziel: { art: 'kante', id: 'yz' }, effekt: 'zeichnen', start: 'klick' }, { id: 'q2', ziel: { art: 'karte', id: 'r1' }, effekt: 'einblenden', start: 'mit' }]; return s; };
  for (const [was, taste, soll2, board2] of [
    ['abbrechen lässt alles, wie es war', 'weg-abbrechen', kurz(alt), 'yz:zeichnen:klick r1:einblenden:mit'],
    ['anhängen setzt den Weg dahinter; was schon da ist, bleibt an seinem Platz', 'weg-anhaengen', `${kurz(alt)} x:einblenden:klick xy:zeichnen:klick yz:zeichnen:klick z:wachsen:nach`, 'r1:einblenden:klick'],
    ['ersetzen setzt den Weg an seine Stelle', 'weg-ersetzen', 'x:einblenden:klick xy:zeichnen:klick y:einblenden:nach yz:zeichnen:klick z:wachsen:nach', 'r1:einblenden:klick']]) {
    const r = await seite(bau()); await abspielen(r.P, 'x'); await r.P.locator('[data-taste="weg-aufbau"]').click();
    const frage = await r.P.locator('.weg-frage').textContent({ timeout: 3000 }).catch(() => ''); const mitten = await gespeichert(r.P);
    await r.P.locator(`[data-taste="${taste}"]`).click(); await r.P.evaluate(() => new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x))));
    const b = await gespeichert(r.P); const ist = kurz(b.nodes.find((n) => n.id === 'r1').data.aufbau);
    pruefe(`U4 schon ein Aufbau da: erst die Frage, ${was}`, /„Eins“ hat schon einen Aufbau \(2 Schritte\)/.test(frage) && kurz(mitten.nodes.find((n) => n.id === 'r1').data.aufbau) === kurz(alt) && ist === soll2 && kurz(b.aufbau) === board2, { frage, ist, board: kurz(b.aufbau) });
    if (taste === 'weg-ersetzen') {
      await r.P.keyboard.press('Control+z'); await r.P.evaluate(() => new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x)))); const z = await gespeichert(r.P);
      pruefe('U5 rückgängig bringt beide Aufbauten zurück', kurz(z.nodes.find((n) => n.id === 'r1').data.aufbau) === kurz(alt) && kurz(z.aufbau) === 'yz:zeichnen:klick r1:einblenden:mit', { r: kurz(z.nodes.find((n) => n.id === 'r1').data.aufbau), b: kurz(z.aufbau) });
    }
    await r.ctx.close();
  }
}

/* ═══════════════ B: weniger Bewegung ═══════════════ */
if (NUR.includes('B')) {
  console.log('\n════ B: weniger Bewegung ════');
  const { ctx, P } = await seite(WEG(), { ruhig: true });
  await P.mouse.move(300, 420); await P.keyboard.down('Control'); await P.mouse.wheel(0, -500); await P.keyboard.up('Control'); await P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 250; });
  await tipp(P, 'b'); await P.evaluate(() => { window.Z = new Set(); const f = () => { Z.add(document.querySelector('.react-flow__viewport').style.transform); requestAnimationFrame(f); }; f(); });
  await P.keyboard.press('w'); await P.locator('.weg-leiste').waitFor({ timeout: 8000 }); if ((await P.locator('[data-taste="weg-lauf"]').getAttribute('aria-pressed')) === 'true') await P.keyboard.press('p'); await stufe(P, 1);
  await P.keyboard.press('ArrowRight');
  const s = await P.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res({ lagen: Z.size, animationen: [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()).length + document.querySelector('.react-flow__viewport').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length, c: getComputedStyle(document.querySelector('.react-flow__node[data-id="c"]')).opacity, ziel: getComputedStyle(document.querySelector('.react-flow__node[data-id="ziel"]')).opacity })))));
  pruefe('B1 die Stufe steht sofort da, nichts zeichnet sich; die Kamera springt', s.c === '1' && s.ziel === '0' && s.animationen === 0 && s.lagen <= 3, s);
  await P.keyboard.press('ArrowLeft'); await stufe(P, 1); pruefe('B2 vor und zurück gehen wie sonst', (await sicht(P)) === AUFGEBAUT[0]);
  await ctx.close();
}

/* ═══════════════ H: Handy ═══════════════ */
if (NUR.includes('H')) {
  console.log('\n════ H: Handy ════');
  const { ctx, P } = await seite(WEG(), { handy: true });
  const k = await ort(P, 'b'); await P.touchscreen.tap(k.x, k.y); await P.locator('.focus-x').waitFor({ timeout: 8000 });
  await P.waitForFunction(() => { const r = document.querySelector('.focus-x').getBoundingClientRect(); const l = `${r.x}|${r.y}`; if (window.L !== l) { window.L = l; window.S = performance.now(); } return performance.now() - window.S > 300; }, null, { timeout: 8000 });
  await P.locator('.focus-x').tap(); await steht(P);
  await werkzeugeHolen(P);
  await P.locator('.sel-toolbar').getByRole('button', { name: 'Mehr' }).first().tap();
  const eintrag = P.locator('[data-taste="weg-abspielen"]'); await eintrag.waitFor({ timeout: 4000 }).catch(() => null); const imMenue = await eintrag.count(); await eintrag.tap({ timeout: 2000 }).catch(() => null);
  await P.locator('.weg-leiste').waitFor({ timeout: 6000 }).catch(() => null);
  pruefe('H1 aus dem Menü der Karte abspielen', imMenue === 1 && (await stand(P))?.[1] === 3, { imMenue });
  if (await P.locator('[data-taste="weg-lauf"][aria-pressed="true"]').count()) await P.locator('[data-taste="weg-lauf"]').tap();
  const m = await P.evaluate(() => ({ k: [...document.querySelectorAll('.weg-leiste button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), r.left >= 0 && r.right <= innerWidth]; }), rand: document.documentElement.scrollWidth <= innerWidth }));
  pruefe('H2 alle Knöpfe mindestens 44 × 44 px und im Bild', m.k.length === 5 && m.k.every(([w, h, i]) => w >= 44 && h >= 44 && i) && m.rand, m);
  const s0 = (await stand(P))[0]; await stufe(P, s0); await P.locator('[data-taste="weg-zurueck"]').tap({ timeout: 500 }).catch(() => null); while ((await stand(P))[0] > 1) await P.locator('[data-taste="weg-zurueck"]').tap();
  await stufe(P, 1); const lesbar = (await kamera(P)).z; const leer = await P.evaluate(() => { for (const [x, y] of [[206, 640], [206, 160], [30, 640], [380, 640], [206, 700]]) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; return [206, 640]; });
  const n0 = (await gespeichert(P)).nodes.length; await P.touchscreen.tap(...leer); await P.touchscreen.tap(...leer); await stufe(P, 3);
  pruefe('H3 ein Tipp auf die Fläche geht weiter; ein Doppeltipp legt nichts an', (await stand(P))[0] === 3 && (await gespeichert(P)).nodes.length === n0, await stand(P));
  pruefe('H4 die Ansicht geht heran, bis man lesen kann, und hat das Ziel im Bild', lesbar >= 0.54 && await imBild(P, ['ziel']), lesbar);
  await P.locator('[data-taste="weg-ende"]').tap(); pruefe('H5 der Knopf beendet', await vorbei(P));
  await ctx.close();
}

/* ═══════════════ P: großes Board ═══════════════ */
if (NUR.includes('P')) {
  console.log('\n════ P: 200 Karten, 100 Verbindungen ════');
  const ns = Array.from({ length: 200 }, (_, i) => nz(`k${i}`, (i % 20) * 260, Math.floor(i / 20) * 180)); const es = Array.from({ length: 100 }, (_, i) => kante(`e${i}`, `k${Math.floor(i / 3)}`, `k${i + 1}`));
  const { ctx, P } = await seite(board(ns, es), {});
  const cdp = await ctx.newCDPSession(P);
  // M621: Rechenzeit des Fadens (`threadTicks`). Die Vorgabe `timeTicks` ist Uhrzeit und zählt mit, wie lange der Faden auf
  // einen freien Kern wartet: unter Last 17,0 statt 11,7 ms je Bild, auf ruhiger Maschine gleich. Die Grenzen bleiben.
  await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  const rechnen = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  await P.evaluate(() => { window.zeiten = (ms) => new Promise((res) => { const l = []; let v = performance.now(); const ende = v + ms; const f = (t) => { l.push(t - v); v = t; if (performance.now() < ende) requestAnimationFrame(f); else { l.sort((a, b) => a - b); res({ median: Math.round(l[l.length >> 1]), p95: Math.round(l[Math.floor(l.length * 0.95)]), n: l.length }); } }; requestAnimationFrame(f); }); });
  /** Eine Sekunde messen: Bildzeit und Rechenzeit der Seite je Bild (ohne das Zeichnen der Grafikkarte, die es hier nicht gibt) */
  const messen = async (tun, ms = 1000) => { const vor = await ruhigeMaschine(6000); await tun(); const a = await rechnen(); const z = await P.evaluate((ms) => zeiten(ms), ms); return { ...z, rechnen: Math.round((await rechnen() - a) / z.n * 10) / 10, anteil: Math.min(vor, await cpuAnteil()) }; };
  const flug = await messen(() => P.keyboard.press('0'), 260);
  await P.keyboard.press('f'); await P.waitForFunction(() => { const v = document.querySelector('.react-flow__viewport').style.transform; if (window.V !== v) { window.V = v; window.VT = performance.now(); } return performance.now() - window.VT > 300; });
  await tipp(P, 'k0'); await P.keyboard.press('w'); await P.locator('.weg-leiste').waitFor({ timeout: 8000 }); if (await P.locator('[data-taste="weg-lauf"][aria-pressed="true"]').count()) await P.keyboard.press('p');
  await stufe(P, 1); const st = await stand(P);
  const ohneFahrt = await messen(() => P.keyboard.press('ArrowRight')); await stufe(P, 2);
  const mitFahrt = await messen(() => P.keyboard.press('ArrowRight')); await stufe(P, 3);
  console.log(`    Zum Vergleich: Zoomen mit 0 ${JSON.stringify(flug)}\n    Stufe ohne Fahrt ${JSON.stringify(ohneFahrt)}\n    Stufe mit Fahrt ${JSON.stringify(mitFahrt)} · ${lastText(mitFahrt.anteil)}`);
  pruefe('P1 eine Stufe kostet die Seite je Bild wenig Rechenzeit: ohne Fahrt ≤ 10 ms, mit Fahrt nicht mehr als jedes Zoomen (≤ 24 ms)', ohneFahrt.rechnen <= 10 && mitFahrt.rechnen <= 24, { flug, ohneFahrt, mitFahrt });
  await P.keyboard.press('End'); pruefe('P2 der ganze Weg steht', await stufe(P, st[1]) && Object.values(await deckkraft(P)).filter((d) => d === 1).length === 101, await stand(P));
  await P.keyboard.press('Escape'); await vorbei(P);
  await ctx.close();
}

pruefe('Keine Seitenfehler', fehler.length === 0, fehler);
await browser.close(); app.close();
console.log(`\nM615: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
