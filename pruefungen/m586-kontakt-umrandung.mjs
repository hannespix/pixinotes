/**
 * M586 — Eine saubere Kontur je Karte (Meldung: „Grafikfehler bei Umrandungen" an der Kontaktkarte).
 *
 * Ursachen, die die Reihe festhält:
 *   - Die Kartenhülle (.react-flow__node) zeichnet die Kontur (Ring aus --card-shadow, Radius --r). Kontakt, Portal
 *     und Rahmen zeichneten darin einen eigenen Rand mit eigenem Radius (--r-lg) — zwei Linien, Ecken versetzt.
 *     Wochenplan, Zeiterfassung, HTML-App (--r-lg) und Protokoll (eckig) passten in den Ecken nicht zum Ring.
 *   - Die Resize-Linien der Auswahl hatten eine sichtbare graue Linie, die seit der breiten Greifzone eine halbe
 *     Zone vor der Kante lag — eckig, knapp außerhalb des Auswahlrahmens.
 *   - Diagramm und Rahmen zeigen die Auswahl mit ihrer eigenen Kontur; direkt nach dem Anklicken (Karte hat den
 *     Fokus) lag trotzdem der solide Auswahlrahmen darum.
 *
 *   A  Alle Kartentypen, hell und dunkel, ruhend und ausgewählt, normaler und weiter Zoom (getComputedStyle):
 *      höchstens eine Kontur an der Kante, keine sichtbare Resize-Linie, genau eine Auswahl-Markierung,
 *      alle an der Kante gemalten Flächen und Linien mit demselben Radius, Auswahlrahmen im Abstand der Notiz.
 *   B  Kontaktkarte voll (Initialen, Firma, zwei Rufnummern, E-Mail, Notiz) und schlank (Name, E-Mail, Pfeil),
 *      dazu die Visitenkarte: im Pixelbild unten an der Kante höchstens eine Linie zwischen Fläche und Board,
 *      ausgewählt außerhalb des Auswahlrahmens keine weitere Linie.
 *   C  Der Auswahlrahmen hebt sich ≥ 3:1 vom Board ab (er ist jetzt die einzige Auswahl-Linie).
 *
 * Aufruf: `node pruefungen/m586-kontakt-umrandung.mjs [A] [B] [C] [--bilder <ordner>]` (gegen einen anderen Build: PN_DIST=…)
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = Number(process.env.M586_PORT ?? 5586 + Number(process.env.PN_PORT_VERSATZ || 0));   // M585: Versatz je Worktree
const ARGS = process.argv.slice(2);
const BILDER = ARGS.includes('--bilder') ? ARGS[ARGS.indexOf('--bilder') + 1] : null;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const NUR = ARGS.filter((a, i) => !a.startsWith('--') && ARGS[i - 1] !== '--bilder').map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 900) : JSON.stringify(info).slice(0, 900)}`); }
};
const app = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  let f = path.join(DIST, p === '/' ? 'index.html' : p.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

/* ───────────── Ein Board mit je einer Karte pro Typ (Beispieldaten erfunden) ───────────── */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/** Visitenkarte: eine kleine echte JPEG-Fläche (kontaktBild lässt nur Bilder durch) — im Browser gezeichnet */
const DATEN = {
  note: { color: 'yellow', blocks: [{ id: 'x', type: 'paragraph', content: 'Notiz' }] },
  email: { subject: 'Angebot', from: 'a@beispiel.de', body: 'Text der Mail' },
  image: { src: PNG, name: 'bild.png' },
  file: { name: 'bericht.pdf', size: 12000, mime: 'application/pdf' },
  kanban: {}, portal: {}, shape: { shape: 'process', text: 'Form' }, mermaid: { code: 'graph TD; A-->B' },
  gantt: {}, calendar: {}, frame: { name: 'Rahmen' }, week: {}, sheet: {}, minutes: {}, time: {},
  htmlapp: { html: '<p>Hallo</p>', name: 'app.html' }, bubbles: {}, fluessig: { text: 'Welle' }, pixi: {}, hund: { rasse: 'mops' },
  kontakt: { name: 'Rico Dettinger', firma: 'Beispiel GmbH', funktion: 'Leiter Einkauf', telefone: [{ art: 'Büro', nummer: '0761 1234' }, { art: 'Mobil', nummer: '0171 2345678' }], emails: ['rico@beispiel.de'], notiz: 'Rückruf am Montag' },
  kontakt2: { name: 'Sebastian Trotter', telefone: [], emails: ['s.trotter@beispiel.de'] },
  kontakt3: { name: 'Clara Wolf', firma: 'Wolf Planung', telefone: [{ nummer: '0761 999' }], emails: ['clara@wolf.de'] },   // + Visitenkarte
};
const TYP = (id) => (id.startsWith('kontakt') ? 'kontakt' : id);
const IDS = Object.keys(DATEN);
const GROESSE = { pixi: [120, 120], hund: [168, 222], bubbles: [380, 380], gantt: [440, 240], calendar: [360, 300], week: [400, 300], time: [400, 320], htmlapp: [360, 280], kanban: [340, 240], sheet: [320, 240], mermaid: [320, 240], frame: [320, 240], portal: [320, 200], minutes: [340, 260], shape: [200, 100] };
const OHNE_HOEHE = new Set(['note', 'email', 'file', 'kontakt', 'kontakt2', 'kontakt3', 'image', 'fluessig']);
function board(vk, ids) {
  const nodes = ids.map((id, i) => {
    const [w, h] = GROESSE[id] ?? [320, 240];
    return { id, type: TYP(id), width: w, ...(OHNE_HOEHE.has(id) ? {} : { height: h, autoFit: false }), position: { x: (i % 6) * 470, y: Math.floor(i / 6) * 420 }, data: id === 'kontakt3' ? { ...DATEN[id], karteVorne: vk } : DATEN[id] };
  });
  const edges = [{ id: 'e1', source: 'note', target: 'kontakt2', type: 'labeled', data: { label: '', kind: 'arrow' } }];
  return { boards: [{ id: 'b1', name: 'Alle Karten', edges, drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false };
}

async function auf(dunkel, skala = 1, ids = IDS) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 3000, height: 1900 }, deviceScaleFactor: skala, colorScheme: dunkel ? 'dark' : 'light' });
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`), (r) => r.fulfill({ status: 404, body: '' }));
  const P0 = await ctx.newPage();
  // Visitenkarte als JPEG im Browser malen (kein Bild im Repo nötig)
  const vk = await P0.evaluate(() => { const c = document.createElement('canvas'); c.width = 170; c.height = 100; const g = c.getContext('2d'); g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 170, 100); g.fillStyle = '#333'; g.font = '14px sans-serif'; g.fillText('Clara Wolf', 12, 30); return c.toDataURL('image/jpeg', 0.8); });
  await P0.close();
  await ctx.addInitScript(([s, d]) => {
    try { if (window !== window.top) return; } catch { return; }
    if (localStorage.getItem('pixinotes-onboarded')) return;
    localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
    localStorage.setItem('pixinotes-bildtext', 'aus'); localStorage.setItem('pixinotes-dokumentsuche', 'aus');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ theme: d ? 'dark' : 'light' }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, [board(vk, ids), dunkel]);
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message.slice(0, 160)));
  await P.goto(`http://localhost:${PORT}/`);
  // alle Typen wirklich da (nachgeladene Karten, kein Platzhalter mehr)
  await P.waitForFunction((ids) => ids.every((id) => {
    const n = document.querySelector(`.react-flow__node[data-id="${id}"]`);
    return n && !n.classList.contains('react-flow__node-default') && !n.querySelector('.karte-laedt');
  }), ids, { timeout: 40000 });
  await P.waitForTimeout(2000);
  return { ctx, P };
}

