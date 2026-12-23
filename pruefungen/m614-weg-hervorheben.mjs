/**
 * M614 — Weg hervorheben und Farbe mit Bedeutung. Gemessen wird am Bild (Pixel auf den gezeichneten Wegen) und an der
 * wirksamen Deckkraft der Karten, nicht an Klassennamen.
 *
 *   R  Rechnung (lib/wegStufen.ts): Stufen vor und zurück, Kreis, Pfeile ohne und mit zwei Spitzen, rückwärts, Ziele.
 *   W  Karte antippen: Der ganze Weg leuchtet (Farbe des Bereichs am Anfang und am Ende, kräftiger als in Ruhe), alles
 *      andere tritt zurück, das Ziel bekommt den goldenen Rand; hell und dunkel; das Licht läuft der Reihe nach und hört auf.
 *   F  Eigene Pfeilfarbe bleibt; Kreis im Board hängt nicht; Karte ohne Verbindung löst nichts aus.
 *   V  Verdeckter Pfeil scheint beim Hervorheben durch die Karte, sonst nicht.
 *   L  Zeiger auf einer Linie: nur sie und ihre zwei Karten; nicht beim bloßen Überqueren.
 *   A  Lösen: Esc, Tipp ins Leere, zweiter Tipp in die Karte, weitere Karte dazu; Leisten lösen nichts.
 *   S  Schreiben: Nichts tritt zurück, nichts blinkt. Z Ziehen: sofort Schluss, danach nicht wieder an, im Zug wird
 *      nichts ein- oder ausgehängt.
 *   B  Weniger Bewegung: kein Licht, kein Überblenden, der Weg ist auch ohne Farbe zu erkennen.
 *   H  Handy: nach dem Schließen der angetippten Karte; M Menü „Weg hervorheben"; E Einstellung aus = nichts.
 *   X  Nichts davon steht im gespeicherten Stand; das exportierte Bild ist dasselbe wie ohne.
 *   P  200 Karten, 100 Verbindungen: flüssig mit laufenden Lichtern, höchstens 24.
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m614`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import http from 'node:http';
import { transform } from 'esbuild';
import { chromium } from 'playwright-core';
import { cpuAnteil, ruhigeMaschine, bildGrenze, lastText } from '../werkzeug/maschinen-last.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5614 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.env.M614_NUR ?? 'RWFVLASZBHMEXP';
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

/* ═══════════════ R: Rechnung ═══════════════ */
if (NUR.includes('R')) {
  console.log('\n════ R: Stufen und Wege (ohne Oberfläche) ════');
  const { code } = await transform(readFileSync(path.join(__repo, 'src/lib/wegStufen.ts'), 'utf8'), { loader: 'ts', format: 'esm' });
  const { stufen, wegUm } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const k = (id, s, t, data = {}) => ({ id, source: s, target: t, data }); const liste = (x) => [...x].sort().join(',');
  const kette = [k('1', 'a', 'b'), k('2', 'b', 'c'), k('3', 'c', 'd'), k('4', 'x', 'c'), k('5', 'b', 'y')];
  const w = wegUm(kette, 'b');
  pruefe('R1 alle Stufen vor und zurück, nicht die Seitenäste', liste(w.karten) === 'a,b,c,d,y' && liste(w.linien.keys()) === '1,2,3,5', { k: liste(w.karten), l: liste(w.linien.keys()) });
  pruefe('R2 der Reihe nach: erst die Zuführung, dann Stufe für Stufe', ['1', '2', '5', '3'].map((i) => w.linien.get(i).stufe).join() === '0,1,1,2', [...w.linien]);
  pruefe('R3 Ziele sind die Karten ohne weiterführenden Pfeil', liste(w.ziele) === 'd,y', liste(w.ziele));
  const kreis = wegUm([k('1', 'a', 'b'), k('2', 'b', 'c'), k('3', 'c', 'a'), k('4', 'c', 'd'), k('5', 'a', 'a')], 'a');
  pruefe('R4 Kreis: alles einmal, kein Hängen; nur „d" ist Ziel', liste(kreis.karten) === 'a,b,c,d' && liste(kreis.linien.keys()) === '1,2,3,4' && liste(kreis.ziele) === 'd', liste(kreis.linien.keys()));
  const ohne = [k('1', 'a', 'b', { kind: 'line' }), k('2', 'c', 'b', { head: true, headStart: true }), k('3', 'b', 'd', { head: false, headStart: true })];
  const o = wegUm(ohne, 'b');
  pruefe('R5 ohne und mit zwei Spitzen geht es in beide Richtungen, Spitze nur am Anfang = rückwärts',
    liste(stufen(ohne, 'b', true).tiefe.keys()) === 'a,b,c' && liste(stufen(ohne, 'b', false).tiefe.keys()) === 'a,b,c,d' && o.linien.get('3').um === true && o.linien.get('1').um === true, [...o.linien]);
  const viele = Array.from({ length: 4000 }, (_, i) => k(`k${i}`, `n${i % 900}`, `n${(i * 7 + 1) % 900}`)); const t = performance.now(); wegUm(viele, 'n0');
  pruefe('R6 4000 Verbindungen in einem Wimpernschlag (≤ 60 ms)', performance.now() - t < 60, `${(performance.now() - t).toFixed(1)} ms`);
}

