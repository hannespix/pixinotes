/**
 * M566 — HTML-App-Karten über die MCP-Schnittstelle: Ein verbundenes KI-Programm legt animierte Karten und kleine
 * Werkzeuge an und ändert sie (lokal über stdio und von außen über die Edge Function).
 *
 * Gewünscht: Eine KI von außen soll animierte Karten (Canvas, CSS-Animation) auf ein Board bringen. Der Besitzer hat
 * zugestimmt, dass ein verbundenes KI-Programm eigenen HTML- und Skript-Code auf seine Boards legt.
 *
 * Der Quelltext einer HTML-App steht nicht in der Karte: Er liegt als Anhang im Dateispeicher des Kontos
 * (datei-<Kennung>, genannt in der Umgebung) bzw. im Beipack der Sync-Datei — auf dem Weg, den auch die App nimmt.
 *
 * Gegen die Produktion läuft hier NICHTS. Supabase ist als echter HTTP-Server nachgebaut (Gerüst aus m565), dazu der
 * Dateispeicher (Gerüst aus m529). Gesprochen wird mit dem OFFIZIELLEN MCP-Client.
 *
 *   A  Die Schnittstelle (Kern der Edge Function, Konto): anlegen, lesen, ändern, umbenennen, Größe; wo der Quelltext
 *      liegt (Dateispeicher + Umgebung, nicht in der Karte); Grenzen und Ablehnungen; lange Quelltexte; Wiederholung
 *      nach einem gleichzeitigen Schreiben ohne verwaiste Datei.
 *   B  Mit der offenen App (Konto): Die Karte erscheint ohne Klick, ihr Skript läuft im abgeschotteten Rahmen
 *      (Animation zählt, kein Zugriff auf die App), eine gleich lange Änderung von außen kommt an; die App löscht den
 *      Quelltext beim eigenen Speichern nicht; ein zweites Gerät bekommt Karte und Quelltext.
 *   C  Der lokale Server (stdio) mit Sync-Ordner: Quelltext im Beipack der Datei; die App nimmt ihn auf und führt ihn aus.
 *   D  Abgelehnte Anfragen (400, 405, 413) stehen mit Status und Grund im Protokoll — ohne Token, Inhalt, Nutzer.
 *   G  Quellen: Sandbox unverändert, die eingebaute KI kennt die Operationen nicht, Doku.
 *
 * Aufruf: `node pruefungen/m566-mcp-html-apps.mjs [Abschnitt …]`; `M566_BILDER=<Ordner>` legt Bildschirmfotos ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M566_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5566 + Number(process.env.PN_PORT_VERSATZ || 0);
const SB_PORT = 7566 + Number(process.env.PN_PORT_VERSATZ || 0);   // 6566 steht auf der Sperrliste von fetch („bad port")
const APP = `http://localhost:${PORT}`;
const SB_URL = `http://localhost:${SB_PORT}`;
const SB_KEY = 'anon-test-key';
const MCP_URL = `${SB_URL}/functions/v1/pixinotes-mcp`;
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (abschnitt) => NUR.length === 0 || NUR.includes(abschnitt);
const lies = (p) => readFileSync(path.join(__repo, p), 'utf8');

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteBis(fn, ms = 20000, takt = 150) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await warte(takt); }
  return !!(await fn());
}

// Die Sandbox der Karte, wie sie in der Quelle steht — Abschnitt B misst sie am gezeichneten Rahmen, G an der Quelle
const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads';

/**
 * Eine kleine animierte App: zählt Bilder (requestAnimationFrame), malt auf ein Canvas und schreibt, was sie von
 * ihrer Umgebung sieht — ihre Herkunft und ob sie an das Dokument der App herankommt. Mit Umlaut (UTF-8 über alle Wege).
 */
const appHtml = (marke) => `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><title>Zähler</title>
<style>html,body{margin:0;height:100%;background:#102030;color:#f4f4f4;font:16px system-ui,sans-serif}#aus{padding:12px}canvas{display:block}</style></head>
<body><div id="aus">noch nichts</div><canvas id="c" width="300" height="120"></canvas>
<script>
let n = 0;
const aus = document.getElementById('aus'); const g = document.getElementById('c').getContext('2d');
const eltern = (() => { try { return 'offen:' + parent.document.title; } catch (e) { return 'gesperrt'; } })();
function bild() {
  n += 1;
  aus.textContent = '${marke} läuft · Bild ' + n + ' · Herkunft ' + self.origin + ' · Eltern ' + eltern;
  g.fillStyle = '#102030'; g.fillRect(0, 0, 300, 120); g.fillStyle = '#ffcc00'; g.fillRect((n * 3) % 280, 40, 20, 20);
  requestAnimationFrame(bild);
}
bild();
</script></body></html>`;
const EINS = appHtml('FASSUNG-EINS');
const ZWEI = appHtml('FASSUNG-ZWEI');   // genau gleich lang — die App erkennt neue Fassungen an der Größe der Datei
const neueKarte = (text) => /Neu: \[([^\]]+)\] htmlapp/.exec(text)?.[1] ?? '';

