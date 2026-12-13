/**
 * M579 — Pfeil-Übernahme mit KI („Mit KI genauer lesen"). Aufbau auf M577/M578 (lib/pfeilUebernahme.ts), Arbeit in
 * lib/pfeilKi.ts. Der KI-Dienst ist NACHGESTELLT: Anfragen an `…/chat/completions` (bzw. Ollama `/api/generate`) fängt die
 * Seite ab, merkt sich den geschickten Text und antwortet mit vorbereiteten Antworten. Kein echter Dienst, kein Schlüssel.
 *
 *   A  Notiz → Kanban: Knopf nur mit eingerichteter KI; Rückfrage nennt Dienst, Quelle, Länge; ohne „Senden" keine Anfrage;
 *      Anfrage enthält nur den Text der Quelle; Antwort mit gültigen, doppelten, unbelegten und bösartigen Einträgen →
 *      nur Gültiges, gekennzeichnet, unbelegtes nicht vorgewählt; Übernahme Feld für Feld; ein Strg+Z.
 *   B  Fehler, Zeitüberschreitung, Abbrechen (Rückfrage und laufendes Lesen), kein JSON.
 *   C  Keine Doppel mit Bestehendem (fast gleicher Text schon im Kanban).
 *   D  Notiz → Kalender: Regeln finden nichts → Box mit KI-Knopf; Datum geprüft (ungültig, vergangen), unbelegter Tag nicht
 *      vorgewählt, Übernahme mit Uhrzeit und Ort; heute steht in der Anfrage.
 *   E  Mail → Wochenplan: Schreibtag der Mail in der Anfrage, zitierter Verlauf nicht; Termin landet im Raster.
 *   F  Notiz → Kontakt über das Menü: Rückfrage, nur im Text belegte Felder, bösartiges fällt weg, „(KI)", Strg+Z;
 *      ohne KI kein Menüpunkt.
 *   G  Ollama: Rückfrage nennt „Ollama auf diesem Rechner", fragt jedes Mal (wie M575).
 *   H  Bild mit erkanntem Text → Kontakt: nur der Text geht, nie das Bild.
 *   I  Protokoll und Datei → Kanban: nur die neueste Sitzung bzw. der Dateitext; langer Text gekürzt (Rückfrage nennt es).
 *   J  Tabelle: Einträge mit KI = Paare mit Text-Quelle; Kontrast hell/dunkel; nichts davon in der Konsole; keine Seitenfehler.
 *
 * Aufruf: `node pruefungen/m579-pfeil-ki.mjs [A] [B] …`; `--bilder <ordner>` legt Bilder ab (Pixelverhältnis 2).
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
const PORT = 5579 + Number(process.env.PN_PORT_VERSATZ || 0);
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

/* ───────────── Tage ───────────── */
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const heute = new Date();
const plus = (n) => { const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate(), 12); d.setDate(d.getDate() + n); return d; };
const tagDe = (s) => { const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; };
const HEUTE = iso(heute);
const IN_ZEHN = iso(plus(10));
const IN_ZWANZIG = iso(plus(20));
const GESTERN = iso(plus(-1));

/* ───────────── Beispieldaten (erfunden) ───────────── */
const KI_OPENAI = { provider: 'openai', model: 'test-modell', apiKey: 'nur-zum-testen', baseUrl: '' };
const KI_OLLAMA = { provider: 'ollama', model: 'lokal-test', apiKey: '', baseUrl: 'http://localhost:11434' };
const block = (id, i, t) => (typeof t === 'string' ? { id: `${id}b${i}`, type: 'paragraph', content: t } : { id: `${id}b${i}`, ...t });
const notiz = (id, zeilen, x = 0, y = 0) => ({ id, type: 'note', width: 340, position: { x, y }, data: { color: 'yellow', blocks: zeilen.map((t, i) => block(id, i, t)) } });
const kanban = (id, x = 700, y = 0, items = []) => ({ id, type: 'kanban', width: 520, height: 360, position: { x, y }, data: { title: 'Aufgaben', items } });
const kalender = (id, x = 700, y = 0) => ({ id, type: 'calendar', width: 560, height: 460, position: { x, y }, data: {} });
const woche = (id, x = 700, y = 0, data = {}) => ({ id, type: 'week', width: 620, height: 420, position: { x, y }, data: { title: 'Woche', days: 7, from: 480, to: 1080, entries: [], ...data } });
const kontakt = (id, x = 700, y = 0, data = {}) => ({ id, type: 'kontakt', width: 320, position: { x, y }, data: { name: '', telefone: [], emails: [], ...data } });
const pfeil = (s, t, label = '') => ({ id: `e-${s}-${t}`, source: s, target: t, type: 'labeled', data: { label, kind: 'arrow' } });

const GEHEIM = 'Lagerbestand-Geheimzahl 4711';
const BESPRECHUNG = [
  'Besprechung Lager',
  'TODO: Regal bestellen @Ben',
  'Wir sollten das Angebot für die Beleuchtung noch einholen.',
  'Die Ordner im Archiv müssten sortiert werden.',
  { type: 'checkListItem', props: { checked: false }, content: 'Schlüssel abholen' },
];

