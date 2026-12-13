/**
 * M589 — Bauchkraulen für Mops und Boxer.
 *
 *   A  Schnelles Hin-und-her über den Bauch kitzelt: Aktion „gekitzelt", Sprechblase, Lachaugen; über den Kopf nicht.
 *   B  Weiter kitzeln: er wirft sich auf den Rücken (Kopf kopfüber unten — die Maske rutscht nach unten), alles bleibt
 *      in der Zeichenfläche; der Boxer daneben will auch („Ich auch!").
 *   C  Aufhören: er bleibt kurz liegen, rappelt sich auf, schüttelt sich, fragt „Nochmal?" und steht wieder.
 *   D  Zu lange am Stück: Lachanfall mit Niesen (Mops) bzw. Schluckauf (Boxer), danach „Puh … Pause."; in der
 *      Abklingzeit nur „Pause!", kein neues Kichern; ist sie um, geht es wieder.
 *   E  Boxer allein: kichern, auf den Rücken, Schluckauf.
 *   F  „Bewegung reduzieren": nur Sprechblasen, keine Aktion, er bleibt stehen.
 *   G  Abgrenzung: Kreisen (M587) macht schwindelig und kitzelt nicht; ein Klick freut ihn, kitzelt nicht.
 *   H  Leerlauf: Bewegung neben dem Bauch prüft nichts; außerhalb des Bildes ruht der Takt auch auf dem Rücken; im Zug
 *      kitzelt nichts.
 *   I  Finger: Wischen über den Bauch kitzelt und verschiebt die Karte nicht; ist sie gewählt, verschiebt der Finger.
 *   J  Bilder und Video hell und dunkel (PN_IDEEN=<ordner>).
 */
// Läuft aus dem Repository: `node werkzeug/alle-pruefungen.mjs m589` (oder direkt `node pruefungen/m589-hunde-kitzeln.mjs`)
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
const PORT = 5589 + Number(process.env.PN_PORT_VERSATZ || 0);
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