// ══ Der Kern: gebaut wie für die Edge Function; der lokale Server als eine Datei ═════════════════════════
execFileSync(process.execPath, [path.join(__repo, 'werkzeug', 'mcp-fern-bauen.mjs')], { cwd: __repo, stdio: 'ignore' });
const KERN_DATEI = path.join(__repo, 'supabase', 'functions', 'pixinotes-mcp', 'kern.js');
const { httpKern } = await import(`${new URL(`file://${KERN_DATEI}`).href}?t=${Date.now()}`);
const LOKAL = path.join(os.tmpdir(), `pn-m566-${process.pid}.mjs`);
if (will('C')) {
  // in eine eigene Datei bauen — release/pixinotes-mcp.mjs baut der Workflow, die Prüfreihe fasst sie nicht an
  const { build } = await import('esbuild');
  const { importMetaEnv, umlenken } = await import('../werkzeug/mcp-gemeinsam.mjs');
  const banner = /const banner = `([\s\S]*?)`;/.exec(lies('werkzeug/mcp-bauen.mjs'))?.[1] ?? '';
  await build({ entryPoints: [path.join(__repo, 'mcp', 'server.ts')], outfile: LOKAL, bundle: true, platform: 'node', format: 'esm', target: 'node18', plugins: [umlenken], banner: { js: banner }, define: { 'import.meta.env': importMetaEnv }, logLevel: 'error', legalComments: 'none' });
}

// ══ Nachgebautes Supabase: Anmeldung, konto_dateien, konto_schreiben, Dateispeicher, Edge Function ═════════════
const sb = {
  nutzer: new Map(),      // email → { id, email, passwort }
  tokens: new Map(),      // token → { uid, bis }
  refresh: new Map(),
  zeilen: new Map(),      // `${uid}/${name}` → Zeile
  objekte: new Map(),     // `${uid}/${name}` → { body: Buffer, mime, am }   (Dateispeicher, Bucket „pixinotes")
  sockets: [],
  n: 0,
};
/** Jede Anfrage an den nachgebauten Dienst: { von: 'mcp' | 'app' | 'ki', m, pfad, status } */
const protokoll = [];
const steuer = { halt: null, vorbedingungen: 0 };

const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwtRoh = (inhalt) => `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify(inhalt))}.sig${++sb.n}`;
const sitzungFuer = (u, lebensdauerS = 3600) => {
  const bis = Date.now() + lebensdauerS * 1000;
  const t = jwtRoh({ iss: `${SB_URL}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: u.id, email: u.email, exp: Math.floor(bis / 1000), is_anonymous: false });
  const r = `rt-${++sb.n}`;
  sb.tokens.set(t, { uid: u.id, bis }); sb.refresh.set(r, u.id);
  return { access_token: t, refresh_token: r, expires_in: lebensdauerS, token_type: 'bearer', user: { id: u.id, email: u.email } };
};
const nutzerAnlegen = (email, passwort = 'geheim-12345') => { const u = sb.nutzer.get(email) ?? { id: randomUUID(), email, passwort }; sb.nutzer.set(email, u); return u; };
const nutzerVon = (uid) => [...sb.nutzer.values()].find((x) => x.id === uid);
const zeile = (uid, name) => sb.zeilen.get(`${uid}/${name}`);
const zeilenVon = (uid) => [...sb.zeilen.values()].filter((z) => z.user_id === uid);
const serverBoards = (uid) => zeilenVon(uid).filter((z) => /^board-/.test(z.name)).map((z) => JSON.parse(z.inhalt));
const serverBoard = (uid, id) => serverBoards(uid).find((b) => b.id === id);
const serverUmgebung = (uid) => { try { return JSON.parse(zeile(uid, 'umgebung.json').inhalt); } catch { return null; } };
const objekt = (uid, id) => sb.objekte.get(`${uid}/datei-${id}`);
const objekteVon = (uid) => [...sb.objekte.keys()].filter((k) => k.startsWith(`${uid}/`));
const melden = (uid, name, type) => {
  for (const s of sb.sockets) {
    if (s.uid !== uid) continue;
    if (!(s.filter ?? []).some((f) => f.table === 'konto_dateien' && f.filter === `user_id=eq.${uid}`)) continue;
    try { s.ws.send(JSON.stringify({ topic: 'realtime:konto', event: 'postgres_changes', payload: { ids: [1], data: { type, schema: 'public', table: 'konto_dateien', record: { name, user_id: uid }, old_record: { name, user_id: uid } } }, ref: null })); } catch { /* zu */ }
  }
};
const schreib = (uid, name, inhalt, mime = 'application/json', groesse = 0, wann = new Date().toISOString()) => {
  const z = zeile(uid, name);
  const neu = z ? Object.assign(z, { inhalt, mime, groesse, version: z.version + 1, updated_at: wann })
    : { user_id: uid, name, inhalt, mime, groesse, version: 1, updated_at: wann };
  sb.zeilen.set(`${uid}/${name}`, neu);
  melden(uid, name, z ? 'UPDATE' : 'INSERT');
  return neu;
};
const patchAuf = (board, p) => {
  for (const art of ['nodes', 'edges', 'drawings', 'comments']) {
    const t = p[art]; if (!t) continue;
    const set = new Map((t.set ?? []).map((o) => [o.id, o])); const del = new Set(t.del ?? []);
    const neu = [];
    for (const o of board[art] ?? []) { if (del.has(o.id)) continue; if (set.has(o.id)) { neu.push(set.get(o.id)); set.delete(o.id); } else neu.push(o); }
    for (const o of set.values()) if (!del.has(o.id)) neu.push(o);
    board[art] = neu;
  }
  return board;
};
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

/** Der Kern, wie ihn die Edge Function aufruft — seine Anfragen an Supabase tragen hier eine Marke fürs Protokoll */
const kernFetch = (u, init = {}) => fetch(u, { ...init, headers: { ...(init.headers ?? {}), 'x-von': 'mcp' } });
/** Was der Kern über abgelehnte Anfragen meldet (Abschnitt D) */
const gemeldet = [];
const kern = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch, melden: (z) => gemeldet.push(z) });

const sbServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, SB_URL);
  const m = req.method;
  const pfad = decodeURIComponent(url.pathname);
  const von = req.headers['x-von'] === 'mcp' ? 'mcp' : 'app';
  const teile = []; for await (const t of req) teile.push(t);
  const roh = Buffer.concat(teile);
  const body = () => { try { return JSON.parse(roh.toString('utf8') || '{}'); } catch { return {}; } };
  const sende = (status, obj, kopf = {}) => {
    protokoll.push({ von, m, pfad, status, suche: url.search });
    const daten = obj === undefined ? '' : Buffer.isBuffer(obj) ? obj : typeof obj === 'string' ? obj : JSON.stringify(obj);
    res.writeHead(status, { ...CORS, ...(daten.length && !Buffer.isBuffer(obj) ? { 'content-type': 'application/json' } : {}), ...kopf });
    res.end(daten);
  };
  try {
    // ---- Die Edge Function ----
    if (pfad.startsWith('/functions/v1/pixinotes-mcp')) {
      const anfrage = new Request(`${SB_URL}${req.url}`, { method: m, headers: req.headers, body: m === 'GET' || m === 'HEAD' ? undefined : roh });
      const antwort = await kern(anfrage);
      protokoll.push({ von: 'ki', m, pfad, status: antwort.status, suche: url.search });
      res.writeHead(antwort.status, Object.fromEntries(antwort.headers));
      return res.end(Buffer.from(await antwort.arrayBuffer()));
    }
    if (m === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
    // ---- Anmeldung ----
    if (pfad === '/auth/v1/settings') return sende(200, { external: { email: true } });
    if (pfad === '/auth/v1/token' && m === 'POST') {
      const art = url.searchParams.get('grant_type');
      if (art === 'password') {
        const { email, password } = body(); const u = sb.nutzer.get(email);
        if (!u || u.passwort !== password) return sende(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        return sende(200, sitzungFuer(u));
      }
      if (art === 'refresh_token') {
        const uid = sb.refresh.get(body().refresh_token);
        return uid ? sende(200, sitzungFuer(nutzerVon(uid))) : sende(400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' });
      }
    }
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const eintrag = token ? sb.tokens.get(token) : null;
    const uid = eintrag && eintrag.bis >= Date.now() && nutzerVon(eintrag.uid) ? eintrag.uid : null;
    if (pfad === '/auth/v1/user' && m === 'GET') return uid ? sende(200, { id: uid, email: nutzerVon(uid).email, is_anonymous: false }) : sende(401, { message: 'invalid JWT' });
    if (pfad === '/auth/v1/logout') return sende(204);
    if (!uid) return sende(401, { message: 'JWT expired' });

    // ---- Dateispeicher (Bucket „pixinotes"): Jeder kommt nur in den Ordner mit seiner eigenen Kennung (wie die Regeln aus M329) ----
    let t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/([^/]+)\/(.+)$/.exec(pfad);
    if (t) {
      if (t[1] !== uid) return sende(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      const schluessel = `${t[1]}/${t[2]}`;
      if (m === 'POST' || m === 'PUT') {
        if (m === 'POST' && sb.objekte.has(schluessel) && req.headers['x-upsert'] !== 'true') return sende(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
        sb.objekte.set(schluessel, { body: roh, mime: req.headers['content-type'] ?? 'application/octet-stream', am: Date.now() });
        return sende(200, { Key: `pixinotes/${schluessel}` });
      }
      if (m === 'GET') {
        const o = sb.objekte.get(schluessel);
        return o ? sende(200, o.body, { 'content-type': o.mime }) : sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      }
      if (m === 'DELETE') { sb.objekte.delete(schluessel); return sende(200, {}); }
    }
    if (pfad === '/storage/v1/object/list/pixinotes' && m === 'POST') {
      const pre = `${String(body().prefix ?? '').replace(/\/$/, '')}/`;
      if (!pre.startsWith(`${uid}/`)) return sende(200, []);
      return sende(200, [...sb.objekte.entries()].filter(([k]) => k.startsWith(pre)).map(([k, o]) => ({ name: k.slice(pre.length), id: `o-${k}`, updated_at: new Date(o.am).toISOString(), created_at: new Date(o.am).toISOString(), metadata: { size: o.body.length } })));
    }
    t = /^\/storage\/v1\/object\/info\/authenticated\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'GET') { const o = sb.objekte.get(t[1]); return o && t[1].startsWith(`${uid}/`) ? sende(200, { name: t[1], size: o.body.length }) : sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); }
    if (pfad.startsWith('/storage/v1/')) return sende(200, []);

    if ((req.headers.apikey ?? '') !== SB_KEY) return sende(401, { message: 'No API key found in request' });
    // ---- Konto: Tabelle und Funktionen (Row Level Security: jeder sieht nur seine Zeilen) ----
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body();
      if (von === 'mcp' && steuer.halt) { const h = steuer.halt; steuer.halt = null; h.angekommen(); await h.frei; }
      const alt = zeile(uid, 'umgebung.json');
      const wenn = b.p_wenn_version;
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) { steuer.vorbedingungen += von === 'mcp' ? 1 : 0; return sende(400, { code: 'P0001', message: 'vorbedingung' }); }
      const zug = new Date().toISOString();
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime, d.groesse, zug);
      return sende(200, schreib(uid, 'umgebung.json', b.p_umgebung).version);
    }
    if (pfad === '/rest/v1/rpc/board_aendern' && m === 'POST') {
      const b = body();
      const name = `board-${b.p_board_id}.json`;
      const z = zeile(b.p_besitzer, name);
      if (b.p_besitzer !== uid) return sende(400, { code: 'P0002', message: 'keine freigabe' });
      if (!z) return sende(400, { code: 'P0002', message: 'kein board' });
      const vor = z.version;
      const neu = schreib(uid, name, JSON.stringify(patchAuf(JSON.parse(z.inhalt), b.p_patch ?? {})));
      const um = zeile(uid, 'umgebung.json');
      let umVor = null; let umNeu = null;
      if (um) {
        umVor = um.version;
        const u = JSON.parse(um.inhalt);
        u.boards[b.p_board_id] = `v${neu.version}`; u.savedAt = b.p_saved_at || new Date().toISOString(); u.basisEtag = String(um.version);
        umNeu = schreib(uid, 'umgebung.json', JSON.stringify(u)).version;
      }
      return sende(200, { version: neu.version, vor, umgebung: umNeu, umgebung_vor: umVor });
    }
    if (pfad === '/rest/v1/rpc/freigaben_annehmen') return sende(200, 0);
    if (pfad === '/rest/v1/rpc/freigaben_fuer_mich') return sende(200, []);
    if (pfad === '/rest/v1/rpc/board_kanal') return sende(200, null);
    if (pfad === '/rest/v1/board_freigaben' || pfad === '/rest/v1/board_einladungen') return sende(200, []);
    if (pfad === '/auth/v1/user/oauth/grants') return sende(200, []);
    if (pfad === '/rest/v1/konto_dateien') {
      const fName = url.searchParams.get('name') ?? '';
      const select = (url.searchParams.get('select') ?? '*').split(',');
      const projiziere = (z) => (select.includes('*') ? z : Object.fromEntries(select.map((k) => [k, z[k]])));
      let x = zeilenVon(uid);
      const eq = /^eq\.(.+)$/.exec(fName)?.[1]; const like = /^like\.(.+)$/.exec(fName)?.[1];
      if (eq !== undefined) x = x.filter((z) => z.name === eq);
      if (like !== undefined) { const r = new RegExp(`^${like.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`); x = x.filter((z) => r.test(z.name)); }
      if (m === 'GET') return sende(200, x.map(projiziere));
      if (m === 'DELETE') { for (const z of x) sb.zeilen.delete(`${uid}/${z.name}`); return sende(204); }
    }
    return sende(404, { message: `unbekannt: ${m} ${pfad}` });
  } catch (e) {
    try { sende(500, { message: String(e?.message ?? e) }); } catch { /* schon gesendet */ }
  }
});
await new Promise((x) => sbServer.listen(SB_PORT, x));

// ---------- Die App ----------
const app = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(DIST, p === '/' ? 'index.html' : p.slice(1));
  if (!existsSync(f) || statSync(f).isDirectory()) f = existsSync(`${f}.html`) ? `${f}.html` : path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));

// ---------- Der offizielle MCP-Client ----------
const klient = async (token) => {
  const c = new Client({ name: 'pruefung', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return c;
};
const ruf = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { text: r.content?.[0]?.text ?? '', fehler: !!r.isError }; };
const kennung = (text) => /\[([^\]]+)\]/.exec(text)?.[1];
const utf8 = (o) => (o ? o.body.toString('utf8') : '');

// ══ A: Die Schnittstelle ═══════════════════════════════════════════════
if (will('A')) {
  console.log('\n════ A: Die Schnittstelle – HTML-App anlegen, lesen, ändern; der Quelltext liegt im Dateispeicher des Kontos ════');
  const anna = nutzerAnlegen('anna@example.test');
  const ben = nutzerAnlegen('ben@example.test');
  const c = await klient(sitzungFuer(anna).access_token);
  const werkzeuge = (await c.listTools()).tools;
  const bearbeiten = werkzeuge.find((w) => w.name === 'pixinotes_bearbeiten');
  const lesenW = werkzeuge.find((w) => w.name === 'pixinotes_board_lesen');
  const hinweis = c.getInstructions() ?? '';
  pruefe('A1 das Bearbeiten-Werkzeug beschreibt die beiden Operationen samt Grenze; Lesen kennt „karte"; acht Werkzeuge (seit M568 mit pixinotes_hochladen, seit M573 mit pixinotes_datei_abrufen)',
    /"op":"htmlapp"/.test(bearbeiten?.description ?? '') && /"op":"edit_htmlapp"/.test(bearbeiten?.description ?? '') && /400000 Zeichen/.test(bearbeiten?.description ?? '')
    && !!lesenW?.inputSchema?.properties?.karte && !(lesenW?.inputSchema?.required ?? []).includes('karte') && werkzeuge.length === 8, werkzeuge.map((w) => w.name));
  pruefe('A2 die Hinweise an das Modell: wofür eine HTML-App taugt, abgeschotteter Rahmen, kein Netz voraussetzen, in Hell und Dunkel lesbar',
    /HTML-App/.test(hinweis) && /Animation/.test(hinweis) && /abgeschottet/.test(hinweis) && /kein Netz/.test(hinweis) && /hellen wie im dunklen/.test(hinweis), hinweis.slice(-600));

  const an = await ruf(c, 'pixinotes_board_anlegen', { name: 'Werkstatt' });
  const bid = kennung(an.text) ?? '';
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'note', title: 'Quelle', text: 'Daten für die Animation' }] });
  const quelle = serverBoard(anna.id, bid).nodes[0].id;
  const vorher = protokoll.length;
  const neu = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'htmlapp', name: 'Zähler', html: EINS, from: quelle }] });
  const kid = neueKarte(neu.text);
  const b1 = serverBoard(anna.id, bid);
  const karte = b1?.nodes.find((n) => n.id === kid);
  pruefe('A3 „lege eine animierte Karte an": eine Operation, ausgeführt, die Antwort nennt die neue Karte', /^1 von 1/.test(neu.text) && !neu.fehler && !!kid && karte?.type === 'htmlapp', neu.text);
  pruefe('A4 die Karte trägt Name, Länge und ein Kennzeichen der Fassung – NICHT den Quelltext, keine Adresse, kein „live"; Größe 560×440; Pfeil von der Quell-Karte',
    karte?.data?.name === 'Zähler' && karte.data.size === EINS.length && typeof karte.data.fassung === 'string' && karte.data.fassung.length > 3
    && !JSON.stringify(b1).includes('FASSUNG-EINS') && karte.data.url === undefined && karte.data.live === undefined && karte.data.html === undefined
    && karte.width === 560 && karte.height === 440 && b1.edges.some((e) => e.source === quelle && e.target === kid), karte);
  const o1 = objekt(anna.id, kid);
  const um1 = serverUmgebung(anna.id);
  const meta1 = um1?.dateien?.[kid];
  pruefe('A5 der Quelltext liegt im Dateispeicher des Kontos unter <Nutzer>/datei-<Karten-Kennung>, als text/html, Umlaute heil',
    !!o1 && utf8(o1).trimEnd() === EINS && /^text\/html/.test(o1.mime) && /^\n*$/.test(utf8(o1).slice(EINS.length)), { da: !!o1, mime: o1?.mime, laenge: o1?.body.length });
  pruefe('A6 … und die Umgebung nennt ihn (Name mit .html, Typ, Größe in Bytes wie im Dateispeicher, Zeitpunkt) – erst damit holen ihn die Geräte',
    meta1?.name === 'Zähler.html' && meta1.mime === 'text/html' && meta1.groesse === o1?.body.length && typeof meta1.am === 'number', meta1);
  const zug = protokoll.slice(vorher).filter((p) => p.von === 'mcp');
  const hoch = zug.findIndex((p) => p.m === 'POST' && p.pfad.includes('/storage/v1/object/pixinotes/'));
  const schreibIdx = zug.findIndex((p) => p.pfad === '/rest/v1/rpc/konto_schreiben');
  pruefe('A7 Reihenfolge wie in der App: erst die Datei, dann Board und Umgebung in einem Zug – und nur im eigenen Ordner',
    hoch >= 0 && schreibIdx > hoch && zug.filter((p) => p.pfad.includes('/storage/')).every((p) => p.pfad.includes(`/pixinotes/${anna.id}/`) && p.status === 200), zug.map((p) => `${p.m} ${p.pfad} ${p.status}`));

  const lese = await ruf(c, 'pixinotes_board_lesen', { board: bid });
  pruefe('A8 Lesen zeigt die HTML-App mit Name, Länge in Zeichen und dem ganzen Quelltext',
    !lese.fehler && lese.text.includes(`[${kid}] · htmlapp`) && lese.text.includes(`HTML-App „Zähler" · ${EINS.length} Zeichen`) && lese.text.includes(EINS) && /Quelle/.test(lese.text), lese.text.slice(0, 400));

  // Ändern: gleich lang (nur die Marke) — die Geräte erkennen neue Fassungen an der Größe der Datei
  const aendern = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: kid, html: ZWEI }] });
  const o2 = objekt(anna.id, kid); const meta2 = serverUmgebung(anna.id)?.dateien?.[kid];
  const karte2 = serverBoard(anna.id, bid).nodes.find((n) => n.id === kid);
  pruefe('A9 „ändere die Animation": derselbe Platz im Dateispeicher trägt den neuen Quelltext, die Karte bleibt dieselbe',
    /^1 von 1/.test(aendern.text) && EINS.length === ZWEI.length && utf8(o2).trimEnd() === ZWEI && objekteVon(anna.id).length === 1 && karte2?.data.name === 'Zähler', aendern.text);
  pruefe(`A10 eine GLEICH LANGE Änderung ist trotzdem zu erkennen: andere Größe im Konto (${meta1?.groesse} → ${meta2?.groesse} Bytes) und anderes Kennzeichen an der Karte`,
    meta2?.groesse === o2.body.length && meta2.groesse !== meta1.groesse && karte2.data.fassung !== karte.data.fassung && karte2.data.size === ZWEI.length, [meta1, meta2]);
  // … auch über viele Fassungen hinweg nie dieselbe Größe wie die vorige
  const groessen = [meta2.groesse];
  for (let i = 0; i < 6; i += 1) {
    await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: kid, html: appHtml(`FASSUNG-NR-${i}`) }] });
    groessen.push(serverUmgebung(anna.id).dateien[kid].groesse);
  }
  pruefe('A11 sechs weitere gleich lange Fassungen: keine hat die Größe ihrer Vorgängerin', groessen.every((g, i) => i === 0 || g !== groessen[i - 1]), groessen);
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: kid, html: ZWEI }] });

  const form = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: kid, name: 'Zähler neu' }, { op: 'resize', id: kid, width: 720, height: 500 }, { op: 'move', id: kid, x: 900, y: 40 }] });
  const karte3 = serverBoard(anna.id, bid).nodes.find((n) => n.id === kid);
  pruefe('A12 nur umbenennen, Größe (resize) und Lage (move): der Quelltext bleibt, wie er ist',
    /^3 von 3/.test(form.text) && karte3.data.name === 'Zähler neu' && karte3.width === 720 && karte3.height === 500 && karte3.position.x === 900 && utf8(objekt(anna.id, kid)).trimEnd() === ZWEI && karte3.data.fassung === serverBoard(anna.id, bid).nodes.find((n) => n.id === kid).data.fassung, form.text);

  // Grenzen
  const kopf = '<!doctype html><title>x</title><p>';
  const genau = kopf + 'a'.repeat(400_000 - kopf.length);
  const zuLang = `${genau}a`;
  const objekteVor = objekteVon(anna.id).length; const kartenVor = serverBoard(anna.id, bid).nodes.length;
  const grenze = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [
    { op: 'htmlapp', name: 'Zu lang', html: zuLang },
    { op: 'htmlapp', name: 'Kein HTML', html: 'nur ein Satz ohne Auszeichnung' },
    { op: 'htmlapp', name: 'Leer' },
    { op: 'htmlapp', name: 'Zahl', html: 42 },
    { op: 'edit_htmlapp', id: quelle, html: EINS },
    { op: 'edit_htmlapp', id: 'gibt-es-nicht', html: EINS },
    { op: 'edit_htmlapp', id: kid },
    { op: 'edit_htmlapp', id: kid, html: zuLang },
  ] });
  pruefe('A13 abgelehnt mit klarem Grund: zu lang (mit Zahl und Grenze), kein HTML, ohne Quelltext, falsche Karte, unbekannte Kennung, nichts zu ändern',
    /^0 von 8/.test(grenze.text) && /htmlapp: der Quelltext ist zu lang \(400 001 Zeichen, erlaubt sind 400 000\)/.test(grenze.text) && /kein HTML/.test(grenze.text) && (grenze.text.match(/der Quelltext fehlt/g) ?? []).length === 2
    && (grenze.text.match(/keine HTML-App-Karte mit dieser Kennung/g) ?? []).length === 2 && /"html" \(neuer Quelltext\) oder "name" angeben/.test(grenze.text) && /edit_htmlapp \([^)]+\): der Quelltext ist zu lang/.test(grenze.text), grenze.text);
  pruefe('A14 … und nichts davon wurde abgelegt: keine neue Karte, keine neue Datei, der alte Quelltext unberührt',
    objekteVon(anna.id).length === objekteVor && serverBoard(anna.id, bid).nodes.length === kartenVor && utf8(objekt(anna.id, kid)).trimEnd() === ZWEI, [objekteVon(anna.id).length, serverBoard(anna.id, bid).nodes.length]);
  const passt = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'htmlapp', name: 'Genau an der Grenze', html: genau }] });
  const gid = neueKarte(passt.text);
  pruefe('A15 genau 400 000 Zeichen gehen durch', /^1 von 1/.test(passt.text) && utf8(objekt(anna.id, gid)).trimEnd() === genau, passt.text.slice(0, 120));

  // Lange Quelltexte beim Lesen
  const ueb = await ruf(c, 'pixinotes_board_lesen', { board: bid });
  const eine = await ruf(c, 'pixinotes_board_lesen', { board: bid, karte: gid });
  const keine = await ruf(c, 'pixinotes_board_lesen', { board: bid, karte: 'gibt-es-nicht' });
  const notiz = await ruf(c, 'pixinotes_board_lesen', { board: bid, karte: quelle });
  pruefe('A16 das Lesen des Boards kürzt: die kurze App mit Quelltext, die lange nur mit Name, Länge und dem Hinweis auf „karte"',
    ueb.text.includes(ZWEI) && ueb.text.length < 30_000 && /HTML-App „Genau an der Grenze" · 400 000 Zeichen/.test(ueb.text) && ueb.text.includes(`pixinotes_board_lesen mit karte "${gid}"`) && !ueb.text.includes('aaaaaaaaaaaaaaaaaaaa'), ueb.text.length);
  pruefe('A17 mit „karte" kommt genau diese Karte, eine HTML-App mit ihrem ganzen Quelltext; eine unbekannte Karte ist ein Fehler',
    !eine.fehler && eine.text.includes(genau) && !eine.text.includes('FASSUNG-ZWEI') && keine.fehler && /Keine Karte/.test(keine.text) && !notiz.fehler && /Daten für die Animation/.test(notiz.text) && !notiz.text.includes('htmlapp'), [eine.text.length, keine.text]);

  // Eine Karte, deren Quelltext im Konto fehlt (auf einem Gerät angelegt, noch nicht hochgeladen)
  const ohne = serverBoard(anna.id, bid);
  ohne.nodes.push({ id: 'ohne-quelle', type: 'htmlapp', width: 560, height: 440, position: { x: 0, y: 2000 }, data: { name: 'Nur am Gerät', size: 900 } },
    { id: 'live-karte', type: 'htmlapp', width: 560, height: 440, position: { x: 700, y: 2000 }, data: { name: 'Fremde Seite', size: 0, url: 'https://example.org/app.html', live: true } },
    { id: 'folien', type: 'htmlapp', width: 800, height: 520, position: { x: 1400, y: 2000 }, data: { name: 'Präsentation', size: 300, vorlage: 'vibestudio' } });
  const umA = serverUmgebung(anna.id); const text = JSON.stringify(ohne);
  schreib(anna.id, `board-${bid}.json`, text); umA.boards[bid] = 'von-hand'; schreib(anna.id, 'umgebung.json', JSON.stringify(umA));
  const fehlt = await ruf(c, 'pixinotes_board_lesen', { board: bid });
  const sonder = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: 'live-karte', html: EINS }, { op: 'edit_htmlapp', id: 'folien', html: EINS }, { op: 'edit_htmlapp', id: 'folien', name: 'Vortrag' }] });
  pruefe('A18 fehlt der Quelltext im Konto, sagt das Lesen es (statt zu scheitern); eine live eingebettete Seite nennt ihre Adresse',
    !fehlt.fehler && /HTML-App „Nur am Gerät"[^\n]*\n[^\n]*liegt in dieser Ablage nicht vor/.test(fehlt.text) && /HTML-App „Fremde Seite" · live eingebettet von https:\/\/example\.org\/app\.html/.test(fehlt.text), fehlt.text.slice(-900));
  pruefe('A19 live eingebettete Seiten und Präsentationen (Vibe Studio) lassen sich nicht überschreiben – umbenennen geht',
    /^1 von 3/.test(sonder.text) && /bettet eine Internet-Adresse live ein/.test(sonder.text) && /nur in der App bearbeiten/.test(sonder.text) && !objekt(anna.id, 'live-karte') && !objekt(anna.id, 'folien')
    && serverBoard(anna.id, bid).nodes.find((n) => n.id === 'folien').data.name === 'Vortrag' && serverBoard(anna.id, bid).nodes.find((n) => n.id === 'live-karte').data.live === true, sonder.text);

  // Im selben Zug wieder gelöscht: kein Quelltext im Konto
  const vorLoeschen = objekteVon(anna.id).length;
  const weg = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'htmlapp', name: 'Kurzlebig', html: EINS }] });
  const wid = neueKarte(weg.text);
  const beides = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: wid, html: ZWEI }, { op: 'delete', ids: [wid] }] });
  pruefe('A20 ändern und im selben Zug löschen: die Karte ist weg, ihr Quelltext wird nicht noch einmal hochgeladen',
    /^2 von 2/.test(beides.text) && !serverBoard(anna.id, bid).nodes.some((n) => n.id === wid) && objekteVon(anna.id).length === vorLoeschen + 1 && utf8(objekt(anna.id, wid)).trimEnd() === EINS, beides.text);

  // Gleichzeitig schreibt ein anderes Gerät: Der Server wiederholt — die Karte behält ihre Kennung, keine verwaiste Datei
  let angekommen; let freigeben;
  steuer.halt = { angekommen: null, frei: new Promise((r) => { freigeben = r; }) };
  const erreicht = new Promise((r) => { angekommen = r; }); steuer.halt.angekommen = angekommen;
  const vb = steuer.vorbedingungen; const objVor = objekteVon(anna.id).length; const appsVor = serverBoard(anna.id, bid).nodes.filter((n) => n.type === 'htmlapp').length;
  const rennen = ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'htmlapp', name: 'Im Rennen', html: EINS }] });
  await erreicht;
  schreib(anna.id, 'umgebung.json', zeile(anna.id, 'umgebung.json').inhalt);   // die App war schneller
  freigeben();
  const rErg = await rennen; const rid = neueKarte(rErg.text);
  pruefe('A21 schreibt die App dazwischen, wiederholt der Server: genau eine neue Karte, genau eine neue Datei – unter derselben Kennung',
    steuer.vorbedingungen > vb && /^1 von 1/.test(rErg.text) && serverBoard(anna.id, bid).nodes.filter((n) => n.type === 'htmlapp').length === appsVor + 1 && objekteVon(anna.id).length === objVor + 1
    && utf8(objekt(anna.id, rid)).trimEnd() === EINS && !!serverUmgebung(anna.id).dateien[rid], [steuer.vorbedingungen - vb, rErg.text, objekteVon(anna.id).length - objVor]);

  // Ein anderer Nutzer
  const cb = await klient(sitzungFuer(ben).access_token);
  const fremd = await ruf(cb, 'pixinotes_board_lesen', { board: bid, karte: kid });
  const fremdSchreiben = await ruf(cb, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_htmlapp', id: kid, html: EINS }] });
  const eigen = await ruf(cb, 'pixinotes_board_anlegen', { name: 'Bens Board' });
  await ruf(cb, 'pixinotes_bearbeiten', { board: kennung(eigen.text), ops: [{ op: 'htmlapp', name: 'Bens App', html: EINS }] });
  pruefe('A22 zwei Nutzer: Ben kommt weder an Annas Karte noch an ihren Quelltext; seine eigene App liegt in SEINEM Ordner',
    fremd.fehler && fremdSchreiben.fehler && utf8(objekt(anna.id, kid)).trimEnd() === ZWEI && objekteVon(ben.id).length === 1
    && protokoll.filter((p) => p.pfad.includes('/storage/')).every((p) => p.status !== 403), [fremd.text.slice(0, 60), objekteVon(ben.id)]);
  await c.close(); await cb.close();
}

