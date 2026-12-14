/**
 * M608 — Kommentare im Vollbild (Präsentation, Rahmen-Reise, Karten-Fokus) und Kommentare an Ideen-Bubbles.
 *
 * Gewünscht: „Kommentar-Bearbeitung soll auch im Vollbild-Präsentationsmodus sauber laufen. Auch Kommentare sollen bei
 * den Bubbles einblendbar sein im Präsentationsmodus."
 *
 *   A  Präsentation im echten Vollbild (Notiz-Folie): Kommentar-Spalte sichtbar und klickbar im Vollbild-Element,
 *      anlegen, antworten (Fokus ins Feld), bearbeiten (Enter speichert, Esc bricht ab), erledigen, löschen mit Rückfrage
 *      in der Spalte (kein Browser-Dialog), Tab bleibt in der Präsentation; Esc-Stapel Feld → Spalte → Präsentation;
 *      Esc gehört im Vollbild der App (Keyboard Lock, gelöst nach dem Ende).
 *   B  Ideen-Bubbles auf dem Board: Zahl an der Idee, Gespräch unter der hervorgehobenen Idee, antworten, neue Idee
 *      kommentieren („Kommentieren"), gespeichert mit `teil`, kein Pin an der Kartenecke, Esc erst Feld, dann
 *      Hervorhebung; „Kommentare einblenden" zeigt Sprechblasen, ein Tipp hebt hervor; Neuladen behält alles.
 *   C  Bubbles in der Präsentation im Vollbild: Zahl, Hervorheben mit Gespräch (sichtbar, klickbar), kommentieren,
 *      Esc: Feld → Hervorhebung → (Präsentation bleibt) → Spalte zeigt „Idee: …" → Ende; einblenden auf der Folie.
 *   D  Rahmen-Reise im Vollbild: Pin öffnet das Gespräch, antworten, Esc schließt erst das Gespräch, dann die Reise;
 *      Esc gehört der Reise, solange sie läuft.
 *   E  Karten-Fokus „Nur Inhalt" (Vollbild) mit Bubbles: Esc löst erst die Hervorhebung, dann „Nur Inhalt".
 *   F  Nur lesen: Zahl und Gespräch sichtbar, kein Feld, kein Bearbeiten/Löschen — auch in der Spalte.
 *   G  Handy mit Bildschirmtastatur: Spalte und Gespräch des Boards stehen über der Tastatur.
 *   K  Kontraste (Zahl, Sprechblase, Gespräch, Spalte) in Klassisch, Agency und pix·el, hell und dunkel.
 *   S  Start-Paket ≤ 2 060 000 B (m588 A1), BubblesKommentare nicht im Start.
 *   H  Texte (Hilfe, Englisch, Meilenstein-Datei).
 *
 * Echte Taste im Vollbild: Der Browser fängt Esc ab, bevor die Seite es sieht — das lässt sich nur mit einer echten
 * Taste (X-Server) nachstellen, nicht mit Playwright (dessen Tasten gehen an der Browser-Oberfläche vorbei). Diese
 * Reihe prüft darum, dass die App Esc im Vollbild sperrt (navigator.keyboard.lock) und wieder freigibt; der
 * Nachweis mit echter Taste steht in docs/meilensteine/M608-kommentare-praesentation.md.
 *
 * Bilder nach PN_BILDER (falls gesetzt).
 */
// Läuft über den Läufer: `node werkzeug/alle-pruefungen.mjs m608`
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import { extname, join } from 'node:path';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { warteBis, bild, gespeichert } from './warten.mjs';
import { kontrastScan, trefferZeile } from '../werkzeug/kontrast-pruefen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5000 + 608 + Number(process.env.PN_PORT_VERSATZ || 0);
const BILDER = process.env.PN_BILDER;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const fehler = [];

// ---------- Board ----------
const T0 = Date.now() - 60_000;
const idee = (text, g) => ({ text, von: 'g:a', name: 'Anna', t: T0, ...(g ? { g } : {}) });
const absatz = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t, styles: {} }] });
const KOMMENTARE = [
  { id: 'c-n1', nodeId: 'n1', msgs: [{ author: 'Ada', text: 'Zahl bitte prüfen', at: '2026-12-10T08:00:00.000Z' }] },
  { id: 'k1', nodeId: 'b1', teil: 'i1', msgs: [{ author: 'Ben', text: 'Größer als letztes Jahr?', at: '2026-12-10T09:00:00.000Z' }, { author: 'Anna', text: 'Ja, 30 qm', at: '2026-12-10T09:05:00.000Z' }] },
  { id: 'k2', nodeId: 'b1', teil: 'i5', msgs: [{ author: 'Cleo', text: 'Deko wechselt monatlich', at: '2026-12-11T09:00:00.000Z' }] },
];
const BUBBLES = {
  id: 'b1', type: 'bubbles', position: { x: 380, y: 40 }, width: 820, height: 560,
  data: { title: 'Ideen', frage: 'Was brauchen wir?', stimmen: {}, abstimmung: { phase: 'aus', punkte: 3, t: 0 },
    gruppen: { g1: { name: 'Messe', farbe: 0, t: T0 }, g2: { name: 'Showroom', farbe: 3, t: T0 } },
    ideen: { i1: idee('Messestand', 'g1'), i2: idee('Empfangstresen', 'g1'), i5: idee('Schaufenster', 'g2'), i6: idee('Lichtplanung', 'g2'), i7: idee('Eiche geölt'), i9: idee('Podcast') } },
};
const NOTIZ = { id: 'n1', type: 'note', position: { x: 40, y: 80 }, width: 300, height: 200, data: { title: 'Einstieg', blocks: [absatz('Erstens: worum es geht.'), absatz('Zweitens: was wir entscheiden.')] } };
const RAHMEN = { id: 'r1', type: 'frame', position: { x: 0, y: 0 }, width: 1240, height: 640, data: { name: 'Workshop' } };
const stand = ({ rolle, ohneRahmen } = {}) => ({
  boards: [{ id: 'x', name: 'Workshop', edges: [], drawings: [], comments: KOMMENTARE,
    ...(rolle ? { geteiltRolle: rolle, geteiltVon: 'u-fremd', geteiltName: 'Ada' } : {}),
    nodes: [...(ohneRahmen ? [] : [RAHMEN]), NOTIZ, BUBBLES] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['x'] }] }], activeId: 'x', view: 'board',
  cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false,
});

