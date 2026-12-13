/**
 * M577 — Pfeil von einer Notiz zu einem Kontakt übernimmt die Kontaktdaten.
 *
 * Wunsch: „Wenn in einer Notiz Kontaktdaten zu finden sind, soll man diese mit einem Pfeil zu einer Kontaktkarte
 * verbinden und daraus sollen dann die Kontaktdaten in die Contact Card extrahiert werden."
 * Gebaut als erster Eintrag einer Tabelle „Quelle-Art × Ziel-Art → Leser + Übernahme" (lib/pfeilUebernahme.ts).
 *
 *   A  Maus: Pfeil Notiz → leerer Kontakt füllt Name, Funktion, Firma, Rufnummern (mit Art), E-Mail, Anschrift,
 *      Webseite — Feld für Feld geprüft; Fließtext der Notiz landet nirgends; Hinweis nennt die Felder.
 *   B  Umgekehrte Richtung (Kontakt → Notiz): dieselben Daten (Quelle ist immer die Notiz).
 *   C  Vorhandenes bleibt: Firma und Rufnummer stehen schon da → bleiben, Abweichendes wird Vorschlag „Aus der
 *      Notiz – hier stand schon etwas"; Leeres wird gefüllt; „Übernehmen" am Vorschlag ändert die Firma.
 *   D  Zwei Personen: leerer Kontakt → Wahl, vorher keine Änderung; „Peter Klein" gewählt → nur seine Daten.
 *      Kontakt „Peter Klein" → ohne Frage Peters Daten. Kontakt „Clara Wolf" (andere Person) → Frage statt Mischen.
 *   E  Nichts gefunden: ruhiger Hinweis, der Pfeil bleibt, der Kontakt bleibt unverändert, kein Fehler.
 *   F  Strg+Z nimmt nur die Übernahme (Pfeil bleibt), ein zweites den Pfeil; Wiederholen bringt beides ohne
 *      zweite Übernahme.
 *   G  Später: Pfeil steht schon beim Laden → nichts passiert; ⋯ „Aus verbundener Notiz übernehmen" liest dann.
 *   H  Kein Auslösen ohne eigene Handlung: zweites Fenster (Abgleich zwischen Fenstern) übernimmt den Pfeil, liest
 *      aber nichts und zeigt keinen Hinweis; Board-Import mit Pfeil ebenso.
 *   I  Finger: Pfeil mit dem Finger vom Anschlusspunkt gezogen → übernommen.
 *   J  Weitere Einträge der Tabelle: Mail → Kontakt (Signatur) und Bild mit erkanntem Text → Kontakt.
 *   K  Start: ohne solchen Pfeil wird lib/pfeilUebernahme nicht geladen (auch nicht bei Notiz → Notiz);
 *      die Liste der Paare im Start-Paket stimmt mit der Tabelle überein; Kontrast der Wahl.
 *
 * Aufruf: `node pruefungen/m577-notiz-zu-kontakt.mjs [A] [B] …`; `--bilder <ordner>` legt Bild und Video ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5577 + Number(process.env.PN_PORT_VERSATZ || 0);
const ARGS = process.argv.slice(2);
const BILDER = ARGS.includes('--bilder') ? ARGS[ARGS.indexOf('--bilder') + 1] : null;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const NUR = ARGS.filter((a, i) => !a.startsWith('--') && ARGS[i - 1] !== '--bilder').map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 700) : JSON.stringify(info).slice(0, 700)}`); }
};
const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

/* ───────────── Beispieldaten (erfunden) ───────────── */
const ANNA = [
  'Telefonnotiz 12.11.',
  'Rückruf von Anna Berg wegen des Angebots für die Halle, sie meldet sich bis Freitag noch einmal.',
  'Anna Berg',
  'Leiterin Einkauf',
  'Beispiel Bau GmbH',
  'Hauptstraße 5, 79098 Freiburg',
  'Tel. 0761 208-1234',
  'Mobil 0171 2345678',
  'anna.berg@beispiel-bau.de',
  'www.beispiel-bau.de',
];
const ZWEI = [
  'Projekt Halle – Beteiligte',
  'Anna Berg, Leiterin Einkauf, Beispiel Bau GmbH, anna.berg@beispiel-bau.de, Tel. 0761 208-1234',
  'Peter Klein, Projektleiter, Klein Planung AG, peter.klein@klein-planung.de, Mobil 0171 9876543',
  'Nächstes Treffen nach der Bemusterung.',
];
const NICHTS = ['Einkaufsliste', 'Milch, Brot', 'Neue Kunden', 'Termin am Montag besprechen'];
const notiz = (id, zeilen, x = 0, y = 0) => ({ id, type: 'note', width: 300, position: { x, y }, data: { color: 'yellow', blocks: zeilen.map((t, i) => ({ id: `${id}b${i}`, type: 'paragraph', content: t })) } });
const kontakt = (id, x = 640, y = 0, data = {}) => ({ id, type: 'kontakt', width: 320, position: { x, y }, data: { name: '', telefone: [], emails: [], ...data } });
const pfeil = (s, t) => ({ id: `e-${s}-${t}`, source: s, target: t, type: 'labeled', data: { label: '', kind: 'arrow' } });