// ══ Browser ════════════════════════════════════════════════════════════
const browser = ['B', 'C'].some(will) ? await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] }) : null;
const note = (id, text, x, y) => ({ id, type: 'note', width: 220, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standMit = (boards) => ({ boards, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board', fangLinien: false, gridSnap: false });
async function geraet(stand, vorher = null) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'de-DE' });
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
  if (vorher) await vorher(ctx);
  await ctx.addInitScript(({ st, konfig }) => {
    // nur im Fenster der App — das Skript liefe sonst auch im Rahmen der HTML-App an (dort ist localStorage gesperrt)
    if (window.top !== window) return;
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: { url: SB_URL, key: SB_KEY } });
  const P = await ctx.newPage();
  const g = { ctx, P, fehler: [] };
  P.on('pageerror', (e) => { g.fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  return g;
}
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
async function anmelden(P, email, pass) {
  await P.locator('[data-taste="einstellungen"]').first().click();
  await syncWeg(P, 'Konto');
  await P.waitForSelector('[data-taste="konto-email"]', { timeout: 15000 });
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) await P.locator('[data-taste="konto-mail"] details summary').click();
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator('[data-taste="konto-passwort"]').click();
  await P.waitForSelector('[data-taste="konto-stand"]', { timeout: 15000 });
  await P.keyboard.press('Escape');
  await P.waitForSelector('.einst', { state: 'detached', timeout: 10000 });
}
/** Eine Stelle der Leinwand, an der nichts liegt (auch im Umkreis nicht) — nach „Alles zeigen" liegen die Karten überall */
const freieStelle = (P) => P.evaluate(() => {
  const leer = (x, y) => !!document.elementFromPoint(x, y)?.classList.contains('react-flow__pane');
  for (let y = 760; y > 140; y -= 40) for (let x = 1300; x > 320; x -= 40) {
    if ([[0, 0], [-110, 0], [110, 0], [0, -60], [0, 60], [-110, 60], [110, 60]].every(([dx, dy]) => leer(x + dx, y + dy))) return { x, y };
  }
  return null;
});
async function neueNotiz(P, text) {
  const ort = await freieStelle(P);
  if (!ort) throw new Error('keine freie Stelle auf dem Board');
  await P.mouse.dblclick(ort.x, ort.y);
  await P.waitForFunction(() => document.activeElement?.isContentEditable === true && !!document.activeElement.closest('.react-flow__node'), null, { timeout: 15000 });
  for (let i = 0; i < 20; i += 1) {
    await P.keyboard.type('x');
    if (await P.evaluate(() => (document.activeElement?.textContent ?? '').includes('x'))) break;
    await P.waitForTimeout(100);
  }
  await P.keyboard.press('Backspace');
  await P.keyboard.type(text, { delay: 10 });
  await P.waitForFunction((t) => (document.activeElement?.textContent ?? '').includes(t), text, { timeout: 5000 });
  await P.keyboard.press('Escape');
}
const bild = async (P, name) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, name) }); };

