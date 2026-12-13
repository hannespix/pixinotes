/**
 * M574 — Fokus-Runde in der Zeiterfassung, Hunde mit Aufgabe.
 *
 *   A  Fokus-Runde bedienen: ein Knopf, Aufgabe und Länge erst nach dem Klick; die Runde bucht einen Arbeits-Abschnitt
 *      mit der Aufgabe als Bemerkung und speichert ihr Ende; die Restzeit läuft im Kopf (auch ohne Fokus der Karte und
 *      im weiten Zoom lesbar).
 *   B  Neuladen mitten in der Runde: dieselbe Restzeit, der Wecker ist wieder gestellt.
 *   C  Ende: Hinweis mit „5 Minuten Pause"; nichts wird von selbst geschrieben; die Pause bucht die Runde (25 min)
 *      und startet einen Pausen-Abschnitt; nach der Pause „Nächste Runde"; Stop räumt die Runde ab.
 *   D  Runde ohne Aufgabe übernimmt den laufenden Abschnitt; mit Aufgabe beginnt ein eigener; der Fokus-Knopf beendet
 *      die Runde, die Zeit läuft weiter. Kaputte Daten von außen lassen die Karte heil.
 *   E  Zweites Gerät (derselbe Stand): dieselbe Restzeit. Neuladen auf einem ANDEREN Board: Hinweis kommt trotzdem,
 *      sein Knopf bucht die Pause auf der Karte des anderen Boards.
 *   F  Hunde: Am Ende der Runde bettelt der Mops („Pause?") und der Boxer gähnt — genau einmal, auch wenn danach
 *      50 Minuten voll werden. Ohne Fokus-Runde: nach 50 Minuten Arbeit ohne Pause genau einmal je Phase.
 *      „Bewegung reduzieren": nur die Sprechblase.
 *   G  Ticket nach „Erledigt": Boxer und Mops reagieren, Pixi springt; Rückgängig/Wiederholen und ein Stand, der von
 *      außen kommt (anderes Fenster), lösen nichts aus.
 *   H  Duett: nur bei Nähe (und dann selten); gemessen wird einmal, nicht je Bild; „Bewegung reduzieren": nie.
 *   I  Ohne Hunde: kein Hund-Code geladen, kein Listener, kein Zeitgeber der Hunde; der Wecker läuft nur in einer Runde.
 *   J  Zehn Hunde: Ziehen einer Karte bleibt flüssig, im Zug rechnet kein Hund und kein Duett misst.
 *   K  Englisch: „Focus", Hinweis und Sprechblase „Break?".
 *   L  Start-Paket unter der Grenze; Bild und Film für den Eigentümer.
 */
// Läuft aus dem Repository: `node pruefungen/m574-fokus-und-hunde.mjs`  (PN_BILDER=<ordner> kopiert Bild und Film dorthin)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, copyFileSync, statSync, readdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const PORT = 5574 + Number(process.env.PN_PORT_VERSATZ || 0);
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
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