/* ───────────── Rahmen ───────────── */
const fehler = [];
async function auf({ nodes, edges = [], touch = false, skala = 1, video = null, ctx: ctx0 = null } = {}) {
  const st = { boards: [{ id: 'b1', name: 'Kontakte', edges, drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false };
  const ctx = ctx0 ?? await browser.newContext({ locale: 'de-DE', viewport: { width: 1400, height: 860 }, deviceScaleFactor: skala, hasTouch: touch, ...(video ? { recordVideo: { dir: video, size: { width: 1400, height: 860 } } } : {}) });
  if (!ctx0) {
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`), (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.addInitScript((s) => {
      try { if (window !== window.top) return; } catch { return; }
      if (!localStorage.getItem('pixinotes-board')) {
        localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
        localStorage.setItem('pixinotes-bildtext', 'aus'); localStorage.setItem('pixinotes-dokumentsuche', 'aus');
        localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
      }
      // Hinweise mitschreiben (M484: nicht hinterher abfragen)
      window.__toasts = [];
      new MutationObserver(() => {
        const t = document.querySelector('.toast')?.textContent ?? '';
        if (t && window.__toasts[window.__toasts.length - 1] !== t) window.__toasts.push(t);
      }).observe(document, { subtree: true, childList: true, characterData: true });
    }, st);
  }
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message.slice(0, 160)));
  await P.goto(`http://localhost:${PORT}/`);
  await P.waitForSelector(`.react-flow__node[data-id="${nodes.at(-1).id}"]`, { timeout: 30000 });
  await P.waitForTimeout(1800);   // nachgeladene Karten da, Anfangs-Messungen vorbei
  return { ctx, P };
}
const stand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0]);
const k = async (P, id) => (await stand(P)).nodes.find((n) => n.id === id)?.data;
async function warteBis(fn, ms = 15000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 150)); }
  return fn();
}
const toasts = (P) => P.evaluate(() => window.__toasts ?? []);
const warteToast = (P, re, ms = 15000) => warteBis(async () => (await toasts(P)).some((t) => re.test(t)), ms);

/** Pfeil von Karte `von` zu Karte `nach` ziehen — Maus oder Finger (CDP-Berührung), vom rechten Anschlusspunkt */
async function verbinde(P, von, nach, { touch = false } = {}) {
  const vl = P.locator(`.react-flow__node[data-id="${von}"]`);
  const vb = await vl.boundingBox();
  if (!touch) { await P.mouse.move(vb.x + vb.width / 2, vb.y + 20); await P.waitForTimeout(350); }
  const hb = await vl.locator('.react-flow__handle-right.pn-handle').first().boundingBox();
  const hx = hb.x + hb.width / 2; const hy = hb.y + hb.height / 2;
  const ziel = async () => { const z = await P.locator(`.react-flow__node[data-id="${nach}"]`).boundingBox(); return [z.x + z.width / 2, z.y + Math.min(z.height / 2, 60)]; };
  const c = touch ? await P.context().newCDPSession(P) : null;
  if (touch) await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hx, y: hy }] });
  else { await P.mouse.move(hx, hy, { steps: 4 }); await P.waitForTimeout(150); await P.mouse.down(); }
  await P.waitForTimeout(300);   // ein leerer Kontakt verlässt beim Druck daneben sein Formular (M531) — Ziel danach messen
  const [tx, ty] = await ziel();
  for (let i = 1; i <= 12; i += 1) {
    const x = hx + (tx - hx) * i / 12; const y = hy + (ty - hy) * i / 12;
    if (touch) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    else await P.mouse.move(x, y);
    await P.waitForTimeout(20);
  }
  if (touch) await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  else await P.mouse.up();
}
const kantenZahl = async (P) => (await stand(P)).edges.length;
/** Strg+Z / Wiederholen mit leerem Fokus (nicht in einem Editor) */
const taste = async (P, t) => { await P.mouse.click(60, 700); await P.evaluate(() => document.activeElement?.blur()); await P.keyboard.press(t); await P.waitForTimeout(700); };
const nummern = (d) => (d?.telefone ?? []).map((t) => `${t.art ?? ''}:${t.nummer}`);

