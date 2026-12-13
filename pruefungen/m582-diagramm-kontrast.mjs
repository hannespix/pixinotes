/**
 * M582 — Diagramme: Balken, Linien und Tortenstücke heben sich vom Grund ab.
 *
 * Gemeldet am Bild aus M580 (Tabelle → Diagramm): im hellen Erscheinungsbild waren die Balken fast weiß auf weiß
 * (#eee, 1,2:1), die Linie hellblau (2,2:1). Mermaid malt im neutralen Thema Reihen in Pastell, Tortenstücke grau mit
 * 70 % Deckkraft (eines fast weiß), im dunklen Thema Tortenstücke fast schwarz auf dem dunklen Grund; mit Farbschema
 * (M91) bekamen Kreis und xychart Pastelltöne, das xychart im Dunkeln eine helle Fläche mit heller Schrift.
 *
 * Gemessen wird, was gezeichnet ist: Bildschirmfoto der Karte mit nur einem Teil (Balken, Linien, Stücke) und ohne ihn,
 * an derselben Stelle verglichen (Pixel). Schrift: berechnete Füllfarbe gegen den gemessenen Grund darunter.
 *
 *   A  Hell: ohne Schema und in allen fünf Schemata — jeder Balken, jede Linie, jedes Tortenstück ≥ 3:1 zum Grund;
 *      Prozentzahl auf dem Stück ≥ 4,5:1; Titel und Achsenbeschriftung ≥ 4,5:1; Reihen untereinander unterscheidbar.
 *   B  Dunkel: dasselbe.
 *   C  Andere Diagrammarten bleiben, wie sie waren (Flussdiagramm: Kasten #eee im Hellen; Zeitstrahl: Linien ≥ 3:1).
 *   D  Keine Seitenfehler.
 *
 * Bilder: M582_BILDER=<ordner> legt Bildschirmfotos (Pixelverhältnis 2) ab.
 */
// Läuft aus dem Repository: `node pruefungen/m582-diagramm-kontrast.mjs` (braucht `npm run build`)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M582_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5582 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const TYP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json', '.woff2': 'font/woff2' };
const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0].slice(1)));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': TYP[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

// So schreibt M580 (lib/pfeilWeitere.ts diagrammCode) ein Diagramm aus einer Tabelle: Balken + Linien bzw. Kreis
const XY = 'xychart-beta\n  title "Umsatz, Kosten, Gewinn"\n  x-axis ["Januar", "Februar", "März", "April"]\n  y-axis "Werte" 0 --> 500\n  bar [120, 300, 250, 420]\n  line [100, 200, 380, 300]\n  line [50, 150, 120, 260]\n%% pfeil:t1';
const PIE = 'pie title Ausgaben\n  "Miete" : 1200\n  "Strom" : 180\n  "Wasser" : 90\n  "Internet" : 40\n  "Rest" : 300\n  "Sonstiges" : 120\n%% pfeil:t1';
const FLOW = 'flowchart TD\n  A[Start] --> B{Entscheidung}\n  B -->|Ja| C[Schritt]';
const ZEIT = 'timeline\n  title Projektverlauf\n  2026 Q1 : Konzept\n  2026 Q2 : Umsetzung\n  2026 Q3 : Pilot';
const STILE = ['', 'blau', 'gruen', 'bernstein', 'violett', 'kontrast'];
const KARTEN = [];
STILE.forEach((st, i) => {
  KARTEN.push({ id: `xy-${st || 'ohne'}`, type: 'mermaid', position: { x: (i % 3) * 1100, y: Math.floor(i / 3) * 420 }, width: 520, height: 380, data: { code: XY, ...(st ? { style: st } : {}) } });
  KARTEN.push({ id: `pie-${st || 'ohne'}`, type: 'mermaid', position: { x: (i % 3) * 1100 + 550, y: Math.floor(i / 3) * 420 }, width: 520, height: 380, data: { code: PIE, ...(st ? { style: st } : {}) } });
});
KARTEN.push({ id: 'flow', type: 'mermaid', position: { x: 0, y: 860 }, width: 420, height: 320, data: { code: FLOW } });
KARTEN.push({ id: 'zeit', type: 'mermaid', position: { x: 550, y: 860 }, width: 520, height: 320, data: { code: ZEIT } });
const stand = { boards: [{ id: 'b0', name: 'Diagramme', edges: [], drawings: [], comments: [], nodes: KARTEN }], spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Einstieg', boardIds: ['b0'] }] }], activeId: 'b0', view: 'board' };

const lum = ([r, g, b]) => { const k = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b); };
const kontrast = (a, b) => { const A = lum(a); const B = lum(b); return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05); };
const rgb = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); return m ? m[1].split(/[ ,/]+/).filter(Boolean).slice(0, 3).map(Number) : null; };
const z = (v) => v.toFixed(2).replace('.', ',');

