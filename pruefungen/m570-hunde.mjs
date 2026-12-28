/**
 * M570 — Mops und Boxer aus der Rückläufer-Liste als einzeln einfügbare Karten.
 *
 *   A  ＋-Palette und Suche: „hund" findet beide, „mops"/„boxer" je einen; beide einzeln anlegen; rahmenlos,
 *      Canvas in Originalgröße, ganze Vielfache, pixelated.
 *   B  Sie zeichnen (Pixel auf dem Canvas) und sind unterscheidbar (Fellfarbe).
 *   C  Jede Aktion beider Hunde läuft bis zum Ende, ohne Fehler, mit Bewegung und den Sprechblasen des Originals;
 *      zehn Minuten Zufall (beschleunigte Uhr) bringen viele verschiedene Aktionen; der Boxer sabbert (Pfütze).
 *   D  Die Augen folgen dem Zeiger über das ganze Board (Lage der Pupillen gemessen).
 *   E  Klick und Tipp auf den Hund lösen eine Reaktion aus; ein Klick daneben nicht.
 *   F  Nach zwei Minuten Ruhe nicken sie ein (Schnarchblase, „Chrr-püh …"), schlafen durch, Bewegung weckt; ohne
 *      „Schlafen erlauben" nie.
 *   G  Ruhe: außerhalb des Bildes und bei verdecktem Tab steht der gemeinsame Takt; gemalt wird nur bei Änderung.
 *   H  „Bewegung reduzieren": keine Aktionen, kein Einnicken; Blinzeln bleibt; ein Klick zeigt nur die Sprechblase.
 *   I  Hell und dunkel: Sprechblase, Effekte und Schatten lesbar (Kontraste gemessen); Bilder für den Eigentümer.
 *   J  Skalieren an den Griffen bleibt scharf (ganze Vielfache, keine Zwischenfarben).
 *   K  Gespeichert werden nur die Optionen (Rasse, Name, Schlafen) — sie überstehen das Neuladen.
 *   L  Export (Drucken) zeigt ein Standbild (PNG), die Präsentation zeigt den Hund.
 *   M  Zehn Hunde: Ziehen einer Karte bleibt flüssig, im Zug rechnet und malt kein Hund; eine Karte über einem Hund
 *      lässt ihn aufhorchen, abgelegt auf ihm hopst der Mops.
 *   N  Ereignisse: Datei ins Fenster ziehen → achtung, ablegen → freuen.
 *   O  Start-Paket: die Hunde sind nicht im Start, Start-JS unter der Grenze aus M502.
 *   P  Gruppe „Gute Laune“ im ＋-Menü: Pixi, Mops, Boxer, Flüssige Schrift; Suchwörter; Einfügen von dort; englisch „Good vibes“.
 */
