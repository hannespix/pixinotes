/**
 * M575 — Visitenkarte am Kontakt: anhängen, lesen, schön zeigen.
 *
 * Wunsch: „Beim Kontaktmodul eine Visitenkarte abfotografieren und anzeigen, per OCR auslesen und die Informationen
 * da reinmachen – aber auch die Visitenkarte schick und schön anzeigen."
 *
 * Die Visitenkarten sind erfunden (pruefungen/daten/visitenkarten.mjs: HTML, das Chromium als Bild abnimmt; einige
 * als „Foto" gedreht auf einem Tisch, mit Schatten, Unschärfe und Rauschen). Echte Handyfotos gibt es keine.
 * Gelesen wird mit der echten Texterkennung (tesseract.js aus dist/ocr/).
 *
 *   A  Lesen: sechs Karten auf je einen leeren Kontakt gezogen — Trefferquote je Feld (Messwert), feste Mindestwerte
 *      für die sauberen Layouts; das gespeicherte Bild ist ein JPEG unter 400 000 Zeichen im richtigen
 *      Seitenverhältnis, beim Foto zugeschnitten; im localStorage steht nur ein Verweis (M532).
 *   B  Wege: Bild über das Menü wählen (Datei); Strg+V im Karten-Fokus (kein Bild landet daneben auf dem Board);
 *      Ziehen legt kein Bild aufs Board.
 *   C  Nichts überschreiben: Vorhandenes bleibt, Abweichendes wird Vorschlag (übernehmen / verwerfen); ein Strg+Z
 *      nimmt die ganze Übernahme zurück, das Bild bleibt; ein weiteres nimmt das Bild.
 *   D  Anzeige: Daten ↔ Karte drehen, das Bild steht seitenrichtig (Pixelvergleich mit der Quelle, nicht gespiegelt)
 *      im Seitenverhältnis da; Rückseite; Lupe; dunkel; „wenig Bewegung" ohne Drehung.
 *   E  Bild-Karte → Kontakt („als Kontakt" am Bildtext): ein neuer Kontakt mit Visitenkarte und Pfeil, ein Strg+Z.
 *   F  Export: Druckansicht der Karte zeigt die Visitenkarte; die vCard bleibt ohne Bild.
 *   G  KI (nur wenn eingerichtet, nie von selbst): erst eine Rückfrage, die den Dienst nennt, ohne Anfrage; erst
 *      „Senden" schickt das Bild.
 *   H  Zweites Gerät (Konto, nachgebaut wie m532): Kontakt mit Visitenkarte kommt an, eine Rückseite folgt.
 *   I  Start: Ohne Kontakt wird nichts von der Visitenkarte geladen, mit Kontakt nur der kleine Teil; keine Anfrage
 *      ins Netz außer den Sprachdaten der Texterkennung (dist/ocr, lokal); keine Seitenfehler.
 *
 * Aufruf: `node pruefungen/m575-visitenkarte.mjs [A] [B] …`; `--bilder <ordner>` legt Bildschirmfotos ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import { KARTEN, karteBild, bewerten } from './daten/visitenkarten.mjs';
import { kontrastScan } from '../werkzeug/kontrast-pruefen.mjs';
import { kontoStand } from './konto-stand.mjs';   // M612
import { werkzeugeHolen } from './werkzeuge.mjs';   // M622
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5575 + Number(process.env.PN_PORT_VERSATZ || 0);
const ICH = `http://localhost:${PORT}`;
const ARGS = process.argv.slice(2);
const BILDER = ARGS.includes('--bilder') ? ARGS[ARGS.indexOf('--bilder') + 1] : null;
if (BILDER) mkdirSync(BILDER, { recursive: true });
const NUR = ARGS.filter((a, i) => !a.startsWith('--') && ARGS[i - 1] !== '--bilder').map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);

const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 600) : JSON.stringify(info).slice(0, 600)}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteBis(fn, ms = 20000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await warte(200); }
  return fn();
}

// ---------- Musterkarten ----------
const MUSTER = {};
for (const k of KARTEN) MUSTER[k.key] = { ...k, bild: await karteBild(browser, k) };
const RUECK = await karteBild(browser, { key: 'rueck', w: 1050, h: 600, html: `<div style="background:#2b4a7a;color:#fff;font-family:'Liberation Sans';height:100%;display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:700">Termine nach Vereinbarung</div>` });
const bytes = (url) => Buffer.from(url.split(',')[1], 'base64');
const mime = (url) => /data:([^;]+)/.exec(url)[1];

// ---------- Nachgebautes Supabase (Gerüst aus m524/m532, ohne Störsteuerung) ----------
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const sb = { nutzer: new Map(), tokens: new Map(), refresh: new Map(), zeilen: new Map(), sockets: [], objekte: new Map(), n: 0 };
const patchAuf = (brett, p) => {
  for (const art of ['nodes', 'edges', 'drawings', 'comments']) {
    const t = p[art]; if (!t) continue;
    const set = new Map((t.set ?? []).map((o) => [o.id, o])); const del = new Set(t.del ?? []);
    const neu = [];
    for (const o of brett[art] ?? []) { if (del.has(o.id)) continue; if (set.has(o.id)) { neu.push(set.get(o.id)); set.delete(o.id); } else neu.push(o); }
    for (const o of set.values()) if (!del.has(o.id)) neu.push(o);
    brett[art] = neu;
  }
  return brett;
};
const sortiert = (x) => Array.isArray(x) ? x.map(sortiert) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort((p, q) => p.length - q.length || (p < q ? -1 : 1)).map((k) => [k, sortiert(x[k])])) : x;
const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const sitzungFuer = (u) => {
  const bis = Date.now() + 3600 * 1000;
  const t = `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify({ sub: u.id, email: u.email, exp: Math.floor(bis / 1000) }))}.sig${++sb.n}`;
  const r = `rt-${++sb.n}`;
  sb.tokens.set(t, { uid: u.id, bis }); sb.refresh.set(r, u.id);
  return { access_token: t, refresh_token: r, expires_in: 3600, token_type: 'bearer', user: { id: u.id, email: u.email } };
};
const uidAus = (req) => { const t = /^Bearer (.+)$/.exec(req.headers()['authorization'] ?? '')?.[1]; const e = t && sb.tokens.get(t); return e && e.bis >= Date.now() ? e.uid : null; };
const nutzerVon = (uid) => [...sb.nutzer.values()].find((x) => x.id === uid);
const zeile = (uid, name) => sb.zeilen.get(`${uid}/${name}`);
const melden = (uid, name, type) => {
  for (const s of sb.sockets) {
    if (!s.uid || s.uid !== uid) continue;
    if (!(s.filter ?? []).some((f) => f.table === 'konto_dateien' && f.filter === `user_id=eq.${uid}`)) continue;
    try { s.ws.send(JSON.stringify({ topic: 'realtime:konto', event: 'postgres_changes', payload: { ids: [1], data: { type, schema: 'public', table: 'konto_dateien', record: { name, user_id: uid }, old_record: { name, user_id: uid } } }, ref: null })); } catch { /* zu */ }
  }
};
const schreib = (uid, name, inhalt, mime, groesse) => {
  const z = zeile(uid, name);
  const neu = z ? Object.assign(z, { inhalt, mime, groesse, version: z.version + 1, updated_at: new Date().toISOString() })
    : { user_id: uid, name, inhalt, mime, groesse, version: 1, updated_at: new Date().toISOString() };
  sb.zeilen.set(`${uid}/${name}`, neu);
  melden(uid, name, z ? 'UPDATE' : 'INSERT');
  return neu;
};
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
async function dienste(ctx) {
  const json = (route, status, obj) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(obj) }).catch(() => {});
  await ctx.route(`${SB_URL}/**`, async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method(); const pfad = decodeURIComponent(url.pathname);
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    const body = () => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } };
    const eq = (k) => /^eq\.(.+)$/.exec(url.searchParams.get(k) ?? '')?.[1];
    if (pfad === '/auth/v1/signup' && m === 'POST') { const { email, password } = body(); const u = { id: sb.nutzer.get(email)?.id ?? `uid-${++sb.n}`, email, passwort: password }; sb.nutzer.set(email, u); return json(route, 200, sitzungFuer(u)); }
    if (pfad === '/auth/v1/token' && m === 'POST') {
      const art = url.searchParams.get('grant_type');
      if (art === 'password') { const { email, password } = body(); const u = sb.nutzer.get(email); if (!u || u.passwort !== password) return json(route, 400, { error: 'invalid_grant' }); return json(route, 200, sitzungFuer(u)); }
      if (art === 'refresh_token') { const uid = sb.refresh.get(body().refresh_token); if (!uid) return json(route, 400, { error: 'invalid_grant' }); return json(route, 200, sitzungFuer(nutzerVon(uid))); }
    }
    if (pfad === '/auth/v1/user' && m === 'GET') { const uid = uidAus(req); return uid ? json(route, 200, { id: uid, email: nutzerVon(uid)?.email }) : json(route, 401, {}); }
    if (pfad === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    const uid = uidAus(req);
    if (!uid) return json(route, 401, { message: 'JWT expired' });
    const t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/(.+)$/.exec(pfad);
    if (t) {
      if (m === 'POST' || m === 'PUT') { sb.objekte.set(t[1], { body: req.postDataBuffer() ?? Buffer.alloc(0), mime: req.headers()['content-type'] ?? 'application/octet-stream' }); return json(route, 200, { Key: `pixinotes/${t[1]}` }); }
      if (m === 'GET') { const o = sb.objekte.get(t[1]); return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : json(route, 400, { error: 'not found' }); }
      if (m === 'DELETE') { sb.objekte.delete(t[1]); return json(route, 200, {}); }
    }
    if (pfad.startsWith('/storage/v1/')) return json(route, 200, []);
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body(); const alt = zeile(uid, 'umgebung.json'); const wenn = b.p_wenn_version;
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) return json(route, 400, { code: 'P0001', message: 'vorbedingung' });
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime ?? 'application/json', d.groesse ?? 0);
      return json(route, 200, schreib(uid, 'umgebung.json', b.p_umgebung, 'application/json', String(b.p_umgebung ?? '').length).version);
    }
    if (pfad === '/rest/v1/rpc/board_aendern' && m === 'POST') {
      const b = body(); const p = b.p_patch ?? {}; const name = `board-${b.p_board_id}.json`;
      const z = zeile(b.p_besitzer, name);
      if (b.p_besitzer !== uid || !z) return json(route, 400, { code: 'P0002', message: 'kein board' });
      const vor = z.version;
      const neu = schreib(uid, name, JSON.stringify(patchAuf(JSON.parse(z.inhalt), p)), 'application/json', 0);
      const um = zeile(uid, 'umgebung.json'); let umVor = null; let umNeu = null;
      if (um) { umVor = um.version; const u = JSON.parse(um.inhalt); u.boards[b.p_board_id] = `v${neu.version}`; u.savedAt = b.p_saved_at || new Date().toISOString(); u.basisEtag = String(um.version); umNeu = schreib(uid, 'umgebung.json', JSON.stringify(sortiert(u)), 'application/json', 0).version; }
      return json(route, 200, { version: neu.version, vor, umgebung: umNeu, umgebung_vor: umVor });
    }
    if (pfad === '/rest/v1/rpc/freigaben_annehmen' && m === 'POST') return json(route, 200, 0);
    if (pfad === '/rest/v1/rpc/freigaben_fuer_mich' && m === 'POST') return json(route, 200, []);
    if (pfad === '/rest/v1/rpc/board_kanal' && m === 'POST') return json(route, 200, null);
    if (pfad === '/rest/v1/board_freigaben' || pfad === '/rest/v1/board_einladungen') return json(route, 200, []);
    if (pfad === '/rest/v1/konto_dateien') {
      const fName = eq('name'); const select = (url.searchParams.get('select') ?? '*').split(',');
      const projiziere = (z) => (select.includes('*') ? z : Object.fromEntries(select.map((k) => [k, z[k]])));
      const treffer = () => { let x = [...sb.zeilen.values()].filter((z) => z.user_id === uid); if (fName !== undefined) x = x.filter((z) => z.name === fName); return x; };
      if (m === 'GET') return json(route, 200, treffer().map(projiziere));
      if (m === 'DELETE') { for (const z of treffer()) sb.zeilen.delete(`${uid}/${z.name}`); return route.fulfill({ status: 204, headers: cors, body: '' }); }
    }
    return json(route, 404, { message: `unbekannt: ${m} ${pfad}` });
  });
  await ctx.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const eintrag = { ws, uid: null, filter: [] };
    sb.sockets.push(eintrag);
    ws.onMessage((roh) => {
      const j = JSON.parse(String(roh));
      if (typeof j.topic === 'string' && j.topic.startsWith('realtime:pn-')) return;
      if (j.event === 'phx_join') {
        eintrag.uid = sb.tokens.get(j.payload?.access_token)?.uid ?? null;
        eintrag.filter = j.payload?.config?.postgres_changes ?? [];
        ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: { postgres_changes: eintrag.filter.map((_, i) => ({ id: i + 1 })) } }, ref: j.ref }));
      } else if (j.event === 'heartbeat') {
        ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: j.ref }));
      } else if (j.event === 'access_token') { const e = sb.tokens.get(j.payload?.access_token); if (e) eintrag.uid = e.uid; }
    });
    ws.onClose(() => { sb.sockets = sb.sockets.filter((s) => s !== eintrag); });
  });
}
async function anmelden(P, email, pass, neu) {
  await P.locator('[data-taste="einstellungen"]').click();
  await P.waitForSelector('.einst'); await P.waitForTimeout(300);
  await einstBereich(P, 'Daten'); await P.waitForTimeout(300);
  await syncWeg(P, 'Konto'); await P.waitForTimeout(300);
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) { await P.locator('[data-taste="konto-mail"] details summary').click(); await P.waitForTimeout(150); }
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator(`[data-taste="${neu ? 'konto-neu' : 'konto-passwort'}"]`).click();
  await warteBis(async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 15000);
  await P.waitForTimeout(400);
  await P.keyboard.press('Escape'); await P.waitForTimeout(500);
}