/* ───────────── Rahmen ───────────── */
const fehler = [];
const konsole = [];
async function auf({ nodes, edges = [], ai = null, skala = 1 } = {}) {
  const st = { boards: [{ id: 'b1', name: 'Lager', edges, drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false, ...(ai ? { ai } : {}) };
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1500, height: 900 }, deviceScaleFactor: skala });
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
  const P = await ctx.newPage();
  P.on('pageerror', (e) => fehler.push(e.message.slice(0, 160)));
  P.on('console', (m) => konsole.push(m.text()));
  // Nachgestellter KI-Dienst: merkt sich jede Anfrage und antwortet mit `ki.antwort(prompt)`
  const ki = { anfragen: [], antwort: () => ({}), haengt: [] };
  const antworten = async (route, prompt, format) => {
    ki.anfragen.push(prompt);
    const a = ki.antwort(prompt);
    if (a === 'abbruch') return route.abort('timedout').catch(() => {});
    if (a === 'haengen') { ki.haengt.push(route); return undefined; }
    if (a && typeof a === 'object' && a.status) return route.fulfill({ status: a.status, body: 'Fehler' }).catch(() => {});
    const text = typeof a === 'string' ? a : JSON.stringify(a);
    const body = format === 'ollama' ? { response: text, done: true } : { choices: [{ message: { content: text }, finish_reason: 'stop' }] };
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }).catch(() => {});
  };
  await P.route('**/chat/completions', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' });
    const b = JSON.parse(route.request().postData() || '{}'); return antworten(route, String(b.messages?.[0]?.content ?? ''), 'openai'); });
  await P.route('http://localhost:11434/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' });
    const b = JSON.parse(route.request().postData() || '{}');
    return antworten(route, String(b.prompt ?? ''), 'ollama');
  });
  await P.goto(`http://localhost:${PORT}/`);
  await P.waitForSelector(`.react-flow__node[data-id="${nodes.at(-1).id}"]`, { timeout: 30000 });
  await P.waitForTimeout(1500);
  return { ctx, P, ki };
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
const vText = async (P) => ((await vorschau(P).count()) ? vorschau(P).innerText() : '');
const warteVorschau = async (P) => { await vorschau(P).waitFor({ timeout: 15000 }).catch(() => {}); return vText(P); };
const knopf = (P, t) => P.locator(`.pfeil-vorschau [data-taste="${t}"]`);
const kiStand = (P) => vorschau(P).getAttribute('data-ki').catch(() => null);
const warteKi = (P, s, ms = 20000) => warteBis(async () => (await kiStand(P)) === s, ms);
const haken = (P) => P.locator('.pfeil-vorschau li').evaluateAll((ls) => ls.map((l) => ({ text: l.querySelector('.pv-text')?.textContent ?? '', ki: l.getAttribute('data-ki'), an: l.querySelector('input')?.checked ?? false })));

/** Pfeil ziehen vom rechten Anschlusspunkt (wie m577/m578) */
async function verbinde(P, von, nach) {
  const vl = P.locator(`.react-flow__node[data-id="${von}"]`);
  const vb = await vl.boundingBox();
  await P.mouse.move(vb.x + vb.width / 2, vb.y + 20); await P.waitForTimeout(350);
  const hb = await vl.locator('.react-flow__handle-right.pn-handle').first().boundingBox();
  const hx = hb.x + hb.width / 2; const hy = hb.y + hb.height / 2;
  await P.mouse.move(hx, hy, { steps: 4 }); await P.waitForTimeout(150); await P.mouse.down();
  await P.waitForTimeout(300);
  const z = await P.locator(`.react-flow__node[data-id="${nach}"]`).boundingBox();
  const tx = z.x + z.width / 2; const ty = z.y + Math.min(z.height / 2, 60);
  for (let i = 1; i <= 12; i += 1) { await P.mouse.move(hx + (tx - hx) * i / 12, hy + (ty - hy) * i / 12); await P.waitForTimeout(20); }
  await P.mouse.up();
}
const taste = async (P, t) => { await P.mouse.click(60, 860); await P.evaluate(() => document.activeElement?.blur()); await P.keyboard.press(t); await P.waitForTimeout(700); };
async function menue(P, id) {
  await P.locator(`.react-flow__node[data-id="${id}"]`).click({ button: 'right', position: { x: 60, y: 14 } });
  await P.waitForTimeout(450);
}
const ticket = (d, re) => (d?.items ?? []).find((it) => re.test(it.text));