const zoomVon = (P) => P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);
async function zoomAuf(P, ziel) {
  await P.keyboard.down('Control');
  for (let i = 0; i < 120; i++) {
    const hoch = Math.log2(ziel / await zoomVon(P));
    if (Math.abs(hoch) < 0.01) break;
    await P.mouse.move(1500, 950);
    await P.mouse.wheel(0, -Math.max(-0.25, Math.min(0.25, hoch)) / 0.01);
    await P.waitForTimeout(25);
  }
  await P.keyboard.up('Control');
  await P.waitForTimeout(400);   // --pn-inv und der weite Zoom setzen sich nach dem Ruhen
}
/** Leere Stelle links unten (alle Karten liegen rechts davon und darüber) */
const leerKlick = async (P) => { await P.keyboard.press('Escape'); await P.mouse.click(20, 1880); await P.waitForTimeout(150); };
/** Karte auswählen wie mit der Maus: am Griff (bzw. Rahmen am Titel, Schmuck und weiter Zoom irgendwo auf der Karte) */
async function waehle(P, id, weit) {
  await leerKlick(P);
  const n = P.locator(`.react-flow__node[data-id="${id}"]`);
  const b = await n.boundingBox();
  let x = b.x + b.width / 2; let y = b.y + b.height / 2;
  if (id === 'frame') { const h = await n.locator('.frame-head').boundingBox(); x = h.x + 12; y = h.y + h.height / 2; }
  else if (!weit && !['image', 'pixi', 'hund', 'fluessig', 'shape'].includes(id)) {
    await P.mouse.move(b.x + b.width / 2, b.y + 8); await P.waitForTimeout(120);
    const g = await n.locator('.card-grip').boundingBox();
    if (g) { x = g.x + g.width / 2; y = g.y + g.height / 2; }
  }
  await P.mouse.click(x, y);
  const ja = await P.waitForFunction((id) => document.querySelector(`.react-flow__node[data-id="${id}"]`)?.classList.contains('selected'), id, { timeout: 3000 }).then(() => true, () => false);
  await P.mouse.move(20, 1880);   // Zeiger weg: kein Hover-Zustand im Bild
  await ausgeklungen(P, id);
  return ja;
}