/** Die HTML-App-Karte mit dieser Kennung am Bildschirm */
const karteAmSchirm = (P, id) => P.locator(`.react-flow__node[data-id="${id}"]`);
/** Was die laufende App in ihrem Rahmen zeigt ('' = läuft nicht) */
const imRahmen = async (P, id) => {
  const rahmen = karteAmSchirm(P, id).locator('iframe.happ-frame');
  if ((await rahmen.count()) === 0) return '';
  return (await rahmen.contentFrame().locator('#aus').textContent({ timeout: 3000 }).catch(() => '')) ?? '';
};
const bildNr = (text) => Number(/Bild (\d+)/.exec(text)?.[1] ?? 0);
/** Die Karte starten (der Knopf auf dem Plakat der Karte); wartet, bis der Quelltext auf dem Gerät liegt */
async function starten(P, id) {
  const knopf = karteAmSchirm(P, id).locator('.happ-go');
  await knopf.waitFor({ state: 'visible', timeout: 20000 });
  await P.waitForFunction((k) => { const b = document.querySelector(`.react-flow__node[data-id="${k}"] .happ-go`); return !!b && !b.disabled; }, id, { timeout: 20000 });
  await knopf.click();
  await karteAmSchirm(P, id).locator('iframe.happ-frame').waitFor({ state: 'attached', timeout: 10000 });
}
async function anhalten(P, id) {
  await karteAmSchirm(P, id).locator('.happ-stopbtn').click({ force: true });
  await karteAmSchirm(P, id).locator('.happ-go').waitFor({ state: 'visible', timeout: 10000 });
}
/** Anhalten und neu starten, bis die App die erwartete Fassung zeigt (der Quelltext trudelt nach dem Board ein) */
async function neuStartenBis(P, id, marke, versuche = 12) {
  for (let i = 0; i < versuche; i += 1) {
    if ((await karteAmSchirm(P, id).locator('iframe.happ-frame').count()) > 0) await anhalten(P, id);
    await starten(P, id);
    if (await warteBis(async () => (await imRahmen(P, id)).includes('läuft'), 5000) && (await imRahmen(P, id)).includes(marke)) return true;
    await warte(700);
  }
  return false;
}

