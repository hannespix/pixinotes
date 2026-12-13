/**
 * M591 — Ideen-Bubbles schöner und lebendiger.
 *
 * Gemessen wird Verhalten: gesetzte Zeilen und ihre Breiten im DOM, Farben als Bildpunkte (Bildschirmfoto, in der Seite
 * dekodiert), Mutationen und rAF-Takte über die Zeit. Teil 1 (dieser Stand):
 *
 *   A  Text: Kein Wort wird getrennt (jede Zeile endet an einer Wortgrenze oder hinter einem Bindestrich aus dem Text, der
 *      Text ist unverändert, kein Strich eingefügt, keine Zeile läuft über ihre Breite), Schrift ≥ 11 Punkte bei 100 %,
 *      ein sehr langer Text endet sichtbar mit „…" (sein ganzer Wortlaut steht weiter im DOM).
 *   B  Farbe: freie Ideen sind nicht grau (Sättigung der gezeichneten Fläche), mehrere Farbtöne, je Idee stabil (neu geladen,
 *      zweites Gerät), Schrift lesbar (≥ 4,5:1 auf der eigenen Fläche) — hell und dunkel; ein Lichtreflex liegt auf der Blase.
 *   C  Flüssig: Beim Annähern entsteht zwischen zwei Tropfen eine Brücke (vorher Abstand), an der Naht läuft die Farbe von
 *      der einen in die andere, beim Wegziehen reißt der Hals (danach wieder Abstand, Hals-Scheiben leer), eine schnelle
 *      Blase verformt sich (Gelee) — danach Ruhe: keine Verformung, keine Änderung, kein rAF-Takt der Karte.
 *   D  Bewegung reduzieren: kein Hals, keine Verformung.
 *   E  Leistung: 50 Ideen in Gruppen, eine Idee 2 s ziehen bei 4-facher CPU-Drosselung — Bildrate und Rechenzeit je Bild
 *      (Grenze großzügig; der Vergleich mit dem Stand davor steht in docs/meilensteine/M591-bubbles-schoener.md).
 *   H  Hilfe (de/en), Meilenstein-Datei, keine Seitenfehler.
 */