// ---------- Geräte ----------
const fremd = [];      // Anfragen, die nicht an den eigenen Server gehen (außer dem nachgebauten Konto)
const ocrAnfragen = [];
const seitenFehler = [];
const kontakt = (id, x, y, data = {}) => ({ id, type: 'kontakt', position: { x, y }, width: 320, data: { name: '', telefone: [], emails: [], ...data } });
const standMit = (nodes, mehr = {}) => ({
  boards: [{ id: 'b1', name: 'Kontakte', edges: [], drawings: [], comments: [], nodes }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board', fangLinien: false, gridSnap: false, ...mehr,
});
async function geraet({ stand, dunkel = false, ruhig = false, konto = null, ki = false }) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true,
    colorScheme: dunkel ? 'dark' : 'light', reducedMotion: ruhig ? 'reduce' : 'no-preference' });
  if (konto) await dienste(ctx, konto);
  await ctx.addInitScript(({ st, sb }) => {
    try { if (window !== window.top || localStorage.getItem('pixinotes-onboarded')) return; } catch { return; }
    localStorage.setItem('pixinotes-onboarded', '1');
    if (sb) localStorage.setItem('pixinotes-supabase', JSON.stringify(sb));
    if (st) localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, sb: konto ? { url: SB_URL, key: SB_KEY } : null });
  ctx.on('request', (q) => {
    const u = q.url();
    if (u.startsWith('data:') || u.startsWith('blob:')) return;
    if (u.startsWith(ICH)) { if (u.includes('/ocr/')) ocrAnfragen.push(u); return; }
    if (konto && u.startsWith(SB_URL)) return;
    if (ki && /api\.openai\.com/.test(u)) return;
    fremd.push(u);
  });
  const P = await ctx.newPage();
  const g = { ctx, P, toasts: [], skripte: [] };
  P.on('pageerror', (e) => { seitenFehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  P.on('request', (q) => { if (q.resourceType() === 'script') g.skripte.push(q.url()); });
  await P.goto(`${ICH}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow', { timeout: 30000 });
  await P.waitForTimeout(600);
  return g;
}
const knoten = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}').state?.boards?.[0]?.nodes ?? []);
const kanten = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}').state?.boards?.[0]?.edges ?? []);
const daten = async (P, id) => (await knoten(P)).find((n) => n.id === id)?.data ?? null;
const rohText = (P) => P.evaluate(() => localStorage.getItem('pixinotes-board') ?? '');
const grosseDaten = (text) => (text.match(/"data:[^"]{10000,}"/g) ?? []).length;
const karteSel = (id) => `.react-flow__node[data-id="${id}"]`;
/** Das Bild der Visitenkarte, wie die Karte es zeigt (die echte data-URL, nicht der Verweis im localStorage) */
const gezeigtesBild = (P, id) => P.evaluate((s) => document.querySelector(`${s} .kontakt-vk .vk-bild img`)?.getAttribute('src') ?? '', karteSel(id));

/** Ein Bild auf die Karte ziehen (Ziehen aus dem Dateimanager) */
const ziehen = (P, id, url) => P.evaluate(([s, src]) => {
  const [kopf, b64] = src.split(',');
  const typ = /data:([^;]+)/.exec(kopf)[1];
  const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([b], 'visitenkarte', { type: typ }));
  const el = document.querySelector(`${s} .kontakt-seiten`);
  window.__pnVkLetzte = null;
  el.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [karteSel(id), url]);
/** Warten, bis die Erkennung fertig ist und der Stand gespeichert */
async function gelesen(P, id, feld = 'karteVorne') {
  await P.waitForFunction(() => window.__pnVkLetzte, null, { timeout: 120000 });
  await warteBis(async () => !!(await daten(P, id))?.[feld] && !!(await daten(P, id))?.karteText
    && (await P.locator(`${karteSel(id)} .vk-liest, ${karteSel(id)} .vk-status[role="status"]`).count()) === 0, 30000);
  await P.waitForTimeout(900);
}
const waehlen = async (P, id) => { await P.locator(`${karteSel(id)} .kontakt-name`).click(); await P.waitForTimeout(250); };
/** Ins Leere des Boards klicken (einen Punkt suchen, an dem wirklich die Fläche liegt) */
const leerKlick = async (P) => {
  const pkt = await P.evaluate(() => {
    for (let y = window.innerHeight - 120; y > 120; y -= 40) for (let x = window.innerWidth - 120; x > 120; x -= 40) {
      if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y };
    }
    return null;
  });
  if (pkt) await P.mouse.click(pkt.x, pkt.y);
  await P.waitForTimeout(250);
};
const rueckgaengig = async (P) => { await P.keyboard.press('Control+z'); await P.waitForTimeout(700); };
const foto = async (P, name) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, name) }); };

// ══ A: Lesen — Trefferquote je Feld ══════════════════════════════════════════
const tabelle = [];
let geraetA = null;
if (will('A') || will('D') || will('F')) {
  console.log('\n════ A: Visitenkarten lesen (Trefferquote je Feld) ════');
  const LAYOUTS = ['hell', 'dunkel', 'hoch', 'kuerzel', 'foto', 'behoerde'];
  const FELDER = ['name', 'funktion', 'firma', 'adresse', 'web', 'telefone', 'telArt', 'emails'];
  for (const key of LAYOUTS) {
    const m = MUSTER[key];
    const g = await geraet({ stand: standMit([kontakt('k1', 120, 100)]) });
    await ziehen(g.P, 'k1', m.bild);
    await gelesen(g.P, 'k1');
    const d = await daten(g.P, 'k1');
    const r = bewerten(m.wahr, d);
    tabelle.push({ key, r });
    console.log(`    ${key.padEnd(10)} Bild ${Math.round((await gezeigtesBild(g.P, 'k1')).length / 1000)}k Zeichen · ${FELDER.map((f) => `${f}=${r[f] === null ? '–' : Math.round(r[f] * 100)}`).join(' ')} falsch=${r.falscheNummern}`);
    const bild = await gezeigtesBild(g.P, 'k1');
    const mass = await g.P.evaluate((src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok(null); i.src = src; }), bild);
    if (key === 'hell') {
      pruefe('A1 hell: Name, Firma, Funktion, E-Mail, Rufnummern samt Art, Web und Anschrift stimmen', FELDER.every((f) => r[f] === 1) && r.falscheNummern === 0, r);
      pruefe('A2 gespeichert als JPEG unter 400 000 Zeichen, Seitenverhältnis wie die Karte (1050 × 600)', /^data:image\/jpeg;base64,/.test(bild) && bild.length < 400_000 && mass && Math.abs(mass.w / mass.h - 1.75) < 0.05, { laenge: bild.length, mass });
      pruefe('A3 im localStorage steht nur ein Verweis aufs Bild (M532), kein großer Inhalt', grosseDaten(await rohText(g.P)) === 0 && /pixinotes-ablage:/.test(d.karteVorne ?? ''), (d.karteVorne ?? '').slice(0, 50));
      pruefe('A4 der erkannte Text liegt als abgeleitetes Feld an der Karte', /Anna Berg/.test(d.karteText ?? '') && !!d.karteTextFuer, (d.karteText ?? '').slice(0, 80));
      pruefe('A5 Ziehen legt kein zusätzliches Bild aufs Board', (await knoten(g.P)).length === 1, (await knoten(g.P)).map((n) => n.type));
      await g.P.reload({ waitUntil: 'networkidle' });
      await g.P.waitForSelector(`${karteSel('k1')} .kontakt-seiten`, { timeout: 30000 });
      const nachLaden = await warteBis(async () => (await gezeigtesBild(g.P, 'k1')) === bild, 15000);
      pruefe('A5b nach dem Neuladen ist dieselbe Visitenkarte da (aus dem Datei-Speicher)', nachLaden && (await daten(g.P, 'k1')).name === 'Anna Berg');
      geraetA = g;
      continue;
    }
    if (key === 'hoch' || key === 'kuerzel') {
      pruefe(`A6 ${key}: Name, Firma, E-Mail und alle Rufnummern stimmen, keine falsche Nummer`, r.name === 1 && r.firma === 1 && r.emails === 1 && r.telefone === 1 && r.falscheNummern === 0, r);
    }
    if (key === 'foto') {
      pruefe('A7 Foto auf dem Tisch: zugeschnitten und gerade (Seitenverhältnis der Karte statt des Fotos 1,49)', mass && mass.w / mass.h > 1.6 && mass.w / mass.h < 1.95, mass);
      pruefe('A8 Foto: E-Mail und Rufnummer stimmen', r.emails === 1 && r.telefone === 1, r);
    }
    await g.ctx.close();
  }
  const werte = tabelle.flatMap((t) => FELDER.map((f) => t.r[f]).filter((x) => x !== null));
  const quote = werte.reduce((a, b) => a + b, 0) / werte.length;
  console.log(`    Trefferquote über alle Felder und Layouts: ${(quote * 100).toFixed(1).replace('.', ',')} %`);
  pruefe('A9 Trefferquote über alle Felder ≥ 85 %', quote >= 0.85, quote);
  pruefe('A10 keine erfundene Rufnummer auf allen Karten', tabelle.every((t) => t.r.falscheNummern === 0), tabelle.map((t) => [t.key, t.r.falscheNummern]));
}

// ══ B: Wege — Datei wählen, Strg+V im Fokus ══════════════════════════════════
if (will('B')) {
  console.log('\n════ B: Datei wählen und Einfügen im Karten-Fokus ════');
  const g = await geraet({ stand: standMit([kontakt('kb', 120, 100), kontakt('kp', 560, 100, { name: 'Sabine Roth' })]) });
  await waehlen(g.P, 'kb');
  await g.P.locator(`${karteSel('kb')} [data-taste="vk-knopf"]`).click();
  await g.P.waitForTimeout(300);
  const menue = await g.P.locator(`${karteSel('kb')} .vk-menue`).count();
  const knoepfe = await g.P.locator(`${karteSel('kb')} .vk-menue [role="menuitem"]`).evaluateAll((bs) => bs.map((b) => b.getAttribute('data-taste')));
  pruefe('B1 das Menü bietet „Bild wählen" und „Aus der Zwischenablage" (Kamera nur am Finger)', menue === 1 && knoepfe.includes('vk-datei') && knoepfe.includes('vk-zwischenablage') && !knoepfe.includes('vk-kamera'), knoepfe);
  await g.P.evaluate(() => { window.__pnVkLetzte = null; });
  await g.P.locator(`${karteSel('kb')} [data-taste="vk-datei-feld"]`).setInputFiles({ name: 'karte.png', mimeType: 'image/png', buffer: bytes(MUSTER.hell.bild) });
  await gelesen(g.P, 'kb');
  const db = await daten(g.P, 'kb');
  pruefe('B2 über „Bild wählen": Bild hängt an, Name und E-Mail sind gelesen', !!db.karteVorne && db.name === 'Anna Berg' && db.emails?.includes('anna.berg@nordlicht-beispiel.de'), { name: db.name, emails: db.emails });
  // Strg+V im Karten-Fokus
  await leerKlick(g.P);
  await waehlen(g.P, 'kp');
  await g.P.keyboard.press('Alt+f');
  await g.P.waitForTimeout(700);
  const vorher = (await knoten(g.P)).length;
  await g.P.evaluate((src) => {
    const [kopf, b64] = src.split(',');
    const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([b], 'bild.png', { type: /data:([^;]+)/.exec(kopf)[1] }));
    window.__pnVkLetzte = null;
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
  }, MUSTER.kuerzel.bild);
  await gelesen(g.P, 'kp');
  const dp = await daten(g.P, 'kp');
  pruefe('B3 Strg+V im Karten-Fokus hängt das Bild als Visitenkarte an', !!dp.karteVorne && dp.firma === 'Landesamt für Wasserwirtschaft', { firma: dp.firma });
  pruefe('B4 … und legt kein Bild daneben aufs Board', (await knoten(g.P)).length === vorher, (await knoten(g.P)).map((n) => n.type));
  await g.P.keyboard.press('Escape'); await g.P.waitForTimeout(300);
  await g.ctx.close();
}

// ══ C: Nichts überschreiben, Vorschläge, ein Rückgängig ══════════════════════
if (will('C')) {
  console.log('\n════ C: Vorhandenes bleibt, Vorschläge, Rückgängig ════');
  const vorhanden = { name: 'Anna Berg-Meier', telefone: [{ nummer: '0761 111 222', art: 'Dienstlich' }] };
  const g = await geraet({ stand: standMit([kontakt('kc', 120, 100, vorhanden)]) });
  await ziehen(g.P, 'kc', MUSTER.hell.bild);
  await gelesen(g.P, 'kc');
  const d1 = await daten(g.P, 'kc');
  pruefe('C1 Name und Rufnummer bleiben, leere Felder sind gefüllt', d1.name === 'Anna Berg-Meier' && d1.telefone.length === 1 && d1.firma === 'Nordlicht Design GmbH' && d1.emails?.length === 1, { name: d1.name, tel: d1.telefone, firma: d1.firma });
  const felder = await g.P.locator(`${karteSel('kc')} .vk-vorschlag`).evaluateAll((v) => v.map((x) => x.getAttribute('data-feld')));
  pruefe('C2 Abweichendes steht als Vorschlag da (Name, Rufnummern)', felder.includes('name') && felder.includes('telefone'), felder);
  const neuMarkiert = await g.P.locator(`${karteSel('kc')} .vk-neu`).count();
  pruefe('C3 frisch übernommene Felder sind leise markiert', neuMarkiert >= 2, neuMarkiert);
  await foto(g.P, 'm575-vorschlaege.png');
  const kontrast = await kontrastScan(g.P, karteSel('kc'), { grenze: 4.5 });
  pruefe('C3b Vorschläge und markierte Felder: Schrift ≥ 4,5:1 (hell)', kontrast.length === 0, kontrast.map((t) => `${t.text} ${t.v}`));
  await g.P.locator(`${karteSel('kc')} .vk-vorschlag[data-feld="name"] [data-taste="vk-annehmen"]`).click();
  await g.P.waitForTimeout(700);
  await g.P.locator(`${karteSel('kc')} .vk-vorschlag[data-feld="telefone"] [data-taste="vk-verwerfen"]`).click();
  await g.P.waitForTimeout(700);
  const d2 = await daten(g.P, 'kc');
  pruefe('C4 „Übernehmen" setzt den Namen von der Karte, „Verwerfen" lässt die Rufnummern', d2.name === 'Anna Berg' && d2.telefone.length === 1 && (await g.P.locator(`${karteSel('kc')} .vk-vorschlag`).count()) === 0, { name: d2.name, tel: d2.telefone.length });
  await leerKlick(g.P);
  await rueckgaengig(g.P);
  const d3 = await daten(g.P, 'kc');
  pruefe('C5 Strg+Z nimmt das Übernehmen des Namens zurück', d3.name === 'Anna Berg-Meier' && d3.firma === 'Nordlicht Design GmbH', { name: d3.name, firma: d3.firma });
  await rueckgaengig(g.P);
  const d4 = await daten(g.P, 'kc');
  pruefe('C6 noch ein Strg+Z nimmt die ganze Übernahme zurück (Firma, E-Mail, Web, Anschrift) – das Bild bleibt',
    !d4.firma && !(d4.emails ?? []).length && !d4.web && !d4.adresse && d4.telefone.length === 1 && !!d4.karteVorne, { firma: d4.firma, emails: d4.emails, bild: !!d4.karteVorne });
  await rueckgaengig(g.P);
  const d5 = await daten(g.P, 'kc');
  pruefe('C7 das nächste Strg+Z nimmt das Bild', !d5.karteVorne && d5.name === 'Anna Berg-Meier', { bild: !!d5.karteVorne });
  await g.ctx.close();
}

// ══ D: Anzeige ══════════════════════════════════════════════════════════════
/** Bildschirmfoto des gezeigten Bildes mit der Quelle vergleichen (verkleinert): mittlere Abweichung gerade und gespiegelt */
async function vergleich(P, id) {
  const img = P.locator(`${karteSel(id)} .kontakt-vk .vk-bild img`);
  const box = await img.boundingBox();
  const shot = (await P.screenshot({ clip: box })).toString('base64');
  return P.evaluate(async ([s, quelle]) => {
    const lade = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const a = await lade(`data:image/png;base64,${s}`); const b = await lade(quelle);
    const W = 64; const H = Math.round(64 * a.height / a.width);
    const px = (bild, spiegel) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); if (spiegel) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(bild, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
    const pa = px(a, false); const pb = px(b, false); const pm = px(b, true);
    let d = 0; let dm = 0; let n = 0;
    for (let i = 0; i < pa.length; i += 4) { for (let k = 0; k < 3; k++) { d += Math.abs(pa[i + k] - pb[i + k]); dm += Math.abs(pa[i + k] - pm[i + k]); } n += 3; }
    return { gerade: d / n, gespiegelt: dm / n, seite: a.width / a.height, quelle: b.naturalWidth / b.naturalHeight };
  }, [shot, await gezeigtesBild(P, id)]);
}
if (will('D') && geraetA) {
  console.log('\n════ D: Daten ↔ Karte, Rückseite, Lupe, dunkel, wenig Bewegung ════');
  const g = geraetA;
  await leerKlick(g.P);
  await waehlen(g.P, 'k1');
  await foto(g.P, 'm575-daten.png');
  pruefe('D1 die Datenseite zeigt eine kleine Visitenkarte als Sprung', (await g.P.locator(`${karteSel('k1')} [data-taste="vk-mini"]`).count()) === 1);
  const dauer = await g.P.evaluate((s) => getComputedStyle(document.querySelector(`${s} .kontakt-seiten`)).transitionDuration, karteSel('k1'));
  pruefe('D2 die Drehung ist eine kurze Übergangsbewegung (normale Bewegung)', /0\.5s/.test(dauer), dauer);
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-mini"]`).click();
  await g.P.waitForTimeout(900);
  const gedreht = await g.P.locator(`${karteSel('k1')} .kontakt-seiten.gedreht`).count();
  const v = await vergleich(g.P, 'k1');
  console.log(`    Abweichung zur Quelle: gerade ${v.gerade.toFixed(1)}, gespiegelt ${v.gespiegelt.toFixed(1)}; Seitenverhältnis ${v.seite.toFixed(3)} / ${v.quelle.toFixed(3)}`);
  pruefe('D3 die Karte zeigt die Visitenkarte seitenrichtig (nicht gespiegelt) und erkennbar', gedreht === 1 && v.gerade < 22 && v.gerade < v.gespiegelt * 0.6, v);
  pruefe('D4 im Seitenverhältnis des Bildes (± 2 %)', Math.abs(v.seite / v.quelle - 1) < 0.02, v);
  const oben = await g.P.evaluate((s) => { const i = document.querySelector(`${s} .kontakt-vk .vk-bild img`); const r = i.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === i; }, karteSel('k1'));
  pruefe('D5 das Bild liegt oben (nicht verdeckt von der Datenseite)', oben);
  await foto(g.P, 'm575-visitenkarte.png');
  // Lupe
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-lupe"]`).click();
  await g.P.waitForTimeout(500);
  const lupe = await g.P.evaluate(() => { const i = document.querySelector('.pdf-viewer img'); return i ? { breit: i.getBoundingClientRect().width, src: (i.getAttribute('src') ?? '').slice(0, 23) } : null; });
  pruefe('D6 die Lupe zeigt die Visitenkarte groß', !!lupe && lupe.breit > 600 && lupe.src === 'data:image/jpeg;base64,', lupe);
  await g.P.locator('.pdf-backdrop').click({ position: { x: 8, y: 8 } });
  await g.P.waitForTimeout(400);
  pruefe('D7 Klick daneben schließt die Lupe', (await g.P.locator('.pdf-viewer').count()) === 0);
  // Rückseite
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-mehr"]`).click();
  await g.P.waitForTimeout(250);
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-rueckseite"]`).click();
  await g.P.waitForTimeout(300);
  await g.P.evaluate(() => { window.__pnVkLetzte = null; });
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-datei-feld"]`).setInputFiles({ name: 'rueck.png', mimeType: 'image/png', buffer: bytes(RUECK) });
  await gelesen(g.P, 'k1', 'karteHinten');
  const dh = await daten(g.P, 'k1');
  pruefe('D8 Rückseite hängt an, die Kontaktdaten bleiben', !!dh.karteHinten && dh.name === 'Anna Berg', { name: dh.name });
  await waehlen(g.P, 'k1').catch(() => {});
  const vorn = await gezeigtesBild(g.P, 'k1');
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-seite"]`).click();
  await g.P.waitForTimeout(500);
  const hinten = await gezeigtesBild(g.P, 'k1');
  pruefe('D9 „Rückseite zeigen" wechselt das Bild', !!hinten && hinten !== vorn);
  await g.P.locator(`${karteSel('k1')} [data-taste="vk-daten"]`).click();
  await g.P.waitForTimeout(800);
  pruefe('D10 „Kontaktdaten zeigen" dreht zurück', (await g.P.locator(`${karteSel('k1')} .kontakt-seiten.gedreht`).count()) === 0);

  // dunkel und wenig Bewegung: dieselbe Karte auf einem neuen Gerät
  // die Vorderseite (das kleine Bild auf der Datenseite ist immer die Vorderseite)
  const vorne = await g.P.evaluate((s) => document.querySelector(`${s} .kontakt-vk-mini img`)?.getAttribute('src') ?? '', karteSel('k1'));
  const dHell = await daten(g.P, 'k1');
  const mitBild = kontakt('kd', 120, 100, { name: dHell.name, firma: dHell.firma, emails: dHell.emails, telefone: dHell.telefone, karteVorne: vorne });
  for (const [dunkel, ruhig] of [[true, false], [false, true]]) {
    const h = await geraet({ stand: standMit([mitBild]), dunkel, ruhig });
    await waehlen(h.P, 'kd');
    const flaeche = await h.P.evaluate((s) => {
      const f = getComputedStyle(document.querySelector(`${s} .kontakt-daten`)).backgroundColor;
      const m = f.match(/\d+/g).map(Number); return { f, hell: (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255, thema: document.documentElement.dataset.theme };
    }, karteSel('kd'));
    const dauerR = await h.P.evaluate((s) => getComputedStyle(document.querySelector(`${s} .kontakt-seiten`)).transitionDuration, karteSel('kd'));
    await h.P.locator(`${karteSel('kd')} [data-taste="vk-mini"]`).click();
    await h.P.waitForTimeout(ruhig ? 150 : 900);
    const sicht = await h.P.evaluate((s) => { const i = document.querySelector(`${s} .kontakt-vk .vk-bild img`); const r = i.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === i && i.naturalWidth > 0; }, karteSel('kd'));
    if (dunkel) {
      pruefe('D11 dunkel: die Datenseite ist dunkel, die Visitenkarte sichtbar', flaeche.thema === 'dark' && flaeche.hell < 0.35 && sicht, flaeche);
      await h.P.locator(`${karteSel('kd')} [data-taste="vk-daten"]`).click();
      await h.P.waitForTimeout(800);
      const kd = await kontrastScan(h.P, karteSel('kd'), { grenze: 4.5 });
      pruefe('D11b dunkel: Schrift der Kontakt-Karte ≥ 4,5:1', kd.length === 0, kd.map((t) => `${t.text} ${t.v}`));
      await foto(h.P, 'm575-dunkel.png');
    } else {
      pruefe('D12 wenig Bewegung: kein Übergang, das Bild steht sofort da', /^0s(, 0s)*$/.test(dauerR) && sicht, dauerR);
    }
    await h.ctx.close();
  }
}

// ══ E: Bild-Karte → Kontakt ═════════════════════════════════════════════════
const streuwert = (s) => {
  let h = 5381;
  const schritt = Math.max(1, Math.floor(s.length / 4096));
  for (let i = 0; i < s.length; i += schritt) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}-${h.toString(36)}`;
};
if (will('E')) {
  console.log('\n════ E: Bild einer Visitenkarte auf dem Board → Kontakt ════');
  const src = MUSTER.zweisprachig.bild;
  const text = 'Solaris Energiesysteme GmbH\nTobias Brandt\nLeiter Vertrieb\nHead of Sales\nPhone +49 761 555 8800\nMobile +49 172 555 8812\nEmail tobias.brandt@solaris-beispiel.de\nwww.solaris-beispiel.de';
  const bild = { id: 'i1', type: 'image', position: { x: 120, y: 100 }, width: 420, data: { src, name: 'karte.png', ocrText: text, ocrFuer: streuwert(src) } };
  const g = await geraet({ stand: standMit([bild]) });
  await g.P.locator(`${karteSel('i1')} img`).first().click();
  await g.P.waitForTimeout(500);
  const chip = g.P.locator('[data-taste="bildtext-kontakt"]');
  pruefe('E1 am markierten Bild mit Rufnummer und E-Mail steht „als Kontakt"', (await chip.count()) === 1);
  await g.P.evaluate(() => { window.__pnVkLetzte = null; });
  await chip.click();
  await g.P.waitForFunction(() => window.__pnVkLetzte, null, { timeout: 120000 });
  await warteBis(async () => (await knoten(g.P)).some((n) => n.type === 'kontakt' && n.data.name), 20000);
  await g.P.waitForTimeout(900);
  const nn = await knoten(g.P);
  const k = nn.find((n) => n.type === 'kontakt');
  const kk = await kanten(g.P);
  pruefe('E2 ein neuer Kontakt mit Name, Firma, Visitenkarte', !!k && k.data.name === 'Tobias Brandt' && /Solaris/.test(k.data.firma ?? '') && !!k.data.karteVorne, k && { name: k.data.name, firma: k.data.firma });
  pruefe('E3 … mit einem Pfeil vom Bild zum Kontakt', kk.some((e) => e.source === 'i1' && e.target === k?.id), kk);
  pruefe('E4 das Bild bleibt auf dem Board', nn.some((n) => n.id === 'i1'));
  await leerKlick(g.P);
  await rueckgaengig(g.P);
  pruefe('E5 ein Strg+Z nimmt Kontakt und Pfeil zurück', !(await knoten(g.P)).some((n) => n.type === 'kontakt') && (await kanten(g.P)).length === 0, (await knoten(g.P)).map((n) => n.type));
  await g.ctx.close();
}

// ══ F: Export ═══════════════════════════════════════════════════════════════
if (will('F') && geraetA) {
  console.log('\n════ F: Druckansicht und vCard ════');
  const g = geraetA;
  await leerKlick(g.P);
  await waehlen(g.P, 'k1');
  const [dl] = await Promise.all([g.P.waitForEvent('download'), g.P.locator(`${karteSel('k1')} [aria-label="Als vCard herunterladen"]`).click()]);
  const vcf = readFileSync(await dl.path(), 'utf8');
  pruefe('F1 die vCard enthält die gelesenen Angaben, aber kein Bild der Visitenkarte', /FN:Anna Berg/.test(vcf) && /anna\.berg@nordlicht-beispiel\.de/.test(vcf) && !/base64|PHOTO/i.test(vcf), vcf.slice(0, 200));
  await werkzeugeHolen(g.P);
  await g.P.locator('[aria-label="Teilen"]').first().click();
  await g.P.waitForTimeout(600);
  const [druck] = await Promise.all([g.ctx.waitForEvent('page'), g.P.locator('.share-cards-grid button', { hasText: 'Drucken' }).click()]);
  await druck.waitForLoadState('domcontentloaded').catch(() => {});
  await druck.waitForTimeout(400);
  const bilder = await druck.evaluate(() => [...document.querySelectorAll('img')].map((i) => (i.getAttribute('src') ?? '').slice(0, 23)));
  pruefe('F2 die Druckansicht zeigt Vorder- und Rückseite der Visitenkarte', bilder.filter((s) => s === 'data:image/jpeg;base64,').length >= 2, bilder);
  await druck.close().catch(() => {});
  await g.P.keyboard.press('Escape');
  await g.ctx.close();
}

// ══ G: KI nur auf Wunsch ════════════════════════════════════════════════════
if (will('G')) {
  console.log('\n════ G: KI liest genauer – nur nach Rückfrage ════');
  const g = await geraet({ stand: standMit([kontakt('kk', 120, 100, { karteVorne: MUSTER.minimal.bild, karteText: 'Studio Kranich\nPaul Schuster · Grafiker' })],
    { ai: { provider: 'openai', model: 'gpt-test', apiKey: 'test', baseUrl: '' } }), ki: true });
  const anfragen = [];
  await g.P.route('**/chat/completions', async (route) => {
    anfragen.push(route.request().postData() ?? '');
    const a = { name: 'Paul Schuster', funktion: 'Grafiker', firma: 'Studio Kranich', telefone: [{ nummer: '0176 555 9090', art: 'Mobil' }], emails: ['paul@studio-kranich-beispiel.de'], web: 'studio-kranich-beispiel.de', notiz: '' };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) }, finish_reason: 'stop' }] }) });
  });
  await waehlen(g.P, 'kk');
  await g.P.locator(`${karteSel('kk')} [data-taste="vk-knopf"]`).click();
  await g.P.waitForTimeout(700);
  await g.P.locator(`${karteSel('kk')} [data-taste="vk-mehr"]`).click();
  await g.P.waitForTimeout(250);
  await g.P.locator(`${karteSel('kk')} [data-taste="vk-ki"]`).click();
  await g.P.waitForTimeout(400);
  const frage = await g.P.locator(`${karteSel('kk')} .vk-ki-frage`).textContent().catch(() => '');
  pruefe('G1 erst eine Rückfrage, die den Dienst nennt – noch keine Anfrage', /OpenAI/.test(frage ?? '') && /Bild/.test(frage ?? '') && anfragen.length === 0, frage);
  await g.P.locator(`${karteSel('kk')} [data-taste="vk-ki-senden"]`).click();
  await warteBis(async () => (await daten(g.P, 'kk'))?.name === 'Paul Schuster', 20000);
  pruefe('G2 „Senden" schickt das Bild mit und füllt die Felder', anfragen.length === 1 && /data:image\/(jpeg|png);base64,/.test(anfragen[0]) && (await daten(g.P, 'kk')).firma === 'Studio Kranich', anfragen.length);
  await g.ctx.close();
  // ohne KI kein Eintrag
  const h = await geraet({ stand: standMit([kontakt('kk', 120, 100, { karteVorne: MUSTER.minimal.bild })]) });
  await waehlen(h.P, 'kk');
  await h.P.locator(`${karteSel('kk')} [data-taste="vk-knopf"]`).click();
  await h.P.waitForTimeout(700);
  await h.P.locator(`${karteSel('kk')} [data-taste="vk-mehr"]`).click();
  await h.P.waitForTimeout(250);
  pruefe('G3 ohne eingerichtete KI gibt es „Mit KI genauer lesen" nicht', (await h.P.locator(`${karteSel('kk')} [data-taste="vk-ki"]`).count()) === 0 && (await h.P.locator(`${karteSel('kk')} [data-taste="vk-neu-lesen"]`).count()) === 1);
  await h.ctx.close();
}

// ══ H: Zweites Gerät (Konto) ════════════════════════════════════════════════
if (will('H')) {
  console.log('\n════ H: Zweites Gerät über das Konto ════');
  // Ein Gerät hat einen Kontakt mit Visitenkarte (als JPEG, wie die App sie speichert)
  const jpeg = await (async () => {
    const p = await browser.newPage();
    const u = await p.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = 900; c.height = Math.round(900 * i.height / i.width); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.82); }, MUSTER.hell.bild);
    await p.close(); return u;
  })();
  const standA = { ...standMit([kontakt('ks', 120, 100, { name: 'Anna Berg', firma: 'Nordlicht Design GmbH', karteVorne: jpeg, karteText: 'Anna Berg' })]), boards: [{ id: 'bk', name: 'Konto-Kontakte', edges: [], drawings: [], comments: [], nodes: [kontakt('ks', 120, 100, { name: 'Anna Berg', firma: 'Nordlicht Design GmbH', karteVorne: jpeg, karteText: 'Anna Berg' })] }],
    spaces: [{ id: 'sk', name: 'Arbeit', projects: [{ id: 'pk', name: 'Allgemein', boardIds: ['bk'] }] }], activeId: 'bk' };
  const A = await geraet({ stand: standA, konto: 'A' });
  await anmelden(A.P, 'anna@example.de', 'geheim123', true);
  const uid = sb.nutzer.get('anna@example.de')?.id ?? '';
  await warteBis(() => !!zeile(uid, 'board-bk.json'), 20000);
  const B = await geraet({ konto: 'B', stand: { boards: [{ id: 'leer1', name: 'Neu', edges: [], drawings: [], comments: [], nodes: [] }], spaces: [{ id: 'sl', name: 'Privat', projects: [{ id: 'pl', name: 'Eigenes', boardIds: ['leer1'] }] }], activeId: 'leer1', view: 'board' } });
  await anmelden(B.P, 'anna@example.de', 'geheim123', false);
  await warteBis(async () => (await B.P.locator('.tabs.spalte .side-board', { hasText: 'Konto-Kontakte' }).count()) > 0, 30000);
  await B.P.locator('.tabs.spalte .side-board', { hasText: 'Konto-Kontakte' }).first().click();
  await B.P.waitForTimeout(800);
  const angekommen = await warteBis(async () => (await gezeigtesBild(B.P, 'ks')) === jpeg, 30000);
  pruefe('H1 Gerät B zeigt den Kontakt mit derselben Visitenkarte (Zeichen für Zeichen)', angekommen, (await gezeigtesBild(B.P, 'ks')).length);
  pruefe('H2 bei B liegt das Bild im Datei-Speicher, nicht im localStorage', grosseDaten(await rohText(B.P)) === 0);
  // M612: Seit M611 steht ein großes Bild im Konto als Verweis im Board und einmal als Objekt im Dateispeicher. Geprüft
  // wird darum, was das Konto als Ganzes hält: jeden Verweis durch sein Objekt ersetzt, ohne Rest.
  const imKonto = () => kontoStand(zeile(uid, 'board-bk.json')?.inhalt ?? '{}', (k) => sb.objekte.get(`${uid}/inhalt-${k}`)?.body.toString('utf8'));
  const server = imKonto();
  pruefe('H3 im Konto liegt das ganze Bild, Zeichen für Zeichen (im Board oder als Objekt im Dateispeicher; kein geräteeigener Verweis, keiner ohne Objekt)',
    (server.board.nodes ?? []).some((n) => n.data?.karteVorne === jpeg) && server.ohneObjekt.length === 0 && !JSON.stringify(server.board).includes('pixinotes-ablage:'),
    { karten: (server.board.nodes ?? []).map((n) => String(n.data?.karteVorne).slice(0, 40)), ohneObjekt: server.ohneObjekt, objekte: [...sb.objekte.keys()] });
  // A hängt eine Rückseite an — sie kommt bei B an
  await ziehen(A.P, 'ks', RUECK);
  await gelesen(A.P, 'ks', 'karteHinten');
  const hinten = await warteBis(async () => {
    const s = imKonto();
    return s.ohneObjekt.length === 0 && (s.board.nodes ?? []).some((n) => typeof n.data?.karteHinten === 'string' && n.data.karteHinten.startsWith('data:image/jpeg'));
  }, 30000);
  pruefe('H4 die Rückseite von A geht ins Konto (mit ihrem Inhalt)', hinten, imKonto().ohneObjekt);
  const beiB = await warteBis(async () => (await B.P.evaluate((s) => !!document.querySelector(`${s} [data-taste="vk-mini"]`) || !!document.querySelector(`${s} .kontakt-vk`), karteSel('ks'))) && JSON.parse(await rohText(B.P)).state.boards.find((b) => b.id === 'bk')?.nodes.find((n) => n.id === 'ks')?.data?.karteHinten, 30000);
  pruefe('H5 … und kommt bei B an', !!beiB);
  await A.ctx.close(); await B.ctx.close();
}

// ══ I: Start, Netz, Fehler ══════════════════════════════════════════════════
if (will('I')) {
  console.log('\n════ I: Start ohne Visitenkarten-Code, kein Netz ════');
  const SCHWER = /KontaktVisitenkarte-|\/visitenkarte-|visitenkarteBild-|ocrEngine-|\/ocr\//;
  const notiz = { id: 'n1', type: 'note', position: { x: 100, y: 100 }, width: 220, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Hallo' }] } };
  const g = await geraet({ stand: standMit([notiz]) });
  pruefe('I1 ohne Kontakt lädt der Start nichts von der Visitenkarte', !g.skripte.some((u) => SCHWER.test(u) || /KontaktCard-/.test(u)), g.skripte.filter((u) => SCHWER.test(u)));
  await g.ctx.close();
  const h = await geraet({ stand: standMit([kontakt('k9', 100, 100, { name: 'Paul Schuster' })]) });
  pruefe('I2 ein Kontakt ohne Visitenkarte lädt weder Bildbearbeitung noch Texterkennung', !h.skripte.some((u) => SCHWER.test(u)), h.skripte.filter((u) => SCHWER.test(u)));
  await h.ctx.close();
}
pruefe('I3 keine Anfrage ins Netz (außer dem nachgebauten Konto und der KI-Attrappe)', fremd.length === 0, fremd.slice(0, 5));
if (will('A')) pruefe('I4 die Sprachdaten der Texterkennung kommen vom eigenen Server (dist/ocr)', ocrAnfragen.some((u) => /traineddata/.test(u)), ocrAnfragen.slice(0, 3));
pruefe('I5 keine Seitenfehler', seitenFehler.length === 0, seitenFehler);

if (geraetA) await geraetA.ctx.close().catch(() => {});
await browser.close(); app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