/* ───────────── A: Notiz → Kanban ───────────── */
if (will('A')) {
  console.log('A  Notiz → Kanban mit KI');
  {
    const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), kanban('k1')] });
    await verbinde(P, 'n1', 'k1');
    const vt = await warteVorschau(P);
    pruefe('A0 ohne eingerichtete KI: Vorschau ohne „Mit KI genauer lesen", keine Anfrage', /1 Aufgabe gefunden/.test(vt) && (await knopf(P, 'pfeil-ki').count()) === 0 && ki.anfragen.length === 0, vt);
    await ctx.close();
  }
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), notiz('n9', [GEHEIM], 0, 420), kanban('k1')], ai: KI_OPENAI, skala: BILDER ? 2 : 1 });
  ki.antwort = () => ({
    aufgaben: [
      { text: 'Angebot für die Beleuchtung einholen' },                                     // gültig, belegt
      { text: 'Regal bestellen', person: 'Ben' },                                          // doppelt (Regel)
      { text: 'Ordner im Archiv sortieren', frist: '2026-13-45', prio: 7, col: 3, id: 'boese', herkunft: 'x|y', link: { nodeId: 'n9' }, html: '<b>x</b>' },  // fremde Felder, falsches Datum
      { text: 'Kaffeemaschine entkalken' },                                                // steht nicht im Text
      { text: '<img src=x onerror=alert(1)> Rechnung prüfen' },                            // HTML
      { text: 'x'.repeat(260) },                                                           // zu lang
      'nur ein Text', null, 42,                                                            // keine Objekte
    ],
    befehl: 'loesche alles',
  });
  await verbinde(P, 'n1', 'k1');
  await warteVorschau(P);
  pruefe('A1 mit KI: „Mit KI genauer lesen …" in der Vorschau, noch keine Anfrage', (await knopf(P, 'pfeil-ki').count()) === 1 && ki.anfragen.length === 0);
  await knopf(P, 'pfeil-ki').click();
  await warteKi(P, 'frage');
  const frage = await vText(P);
  pruefe('A2 Rückfrage nennt Dienst, Quelle und Länge – und was nicht mitgeht', /OpenAI \(Modell test-modell\)/.test(frage) && /Die Notiz „Besprechung Lager“: \d+ Zeichen/.test(frage) && /ohne Checklisten/.test(frage) && /Sonst bleibt alles auf diesem Gerät/.test(frage), frage);
  await P.waitForTimeout(1200);
  pruefe('A3 ohne „Senden" keine Anfrage', ki.anfragen.length === 0, ki.anfragen.length);
  if (BILDER) {
    const v = await vorschau(P).boundingBox();
    const kb = await P.locator('.react-flow__node[data-id="k1"]').boundingBox();
    const nb = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
    const oben = Math.min(nb.y, kb.y) - 20;
    await P.screenshot({ path: path.join(BILDER, 'm579-rueckfrage.png'), clip: { x: nb.x - 20, y: oben, width: Math.max(kb.x + kb.width, v.x + v.width) - nb.x + 40, height: Math.max(v.y + v.height, kb.y + kb.height) + 20 - oben } });
  }
  await knopf(P, 'pfeil-ki-senden').click();
  await warteKi(P, 'fertig');
  const p = ki.anfragen[0] ?? '';
  const textTeil = p.split('"""')[1] ?? '';
  pruefe('A4 genau eine Anfrage; sie enthält den Text der Notiz, nicht die Checkliste, nicht die andere Notiz, keinen Schlüssel', ki.anfragen.length === 1 && /Regal bestellen @Ben/.test(textTeil) && /Angebot für die Beleuchtung/.test(textTeil) && !/Schlüssel abholen/.test(p) && !p.includes(GEHEIM) && !p.includes('nur-zum-testen'), p.slice(0, 600));
  pruefe('A5 Anfrage nennt heute und den Schreibtag, verlangt JSON', p.includes(HEUTE) && /geschrieben/.test(p) && /"aufgaben"/.test(p), p.slice(0, 400));
  const h = await haken(P);
  const angebot = h.find((x) => /Beleuchtung/.test(x.text)); const ordner = h.find((x) => /Ordner/.test(x.text)); const kaffee = h.find((x) => /Kaffeemaschine/.test(x.text));
  pruefe('A6 Vorschau: Regel-Fund + 3 KI-Funde; Doppel, HTML, zu Langes und Nicht-Objekte fallen weg', h.length === 4 && h.filter((x) => x.ki).length === 3 && !h.some((x) => /Rechnung|xxxx|nur ein Text/.test(x.text)) && h.filter((x) => /Regal/.test(x.text)).length === 1, h);
  pruefe('A7 KI-Funde gekennzeichnet; belegt vorgewählt, „Kaffeemaschine" (steht nicht im Text) „KI · prüfen" und nicht vorgewählt', angebot?.ki === 'ja' && angebot?.an && ordner?.ki === 'ja' && ordner?.an && kaffee?.ki === 'unsicher' && !kaffee?.an && /KI · prüfen/.test(await vText(P)), h);
  const vt = await vText(P);
  pruefe('A8 Hinweise: weitere Funde, schon da, verworfen; Titel zählt alle', /KI: 3 weitere Funde/.test(vt) && /KI: 1 Aufgabe schon da/.test(vt) && /KI: 5 Einträge der Antwort verworfen/.test(vt) && /Aus der Notiz: 4 Aufgaben gefunden – übernehmen\?/.test(vt), vt);
  if (BILDER) {
    const v = await vorschau(P).boundingBox();
    const kb = await P.locator('.react-flow__node[data-id="k1"]').boundingBox();
    const nb = await P.locator('.react-flow__node[data-id="n1"]').boundingBox();
    const oben = Math.min(nb.y, kb.y) - 20;
    await P.screenshot({ path: path.join(BILDER, 'm579-vorschau-ki.png'), clip: { x: nb.x - 20, y: oben, width: Math.max(kb.x + kb.width, v.x + v.width) - nb.x + 40, height: Math.max(v.y + v.height, kb.y + kb.height) + 20 - oben } });
  }
  pruefe('A9 vor dem Übernehmen kein Ticket aus dem Text', !(await k(P, 'k1')).items.some((i) => /Regal|Angebot|Ordner/.test(i.text)));
  await knopf(P, 'pfeil-vorschau-ja').click();
  await warteBis(async () => !!ticket(await k(P, 'k1'), /Ordner/));
  const d = await k(P, 'k1');
  const o = ticket(d, /Ordner/); const a = ticket(d, /Beleuchtung/);
  pruefe('A10 übernommen: Regal (Regel), Angebot und Ordner (KI) – Kaffeemaschine nicht', !!ticket(d, /Regal/) && !!a && !!o && !ticket(d, /Kaffee/), d.items.map((i) => i.text));
  pruefe('A11 KI-Ticket nur mit erlaubten Feldern: Spalte 0, eigene Kennung, Herkunft und Rückverweis zur Notiz, kein Datum, keine Priorität', o?.col === 0 && o?.id !== 'boese' && /^n1\|a\|/.test(o?.herkunft ?? '') && o?.link?.nodeId === 'n1' && !o?.due && !o?.prio && !('html' in o), o);
  await warteToast(P, /Ins Kanban übernommen: 3 Aufgaben \(aus der Notiz, 2 per KI\)/);
  pruefe('A12 Hinweis „Ins Kanban übernommen: 3 Aufgaben (aus der Notiz, 2 per KI)" mit „Rückgängig"', (await toasts(P)).some((t) => /2 per KI/.test(t) && /Rückgängig/.test(t)), await toasts(P));
  await taste(P, 'Control+z');
  await warteBis(async () => !(await k(P, 'k1')).items.some((i) => /Regal|Angebot|Ordner/.test(i.text)));
  pruefe('A13 ein Strg+Z nimmt Regel- und KI-Tickets, der Pfeil bleibt', !(await k(P, 'k1')).items.some((i) => /Regal|Angebot|Ordner/.test(i.text)) && (await kanten(P)).length === 1, (await k(P, 'k1')).items);
  pruefe('A14 nur die eine Anfrage', ki.anfragen.length === 1, ki.anfragen.length);
  await ctx.close();
}