async function seite(nodes, { dunkel = false, reduziert = false, video = null, sperreMs = 0, touch = false, breite = 1280, hoehe = 860 } = {}) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, reducedMotion: reduziert ? 'reduce' : 'no-preference', colorScheme: dunkel ? 'dark' : 'light', hasTouch: touch,
    ...(video ? { recordVideo: { dir: video, size: { width: breite, height: hoehe } } } : {}) });
  await ctx.addInitScript(([st, dunkel, sperreMs]) => {
    if (sperreMs) window.__pnHundKitzelSperreMs = sperreMs;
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
const warteBis = async (P, fn, ms = 8000, takt = 80) => {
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
const zaehler = (P) => P.evaluate(() => ({ ...(window.__pnHundKitzeln ?? {}), schwindelig: window.__pnHundSchwindel?.schwindelig ?? 0 }));
const lage = (P, id) => P.evaluate((id) => { const n = document.querySelector(`.react-flow__node[data-id="${id}"]`); return n.style.transform; }, id);
const MASKE = { mops: [0x46, 0x34, 0x30], boxer: [0x40, 0x30, 0x2c] };
/** Wo liegt der Kopf? Mittlere Zeile der Masken-Pixel (0 oben … 1 unten), dazu der Rand der Figur */
const figur = (P, id, rgb) => P.evaluate(([id, rgb]) => {
  const c = document.querySelector(`.react-flow__node[data-id="${id}"] canvas`);
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let s = 0, n = 0, x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width);
    if (d[i + 3] > 200 && !(d[i] === 0x1c && d[i + 1] === 0x1c)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (Math.abs(d[i] - rgb[0]) < 3 && Math.abs(d[i + 1] - rgb[1]) < 3 && Math.abs(d[i + 2] - rgb[2]) < 3) { s += y; n += 1; }
  }
  return { kopf: n ? s / n / c.height : 0, n, x0, x1, y0, y1, w: c.width, h: c.height };
}, [id, rgb]);

/** Kitzelt mit der Maus am Bauch (unten am Rumpf): schnell hin und her, `ms` lang (Tempo der Hand: alle 35 ms) */
async function kitzeln(P, id, ms, { hoehe = .86, breite = .28 } = {}) {
  const z = await hund(P, id);
  const cx = z.rect.x + z.rect.w / 2, y = z.rect.y + z.rect.h * hoehe;
  const ende = Date.now() + ms;
  for (let i = 0; Date.now() < ende; i++) {
    await P.mouse.move(cx + (i % 2 ? 1 : -1) * z.rect.w * breite, y + (i % 3) * 2);
    await P.waitForTimeout(35);   // Tempo der Hand (die Erkennung zählt Richtungswechsel je Sekunde)
  }
}
/** Kitzeln, bis eine Aktion erscheint (höchstens `max` ms) */
async function kitzelnBis(P, id, name, max = 9000) {
  const ende = Date.now() + max;
  while (Date.now() < ende) {
    await kitzeln(P, id, 250);
    const z = await hund(P, id);
    if (z.aktion === name) return z;
  }
  return hund(P, id);
}
/** Kreist mit der Maus um den Hund (wie m587) */
async function kreisen(P, id, runden = 2.2, faktor = .7) {
  const z = await hund(P, id);
  const cx = z.rect.x + z.rect.w / 2, cy = z.rect.y + z.rect.h * .45, R = z.rect.w * faktor;
  const n = Math.round(runden * 30);
  for (let i = 0; i <= n; i++) {
    const w = (i / 30) * 2 * Math.PI;
    await P.mouse.move(cx + Math.cos(w) * R, cy + Math.sin(w) * R);
    await P.waitForTimeout(12);   // Tempo der Hand wie in m587
  }
}
const wegVomHund = (P) => P.mouse.move(1240, 820);

/* ═══════════════════════ A–C: Mops mit Boxer daneben ═══════════════════════ */
console.log('A  Kitzeln am Bauch');
{
  const { ctx, P } = await seite([HUND('m', -220, -120, 'mops'), HUND('b', -20, -230, 'boxer')]);
  const stehend = await figur(P, 'm', MASKE.mops);
  // Hin und her über den Kopf: kein Kitzeln
  await kitzeln(P, 'm', 1200, { hoehe: .3 });
  const z0 = await zaehler(P);
  pruefe('A0 hin und her über den Kopf kitzelt nicht', z0.kichern === 0 && (await hund(P, 'm')).aktion !== 'gekitzelt', z0);
  await kitzeln(P, 'm', 700);
  const a1 = await warteBis(P, async () => { const z = await hund(P, 'm'); return z.aktion === 'gekitzelt' ? z : null; }, 2000);
  pruefe('A1 am Bauch: Aktion „gekitzelt"', !!a1, await hund(P, 'm'));
  const blase = await warteBis(P, async () => (await hund(P, 'm')).blase, 1500);
  pruefe('A2 Sprechblase: „Hö-hö-hö!" / „Hihi!" / „Da! Genau da!"', /Hö-hö|Hihi|Genau da/.test(blase ?? ''), blase);
  const z1 = await zaehler(P);
  pruefe('A3 Zähler: einmal kichern, noch nicht auf dem Rücken', z1.kichern === 1 && z1.ruecken === 0, z1);
  const kich = await figur(P, 'm', MASKE.mops);
  pruefe('A4 im Stehen: der Kopf bleibt oben', Math.abs(kich.kopf - stehend.kopf) < .06, { stehend, kich });

  console.log('B  Weiter kitzeln: auf den Rücken');
  const b1 = await kitzelnBis(P, 'm', 'ruecken', 5000);
  pruefe('B1 weiter gekitzelt: Aktion „ruecken"', b1.aktion === 'ruecken', b1);
  const liegt = await warteBis(P, async () => { const f = await figur(P, 'm', MASKE.mops); return f.kopf > stehend.kopf + .12 ? f : null; }, 2000);
  pruefe('B2 auf dem Rücken: der Kopf liegt kopfüber unten (Maske rutscht nach unten)', !!liegt, { stehend, liegt: await figur(P, 'm', MASKE.mops) });
  const neid = await warteBis(P, async () => { const z = await hund(P, 'b'); return /Ich auch/.test(z.blase) ? z : null; }, 2500, 50);
  const zz = await zaehler(P);
  pruefe('B3 der Boxer daneben will auch („Ich auch!")', !!neid && zz.eifersucht === 1, { neid, zz });
  // alles bleibt in der Zeichenfläche — mehrere Bilder lang, während er rollt und strampelt
  let raender = { links: 99, rechts: 99, oben: 99 };
  const sprueche = new Set();
  for (let i = 0; i < 12; i++) {
    const f = await figur(P, 'm', MASKE.mops);
    raender = { links: Math.min(raender.links, f.x0), rechts: Math.min(raender.rechts, f.w - 1 - f.x1), oben: Math.min(raender.oben, f.y0) };
    const b = (await hund(P, 'm')).blase; if (b) sprueche.add(b);
    await kitzeln(P, 'm', 140);
  }
  pruefe('B4 nichts wird abgeschnitten (Luft zu allen Rändern), Platz über der Figur für die Sprechblase', raender.links >= 1 && raender.rechts >= 1 && raender.oben >= 16, raender);
  pruefe('B5 auf dem Rücken: Sprechblase („Jaaa … da!" …)', [...sprueche].some((x) => /Jaaa|Hö-hö|Weiter/.test(x)), [...sprueche]);
  pruefe('B6 er liegt noch, solange gekitzelt wird', (await hund(P, 'm')).aktion === 'ruecken', await hund(P, 'm'));

  console.log('C  Aufhören: liegen bleiben, aufrappeln, „Nochmal?"');
  await wegVomHund(P);
  await P.waitForTimeout(500);   // Nachweis: kurz nach dem Aufhören liegt er noch
  const c1 = await hund(P, 'm');
  pruefe('C1 kurz nach dem Aufhören liegt er noch', c1.aktion === 'ruecken' && (await figur(P, 'm', MASKE.mops)).kopf > stehend.kopf + .12, c1);
  const c2 = await warteBis(P, async () => { const z = await hund(P, 'm'); return /Nochmal/.test(z.blase) ? z : null; }, 6000);
  pruefe('C2 er rappelt sich auf und fragt „Nochmal?"', !!c2, await hund(P, 'm'));
  const c3 = await warteBis(P, async () => { const z = await hund(P, 'm'); return !z.aktion ? z : null; }, 5000);
  const steht = await figur(P, 'm', MASKE.mops);
  pruefe('C3 danach steht er wieder (Aktion zu Ende, Kopf oben)', !!c3 && Math.abs(steht.kopf - stehend.kopf) < .06, { c3, steht, stehend });
  const z3 = await zaehler(P);
  pruefe('C4 kein Lachanfall bei kurzem Kitzeln', z3.lachanfall === 0, z3);
  await ctx.close();
}

/* ═══════════════════════ D: Lachanfall und Abklingzeit ═══════════════════════ */
console.log('D  Lachanfall und Abklingzeit');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')], { sperreMs: 12000 });
  await kitzeln(P, 'm', 400);
  const d1 = await kitzelnBis(P, 'm', 'lachanfall', 11000);
  const anfallAb = Date.now();
  pruefe('D1 zu lange am Stück: Aktion „lachanfall"', d1.aktion === 'lachanfall', d1);
  const sprueche = new Set();
  const fertig = await warteBis(P, async () => {
    const z = await hund(P, 'm');
    if (z.blase) sprueche.add(z.blase);
    return z.aktion !== 'lachanfall' ? z : null;
  }, 9000, 60);
  pruefe('D2 Mops: Lachen, dann Niesen („Hatschi!") und „Hicks!"', [...sprueche].some((s) => /Hö-hö-hö-hö/.test(s)) && sprueche.has('Hatschi!') && sprueche.has('Hicks!'), [...sprueche]);
  pruefe('D3 danach „Puh … Pause." und er steht wieder', !!fertig && sprueche.has('Puh … Pause.'), { fertig, sprueche: [...sprueche] });
  const vor = await zaehler(P);
  await kitzeln(P, 'm', 1500);
  const d4 = await warteBis(P, async () => /Pause!/.test((await hund(P, 'm')).blase), 1500);
  const nach = await zaehler(P);
  const z4 = await hund(P, 'm');
  pruefe('D4 in der Abklingzeit: nur „Pause!", kein neues Kichern', !!d4 && nach.kichern === vor.kichern && nach.pause >= 1 && z4.aktion !== 'gekitzelt', { vor, nach, z4 });
  await kitzeln(P, 'm', 1000);
  const n2 = await zaehler(P);
  pruefe('D5 „Pause!" höchstens alle 4 s', n2.pause === nach.pause, { nach, n2 });
  // ist die Abklingzeit um, geht es wieder
  await wegVomHund(P);
  // die Abklingzeit (12 s ab Beginn des Anfalls) verstreicht — hier wird die Zeit selbst geprüft
  await P.waitForTimeout(Math.max(0, anfallAb + 12000 + 300 - Date.now()));
  const d6 = await warteBis(P, async () => { await kitzeln(P, 'm', 300); return (await zaehler(P)).kichern > nach.kichern; }, 6000, 10);
  pruefe('D6 nach der Abklingzeit kichert er wieder', !!d6, await zaehler(P));
  await ctx.close();
}

/* ═══════════════════════ E: Boxer allein ═══════════════════════ */
console.log('E  Boxer');
{
  const { ctx, P } = await seite([HUND('b', -100, -200, 'boxer')], { sperreMs: 3000 });
  const stehend = await figur(P, 'b', MASKE.boxer);
  await kitzeln(P, 'b', 700);
  const e1 = await warteBis(P, async () => { const z = await hund(P, 'b'); return z.aktion === 'gekitzelt' ? z : null; }, 2000);
  pruefe('E1 Boxer: gekitzelt', !!e1, await hund(P, 'b'));
  const e2 = await kitzelnBis(P, 'b', 'ruecken', 5000);
  const liegt = await warteBis(P, async () => { const f = await figur(P, 'b', MASKE.boxer); return f.kopf > stehend.kopf + .12 ? f : null; }, 2000);
  pruefe('E2 Boxer: auf dem Rücken, Kopf kopfüber unten', e2.aktion === 'ruecken' && !!liegt, { e2, stehend, liegt });
  let raender = { links: 99, rechts: 99, oben: 99 };
  for (let i = 0; i < 10; i++) {
    const f = await figur(P, 'b', MASKE.boxer);
    raender = { links: Math.min(raender.links, f.x0), rechts: Math.min(raender.rechts, f.w - 1 - f.x1), oben: Math.min(raender.oben, f.y0) };
    await kitzeln(P, 'b', 110);
  }
  pruefe('E3 Boxer: nichts abgeschnitten, Platz für die Sprechblase', raender.links >= 1 && raender.rechts >= 1 && raender.oben >= 20, raender);
  const e4 = await kitzelnBis(P, 'b', 'lachanfall', 8000);
  const sprueche = new Set();
  await warteBis(P, async () => { const z = await hund(P, 'b'); if (z.blase) sprueche.add(z.blase); return z.aktion !== 'lachanfall'; }, 9000, 60);
  pruefe('E4 Boxer: Lachanfall mit Schluckauf („HAHAHA!", „Hicks!")', e4.aktion === 'lachanfall' && sprueche.has('HAHAHA!') && sprueche.has('Hicks!'), [...sprueche]);
  const z = await zaehler(P);
  pruefe('E5 allein: niemand ist eifersüchtig', z.eifersucht === 0, z);
  await ctx.close();
}

/* ═══════════════════════ F: Bewegung reduzieren ═══════════════════════ */
console.log('F  Bewegung reduzieren');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')], { reduziert: true });
  const stehend = await figur(P, 'm', MASKE.mops);
  await kitzeln(P, 'm', 700);
  const f1 = await warteBis(P, async () => (await hund(P, 'm')).blase, 2000);
  const z1 = await hund(P, 'm');
  pruefe('F1 nur die Sprechblase „Hö-hö-hö!", keine Aktion', f1 === 'Hö-hö-hö!' && !z1.aktion, { f1, z1 });
  await kitzeln(P, 'm', 2000);
  const f2 = await warteBis(P, async () => /Genau da/.test((await hund(P, 'm')).blase), 2000);
  const z2 = await hund(P, 'm');
  const f = await figur(P, 'm', MASKE.mops);
  pruefe('F2 weiter: „Da! Genau da!", keine Aktion, er bleibt stehen', !!f2 && !z2.aktion && Math.abs(f.kopf - stehend.kopf) < .04, { f2, z2, f, stehend });
  await ctx.close();
}