/* ═══════════════ W: Karte antippen ═══════════════ */
if (NUR.includes('W')) for (const dunkel of [false, true]) {
  console.log(`\n════ W: Karte antippen (${dunkel ? 'dunkel' : 'hell'}) ════`);
  const { ctx, P } = await seite(WEG(), { dunkel });
  const B0 = await bild(P); const ruhe = { ab: await schnitt(P, B0, 'ab', 0.3), bc: await schnitt(P, B0, 'bc', 0.34), fd: await schnitt(P, B0, 'fd', 0.4) };
  await tipp(P, 'b');
  pruefe('W1 der Weg leuchtet nach einem einfachen Tipp', await steht(P));
  await P.mouse.move(700, 640);
  // Die Lichter beobachten: Wann ist jedes auf seiner Linie zu sehen? (Zeitstrahl der Animationen, ohne zu warten)
  const lauf = await P.evaluate(() => {
    const al = [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()).filter((a) => a.effect.target.localName === 'i');
    return al.map((a) => { const t = a.effect.getComputedTiming(); const k = a.effect.getKeyframes().filter((x) => x.opacity === '1'); const o = (x) => x.transform.match(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px/).slice(1).map(Number);
      return { ab: k[0].computedOffset * t.duration, von: o(k[0]), nach: o(k.at(-1)), ende: t.endTime, eigen: a.effect.getKeyframes().every((x) => Object.keys(x).every((s) => ['transform', 'opacity', 'offset', 'computedOffset', 'easing', 'composite'].includes(s))) }; }).sort((x, y) => x.ab - y.ab);
  });
  const x = lauf.map((l) => l.von[0]);
  pruefe('W2 je Linie ein Licht, der Reihe nach von links nach rechts durch den Weg, in Pfeilrichtung', lauf.length === 5 && x[0] < x[1] && x[1] === x[2] && x[2] < x[3] && lauf[1].ab - lauf[0].ab > 300 && lauf[3].ab - lauf[2].ab > 300 && lauf.every((l) => l.nach[0] > l.von[0]), lauf);
  pruefe('W3 das Licht hört von selbst auf (≤ 20 s) und bewegt nur Lage und Deckkraft', lauf.every((l) => l.ende < 20000 && l.eigen), lauf.map((l) => l.ende));
  // Bild mit angehaltenem Licht mitten auf „bc"
  const licht = await P.evaluate(() => {
    const a = [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()).filter((q) => q.effect.target.localName === 'i'); const t = a[0].effect.getComputedTiming().duration;
    const mitte = a.map((q) => { const k = q.effect.getKeyframes().filter((y) => y.opacity === '1'); return k[k.length >> 1].computedOffset * t; }).sort((p, q) => p - q)[1];
    for (const q of a) { q.pause(); q.currentTime = 180 + mitte; }
    const s = a.map((q) => { const e = q.effect.target; const m = new DOMMatrix(getComputedStyle(e).transform); return { o: Number(getComputedStyle(e).opacity), x: m.e, y: m.f }; }).filter((e) => e.o > 0.9)[0];
    const v = new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform); return { x: s.x * v.a + v.e, y: s.y * v.a + v.f };
  });
  const BL = await bild(P, true); const c = BL.bei(licht.x, licht.y);
  pruefe('W4 das Licht ist als heller Punkt auf der Linie zu sehen', Math.min(...c) > 215, { c, licht });
  const B = await bild(P);
  const s = { ab: await schnitt(P, B, 'ab', 0.3), bcA: await schnitt(P, B, 'bc', 0.34), bcE: await schnitt(P, B, 'bc', 0.84), czE: await schnitt(P, B, 'cz', 0.88), fd: await schnitt(P, B, 'fd', 0.4) };
  const im = (t, a, b) => t !== null && t >= a && t <= b;
  pruefe('W5 Farbe mit Bedeutung: im grünen Bereich grün, zum blauen Bereich hin blau, am Ziel golden', im(s.ab.ton, 95, 165) && im(s.bcA.ton, 95, 200) && im(s.bcE.ton, 195, 235) && im(s.czE.ton, 25, 60), Object.fromEntries(Object.entries(s).map(([n, q]) => [n, [q.ton, q.mitte]])));
  pruefe('W6 kräftiger als in Ruhe (≥ 1,4-fach) und Kontrast ≥ 3:1 zum Grund', s.ab.breit >= ruhe.ab.breit * 1.4 && s.bcA.breit >= ruhe.bc.breit * 1.4 && [s.ab, s.bcA, s.bcE, s.czE].every((q) => q.k >= 3), { breit: [ruhe.ab.breit, s.ab.breit, ruhe.bc.breit, s.bcA.breit], k: [s.ab.k, s.bcA.k, s.bcE.k, s.czE.k] });
  pruefe('W7 der fremde Pfeil tritt zurück', abstand(s.fd.mitte, s.fd.grund) < abstand(ruhe.fd.mitte, ruhe.fd.grund) * 0.5, { vorher: ruhe.fd, jetzt: s.fd });
  const d = await deckkraft(P);
  pruefe('W8 Karten des Wegs und die Rahmen bleiben voll da, die anderen treten zurück', ['a', 'b', 'c', 'd', 'ziel', 'gruen', 'blau'].every((i) => d[i] === 1) && ['fremd', 'allein'].every((i) => d[i] < 0.5 && d[i] > 0.2), d);
  const z = await ort(P, 'ziel'); const rand = B.bei((z.l + z.r) / 2, z.o - 1); const kc = await ort(P, 'c'); const randC = B.bei((kc.l + kc.r) / 2, kc.o - 1);
  pruefe('W9 goldener Rand am Ziel, nur dort (Kontrast ≥ 3:1)', im(ton(rand), 30, 55) && kontrast(rand, B.bei(z.r + 50, z.o - 40)) >= 3 && !im(ton(randC), 30, 55), { rand, randC });
  await P.keyboard.press('Escape'); await geloest(P); await P.mouse.click(1300, 800);
  await P.waitForFunction(() => !document.querySelector('.react-flow__node.selected')); await P.mouse.move(700, 640);
  const BN = await bild(P); const nach = await schnitt(P, BN, 'bc', 0.34);
  // Spielraum: Chromium rastert die Kanten-Ebene nach dem Überblenden mitunter um einen Bruchteil versetzt (gemessen 8); leuchtend sind es über 80
  pruefe('W10 danach ist alles wie vorher', abstand(nach.mitte, ruhe.bc.mitte) < 16 && Math.abs(nach.breit - ruhe.bc.breit) <= 1 && Object.values(await deckkraft(P)).every((v) => v === 1), { nach, ruhe: ruhe.bc });
  await ctx.close();
}