/* ───────────── A: Maus, leerer Kontakt ───────────── */
if (will('A')) {
  console.log('A  Pfeil Notiz → leerer Kontakt (Maus)');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1')] });
  await verbinde(P, 'n1', 'k1');
  await warteBis(async () => (await k(P, 'k1'))?.name);
  const d = await k(P, 'k1');
  pruefe('A1 Name', d?.name === 'Anna Berg', d);
  pruefe('A2 Funktion', d?.funktion === 'Leiterin Einkauf', d?.funktion);
  pruefe('A3 Firma', d?.firma === 'Beispiel Bau GmbH', d?.firma);
  pruefe('A4 Rufnummern mit Art (Dienstlich, Mobil)', JSON.stringify(nummern(d)) === JSON.stringify(['Dienstlich:0761 208-1234', 'Mobil:0171 2345678']), nummern(d));
  pruefe('A5 E-Mail', JSON.stringify(d?.emails) === '["anna.berg@beispiel-bau.de"]', d?.emails);
  pruefe('A6 Anschrift', d?.adresse === 'Hauptstraße 5\n79098 Freiburg', d?.adresse);
  pruefe('A7 Webseite', d?.web === 'www.beispiel-bau.de', d?.web);
  pruefe('A8 kein Fließtext aus der Notiz im Kontakt (Rückruf, Angebot, Telefonnotiz), Notizfeld leer', !/Rückruf|Angebot|Telefonnotiz|Freitag/.test(JSON.stringify(d)) && !d?.notiz, d);
  const b = await stand(P);
  pruefe('A9 genau ein Pfeil Notiz → Kontakt', b.edges.length === 1 && b.edges[0].source === 'n1' && b.edges[0].target === 'k1', b.edges);
  await warteToast(P, /Aus der Notiz übernommen/);
  const t = (await toasts(P)).find((x) => /Aus der Notiz übernommen/.test(x)) ?? '';
  pruefe('A10 Hinweis nennt die Felder und bietet „Rückgängig"', /Name, Funktion, Firma, Rufnummer, E-Mail, Anschrift, Webseite/.test(t) && /Rückgängig/.test(t), await toasts(P));
  const sicht = await P.locator('.react-flow__node[data-id="k1"]').innerText();
  pruefe('A11 die leere Karte zeigt danach den Kontakt (nicht mehr das Formular), Felder leise markiert', sicht.includes('Anna Berg') && !(await P.locator('.react-flow__node[data-id="k1"] .kontakt-form').count()) && (await P.locator('.react-flow__node[data-id="k1"] .vk-neu').count()) >= 3, sicht);
  const n = await k(P, 'n1');
  pruefe('A12 die Notiz bleibt unverändert', n?.blocks?.length === ANNA.length, n?.blocks?.length);
  await ctx.close();
}

/* ───────────── B: umgekehrte Richtung ───────────── */
if (will('B')) {
  console.log('B  Pfeil Kontakt → Notiz');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA, 640, 0), kontakt('k1', 0, 0)] });
  await verbinde(P, 'k1', 'n1');
  await warteBis(async () => (await k(P, 'k1'))?.name);
  const d = await k(P, 'k1');
  const b = await stand(P);
  pruefe('B1 Pfeil vom Kontakt zur Notiz', b.edges.length === 1 && b.edges[0].source === 'k1' && b.edges[0].target === 'n1', b.edges);
  pruefe('B2 Daten aus der Notiz im Kontakt (Name, Firma, E-Mail, zwei Rufnummern)', d?.name === 'Anna Berg' && d?.firma === 'Beispiel Bau GmbH' && d?.emails?.[0] === 'anna.berg@beispiel-bau.de' && d?.telefone?.length === 2, d);
  pruefe('B3 die Notiz bekommt nichts vom Kontakt', (await k(P, 'n1'))?.blocks?.length === ANNA.length);
  await ctx.close();
}