// Läuft aus dem Repository: `node pruefungen/m570-hunde.mjs`  (PN_BILDER=<ordner> kopiert die Bilder zusätzlich dorthin)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const PORT = 5570 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const bild = (name) => {
  const p = path.join(SD, name);
  if (process.env.PN_BILDER) { try { mkdirSync(process.env.PN_BILDER, { recursive: true }); } catch { /* egal */ } }
  return { p, kopie: () => { if (process.env.PN_BILDER) copyFileSync(p, path.join(process.env.PN_BILDER, name)); } };
};
let anfragen = [];
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  anfragen.push(pfad);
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
const HUND = (id, x, y, rasse, data = {}, k = 3) => ({ id, type: 'hund', position: { x, y }, width: GROESSE[rasse][0] * k, height: GROESSE[rasse][1] * k, autoFit: false, data: { rasse, ...data } });
const NOTIZ = (id, x, y, text = 'Hallo') => ({ id, type: 'note', position: { x, y }, width: 260, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const FORM = (id, x, y) => ({ id, type: 'shape', position: { x, y }, width: 180, height: 90, data: { shape: 'process', text: 'Schritt' } });

async function seite(nodes, { uhr = false, dunkel = false, reduziert = false, touch = false, breite = 1280, hoehe = 860, dpr = 1 } = {}) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: breite, height: hoehe }, deviceScaleFactor: dpr, reducedMotion: reduziert ? 'reduce' : 'no-preference', colorScheme: dunkel ? 'dark' : 'light', hasTouch: touch });
  await ctx.addInitScript(([st, dunkel]) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    localStorage.setItem('pixinotes-board', JSON.stringify(st));
  }, [ZUSTAND(nodes), dunkel]);
  if (uhr) await ctx.clock.install();
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  anfragen = [];
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  if (nodes.some((n) => n.type === 'hund')) await P.waitForSelector('.react-flow__node-hund .hund canvas', { timeout: 30000 });
  else await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  await P.waitForTimeout(500);
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 8000, takt = 120) => {
  const ende = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > ende) return null; await P.waitForTimeout(takt); }
};
/** Zustand eines Hundes: data-Attribute, Text der Blase, Prüfsumme und Zählungen der Pixel */
const hund = (P, id) => P.evaluate((id) => {
  const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund, .slide-hund .hund`);
  const c = h.querySelector('canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let summe = 0, gemalt = 0;
  for (let i = 0; i < d.length; i += 4) { summe = (summe * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) >>> 0; if (d[i + 3]) gemalt += 1; }
  const b = h.querySelector('.hund-blase');
  const r = c.getBoundingClientRect();
  return { aktion: h.dataset.aktion, schlaf: h.dataset.schlaf, blick: h.dataset.blick, ruht: h.hasAttribute('data-ruht'), summe, gemalt,
    blase: b.hasAttribute('data-an') ? b.textContent : '', w: c.width, h: c.height, rect: { x: r.left, y: r.top, w: r.width, h: r.height },
    bw: parseFloat(h.querySelector('.hund-buehne').style.width) };
}, id);
/** Zahl der Pixel einer Farbe (r, g, b) auf dem Canvas */
const farbZahl = (P, id, rgb, zeile = null) => P.evaluate(([id, rgb, zeile]) => {
  const c = document.querySelector(`.react-flow__node[data-id="${id}"] canvas`);
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (zeile !== null && Math.floor(i / 4 / c.width) !== zeile) continue;
    if (d[i + 3] && Math.abs(d[i] - rgb[0]) < 3 && Math.abs(d[i + 1] - rgb[1]) < 3 && Math.abs(d[i + 2] - rgb[2]) < 3) n += 1;
  }
  return n;
}, [id, rgb, zeile]);
/** Mittlere x-Lage der schwarzen Pupillen-Pixel im Augenband (Zeichenfläche) */
const pupilleX = (P, id, y0, y1) => P.evaluate(([id, y0, y1]) => {
  const c = document.querySelector(`.react-flow__node[data-id="${id}"] canvas`);
  const d = c.getContext('2d').getImageData(0, y0, c.width, y1 - y0).data;
  let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] === 0x1a && d[i + 1] === 0x12 && d[i + 2] === 0x11) { s += (i / 4) % c.width; n += 1; }
  return n ? s / n : null;
}, [id, y0, y1]);
const ausloesen = (P, name, id) => P.evaluate(([name, id]) => window.dispatchEvent(new CustomEvent('pixinotes:hund', { detail: { name, id } })), [name, id]);
const MOPS_FELL = [0xe7, 0xc1, 0x89], BOXER_FELL = [0xcf, 0x88, 0x43];

/* ═══════════════════════ A, B: anlegen, zeichnen ═══════════════════════ */
console.log('A  Anlegen über ＋ und Suche');
{
  const { ctx, P } = await seite([NOTIZ('n1', 0, 0)]);
  const palette = async (wort) => {
    if (!(await P.locator('.modul-suche input').count())) { await P.locator('.dock .dock-add-wrap').nth(0).locator('button').first().click(); await P.waitForSelector('.modul-suche input'); }
    await P.fill('.modul-suche input', wort); await P.waitForTimeout(200);
    return { mops: await P.locator('.modul-kachel[data-modul="mops"]').count(), boxer: await P.locator('.modul-kachel[data-modul="boxer"]').count() };
  };
  const h = await palette('hund');
  pruefe('A1 „hund" findet Mops und Boxer', h.mops === 1 && h.boxer === 1, h);
  const m = await palette('mops');
  pruefe('A2 „mops" findet nur den Mops', m.mops === 1 && m.boxer === 0, m);
  await P.locator('.modul-kachel[data-modul="mops"]').click();
  const b = await palette('boxer');
  pruefe('A3 „boxer" findet nur den Boxer', b.mops === 0 && b.boxer === 1, b);
  await P.locator('.modul-kachel[data-modul="boxer"]').click();
  const da = await warteBis(P, () => P.evaluate(() => document.querySelectorAll('.react-flow__node-hund .hund canvas').length === 2), 15000);
  pruefe('A4 beide liegen einzeln auf dem Board (zwei Hund-Karten)', !!da);
  await P.mouse.click(40, 840); await P.waitForTimeout(600);
  const a = await P.evaluate(() => [...document.querySelectorAll('.react-flow__node-hund')].map((n) => {
    const c = n.querySelector('canvas'); const bu = n.querySelector('.hund-buehne');
    return { rasse: n.querySelector('.hund').dataset.rasse, schatten: getComputedStyle(n).boxShadow, grund: getComputedStyle(n.querySelector('.card-body') ?? n).backgroundColor,
      w: c.width, h: c.height, bw: parseFloat(bu.style.width), bh: parseFloat(bu.style.height), pix: getComputedStyle(c).imageRendering, label: c.getAttribute('aria-label'), id: n.dataset.id };
  }));
  const mops = a.find((x) => x.rasse === 'mops'), boxer = a.find((x) => x.rasse === 'boxer');
  pruefe('A5 rahmenlos (kein Schatten, keine Fläche)', a.every((x) => x.schatten === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(x.grund)), a);
  pruefe('A6 Canvas in Originalgröße (Mops 56×74, Boxer 72×106 samt Luft oben)', mops?.w === 56 && mops?.h === 74 && boxer?.w === 72 && boxer?.h === 106, a);
  pruefe('A7 dargestellt in ganzen Vielfachen, pixelated', a.every((x) => x.bw % x.w === 0 && x.bh / x.h === x.bw / x.w && x.bw / x.w >= 2 && x.pix === 'pixelated'), a);
  pruefe('A8 Bildbeschreibung „Mops" / „Boxer"', mops?.label === 'Mops' && boxer?.label === 'Boxer', a);
  const daten = await warteBis(P, () => P.evaluate(() => {
    const n = JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.filter((k) => k.type === 'hund');
    return n.length === 2 ? n.map((k) => k.data.rasse).sort().join(',') : null;
  }), 8000);
  pruefe('A9 im Stand: zwei Karten vom Typ „hund" mit rasse boxer und mops', daten === 'boxer,mops', daten);

  console.log('B  Sie zeichnen und sind unterscheidbar');
  const zm = await hund(P, mops.id), zb = await hund(P, boxer.id);
  pruefe('B1 beide Canvas sind bemalt (viele deckende Pixel)', zm.gemalt > 1000 && zb.gemalt > 1800, { mops: zm.gemalt, boxer: zb.gemalt });
  const fm = [await farbZahl(P, mops.id, MOPS_FELL), await farbZahl(P, mops.id, BOXER_FELL)];
  const fb = [await farbZahl(P, boxer.id, MOPS_FELL), await farbZahl(P, boxer.id, BOXER_FELL)];
  pruefe('B2 Mops hat Mops-Fell, Boxer hat Boxer-Fell (keins des anderen)', fm[0] > 300 && fm[1] === 0 && fb[1] > 600 && fb[0] === 0, { fm, fb });
  await ctx.close();
}

/* ═══════════════════════ C: jede Aktion, Zufall, Sabber ═══════════════════════ */
console.log('C  Jede Aktion läuft (beschleunigte Uhr)');
const GEMEINSAM = ['neigen', 'zunge', 'hecheln', 'wedeln', 'hopsen', 'lecken', 'schnuppern', 'ohren', 'schlafen', 'wuff', 'freuen', 'achtung', 'ratlos'];
const EIGEN = { mops: ['niesen', 'schielen', 'glotzen', 'betteln', 'grunzen', 'pupsen'], boxer: ['boxen', 'wackeln', 'derp', 'seufzen', 'schuetteln', 'gaehnen', 'prusten'] };
const BLASE = { mops: { wuff: 'Wuff!', schlafen: 'Chrr-püh …', niesen: 'Hatschi!', betteln: 'Leckerli?', grunzen: 'Grunz!', pupsen: 'Pup!' },
  boxer: { wuff: 'WUFF!', schlafen: 'Chrrrr …', boxen: 'Box! Box!', seufzen: 'Hmpf …', prusten: 'Pfffft' } };
{
  const { ctx, P } = await seite([HUND('m', -260, -120, 'mops', { schlafen: false }), HUND('b', 120, -200, 'boxer', { schlafen: false })], { uhr: true });
  await P.mouse.move(1260, 845);
  for (const [id, rasse] of [['m', 'mops'], ['b', 'boxer']]) {
    const nicht = [];
    const ohneBlase = [];
    for (const name of [...GEMEINSAM, ...EIGEN[rasse]]) {
      // vorige Aktion ausklingen lassen
      for (let i = 0; i < 300 && (await hund(P, id)).aktion; i++) await ctx.clock.runFor(100);
      await ausloesen(P, name, id);
      const start = await hund(P, id);
      const summen = new Set([start.summe]);
      const blasen = new Set();
      let ende = false;
      for (let i = 0; i < 220; i++) {
        await ctx.clock.runFor(100);
        const z = await hund(P, id);
        summen.add(z.summe); if (z.blase) blasen.add(z.blase);
        if (z.aktion !== name) { ende = true; break; }
      }
      if (start.aktion !== name || !ende || summen.size < 2) nicht.push({ name, start: start.aktion, ende, bilder: summen.size });
      if (BLASE[rasse][name] && !blasen.has(BLASE[rasse][name])) ohneBlase.push({ name, blasen: [...blasen] });
    }
    pruefe(`C1 ${rasse}: alle ${GEMEINSAM.length + EIGEN[rasse].length} Aktionen starten, bewegen sich und enden`, nicht.length === 0, nicht);
    pruefe(`C2 ${rasse}: Sprechblasen wie im Original`, ohneBlase.length === 0, ohneBlase);
    const fremd = await (async () => { await ausloesen(P, rasse === 'mops' ? 'boxen' : 'pupsen', id); return (await hund(P, id)).aktion; })();
    pruefe(`C3 ${rasse}: Aktion des anderen Hundes wird übergangen`, fremd !== (rasse === 'mops' ? 'boxen' : 'pupsen'), fremd);
  }
  // Zehn Minuten Zufall: Wechsel von data-aktion mitschreiben; nebenbei Pfütze des Boxers suchen
  await P.evaluate(() => {
    window.__akt = { m: [], b: [] };
    for (const id of ['m', 'b']) {
      const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`);
      new MutationObserver(() => { if (h.dataset.aktion) window.__akt[id].push(h.dataset.aktion); }).observe(h, { attributes: true, attributeFilter: ['data-aktion'] });
    }
  });
  const sabber = await P.evaluate(() => { const st = getComputedStyle(document.querySelector('.hund')); return [st.getPropertyValue('--hund-sabber').trim(), st.getPropertyValue('--hund-effekt').trim()]; });
  const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  let pfuetze = 0, faden = 0;
  for (let t = 0; t < 600_000; t += 1000) {
    await ctx.clock.runFor(1000);
    if (t % 5000 === 0) {
      // Pfütze: Zeile unter dem Boden (g + 1 + OBEN = 104); Faden: Sabberfarbe irgendwo
      pfuetze += (await farbZahl(P, 'b', hexRgb(sabber[0]), 104)) + (await farbZahl(P, 'b', hexRgb(sabber[1]), 104));
      faden += await farbZahl(P, 'b', hexRgb(sabber[0]));
    }
  }
  const akt = await P.evaluate(() => window.__akt);
  const vm = new Set(akt.m), vb = new Set(akt.b);
  console.log(`  (10 Minuten: Mops ${akt.m.length} Aktionen, ${vm.size} verschiedene; Boxer ${akt.b.length}, ${vb.size} verschiedene)`);
  pruefe('C4 Zufall: Mops zeigt mindestens 12 verschiedene Aktionen, darunter eigene', vm.size >= 12 && EIGEN.mops.filter((a) => vm.has(a)).length >= 4, [...vm]);
  pruefe('C5 Zufall: Boxer zeigt mindestens 12 verschiedene Aktionen, darunter eigene', vb.size >= 12 && EIGEN.boxer.filter((a) => vb.has(a)).length >= 4, [...vb]);
  pruefe('C6 Zufall: nur aus dem Repertoire (keine Reaktion von selbst), ohne „Schlafen erlauben" kein Nickerchen', ![...vm, ...vb].some((a) => ['freuen', 'achtung', 'ratlos', 'schlafen'].includes(a)), [...vm, ...vb]);
  pruefe('C7 Pausen dazwischen (nicht pausenlos)', akt.m.length >= 60 && akt.m.length <= 400, akt.m.length);
  pruefe('C8 der Boxer sabbert: Faden an der Lefze und Pfütze am Boden', faden > 0 && pfuetze > 0, { faden, pfuetze });
  await ctx.close();
}