/* ═══════════════ F: eigene Farbe, Kreis, ohne Verbindung ═══════════════ */
if (NUR.includes('F')) {
  console.log('\n════ F: eigene Pfeilfarbe, Kreis, Karte ohne Verbindung ════');
  const { ctx, P } = await seite(board([rahmen('blau', -30, -40, 1100, 560, '#dbe7f6'), nz('a', 20, 40), nz('b', 420, 40), nz('c', 420, 340), nz('d', 820, 40), nz('allein', 820, 340)],
    [kante('ab', 'a', 'b', { color: '#c2410c' }), kante('bc', 'b', 'c'), kante('ca', 'c', 'a'), kante('bd', 'b', 'd', { kind: 'dashed' })]));
  await tipp(P, 'c'); pruefe('F1 Kreis: der Weg leuchtet', await steht(P));
  const B = await bild(P); const s = [await schnitt(P, B, 'ab', 0.2), await schnitt(P, B, 'ab', 0.7)];
  pruefe('F2 die selbst gewählte Pfeilfarbe bleibt über die ganze Länge', s.every((q) => abstand(q.mitte, [194, 65, 12]) < 14), s.map((q) => q.mitte));
  const luecken = []; for (let t = 0.15; t < 0.8; t += 0.01) { const q = await auf(P, 'bd', t); luecken.push(abstand(B.bei(q.x, q.y), B.bei(q.x + q.qx * 11, q.y + q.qy * 11)) < 70); }
  pruefe('F3 gestrichelt bleibt gestrichelt', luecken.filter(Boolean).length > 8 && luecken.filter((v) => !v).length > 8, luecken.filter(Boolean).length);
  await tipp(P, 'allein'); await nachWartezeit(P);
  pruefe('F4 eine Karte ohne Verbindung löst nichts aus (und beendet den alten Weg)', (await geloest(P)) && Object.values(await deckkraft(P)).every((v) => v === 1));
  await ctx.close();
}

