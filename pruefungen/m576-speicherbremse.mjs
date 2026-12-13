/**
 * M576 — Speicherbremse misst, was wirklich im localStorage liegt.
 *
 * Gemeldet: Beim Anhängen eines Fotos als Visitenkarte (M575) kam IMMER „Speicher fast voll – die Visitenkarte passt
 * nicht mehr ins Board." — der Besitzer hat viele Boards mit vielen Bildern. Ursache: canEmbed (lib/nodes.ts) rechnete
 * alle Boards samt Bildern im Arbeitsspeicher gegen 4 Mio. Zeichen, obwohl seit M532 jedes große Bild in der
 * Geräte-Ablage (IndexedDB) liegt und im localStorage nur ein Verweis steht.
 *
 * Der Stand wird hier so angelegt, wie er beim Besitzer liegt: Bilder in der Ablage, Verweise im localStorage.
 *
 *   A  Visitenkarte bei 5 Mio. Zeichen Bildern (auf vier anderen Boards): angehängt, kein Hinweis „Speicher fast
 *      voll", im localStorage nur Verweise, nach dem Neuladen ist das Bild da. (Vor M576 rot: A1/A2.)
 *   B  Ein Bild einfügen (Strg+V) bei demselben Stand: es wird eine Bild-Karte, keine Datei-Karte.
 *   C  Ohne Ablage bleibt die strenge Rechnung: ist der localStorage wirklich fast voll (viel Text) — Hinweis „Browser-
 *      Speicher fast voll"; ohne IndexedDB zählen Bilder voll mit.
 *   D  Zweite Grenze: Das Board selbst (wie es durch den Abgleich reist) ist über 5 Mio. Zeichen — Visitenkarte und
 *      eingefügtes Bild sagen „zu groß für den Abgleich", das Bild wird Datei-Karte; ein anderes Board nimmt Bilder.
 *   E  Konto (nachgebaut wie m575): Die Visitenkarte geht mit dem ganzen Bild ins Konto und kommt bei Gerät B an.
 *
 * Aufruf: `node pruefungen/m576-speicherbremse.mjs [A] [B] …`
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import { KARTEN, karteBild } from './daten/visitenkarten.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5576 + Number(process.env.PN_PORT_VERSATZ || 0);
const ICH = `http://localhost:${PORT}`;
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);

const app = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  // Leere Seite derselben Herkunft: legt Ablage und Stand an, bevor die App startet
  if (u === '/saat') { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<!doctype html><title>saat</title>'); return; }
  let f = path.join(DIST, u === '/' ? 'index.html' : u.slice(1));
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

// ---------- Bilder und Verweise (wie store/ablage.ts) ----------
function streu(s, seed) {
  let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
const verweis = (s) => `pixinotes-ablage:${streu(s, 1).toString(36)}-${streu(s, 7).toString(36)}-${s.length}`;
// Ein echtes 1×1-PNG; dahinter Zufallsbytes, damit jedes Bild anders ist und die gewünschte Größe hat
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const bild = (zeichen) => `data:image/png;base64,${Buffer.concat([PNG, randomBytes(Math.ceil((zeichen - 22) * 3 / 4) - PNG.length)]).toString('base64')}`;
const bildKarte = (id, src, x, y) => ({ id, type: 'image', position: { x, y }, width: 240, height: 180, data: { src, name: `${id}.png` } });
const kontakt = (id, x, y, data = {}) => ({ id, type: 'kontakt', position: { x, y }, width: 320, data: { name: '', telefone: [], emails: [], ...data } });
const notiz = (id, text) => ({ id, type: 'note', position: { x: 0, y: 0 }, width: 300, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
/**
 * Stand mit Bildern: `aufBoard` Bilder dieser Größe auf dem aktiven Board b1 (neben dem Kontakt), `andere` je weiteres
 * Board eine Liste. Liefert den Stand (mit Verweisen, wie er im localStorage liegt), den Stand mit Bildern (für das
 * Konto) und die Ablage-Einträge.
 */
