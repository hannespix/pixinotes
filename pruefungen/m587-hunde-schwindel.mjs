/**
 * M587 — Mops und Boxer werden schwindelig und kotzen einen Regenbogen.
 *
 *   A  Kreist der Zeiger um den Hund (wie bei Pixi), wird ihm schwindelig: Aktion „schwindelig", Sprechblase,
 *      Sterne um den Kopf (Effektfarbe), die Pupillen kreisen gegenläufig.
 *   B  Kreist er weiter, kotzt er einen Regenbogen: Aktion „kotzen", grünliches Gesicht, alle sechs Regenbogenfarben
 *      auf dem Canvas, Pfütze am Boden; der Boxer daneben sieht zu und reagiert; danach „Puh."/„Besser.".
 *   C  Die Pfütze bleibt nach dem Kotzen liegen und trocknet von selbst; Strahl und Pfütze tragen eine dunkle Kontur.
 *   D  Abklingzeit: Kreisen gleich danach macht nur schwindelig („Nicht schon wieder …"), kein zweites Kotzen;
 *      ist sie um, geht es wieder.
 *   E  Auch der Boxer allein: schwindelig, dann Regenbogen.
 *   F  „Bewegung reduzieren": nur die Sprechblase („Mir ist schwindelig …", dann „Mir ist übel …"), keine Aktion,
 *      kein Regenbogen.
 *   G  Leerlauf: Zeigerbewegung ohne Kreisen löst nichts aus; außerhalb des Bildes steht der Takt, auch mitten im
 *      Kotzen; im Zug rechnet kein Hund.
 *   H  Bilder und Video hell und dunkel (PN_IDEEN=<ordner>).
 */
// Läuft aus dem Repository: `node pruefungen/m587-hunde-schwindel.mjs`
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
const PORT = 5587 + Number(process.env.PN_PORT_VERSATZ || 0);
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
const HUND = (id, x, y, rasse, data = {}, k = 3) => ({ id, type: 'hund', position: { x, y }, width: GROESSE[rasse][0] * k, height: GROESSE[rasse][1] * k, autoFit: false, data: { rasse, schlafen: false, ...data } });
const FORM = (id, x, y) => ({ id, type: 'shape', position: { x, y }, width: 180, height: 90, data: { shape: 'process', text: 'Schritt' } });