// ══ B: Mit der offenen App ═════════════════════════════════════════════
if (will('B')) {
  console.log('\n════ B: Die App ist offen – die Karte der KI erscheint, ihr Skript läuft im abgeschotteten Rahmen, Änderungen kommen an ════');
  const carla = nutzerAnlegen('carla@example.test', 'carla-passwort-1');
  const g = await geraet(standMit([brett('plan', 'Planung', [note('k1', 'Karte eins', 200, 160), note('k2', 'Karte zwei', 520, 160)]), brett('ideen', 'Ideen', [note('i1', 'Idee eins', 100, 100)])]));
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, carla.email, carla.passwort);
  const oben = await warteBis(() => serverBoards(carla.id).length === 2 && !!serverUmgebung(carla.id));
  pruefe('B1 die App legt ihren Stand im Konto ab (zwei Boards)', oben, zeilenVon(carla.id).map((z) => z.name));
  const c = await klient(sitzungFuer(carla).access_token);

  const neu = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'htmlapp', name: 'Zähler', html: EINS }] });
  const kid = neueKarte(neu.text);
  const da = await warteBis(() => P.evaluate((id) => !!document.querySelector(`.react-flow__node[data-id="${id}"].react-flow__node-htmlapp`), kid));
  pruefe('B2 „lege eine animierte Karte an": die HTML-App-Karte erscheint auf dem offenen Board, ohne Klick und ohne Neuladen', /^1 von 1/.test(neu.text) && /Planung/.test(neu.text) && !!kid && da, neu.text);
  await P.keyboard.press('Shift+1');
  const geholt = await warteBis(() => protokoll.some((p) => p.von === 'app' && p.m === 'GET' && p.pfad.endsWith(`/${carla.id}/datei-${kid}`) && p.status === 200));
  pruefe('B3 das Gerät holt den Quelltext von selbst aus dem Dateispeicher des Kontos', geholt, protokoll.filter((p) => p.pfad.includes('/storage/')).map((p) => `${p.von} ${p.m} ${p.pfad.slice(-30)} ${p.status}`));
  const titel = await karteAmSchirm(P, kid).locator('.happ-title').first().evaluate((e) => e.value ?? e.textContent).catch(() => '');
  pruefe('B4 die Karte trägt den Namen der App; sie läuft erst, wenn der Mensch sie startet (kein Rahmen vorher)', /Zähler/.test(titel) && (await karteAmSchirm(P, kid).locator('iframe').count()) === 0, titel);
  await starten(P, kid);
  const laeuft = await warteBis(async () => (await imRahmen(P, kid)).includes('FASSUNG-EINS läuft'));
  const t1 = await imRahmen(P, kid); await warte(600); const t2 = await imRahmen(P, kid);
  await bild(P, 'b-app-laeuft.png');
  pruefe(`B5 gestartet: Das Skript der KI läuft im Rahmen und setzt sichtbaren Text – die Animation zählt weiter (Bild ${bildNr(t1)} → ${bildNr(t2)})`, laeuft && bildNr(t1) > 0 && bildNr(t2) > bildNr(t1) && /Zähler|läuft/.test(t2), [t1, t2]);
  const sandbox = await karteAmSchirm(P, kid).locator('iframe.happ-frame').getAttribute('sandbox');
  pruefe('B6 der Rahmen ist abgeschottet wie bei jeder eigenen App: dieselben Sandbox-Rechte, ohne allow-same-origin; die App sieht eine fremde Herkunft und kommt nicht an das Dokument von PixiNotes',
    sandbox === SANDBOX && !/same-origin|top-navigation/.test(sandbox ?? '') && /Herkunft null/.test(t2) && /Eltern gesperrt/.test(t2), [sandbox, t2]);
  const st = await zustand(P);
  const karte = st.boards.find((b) => b.id === 'plan').nodes.find((n) => n.id === kid);
  const roh = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  pruefe('B7 im Stand der App steht die Karte mit Name und Länge – der Quelltext liegt nicht im Board (auch nicht im Speicher des Browsers)',
    karte?.type === 'htmlapp' && karte.data.name === 'Zähler' && karte.data.size === EINS.length && karte.data.url === undefined && !roh.includes('FASSUNG-EINS'), karte?.data);

  // Der Mensch arbeitet weiter: Die App schreibt ihren Stand — der Quelltext der KI darf dabei nicht als Waise gelöscht werden
  const versionVor = zeile(carla.id, 'umgebung.json').version;
  const groesseVor = serverUmgebung(carla.id).dateien[kid].groesse;
  await neueNotiz(P, 'Mensch schreibt weiter');
  const appOben = await warteBis(() => zeile(carla.id, 'umgebung.json').version > versionVor && JSON.stringify(serverBoards(carla.id)).includes('Mensch schreibt weiter'));
  const umNach = serverUmgebung(carla.id);
  pruefe('B8 die App speichert Eigenes: Umgebung und Dateispeicher behalten den Quelltext der KI (gleiche Größe, nicht gelöscht, nicht neu hochgeladen)',
    appOben && umNach.dateien?.[kid]?.groesse === groesseVor && utf8(objekt(carla.id, kid)).trimEnd() === EINS
    && !protokoll.some((p) => p.von === 'app' && (p.m === 'POST' || p.m === 'DELETE') && p.pfad.endsWith(`datei-${kid}`)), umNach.dateien);

  // Die KI ändert die Animation — gleich lang
  const holVor = protokoll.filter((p) => p.von === 'app' && p.m === 'GET' && p.pfad.endsWith(`datei-${kid}`)).length;
  const aendern = await ruf(c, 'pixinotes_bearbeiten', { board: 'plan', ops: [{ op: 'edit_htmlapp', id: kid, html: ZWEI }] });
  const neuGeholt = await warteBis(() => protokoll.filter((p) => p.von === 'app' && p.m === 'GET' && p.pfad.endsWith(`datei-${kid}`) && p.status === 200).length > holVor);
  pruefe('B9 „ändere die Animation" (gleich lang): das Gerät bemerkt die neue Fassung und holt sie', /^1 von 1/.test(aendern.text) && neuGeholt, aendern.text);
  const zwei = await neuStartenBis(P, kid, 'FASSUNG-ZWEI');
  const t3 = await imRahmen(P, kid);
  pruefe('B10 nach Anhalten und Starten läuft die neue Fassung', zwei && /FASSUNG-ZWEI läuft · Bild \d+/.test(t3), t3);
  await bild(P, 'b-app-neue-fassung.png');
  const form = await ruf(c, 'pixinotes_bearbeiten', { board: 'plan', ops: [{ op: 'edit_htmlapp', id: kid, name: 'Zähler neu' }, { op: 'resize', id: kid, width: 720, height: 520 }] });
  const umbenannt = await warteBis(async () => /Zähler neu/.test(await karteAmSchirm(P, kid).locator('.happ-title').first().evaluate((e) => e.value ?? e.textContent).catch(() => '')));
  const breit = await warteBis(async () => { const s = await zustand(P); return s.boards.find((b) => b.id === 'plan').nodes.find((n) => n.id === kid)?.width === 720; });
  pruefe('B11 umbenennen und Größe ändern von außen: Name und Breite der Karte folgen', /^2 von 2/.test(form.text) && umbenannt && breit, form.text);

  // Ein zweites Gerät desselben Nutzers
  const g2 = await geraet(standMit([brett('leer', 'Leer', [])]));
  const P2 = g2.P;
  await P2.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await anmelden(P2, carla.email, carla.passwort);
  const dort = await warteBis(async () => (await zustand(P2)).boards.some((b) => b.id === 'plan' && b.nodes.some((n) => n.id === kid)), 30000);
  await P2.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click();
  await P2.waitForSelector(`.react-flow__node[data-id="${kid}"]`, { timeout: 20000 });
  await P2.keyboard.press('Shift+1');
  await starten(P2, kid);
  const laeuft2 = await warteBis(async () => (await imRahmen(P2, kid)).includes('FASSUNG-ZWEI läuft'));
  const u1 = await imRahmen(P2, kid); await warte(500); const u2 = await imRahmen(P2, kid);
  await bild(P2, 'b-zweites-geraet.png');
  pruefe('B12 ein zweites Gerät des Nutzers meldet sich an: Karte und Quelltext kommen mit, die App läuft dort (neue Fassung, Animation zählt)',
    dort && laeuft2 && bildNr(u2) > bildNr(u1) && utf8(objekt(carla.id, kid)).trimEnd() === ZWEI, [u1, u2]);
  pruefe('B13 keine Seitenfehler auf beiden Geräten', g.fehler.length === 0 && g2.fehler.length === 0, [...g.fehler, ...g2.fehler].slice(0, 3));
  await c.close(); await g.ctx.close(); await g2.ctx.close();
}