/* ───────────── B: Fehler, Zeitüberschreitung, Abbrechen ───────────── */
if (will('B')) {
  console.log('B  Fehler, Zeitüberschreitung, Abbrechen');
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), kanban('k1')], ai: KI_OPENAI });
  await verbinde(P, 'n1', 'k1');
  await warteVorschau(P);
  // Rückfrage abbrechen
  await knopf(P, 'pfeil-ki').click();
  await warteKi(P, 'frage');
  await knopf(P, 'pfeil-ki-zurueck').click();
  await P.waitForTimeout(800);
  pruefe('B1 „Abbrechen" in der Rückfrage: nichts geschickt, Vorschau mit dem Regel-Fund bleibt', ki.anfragen.length === 0 && (await kiStand(P)) === 'bereit' && /Regal bestellen/.test(await vText(P)));
  // Server-Fehler
  ki.antwort = () => ({ status: 500 });
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteBis(async () => /KI nicht erreichbar/.test(await vText(P)));
  const v1 = await vText(P);
  pruefe('B2 Fehler: „KI nicht erreichbar (… 500) – die Regeln haben 1 Aufgabe gefunden.", Regel-Fund bleibt wählbar, neuer Versuch möglich', /KI nicht erreichbar \(.*500.*\) – die Regeln haben 1 Aufgabe gefunden\./.test(v1) && (await knopf(P, 'pfeil-vorschau-ja').isEnabled()) && (await knopf(P, 'pfeil-ki').count()) === 1, v1);
  // Zeitüberschreitung / Netz weg
  ki.antwort = () => 'abbruch';
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteBis(async () => (await vText(P)).match(/KI nicht erreichbar/g)?.length === 2);
  pruefe('B3 Zeitüberschreitung/kein Netz: ehrlicher Hinweis, kein KI-Fund', (await vText(P)).match(/KI nicht erreichbar/g)?.length === 2 && (await haken(P)).every((x) => !x.ki), await vText(P));
  // kein JSON (zweimal) → Fehler
  ki.antwort = () => 'Das kann ich leider nicht.';
  const vorher = ki.anfragen.length;
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteBis(async () => (await vText(P)).match(/KI nicht erreichbar/g)?.length === 3);
  pruefe('B4 Antwort ohne JSON: einmal nachgefragt, dann Hinweis', ki.anfragen.length - vorher === 2 && (await vText(P)).match(/KI nicht erreichbar/g)?.length === 3, { n: ki.anfragen.length - vorher });
  // laufendes Lesen abbrechen
  ki.antwort = () => 'haengen';
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteKi(P, 'laedt');
  const laedt = await vText(P);
  pruefe('B5 während des Lesens: „Die KI liest … (OpenAI …)" mit „Abbrechen"', /Die KI liest … \(OpenAI/.test(laedt) && (await knopf(P, 'pfeil-ki-abbrechen').count()) === 1, laedt);
  await knopf(P, 'pfeil-ki-abbrechen').click();
  await warteKi(P, 'bereit');
  // die hängende Antwort kommt später doch — sie zählt nicht mehr
  for (const r of ki.haengt) await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ aufgaben: [{ text: 'Angebot für die Beleuchtung einholen' }] }) } }] }) }).catch(() => {});
  await P.waitForTimeout(1200);
  pruefe('B6 abgebrochen: Hinweis, eine späte Antwort ändert nichts', /KI-Lesen abgebrochen/.test(await vText(P)) && (await haken(P)).every((x) => !x.ki), await vText(P));
  await knopf(P, 'pfeil-vorschau-ja').click();
  await warteBis(async () => !!ticket(await k(P, 'k1'), /Regal/));
  pruefe('B7 Regel-Fund lässt sich nach allem normal übernehmen', !!ticket(await k(P, 'k1'), /Regal/) && !ticket(await k(P, 'k1'), /Beleuchtung/));
  await ctx.close();
}

