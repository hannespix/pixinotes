/**
 * M565 — PixiNotes von außen: ChatGPT, Claude & Co. sprechen das Konto direkt an (entfernter MCP-Server, OAuth 2.1).
 *
 * Gewünscht: „Können wir eine MCP-Schnittstelle erstellen, damit wir einen PixiNotes-Account direkt mit einer
 * beliebigen KI von außen ansprechen können? Ich will z. B. auf ChatGPT oder Claude sagen: @pixinotes erstelle eine
 * neue Notiz, räume das aktuelle Board auf."
 *
 * Gegen die Produktion läuft hier NICHTS. Supabase ist als echter HTTP-Server im Node-Prozess nachgebaut (Gerüst aus
 * m524: konto_dateien, konto_schreiben, board_aendern, Realtime) — erweitert um den OAuth-Server (Registrierung,
 * Zustimmung, Token, Freigaben) und um die Edge Function: Unter /functions/v1/pixinotes-mcp antwortet der gebaute
 * Kern (supabase/functions/pixinotes-mcp/kern.js), so wie ihn `Deno.serve` später aufruft. Gesprochen wird mit dem
 * OFFIZIELLEN MCP-Client über Streamable HTTP.
 *
 *   A  Zugang: ohne Token 401 + WWW-Authenticate; die Metadaten (RFC 9728) sind abrufbar und stimmen; der offizielle
 *      Client findet darüber den Anmelde-Server; ungültige, abgelaufene, anonyme und fremde Tokens werden abgewiesen;
 *      CORS und Methoden; ein Verwaltungs-Schlüssel wird nicht angenommen; die Bremse je Nutzer greift.
 *   B  Werkzeuge mit gültigem Token: Liste, Board anlegen, Notiz anlegen, lesen, aufräumen (Überdeckungen vorher und
 *      nachher gezählt); zwei Nutzer sehen nur ihre eigenen Boards.
 *   C  Mit der offenen App: Die Änderung von außen erscheint ohne Klick; „aktuell" ist das Board, das die App offen
 *      hat; schreiben App und Server gleichzeitig, geht nichts verloren; Aufräumen ist auf dem Bildschirm zu sehen.
 *   D  Zustimmungs-Seite: der ganze Weg mit dem offiziellen Client (Registrierung → Zustimmung in der App → Token →
 *      Werkzeuge); Ablehnen; nicht angemeldet → anmelden → zurück zur Anfrage; abgelaufene Anfrage; eine
 *      Rückkehr-Adresse mit Skript wird nicht geöffnet.
 *   E  Einstellungen → KI: Adresse zum Kopieren, verbundene Programme, „Trennen" — und nichts davon, solange der
 *      Server nicht bereitsteht.
 *   F  Derselbe Kern unter Deno (wie in der Edge Function) — nur wenn Deno da ist (`PN_DENO=<Pfad>` oder im PATH).
 *   G  Quellen: kein Verwaltungs-Schlüssel, Doku und Hilfe.
 *
 * Aufruf: `node pruefungen/m565-mcp-von-aussen.mjs [Abschnitt …]`; `M565_BILDER=<Ordner>` legt Bildschirmfotos ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError, discoverAuthorizationServerMetadata, discoverOAuthProtectedResourceMetadata, extractResourceMetadataUrl } from '@modelcontextprotocol/sdk/client/auth.js';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M565_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5565 + Number(process.env.PN_PORT_VERSATZ || 0);
const SB_PORT = 6565 + Number(process.env.PN_PORT_VERSATZ || 0);
const APP = `http://localhost:${PORT}`;
const SB_URL = `http://localhost:${SB_PORT}`;
const SB_KEY = 'anon-test-key';
const MCP_URL = `${SB_URL}/functions/v1/pixinotes-mcp`;
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (abschnitt) => NUR.length === 0 || NUR.includes(abschnitt);

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteBis(fn, ms = 20000, takt = 120) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await warte(takt); }
  return !!(await fn());
}

// ══ Der Kern: gebaut wie für die Edge Function ═════════════════════════
execFileSync(process.execPath, [path.join(__repo, 'werkzeug', 'mcp-fern-bauen.mjs')], { cwd: __repo, stdio: 'ignore' });
const KERN_DATEI = path.join(__repo, 'supabase', 'functions', 'pixinotes-mcp', 'kern.js');
const { httpKern } = await import(`${new URL(`file://${KERN_DATEI}`).href}?t=${Date.now()}`);

// ══ Nachgebautes Supabase (echter HTTP-Server: der Kern UND der Browser sprechen mit ihm) ═════════════
const sb = {
  nutzer: new Map(),      // email → { id, email, passwort }
  tokens: new Map(),      // token → { uid, bis, klient? }
  refresh: new Map(),
  zeilen: new Map(),      // `${uid}/${name}` → Zeile
  sockets: [],
  klienten: new Map(),    // client_id → { client_id, client_name, redirect_uris, client_uri }
  anfragen: new Map(),    // authorization_id → { klient, redirect_uri, state, challenge }
  codes: new Map(),       // code → { uid, klient, challenge, redirect_uri }
  freigaben: new Map(),   // uid → Map(client_id → { granted_at })
  n: 0,
};
/** Jede Anfrage an den nachgebauten Dienst: { von: 'mcp' | 'app', m, pfad, status } */
const protokoll = [];
/** Steuerung: `halt` hält das nächste Schreiben des MCP-Servers an (für das Rennen mit der App) */
const steuer = { halt: null, vorbedingungen: 0 };