/* ═══════════════ V: verdeckter Pfeil ═══════════════ */
if (NUR.includes('V')) {
  console.log('\n════ V: verdeckte Verbindung ════');
  const mauer = []; for (let x = 0; x < 3; x += 1) for (let y = 0; y < 3; y += 1) if (x !== 1 || y !== 1) mauer.push(nz(`w${x}${y}`, 500 + x * 204, 40 + y * 124, 202, 122, 'mint'));
  const { ctx, P } = await seite(board([nz('a', 40, 164, 200, 122, 'sky'), nz('b', 704, 164, 202, 122, 'pink'), ...mauer], [kante('ab', 'a', 'b')]));
  const zaehle = async (grenze) => { const B = await bild(P); let n = 0; let ganz = 0; for (let t = 0.6; t < 0.94; t += 0.005) { const q = await auf(P, 'ab', t); ganz += 1; if (abstand(B.bei(q.x, q.y), B.bei(q.x + q.qx * 14, q.y + q.qy * 14)) > grenze) n += 1; } return n / ganz; };
  const v = await zaehle(20); await tipp(P, 'a'); await steht(P); await P.mouse.move(700, 850); const n = await zaehle(125);
  pruefe('V1 in Ruhe liegt er unter der Karte, hervorgehoben scheint er gestrichelt durch', v === 0 && n > 0.15 && n < 0.85, { ruhe: v, weg: n });
  await P.keyboard.press('Escape'); await geloest(P);
  pruefe('V2 danach ist er wieder verdeckt', (await zaehle(20)) === 0);
  await ctx.close();
}

