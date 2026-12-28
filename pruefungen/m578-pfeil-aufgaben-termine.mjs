/**
 * M578 — Pfeile tragen Aufgaben und Termine: Notiz/Mail/Protokoll/Datei/Ideen → Kanban, Notiz/Mail/Protokoll →
 * Kalender und Wochenplan, Kanban → Zeitplan, Kontakt → Kanban/Zeitplan (Person). Aufbau auf M577 (lib/pfeilUebernahme.ts).
 *
 *   A  Notiz → Kanban (Maus): Vorschau „2 Aufgaben gefunden – übernehmen?" (Checkliste kommt über das Abo von selbst,
 *      abgehaktes „[x]" nicht), vor dem Übernehmen kein Ticket aus dem Text; danach Feld für Feld (Text, Frist, Person,
 *      Priorität, Rückverweis, Herkunft); Pfeil beschriftet „3 Aufgaben"; Hinweis mit „Rückgängig".
 *   B  Keine Doppel: zweiter Pfeil → „Nichts Neues"; Menüpunkt „Aus verbundener Notiz übernehmen" zeigt nur die neue Zeile.
 *   C  Rückgängig: erstes Strg+Z nimmt Tickets und Beschriftung (Pfeil bleibt), zweites den Pfeil; „Verwerfen" ändert nichts;
 *      Strg+Z bei offener Vorschau nimmt den Pfeil und schließt sie.
 *   D  Notiz → Kalender, Datumsfälle: absolut mit Uhrzeit und Ort, Wochentag mit Spanne, ganztägig, relativ („übermorgen
 *      14 Uhr"), Dauer; Frist („bis …") ist kein Termin; Vergangenes nicht; der Termin der Notiz steht danach nur einmal da.
 *   E  Mail → Kalender: .ics-Einladung geht sofort (eindeutig), der Termin im Text in die Vorschau; Mail → Kanban: „bis
 *      Freitag" zählt vom Datum der Mail, zitierter Verlauf bleibt draußen.
 *   F  Notiz → Wochenplan: Wochentag mit Uhrzeit landet am richtigen Tag zur richtigen Zeit; ohne Uhrzeit, andere Woche →
 *      Hinweis statt Eintrag.
 *   G  Kanban → Zeitplan: offene Tickets mit Frist als Vorgänge (Start heute bzw. Fristtag), Person mit; ohne Frist/erledigt
 *      nicht; das Kanban holt die Vorgänge nicht als Tickets zurück.
 *   H  Kontakt → Kanban / Zeitplan: Name als Person, nur gewählte Einträge ohne Person.
 *   I  Weitere Quellen: Protokoll (Text und Beschluss) → Kanban, Datei mit Text → Kanban, Ideen-Sammlung (nach Stimmen) → Kanban.
 *   J  Kein Auslösen ohne eigene Handlung: Pfeil beim Laden, zweites Fenster (Abgleich), Board-Import.
 *   K  Finger: Pfeil mit dem Finger, „übernehmen" angetippt.
 *   L  Nichts gefunden; Start-Paket lädt nichts bei Notiz → Notiz; Paare = Tabelle; Kontrast der Vorschau; keine Seitenfehler.
 *
 * Aufruf: `node pruefungen/m578-pfeil-aufgaben-termine.mjs [A] [B] …`; `--bilder <ordner>` legt Bilder ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5578 + Number(process.env.PN_PORT_VERSATZ || 0);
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
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

/* ───────────── Tage (relativ zu heute, wie die App rechnet) ───────────── */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const heute = new Date();
const plus = (n) => { const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate(), 12); d.setDate(d.getDate() + n); return d; };
// „Montag 9 Uhr" ohne „nächsten" ist montags heute — auch nach 9 Uhr: Die Notiz merkt sich nur den TAG, an dem die Zeile
// geschrieben wurde (Fristen-Anker, M390, lib/fristAnker.ts), sonst wanderte das Datum mit der Uhr. M621 erwartete ab 9 Uhr die
// nächste Woche; die Reihe war darum jeden Montag ab 9 Uhr rot (M622).
const wochentag = (wt) => { for (let i = 0; i < 7; i += 1) if (plus(i).getDay() === wt) return iso(plus(i)); return ''; };
const tagDe = (s) => { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const IN_ZEHN = iso(plus(10));
const IN_ZWANZIG = iso(plus(20));
const IN_DREISSIG = iso(plus(30));
const GESTERN = iso(plus(-1));

/* ───────────── Beispieldaten (erfunden) ───────────── */
const block = (id, i, t) => (typeof t === 'string' ? { id: `${id}b${i}`, type: 'paragraph', content: t } : { id: `${id}b${i}`, ...t });
const notiz = (id, zeilen, x = 0, y = 0) => ({ id, type: 'note', width: 340, position: { x, y }, data: { color: 'yellow', blocks: zeilen.map((t, i) => block(id, i, t)) } });
const kanban = (id, x = 700, y = 0, items = []) => ({ id, type: 'kanban', width: 520, height: 360, position: { x, y }, data: { title: 'Aufgaben', items } });
const kalender = (id, x = 700, y = 0, data = {}) => ({ id, type: 'calendar', width: 560, height: 460, position: { x, y }, data });
const woche = (id, x = 700, y = 0, data = {}) => ({ id, type: 'week', width: 620, height: 420, position: { x, y }, data: { title: 'Woche', days: 5, from: 480, to: 1080, entries: [], ...data } });
const zeitplan = (id, x = 700, y = 0, rows = []) => ({ id, type: 'gantt', width: 620, height: 320, position: { x, y }, data: { title: 'Plan', rows } });
const kontakt = (id, name, x = 0, y = 0) => ({ id, type: 'kontakt', width: 320, position: { x, y }, data: { name, telefone: [], emails: [] } });
const pfeil = (s, t, label = '') => ({ id: `e-${s}-${t}`, source: s, target: t, type: 'labeled', data: { label, kind: 'arrow' } });

const AUFGABEN = [
  'Besprechung Halle – Notizen',
  'Wir haben die Pläne angeschaut, alles im Rahmen.',
  'TODO: Angebot für die Fenster einholen @Anna',
  `Bericht ans Bauamt schicken bis ${tagDe(IN_ZEHN)} !!`,
  '[x] Raum für die Bemusterung gebucht',
  { type: 'checkListItem', props: { checked: false }, content: 'Folien für Montag vorbereiten' },
];

/* ───────────── Rahmen ───────────── */
const fehler = [];
async function auf({ nodes, edges = [], touch = false, skala = 1, ctx: ctx0 = null } = {}) {
  const st = { boards: [{ id: 'b1', name: 'Halle', edges, drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false };
  const ctx = ctx0 ?? await browser.newContext({ locale: 'de-DE', viewport: { width: 1500, height: 900 }, deviceScaleFactor: skala, hasTouch: touch });
  if (!ctx0) {
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`), (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.addInitScript((s) => {
      try { if (window !== window.top) return; } catch { return; }
      if (!localStorage.getItem('pixinotes-board')) {
        localStorage.setItem('pixinotes-onboarded', '1'); localStorage.setItem('pixinotes-ohne-emoji', '1');
        localStorage.setItem('pixinotes-bildtext', 'aus'); localStorage.setItem('pixinotes-dokumentsuche', 'aus');
        localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
      }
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
  await P.waitForTimeout(1800);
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
const kanten = async (P) => (await stand(P)).edges;
const vorschau = (P) => P.locator('.pfeil-vorschau');
const warteVorschau = async (P) => { await vorschau(P).waitFor({ timeout: 15000 }).catch(() => {}); return (await vorschau(P).count()) ? vorschau(P).innerText() : ''; };
const annehmen = (P) => P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-ja"]').click();
async function menue(P, id) {
  await P.locator(`.react-flow__node[data-id="${id}"]`).click({ button: 'right', position: { x: 60, y: 14 } });
  await P.waitForTimeout(450);
}

/** Pfeil ziehen — Maus oder Finger (CDP-Berührung), vom rechten Anschlusspunkt (wie m577) */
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
  await P.waitForTimeout(300);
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
const taste = async (P, t) => { await P.mouse.click(60, 860); await P.evaluate(() => document.activeElement?.blur()); await P.keyboard.press(t); await P.waitForTimeout(700); };
const ticket = (d, re) => (d?.items ?? []).find((it) => re.test(it.text));

/* ───────────── A: Notiz → Kanban ───────────── */
if (will('A')) {
  console.log('A  Notiz → Kanban (Maus)');
  const { ctx, P } = await auf({ nodes: [notiz('n1', AUFGABEN), kanban('k1')], skala: BILDER ? 2 : 1 });
  await verbinde(P, 'n1', 'k1');
  const vt = await warteVorschau(P);
  pruefe('A1 Vorschau „Aus der Notiz: 2 Aufgaben gefunden – übernehmen?" mit beiden Zeilen', /Aus der Notiz: 2 Aufgaben gefunden – übernehmen\?/.test(vt) && /Angebot für die Fenster einholen/.test(vt) && /Bericht ans Bauamt schicken/.test(vt), vt);
  pruefe('A2 … nennt Frist und Person, die Checkliste kommt von selbst, „[x]" nicht', /Anna/.test(vt) && /bis /.test(vt) && /Von selbst über die Verbindung: 1 Checklisten-Punkt/.test(vt) && /1 abgehakter Punkt nicht übernommen/.test(vt) && !/Raum für die Bemusterung/.test(vt.split('\n').slice(0, 4).join(' ')), vt);
  await warteBis(async () => ticket(await k(P, 'k1'), /Folien/));
  const vorher = await k(P, 'k1');
  pruefe('A3 vor dem Übernehmen: nur der Checklisten-Punkt (Abo, M169), kein Ticket aus dem Text', vorher.items.length === 1 && /Folien/.test(vorher.items[0].text), vorher.items.map((i) => i.text));
  if (BILDER) {
    const n = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
    const v = await vorschau(P).boundingBox();
    const kb = await P.locator('.react-flow__node[data-id="k1"]').boundingBox();
    const oben = Math.min(n.y, kb.y, v.y) - 20;
    await P.screenshot({ path: path.join(BILDER, 'm578-aufgaben.png'), clip: { x: n.x - 20, y: oben, width: Math.max(kb.x + kb.width, v.x + v.width) - n.x + 40, height: Math.max(n.y + n.height, v.y + v.height, kb.y + kb.height) + 20 - oben } });
  }
  await annehmen(P);
  await warteBis(async () => (await k(P, 'k1'))?.items?.length === 3);
  const d = await k(P, 'k1');
  const a = ticket(d, /Angebot/); const b = ticket(d, /Bericht/);
  pruefe('A4 Ticket 1: Text ohne Marke und Person, Person „Anna", erste Spalte', a?.text === 'Angebot für die Fenster einholen' && a?.who === 'Anna' && a?.col === 0 && !a?.due, a);
  pruefe('A5 Ticket 2: Frist, Priorität (!!), Text ohne Frist-Wendung', b?.text === 'Bericht ans Bauamt schicken' && b?.due === IN_ZEHN && b?.prio === 2, b);
  pruefe('A6 Rückverweis zur Notiz (ohne Abgleich-Kennung) und Herkunft', a?.link?.nodeId === 'n1' && !a?.link?.itemId && /^n1\|/.test(a?.herkunft ?? '') && /^n1\|/.test(b?.herkunft ?? ''), { a, b });
  pruefe('A7 nichts aus dem Fließtext und kein abgehakter Punkt', !d.items.some((i) => /Pläne|Raum für|Notizen/.test(i.text)), d.items.map((i) => i.text));
  await warteBis(async () => (await kanten(P))[0]?.data?.label === '3 Aufgaben');
  pruefe('A8 Pfeil beschriftet „3 Aufgaben"', (await kanten(P))[0]?.data?.label === '3 Aufgaben', await kanten(P));
  await warteToast(P, /Ins Kanban übernommen/);
  const t = (await toasts(P)).find((x) => /Ins Kanban übernommen/.test(x)) ?? '';
  pruefe('A9 Hinweis „Ins Kanban übernommen: 2 Aufgaben (aus der Notiz)" mit „Rückgängig"', /Ins Kanban übernommen: 2 Aufgaben \(aus der Notiz\)/.test(t) && /Rückgängig/.test(t), t);
  pruefe('A10 die Vorschau ist zu, die Notiz unverändert', (await vorschau(P).count()) === 0 && (await k(P, 'n1')).blocks.length === AUFGABEN.length);
  await ctx.close();
}

/* ───────────── B: keine Doppel, Menüpunkt holt nur Neues ───────────── */
if (will('B')) {
  console.log('B  Keine Doppel');
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', AUFGABEN), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    await warteVorschau(P);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1'))?.items?.length === 3);
    const zahl = (await toasts(P)).length;
    // noch einmal holen (M580: ein Pfeil Kanban → Notiz ist jetzt der Statusbericht — darum über das ⋯ des Kanbans)
    await menue(P, 'k1');
    await P.locator('.sel-more-menu [data-taste="aus-verbundener"]').click();
    await warteToast(P, /Nichts Neues/);
    const t = await toasts(P);
    pruefe('B1 noch einmal holen: „Nichts Neues aus der Notiz: 2 Aufgaben schon im Kanban."', t.slice(zahl).some((x) => /Nichts Neues aus der Notiz: 2 Aufgaben schon im Kanban\./.test(x)) && (await vorschau(P).count()) === 0, t);
    await P.waitForTimeout(1500);
    pruefe('B2 keine Doppel im Kanban', (await k(P, 'k1')).items.length === 3, (await k(P, 'k1')).items.map((i) => i.text));
    await ctx.close();
  }
  {
    // Später: ein Ticket ist schon übernommen (Text inzwischen geändert), eine Zeile ist neu → Menüpunkt zeigt nur die neue
    const schon = { id: 't1', text: 'Fensterangebot einholen (Anna)', col: 1, who: 'Anna', herkunft: 'n1|a|angebot fur die fenster einholen', link: { boardId: 'b1', nodeId: 'n1' } };
    const zeilen = AUFGABEN.slice(0, 3).concat(['TODO: Statiker anrufen']);
    const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kanban('k1', 700, 0, [schon])], edges: [pfeil('n1', 'k1', '1 Aufgabe')] });
    await P.waitForTimeout(1200);
    pruefe('B3 Pfeil beim Laden: keine Vorschau, nichts geladen', (await vorschau(P).count()) === 0 && !(await P.evaluate(() => performance.getEntriesByType('resource').some((r) => /pfeilUebernahme|pfeilLeser/.test(r.name)))));
    await P.locator('.react-flow__node[data-id="k1"] .kanban-title').first().click({ button: 'right' }).catch(async () => { await P.locator('.react-flow__node[data-id="k1"]').click({ button: 'right', position: { x: 60, y: 14 } }); });
    await P.waitForTimeout(450);
    const eintrag = P.locator('.sel-more-menu [data-taste="aus-verbundener"]');
    pruefe('B4 im ⋯ des Kanbans: „Aus verbundener Notiz übernehmen"', (await eintrag.count()) === 1 && (await eintrag.innerText()).includes('Aus verbundener Notiz übernehmen'), await eintrag.count());
    if (await eintrag.count()) await eintrag.click();
    const vt = await warteVorschau(P);
    pruefe('B5 Vorschau nur mit der neuen Zeile (die schon übernommene erkennt die Herkunft, auch mit geändertem Text)', /1 Aufgabe gefunden/.test(vt) && /Statiker anrufen/.test(vt) && !/Fenster/.test(vt.split('übernehmen')[1] ?? '') && /Schon im Kanban: 1 Aufgabe/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 2);
    const d = await k(P, 'k1');
    pruefe('B6 übernommen: genau das neue Ticket; das alte bleibt in seiner Spalte', d.items.length === 2 && ticket(d, /Statiker/)?.col === 0 && ticket(d, /Fensterangebot/)?.col === 1, d.items);
    await warteBis(async () => (await kanten(P))[0]?.data?.label === '2 Aufgaben');
    pruefe('B7 die Zahl am Pfeil wird nachgeführt („2 Aufgaben")', (await kanten(P))[0]?.data?.label === '2 Aufgaben', await kanten(P));
    await ctx.close();
  }
  {
    // Eine eigene Beschriftung bleibt
    const { ctx, P } = await auf({ nodes: [notiz('n1', ['TODO: Statiker anrufen']), kanban('k1')], edges: [pfeil('n1', 'k1', 'Bauleitung')] });
    await P.locator('.react-flow__node[data-id="k1"]').click({ button: 'right', position: { x: 60, y: 14 } });
    await P.waitForTimeout(450);
    await P.locator('.sel-more-menu [data-taste="aus-verbundener"]').click();
    await warteVorschau(P);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 1);
    await P.waitForTimeout(800);
    pruefe('B8 eine eigene Beschriftung des Pfeils bleibt', (await kanten(P))[0]?.data?.label === 'Bauleitung', await kanten(P));
    await ctx.close();
  }
}

/* ───────────── C: Rückgängig, Verwerfen ───────────── */
if (will('C')) {
  console.log('C  Rückgängig und Verwerfen');
  const zeilen = ['TODO: Statiker anrufen @Ben', `Prüfbericht abgeben bis ${tagDe(IN_ZWANZIG)}`];
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    await warteVorschau(P);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 2);
    await warteBis(async () => (await kanten(P))[0]?.data?.label === '2 Aufgaben');
    await taste(P, 'Control+z');
    await warteBis(async () => (await k(P, 'k1')).items.length === 0);
    const e = await kanten(P);
    pruefe('C1 erstes Strg+Z: Tickets und Beschriftung weg, Pfeil bleibt', (await k(P, 'k1')).items.length === 0 && e.length === 1 && !e[0].data.label, e);
    await taste(P, 'Control+z');
    await warteBis(async () => (await kanten(P)).length === 0);
    pruefe('C2 zweites Strg+Z: Pfeil weg', (await kanten(P)).length === 0);
    await taste(P, 'Control+Shift+z');
    await taste(P, 'Control+Shift+z');
    await warteBis(async () => (await k(P, 'k1')).items.length === 2);
    await P.waitForTimeout(1000);
    pruefe('C3 Wiederholen bringt Pfeil, Beschriftung und Tickets zurück — ohne neue Vorschau', (await kanten(P))[0]?.data?.label === '2 Aufgaben' && (await k(P, 'k1')).items.length === 2 && (await vorschau(P).count()) === 0);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    await warteVorschau(P);
    await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-nein"]').click();
    await P.waitForTimeout(1200);
    pruefe('C4 „Verwerfen": nichts geändert, Pfeil bleibt (ohne Beschriftung), Vorschau zu', (await k(P, 'k1')).items.length === 0 && (await kanten(P)).length === 1 && !(await kanten(P))[0].data.label && (await vorschau(P).count()) === 0);
    // Nur einzelne wählen: zweites Häkchen weg
    await P.locator('.react-flow__node[data-id="k1"]').click({ button: 'right', position: { x: 60, y: 14 } });
    await P.waitForTimeout(450);
    await P.locator('.sel-more-menu [data-taste="aus-verbundener"]').click();
    await warteVorschau(P);
    await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-haken"]').nth(1).uncheck();
    const knopf = await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-ja"]').innerText();
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 1);
    await P.waitForTimeout(600);
    pruefe('C5 Häkchen entfernt → nur der gewählte Eintrag („1 übernehmen")', /1 übernehmen/.test(knopf) && (await k(P, 'k1')).items.length === 1 && /Statiker/.test((await k(P, 'k1')).items[0].text), knopf);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    await warteVorschau(P);
    await taste(P, 'Control+z');
    await warteBis(async () => (await kanten(P)).length === 0);
    await warteBis(async () => (await vorschau(P).count()) === 0, 5000);
    pruefe('C6 Strg+Z bei offener Vorschau: Pfeil weg, Vorschau schließt sich, nichts übernommen', (await kanten(P)).length === 0 && (await vorschau(P).count()) === 0 && (await k(P, 'k1')).items.length === 0);
    await ctx.close();
  }
}

/* ───────────── D: Notiz → Kalender ───────────── */
if (will('D')) {
  console.log('D  Notiz → Kalender, Datumsfälle');
  const zeilen = [
    'Termine Projekt Halle',
    `Jour fixe am ${tagDe(IN_ZEHN)} um 10 Uhr in Raum 3.12`,
    'Workshop Montag 9:00–12:00',
    `Sommerfest am ${tagDe(IN_DREISSIG)}`,
    'Abstimmung mit dem Statiker übermorgen 14 Uhr (90 Minuten)',
    `Abgabe Prüfbericht bis ${tagDe(IN_ZWANZIG)}`,
    `Begehung am ${tagDe(GESTERN)} um 9 Uhr`,
  ];
  const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kalender('c1', 700, 0, { month: IN_ZEHN.slice(0, 7) })], skala: BILDER ? 2 : 1 });
  const chips = () => P.evaluate(() => [...document.querySelectorAll('.react-flow__node[data-id="c1"] .cal-chip')].map((e) => e.textContent.trim()).filter((t) => /Jour fixe/.test(t)));
  await verbinde(P, 'n1', 'c1');
  const vt = await warteVorschau(P);
  const vorher = await chips();
  pruefe('D1 Vorschau „4 Termine gefunden" — Frist („bis …") und Vergangenes nicht', /Aus der Notiz: 4 Termine gefunden – übernehmen\?/.test(vt) && !/Prüfbericht|Begehung/.test(vt.split('\n').slice(0, 10).join(' ')) && /1 Termin in der Vergangenheit nicht übernommen/.test(vt), vt);
  if (BILDER) {
    const n = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
    const v = await vorschau(P).boundingBox();
    const kb = await P.locator('.react-flow__node[data-id="c1"]').boundingBox();
    await P.screenshot({ path: path.join(BILDER, 'm578-termine.png'), clip: { x: n.x - 20, y: Math.min(n.y, kb.y) - 20, width: Math.max(kb.x + kb.width, v.x + v.width) - n.x + 40, height: Math.max(n.y + n.height, v.y + v.height, kb.y + kb.height) - Math.min(n.y, kb.y) + 40 } });
  }
  await annehmen(P);
  await warteBis(async () => ((await k(P, 'c1'))?.myEvents ?? []).length === 4);
  const evs = (await k(P, 'c1'))?.myEvents ?? [];
  const ev = (re) => evs.find((e) => re.test(e.title));
  const jf = ev(/Jour fixe/); const ws = ev(/Workshop/); const sf = ev(/Sommerfest/); const st = ev(/Statiker/);
  pruefe('D2 absolut mit Uhrzeit und Ort: Jour fixe', jf?.date === IN_ZEHN && jf?.time === '10:00' && !jf?.end && jf?.place === 'Raum 3.12' && jf?.title === 'Jour fixe', jf);
  pruefe('D3 Wochentag mit Spanne: Workshop Montag 09:00–12:00 (montags: heute)', ws?.date === wochentag(1) && ws?.time === '09:00' && ws?.end === '12:00' && ws?.title === 'Workshop', ws);
  pruefe('D4 ohne Uhrzeit: ganztägig', sf?.date === IN_DREISSIG && !sf?.time && sf?.title === 'Sommerfest', sf);
  pruefe('D5 relativ („übermorgen 14 Uhr") mit Dauer 90 Minuten → 14:00–15:30', st?.date === iso(plus(2)) && st?.time === '14:00' && st?.end === '15:30' && /Abstimmung mit dem Statiker/.test(st?.title ?? ''), st);
  pruefe('D6 Rückverweis und Herkunft an jedem Termin', evs.every((e) => e.link?.nodeId === 'n1' && /^n1\|t\|/.test(e.herkunft ?? '')), evs);
  await warteBis(async () => (await kanten(P))[0]?.data?.label === '4 Termine');
  pruefe('D7 Pfeil „4 Termine"', (await kanten(P))[0]?.data?.label === '4 Termine', await kanten(P));
  // Der verbundene Kalender zeigt die Termine der Notiz (M272, ✎) — nach der Übernahme nicht doppelt
  await warteBis(async () => (await chips()).length === 1 && !(await chips())[0].includes('✎'), 6000);
  const nachher = await chips();
  pruefe('D8 vorher zeigte der Kalender den Termin der Notiz (✎), danach steht er nur einmal da — als eigener Termin', vorher.length === 1 && vorher[0].includes('✎') && nachher.length === 1 && !nachher[0].includes('✎'), { vorher, nachher });
  await ctx.close();
}

/* ───────────── E: Mail ───────────── */
if (will('E')) {
  console.log('E  Mail → Kalender (.ics sofort), Mail → Kanban');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:bemusterung-42@beispiel', `DTSTART:${IN_ZWANZIG.replace(/-/g, '')}T090000`, `DTEND:${IN_ZWANZIG.replace(/-/g, '')}T103000`, 'SUMMARY:Bemusterung Fenster', 'LOCATION:Werk Süd', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const mail = { id: 'm1', type: 'email', width: 360, position: { x: 0, y: 0 }, data: {
    subject: 'Einladung Bemusterung', fromName: 'Berg, Anna', fromAddress: 'anna.berg@beispiel-bau.de', date: '2026-12-07T09:00:00',
    attachments: [{ name: 'einladung.ics', mime: 'text/calendar', size: ics.length, dataUrl: `data:text/calendar;base64,${Buffer.from(ics).toString('base64')}` }],
    text: ['Hallo,', '', `Vorbesprechung am ${tagDe(IN_ZEHN)} um 15 Uhr per Telefon.`, 'Bitte bis Freitag die Unterlagen zur Statik schicken.', '', 'Viele Grüße', 'Anna Berg', '', '-----Ursprüngliche Nachricht-----', 'TODO: alte Aufgabe aus dem Verlauf', `Termin am ${tagDe(IN_DREISSIG)} um 8 Uhr`].join('\n') } };
  {
    const { ctx, P } = await auf({ nodes: [mail, kalender('c1')] });
    await verbinde(P, 'm1', 'c1');
    await warteBis(async () => ((await k(P, 'c1'))?.myEvents ?? []).length === 1);
    const e1 = ((await k(P, 'c1'))?.myEvents ?? [])[0];
    pruefe('E1 .ics-Einladung sofort im Kalender (eindeutig): Titel, Tag, 09:00–10:30, Ort', e1?.title === 'Bemusterung Fenster' && e1?.date === IN_ZWANZIG && e1?.time === '09:00' && e1?.end === '10:30' && e1?.place === 'Werk Süd', e1);
    await warteToast(P, /In den Kalender übernommen: 1 Termin/);
    pruefe('E2 Hinweis mit „Rückgängig"', (await toasts(P)).some((t) => /In den Kalender übernommen: 1 Termin \(aus der E-Mail\)/.test(t) && /Rückgängig/.test(t)), await toasts(P));
    const vt = await warteVorschau(P);
    pruefe('E3 der Termin im Text kommt in die Vorschau — nicht der aus dem zitierten Verlauf', /1 Termin gefunden/.test(vt) && /Vorbesprechung/.test(vt) && !/08:00/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => ((await k(P, 'c1'))?.myEvents ?? []).length === 2);
    const v = ((await k(P, 'c1'))?.myEvents ?? []).find((x) => /Vorbesprechung/.test(x.title));
    pruefe('E4 Vorbesprechung 15:00 übernommen', v?.date === IN_ZEHN && v?.time === '15:00', v);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [mail, kanban('k1')] });
    await verbinde(P, 'm1', 'k1');
    const vt = await warteVorschau(P);
    pruefe('E5 Mail → Kanban: „bis Freitag" als Aufgabe — nichts aus dem Verlauf', /1 Aufgabe gefunden/.test(vt) && /Unterlagen zur Statik/.test(vt) && !/alte Aufgabe/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 1);
    const t = (await k(P, 'k1')).items[0];
    pruefe('E6 Frist zählt vom Datum der Mail (Mo 07.12.2026 → Fr 11.12.2026)', t?.due === '2026-12-11' && /^Bitte die Unterlagen zur Statik schicken$/.test(t?.text ?? ''), t);
    await ctx.close();
  }
}

/* ───────────── F: Notiz → Wochenplan ───────────── */
if (will('F')) {
  console.log('F  Notiz → Wochenplan');
  const zeilen = ['Teamrunde Dienstag 10 Uhr (1 Stunde) im Besprechungsraum 2', `Jour fixe am ${tagDe(IN_ZWANZIG)} um 10 Uhr`, `Sommerfest am ${tagDe(IN_DREISSIG)}`];
  const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), woche('w1')] });
  await verbinde(P, 'n1', 'w1');
  const vt = await warteVorschau(P);
  pruefe('F1 Vorschau mit der Teamrunde; Hinweise: andere Woche, ohne Uhrzeit', /1 Termin gefunden/.test(vt) && /Teamrunde/.test(vt) && /nicht in dieser Woche/.test(vt) && /ohne Uhrzeit/.test(vt), vt);
  await annehmen(P);
  await warteBis(async () => (await k(P, 'w1')).entries.length === 1);
  const e = (await k(P, 'w1')).entries[0];
  pruefe('F2 Dienstag (Spalte 1), 10:00, 60 Minuten, Ort als Kennzeichen, Herkunft', e?.day === 1 && e?.start === 600 && e?.dur === 60 && e?.text === 'Teamrunde' && e?.who === 'Besprechungsraum 2' && /^n1\|t\|/.test(e?.herkunft ?? ''), e);
  pruefe('F3 Pfeil „1 Termin"', await warteBis(async () => (await kanten(P))[0]?.data?.label === '1 Termin'), await kanten(P));
  await ctx.close();
}

/* ───────────── G: Kanban → Zeitplan ───────────── */
if (will('G')) {
  console.log('G  Kanban → Zeitplan');
  const items = [
    { id: 'i1', text: 'Statik prüfen', col: 0, due: IN_ZWANZIG, who: 'Ben' },
    { id: 'i2', text: 'Angebot vergleichen', col: 1, due: GESTERN },
    { id: 'i3', text: 'Ohne Frist', col: 0 },
    { id: 'i4', text: 'Erledigt mit Frist', col: 2, due: IN_ZEHN },
  ];
  const { ctx, P } = await auf({ nodes: [kanban('k1', 0, 0, items), zeitplan('g1', 700, 0)] });
  await verbinde(P, 'k1', 'g1');
  const vt = await warteVorschau(P);
  pruefe('G1 Vorschau „Aus dem Kanban: 2 Vorgänge gefunden" — ohne Frist und erledigt nicht', /Aus dem Kanban: 2 Vorgänge gefunden/.test(vt) && /Statik prüfen/.test(vt) && /Angebot vergleichen/.test(vt) && !/Ohne Frist|Erledigt mit/.test(vt), vt);
  await annehmen(P);
  await warteBis(async () => (await k(P, 'g1')).rows.length === 2);
  const rows = (await k(P, 'g1')).rows;
  const r1 = rows.find((r) => r.name === 'Statik prüfen'); const r2 = rows.find((r) => r.name === 'Angebot vergleichen');
  pruefe('G2 Vorgang: Start heute, Ende = Frist, Person mit, Herkunft „<Kanban>|<Ticket>"', r1?.start === iso(heute) && r1?.end === IN_ZWANZIG && r1?.who === 'Ben' && r1?.herkunft === 'k1|i1', r1);
  pruefe('G3 verstrichene Frist: Meilenstein am Fristtag', r2?.start === GESTERN && r2?.end === GESTERN, r2);
  await P.waitForTimeout(2500);
  pruefe('G4 das Kanban holt die Vorgänge nicht als Tickets zurück', (await k(P, 'k1')).items.length === 4, (await k(P, 'k1')).items.map((i) => i.text));
  pruefe('G5 Pfeil „2 Vorgänge"', (await kanten(P))[0]?.data?.label === '2 Vorgänge', await kanten(P));
  await ctx.close();
}

/* ───────────── H: Kontakt → Person ───────────── */
if (will('H')) {
  console.log('H  Kontakt → Kanban / Zeitplan');
  {
    const items = [{ id: 'i1', text: 'Statik prüfen', col: 0 }, { id: 'i2', text: 'Angebot vergleichen', col: 0, who: 'Ben' }, { id: 'i3', text: 'Fenster bestellen', col: 1 }];
    const { ctx, P } = await auf({ nodes: [kontakt('p1', 'Clara Wolf'), kanban('k1', 700, 0, items)] });
    await verbinde(P, 'p1', 'k1');
    const vt = await warteVorschau(P);
    const haken = await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-haken"]').evaluateAll((l) => l.map((x) => x.checked));
    pruefe('H1 „Clara Wolf als Person eintragen – bei welchen Tickets?" — nur Tickets ohne Person, nichts vorgewählt', /Clara Wolf als Person eintragen – bei welchen Tickets\?/.test(vt) && /Statik prüfen/.test(vt) && /Fenster bestellen/.test(vt) && !/Angebot vergleichen/.test(vt) && haken.length === 2 && haken.every((x) => !x), { vt, haken });
    await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-haken"]').nth(1).check();
    await annehmen(P);
    await warteBis(async () => ticket(await k(P, 'k1'), /Fenster/)?.who === 'Clara Wolf');
    const d = await k(P, 'k1');
    pruefe('H2 nur das gewählte Ticket bekommt die Person; „Ben" bleibt', ticket(d, /Fenster/)?.who === 'Clara Wolf' && !ticket(d, /Statik/)?.who && ticket(d, /Angebot/)?.who === 'Ben', d.items);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [kontakt('p1', 'Clara Wolf'), zeitplan('g1', 700, 0, [{ id: 'r1', name: 'Rohbau', start: IN_ZEHN, end: IN_DREISSIG }])] });
    await verbinde(P, 'p1', 'g1');
    await warteVorschau(P);
    const allein = await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-alle"]').count();
    await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-haken"]').first().check();
    await annehmen(P);
    await warteBis(async () => (await k(P, 'g1')).rows[0]?.who === 'Clara Wolf');
    pruefe('H3 Kontakt → Zeitplan: ein Vorgang (ohne „Alle"), angehakt und eingetragen', (await k(P, 'g1')).rows[0]?.who === 'Clara Wolf' && allein === 0);
    await ctx.close();
  }
}

/* ───────────── I: weitere Quellen ───────────── */
if (will('I')) {
  console.log('I  Protokoll, Datei, Ideen-Sammlung → Kanban');
  {
    const prot = { id: 'pr1', type: 'minutes', width: 420, position: { x: 0, y: 0 }, data: { title: 'Jour fixe Halle', entries: [
      { id: 'alt', date: '2026-11-01', blocks: [{ id: 'x0', type: 'paragraph', content: 'TODO: alter Punkt' }] },
      { id: 'neu', date: '2026-12-10', blocks: [{ id: 'x1', type: 'paragraph', content: 'TODO: Protokoll an alle verteilen @Ben' }], decisions: [{ id: 'd1', text: `Pilotphase startet, Konzept bis ${tagDe(IN_ZWANZIG)} an @Clara` }, { id: 'd2', text: 'Der Haushalt ist beschlossen.' }] },
    ] } };
    const { ctx, P } = await auf({ nodes: [prot, kanban('k1')] });
    await verbinde(P, 'pr1', 'k1');
    const vt = await warteVorschau(P);
    pruefe('I1 Protokoll: neueste Sitzung, Text und Beschluss mit Aufgabe — kein reiner Beschluss, nichts aus alten Sitzungen', /Aus dem Protokoll: 2 Aufgaben gefunden/.test(vt) && /Protokoll an alle verteilen/.test(vt) && /Pilotphase startet, Konzept/.test(vt) && !/alter Punkt|Haushalt/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'k1')).items.length === 2);
    const b = ticket(await k(P, 'k1'), /Pilotphase/);
    pruefe('I2 Beschluss-Ticket: Frist und Person', b?.due === IN_ZWANZIG && b?.who === 'Clara', b);
    await ctx.close();
  }
  {
    const text = ['Mängelliste Halle', '- [ ] Tür im Lager nachstellen @Ben', '- [x] Steckdose getauscht', `- Dachrinne reinigen bis ${tagDe(IN_ZEHN)}`, 'Sonst alles in Ordnung.'].join('\n');
    const datei = { id: 'f1', type: 'file', width: 300, position: { x: 0, y: 0 }, data: { name: 'maengel.txt', mime: 'text/plain', size: text.length, dataUrl: `data:text/plain;base64,${Buffer.from(text).toString('base64')}` } };
    const { ctx, P } = await auf({ nodes: [datei, kanban('k1')] });
    await verbinde(P, 'f1', 'k1');
    const vt = await warteVorschau(P);
    pruefe('I3 Datei mit Text: offene Kästchen und Fristen, abgehakte nicht', /Aus der Datei: 2 Aufgaben gefunden/.test(vt) && /Tür im Lager nachstellen/.test(vt) && /Dachrinne reinigen/.test(vt) && /1 abgehakter Punkt/.test(vt), vt);
    await ctx.close();
  }
  {
    const ideen = { id: 'i1', type: 'bubbles', width: 420, height: 320, position: { x: 0, y: 0 }, data: { title: 'Ideen', frage: 'Was verbessern wir?',
      ideen: { a: { text: 'Gründach planen', von: 'g:x', t: 1 }, b: { text: 'Fahrradstellplätze', von: 'g:x', t: 1 }, c: { text: 'Ohne Stimmen', von: 'g:x', t: 1 } },
      stimmen: { 'a|g:x': { n: 1, t: 1 }, 'b|g:x': { n: 3, t: 1 } }, gruppen: {}, abstimmung: { phase: 'fertig', punkte: 3, t: 1 } } };
    const { ctx, P } = await auf({ nodes: [ideen, kanban('k1')] });
    await verbinde(P, 'i1', 'k1');
    const vt = await warteVorschau(P);
    pruefe('I4 Ideen-Sammlung: Ideen mit Stimmen, nach Stimmen geordnet', /2 Aufgaben gefunden/.test(vt) && vt.indexOf('Fahrradstellplätze') < vt.indexOf('Gründach') && /3 Stimmen/.test(vt) && !/Ohne Stimmen/.test(vt), vt);
    await ctx.close();
  }
}

/* ───────────── J: kein Auslösen ohne eigene Handlung ───────────── */
if (will('J')) {
  console.log('J  Zweites Fenster und Import lösen nichts aus');
  const zeilen = ['TODO: Statiker anrufen'];
  const { ctx, P } = await auf({ nodes: [notiz('n1', zeilen), kanban('k1')] });
  const P2 = await ctx.newPage();
  P2.on('pageerror', (e) => fehler.push(e.message.slice(0, 160)));
  await P2.goto(`http://localhost:${PORT}/`);
  await P2.waitForSelector('.react-flow__node[data-id="k1"]', { timeout: 30000 });
  await P2.waitForTimeout(1500);
  await P.bringToFront();
  await verbinde(P, 'n1', 'k1');
  await warteVorschau(P);
  await annehmen(P);
  await warteBis(async () => (await k(P, 'k1')).items.length === 1);
  const angekommen = await warteBis(() => P2.evaluate(() => document.querySelectorAll('.react-flow__edge').length === 1 && /Statiker/.test(document.querySelector('.react-flow__node[data-id="k1"]')?.textContent ?? '')), 20000);
  await P2.waitForTimeout(1500);
  const geladen2 = await P2.evaluate(() => performance.getEntriesByType('resource').some((r) => /pfeilUebernahme|pfeilLeser/.test(r.name)));
  pruefe('J1 zweites Fenster: Pfeil und Ticket kommen an', angekommen);
  pruefe('J2 … ohne eigene Übernahme: keine Vorschau, kein Hinweis, nichts geladen', (await P2.locator('.pfeil-vorschau').count()) === 0 && !(await toasts(P2)).some((t) => /Kanban|Aufgabe/.test(t)) && !geladen2);
  await ctx.close();
  const { ctx: c3, P: P3 } = await auf({ nodes: [kanban('kx', 0, 400)] });
  const datei = JSON.stringify({ version: 1, boards: [{ id: 'bi', name: 'Import', nodes: [notiz('ni', zeilen), kanban('ki')], edges: [pfeil('ni', 'ki')], drawings: [], comments: [] }] });
  await P3.evaluate(([text]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'board.json', { type: 'application/json' }));
    const ziel = document.querySelector('.react-flow__pane');
    for (const art of ['dragover', 'drop']) ziel.dispatchEvent(new DragEvent(art, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 400, clientY: 400 }));
  }, [datei]);
  await P3.waitForTimeout(3000);
  pruefe('J3 Import mit Pfeil Notiz → Kanban: keine Vorschau, kein Ticket', (await P3.locator('.pfeil-vorschau').count()) === 0 && !(await P3.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state.boards.flatMap((b) => b.nodes).some((n) => n.type === 'kanban' && n.data.items?.length))));
  await c3.close();
}