async function geraet(name, st, { viewport = { width: 1400, height: 900 }, look = null, mobil = false, anfragen = null, autor = 'Cleo' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'de-DE', colorScheme: look?.theme === 'dark' ? 'dark' : 'light',
    ...(mobil ? { isMobile: true, hasTouch: true } : {}) });
  await ctx.addInitScript(({ s, look, autor }) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-board')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
    if (autor) localStorage.setItem('pixinotes:author', autor);
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, ...(look ? { theme: look.theme, ui: { ...look } } : { theme: 'light' }) }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, { s: st, look, autor });
  // Esc-Sperre im Vollbild mitschreiben (die echte Sperre bleibt in Kraft)
  await ctx.addInitScript(() => {
    window.__sperre = [];
    const kb = navigator.keyboard;
    if (kb?.lock) {
      const l = kb.lock.bind(kb); const u = kb.unlock.bind(kb);
      kb.lock = (k) => { window.__sperre.push(`lock:${(k ?? []).join(',')}`); return l(k); };
      kb.unlock = () => { window.__sperre.push('unlock'); return u(); };
    }
  });
  const P = await ctx.newPage();
  const dialoge = [];
  P.on('dialog', (d) => { dialoge.push(d.message()); void d.dismiss(); });
  P.on('pageerror', (e) => { fehler.push(`${name}: ${e.message}`); console.log(`    PAGEERROR ${name}:`, e.message.slice(0, 200)); });
  if (anfragen) P.on('request', (q) => { try { anfragen.push(new URL(q.url()).pathname); } catch { /* */ } });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.bub-blase', { timeout: 30000 });
  await bild(P, 3);
  return { ctx, P, dialoge, cdp: null };
}
const bilder = async (P, n) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, `m608-${n}.png`) }); };
const brett = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards.find((b) => b.id === 'x'));
const faden = async (P, id) => ((await brett(P)).comments ?? []).find((c) => c.id === id);
const voll = (P) => P.evaluate(() => document.fullscreenElement?.tagName ?? null);
const sperre = (P) => P.evaluate(() => window.__sperre.slice());
/** Steht das Element sichtbar im Vollbild-Element und trifft ein Klick in seiner Mitte genau es (nicht etwas darüber)? */
const oben = (P, sel) => P.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return 'fehlt';
  const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return `klein ${r.width}x${r.height}`;
  const vb = document.fullscreenElement;
  if (vb && !vb.contains(e)) return 'nicht im Vollbild-Element';
  const t = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 14));
  if (!t || !(t === e || e.contains(t))) return `verdeckt von ${t?.className || t?.tagName}`;
  if (r.bottom > innerHeight + 1 || r.top < -1) return `außerhalb ${Math.round(r.top)}..${Math.round(r.bottom)}`;
  return true;
}, sel);
/** Klicken und gleich danach (vor dem nächsten Bild) nachsehen, wo der Fokus steht — eine schnell getippte Taste ginge
 *  sonst an die Präsentation (Kürzel) statt ins Feld */