// Läuft aus dem Repository: `node pruefungen/m591-bubbles-schoener.mjs [Buchstaben]`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5591 + Number(process.env.PN_PORT_VERSATZ || 0);
const BILDER = process.env.M591_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const nur = (process.argv[2] ?? '').toUpperCase();
const will = (t) => !nur || nur.includes(t);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 700) : JSON.stringify(info).slice(0, 700)}`); }
};
const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

const T0 = Date.now() - 60_000;
const idee = (text, g = null, von = 'g:a') => ({ text, von, name: 'Anna', t: T0, ...(g ? { g } : {}) });
/** Karte mit Ideen (Kennung → [Text, Gruppe]) */
const karte = (ideen, gruppen = {}, extra = {}) => ({
  id: 'b1', type: 'bubbles', position: { x: 0, y: 0 }, width: 900, height: 620,
  data: { title: 'Ideen', frage: 'Was brauchen wir für den Auftritt?', ideen: Object.fromEntries(Object.entries(ideen).map(([k, [t, g]]) => [k, idee(t, g)])),
    stimmen: {}, gruppen, abstimmung: { phase: 'aus', punkte: 3, t: 0 }, ...extra },
});
const TEXTE = {
  i1: ['Messestand', 'g1'], i2: ['Empfangstresen', 'g1'], i3: ['Markenfarben', 'g1'], i4: ['Lounge', 'g1'],
  i5: ['Schaufenster', 'g2'], i6: ['Lichtplanung', 'g2'],
  i7: ['Eiche geölt'], i8: ['Filz'], i9: ['Podcast'], i10: ['Vaterlandsliebeleidampfhochhausmuseum'],
  i11: ['Kostenlose Getränke für alle Besucher am Stand und eine große Verlosung mit tollen Preisen'], i12: ['E-Mail-Kampagne vorab'],
};
const GRUPPEN = { g1: { name: 'Messe', farbe: 0, t: T0 }, g2: { name: 'Showroom', farbe: 3, t: T0 } };

/** Seite öffnen. `karteRoh`: die Karte; `dunkel`, `reduziert`, `viewport` */
async function auf(karteRoh, { dunkel = false, reduziert = false, viewport = { width: 1400, height: 900 } } = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'de-DE', colorScheme: dunkel ? 'dark' : 'light', reducedMotion: reduziert ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(([n, d]) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ theme: d ? 'dark' : 'light' }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
      boards: [{ id: 'x', name: 'Workshop', edges: [], drawings: [], comments: [], nodes: [n] }],
      spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['x'] }] }], activeId: 'x', view: 'board',
      cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false } }));
  }, [karteRoh, dunkel]);
  // rAF-Takte und Änderungen an Blasen/Formen mitzählen (für „Ruhe")
  await ctx.addInitScript(() => {
    const s = { raf: 0, mut: 0, rafMs: 0 };
    window.__m591 = s;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => { s.raf += 1; return orig((t) => { const a = performance.now(); try { f(t); } finally { s.rafMs += performance.now() - a; } }); };
    new MutationObserver((ms) => { for (const m of ms) { const c = m.target.classList; if (c && (c.contains('bub-blase') || c.contains('bub-form') || c.contains('bub-hals'))) s.mut += 1; } })
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
  });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.bub-blase', { timeout: 30000 });
  return { ctx, P };
}
/** Warten, bis die Bühne ruht: keine Änderung an Blasen und Formen über `ms` */
async function ruhe(P, ms = 700, max = 12000) {
  const t0 = Date.now();
  let vorher = await P.evaluate(() => window.__m591.mut);
  while (Date.now() - t0 < max) {
    await P.waitForTimeout(ms);
    const jetzt = await P.evaluate(() => window.__m591.mut);
    if (jetzt === vorher) return true;
    vorher = jetzt;
  }
  return false;
}
/** Farbe eines Bildpunkts (Mittel über 3×3) — gezeichnet, wie es der Nutzer sieht */
async function pixel(P, x, y) {
  const b = await P.screenshot({ clip: { x: Math.round(x) - 1, y: Math.round(y) - 1, width: 3, height: 3 } });
  return P.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data; const s = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n += 1; }
    return s.map((v) => Math.round(v / n));
  }, b.toString('base64'));
}
const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Sättigung (HSL) und Farbton (Grad) eines RGB */
const hsl = ([r, g, b]) => {
  const R = r / 255; const G = g / 255; const B = b / 255; const mx = Math.max(R, G, B); const mn = Math.min(R, G, B); const l = (mx + mn) / 2;
  const d = mx - mn; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0; if (d) h = mx === R ? 60 * (((G - B) / d) % 6) : mx === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4);
  return { h: (h + 360) % 360, s, l };
};
/** Mitte und Radius einer Blase auf dem Bildschirm */
const blase = (P, text) => P.evaluate((t) => {
  const e = [...document.querySelectorAll('.bub-blase')].find((x) => x.querySelector('.bub-text')?.textContent === t);
  if (!e) return null;
  const r = e.getBoundingClientRect(); const bu = document.querySelector('.bub-buehne');
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2, id: e.dataset.id, farbe: e.dataset.farbe ?? null, s: bu.getBoundingClientRect().width / bu.offsetWidth };
}, text);
/** Zeiger in kleinen Schritten bewegen (Bild für Bild) */
async function zug(P, von, zu, n = 30, warte = 20) {
  for (let i = 1; i <= n; i++) { await P.mouse.move(von.x + (zu.x - von.x) * i / n, von.y + (zu.y - von.y) * i / n); await P.waitForTimeout(warte); }
}
/** Hintergrund der Bühne an einer leeren Stelle */
const grund = async (P) => {
  const p = await P.evaluate(() => {
    const r = document.querySelector('.bub-buehne').getBoundingClientRect();
    for (let y = r.top + 20; y < r.bottom - 20; y += 13) for (let x = r.left + 20; x < r.right - 20; x += 13) {
      const el = document.elementFromPoint(x, y); if (el?.classList.contains('bub-buehne')) return [x, y];
    }
    return null;
  });
  return pixel(P, p[0], p[1]);
};

// ══ A  Text ════════════════════════════════════════════════════════════
if (will('A')) {
  console.log('A  Text');
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
  await ruhe(P);
  const a = await P.evaluate((texte) => {
    const aus = [];
    for (const e of document.querySelectorAll('.bub-blase')) {
      const tx = e.querySelector('.bub-text'); const voll = tx.textContent;
      const zeilen = [...tx.querySelectorAll('.bub-z')];
      const fs = parseFloat(getComputedStyle(e).fontSize);
      // eine Zeile = ein Zeilenkasten (der Browser bricht innerhalb einer gesetzten Zeile nicht um)
      const kaesten = zeilen.map((z) => { const r = document.createRange(); r.selectNodeContents(z.firstChild ?? z); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size; });
      // keine Zeile ragt seitlich über den Kreis hinaus (auf der Höhe ihrer Mitte, 2 Punkte Spiel)
      const eb = e.getBoundingClientRect(); const mx = eb.left + eb.width / 2; const my = eb.top + eb.height / 2; const rr = eb.width / 2;
      const ueber = zeilen.filter((z) => { const q = z.getBoundingClientRect(); const dy = (q.top + q.bottom) / 2 - my; const halb = Math.sqrt(Math.max(0, rr * rr - dy * dy)); return q.left < mx - halb - 2 || q.right > mx + halb + 2; }).map((z) => z.textContent);
      // jede Zeile endet an einer Wortgrenze: Zeichen danach im ganzen Text ist ein Leerzeichen oder davor ein Strich
      let pos = 0; const brueche = [];
      const sichtbar = zeilen.map((z) => [...z.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''));
      for (let i = 0; i < sichtbar.length - 1; i++) {
        const ende = voll.indexOf(sichtbar[i], pos) + sichtbar[i].length;
        const danach = voll[ende]; const davor = voll[ende - 1];
        if (!(danach === ' ' || /[-–]/.test(davor))) brueche.push(`${sichtbar[i]}|${sichtbar[i + 1]}`);
        pos = ende;
      }
      const gekuerzt = !!tx.querySelector('.bub-z.ende');
      aus.push({ text: voll, original: texte.includes(voll), zeilen: sichtbar, fs, kaesten, ueber, brueche, gekuerzt, hyphens: getComputedStyle(tx).hyphens });
    }
    return aus;
  }, Object.values(TEXTE).map(([t]) => t));
  pruefe('A1 jede Blase hat gesetzte Zeilen, ihr Text ist unverändert (kein eingefügter Strich)', a.length === 12 && a.every((b) => b.zeilen.length >= 1 && b.original), a.map((b) => [b.text, b.zeilen]));
  pruefe('A2 jede Zeile endet an einer Wortgrenze (oder hinter einem Bindestrich aus dem Text)', a.every((b) => b.brueche.length === 0), a.filter((b) => b.brueche.length).map((b) => [b.text, b.brueche]));
  pruefe('A3 Schaufenster, Lichtplanung, Markenfarben, Empfangstresen stehen ganz in einer Zeile', ['Schaufenster', 'Lichtplanung', 'Markenfarben', 'Empfangstresen'].every((t) => a.find((b) => b.text === t)?.zeilen.length === 1), a.filter((b) => /Schau|Licht|Marken|Empfang/.test(b.text)).map((b) => b.zeilen));
  pruefe('A4 keine gesetzte Zeile bricht noch einmal um, keine läuft über ihre Breite', a.every((b) => b.kaesten.every((n) => n === 1) && b.ueber.length === 0), a.filter((b) => b.ueber.length || b.kaesten.some((n) => n !== 1)).map((b) => [b.text, b.kaesten, b.ueber]));
  pruefe('A5 Schrift mindestens 11 Punkte bei 100 % (berechnet, unabhängig vom Zoom des Boards)', a.every((b) => b.fs >= 10.95), a.map((b) => [b.text.slice(0, 20), b.fs]));
  pruefe('A6 der Browser trennt nichts mehr (hyphens: manual)', a.every((b) => b.hyphens === 'manual'), a.map((b) => b.hyphens));
  const lang = a.find((b) => b.text.startsWith('Vaterlands'));
  pruefe('A7 ein sehr langes Wort endet mit „…" — sein ganzer Text steht weiter im DOM', lang?.gekuerzt && lang.text === 'Vaterlandsliebeleidampfhochhausmuseum', lang);
  const bs = await P.evaluate(() => { const z = [...document.querySelectorAll('.bub-z.ende, .bub-z.kappen')]; return z.map((e) => ({ t: e.textContent, after: getComputedStyle(e, '::after').content, ov: getComputedStyle(e).textOverflow })); });
  pruefe('A8 gekürzte Zeilen zeigen das Auslassungszeichen', bs.length >= 1 && bs.every((b) => b.after.includes('…') || b.ov === 'ellipsis'), bs);
  const bind = a.find((b) => b.text === 'E-Mail-Kampagne vorab');
  pruefe('A9 Bindestrich-Wörter dürfen nur hinter ihrem Strich umbrechen', !!bind && bind.brueche.length === 0, bind);
  if (BILDER) await P.locator('.react-flow__node-bubbles').screenshot({ path: path.join(BILDER, 'm591-text-hell.png') });
  await ctx.close();
}

// ══ B  Farbe ═══════════════════════════════════════════════════════════
const FREIE = ['Eiche geölt', 'Filz', 'Podcast', 'Kostenlose Getränke für alle Besucher am Stand und eine große Verlosung mit tollen Preisen', 'E-Mail-Kampagne vorab'];
if (will('B')) {
  console.log('B  Farbe');
  const farbenVon = (P) => P.evaluate((freie) => freie.map((t) => document.querySelector(`.bub-blase[data-id="${[...document.querySelectorAll('.bub-blase')].find((x) => x.querySelector('.bub-text').textContent === t)?.dataset.id}"]`)?.dataset.farbe ?? null), FREIE);
  const stand = {};
  for (const dunkel of [false, true]) {
    const { ctx, P } = await auf(karte(TEXTE, GRUPPEN), { dunkel });
    await ruhe(P);
    const tons = [];
    for (const t of FREIE) {
      const b = await blase(P, t);
      // ein Punkt unten in der Blase (der Text steht in der Mitte, der Reflex oben links)
      const c = await pixel(P, b.x + b.r * 0.15, b.y + b.r * 0.72);
      tons.push({ t, c, ...hsl(c) });
    }
    const w = dunkel ? 'dunkel' : 'hell';
    pruefe(`B1 freie Ideen sind farbig, nicht grau (${w}: Sättigung ≥ 0,2)`, tons.every((x) => x.s >= 0.2), tons.map((x) => [x.t.slice(0, 12), x.c, x.s.toFixed(2)]));
    const toene = new Set(tons.map((x) => Math.round(x.h / 30)));
    pruefe(`B2 mehrere Farbtöne unter fünf freien Ideen (${w})`, toene.size >= 3, tons.map((x) => Math.round(x.h)));
    const lesbar = await P.evaluate(() => {
      const lum = (r, g, b) => { const k = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b); };
      const rgb = (s) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(s); return m ? [+m[1], +m[2], +m[3]] : null; };
      return [...document.querySelectorAll('.bub-blase[data-farbe]')].map((e) => {
        const f = document.querySelector(`.bub-form[data-idee="${e.dataset.id}"]`);
        const a = rgb(getComputedStyle(e).color); const b = rgb(getComputedStyle(f ?? e).backgroundColor);
        const L1 = lum(...a); const L2 = lum(...b);
        return { t: e.textContent.slice(0, 14), v: (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) };
      });
    });
    pruefe(`B3 Schrift auf der eigenen Farbe ≥ 4,5:1 (${w})`, lesbar.length >= 5 && lesbar.every((x) => x.v >= 4.5), lesbar);
    const reflex = await P.evaluate(() => { const e = document.querySelector('.bub-blase[data-farbe]'); const s = getComputedStyle(e, '::before'); return { bild: s.backgroundImage, w: parseFloat(s.width) }; });
    pruefe(`B4 ein Lichtreflex liegt oben links auf der Blase (${w})`, /radial-gradient/.test(reflex.bild) && reflex.w > 4, reflex);
    stand[w] = await farbenVon(P);
    if (!dunkel) {
      await P.reload({ waitUntil: 'networkidle' }); await P.waitForSelector('.bub-blase');
      const neu = await farbenVon(P);
      pruefe('B5 je Idee dieselbe Farbe nach dem Neuladen', JSON.stringify(neu) === JSON.stringify(stand.hell), [neu, stand.hell]);
    }
    if (BILDER) await P.locator('.react-flow__node-bubbles').screenshot({ path: path.join(BILDER, `m591-farbe-${w}.png`) });
    await ctx.close();
  }
  pruefe('B6 dieselbe Farbe auf einem zweiten Gerät (hier: im dunklen Thema, frisch geöffnet)', JSON.stringify(stand.hell) === JSON.stringify(stand.dunkel) && stand.hell.every(Boolean), stand);
  // Gruppenfarben bleiben unterscheidbar: Blasen zweier Gruppen tragen verschiedene Farben
  const { ctx, P } = await auf(karte(TEXTE, GRUPPEN));
  await ruhe(P);
  const g = await P.evaluate(() => ['g1', 'g2'].map((gid) => getComputedStyle(document.querySelector(`.bub-blase[data-gruppe="${gid}"]`)).backgroundColor));
  pruefe('B7 Gruppen behalten ihre eigenen Farben', g[0] !== g[1] && g.every((x) => x && x !== 'rgba(0, 0, 0, 0)'), g);
  await ctx.close();
}

// ══ C  Flüssig ═════════════════════════════════════════════════════════
const FREI3 = { i7: ['Eiche geölt'], i8: ['Filz'], i9: ['Podcast'], i1: ['Messestand', 'g1'], i2: ['Lounge', 'g1'], i3: ['Markenfarben', 'g1'] };
async function haelsTest({ dunkel = false, reduziert = false } = {}) {
  const { ctx, P } = await auf(karte(FREI3, { g1: GRUPPEN.g1 }), { dunkel, reduziert });
  await ruhe(P);
  // zwei freie Ideen mit verschiedenen Farben
  const kand = [];
  for (const t of ['Eiche geölt', 'Filz', 'Podcast']) kand.push({ t, ...(await blase(P, t)) });
  let A = kand[0]; let B = kand[1];
  for (const x of kand) for (const y of kand) if (x !== y && x.farbe !== y.farbe) { A = x; B = y; }
  const bg = await grund(P);
  /** Hals-Scheiben (mit Größe) — mit `bei`: nur die, deren Mitte näher als `r` an diesem Punkt liegt (der Hals zwischen A und B) */
  const halsDa = (bei) => P.evaluate((b) => [...document.querySelectorAll('.bub-hals')].filter((e) => {
    if (!(parseFloat(e.style.width) > 1)) return false;
    if (!b) return true;
    const q = e.getBoundingClientRect(); return Math.hypot(q.left + q.width / 2 - b.x, q.top + q.height / 2 - b.y) < b.r;
  }).length, bei ?? null);
  const mitteZwischen = (a, b) => { const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy); const lx = a.x + dx / d * a.r; const ly = a.y + dy / d * a.r; const rx = b.x - dx / d * b.r; const ry = b.y - dy / d * b.r; return { x: (lx + rx) / 2, y: (ly + ry) / 2, luecke: d - a.r - b.r }; };
  // A greifen und auf Abstand zu B bringen (deutlich außerhalb der Reichweite)
  await P.mouse.move(A.x, A.y); await P.mouse.down();
  const u = { x: (B.x - A.x) / Math.hypot(B.x - A.x, B.y - A.y), y: (B.y - A.y) / Math.hypot(B.x - A.x, B.y - A.y) };
  const stelle = (luecke) => ({ x: B.x - u.x * (B.r + A.r + luecke), y: B.y - u.y * (B.r + A.r + luecke) });
  const fern = stelle(A.s * 120);
  await zug(P, A, fern, 25);
  await P.waitForTimeout(350);
  let a1 = await blase(P, A.t); let b1 = await blase(P, B.t);
  let m = mitteZwischen(a1, b1);
  const vorher = { px: await pixel(P, m.x, m.y), luecke: m.luecke, hals: await halsDa({ x: m.x, y: m.y, r: Math.max(20, m.luecke / 2) }) };
  // heran bis kurz vor die Berührung
  await zug(P, fern, stelle(A.s * 6), 30, 25);
  await P.waitForTimeout(450);
  a1 = await blase(P, A.t); b1 = await blase(P, B.t); m = mitteZwischen(a1, b1);
  const nah = { px: await pixel(P, m.x, m.y), luecke: m.luecke, hals: await halsDa() };
  // Farbverlauf an der Naht: Punkte auf der Linie von A nach B (von der Mitte der einen bis zur Mitte der anderen)
  const naht = [];
  for (const f of [0.05, 0.3, 0.5, 0.7, 0.95]) naht.push(await pixel(P, a1.x + (b1.x - a1.x) * f + (b1.y - a1.y) / Math.hypot(b1.x - a1.x, b1.y - a1.y) * a1.r * 0.62, a1.y + (b1.y - a1.y) * f - (b1.x - a1.x) / Math.hypot(b1.x - a1.x, b1.y - a1.y) * a1.r * 0.62));
  const imZug = await P.evaluate(() => [...document.querySelectorAll('.bub-form')].some((e) => /scale\(/.test(e.style.transform)));
  if (BILDER) await P.screenshot({ path: path.join(BILDER, `m591-hals-${dunkel ? 'dunkel' : 'hell'}${reduziert ? '-ruhig' : ''}.png`) });
  // wieder weg — weit
  const weit = stelle(A.s * 170);
  await zug(P, stelle(A.s * 6), weit, 40, 25);
  await P.waitForTimeout(500);
  a1 = await blase(P, A.t); b1 = await blase(P, B.t); m = mitteZwischen(a1, b1);
  const danach = { px: await pixel(P, m.x, m.y), luecke: m.luecke, hals: await halsDa() };
  await P.mouse.up();
  const still = await ruhe(P);
  const ende = await P.evaluate(() => ({ scale: [...document.querySelectorAll('.bub-form, .bub-blase')].filter((e) => /scale\(/.test(e.style.transform)).length, hals: [...document.querySelectorAll('.bub-hals')].filter((e) => parseFloat(e.style.width) > 0).length }));
  const raf0 = await P.evaluate(() => window.__m591.raf); await P.waitForTimeout(1200); const raf1 = await P.evaluate(() => window.__m591.raf);
  await ctx.close();
  return { bg, vorher, nah, danach, naht, imZug, still, ende, raf: raf1 - raf0, A: A.t, B: B.t };
}
if (will('C')) {
  for (const dunkel of [false, true]) {
    const w = dunkel ? 'dunkel' : 'hell';
    console.log(`C  Flüssig (${w})`);
    const h = await haelsTest({ dunkel });
    pruefe(`C1 vorher Abstand: zwischen beiden Tropfen ist Grund, kein Hals (${w})`, abstand(h.vorher.px, h.bg) < 18 && h.vorher.hals === 0, h.vorher);
    pruefe(`C2 beim Annähern entsteht eine Brücke: zwischen beiden ist Fläche, der Hals ist da (${w})`, abstand(h.nah.px, h.bg) > 25 && h.nah.hals > 0, { ...h.nah, bg: h.bg });
    // Farbverlauf: der Punkt in der Mitte liegt farblich zwischen den Enden (nicht gleich einem der beiden)
    const [p0, , pm, , p1] = h.naht;
    const zwischen = abstand(p0, p1) > 12 && abstand(pm, p0) > 4 && abstand(pm, p1) > 4 && abstand(pm, p0) + abstand(pm, p1) < abstand(p0, p1) * 1.6;
    pruefe(`C3 an der Naht läuft die Farbe von der einen in die andere (${w})`, zwischen, h.naht);
    pruefe(`C4 eine gezogene Blase verformt sich (Gelee) (${w})`, h.imZug, h.imZug);
    pruefe(`C5 weggezogen reißt der Hals: wieder Grund dazwischen, keine Hals-Scheibe (${w})`, abstand(h.danach.px, h.bg) < 18 && h.danach.hals === 0, h.danach);
    pruefe(`C6 danach Ruhe: keine Verformung, kein Hals, keine Änderung (${w})`, h.still && h.ende.scale === 0 && h.ende.hals === 0, h.ende);
    pruefe(`C7 im Leerlauf kein rAF-Takt (${w}, über 1,2 s: ${h.raf})`, h.raf <= 2, h.raf);
  }
}

// ══ D  Bewegung reduzieren ═════════════════════════════════════════════
if (will('D')) {
  console.log('D  Bewegung reduzieren');
  const h = await haelsTest({ reduziert: true });
  pruefe('D1 kein Hals beim Annähern', h.nah.hals === 0, h.nah);
  pruefe('D2 keine Verformung beim Ziehen', !h.imZug, h.imZug);
  pruefe('D3 Ruhe danach', h.still && h.ende.scale === 0, h.ende);
}

// ══ E  Leistung ════════════════════════════════════════════════════════
if (will('E')) {
  console.log('E  Leistung (50 Ideen, 4× CPU-Drosselung)');
  const W = ['Kaffee', 'Tee', 'Wasser', 'Saft', 'Kuchen', 'Brezel', 'Obst', 'Salat', 'Suppe', 'Pizza'];
  const viele = {};
  for (let i = 0; i < 50; i++) viele[`v${i}`] = [`${W[i % 10]} ${Math.floor(i / 10) + 1}`, i < 40 ? `g${i % 4}` : null];
  const gr = Object.fromEntries([0, 1, 2, 3].map((i) => [`g${i}`, { name: `Gruppe ${i + 1}`, farbe: i, t: T0 }]));
  const k = karte(viele, gr); k.width = 1100; k.height = 760;
  const { ctx, P } = await auf(k, { viewport: { width: 1440, height: 900 } });
  await ruhe(P, 700, 15000);
  const cdp = await ctx.newCDPSession(P);
  await cdp.send('Performance.enable');
  const RATE = Number(process.env.M591_DROSSEL || 4);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  const b = await blase(P, 'Kaffee 5');
  await P.evaluate(() => {
    const s = (window.__m591f = { t: [], an: true });
    const lauf = (t) => { if (!s.an) return; s.t.push(t); requestAnimationFrame(lauf); };
    requestAnimationFrame(lauf);
  });
  const metrik = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await P.mouse.move(b.x, b.y); await P.mouse.down();
  const m0 = await metrik();
  const z0 = await P.evaluate(() => ({ ms: window.__m591.rafMs, mut: window.__m591.mut }));
  const t0 = Date.now(); let i = 0;
  while (Date.now() - t0 < 3000) { i += 1; await P.mouse.move(b.x + Math.sin(i / 6) * 160, b.y + Math.cos(i / 9) * 110); await P.waitForTimeout(16); }
  const m1 = await metrik();
  const z1 = await P.evaluate(() => ({ ms: window.__m591.rafMs, mut: window.__m591.mut }));
  await P.mouse.up();
  const f = await P.evaluate(() => { const s = window.__m591f; s.an = false; const d = s.t.slice(1).map((t, i) => t - s.t[i]).sort((a, b) => a - b); return { n: d.length, median: d[Math.floor(d.length / 2)], p90: d[Math.floor(d.length * 0.9)], fps: (d.length / (s.t.at(-1) - s.t[0])) * 1000 }; });
  // Rechenzeit der Seite je Bild (Skript, Stil, Layout) — das, was die App selbst kostet; das Zeichnen des Filters
  // übernimmt in echten Browsern die Grafikkarte (hier im Kopflos-Chromium rechnet es die CPU, daher die geringe Bildrate)
  const je = (k) => ((m1[k] - m0[k]) * 1000) / Math.max(1, f.n);
  f.raf = (z1.ms - z0.ms) / Math.max(1, f.n); f.mut = (z1.mut - z0.mut) / Math.max(1, f.n); f.stile = (m1.RecalcStyleCount - m0.RecalcStyleCount) / Math.max(1, f.n);
  f.skript = je('ScriptDuration'); f.stil = je('RecalcStyleDuration'); f.layout = je('LayoutDuration'); f.aufgabe = je('TaskDuration');
  console.log(`     ${RATE}× Drosselung: Bilder ${f.n}, Median ${f.median?.toFixed(1)} ms, p90 ${f.p90?.toFixed(1)} ms, ${f.fps?.toFixed(1)} Bilder/s; je Bild Skript ${f.skript.toFixed(1)} ms, Stil ${f.stil.toFixed(1)} ms, Layout ${f.layout.toFixed(1)} ms, Aufgaben ${f.aufgabe.toFixed(1)} ms; rAF ${f.raf.toFixed(1)} ms, Änderungen ${f.mut.toFixed(0)}, Stilrechnungen ${f.stile.toFixed(1)}`);
  pruefe('E1 beim Ziehen: Rechenzeit der Karte (rAF) unter 60 ms je Bild, kaum erzwungene Stilrechnungen (4× gedrosselt)', f.raf < 60 * (RATE / 4) && f.stile <= 3, f);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const still = await ruhe(P, 800, 15000);
  const raf0 = await P.evaluate(() => window.__m591.raf); await P.waitForTimeout(1200); const raf1 = await P.evaluate(() => window.__m591.raf);
  pruefe('E2 danach kommt die Bühne zur Ruhe, kein rAF-Takt', still && raf1 - raf0 <= 2, raf1 - raf0);
  await ctx.close();
}

// ══ H  Hilfe, Datei ════════════════════════════════════════════════════
if (will('H')) {
  console.log('H  Hilfe, Datei');
  const quelle = (p) => readFileSync(path.join(__repo, p), 'utf8');
  pruefe('H1 Hilfe nennt M591 – deutsch und englisch', quelle('src/components/HelpOverlay.tsx').includes('(M591)') && quelle('src/components/HelpOverlayEn.tsx').includes('(M591)'));
  pruefe('H2 Meilenstein-Datei', existsSync(path.join(__repo, 'docs/meilensteine/M591-bubbles-schoener.md')));
  pruefe('H3 Farben als Tokens (hell und dunkel)', (quelle('src/styles/00-tokens.css').match(/--bub-frei-1:/g) ?? []).length === 2);
}
pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));
await browser.close(); app.close();
console.log(`\nM591: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
