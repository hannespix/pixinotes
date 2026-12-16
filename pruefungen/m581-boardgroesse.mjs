/**
 * M581 — Ein Board über der Grenze des Kontos hält den Abgleich der anderen nicht mehr auf.
 *
 * Die Tabelle des PixiNotes-Kontos nimmt je Board-Zeile höchstens 6 MiB Zeichen (konto_dateien_groesse), und
 * konto_schreiben schreibt alle geänderten Boards eines Zugs in EINER Transaktion. Die Speicherbremse (M576) hält
 * Bilder beim Einbetten unter 5 Mio. Zeichen je Board — über Abgleich, Sicherung, Import kommt ein Board trotzdem
 * darüber. Bis M581 scheiterte dann der ganze Konto-Abgleich („Schreiben fehlgeschlagen (HTTP 400)"), auch die anderen
 * Boards blieben auf dem Gerät.
 *
 * Der nachgebaute Server prüft die Grenze wie die echte Tabelle: Eine Zeile über 6 MiB lässt den ganzen Zug scheitern.
 *
 *   A  Board mit 7,2 MB Bildern, das das Konto noch nicht kennt (kam über einen anderen Weg aufs Gerät): Anmelden lädt
 *      die übrigen Boards hoch, das große bleibt draußen (auch aus Reihe und Projekten der Umgebung), Band am Board,
 *      Hinweis; spätere Änderungen anderer Boards gleichen ab; nach dem Neuladen und nach einer Änderung eines
 *      zweiten Geräts ist das große Board vollständig da. „Größte Karten zeigen" wählt die Karten, löschen → das
 *      Board gleicht wieder ab, das Band geht, das zweite Gerät bekommt es.
 *   C  Board, das schon im Konto liegt, wird über eine Sicherung („ersetzen") zu groß: Im Konto bleibt die alte
 *      Fassung, hier die neue — auch nach einer Änderung eines zweiten Geräts an diesem Board (Zusammenführung).
 *   M  MCP-Server: vor konto_schreiben dieselbe Grenze, klare Meldung statt „HTTP 400", nichts geschrieben; Hochladen
 *      bettet nur unter der Grenze ein.
 *
 * Aufruf: `node pruefungen/m581-boardgroesse.mjs [A] [C] [M]`
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5581 + Number(process.env.PN_PORT_VERSATZ || 0);
const ICH = `http://localhost:${PORT}`;
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (x) => NUR.length === 0 || NUR.includes(x);
const GRENZE = 6 * 1024 * 1024;

const app = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  if (u === '/saat') { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<!doctype html><title>saat</title>'); return; }
  let f = path.join(DIST, u === '/' ? 'index.html' : u.slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info.slice(0, 600) : JSON.stringify(info).slice(0, 600)}`); }
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteBis(fn, ms = 30000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await warte(250); }
  return fn();
}

// ---------- Bilder und Verweise (wie store/ablage.ts, aus m576) ----------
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
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const bild = (zeichen) => `data:image/png;base64,${Buffer.concat([PNG, randomBytes(Math.ceil((zeichen - 22) * 3 / 4) - PNG.length)]).toString('base64')}`;
const bildKarte = (id, src, i) => ({ id, type: 'image', position: { x: (i % 6) * 260, y: Math.floor(i / 6) * 200 }, width: 240, height: 180, data: { src, name: `${id}.png` } });
const notiz = (id, text, x = 0, y = 0) => ({ id, type: 'note', position: { x, y }, width: 300, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const bilderBoard = (id, name, anzahl, zeichen = 250_000) => brett(id, name, Array.from({ length: anzahl }, (_, i) => bildKarte(`${id}i${i}`, bild(zeichen), i)));
/** Stand → (im localStorage nur Verweise, Bilder in der Ablage) */
function alsGespeichert(boards, activeId = boards[0].id) {
  const ablage = {};
  const mitVerweis = (n) => { if (n.type !== 'image') return n; const v = verweis(n.data.src); ablage[v] = n.data.src; return { ...n, data: { ...n.data, src: v } }; };
  const st = {
    boards: boards.map((b) => ({ ...b, nodes: b.nodes.map(mitVerweis) })),
    spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }],
    activeId, view: 'board', fangLinien: false, gridSnap: false,
  };
  return { stand: st, ablage };
}