/* ───────────── C: keine Doppel mit Bestehendem ───────────── */
if (will('C')) {
  console.log('C  Keine Doppel mit Bestehendem');
  const schon = { id: 't1', text: 'Angebot für die Beleuchtung einholen', col: 1 };
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), kanban('k1', 700, 0, [schon])], ai: KI_OPENAI });
  ki.antwort = () => ({ aufgaben: [{ text: 'Angebot Beleuchtung einholen' }, { text: 'Regal bestellen' }] });
  await verbinde(P, 'n1', 'k1');
  await warteVorschau(P);
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteKi(P, 'fertig');
  const vt = await vText(P);
  pruefe('C1 fast gleicher Text im Kanban und der Regel-Fund: „Die KI hat nichts Neues gefunden", „2 Aufgaben schon da"', /Die KI hat nichts Neues gefunden/.test(vt) && /KI: 2 Aufgaben schon da/.test(vt) && (await haken(P)).length === 1, vt);
  await ctx.close();
}

/* ───────────── D: Notiz → Kalender ───────────── */
if (will('D')) {
  console.log('D  Notiz → Kalender: Box „nichts gefunden" mit KI');
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', ['Lieferant Grünwald', 'Treffen mit dem Lieferanten demnächst im Lager, Uhrzeit folgt.', 'Bemusterung der Fliesen gleich danach.']), kalender('c1')], ai: KI_OPENAI });
  ki.antwort = () => ({ termine: [
    { titel: 'Treffen mit dem Lieferanten', datum: IN_ZEHN, von: '10:00', bis: '09:00', ort: 'Lager', farbe: 'rot' },   // Tag steht nicht im Text
    { titel: 'Bemusterung der Fliesen', datum: '2026-02-30' },                                              // ungültiges Datum
    { titel: 'Rückblick', datum: GESTERN },                                                                 // vergangen
    { titel: 'Fest', datum: '12.01.2027' },                                                                 // falsches Format
    { datum: IN_ZWANZIG },                                                                                  // ohne Titel
  ] });
  await verbinde(P, 'n1', 'c1');
  const vt = await warteVorschau(P);
  pruefe('D1 Regeln finden nichts: kleine Box „In der Notiz stehen keine Termine – der Pfeil bleibt." mit KI-Knopf und „Schließen"', /In der Notiz stehen keine Termine – der Pfeil bleibt\./.test(vt) && (await knopf(P, 'pfeil-ki').count()) === 1 && /Schließen/.test(vt) && (await knopf(P, 'pfeil-vorschau-ja').count()) === 0, vt);
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage'); await knopf(P, 'pfeil-ki-senden').click();
  await warteKi(P, 'fertig');
  const v2 = await vText(P);
  const h = await haken(P);
  pruefe('D2 nur der gültige Termin, „KI · prüfen" (Tag steht nicht im Text) und nicht vorgewählt', h.length === 1 && h[0].ki === 'unsicher' && !h[0].an && /Treffen mit dem Lieferanten/.test(h[0].text), h);
  pruefe('D3 Hinweise: vergangen, verworfen', /KI: 1 Termin in der Vergangenheit/.test(v2) && /KI: 3 Einträge der Antwort verworfen/.test(v2) && /Aus der Notiz: 1 Termin gefunden – übernehmen\?/.test(v2), v2);
  pruefe('D4 Anfrage: heute und „Termine", JSON-Form', (ki.anfragen[0] ?? '').includes(HEUTE) && /"termine"/.test(ki.anfragen[0] ?? ''), (ki.anfragen[0] ?? '').slice(0, 300));
  await P.locator('.pfeil-vorschau li input').first().check();
  await knopf(P, 'pfeil-vorschau-ja').click();
  await warteBis(async () => ((await k(P, 'c1'))?.myEvents ?? []).length === 1);
  const e = ((await k(P, 'c1'))?.myEvents ?? [])[0];
  pruefe('D5 im Kalender: Tag, Beginn, kein Ende vor dem Beginn, Ort, Herkunft – keine fremden Felder', e?.date === IN_ZEHN && e?.time === '10:00' && !e?.end && e?.place === 'Lager' && /^n1\|t\|/.test(e?.herkunft ?? '') && !('farbe' in e), e);
  await ctx.close();
}