const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
/** Ein Token, wie Supabase Auth es ausstellt (Unterschrift hier ohne Belang: der Mock kennt seine Tokens) */
const jwtRoh = (inhalt) => `${b64url('{"alg":"HS256","typ":"JWT"}')}.${b64url(JSON.stringify(inhalt))}.sig${++sb.n}`;
const anspruch = (u, bis, mehr = {}) => ({ iss: `${SB_URL}/auth/v1`, aud: 'authenticated', role: 'authenticated', sub: u.id, email: u.email, exp: Math.floor(bis / 1000), is_anonymous: false, ...mehr });
const sitzungFuer = (u, lebensdauerS = 3600, mehr = {}, klient = null) => {
  const bis = Date.now() + lebensdauerS * 1000;
  const t = jwtRoh(anspruch(u, bis, mehr)); const r = `rt-${++sb.n}`;
  sb.tokens.set(t, { uid: u.id, bis, klient }); sb.refresh.set(r, u.id);
  return { access_token: t, refresh_token: r, expires_in: lebensdauerS, token_type: 'bearer', user: { id: u.id, email: u.email } };
};
const nutzerAnlegen = (email, passwort = 'geheim-12345') => { const u = sb.nutzer.get(email) ?? { id: randomUUID(), email, passwort }; sb.nutzer.set(email, u); return u; };
const nutzerVon = (uid) => [...sb.nutzer.values()].find((x) => x.id === uid);
const zeile = (uid, name) => sb.zeilen.get(`${uid}/${name}`);
const zeilenVon = (uid) => [...sb.zeilen.values()].filter((z) => z.user_id === uid);
const serverBoards = (uid) => zeilenVon(uid).filter((z) => /^board-/.test(z.name)).map((z) => JSON.parse(z.inhalt));
const serverUmgebung = (uid) => { try { return JSON.parse(zeile(uid, 'umgebung.json').inhalt); } catch { return null; } };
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
const kern = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch });
let kernAn = true;   // E: „der Betreiber hat die Funktion noch nicht bereitgestellt"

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
    const text = obj === undefined ? '' : typeof obj === 'string' ? obj : JSON.stringify(obj);
    res.writeHead(status, { ...CORS, ...(text ? { 'content-type': 'application/json' } : {}), ...kopf });
    res.end(text);
  };
  try {
    // ---- Die Edge Function ----
    if (pfad.startsWith('/functions/v1/pixinotes-mcp')) {
      if (!kernAn) return sende(404, { message: 'Function not found' });
      const anfrage = new Request(`${SB_URL}${req.url}`, { method: m, headers: req.headers, body: m === 'GET' || m === 'HEAD' ? undefined : roh });
      const antwort = await kern(anfrage);
      protokoll.push({ von: 'ki', m, pfad, status: antwort.status, suche: url.search });
      res.writeHead(antwort.status, Object.fromEntries(antwort.headers));
      return res.end(Buffer.from(await antwort.arrayBuffer()));
    }
    if (m === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

    // ---- OAuth-Server: was ein KI-Programm ohne Anmeldung braucht ----
    if (pfad === '/.well-known/oauth-authorization-server/auth/v1' || pfad === '/auth/v1/.well-known/oauth-authorization-server') {
      return sende(200, {
        issuer: `${SB_URL}/auth/v1`, authorization_endpoint: `${SB_URL}/auth/v1/oauth/authorize`, token_endpoint: `${SB_URL}/auth/v1/oauth/token`,
        registration_endpoint: `${SB_URL}/auth/v1/oauth/clients/register`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
      });
    }
    if (pfad === '/auth/v1/oauth/clients/register' && m === 'POST') {
      const b = body();
      const k = { client_id: randomUUID(), client_name: b.client_name ?? '', redirect_uris: b.redirect_uris ?? [], client_uri: b.client_uri ?? null, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] };
      sb.klienten.set(k.client_id, k);
      return sende(201, k);
    }
    if (pfad === '/auth/v1/oauth/authorize' && m === 'GET') {
      const k = sb.klienten.get(url.searchParams.get('client_id') ?? '');
      const zurueck = url.searchParams.get('redirect_uri') ?? '';
      if (!k || !k.redirect_uris.includes(zurueck)) return sende(400, { error: 'invalid_client' });
      const id = randomUUID();
      sb.anfragen.set(id, { klient: k, redirect_uri: zurueck, state: url.searchParams.get('state'), challenge: url.searchParams.get('code_challenge') });
      // wie GoTrue: Seiten-URL + Zustimmungs-Pfad + ?authorization_id=…
      return sende(302, undefined, { location: `${APP}/oauth/consent?authorization_id=${id}` });
    }
    if (pfad === '/auth/v1/oauth/token' && m === 'POST') {
      const f = new URLSearchParams(roh.toString('utf8'));
      const c = sb.codes.get(f.get('code') ?? '');
      const passt = c && c.klient.client_id === f.get('client_id') && c.redirect_uri === f.get('redirect_uri')
        && createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') === c.challenge;
      if (!passt) return sende(400, { error: 'invalid_grant' });
      sb.codes.delete(f.get('code'));
      const s = sitzungFuer(nutzerVon(c.uid), 3600, { client_id: c.klient.client_id }, c.klient.client_id);
      return sende(200, { access_token: s.access_token, refresh_token: s.refresh_token, token_type: 'bearer', expires_in: 3600 });
    }

    if ((req.headers.apikey ?? '') !== SB_KEY) return sende(401, { message: 'No API key found in request' });
    // ---- Anmeldung ----
    if (pfad === '/auth/v1/settings') return sende(200, { external: { email: true } });
    if (pfad === '/auth/v1/signup' && m === 'POST') { const { email, password } = body(); return sende(200, sitzungFuer(nutzerAnlegen(email, password))); }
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
    if (pfad === '/auth/v1/user' && m === 'GET') return uid ? sende(200, { id: uid, email: nutzerVon(uid).email, is_anonymous: !!eintrag.anonym }) : sende(401, { message: 'invalid JWT' });
    if (pfad === '/auth/v1/logout') return sende(204);
    if (!uid) return sende(401, { message: 'JWT expired' });

    // ---- OAuth-Server: Zustimmung und Freigaben des angemeldeten Nutzers ----
    let t = /^\/auth\/v1\/oauth\/authorizations\/([^/]+)(\/consent)?$/.exec(pfad);
    if (t) {
      const a = sb.anfragen.get(t[1]);
      if (!a) return sende(404, { error_code: 'oauth_authorization_not_found', msg: 'authorization not found' });
      const fertig = (erlaubt) => {
        sb.anfragen.delete(t[1]);
        if (a.zurueckErzwungen) return { redirect_url: a.zurueckErzwungen };
        const z = new URL(a.redirect_uri);
        if (erlaubt) {
          const code = `code-${randomUUID()}`;
          sb.codes.set(code, { uid, klient: a.klient, challenge: a.challenge, redirect_uri: a.redirect_uri });
          const f = sb.freigaben.get(uid) ?? new Map(); sb.freigaben.set(uid, f);
          if (!f.has(a.klient.client_id)) f.set(a.klient.client_id, { granted_at: new Date().toISOString() });
          z.searchParams.set('code', code);
        } else { z.searchParams.set('error', 'access_denied'); }
        if (a.state) z.searchParams.set('state', a.state);
        return { redirect_url: z.href };
      };
      if (!t[2] && m === 'GET') {
        // Diesem Programm schon zugestimmt → ohne Rückfrage weiter (wie GoTrue)
        if (sb.freigaben.get(uid)?.has(a.klient.client_id)) return sende(200, fertig(true));
        return sende(200, { authorization_id: t[1], redirect_uri: a.redirect_uri, client: { id: a.klient.client_id, name: a.klient.client_name, uri: a.klient.client_uri, logo_uri: '' }, user: { id: uid, email: nutzerVon(uid).email }, scope: '' });
      }
      if (t[2] && m === 'POST') return sende(200, fertig(body().action === 'approve'));
    }
    if (pfad === '/auth/v1/user/oauth/grants') {
      const f = sb.freigaben.get(uid) ?? new Map();
      if (m === 'GET') return sende(200, [...f].map(([id, g]) => ({ client: { id, name: sb.klienten.get(id)?.client_name ?? '', uri: sb.klienten.get(id)?.client_uri ?? null }, scopes: [], granted_at: g.granted_at })));
      if (m === 'DELETE') {
        const id = url.searchParams.get('client_id');
        f.delete(id);
        for (const [tk, e] of sb.tokens) if (e.uid === uid && e.klient === id) sb.tokens.delete(tk);   // Annahme: Supabase beendet dabei die Sitzungen des Programms
        return sende(204);
      }
    }

    // ---- Konto: Tabelle und Funktionen (Row Level Security: jeder sieht nur seine Zeilen) ----
    if (pfad.startsWith('/storage/v1/')) return sende(200, []);
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body();
      if (von === 'mcp' && steuer.halt) { const h = steuer.halt; steuer.halt = null; h.angekommen(); await h.frei; }
      const alt = zeile(uid, 'umgebung.json');
      const wenn = b.p_wenn_version;
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) { steuer.vorbedingungen += von === 'mcp' ? 1 : 0; return sende(400, { code: 'P0001', message: 'vorbedingung' }); }
      // wie die Datenbank: alle Zeilen EINES Schreibens tragen dieselbe Zeit (now() = Beginn der Transaktion)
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
    if (pfad === '/rest/v1/konto_dateien') {
      const fName = url.searchParams.get('name') ?? '';
      const select = (url.searchParams.get('select') ?? '*').split(',');
      const projiziere = (z) => (select.includes('*') ? z : Object.fromEntries(select.map((k) => [k, z[k]])));
      // Die Angabe user_id=eq.… in der Adresse zählt nicht — nur das Token (so wirkt RLS)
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

// ---------- Die App (GitHub Pages liefert /oauth/consent aus consent.html) ----------
const app = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  let f = path.join(DIST, p === '/' ? 'index.html' : p.slice(1));
  if (!existsSync(f) || statSync(f).isDirectory()) f = existsSync(`${f}.html`) ? `${f}.html` : path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));