function standMitBildern({ aufBoard = [], andere = [], mehrB1 = [] }) {
  const ablage = {};
  const mitVerweis = (n) => { if (n.type !== 'image') return n; const v = verweis(n.data.src); ablage[v] = n.data.src; return { ...n, data: { ...n.data, src: v } }; };
  const b1 = brett('b1', 'Kontakte', [kontakt('k1', 120, 100), ...mehrB1, ...aufBoard.map((z, i) => bildKarte(`bb${i}`, bild(z), 600 + (i % 5) * 260, 100 + Math.floor(i / 5) * 200))]);
  const weitere = andere.map((liste, j) => brett(`b${j + 2}`, `Bilder ${j + 1}`, liste.map((z, i) => bildKarte(`b${j + 2}i${i}`, bild(z), (i % 5) * 260, Math.floor(i / 5) * 200))));
  const boards = [b1, ...weitere];
  const rahmen = (bs) => ({ boards: bs, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: bs.map((b) => b.id) }] }], activeId: 'b1', view: 'board', fangLinien: false, gridSnap: false });
  return { gespeichert: rahmen(boards.map((b) => ({ ...b, nodes: b.nodes.map(mitVerweis) }))), voll: rahmen(boards), ablage };
}
const bilderZeichen = (st) => st.boards.reduce((a, b) => a + b.nodes.reduce((x, n) => x + (n.type === 'image' ? n.data.src.length : 0), 0), 0);