/* ───────────── C: Vorhandenes bleibt, Vorschlag ───────────── */
if (will('C')) {
  console.log('C  Vorhandenes bleibt – Vorschläge');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1', 640, 0, { name: 'Anna Berg', firma: 'Alte Firma AG', telefone: [{ nummer: '0761 111111', art: 'Dienstlich' }] })] });
  await verbinde(P, 'n1', 'k1');
  await warteBis(async () => (await k(P, 'k1'))?.emails?.length);
  const d = await k(P, 'k1');
  pruefe('C1 Firma bleibt, Rufnummer bleibt allein', d?.firma === 'Alte Firma AG' && JSON.stringify(nummern(d)) === '["Dienstlich:0761 111111"]', d);
  pruefe('C2 Leeres gefüllt: E-Mail, Funktion, Anschrift, Webseite', d?.emails?.[0] === 'anna.berg@beispiel-bau.de' && d?.funktion === 'Leiterin Einkauf' && !!d?.adresse && !!d?.web, d);
  const vor = P.locator('.react-flow__node[data-id="k1"] .vk-vorschlaege');
  await vor.first().waitFor({ timeout: 8000 }).catch(() => {});
  const vt = await vor.first().innerText().catch(() => '');
  pruefe('C3 Vorschläge „Aus der Notiz – hier stand schon etwas" für Firma und Rufnummern', /Aus der Notiz – hier stand schon etwas/.test(vt) && /Beispiel Bau GmbH/.test(vt) && /0171 2345678/.test(vt), vt);
  await P.locator('.react-flow__node[data-id="k1"] .vk-vorschlag[data-feld="firma"] [data-taste="vk-annehmen"]').click();
  await warteBis(async () => (await k(P, 'k1'))?.firma === 'Beispiel Bau GmbH');
  pruefe('C4 „Übernehmen" am Vorschlag ändert die Firma', (await k(P, 'k1'))?.firma === 'Beispiel Bau GmbH');
  await taste(P, 'Control+z');
  pruefe('C5 ein Strg+Z nimmt den angenommenen Vorschlag zurück', (await k(P, 'k1'))?.firma === 'Alte Firma AG');
  await ctx.close();
}