/* ═══════════════════════ G: Abgrenzung zu Kreisen und Klick ═══════════════════════ */
console.log('G  Kreisen und Klick');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')]);
  await kreisen(P, 'm', 2.2);
  const g1 = await warteBis(P, async () => { const z = await hund(P, 'm'); return z.aktion === 'schwindelig' ? z : null; }, 2000);
  const z1 = await zaehler(P);
  pruefe('G1 Kreisen macht schwindelig, kitzelt nicht', !!g1 && z1.kichern === 0 && z1.schwindelig === 1, z1);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 6000);
  // engerer Kreis, der jede Runde quer über den Bauch streift
  await kreisen(P, 'm', 2.4, .55);
  const z2 = await zaehler(P);
  pruefe('G2 auch ein enger Kreis über den Bauch kitzelt nicht', z2.kichern === 0, z2);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 9000);
  const z = await hund(P, 'm');
  await P.mouse.click(z.rect.x + z.rect.w / 2, z.rect.y + z.rect.h * .8);
  const g3 = await warteBis(P, async () => { const a = (await hund(P, 'm')).aktion; return ['freuen', 'wuff', 'hopsen', 'wedeln'].includes(a) ? a : null; }, 1500);
  const z3 = await zaehler(P);
  pruefe('G3 ein Klick auf den Bauch freut ihn (wie bisher), kitzelt nicht', !!g3 && z3.kichern === 0, { g3, z3 });
  await ctx.close();
}