/**
 * M621: Warten, bis Licht und Schatten der Karte stehen. Ein Tipp hebt nach 230 ms den Weg hervor (M614, kontakt2 ist Ziel
 * eines Pfeils) und blendet dann 0,25 s über; die feste Pause von 200 ms traf mal davor, mal mitten hinein — der goldene Rand
 * im Auswahlrahmen fiel deshalb nur in manchen Läufen auf. Gemessen wird der Endzustand.
 */
async function ausgeklungen(P, id) {
  await P.waitForTimeout(300); // die 230 ms bis zum Licht haben kein sichtbares Zeichen, auf das sich warten ließe
  await P.waitForFunction((id) => {
    const n = document.querySelector(`.react-flow__node[data-id="${id}"]`);
    return !n || !n.getAnimations({ subtree: true }).some((a) => a instanceof CSSTransition && a.playState !== 'finished');
  }, id, { timeout: 5000 }).catch(() => {});
}

/**
 * Alle Linien und Flächen, die an der Kante der Karte liegen (Kasten deckt sich mit dem Knoten bis auf `tol`).
 * Kontur = Rand oder Ring (box-shadow mit Spread) in Nicht-Akzentfarbe; Auswahl = Umriss oder Rand in Akzentfarbe.
 */
function messen(id) {
  const alpha = (c) => { if (!c || c === 'transparent') return 0; const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 1; const t = m[1].split(/[ ,/]+/).filter(Boolean); return t.length > 3 ? parseFloat(t[3]) : 1; };
  const rgb = (c) => (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number).join(',');
  const n = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  const nr = n.getBoundingClientRect();
  const akzent = rgb(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().startsWith('#')
    ? (() => { const d = document.createElement('i'); d.style.color = 'var(--accent)'; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; })()
    : getComputedStyle(document.documentElement).getPropertyValue('--accent'));
  const tol = 3;
  const kontur = []; const auswahl = []; const radien = []; const linien = [];
  const sichtbar = (el) => { for (let e = el; e && e !== n.parentElement; e = e.parentElement) { const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || parseFloat(s.opacity) === 0) return false; } return true; };
  for (const el of [n, ...n.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    // Resize-Linien: sichtbar darf keine sein (Greifzone bleibt)
    if (el.classList.contains('react-flow__resize-control') && el.classList.contains('line')) {
      const seite = ['top', 'bottom', 'left', 'right'].find((s) => el.classList.contains(s));
      const w = parseFloat(cs[`border${seite[0].toUpperCase()}${seite.slice(1)}Width`]);
      const c = cs[`border${seite[0].toUpperCase()}${seite.slice(1)}Color`];
      if (w > 0 && alpha(c) > 0 && sichtbar(el)) linien.push(`${seite} ${w}px ${c}`);
      continue;
    }
    if (el.closest('.react-flow__resize-control, .react-flow__handle, .card-grip, .dreh-knopf, .fit-hint, .color-dot, .note-farben, .vk-tools, .kontakt-vk-mini, .note-spur, .pfeil-neu')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || Math.abs(r.left - nr.left) > tol || Math.abs(r.right - nr.right) > tol || Math.abs(r.top - nr.top) > tol || Math.abs(r.bottom - nr.bottom) > tol) continue;
    if (!sichtbar(el)) continue;
    const name = el === n ? 'Hülle' : (el.className?.baseVal ?? el.className).toString().split(' ').slice(0, 2).join('.');
    let malt = alpha(cs.backgroundColor) > 0 || cs.backgroundImage !== 'none';
    const bw = parseFloat(cs.borderBottomWidth);
    if (bw > 0 && cs.borderBottomStyle !== 'none' && alpha(cs.borderBottomColor) > 0) {
      (rgb(cs.borderBottomColor) === akzent ? auswahl : kontur).push(`${name}: Rand ${bw}px ${cs.borderBottomColor}`); malt = true;
    }
    if (cs.boxShadow !== 'none') {
      // Ringe: Schatten ohne Versatz und Unschärfe, mit Spread (die Kontur der Hülle)
      for (const teil of cs.boxShadow.split(/,(?![^(]*\))/)) {
        const z = teil.replace(/rgba?\([^)]*\)/, '').trim().split(/\s+/).map(parseFloat);
        const farbe = teil.match(/rgba?\([^)]*\)/)?.[0] ?? '';
        if (!/inset/.test(teil) && z[0] === 0 && z[1] === 0 && z[2] === 0 && z[3] > 0 && alpha(farbe) > 0) { kontur.push(`${name}: Ring ${z[3]}px ${farbe}`); malt = true; }
      }
    }
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 && alpha(cs.outlineColor) > 0) {
      (rgb(cs.outlineColor) === akzent ? auswahl : kontur).push(`${name}: Umriss ${cs.outlineWidth} ${cs.outlineStyle} Abstand ${cs.outlineOffset}`); malt = true;
    }
    if (malt) radien.push(`${name}=${cs.borderBottomLeftRadius}/${cs.borderTopRightRadius}`);
  }
  const knotenUmriss = (() => { const cs = getComputedStyle(n); return cs.outlineStyle !== 'none' && alpha(cs.outlineColor) > 0 ? cs.outlineOffset : null; })();
  return { kontur, auswahl, radien, linien, knotenUmriss };
}