// ══ C: Lokaler Server (stdio) mit Sync-Ordner ══════════════════════════
if (will('C')) {
  console.log('\n════ C: Der lokale Server (stdio) – der Quelltext reist im Beipack der Sync-Datei, die App führt ihn aus ════');
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pn-m566-'));
  const ordner = path.join(tmp, 'Nextcloud', 'PixiNotes'); mkdirSync(ordner, { recursive: true });
  const datei = path.join(ordner, 'pixinotes-daten.json');
  const imOrdner = (n) => path.join(ordner, path.basename(n));
  const g = await geraet(standMit([brett('alt', 'Altes Board', [note('n1', 'Meine Notiz', 0, 0)])]), async (ctx) => {
    // Der Sync-Ordner ist ein echtes Verzeichnis: die App schreibt über die nachgebaute Ordner-API, der MCP-Server direkt
    await ctx.exposeFunction('__fsLesen', (n) => (existsSync(imOrdner(n)) ? { text: readFileSync(imOrdner(n), 'utf8'), lastModified: Math.round(statSync(imOrdner(n)).mtimeMs) } : null));
    await ctx.exposeFunction('__fsSchreiben', (n, text) => { writeFileSync(imOrdner(n), text); });
    await ctx.exposeFunction('__fsListe', () => readdirSync(ordner));
    await ctx.exposeFunction('__fsEntfernen', (n) => { rmSync(imOrdner(n), { force: true }); });
    await ctx.addInitScript(() => {
      const eine = (n) => ({
        kind: 'file', name: n,
        async getFile() { const e = await window.__fsLesen(n); if (!e) throw new DOMException('weg', 'NotFoundError'); return new File([e.text], n, { lastModified: e.lastModified, type: 'application/json' }); },
        async createWritable() { let buf = ''; return { async write(d) { buf += typeof d === 'string' ? d : await new Response(d).text(); }, async close() { await window.__fsSchreiben(n, buf); } }; },
      });
      const dir = {
        kind: 'directory', name: 'Nextcloud/PixiNotes',
        queryPermission: async () => 'granted', requestPermission: async () => 'granted',
        async getFileHandle(n, o) { if (!(await window.__fsLesen(n)) && !o?.create) throw new DOMException('weg', 'NotFoundError'); return eine(n); },
        async *values() { for (const n of await window.__fsListe()) yield { kind: 'file', name: n }; },
        async removeEntry(n) { await window.__fsEntfernen(n); },
      };
      window.showDirectoryPicker = async () => dir;
    });
  });
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await P.locator('[data-taste="einstellungen"]').first().click();
  await syncWeg(P, 'Ordner');
  await P.locator('[data-taste="ordner-verbinden"]').click();
  const geschrieben = await warteBis(() => existsSync(datei) && JSON.parse(readFileSync(datei, 'utf8')).boards?.some((x) => x.id === 'alt'));
  await P.keyboard.press('Escape');
  pruefe('C1 die App schreibt ihren Stand in den Sync-Ordner', geschrieben);

  const lokal = async () => { const c = new Client({ name: 'pruefung', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [LOKAL, '--ordner', ordner], stderr: 'ignore' })); return c; };
  const c = await lokal();
  const neu = await ruf(c, 'pixinotes_bearbeiten', { board: 'Altes Board', ops: [{ op: 'htmlapp', name: 'Zähler', html: EINS }] });
  const kid = neueKarte(neu.text);
  const inDatei = JSON.parse(readFileSync(datei, 'utf8'));
  const pack = inDatei.dateien?.[kid];
  pruefe('C2 lokal angelegt: In der Sync-Datei steht die Karte ohne Quelltext, der Quelltext im Beipack (dateien, Base64, text/html)',
    /^1 von 1/.test(neu.text) && !!kid && inDatei.boards.find((b) => b.id === 'alt').nodes.some((n) => n.id === kid && n.type === 'htmlapp' && n.data.html === undefined)
    && pack?.name === 'Zähler.html' && pack.mime === 'text/html' && Buffer.from(pack.b64, 'base64').toString('utf8') === EINS, [neu.text, pack && Object.keys(pack)]);
  const lese = await ruf(c, 'pixinotes_board_lesen', { board: 'alt' });
  pruefe('C3 der lokale Server liest den Quelltext aus dem Beipack zurück', lese.text.includes(EINS) && /HTML-App „Zähler"/.test(lese.text), lese.text.slice(0, 200));
  const da = await warteBis(() => P.evaluate((id) => !!document.querySelector(`.react-flow__node[data-id="${id}"].react-flow__node-htmlapp`), kid), 30000, 400);
  pruefe('C4 die App bemerkt die Änderung im Ordner und zeigt die Karte ohne Klick', da);
  await P.keyboard.press('Shift+1');
  await starten(P, kid);
  const laeuft = await warteBis(async () => (await imRahmen(P, kid)).includes('FASSUNG-EINS läuft'));
  const t1 = await imRahmen(P, kid); await warte(500); const t2 = await imRahmen(P, kid);
  pruefe(`C5 gestartet: das Skript läuft im abgeschotteten Rahmen (Bild ${bildNr(t1)} → ${bildNr(t2)})`, laeuft && bildNr(t2) > bildNr(t1) && /Eltern gesperrt/.test(t2)
    && (await karteAmSchirm(P, kid).locator('iframe.happ-frame').getAttribute('sandbox')) === SANDBOX, [t1, t2]);
  // Die App schreibt den Ordner selbst wieder (mit ihrem Beipack) — erst danach ändert die KI
  await warteBis(() => { try { return !!JSON.parse(readFileSync(datei, 'utf8')).dateien?.[kid]; } catch { return false; } }, 15000, 400);
  const aendern = await ruf(c, 'pixinotes_bearbeiten', { board: 'alt', ops: [{ op: 'edit_htmlapp', id: kid, html: ZWEI }] });
  const zwei = await neuStartenBis(P, kid, 'FASSUNG-ZWEI', 25);
  pruefe('C6 die KI ändert den Quelltext über den Ordner (gleich lang): nach Anhalten und Starten läuft die neue Fassung', /^1 von 1/.test(aendern.text) && zwei, [aendern.text, await imRahmen(P, kid)]);
  const zuLang = await ruf(c, 'pixinotes_bearbeiten', { board: 'alt', ops: [{ op: 'htmlapp', name: 'Zu lang', html: `<p>${'a'.repeat(400_000)}</p>` }] });
  pruefe('C7 dieselbe Grenze wie von außen: 400 007 Zeichen werden abgelehnt', /^0 von 1/.test(zuLang.text) && /zu lang \(400 007 Zeichen/.test(zuLang.text), zuLang.text);
  pruefe('C8 keine Seitenfehler', g.fehler.length === 0, g.fehler.slice(0, 3));
  await c.close(); await g.ctx.close();
  rmSync(tmp, { recursive: true, force: true }); rmSync(LOKAL, { force: true });
}
await browser?.close();

// ══ D: Abgelehnte Anfragen stehen im Protokoll ═════════════════════════
if (will('D')) {
  console.log('\n════ D: Abgelehnte Anfragen (400, 405, 413) – Status und Grund im Protokoll, nie Token, Inhalt oder Nutzer ════');
  const dora = nutzerAnlegen('dora@example.test');
  const token = sitzungFuer(dora).access_token;
  const kopf = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` };
  const frage = async (init) => { gemeldet.length = 0; const r = await kern(new Request(MCP_URL, init)); return { status: r.status, zeilen: [...gemeldet], antwort: r }; };
  const GEHEIM = 'streng-geheimer-inhalt-4711';
  const kaputt = await frage({ method: 'POST', headers: kopf, body: `{"jsonrpc":"2.0","${GEHEIM}` });
  const leer = await frage({ method: 'POST', headers: kopf, body: '' });
  const stapel = await frage({ method: 'POST', headers: kopf, body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: GEHEIM } }]) });
  const keinRpc = await frage({ method: 'POST', headers: kopf, body: JSON.stringify({ hallo: GEHEIM }) });
  const version = await frage({ method: 'POST', headers: { ...kopf, 'mcp-protocol-version': '2099-01-01' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: GEHEIM } }) });
  const get = await frage({ method: 'GET', headers: kopf });
  const riesig = await frage({ method: 'POST', headers: kopf, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: GEHEIM.repeat(120_000) } }) });
  const alle = [kaputt, leer, stapel, keinRpc, version, get, riesig];
  pruefe('D1 jede Ablehnung ergibt genau eine Zeile mit ihrem Status: 400 (fünf Ursachen), 405, 413',
    alle.every((a) => a.zeilen.length === 1 && a.zeilen[0].includes(`HTTP ${a.status}`)) && [kaputt, leer, stapel, keinRpc, version].every((a) => a.status === 400) && get.status === 405 && riesig.status === 413, alle.map((a) => [a.status, a.zeilen]));
  pruefe('D2 der Grund ist zu unterscheiden: kaputtes JSON, leerer Körper, Stapel, keine JSON-RPC-Nachricht (aus dem Transport), nicht unterstützte Protokoll-Version (mit der verlangten Version und der Methode)',
    /kein_json – Die Anfrage ist kein gültiges JSON/.test(kaputt.zeilen[0]) && /kein_json – Die Anfrage hat keinen Inhalt/.test(leer.zeilen[0]) && /stapel/.test(stapel.zeilen[0])
    && /Invalid JSON-RPC message/.test(keinRpc.zeilen[0]) && /Unsupported protocol version/.test(version.zeilen[0]) && /MCP-Protocol-Version 2099-01-01/.test(version.zeilen[0]) && /Methode tools\/list/.test(version.zeilen[0])
    && /\(GET\)/.test(get.zeilen[0]) && /zu_gross/.test(riesig.zeilen[0]), alle.map((a) => a.zeilen[0]));
  const text = alle.flatMap((a) => a.zeilen).join('\n');
  pruefe('D3 in keiner Zeile: das Token, ein Stück davon, der Inhalt der Anfrage, die Kennung oder Adresse des Nutzers',
    !text.includes(token) && !text.includes(token.split('.')[1]) && !text.includes(token.split('.')[2]) && !text.includes(GEHEIM) && !text.includes(dora.id) && !text.includes('dora@') && !/Bearer/i.test(text) && alle.every((a) => a.zeilen[0].length < 420), text);
  const gut = await frage({ method: 'POST', headers: kopf, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  const ohne = await frage({ method: 'POST', headers: { ...kopf, authorization: '' }, body: '{}' });
  const typ = await frage({ method: 'POST', headers: { ...kopf, 'content-type': 'text/plain' }, body: 'x' });
  const vorab = await frage({ method: 'OPTIONS', headers: {} });
  pruefe('D4 was keine solche Ablehnung ist, bleibt still: 200, 401 (Anmeldung), 415, 204 (Vorab-Anfrage)',
    gut.status === 200 && ohne.status === 401 && typ.status === 415 && vorab.status === 204 && [gut, ohne, typ, vorab].every((a) => a.zeilen.length === 0), [gut, ohne, typ, vorab].map((a) => [a.status, a.zeilen]));
  pruefe('D5 die Antwort an das Programm bleibt, wie sie war (der Körper ist noch lesbar)', (await kaputt.antwort.json()).error === 'kein_json' && (await version.antwort.json()).error?.code === -32000);
  // Ohne eigenes Ziel geht die Zeile an console.warn — das Protokoll der Laufzeit
  const standard = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch });
  const echt = console.warn; const gefangen = []; console.warn = (...a) => gefangen.push(a.join(' '));
  try { await standard(new Request(MCP_URL, { method: 'POST', headers: kopf, body: '{nein' })); } finally { console.warn = echt; }
  pruefe('D6 Vorgabe: die Zeile geht an console.warn', gefangen.length === 1 && /^PixiNotes-MCP: Anfrage abgelehnt – HTTP 400 \(POST\): kein_json/.test(gefangen[0]), gefangen);
}