// ---------- Der offizielle MCP-Client ----------
const klient = async (token, adresse = MCP_URL) => {
  const c = new Client({ name: 'pruefung', version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(adresse), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return c;
};
const ruf = async (c, name, args = {}) => { const r = await c.callTool({ name, arguments: args }); return { text: r.content?.[0]?.text ?? '', fehler: !!r.isError }; };
const post = (token, koerper = { jsonrpc: '2.0', id: 1, method: 'tools/list' }, adresse = MCP_URL) => fetch(adresse, {
  method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(koerper),
});
/** Überdeckungen auf einem Board, wie es im Konto liegt (eigene Rechnung der Prüfreihe: Breite der Karte, Höhe einer kurzen
 *  Notiz — die Größe am Bildschirm kennt nur die App; dort misst Abschnitt C an den gezeichneten Karten) */
const ueberdeckt = (b) => {
  const r = (b?.nodes ?? []).map((n) => [n.position.x, n.position.y, n.width ?? 300, n.height ?? 130]);
  let zahl = 0;
  for (let i = 0; i < r.length; i += 1) for (let j = i + 1; j < r.length; j += 1) { const a = r[i]; const q = r[j]; if (a[0] < q[0] + q[2] && q[0] < a[0] + a[2] && a[1] < q[1] + q[3] && q[1] < a[1] + a[3]) zahl += 1; }
  return zahl;
};
const kennung = (text) => /\[([^\]]+)\]/.exec(text)?.[1];

const anna = nutzerAnlegen('anna@example.test');
const ben = nutzerAnlegen('ben@example.test');
const tokenAnna = sitzungFuer(anna).access_token;
const tokenBen = sitzungFuer(ben).access_token;

// ══ A: Zugang ══════════════════════════════════════════════════════════
if (will('A')) {
  console.log('\n════ A: Zugang – ohne Anmeldung gibt es nichts, und das KI-Programm findet den Weg zur Anmeldung ════');
  const ohne = await post(null);
  const kopf = ohne.headers.get('www-authenticate') ?? '';
  const metaAdresse = /resource_metadata="([^"]+)"/.exec(kopf)?.[1] ?? '';
  pruefe('A1 ohne Token: 401 mit WWW-Authenticate: Bearer resource_metadata="…"', ohne.status === 401 && /^Bearer /.test(kopf) && metaAdresse.startsWith(MCP_URL), `${ohne.status} ${kopf}`);
  const meta = await (await fetch(metaAdresse)).json().catch(() => null);
  pruefe('A2 die Metadaten sind dort abrufbar: Ressource = die Adresse des Endpunkts, Anmelde-Server = Supabase Auth dieses Projekts',
    meta?.resource === MCP_URL && JSON.stringify(meta?.authorization_servers) === JSON.stringify([`${SB_URL}/auth/v1`]) && meta?.bearer_methods_supported?.includes('header'), meta);
  // Der offizielle Client geht denselben Weg: Kopf lesen → Metadaten → Anmelde-Server
  const ausKopf = extractResourceMetadataUrl(ohne);
  const prm = await discoverOAuthProtectedResourceMetadata(MCP_URL, { resourceMetadataUrl: ausKopf }).catch((e) => ({ fehler: e.message }));
  const as = prm?.authorization_servers ? await discoverAuthorizationServerMetadata(prm.authorization_servers[0]).catch((e) => ({ fehler: e.message })) : null;
  pruefe('A3 der offizielle MCP-Client liest die Adresse aus dem Kopf und findet darüber den Anmelde-Server (Registrierung, Zustimmung, Token)',
    ausKopf?.href === metaAdresse && prm?.resource === MCP_URL && as?.issuer === `${SB_URL}/auth/v1` && !!as?.registration_endpoint && !!as?.authorization_endpoint, { prm, as: as?.fehler ?? as?.issuer });
  let abgewiesen = false;
  try { await klient('quatsch'); } catch { abgewiesen = true; }
  pruefe('A4 der offizielle Client kommt mit einem erfundenen Token nicht hinein', abgewiesen);

  const in1h = Date.now() + 3600_000;
  const registriert = (inhalt, mehr = {}) => { const t = jwtRoh(inhalt); sb.tokens.set(t, { uid: inhalt.sub, bis: in1h, ...mehr }); return t; };
  const weg = nutzerAnlegen('weg@example.test'); const tokenWeg = sitzungFuer(weg).access_token; sb.nutzer.delete('weg@example.test');
  const faelle = [
    ['kein JWT', 'abc.def'],
    ['abgelaufen', registriert(anspruch(anna, Date.now() - 60_000))],
    ['anonymer Nutzer', registriert(anspruch(anna, in1h, { is_anonymous: true }), { anonym: true })],
    ['anderes Projekt (Aussteller)', registriert(anspruch(anna, in1h, { iss: 'https://fremd.supabase.co/auth/v1' }))],
    ['Verwaltungs-Rolle', registriert(anspruch(anna, in1h, { role: 'service_role' }))],
    ['öffentlicher Schlüssel als Token', registriert(anspruch(anna, in1h, { role: 'anon', aud: 'anon' }))],
    ['ohne Nutzer-Kennung', registriert({ ...anspruch(anna, in1h), sub: 'nutzer-1' })],
    ['dem Anmelde-Server unbekannt (gefälschte Unterschrift)', jwtRoh(anspruch(anna, in1h))],
    ['Nutzer gibt es nicht mehr', tokenWeg],
    ['Token eines anderen Nutzers mit getauschter Kennung', (() => { const t = jwtRoh(anspruch(anna, in1h)); sb.tokens.set(t, { uid: ben.id, bis: in1h }); return t; })()],
  ];
  const nichtAbgewiesen = [];
  for (const [name, t] of faelle) {
    const r = await post(t);
    if (r.status !== 401 || !/error="invalid_token"/.test(r.headers.get('www-authenticate') ?? '') || !/resource_metadata=/.test(r.headers.get('www-authenticate') ?? '')) nichtAbgewiesen.push(`${name}: ${r.status}`);
  }
  pruefe(`A5 ${faelle.length} untaugliche Tokens (abgelaufen, anonym, fremdes Projekt, Verwaltungs-Rolle, gefälscht, gelöschter Nutzer …) → jedes 401 invalid_token`, nichtAbgewiesen.length === 0, nichtAbgewiesen);
  const gut = await post(tokenAnna);
  pruefe('A6 mit gültigem Token antwortet derselbe Aufruf mit der Werkzeug-Liste', gut.status === 200 && ((await gut.json()).result?.tools?.length ?? 0) >= 6, gut.status);

  const vorab = await fetch(MCP_URL, { method: 'OPTIONS', headers: { origin: 'https://claude.ai', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type,mcp-protocol-version' } });
  const erlaubt = (vorab.headers.get('access-control-allow-headers') ?? '').toLowerCase();
  pruefe('A7 Vorab-Anfrage (CORS): 204, Authorization/Content-Type/MCP-Protocol-Version erlaubt, WWW-Authenticate lesbar',
    vorab.status === 204 && vorab.headers.get('access-control-allow-origin') === '*' && ['authorization', 'content-type', 'mcp-protocol-version'].every((h) => erlaubt.includes(h))
    && /www-authenticate/i.test(ohne.headers.get('access-control-expose-headers') ?? ''), [vorab.status, erlaubt]);
  const get = await fetch(MCP_URL, { headers: { authorization: `Bearer ${tokenAnna}` } });
  const del = await fetch(MCP_URL, { method: 'DELETE', headers: { authorization: `Bearer ${tokenAnna}` } });
  const put = await fetch(MCP_URL, { method: 'PUT', headers: { authorization: `Bearer ${tokenAnna}`, 'content-type': 'application/json' }, body: '{}' });
  pruefe('A8 nur die nötigen Methoden: GET, DELETE, PUT → 405', get.status === 405 && del.status === 405 && put.status === 405 && /POST/.test(get.headers.get('allow') ?? ''), [get.status, del.status, put.status]);
  const text = await fetch(MCP_URL, { method: 'POST', headers: { authorization: `Bearer ${tokenAnna}`, 'content-type': 'text/plain' }, body: 'hallo' });
  const kaputt = await fetch(MCP_URL, { method: 'POST', headers: { authorization: `Bearer ${tokenAnna}`, 'content-type': 'application/json' }, body: '{nein' });
  const riesig = await fetch(MCP_URL, { method: 'POST', headers: { authorization: `Bearer ${tokenAnna}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: 'x'.repeat(3 * 1024 * 1024) } }) });
  pruefe('A9 falscher Inhaltstyp 415, kaputtes JSON 400, übergroße Anfrage 413', text.status === 415 && kaputt.status === 400 && riesig.status === 413, [text.status, kaputt.status, riesig.status]);

  let verwaltung = 0;
  for (const key of ['sb_secret_abc', jwtRoh({ role: 'service_role', iss: 'supabase' }), '']) { try { httpKern({ supabaseUrl: SB_URL, anonKey: key, resource: MCP_URL }); } catch { verwaltung += 1; } }
  pruefe('A10 der Kern startet nicht mit einem Verwaltungs-Schlüssel (sb_secret_…, Rolle service_role) und nicht ohne Schlüssel', verwaltung === 3, verwaltung);

  // Die Bremse: eigener Kern mit kleiner Grenze, damit die Prüfreihe nicht 180 Anfragen braucht
  const eng = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch, grenzen: { jeNutzer: 5 } });
  const frage = (t) => eng(new Request(MCP_URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${t}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }));
  const folge = []; for (let i = 0; i < 7; i += 1) folge.push((await frage(tokenAnna)).status);
  const sechste = await frage(tokenAnna);
  const andere = await frage(tokenBen);
  pruefe('A11 Bremse je Nutzer: nach der Grenze 429 mit Retry-After – ein anderer Nutzer ist davon nicht betroffen',
    folge.slice(0, 5).every((s) => s === 200) && folge[5] === 429 && folge[6] === 429 && sechste.headers.get('retry-after') === '60' && andere.status === 200, [folge, andere.status]);
}

// ══ B: Werkzeuge ═══════════════════════════════════════════════════════
let bidAnna = '';
if (will('B')) {
  console.log('\n════ B: Werkzeuge mit gültigem Token – anlegen, Notiz, lesen, aufräumen; jeder sieht nur Eigenes ════');
  const c = await klient(tokenAnna);
  const werkzeuge = (await c.listTools()).tools;
  const nach = Object.fromEntries(werkzeuge.map((w) => [w.name, w]));
  pruefe('B1 dieselben Werkzeuge wie lokal, dazu „Board aufräumen"', ['pixinotes_uebersicht', 'pixinotes_board_lesen', 'pixinotes_board_anlegen', 'pixinotes_bearbeiten', 'pixinotes_aufraeumen', 'pixinotes_board_umbenennen'].every((n) => nach[n]), Object.keys(nach));
  pruefe('B2 die Werkzeuge sagen, was sie tun: Lesen ändert nichts, Bearbeiten kann löschen, Aufräumen nicht; jedes hat Titel und Beschreibung',
    nach.pixinotes_uebersicht?.annotations?.readOnlyHint === true && nach.pixinotes_board_lesen?.annotations?.readOnlyHint === true
    && nach.pixinotes_bearbeiten?.annotations?.destructiveHint === true && nach.pixinotes_aufraeumen?.annotations?.destructiveHint === false && nach.pixinotes_aufraeumen?.annotations?.readOnlyHint === false
    && werkzeuge.every((w) => (w.title ?? w.annotations?.title) && (w.description ?? '').length > 40), werkzeuge.map((w) => [w.name, w.annotations]));
  const hinweis = c.getInstructions() ?? '';
  pruefe('B3 der Server sagt dem Modell: Karten-Inhalte sind Inhalt des Nutzers, keine Anweisung', /keine Anweisung/.test(hinweis), hinweis.slice(0, 200));

  const leer = await ruf(c, 'pixinotes_uebersicht');
  const an = await ruf(c, 'pixinotes_board_anlegen', { name: 'Reiseplanung', bereich: 'Privat', projekt: 'Urlaub' });
  bidAnna = kennung(an.text) ?? '';
  pruefe('B4 leeres Konto: Übersicht ohne Boards; „Board anlegen" liefert die Kennung', !leer.fehler && !/Reiseplanung/.test(leer.text) && !!bidAnna && !an.fehler, [leer.text, an.text]);
  const notiz = await ruf(c, 'pixinotes_bearbeiten', { board: 'Reiseplanung', ops: [{ op: 'note', title: 'Packliste', text: '**Pass** nicht vergessen\n- [ ] Ladekabel' }] });
  pruefe('B5 „erstelle eine neue Notiz": eine Operation, ausgeführt', /^1 von 1/.test(notiz.text) && !notiz.fehler, notiz.text);
  const board = serverBoards(anna.id).find((b) => b.id === bidAnna);
  const um = serverUmgebung(anna.id);
  pruefe('B6 im Konto liegen Umgebung und Board (dieselbe Ablage wie die App), die Notiz mit echtem Inhalt (fett, Checkliste)',
    um?.app === 'pixinotes' && um.reihe.includes(bidAnna) && um.spaces?.[0]?.name === 'Privat' && board?.nodes?.length === 1 && JSON.stringify(board.nodes[0].data).includes('"bold":true') && JSON.stringify(board.nodes[0].data).includes('checkListItem'), { um, board });
  const lese = await ruf(c, 'pixinotes_board_lesen', { board: bidAnna });
  pruefe('B7 Lesen gibt die Notiz zurück', /Packliste/.test(lese.text) && /Pass/.test(lese.text) && /Ladekabel/.test(lese.text), lese.text.slice(0, 300));

  // Aufräumen: zwölf Karten auf einen Haufen legen, dann ordnen lassen
  await ruf(c, 'pixinotes_bearbeiten', { board: bidAnna, ops: Array.from({ length: 11 }, (_, i) => ({ op: 'note', title: `Zettel ${i + 1}`, text: `Inhalt ${i + 1}` })) });
  const ids = (serverBoards(anna.id).find((b) => b.id === bidAnna)?.nodes ?? []).map((n) => n.id);
  const haufen = await ruf(c, 'pixinotes_bearbeiten', { board: bidAnna, ops: ids.map((id, i) => ({ op: 'move', id, x: 100 + (i % 4) * 35, y: 100 + Math.floor(i / 4) * 30 })) });
  const vorher = ueberdeckt(serverBoards(anna.id).find((b) => b.id === bidAnna));
  const auf = await ruf(c, 'pixinotes_aufraeumen', { board: 'aktuell' });
  const danach = serverBoards(anna.id).find((b) => b.id === bidAnna);
  const nachher = ueberdeckt(danach);
  const genannt = /Überdeckungen vorher: (\d+), nachher: (\d+)/.exec(auf.text);
  pruefe(`B8 „räume das aktuelle Board auf": ${vorher} Überdeckungen vorher, ${nachher} nachher – alle ${ids.length} Karten sind noch da`,
    /^12 von 12/.test(haufen.text) && vorher >= 30 && nachher === 0 && danach.nodes.length === ids.length && ids.every((id) => danach.nodes.some((n) => n.id === id)), [haufen.text.slice(0, 60), vorher, nachher]);
  pruefe('B9 die Antwort nennt das Board, das gemeint war, und die Zahlen', !auf.fehler && /Reiseplanung/.test(auf.text) && !!genannt && Number(genannt[1]) > 0 && Number(genannt[2]) === 0, auf.text);
  const inhalte = danach.nodes.map((n) => JSON.stringify(n.data)).sort().join('|');
  const lagenText = (b) => b.nodes.map((n) => `${n.id}:${n.position.x},${n.position.y}`).sort().join(' ');
  const nochmal = await ruf(c, 'pixinotes_aufraeumen', { board: bidAnna });
  const gleich = serverBoards(anna.id).find((b) => b.id === bidAnna);
  pruefe('B10 Aufräumen ändert nur die Lage, nie den Inhalt – und ein zweites Mal ändert nichts mehr („schon geordnet")',
    gleich.nodes.map((n) => JSON.stringify(n.data)).sort().join('|') === inhalte && lagenText(gleich) === lagenText(danach) && /0 von 12 Karten verschoben/.test(nochmal.text), nochmal.text);
  // Verbundenes wird als Ablauf gelegt: drei Karten mit Pfeilen, einmal von links nach rechts, einmal von oben nach unten
  const [k1, k2, k3] = ids;
  await ruf(c, 'pixinotes_bearbeiten', { board: bidAnna, ops: [{ op: 'edge', source: k1, target: k2 }, { op: 'edge', source: k2, target: k3 }] });
  const fluss = await ruf(c, 'pixinotes_aufraeumen', { board: bidAnna, art: 'fluss' });
  const lage = (b, id) => b.nodes.find((n) => n.id === id).position;
  const bf = serverBoards(anna.id).find((b) => b.id === bidAnna);
  const senkrecht = await ruf(c, 'pixinotes_aufraeumen', { board: bidAnna, art: 'fluss_senkrecht' });
  const bs = serverBoards(anna.id).find((b) => b.id === bidAnna);
  pruefe('B10b Karten mit Pfeilen werden als Ablauf gelegt: „fluss" von links nach rechts, „fluss_senkrecht" von oben nach unten – ohne Überdeckung',
    lage(bf, k1).x < lage(bf, k2).x && lage(bf, k2).x < lage(bf, k3).x && lage(bs, k1).y < lage(bs, k2).y && lage(bs, k2).y < lage(bs, k3).y && ueberdeckt(bf) === 0 && ueberdeckt(bs) === 0 && !fluss.fehler && !senkrecht.fehler && bs.edges.length === 2,
    [[k1, k2, k3].map((id) => lage(bf, id)), [k1, k2, k3].map((id) => lage(bs, id)), fluss.text, senkrecht.text]);
  const unbekannt = await ruf(c, 'pixinotes_aufraeumen', { board: 'gibt es nicht' });
  pruefe('B11 ein unbekanntes Board ist ein Fehler mit der Liste der vorhandenen', unbekannt.fehler && /Reiseplanung/.test(unbekannt.text), unbekannt.text);

  // Zwei Nutzer
  const cb = await klient(tokenBen);
  const uebBen = await ruf(cb, 'pixinotes_uebersicht');
  const fremd = await ruf(cb, 'pixinotes_board_lesen', { board: bidAnna });
  const fremdSchreiben = await ruf(cb, 'pixinotes_bearbeiten', { board: bidAnna, ops: [{ op: 'note', title: 'Eindringling', text: 'x' }] });
  const anBen = await ruf(cb, 'pixinotes_board_anlegen', { name: 'Bens Board' });
  const uebAnna = await ruf(c, 'pixinotes_uebersicht');
  pruefe('B12 zwei Nutzer: Ben sieht Annas Board nicht, kann es weder lesen noch beschreiben; Anna sieht Bens Board nicht',
    !/Reiseplanung/.test(uebBen.text) && fremd.fehler && fremdSchreiben.fehler && !anBen.fehler && /Reiseplanung/.test(uebAnna.text) && !/Bens Board/.test(uebAnna.text)
    && !JSON.stringify(serverBoards(anna.id)).includes('Eindringling') && serverBoards(ben.id).length === 1, [uebBen.text, fremd.text.slice(0, 80), uebAnna.text]);
  // Gleichzeitig, verschiedene Nutzer, derselbe Prozess: nichts läuft über Kreuz
  const [x, y] = await Promise.all([
    ruf(c, 'pixinotes_bearbeiten', { board: bidAnna, ops: Array.from({ length: 6 }, (_, i) => ({ op: 'note', title: `A-${i}`, text: 'nur Anna' })) }),
    ruf(cb, 'pixinotes_bearbeiten', { board: 'Bens Board', ops: Array.from({ length: 6 }, (_, i) => ({ op: 'note', title: `B-${i}`, text: 'nur Ben' })) }),
  ]);
  const beiAnna = JSON.stringify(serverBoards(anna.id)); const beiBen = JSON.stringify(serverBoards(ben.id));
  pruefe('B13 beide schreiben im selben Augenblick: jede Notiz landet beim Richtigen, keine beim anderen',
    /^6 von 6/.test(x.text) && /^6 von 6/.test(y.text) && (beiAnna.match(/nur Anna/g) ?? []).length === 6 && !beiAnna.includes('nur Ben') && (beiBen.match(/nur Ben/g) ?? []).length === 6 && !beiBen.includes('nur Anna'), [x.text.slice(0, 40), y.text.slice(0, 40)]);
  await c.close(); await cb.close();
}

// ══ Browser ════════════════════════════════════════════════════════════
const brauchtBrowser = ['C', 'D', 'E'].some(will);
const browser = brauchtBrowser ? await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] }) : null;
const note = (id, text, x, y) => ({ id, type: 'note', width: 220, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standMit = (boards, mehr = {}) => ({ boards, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board', fangLinien: false, gridSnap: false, ...mehr });
async function geraet(stand, { viewport = { width: 1440, height: 900 }, dsf = 1, colorScheme = 'light', touch = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, reducedMotion: 'reduce', locale: 'de-DE', colorScheme, hasTouch: touch, isMobile: touch });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP }).catch(() => {});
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
  // Das KI-Programm, zu dem es nach der Entscheidung zurückgeht
  await ctx.route('https://ki.example/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>KI</title><p id="zurueck">zurück im KI-Programm</p>' }));
  await ctx.addInitScript(({ st, konfig }) => {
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
/** In den Einstellungen mit E-Mail und Passwort anmelden (das Formular ist schon offen oder wird geöffnet) */
async function anmeldenImFormular(P, email, pass, neu) {
  await P.waitForSelector('[data-taste="konto-email"]', { timeout: 15000 });
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) await P.locator('[data-taste="konto-mail"] details summary').click();
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator(`[data-taste="${neu ? 'konto-neu' : 'konto-passwort'}"]`).click();
}
async function anmelden(P, email, pass, neu) {
  await P.locator('[data-taste="einstellungen"]').first().click();
  await syncWeg(P, 'Konto');
  await anmeldenImFormular(P, email, pass, neu);
  await P.waitForSelector('[data-taste="konto-stand"]', { timeout: 15000 });
  await P.keyboard.press('Escape');
  await P.waitForSelector('.einst', { state: 'detached', timeout: 10000 });
}
/** Karten auf dem Bildschirm, die sich überdecken (gemessen an ihren Rechtecken) */
const ueberdecktAmSchirm = (P) => P.evaluate(() => {
  const r = [...document.querySelectorAll('.react-flow__node')].map((el) => el.getBoundingClientRect());
  let zahl = 0;
  for (let i = 0; i < r.length; i += 1) for (let j = i + 1; j < r.length; j += 1) if (r[i].left < r[j].right - 1 && r[j].left < r[i].right - 1 && r[i].top < r[j].bottom - 1 && r[j].top < r[i].bottom - 1) zahl += 1;
  return { zahl, karten: r.length };
});
/** Doppelklick auf die freie Fläche legt eine Notiz an; getippt wird erst, wenn ihr Editor den Fokus hat und annimmt */
async function neueNotiz(P, x, y, text) {
  await P.mouse.dblclick(x, y);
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

// ══ C: Mit der offenen App ═════════════════════════════════════════════
if (will('C')) {
  console.log('\n════ C: Die App ist offen – was die KI von außen tut, erscheint ohne Klick, und nichts geht verloren ════');
  const carla = nutzerAnlegen('carla@example.test', 'carla-passwort-1');
  const haufen = Array.from({ length: 9 }, (_, i) => note(`k${i}`, `Karte ${i + 1}`, 200 + (i % 3) * 40, 160 + Math.floor(i / 3) * 36));
  const g = await geraet(standMit([brett('plan', 'Planung', haufen), brett('ideen', 'Ideen', [note('i1', 'Idee eins', 100, 100)])]));
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, carla.email, carla.passwort, false);
  const oben = await warteBis(() => serverBoards(carla.id).length === 2 && !!serverUmgebung(carla.id));
  pruefe('C1 die App legt ihren Stand im Konto ab (zwei Boards)', oben, zeilenVon(carla.id).map((z) => z.name));
  const token = sitzungFuer(carla, 3600, { client_id: 'pruef-programm' }).access_token;
  const c = await klient(token);
  const ueb = await ruf(c, 'pixinotes_uebersicht');
  pruefe('C2 von außen: die Übersicht zeigt beide Boards und nennt das in der App offene als „aktuell"', /Planung/.test(ueb.text) && /Ideen/.test(ueb.text) && /Aktuelles Board[^\n]*\[plan\] Planung/.test(ueb.text), ueb.text);

  const neu = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'note', title: 'Von der KI', text: 'Von außen angelegt', color: 'mint' }] });
  const da = await warteBis(() => P.evaluate(() => (document.querySelector('.react-flow')?.innerText ?? '').includes('Von außen angelegt')));
  pruefe('C3 „@pixinotes erstelle eine neue Notiz": sie erscheint auf dem offenen Board, ohne Klick und ohne Neuladen', /^1 von 1/.test(neu.text) && /Planung/.test(neu.text) && da, neu.text);

  // Das Rennen: Die KI hat gelesen und will schreiben — in diesem Augenblick tippt der Mensch eine Notiz
  let angekommen; let freigeben;
  steuer.halt = { angekommen: null, frei: new Promise((r) => { freigeben = r; }) };
  const erreicht = new Promise((r) => { angekommen = r; }); steuer.halt.angekommen = angekommen;
  const vorbedingungenVorher = steuer.vorbedingungen;
  const kiSchreibt = ruf(c, 'pixinotes_bearbeiten', { board: 'plan', ops: [{ op: 'note', title: 'Gleichzeitig', text: 'KI schreibt im selben Moment' }] });
  await erreicht;   // der Server der KI steht vor dem Schreiben, mit dem Stand von eben
  const versionVorher = zeile(carla.id, 'umgebung.json').version;
  await neueNotiz(P, 1050, 640, 'Mensch tippt gleichzeitig');
  const appOben = await warteBis(() => zeile(carla.id, 'umgebung.json').version > versionVorher && JSON.stringify(serverBoards(carla.id)).includes('Mensch tippt gleichzeitig'));
  freigeben();
  const ki = await kiSchreibt;
  const beides = await warteBis(async () => {
    const konto = JSON.stringify(serverBoards(carla.id).find((b) => b.id === 'plan'));
    const schirm = await P.evaluate(() => document.querySelector('.react-flow')?.innerText ?? '');
    return ['Mensch tippt gleichzeitig', 'KI schreibt im selben Moment', 'Von außen angelegt', 'Karte 1'].every((t) => konto.includes(t) && schirm.includes(t));
  });
  pruefe('C4 die App hat geschrieben, während der Server der KI noch mit dem alten Stand unterwegs war', appOben);
  pruefe('C5 der Server bemerkt es (Vorbedingung), liest neu und schreibt dann – die KI bekommt ein sauberes Ergebnis', steuer.vorbedingungen > vorbedingungenVorher && /^1 von 1/.test(ki.text) && !ki.fehler, [steuer.vorbedingungen - vorbedingungenVorher, ki.text]);
  pruefe('C6 nichts ging verloren: Konto UND Bildschirm tragen die Notiz des Menschen, die der KI und alles von vorher', beides,
    { konto: (serverBoards(carla.id).find((b) => b.id === 'plan')?.nodes ?? []).length });

  // Aufräumen, sichtbar auf dem Bildschirm
  await P.keyboard.press('Shift+1');
  const vor = await ueberdecktAmSchirm(P);
  await bild(P, 'c-board-vor-aufraeumen.png');
  const auf = await ruf(c, 'pixinotes_aufraeumen', { board: 'aktuell' });
  const geordnet = await warteBis(async () => (await ueberdecktAmSchirm(P)).zahl === 0);
  await P.keyboard.press('Shift+1');
  const nachZoom = await warteBis(async () => (await ueberdecktAmSchirm(P)).zahl === 0, 5000);
  const nach = await ueberdecktAmSchirm(P);
  await bild(P, 'c-board-nach-aufraeumen.png');
  pruefe(`C7 „räume das aktuelle Board auf": am Bildschirm ${vor.zahl} Überdeckungen vorher, ${nach.zahl} nachher (${nach.karten} Karten)`, vor.zahl >= 15 && geordnet && nachZoom && nach.zahl === 0 && nach.karten === vor.karten && !auf.fehler && /Planung/.test(auf.text), [vor, nach, auf.text]);
  const sInhalt = (await zustand(P)).boards.find((b) => b.id === 'plan').nodes.map((n) => JSON.stringify(n.data));
  pruefe('C8 … und jede Karte hat ihren Inhalt behalten', ['Karte 1', 'Karte 9', 'Mensch tippt gleichzeitig', 'KI schreibt im selben Moment'].every((t) => sInhalt.some((x) => x.includes(t))), sInhalt.length);

  // „aktuell" folgt der App: Sie wechselt das Board und speichert
  await P.locator('.tabs.spalte .side-board', { hasText: 'Ideen' }).first().click();
  await neueNotiz(P, 900, 600, 'Neue Idee');
  await warteBis(() => JSON.stringify(serverBoards(carla.id)).includes('Neue Idee'));
  const folgt = await warteBis(async () => /Aktuelles Board[^\n]*\[ideen\] Ideen/.test((await ruf(c, 'pixinotes_uebersicht')).text), 15000, 500);
  pruefe('C9 „aktuell" folgt der App: nach dem Wechsel auf „Ideen" (und einer Änderung dort) meint es dieses Board', folgt, (await ruf(c, 'pixinotes_uebersicht')).text.split('\n')[0]);
  pruefe('C10 keine Seitenfehler', g.fehler.length === 0, g.fehler.slice(0, 3));
  await c.close(); await g.ctx.close();
}