/** Karten, die bewusst ohne Kasten auf dem Board liegen (Bild ohne Rahmen, Schmuck, Text, Form) */
const OHNE_KASTEN = new Set(['image', 'pixi', 'hund', 'fluessig', 'shape']);

/* ───────────── A: alle Typen ───────────── */
if (will('A')) {
  for (const dunkel of [false, true]) {
    const { ctx, P } = await auf(dunkel);
    for (const zoom of ['normal', 'weit']) {
      console.log(`\nA  ${dunkel ? 'dunkel' : 'hell'}, ${zoom}er Zoom`);
      if (zoom === 'weit') { await zoomAuf(P, 0.32); await P.waitForFunction(() => document.querySelector('[data-weit]'), null, { timeout: 5000 }).catch(() => {}); }
      else { await zoomAuf(P, 0.75); }
      if (zoom === 'weit') pruefe('weiter Zoom ist aktiv ([data-weit])', await P.evaluate(() => !!document.querySelector('[data-weit]')));
      const ausserhalb = await P.evaluate((ids) => ids.filter((id) => { const r = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect(); return r.left < 40 || r.top < 70 || r.right > innerWidth - 10 || r.bottom > innerHeight - 30; }), IDS);
      pruefe('alle Karten liegen ganz im Bild', ausserhalb.length === 0, ausserhalb);
      let notizAbstand = null;
      for (const id of IDS) {
        await leerKlick(P);
        const ruhend = await P.evaluate(messen, id);
        const foto = async (zustand) => {
          if (!BILDER) return;
          const b = await P.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
          await P.screenshot({ path: `${BILDER}/m586-alle-${id}-${dunkel ? 'dunkel' : 'hell'}-${zoom}-${zustand}.png`, clip: { x: b.x - 14, y: b.y - 24, width: b.width + 28, height: b.height + 38 } });
        };
        await foto('ruhend');
        if (id === 'fluessig') continue;   // nur die Buchstaben fangen den Zeiger (WebGL) – ohne Kasten keine Kontur, ruhend oben geprüft
        const gewaehlt = await waehle(P, id, zoom === 'weit');
        const sel = await P.evaluate(messen, id);
        await foto('gewaehlt');
        if (id === 'note') notizAbstand = sel.knotenUmriss;
        const tag = `${id} (${dunkel ? 'dunkel' : 'hell'}, ${zoom})`;
        const einRadius = (r) => new Set(r.map((x) => x.split('=')[1])).size <= 1;
        pruefe(`${tag} ruhend: höchstens eine Kontur, keine Auswahl-Linie`, ruhend.kontur.length <= 1 && ruhend.auswahl.length === 0, ruhend);
        if (!OHNE_KASTEN.has(id)) pruefe(`${tag} ruhend: Hülle und Inhalt mit einem Radius`, einRadius(ruhend.radien), ruhend.radien);
        pruefe(`${tag}: lässt sich auswählen`, gewaehlt);
        pruefe(`${tag} ausgewählt: höchstens eine Kontur, genau eine Auswahl, keine Resize-Linie`, sel.kontur.length <= 1 && sel.auswahl.length === 1 && sel.linien.length === 0, sel);
        if (!OHNE_KASTEN.has(id)) pruefe(`${tag} ausgewählt: ein Radius (Auswahlrahmen konzentrisch)`, einRadius(sel.radien), sel.radien);
        if (sel.knotenUmriss != null && notizAbstand != null) pruefe(`${tag} ausgewählt: Auswahlrahmen im Abstand der Notiz (${notizAbstand})`, sel.knotenUmriss === notizAbstand, sel.knotenUmriss);
      }
      await leerKlick(P);
    }
    await ctx.close();
  }
}