/* ═══════════════════════ H: Leerlauf ═══════════════════════ */
console.log('H  Leerlauf');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops'), FORM('f1', 250, 150)]);
  for (let i = 0; i < 40; i++) { await P.mouse.move(100 + i * 25, 700 - i * 10); await P.waitForTimeout(15); }
  const z0 = await zaehler(P);
  pruefe('H1 Bewegung neben dem Hund: keine Kitzel-Prüfung, kein Kitzeln', z0.geprueft === 0 && z0.kichern === 0, z0);
  // auf den Rücken, dann aus dem Bild: der Takt steht
  await kitzeln(P, 'm', 400);
  await kitzelnBis(P, 'm', 'ruecken', 5000);
  await P.mouse.move(640, 760);
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, 900); await P.waitForTimeout(60); }
  const weg = await warteBis(P, async () => (await hund(P, 'm')).ruht, 6000);
  await P.waitForTimeout(300);   // ein schon geplanter Takt-Schritt klingt aus
  const t0 = await P.evaluate(() => ({ ...window.__pnHundTakt, malen: window.__pnHundMalen ?? 0 }));
  await P.waitForTimeout(1500);   // Nachweis, dass 15 Bilder lang nichts passiert
  const t1 = await P.evaluate(() => ({ ...window.__pnHundTakt, malen: window.__pnHundMalen ?? 0 }));
  pruefe('H2 außerhalb des Bildes: kein Schritt, kein Malen — auch auf dem Rücken', !!weg && t1.schritte === t0.schritte && t1.malen === t0.malen, { t0, t1 });
  for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -900); await P.waitForTimeout(60); }
  await warteBis(P, async () => !(await hund(P, 'm')).ruht, 6000);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 9000);
  // Im Zug: eine Karte über den Bauch hin und her ziehen — das gilt dem Ziehen, nicht dem Hund
  const vor = await zaehler(P);
  const n = await P.locator('.react-flow__node[data-id="f1"]').boundingBox();
  const h = await hund(P, 'm');
  await P.mouse.move(n.x + n.width / 2, n.y + n.height / 2);
  await P.mouse.down();
  await P.mouse.move(n.x + n.width / 2 + 4, n.y + n.height / 2 + 4, { steps: 2 });
  const imZug = await warteBis(P, () => P.evaluate(() => document.querySelector('.react-flow__node[data-id="f1"]').classList.contains('dragging')), 2000);
  const cx = h.rect.x + h.rect.w / 2, y = h.rect.y + h.rect.h * .86;
  for (let i = 0; i < 50; i++) { await P.mouse.move(cx + (i % 2 ? 1 : -1) * h.rect.w * .28, y); await P.waitForTimeout(35); }
  await P.mouse.up();
  const z3 = await zaehler(P);
  pruefe('H3 im Zug: Hin-und-her über dem Bauch kitzelt nicht', !!imZug && z3.kichern === vor.kichern && z3.geprueft === vor.geprueft, { imZug, vor, z3 });
  await ctx.close();
}