async function seite(nodes, { dunkel = false, reduziert = false, video = null, sperreMs = 0, breite = 1280, hoehe = 860 } = {}) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, reducedMotion: reduziert ? 'reduce' : 'no-preference', colorScheme: dunkel ? 'dark' : 'light',
    ...(video ? { recordVideo: { dir: video, size: { width: breite, height: hoehe } } } : {}) });
  await ctx.addInitScript(([st, dunkel, sperreMs]) => {
    if (sperreMs) window.__pnHundKotzSperreMs = sperreMs;
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false, ...(dunkel ? { theme: 'dark' } : {}) }));
    localStorage.setItem('pixinotes-board', JSON.stringify(st));
  }, [ZUSTAND(nodes), dunkel, sperreMs]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node-hund .hund canvas', { timeout: 30000 });
  await P.waitForFunction(() => (window.__pnHundTakt?.schritte ?? 0) > 3, null, { timeout: 15000 });
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 8000, takt = 100) => {
  const ende = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > ende) return null; await P.waitForTimeout(takt); }
};
const hund = (P, id) => P.evaluate((id) => {
  const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`);
  const c = h.querySelector('canvas');
  const b = h.querySelector('.hund-blase');
  const r = c.getBoundingClientRect();
  return { aktion: h.dataset.aktion, ruht: h.hasAttribute('data-ruht'), blase: b.hasAttribute('data-an') ? b.textContent : '', w: c.width, h: c.height,
    rect: { x: r.left, y: r.top, w: r.width, h: r.height } };
}, id);
const zaehler = (P) => P.evaluate(() => ({ ...(window.__pnHundSchwindel ?? { schwindelig: 0, kotzen: 0, zuschauer: 0 }) }));
const RB = { rot: [0xee, 0x42, 0x66], orange: [0xff, 0x9a, 0x3c], gelb: [0xff, 0xe1, 0x4d], gruen: [0x9b, 0xd8, 0x4f], blau: [0x8f, 0xd0, 0xf7], lila: [0xa5, 0x6b, 0xf0] };
const KONTUR = [0x2a, 0x1c, 0x1a];
/** Pixel je Farbe (Liste von rgb), wahlweise nur ab einer Zeile */
const farben = (P, id, liste, abZeile = 0) => P.evaluate(([id, liste, abZeile]) => {
  const c = document.querySelector(`.react-flow__node[data-id="${id}"] canvas`);
  const d = c.getContext('2d').getImageData(0, abZeile, c.width, c.height - abZeile).data;
  const n = liste.map(() => 0);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    liste.forEach((rgb, k) => { if (Math.abs(d[i] - rgb[0]) < 3 && Math.abs(d[i + 1] - rgb[1]) < 3 && Math.abs(d[i + 2] - rgb[2]) < 3) n[k] += 1; });
  }
  return n;
}, [id, liste, abZeile]);
/** Regenbogen-Pixel: je Farbe die Zahl (rot und blau zählen nur über orange/gelb/grün/lila sicher) */
const regenbogen = async (P, id, abZeile = 0) => {
  const n = await farben(P, id, Object.values(RB), abZeile);
  return Object.fromEntries(Object.keys(RB).map((k, i) => [k, n[i]]));
};
const bunt = (r) => r.orange > 0 && r.gelb > 0 && r.gruen > 0 && r.lila > 0;
/** Grünliches Fell (Mops: #e7c189 → ein Stück zu #9bd84f hin) */
const gruenlich = (c, a = .45) => { const g = [0x9b, 0xd8, 0x4f]; return c.map((v, i) => Math.round(v * (1 - a) + g[i] * a)); };
const MOPS_FELL = [0xe7, 0xc1, 0x89], BOXER_FELL = [0xcf, 0x88, 0x43];
const effektFarbe = (P, id) => P.evaluate((id) => {
  const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`);
  const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d');
  x.fillStyle = getComputedStyle(h).getPropertyValue('--hund-effekt').trim(); x.fillRect(0, 0, 1, 1);
  return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
}, id);

/** Kreist mit der Maus um den Hund (Kopfmitte wie die Karte rechnet: Mitte, 45 % der Höhe) */
async function kreisen(P, id, runden = 2.2, { schritte = 30, pause = 12, radius = null } = {}) {
  const z = await hund(P, id);
  const cx = z.rect.x + z.rect.w / 2, cy = z.rect.y + z.rect.h * .45, R = radius ?? z.rect.w * .7;
  const n = Math.round(runden * schritte);
  for (let i = 0; i <= n; i++) {
    const w = (i / schritte) * 2 * Math.PI;
    await P.mouse.move(cx + Math.cos(w) * R, cy + Math.sin(w) * R);
    await P.waitForTimeout(pause);   // Tempo der Hand: zwei Runden in gut einer Sekunde (die Erkennung zählt Zeit)
  }
}
/** Kreisen, bis eine Aktion erscheint (höchstens `max` Runden-Pakete) */
async function kreisenBis(P, id, name, max = 4) {
  for (let i = 0; i < max; i++) {
    await kreisen(P, id, 1.2);
    const z = await hund(P, id);
    if (z.aktion === name) return z;
  }
  return hund(P, id);
}