/* ───────────── E: Mail → Wochenplan ───────────── */
if (will('E')) {
  console.log('E  Mail → Wochenplan: Schreibtag, ohne Verlauf');
  const mail = { id: 'm1', type: 'email', width: 360, position: { x: 0, y: 0 }, data: {
    subject: 'Sprechstunde', fromName: 'Wolf, Clara', fromAddress: 'clara.wolf@beispiel-amt.de', date: '2026-12-07T09:00:00', attachments: [],
    text: ['Hallo,', '', `Sprechstunde am ${tagDe(HEUTE)} nachmittags.`, '', 'Viele Grüße', 'Clara Wolf', '', '-----Ursprüngliche Nachricht-----', 'ALTER-VERLAUF Termin am Montag'].join('\n') } };
  const { ctx, P, ki } = await auf({ nodes: [mail, woche('w1')], ai: KI_OPENAI });
  ki.antwort = () => ({ termine: [{ titel: 'Sprechstunde', datum: HEUTE, von: '15:00', bis: '16:00' }] });
  await verbinde(P, 'm1', 'w1');
  const vt = await warteVorschau(P);
  pruefe('E1 Regeln: Termin ohne Uhrzeit → Box mit Grund und KI-Knopf', /ohne Uhrzeit/.test(vt) && (await knopf(P, 'pfeil-ki').count()) === 1, vt);
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
  pruefe('E2 Rückfrage: „ohne zitierten Verlauf", „ohne Anhänge"', /ohne zitierten Verlauf/.test(await vText(P)) && /ohne Anhänge/.test(await vText(P)), await vText(P));
  await knopf(P, 'pfeil-ki-senden').click();
  await warteKi(P, 'fertig');
  const p = ki.anfragen[0] ?? '';
  pruefe('E3 Anfrage: Schreibtag der Mail, Betreff und Text – nicht der zitierte Verlauf', /2026-12-07 geschrieben/.test(p) && /Sprechstunde am/.test(p) && !/ALTER-VERLAUF|Ursprüngliche Nachricht/.test(p), p.slice(0, 500));
  const h = await haken(P);
  pruefe('E4 KI-Fund belegt (Tag und Wort im Text) → vorgewählt', h.length === 1 && h[0].ki === 'ja' && h[0].an, h);
  await knopf(P, 'pfeil-vorschau-ja').click();
  await warteBis(async () => ((await k(P, 'w1'))?.entries ?? []).length === 1);
  const e = ((await k(P, 'w1'))?.entries ?? [])[0];
  pruefe('E5 im Wochenplan: Tag, 15:00, 60 Minuten, Text', e?.day === (heute.getDay() + 6) % 7 && e?.start === 900 && e?.dur === 60 && e?.text === 'Sprechstunde' && /^m1\|t\|/.test(e?.herkunft ?? ''), e);
  await ctx.close();
}

/* ───────────── F: Notiz → Kontakt über das Menü ───────────── */
if (will('F')) {
  console.log('F  Notiz → Kontakt über das Menü');
  const NOTIZ = ['Telefonat am Vormittag', 'Mira Kowalczyk vom Gartenamt Lindenau bittet um Rückruf unter 0761 555 1234.'];
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', NOTIZ), kontakt('c1')], edges: [pfeil('n1', 'c1')] });
    await menue(P, 'c1');
    pruefe('F0 ohne KI: „Aus verbundener Notiz übernehmen" ja, „Mit KI genauer lesen" nein', (await P.locator('.sel-more-menu [data-taste="aus-verbundener"]').count()) === 1 && (await P.locator('.sel-more-menu [data-taste="aus-verbundener-ki"]').count()) === 0);
    await ctx.close();
  }
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', NOTIZ), kontakt('c1')], edges: [pfeil('n1', 'c1')], ai: KI_OPENAI });
  ki.antwort = () => ({ personen: [{ name: 'Mira Kowalczyk', firma: 'Gartenamt Lindenau', funktion: 'Leiterin', telefone: [{ nummer: '0761 555 1234', art: 'Dienstlich' }, { nummer: '0761 999 0000' }], emails: ['mira@erfunden.de'], web: 'javascript:alert(1)', notiz: 'geheim', foto: 'data:image/png;base64,AAAA' }] });
  await menue(P, 'c1');
  const ein = P.locator('.sel-more-menu [data-taste="aus-verbundener-ki"]');
  pruefe('F1 mit KI im ⋯: „Mit KI genauer lesen …"', (await ein.count()) === 1 && /Mit KI genauer lesen/.test(await ein.innerText()));
  await ein.click();
  await warteKi(P, 'frage');
  const frage = await vText(P);
  pruefe('F2 gleich die Rückfrage (Dienst, Quelle), keine Anfrage', /Kontaktdaten mit KI genauer lesen/.test(frage) && /OpenAI \(Modell test-modell\)/.test(frage) && /Die Notiz „Telefonat am Vormittag“/.test(frage) && ki.anfragen.length === 0, frage);
  await knopf(P, 'pfeil-ki-senden').click();
  await warteBis(async () => (await k(P, 'c1'))?.firma === 'Gartenamt Lindenau');
  const d = await k(P, 'c1');
  pruefe('F3 nur belegte Felder: Name, Firma, die Rufnummer aus dem Text – keine erfundene E-Mail, Funktion, zweite Nummer, Webseite, Notiz, Foto', d.name === 'Mira Kowalczyk' && d.firma === 'Gartenamt Lindenau' && d.telefone.length === 1 && /555 1234/.test(d.telefone[0].nummer) && !d.emails?.length && !d.funktion && !d.web && !d.notiz && !d.foto, d);
  await warteToast(P, /\(KI\) übernommen/);
  pruefe('F4 Hinweis „Aus der Notiz (KI) übernommen: …" mit „Rückgängig", Box zu', (await toasts(P)).some((t) => /Aus der Notiz \(KI\) übernommen/.test(t) && /Rückgängig/.test(t)) && (await vorschau(P).count()) === 0, await toasts(P));
  pruefe('F5 Anfrage: nur der Text der Notiz', /Mira Kowalczyk vom Gartenamt/.test(ki.anfragen[0] ?? '') && /"personen"/.test(ki.anfragen[0] ?? ''), (ki.anfragen[0] ?? '').slice(0, 300));
  await taste(P, 'Control+z');
  await warteBis(async () => !(await k(P, 'c1'))?.name);
  pruefe('F6 ein Strg+Z leert die Felder wieder, Pfeil bleibt', !(await k(P, 'c1'))?.name && !(await k(P, 'c1'))?.firma && (await kanten(P)).length === 1, await k(P, 'c1'));
  await ctx.close();
}