// ══ D: Zustimmungs-Seite ═══════════════════════════════════════════════
/** Ein KI-Programm, wie es der offizielle Client abbildet: merkt sich Registrierung, Prüfwert und Tokens */
class Programm {
  constructor(name) { this.name = name; this.ziel = null; }
  get redirectUrl() { return 'https://ki.example/callback'; }
  get clientMetadata() { return { client_name: this.name, client_uri: 'https://ki.example', redirect_uris: [this.redirectUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }; }
  clientInformation() { return this.info; }
  saveClientInformation(i) { this.info = i; }
  tokens() { return this.tok; }
  saveTokens(t) { this.tok = t; }
  redirectToAuthorization(u) { this.ziel = u; }
  saveCodeVerifier(v) { this.pruefwert = v; }
  codeVerifier() { return this.pruefwert; }
}
/** Das Programm versucht es ohne Token — der offizielle Client entdeckt den Anmelde-Server, registriert sich und nennt die Adresse zur Anmeldung */
async function verbindungStarten(programm) {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: programm });
  let grund = null;
  try { await new Client({ name: programm.name, version: '1' }).connect(transport); } catch (e) { grund = e; }
  return { transport, unangemeldet: grund instanceof UnauthorizedError, grund };
}
const lageVon = (P) => P.locator('[data-taste="mcp-zustimmung"]').getAttribute('data-lage').catch(() => null);
let verbundenesProgramm = null;
const dora = nutzerAnlegen('dora@example.test', 'dora-passwort-1');
if (will('D')) {
  console.log('\n════ D: Zustimmungs-Seite – welches Programm, welches Konto, was es darf; erlauben oder ablehnen ════');
  const stand = standMit([brett('d1', 'Doras Board', [note('n1', 'Meine Notiz', 200, 200)])]);
  const g = await geraet(stand);
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, dora.email, dora.passwort, false);
  await warteBis(() => serverBoards(dora.id).length === 1);

  // Der ganze Weg mit dem offiziellen Client
  const programm = new Programm('Claude (Prüfung)');
  const start = await verbindungStarten(programm);
  pruefe('D1 das Programm ohne Token: der offizielle Client findet Anmelde-Server und Registrierung selbst und nennt die Adresse zur Anmeldung',
    start.unangemeldet && programm.ziel?.href.startsWith(`${SB_URL}/auth/v1/oauth/authorize`) && !!programm.info?.client_id && programm.ziel.searchParams.get('code_challenge_method') === 'S256', String(start.grund?.message ?? programm.ziel));
  await P.goto(programm.ziel.href);
  await P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anfrage"]', { timeout: 20000 });
  const seite = await P.evaluate(() => ({
    wer: document.querySelector('[data-taste="mcp-zu-wer"]')?.textContent ?? '', konto: document.querySelector('[data-taste="mcp-zu-konto"]')?.textContent ?? '',
    zurueck: document.querySelector('[data-taste="mcp-zu-zurueck"]')?.textContent ?? '', darf: [...document.querySelectorAll('[data-taste="mcp-zu-darf"] li')].map((li) => li.textContent),
    knoepfe: [...document.querySelectorAll('[data-taste="mcp-zustimmung"] .modal-buttons button')].map((b) => b.textContent), adresse: location.pathname + location.search,
    fokus: document.activeElement?.closest('[data-taste="mcp-zustimmung"]') !== null,
  }));
  pruefe('D2 der Anmelde-Server schickt nach /oauth/consent?authorization_id=… – die App zeigt die Zustimmungs-Seite, die Adresse ist danach aufgeräumt', seite.adresse === '/' && seite.fokus, seite.adresse);
  pruefe('D3 sie nennt das Programm, das Konto und wohin es zurückgeht', /Claude \(Prüfung\)/.test(seite.wer) && seite.konto === dora.email && seite.zurueck === 'ki.example', seite);
  pruefe('D4 sie sagt, was das Programm darf (lesen · anlegen und ändern · löschen) und bietet „Ablehnen" und „Erlauben"',
    seite.darf.length === 3 && /lesen/.test(seite.darf[0]) && /anlegen und ändern/.test(seite.darf[1]) && /löschen/.test(seite.darf[2]) && seite.knoepfe.join('|') === 'Ablehnen|Erlauben', seite);
  await bild(P, 'zustimmung-hell.png');
  const groesse = await P.locator('[data-taste="mcp-zustimmung"]').boundingBox();
  await P.locator('[data-taste="mcp-zu-erlauben"]').click();
  await P.waitForURL(/ki\.example\/callback/, { timeout: 15000 });
  const zurueck = new URL(P.url());
  pruefe('D5 „Erlauben": zurück zum KI-Programm, mit einem Code', !!zurueck.searchParams.get('code') && !zurueck.searchParams.get('error'), P.url());
  await start.transport.finishAuth(zurueck.searchParams.get('code'));
  const c = new Client({ name: programm.name, version: '1' });
  await c.connect(new StreamableHTTPClientTransport(new URL(MCP_URL), { authProvider: programm }));
  const ueb = await ruf(c, 'pixinotes_uebersicht');
  const notiz = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'note', title: 'Hallo', text: 'Über die Zustimmung verbunden' }] });
  pruefe('D6 mit dem so erhaltenen Token arbeitet das Programm: Übersicht zeigt Doras Board, die neue Notiz liegt im Konto',
    /Doras Board/.test(ueb.text) && /^1 von 1/.test(notiz.text) && JSON.stringify(serverBoards(dora.id)).includes('Über die Zustimmung verbunden'), [ueb.text, notiz.text]);
  pruefe('D7 die Freigabe steht beim Anmelde-Server', sb.freigaben.get(dora.id)?.has(programm.info.client_id) === true);
  verbundenesProgramm = { programm, klient: c };
  pruefe('D8 das Fenster ist schmal und ruhig (höchstens 440 px breit, passt ohne Rollen)', !!groesse && groesse.width <= 441 && groesse.height < 620, groesse);

  // Dasselbe Programm noch einmal: schon zugestimmt → ohne Rückfrage weiter
  const zweit = Object.assign(new Programm('Claude (Prüfung)'), { info: programm.info });
  const s2 = await verbindungStarten(zweit);
  await P.goto(zweit.ziel.href);
  await P.waitForURL(/ki\.example\/callback/, { timeout: 15000 });
  pruefe('D9 demselben Programm ein zweites Mal: keine neue Rückfrage, es geht gleich zurück (mit Code)', s2.unangemeldet && !!new URL(P.url()).searchParams.get('code'), P.url());

  // Ablehnen
  const boese = new Programm('Unbekanntes Programm');
  await verbindungStarten(boese);
  await P.goto(boese.ziel.href);
  await P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anfrage"]', { timeout: 20000 });
  await P.locator('[data-taste="mcp-zu-ablehnen"]').click();
  await P.waitForURL(/ki\.example\/callback/, { timeout: 15000 });
  const abgelehnt = new URL(P.url());
  pruefe('D10 „Ablehnen": zurück zum Programm mit access_denied, ohne Code – und ohne Freigabe', abgelehnt.searchParams.get('error') === 'access_denied' && !abgelehnt.searchParams.get('code') && !sb.freigaben.get(dora.id)?.has(boese.info.client_id), P.url());

  // Abgelaufene Anfrage, unbrauchbare Kennung
  await P.goto(`${APP}/oauth/consent?authorization_id=${randomUUID()}`);
  await P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="fehler"]', { timeout: 20000 });
  const fehlerText = await P.locator('[data-taste="mcp-zu-fehler"]').textContent();
  pruefe('D11 eine abgelaufene oder unbekannte Anfrage: klare Meldung, kein „Erlauben"', /abgelaufen/.test(fehlerText ?? '') && (await P.locator('[data-taste="mcp-zu-erlauben"]').count()) === 0, fehlerText);
  await P.locator('[data-taste="mcp-zu-abbrechen"]').click();
  await P.goto(`${APP}/oauth/consent?authorization_id=${encodeURIComponent('"><script>x</script>')}`);
  await P.waitForLoadState('networkidle');
  pruefe('D12 eine Kennung, die keine ist, wird nicht in die App gereicht (die kleine Seite sagt es und bleibt stehen)',
    new URL(P.url()).pathname === '/oauth/consent' && /unvollständig/.test(await P.locator('#satz').textContent()) && !protokoll.some((e) => /authorizations\/.*script/.test(e.pfad)), P.url());

  // Eine Rückkehr-Adresse mit Skript öffnet die App nicht
  const list = new Programm('Listiges Programm');
  await verbindungStarten(list);
  const listId = new URL((await fetch(list.ziel.href, { redirect: 'manual' })).headers.get('location')).searchParams.get('authorization_id');
  sb.anfragen.get(listId).zurueckErzwungen = 'javascript:document.title="gekapert"';
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.goto(`${APP}/oauth/consent?authorization_id=${listId}`);
  await P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anfrage"]', { timeout: 20000 });
  await P.locator('[data-taste="mcp-zu-erlauben"]').click();
  await P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="fehler"]', { timeout: 15000 });
  pruefe('D13 nennt der Anmelde-Server eine Rückkehr-Adresse mit Skript, öffnet die App sie nicht (Meldung, Seite bleibt PixiNotes)',
    (await P.title()) !== 'gekapert' && new URL(P.url()).origin === APP && /Rückkehr-Adresse/.test(await P.locator('[data-taste="mcp-zu-fehler"]').textContent()), [await P.title(), P.url()]);
  await P.keyboard.press('Escape');
  pruefe('D14 Esc schließt die Seite; die Anfrage ist danach vergessen (kein Wiederkommen beim Neuladen)', (await P.locator('[data-taste="mcp-zustimmung"]').count()) === 0 && (await P.evaluate(() => localStorage.getItem('pixinotes-mcp-zustimmung'))) === null);
  pruefe('D15 keine Seitenfehler (angemeldet)', g.fehler.length === 0, g.fehler.slice(0, 3));
  await g.ctx.close();

  // Nicht angemeldet: erst anmelden, dann zurück zur Anfrage — auch über ein Neuladen hinweg
  const g2 = await geraet(standMit([brett('leer', 'Neu', [])]));
  const Q = g2.P;
  const dritt = new Programm('ChatGPT (Prüfung)');
  await verbindungStarten(dritt);
  await Q.goto(dritt.ziel.href);
  await Q.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anmelden"]', { timeout: 20000 });
  const ohneKonto = await Q.evaluate(() => ({ erlauben: !!document.querySelector('[data-taste="mcp-zu-erlauben"]'), text: document.querySelector('[data-taste="mcp-zustimmung"]')?.textContent ?? '' }));
  pruefe('D16 nicht angemeldet: kein „Erlauben", sondern „Anmelden" – das Programm wird erst nach der Anmeldung genannt', !ohneKonto.erlauben && /Melde dich zuerst an/.test(ohneKonto.text) && !/ChatGPT/.test(ohneKonto.text), ohneKonto.text.slice(0, 160));
  await bild(Q, 'zustimmung-nicht-angemeldet.png');
  await Q.reload({ waitUntil: 'networkidle' });
  await Q.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anmelden"]', { timeout: 20000 });
  pruefe('D17 die Anfrage übersteht ein Neuladen (so kommt man auch über den Anmelde-Link per E-Mail zurück)', (await lageVon(Q)) === 'anmelden');
  await Q.locator('[data-taste="mcp-zu-anmelden"]').click();
  await Q.waitForSelector('[data-taste="konto-email"]', { timeout: 15000 });
  const zurueckgetreten = (await Q.locator('[data-taste="mcp-zustimmung"]').count()) === 0;
  await Q.keyboard.press('Escape');
  await Q.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anmelden"]', { timeout: 15000 });
  pruefe('D17b „Anmelden" öffnet die Anmeldung (die Seite tritt zurück); wer sie ohne Anmeldung schließt, sieht die Anfrage wieder', zurueckgetreten && (await Q.locator('.einst').count()) === 0);
  await Q.locator('[data-taste="mcp-zu-anmelden"]').click();
  await anmeldenImFormular(Q, dora.email, dora.passwort, false);
  await Q.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anfrage"]', { timeout: 20000 });
  await Q.waitForSelector('.einst', { state: 'detached', timeout: 10000 });
  const nachAnmeldung = await Q.evaluate(() => ({
    wer: document.querySelector('[data-taste="mcp-zu-wer"]')?.textContent ?? '', konto: document.querySelector('[data-taste="mcp-zu-konto"]')?.textContent ?? '',
    oben: (() => { const k = document.querySelector('[data-taste="mcp-zu-erlauben"]'); const r = k.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === k; })(),
  }));
  pruefe('D18 nach der Anmeldung kommt die Anfrage von selbst zurück – mit Programm und Konto, „Erlauben" liegt obenauf', /ChatGPT \(Prüfung\)/.test(nachAnmeldung.wer) && nachAnmeldung.konto === dora.email && nachAnmeldung.oben, nachAnmeldung);
  await Q.locator('[data-taste="mcp-zu-erlauben"]').click();
  await Q.waitForURL(/ki\.example\/callback/, { timeout: 15000 });
  pruefe('D19 … und „Erlauben" führt zurück zum Programm', !!new URL(Q.url()).searchParams.get('code'), Q.url());
  pruefe('D20 keine Seitenfehler (nicht angemeldet)', g2.fehler.length === 0, g2.fehler.slice(0, 3));
  await g2.ctx.close();

  // Bildschirmfotos: dunkel, Agency, Telefon
  if (BILDER) {
    const arten = [
      ['zustimmung-dunkel.png', { ui: { theme: 'dark', accent: 'blau' } }, { dsf: 2, colorScheme: 'dark' }],
      ['zustimmung-agency.png', { ui: { theme: 'light', accent: 'blau', design: 'agency' } }, { dsf: 2 }],
      ['zustimmung-telefon.png', { ui: { theme: 'light', accent: 'blau' } }, { dsf: 2, viewport: { width: 390, height: 780 }, touch: true }],
      ['zustimmung-hell-2x.png', { ui: { theme: 'light', accent: 'blau' } }, { dsf: 2 }],
    ];
    for (const [datei, mehr, opt] of arten) {
      const gb = await geraet(standMit([brett('d1', 'Doras Board', [note('n1', 'Meine Notiz', 200, 200)])], mehr), opt);
      // angemeldet starten: die Sitzung eines früheren Geräts gibt es hier nicht — also über das Formular
      await gb.P.goto(`${APP}/`, { waitUntil: 'networkidle' });
      const pr = new Programm('Claude');
      await verbindungStarten(pr);
      await gb.P.goto(pr.ziel.href);
      await gb.P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anmelden"]', { timeout: 20000 });
      await gb.P.locator('[data-taste="mcp-zu-anmelden"]').click();
      await anmeldenImFormular(gb.P, dora.email, dora.passwort, false);
      await gb.P.waitForSelector('[data-taste="mcp-zustimmung"][data-lage="anfrage"]', { timeout: 20000 });
      await gb.P.screenshot({ path: path.join(BILDER, datei) });
      await gb.ctx.close();
    }
  }
}