const fokusSofort = (P, sel) => P.evaluate(async (s) => {
  document.querySelector(s).click();
  await new Promise((r) => setTimeout(r, 0));
  const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}.${[...a.classList].join('.')}` : '';
}, sel);
const aktiv = (P) => P.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}.${[...a.classList].join('.')}` : ''; });
/** Vollbild per echter Nutzergeste (CDP mit userGesture) — wie ein Klick auf einen Knopf, der requestFullscreen ruft */
async function vollbildAn(B) {
  B.cdp ??= await B.ctx.newCDPSession(B.P);
  await B.cdp.send('Runtime.evaluate', { expression: 'document.documentElement.requestFullscreen()', userGesture: true, awaitPromise: true });
  return warteBis(async () => (await voll(B.P)) === 'HTML', { ms: 5000 });
}
const vortragAuf = async (P) => {
  await P.keyboard.press('Escape'); await P.mouse.click(1380, 880); await bild(P);
  await P.keyboard.press('Alt+P');
  await P.waitForSelector('.presenter', { timeout: 8000 }); await bild(P, 3);
};
/** In der Präsentation zur Folie mit `sel` blättern (Notiz: .slide-note, Bubbles: .bub) */
const aufFolie = async (P, sel) => {
  for (let i = 0; i < 6 && !(await P.locator(`.presenter-slide ${sel}`).count()); i++) {
    await P.locator('[data-taste="vortrag-weiter"]').click(); await bild(P, 3);
  }
  for (let i = 0; i < 6 && !(await P.locator(`.presenter-slide ${sel}`).count()); i++) {
    await P.locator('[data-taste="vortrag-zurueck"]').click(); await bild(P, 3);
  }
  return (await P.locator(`.presenter-slide ${sel}`).count()) > 0;
};
const blase = (P, id, wo = '') => P.locator(`${wo} .bub-blase[data-id="${id}"]`.trim());
const hervor = (P, wo = '') => P.evaluate((w) => document.querySelector(`${w} .bub-blase.hervor`.trim())?.getAttribute('data-id') ?? null, wo);
/** Die Blase antippen, sobald sie steht (die Physik setzt sie erst) */
async function tippe(P, id, wo = '') {
  await warteBis(async () => (await blase(P, id, wo).evaluate((el) => el.style.transform.includes('translate')).catch(() => false)), { ms: 8000 });
  await blase(P, id, wo).click();
  return warteBis(async () => (await hervor(P, wo)) === id, { ms: 6000 });
}

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: Präsentation im Vollbild – Kommentar-Spalte ════');
{
  const B = await geraet('A', stand({ ohneRahmen: true }));
  const { P } = B;
  await vortragAuf(P);
  pruefe('A0 die Präsentation läuft im echten Vollbild', await warteBis(async () => (await voll(P)) === 'HTML', { ms: 5000 }));
  pruefe('A1 Esc gehört im Vollbild der Präsentation (Keyboard Lock auf Escape)', await warteBis(async () => (await sperre(P)).includes('lock:Escape'), { ms: 4000 }), await sperre(P));
  await aufFolie(P, '.slide-note');
  await P.keyboard.press('k');
  await P.waitForSelector('.folien-kommentare', { timeout: 5000 });
  pruefe('A2 Spalte sichtbar und klickbar im Vollbild (Feld, Antworten, Bearbeiten)', (await oben(P, '.fk-eingabe')) === true && (await oben(P, '[data-taste="folien-antworten"]')) === true, [await oben(P, '.fk-eingabe'), await oben(P, '[data-taste="folien-antworten"]')]);
  // anlegen
  await P.locator('.fk-eingabe').click();
  await P.keyboard.insertText('Neuer Punkt im Vortrag');
  await P.keyboard.press('Enter');
  const neu = await gespeichert(P, (s) => s.boards[0].comments.some((c) => c.nodeId === 'n1' && c.msgs.some((m) => m.text === 'Neuer Punkt im Vortrag')));
  pruefe('A3 neuer Kommentar per Enter angelegt und gespeichert', !!neu?.boards[0].comments.find((c) => c.msgs.some((m) => m.text === 'Neuer Punkt im Vortrag')));
  pruefe('A4 Vollbild und Präsentation bleiben', (await voll(P)) === 'HTML' && (await P.locator('.presenter').count()) === 1);
  // antworten: Fokus ins Feld
  const sofort = await fokusSofort(P, '.fk-faden[data-faden="c-n1"] [data-taste="folien-antworten"]');
  pruefe('A5 „Antworten" legt den Fokus sofort ins Feld (noch im selben Bild)', sofort.startsWith('textarea.fk-eingabe'), sofort);
  // M608: gleich weitertippen (echte Tasten, keine Pause) — kein Buchstabe darf als Kürzel an die Präsentation gehen
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-antworten"]').click();
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-antworten"]').click();
  await P.keyboard.type('Mache ich so');
  await P.keyboard.press('Enter');
  pruefe('A6 Antwort hängt am Gespräch, vollständig getippt (kein Buchstabe als Kürzel verloren)', await warteBis(async () => (await faden(P, 'c-n1'))?.msgs[1]?.text === 'Mache ich so', { ms: 6000 })
    && (await P.locator('.presenter.mit-stift').count()) === 0, (await faden(P, 'c-n1'))?.msgs);
  // bearbeiten
  await P.locator('.fk-faden[data-faden="c-n1"] .fk-beitrag').first().hover();
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-kommentar-bearbeiten"]').first().click();
  await P.waitForSelector('[data-taste="folien-kommentar-entwurf"]', { timeout: 3000 });
  pruefe('A7 Bearbeiten-Feld sichtbar und hat den Fokus', (await oben(P, '[data-taste="folien-kommentar-entwurf"]')) === true && (await aktiv(P)).startsWith('textarea'));
  await P.keyboard.press('Escape');
  pruefe('A8 Esc bricht nur das Bearbeiten ab (Spalte, Präsentation, Vollbild bleiben)', await warteBis(async () => (await P.locator('[data-taste="folien-kommentar-entwurf"]').count()) === 0, { ms: 3000 })
    && (await P.locator('.folien-kommentare').count()) === 1 && (await P.locator('.presenter').count()) === 1 && (await voll(P)) === 'HTML');
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-kommentar-bearbeiten"]').first().click();
  await P.locator('[data-taste="folien-kommentar-entwurf"]').fill('Zahl bitte prüfen (Quelle?)');
  await P.keyboard.press('Enter');
  pruefe('A9 Enter speichert die Änderung (mit Vermerk „bearbeitet")', await warteBis(async () => { const f = await faden(P, 'c-n1'); return f?.msgs[0].text === 'Zahl bitte prüfen (Quelle?)' && !!f.msgs[0].bearbeitet; }, { ms: 6000 }));
  // erledigen
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-erledigt"]').click();
  pruefe('A10 Erledigt', await warteBis(async () => (await faden(P, 'c-n1'))?.resolved === true, { ms: 6000 }));
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-erledigt"]').click();
  // löschen: Rückfrage in der Spalte, Enter auf „Löschen"
  await P.locator('.fk-faden[data-faden="c-n1"] [data-taste="folien-kommentar-loeschen"]').last().click();
  pruefe('A11 Löschen fragt in der Spalte nach (Knopf hat den Fokus, sichtbar im Vollbild)', await warteBis(async () => (await aktiv(P)).includes('fk-ja'), { ms: 3000 }) && (await oben(P, '[data-taste="folien-kommentar-loeschen-ja"]')) === true, await aktiv(P));
  await P.keyboard.press('Enter');
  pruefe('A12 Enter auf „Löschen" entfernt den Beitrag', await warteBis(async () => (await faden(P, 'c-n1'))?.msgs.length === 1, { ms: 6000 }));
  pruefe('A13 kein Browser-Dialog (window.confirm) im Vollbild', B.dialoge.length === 0, B.dialoge);
  // Tab bleibt in der Präsentation
  await P.locator('.fk-eingabe').focus();
  await P.keyboard.press('Shift+Tab');
  pruefe('A14 Tab führt zu einem Knopf der Präsentation, nicht ins Leere', await P.evaluate(() => !!document.activeElement?.closest('.presenter') && document.activeElement !== document.body));
  await bilder(P, 'a-spalte');
  // Esc-Stapel
  await P.locator('.fk-eingabe').focus();
  await P.keyboard.press('Escape');
  pruefe('A15 Esc im Feld: Feld verlassen, Spalte bleibt', !(await aktiv(P)).startsWith('textarea') && (await P.locator('.folien-kommentare').count()) === 1);
  await P.keyboard.press('Escape');
  pruefe('A16 Esc: Spalte zu, Präsentation bleibt im Vollbild', await warteBis(async () => (await P.locator('.folien-kommentare').count()) === 0, { ms: 3000 }) && (await P.locator('.presenter').count()) === 1 && (await voll(P)) === 'HTML');
  await P.keyboard.press('Escape');
  pruefe('A17 Esc: Präsentation zu, Vollbild beendet, Sperre gelöst', await warteBis(async () => (await P.locator('.presenter').count()) === 0 && !(await voll(P)), { ms: 5000 })
    && await warteBis(async () => (await sperre(P)).at(-1) === 'unlock', { ms: 3000 }), await sperre(P));
  await B.ctx.close();
}

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Ideen-Bubbles auf dem Board ════');
{
  const B = await geraet('B', stand());
  const { P } = B;
  pruefe('B1 eine Zahl an jeder Idee mit Kommentaren (2 und 1)', await warteBis(async () => JSON.stringify(await P.locator('.bubk-zahl').allTextContents()) === '["2","1"]', { ms: 8000 }), await P.locator('.bubk-zahl').allTextContents());
  // M605: im Aufbau-Modus versteckt ein Stylesheet die Teile über `data-teil` – der Kommentar muss mit seiner Idee gehen
  pruefe('B1b der Kommentar trägt den Teil seiner Idee (Aufbau-Modus versteckt beide)', await P.evaluate(() => {
    const z = document.querySelector('.bubk-zahl')?.closest('.bubk'); const id = z?.getAttribute('data-idee');
    return !!id && z.getAttribute('data-teil') === id && !!document.querySelector(`.bub-blase[data-teil="${id}"]`);
  }));
  pruefe('B2 kein Pin an der Kartenecke für Gespräche an Ideen (nur der der Notiz)', (await P.locator('.comment-pin').count()) === 1);
  const zahl = await P.locator('.bubk[data-idee="i1"] .bubk-zahl').boundingBox();
  const bl = await blase(P, 'i1').boundingBox();
  pruefe('B3 die Zahl sitzt am Rand der Idee', !!zahl && !!bl && zahl.x + zahl.width / 2 > bl.x + bl.width * 0.6 && zahl.y + zahl.height / 2 > bl.y + bl.height * 0.6
    && zahl.x < bl.x + bl.width + 20 && zahl.y < bl.y + bl.height + 20, { zahl, bl });
  await P.locator('.bubk[data-idee="i1"] .bubk-zahl').click();
  pruefe('B4 ein Tipp auf die Zahl hebt die Idee hervor', await warteBis(async () => (await hervor(P)) === 'i1', { ms: 5000 }));
  await P.waitForSelector('.bubk-faden', { timeout: 5000 });
  const fb = await P.locator('.bubk-faden').boundingBox();
  const hb = await blase(P, 'i1').boundingBox();
  pruefe('B5 das Gespräch steht unter der Idee, mit beiden Beiträgen', !!fb && !!hb && fb.y >= hb.y + hb.height - 2 && (await P.locator('.bubk-faden .bubk-beitrag').count()) === 2, { fb, hb });
  pruefe('B6 das Feld ist klickbar', (await oben(P, '.bubk-faden .bubk-eingabe')) === true, await oben(P, '.bubk-faden .bubk-eingabe'));
  await bilder(P, 'b-hervor');
  await P.locator('.bubk-faden .bubk-eingabe').click();
  await P.keyboard.insertText('Mit Lounge-Ecke');
  await P.keyboard.press('Enter');
  pruefe('B7 Antwort hängt am offenen Gespräch der Idee', await warteBis(async () => (await faden(P, 'k1'))?.msgs.length === 3, { ms: 6000 }));
  await P.keyboard.press('Escape');
  pruefe('B8 Esc im Feld: Feld verlassen, Idee bleibt hervorgehoben', await warteBis(async () => !(await aktiv(P)).startsWith('textarea'), { ms: 2000 }) && (await hervor(P)) === 'i1');
  await P.keyboard.press('Escape');
  pruefe('B9 Esc: Hervorhebung zu', await warteBis(async () => (await hervor(P)) === null, { ms: 3000 }));
  // neue Idee kommentieren
  await tippe(P, 'i9');
  await P.waitForSelector('.bubk[data-idee="i9"] .bubk-neu', { timeout: 4000 });
  pruefe('B10 ohne Kommentar: nur der leise Knopf „Kommentieren"', (await P.locator('.bubk[data-idee="i9"] .bubk-faden').count()) === 0 && (await oben(P, '.bubk[data-idee="i9"] .bubk-neu')) === true);
  const sofortB = await fokusSofort(P, '.bubk[data-idee="i9"] .bubk-neu');
  pruefe('B11 „Kommentieren" öffnet das Feld mit Fokus (sofort, noch im selben Bild)', sofortB.startsWith('textarea.bubk-eingabe'), sofortB);
  await P.keyboard.insertText('Wer spricht?');
  await P.keyboard.press('Enter');
  const st = await gespeichert(P, (s) => s.boards[0].comments.some((c) => c.teil === 'i9'));
  const k9 = st?.boards[0].comments.find((c) => c.teil === 'i9');
  pruefe('B12 neues Gespräch mit teil = Idee gespeichert (nodeId = Karte, ohne Seite)', !!k9 && k9.nodeId === 'b1' && k9.seite == null && k9.msgs[0].text === 'Wer spricht?' && k9.msgs[0].author === 'Cleo', k9);
  await P.keyboard.press('Escape'); await P.keyboard.press('Escape');
  await warteBis(async () => (await hervor(P)) === null, { ms: 3000 });
  // einblenden
  await P.locator('.react-flow__node[data-id="b1"] .bub-frage').hover();
  await P.locator('[data-taste="bub-kommentare"]').click();
  pruefe('B13 „Kommentare einblenden": an jeder Idee mit Kommentar der letzte Beitrag als Sprechblase', await warteBis(async () => (await P.locator('.bubk-sprech').count()) === 3, { ms: 4000 })
    && (await P.locator('.bubk-zahl').count()) === 0 && /Wer spricht\?/.test(await P.locator('.bubk[data-idee="i9"] .bubk-sprech').innerText()));
  pruefe('B14 der Schalter zeigt seinen Zustand (aria-pressed)', (await P.locator('[data-taste="bub-kommentare"]').getAttribute('aria-pressed')) === 'true');
  await bilder(P, 'b-eingeblendet');
  await P.locator('.bubk[data-idee="i5"] .bubk-sprech').click();
  pruefe('B15 ein Tipp auf die Sprechblase hebt ihre Idee hervor', await warteBis(async () => (await hervor(P)) === 'i5', { ms: 4000 }));
  await P.keyboard.press('Escape');
  await warteBis(async () => (await hervor(P)) === null, { ms: 3000 });
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForSelector('.bubk-zahl', { timeout: 15000 });
  pruefe('B16 nach dem Neuladen: alle Kommentare an Ideen da (Zahlen 3, 1, 1)', await warteBis(async () => JSON.stringify((await P.locator('.bubk-zahl').allTextContents()).sort()) === '["1","1","3"]', { ms: 8000 }), await P.locator('.bubk-zahl').allTextContents());
  pruefe('B17 kein Browser-Dialog', B.dialoge.length === 0, B.dialoge);
  await B.ctx.close();
}