// ---------- Nachgebautes Supabase (aus m576) — mit der Grenze der echten Tabelle ----------
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const sb = { nutzer: new Map(), tokens: new Map(), refresh: new Map(), zeilen: new Map(), sockets: [], objekte: new Map(), n: 0, abgewiesen: 0 };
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
const ZU_GROSS_FEHLER = { code: '23514', message: 'new row for relation "konto_dateien" violates check constraint "konto_dateien_groesse"' };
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
      // M611: Große eingebettete Inhalte gingen sonst in den Dateispeicher und das Board wäre im Konto klein — diese
      // Reihe prüft die Grenze der Zeile. Ihr Server nimmt solche Objekte nicht („Bucket not found", wie ein Server
      // ohne eingerichteten Dateispeicher): Die App lässt die Inhalte dann im Board wie vor M611.
      if ((m === 'POST' || m === 'PUT') && /\/inhalt-/.test(t[1])) return json(route, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' });
      if (m === 'POST' || m === 'PUT') { sb.objekte.set(t[1], { body: req.postDataBuffer() ?? Buffer.alloc(0), mime: req.headers()['content-type'] ?? 'application/octet-stream' }); return json(route, 200, { Key: `pixinotes/${t[1]}` }); }
      if (m === 'GET') { const o = sb.objekte.get(t[1]); return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : json(route, 400, { error: 'not found' }); }
      if (m === 'DELETE') { sb.objekte.delete(t[1]); return json(route, 200, {}); }
    }
    if (pfad.startsWith('/storage/v1/')) return json(route, 200, []);
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body(); const alt = zeile(uid, 'umgebung.json'); const wenn = b.p_wenn_version;
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) return json(route, 400, { code: 'P0001', message: 'vorbedingung' });
      // Wie die echte Tabelle: eine Zeile über 6 MiB → der ganze Zug (eine Transaktion) scheitert, nichts wird geschrieben
      if ((b.p_dateien ?? []).some((d) => String(d.inhalt ?? '').length > GRENZE)) { sb.abgewiesen += 1; return json(route, 400, ZU_GROSS_FEHLER); }
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime ?? 'application/json', d.groesse ?? 0);
      return json(route, 200, schreib(uid, 'umgebung.json', b.p_umgebung, 'application/json', String(b.p_umgebung ?? '').length).version);
    }
    if (pfad === '/rest/v1/rpc/board_aendern' && m === 'POST') {
      const b = body(); const p = b.p_patch ?? {}; const name = `board-${b.p_board_id}.json`;
      const z = zeile(b.p_besitzer, name);
      if (b.p_besitzer !== uid || !z) return json(route, 400, { code: 'P0002', message: 'kein board' });
      const text = JSON.stringify(patchAuf(JSON.parse(z.inhalt), p));
      if (text.length > GRENZE) { sb.abgewiesen += 1; return json(route, 400, ZU_GROSS_FEHLER); }
      const vor = z.version;
      const neu = schreib(uid, name, text, 'application/json', 0);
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
  await warteBis(async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 20000);
  await P.waitForTimeout(400);
  await P.keyboard.press('Escape'); await P.waitForTimeout(500);
}