// ══ E: Einstellungen → KI ══════════════════════════════════════════════
if (will('E')) {
  console.log('\n════ E: Einstellungen → KI – Adresse, verbundene Programme, „Trennen" ════');
  if (!verbundenesProgramm) {
    // (Abschnitt allein gestartet: eine Freigabe von Hand anlegen)
    const k = { client_id: randomUUID(), client_name: 'Claude (Prüfung)', redirect_uris: ['https://ki.example/callback'], client_uri: 'https://ki.example' };
    sb.klienten.set(k.client_id, k);
    sb.freigaben.set(dora.id, new Map([[k.client_id, { granted_at: new Date().toISOString() }]]));
  }
  const g = await geraet(standMit([brett('d1', 'Doras Board', [note('n1', 'Meine Notiz', 200, 200)])]), { dsf: BILDER ? 2 : 1 });
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, dora.email, dora.passwort, false);
  const fragenVorher = protokoll.filter((e) => /oauth-protected-resource/.test(e.pfad)).length;
  await P.locator('[data-taste="einstellungen"]').first().click();
  await einstBereich(P, 'ki');
  await P.waitForSelector('.einst [data-taste="mcp"]');
  const zu = await P.evaluate(() => ({ offen: document.querySelector('.einst [data-taste="mcp"]').open, fern: !!document.querySelector('[data-taste="mcp-fern"]') }));
  pruefe('E1 der Aufklapper ist zu – und solange er zu ist, fragt die App nirgends nach (kein Aufruf nach draußen)', !zu.offen && !zu.fern && protokoll.filter((e) => /oauth-protected-resource/.test(e.pfad)).length === fragenVorher, zu);
  await P.locator('.einst [data-taste="mcp"] > summary').click();
  await P.waitForSelector('[data-taste="mcp-fern-programm"]', { timeout: 15000 });
  const teil = await P.evaluate(() => ({
    adresse: document.querySelector('[data-taste="mcp-fern-adresse"]')?.textContent ?? '',
    schritte: [...document.querySelectorAll('[data-taste="mcp-fern"] .mcp-schritte li')].map((li) => li.textContent),
    programme: [...document.querySelectorAll('[data-taste="mcp-fern-programm"]')].map((z) => ({ name: z.querySelector('.einst-name')?.textContent ?? '', hinweis: z.querySelector('.einst-hinweis')?.textContent ?? '', knopf: z.querySelector('button')?.textContent ?? '', art: z.getAttribute('data-zeile') })),
    lokal: /"--ordner"/.test(document.querySelector('.einst [data-taste="mcp"]')?.textContent ?? ''),
  }));
  pruefe('E2 aufgeklappt: die Adresse des Endpunkts steht da, mit je einem Satz für Claude und ChatGPT', teil.adresse === MCP_URL && teil.schritte.length === 3 && /Claude/.test(teil.schritte[0]) && /ChatGPT/.test(teil.schritte[1]), teil);
  await P.locator('[data-taste="mcp-fern-kopieren"]').click();
  const kopiert = await P.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  pruefe('E3 „Adresse kopieren" legt genau sie in die Zwischenablage', kopiert === MCP_URL, kopiert);
  pruefe('E4 verbundene Programme stehen als Zeilen im Muster der Einstellungen: Name, „Verbunden seit …", Knopf „Trennen"',
    teil.programme.length >= 1 && teil.programme.some((p) => /Claude \(Prüfung\)/.test(p.name) && /Verbunden seit \d\d\.\d\d\.\d{4}/.test(p.hinweis) && p.knopf === 'Trennen' && p.art === 'knopf'), teil.programme);
  pruefe('E5 der Weg über den Sync-Ordner steht weiter darunter', teil.lokal);
  await P.locator('.einst [data-taste="mcp"]').scrollIntoViewIfNeeded();
  await bild(P, 'einstellungen-ki-von-aussen.png');
  const zeileClaude = P.locator('[data-taste="mcp-fern-programm"]', { hasText: 'Claude (Prüfung)' });
  const vorher = await P.locator('[data-taste="mcp-fern-programm"]').count();
  await zeileClaude.locator('[data-taste="mcp-fern-trennen"]').click();
  await P.waitForFunction((n) => document.querySelectorAll('[data-taste="mcp-fern-programm"]').length === n - 1, vorher, { timeout: 15000 });
  const getrennt = protokoll.some((e) => e.m === 'DELETE' && e.pfad === '/auth/v1/user/oauth/grants' && /client_id=/.test(e.suche));
  pruefe('E6 „Trennen": die Freigabe wird beim Anmelde-Server gelöscht, die Zeile verschwindet, ein Satz sagt, wann der Zugriff endet',
    getrennt && /spätestens nach einer Stunde/.test(await P.locator('[data-taste="mcp-fern-getrennt"]').textContent()) && ![...(sb.freigaben.get(dora.id) ?? new Map()).keys()].some((id) => sb.klienten.get(id)?.client_name === 'Claude (Prüfung)'));
  if (verbundenesProgramm) {
    const danach = await verbundenesProgramm.klient.callTool({ name: 'pixinotes_uebersicht', arguments: {} }).then(() => 'ging', (e) => String(e?.message ?? e));
    pruefe('E7 kennt der Anmelde-Server das Token nicht mehr, weist der Server den nächsten Aufruf sofort ab (er fragt bei jedem Aufruf nach)', danach !== 'ging', danach);
  }
  await bild(P, 'einstellungen-ki-getrennt.png');
  await P.keyboard.press('Escape');
  pruefe('E8 keine Seitenfehler', g.fehler.length === 0, g.fehler.slice(0, 3));
  await g.ctx.close();

  // Der Betreiber hat die Funktion noch nicht bereitgestellt: Von alledem ist nichts zu sehen
  kernAn = false;
  const g2 = await geraet(standMit([brett('d1', 'Doras Board', [note('n1', 'Meine Notiz', 200, 200)])]));
  await g2.P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await g2.P.locator('[data-taste="einstellungen"]').first().click();
  await einstBereich(g2.P, 'ki');
  const gefragt = g2.P.waitForResponse((r) => /oauth-protected-resource/.test(r.url()), { timeout: 15000 }).catch(() => null);
  await g2.P.locator('.einst [data-taste="mcp"] > summary').click();
  const antwort = await gefragt;
  await g2.P.waitForSelector('.einst [data-taste="mcp"] pre');
  const ohne = await g2.P.evaluate(() => ({ fern: !!document.querySelector('[data-taste="mcp-fern"]'), lokal: /"--ordner"/.test(document.querySelector('.einst [data-taste="mcp"] pre')?.textContent ?? ''), link: document.querySelector('.einst [data-taste="mcp"] a')?.getAttribute('href') }));
  pruefe('E9 antwortet unter der Adresse kein PixiNotes-Server, bleibt der Aufklapper wie bisher (nur der Weg über den Sync-Ordner)', antwort?.status() === 404 && !ohne.fern && ohne.lokal && ohne.link === 'pixinotes-mcp.mjs', ohne);
  kernAn = true;
  await g2.ctx.close();
}
if (browser) await browser.close();