// ══ C ═══════════════════════════════════════════════════════════════
console.log('\n════ C: Bubbles in der Präsentation im Vollbild ════');
{
  const B = await geraet('C', stand({ ohneRahmen: true }));
  const { P } = B;
  await vortragAuf(P);
  pruefe('C0 Bubbles-Folie im Vollbild', await aufFolie(P, '.bub') && (await voll(P)) === 'HTML');
  const W = '.presenter-slide';
  pruefe('C1 Zahlen an den Ideen auch auf der Folie', await warteBis(async () => (await P.locator(`${W} .bubk-zahl`).count()) === 2, { ms: 8000 }));
  await tippe(P, 'i1', W);
  await P.waitForSelector(`${W} .bubk-faden`, { timeout: 5000 });
  pruefe('C2 hervorgehoben: Gespräch darunter, sichtbar und klickbar im Vollbild', (await oben(P, `${W} .bubk-faden .bubk-eingabe`)) === true && (await oben(P, `${W} .bubk-faden .bubk-beitrag`)) === true,
    [await oben(P, `${W} .bubk-faden .bubk-eingabe`), await oben(P, `${W} .bubk-faden .bubk-beitrag`)]);
  await bilder(P, 'c-folie-hervor');
  await P.locator(`${W} .bubk-faden .bubk-eingabe`).click();
  await P.keyboard.insertText('Im Vortrag ergänzt');
  // Leertaste im Feld blättert nicht weiter
  await P.keyboard.press(' ');
  await P.keyboard.press('Enter');
  pruefe('C3 kommentieren auf der Folie (Leertaste blättert nicht)', await warteBis(async () => (await faden(P, 'k1'))?.msgs.at(-1)?.text === 'Im Vortrag ergänzt', { ms: 6000 })
    && (await P.locator(`${W} .bub`).count()) === 1);
  // bearbeiten und löschen auch hier
  await P.locator(`${W} .bubk-beitrag`).last().hover();
  await P.locator(`${W} [data-taste="bub-kommentar-bearbeiten"]`).last().click();
  await P.locator(`${W} [data-taste="bub-kommentar-entwurf"]`).fill('Im Vortrag ergänzt (Anna)');
  await P.keyboard.press('Enter');
  pruefe('C4 bearbeiten im Gespräch der Idee', await warteBis(async () => (await faden(P, 'k1'))?.msgs.at(-1)?.text === 'Im Vortrag ergänzt (Anna)', { ms: 6000 }));
  await P.locator(`${W} .bubk-beitrag`).last().hover();
  await P.locator(`${W} [data-taste="bub-kommentar-loeschen"]`).last().click();
  await P.locator(`${W} [data-taste="bub-kommentar-loeschen-ja"]`).click();
  pruefe('C5 löschen mit Rückfrage im Gespräch (kein Browser-Dialog)', await warteBis(async () => (await faden(P, 'k1'))?.msgs.length === 2, { ms: 6000 }) && B.dialoge.length === 0);
  await P.locator(`${W} .bubk-faden .bubk-eingabe`).focus();
  await P.keyboard.press('Escape');
  pruefe('C6 Esc im Feld: Feld verlassen — Hervorhebung, Präsentation, Vollbild bleiben', await warteBis(async () => !(await aktiv(P)).startsWith('textarea'), { ms: 2000 })
    && (await hervor(P, W)) === 'i1' && (await P.locator('.presenter').count()) === 1 && (await voll(P)) === 'HTML');
  await P.keyboard.press('Escape');
  pruefe('C7 Esc: Hervorhebung zu — die Präsentation bleibt (vorher endete hier der Vortrag)', await warteBis(async () => (await hervor(P, W)) === null, { ms: 3000 })
    && (await P.locator('.presenter').count()) === 1 && (await voll(P)) === 'HTML');
  await P.locator(`${W} [data-taste="bub-kommentare"]`).click();
  pruefe('C8 „Kommentare einblenden" auf der Folie', await warteBis(async () => (await P.locator(`${W} .bubk-sprech`).count()) === 2, { ms: 4000 }) && (await oben(P, `${W} .bubk[data-idee="i5"] .bubk-sprech`)) === true);
  await bilder(P, 'c-folie-eingeblendet');
  await P.keyboard.press('k');
  await P.waitForSelector('.folien-kommentare', { timeout: 4000 });
  pruefe('C9 Kommentar-Spalte nennt die Idee je Gespräch', /Idee: Messestand/.test(await P.locator('.folien-kommentare').innerText()) && /Idee: Schaufenster/.test(await P.locator('.folien-kommentare').innerText()));
  await P.keyboard.press('Escape');
  await warteBis(async () => (await P.locator('.folien-kommentare').count()) === 0, { ms: 3000 });
  await P.keyboard.press('Escape');
  pruefe('C10 Esc beendet danach die Präsentation', await warteBis(async () => (await P.locator('.presenter').count()) === 0, { ms: 4000 }));
  await B.ctx.close();
}