/* ═══════════════════════ D, E: Blick, Klick ═══════════════════════ */
console.log('D  Die Augen folgen dem Zeiger');
{
  const { ctx, P } = await seite([HUND('b', 200, -160, 'boxer', { schlafen: false })]);
  const z0 = await hund(P, 'b');
  const mx = z0.rect.x + z0.rect.w / 2, my = z0.rect.y + z0.rect.h * 0.45;
  const blickZu = async (x, y, soll) => {
    let k = 0;
    return warteBis(P, async () => { k += 1; await P.mouse.move(x + (k % 2), y); const z = await hund(P, 'b'); return z.blick === soll ? z : null; }, 6000, 150);
  };
  const ziele = [['links', mx - 500, my, '-1,0'], ['rechts', mx + 500, my, '1,0'], ['oben', mx, Math.max(4, my - 300), '0,-1'], ['unten', mx, Math.min(855, my + 330), '0,1']];
  for (const [name, x, y, soll] of ziele) pruefe(`D1 ${name}: Blick ${soll}`, !!(await blickZu(x, y, soll)), await hund(P, 'b'));
  // Pupillen messen (Augenband des Boxers: Zeilen 42…46 der Zeichenfläche), nur in Ruhe (keine Aktion)
  const pupille = async (x) => {
    const werte = [];
    for (let i = 0; i < 40 && werte.length < 4; i++) {
      await P.mouse.move(x + (i % 2), my); await P.waitForTimeout(110);
      const z = await hund(P, 'b');
      if (!z.aktion && z.blick) { const v = await pupilleX(P, 'b', 42, 47); if (v !== null) werte.push(v); }
    }
    werte.sort((a, b) => a - b);
    return werte.length ? werte[Math.floor(werte.length / 2)] : null;
  };
  const links = await pupille(mx - 500), rechts = await pupille(mx + 500);
  pruefe('D2 die Pupillen wandern (gemessen): links liegen sie weiter links als rechts', links !== null && rechts !== null && rechts - links >= 1, { links, rechts });

  console.log('E  Klick auf den Hund');
  await ctx.close();
}
{
  const { ctx, P } = await seite([HUND('m', -200, -120, 'mops', { schlafen: false })], { uhr: true });
  await P.mouse.move(1260, 845);
  const z = await hund(P, 'm');
  for (let i = 0; i < 300 && (await hund(P, 'm')).aktion; i++) await ctx.clock.runFor(100);
  await P.mouse.click(z.rect.x + 2, z.rect.y + 2); await ctx.clock.runFor(20);
  pruefe('E1 Klick neben die Pixel (durchsichtige Ecke): keine Reaktion', (await hund(P, 'm')).aktion === '', await hund(P, 'm'));
  const reaktionen = new Set();
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 300 && (await hund(P, 'm')).aktion; j++) await ctx.clock.runFor(100);
    await P.mouse.click(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * 0.78); await ctx.clock.runFor(20);
    reaktionen.add((await hund(P, 'm')).aktion);
    await P.mouse.move(1260, 845);
  }
  pruefe('E2 Klick auf den Hund: freuen, wuff, hopsen oder wedeln (wie im Original)', [...reaktionen].every((a) => ['freuen', 'wuff', 'hopsen', 'wedeln'].includes(a)) && reaktionen.size >= 2, [...reaktionen]);
  await ctx.close();
}
{
  const { ctx, P } = await seite([HUND('b', 200, -160, 'boxer', { schlafen: false })], { touch: true });
  const z = await hund(P, 'b');
  let ergebnis = null;
  for (let i = 0; i < 4 && !ergebnis; i++) {
    await warteBis(P, async () => !(await hund(P, 'b')).aktion, 6000);
    await P.touchscreen.tap(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * 0.7);
    ergebnis = await warteBis(P, async () => { const a = (await hund(P, 'b')).aktion; return ['freuen', 'wuff', 'hopsen', 'wedeln'].includes(a) ? a : null; }, 1500, 60);
  }
  pruefe('E3 Tipp mit dem Finger: Reaktion', !!ergebnis, await hund(P, 'b'));
  await ctx.close();
}