const ZUSTAND = (nodes, extra = {}) => ({ version: 5, state: { boards: [{ id: 'b1', name: 'Büro', edges: [], drawings: [], nodes }, ...(extra.boards ?? [])],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['b1', ...(extra.boards ?? []).map((b) => b.id)] }] }], activeId: extra.activeId ?? 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false } });
const GROESSE = { mops: [56, 74], boxer: [72, 106] };
const HUND = (id, x, y, rasse, data = {}, k = 3) => ({ id, type: 'hund', position: { x, y }, width: GROESSE[rasse][0] * k, height: GROESSE[rasse][1] * k, autoFit: false, data: { rasse, schlafen: false, ...data } });
const NOTIZ = (id, x, y, text = 'Hallo') => ({ id, type: 'note', position: { x, y }, width: 260, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const FORM = (id, x, y) => ({ id, type: 'shape', position: { x, y }, width: 180, height: 90, data: { shape: 'process', text: 'Schritt' } });
const ZEIT = (id, x, y, data = {}) => ({ id, type: 'time', position: { x, y }, width: 460, height: 380, data: { title: 'Zeiterfassung', segs: [], ...data } });
const KANBAN = (id, x, y) => ({ id, type: 'kanban', position: { x, y }, width: 560, data: { title: 'Aufgaben', items: [
  { id: 'k1', text: 'Angebot schreiben', col: 1 }, { id: 'k2', text: 'Rechnung prüfen', col: 1, subs: [{ id: 'u1', text: 'Betrag', done: false }, { id: 'u2', text: 'Datum', done: true }] }, { id: 'k3', text: 'Post', col: 0 }] } });
const PIXI = (id, x, y) => ({ id, type: 'pixi', position: { x, y }, width: 192, height: 192, autoFit: false, data: {} });

/** Montag, 14.12.2026, 09:00:10 in Berlin (die Seiten laufen in dieser Zeitzone, gleich wo die Prüfung läuft) */
const NEUN = new Date('2026-12-14T09:00:10+01:00');

async function seite(nodes, { uhr = null, reduziert = false, breite = 1280, hoehe = 860, dpr = 1, vorher = null, zustand = null, sprache = null, video = null, ctx: ctxAlt = null } = {}) {
  const ctx = ctxAlt ?? await browser.newContext({ locale: 'de-DE', timezoneId: 'Europe/Berlin', viewport: { width: breite, height: hoehe }, deviceScaleFactor: dpr, reducedMotion: reduziert ? 'reduce' : 'no-preference', ...(video ? { recordVideo: { dir: video, size: { width: breite, height: hoehe } } } : {}) });
  if (!ctxAlt) {
    await ctx.addInitScript(([st, sprache]) => {
      try { if (window !== window.top) return; } catch { return; }
      // Zähler: Fenster-Ereignisse der Arbeit und Hörer darauf (I: ohne Hunde hört niemand zu)
      window.__arbeit = [];
      window.__hoerer = { 'pixinotes:arbeit': 0, 'pixinotes:hund': 0 };
      const dis = window.dispatchEvent.bind(window);
      window.dispatchEvent = (e) => { if (e?.type === 'pixinotes:arbeit') window.__arbeit.push(e.detail?.anlass + (e.detail?.klein ? ':klein' : '')); return dis(e); };
      const an = window.addEventListener.bind(window), ab = window.removeEventListener.bind(window);
      window.addEventListener = (t, ...r) => { if (t in window.__hoerer) window.__hoerer[t] += 1; return an(t, ...r); };
      window.removeEventListener = (t, ...r) => { if (t in window.__hoerer) window.__hoerer[t] -= 1; return ab(t, ...r); };
      if (localStorage.getItem('pixinotes-board')) return;
      localStorage.setItem('pixinotes-onboarded', '1');
      sessionStorage.setItem('pixinotes-hint-shown', '1');
      localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ navLinks: false }));
      if (sprache) localStorage.setItem('pixinotes-sprache', sprache);
      localStorage.setItem('pixinotes-board', JSON.stringify(st));
    }, [zustand ?? ZUSTAND(nodes), sprache]);
    if (vorher) await ctx.addInitScript(vorher);
    if (uhr) await ctx.clock.install({ time: uhr });
  }
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  anfragen = [];
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 30000 });
  if (nodes?.some((n) => n.type === 'hund')) await P.waitForSelector('.react-flow__node-hund .hund canvas', { timeout: 30000 });
  if (nodes?.some((n) => n.type === 'time')) await P.waitForSelector('.react-flow__node-time .time-wrap', { timeout: 30000 });
  if (uhr) await ctx.clock.runFor(600); else await P.waitForTimeout(500);
  return { ctx, P };
}
const warteBis = async (P, fn, ms = 8000, takt = 120) => {
  const ende = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > ende) return null; await P.waitForTimeout(takt); }
};
/** Gespeicherter Stand der Karte (aus dem Store der Seite gelesen: was der Speicher schreiben wird) */
const karte = async (P, ctx, id, uhr = true) => {
  // Der Speicher schreibt verzögert — erst lesen, wenn der Stand zweimal gleich ist
  let alt = null;
  for (let i = 0; i < 40; i++) {
    if (uhr) await ctx.clock.runFor(400); else await P.waitForTimeout(250);
    const neu = await P.evaluate((id) => { const st = JSON.parse(localStorage.getItem('pixinotes-board')).state; for (const b of st.boards) { const n = b.nodes.find((k) => k.id === id); if (n) return JSON.stringify(n.data); } return null; }, id);
    if (neu !== null && neu === alt) return JSON.parse(neu);
    alt = neu;
  }
  return alt ? JSON.parse(alt) : null;
};
const kopf = (P, id = 't1') => P.evaluate((id) => {
  const k = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  const f = k?.querySelector('.time-fokus');
  const r = f?.querySelector('.time-fokus-rest');
  return { text: f ? f.textContent.replace(/\s+/g, ' ').trim() : null, rest: r?.textContent ?? null, art: f?.dataset.art ?? null, laeuft: f?.hasAttribute('data-laeuft') ?? false,
    live: k?.querySelector('.time-live:not(.time-fokus)')?.textContent ?? null, ende: k?.querySelector('.time-fokus-ende .time-fokus-text')?.textContent ?? null,
    knoepfe: [...(k?.querySelectorAll('.time-fokus-ende button') ?? [])].map((b) => b.textContent) };
}, id);
const sek = (mmss) => { const m = /^(\d+):(\d\d)$/.exec(mmss ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hinweis = (P) => P.evaluate(() => { const t = document.querySelector('.toast.show'); return t ? { text: t.textContent, knopf: t.querySelector('[data-taste="hinweis-knopf"]')?.textContent ?? null } : null; });
const waehlen = async (P, id) => { await P.locator(`.react-flow__node[data-id="${id}"] .time-title`).click(); };
const zeitKnopf = (P, text, id = 't1') => P.locator(`.react-flow__node[data-id="${id}"] .time-rec > button`, { hasText: new RegExp(`^\\s*${text}\\s*$`) });
/** Fokus-Runde über die Oberfläche starten */
async function fokusStarten(P, min, aufgabe = '', id = 't1') {
  await waehlen(P, id);
  await zeitKnopf(P, 'Fokus', id).click();
  await P.waitForSelector(`.react-flow__node[data-id="${id}"] .time-fokus-wahl`);
  if (aufgabe) await P.locator(`.react-flow__node[data-id="${id}"] .time-fokus-aufgabe`).fill(aufgabe);
  await P.locator(`.react-flow__node[data-id="${id}"] .time-fokus-wahl button`, { hasText: `${min} min` }).click();
}
/** Hunde beobachten: jede gestartete Aktion und jede gezeigte Sprechblase mit Zeit (Uhr der Seite) */
const hundeBeobachten = (P) => P.evaluate(() => {
  window.__hund = {};
  for (const h of document.querySelectorAll('.react-flow__node-hund .hund')) {
    const id = h.closest('.react-flow__node').dataset.id;
    const l = window.__hund[id] = { aktionen: [], blasen: [], duett: 0, blicke: [] };
    new MutationObserver((rs) => { for (const m of rs) {
      if (m.attributeName === 'data-aktion' && h.dataset.aktion) l.aktionen.push(h.dataset.aktion);
      if (m.attributeName === 'data-duett' && h.dataset.duett) l.duett += 1;
      if (h.dataset.duett && h.dataset.blick && !l.blicke.includes(h.dataset.blick)) l.blicke.push(h.dataset.blick);
    } }).observe(h, { attributes: true, attributeFilter: ['data-aktion', 'data-duett', 'data-blick'] });
    const b = h.querySelector('.hund-blase');
    new MutationObserver(() => { if (b.hasAttribute('data-an')) { const t = b.textContent; if (l.blasen[l.blasen.length - 1] !== t || !l.an) l.blasen.push(t); l.an = true; } else l.an = false; }).observe(b, { attributes: true, attributeFilter: ['data-an'], characterData: true, subtree: true });
  }
});
const hunde = (P) => P.evaluate(() => JSON.parse(JSON.stringify(window.__hund ?? {})));
const hundJetzt = (P, id) => P.evaluate((id) => { const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`); const b = h.querySelector('.hund-blase'); return { aktion: h.dataset.aktion, duett: h.dataset.duett ?? '', blick: h.dataset.blick, blase: b.hasAttribute('data-an') ? b.textContent : '' }; }, id);
const zaehle = (liste, was) => liste.filter((x) => x === was).length;
/** Uhr in Schritten laufen lassen (die Hunde zeichnen 10 Bilder je Sekunde) */
/**
 * Uhr vorstellen. Lange Strecken springen (`fastForward`: fällige Zeitgeber feuern je Sprung höchstens einmal, der Takt
 * der Hunde also einmal je Sprung) und laufen nur die letzten Sekunden Bild für Bild — sonst rechnete jeder Hund jede
 * Zehntelsekunde stundenlanger Arbeit nach, und die Reihe dauerte eine halbe Stunde. Wo es auf jedes Bild ankommt
 * (Duette zählen Bilder, Vielfalt der Aktionen), `echt` setzen. Sprünge höchstens `schritt` lang: so bleibt jedes
 * Ende einer Runde weit unter der Verspätungsgrenze des Weckers (3 min).
 */
const laufe = async (ctx, ms, schritt = 5000, echt = false) => {
  const sprung = echt ? 0 : Math.max(0, ms - 8000);
  for (let t = 0; t < sprung; t += schritt) await ctx.clock.fastForward(Math.min(schritt, sprung - t));
  for (let t = sprung; t < ms; t += Math.min(schritt, 2000)) await ctx.clock.runFor(Math.min(schritt, 2000, ms - t));
};

/* ═══════════════════════ A, B, C: Runde bedienen, neu laden, Ende ═══════════════════════ */
console.log('A  Fokus-Runde starten');
{
  const { ctx, P } = await seite([ZEIT('t1', -230, -190), NOTIZ('n1', 320, -190)], { uhr: NEUN });
  await waehlen(P, 't1');
  const leiste = await P.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id="t1"] .time-rec > *')].map((b) => b.textContent.trim()));
  pruefe('A1 ein neuer Knopf in der Erfassungs-Leiste (Arbeit, Pause, Fokus, Stop), keine Wahl ohne Klick', JSON.stringify(leiste) === JSON.stringify(['Arbeit', 'Pause', 'Fokus', 'Stop']), leiste);
  await zeitKnopf(P, 'Fokus').click();
  const wahl = await P.evaluate(() => { const w = document.querySelector('.time-fokus-wahl'); return w ? { feld: !!w.querySelector('input'), knoepfe: [...w.querySelectorAll('button')].map((b) => b.textContent), fokus: document.activeElement === w.querySelector('input') } : null; });
  pruefe('A2 Klick: Feld für die Aufgabe (im Fokus) und 25 / 50 Minuten', wahl?.feld && wahl.fokus && JSON.stringify(wahl.knoepfe) === JSON.stringify(['25 min', '50 min']), wahl);
  await P.locator('.time-fokus-aufgabe').fill('Angebot Meier');
  await P.locator('.time-fokus-wahl button', { hasText: '25 min' }).click();
  const start = NEUN.getTime();
  const d = await karte(P, ctx, 't1');
  const seg = d?.segs?.[0];
  pruefe('A3 gebucht wie Arbeit: ein laufender Arbeits-Abschnitt ab 09:00 mit der Aufgabe als Bemerkung', d?.segs?.length === 1 && seg.kind === 'arbeit' && seg.start === 540 && seg.end === undefined && seg.note === 'Angebot Meier' && seg.date === '2026-12-14', d?.segs);
  pruefe('A4 gespeichert ist das Ende der Runde (25 min nach dem Start), nicht ein Zähler', d?.fokus?.art === 'fokus' && d.fokus.min === 25 && Math.abs(d.fokus.bis - (start + 25 * 60000)) < 5000 && d.fokus.aufgabe === 'Angebot Meier' && Object.keys(d.fokus).sort().join() === 'art,aufgabe,bis,min', d?.fokus);
  const k1 = await kopf(P);
  pruefe('A5 Kopf der Karte: „Fokus" mit Restzeit knapp unter 25:00', k1.art === 'fokus' && k1.laeuft && /Fokus/.test(k1.text) && sek(k1.rest) <= 1500 && sek(k1.rest) >= 1480, k1);
  await ctx.clock.runFor(60_000);
  const k2 = await kopf(P);
  pruefe('A6 eine Minute später steht eine Minute weniger da', sek(k1.rest) - sek(k2.rest) === 60, { k1: k1.rest, k2: k2.rest });
  await ctx.clock.runFor(1000);
  const k3 = await kopf(P);
  pruefe('A7 die Restzeit läuft sekundengenau', sek(k2.rest) - sek(k3.rest) === 1, { k2: k2.rest, k3: k3.rest });
  const w = await P.evaluate(() => ({ ...window.__pnFokus }));
  pruefe('A8 ein Wecker ist gestellt (ein Zeitgeber für die Runde)', w.laeuft === true && w.gestellt === 1, w);
  // ohne Fokus der Karte: Zeiger weg, Karte abwählen
  await P.mouse.click(1240, 820); await P.mouse.move(1260, 845); await ctx.clock.runFor(800);
  await P.waitForTimeout(500);   // (das Ausblenden ist ein CSS-Übergang: echte Zeit, nicht die gestellte Uhr)
  const ruhe = await P.evaluate(() => {
    const k = document.querySelector('.react-flow__node[data-id="t1"]');
    const sicht = (el) => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && Number(s.opacity) > 0.5 && r.width > 0; };
    return { gewaehlt: k.classList.contains('selected'), rest: sicht(k.querySelector('.time-fokus')), leiste: sicht(k.querySelector('.time-rec')) };
  });
  pruefe('A9 in Ruhe (Karte nicht markiert): Restzeit bleibt sichtbar, die Leiste mit den Knöpfen nicht', !ruhe.gewaehlt && ruhe.rest && !ruhe.leiste, ruhe);
  // weiter Zoom: die Restzeit behält eine lesbare Größe
  const gross = await P.evaluate(() => document.querySelector('.time-fokus-rest').getBoundingClientRect().height);
  await P.mouse.move(640, 430);
  for (let i = 0; i < 12; i++) { await P.keyboard.down('Control'); await P.mouse.wheel(0, 400); await P.keyboard.up('Control'); await ctx.clock.runFor(120); }
  await ctx.clock.runFor(1500);
  const weit = await P.evaluate(() => {
    const k = document.querySelector('.react-flow__node[data-id="t1"]'); const r = k.querySelector('.time-fokus-rest').getBoundingClientRect(); const kr = k.getBoundingClientRect();
    return { weit: !!document.querySelector('[data-weit]'), hoehe: r.height, karte: kr.width, text: k.querySelector('.time-fokus-rest').textContent, titel: k.querySelector('.time-title').getBoundingClientRect().height };
  });
  pruefe('A10 im weiten Zoom bleibt die Restzeit lesbar (Bildschirm-Höhe der Ziffern ≥ 9 px, Titel daneben winzig)', weit.weit && weit.hoehe >= 9 && weit.titel < weit.hoehe && /^\d\d:\d\d$/.test(weit.text), { ...weit, gross });
  for (let i = 0; i < 12; i++) { await P.keyboard.down('Control'); await P.mouse.wheel(0, -400); await P.keyboard.up('Control'); await ctx.clock.runFor(120); }
  await ctx.clock.runFor(1500);

  console.log('B  Neuladen mitten in der Runde');
  await laufe(ctx, 8 * 60_000, 30_000);
  const vor = await kopf(P);
  await karte(P, ctx, 't1');
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node-time .time-fokus-rest', { timeout: 30000 });
  await ctx.clock.runFor(700);
  const nach = await kopf(P);
  pruefe('B1 nach dem Neuladen dieselbe Runde: Restzeit läuft dort weiter (rund 15 Minuten)', nach.art === 'fokus' && nach.laeuft && sek(nach.rest) <= sek(vor.rest) && sek(vor.rest) - sek(nach.rest) < 30 && sek(nach.rest) > 14 * 60 && sek(nach.rest) < 16 * 60, { vor: vor.rest, nach: nach.rest });
  const w2 = await P.evaluate(() => ({ ...window.__pnFokus }));
  pruefe('B2 der Wecker ist wieder gestellt', w2.laeuft === true, w2);

  console.log('C  Ende der Runde');
  const rest = sek(nach.rest);
  await laufe(ctx, (rest - 5) * 1000, 30_000);
  const kurzVor = await kopf(P);
  pruefe('C1 fünf Sekunden vor dem Ende: noch kein Hinweis, Restzeit 00:05', !(await hinweis(P)) && sek(kurzVor.rest) <= 6 && sek(kurzVor.rest) >= 4 && kurzVor.knoepfe.length === 0, kurzVor);
  await ctx.clock.runFor(7000);
  const h = await hinweis(P);
  pruefe('C2 Ende: ruhiger Hinweis in der App mit dem Vorschlag „5 Minuten Pause"', !!h && /Fokus-Runde geschafft: 25 Minuten an „Angebot Meier“/.test(h.text) && h.knopf === '5 Minuten Pause', h);
  const e = await kopf(P);
  pruefe('C3 die Karte zeigt den Vorschlag (bleibt stehen): Text, „5 Minuten Pause", „Weiter arbeiten"', /25 Minuten an „Angebot Meier“ geschafft/.test(e.ende ?? '') && JSON.stringify(e.knoepfe) === JSON.stringify(['5 Minuten Pause', 'Weiter arbeiten']) && e.rest === null, e);
  const meldungen = await P.evaluate(() => window.__arbeit.filter((a) => a === 'pause').length);
  pruefe('C4 das Ende ist als Fenster-Ereignis gemeldet (genau einmal)', meldungen === 1, meldungen);
  const dEnde = await karte(P, ctx, 't1');
  pruefe('C5 nichts schreibt sich von selbst: Abschnitt läuft weiter, die Runde steht unverändert im Stand', dEnde.segs.length === 1 && dEnde.segs[0].end === undefined && dEnde.fokus.art === 'fokus' && dEnde.fokus.bis === d.fokus.bis, dEnde);
  // (der Hinweis verschwindet nach 20 s, der Vorschlag auf der Karte bleibt)
  await P.locator('[data-taste="hinweis-knopf"]').click();
  const dPause = await karte(P, ctx, 't1');
  const [a1, p1] = dPause.segs;
  pruefe('C6 „5 Minuten Pause": die Runde ist gebucht (Arbeit 09:00–09:25, 25 min, mit Bemerkung) und eine Pause läuft', dPause.segs.length === 2 && a1.kind === 'arbeit' && a1.start === 540 && a1.end === 565 && a1.note === 'Angebot Meier' && p1.kind === 'pause' && p1.start === 565 && p1.end === undefined, dPause.segs);
  pruefe('C7 die Pause hat ihr Ende (5 min) und merkt sich die Länge der Runde', dPause.fokus?.art === 'pause' && dPause.fokus.min === 5 && dPause.fokus.runde === 25 && Math.abs(dPause.fokus.bis - (d.fokus.bis + 5 * 60000)) < 15000, dPause.fokus);
  const kp = await kopf(P);
  pruefe('C8 Kopf: „Pause" mit Restzeit knapp unter 05:00', kp.art === 'pause' && /Pause/.test(kp.text) && sek(kp.rest) <= 300 && sek(kp.rest) > 270, kp);
  await laufe(ctx, (sek((await kopf(P)).rest) + 2) * 1000, 30_000);
  const h2 = await hinweis(P);
  const e2 = await kopf(P);
  pruefe('C9 Pause vorbei: Hinweis „Die Pause ist vorbei." mit „Weiter arbeiten"; Karte bietet „Nächste Runde"', h2?.text?.includes('Die Pause ist vorbei.') && h2.knopf === 'Weiter arbeiten' && JSON.stringify(e2.knoepfe) === JSON.stringify(['Nächste Runde', 'Weiter arbeiten']), { h2, e2 });
  await P.locator('.react-flow__node[data-id="t1"] .time-fokus-ende button', { hasText: 'Nächste Runde' }).click();
  const dRunde = await karte(P, ctx, 't1');
  const s3 = dRunde.segs;
  pruefe('C10 „Nächste Runde": Pause gebucht (5 min), Arbeit läuft wieder mit der Aufgabe, neue Runde über 25 min', s3.length === 3 && s3[1].kind === 'pause' && s3[1].end - s3[1].start === 5 && s3[2].kind === 'arbeit' && s3[2].end === undefined && s3[2].note === 'Angebot Meier' && dRunde.fokus.art === 'fokus' && dRunde.fokus.min === 25, dRunde);
  await ctx.clock.runFor(3 * 60_000);
  await waehlen(P, 't1');
  await zeitKnopf(P, 'Stop').click();
  const dStop = await karte(P, ctx, 't1');
  pruefe('C11 Stop beendet den Abschnitt und räumt die Runde ab; der Wecker ruht', dStop.segs[2].end === dStop.segs[2].start + 3 && !dStop.fokus && (await kopf(P)).text === null && (await P.evaluate(() => window.__pnFokus.laeuft)) === false, dStop);
  await ctx.close();
}

/* ═══════════════════════ D: Sonderfälle ═══════════════════════ */
console.log('D  Laufende Arbeit, Abbruch, kaputte Daten');
{
  const { ctx, P } = await seite([ZEIT('t1', -230, -190)], { uhr: NEUN });
  await waehlen(P, 't1');
  await zeitKnopf(P, 'Arbeit').click();
  await ctx.clock.runFor(10 * 60_000);
  await fokusStarten(P, 50);
  const d1 = await karte(P, ctx, 't1');
  pruefe('D1 läuft schon Arbeit, übernimmt die Runde (ohne Aufgabe) den Abschnitt: weiter EIN Abschnitt ab 09:00, Runde 50 min', d1.segs.length === 1 && d1.segs[0].start === 540 && d1.segs[0].end === undefined && d1.fokus.min === 50 && !d1.fokus.aufgabe, d1);
  await ctx.clock.runFor(5 * 60_000);
  await zeitKnopf(P, 'Fokus').click();
  const d2 = await karte(P, ctx, 't1');
  pruefe('D2 der Fokus-Knopf beendet die Runde, die Zeit läuft weiter', !d2.fokus && d2.segs.length === 1 && d2.segs[0].end === undefined && (await kopf(P)).live?.includes('seit 09:00'), d2);
  await fokusStarten(P, 25, 'Bericht');
  const d3 = await karte(P, ctx, 't1');
  pruefe('D3 mit Aufgabe beginnt ein eigener Abschnitt (09:00–09:15 ohne, ab 09:15 mit Bemerkung)', d3.segs.length === 2 && d3.segs[0].end === 555 && !d3.segs[0].note && d3.segs[1].start === 555 && d3.segs[1].note === 'Bericht' && d3.segs[1].end === undefined, d3.segs);
  await zeitKnopf(P, 'Pause').click();
  const d4 = await karte(P, ctx, 't1');
  pruefe('D4 wer von Hand auf Pause schaltet, beendet die Runde', !d4.fokus && d4.segs.length === 3 && d4.segs[2].kind === 'pause', d4);
  await ctx.close();
  // Kaputte Daten von außen: die Karte bleibt heil und zeigt keine Runde
  for (const [name, fokus] of [['Text', 'gleich'], ['ohne Ende', { art: 'fokus', min: 25 }], ['falsche Art', { art: 'x', bis: NEUN.getTime() + 60000, min: 25 }], ['Liste', [1, 2]]]) {
    const s = await seite([ZEIT('t1', -230, -190, { fokus })], { uhr: NEUN });
    const k = await kopf(s.P);
    pruefe(`D5 fokus = ${name}: Karte steht, keine Runde`, k.text === null && (await s.P.locator('.react-flow__node[data-id="t1"] .time-rec').count()) === 1, k);
    await s.ctx.close();
  }
  // Eine Runde, deren Ende lange her ist, gilt als vergessen (kein Vorschlag, kein Hinweis)
  const alt = await seite([ZEIT('t1', -230, -190, { fokus: { art: 'fokus', bis: NEUN.getTime() - 3 * 3600_000, min: 25 } })], { uhr: NEUN });
  const ka = await kopf(alt.P);
  pruefe('D6 eine Runde von vor drei Stunden: kein Vorschlag, kein Hinweis, kein Wecker', ka.text === null && ka.knoepfe.length === 0 && !(await hinweis(alt.P)) && (await alt.P.evaluate(() => window.__pnFokus.laeuft)) === false, ka);
  await alt.ctx.close();
}

/* ═══════════════════════ E: zweites Gerät, anderes Board ═══════════════════════ */
console.log('E  Zweites Gerät und Neuladen auf einem anderen Board');
{
  const { ctx, P } = await seite([ZEIT('t1', -230, -190)], { uhr: NEUN });
  await fokusStarten(P, 25, 'Angebot');
  await karte(P, ctx, 't1');
  await ctx.clock.runFor(4 * 60_000);
  const stand = await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')));
  const eins = await kopf(P);
  // zweites Gerät: bekommt denselben Stand (wie nach einem Abgleich) — vier Minuten nach dem Start
  const zwei = await seite(null, { uhr: new Date(NEUN.getTime() + 4 * 60_000 + 1500), zustand: stand });
  await zwei.P.waitForSelector('.time-fokus-rest', { timeout: 30000 });
  const k2 = await kopf(zwei.P);
  pruefe('E1 zweites Gerät mit demselben Stand: dieselbe Restzeit (± 5 s), Wecker gestellt', k2.art === 'fokus' && Math.abs(sek(k2.rest) - sek(eins.rest)) <= 5 && (await zwei.P.evaluate(() => window.__pnFokus.laeuft)) === true, { eins: eins.rest, zwei: k2.rest });
  await zwei.ctx.close();
  // dieses Gerät: wechselt aufs zweite Board und lädt dort neu
  const mitZwei = { ...stand, state: { ...stand.state, boards: [...stand.state.boards, { id: 'b2', name: 'Anderes', edges: [], drawings: [], nodes: [NOTIZ('n9', 0, 0, 'Anderes Board')] }], activeId: 'b2',
    spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'P', boardIds: ['b1', 'b2'] }] }] } };
  await P.evaluate((st) => { localStorage.setItem('pixinotes-board', JSON.stringify(st)); }, mitZwei);
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node[data-id="n9"]', { timeout: 30000 });
  await ctx.clock.runFor(1500);
  const da = await P.evaluate(() => ({ zeit: document.querySelectorAll('.react-flow__node-time').length, merk: localStorage.getItem('pixinotes-fokus'), wecker: window.__pnFokus ? { ...window.__pnFokus } : null }));
  pruefe('E2 anderes Board offen (keine Zeiterfassung im Bild): der Wecker ist trotzdem wieder gestellt', da.zeit === 0 && da.wecker?.laeuft === true && /t1/.test(da.merk ?? ''), da);
  await laufe(ctx, 21 * 60_000 + 5000, 30_000);
  const h = await hinweis(P);
  pruefe('E3 der Hinweis kommt auch dort', !!h && /Fokus-Runde geschafft/.test(h.text) && h.knopf === '5 Minuten Pause', h);
  await P.locator('[data-taste="hinweis-knopf"]').click();
  const d = await karte(P, ctx, 't1');
  pruefe('E4 sein Knopf bucht auf der Karte des anderen Boards: Arbeit beendet, Pause läuft, Pausen-Uhr gestellt', d.segs.length === 2 && d.segs[0].end !== undefined && d.segs[1].kind === 'pause' && d.fokus?.art === 'pause' && (await P.evaluate(() => window.__pnFokus.laeuft)) === true, d);
  await ctx.close();
}

/* ═══════════════════════ F: Hunde betteln um eine Pause ═══════════════════════ */
console.log('F  Mops bettelt, Boxer gähnt');
{
  const { ctx, P } = await seite([ZEIT('t1', -520, -190), HUND('m', 40, -120, 'mops'), HUND('b', 420, -200, 'boxer')], { uhr: NEUN });
  await hundeBeobachten(P);
  await fokusStarten(P, 25);
  await P.mouse.click(1240, 820); await P.mouse.move(1260, 845);
  await laufe(ctx, 24 * 60_000 + 30_000);
  const vor = await hunde(P);
  pruefe('F1 während der Runde bettelt niemand um eine Pause', !vor.m.blasen.includes('Pause?') && !vor.b.blasen.includes('Uaaah …'), { m: vor.m.blasen, b: vor.b.blasen });
  await ctx.clock.runFor(31_000);
  const m0 = await hundJetzt(P, 'm');
  await ctx.clock.runFor(2500);
  const jetzt = { m: await hundJetzt(P, 'm'), b: await hundJetzt(P, 'b') };
  const nach = await hunde(P);
  pruefe('F2 Ende der Runde: der Mops bettelt (Männchen) und fragt „Pause?"', (m0.aktion === 'betteln' || jetzt.m.aktion === 'betteln') && nach.m.blasen.includes('Pause?'), { m0, jetzt, blasen: nach.m.blasen });
  pruefe('F3 der Boxer gähnt dazu („Uaaah …")', nach.b.aktionen.includes('gaehnen') && nach.b.blasen.includes('Uaaah …'), nach.b);
  // weiterarbeiten: die 50 Minuten werden voll — es wird nicht noch einmal gebettelt
  await P.locator('.react-flow__node[data-id="t1"] .time-fokus-ende button', { hasText: 'Weiter arbeiten' }).click();
  await laufe(ctx, 36 * 60_000, 10_000);
  await laufe(ctx, 4 * 60_000, 5000, true);   // die letzten vier Minuten Bild für Bild: Vielfalt der Aktionen (F5)
  const spaet = await hunde(P);
  pruefe('F4 höchstens einmal je Arbeitsphase: auch nach 65 Minuten nur EIN „Pause?" und EIN „Uaaah …"', zaehle(spaet.m.blasen, 'Pause?') === 1 && zaehle(spaet.b.blasen, 'Uaaah …') === 1, { m: zaehle(spaet.m.blasen, 'Pause?'), b: zaehle(spaet.b.blasen, 'Uaaah …') });
  pruefe('F5 dazwischen tun die Hunde weiter, was Hunde tun (viele verschiedene Aktionen)', new Set(spaet.m.aktionen).size >= 8 && new Set(spaet.b.aktionen).size >= 8, { m: new Set(spaet.m.aktionen).size, b: new Set(spaet.b.aktionen).size });
  await ctx.close();
}
{
  // ohne Fokus-Runde: 50 Minuten Arbeit am Stück
  const { ctx, P } = await seite([ZEIT('t1', -520, -190), HUND('m', 40, -120, 'mops'), HUND('b', 420, -200, 'boxer')], { uhr: NEUN });
  await hundeBeobachten(P);
  await waehlen(P, 't1');
  await zeitKnopf(P, 'Arbeit').click();
  await P.mouse.click(1240, 820); await P.mouse.move(1260, 845);
  await ctx.clock.runFor(1000);
  const z = await P.evaluate(() => ({ ...window.__pnHundPhase }));
  pruefe('F6 Arbeit läuft: EIN Zeitgeber bis zur 50. Minute', z.laeuft === true && z.gestellt >= 1 && z.gestellt <= 2, z);
  await laufe(ctx, 48 * 60_000, 10_000);
  const vor = await hunde(P);
  pruefe('F7 nach 48 Minuten: noch kein „Pause?"', zaehle(vor.m.blasen, 'Pause?') === 0, vor.m.blasen);
  await laufe(ctx, 3 * 60_000, 5000);
  const dann = await hunde(P);
  pruefe('F8 nach 50 Minuten ohne Pause: der Mops bettelt („Pause?"), der Boxer gähnt', zaehle(dann.m.blasen, 'Pause?') === 1 && dann.m.aktionen.includes('betteln') && zaehle(dann.b.blasen, 'Uaaah …') === 1, { m: dann.m.blasen, b: dann.b.blasen });
  await laufe(ctx, 60 * 60_000, 15_000);
  const lang = await hunde(P);
  pruefe('F9 und dann Ruhe: nach knapp zwei Stunden immer noch genau einmal', zaehle(lang.m.blasen, 'Pause?') === 1 && zaehle(lang.b.blasen, 'Uaaah …') === 1, { m: zaehle(lang.m.blasen, 'Pause?'), b: zaehle(lang.b.blasen, 'Uaaah …') });
  // Pause machen, weiterarbeiten: eine neue Phase zählt neu
  await waehlen(P, 't1');
  await zeitKnopf(P, 'Pause').click();
  await ctx.clock.runFor(10 * 60_000);
  pruefe('F10 in der Pause läuft kein Zeitgeber der Hunde', (await P.evaluate(() => window.__pnHundPhase.laeuft)) === false);
  await zeitKnopf(P, 'Arbeit').click();
  await P.mouse.click(1240, 820); await P.mouse.move(1260, 845);
  await laufe(ctx, 51 * 60_000, 15_000);
  const neu = await hunde(P);
  pruefe('F11 neue Arbeitsphase nach der Pause: nach 50 Minuten wieder einmal', zaehle(neu.m.blasen, 'Pause?') === 2, zaehle(neu.m.blasen, 'Pause?'));
  await ctx.close();
}
{
  // Bewegung reduzieren: nur die Sprechblase
  const { ctx, P } = await seite([ZEIT('t1', -520, -190), HUND('m', 40, -120, 'mops'), HUND('b', 420, -200, 'boxer')], { uhr: NEUN, reduziert: true });
  await hundeBeobachten(P);
  await fokusStarten(P, 25);
  await laufe(ctx, 25 * 60_000 + 4000, 15_000);
  const r = await hunde(P);
  pruefe('F12 „Bewegung reduzieren": der Mops zeigt nur die Sprechblase „Pause?", keine Aktion, kein Sprung', zaehle(r.m.blasen, 'Pause?') === 1 && r.m.aktionen.length === 0 && r.b.aktionen.length === 0, r);
  pruefe('F13 der Hinweis in der App kommt wie sonst', /Fokus-Runde geschafft/.test((await hinweis(P))?.text ?? ''));
  await ctx.close();
}
{
  // eingenickte Hunde (Schlafen erlaubt, zwei Minuten keine Eingabe): die Pause weckt sie
  const { ctx, P } = await seite([ZEIT('t1', -520, -190), HUND('m', 40, -120, 'mops', { schlafen: undefined }), HUND('b', 420, -200, 'boxer', { schlafen: undefined })], { uhr: NEUN });
  await hundeBeobachten(P);
  await fokusStarten(P, 25);
  await P.mouse.click(1240, 820); await P.mouse.move(1260, 845);
  await laufe(ctx, 20 * 60_000, 15_000);
  const schlaf = await P.evaluate(() => [...document.querySelectorAll('.hund')].map((h) => h.dataset.schlaf));
  await laufe(ctx, 5 * 60_000 + 4000, 5000);
  const r = await hunde(P);
  pruefe('F14 eingenickt (tief) nach langer Ruhe — am Ende der Runde wacht der Mops auf und bettelt', schlaf.every((s) => s === 'tief') && zaehle(r.m.blasen, 'Pause?') === 1, { schlaf, blasen: r.m.blasen });
  await ctx.close();
}

/* ═══════════════════════ G: Ticket erledigt ═══════════════════════ */
console.log('G  Ticket landet in „Erledigt"');
{
  const nodes = [KANBAN('k', -620, -260), HUND('m', 60, -120, 'mops'), HUND('b', 420, -200, 'boxer'), PIXI('p', 60, 180)];
  const { ctx, P } = await seite(nodes);
  await P.waitForSelector('.react-flow__node-kanban .kanban-item', { timeout: 30000 });
  await P.waitForSelector('.react-flow__node-pixi .pixi', { timeout: 30000 });
  await hundeBeobachten(P);
  await P.evaluate(() => { const x = document.querySelector('.react-flow__node-pixi .pixi'); window.__pixi = []; new MutationObserver(() => { if (x.dataset.anim) window.__pixi.push(x.dataset.anim); }).observe(x, { attributes: true, attributeFilter: ['data-anim'] }); });
  const ticket = (text) => P.locator('.react-flow__node[data-id="k"] .kanban-item', { hasText: text });
  const spalte = (id) => P.evaluate((id) => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards[0].nodes.find((n) => n.id === 'k').data.items.find((i) => i.id === id)?.col, id);
  await ticket('Post').hover();
  await ticket('Post').locator('button[title="Weiter"]').click();
  await P.waitForTimeout(900);
  const halb = await hunde(P);
  const ev0 = await P.evaluate(() => window.__arbeit.filter((a) => a.startsWith('erledigt')));
  pruefe('G1 ein Ticket von „To Do" nach „Doing": kein Ereignis', ev0.length === 0, ev0);
  await ticket('Angebot schreiben').hover();
  await ticket('Angebot schreiben').locator('button[title="Weiter"]').click();
  const r = await warteBis(P, async () => { const h = await hunde(P); return h.b.aktionen.some((a) => a === 'freuen' || a === 'boxen') && h.m.aktionen.slice(halb.m.aktionen.length).some((a) => a === 'hopsen' || a === 'freuen') ? h : null; }, 6000, 80);
  pruefe('G2 Ticket in „Erledigt": der Boxer freut sich oder boxt, der Mops hopst oder freut sich', !!r, await hunde(P));
  pruefe('G3 Pixi macht einen Freudensprung', !!(await warteBis(P, () => P.evaluate(() => window.__pixi.includes('freudensprung')), 4000, 80)), await P.evaluate(() => window.__pixi));
  const ev1 = await P.evaluate(() => window.__arbeit.filter((a) => a.startsWith('erledigt')));
  pruefe('G4 genau ein Ereignis „erledigt"', ev1.length === 1 && ev1[0] === 'erledigt', ev1);
  await warteBis(P, async () => (await spalte('k1')) === 2, 6000);
  // Rückgängig und Wiederholen: der Stand ändert sich, gemeldet wird nichts
  await P.mouse.click(1240, 820);
  await P.keyboard.press('Control+z');
  const zurueck = await warteBis(P, async () => (await spalte('k1')) === 1, 6000);
  await P.keyboard.press('Control+y');
  const wieder = await warteBis(P, async () => (await spalte('k1')) === 2, 6000);
  const ev2 = await P.evaluate(() => window.__arbeit.filter((a) => a.startsWith('erledigt')));
  pruefe('G5 Rückgängig (Ticket wieder in „Doing") und Wiederholen (wieder „Erledigt"): kein weiteres Ereignis', !!zurueck && !!wieder && ev2.length === 1, { zurueck, wieder, ev2 });
  // Punkt der Checkliste im Ticket: kleines Ereignis (wedeln)
  await ticket('Rechnung prüfen').locator('.kanban-item-text, span[title^="Ticket öffnen"]').first().click();
  const haken = P.locator('input[type="checkbox"]').filter({ has: P.locator('xpath=self::*[not(@checked)]') });
  const offen = await P.evaluate(() => [...document.querySelectorAll('input[type="checkbox"]')].filter((c) => !c.checked && c.closest('.modal, .ticket-detail, [role="dialog"], .kanban-detail, .k-detail')).length);
  if (offen > 0) {
    await P.evaluate(() => { const c = [...document.querySelectorAll('input[type="checkbox"]')].find((x) => !x.checked && x.closest('.modal, .ticket-detail, [role="dialog"], .kanban-detail, .k-detail')); c.click(); });
    await P.waitForTimeout(600);
    const ev3 = await P.evaluate(() => window.__arbeit.filter((a) => a.startsWith('erledigt')));
    pruefe('G6 Punkt der Checkliste abgehakt: kleines Ereignis (die Hunde wedeln nur)', ev3.length === 2 && ev3[1] === 'erledigt:klein', ev3);
  } else pruefe('G6 Punkt der Checkliste abgehakt: kleines Ereignis', false, `kein offenes Kästchen im Ticket-Fenster gefunden (${await haken.count()})`);
  await ctx.close();
}
{
  // Stand von außen: Ein zweites Fenster desselben Geräts liest nur mit — es übernimmt die Änderung, meldet aber nichts
  const nodes = [KANBAN('k', -620, -260), HUND('m', 60, -120, 'mops'), HUND('b', 420, -200, 'boxer')];
  const { ctx, P: A } = await seite(nodes);
  await A.waitForSelector('.react-flow__node-kanban .kanban-item', { timeout: 30000 });
  const { P: B } = await seite(nodes, { ctx });
  await B.waitForSelector('.react-flow__node-kanban .kanban-item', { timeout: 30000 });
  await B.waitForTimeout(800);
  await A.bringToFront();
  const t = A.locator('.react-flow__node[data-id="k"] .kanban-item', { hasText: 'Angebot schreiben' });
  await t.hover(); await t.locator('button[title="Weiter"]').click();
  const beiB = await warteBis(B, () => B.evaluate(() => { const sp = document.querySelectorAll('.react-flow__node[data-id="k"] .kanban-col'); return sp.length ? [...sp].findIndex((s) => s.textContent.includes('Angebot schreiben')) : null; }).then((i) => (i === 2 ? true : null)), 15000, 200);
  const ev = { a: await A.evaluate(() => window.__arbeit.filter((x) => x === 'erledigt').length), b: await B.evaluate(() => window.__arbeit.filter((x) => x === 'erledigt').length) };
  pruefe('G7 im mitlesenden Fenster kommt das Ticket in „Erledigt" an — dort wird nichts gemeldet (nur eigene Handlung zählt)', beiB === true && ev.a === 1 && ev.b === 0, { beiB, ev });
  await ctx.close();
}

/* ═══════════════════════ H: Duett ═══════════════════════ */
console.log('H  Duett nur bei Nähe');
{
  // nah: 22 px Lücke zwischen den Karten (Mops 168 breit ab x=0, Boxer ab x=190); Duett-Takt für die Prüfung 5 s
  const { ctx, P } = await seite([HUND('m', -100, -60, 'mops'), HUND('b', 90, -156, 'boxer')], { uhr: NEUN, vorher: () => { window.__pnHundDuettBilder = 50; } });
  await hundeBeobachten(P);
  await P.mouse.move(1260, 845);
  let d = null;
  for (let t = 0; t < 180 && !d; t++) { await ctx.clock.runFor(1000); const h = await hunde(P); if (h.m.duett > 0 && h.b.duett > 0) d = h; }
  pruefe('H1 zwei Hunde dicht nebeneinander: ein Duett beginnt (beide)', !!d, await hunde(P));
  const laenge = (await hunde(P)).m.aktionen.length;
  for (let t = 0; t < 12; t++) await ctx.clock.runFor(1000);
  const h = await hunde(P);
  pruefe('H2 sie sehen sich dabei an: der linke (Mops) schaut nach rechts, der rechte (Boxer) nach links', h.m.blicke.includes('1,0') && h.b.blicke.includes('-1,0'), { m: h.m.blicke, b: h.b.blicke });
  const z = await P.evaluate(() => ({ ...window.__pnHundDuett }));
  pruefe('H3 gemessen wurde die Nähe genau einmal (nicht je Bild)', z.gespielt >= 1 && z.gemessen === 1, z);
  pruefe('H4 im Duett tun beide etwas (abgestimmte Aktionen)', h.m.aktionen.length >= laenge && h.b.aktionen.length >= 1, { m: h.m.aktionen.slice(-4), b: h.b.aktionen.slice(-4) });
  // ein Klick auf einen Hund beendet seinen Teil (er reagiert auf den Klick)
  await ctx.close();
}
{
  // weit auseinander: nie
  const { ctx, P } = await seite([HUND('m', -500, -60, 'mops'), HUND('b', 300, -156, 'boxer')], { uhr: NEUN, vorher: () => { window.__pnHundDuettBilder = 50; } });
  await hundeBeobachten(P);
  await P.mouse.move(1260, 845);
  await laufe(ctx, 5 * 60_000, 5000, true);
  const h = await hunde(P);
  const z = await P.evaluate(() => ({ ...window.__pnHundDuett }));
  pruefe('H5 weit auseinander: in fünf Minuten kein Duett; gemessen genau einmal', h.m.duett === 0 && h.b.duett === 0 && z.gespielt === 0 && z.gemessen === 1, { h: [h.m.duett, h.b.duett], z });
  await ctx.close();
}
{
  // gewöhnlicher Takt: selten genug
  const { ctx, P } = await seite([HUND('m', -100, -60, 'mops'), HUND('b', 90, -156, 'boxer')], { uhr: NEUN });
  await hundeBeobachten(P);
  await P.mouse.move(1260, 845);
  await laufe(ctx, 25_000, 5000, true);
  const frueh = await P.evaluate(() => window.__pnHundDuett.gespielt);
  await laufe(ctx, 10 * 60_000 - 25_000, 5000, true);
  const z = await P.evaluate(() => ({ ...window.__pnHundDuett }));
  pruefe('H6 ohne Eingriff: in den ersten 25 Sekunden kein Duett, in zehn Minuten 1 bis 7 (selten genug)', frueh === 0 && z.gespielt >= 1 && z.gespielt <= 7, { frueh, z });
  await ctx.close();
}
{
  const { ctx, P } = await seite([HUND('m', -100, -60, 'mops'), HUND('b', 90, -156, 'boxer')], { uhr: NEUN, reduziert: true, vorher: () => { window.__pnHundDuettBilder = 50; } });
  await hundeBeobachten(P);
  await laufe(ctx, 3 * 60_000, 5000, true);
  const z = await P.evaluate(() => ({ ...window.__pnHundDuett }));
  const h = await hunde(P);
  pruefe('H7 „Bewegung reduzieren": kein Duett', z.gespielt === 0 && h.m.duett === 0 && h.m.aktionen.length === 0, { z, h });
  await ctx.close();
}

/* ═══════════════════════ I: ohne Hunde keine Kosten ═══════════════════════ */
console.log('I  Ohne Hunde');
{
  const { ctx, P } = await seite([ZEIT('t1', -230, -190), KANBAN('k', -820, -260)]);
  await P.waitForSelector('.react-flow__node-kanban .kanban-item', { timeout: 30000 });
  await P.waitForTimeout(1500);
  const t = P.locator('.react-flow__node[data-id="k"] .kanban-item', { hasText: 'Angebot schreiben' });
  await t.hover(); await t.locator('button[title="Weiter"]').click();
  await waehlen(P, 't1');
  await zeitKnopf(P, 'Arbeit').click();
  await P.waitForTimeout(1200);
  const s = await P.evaluate(() => ({ hoerer: { ...window.__hoerer }, arbeit: window.__arbeit.slice(), takt: typeof window.__pnHundTakt, phase: typeof window.__pnHundPhase, duett: typeof window.__pnHundDuett, wecker: window.__pnFokus ? { ...window.__pnFokus } : null }));
  // Die Teile der Karten lädt die App im Leerlauf ohnehin alle vor (M446, `kartenVorladen`) — entscheidend ist, dass ohne
  // Hund nichts läuft: kein Takt-Bild, kein Zeitgeber der langen Phase, keine Nähe-Messung, kein Duett
  const z = await P.evaluate(() => ({ bilder: window.__pnHundTakt?.bilder ?? 0, phaseGestellt: window.__pnHundPhase?.gestellt ?? 0, phaseLaeuft: !!window.__pnHundPhase?.laeuft, gemessen: window.__pnHundDuett?.gemessen ?? 0, gespielt: window.__pnHundDuett?.gespielt ?? 0 }));
  pruefe('I1 ohne Hund rechnet kein Hund: kein Takt, kein Zeitgeber, keine Messung', z.bilder === 0 && z.phaseGestellt === 0 && !z.phaseLaeuft && z.gemessen === 0 && z.gespielt === 0, { z, s });
  pruefe('I2 die Ereignisse sind gemeldet (erledigt, phase), aber niemand hört zu: 0 Listener', s.arbeit.includes('erledigt') && s.arbeit.includes('phase') && s.hoerer['pixinotes:arbeit'] === 0 && s.hoerer['pixinotes:hund'] === 0, s);
  pruefe('I3 ohne Fokus-Runde stellt der Wecker keinen Zeitgeber', s.wecker && s.wecker.gestellt === 0 && s.wecker.laeuft === false, s.wecker);
  await fokusStarten(P, 25);
  await P.waitForTimeout(600);
  const w = await P.evaluate(() => ({ ...window.__pnFokus }));
  pruefe('I4 in der Runde: genau ein Zeitgeber', w.gestellt === 1 && w.laeuft === true, w);
  await ctx.close();
}

/* ═══════════════════════ J: zehn Hunde beim Ziehen ═══════════════════════ */
console.log('J  Zehn Hunde beim Ziehen');
{
  const ZEHN = [];
  for (let i = 0; i < 5; i++) {
    // paarweise dicht beieinander: Duette wären möglich
    ZEHN.push(HUND(`o${i}`, -600 + i * 250, -420, i % 2 ? 'boxer' : 'mops', {}, 1));
    ZEHN.push(HUND(`u${i}`, -600 + i * 250 + 80, -420, i % 2 ? 'mops' : 'boxer', {}, 1));
  }
  const zug = async (nodes) => {
    const { ctx, P } = await seite(nodes, { vorher: () => { window.__pnHundDuettBilder = 20; } });
    await P.waitForTimeout(2600);
    const r = await P.evaluate(() => { const b = document.querySelector('.react-flow__node[data-id="f1"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await P.mouse.move(r.x, r.y); await P.mouse.down();
    await P.mouse.move(r.x + 4, r.y + 4, { steps: 2 }); await P.waitForTimeout(200);
    const lesen = () => P.evaluate(() => ({ schritte: window.__pnHundTakt?.schritte ?? 0, malen: window.__pnHundMalen ?? 0, gemessen: window.__pnHundDuett?.gemessen ?? 0, gespielt: window.__pnHundDuett?.gespielt ?? 0 }));
    const vor = await lesen();
    const takt = P.evaluate(() => new Promise((res) => { const z = []; let l = performance.now(); let k = 0; const f = (t) => { z.push(t - l); l = t; if (++k < 80) requestAnimationFrame(f); else res(z); }; requestAnimationFrame(f); }));
    for (let i = 1; i <= 45; i++) { await P.mouse.move(r.x - 260 + i * 12, r.y + 120 + Math.sin(i / 5) * 40); await P.waitForTimeout(16); }
    const z = (await takt).slice(3).sort((a, b) => a - b);
    const nach = await lesen();
    await P.mouse.up();
    await ctx.close();
    return { median: z[Math.floor(z.length / 2)], p90: z[Math.floor(z.length * 0.9)], schritte: nach.schritte - vor.schritte, malen: nach.malen - vor.malen, gemessen: nach.gemessen - vor.gemessen, vorher: vor };
  };
  const ohne = await zug([FORM('f1', -90, 100)]);
  const mit = await zug([FORM('f1', -90, 100), ...ZEHN]);
  console.log(`  (Bildzeit Median ohne Hunde ${ohne.median.toFixed(1)} ms, mit zehn ${mit.median.toFixed(1)} ms · 90 %: ${ohne.p90.toFixed(1)} / ${mit.p90.toFixed(1)} ms · vor dem Zug ${mit.vorher.gespielt} Duette, ${mit.vorher.gemessen} Messungen)`);
  pruefe('J1 Bildzeit beim Ziehen bleibt im Rahmen (Median höchstens +6 ms)', mit.median <= Math.max(ohne.median + 6, 22), { ohne, mit });
  pruefe('J2 im Zug rechnet und malt kein Hund, kein Duett misst (Takt steht)', mit.schritte === 0 && mit.malen === 0 && mit.gemessen === 0, mit);
  pruefe('J3 vor dem Zug haben nahe Paare gespielt (die Prüfung ist scharf)', mit.vorher.gespielt >= 1 && mit.vorher.gemessen >= 1, mit.vorher);
}

/* ═══════════════════════ K: Englisch ═══════════════════════ */
console.log('K  Englisch');
{
  const { ctx, P } = await seite([ZEIT('t1', -520, -190), HUND('m', 40, -120, 'mops')], { uhr: NEUN, sprache: 'en' });
  await hundeBeobachten(P);
  await waehlen(P, 't1');
  const knopf = await P.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id="t1"] .time-rec > button')].map((b) => b.textContent.trim()));
  pruefe('K1 Leiste englisch: Work, Break, Focus, Stop', JSON.stringify(knopf) === JSON.stringify(['Work', 'Break', 'Focus', 'Stop']), knopf);
  await P.locator('.react-flow__node[data-id="t1"] .time-rec > button', { hasText: 'Focus' }).click();
  await P.locator('.time-fokus-wahl button', { hasText: '25 min' }).click();
  await laufe(ctx, 25 * 60_000 + 4000, 15_000);
  const h = await hinweis(P);
  const r = await hunde(P);
  pruefe('K2 Hinweis und Knopf englisch', /Focus round done: 25 minutes\. Time for a short break\./.test(h?.text ?? '') && h.knopf === '5-minute break', h);
  pruefe('K3 Sprechblase des Mopses: „Break?"', r.m.blasen.includes('Break?'), r.m.blasen);
  const lueck = await P.evaluate(() => (window.__pnSprachLuecken ? window.__pnSprachLuecken() : null));
  // Die Lücken-Liste nennt jeden Text ohne Eintrag im Wörterbuch, auch Englisches von React Flow oder ein Datum — gezählt
  // werden nur Reste, die nach Deutsch aussehen
  const deutsch = (lueck ?? []).filter((x) => /[äöüßÄÖÜ]|\b(der|die|das|und|nicht|ist|mit|Pause|Fokus|Runde|Minuten|Arbeit|Weiter|Aufgabe)\b/.test(x));
  if (lueck) pruefe('K4 keine deutschen Reste', deutsch.length === 0, deutsch);
  await ctx.close();
}

/* ═══════════════════════ L: Start-Paket, Bild, Film ═══════════════════════ */
console.log('L  Start-Paket, Bild und Film');
{
  const { ctx, P } = await seite([NOTIZ('n1', 0, 0, 'Hallo Welt'), NOTIZ('n2', 420, 0, 'Zweite Karte')]);
  await P.waitForTimeout(400);
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(path.join(DIST, 'assets', f)).size, 0);
  console.log(`  (Start-JS ${summe} B in ${js.length} Dateien)`);
  pruefe('L1 Fokus-Runde und Hunde sind nicht im Start (nachgeladen)', !js.some((f) => /^(HundCard|TimeCard|fokusRunde|hundeDuett)-/.test(f)), js.join(', '));
  pruefe('L2 Start-JS unter der Grenze aus M502 (2 065 000 B)', summe < 2_065_000 && summe > 1_000_000, summe);
  await ctx.close();
}
const ZIEL = process.env.PN_BILDER;
{
  // Bild: Zeiterfassung in einer Fokus-Runde, daneben der bettelnde Mops (Pixelverhältnis 2)
  const { ctx, P } = await seite([ZEIT('t1', -470, -200, { segs: [{ id: 'a', date: '2026-12-14', start: 480, end: 525, kind: 'arbeit', note: 'Posteingang' }, { id: 'b', date: '2026-12-14', start: 525, end: 540, kind: 'pause' }] }), HUND('m', 60, -150, 'mops', { name: 'Mo' }), HUND('b', 300, -246, 'boxer', { name: 'Bruno' })], { uhr: NEUN, dpr: 2, breite: 1180, hoehe: 720 });
  await fokusStarten(P, 25, 'Angebot Meier');
  await laufe(ctx, 25 * 60_000 + 700, 20_000);
  let da = false;
  for (let i = 0; i < 40 && !da; i++) { await ctx.clock.runFor(100); const h = await hundJetzt(P, 'm'); da = h.aktion === 'betteln' && h.blase === 'Pause?'; }
  await waehlen(P, 't1');
  await ctx.clock.runFor(100);
  const p = path.join(SD, 'm574-fokus.png');
  await P.screenshot({ path: p });
  pruefe('L3 Bild: Vorschlag auf der Karte, der Mops bettelt „Pause?"', da && existsSync(p) && statSync(p).size > 20_000, { da });
  if (ZIEL) { mkdirSync(ZIEL, { recursive: true }); copyFileSync(p, path.join(ZIEL, 'm574-fokus.png')); }
  await ctx.close();
}
{
  // Film: zwei Hunde nebeneinander, Duette im Abstand weniger Sekunden (echte Zeit)
  const ordner = path.join(SD, 'm574-film');
  rmSync(ordner, { recursive: true, force: true });
  const { ctx, P } = await seite([HUND('m', -150, -60, 'mops', { name: 'Mo' }), HUND('b', 40, -156, 'boxer', { name: 'Bruno' })], { breite: 800, hoehe: 520, video: ordner, vorher: () => { window.__pnHundDuettBilder = 25; } });
  await P.mouse.move(790, 510);
  const gespielt = await warteBis(P, () => P.evaluate(() => (window.__pnHundDuett?.gespielt ?? 0) >= 2), 40000, 300);
  await P.waitForTimeout(5000);
  await ctx.close();
  const film = existsSync(ordner) ? readdirSync(ordner).find((f) => f.endsWith('.webm')) : null;
  pruefe('L4 Film des Duetts aufgenommen', !!gespielt && !!film && statSync(path.join(ordner, film)).size > 20_000, { gespielt, film });
  if (film) { copyFileSync(path.join(ordner, film), path.join(SD, 'm574-duett.webm')); if (ZIEL) copyFileSync(path.join(ordner, film), path.join(ZIEL, 'm574-duett.webm')); }
}

pruefe('keine Seitenfehler', fehler.length === 0, fehler);
await browser.close();
app.close();
console.log(`\n${ok} ✓ · ${bad} ✗`);
process.exit(bad ? 1 : 0);