/* ───────────── B: Kontaktkarte im Pixelbild ───────────── */
/**
 * Senkrechter Schnitt durch die Unterkante (bei 30 % der Breite, fern von Griff und Anschlusspunkt): Pixel werden als
 * Fläche (wie innen), Board (wie weit außen), Akzent oder „Linie" (alles andere) eingeordnet. Gezählt werden
 * zusammenhängende Linien-Stücke vor und nach dem Auswahlrahmen.
 */
async function schnitt(P, id, skala, bild) {
  const b = await P.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
  const x = Math.round(b.x + b.width * 0.3); const y0 = Math.round(b.y + b.height - 10); const y1 = Math.round(b.y + b.height + 12);
  const buf = await P.screenshot({ clip: { x, y: y0, width: 1, height: y1 - y0 } });
  if (bild) {
    const nah = await P.screenshot({ clip: { x: b.x - 10, y: b.y + b.height - 34, width: 64, height: 46 } });
    const { writeFileSync } = await import('node:fs'); writeFileSync(bild, nah);
  }
  return P.evaluate(async ([b64, akzentVar]) => {
    const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, 1, i.height).data;
    const px = []; for (let k = 0; k < i.height; k++) px.push([d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]);
    const s = document.createElement('i'); s.style.color = akzentVar; document.body.append(s);
    const ak = getComputedStyle(s).color.match(/\d+/g).slice(0, 3).map(Number); s.remove();
    const nahe = (a, b, t) => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
    const flaeche = px[2]; const board = px[px.length - 2];
    const art = px.map((p) => (nahe(p, flaeche, 4) ? 'F' : nahe(p, board, 5) ? 'B' : nahe(p, ak, 40) ? 'A' : 'L'));
    // Saum des Auswahlrahmens (Kantenglättung) gehört zum Rahmen
    const kette = art.join('').replace(/L(?=A)|(?<=A)L/g, 'A');
    const ia = kette.indexOf('A');
    const stuecke = (t) => (t.match(/L+/g) ?? []).length;
    return { kette, vor: stuecke(ia < 0 ? kette : kette.slice(0, ia)), nach: ia < 0 ? 0 : stuecke(kette.slice(kette.lastIndexOf('A') + 1)), auswahl: ia >= 0 };
  }, [buf.toString('base64'), 'var(--accent)']);
}