// ══ D ═══════════════════════════════════════════════════════════════
console.log('\n════ D: Rahmen-Reise im Vollbild ════');
{
  const B = await geraet('D', stand());
  const { P } = B;
  const inReise = () => P.evaluate(() => document.documentElement.hasAttribute('data-rahmen-reise'));
  await P.locator('.react-flow__node[data-id="r1"] .frame-head').dblclick();
  pruefe('D0 Reise läuft', await warteBis(inReise, { ms: 6000 }));
  pruefe('D1 Vollbild an, Esc gehört der Reise (Keyboard Lock)', await vollbildAn(B) && await warteBis(async () => (await sperre(P)).includes('lock:Escape'), { ms: 3000 }), await sperre(P));
  await bild(P, 4);
  await P.locator('.comment-pin').first().click();
  await P.waitForSelector('.comment-panel', { timeout: 4000 });
  pruefe('D2 Gespräch der Karte offen, sichtbar und klickbar im Vollbild', (await oben(P, '.comment-panel .comment-input')) === true, await oben(P, '.comment-panel .comment-input'));
  await P.locator('.comment-panel .comment-input').last().click();
  await P.keyboard.insertText('Auf der Reise beantwortet');
  await P.keyboard.press('Enter');
  pruefe('D3 Antwort auf der Reise gespeichert', await warteBis(async () => (await faden(P, 'c-n1'))?.msgs.length === 2, { ms: 6000 }));
  await P.keyboard.press('Escape');
  pruefe('D4 Esc schließt zuerst das Gespräch — Reise und Vollbild bleiben', await warteBis(async () => (await P.locator('.comment-panel').count()) === 0, { ms: 3000 }) && await inReise() && (await voll(P)) === 'HTML');
  await P.locator('.comment-pin').first().click();
  await P.waitForSelector('.comment-panel', { timeout: 4000 });
  await P.locator('.comment-panel-head').click();
  await P.keyboard.press('Escape');
  pruefe('D5 auch mit dem Fokus außerhalb des Feldes: erst das Gespräch', await warteBis(async () => (await P.locator('.comment-panel').count()) === 0, { ms: 3000 }) && await inReise());
  await P.keyboard.press('Escape');
  pruefe('D6 dann beendet Esc die Reise, die Sperre wird gelöst', await warteBis(async () => !(await inReise()), { ms: 4000 }) && await warteBis(async () => (await sperre(P)).at(-1) === 'unlock', { ms: 3000 }), await sperre(P));
  await B.ctx.close();
}