/* ═══════════════════════ F: einnicken, aufwachen ═══════════════════════ */
console.log('F  Einnicken nach zwei Minuten, aufwachen bei Bewegung');
{
  const { ctx, P } = await seite([HUND('m', -300, -120, 'mops'), HUND('b', 60, -200, 'boxer'), HUND('w', 420, -120, 'mops', { schlafen: false })], { uhr: true });
  await P.mouse.move(1260, 845);
  await ctx.clock.runFor(100_000);
  const frueh = [await hund(P, 'm'), await hund(P, 'b')];
  pruefe('F1 nach 100 s noch nicht eingenickt', frueh.every((z) => z.schlaf !== 'tief'), frueh.map((z) => z.schlaf));
  let blasen = new Set();
  for (let t = 0; t < 60_000; t += 200) { await ctx.clock.runFor(200); const z = await hund(P, 'm'); if (z.blase) blasen.add(z.blase); }
  const [m, b, w] = [await hund(P, 'm'), await hund(P, 'b'), await hund(P, 'w')];
  pruefe('F2 nach zwei Minuten Ruhe: Mops und Boxer schlafen tief', m.schlaf === 'tief' && m.aktion === 'schlafen' && b.schlaf === 'tief' && b.aktion === 'schlafen', { m: m.schlaf, b: b.schlaf });
  pruefe('F3 Schnarchen: Sprechblase „Chrr-püh …"', blasen.has('Chrr-püh …'), [...blasen]);
  pruefe('F4 ohne „Schlafen erlauben" bleibt der dritte wach', w.schlaf !== 'tief', w.schlaf);
  await ctx.clock.runFor(60_000);
  pruefe('F5 er schläft durch (nach einer weiteren Minute)', (await hund(P, 'm')).schlaf === 'tief' && (await hund(P, 'b')).schlaf === 'tief');
  await P.mouse.move(600, 500, { steps: 4 }); await ctx.clock.runFor(250);
  const wach = [await hund(P, 'm'), await hund(P, 'b')];
  pruefe('F6 eine Bewegung weckt beide', wach.every((z) => z.schlaf === '' && z.aktion !== 'schlafen'), wach.map((z) => [z.schlaf, z.aktion]));
  await ctx.close();
}