/* ═══════════════════════ I: Finger ═══════════════════════ */
console.log('I  Finger');
{
  const { ctx, P } = await seite([HUND('m', -100, -120, 'mops')], { touch: true });
  const cdp = await ctx.newCDPSession(P);
  const tipp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const wischen = async (x0, y0, breite, ms) => {
    await tipp('touchStart', x0, y0);
    const ende = Date.now() + ms;
    for (let i = 1; Date.now() < ende; i++) { await tipp('touchMove', x0 + (i % 2 ? 1 : -1) * breite, y0 + (i % 3)); await P.waitForTimeout(35); }   // Tempo des Fingers
    await tipp('touchEnd');
  };
  const z = await hund(P, 'm');
  const l0 = await lage(P, 'm');
  const cx = z.rect.x + z.rect.w / 2, y = z.rect.y + z.rect.h * .86;
  await wischen(cx, y, z.rect.w * .28, 1500);
  const i1 = await warteBis(P, async () => (await zaehler(P)).kichern >= 1, 2000);
  const l1 = await lage(P, 'm');
  pruefe('I1 Finger wischt über den Bauch: er kichert', !!i1, await zaehler(P));
  pruefe('I2 … und die Karte bleibt, wo sie war', l1 === l0, { l0, l1 });
  const sel = await P.evaluate(() => document.querySelector('.react-flow__node[data-id="m"]').classList.contains('selected'));
  pruefe('I3 Wischen wählt die Karte nicht aus', !sel);
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 6000);
  // am Kopf verschiebt der Finger den Hund wie bisher
  const k0 = (await zaehler(P)).kichern;
  const yk = z.rect.y + z.rect.h * .4;
  await tipp('touchStart', cx, yk);
  await P.waitForTimeout(80);   // wie m572: der Finger liegt kurz, bevor er zieht
  for (let i = 1; i <= 16; i++) { await tipp('touchMove', cx + i * 8, yk + i * 3); await P.waitForTimeout(25); }
  await tipp('touchEnd');
  const l2 = await warteBis(P, async () => { const l = await lage(P, 'm'); return l !== l0 ? l : null; }, 2000);
  pruefe('I4 am Kopf verschiebt der Finger den Hund (kein Kitzeln)', !!l2 && (await zaehler(P)).kichern === k0, { l0, l2 });
  // gewählt (am Telefon: im Fokus) kitzelt der Finger am Bauch weiter
  await warteBis(P, async () => !(await hund(P, 'm')).aktion, 6000);
  const z2 = await hund(P, 'm');
  await P.touchscreen.tap(z2.rect.x + z2.rect.w / 2, z2.rect.y + z2.rect.h * .4);
  await warteBis(P, () => P.evaluate(() => document.querySelector('.react-flow__node[data-id="m"]').classList.contains('selected')), 2000);
  // im Fokus kann sich die Ansicht verschieben — die Lage des Hundes neu lesen, sobald sie ruht
  let z3 = await hund(P, 'm');
  await warteBis(P, async () => { const n = await hund(P, 'm'); const gleich = JSON.stringify(n.rect) === JSON.stringify(z3.rect); z3 = n; return gleich; }, 3000, 150);
  const l3 = await lage(P, 'm');
  await wischen(z3.rect.x + z3.rect.w / 2, z3.rect.y + z3.rect.h * .86, Math.min(z3.rect.w * .28, 120), 1500);
  const i5 = await warteBis(P, async () => (await zaehler(P)).kichern > k0, 2000);
  pruefe('I5 auch gewählt kitzelt der Finger am Bauch, die Karte bleibt', !!i5 && (await lage(P, 'm')) === l3, { l3, l4: await lage(P, 'm'), z: await zaehler(P) });
  await ctx.close();
}