// ══ G: Quellen ═════════════════════════════════════════════════════════
if (will('G')) {
  console.log('\n════ G: Quellen – Sandbox unverändert, eine Quelle für beide Server, Doku ════');
  const karte = lies('src/components/nodes/HtmlAppCard.tsx');
  const sandboxQuelle = /const SANDBOX = '([^']+)';/.exec(karte)?.[1];
  pruefe('G1 die Sandbox der HTML-App-Karte ist unverändert (ohne allow-same-origin und ohne Navigation des Fensters)',
    sandboxQuelle === SANDBOX && /const SANDBOX_LIVE = `\$\{SANDBOX\} allow-same-origin`;/.test(karte) && (karte.match(/sandbox=\{SANDBOX\}/g) ?? []).length === 2, sandboxQuelle);
  const plan = lies('src/lib/kiPlan.ts') + lies('src/lib/kiModule.ts');
  pruefe('G2 die eingebaute KI der App kennt die Operationen nicht – fremden Code legt nur ein verbundenes Programm über die Schnittstelle an',
    !/"op":"htmlapp"|edit_htmlapp/.test(plan) && /o\.op === 'htmlapp'/.test(lies('mcp/motor.ts')));
  const lokal = lies('mcp/server.ts'); const fern = lies('mcp/http.ts');
  pruefe('G3 eine Quelle für beide Server: weder der lokale noch der für draußen beschreibt ein Werkzeug oder eine Operation selbst',
    !/registerTool|htmlapp/.test(lokal) && !/registerTool|htmlapp/.test(fern) && (lies('mcp/werkzeuge.ts').match(/registerTool\(/g) ?? []).length === 8);   // M568: dazu pixinotes_hochladen; M573: pixinotes_datei_abrufen
  const konto = lies('mcp/kontoSpeicher.ts');
  pruefe('G4 der Quelltext geht mit dem Token des Nutzers in dessen eigenen Ordner – kein Verwaltungs-Schlüssel, keine neue Tabelle, keine Migration',
    /storage\/v1\/object/.test(konto) && /encodeURIComponent\(userId\)/.test(konto) && !/service_role|SERVICE_ROLE|sb_secret/.test(konto + lies('mcp/motor.ts') + lies('mcp/werkzeuge.ts'))
    && !readdirSync(path.join(__repo, 'supabase', 'migrations')).some((f) => /m566|html/i.test(f)));
  pruefe('G5 die Gestalt-Prüfung kennt das neue Feld der Karte (fassung), der Typ nennt es', /htmlapp: \{ felder: \{[^}]*fassung: 'textOpt'/.test(lies('src/lib/sicherGestalt.ts')) && /fassung\?: string;/.test(lies('src/types.ts')));
  const notizen = readdirSync(path.join(__repo, 'docs/meilensteine')).join(' ');
  pruefe('G6 Meilenstein-Notiz und docs/MCP.md beschreiben die HTML-Apps', /M566/.test(notizen) && /htmlapp/.test(lies('docs/MCP.md')) && /edit_htmlapp/.test(lies('docs/MCP.md')) && /Dateispeicher/.test(lies('docs/MCP.md')));
}

app.close(); sbServer.close(); sbServer.closeAllConnections?.();
console.log(`\nM566: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
