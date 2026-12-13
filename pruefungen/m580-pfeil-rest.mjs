/**
 * M580 — Pfeil-Übernahme, die übrigen Paare und „Neues in der Quelle". Aufbau auf M577–M579 (lib/pfeilUebernahme.ts),
 * neue Leser und Ziele in lib/pfeilWeitere.ts, „Neues" in lib/pfeilNeuStand.ts. Die KI ist NACHGESTELLT wie in m579.
 *
 *   A  Kanban → Notiz (Statusbericht): Vorschau, Inhalt Feld für Feld, Beschriftung, kein Rückfluss ins Kanban,
 *      ein Strg+Z, keine Doppel, nicht überschreiben (angehängt mit Datum), nichts gefunden.
 *   B  Protokoll → Notiz (Statusbericht mit Beschlüssen) und die KI-Fassung („Mit KI genauer lesen").
 *   C  Tabelle → Diagramm: Balken/Linie, Torte, „ersetzen?" bei eigenem Inhalt, Strg+Z, nichts Neues, keine Zahlen.
 *   D  Datei (CSV) → Tabelle: leer füllen, sonst anhängen ohne gleiche Zeilen, „=" bleibt Text, PDF verweist auf KI.
 *   E  Notiz/Mail → Protokoll: neue Sitzung mit Datum, Teilnehmenden, Beschlüssen, Punkten; Zitat fällt weg; KI.
 *   F  Kanban → Zeiterfassung: Fokus-Runde auf genau ein Ticket, Abschnitt mit Rückverweis, Strg+Z.
 *   N  „Neues in der Quelle": erscheint nach eigener Änderung, nicht im zweiten Fenster (Abgleich), Übernehmen zeigt
 *      nur das Neue, danach weg.
 *   T  Leistung: 200 Karten, 50 Pfeile — nichts im Leerlauf, eine Prüfung je Tipp-Folge, nie im Zug, Renders beim Ziehen
 *      wie ohne wartende Prüfung (Zähler wie m525).
 *   K  Tabelle der Paare, Kontrast hell/dunkel, keine Seitenfehler.
 *
 * Aufruf: `node pruefungen/m580-pfeil-rest.mjs [A] [B] …`; `--bilder <ordner>` legt Bilder ab (Pixelverhältnis 2).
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
const PORT = 5580 + Number(process.env.PN_PORT_VERSATZ || 0);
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
const VOR_VIER = iso(plus(-4));

/* ───────────── Beispieldaten (erfunden) ───────────── */
const KI_OPENAI = { provider: 'openai', model: 'test-modell', apiKey: 'nur-zum-testen', baseUrl: '' };
const block = (id, i, t) => (typeof t === 'string' ? { id: `${id}b${i}`, type: 'paragraph', content: t } : { id: `${id}b${i}`, ...t });
const notiz = (id, zeilen, x = 0, y = 0) => ({ id, type: 'note', width: 340, position: { x, y }, data: { color: 'yellow', blocks: zeilen.map((t, i) => block(id, i, t)) } });
const kanban = (id, items = [], x = 0, y = 0) => ({ id, type: 'kanban', width: 520, height: 360, position: { x, y }, data: { title: 'Aufgaben Lager', items } });
const tabelle = (id, cells = {}, x = 0, y = 0, title = 'Umsatz') => ({ id, type: 'sheet', width: 420, height: 260, position: { x, y }, data: { title, cells, cols: 4, rows: 8 } });
const diagramm = (id, code = '', x = 700, y = 0) => ({ id, type: 'mermaid', width: 460, height: 340, position: { x, y }, data: { code } });
const protokoll = (id, entries = [], x = 700, y = 0) => ({ id, type: 'minutes', width: 480, height: 420, position: { x, y }, data: { title: 'Teamrunde Lager', entries } });
const zeit = (id, x = 700, y = 0) => ({ id, type: 'time', width: 420, height: 360, position: { x, y }, data: { title: 'Zeit', segs: [] } });
const datei = (id, name, text, mime = 'text/csv') => ({ id, type: 'file', width: 300, position: { x: 0, y: 0 }, data: { name, mime, size: text.length, dataUrl: `data:${mime};base64,${Buffer.from(text).toString('base64')}` } });
const pfeil = (s, t, label = '') => ({ id: `e-${s}-${t}`, source: s, target: t, type: 'labeled', data: { label, kind: 'arrow' } });

const TICKETS = [
  { id: 't1', text: 'Angebot für die Beleuchtung einholen', col: 0, who: 'Anna Berg', due: VOR_VIER },
  { id: 't2', text: 'Regal bestellen', col: 0, who: 'Ben Kurz' },
  { id: 't3', text: 'Flyer drucken', col: 1, who: 'Anna Berg' },
  { id: 't4', text: 'Schlüssel abholen', col: 2 },
];
const UMSATZ = { A1: 'Monat', B1: 'Umsatz', C1: 'Kosten', A2: 'Januar', B2: '1200', C2: '800', A3: 'Februar', B3: '1500', C3: '900', A4: 'März', B4: '900', C4: '=C3+100' };
const CSV = 'Artikel;Menge;Preis\nSchrauben;200;"4,50"\nDübel;100;3,20\nFormel;=SUMME(B2:B3);0\n';