/* ═══════════════════════ A–D: Mops mit Boxer daneben ═══════════════════════ */
console.log('A  Kreisen macht schwindelig');
{
  const { ctx, P } = await seite([HUND('m', -220, -120, 'mops'), HUND('b', -20, -230, 'boxer')]);
  const z0 = await zaehler(P);
  pruefe('A0 vorher: kein Schwindel', z0.schwindelig === 0 && z0.kotzen === 0, z0);
  await kreisen(P, 'm', 2.2);
  const a1 = await warteBis(P, async () => { const z = await hund(P, 'm'); return z.aktion === 'schwindelig' ? z : null; }, 2000);
  pruefe('A1 nach knapp zwei Runden: Aktion „schwindelig"', !!a1, await hund(P, 'm'));
  const blase = await warteBis(P, async () => (await hund(P, 'm')).blase, 1500);
  pruefe('A2 Sprechblase sagt es', /schwindelig|dreht sich|Huiii/.test(blase ?? ''), blase);
  // Sterne in der Effektfarbe über dem Kopf (Zeilen 0–40), vorher keine
  const eff = await effektFarbe(P, 'm');
  const sterne = await farben(P, 'm', [eff]);
  pruefe('A3 Sterne um den Kopf (Effektfarbe sichtbar)', sterne[0] >= 6, { eff, sterne });
  // Pupillen kreisen: der Schwerpunkt der schwarzen Pixel im Augenband wandert
  const lagen = new Set();
  for (let i = 0; i < 8; i++) {
    lagen.add(await P.evaluate(() => {
      const c = document.querySelector('.react-flow__node[data-id="m"] canvas');
      const d = c.getContext('2d').getImageData(0, 34, c.width, 14).data;
      let s = 0, n = 0, t = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] === 0x1a && d[i + 1] === 0x12 && d[i + 2] === 0x11) { s += (i / 4) % c.width; t += Math.floor(i / 4 / c.width); n += 1; }
      return n ? `${(s / n).toFixed(1)}|${(t / n).toFixed(1)}` : '';
    }));
    await P.waitForTimeout(110);   // ein Bild des Hunde-Takts (100 ms) weiter
  }
  pruefe('A4 die Pupillen drehen sich (mehrere Lagen)', lagen.size >= 3, [...lagen]);
  const z1 = await zaehler(P);
  pruefe('A5 Zähler: einmal schwindelig, nicht gekotzt', z1.schwindelig === 1 && z1.kotzen === 0, z1);

  console.log('B  Weiter kreisen: Regenbogen');
  const b1 = await kreisenBis(P, 'm', 'kotzen');
  pruefe('B1 weiter gekreist: Aktion „kotzen"', b1.aktion === 'kotzen', b1);
  const b2 = await warteBis(P, async () => (await hund(P, 'm')).blase, 1500);
  pruefe('B2 erst würgen: „Urgh …" / „Mir ist übel …" / „Oh oh."', /Urgh|übel|Oh oh/.test(b2 ?? ''), b2);
  const gruen = await farben(P, 'm', [gruenlich(MOPS_FELL)]);
  pruefe('B3 das Gesicht wird grünlich', gruen[0] > 60, gruen);
  const strahl = await warteBis(P, async () => { const r = await regenbogen(P, 'm'); return bunt(r) && r.gelb >= 10 ? r : null; }, 3000);
  pruefe('B4 Regenbogen auf dem Canvas: orange, gelb, grün, lila (und rot, blau)', !!strahl && strahl.rot > 0 && strahl.blau > 0, strahl ?? await regenbogen(P, 'm'));
  const kontur = await P.evaluate(([KONTUR, RB]) => {
    const c = document.querySelector('.react-flow__node[data-id="m"] canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const ist = (x, y, rgb) => { const i = (y * c.width + x) * 4; return d[i + 3] && Math.abs(d[i] - rgb[0]) < 3 && Math.abs(d[i + 1] - rgb[1]) < 3 && Math.abs(d[i + 2] - rgb[2]) < 3; };
    // jede Zeile mit Rot am linken Rand des Strahls: links davon die Kontur
    let zeilen = 0, mitKontur = 0;
    for (let y = 0; y < c.height; y++) for (let x = 1; x < c.width - 6; x++) {
      if (ist(x, y, RB.rot) && ist(x + 1, y, RB.orange) && ist(x + 2, y, RB.gelb)) { zeilen += 1; if (ist(x - 1, y, KONTUR)) mitKontur += 1; break; }
    }
    return { zeilen, mitKontur };
  }, [KONTUR, RB]);
  pruefe('B5 der Strahl trägt links eine dunkle Kontur', kontur.zeilen >= 5 && kontur.mitKontur >= kontur.zeilen - 1, kontur);
  const zuschauer = await warteBis(P, async () => { const z = await hund(P, 'b'); return ['achtung', 'ekeln'].includes(z.aktion) ? z.aktion : null; }, 3000);
  const zz = await zaehler(P);
  pruefe('B6 der Boxer daneben sieht zu (achtung oder ekeln)', !!zuschauer && zz.zuschauer === 1, { zuschauer, zz });
  const puh = await warteBis(P, async () => { const z = await hund(P, 'm'); return /Puh|Besser/.test(z.blase) ? z.blase : null; }, 6000);
  pruefe('B7 danach erleichtert: „Puh." / „Besser."', !!puh, puh);
  const ende = await warteBis(P, async () => (await hund(P, 'm')).aktion !== 'kotzen', 4000);
  pruefe('B8 die Aktion endet von selbst', !!ende);

  console.log('C  Pfütze bleibt und trocknet');
  const z = await hund(P, 'm');
  const pf = await regenbogen(P, 'm', z.h - 5);
  pruefe('C1 nach dem Kotzen liegt eine Regenbogen-Pfütze am Boden', bunt(pf) && pf.gelb >= 4, pf);
  const pfK = await farben(P, 'm', [KONTUR], z.h - 2);
  pruefe('C2 die Pfütze trägt eine Kontur (unterste Zeile dunkel)', pfK[0] >= 10, pfK);
  const strahlWeg = await regenbogen(P, 'm', 0);
  pruefe('C3 der Strahl ist weg (nur noch die Pfütze unten)', strahlWeg.gelb === pf.gelb, { strahlWeg, pf });
  const trocken = await warteBis(P, async () => { const r = await regenbogen(P, 'm'); return r.gelb === 0 && r.orange === 0 && r.lila === 0; }, 18000, 400);
  pruefe('C4 die Pfütze trocknet von selbst (nach etwa 15 s)', !!trocken);

  console.log('D  Abklingzeit');
  await kreisen(P, 'm', 2.2);
  const d1 = await warteBis(P, async () => { const z = await hund(P, 'm'); return z.aktion === 'schwindelig' ? z : null; }, 2000);
  const d1b = await warteBis(P, async () => (await hund(P, 'm')).blase, 1500);
  pruefe('D1 gleich wieder gekreist: nur schwindelig, „Nicht schon wieder …"', !!d1 && /Nicht schon wieder/.test(d1b ?? ''), { d1, d1b });
  for (let i = 0; i < 3; i++) await kreisen(P, 'm', 1.2);
  await P.waitForTimeout(400);   // Nachweis, dass nichts mehr passiert
  const zd = await zaehler(P);
  const rd = await regenbogen(P, 'm');
  pruefe('D2 in der Abklingzeit kein zweites Kotzen, kein Regenbogen', zd.kotzen === 1 && rd.gelb === 0 && (await hund(P, 'm')).aktion !== 'kotzen', { zd, rd });
  await ctx.close();
}
{
  // kurze Abklingzeit: danach geht es wieder
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')], { sperreMs: 2500 });
  await kreisen(P, 'm', 2.2);
  await kreisenBis(P, 'm', 'kotzen');
  const k1 = await zaehler(P);
  await warteBis(P, async () => (await hund(P, 'm')).aktion !== 'kotzen', 7000);
  await kreisen(P, 'm', 2.2);
  const k2 = await kreisenBis(P, 'm', 'kotzen');
  const k3 = await zaehler(P);
  pruefe('D3 ist die Abklingzeit um, kotzt er wieder', k1.kotzen === 1 && k2.aktion === 'kotzen' && k3.kotzen === 2, { k1, k2, k3 });
  await ctx.close();
}