/* ═══════════════════════ G: Ruhe ═══════════════════════ */
console.log('G  Außerhalb des Bildes und im verdeckten Tab ruht der Takt');
{
  const { ctx, P } = await seite([HUND('m', 0, -60, 'mops', { schlafen: false })]);
  const takt = () => P.evaluate(() => ({ ...window.__pnHundTakt, malen: window.__pnHundMalen ?? 0 }));
  const t0 = await takt(); await P.waitForTimeout(1500); const t1 = await takt();
  pruefe('G1 im Bild: der Takt läuft (etwa 10 Bilder je Sekunde)', t1.schritte - t0.schritte >= 8 && t1.schritte - t0.schritte <= 20, { t0, t1 });
  pruefe('G2 gemalt wird nur bei Änderung (weniger Malen als Schritte)', t1.malen - t0.malen < t1.schritte - t0.schritte, { t0, t1 });
  await P.mouse.move(640, 760);
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, 900); await P.waitForTimeout(60); }
  const weg = await warteBis(P, async () => (await P.evaluate(() => document.querySelector('.hund')?.hasAttribute('data-ruht'))), 6000);
  pruefe('G3 außerhalb des Bildes: data-ruht', !!weg);
  await P.waitForTimeout(300);
  const t2 = await takt(); await P.waitForTimeout(1500); const t3 = await takt();
  pruefe('G4 außerhalb: kein Bild, kein Schritt, kein Malen', t3.bilder - t2.bilder <= 1 && t3.schritte === t2.schritte && t3.malen === t2.malen, { t2, t3 });
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -900); await P.waitForTimeout(60); }
  const zurueck = await warteBis(P, async () => !(await P.evaluate(() => document.querySelector('.hund')?.hasAttribute('data-ruht'))), 6000);
  const t4 = await takt(); await P.waitForTimeout(1000); const t5 = await takt();
  pruefe('G5 wieder im Bild: er lebt weiter', !!zurueck && t5.schritte > t4.schritte, { t4, t5 });
  await P.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await P.waitForTimeout(300);
  const t6 = await takt(); await P.waitForTimeout(1500); const t7 = await takt();
  pruefe('G6 verdeckter Tab: kein Bild, kein Schritt', t7.bilder === t6.bilder && t7.schritte === t6.schritte, { t6, t7 });
  await ctx.close();
}

/* ═══════════════════════ H: Bewegung reduzieren ═══════════════════════ */
console.log('H  Bewegung reduzieren');
{
  const { ctx, P } = await seite([HUND('m', -200, -120, 'mops'), HUND('b', 160, -200, 'boxer')], { uhr: true, reduziert: true });
  await P.mouse.move(1260, 845);
  await P.evaluate(() => {
    window.__akt = [];
    for (const h of document.querySelectorAll('.hund')) new MutationObserver(() => { if (h.dataset.aktion) window.__akt.push(h.dataset.aktion); }).observe(h, { attributes: true, attributeFilter: ['data-aktion'] });
  });
  const summen = new Set();
  for (let t = 0; t < 20_000; t += 200) { await ctx.clock.runFor(200); summen.add((await hund(P, 'm')).summe); }
  await ctx.clock.runFor(200_000);
  const z = await hund(P, 'm');
  pruefe('H1 keine Aktionen, kein Einnicken (220 s)', (await P.evaluate(() => window.__akt.length)) === 0 && z.schlaf === '' && (await hund(P, 'b')).schlaf === '', await P.evaluate(() => window.__akt));
  pruefe('H2 Blinzeln bleibt (das Bild wechselt)', summen.size >= 2 && summen.size <= 12, summen.size);
  await P.mouse.click(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * 0.78); await ctx.clock.runFor(30);
  const k = await hund(P, 'm');
  pruefe('H3 Klick: nur die Sprechblase „Wuff!", kein Sprung', k.blase === 'Wuff!' && k.aktion === '', k);
  await ctx.close();
}