// ---------- Nachgebautes Supabase (aus m575) ----------
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const sb = { nutzer: new Map(), tokens: new Map(), refresh: new Map(), zeilen: new Map(), sockets: [], objekte: new Map(), n: 0 };
const patchAuf = (b, p) => {
  for (const art of ['nodes', 'edges', 'drawings', 'comments']) {
    const t = p[art]; if (!t) continue;
    const set = new Map((t.set ?? []).map((o) => [o.id, o])); const del = new Set(t.del ?? []);
    const neu = [];
    for (const o of b[art] ?? []) { if (del.has(o.id)) continue; if (set.has(o.id)) { neu.push(set.get(o.id)); set.delete(o.id); } else neu.push(o); }
    for (const o of set.values()) if (!del.has(o.id)) neu.push(o);
    b[art] = neu;
  }
  return b;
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
/** Größte Zeile, die der nachgebaute Server je bekam — die echte Tabelle nimmt höchstens 6 MiB Zeichen (konto_dateien_groesse) */
let groessteZeile = 0;
const schreib = (uid, name, inhalt, mime, groesse) => {
  groessteZeile = Math.max(groessteZeile, inhalt.length);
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
const seitenFehler = [];
/**
 * Ein Gerät mit vorbereitetem Stand. `ablage`: Einträge, die schon in der Geräte-Ablage liegen (so liegt es beim
 * Besitzer: Verweise im localStorage, Bilder in der IndexedDB). `ohneIdb`: Die IndexedDB lässt sich nicht öffnen.
 */
async function geraet({ stand = null, ablage = {}, ohneIdb = false, konto = false, fehlerZaehlen = true }) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  if (konto) await dienste(ctx);
  const P = await ctx.newPage();
  const g = { ctx, P, toasts: [], fehler: [] };
  P.on('pageerror', (e) => { g.fehler.push(e.message); if (fehlerZaehlen) seitenFehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  await P.exposeFunction('__m576Toast', (text) => { g.toasts.push(text); });
  await P.goto(`${ICH}/saat`);
  await P.evaluate(async ({ st, ab, sbx }) => {
    if (Object.keys(ab).length) {
      const d = await new Promise((ok, nein) => { const r = indexedDB.open('pixinotes-sync', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
      await new Promise((ok) => { const tx = d.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(ab)) tx.objectStore('kv').put(v, k); tx.oncomplete = ok; });
      d.close();
    }
    localStorage.setItem('pixinotes-onboarded', '1');
    if (sbx) localStorage.setItem('pixinotes-supabase', JSON.stringify(sbx));
    if (st) localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, ab: ablage, sbx: konto ? { url: SB_URL, key: SB_KEY } : null });
  if (ohneIdb) {
    // Wie ein Browser, der die IndexedDB sperrt (ältere private Fenster): jedes Öffnen scheitert
    await ctx.addInitScript(() => {
      IDBFactory.prototype.open = function open() { throw new DOMException('IndexedDB gesperrt', 'InvalidStateError'); };
    });
  }
  await ladeApp(g);
  return g;
}
async function ladeApp(g, neu = false) {
  if (neu) await g.P.reload({ waitUntil: 'networkidle' }); else await g.P.goto(`${ICH}/`, { waitUntil: 'networkidle' });
  await g.P.waitForSelector('.react-flow', { timeout: 30000 });
  await g.P.evaluate(() => {
    const gesehen = new WeakSet(); let letzter = '';
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('.toast.show')) {
        const t = el.textContent ?? '';
        if (gesehen.has(el) && t === letzter) continue;
        gesehen.add(el); letzter = t;
        setTimeout(() => window.__m576Toast(t), 30);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  });
  await g.P.waitForTimeout(600);
}
const rohText = (P) => P.evaluate(() => localStorage.getItem('pixinotes-board') ?? '');
const knoten = async (P, board = 'b1') => (JSON.parse(await rohText(P) || '{}').state?.boards ?? []).find((b) => b.id === board)?.nodes ?? [];
const daten = async (P, id, board = 'b1') => (await knoten(P, board)).find((n) => n.id === id)?.data ?? null;
const grosseDaten = (text) => (text.match(/"data:[^"]{10000,}"/g) ?? []).length;
const karteSel = (id) => `.react-flow__node[data-id="${id}"]`;
const gezeigtesBild = (P, id) => P.evaluate((s) => document.querySelector(`${s} .kontakt-vk .vk-bild img`)?.getAttribute('src') ?? '', karteSel(id));
const VOLL = /Speicher fast voll/;
const ZU_GROSS = /zu groß für den Abgleich/;

/** Ein Bild auf die Kontakt-Karte ziehen (wie m575) */
const ziehen = (P, id, url) => P.evaluate(([s, src]) => {
  const [kopf, b64] = src.split(',');
  const typ = /data:([^;]+)/.exec(kopf)[1];
  const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([b], 'visitenkarte', { type: typ }));
  const el = document.querySelector(`${s} .kontakt-seiten`);
  el.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [karteSel(id), url]);
/** Ein Bild per Strg+V aufs Board (Zwischenablage mit Datei) */
const einfuegen = (P, url) => P.evaluate((src) => {
  const [kopf, b64] = src.split(',');
  const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([b], 'foto.png', { type: /data:([^;]+)/.exec(kopf)[1] }));
  (document.activeElement && document.activeElement !== document.body ? document.activeElement : document).blur?.();
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, url);
/** Wurde die Visitenkarte angenommen (oder kam ein Hinweis, dass sie nicht passt)? */
async function anhaengenErgebnis(g, id) {
  await warteBis(async () => !!(await daten(g.P, id))?.karteVorne || g.toasts.some((t) => VOLL.test(t) || ZU_GROSS.test(t)), 30000);
  await g.P.waitForTimeout(500);
  return { karte: (await daten(g.P, id))?.karteVorne ?? null, toasts: [...g.toasts] };
}

const VISITENKARTE = await karteBild(browser, KARTEN[0]);
const MIO = 1_000_000;

// ══ A: Visitenkarte bei 5 Mio. Zeichen Bildern ═══════════════════════════════
if (will('A')) {
  console.log('\n════ A: Visitenkarte, 5 Mio. Zeichen Bilder auf vier anderen Boards ════');
  const s = standMitBildern({ andere: [0, 1, 2, 3].map(() => Array(5).fill(250_000)) });
  console.log(`    Bilder im Stand: ${(bilderZeichen(s.voll) / MIO).toFixed(2)} Mio. Zeichen · localStorage beim Start: ${(JSON.stringify(s.gespeichert).length / 1000).toFixed(0)} k Zeichen`);
  const g = await geraet({ stand: s.gespeichert, ablage: s.ablage });
  await ziehen(g.P, 'k1', VISITENKARTE);
  const r = await anhaengenErgebnis(g, 'k1');
  pruefe('A1 kein Hinweis „Speicher fast voll" (der localStorage trägt nur Verweise)', !r.toasts.some((t) => VOLL.test(t) || ZU_GROSS.test(t)), r.toasts);
  pruefe('A2 die Visitenkarte hängt am Kontakt', !!r.karte, r.toasts);
  await warteBis(async () => grosseDaten(await rohText(g.P)) === 0 && (await rohText(g.P)).includes('"karteVorne":"pixinotes-ablage:'), 20000);
  const roh = await rohText(g.P);
  pruefe('A3 im localStorage stehen nur Verweise (keine große data-URL), auch für die Visitenkarte', grosseDaten(roh) === 0 && roh.includes('"karteVorne":"pixinotes-ablage:'), `${grosseDaten(roh)} große data-URLs`);
  pruefe('A4 der gespeicherte Stand bleibt klein (unter 0,5 Mio. Zeichen)', roh.length < 500_000, String(roh.length));
  const vorher = await gezeigtesBild(g.P, 'k1');
  await ladeApp(g, true);
  const nachher = await warteBis(async () => (await gezeigtesBild(g.P, 'k1')).startsWith('data:image/'), 20000);
  pruefe('A5 nach dem Neuladen zeigt der Kontakt dieselbe Visitenkarte', nachher && (!vorher || (await gezeigtesBild(g.P, 'k1')) === vorher), (await gezeigtesBild(g.P, 'k1')).slice(0, 40));
  // Bilder der anderen Boards sind unberührt da
  const b2 = await knoten(g.P, 'b2');
  pruefe('A6 die Bilder der anderen Boards stehen weiter als Verweis im Stand', b2.length === 5 && b2.every((n) => /^pixinotes-ablage:/.test(n.data.src)));
  await g.ctx.close();
}

// ══ B: Bild einfügen bei demselben Stand ═════════════════════════════════════
if (will('B')) {
  console.log('\n════ B: Bild einfügen (Strg+V), 5 Mio. Zeichen Bilder im Stand ════');
  const s = standMitBildern({ andere: [0, 1, 2, 3].map(() => Array(5).fill(250_000)) });
  const g = await geraet({ stand: s.gespeichert, ablage: s.ablage });
  const vorher = (await knoten(g.P)).length;
  await g.P.mouse.click(1300, 820); await g.P.waitForTimeout(200);
  await einfuegen(g.P, bild(120_000));
  await warteBis(async () => (await knoten(g.P)).length > vorher, 15000);
  const neu = (await knoten(g.P)).slice(vorher);
  pruefe('B1 das eingefügte Bild wird eine Bild-Karte (nicht Datei-Karte in der Geräte-Ablage)', neu.length === 1 && neu[0].type === 'image', neu.map((n) => n.type));
  pruefe('B2 kein Hinweis „Speicher fast voll"', !g.toasts.some((t) => VOLL.test(t)), g.toasts);
  await g.ctx.close();
}

// ══ C: Ohne Ablage bleibt die strenge Rechnung ═══════════════════════════════
if (will('C')) {
  console.log('\n════ C: localStorage wirklich fast voll · ohne IndexedDB ════');
  // C1: viel Text (der bleibt im localStorage, auch mit Ablage) — wie m303/m392, nur mit Visitenkarte. Das Budget sind
  // 4 Mio. Zeichen; ein neues Bild kostet mit Ablage nur seinen Verweis, also muss der Text das Budget ganz füllen.
  const s = standMitBildern({});
  s.gespeichert.boards.push(brett('b9', 'Ballast', [notiz('n9', 'x'.repeat(4_000_000))]));
  s.gespeichert.spaces[0].projects[0].boardIds.push('b9');
  const g = await geraet({ stand: s.gespeichert });
  await ziehen(g.P, 'k1', VISITENKARTE);
  const r = await anhaengenErgebnis(g, 'k1');
  pruefe('C1 viel Text im localStorage: Hinweis „Browser-Speicher fast voll" mit Ausweg', !r.karte && r.toasts.some((t) => /Browser-Speicher fast voll/.test(t) && /Alles sichern/.test(t)), r.toasts);
  await g.ctx.close();
  // C2: keine IndexedDB — dann liegen Bilder im localStorage und zählen voll mit
  const s2 = standMitBildern({ andere: [Array(16).fill(247_000)] });
  const h = await geraet({ stand: s2.voll, ohneIdb: true, fehlerZaehlen: false });
  await ziehen(h.P, 'k1', VISITENKARTE);
  const r2 = await anhaengenErgebnis(h, 'k1');
  pruefe('C2 ohne IndexedDB (3,95 Mio. Zeichen Bilder im localStorage): die Visitenkarte wird abgewiesen, Hinweis „Speicher fast voll"', !r2.karte && r2.toasts.some((t) => VOLL.test(t)), r2.toasts);
  await h.ctx.close();
  // C3: ohne IndexedDB, aber Platz: angenommen
  const s3 = standMitBildern({ andere: [Array(4).fill(250_000)] });
  const k = await geraet({ stand: s3.voll, ohneIdb: true, fehlerZaehlen: false });
  await ziehen(k.P, 'k1', VISITENKARTE);
  const r3 = await anhaengenErgebnis(k, 'k1');
  pruefe('C3 ohne IndexedDB mit Platz: die Visitenkarte hängt an', !!r3.karte && !r3.toasts.some((t) => VOLL.test(t)), r3.toasts);
  await k.ctx.close();
}

// ══ D: Das Board ist zu groß für den Abgleich ════════════════════════════════
if (will('D')) {
  console.log('\n════ D: zweite Grenze — Board über 5 Mio. Zeichen ════');
  const s = standMitBildern({ aufBoard: Array(20).fill(248_000), andere: [[]] });
  const g = await geraet({ stand: s.gespeichert, ablage: s.ablage });
  await ziehen(g.P, 'k1', VISITENKARTE);
  const r = await anhaengenErgebnis(g, 'k1');
  pruefe('D1 Visitenkarte auf einem Board mit 4,96 Mio. Zeichen Bildern: Hinweis „zu groß für den Abgleich" (nicht „Speicher fast voll")', !r.karte && r.toasts.some((t) => ZU_GROSS.test(t)) && !r.toasts.some((t) => VOLL.test(t)), r.toasts);
  const vorher = (await knoten(g.P)).length;
  await g.P.mouse.click(1300, 820); await g.P.waitForTimeout(200);
  await einfuegen(g.P, bild(120_000));
  await warteBis(async () => (await knoten(g.P)).length > vorher, 15000);
  const neu = (await knoten(g.P)).slice(vorher);
  await warteBis(async () => g.toasts.some((t) => ZU_GROSS.test(t) && /Geräte-Ablage/.test(t)), 5000);
  pruefe('D2 ein eingefügtes Bild wird dort Datei-Karte in der Geräte-Ablage, der Hinweis nennt den Grund', neu.length === 1 && neu[0].type === 'file' && g.toasts.some((t) => ZU_GROSS.test(t) && /Geräte-Ablage/.test(t)), [neu.map((n) => n.type), g.toasts]);
  // Auf einem anderen Board geht es
  await g.P.locator('.tabs.spalte .side-board', { hasText: 'Bilder 1' }).first().click();
  await g.P.waitForTimeout(800);
  const v2 = (await knoten(g.P, 'b2')).length;
  await g.P.mouse.click(1300, 820); await g.P.waitForTimeout(200);
  await einfuegen(g.P, bild(120_000));
  await warteBis(async () => (await knoten(g.P, 'b2')).length > v2, 15000);
  const neu2 = (await knoten(g.P, 'b2')).slice(v2);
  pruefe('D3 auf einem anderen Board wird dasselbe Bild eine Bild-Karte', neu2.length === 1 && neu2[0].type === 'image', neu2.map((n) => n.type));
  await g.ctx.close();
}

// ══ E: Konto — Visitenkarte reist mit dem ganzen Bild ════════════════════════
if (will('E')) {
  console.log('\n════ E: Konto (nachgebaut) — zweites Gerät ════');
  const s = standMitBildern({ andere: [0, 1, 2, 3].map(() => Array(5).fill(250_000)) });
  const A = await geraet({ stand: s.gespeichert, ablage: s.ablage, konto: true });
  await anmelden(A.P, 'anna@example.de', 'geheim123', true);
  const uid = sb.nutzer.get('anna@example.de')?.id ?? '';
  await warteBis(() => !!zeile(uid, 'board-b1.json') && !!zeile(uid, 'board-b5.json'), 40000);
  const b2 = JSON.parse(zeile(uid, 'board-b2.json')?.inhalt ?? '{}');
  pruefe('E1 die Bilder gehen mit ihrem Inhalt ins Konto (keine Verweise)', (b2.nodes ?? []).length === 5 && b2.nodes.every((n) => n.data.src.startsWith('data:image/png')));
  await ziehen(A.P, 'k1', VISITENKARTE);
  const r = await anhaengenErgebnis(A, 'k1');
  pruefe('E2 die Visitenkarte hängt an (kein „Speicher fast voll")', !!r.karte && !r.toasts.some((t) => VOLL.test(t) || ZU_GROSS.test(t)), r.toasts);
  const imKonto = await warteBis(() => (JSON.parse(zeile(uid, 'board-b1.json')?.inhalt ?? '{}').nodes ?? []).some((n) => n.id === 'k1' && String(n.data?.karteVorne ?? '').startsWith('data:image/')), 40000);
  pruefe('E3 im Konto liegt die Visitenkarte als ganzes Bild', imKonto);
  pruefe('E4 keine Konto-Zeile über 6 MiB Zeichen (Grenze der Tabelle)', groessteZeile <= 6 * 1024 * 1024, String(groessteZeile));
  const B = await geraet({ konto: true, stand: { boards: [brett('leer1', 'Neu', [])], spaces: [{ id: 'sl', name: 'Privat', projects: [{ id: 'pl', name: 'Eigenes', boardIds: ['leer1'] }] }], activeId: 'leer1', view: 'board' } });
  await anmelden(B.P, 'anna@example.de', 'geheim123', false);
  await warteBis(async () => (await B.P.locator('.tabs.spalte .side-board', { hasText: 'Kontakte' }).count()) > 0, 40000);
  await B.P.locator('.tabs.spalte .side-board', { hasText: 'Kontakte' }).first().click();
  await B.P.waitForTimeout(800);
  const da = await warteBis(async () => (await gezeigtesBild(B.P, 'k1')).startsWith('data:image/'), 30000);
  pruefe('E5 Gerät B zeigt den Kontakt mit der Visitenkarte', da);
  const rohB = await rohText(B.P);
  await warteBis(async () => grosseDaten(await rohText(B.P)) === 0, 20000);
  pruefe('E6 bei B liegen die Bilder im Datei-Speicher, nicht im localStorage', grosseDaten(await rohText(B.P)) === 0, `${grosseDaten(rohB)} → ${grosseDaten(await rohText(B.P))}`);
  await A.ctx.close(); await B.ctx.close();
}

pruefe('Z1 keine Seitenfehler', seitenFehler.length === 0, seitenFehler);
await browser.close();
app.close();
console.log(`\n${ok} grün, ${bad} rot`);
process.exit(bad ? 1 : 0);