if (will('B')) {
  for (const dunkel of [false, true]) {
    console.log(`\nB  Kontaktkarte im Pixelbild (${dunkel ? 'dunkel' : 'hell'})`);
    const skala = 2;
    // ganzzahliger Maßstab (Zoom 100 %, Pixeldichte 2): keine Kantenglättung, die als eigene Linie zählte
    const { ctx, P } = await auf(dunkel, skala, ['note', 'email', 'kontakt', 'kontakt2', 'kontakt3']);
    await zoomAuf(P, 1);
    for (const id of ['kontakt', 'kontakt2', 'kontakt3', 'note', 'email']) {
      await leerKlick(P); await P.mouse.move(20, 1880); await ausgeklungen(P, id);
      const thema = dunkel ? 'dunkel' : 'hell';
      const r = await schnitt(P, id, skala, BILDER && `${BILDER}/m586-${id}-${thema}.png`);
      pruefe(`${id} ruhend: eine Linie zwischen Fläche und Board (${r.kette})`, r.vor <= 1 && !r.auswahl, r);
      await waehle(P, id, false);
      const s = await schnitt(P, id, skala, BILDER && `${BILDER}/m586-${id}-${thema}-gewaehlt.png`);
      pruefe(`${id} ausgewählt: innen höchstens eine Linie, außerhalb des Auswahlrahmens keine (${s.kette})`, s.auswahl && s.vor <= 1 && s.nach === 0, s);
      if (BILDER) {
        const b = await P.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
        await P.screenshot({ path: `${BILDER}/m586-${id}-${thema}-ganz.png`, clip: { x: b.x - 16, y: b.y - 24, width: b.width + 32, height: b.height + 40 } });
      }
    }
    // Visitenkarte umdrehen: die Kontur dreht mit (eine Linie, kein stehender Kasten)
    await leerKlick(P);
    const vor = await P.evaluate(messen, 'kontakt3');
    pruefe('Visitenkarte: Hülle ohne eigenen Ring, die Seite trägt genau eine Kontur', vor.kontur.length === 1 && vor.kontur[0].startsWith('kontakt-seite'), vor);
    await ctx.close();
  }
}

/* ───────────── C: Kontrast ───────────── */
if (will('C')) {
  console.log('\nC  Kontrast');
  for (const dunkel of [false, true]) {
    const { ctx, P } = await auf(dunkel);
    const k = await P.evaluate(() => {
      const lum = (c) => { const v = c.match(/\d+(\.\d+)?/g).map(Number); const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(v[0]) + 0.7152 * f(v[1]) + 0.0722 * f(v[2]); };
      const farbe = (v) => { const i = document.createElement('i'); i.style.color = v; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
      const grund = getComputedStyle(document.querySelector('.react-flow')).backgroundColor;
      const g = /rgba?\(0, 0, 0, 0\)/.test(grund) ? getComputedStyle(document.body).backgroundColor : grund;
      const kr = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
      return { auswahl: kr(farbe('var(--accent)'), g), grund: g };
    });
    pruefe(`Auswahlrahmen ≥ 3:1 zum Board (${dunkel ? 'dunkel' : 'hell'}: ${k.auswahl.toFixed(2)})`, k.auswahl >= 3, k);
    await ctx.close();
  }
}

pruefe('keine Fehler auf der Seite', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\nm586-kontakt-umrandung: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