/* ═══════════════════════ E: Boxer allein ═══════════════════════ */
console.log('E  Boxer');
{
  const { ctx, P } = await seite([HUND('b', -100, -200, 'boxer')]);
  await kreisen(P, 'b', 2.2);
  const e1 = await warteBis(P, async () => { const z = await hund(P, 'b'); return z.aktion === 'schwindelig' ? z : null; }, 2000);
  pruefe('E1 Boxer: schwindelig', !!e1, await hund(P, 'b'));
  const e2 = await kreisenBis(P, 'b', 'kotzen');
  pruefe('E2 Boxer: weiter gekreist → kotzen', e2.aktion === 'kotzen', e2);
  const r = await warteBis(P, async () => { const r = await regenbogen(P, 'b'); return bunt(r) && r.gelb >= 20 ? r : null; }, 3000);
  pruefe('E3 Boxer: Regenbogen bis zum Boden', !!r, r ?? await regenbogen(P, 'b'));
  const g = await farben(P, 'b', [gruenlich(BOXER_FELL)]);
  pruefe('E4 Boxer: grünliches Gesicht', g[0] > 60, g);
  const zz = await zaehler(P);
  pruefe('E5 allein: niemand sieht zu', zz.zuschauer === 0, zz);
  await ctx.close();
}