/* ───────────── Rahmen ───────────── */
const fehler = [];
const konsole = [];
/** Renders zählen wie m525 (React-Devtools-Haken, je Karte) */
const ZAEHLER = () => {
  if (window.top !== window) return;
  const z = { an: false, gesamt: 0, je: {} };
  window.__m580 = z;
  const istKarte = (c) => typeof c.type !== 'string' && c.memoizedProps && typeof c.memoizedProps === 'object' && 'positionAbsoluteX' in c.memoizedProps && 'data' in c.memoizedProps;
  const besuchen = (f, karte) => {
    for (let c = f.child; c; c = c.sibling) {
      const neu = !c.alternate; let k = karte;
      if (!k && istKarte(c)) k = c.memoizedProps.id;
      if ((c.tag === 0 || c.tag === 11 || c.tag === 14 || c.tag === 15) && (neu || (c.flags & 1))) { z.gesamt += 1; if (k) z.je[k] = (z.je[k] ?? 0) + 1; }
      if (!neu && c.child === c.alternate.child) continue;
      besuchen(c, k);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true, renderers: new Map(), isDisabled: false,
    inject(r) { const id = this.renderers.size + 1; this.renderers.set(id, r); return id; },
    onCommitFiberRoot(_id, root) { if (!z.an) return; const cur = root.current; if (cur.alternate && cur.child === cur.alternate.child) return; besuchen(cur, null); },
    onCommitFiberUnmount() {}, onPostCommitFiberRoot() {}, checkDCE() {},
  };
};

async function auf({ nodes, edges = [], ai = null, skala = 1, zaehlen = false, ctx: ctxVor = null, dunkel = false } = {}) {
  const st = { boards: [{ id: 'b1', name: 'Lager', edges, drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'A', projects: [{ id: 'p1', name: 'P', boardIds: ['b1'] }] }], activeId: 'b1', view: 'board', cardFocus: false, navLinks: false, clickZoom: false, physicsEnabled: false, ...(ai ? { ai } : {}) };
  const ctx = ctxVor ?? await browser.newContext({ locale: 'de-DE', viewport: { width: 1500, height: 900 }, deviceScaleFactor: skala, colorScheme: dunkel ? 'dark' : 'light' });
  if (!ctxVor) {
    await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`) && !u.href.startsWith('data:'), (r) => r.fulfill({ status: 404, body: '' }));
    if (zaehlen) await ctx.addInitScript(ZAEHLER);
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
  P.on('console', (m) => konsole.push(m.text()));
  const ki = { anfragen: [], antwort: () => ({}) };
  await P.route('**/chat/completions', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' });
    const b = JSON.parse(route.request().postData() || '{}');
    const prompt = String(b.messages?.[0]?.content ?? '');
    ki.anfragen.push(prompt);
    const a = ki.antwort(prompt);
    const body = { choices: [{ message: { content: typeof a === 'string' ? a : JSON.stringify(a) }, finish_reason: 'stop' }] };
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) }).catch(() => {});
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
const annehmen = (P) => knopf(P, 'pfeil-vorschau-ja').click();
const kiStand = (P) => vorschau(P).getAttribute('data-ki').catch(() => null);
const warteKi = (P, s, ms = 20000) => warteBis(async () => (await kiStand(P)) === s, ms);
const haken = (P) => P.locator('.pfeil-vorschau li').evaluateAll((ls) => ls.map((l) => ({ text: l.querySelector('.pv-text')?.textContent ?? '', ki: l.getAttribute('data-ki'), an: l.querySelector('input')?.checked ?? false })));
const texte = (bs) => (bs ?? []).map((b) => (typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.map((c) => c.text ?? '').join('') : ''));
const bild = async (P, name, clip) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, name), ...(clip ? { clip } : {}) }); };

/** Pfeil ziehen vom rechten Anschlusspunkt (wie m577–m579) */
async function verbinde(P, von, nach, obenY = null) {
  const vl = P.locator(`.react-flow__node[data-id="${von}"]`);
  const vb = await vl.boundingBox();
  await P.mouse.move(vb.x + vb.width / 2, vb.y + 20); await P.waitForTimeout(350);
  const hb = await vl.locator('.react-flow__handle-right.pn-handle').first().boundingBox();
  const hx = hb.x + hb.width / 2; const hy = hb.y + hb.height / 2;
  await P.mouse.move(hx, hy, { steps: 4 }); await P.waitForTimeout(150); await P.mouse.down();
  await P.waitForTimeout(300);
  const z = await P.locator(`.react-flow__node[data-id="${nach}"]`).boundingBox();
  const tx = z.x + z.width / 2; const ty = z.y + (obenY ?? Math.min(z.height / 2, 60));
  for (let i = 1; i <= 12; i += 1) { await P.mouse.move(hx + (tx - hx) * i / 12, hy + (ty - hy) * i / 12); await P.waitForTimeout(20); }
  await P.mouse.up();
}
const taste = async (P, t) => { await P.mouse.click(60, 860); await P.evaluate(() => document.activeElement?.blur()); await P.keyboard.press(t); await P.waitForTimeout(700); };
async function menue(P, id) {
  await P.locator(`.react-flow__node[data-id="${id}"]`).click({ button: 'right', position: { x: 60, y: 14 } });
  await P.waitForTimeout(450);
}
const ausVerbundener = async (P, id) => { await menue(P, id); await P.locator('.sel-more-menu [data-taste="aus-verbundener"]').click(); };
/** In einer Notiz ans Ende des Blocks mit diesem Text gehen und eine neue Zeile tippen (wie m573) */
async function neueZeile(P, kid, anker, text) {
  const nd = P.locator(`.react-flow__node[data-id="${kid}"]`);
  await nd.locator('.note-editor').getByText(anker, { exact: false }).first().click();
  await P.waitForTimeout(500);
  await nd.locator('.note-editor [contenteditable="true"]').first().waitFor({ timeout: 8000 });
  await nd.locator('.note-editor').getByText(anker, { exact: false }).first().click();
  await P.keyboard.press('End'); await P.keyboard.press('Enter');
  await P.keyboard.type(text, { delay: 12 });
}
const leerKlick = async (P) => {
  const p = await P.evaluate(() => { for (let y = 860; y >= 150; y -= 26) for (let x = 1400; x >= 360; x -= 26) { if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; } return null; });
  if (p) await P.mouse.click(p[0], p[1]);
};

/* ───────────── A: Kanban → Notiz (Statusbericht) ───────────── */
if (will('A')) {
  console.log('A  Kanban → Notiz: Statusbericht');
  {
    const { ctx, P } = await auf({ nodes: [kanban('k1', TICKETS), notiz('n1', [], 700, 0)], skala: BILDER ? 2 : 1 });
    await verbinde(P, 'k1', 'n1');
    const vt = await warteVorschau(P);
    pruefe('A1 Vorschau „Statusbericht aus dem Kanban: 3 Abschnitte", je Abschnitt Anzahl und Personen', /Statusbericht aus dem Kanban: 3 Abschnitte/.test(vt) && /Überfällig: 1 Aufgabe/.test(vt) && /Offen: 2 Aufgaben/.test(vt) && /Erledigt: 1 Aufgabe/.test(vt) && /Anna Berg 1/.test(vt), vt);
    pruefe('A2 Hinweis: leere Notiz wird gefüllt', /Die Notiz ist leer – der Bericht füllt sie/.test(vt), vt);
    await bild(P, 'm580-statusbericht-vorschau.png');
    const itemsVor = (await k(P, 'k1')).items.length;
    await annehmen(P);
    await warteBis(async () => (await k(P, 'n1'))?.blocks?.length > 3);
    const t = texte((await k(P, 'n1')).blocks);
    pruefe('A3 Bericht Feld für Feld: Kopf, Stand mit Datum, Herkunft, Abschnitte, je Person eine Zeile', t[0] === 'Statusbericht' && /^Stand .*\d{4}$/.test(t[1]) && t[2] === 'Aus: Kanban „Aufgaben Lager“' && t.includes('Überfällig (1)')
      && t.includes('Anna Berg: Angebot für die Beleuchtung einholen (seit 4 Tagen überfällig)') && t.includes('Offen (2)')
      && t.includes('Anna Berg: Flyer drucken (Doing)') && t.includes('Ben Kurz: Regal bestellen') && t.includes('Erledigt (1)') && t.includes('Ohne Person: Schlüssel abholen'), t);
    pruefe('A3b nur Absätze und Überschriften (keine Aufzählung, die ein Kanban einsammeln würde)', (await k(P, 'n1')).blocks.every((b) => b.type === 'heading' || b.type === 'paragraph'));
    const e = await kanten(P);
    pruefe('A4 Pfeil beschriftet „1 Bericht"', e.length === 1 && e[0].data.label === '1 Bericht', e.map((x) => x.data?.label));
    await P.waitForTimeout(2500);
    pruefe('A5 kein Rückfluss: das Kanban hat danach so viele Tickets wie vorher', (await k(P, 'k1')).items.length === itemsVor, (await k(P, 'k1')).items.map((i) => i.text));
    const frist = await P.locator('.react-flow__node[data-id="n1"] .due-chip').count();
    pruefe('A3c das Datum des Berichts wird keine Frist (kein Chip an der Notiz)', frist === 0, frist);
    await bild(P, 'm580-statusbericht.png');
    await taste(P, 'Control+z');
    await warteBis(async () => texte((await k(P, 'n1')).blocks).join('').trim() === '', 6000);
    const nach = await k(P, 'n1');
    pruefe('A6 ein Strg+Z: Bericht und Beschriftung weg, Pfeil bleibt', texte(nach.blocks).join('').trim() === '' && (await kanten(P)).length === 1 && !(await kanten(P))[0].data.label, texte(nach.blocks));
    await taste(P, 'Control+Shift+z');
    const n0 = (await toasts(P)).length;
    await ausVerbundener(P, 'n1');
    await warteToast(P, /Nichts Neues/);
    pruefe('A7 noch einmal holen: „Nichts Neues aus dem Kanban: 3 Abschnitte schon in der Notiz." — keine Doppel', (await toasts(P)).slice(n0).some((x) => /Nichts Neues aus dem Kanban: 3 Abschnitte schon in der Notiz\./.test(x)) && texte((await k(P, 'n1')).blocks).filter((x) => /^Statusbericht/.test(x)).length === 1, await toasts(P));
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [kanban('k1', TICKETS), notiz('n1', ['Eigene Gedanken zum Lager'], 700, 0)] });
    await verbinde(P, 'k1', 'n1');
    const vt = await warteVorschau(P);
    pruefe('A8 Notiz mit Text: Hinweis „kommt unten dazu, mit Datum. Nichts wird ersetzt."', /Die Notiz hat schon Text – der Bericht kommt unten dazu, mit Datum\. Nichts wird ersetzt\./.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'n1'))?.blocks?.length > 3);
    const t = texte((await k(P, 'n1')).blocks);
    pruefe('A9 eigener Text bleibt oben, der Bericht hängt darunter', t[0] === 'Eigene Gedanken zum Lager' && t[1] === '' && t[2] === 'Statusbericht' && /^Stand /.test(t[3]), t.slice(0, 4));
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [kanban('k1', []), notiz('n1', [], 700, 0)] });
    await verbinde(P, 'k1', 'n1');
    await warteToast(P, /keine Tickets/);
    await warteBis(async () => (await kanten(P)).length === 1, 4000);
    pruefe('A10 leeres Kanban: „Im Kanban stehen noch keine Tickets – der Pfeil bleibt."', (await toasts(P)).some((x) => /Im Kanban stehen noch keine Tickets – der Pfeil bleibt\./.test(x)) && (await kanten(P)).length === 1 && (await vorschau(P).count()) === 0, { t: await toasts(P), e: await kanten(P), v: await vText(P) });
    await ctx.close();
  }
}

/* ───────────── B: Protokoll → Notiz, KI-Fassung ───────────── */
if (will('B')) {
  console.log('B  Protokoll → Notiz, Statusbericht mit KI');
  {
    const sitzung = { id: 's1', date: HEUTE, title: 'Teamrunde', attendees: 'Anna Berg, Ben Kurz', decisions: [{ id: 'd1', text: 'Budget für das neue Regal ist freigegeben' }],
      blocks: [{ id: 'x1', type: 'checkListItem', props: { checked: false }, content: 'Plakat entwerfen @Ben' }, { id: 'x2', type: 'checkListItem', props: { checked: true }, content: 'Raum buchen @Anna' }] };
    const { ctx, P } = await auf({ nodes: [protokoll('p1', [sitzung], 0, 0), notiz('n1', [], 700, 0)] });
    await verbinde(P, 'p1', 'n1');
    const vt = await warteVorschau(P);
    pruefe('B1 Vorschau aus dem Protokoll: Offen, Erledigt, Beschlüsse der neuesten Sitzung', /Statusbericht aus dem Protokoll: 3 Abschnitte/.test(vt) && /Beschlüsse: 1 Beschluss/.test(vt) && /Sitzung vom/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'n1'))?.blocks?.length > 3);
    const t = texte((await k(P, 'n1')).blocks);
    pruefe('B2 Beschluss und Punkte stehen im Bericht', t.includes('– Budget für das neue Regal ist freigegeben') && t.some((x) => /Ben.*Plakat entwerfen/.test(x)) && t.some((x) => /Anna.*Raum buchen/.test(x)), t);
    pruefe('B3 Pfeil beschriftet „1 Bericht"', (await kanten(P))[0]?.data?.label === '1 Bericht');
    await ctx.close();
  }
  {
    const { ctx, P, ki } = await auf({ nodes: [kanban('k1', TICKETS), notiz('n9', ['Lagerbestand-Geheimzahl 4711'], 0, 420), notiz('n1', [], 700, 0)], ai: KI_OPENAI });
    ki.antwort = () => ({ bericht: 'Anna Berg ist mit dem Angebot für die Beleuchtung vier Tage überfällig, Ben Kurz bestellt das Regal, der Schlüssel ist abgeholt.' });
    await verbinde(P, 'k1', 'n1');
    await warteVorschau(P);
    pruefe('B4 mit KI: „Mit KI genauer lesen" in der Vorschau, noch keine Anfrage', (await knopf(P, 'pfeil-ki').count()) === 1 && ki.anfragen.length === 0);
    await knopf(P, 'pfeil-ki').click();
    await warteKi(P, 'frage');
    const frage = await vText(P);
    pruefe('B5 Rückfrage nennt Dienst und Quelle', /OpenAI/.test(frage) && /Kanban/.test(frage), frage);
    await knopf(P, 'pfeil-ki-senden').click();
    await warteKi(P, 'fertig');
    const h = await haken(P);
    const anfrage = ki.anfragen[0] ?? '';
    pruefe('B6 Anfrage enthält die Tickets, nicht die andere Notiz', ki.anfragen.length === 1 && /Regal bestellen/.test(anfrage) && !/Geheimzahl/.test(anfrage), anfrage.slice(0, 400));
    pruefe('B7 KI-Fassung als eigener Eintrag „Zusammenfassung", gekennzeichnet, vorgewählt (im Text belegt)', h.some((x) => x.ki !== null && /Zusammenfassung/.test(x.text) && x.an), h);
    await bild(P, 'm580-statusbericht-ki.png');
    await annehmen(P);
    await warteBis(async () => texte((await k(P, 'n1'))?.blocks).includes('Zusammenfassung (KI)'));
    const t = texte((await k(P, 'n1')).blocks);
    pruefe('B8 Fließtext unter „Zusammenfassung (KI)" in der Notiz', t.includes('Zusammenfassung (KI)') && t.some((x) => /vier Tage überfällig/.test(x)), t);
    await ctx.close();
  }
}

/* ───────────── C: Tabelle → Diagramm ───────────── */
if (will('C')) {
  console.log('C  Tabelle → Diagramm');
  {
    const { ctx, P } = await auf({ nodes: [tabelle('t1', UMSATZ), diagramm('d1')], skala: BILDER ? 2 : 1 });
    await verbinde(P, 't1', 'd1');
    const vt = await warteVorschau(P);
    pruefe('C1 Vorschau: „Diagramm aus 2 Zahlenspalten", Art und Spalten genannt', /Diagramm aus 2 Zahlenspalten/.test(vt) && /Balkendiagramm/.test(vt) && /Umsatz/.test(vt) && /Kosten/.test(vt) && /Januar, Februar, März/.test(vt), vt);
    const kn = await knopf(P, 'pfeil-vorschau-ja').innerText();
    pruefe('C2 leeres Diagramm: Knopf „2 übernehmen" (kein „ersetzen")', /2 übernehmen/.test(kn) && !/ersetzen/i.test(kn), kn);
    await bild(P, 'm580-tabelle-diagramm-vorschau.png');
    await annehmen(P);
    await warteBis(async () => /xychart/.test((await k(P, 'd1'))?.code ?? ''));
    const code = (await k(P, 'd1')).code;
    pruefe('C3 Code: xychart-beta, Beschriftung, Balken Umsatz, Linie Kosten mit gerechneter Formel (1000)', /^xychart-beta/.test(code) && /x-axis \["Januar", "Februar", "März"\]/.test(code) && /bar \[1200, 1500, 900\]/.test(code) && /line \[800, 900, 1000\]/.test(code) && /%% pfeil:t1/.test(code), code);
    pruefe('C4 Pfeil beschriftet „1 Diagramm"', (await kanten(P))[0]?.data?.label === '1 Diagramm');
    await P.waitForTimeout(1500);
    await bild(P, 'm580-tabelle-diagramm.png');
    const svg = await P.locator('.react-flow__node[data-id="d1"] svg').count();
    pruefe('C5 das Diagramm wird gezeichnet', svg >= 1, svg);
    const n0 = (await toasts(P)).length;
    await ausVerbundener(P, 'd1');
    await warteToast(P, /Nichts Neues/);
    pruefe('C6 noch einmal: „Nichts Neues aus der Tabelle"', (await toasts(P)).slice(n0).some((x) => /Nichts Neues aus der Tabelle/.test(x)), await toasts(P));
    await taste(P, 'Control+z');
    await warteBis(async () => ((await k(P, 'd1')).code ?? '') === '', 6000);
    pruefe('C7 ein Strg+Z: Diagramm wieder leer, Pfeil bleibt', ((await k(P, 'd1')).code ?? '') === '' && (await kanten(P)).length === 1);
    await ctx.close();
  }
  {
    const eigen = 'graph TD\n  A[Lager] --> B[Versand]';
    const { ctx, P } = await auf({ nodes: [tabelle('t1', UMSATZ), diagramm('d1', eigen)] });
    await verbinde(P, 't1', 'd1');
    const vt = await warteVorschau(P);
    const kn = await knopf(P, 'pfeil-vorschau-ja').innerText();
    pruefe('C8 eigenes Diagramm: Hinweis „hat schon eigenen Inhalt", Knopf „Mit 2 ersetzen"', /hat schon eigenen Inhalt/.test(vt) && /Mit 2 ersetzen/.test(kn), { vt, kn });
    await annehmen(P);
    await warteBis(async () => /xychart/.test((await k(P, 'd1'))?.code ?? ''));
    await taste(P, 'Control+z');
    await warteBis(async () => (await k(P, 'd1')).code === eigen, 6000);
    pruefe('C9 Strg+Z holt das eigene Diagramm zurück', (await k(P, 'd1')).code === eigen, (await k(P, 'd1')).code);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [tabelle('t1', { A1: 'Sorte', B1: 'Stück', A2: 'Äpfel', B2: '30', A3: 'Birnen', B3: '12', A4: 'Pflaumen', B4: '8' }, 0, 0, 'Ernte'), diagramm('d1')] });
    await verbinde(P, 't1', 'd1');
    const vt = await warteVorschau(P);
    await annehmen(P);
    await warteBis(async () => /pie/.test((await k(P, 'd1'))?.code ?? ''));
    const code = (await k(P, 'd1')).code;
    pruefe('C10 eine Spalte, wenige positive Werte: Tortendiagramm mit Titel und Anteilen', /Tortendiagramm/.test(vt) && /^pie title Ernte/.test(code) && /"Äpfel" : 30/.test(code) && /"Pflaumen" : 8/.test(code), { vt, code });
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [tabelle('t1', { A1: 'Name', B1: 'Ort', A2: 'Anna', B2: 'Lager' }), diagramm('d1')] });
    await verbinde(P, 't1', 'd1');
    await warteToast(P, /keine Zahlenspalte/);
    await P.waitForTimeout(800);
    pruefe('C11 keine Zahlen: ruhiger Hinweis, Diagramm unverändert', (await toasts(P)).some((x) => /In der Tabelle steht keine Zahlenspalte/.test(x)) && ((await k(P, 'd1')).code ?? '') === '');
    await ctx.close();
  }
}

/* ───────────── D: Datei → Tabelle ───────────── */
if (will('D')) {
  console.log('D  Datei (CSV) → Tabelle');
  {
    const { ctx, P } = await auf({ nodes: [datei('f1', 'bestellung.csv', CSV), tabelle('t1', {}, 700, 0, 'Bestellung')] });
    await verbinde(P, 'f1', 't1', 12);
    const vt = await warteVorschau(P);
    pruefe('D1 Vorschau: 4 Zeilen, erste als Kopf, leere Tabelle wird gefüllt', /4 Zeilen gefunden/.test(vt) && /erste Zeile \(Kopf\)/.test(vt) && /Die Tabelle ist leer – die Zeilen füllen sie/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => Object.keys((await k(P, 't1'))?.cells ?? {}).length > 6);
    const c = (await k(P, 't1')).cells;
    pruefe('D2 Zellen Feld für Feld (Anführungszeichen, Komma), „=" bleibt Text', c.A1 === 'Artikel' && c.C1 === 'Preis' && c.A2 === 'Schrauben' && c.C2 === '4,50' && c.B3 === '100' && c.B4 === '＝SUMME(B2:B3)', c);
    pruefe('D3 Pfeil beschriftet „4 Zeilen"', (await kanten(P))[0]?.data?.label === '4 Zeilen', (await kanten(P))[0]?.data);
    const n0 = (await toasts(P)).length;
    await ausVerbundener(P, 't1');
    await warteToast(P, /Nichts Neues/);
    pruefe('D4 noch einmal: nichts Neues, keine Doppel', (await toasts(P)).slice(n0).some((x) => /Nichts Neues aus der Datei: 4 Zeilen schon in der Tabelle/.test(x)) && Object.keys((await k(P, 't1')).cells).length === Object.keys(c).length, await toasts(P));
    await taste(P, 'Control+z');
    await warteBis(async () => Object.keys((await k(P, 't1')).cells ?? {}).length === 0, 6000);
    pruefe('D5 ein Strg+Z: Tabelle wieder leer', Object.keys((await k(P, 't1')).cells ?? {}).length === 0);
    await ctx.close();
  }
  {
    const alt = { A1: 'Artikel', B1: 'Menge', C1: 'Preis', A2: 'Schrauben', B2: '200', C2: '4,50', A3: 'Notiz', B3: 'eigene Zeile' };
    const { ctx, P } = await auf({ nodes: [datei('f1', 'bestellung.csv', CSV), tabelle('t1', alt, 700, 0, 'Bestellung')] });
    await verbinde(P, 'f1', 't1', 12);
    const vt = await warteVorschau(P);
    pruefe('D6 Tabelle mit Zeilen: nur die 2 neuen, Hinweis „kommen darunter"', /2 Zeilen gefunden/.test(vt) && /kommen darunter, gleiche Zeilen fallen weg/.test(vt) && /Schon in der Tabelle: 2 Zeilen/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 't1'))?.cells?.A4 === 'Dübel');
    const c = (await k(P, 't1')).cells;
    pruefe('D7 angehängt unter der letzten Zeile, Vorhandenes unverändert', c.A3 === 'Notiz' && c.B3 === 'eigene Zeile' && c.A4 === 'Dübel' && c.A5 === 'Formel' && !c.A6, c);
    await ctx.close();
  }
  {
    const pdf = { id: 'f1', type: 'file', width: 300, position: { x: 0, y: 0 }, data: { name: 'preisliste.pdf', mime: 'application/pdf', size: 10 } };
    const { ctx, P } = await auf({ nodes: [pdf, tabelle('t1', {}, 700, 0)] });
    await verbinde(P, 'f1', 't1', 12);
    await warteToast(P, /PDF/);
    await P.waitForTimeout(800);
    pruefe('D8 PDF ohne KI: Hinweis nennt „Mit KI genauer lesen", nichts geändert', (await toasts(P)).some((x) => /PDF/.test(x) && /KI/.test(x)) && Object.keys((await k(P, 't1')).cells ?? {}).length === 0, await toasts(P));
    await ctx.close();
  }
}

/* ───────────── E: Notiz/Mail → Protokoll ───────────── */
if (will('E')) {
  console.log('E  Notiz/Mail → Protokoll');
  const RUNDE = ['Teamrunde Lager', 'Teilnehmer: Anna Berg, Ben Kurz', 'Beschluss: Das neue Regal wird gekauft', `TODO: Angebot einholen @Anna bis ${tagDe(IN_ZEHN)}`, 'Sonst war es ruhig.'];
  {
    const { ctx, P } = await auf({ nodes: [notiz('n1', RUNDE), protokoll('p1')], skala: BILDER ? 2 : 1 });
    await verbinde(P, 'n1', 'p1');
    const vt = await warteVorschau(P);
    pruefe('E1 Vorschau: Teilnehmende, Beschluss, offener Punkt, „Neue Sitzung am …"', /Teilnehmende: Anna Berg, Ben Kurz/.test(vt) && /Beschluss: Das neue Regal wird gekauft/.test(vt) && /Offener Punkt: Angebot einholen/.test(vt) && new RegExp(`Neue Sitzung am \\D*${tagDe(HEUTE).slice(0, 5).replace('.', '\\.')}`).test(vt) && !/ruhig/.test(vt), vt);
    await bild(P, 'm580-protokoll-vorschau.png');
    await annehmen(P);
    await warteBis(async () => (await k(P, 'p1'))?.entries?.length === 1);
    const d = await k(P, 'p1');
    const e = d.entries[0];
    const punkte = texte(e.blocks);
    pruefe('E2 Sitzung Feld für Feld: Datum, Titel, Teilnehmende, Beschluss, Punkt mit Person und Frist, Herkunft', e.date === HEUTE && e.title === 'Teamrunde Lager' && e.attendees === 'Anna Berg, Ben Kurz'
      && e.decisions.length === 1 && e.decisions[0].text === 'Das neue Regal wird gekauft' && punkte.includes(`Angebot einholen @Anna bis ${tagDe(IN_ZEHN)}`) && e.herkunft === 'n1|s' && d.current === e.id, e);
    pruefe('E3 Pfeil beschriftet „1 Sitzung"', (await kanten(P))[0]?.data?.label === '1 Sitzung');
    const n0 = (await toasts(P)).length;
    await ausVerbundener(P, 'p1');
    await warteToast(P, /Nichts Neues/);
    pruefe('E4 noch einmal: nichts Neues, keine zweite Sitzung', (await toasts(P)).slice(n0).some((x) => /Nichts Neues aus der Notiz/.test(x)) && (await k(P, 'p1')).entries.length === 1, await toasts(P));
    await taste(P, 'Control+z');
    await warteBis(async () => ((await k(P, 'p1')).entries ?? []).length === 0, 6000);
    pruefe('E5 ein Strg+Z: Sitzung weg', ((await k(P, 'p1')).entries ?? []).length === 0);
    await ctx.close();
  }
  {
    const alt = { id: 'alt', date: iso(plus(-14)), title: 'Frühere Runde', blocks: [{ id: 'q', type: 'paragraph', content: 'Eigenes Protokoll' }], decisions: [] };
    const mail = { id: 'm1', type: 'email', width: 360, position: { x: 0, y: 0 }, data: {
      subject: 'AW: Teamrunde Versand', fromName: 'Ben Kurz', fromAddress: 'ben@beispiel.test', date: new Date(`${iso(plus(-2))}T09:30:00`).toISOString(), attachments: [],
      text: 'Hallo zusammen,\nTeilnehmer: Clara Weiß, Ben Kurz\nBeschluss: Versand ab Montag über die Rampe\nTODO: Paletten zählen @Clara\n\n> Teilnehmer: Altes Team\n> Beschluss: alter Beschluss',
    } };
    const { ctx, P } = await auf({ nodes: [mail, protokoll('p1', [alt])] });
    await verbinde(P, 'm1', 'p1');
    const vt = await warteVorschau(P);
    pruefe('E6 Mail: Datum der Mail, Betreff ohne „AW:", Zitat fällt weg', new RegExp(`Neue Sitzung am \\D*${tagDe(iso(plus(-2))).slice(0, 5).replace('.', '\\.')}`).test(vt) && /„Teamrunde Versand“/.test(vt) && !/Altes Team|alter Beschluss/.test(vt), vt);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'p1'))?.entries?.length === 2);
    const d = await k(P, 'p1');
    const neu = d.entries.find((x) => x.herkunft === 'm1|s');
    pruefe('E7 neue Sitzung neben der alten, alte unverändert', !!neu && neu.date === iso(plus(-2)) && neu.attendees === 'Clara Weiß, Ben Kurz' && d.entries.find((x) => x.id === 'alt')?.title === 'Frühere Runde' && texte(d.entries.find((x) => x.id === 'alt').blocks)[0] === 'Eigenes Protokoll', d.entries);
    await ctx.close();
  }
  {
    const FLIESS = ['Heute haben Anna Berg und Ben Kurz über den Versand gesprochen. Wir haben uns geeinigt, die Rampe ab Montag zu nutzen. Anna kümmert sich um die Paletten.'];
    {
      const { ctx, P } = await auf({ nodes: [notiz('n1', FLIESS), protokoll('p1')] });
      await verbinde(P, 'n1', 'p1');
      await warteToast(P, /Keine Marken/);
    await P.waitForTimeout(800);
      pruefe('E8 Fließtext ohne KI: „Keine Marken für ein Protokoll gefunden"', (await toasts(P)).some((x) => /Keine Marken für ein Protokoll gefunden/.test(x)) && ((await k(P, 'p1')).entries ?? []).length === 0);
      await ctx.close();
    }
    const { ctx, P, ki } = await auf({ nodes: [notiz('n1', FLIESS), protokoll('p1')], ai: KI_OPENAI });
    ki.antwort = () => ({ sitzung: { datum: HEUTE, titel: 'Versand', teilnehmende: ['Anna Berg', 'Ben Kurz'], beschluesse: ['Die Rampe ab Montag nutzen'], punkte: [{ text: 'Paletten kümmern', person: 'Anna Berg' }, { text: 'Kaffeemaschine entkalken' }] } });
    await verbinde(P, 'n1', 'p1');
    await warteVorschau(P);
    pruefe('E9 mit KI: Box mit „Mit KI genauer lesen", keine Anfrage', (await knopf(P, 'pfeil-ki').count()) === 1 && ki.anfragen.length === 0);
    await knopf(P, 'pfeil-ki').click(); await warteKi(P, 'frage');
    await knopf(P, 'pfeil-ki-senden').click(); await warteKi(P, 'fertig');
    const h = await haken(P);
    pruefe('E10 KI-Funde gekennzeichnet; was nicht im Text steht, nicht vorgewählt', h.some((x) => /Rampe/.test(x.text) && x.ki !== null && x.an) && h.some((x) => /Kaffeemaschine/.test(x.text) && !x.an), h);
    await annehmen(P);
    await warteBis(async () => (await k(P, 'p1'))?.entries?.length === 1);
    const e = (await k(P, 'p1')).entries[0];
    pruefe('E11 Sitzung aus der KI: Beschluss und Punkt übernommen, Unbelegtes nicht', e.decisions.some((x) => /Rampe/.test(x.text)) && texte(e.blocks).some((x) => /Paletten/.test(x)) && !texte(e.blocks).some((x) => /Kaffee/.test(x)), e);
    await ctx.close();
  }
}

/* ───────────── F: Kanban → Zeiterfassung ───────────── */
if (will('F')) {
  console.log('F  Kanban → Zeiterfassung (Fokus-Runde)');
  const { ctx, P } = await auf({ nodes: [kanban('k1', TICKETS), zeit('z1')], skala: BILDER ? 2 : 1 });
  await verbinde(P, 'k1', 'z1');
  const vt = await warteVorschau(P);
  const h = await haken(P);
  const kn = await knopf(P, 'pfeil-vorschau-ja').innerText().catch(() => '');
  pruefe('F1 Vorschau: „Fokus-Runde auf ein Ticket", nur offene Tickets, „In Arbeit" zuerst, nichts vorgewählt', /Fokus-Runde auf ein Ticket/.test(vt) && h.length === 3 && /Flyer drucken/.test(h[0].text) && !h.some((x) => /Schlüssel/.test(x.text)) && h.every((x) => !x.an), { vt, h });
  pruefe('F2 Knopf „Fokus-Runde starten (25 min)", kein „Alle"', /Fokus-Runde starten \(25 min\)/.test(kn) && (await P.locator('.pfeil-vorschau [data-taste="pfeil-vorschau-alle"]').count()) === 0, kn);
  const kaest = P.locator('.pfeil-vorschau li input');
  await kaest.nth(0).check(); await kaest.nth(1).check();
  const nachWahl = await haken(P);
  pruefe('F3 genau ein Ticket wählbar (das zweite löst das erste ab)', nachWahl.filter((x) => x.an).length === 1 && nachWahl[1].an, nachWahl);
  await bild(P, 'm580-fokus-vorschau.png');
  await annehmen(P);
  await warteBis(async () => ((await k(P, 'z1'))?.segs ?? []).length > 0);
  const d = await k(P, 'z1');
  const lauf = (d.segs ?? []).find((s) => s.end === undefined && s.kind === 'arbeit');
  pruefe('F4 Fokus-Runde läuft: Abschnitt mit Ticket-Text und Rückverweis aufs Ticket', !!d.fokus && !!lauf && /Angebot für die Beleuchtung/.test(lauf.note ?? '') && lauf.ticket?.nodeId === 'k1' && lauf.ticket?.itemId === 't1' && lauf.ticket?.boardId === 'b1', d);
  pruefe('F5 Pfeil beschriftet „1 Fokus-Runde"', (await kanten(P))[0]?.data?.label === '1 Fokus-Runde', (await kanten(P))[0]?.data);
  pruefe('F6 Meldung „Fokus-Runde läuft: 25 Minuten …"', await warteToast(P, /Fokus-Runde läuft: 25 Minuten an „Angebot für die Beleuchtung einholen“/));
  const verweis = P.locator('.react-flow__node[data-id="z1"] [data-taste="zeit-ticket"]');
  pruefe('F7 in der Zeiterfassung ein Knopf zum Ticket', (await verweis.count()) >= 1, await verweis.count());
  await taste(P, 'Control+z');
  await warteBis(async () => { const d = await k(P, 'z1'); return !d.fokus && (d.segs ?? []).length === 0; }, 6000);   // unter Last schreibt der Speicher später
  const nach = await k(P, 'z1');
  pruefe('F8 ein Strg+Z: keine Runde, kein Abschnitt', !nach.fokus && (nach.segs ?? []).length === 0, nach);
  await ctx.close();
}

/* ───────────── N: „Neues in der Quelle" ───────────── */
if (will('N')) {
  console.log('N  Neues in der Quelle');
  const schon = { id: 'u1', text: 'Regal bestellen', col: 0, herkunft: 'n1|a|regal bestellen', link: { boardId: 'b1', nodeId: 'n1' } };
  const nodes = [notiz('n1', ['Lager', 'TODO: Regal bestellen']), kanban('k1', [schon], 700, 0)];
  const edges = [pfeil('n1', 'k1', '1 Aufgabe')];
  const A = await auf({ nodes, edges, skala: BILDER ? 2 : 1 });
  const P = A.P;
  const B = await auf({ nodes, edges, ctx: A.ctx });   // zweites Fenster derselben Sitzung: liest den Stand nur mit (Abgleich)
  await P.bringToFront();
  await P.waitForTimeout(800);
  pruefe('N1 beim Laden kein Hinweis (nichts nachgesehen)', (await P.locator('.pfeil-neu').count()) === 0 && (await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) === 0);
  await neueZeile(P, 'n1', 'Regal bestellen', 'TODO: Leiter ausleihen @Ben');
  await leerKlick(P);
  await P.waitForSelector('.react-flow__node[data-id="k1"] .pfeil-neu', { timeout: 8000 }).catch(() => {});
  const punkt = P.locator('.react-flow__node[data-id="k1"] [data-taste="pfeil-neu"]');
  const titel = await punkt.getAttribute('title').catch(() => '');
  pruefe('N2 nach eigener Änderung: Punkt am Kanban „Neu in der Notiz: 1 Aufgabe – übernehmen"', (await punkt.count()) === 1 && /Neu in der Notiz: 1 Aufgabe/.test(titel ?? ''), titel);
  const m = await P.evaluate(() => ({ ...(window.__pnNeues ?? {}) }));
  pruefe('N3 eine Prüfung für die ganze Tipp-Folge (gebündelt)', m.pruefungen === 1, m);
  await P.locator('.react-flow__node[data-id="k1"]').hover({ position: { x: 200, y: 120 } });
  await P.waitForTimeout(400);
  await bild(P, 'm580-neues-in-der-quelle.png');
  // Das zweite Fenster hat die Änderung über den Abgleich bekommen — dort kein Hinweis
  await warteBis(async () => (await B.P.evaluate(() => document.querySelector('.react-flow__node[data-id="n1"]')?.textContent ?? '')).includes('Leiter ausleihen'), 8000);
  await B.P.waitForTimeout(2500);
  pruefe('N4 zweites Fenster (Änderung kam über den Abgleich): kein Punkt, keine Prüfung', (await B.P.evaluate(() => document.querySelector('.react-flow__node[data-id="n1"]')?.textContent ?? '')).includes('Leiter ausleihen')
    && (await B.P.locator('.pfeil-neu').count()) === 0 && (await B.P.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) === 0);
  await B.P.close();
  await punkt.click();
  const vt = await warteVorschau(P);
  pruefe('N5 „Übernehmen": Vorschau nur mit dem Neuen', /1 Aufgabe gefunden/.test(vt) && /Leiter ausleihen/.test(vt) && /Schon im Kanban: 1 Aufgabe/.test(vt), vt);
  await annehmen(P);
  await warteBis(async () => (await k(P, 'k1'))?.items?.length === 2);
  await P.waitForTimeout(500);
  pruefe('N6 nach der Übernahme: Ticket da, Punkt weg', (await k(P, 'k1')).items.some((i) => /Leiter ausleihen/.test(i.text) && i.who === 'Ben') && (await P.locator('.pfeil-neu').count()) === 0);
  await neueZeile(P, 'n1', 'Leiter ausleihen', 'Nur ein Gedanke ohne Aufgabe');
  await leerKlick(P);
  await P.waitForTimeout(3200);
  pruefe('N7 Änderung ohne neue Aufgabe: kein Punkt', (await P.locator('.pfeil-neu').count()) === 0);
  await A.ctx.close();
  {
    // Pfeil ohne Zahl-Beschriftung und nie benutzt: keine Prüfung (man hat ihn nicht für die Übernahme gezogen)
    const { ctx, P: Q } = await auf({ nodes: [notiz('n1', ['Lager', 'TODO: Regal bestellen']), kanban('k1', [], 700, 0)], edges: [pfeil('n1', 'k1', 'gehört zu')] });
    await neueZeile(Q, 'n1', 'Regal bestellen', 'TODO: Leiter ausleihen');
    await leerKlick(Q);
    await Q.waitForTimeout(3200);
    pruefe('N8 Pfeil mit eigener Beschriftung: kein Punkt, keine Prüfung', (await Q.locator('.pfeil-neu').count()) === 0 && (await Q.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) === 0);
    await ctx.close();
  }
}

/* ───────────── T: Leistung mit 200 Karten und 50 Pfeilen ───────────── */
if (will('T')) {
  console.log('T  Leistung: 200 Karten, 50 Pfeile');
  const nodes = []; const edges = [];
  for (let i = 0; i < 50; i += 1) {
    const x = (i % 10) * 760; const y = Math.floor(i / 10) * 520;
    nodes.push(notiz(`q${i}`, [`Quelle ${i}`, `TODO: Aufgabe ${i}`], x, y));
    nodes.push({ ...kanban(`z${i}`, [{ id: `i${i}`, text: `Aufgabe ${i}`, col: 0, herkunft: `q${i}|a|aufgabe ${i}` }], x + 360, y), width: 360, height: 240 });
    nodes.push(notiz(`r${i}`, [`Randnotiz ${i}`], x, y + 260));
    nodes.push(notiz(`s${i}`, [`Stichwort ${i}`], x + 360, y + 260));
    edges.push(pfeil(`q${i}`, `z${i}`, '1 Aufgabe'));
  }
  const { ctx, P } = await auf({ nodes: [...nodes.filter((n) => n.id !== 'q0'), nodes.find((n) => n.id === 'q0')], edges, zaehlen: true });
  pruefe('T0 200 Karten, 50 Pfeile', (await stand(P)).nodes.length === 200 && (await stand(P)).edges.length === 50);
  await P.waitForTimeout(3000);
  pruefe('T1 Leerlauf: keine Prüfung', (await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) === 0);
  const rahmen = async (id) => P.evaluate((id) => { const e = document.querySelector(`.react-flow__node[data-id="${id}"]`); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, id);
  const SCHRITTE = 30;
  const ZUG = 'z0';   // ein Kanban ziehen (wie m525: keine andere Karte darf dabei neu zeichnen)
  async function ziehen(id) {
    const r = await rahmen(id);
    const gx = Math.max(10, r.x) + Math.min(8, r.w / 3); const gy = r.y + Math.min(5, r.h / 4);
    await P.mouse.move(gx, gy); await P.mouse.down();
    await P.mouse.move(gx + 2, gy + 2); await P.mouse.move(gx + 4, gy + 3); await P.waitForTimeout(150);
    await P.evaluate(() => { const z = window.__m580; z.gesamt = 0; z.je = {}; z.an = true; });
    const p0 = await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0);
    for (let i = 1; i <= SCHRITTE; i += 1) { await P.mouse.move(gx + 4 + i * 3, gy + 3 + i * 2); await P.waitForTimeout(80); }
    const r1 = await P.evaluate(() => { const z = window.__m580; z.an = false; return { gesamt: z.gesamt, je: { ...z.je }}; });
    const p1 = await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0);
    await P.mouse.up(); await P.waitForTimeout(300);
    return { ...r1, imZug: p1 - p0 };
  }
  // In den Ausschnitt um q0 hineinzoomen (Strg + Rad), damit man in der Notiz tippen kann
  for (let i = 0; i < 14; i += 1) {
    const r = await rahmen('q0');
    if (r && r.w >= 300) break;
    await P.mouse.move(r.x + r.w / 2, r.y + r.h / 2);
    await P.keyboard.down('Control'); await P.mouse.wheel(0, -400); await P.keyboard.up('Control');
    await P.waitForTimeout(250);
  }
  await P.waitForTimeout(800);
  const ohne = await ziehen(ZUG);
  // Eigene Änderung an einer Quelle, dann sofort ziehen: die Prüfung wartet bis nach dem Zug
  await neueZeile(P, 'q0', 'Aufgabe 0', 'TODO: Kisten stapeln');
  await P.keyboard.press('Escape');
  await P.waitForTimeout(400);
  const vorZug = await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0);
  const mit = await ziehen(ZUG);
  const andere = (x) => Object.entries(x.je).filter(([id]) => id !== ZUG);
  pruefe('T2 im Zug keine Prüfung (wartet), andere Karten zeichnen nicht neu', mit.imZug === 0 && vorZug === 0 && andere(mit).length === 0, { mit: andere(mit), imZug: mit.imZug, vorZug });
  pruefe(`T3 Renders je Mausbewegung wie ohne wartende Prüfung (${(ohne.gesamt / SCHRITTE).toFixed(1)} → ${(mit.gesamt / SCHRITTE).toFixed(1)})`, mit.gesamt <= ohne.gesamt + 6 && andere(ohne).length === 0, { ohne: ohne.gesamt, mit: mit.gesamt });
  await warteBis(async () => (await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) >= 1, 8000);
  const m = await P.evaluate(() => ({ ...(window.__pnNeues ?? {}) }));
  const punkte = await P.locator('.pfeil-neu').count();
  pruefe(`T4 nach dem Zug genau eine Prüfung (${m.ms?.toFixed(1)} ms, nur das eine Paar), ein Punkt`, m.pruefungen === 1 && punkte === 1 && m.ms < 1500, { m, punkte });
  console.log(`     Messung: Renders je Mausbewegung ohne ${(ohne.gesamt / SCHRITTE).toFixed(1)}, mit wartender Prüfung ${(mit.gesamt / SCHRITTE).toFixed(1)}; Prüfung ${m.ms?.toFixed(1)} ms (inkl. Nachladen)`);
  // Zweite Änderung: Prüfung ohne Nachladen
  await neueZeile(P, 'q1', 'Aufgabe 1', 'TODO: Paletten zählen');
  await P.keyboard.press('Escape');
  await warteBis(async () => (await P.evaluate(() => window.__pnNeues?.pruefungen ?? 0)) >= 2, 8000);
  const m2 = await P.evaluate(() => ({ ...(window.__pnNeues ?? {}) }));
  console.log(`     zweite Prüfung: ${(m2.ms - m.ms).toFixed(1)} ms`);
  pruefe('T5 zweite Prüfung (Module geladen) kurz', m2.pruefungen === 2 && (m2.ms - m.ms) < 300, m2);
  await ctx.close();
}

/* ───────────── K: Tabelle, Kontrast, Fehler ───────────── */
if (will('K')) {
  console.log('K  Tabelle, Kontrast, Seitenfehler');
  const arten = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahmeArten.ts'), 'utf8');
  const tab = readFileSync(path.join(__repo, 'src/lib/pfeilUebernahme.ts'), 'utf8');
  const paare = [...arten.matchAll(/\['(\w+)', '(\w+)'\]/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  const eintraege = [...tab.matchAll(/\{ quelle: '(\w+)', ziel: '(\w+)'/g)].map((m) => `${m[1]}>${m[2]}`).sort();
  const neu = ['kanban>note', 'minutes>note', 'sheet>mermaid', 'file>sheet', 'note>minutes', 'email>minutes', 'kanban>time'];
  pruefe('K1 Paare im Start-Paket = Einträge der Tabelle, die sieben neuen dabei (24)', JSON.stringify(paare) === JSON.stringify(eintraege) && paare.length === 24 && neu.every((p) => paare.includes(p)), { paare, eintraege });
  for (const dunkel of [false, true]) {
    const { ctx, P } = await auf({ nodes: [notiz('n1', ['Lager', 'TODO: Regal bestellen']), kanban('k1', [], 700, 0)], edges: [pfeil('n1', 'k1', '1 Aufgabe')], dunkel });
    if (dunkel) await P.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await neueZeile(P, 'n1', 'Regal bestellen', 'TODO: Leiter ausleihen');
    await leerKlick(P);
    await P.waitForSelector('.pfeil-neu', { timeout: 8000 }).catch(() => {});
    await P.locator('.react-flow__node[data-id="k1"]').hover({ position: { x: 200, y: 120 } });
    await P.waitForTimeout(500);
    const kn = await kontrastScan(P, '.pfeil-neu', { grenze: 4.5 }).catch((e) => [String(e)]);
    pruefe(`K2 Hinweis „Neues" lesbar (Kontrast ≥ 4,5:1, ${dunkel ? 'dunkel' : 'hell'})`, kn.length === 0, kn);
    await ctx.close();
  }
  {
    const { ctx, P } = await auf({ nodes: [tabelle('t1', UMSATZ), diagramm('d1')] });
    await verbinde(P, 't1', 'd1');
    await warteVorschau(P);
    const kn = await kontrastScan(P, '.pfeil-vorschau', { grenze: 4.5 }).catch((e) => [String(e)]);
    pruefe('K3 Vorschau Tabelle → Diagramm lesbar', kn.length === 0, kn);
    await ctx.close();
  }
  const verraten = konsole.filter((z) => /Regal bestellen|Beleuchtung|Geheimzahl|Schrauben|Paletten/.test(z));
  pruefe('K4 kein Inhalt in der Konsole', verraten.length === 0, verraten);
  pruefe('K5 keine Seitenfehler', fehler.length === 0, fehler);
}

console.log(`\nm580: ${ok} ok, ${bad} Fehler`);
await browser.close();
app.close();
process.exit(bad ? 1 : 0);