// ══ E ═══════════════════════════════════════════════════════════════
console.log('\n════ E: Karten-Fokus „Nur Inhalt" mit Bubbles ════');
{
  const B = await geraet('E', stand({ ohneRahmen: true }));
  const { P } = B;
  const rein = () => P.evaluate(() => document.documentElement.dataset.rein ?? null);
  const k = await P.locator('.react-flow__node[data-id="b1"]').boundingBox();
  await P.mouse.click(k.x + 60, k.y + 14); await bild(P);
  await P.locator('.react-flow__node[data-id="b1"]').evaluate((el) => el.focus());
  await P.keyboard.press('Enter');
  await P.waitForSelector('.app.focus-mode', { timeout: 6000 });
  await bild(P, 4);
  await P.keyboard.press('f');
  pruefe('E0 „Nur Inhalt" im Vollbild, Esc gesperrt', await warteBis(async () => (await rein()) === 'fokus' && (await voll(P)) === 'HTML', { ms: 5000 }) && await warteBis(async () => (await sperre(P)).includes('lock:Escape'), { ms: 3000 }));
  await tippe(P, 'i5');
  await P.waitForSelector('.bubk-faden', { timeout: 4000 });
  pruefe('E1 Gespräch unter der Idee im Vollbild sichtbar', (await oben(P, '.bubk-faden .bubk-beitrag')) === true, await oben(P, '.bubk-faden .bubk-beitrag'));
  await bilder(P, 'e-fokus-rein');
  await P.locator('.bubk-faden .bubk-eingabe').click();
  await P.keyboard.press('Escape');
  pruefe('E2 Esc im Feld: Feld verlassen, alles andere bleibt', !(await aktiv(P)).startsWith('textarea') && (await hervor(P)) === 'i5' && (await rein()) === 'fokus');
  await P.keyboard.press('Escape');
  pruefe('E3 Esc: Hervorhebung zu, „Nur Inhalt" bleibt', await warteBis(async () => (await hervor(P)) === null, { ms: 3000 }) && (await rein()) === 'fokus');
  await P.keyboard.press('Escape');
  pruefe('E4 Esc: „Nur Inhalt" endet, der Fokus bleibt offen', await warteBis(async () => (await rein()) === null, { ms: 3000 }) && (await P.locator('.app.focus-mode').count()) === 1);
  await B.ctx.close();
}

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Nur lesen ════');
{
  const B = await geraet('F', stand({ rolle: 'lesen', ohneRahmen: true }));
  const { P } = B;
  pruefe('F1 Zahlen sichtbar', await warteBis(async () => (await P.locator('.bubk-zahl').count()) === 2, { ms: 8000 }));
  await P.locator('.bubk[data-idee="i1"] .bubk-zahl').click();
  await P.waitForSelector('.bubk-faden', { timeout: 4000 });
  pruefe('F2 Gespräch lesbar, ohne Feld, ohne Bearbeiten/Löschen/Erledigt', (await P.locator('.bubk-faden .bubk-beitrag').count()) === 2 && (await P.locator('.bubk-faden .bubk-schreiben, .bubk-faden .bubk-werkzeug, .bubk-faden .bubk-erledigt').count()) === 0);
  await P.keyboard.press('Escape');
  await tippe(P, 'i9');
  pruefe('F3 ohne Kommentar: kein „Kommentieren"', (await P.locator('.bubk-neu').count()) === 0);
  await vortragAuf(P);
  await aufFolie(P, '.slide-note');
  await P.keyboard.press('k');
  await P.waitForSelector('.folien-kommentare', { timeout: 4000 });
  pruefe('F4 Spalte in der Präsentation ohne Feld und ohne Bearbeiten/Löschen', (await P.locator('.folien-kommentare .fk-eingabe, [data-taste="folien-kommentar-bearbeiten"], [data-taste="folien-kommentar-loeschen"]').count()) === 0);
  await B.ctx.close();
}