/* ═══════════════════════ F: Bewegung reduzieren ═══════════════════════ */
console.log('F  Bewegung reduzieren');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')], { reduziert: true });
  await kreisen(P, 'm', 2.2);
  const f1 = await warteBis(P, async () => (await hund(P, 'm')).blase, 2000);
  const z1 = await hund(P, 'm');
  pruefe('F1 nur die Sprechblase „Mir ist schwindelig …", keine Aktion', f1 === 'Mir ist schwindelig …' && !z1.aktion, { f1, z1 });
  for (let i = 0; i < 3 && !(await zaehler(P)).kotzen; i++) await kreisen(P, 'm', 1.2);
  const f2 = await warteBis(P, async () => { const b = (await hund(P, 'm')).blase; return /übel/.test(b) ? b : null; }, 2000);
  const r = await regenbogen(P, 'm');
  const z2 = await hund(P, 'm');
  pruefe('F2 weiter gekreist: „Mir ist übel …", kein Regenbogen, keine Aktion', !!f2 && r.gelb === 0 && r.orange === 0 && !z2.aktion, { f2, r, z2 });
  await ctx.close();
}

/* ═══════════════════════ G: Leerlauf, außerhalb, Zug ═══════════════════════ */
console.log('G  Leerlauf');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops'), FORM('f1', 250, 150)]);
  // Hin und her, quer, langsam vorbei — kein Kreisen
  const z = await hund(P, 'm');
  // Tempo der Hand wie beim Kreisen
  for (let i = 0; i < 60; i++) { await P.mouse.move(z.rect.x - 100 + (i % 2) * (z.rect.w + 200), z.rect.y + 40 + i * 3); await P.waitForTimeout(15); }
  for (let i = 0; i < 40; i++) { await P.mouse.move(100 + i * 25, 700 - i * 10); await P.waitForTimeout(15); }
  const z0 = await zaehler(P);
  pruefe('G1 Bewegung ohne Kreisen löst nichts aus', z0.schwindelig === 0 && z0.kotzen === 0, z0);
  // Kotzen läuft, dann aus dem Bild: der Takt steht (auch mitten im Kotzen)
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('pixinotes:hund', { detail: { name: 'kotzen', id: 'm' } })));
  const g2 = await warteBis(P, async () => { const r = await regenbogen(P, 'm'); return (await hund(P, 'm')).aktion === 'kotzen' && bunt(r); }, 3000);
  pruefe('G2 läuft (Auslöser von außen), der Strahl ist zu sehen', !!g2);
  await P.mouse.move(640, 760);
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, 900); await P.waitForTimeout(60); }
  const weg = await warteBis(P, async () => (await hund(P, 'm')).ruht, 6000);
  await P.waitForTimeout(300);   // ein schon geplanter Takt-Schritt klingt aus
  const t0 = await P.evaluate(() => ({ ...window.__pnHundTakt, malen: window.__pnHundMalen ?? 0 }));
  await P.waitForTimeout(1500);   // Nachweis, dass 15 Bilder lang nichts passiert
  const t1 = await P.evaluate(() => ({ ...window.__pnHundTakt, malen: window.__pnHundMalen ?? 0 }));
  pruefe('G3 außerhalb des Bildes: kein Schritt, kein Malen — auch mitten im Kotzen', !!weg && t1.schritte === t0.schritte && t1.malen === t0.malen, { t0, t1 });
  // Kreisen um den (unsichtbaren) Hund herum: nichts
  for (let i = 0; i <= 70; i++) { const w = i / 30 * 2 * Math.PI; await P.mouse.move(640 + Math.cos(w) * 120, 400 + Math.sin(w) * 120); await P.waitForTimeout(12); }
  const z2 = await zaehler(P);
  pruefe('G4 außerhalb des Bildes wertet er kein Kreisen aus', z2.schwindelig === 0, z2);
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -900); await P.waitForTimeout(60); }
  await warteBis(P, async () => !(await hund(P, 'm')).ruht, 6000);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 8000);
  // Im Zug: eine Karte ziehen und dabei um den Hund kreisen — der Zeiger gilt dem Ziehen, kein Schwindel
  const n = await P.locator('.react-flow__node[data-id="f1"]').boundingBox();
  const h = await hund(P, 'm');
  await P.mouse.move(n.x + n.width / 2, n.y + n.height / 2);
  await P.mouse.down();
  await P.mouse.move(n.x + n.width / 2 + 4, n.y + n.height / 2 + 4, { steps: 2 });
  const imZug = await warteBis(P, () => P.evaluate(() => document.querySelector('.react-flow__node[data-id="f1"]').classList.contains('dragging')), 2000);
  const cx = h.rect.x + h.rect.w / 2, cy = h.rect.y + h.rect.h * .45;
  for (let i = 0; i <= 80; i++) { const w = i / 30 * 2 * Math.PI; await P.mouse.move(cx + Math.cos(w) * h.rect.w * .9, cy + Math.sin(w) * h.rect.w * .9); await P.waitForTimeout(12); }
  await P.mouse.up();
  const z3 = await zaehler(P);
  pruefe('G5 im Zug: Kreisen mit der gezogenen Karte macht nicht schwindelig', imZug && z3.schwindelig === 0 && z3.kotzen === 0, { imZug, z3 });
  await ctx.close();
}