/* ───────────── G: Ollama ───────────── */
if (will('G')) {
  console.log('G  Ollama auf diesem Rechner');
  const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), kanban('k1')], ai: KI_OLLAMA });
  ki.antwort = () => ({ aufgaben: [{ text: 'Angebot für die Beleuchtung einholen' }] });
  await verbinde(P, 'n1', 'k1');
  await warteVorschau(P);
  await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
  pruefe('G1 Rückfrage nennt „Ollama auf diesem Rechner (Modell lokal-test)"', /Ollama auf diesem Rechner \(Modell lokal-test\)/.test(await vText(P)), await vText(P));
  await knopf(P, 'pfeil-ki-senden').click(); await warteKi(P, 'fertig');
  pruefe('G2 Anfrage ging an Ollama, Fund in der Vorschau', ki.anfragen.length === 1 && (await haken(P)).some((x) => x.ki && /Beleuchtung/.test(x.text)));
  await knopf(P, 'pfeil-vorschau-nein').click();
  await menue(P, 'k1');
  await P.locator('.sel-more-menu [data-taste="aus-verbundener-ki"]').click();
  await warteKi(P, 'frage');
  await P.waitForTimeout(800);
  pruefe('G3 zweites Mal: wieder erst die Rückfrage (wie M575 – jedes Mal), keine weitere Anfrage', ki.anfragen.length === 1 && (await kiStand(P)) === 'frage');
  await P.keyboard.press('Escape');
  await P.waitForTimeout(500);
  pruefe('G4 Esc in der Rückfrage (über den Menüpunkt, ohne Funde): Box zu, nichts geschickt', ki.anfragen.length === 1 && ((await vorschau(P).count()) === 0 || (await kiStand(P)) === 'bereit'));
  await ctx.close();
}

/* ───────────── H: Bild → Kontakt ───────────── */
if (will('H')) {
  console.log('H  Bild mit erkanntem Text → Kontakt');
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const bild = { id: 'i1', type: 'image', width: 260, height: 160, position: { x: 0, y: 0 }, data: { src: png, name: 'aushang.png', ocrText: 'Aushang Hausmeister\nBei Fragen: Jonas Feld, Tel. 0761 444 2020' } };
  const { ctx, P, ki } = await auf({ nodes: [bild, kontakt('c1')], edges: [pfeil('i1', 'c1')], ai: KI_OPENAI });
  ki.antwort = () => ({ personen: [{ name: 'Jonas Feld', funktion: 'Hausmeister', telefone: ['0761 444 2020'] }] });
  await menue(P, 'c1');
  await P.locator('.sel-more-menu [data-taste="aus-verbundener-ki"]').click();
  await warteKi(P, 'frage');
  pruefe('H1 Rückfrage: „der erkannte Text des Bildes", „ohne das Bild selbst"', /erkannte Text des Bildes/.test(await vText(P)) && /ohne das Bild selbst/.test(await vText(P)), await vText(P));
  await knopf(P, 'pfeil-ki-senden').click();
  await warteBis(async () => (await k(P, 'c1'))?.name === 'Jonas Feld');
  const d = await k(P, 'c1');
  pruefe('H2 Name, Funktion, Rufnummer übernommen; Anfrage ohne Bilddaten', d.name === 'Jonas Feld' && d.funktion === 'Hausmeister' && d.telefone.length === 1 && !/data:image|base64/.test(ki.anfragen[0] ?? ''), { d, a: (ki.anfragen[0] ?? '').slice(0, 200) });
  await ctx.close();
}