/* ═══════════════════════ J: Bilder und Video ═══════════════════════ */
if (IDEEN) {
  console.log('J  Bilder und Video');
  mkdirSync(IDEEN, { recursive: true });
  for (const dunkel of [false, true]) {
    const art = dunkel ? 'dunkel' : 'hell';
    const vdir = path.join(SD, `m589-video-${art}`);
    mkdirSync(vdir, { recursive: true });
    const { ctx, P } = await seite([HUND('m', -220, -120, 'mops'), HUND('b', -20, -230, 'boxer')], { dunkel, video: vdir, sperreMs: 4000 });
    const rm = (await hund(P, 'm')).rect, rb = (await hund(P, 'b')).rect;
    const x0 = Math.max(0, Math.min(rm.x, rb.x) - 60), y0 = Math.max(0, Math.min(rm.y, rb.y) - 70);
    const clip = { x: x0, y: y0, width: Math.max(rm.x + rm.w, rb.x + rb.w) + 60 - x0, height: Math.max(rm.y + rm.h, rb.y + rb.h) + 30 - y0 };
    await kitzeln(P, 'm', 900);
    await P.screenshot({ path: path.join(IDEEN, `m589-kichern-${art}.png`), clip });
    await kitzelnBis(P, 'm', 'ruecken', 5000);
    await kitzeln(P, 'm', 900);
    await P.screenshot({ path: path.join(IDEEN, `m589-ruecken-${art}.png`), clip });
    await wegVomHund(P);
    await warteBis(P, async () => /Nochmal/.test((await hund(P, 'm')).blase), 6000);
    await P.screenshot({ path: path.join(IDEEN, `m589-nochmal-${art}.png`), clip });
    await warteBis(P, async () => !(await hund(P, 'm')).aktion, 5000);
    // der Boxer: bis zum Schluckauf
    await kitzeln(P, 'b', 400);
    await kitzelnBis(P, 'b', 'ruecken', 5000);
    await kitzeln(P, 'b', 800);
    await P.screenshot({ path: path.join(IDEEN, `m589-boxer-ruecken-${art}.png`), clip });
    await kitzelnBis(P, 'b', 'lachanfall', 8000);
    await warteBis(P, async () => /Hicks/.test((await hund(P, 'b')).blase), 5000, 40);
    await P.screenshot({ path: path.join(IDEEN, `m589-boxer-hicks-${art}.png`), clip });
    await wegVomHund(P);
    await warteBis(P, async () => !(await hund(P, 'b')).aktion, 8000);
    const v = P.video();
    await ctx.close();
    if (v) { const p = await v.path(); copyFileSync(p, path.join(IDEEN, `m589-hunde-kitzeln-${art}.webm`)); }
  }
  pruefe('J1 Bilder und Videos geschrieben', readdirSync(IDEEN).filter((f) => f.startsWith('m589-')).length >= 12, readdirSync(IDEEN));
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