/* ═══════════════════════ H: Bilder und Video ═══════════════════════ */
if (IDEEN) {
  console.log('H  Bilder und Video');
  mkdirSync(IDEEN, { recursive: true });
  for (const dunkel of [false, true]) {
    const art = dunkel ? 'dunkel' : 'hell';
    const vdir = path.join(SD, `m587-video-${art}`);
    mkdirSync(vdir, { recursive: true });
    const { ctx, P } = await seite([HUND('m', -220, -120, 'mops'), HUND('b', -20, -230, 'boxer')], { dunkel, video: vdir });
    // Ausschnitt um beide Hunde (mit Luft für Sprechblasen und Sterne)
    const rm = (await hund(P, 'm')).rect, rb = (await hund(P, 'b')).rect;
    const x0 = Math.max(0, Math.min(rm.x, rb.x) - 60), y0 = Math.max(0, Math.min(rm.y, rb.y) - 70);
    const clip = { x: x0, y: y0, width: Math.max(rm.x + rm.w, rb.x + rb.w) + 60 - x0, height: Math.max(rm.y + rm.h, rb.y + rb.h) + 30 - y0 };
    await kreisen(P, 'm', 2.2);
    await P.waitForTimeout(500);   // Video und Bild: die Szene zeigen (auch die folgenden Pausen)
    await P.screenshot({ path: path.join(IDEEN, `m587-schwindelig-${art}.png`), clip });
    await kreisenBis(P, 'm', 'kotzen');
    await P.waitForTimeout(1500);
    await P.screenshot({ path: path.join(IDEEN, `m587-kotzen-${art}.png`), clip });
    await P.waitForTimeout(3500);
    await P.screenshot({ path: path.join(IDEEN, `m587-pfuetze-${art}.png`), clip });
    // der Boxer auch
    await kreisen(P, 'b', 2.2);
    await kreisenBis(P, 'b', 'kotzen');
    await P.waitForTimeout(1600);
    await P.screenshot({ path: path.join(IDEEN, `m587-boxer-kotzen-${art}.png`), clip });
    await P.waitForTimeout(3500);
    const v = P.video();
    await ctx.close();
    if (v) { const p = await v.path(); copyFileSync(p, path.join(IDEEN, `m587-hunde-schwindel-${art}.webm`)); }
  }
  pruefe('H1 Bilder und Videos geschrieben', readdirSync(IDEEN).filter((f) => f.startsWith('m587-')).length >= 10, readdirSync(IDEEN));
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