// ══ G ═══════════════════════════════════════════════════════════════
console.log('\n════ G: Handy mit Bildschirmtastatur ════');
{
  const B = await geraet('G', stand({ ohneRahmen: true }), { viewport: { width: 390, height: 780 }, mobil: true });
  const { P } = B;
  const tastatur = (an) => P.evaluate((a) => {
    document.documentElement.dataset.keyboard = a ? 'on' : 'off';
    document.documentElement.style.setProperty('--kb', a ? '320px' : '0px');
  }, an);
  await P.keyboard.press('Alt+P');
  await P.waitForSelector('.presenter', { timeout: 8000 });
  await aufFolie(P, '.slide-note');
  await P.keyboard.press('k');
  await P.waitForSelector('.folien-kommentare', { timeout: 4000 });
  await P.locator('.fk-eingabe').tap();
  await tastatur(true); await bild(P, 3);
  const r = await P.locator('.fk-eingabe').boundingBox();
  pruefe('G1 Präsentation: das Eingabefeld steht über der Tastatur (vorher darunter)', !!r && r.y + r.height <= 780 - 320 + 1 && r.y > 0, r);
  await bilder(P, 'g-handy-spalte');
  await tastatur(false);
  await B.ctx.close();
}

// ══ K ═══════════════════════════════════════════════════════════════
console.log('\n════ K: Kontraste ════');
{
  const fehlt = [];
  for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['agency', 'light'], ['agency', 'dark'], ['pixel', 'light'], ['pixel', 'dark']]) {
    const B = await geraet(`K-${design}-${theme}`, stand({ ohneRahmen: true }), { look: { design, theme } });
    const { P } = B;
    await warteBis(async () => (await P.locator('.bubk-zahl').count()) === 2, { ms: 8000 });
    const t = [...await kontrastScan(P, '.bubk[data-idee="i1"] .bubk-zahl')];
    await P.locator('.react-flow__node[data-id="b1"] .bub-frage').hover();
    await P.locator('[data-taste="bub-kommentare"]').click();
    await warteBis(async () => (await P.locator('.bubk-sprech').count()) === 2, { ms: 4000 });
    t.push(...await kontrastScan(P, '.bubk[data-idee="i5"] .bubk-sprech'));
    await P.locator('.bubk[data-idee="i1"] .bubk-sprech').click();
    await P.waitForSelector('.bubk-faden', { timeout: 4000 });
    await bild(P, 4);
    t.push(...await kontrastScan(P, '.bubk-faden'));
    if (t.length) fehlt.push(`${design}/${theme}: ${t.map(trefferZeile).join(' | ')}`);
    if (design === 'klassisch') await bilder(P, `k-${theme}`);
    await B.ctx.close();
  }
  pruefe('K1 Zahl, Sprechblase und Gespräch: Schrift ≥ 4,5:1 in Klassisch, Agency und pix·el, hell und dunkel', fehlt.length === 0, fehlt.join('\n      '));
  const fehlt2 = [];
  for (const theme of ['light', 'dark']) {
    const B = await geraet(`K2-${theme}`, stand({ ohneRahmen: true }), { look: { design: 'klassisch', theme } });
    await vortragAuf(B.P);
    await aufFolie(B.P, '.slide-note');
    await B.P.keyboard.press('k');
    await B.P.waitForSelector('.folien-kommentare', { timeout: 4000 });
    await B.P.locator('.fk-beitrag').first().hover();
    const t = await kontrastScan(B.P, '.folien-kommentare');
    if (t.length) fehlt2.push(`${theme}: ${t.map(trefferZeile).join(' | ')}`);
    await B.ctx.close();
  }
  pruefe('K2 Kommentar-Spalte der Präsentation (mit Bearbeiten/Löschen): ≥ 4,5:1 hell und dunkel', fehlt2.length === 0, fehlt2.join('\n      '));
}