/* ═══════════════ L: Zeiger auf einer Linie · A: Lösen · M: Menü · X: gespeichert ═══════════════ */
if (/[LAMX]/.test(NUR)) {
  console.log('\n════ L, A, M, X: Linie, Lösen, Menü, Stand ════');
  const { ctx, P } = await seite(WEG());
  const vorher = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  const q = await auf(P, 'bc', 0.45);
  await P.mouse.move(q.x - 60, q.y - 80); await P.mouse.move(q.x + 60, q.y + 80, { steps: 12 }); await nachWartezeit(P);
  pruefe('L1 wer eine Linie nur überquert, löst nichts aus', (await zustand(P)) === null);
  await P.mouse.move(q.x, q.y, { steps: 6 });
  const an = await steht(P, 'leise'); const d = await deckkraft(P); const B = await bild(P); const bc = await schnitt(P, B, 'bc', 0.8);
  pruefe('L2 verweilt der Zeiger, leuchtet nur diese Linie mit ihren zwei Karten', an && d.b === 1 && d.c === 1 && ['a', 'd', 'ziel', 'fremd'].every((i) => d[i] < 0.75 && d[i] > 0.5) && bc.ton > 195 && bc.ton < 235 && ton((await schnitt(P, B, 'ab', 0.3)).mitte) === null, { d, bc });
  await P.mouse.move(700, 850); pruefe('L3 der Zeiger geht, alles ist wieder ruhig', await geloest(P));

  await tipp(P, 'b'); await steht(P); await P.keyboard.press('Escape'); pruefe('A1 Esc löst den Weg', await geloest(P));
  await tipp(P, 'a'); await steht(P); await P.mouse.click(1300, 820); pruefe('A2 ein Tipp ins Leere löst ihn', await geloest(P));
  await tipp(P, 'b'); await steht(P); await tipp(P, 'b'); const zu = await geloest(P); await nachWartezeit(P);
  pruefe('A3 ein zweiter Tipp in die Karte löst ihn (jetzt arbeitet man darin), er kommt nicht wieder', zu && (await zustand(P)) === null);
  await P.mouse.click(1300, 820); await tipp(P, 'a'); await steht(P); await P.keyboard.down('Shift'); await P.waitForTimeout(80); await tipp(P, 'c'); await P.keyboard.up('Shift'); const weg = await geloest(P); await nachWartezeit(P);
  pruefe('A4 zwei gewählte Karten: kein Weg', weg && (await zustand(P)) === null && (await P.locator('.react-flow__node.selected').count()) === 2, { weg, z: await zustand(P), n: await P.locator('.react-flow__node.selected').count() });
  await P.mouse.click(1300, 820); await tipp(P, 'a'); await steht(P); await tipp(P, 'fremd'); await P.waitForFunction(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="fremd"]')).opacity === '1' && Number(getComputedStyle(document.querySelector('.react-flow__node[data-id="a"]')).opacity) < 0.5, null, { timeout: 4000 }).catch(() => null);
  const d2 = await deckkraft(P); pruefe('A5 eine andere Karte antippen: ihr Weg', d2.fremd === 1 && d2.d === 1 && d2.ziel === 1 && d2.a < 0.5 && d2.b < 0.5, d2);

  // Menü: „Mehr" der gewählten Karte
  await P.keyboard.press('Escape'); await geloest(P);
  const k = await ort(P, 'b'); await P.mouse.click(k.x, k.y, { button: 'right' });
  const eintrag = P.locator('[data-taste="weg-hervorheben"]'); await eintrag.waitFor({ timeout: 5000 }).catch(() => null);
  await eintrag.press('Enter').catch(() => null);
  pruefe('M1 „Weg hervorheben" im Menü der Karte, mit der Tastatur', (await steht(P)) && (await deckkraft(P)).ziel === 1 && (await deckkraft(P)).fremd < 0.5);
  await P.mouse.click(1300, 820); await geloest(P);
  const k2 = await ort(P, 'allein'); await P.mouse.click(k2.x, k2.y, { button: 'right' }); await P.locator('.sel-attr-title').first().waitFor({ timeout: 5000 }).catch(() => null);
  pruefe('M2 ohne Verbindung fehlt der Eintrag', (await P.locator('.sel-attr-title').count()) > 0 && (await eintrag.count()) === 0);
  await P.keyboard.press('Escape');
  const ohneWahl = (t) => { const b = JSON.parse(t).state.boards[0]; return JSON.stringify([b.nodes.map((n) => [n.id, n.position, n.width, n.height, n.data]), b.edges.map((e) => [e.id, e.data])]); };
  const jetzt = await P.evaluate(() => { window.dispatchEvent(new Event('pagehide')); return localStorage.getItem('pixinotes-board'); });
  pruefe('X1 im gespeicherten Board steht nichts davon', ohneWahl(vorher) === ohneWahl(jetzt) && !/licht/i.test(JSON.stringify(JSON.parse(jetzt).state.boards)));
  await ctx.close();
}