/* ═══════════════════════ I: hell und dunkel ═══════════════════════ */
console.log('I  Hell und dunkel');
const kontrast = (a, b) => {
  const l = ([r, g, bl]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl); };
  const [x, y] = [l(a), l(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
for (const dunkel of [false, true]) {
  const { ctx, P } = await seite([HUND('m', -220, -40, 'mops', { schlafen: false }), HUND('b', 80, -150, 'boxer', { schlafen: false, name: 'Bruno' }),
    NOTIZ('n2', -560, 0, 'Zwei Hunde wohnen hier.')], { dunkel, dpr: 2 });
  await P.mouse.move(620, 120);
  await warteBis(P, async () => !(await hund(P, 'b')).aktion, 8000);
  await ausloesen(P, 'boxen', 'b'); await ausloesen(P, 'freuen', 'm');
  await P.waitForTimeout(450);
  // Pixelschrift geladen, bevor das Bild entsteht (font-display: swap zeigte sonst kurz die Sans)
  const schrift = await P.evaluate(async () => { await document.fonts.ready; const s = document.querySelector('.hund-blase'); return { ff: getComputedStyle(s).fontFamily, da: document.fonts.check('12px "PN Jersey"') }; });
  if (!dunkel) pruefe('I0 die Sprechblase spricht in Pixelschrift (Jersey, auch ohne Design „pix·el“)', /Jersey/.test(schrift.ff) && schrift.da, schrift);
  const z = await hund(P, 'b');
  const b = bild(`m570-board-${dunkel ? 'dunkel' : 'hell'}.png`);
  await P.screenshot({ path: b.p }); b.kopie();
  pruefe(`I${dunkel ? 4 : 1} ${dunkel ? 'dunkel' : 'hell'}: Boxer mitten in „boxen" mit Sprechblase`, z.aktion === 'boxen' && z.blase === 'Box! Box!', z);
  const treffer = await kontrastScan(P, '.react-flow__node[data-id="b"] .hund-blase');
  pruefe(`I${dunkel ? 5 : 2} ${dunkel ? 'dunkel' : 'hell'}: Schrift der Sprechblase ≥ 4,5:1`, treffer.length === 0, treffer);
  const farben = await P.evaluate(() => {
    const st = getComputedStyle(document.querySelector('.hund'));
    const rgb = (css) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = css; c.fillRect(0, 0, 1, 1); return Array.from(c.getImageData(0, 0, 1, 1).data).slice(0, 3); };
    const bg = getComputedStyle(document.querySelector('.react-flow')).backgroundColor;
    return { grund: rgb(bg === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : bg), herz: rgb(st.getPropertyValue('--hund-herz')), effekt: rgb(st.getPropertyValue('--hund-effekt')),
      sabber: rgb(st.getPropertyValue('--hund-sabber')), rand: rgb(st.getPropertyValue('--hund-blase-rand')) };
  });
  const k = { herz: kontrast(farben.herz, farben.grund), effekt: kontrast(farben.effekt, farben.grund), sabber: kontrast(farben.sabber, farben.grund), rand: kontrast(farben.rand, farben.grund) };
  pruefe(`I${dunkel ? 6 : 3} ${dunkel ? 'dunkel' : 'hell'}: Herz, Z/Fragezeichen, Sabber und Blasenrand ≥ 3:1 zum Board-Grund`, Object.values(k).every((v) => v >= 3), { k, farben });
  await ctx.close();
}

/* ═══════════════════════ J: skalieren ═══════════════════════ */
console.log('J  Skalieren bleibt scharf');
{
  const { ctx, P } = await seite([HUND('m', 0, -60, 'mops', { schlafen: false }, 2)]);
  const z0 = await hund(P, 'm');
  await P.mouse.click(z0.rect.x + z0.rect.w / 2, z0.rect.y + z0.rect.h * 0.8); await P.waitForTimeout(500);
  const ecke = await P.evaluate(() => { const r = document.querySelector('.react-flow__node[data-id="m"] .react-flow__resize-control.handle.bottom.right')?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; });
  pruefe('J1 Griff zum Skalieren vorhanden', !!ecke);
  if (ecke) {
    await P.mouse.move(ecke[0], ecke[1]); await P.mouse.down();
    await P.mouse.move(ecke[0] + 90, ecke[1] + 90, { steps: 8 }); await P.mouse.up(); await P.waitForTimeout(500);
  }
  await P.mouse.click(40, 840); await P.waitForTimeout(400);
  const z1 = await hund(P, 'm');
  const k1 = z1.bw / 56;
  pruefe('J2 größer geworden, weiter ein ganzes Vielfaches; das Canvas bleibt 56×74', z1.bw > z0.bw && Number.isInteger(k1) && z1.w === 56 && z1.h === 74, { vorher: z0.bw, nachher: z1.bw });
  // Bildschirmfoto des Canvas: in ganzen Vielfachen und pixelated gibt es keine Zwischenfarben (Kanten verwischen nicht)
  await ausloesen(P, 'wedeln', 'm'); await P.waitForTimeout(80);
  const png = await P.locator('.react-flow__node[data-id="m"] canvas').screenshot();
  const farbenAufFoto = await P.evaluate(async (b64) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; const s = new Set();
    for (let i = 0; i < d.length; i += 4) s.add(`${d[i]},${d[i + 1]},${d[i + 2]}`);
    return s.size;
  }, png.toString('base64'));
  pruefe('J3 scharf: höchstens die Palette plus Grund und Schatten (keine Zwischenfarben)', farbenAufFoto <= 24, farbenAufFoto);
  await ctx.close();
}

/* ═══════════════════════ K: nur Optionen ═══════════════════════ */
console.log('K  Gespeichert werden nur die Optionen');
{
  const { ctx, P } = await seite([HUND('b', 100, -160, 'boxer'), { ...HUND('x', -300, -120, 'mops'), data: { rasse: 'pudel' } }]);
  const z = await hund(P, 'b');
  await P.mouse.click(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * 0.8); await P.waitForTimeout(500);
  await P.locator('.react-flow__node[data-id="b"] .hund-titel').dblclick();
  await P.keyboard.insertText('Bruno'); await P.keyboard.press('Enter'); await P.waitForTimeout(200);
  await P.locator('.react-flow__node[data-id="b"] .hund-schlaf').click();
  // ein paar Aktionen und Blicke: nichts davon darf im Stand landen
  await ausloesen(P, 'boxen', 'b'); await P.mouse.move(40, 40, { steps: 5 }); await P.waitForTimeout(800);
  const gespeichert = await warteBis(P, () => P.evaluate(() => {
    const n = JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.find((k) => k.id === 'b');
    return n.data.name === 'Bruno' && n.data.schlafen === false ? n.data : null;
  }), 8000);
  pruefe('K1 im Stand nur rasse, name, schlafen', !!gespeichert && Object.keys(gespeichert).sort().join(',') === 'name,rasse,schlafen', gespeichert);
  pruefe('K2 unbekannte Rasse zeichnet einen Mops', (await P.evaluate(() => document.querySelector('.react-flow__node[data-id="x"] .hund').dataset.rasse)) === 'mops');
  await P.waitForTimeout(800);
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node[data-id="b"] .hund canvas', { timeout: 20000 });
  await P.waitForTimeout(500);
  const nach = await P.evaluate(() => {
    const n = document.querySelector('.react-flow__node[data-id="b"]');
    return { label: n.querySelector('canvas').getAttribute('aria-label'), name: n.querySelector('.hund-titel')?.textContent, schlaf: n.querySelector('.hund-schlaf')?.getAttribute('aria-pressed') };
  });
  pruefe('K3 nach dem Neuladen: Name und „bleibt wach"', nach.label === 'Boxer „Bruno“' && nach.name === 'Bruno' && nach.schlaf === 'false', nach);
  await P.mouse.click(40, 840); await P.mouse.move(60, 845); await P.waitForTimeout(700);
  pruefe('K4 in Ruhe ist die Einstellung ausgeblendet (M421)', await P.evaluate(() => getComputedStyle(document.querySelector('.react-flow__node[data-id="b"] .hund-tools')).opacity) === '0');
  await ctx.close();
}