// ══ S ═══════════════════════════════════════════════════════════════
console.log('\n════ S: Start-Paket ════');
{
  const anfragen = [];
  // wie m588: ein Board ohne Karten, die ihre Teile nachladen (Notizen holen den Editor, Gespräche die Kommentar-Ebene)
  const st = stand(); st.boards[0].nodes = [RAHMEN]; st.boards[0].comments = [];
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'de-DE' });
  await ctx.addInitScript((s) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, st);
  const P = await ctx.newPage();
  P.on('request', (q) => { try { anfragen.push(new URL(q.url()).pathname); } catch { /* */ } });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 20000 });
  await P.waitForLoadState('networkidle');
  await bild(P, 3);
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
  console.log(`    Start-JS ${summe} B in ${js.length} Dateien`);
  pruefe('S1 Start-JS ≤ 2 060 000 B (wie m588 A1)', summe <= 2_060_000 && summe > 1_000_000, String(summe));
  pruefe('S2 Kommentare an Ideen kommen mit der Ideen-Karte, nicht im Start', !js.some((f) => /^(BubblesCard|BubblesKommentare|Presenter|RahmenReise)-/.test(f)), js.join(', '));
  await ctx.close();
}

// ══ H ═══════════════════════════════════════════════════════════════
console.log('\n════ H: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 Hilfe nennt M608 (Vollbild, Ideen, einblenden)', /M608/.test(hilfe) && /Kommentare im Vollbild/.test(hilfe) && /Ideen-Bubbles/.test(hilfe));
  pruefe('H2 englische Hilfe nennt M608', /M608/.test(hilfeEn) && /idea bubbles/.test(hilfeEn));
  const keys = ['Kommentare einblenden', 'Kommentieren', 'Kommentar zu dieser Idee…', 'Löschen?', 'Behalten', 'Idee:', '{n} Kommentar', '{n} Kommentare'];
  pruefe('H3 englische Oberfläche: neue Texte übersetzt', keys.every((k) => typeof en[k] === 'string' && en[k].length > 0), keys.filter((k) => !en[k]).join(', '));
  pruefe('H4 Meilenstein-Datei vorhanden', existsSync(path.join(__repo, 'docs/meilensteine/M608-kommentare-praesentation.md')));
}

pruefe('Z keine Seitenfehler', fehler.length === 0, fehler.slice(0, 5));
console.log(`\n${ok} grün, ${bad} rot`);
await browser.close();
app.close();
process.exit(bad ? 1 : 0);