/* ═══════════════ S: Schreiben · Z: Ziehen ═══════════════ */
if (/[SZ]/.test(NUR)) {
  console.log('\n════ S, Z: Schreiben und Ziehen ════');
  const { ctx, P } = await seite(WEG());
  const merken = () => P.evaluate(() => { window.M = []; window.MO?.disconnect(); window.MO = new MutationObserver((l) => { for (const m of l) M.push(m.attributeName ? `${m.target.getAttribute(m.attributeName)}` : `kind:${m.target.className}`); });
    MO.observe(document.querySelector('.board-wrap .react-flow'), { attributes: true, attributeFilter: ['data-weg-licht'] }); });
  const text = P.locator('.react-flow__node[data-id="b"] [data-content-type]').first(); const t = await text.boundingBox();
  await P.mouse.dblclick(t.x + 8, t.y + t.height / 2); await P.waitForFunction(() => document.activeElement?.closest('[data-id="b"]'), null, { timeout: 5000 }).catch(() => null);
  await nachWartezeit(P);
  pruefe('S1 Doppelklick zum Schreiben hebt nichts hervor', (await zustand(P)) === null);
  await merken(); await P.keyboard.type('Hallo Welt', { delay: 25 }); await nachWartezeit(P);
  const s = await P.evaluate(() => ({ M, text: document.querySelector('.react-flow__node[data-id="b"]').textContent }));
  pruefe('S2 beim Tippen tritt nichts zurück und nichts blinkt', s.M.length === 0 && s.text.includes('Hallo Welt'), s);
  await P.keyboard.press('Escape'); await P.mouse.click(1300, 820); await nachWartezeit(P);
  await tipp(P, 'a'); const an = await steht(P); await merken();
  const feld = await P.locator('.react-flow__node[data-id="a"] [data-content-type]').first().boundingBox();
  await P.mouse.click(feld.x + 8, feld.y + feld.height / 2); await P.waitForFunction(() => document.activeElement?.closest('[data-id="a"]'), null, { timeout: 5000 }).catch(() => null);
  await P.keyboard.type('x'); await geloest(P); await nachWartezeit(P);
  pruefe('S3 leuchtet der Weg und man schreibt los, ist er aus und bleibt es', an && (await zustand(P)) === null && !(await P.evaluate(() => M)).includes('an'));
  await P.keyboard.press('Escape'); await P.mouse.click(1300, 820); await nachWartezeit(P);

  await tipp(P, 'c'); await steht(P); const k = await ort(P, 'c');
  await P.evaluate(() => { window.H = []; const mo = new MutationObserver((l) => { for (const m of l) for (const n of [...m.addedNodes, ...m.removedNodes]) H.push(n.nodeName); }); for (const h of document.querySelectorAll('.pn-licht')) { mo.observe(h.shadowRoot, { childList: true, subtree: true }); } mo.observe(document.querySelector('.react-flow__viewport'), { childList: true }); });
  await P.mouse.move(k.x, k.y); await P.mouse.down(); await P.mouse.move(k.x + 40, k.y + 20, { steps: 6 });
  await P.waitForFunction(() => !document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-licht'), null, { timeout: 1000 }).catch(() => null);
  await P.mouse.move(k.x + 90, k.y + 40, { steps: 10 });
  const im = await P.evaluate(() => ({ H: H.slice(), an: document.querySelector('.board-wrap .react-flow').hasAttribute('data-weg-licht'), sicht: [...document.querySelectorAll('.pn-licht')].some((h) => getComputedStyle(h).display !== 'none') }));
  pruefe('Z1 beim Ziehen ist sofort Schluss, ohne im Zug etwas ein- oder auszuhängen', !im.an && !im.sicht && im.H.length === 0, im);
  await P.mouse.up(); await nachWartezeit(P);
  const raus = await P.waitForFunction(() => [...document.querySelectorAll('.pn-licht')].every((h) => !h.shadowRoot.querySelector('path')), null, { timeout: 3000 }).then(() => true, () => false);
  pruefe('Z2 nach dem Ablegen bleibt es ruhig, die Zeichnung ist weggeräumt', (await zustand(P)) === null && raus);
  await ctx.close();
}

/* ═══════════════ B: weniger Bewegung · E: Einstellung ═══════════════ */
if (NUR.includes('B')) {
  console.log('\n════ B: weniger Bewegung ════');
  const { ctx, P } = await seite(WEG(), { ruhig: true });
  const B0 = await bild(P); const r = [await schnitt(P, B0, 'bc', 0.3), await schnitt(P, B0, 'fd', 0.4)];
  await tipp(P, 'b');
  const sofort = await P.evaluate(() => new Promise((res) => { const rf = document.querySelector('.board-wrap .react-flow'); const f = () => { if (!rf.hasAttribute('data-weg-licht')) { requestAnimationFrame(f); return; } res({ o: Number(getComputedStyle(document.querySelector('.react-flow__node[data-id="fremd"]')).opacity), lichter: [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()).length, wirt: getComputedStyle(document.querySelector('.pn-licht')).opacity }); }; f(); }));
  pruefe('B1 sofort da, ohne Überblenden und ohne Licht', sofort.o < 0.5 && sofort.lichter === 0 && sofort.wirt === '1', sofort);
  const B = await bild(P); const n = [await schnitt(P, B, 'bc', 0.3), await schnitt(P, B, 'fd', 0.4)];
  const grau = (q) => Math.abs(hell(q.mitte) - hell(q.grund));
  pruefe('B2 auch ohne Farbe zu lesen: Linie dicker und dunkler, die fremde blasser', n[0].breit >= r[0].breit * 1.4 && grau(n[0]) > grau(r[0]) && grau(n[1]) < grau(r[1]) * 0.6, { ruhe: r, jetzt: n });
  await P.keyboard.press('Escape'); pruefe('B3 Esc löst es', await geloest(P));
  await ctx.close();
}
if (NUR.includes('E')) {
  console.log('\n════ E: Einstellung ════');
  const { ctx, P } = await seite(WEG(), { einst: { wegLicht: false } });
  await tipp(P, 'b'); await nachWartezeit(P); const q = await auf(P, 'bc', 0.45); await P.mouse.move(q.x, q.y, { steps: 4 }); await nachWartezeit(P);
  pruefe('E1 abgeschaltet: weder Tipp noch Zeiger heben etwas hervor', (await zustand(P)) === null);
  await ctx.close();
}

/* ═══════════════ H: Handy ═══════════════ */
if (NUR.includes('H')) {
  console.log('\n════ H: Handy ════');
  const { ctx, P } = await seite(WEG(), { handy: true });
  const k = await ort(P, 'b'); await P.touchscreen.tap(k.x, k.y);
  await P.locator('.focus-x').waitFor({ timeout: 8000 }); pruefe('H1 der Tipp öffnet die Karte wie bisher', (await zustand(P)) === null);
  // erst wenn die Karte fertig aufgegangen ist: Der Knopf liegt still
  await P.waitForFunction(() => { const r = document.querySelector('.focus-x').getBoundingClientRect(); const l = `${r.x}|${r.y}`; if (window.L !== l) { window.L = l; window.S = performance.now(); } return performance.now() - window.S > 300; }, null, { timeout: 8000 });
  await P.locator('.focus-x').tap(); await P.waitForFunction(() => !document.querySelector('.focus-x'), null, { timeout: 5000 }).catch(() => null);
  const an = await steht(P); const d = await deckkraft(P);
  pruefe('H2 nach dem Schließen leuchtet ihr Weg', an && d.ziel === 1 && d.fremd < 0.5, { an, offen: await P.locator('.focus-x').count(), d });
  await P.touchscreen.tap(200, 640); pruefe('H3 ein Tipp ins Leere löst ihn', await geloest(P));
  await ctx.close();
}

/* ═══════════════ X: exportiertes Bild ═══════════════ */
if (NUR.includes('X')) {
  console.log('\n════ X: Bild-Export ════');
  const bilder = [];
  for (const wegLicht of [false, true]) {
    const { ctx, P } = await seite(WEG(), { einst: { wegLicht } });
    await tipp(P, 'b'); if (wegLicht) await steht(P); else await nachWartezeit(P);
    await P.locator('.dock [aria-label="Mehr"]').first().click();
    await P.locator('[aria-label="Als Bild exportieren"]').first().click(); await P.locator('.bild-export').waitFor();
    if (wegLicht) pruefe('X2 beim Öffnen des Export-Fensters leuchtet der Weg noch (die Probe gilt)', (await zustand(P)) === 'an');
    const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 30000 }), P.locator('.bild-export button', { hasText: 'Exportieren' }).click()]);
    bilder.push(readFileSync(await dl.path()).toString('base64')); await ctx.close();
  }
  const u = await rechner.evaluate(async (b) => {
    const l = await Promise.all(b.map(async (p) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${p}`)).blob()); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); }));
    let n = 0; for (let k = 0; k < l[0].data.length; k += 4) if (Math.abs(l[0].data[k] - l[1].data[k]) + Math.abs(l[0].data[k + 1] - l[1].data[k + 1]) + Math.abs(l[0].data[k + 2] - l[1].data[k + 2]) > 40) n += 1;
    return { n, w: [l[0].width, l[1].width], ganz: l[0].data.length / 4 };
  }, bilder);
  pruefe('X3 das exportierte Bild ist dasselbe wie ohne Hervorhebung', u.w[0] === u.w[1] && u.n < u.ganz * 0.0002, u);
}

/* ═══════════════ P: Leistung ═══════════════ */
if (NUR.includes('P')) {
  console.log('\n════ P: 200 Karten, 100 Verbindungen ════');
  const n = []; for (let i = 0; i < 200; i += 1) n.push(nz(`k${i}`, (i % 20) * 230, Math.floor(i / 20) * 150));
  const e = []; for (let i = 0; i < 100; i += 1) e.push(i < 57 ? kante(`v${i}`, `k${i}`, `k${i + 1}`) : kante(`v${i}`, `k${i % 57}`, `k${60 + i}`));
  const { ctx, P } = await seite(board(n, e));
  const messen = async (ms) => { const vor = await ruhigeMaschine(6000); const b = await P.evaluate((ms) => new Promise((res) => { const z = []; const t0 = performance.now(); let l = t0; const f = (t) => { z.push(t - l); l = t; if (t - t0 < ms) requestAnimationFrame(f); else res(z.slice(3).sort((x, y) => x - y)); }; requestAnimationFrame(f); }), ms); return { med: b[b.length >> 1], p95: b[Math.floor(b.length * 0.95)], anteil: Math.min(vor, await cpuAnteil()) }; };
  await tipp(P, 'k5'); await steht(P);
  const z = await P.evaluate(() => { const h = [...document.querySelectorAll('.pn-licht')]; return { linien: h.flatMap((x) => [...x.shadowRoot.querySelectorAll('.linie')]).length, lichter: h.flatMap((x) => [...x.shadowRoot.querySelectorAll('i')]).length }; });
  const m = await messen(1500);
  console.log(`  (${z.linien} Linien, ${z.lichter} Lichter · Bildzeit Median ${m.med.toFixed(1)} ms, 95 % ${m.p95.toFixed(1)} ms · ${lastText(m.anteil)})`);
  pruefe('P1 langer Weg: alle Linien leuchten, höchstens 24 Lichter', z.linien === 95 && z.lichter === 24, z);
  pruefe('P2 mit laufenden Lichtern 60 Bilder je Sekunde (Median ≤ 20 ms)', m.med <= bildGrenze(20, m.anteil), m);
  const pausiert = await P.evaluate(() => { const al = () => [...document.querySelectorAll('.pn-licht')].flatMap((h) => h.shadowRoot.getAnimations()); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); const a = al().every((x) => x.playState === 'paused'); delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return [a, al().some((x) => x.playState === 'running')]; });
  pruefe('P3 im verdeckten Tab stehen sie still und laufen danach weiter', pausiert[0] && pausiert[1], pausiert);
  await ctx.close();
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3));
await browser.close(); app.close();
console.log(`\nM614: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