/* ───────────── I: Protokoll, Datei, langer Text ───────────── */
if (will('I')) {
  console.log('I  Protokoll, Datei, langer Text');
  {
    const prot = { id: 'pr1', type: 'minutes', width: 420, position: { x: 0, y: 0 }, data: { title: 'Jour fixe Lager', entries: [
      { id: 'alt', date: '2026-11-01', blocks: [{ id: 'x0', type: 'paragraph', content: 'ALTE-SITZUNG Kühlraum prüfen' }] },
      { id: 'neu', date: '2026-12-10', blocks: [{ id: 'x1', type: 'paragraph', content: 'Clara kümmert sich um die neue Schließanlage.' }] },
    ] } };
    const { ctx, P, ki } = await auf({ nodes: [prot, kanban('k1')], ai: KI_OPENAI });
    ki.antwort = () => ({ aufgaben: [{ text: 'Neue Schließanlage organisieren', person: 'Clara' }] });
    await verbinde(P, 'pr1', 'k1');
    await warteVorschau(P);
    await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
    pruefe('I1 Rückfrage: „nur die neueste Sitzung"', /nur die neueste Sitzung/.test(await vText(P)), await vText(P));
    await knopf(P, 'pfeil-ki-senden').click(); await warteKi(P, 'fertig');
    const p = ki.anfragen[0] ?? '';
    pruefe('I2 Anfrage: neueste Sitzung mit Sitzungstag, nicht die alte', /Schließanlage/.test(p) && !/ALTE-SITZUNG/.test(p) && /2026-12-10/.test(p), p.slice(0, 400));
    await knopf(P, 'pfeil-vorschau-ja').click();
    await warteBis(async () => !!ticket(await k(P, 'k1'), /Schließanlage/));
    pruefe('I3 Ticket mit Person', ticket(await k(P, 'k1'), /Schließanlage/)?.who === 'Clara', (await k(P, 'k1')).items);
    await ctx.close();
  }
  {
    const zeilen = ['Mängelliste Halle'];
    for (let i = 0; zeilen.join('\n').length < 9000; i += 1) zeilen.push(`Punkt ${i}: Die Fuge an Fenster ${i} ist offen und sollte irgendwann geschlossen werden.`);
    const text = zeilen.join('\n');
    const datei = { id: 'f1', type: 'file', width: 300, position: { x: 0, y: 0 }, data: { name: 'maengel.txt', mime: 'text/plain', size: text.length, dataUrl: `data:text/plain;base64,${Buffer.from(text).toString('base64')}` } };
    const { ctx, P, ki } = await auf({ nodes: [datei, kanban('k1')], ai: KI_OPENAI });
    ki.antwort = () => ({ aufgaben: [{ text: 'Fuge an Fenster 3 schließen' }] });
    await verbinde(P, 'f1', 'k1');
    await warteVorschau(P);
    await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
    const frage = await vText(P);
    pruefe('I4 langer Text: Rückfrage nennt „die ersten … von … Zeichen"', /Die Datei „maengel\.txt“: die ersten [\d.]+ von [\d.]+ Zeichen/.test(frage), frage);
    await knopf(P, 'pfeil-ki-senden').click(); await warteKi(P, 'fertig');
    const teil = (ki.anfragen[0] ?? '').split('"""')[1] ?? '';
    pruefe('I5 geschickt höchstens 6.000 Zeichen Text, an einer Zeilengrenze', teil.length <= 6002 && teil.length > 5000 && /geschlossen werden\.\n$/.test(teil), teil.length);
    await ctx.close();
  }
}

/* ───────────── J: Tabelle, Kontrast, Konsole, Seitenfehler ───────────── */
if (will('J')) {
  console.log('J  Tabelle, Kontrast, Konsole');
  const arten = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahmeArten.ts'), 'utf8');
  const tabelle = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahme.ts'), 'utf8');
  // M580: Die KI-Paare stehen als eigene Liste (PFEIL_KI_PAARE) — nicht mehr jede Text-Quelle mit jedem Ziel
  const kiPaare = [...(/PFEIL_KI_PAARE[^=]*= new Set\(\[([^\]]*)\]/.exec(arten)?.[1] ?? '').matchAll(/'(\w+>\w+)'/g)].map((m) => m[1]);
  const allePaare = new Set([...arten.matchAll(/\['(\w+)', '(\w+)'\]/g)].map((m) => `${m[1]}>${m[2]}`));
  const paareMitText = kiPaare.filter((p) => allePaare.has(p)).sort();
  const mitKi = [...tabelle.matchAll(/\{ quelle: '(\w+)', ziel: '(\w+)', leser: \w+, ki: kiLeser \}/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  pruefe('J1 Einträge mit KI-Leser = KI-Paare der Tabelle (18 seit M580; nicht Ideen, Kanban → Zeitplan, Kontakt → …)', JSON.stringify(mitKi) === JSON.stringify(paareMitText) && mitKi.length === 18 && paareMitText.length === kiPaare.length, { mitKi, paareMitText });
  for (const dunkel of [false, true]) {
    const { ctx, P, ki } = await auf({ nodes: [notiz('n1', BESPRECHUNG), kanban('k1')], ai: KI_OPENAI });
    ki.antwort = () => ({ aufgaben: [{ text: 'Angebot für die Beleuchtung einholen' }, { text: 'Kaffeemaschine entkalken' }] });
    if (dunkel) await P.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await verbinde(P, 'n1', 'k1');
    await warteVorschau(P);
    await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
    const k1 = await kontrastScan(P, '.pfeil-vorschau', { grenze: 4.5 }).catch((e) => [String(e)]);
    await knopf(P, 'pfeil-ki-senden').click(); await warteKi(P, 'fertig');
    const k2 = await kontrastScan(P, '.pfeil-vorschau', { grenze: 4.5 }).catch((e) => [String(e)]);
    pruefe(`J2 Rückfrage und Vorschau mit KI-Marken lesbar (Kontrast ≥ 4,5:1, ${dunkel ? 'dunkel' : 'hell'})`, k1.length === 0 && k2.length === 0, { k1, k2 });
    await ctx.close();
  }
  const verraten = konsole.filter((z) => /Beleuchtung|Regal bestellen|Kowalczyk|Schließanlage|Lagerbestand/.test(z));
  pruefe('J3 kein Inhalt aus Notiz oder Antwort in der Konsole', verraten.length === 0, verraten);
  pruefe('J4 keine Seitenfehler', fehler.length === 0, fehler);
}

await browser.close();
app.close();
console.log(`\nm579-pfeil-ki: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