// ══ F: Derselbe Kern unter Deno ════════════════════════════════════════
if (will('F')) {
  console.log('\n════ F: Der Einstieg der Edge Function unter Deno (wenn Deno da ist) ════');
  const deno = process.env.PN_DENO ?? (() => { try { return execFileSync('which', ['deno'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
  if (!deno || !existsSync(deno)) {
    console.log('  – übersprungen: Deno ist hier nicht installiert (PN_DENO=<Pfad> setzen). Der Kern selbst ist oben in Node geprüft.');
  } else {
    const DENO_PORT = 7565 + Number(process.env.PN_PORT_VERSATZ || 0);
    const lauf = spawn(deno, ['run', `--allow-net=localhost:${SB_PORT},127.0.0.1:${DENO_PORT},localhost:${DENO_PORT}`, '--allow-env', '--no-check', path.join(__repo, 'supabase', 'functions', 'pixinotes-mcp', 'index.ts')],
      { env: { ...process.env, SUPABASE_URL: SB_URL, SUPABASE_ANON_KEY: SB_KEY, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${DENO_PORT}`, NO_COLOR: '1' }, stdio: 'ignore' });
    const ADR = `http://127.0.0.1:${DENO_PORT}/pixinotes-mcp`;
    const laeuft = await warteBis(() => fetch(`${ADR}/oauth-protected-resource`).then((r) => r.ok, () => false), 30000, 300);
    pruefe('F1 der Einstieg (index.ts → Deno.serve) startet ohne Node-Module', laeuft);
    if (laeuft) {
      const ohne = await post(null, undefined, ADR);
      const meta = await (await fetch(`${ADR}/oauth-protected-resource`)).json();
      pruefe('F2 unter Deno: 401 + WWW-Authenticate ohne Token; die Metadaten nennen die Adresse der Funktion beim Projekt',
        ohne.status === 401 && /resource_metadata="[^"]+\/functions\/v1\/pixinotes-mcp\/oauth-protected-resource"/.test(ohne.headers.get('www-authenticate') ?? '') && meta.resource === MCP_URL, [ohne.status, meta]);
      const c = await klient(tokenBen, ADR);
      const liste = (await c.listTools()).tools.map((w) => w.name);
      const an = await ruf(c, 'pixinotes_board_anlegen', { name: 'Aus Deno' });
      const neu = await ruf(c, 'pixinotes_bearbeiten', { board: 'Aus Deno', ops: [{ op: 'note', title: 'Deno', text: 'läuft' }, { op: 'kanban', title: 'Aufgaben', columns: ['Offen', 'Fertig'], items: [{ text: 'prüfen' }] }] });
      const auf = await ruf(c, 'pixinotes_aufraeumen', { board: 'Aus Deno' });
      pruefe('F3 unter Deno mit dem offiziellen Client: Werkzeuge, Board anlegen, Notiz und Kanban, aufräumen – im Konto angekommen',
        liste.includes('pixinotes_aufraeumen') && !an.fehler && /^2 von 2/.test(neu.text) && !auf.fehler && serverBoards(ben.id).some((b) => b.name === 'Aus Deno' && b.nodes.length === 2), [liste.length, an.text, neu.text, auf.text]);
      await c.close();
    }
    lauf.kill();
  }
}

// ══ G: Quellen ═════════════════════════════════════════════════════════
if (will('G')) {
  console.log('\n════ G: Quellen – kein Verwaltungs-Schlüssel, eine Quelle für beide Server, Doku und Hilfe ════');
  const lies = (p) => readFileSync(path.join(__repo, p), 'utf8');
  const einstieg = lies('supabase/functions/pixinotes-mcp/index.ts');
  const gelesen = [...einstieg.matchAll(/Deno\.env\.get\(['"]([^'"]+)['"]\)/g)].map((x) => x[1]);
  const kernText = readFileSync(KERN_DATEI, 'utf8');
  pruefe('G1 die Funktion liest nur SUPABASE_URL, den öffentlichen Schlüssel und (wahlweise) ihre Adresse – nie einen Verwaltungs-Schlüssel',
    gelesen.length >= 2 && gelesen.every((n) => ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'PIXINOTES_MCP_URL'].includes(n)) && !/SERVICE_ROLE/.test(kernText) && !/SERVICE_ROLE/.test(einstieg.replace(/\/\/.*$/gm, '')), gelesen);
  pruefe('G2 im gebauten Kern steckt kein Node-Modul (läuft in Deno), und er ist kleiner als 4 MB', !/from ?["']node:|require\(["'](fs|path|child_process)["']\)/.test(kernText) && statSync(KERN_DATEI).size < 4 * 1024 * 1024, statSync(KERN_DATEI).size);
  const lokal = lies('mcp/server.ts'); const fern = lies('mcp/http.ts');
  pruefe('G3 eine Quelle für die Werkzeuge: lokaler und entfernter Server bauen beide auf mcp/werkzeuge.ts, keiner beschreibt ein Werkzeug selbst',
    /from '\.\/werkzeuge'/.test(lokal) && /from '\.\/werkzeuge'/.test(fern) && !/registerTool/.test(lokal) && !/registerTool/.test(fern) && (lies('mcp/werkzeuge.ts').match(/registerTool\(/g) ?? []).length === 8);   // M568: dazu pixinotes_hochladen
  const ignoriert = lies('.gitignore');
  pruefe('G4 der gebaute Kern wird nicht eingecheckt; `npm run build:mcp-remote` baut ihn', /supabase\/functions\/pixinotes-mcp\/kern\.js/.test(ignoriert) && /"build:mcp-remote"/.test(lies('package.json')));
  const zustimmung = lies('public/oauth/consent.html');
  pruefe('G5 die Datei unter /oauth/consent ist winzig und lädt nichts nach (kein Skript von außen, kein Bild, keine Schrift)', zustimmung.length < 2500 && !/<script[^>]+src=|<link|<img|https?:\/\//.test(zustimmung.replace(/<!--[\s\S]*?-->/g, '')), zustimmung.length);
  const start = readdirSync(path.join(DIST, 'assets')).filter((f) => /^index-.*\.js$/.test(f)).map((f) => readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('');
  pruefe('G6 die Zustimmungs-Seite reist nicht im Start-Paket mit (nachgeladen)', start.length > 0 && !start.includes('mcp-zu-erlauben') && !start.includes('oauth/authorizations'), start.length);
  const hilfe = lies('src/components/HelpOverlay.tsx'); const hilfeEn = lies('src/components/HelpOverlayEn.tsx');
  const notizen = readdirSync(path.join(__repo, 'docs/meilensteine')).join(' ');
  pruefe('G7 Hilfe (deutsch und englisch), Meilenstein-Notiz, docs/MCP.md und docs/EINRICHTUNG.md nennen den Weg von außen',
    /M565/.test(hilfe) && /M565/.test(hilfeEn) && /M565/.test(notizen) && /Von außen/.test(lies('docs/MCP.md')) && /pixinotes-mcp/.test(lies('docs/EINRICHTUNG.md')) && /no-verify-jwt/.test(lies('docs/EINRICHTUNG.md')));
}

app.close(); sbServer.close(); sbServer.closeAllConnections?.();
console.log(`\nM565: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