/* ═══════════════════════ L: Export und Präsentation ═══════════════════════ */
console.log('L  Export und Präsentation');
{
  const { ctx, P } = await seite([HUND('m', 0, -60, 'mops', { name: 'Mo' })]);
  const z = await hund(P, 'm');
  await P.mouse.click(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * 0.8); await P.waitForTimeout(400);
  await werkzeugeHolen(P);
  const leiste = await P.waitForSelector('.sel-toolbar [aria-label="Teilen"]', { timeout: 10000 }).then(() => true, () => false);
  pruefe('L1 Teilen an der Auswahl', leiste);
  if (leiste) {
    await P.locator('.sel-toolbar [aria-label="Teilen"]').click(); await P.waitForTimeout(400);
    const [druck] = await Promise.all([P.waitForEvent('popup', { timeout: 20000 }), P.locator('.share-cards-modal button', { hasText: 'Drucken' }).click()]);
    await druck.waitForTimeout(500);
    const img = await druck.evaluate(() => { const i = document.querySelector('img'); return i ? { src: i.src.slice(0, 22), alt: i.alt, w: i.width, text: document.body.textContent } : null; });
    pruefe('L2 Export (Drucken): Standbild als PNG mit Bildbeschreibung und Name', !!img && img.src === 'data:image/png;base64,' && img.alt === 'Mops „Mo“' && img.text.includes('Mo'), img);
    await druck.close();
    await P.keyboard.press('Escape'); await P.waitForTimeout(200);
  }
  await P.keyboard.press('Escape'); await P.mouse.click(1240, 700); await P.waitForTimeout(150);
  await P.keyboard.press('Alt+p');
  const folie = await P.waitForSelector('.slide-hund canvas', { timeout: 15000 }).then(() => true, () => false);
  await P.waitForTimeout(600);
  const f = folie ? await P.evaluate(() => {
    const c = document.querySelector('.slide-hund canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1;
    return { n, w: c.getBoundingClientRect().width, name: document.querySelector('.slide-hund-name')?.textContent };
  }) : null;
  pruefe('L3 Präsentation: der Hund steht groß auf der Folie (gezeichnet, mit Namen)', !!f && f.n > 1200 && f.w >= 168 && f.name === 'Mo', f);
  await ctx.close();
}

/* ═══════════════════════ M: zehn Hunde, Ziehen ═══════════════════════ */
console.log('M  Zehn Hunde beim Ziehen');
{
  const ZEHN = [];
  for (let i = 0; i < 5; i++) {
    ZEHN.push(HUND(`o${i}`, -600 + i * 250, -420, i % 2 ? 'boxer' : 'mops', { schlafen: false }, 1));
    ZEHN.push(HUND(`u${i}`, -600 + i * 250, 180, i % 2 ? 'mops' : 'boxer', { schlafen: false }, 1));
  }
  const zug = async (nodes, uebers = null) => {
    const { ctx, P } = await seite(nodes);
    await P.waitForTimeout(600);
    const r = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="f1"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await P.evaluate(() => {
      window.__dom = 0;
      new MutationObserver((rs) => { for (const m of rs) if (m.type === 'childList' && m.target.closest?.('.hund')) window.__dom += 1; }).observe(document.body, { childList: true, subtree: true });
    });
    await P.mouse.move(r.x, r.y); await P.mouse.down();
    await P.mouse.move(r.x + 4, r.y + 4, { steps: 2 }); await P.waitForTimeout(200);
    const vor = await P.evaluate(() => ({ ...(window.__pnHundTakt ?? { schritte: 0 }), malen: window.__pnHundMalen ?? 0 }));
    const takt = P.evaluate(() => new Promise((res) => { const z = []; let l = performance.now(); let k = 0; const f = (t) => { z.push(t - l); l = t; if (++k < 80) requestAnimationFrame(f); else res(z); }; requestAnimationFrame(f); }));
    for (let i = 1; i <= 45; i++) { await P.mouse.move(r.x - 260 + i * 12, r.y + Math.sin(i / 5) * 40); await P.waitForTimeout(16); }
    const z = (await takt).slice(3).sort((a, b) => a - b);
    const nach = await P.evaluate(() => ({ ...(window.__pnHundTakt ?? { schritte: 0 }), malen: window.__pnHundMalen ?? 0 }));
    let ueber = null;
    if (uebers) {
      // Karte über einen Hund ziehen und dort ablegen
      const h = await hund(P, uebers);
      await P.mouse.move(h.rect.x + h.rect.w / 2, h.rect.y + h.rect.h * 0.6, { steps: 12 }); await P.waitForTimeout(400);
      const mitten = await hund(P, uebers);
      const andere = await hund(P, uebers === 'u1' ? 'u3' : 'u1');
      await P.mouse.up(); await P.waitForTimeout(150);
      ueber = { mitten: mitten.aktion, andere: andere.aktion, nachAblegen: (await hund(P, uebers)).aktion };
    } else await P.mouse.up();
    const dom = await P.evaluate(() => window.__dom);
    await ctx.close();
    return { median: z[Math.floor(z.length / 2)], p90: z[Math.floor(z.length * 0.9)], dom, schritte: nach.schritte - vor.schritte, malen: nach.malen - vor.malen, ueber };
  };
  const ohne = await zug([FORM('f1', -90, -45)]);
  const mit = await zug([FORM('f1', -90, -45), ...ZEHN], 'u1');
  console.log(`  (Bildzeit Median ohne Hunde ${ohne.median.toFixed(1)} ms, mit zehn ${mit.median.toFixed(1)} ms · 90 %: ${ohne.p90.toFixed(1)} / ${mit.p90.toFixed(1)} ms)`);
  pruefe('M1 Bildzeit beim Ziehen bleibt im Rahmen (Median höchstens +6 ms)', mit.median <= Math.max(ohne.median + 6, 22), { ohne, mit });
  pruefe('M2 im Zug rechnet und malt kein Hund (Takt steht)', mit.schritte === 0 && mit.malen === 0, mit);
  pruefe('M3 nichts wird in den Hunden ein- oder ausgehängt (M491)', mit.dom === 0, mit.dom);
  pruefe('M4 Karte über dem Mops: er horcht auf (achtung), die anderen nicht', mit.ueber?.mitten === 'achtung' && mit.ueber?.andere !== 'achtung', mit.ueber);
  pruefe('M5 abgelegt auf dem Mops: er hopst', mit.ueber?.nachAblegen === 'hopsen', mit.ueber);
}

/* ═══════════════════════ N: Dateien ═══════════════════════ */
console.log('N  Datei ins Fenster ziehen und ablegen');
{
  const { ctx, P } = await seite([HUND('m', -200, -120, 'mops', { schlafen: false }), HUND('b', 160, -200, 'boxer', { schlafen: false })]);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion && !(await hund(P, 'b')).aktion, 10000, 80);
  await P.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['Hallo'], 'notiz.txt', { type: 'text/plain' }));
    window.__dt = dt;
    document.querySelector('.react-flow__pane').dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await P.waitForTimeout(400);
  const rein = [await hund(P, 'm'), await hund(P, 'b')].map((z) => z.aktion);
  pruefe('N1 Datei ins Fenster gezogen: beide horchen auf (achtung)', rein.every((a) => a === 'achtung'), rein);
  await warteBis(P, async () => (await hund(P, 'm')).aktion !== 'achtung' && (await hund(P, 'b')).aktion !== 'achtung', 5000, 80);
  await P.evaluate(() => {
    document.querySelector('.react-flow__pane').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: 640, clientY: 430 }));
  });
  await P.waitForTimeout(400);
  const ab = [await hund(P, 'm'), await hund(P, 'b')].map((z) => z.aktion);
  pruefe('N2 abgelegt: beide freuen sich', ab.every((a) => a === 'freuen'), ab);
  await ctx.close();
}