/* ───────────── D: zwei Personen ───────────── */
if (will('D')) {
  console.log('D  Zwei Personen in einer Notiz');
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ZWEI), kontakt('k1')] });
    await verbinde(P, 'n1', 'k1');
    const wahl = P.locator('.react-flow__node[data-id="k1"] .vk-wahl');
    await wahl.waitFor({ timeout: 15000 }).catch(() => {});
    const wt = await wahl.innerText().catch(() => '');
    pruefe('D1 leerer Kontakt, zwei Personen → Wahl mit beiden', /2 Personen/.test(wt) && /Anna Berg/.test(wt) && /Peter Klein/.test(wt), wt);
    const vorher = await k(P, 'k1');
    pruefe('D2 vor der Wahl ändert sich nichts', !vorher?.name && !vorher?.emails?.length, vorher);
    if (BILDER) await P.locator('.react-flow__node[data-id="k1"]').screenshot({ path: path.join(BILDER, 'm577-wahl.png') });
    const kontrast = await kontrastScan(P, '.react-flow__node[data-id="k1"] .vk-wahl', { grenze: 4.5 }).catch((e) => [String(e)]);
    pruefe('D3 Wahl lesbar (Kontrast ≥ 4,5:1)', kontrast.length === 0, kontrast);
    await P.locator('.react-flow__node[data-id="k1"] [data-taste="pfeil-wahl"]').nth(1).click();
    await warteBis(async () => (await k(P, 'k1'))?.name);
    const d = await k(P, 'k1');
    pruefe('D4 „Peter Klein" gewählt → nur seine Daten', d?.name === 'Peter Klein' && d?.firma === 'Klein Planung AG' && d?.funktion === 'Projektleiter' && JSON.stringify(d?.emails) === '["peter.klein@klein-planung.de"]' && JSON.stringify(nummern(d)) === '["Mobil:0171 9876543"]', d);
    pruefe('D5 nichts von Anna im Kontakt', !/Anna|beispiel-bau|208-1234/.test(JSON.stringify(d)), d);
    pruefe('D6 die Wahl verschwindet', (await wahl.count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ZWEI), kontakt('k1', 640, 0, { name: 'Peter Klein' })] });
    await verbinde(P, 'n1', 'k1');
    await warteBis(async () => (await k(P, 'k1'))?.emails?.length);
    const d = await k(P, 'k1');
    pruefe('D7 Kontakt „Peter Klein" → ohne Frage seine Daten', d?.firma === 'Klein Planung AG' && d?.emails?.[0] === 'peter.klein@klein-planung.de' && !/Anna/.test(JSON.stringify(d)), d);
    pruefe('D8 keine Wahl angeboten', (await P.locator('.react-flow__node[data-id="k1"] .vk-wahl').count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1', 640, 0, { name: 'Clara Wolf', emails: ['clara@wolf.de'] })] });
    await verbinde(P, 'n1', 'k1');
    const wahl = P.locator('.react-flow__node[data-id="k1"] .vk-wahl');
    await wahl.waitFor({ timeout: 15000 }).catch(() => {});
    const wt = await wahl.innerText().catch(() => '');
    pruefe('D9 Notiz nennt eine andere Person → Frage statt Mischen', /anderen Person/.test(wt) && /Anna Berg/.test(wt), wt);
    await P.locator('.react-flow__node[data-id="k1"] [data-taste="pfeil-wahl-keine"]').click();
    await P.waitForTimeout(600);
    const d = await k(P, 'k1');
    pruefe('D10 „Keine davon" → Kontakt unverändert, Wahl weg', d?.name === 'Clara Wolf' && JSON.stringify(d?.emails) === '["clara@wolf.de"]' && !d?.firma && (await wahl.count()) === 0, d);
    await ctx.close();
  }
}

/* ───────────── E: nichts gefunden ───────────── */
if (will('E')) {
  console.log('E  Nichts gefunden');
  const { ctx, P } = await auf({ nodes: [notiz('n1', NICHTS), kontakt('k1', 640, 0, { name: 'Clara Wolf' })] });
  await verbinde(P, 'n1', 'k1');
  await warteToast(P, /keine Kontaktdaten/);
  const t = await toasts(P);
  pruefe('E1 ruhiger Hinweis „In der Notiz stehen keine Kontaktdaten – der Pfeil bleibt."', t.some((x) => x.startsWith('In der Notiz stehen keine Kontaktdaten – der Pfeil bleibt.')) && !t.some((x) => /Rückgängig/.test(x)), t);
  const d = await k(P, 'k1');
  await warteBis(async () => (await kantenZahl(P)) === 1, 8000);   // der Speicher schreibt verzögert (M484)
  const kz = await kantenZahl(P);
  pruefe('E2 Pfeil bleibt, Kontakt unverändert („Neue Kunden" wird kein Name)', kz === 1 && d?.name === 'Clara Wolf' && !d?.firma && !d?.telefone?.length && !d?.emails?.length && !d?.funktion, { d, kz });
  pruefe('E3 keine Seitenfehler', fehler.length === 0, fehler);
  await ctx.close();
}