// ---------- Geräte ----------
const seitenFehler = [];
let browser;
async function geraet({ stand = null, ablage = {} }) {
  const ctx = await browser.newContext({ locale: 'de-DE', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await dienste(ctx);
  const P = await ctx.newPage();
  const g = { ctx, P, toasts: [] };
  P.on('pageerror', (e) => { seitenFehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  await P.exposeFunction('__m581Toast', (text) => { g.toasts.push(text); });
  await P.goto(`${ICH}/saat`);
  await P.evaluate(async ({ st, ab, sbx }) => {
    if (Object.keys(ab).length) {
      const d = await new Promise((ok, nein) => { const r = indexedDB.open('pixinotes-sync', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
      await new Promise((ok) => { const tx = d.transaction('kv', 'readwrite'); for (const [k, v] of Object.entries(ab)) tx.objectStore('kv').put(v, k); tx.oncomplete = ok; });
      d.close();
    }
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-supabase', JSON.stringify(sbx));
    if (st) localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, ab: ablage, sbx: { url: SB_URL, key: SB_KEY } });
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
        setTimeout(() => window.__m581Toast(t), 30);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  });
  await g.P.waitForTimeout(600);
}
const rohStand = async (P) => JSON.parse(await P.evaluate(() => localStorage.getItem('pixinotes-board') ?? '{}')).state ?? {};
const knoten = async (P, board) => ((await rohStand(P)).boards ?? []).find((b) => b.id === board)?.nodes ?? [];
const boardIds = async (P) => ((await rohStand(P)).boards ?? []).map((b) => b.id);
const imProjekt = async (P, id) => ((await rohStand(P)).spaces ?? []).some((s) => s.projects.some((p) => p.boardIds.includes(id)));
const serverBoard = (uid, id) => { const z = zeile(uid, `board-${id}.json`); return z ? JSON.parse(z.inhalt) : null; };
const serverUmgebung = (uid) => JSON.parse(zeile(uid, 'umgebung.json')?.inhalt ?? '{}');
const band = (P) => P.locator('[data-taste="zu-gross-band"]');
const boardOeffnen = async (P, name) => { await P.locator('.tabs.spalte .side-board', { hasText: name }).first().click(); await P.waitForTimeout(700); };
/** Ein Bild per Strg+V aufs Board (aus m576) */
const einfuegen = (P, url) => P.evaluate((src) => {
  const [kopf, b64] = src.split(',');
  const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const dt = new DataTransfer(); dt.items.add(new File([b], 'foto.png', { type: /data:([^;]+)/.exec(kopf)[1] }));
  (document.activeElement && document.activeElement !== document.body ? document.activeElement : document).blur?.();
  window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, url);
async function bildEinfuegen(g, board) {
  const vorher = (await knoten(g.P, board)).length;
  await g.P.mouse.click(1300, 820); await g.P.waitForTimeout(200);
  await einfuegen(g.P, bild(20_000));
  await warteBis(async () => (await knoten(g.P, board)).length > vorher, 15000);
  const neu = (await knoten(g.P, board)).slice(vorher);
  return neu[0]?.id ?? null;
}
const ZU_GROSS_HINWEIS = /zu groß für den Abgleich/;

app.listen(PORT);
await new Promise((x) => app.once('listening', x));
browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

// ══ A: Ein Board, das das Konto noch nicht kennt, ist zu groß ══════════════════
if (will('A')) {
  console.log('\n════ A: neues Board mit 7,2 MB Bildern — die anderen gleichen ab ════');
  const gross = bilderBoard('b2', 'Fotoalbum', 30);   // 30 × 250 000 Zeichen ≈ 7,2 MiB
  const { stand, ablage } = alsGespeichert([brett('b1', 'Planung', [notiz('n1', 'Hallo')]), gross, brett('b3', 'Ideen', [notiz('n3', 'Idee')])], 'b1');
  const A = await geraet({ stand, ablage });
  await anmelden(A.P, 'anna@example.de', 'geheim123', true);
  const uid = sb.nutzer.get('anna@example.de')?.id ?? '';
  await warteBis(() => !!zeile(uid, 'board-b1.json') && !!zeile(uid, 'board-b3.json'), 40000);
  await warteBis(() => A.toasts.some((t) => ZU_GROSS_HINWEIS.test(t)), 15000);
  pruefe('A1 die übrigen Boards liegen im Konto, das große nicht; keine Zeile über 6 MiB, kein abgewiesener Zug',
    !!zeile(uid, 'board-b1.json') && !!zeile(uid, 'board-b3.json') && !zeile(uid, 'board-b2.json') && groessteZeile <= GRENZE && sb.abgewiesen === 0,
    { b1: !!zeile(uid, 'board-b1.json'), b2: !!zeile(uid, 'board-b2.json'), groessteZeile, abgewiesen: sb.abgewiesen });
  const u = serverUmgebung(uid);
  pruefe('A2 die Umgebung nennt das große Board nicht (weder Stempel noch Reihe noch Projekt)',
    !u.boards?.b2 && !(u.reihe ?? []).includes('b2') && !(u.spaces ?? []).some((s) => s.projects.some((p) => p.boardIds.includes('b2'))), u.reihe);
  pruefe('A3 ein Hinweis nennt das Board, seine Größe und die Grenze', A.toasts.some((t) => /Fotoalbum/.test(t) && ZU_GROSS_HINWEIS.test(t) && /7,\d MB/.test(t) && /Grenze 6 MB/.test(t) && /anderen Boards gleichen weiter ab/.test(t)), A.toasts);
  pruefe('A4 auf einem anderen Board kein Band', (await band(A.P).count()) === 0);
  await boardOeffnen(A.P, 'Fotoalbum');
  await warteBis(async () => (await band(A.P).count()) > 0, 10000);
  const bandText = (await band(A.P).count()) ? await band(A.P).innerText() : '';
  pruefe('A5 am großen Board steht das Band: zu groß, Größe, Grenze, bleibt nur auf diesem Gerät', /Zu groß für den Abgleich/.test(bandText) && /7,\d MB/.test(bandText) && /Grenze 6 MB/.test(bandText) && /nur auf diesem Gerät/.test(bandText), bandText);
  // Eine Änderung auf einem anderen Board geht hinaus
  await boardOeffnen(A.P, 'Planung');
  const neuId = await bildEinfuegen(A, 'b1');
  const angekommen = await warteBis(() => (serverBoard(uid, 'b1')?.nodes ?? []).some((n) => n.id === neuId), 30000);
  pruefe('A6 eine spätere Änderung auf einem anderen Board kommt im Konto an', !!neuId && angekommen && sb.abgewiesen === 0, { neuId, abgewiesen: sb.abgewiesen });
  // Neuladen: Das große Board ist ganz da, das Band kommt wieder
  await ladeApp(A, true);
  await boardOeffnen(A.P, 'Fotoalbum');
  await warteBis(async () => (await band(A.P).count()) > 0, 20000);
  pruefe('A7 nach dem Neuladen: alle 30 Bilder da, im Projekt, Band wieder da', (await knoten(A.P, 'b2')).length === 30 && await imProjekt(A.P, 'b2') && (await band(A.P).count()) > 0,
    { n: (await knoten(A.P, 'b2')).length, projekt: await imProjekt(A.P, 'b2') });
  // Zweites Gerät: bekommt die anderen Boards, ändert eins — Gerät A führt zusammen und verliert nichts
  const B = await geraet({ stand: { boards: [brett('leer1', 'Neu', [])], spaces: [{ id: 'sl', name: 'Privat', projects: [{ id: 'pl', name: 'Eigenes', boardIds: ['leer1'] }] }], activeId: 'leer1', view: 'board' } });
  await anmelden(B.P, 'anna@example.de', 'geheim123', false);
  await warteBis(async () => (await boardIds(B.P)).includes('b3'), 40000);
  pruefe('A8 Gerät B bekommt die anderen Boards (mit der neuen Karte), das große nicht, ohne Fehler',
    (await boardIds(B.P)).includes('b1') && !(await boardIds(B.P)).includes('b2') && (await knoten(B.P, 'b1')).some((n) => n.id === neuId) && !B.toasts.some((t) => /fehlgeschlagen/.test(t)), [await boardIds(B.P), B.toasts]);
  await boardOeffnen(B.P, 'Ideen');
  const vonB = await bildEinfuegen(B, 'b3');
  await warteBis(() => (serverBoard(uid, 'b3')?.nodes ?? []).some((n) => n.id === vonB), 30000);
  const beiA = await warteBis(async () => (await knoten(A.P, 'b3')).some((n) => n.id === vonB), 40000);
  pruefe('A9 die Änderung von B kommt bei A an — und das große Board bleibt bei A vollständig, im Projekt',
    beiA && (await knoten(A.P, 'b2')).length === 30 && await imProjekt(A.P, 'b2'), { beiA, n: (await knoten(A.P, 'b2')).length });
  // Beheben: größte Karten zeigen und löschen → das Board gleicht wieder ab
  await boardOeffnen(A.P, 'Fotoalbum');
  await warteBis(async () => (await band(A.P).count()) > 0, 20000);
  await A.P.locator('[data-taste="zu-gross-zeigen"]').click();
  await A.P.waitForTimeout(800);
  const gewaehlt = await A.P.locator('.react-flow__node.selected').count();
  // 30 Bilder zu je 250 002 Zeichen: 7,5 Mio., 1,2 Mio. über der Grenze → die fünf größten genügen
  pruefe('A10 „Größte Karten zeigen" wählt so viele Karten, wie über der Grenze liegen (hier 5), und sagt es', gewaehlt === 5 && A.toasts.some((t) => /Diese 5 Karten brauchen zusammen 1,2 MB/.test(t)), { gewaehlt, toasts: A.toasts.slice(-2) });
  const rest = 30 - gewaehlt;
  await A.P.keyboard.press('Delete');
  await warteBis(async () => (await knoten(A.P, 'b2')).length === rest, 10000);
  const hoch = await warteBis(() => (serverBoard(uid, 'b2')?.nodes ?? []).length === rest, 40000);
  await warteBis(async () => (await band(A.P).count()) === 0, 15000);
  pruefe('A11 nach dem Löschen geht das Board ins Konto, das Band ist weg, im Projekt der Umgebung', hoch && (await band(A.P).count()) === 0
    && serverUmgebung(uid).spaces.some((s) => s.projects.some((p) => p.boardIds.includes('b2'))) && groessteZeile <= GRENZE, { hoch, groessteZeile });
  const beiB = await warteBis(async () => (await knoten(B.P, 'b2')).length === rest, 40000);
  pruefe(`A12 Gerät B bekommt das Board mit allen ${rest} Bildern`, beiB, (await knoten(B.P, 'b2')).length);
  pruefe('A13 kein Zug wurde vom Konto abgewiesen', sb.abgewiesen === 0, String(sb.abgewiesen));
  await A.ctx.close(); await B.ctx.close();
}

// ══ C: Ein Board im Konto wird über eine Sicherung zu groß ═════════════════════
if (will('C')) {
  console.log('\n════ C: Board im Konto wird über eine Sicherung („ersetzen") zu groß ════');
  sb.zeilen.clear(); sb.abgewiesen = 0; groessteZeile = 0;
  const { stand, ablage } = alsGespeichert([brett('c1', 'Team', [notiz('m1', 'Alt')]), brett('c2', 'Galerie', [notiz('g1', 'Galerie alt')])], 'c1');
  const A = await geraet({ stand, ablage });
  await anmelden(A.P, 'carl@example.de', 'geheim123', true);
  const uid = sb.nutzer.get('carl@example.de')?.id ?? '';
  await warteBis(() => !!zeile(uid, 'board-c2.json'), 40000);
  // Sicherung (altes JSON-Format) mit derselben Kennung c2 und 30 Bildern, „ersetzen"
  const sicherung = path.join(os.tmpdir(), `pn-m581-${process.pid}.json`);
  const gross = bilderBoard('c2', 'Galerie', 30);
  gross.nodes.unshift(notiz('g1', 'Galerie alt'));
  writeFileSync(sicherung, JSON.stringify({ app: 'pixinotes-board', savedAt: new Date().toISOString(), board: gross }));
  await A.P.keyboard.press('Alt+e'); await A.P.waitForSelector('.einst');
  await einstBereich(A.P, 'Daten'); await A.P.waitForTimeout(300);
  await A.P.locator('.modal input[type="file"][accept*="json"]').first().setInputFiles(sicherung);
  await A.P.waitForSelector('[data-taste="sicherung-einspielen"]', { timeout: 15000 });
  await A.P.locator('[data-taste="sicherung-ersetzen"]').check();
  await A.P.locator('[data-taste="sicherung-einspielen"]').click();
  rmSync(sicherung, { force: true });
  await warteBis(async () => (await knoten(A.P, 'c2')).length === 31, 20000);
  await A.P.keyboard.press('Escape'); await A.P.waitForTimeout(400);
  await warteBis(() => A.toasts.some((t) => ZU_GROSS_HINWEIS.test(t) && /Galerie/.test(t)), 30000);
  pruefe('C1 im Konto bleibt die alte Fassung, Hinweis: Änderungen bleiben auf diesem Gerät', (serverBoard(uid, 'c2')?.nodes ?? []).length === 1
    && A.toasts.some((t) => /Galerie/.test(t) && /Änderungen daran bleiben auf diesem Gerät/.test(t)) && sb.abgewiesen === 0, { server: (serverBoard(uid, 'c2')?.nodes ?? []).length, toasts: A.toasts, abgewiesen: sb.abgewiesen });
  // Auch das Einspielen selbst legt die Bilder in die Geräte-Ablage (vorher: „Speicher voll", Stand nur im Ersatzspeicher)
  const roh = await A.P.evaluate(() => localStorage.getItem('pixinotes-board') ?? '');
  pruefe('C1b das Einspielen meldet nicht „Speicher voll", im localStorage stehen nur Verweise', !A.toasts.some((t) => /Speicher voll/.test(t)) && !/"data:[^"]{10000,}"/.test(roh) && roh.length < 500_000,
    { toasts: A.toasts.filter((t) => /Speicher/.test(t)), laenge: roh.length });
  const vorher = zeile(uid, 'umgebung.json')?.version;
  await boardOeffnen(A.P, 'Team');
  const neuId = await bildEinfuegen(A, 'c1');
  const da = await warteBis(() => (serverBoard(uid, 'c1')?.nodes ?? []).some((n) => n.id === neuId), 30000);
  pruefe('C2 eine Änderung an einem anderen Board kommt an', da && zeile(uid, 'umgebung.json')?.version > vorher && sb.abgewiesen === 0);
  await boardOeffnen(A.P, 'Galerie');
  await warteBis(async () => (await band(A.P).count()) > 0, 20000);
  pruefe('C3 am Board steht: Änderungen bleiben auf diesem Gerät', /Änderungen bleiben auf diesem Gerät/.test(await band(A.P).innerText().catch(() => '')));
  // Zweites Gerät ändert die alte Fassung im Konto — A führt zusammen und behält seine Bilder
  const B = await geraet({ stand: { boards: [brett('leer1', 'Neu', [])], spaces: [{ id: 'sl', name: 'Privat', projects: [{ id: 'pl', name: 'Eigenes', boardIds: ['leer1'] }] }], activeId: 'leer1', view: 'board' } });
  await anmelden(B.P, 'carl@example.de', 'geheim123', false);
  await warteBis(async () => (await boardIds(B.P)).includes('c2'), 40000);
  await boardOeffnen(B.P, 'Galerie');
  const vonB = await bildEinfuegen(B, 'c2');
  await warteBis(() => (serverBoard(uid, 'c2')?.nodes ?? []).some((n) => n.id === vonB), 30000);
  const beiA = await warteBis(async () => (await knoten(A.P, 'c2')).some((n) => n.id === vonB), 40000);
  const nA = await knoten(A.P, 'c2');
  pruefe('C4 die Karte von B kommt bei A an, A behält alle 30 Bilder der Sicherung (nichts von der alten Fassung überschrieben)',
    beiA && nA.filter((n) => /^c2i/.test(n.id)).length === 30, { beiA, n: nA.length });
  await ladeApp(A, true);
  await warteBis(async () => (await knoten(A.P, 'c2')).length >= 32, 20000);
  pruefe('C5 nach dem Neuladen: dasselbe', (await knoten(A.P, 'c2')).filter((n) => /^c2i/.test(n.id)).length === 30 && (await knoten(A.P, 'c2')).some((n) => n.id === vonB));
  pruefe('C6 kein Zug wurde vom Konto abgewiesen, keine Zeile über 6 MiB', sb.abgewiesen === 0 && groessteZeile <= GRENZE, { abgewiesen: sb.abgewiesen, groessteZeile });
  await A.ctx.close(); await B.ctx.close();
}

// ══ M: MCP-Server ═════════════════════════════════════════════════════════════
if (will('M')) {
  console.log('\n════ M: MCP-Server — Grenze vor konto_schreiben ════');
  const { build } = await import('esbuild');
  const datei = path.join(os.tmpdir(), `pn-m581-mcp-${process.pid}.mjs`);
  await build({ stdin: { contents: "export { kontoSpeicher } from './mcp/kontoSpeicher'; export { BOARD_EINBETTEN_MAX, BILD_EINBETTEN_MAX } from './mcp/hochladen'; export { KONTO_ZEILE_MAX } from './src/lib/abgleichGroesse';", resolveDir: __repo, loader: 'ts' }, outfile: datei, bundle: true, platform: 'neutral', format: 'esm', logLevel: 'error' });
  const mod = await import(new URL(`file://${datei}`).href);
  rmSync(datei, { force: true });
  const umgebung = { app: 'pixinotes', version: 1, savedAt: '2026-12-01T00:00:00Z', activeId: 'k1', spaces: [{ id: 's', name: 'S', projects: [{ id: 'p', name: 'P', boardIds: ['k1', 'k2'] }] }], reihe: ['k1', 'k2'], boards: { k1: 'a', k2: 'b' }, dateien: {} };
  const zeilenM = new Map([['umgebung.json', { inhalt: JSON.stringify(umgebung), version: 3 }], ['board-k1.json', { inhalt: JSON.stringify(brett('k1', 'Klein', [])) }], ['board-k2.json', { inhalt: JSON.stringify(brett('k2', 'Riesig', [])) }]]);
  const aufrufe = [];
  const fetchM = async (u, init = {}) => {
    const url = new URL(String(u)); aufrufe.push(`${init.method ?? 'GET'} ${url.pathname}`);
    if (url.pathname === '/rest/v1/konto_dateien') {
      const name = /^eq\.(.+)$/.exec(url.searchParams.get('name') ?? '')?.[1];
      const liste = name ? [zeilenM.get(name)].filter(Boolean) : [...zeilenM.entries()].filter(([n]) => n.startsWith('board-')).map(([, z]) => z);
      return new Response(JSON.stringify(liste), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.pathname === '/rest/v1/rpc/konto_schreiben') {
      const b = JSON.parse(init.body);
      if ((b.p_dateien ?? []).some((d) => d.inhalt.length > GRENZE)) return new Response(JSON.stringify(ZU_GROSS_FEHLER), { status: 400 });
      return new Response('4', { status: 200 });
    }
    return new Response('[]', { status: 200 });
  };
  const sp = mod.kontoSpeicher({ url: 'https://mcp.test', key: 'k', anmeldung: { token: 't', userId: 'u' }, fetch: fetchM });
  const st = await sp.laden();
  const riesig = st.boards.find((b) => b.id === 'k2');
  riesig.nodes.push(...bilderBoard('k2', 'Riesig', 26).nodes);
  let meldung = '';
  try { await sp.sichern(st, new Set(['k2']), new Map()); } catch (e) { meldung = e.message; }
  pruefe('M1 zu großes Board: klare Meldung (Name, Größe, Grenze, Ausweg) statt „HTTP 400", nichts geschrieben',
    /„Riesig"/.test(meldung) && /zu groß für das PixiNotes-Konto/.test(meldung) && /Grenze 6 MB/.test(meldung) && /Datei-Karte/.test(meldung) && !aufrufe.some((a) => /konto_schreiben/.test(a)), { meldung, aufrufe });
  riesig.nodes.splice(0);
  meldung = '';
  try { await sp.sichern(st, new Set(['k2']), new Map()); } catch (e) { meldung = e.message; }
  pruefe('M2 darunter wird geschrieben', !meldung && aufrufe.some((a) => /konto_schreiben/.test(a)), meldung);
  pruefe('M3 Hochladen bettet nur unter der Grenze ein (BOARD_EINBETTEN_MAX + ein eingebettetes Bild < 6 MiB)',
    mod.KONTO_ZEILE_MAX === GRENZE && mod.BOARD_EINBETTEN_MAX + mod.BILD_EINBETTEN_MAX * 1.4 < GRENZE, [mod.BOARD_EINBETTEN_MAX, mod.BILD_EINBETTEN_MAX]);
}

pruefe('Z1 keine Seitenfehler', seitenFehler.length === 0, seitenFehler);
await browser.close();
app.close();
console.log(`\n${ok} grün, ${bad} rot`);
process.exit(bad ? 1 : 0);