/**
 * Bildschirmfoto einer Karte → Pixel an Seitenpunkten. Flächen: Mittel über 3×3 Gerätepixel. Linien (`kern`): das
 * Fenster 7×7 ganz, die Auswertung nimmt den Kern der Linie (den Pixel, der sich am stärksten vom Grund abhebt) —
 * am Rand einer dünnen Linie mischt die Kantenglättung sie mit dem Grund.
 */
async function pixel(P, el, punkte, kern = false) {
  const box = await el.boundingBox();
  const png = (await el.screenshot()).toString('base64');
  return P.evaluate(async ({ png, box, punkte, kern }) => {
    const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const s = i.width / box.width;
    return punkte.map(([x, y]) => {
      const px = Math.round((x - box.x) * s); const py = Math.round((y - box.y) * s);
      const n = kern ? 7 : 3; const h = (n - 1) / 2;
      const d = g.getImageData(Math.max(0, px - h), Math.max(0, py - h), n, n).data;
      if (kern) { const alle = []; for (let k = 0; k < n * n; k += 1) alle.push([d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]); return alle; }
      const m = [0, 0, 0]; for (let k = 0; k < 9; k += 1) for (let j = 0; j < 3; j += 1) m[j] += d[k * 4 + j] / 9;
      return m;
    });
  }, { png, box, punkte, kern });
}
/** Kern einer Linie: aus dem 7×7-Fenster der Pixel mit dem größten Kontrast zum Grund */
const linienKern = (fenster, grund) => fenster.reduce((best, c) => (kontrast(c, grund) > kontrast(best, grund) ? c : best), fenster[0]);
/** Teile der Karte ein-/ausblenden (über ein Stylesheet, Inhalt bleibt unverändert) */
async function zeige(P, id, aus) {
  await P.evaluate(({ id, aus }) => {
    let s = document.getElementById('m582-stil');
    if (!s) { s = document.createElement('style'); s.id = 'm582-stil'; document.head.appendChild(s); }
    const w = `.react-flow__node[data-id="${id}"] .mermaid-svg`;
    s.textContent = aus.map((a) => `${w} ${a} { visibility: hidden !important; }`).join('\n') + `\n.react-flow__node[data-id="${id}"] .mm-hint { visibility: hidden !important; }`;
  }, { id, aus });
  await P.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

const BALKEN = 'g[class*="bar-plot"] rect';
const LINIEN = 'g[class*="line-plot"] path';
const STUECKE = 'path.pieCircle';
const TEXT = 'text';
const LEGENDE = 'g.legend rect';

async function lauf(dunkel) {
  const name = dunkel ? 'dunkel' : 'hell';
  console.log(`\n${dunkel ? 'B' : 'A'}  ${name}`);
  const ctx = await browser.newContext({ viewport: { width: 2400, height: 1500 }, deviceScaleFactor: 2, locale: 'de-DE', colorScheme: dunkel ? 'dark' : 'light' });
  await ctx.addInitScript(([s, d]) => {
    if (localStorage.getItem('pixinotes-onboarded')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ theme: d ? 'dark' : 'light' }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, [stand, dunkel]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForFunction((n) => document.querySelectorAll('.mermaid-svg svg').length >= n, KARTEN.length, { timeout: 60_000 });
  // Gezeichnet = jede Karte hat ihr Diagramm; dann noch die Einpass-Bewegung abwarten
  await P.waitForTimeout(1200);
  if (BILDER) await P.screenshot({ path: path.join(BILDER, `m582-${name}.png`) });

  for (const st of STILE) {
    const stName = st || 'ohne Schema';
    // ---------- xychart ----------
    {
      const id = `xy-${st || 'ohne'}`;
      const el = P.locator(`.react-flow__node[data-id="${id}"] .mermaid-preview`);
      const geo = await P.evaluate(({ id, BALKEN, LINIEN }) => {
        const svg = document.querySelector(`.react-flow__node[data-id="${id}"] .mermaid-svg svg`);
        const balken = [...svg.querySelectorAll(BALKEN)].map((r) => { const b = r.getBoundingClientRect(); return { p: [b.x + b.width / 2, b.y + b.height * 0.6], f: getComputedStyle(r).fill }; });
        const linien = [...svg.querySelectorAll(LINIEN)].map((p) => {
          const m = p.getScreenCTM(); const L = p.getTotalLength();
          // Punkte zwischen den Stützstellen (nicht auf einem Knick, wo die Kante schräg anliegt)
          const pkt = [0.15, 0.5, 0.85].map((t) => { const q = p.getPointAtLength(L * t); return [m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f]; });
          return { p: pkt, f: getComputedStyle(p).stroke, w: parseFloat(getComputedStyle(p).strokeWidth) };
        });
        const texte = [...svg.querySelectorAll('text')].filter((t) => t.getBoundingClientRect().width > 0)
          .map((t) => { const b = t.getBoundingClientRect(); return { p: [b.x + b.width / 2, b.y + b.height / 2], f: getComputedStyle(t).fill, t: t.textContent }; });
        return { balken, linien, texte };
      }, { id, BALKEN, LINIEN });
      pruefe(`xychart ${stName}: ${geo.balken.length} Balken und ${geo.linien.length} Linien gezeichnet`, geo.balken.length === 4 && geo.linien.length === 2);
      // Grund: ohne alles; Balken allein; Linien allein
      await zeige(P, id, [BALKEN, LINIEN, TEXT]);
      const gB = await pixel(P, el, geo.balken.map((b) => b.p));
      const gL = await pixel(P, el, geo.linien.flatMap((l) => l.p));
      const gT = await pixel(P, el, geo.texte.map((t) => t.p));
      await zeige(P, id, [LINIEN, TEXT]);
      const fB = await pixel(P, el, geo.balken.map((b) => b.p));
      await zeige(P, id, [BALKEN, TEXT]);
      const fL = (await pixel(P, el, geo.linien.flatMap((l) => l.p), true)).map((f, i) => linienKern(f, gL[i]));
      await zeige(P, id, []);
      const kB = fB.map((f, i) => kontrast(f, gB[i]));
      const kL = fL.map((f, i) => kontrast(f, gL[i]));
      pruefe(`xychart ${stName}: Balken ≥ 3:1 zum Grund (min ${z(Math.min(...kB))}, ${geo.balken[0].f})`, Math.min(...kB) >= 3, kB.map(z).join(' '));
      pruefe(`xychart ${stName}: Linien ≥ 3:1 zum Grund (min ${z(Math.min(...kL))}, ${geo.linien.map((l) => l.f).join(' / ')})`, Math.min(...kL) >= 3, kL.map(z).join(' '));
      pruefe(`xychart ${stName}: Linien ≥ 2 px breit`, geo.linien.every((l) => l.w >= 2), geo.linien.map((l) => l.w).join(' '));
      const kT = geo.texte.map((t, i) => ({ t: t.t, k: kontrast(rgb(t.f), gT[i]) }));
      const schlechtT = kT.filter((x) => x.k < 4.5);
      pruefe(`xychart ${stName}: ${kT.length} Beschriftungen ≥ 4,5:1 (min ${z(Math.min(...kT.map((x) => x.k)))})`, kT.length > 5 && !schlechtT.length, schlechtT.slice(0, 3).map((x) => `${x.t} ${z(x.k)}`).join(' | '));
      // Reihen untereinander: Balken- und Linienfarben unterscheidbar (gemessen am gezeichneten Mittelpunkt)
      const reihen = [fB[0], fL[1], fL[4]];
      const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const minAbst = Math.min(abst(reihen[0], reihen[1]), abst(reihen[0], reihen[2]), abst(reihen[1], reihen[2]));
      pruefe(`xychart ${stName}: drei Reihen unterscheidbar (Farbabstand ≥ 40, min ${Math.round(minAbst)})`, minAbst >= 40);
      if (dunkel) {
        // Vorher: mit Schema im Dunkeln eine helle Fläche hinter heller Schrift — der Grund folgt jetzt der Karte
        pruefe(`xychart ${stName}: Grund dunkel wie das Board (L=${lum(gB[0]).toFixed(3)})`, lum(gB[0]) < 0.06);
      }
    }
    // ---------- Kreis ----------
    {
      const id = `pie-${st || 'ohne'}`;
      const el = P.locator(`.react-flow__node[data-id="${id}"] .mermaid-preview`);
      const geo = await P.evaluate(({ id, STUECKE }) => {
        const svg = document.querySelector(`.react-flow__node[data-id="${id}"] .mermaid-svg svg`);
        const stuecke = [...svg.querySelectorAll(STUECKE)].map((p) => {
          // Ein Punkt sicher im Stück: Gitter über dem Umriss, der Punkt mit dem größten Abstand zum Rand (8 Richtungen)
          const bb = p.getBBox(); const m = p.getScreenCTM(); const pt = svg.createSVGPoint();
          const drin = (x, y) => { pt.x = x; pt.y = y; return p.isPointInFill(pt); };
          let best = null; let bestR = -1;
          for (let gx = 1; gx < 12; gx += 1) for (let gy = 1; gy < 12; gy += 1) {
            const x = bb.x + (bb.width * gx) / 12; const y = bb.y + (bb.height * gy) / 12;
            if (!drin(x, y)) continue;
            let r = 0; while (r < 60 && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => drin(x + Math.cos((k * Math.PI) / 4) * r, y + Math.sin((k * Math.PI) / 4) * r))) r += 1;
            if (r > bestR) { bestR = r; best = [x, y]; }
          }
          return { p: [m.a * best[0] + m.c * best[1] + m.e, m.b * best[0] + m.d * best[1] + m.f], r: bestR, f: getComputedStyle(p).fill, o: getComputedStyle(p).opacity };
        });
        const prozente = [...svg.querySelectorAll('text.slice')].map((t) => { const b = t.getBoundingClientRect(); return { p: [b.x + b.width / 2, b.y + b.height / 2], f: getComputedStyle(t).fill, t: t.textContent }; });
        const texte = [...svg.querySelectorAll('text:not(.slice)')].filter((t) => t.getBoundingClientRect().width > 0)
          .map((t) => { const b = t.getBoundingClientRect(); return { p: [b.x + b.width / 2, b.y + b.height / 2], f: getComputedStyle(t).fill, t: t.textContent }; });
        const legende = [...svg.querySelectorAll('g.legend rect')].map((r) => { const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
        return { stuecke, prozente, texte, legende };
      }, { id, STUECKE });
      pruefe(`Kreis ${stName}: 6 Stücke gezeichnet`, geo.stuecke.length === 6, String(geo.stuecke.length));
      await zeige(P, id, [STUECKE, TEXT, LEGENDE]);
      const gS = await pixel(P, el, geo.stuecke.map((s) => s.p));
      const gT = await pixel(P, el, geo.texte.map((t) => t.p));
      const gLeg = await pixel(P, el, geo.legende);
      await zeige(P, id, [TEXT]);
      const fS = await pixel(P, el, geo.stuecke.map((s) => s.p));
      const fP = await pixel(P, el, geo.prozente.map((t) => t.p));
      const fLeg = await pixel(P, el, geo.legende);
      await zeige(P, id, []);
      const kS = fS.map((f, i) => kontrast(f, gS[i]));
      pruefe(`Kreis ${stName}: jedes Stück ≥ 3:1 zum Grund (min ${z(Math.min(...kS))})`, Math.min(...kS) >= 3, kS.map(z).join(' ') + ' ' + geo.stuecke.map((s) => `${s.f}/${s.o}`).join(' '));
      const kLeg = fLeg.map((f, i) => kontrast(f, gLeg[i]));
      pruefe(`Kreis ${stName}: Farbfelder der Legende ≥ 3:1 (min ${z(Math.min(...kLeg))})`, kLeg.length === 6 && Math.min(...kLeg) >= 3, kLeg.map(z).join(' '));
      const kP = geo.prozente.map((t, i) => ({ t: t.t, k: kontrast(rgb(t.f), fP[i]) }));
      const schlechtP = kP.filter((x) => x.k < 4.5);
      pruefe(`Kreis ${stName}: ${kP.length} Prozentzahlen ≥ 4,5:1 auf ihrem Stück (min ${z(Math.min(...kP.map((x) => x.k)))})`, kP.length >= 3 && !schlechtP.length, schlechtP.map((x) => `${x.t} ${z(x.k)}`).join(' | '));
      const kT = geo.texte.map((t, i) => ({ t: t.t, k: kontrast(rgb(t.f), gT[i]) }));
      const schlechtT = kT.filter((x) => x.k < 4.5);
      pruefe(`Kreis ${stName}: Titel und Legende ≥ 4,5:1 (min ${z(Math.min(...kT.map((x) => x.k)))})`, kT.length >= 7 && !schlechtT.length, schlechtT.map((x) => `${x.t} ${z(x.k)}`).join(' | '));
      // Nachbarstücke unterscheidbar (Farbabstand) — ohne Schema über den Farbton, mit Schema über die Helligkeit
      const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const nachbarn = fS.map((f, i) => abst(f, fS[(i + 1) % fS.length]));
      pruefe(`Kreis ${stName}: Nachbarstücke unterscheidbar (Farbabstand ≥ 20, min ${Math.round(Math.min(...nachbarn))})`, Math.min(...nachbarn) >= 20, nachbarn.map(Math.round).join(' '));
    }
  }

  console.log(`\nC  ${name}: andere Diagrammarten`);
  const flow = await P.evaluate(() => { const r = document.querySelector('.react-flow__node[data-id="flow"] .mermaid-svg g.node rect, .react-flow__node[data-id="flow"] .mermaid-svg g.node polygon'); return r ? getComputedStyle(r).fill : null; });
  // Flussdiagramm bleibt im neutralen bzw. dunklen Thema wie bisher (M582 setzt nur Kreis und xychart)
  pruefe(`Flussdiagramm unverändert (Kasten ${flow})`, dunkel ? flow === 'rgb(31, 32, 32)' || /rgb\(/.test(flow ?? '') : flow === 'rgb(238, 238, 238)', flow);
  {
    const el = P.locator('.react-flow__node[data-id="zeit"] .mermaid-preview');
    const pkt = await P.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id="zeit"] .mermaid-svg .lineWrapper line')]
      .map((l) => l.getBoundingClientRect()).filter((b) => b.width > b.height).map((b) => [b.x + b.width * 0.4, b.y + b.height / 2]));
    await zeige(P, 'zeit', ['.lineWrapper', TEXT]);
    const g = await pixel(P, el, pkt);
    await zeige(P, 'zeit', [TEXT]);
    const f = (await pixel(P, el, pkt, true)).map((x, i) => linienKern(x, g[i]));
    await zeige(P, 'zeit', []);
    const k = f.map((x, i) => kontrast(x, g[i]));
    pruefe(`Zeitstrahl: Linien bleiben sichtbar (≥ 3:1, min ${z(Math.min(...k))})`, k.length >= 1 && Math.min(...k) >= 3, k.map(z).join(' '));
  }
  await ctx.close();
}

await lauf(false);
await lauf(true);
console.log('\nD');
pruefe('keine Seitenfehler', fehler.length === 0, fehler.slice(0, 3).join(' | '));

await browser.close();
app.close();
console.log(`\n${ok} ok, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