/* ───────────── F: Rückgängig ───────────── */
if (will('F')) {
  console.log('F  Rückgängig und Wiederholen');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1')] });
  await verbinde(P, 'n1', 'k1');
  await warteBis(async () => (await k(P, 'k1'))?.name);
  await warteToast(P, /übernommen/);
  await taste(P, 'Control+z');
  await warteBis(async () => !(await k(P, 'k1'))?.name);
  const d1 = await k(P, 'k1');
  pruefe('F1 erstes Strg+Z: Übernahme weg, Pfeil bleibt', !d1?.name && !d1?.emails?.length && (await kantenZahl(P)) === 1, { d1, kanten: await kantenZahl(P) });
  await taste(P, 'Control+z');
  await warteBis(async () => (await kantenZahl(P)) === 0);
  pruefe('F2 zweites Strg+Z: Pfeil weg', (await kantenZahl(P)) === 0);
  const zahl = (await toasts(P)).filter((x) => /übernommen/.test(x)).length;
  await taste(P, 'Control+Shift+z');
  await taste(P, 'Control+Shift+z');
  await warteBis(async () => (await k(P, 'k1'))?.name === 'Anna Berg');
  await P.waitForTimeout(1200);
  pruefe('F3 Wiederholen bringt Pfeil und Daten zurück', (await kantenZahl(P)) === 1 && (await k(P, 'k1'))?.name === 'Anna Berg');
  pruefe('F4 … ohne eine zweite Übernahme (kein neuer Hinweis „übernommen")', (await toasts(P)).filter((x) => /übernommen/.test(x)).length === zahl, await toasts(P));
  // „Rückgängig" im Hinweis nimmt ebenfalls nur die Übernahme
  const { ctx: c2, P: P2 } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1')] });
  await verbinde(P2, 'n1', 'k1');
  await warteBis(async () => (await k(P2, 'k1'))?.name);
  await P2.locator('.toast button', { hasText: 'Rückgängig' }).first().click();
  await warteBis(async () => !(await k(P2, 'k1'))?.name);
  pruefe('F5 „Rückgängig" im Hinweis: Daten weg, Pfeil bleibt', !(await k(P2, 'k1'))?.name && (await kantenZahl(P2)) === 1);
  await c2.close();
  await ctx.close();
}

/* ───────────── G: später über das Menü ───────────── */
if (will('G')) {
  console.log('G  Später: „Aus verbundener Notiz übernehmen"');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1', 640, 0, { name: 'Anna Berg' })], edges: [pfeil('n1', 'k1')] });
  await P.waitForTimeout(1500);
  const d0 = await k(P, 'k1');
  pruefe('G1 beim Laden mit vorhandenem Pfeil passiert nichts', !d0?.emails?.length && !d0?.firma && !(await toasts(P)).some((t) => /Notiz/.test(t)), { d0, t: await toasts(P) });
  const chunk = () => P.evaluate(() => performance.getEntriesByType('resource').some((r) => /pfeilUebernahme/.test(r.name)));
  pruefe('G2 … und die Übernahme wird nicht einmal geladen', !(await chunk()));
  await P.locator('.react-flow__node[data-id="k1"] .kontakt-name').click({ button: 'right' });
  await P.waitForTimeout(450);
  const eintrag = P.locator('.sel-more-menu [data-taste="aus-verbundener"]');
  pruefe('G3 im ⋯ des Kontakts: „Aus verbundener Notiz übernehmen"', (await eintrag.count()) === 1 && (await eintrag.innerText()).includes('Aus verbundener Notiz übernehmen'), await eintrag.count());
  if (await eintrag.count()) await eintrag.click();
  await warteBis(async () => (await k(P, 'k1'))?.emails?.length);
  const d = await k(P, 'k1');
  pruefe('G4 der Menüpunkt füllt die leeren Felder', d?.emails?.[0] === 'anna.berg@beispiel-bau.de' && d?.firma === 'Beispiel Bau GmbH' && d?.name === 'Anna Berg', d);
  await ctx.close();
  const { ctx: c2, P: P2 } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1', 640, 0, { name: 'Anna Berg' })] });
  await P2.locator('.react-flow__node[data-id="k1"] .kontakt-name').click({ button: 'right' });
  await P2.waitForTimeout(450);
  pruefe('G5 ohne Pfeil kein Menüpunkt', (await P2.locator('.sel-more-menu').count()) === 1 && (await P2.locator('.sel-more-menu [data-taste="aus-verbundener"]').count()) === 0);
  await c2.close();
}