/* ───────────── K: Finger ───────────── */
if (will('K')) {
  console.log('K  Finger');
  const { ctx, P } = await auf({ nodes: [notiz('n1', ['TODO: Statiker anrufen @Ben']), kanban('k1')], touch: true });
  await verbinde(P, 'n1', 'k1', { touch: true });
  await warteVorschau(P);
  // Nach dem Ziehen über eine eigene CDP-Sitzung schluckt Chromium den ERSTEN folgenden Tipp (auch auf das Dock, ohne
  // Vorschau nachgestellt) — ein Tipp auf leere Fläche setzt die Gestenerkennung zurück
  await P.touchscreen.tap(30, 520);
  await P.waitForTimeout(300);
  await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-ja"]').tap();
  await warteBis(async () => (await k(P, 'k1')).items.length === 1);
  const t = (await k(P, 'k1')).items[0];
  pruefe('K1 mit dem Finger gezogen und angetippt → übernommen', t?.text === 'Statiker anrufen' && t?.who === 'Ben', t);
  pruefe('K2 Vorschau danach zu, Pfeil beschriftet', (await P.locator('.pfeil-vorschau').count()) === 0 && await warteBis(async () => (await kanten(P))[0]?.data?.label === '1 Aufgabe'));
  await ctx.close();
}