/* ═══════════════════════ P: Gruppe „Gute Laune“ im ＋-Menü ═══════════════════════ */
console.log('P  Gruppe „Gute Laune“');
{
  const { ctx, P } = await seite([NOTIZ('n1', -400, -200)]);
  const oeffnen = async () => {
    if (!(await P.locator('.modul-suche input').count())) { await P.locator('.dock .dock-add-wrap').nth(0).locator('button').first().click(); await P.waitForSelector('.modul-suche input'); }
  };
  const gruppen = () => P.evaluate(() => Object.fromEntries([...document.querySelectorAll('.modul-palette .modul-gruppe')]
    .map((g) => [g.querySelector('.dock-menu-label')?.textContent ?? '', [...g.querySelectorAll('.modul-kachel')].map((k) => k.dataset.modul)])));
  await oeffnen();
  const g = await gruppen();
  const namen = Object.keys(g);
  pruefe('P1 „Gute Laune“ ist die letzte Modul-Gruppe (vor den Vorlagen)', namen.filter((n) => n !== 'Vorlagen').at(-1) === 'Gute Laune', namen);
  pruefe('P2 darin Pixi, Mops, Boxer, Flüssige Schrift', JSON.stringify(g['Gute Laune']) === JSON.stringify(['pixi', 'mops', 'boxer', 'fluessig']), g['Gute Laune']);
  pruefe('P3 „Ordnen“ behält Rahmen, Kontakt, Portal', JSON.stringify(g.Ordnen) === JSON.stringify(['rahmen', 'kontakt', 'portal']), g.Ordnen);
  for (const wort of ['gute laune', 'spaß', 'spass', 'fun', 'deko']) {
    await P.fill('.modul-suche input', wort); await P.waitForTimeout(150);
    const t = await gruppen();
    pruefe(`P4 Suche „${wort}“ findet genau die vier`, Object.keys(t).filter((n) => n !== 'Vorlagen').join() === 'Gute Laune' && t['Gute Laune'].length === 4, t);
  }
  await P.fill('.modul-suche input', ''); await P.waitForTimeout(150);
  // alle vier aus der Gruppe einfügen
  for (const id of ['pixi', 'mops', 'boxer', 'fluessig']) {
    await oeffnen();
    await P.locator(`.modul-palette .modul-gruppe:has(.dock-menu-label:text-is("Gute Laune")) .modul-kachel[data-modul="${id}"]`).click();
    await P.waitForTimeout(300);
  }
  const typen = await warteBis(P, async () => {
    const st = await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.map((n) => n.type + (n.data?.rasse ? ':' + n.data.rasse : '')).sort());
    return st.length >= 5 ? st : null;
  }, 8000);
  pruefe('P5 aus „Gute Laune“ eingefügt: Pixi, Mops, Boxer, Flüssige Schrift', JSON.stringify(typen) === JSON.stringify(['fluessig', 'hund:boxer', 'hund:mops', 'note', 'pixi']), typen);
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('P6 englisch: „Good vibes“', en['Gute Laune'] === 'Good vibes');
  await ctx.close();
}

/* ═══════════════════════ O: Start-Paket ═══════════════════════ */
console.log('O  Start-Paket');
{
  const { ctx, P } = await seite([NOTIZ('n1', 0, 0, 'Hallo Welt'), NOTIZ('n2', 420, 0, 'Zweite Karte')]);
  await P.waitForTimeout(400);
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(path.join(DIST, 'assets', f)).size, 0);
  console.log(`  (Start-JS ${summe} B in ${js.length} Dateien)`);
  pruefe('O1 die Hunde sind nicht im Start (HundCard nachgeladen)', !js.some((f) => f.startsWith('HundCard-')), js.join(', '));
  pruefe('O2 Start-JS unter der Grenze aus M502 (2 065 000 B)', summe < 2_065_000 && summe > 1_000_000, summe);
  await ctx.close();
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