/* ───────────── H: kein Auslösen ohne eigene Handlung ───────────── */
if (will('H')) {
  console.log('H  Zweites Fenster und Import lösen nichts aus');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1', 640, 0, { name: 'Anna Berg' })] });
  const P2 = await ctx.newPage();
  P2.on('pageerror', (e) => fehler.push(e.message.slice(0, 160)));
  await P2.goto(`http://localhost:${PORT}/`);
  await P2.waitForSelector('.react-flow__node[data-id="k1"]', { timeout: 30000 });
  await P2.waitForTimeout(1500);
  await P.bringToFront();
  await verbinde(P, 'n1', 'k1');
  await warteBis(async () => (await k(P, 'k1'))?.emails?.length);
  // Das zweite Fenster bekommt den Stand (Pfeil und Daten) über den Abgleich der Fenster — es liest selbst nichts
  const angekommen = await warteBis(() => P2.evaluate(() => document.querySelectorAll('.react-flow__edge').length === 1 && /beispiel-bau/.test(document.querySelector('.react-flow__node[data-id="k1"]')?.textContent ?? '')), 20000);
  await P2.waitForTimeout(1500);
  const t2 = await toasts(P2);
  const geladen2 = await P2.evaluate(() => performance.getEntriesByType('resource').some((r) => /pfeilUebernahme/.test(r.name)));
  pruefe('H1 zweites Fenster: Pfeil und Daten kommen an', angekommen);
  pruefe('H2 … ohne eigene Übernahme: kein Hinweis, die Übernahme wird dort nicht geladen', !t2.some((t) => /Notiz|übernommen/.test(t)) && !geladen2, { t2, geladen2 });
  await ctx.close();
  // Import eines Boards (JSON) mit Notiz, leerem Kontakt und Pfeil
  const { ctx: c3, P: P3 } = await auf({ nodes: [kontakt('kx', 0, 300, { name: 'Platzhalter' })] });
  const datei = JSON.stringify({ version: 1, boards: [{ id: 'bi', name: 'Import', nodes: [notiz('ni', ANNA), kontakt('ki')], edges: [pfeil('ni', 'ki')], drawings: [], comments: [] }] });
  await P3.evaluate(([text]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'board.json', { type: 'application/json' }));
    const ziel = document.querySelector('.react-flow__pane');
    for (const art of ['dragover', 'drop']) ziel.dispatchEvent(new DragEvent(art, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 400, clientY: 400 }));
  }, [datei]);
  await P3.waitForTimeout(3000);
  const alle = await P3.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards);
  const ki = alle.flatMap((b) => b.nodes).filter((n) => n.type === 'kontakt' && n.id !== 'kx');
  pruefe('H3 Import mit Pfeil: kein Kontakt wird gefüllt', ki.every((n) => !n.data.name && !n.data.emails?.length), ki.map((n) => n.data));
  pruefe('H4 … kein Hinweis aus der Übernahme', !(await toasts(P3)).some((t) => /übernommen|Kontaktdaten/.test(t)), await toasts(P3));
  await c3.close();
}

/* ───────────── I: Finger ───────────── */
if (will('I')) {
  console.log('I  Finger');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), kontakt('k1')], touch: true });
  await verbinde(P, 'n1', 'k1', { touch: true });
  await warteBis(async () => (await k(P, 'k1'))?.name);
  const d = await k(P, 'k1');
  pruefe('I1 Pfeil mit dem Finger gezogen', (await kantenZahl(P)) === 1);
  pruefe('I2 … Daten übernommen (Name, E-Mail, zwei Rufnummern)', d?.name === 'Anna Berg' && d?.emails?.length === 1 && d?.telefone?.length === 2, d);
  await ctx.close();
}