/* ───────────── L: nichts gefunden, Start, Tabelle, Kontrast ───────────── */
if (will('L')) {
  console.log('L  Nichts gefunden, Start-Paket, Tabelle, Kontrast');
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ['Einkaufsliste', 'Milch, Brot', 'Wir haben uns gut unterhalten.']), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    await warteToast(P, /keine Aufgaben/);
    pruefe('L1 „In der Notiz stehen keine Aufgaben – der Pfeil bleibt." (ohne Rückgängig, ohne Vorschau)', (await toasts(P)).some((t) => t.startsWith('In der Notiz stehen keine Aufgaben – der Pfeil bleibt.') && !/Rückgängig/.test(t)) && (await vorschau(P).count()) === 0, await toasts(P));
    await warteBis(async () => (await kanten(P)).length === 1, 8000);
    pruefe('L2 Pfeil bleibt, Kanban leer', (await kanten(P)).length === 1 && (await k(P, 'k1')).items.length === 0);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ['Checkliste']), notiz('n2', ['Andere'], 640, 0)] });
    await verbinde(P, 'n1', 'n2');
    await warteBis(async () => (await kanten(P)).length === 1);
    await P.waitForTimeout(1200);
    const geladen = await P.evaluate(() => performance.getEntriesByType('resource').filter((r) => /pfeilUebernahme|pfeilLeser|pfeilListenZiele|PfeilVorschau/.test(r.name)).map((r) => r.name));
    pruefe('L3 Pfeil Notiz → Notiz lädt die Übernahme nicht', geladen.length === 0, geladen);
    await ctx.close();
  }
  {
    // Kontrast der Vorschau, hell und dunkel
    for (const dunkel of [false, true]) {
      const { ctx, P } = await auf({ nodes: [notiz('n1', AUFGABEN), kanban('k1')] });
      if (dunkel) await P.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
      await verbinde(P, 'n1', 'k1');
      await warteVorschau(P);
      const kontrast = await kontrastScan(P, '.pfeil-vorschau', { grenze: 4.5 }).catch((e) => [String(e)]);
      pruefe(`L4 Vorschau lesbar (Kontrast ≥ 4,5:1, ${dunkel ? 'dunkel' : 'hell'})`, kontrast.length === 0, kontrast);
      await ctx.close();
    }
  }
  const arten = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahmeArten.ts'), 'utf8');
  const tabelle = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahme.ts'), 'utf8');
  const paare = [...arten.matchAll(/\['(\w+)', '(\w+)'\]/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  const eintraege = [...tabelle.matchAll(/\{ quelle: '(\w+)', ziel: '(\w+)'/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  pruefe('L5 Paare im Start-Paket = Einträge der Tabelle (24 seit M580)', JSON.stringify(paare) === JSON.stringify(eintraege) && paare.length === 24, { paare, eintraege });
  pruefe('L6 keine Seitenfehler', fehler.length === 0, fehler);
}

await browser.close();
app.close();
console.log(`\nm578-pfeil-aufgaben-termine: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