/* ───────────── J: weitere Einträge ───────────── */
if (will('J')) {
  console.log('J  Mail → Kontakt, Bild → Kontakt');
  const mail = { id: 'm1', type: 'email', width: 340, position: { x: 0, y: 0 }, data: {
    subject: 'Angebot', fromName: 'Berg, Anna', fromAddress: 'anna.berg@beispiel-bau.de', attachments: [],
    text: ['Hallo,', '', 'anbei das Angebot.', '', 'Mit freundlichen Grüßen', '', 'Anna Berg', 'Leiterin Einkauf', 'Beispiel Bau GmbH', 'Tel. +49 761 208-1234', '', '-----Ursprüngliche Nachricht-----', 'Von: Ben Kurz <ben@kurz.de>', 'Tel. 0761 999999'].join('\n') } };
  {
    const { ctx, P } = await auf({ nodes: [mail, kontakt('k1')] });
    await verbinde(P, 'm1', 'k1');
    await warteBis(async () => (await k(P, 'k1'))?.name);
    const d = await k(P, 'k1');
    pruefe('J1 Pfeil Mail → Kontakt: Name aus dem Kopf, Funktion, Firma, Rufnummer aus der Signatur', d?.name === 'Anna Berg' && d?.funktion === 'Leiterin Einkauf' && d?.firma === 'Beispiel Bau GmbH' && JSON.stringify(nummern(d)) === '["Dienstlich:+49 761 208-1234"]' && d?.emails?.[0] === 'anna.berg@beispiel-bau.de', d);
    pruefe('J2 nichts aus dem zitierten Verlauf', !/Ben|999999/.test(JSON.stringify(d)), d);
    await warteToast(P, /Aus der E-Mail übernommen/);
    pruefe('J3 Hinweis „Aus der E-Mail übernommen"', (await toasts(P)).some((t) => /Aus der E-Mail übernommen/.test(t)));
    await ctx.close();
  }
  {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const bild = { id: 'i1', type: 'image', width: 300, height: 180, position: { x: 0, y: 0 }, data: { src: PNG, name: 'karte.png', rahmen: true, ocrText: 'BECKER & PARTNER GmbH\nJonas Becker\nGeschäftsführer\nT +49 711 555 0101\njonas.becker@becker-partner.de', ocrAm: Date.now() } };
    const { ctx, P } = await auf({ nodes: [bild, kontakt('k1')] });
    await P.locator('.react-flow__node[data-id="i1"]').click();
    await P.waitForTimeout(300);
    await verbinde(P, 'i1', 'k1');
    await warteBis(async () => (await k(P, 'k1'))?.name);
    const d = await k(P, 'k1');
    pruefe('J4 Pfeil Bild (erkannter Text) → Kontakt', d?.name === 'Jonas Becker' && d?.funktion === 'Geschäftsführer' && d?.emails?.[0] === 'jonas.becker@becker-partner.de' && d?.telefone?.length === 1, d);
    await ctx.close();
  }
}

/* ───────────── K: Start, Tabelle ───────────── */
if (will('K')) {
  console.log('K  Start-Paket und Tabelle');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ANNA), notiz('n2', NICHTS, 640, 0)] });
  await verbinde(P, 'n1', 'n2');
  await warteBis(async () => (await kantenZahl(P)) === 1);
  await P.waitForTimeout(1200);
  const geladen = await P.evaluate(() => performance.getEntriesByType('resource').filter((r) => /pfeilUebernahme|kontaktAusText/.test(r.name)).map((r) => r.name));
  pruefe('K1 Pfeil Notiz → Notiz lädt die Übernahme nicht', (await kantenZahl(P)) === 1 && geladen.length === 0, geladen);
  await ctx.close();
  const arten = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahmeArten.ts'), 'utf8');
  const tabelle = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahme.ts'), 'utf8');
  const paare = [...arten.matchAll(/\['(\w+)', '(\w+)'\]/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  const eintraege = [...tabelle.matchAll(/\{ quelle: '(\w+)', ziel: '(\w+)'/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  pruefe('K2 Paare im Start-Paket = Einträge der Tabelle', JSON.stringify(paare) === JSON.stringify(eintraege) && paare.length >= 1, { paare, eintraege });
  pruefe('K3 keine Seitenfehler', fehler.length === 0, fehler);
}

/* ───────────── Bild und Video (nur mit --bilder) ───────────── */
if (BILDER) {
  const nodes = [notiz('n1', ANNA.slice(2), 0, 0), kontakt('k1', 520, 20)];
  const vid = path.join(BILDER, 'video-tmp');
  const { ctx, P } = await auf({ nodes, skala: 2, video: vid });
  await P.mouse.move(700, 600); await P.waitForTimeout(600);
  await verbinde(P, 'n1', 'k1');
  await warteBis(async () => (await k(P, 'k1'))?.name);
  await P.waitForTimeout(1500);
  const n = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
  const kb = await P.locator('.react-flow__node[data-id="k1"]').boundingBox();
  await P.screenshot({ path: path.join(BILDER, 'm577-notiz-kontakt.png'), clip: { x: n.x - 30, y: Math.min(n.y, kb.y) - 30, width: kb.x + kb.width - n.x + 60, height: Math.max(n.y + n.height, kb.y + kb.height) - Math.min(n.y, kb.y) + 90 } });
  await P.waitForTimeout(800);
  const v = P.video();
  await ctx.close();
  if (v) renameSync(await v.path(), path.join(BILDER, 'm577-pfeil.webm'));
}

await browser.close();
app.close();
console.log(`\nm577-notiz-zu-kontakt: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
