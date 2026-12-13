/**
 * M512 — Timer für alle frei einstellbar (z. B. 90 Minuten).
 * Supabase ist im Node-Prozess nachgebaut (Gerüst aus m376).
 *
 *   A  Freie Eingabe: „90" → bei Anna und Gerd läuft 1:30:00; Hanna kommt später und sieht den Stand.
 *   B  Formen: 1h30 · 1:30 · 1,5 h · 90m · 45s … werden richtig verstanden; Ungültiges wird freundlich abgelehnt.
 *   C  Späterer Start gilt, Anhalten geht; Ende „Zeit ist um" mit beschleunigter Uhr (Annas Uhr springt vor,
 *      Gerd und Hanna ziehen über den Kanal nach).
 *   D  Empfänger nehmen bis zwölf Stunden an, mehr nicht; die Uhr springt einmal je Sekunde und ruht im verdeckten Tab.
 *   E  Telefon: Zahlentastatur, Tastflächen ≥ 44 px, Eingabe startet.
 *   F  Texte (Hilfe DE/EN, Wörterbuch).
 */
// Läuft aus dem Repository: `node pruefungen/m512-timer-frei.mjs`
import { fileURLToPath } from 'node:url';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';   // M563
import path from 'node:path';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
import { chromium, devices } from 'playwright-core';
import { kontrastScan, randScan, trefferZeile } from '../werkzeug/kontrast-pruefen.mjs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { bild, stabil, escapeZu, geladen } from './warten.mjs';   // M585: auf Zustände warten statt fester Pausen

const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5512 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${info}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

// ---------- Nachgebautes Supabase (zwei Konten) ----------
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const sb = {
  nutzer: new Map(), tokens: new Map(), refresh: new Map(),
  zeilen: new Map(),      // `${uid}/${name}` → Zeile
  freigaben: [],          // { id, besitzer, board_id, gast_email, gast_id, rolle, created_at }
  einladungen: [],        // { token, besitzer, board_id, rolle, created_at }
  ohneEinladung: false,   // Server ohne Tabelle board_einladungen (Migration fehlt)
  sockets: [], objekte: new Map(), n: 0,
  aufrufe: { freigabeSchreiben: 0, vorbedingung: 0, keineFreigabe: 0, stapel: 0, gastLesen: 0, gastStand: 0, gastSchreiben: 0, gastAbgelehnt: 0, nichtErlaubt: 0, karte: 0, stand: 0, gastAendern: 0, besitzerBoard: 0, delta: 0 },
  ohneAendern: false,     // Server ohne gast_aendern
  // M364
  kanaele: new Map(),     // `${besitzer}/${board}` → Kanalname
  live: [],               // { ws, topic, key, meta } — Broadcast + Presence
  ohneGast: false,        // Server ohne gast_*-Funktionen (Migration fehlt)
  ohneLive: false,        // Der Live-Kanal antwortet nicht (neue Verbindungen)
};
const kanalVon = (besitzer, boardId) => { const k = `${besitzer}/${boardId}`; if (!sb.kanaele.has(k)) sb.kanaele.set(k, `k${++sb.n}${Math.random().toString(36).slice(2, 12)}`); return sb.kanaele.get(k); };
// M366: kartenweise Änderung, wie gast_aendern auf dem Server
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
const serverAendern = (e, p) => {
  const name = `board-${e.board_id}.json`;
  const z = zeile(e.besitzer, name);
  const vor = z.version;
  const neu = schreib(e.besitzer, name, JSON.stringify(patchAuf(JSON.parse(z.inhalt), p)), 'application/json', 0);
  const um = zeile(e.besitzer, 'umgebung.json');
  if (um) { const u = JSON.parse(um.inhalt); u.boards[e.board_id] = `v${neu.version}`; u.savedAt = new Date().toISOString(); u.basisEtag = String(um.version); schreib(e.besitzer, 'umgebung.json', JSON.stringify(u), 'application/json', 0); }
  return { version: neu.version, vor };
};
const liveAn = (topic, nachricht, ausser = null) => { for (const s of sb.live) if (s.topic === topic && s !== ausser) { try { s.ws.send(JSON.stringify(nachricht)); } catch { /* zu */ } } };
/** Ein Teilnehmer, den es als Gerät nicht gibt (für die Sicherheitsprüfung) */
const fakeDa = (topic, key, meta) => liveAn(topic, { topic, event: 'presence_diff', payload: { joins: { [key]: { metas: [meta] } }, leaves: {} }, ref: null });
const fakeWeg = (topic, key, meta) => liveAn(topic, { topic, event: 'presence_diff', payload: { joins: {}, leaves: { [key]: { metas: [meta] } } }, ref: null });
const fakeSenden = (topic, ereignis, inhalt) => liveAn(topic, { topic, event: 'broadcast', payload: { type: 'broadcast', event: ereignis, payload: inhalt }, ref: null });
const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (u, bis) => `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify({ sub: u.id, email: u.email, exp: Math.floor(bis / 1000) }))}.sig`;
const sitzungFuer = (u, lebensdauerS = 3600) => {
  const bis = Date.now() + lebensdauerS * 1000;
  const t = jwt(u, bis), r = `rt-${++sb.n}`;
  sb.tokens.set(t, { uid: u.id, bis }); sb.refresh.set(r, u.id);
  return { access_token: t, refresh_token: r, expires_in: lebensdauerS, token_type: 'bearer', user: { id: u.id, email: u.email } };
};
const uidAus = (req) => {
  const t = /^Bearer (.+)$/.exec(req.headers()['authorization'] ?? '')?.[1];
  const e = t && sb.tokens.get(t);
  return e && e.bis >= Date.now() ? e.uid : null;
};
const nutzerVon = (uid) => [...sb.nutzer.values()].find((x) => x.id === uid);
const zeilenVon = (uid) => [...sb.zeilen.values()].filter((z) => z.user_id === uid);
const zeile = (uid, name) => sb.zeilen.get(`${uid}/${name}`);
const zeileText = (uid, name) => zeile(uid, name)?.inhalt ?? '';
const nutzerId = (email) => sb.nutzer.get(email)?.id;
const freigabeFuer = (besitzer, boardId, gastId) => sb.freigaben.find((f) => f.besitzer === besitzer && f.board_id === boardId && f.gast_id === gastId);
const istGeteiltMit = (besitzer, name, gastId) => { const m = /^board-(.+)\.json$/.exec(name); return !!m && !!freigabeFuer(besitzer, m[1], gastId); };
/** Realtime: an alle Kanäle, deren Filter die Zeile sehen dürfen (RLS nachgestellt) */
const melden = (uid, name, type, tabelle = 'konto_dateien', zeileRoh = null) => {
  for (const s of sb.sockets) {
    if (!s.uid) continue;
    const passt = (s.filter ?? []).some((f) => {
      if (f.table !== tabelle) return false;
      if (tabelle === 'konto_dateien') {
        if (f.filter !== `user_id=eq.${uid}`) return false;
        return s.uid === uid || istGeteiltMit(uid, name, s.uid);
      }
      const [, feld, wert] = /^(\w+)=eq\.(.+)$/.exec(f.filter ?? '') ?? [];
      return !!zeileRoh && zeileRoh[feld] === wert;
    });
    if (!passt) continue;
    const record = tabelle === 'konto_dateien' ? { name, user_id: uid } : zeileRoh;
    s.ws.send(JSON.stringify({ topic: 'realtime:konto', event: 'postgres_changes', payload: { ids: [1], data: { type, schema: 'public', table: tabelle, record, old_record: record } }, ref: null }));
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
async function dienste(ctx) {
  const json = (route, status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
  await ctx.route(`${SB_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = req.method();
    const pfad = url.pathname;
    const body = () => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } };
    const eq = (k) => /^eq\.(.+)$/.exec(url.searchParams.get(k) ?? '')?.[1];
    if ((req.headers()['apikey'] ?? '') !== SB_KEY) return json(route, 401, { message: 'No API key found in request' });
    // ---- Auth ----
    if (pfad === '/auth/v1/signup' && m === 'POST') {
      const { email, password } = body();
      const u = { id: sb.nutzer.get(email)?.id ?? `uid-${++sb.n}`, email, passwort: password };
      sb.nutzer.set(email, u);
      return json(route, 200, sitzungFuer(u));
    }
    if (pfad === '/auth/v1/token' && m === 'POST') {
      const art = url.searchParams.get('grant_type');
      if (art === 'password') {
        const { email, password } = body();
        const u = sb.nutzer.get(email);
        if (!u || u.passwort !== password) return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
        return json(route, 200, sitzungFuer(u));
      }
      if (art === 'refresh_token') {
        const uid = sb.refresh.get(body().refresh_token);
        if (!uid) return json(route, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' });
        return json(route, 200, sitzungFuer(nutzerVon(uid)));
      }
    }
    if (pfad === '/auth/v1/user' && m === 'GET') { const uid = uidAus(req); return uid ? json(route, 200, { id: uid, email: nutzerVon(uid)?.email }) : json(route, 401, {}); }
    if (pfad === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    // ---- M364: Gäste ohne Konto — nur das Token zählt (öffentlicher Schlüssel genügt) ----
    if (/^\/rest\/v1\/rpc\/gast_/.test(pfad) && m === 'POST') {
      if (sb.ohneGast) return json(route, 404, { code: 'PGRST202', message: 'Could not find the function' });
      const b = body();
      const e = sb.einladungen.find((x) => x.token === b.p_token && x.ohne_konto);
      const name = e && `board-${e.board_id}.json`;
      const z = e && zeile(e.besitzer, name);
      if (pfad.endsWith('/gast_lesen')) {
        sb.aufrufe.gastLesen += 1;
        if (!z) return json(route, 200, null);
        return json(route, 200, { board_id: e.board_id, rolle: e.rolle, besitzer: e.besitzer, inhalt: z.inhalt, version: z.version, dateien: e.dateien ?? [], kanal: kanalVon(e.besitzer, e.board_id), optionen: e.optionen ?? {} });
      }
      if (pfad.endsWith('/gast_stand')) {
        sb.aufrufe.gastStand += 1;
        return json(route, 200, z ? { version: z.version, rolle: e.rolle, optionen: e.optionen ?? {} } : null);
      }
      if (pfad.endsWith('/gast_aendern')) {
        if (sb.ohneAendern) return json(route, 404, { code: 'PGRST202', message: 'Could not find the function' });
        if (!z || e.rolle !== 'bearbeiten') { sb.aufrufe.gastAbgelehnt += 1; return json(route, 400, { code: 'P0002', message: 'keine freigabe' }); }
        sb.aufrufe.gastAendern += 1;
        return json(route, 200, serverAendern(e, b.p_patch));
      }
      if (pfad.endsWith('/gast_schreiben')) {
        if (!z || e.rolle !== 'bearbeiten') { sb.aufrufe.gastAbgelehnt += 1; return json(route, 400, { code: 'P0002', message: 'keine freigabe' }); }
        if (b.p_wenn_version == null || String(z.version) !== String(b.p_wenn_version)) { sb.aufrufe.vorbedingung += 1; return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
        {
          // M365: wie gast_schreiben auf dem Server — Karten, die nicht von einem Gast per Link stammen
          const recht = e.optionen?.gastRecht ?? 'alles';
          if (recht !== 'alles') {
            const alt = JSON.parse(z.inhalt).nodes ?? []; const nn = JSON.parse(b.p_inhalt).nodes ?? [];
            const N = new Map(nn.map((n) => [n.id, n])); const A = new Map(alt.map((n) => [n.id, n]));
            const gast = (n) => String(n.data?.von ?? '').startsWith('g:');
            const J = (x) => JSON.stringify(x ?? null);
            const verstoss = alt.some((x) => { if (gast(x)) return false; const n = N.get(x.id); return !n || !!n.archived !== !!x.archived || n.data?.von !== x.data?.von || (recht === 'eigenes' && (J(n.data) !== J(x.data) || J(n.position) !== J(x.position))); })
              || nn.some((n) => !A.has(n.id) && !gast(n));
            if (verstoss) { sb.aufrufe.nichtErlaubt += 1; return json(route, 400, { code: 'P0004', message: 'nicht erlaubt' }); }
          }
        }
        sb.aufrufe.gastSchreiben += 1;
        const neu = schreib(e.besitzer, name, b.p_inhalt, 'application/json', String(b.p_inhalt).length);
        const um = zeile(e.besitzer, 'umgebung.json');
        if (um) { const u = JSON.parse(um.inhalt); u.boards[e.board_id] = b.p_stempel; u.savedAt = new Date().toISOString(); u.basisEtag = String(um.version); schreib(e.besitzer, 'umgebung.json', JSON.stringify(u), 'application/json', 0); }
        return json(route, 200, neu.version);
      }
    }
    const uid = uidAus(req);
    if (!uid) return json(route, 401, { message: 'JWT expired' });
    const ich = nutzerVon(uid);
    if (pfad === '/rest/v1/rpc/board_kanal' && m === 'POST') {
      const b = body();
      if (b.p_besitzer !== uid && !freigabeFuer(b.p_besitzer, b.p_board_id, uid)) return json(route, 200, null);
      return json(route, 200, { kanal: kanalVon(b.p_besitzer, b.p_board_id), optionen: sb.einladungen.find((x) => x.besitzer === b.p_besitzer && x.board_id === b.p_board_id)?.optionen ?? {} });
    }
    // ---- RPCs ----
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      sb.aufrufe.stapel += 1;
      const b = body();
      const alt = zeile(uid, 'umgebung.json');
      const wenn = b.p_wenn_version;
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) { sb.aufrufe.vorbedingung += 1; return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
      if ((b.p_dateien ?? []).some((d) => d.name === 'board-bx.json')) sb.aufrufe.besitzerBoard += 1;
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime ?? 'application/json', d.groesse ?? 0);
      const u = schreib(uid, 'umgebung.json', b.p_umgebung, 'application/json', String(b.p_umgebung ?? '').length);
      return json(route, 200, u.version);
    }
    if (pfad === '/rest/v1/rpc/freigaben_annehmen' && m === 'POST') {
      let n = 0;
      for (const f of sb.freigaben) {
        if (!f.gast_id && f.gast_email.toLowerCase() === (ich?.email ?? '').toLowerCase()) { f.gast_id = uid; n += 1; melden(uid, '', 'UPDATE', 'board_freigaben', f); }
      }
      return json(route, 200, n);
    }
    if (pfad === '/rest/v1/rpc/freigaben_fuer_mich' && m === 'POST') {
      return json(route, 200, sb.freigaben.filter((f) => f.gast_id === uid).map((f) => ({ besitzer: f.besitzer, besitzer_email: nutzerVon(f.besitzer)?.email, board_id: f.board_id, rolle: f.rolle })));
    }
    if (pfad === '/rest/v1/rpc/freigabe_schreiben' && m === 'POST') {
      sb.aufrufe.freigabeSchreiben += 1;
      const b = body();
      const f = freigabeFuer(b.p_besitzer, b.p_board_id, uid);
      if (!f || f.rolle !== 'bearbeiten') { sb.aufrufe.keineFreigabe += 1; return json(route, 400, { code: 'P0002', message: 'keine freigabe' }); }
      const name = `board-${b.p_board_id}.json`;
      const alt = zeile(b.p_besitzer, name);
      if (b.p_wenn_version !== null && String(alt?.version ?? '') !== String(b.p_wenn_version)) { sb.aufrufe.vorbedingung += 1; return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
      const neu = schreib(b.p_besitzer, name, b.p_inhalt, 'application/json', String(b.p_inhalt).length);
      const um = zeile(b.p_besitzer, 'umgebung.json');
      if (um) { const u = JSON.parse(um.inhalt); u.boards[b.p_board_id] = b.p_stempel; u.savedAt = new Date().toISOString(); schreib(b.p_besitzer, 'umgebung.json', JSON.stringify(u), 'application/json', 0); }
      return json(route, 200, neu.version);
    }
    // ---- board_freigaben ----
    if (pfad === '/rest/v1/board_freigaben') {
      const sichtbar = sb.freigaben.filter((f) => f.besitzer === uid || f.gast_id === uid || f.gast_email.toLowerCase() === (ich?.email ?? '').toLowerCase());
      const filt = (liste) => liste.filter((f) => (!eq('board_id') || f.board_id === eq('board_id')) && (!eq('besitzer') || f.besitzer === eq('besitzer')) && (!eq('gast_id') || f.gast_id === eq('gast_id')) && (!eq('id') || f.id === eq('id')));
      if (m === 'GET') return json(route, 200, filt(sichtbar));
      if (m === 'POST') {
        const b = body();
        let f = sb.freigaben.find((x) => x.besitzer === uid && x.board_id === b.board_id && x.gast_email === b.gast_email);
        if (!f) { f = { id: `fg-${++sb.n}`, besitzer: uid, board_id: b.board_id, gast_email: b.gast_email, gast_id: null, rolle: b.rolle ?? 'bearbeiten', created_at: new Date().toISOString() }; sb.freigaben.push(f); melden(uid, '', 'INSERT', 'board_freigaben', f); }
        return json(route, 201, [f]);
      }
      if (m === 'PATCH') {
        for (const f of filt(sb.freigaben.filter((x) => x.besitzer === uid))) { Object.assign(f, { rolle: body().rolle }); melden(uid, '', 'UPDATE', 'board_freigaben', f); }
        return route.fulfill({ status: 204, body: '' });
      }
      if (m === 'DELETE') {
        const weg = filt(sb.freigaben.filter((f) => f.besitzer === uid || f.gast_id === uid));
        sb.freigaben = sb.freigaben.filter((f) => !weg.includes(f));
        for (const f of weg) melden(uid, '', 'DELETE', 'board_freigaben', f);
        return route.fulfill({ status: 204, body: '' });
      }
    }
    // ---- board_einladungen (M360) ----
    if (pfad === '/rest/v1/board_einladungen') {
      if (sb.ohneEinladung) return json(route, 404, { code: 'PGRST205', message: "Could not find the table 'public.board_einladungen'" });
      const meine = () => sb.einladungen.filter((e) => e.besitzer === uid && (!eq('board_id') || e.board_id === eq('board_id')));
      if (m === 'GET') return json(route, 200, meine());
      if (m === 'POST') {
        const b = body();
        let e = sb.einladungen.find((x) => x.besitzer === uid && x.board_id === b.board_id);
        if (e) Object.assign(e, { rolle: b.rolle }); else { e = { token: b.token, besitzer: uid, board_id: b.board_id, rolle: b.rolle ?? 'bearbeiten', created_at: new Date().toISOString(), ohne_konto: false, dateien: [] }; sb.einladungen.push(e); }
        if ('ohne_konto' in b) e.ohne_konto = !!b.ohne_konto;
        if ('optionen' in b) e.optionen = b.optionen;
        return json(route, 201, [e]);
      }
      if (m === 'PATCH') { for (const e of sb.einladungen.filter((x) => x.besitzer === uid && x.token === eq('token'))) Object.assign(e, body()); return route.fulfill({ status: 204, body: '' }); }
      if (m === 'DELETE') { const weg = meine(); sb.einladungen = sb.einladungen.filter((e) => !weg.includes(e)); return route.fulfill({ status: 204, body: '' }); }
    }
    if (pfad === '/rest/v1/rpc/einladung_annehmen' && m === 'POST') {
      if (sb.ohneEinladung) return json(route, 404, { message: 'Could not find the function' });
      const e = sb.einladungen.find((x) => x.token === body().p_token);
      if (!e) return json(route, 200, null);
      if (e.besitzer === uid) return json(route, 200, { board_id: e.board_id, rolle: e.rolle, eigen: true });
      const mail = (ich?.email ?? '').toLowerCase();
      let f = sb.freigaben.find((x) => x.besitzer === e.besitzer && x.board_id === e.board_id && x.gast_email === mail);
      if (f) f.gast_id = uid; else { f = { id: `fg-${++sb.n}`, besitzer: e.besitzer, board_id: e.board_id, gast_email: mail, gast_id: uid, rolle: e.rolle, created_at: new Date().toISOString() }; sb.freigaben.push(f); }
      melden(uid, '', 'INSERT', 'board_freigaben', f);
      return json(route, 200, { board_id: e.board_id, rolle: f.rolle, eigen: false, besitzer_email: nutzerVon(e.besitzer)?.email });
    }
    // ---- konto_dateien ----
    if (pfad === '/rest/v1/konto_dateien') {
      const fName = eq('name');
      const fUser = eq('user_id');
      const select = (url.searchParams.get('select') ?? '*').split(',');
      const projiziere = (z) => (select.includes('*') ? z : Object.fromEntries(select.map((k) => [k, z[k]])));
      let treffer;
      if (fUser && fUser !== uid) treffer = zeilenVon(fUser).filter((z) => istGeteiltMit(fUser, z.name, uid));
      else treffer = zeilenVon(uid);
      if (fName !== undefined) treffer = treffer.filter((z) => z.name === fName);
      if (m === 'GET') return json(route, 200, treffer.map(projiziere));
      if (m === 'DELETE') { for (const z of treffer) if (z.user_id === uid) sb.zeilen.delete(`${uid}/${z.name}`); return route.fulfill({ status: 204, body: '' }); }
      return json(route, 405, { message: 'nur GET/DELETE im Mock' });
    }
    return json(route, 404, { message: `unbekannt: ${m} ${pfad}` });
  });
  await ctx.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const eintrag = { ws, uid: null, filter: [] };
    sb.sockets.push(eintrag);
    ws.onMessage((roh) => {
      const j = JSON.parse(String(roh));
      // ---- M364: Broadcast + Presence auf den Board-Kanälen ----
      if (typeof j.topic === 'string' && j.topic.startsWith('realtime:pn-')) {
        if (j.event === 'phx_join') {
          if (sb.ohneLive) return;
          const l = { ws, topic: j.topic, key: j.payload?.config?.presence?.key ?? `k${++sb.n}`, meta: null };
          sb.live.push(l); eintrag.live = l;
          ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: { postgres_changes: [] } }, ref: j.ref }));
          const state = {};
          for (const s of sb.live) if (s.topic === j.topic && s.meta) state[s.key] = { metas: [s.meta] };
          ws.send(JSON.stringify({ topic: j.topic, event: 'presence_state', payload: state, ref: null }));
        } else if (j.event === 'presence' && j.payload?.event === 'track' && eintrag.live) {
          const l = eintrag.live;
          const alt = l.meta; l.meta = j.payload.payload;
          liveAn(l.topic, { topic: l.topic, event: 'presence_diff', payload: { joins: { [l.key]: { metas: [l.meta] } }, leaves: alt ? { [l.key]: { metas: [alt] } } : {} }, ref: null });
        } else if (j.event === 'broadcast' && eintrag.live) {
          if (j.payload?.event === 'karte') sb.aufrufe.karte += 1;
          if (j.payload?.event === 'stand') sb.aufrufe.stand += 1;
          if (j.payload?.event === 'delta') sb.aufrufe.delta += 1;
          if (j.payload?.event === 'reakt') sb.aufrufe.reakt = (sb.aufrufe.reakt ?? 0) + 1;
          if (j.payload?.event === 'timer') sb.aufrufe.timer = (sb.aufrufe.timer ?? 0) + 1;
          liveAn(eintrag.live.topic, { topic: eintrag.live.topic, event: 'broadcast', payload: j.payload, ref: null }, eintrag.live);
        }
        return;
      }
      if (j.event === 'phx_join') {
        const e = sb.tokens.get(j.payload?.access_token);
        eintrag.uid = e?.uid ?? null;
        eintrag.filter = j.payload?.config?.postgres_changes ?? [];
        ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: { postgres_changes: eintrag.filter.map((_, i) => ({ id: i + 1 })) } }, ref: j.ref }));
      } else if (j.event === 'heartbeat') {
        ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: j.ref }));
      } else if (j.event === 'access_token') {
        const e = sb.tokens.get(j.payload?.access_token); if (e) eintrag.uid = e.uid;
      }
    });
    ws.onClose(() => {
      sb.sockets = sb.sockets.filter((s) => s !== eintrag);
      const l = eintrag.live;
      if (l) { sb.live = sb.live.filter((s) => s !== l); if (l.meta) liveAn(l.topic, { topic: l.topic, event: 'presence_diff', payload: { joins: {}, leaves: { [l.key]: { metas: [l.meta] } } }, ref: null }); }
    });
  });
}

// ---------- Geräte ----------
const note = (id, text, x = 60, y = 60) => ({ id, type: 'note', width: 240, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const board = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standA = {
  boards: [board('bx', 'Planung', [note('x1', 'Planung Notiz')]), board('by', 'Ideen', [note('y1', 'Ideen Notiz')])],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx', 'by'] }] }],
  activeId: 'bx', view: 'board',
};
const standB = {
  boards: [board('bz', 'Nur hier', [note('z1', 'Z Notiz')])],
  spaces: [{ id: 's9', name: 'Privat', projects: [{ id: 'p9', name: 'Eigenes', boardIds: ['bz'] }] }],
  activeId: 'bz', view: 'board',
};
async function geraet(name, stand, anker = '') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await dienste(ctx);
  await ctx.addInitScript(({ st, konfig }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: { url: SB_URL, key: SB_KEY } });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log(`    PAGEERROR[${name}]:`, e.message));
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/${anker}`, { waitUntil: 'networkidle' });
  await geladen(P);   // M585: statt 1,5 s fest – die folgenden Schritte warten selbst auf Konto, Board und Kanal
  return { ctx, P, name };
}
/** M391: Die Werkzeuge der Gruppe (Vorführen, Timer, QR-Code, Mauszeiger, Name) stehen in der Liste hinter der Leiste */
// M585: Die Gruppenleiste erscheint erst, wenn der Kanal steht – darauf warten (früher deckten das feste Pausen ab)
const gruppeAuf = async (P) => { await P.locator('[data-taste="live-auf"], [data-taste="live-liste"]').first().waitFor({ timeout: 5000 }).catch(() => {}); if (!(await P.locator('[data-taste="live-liste"]').count()) && (await P.locator('[data-taste="live-auf"]').count())) { await P.locator('[data-taste="live-auf"]').click(); await P.locator('[data-taste="live-liste"]').waitFor(); } };
const gruppeZu = async (P) => { if (await P.locator('[data-taste="live-liste"]').count()) { await P.locator('[data-taste="live-auf"]').click(); await P.locator('[data-taste="live-liste"]').waitFor({ state: 'detached' }); } };
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const texte = (P) => zustand(P).then((s) => JSON.stringify(s.boards));
const boardVon = (P, id) => zustand(P).then((s) => s.boards.find((b) => b.id === id));
const toast = (P) => P.evaluate(() => document.querySelector('.toast')?.textContent ?? '');
const knoten = (P) => P.locator('.react-flow__node').count();
async function warteBis(P, fn, ms = 16000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await Promise.resolve().then(fn).catch(() => false)) return true; await P.waitForTimeout(50); }   // M585: kurzer Takt – ein Fehler mitten im Umbau zählt als „noch nicht" (50 statt 200 ms)
  return fn();
}
async function kontoPanel(P) {
  await P.locator('[data-taste="einstellungen"]').click();
  await P.waitForSelector('.einst');
  await einstBereich(P, 'Daten');   // M585: wartet selbst, bis die Bereiche offen sind
  await syncWeg(P, 'Konto'); await P.waitForTimeout(300);
}
async function schliessen(P) { await escapeZu(P); }   // M585
async function anmelden(P, email, pass, neu) {
  await kontoPanel(P);
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) { await P.locator('[data-taste="konto-mail"] details summary').click(); await P.waitForTimeout(150); }
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator(`[data-taste="${neu ? 'konto-neu' : 'konto-passwort'}"]`).click();
  await warteBis(P, async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 10000);
  await P.waitForTimeout(400);
  await schliessen(P);
}
/** Ein zugeklapptes Projekt in der Spalte öffnen */
async function aufklappen(P, projekt) {
  const kopf = P.locator('.tabs.spalte .side-proj:not(.auf) .side-proj-head', { hasText: projekt }).first();
  if (await kopf.count()) { await kopf.click(); await P.waitForTimeout(400); }
}
async function boardWechseln(P, name, projekt) {
  if (projekt) await aufklappen(P, projekt);
  await P.locator('.tabs.spalte .side-board', { hasText: name }).first().click(); await P.waitForTimeout(700);
}
async function notiz(P, text, x = 900, y = 500) {
  const vorher = await P.locator('.react-flow__node').count();
  await P.mouse.dblclick(x, y);
  // M484: zusätzlich auf den Cursor in der neuen Notiz warten – unter Last kam er nach den 700 ms, der Rückfall-Klick
  // traf dann die Hülle einer anderen Karte und hing 30 s (m366 TimeoutError)
  await P.waitForTimeout(700);
  await P.waitForFunction(() => document.activeElement?.getAttribute('contenteditable') === 'true', null, { timeout: 8000 }).catch(() => {});
  const aktiv = await P.evaluate(() => document.activeElement?.getAttribute('contenteditable') === 'true');
  if (!aktiv) { await P.locator('.react-flow__node').last().locator('[contenteditable="true"]').first().click(); await P.waitForTimeout(300); }
  await P.keyboard.type(text, { delay: 20 });
  await P.waitForTimeout(300);
  await P.keyboard.press('Escape');
  await P.waitForTimeout(200);
  return (await P.locator('.react-flow__node').count()) === vorher + 1;
}


const texteVon = (P) => P.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((n) => n.textContent).join(' | '));
const band = (P) => P.locator('[data-taste="lese-band"]').count();
/** Eine freie Stelle der Leinwand suchen (keine Karte, kein Bedienelement) und dort eine Notiz anlegen */
async function notizFrei(P, text) {
  const [x, y] = await P.evaluate(() => {
    const karten = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect());
    for (let yy = 220; yy <= 660; yy += 40) {
      for (let xx = 1300; xx >= 520; xx -= 40) {
        if (karten.some((r) => xx > r.left - 30 && xx < r.right + 30 && yy > r.top - 30 && yy < r.bottom + 30)) continue;
        const el = document.elementFromPoint(xx, yy);
        if (el?.classList.contains('react-flow__pane')) return [xx, yy];
      }
    }
    return [1300, 240];
  });
  return notiz(P, text, x, y);
}
async function dialogOeffnen(P, name) {
  const z = P.locator('.tabs.spalte .side-board', { hasText: name }).first();
  await z.hover(); await P.waitForTimeout(200);
  await z.locator('.ebenen-menu-knopf').click(); await P.waitForTimeout(300);
  await P.locator('[data-taste="board-freigeben"]').click(); await P.waitForTimeout(600); await P.waitForSelector('[data-taste="einladung-optionen"], [data-taste="freigabe-ohne-konto"], [data-taste="freigabe-verlassen"]', { timeout: 2500 }).catch(() => {}); await P.evaluate(() => document.querySelectorAll('.freigabe-dialog details').forEach((d) => { d.open = true; }));
}

const sperre = (P, karte) => P.locator(`[data-taste="live-sperre"][data-karte="${karte}"]`);
const zahl = (P) => P.locator('[data-taste="live-zahl"]').textContent().catch(() => '');
const chipNamen = (P) => P.evaluate(() => [...document.querySelectorAll('[data-taste="live-chip"]')].map((c) => c.dataset.name));
const karteEl = (P, text) => P.locator('.react-flow__node', { hasText: text }).first();
/** In eine Notiz hineinklicken: Der Editor entsteht erst beim Anfassen (vorher steht dort die ruhende Ansicht) */
const inKarte = async (P, text) => {
  const k = karteEl(P, text);
  await k.locator('.note-editor').first().click({ position: { x: 24, y: 12 } }); await P.waitForTimeout(500);
  const ed = k.locator('[contenteditable="true"]').first();
  if ((await ed.count()) && !(await P.evaluate(() => !!document.activeElement?.isContentEditable))) { await ed.click({ position: { x: 24, y: 12 } }).catch(() => {}); await P.waitForTimeout(350); }
  return P.evaluate(() => !!document.activeElement?.isContentEditable && !!document.activeElement.closest('.react-flow__node'));
};
const heraus = async (P) => { await P.keyboard.press('Escape'); await bild(P); await P.evaluate(() => document.activeElement?.blur?.()); await bild(P); };   // M585
/** Eine Stelle suchen, an der eine ganze neue Karte Platz hat (auch neben Karten, die erst vom anderen Gerät kamen) */
async function notizPlatz(P, text) {
  const [x, y] = await P.evaluate(() => {
    const karten = [...document.querySelectorAll('.react-flow__node')].map((n) => n.getBoundingClientRect());
    for (const [rechts, hoch] of [[300, 150], [60, 60]]) {   // erst mit Platz für die ganze Karte, sonst wenigstens neben den anderen
      for (let yy = 200; yy <= 800; yy += 30) {
        for (let xx = 1150; xx >= 480; xx -= 30) {   // nicht zu weit außen: Auf dem anderen Gerät läge die Karte sonst unter der Spalte
          if (karten.some((r) => xx + rechts > r.left && xx - 60 < r.right && yy + hoch > r.top && yy - 50 < r.bottom)) continue;
          const el = document.elementFromPoint(xx, yy);
          if (el?.classList.contains('react-flow__pane')) return [xx, yy];
        }
      }
    }
    return [1150, 800];
  });
  return notiz(P, text, x, y);
}
const reihe = (text) => { try { return JSON.parse(text).nodes.map((n) => n.id).join(','); } catch { return '?'; } };
const gastEintrag = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-gast') ?? '{}'));
const bxServer = () => zeileText(uidA, 'board-bx.json');

const gastEintragRecht = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-gast') ?? '{}').bx?.recht ?? '');
const serverKarte = (text) => { try { return JSON.parse(bxServer()).nodes.find((n) => JSON.stringify(n.data).includes(text)); } catch { return undefined; } };
const hat = async (P, text) => JSON.stringify(await boardVon(P, 'bx')).includes(text);
/** Ein Punkt, an dem man genau DIESE Karte greift (nicht ihren Text, keine Nachbarkarte, die darüber liegt) */
const greifpunkt = (P, text) => P.evaluate((t) => {
  const karte = [...document.querySelectorAll('.react-flow__node')].find((n) => n.textContent.includes(t));
  if (!karte) return null;
  const r = karte.getBoundingClientRect();
  for (const dy of [7, 9, 5, 11, r.height - 7]) {
    for (let dx = 14; dx < r.width - 14; dx += 12) {
      const el = document.elementFromPoint(r.left + dx, r.top + dy);
      // nicht der Text, kein Knopf — und kein Größen-Griff (der säße bei gewählter Karte am Rand)
      if (el && el.closest('.react-flow__node') === karte && !el.closest('.nodrag, button, input, [contenteditable="true"], .react-flow__resize-control')) return [r.left + dx, r.top + dy];
    }
  }
  return null;
}, text);
/** Karte auswählen, ohne hineinzuschreiben */
const waehlen = async (P, text) => { const g = await greifpunkt(P, text); await P.mouse.click(g[0], g[1]); await P.waitForTimeout(350); };
/** Karte ziehen; meldet, ob sich ihre Lage im Speicher geändert hat */
const ziehen = async (P, text, dx, dy) => {
  const lage = async () => JSON.stringify((await boardVon(P, 'bx')).nodes.find((n) => JSON.stringify(n.data).includes(text))?.position);
  const vorher = await lage();
  const g = await greifpunkt(P, text);
  await P.mouse.move(g[0], g[1]); await P.mouse.down(); await P.mouse.move(g[0] + dx / 2, g[1] + dy / 2, { steps: 6 }); await P.mouse.move(g[0] + dx, g[1] + dy, { steps: 6 }); await P.mouse.up();
  return warteBis(P, async () => (await lage()) !== vorher, 3000);   // der Speicher schreibt mit kurzer Verzögerung
};
const leer = async (P) => { await heraus(P); await P.mouse.click(1400, 870); await P.waitForTimeout(300); };
const ruhe = (P) => P.waitForTimeout(2700);   // „tippt gerade" verklingt (der Abgleich wartet darauf)

const idsVon = (text) => { try { return JSON.parse(text).nodes.map((n) => n.id).sort().join(','); } catch { return '?'; } };
const idsLokal = async (P) => (await boardVon(P, 'bx')).nodes.map((n) => n.id).sort().join(',');
const karteF = (id, text, i, von) => ({ id, type: 'note', width: 200, position: { x: 500 + (i % 12) * 230, y: 700 + Math.floor(i / 12) * 150 }, data: { color: 'yellow', von, blocks: [{ type: 'paragraph', content: text }] } });
/** Ein simulierter Gast ändert das Board (wie gast_aendern) und sagt es dem Kanal */
const fakeAendern = (p, { senden = true, mitInhalt = true } = {}) => {
  const r = serverAendern(sb.einladungen[0], p);
  if (senden) fakeSenden(topic, 'delta', mitInhalt ? { v: r.version, vor: r.vor, p } : { v: r.version, vor: r.vor });
  return r;
};
const gleichServer = async (P) => (await idsLokal(P)) === idsVon(bxServer());

/** Der sichtbare Ausschnitt eines Geräts in Board-Koordinaten */
const sichtVon = (P) => P.evaluate(() => {
  const el = document.querySelector('.react-flow'); const vp = document.querySelector('.react-flow__viewport');
  const r = el.getBoundingClientRect();
  const m = new DOMMatrixReadOnly(getComputedStyle(vp).transform);
  const z = m.a || 1;
  return { x: -m.e / z, y: -m.f / z, w: r.width / z, h: r.height / z };
});
const mitte = (s) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });
/** Zeigt `b` (mindestens) den Ausschnitt `a`? Mitte gleich (bis auf 4 % der Breite), und a liegt ganz in b */
const zeigt = (b, a) => {
  const ma = mitte(a); const mb = mitte(b);
  const tol = Math.max(a.w, a.h) * 0.04 + 4;
  return Math.abs(ma.x - mb.x) <= tol && Math.abs(ma.y - mb.y) <= tol && b.x <= a.x + tol && b.y <= a.y + tol && b.x + b.w >= a.x + a.w - tol && b.y + b.h >= a.y + a.h - tol;
};
const folgt = (P, Q) => warteBis(P, async () => zeigt(await sichtVon(P), await sichtVon(Q)), 6000);
const zband = (P) => P.locator('[data-taste="zeig-band"]').textContent().catch(() => '');
const hatBand = (P) => P.locator('[data-taste="zeig-band"]').count();
/** Über die freie Fläche ziehen (schwenken) */
const schwenken = async (P, dx, dy) => { await P.mouse.move(1300, 760); await P.mouse.down(); await P.mouse.move(1300 + dx / 2, 760 + dy / 2, { steps: 5 }); await P.mouse.move(1300 + dx, 760 + dy, { steps: 5 }); await P.mouse.up(); await P.waitForTimeout(500); };


// ---------- M371: Dateispeicher, fremde Webseite, Geräte mit beidem ----------
const speicherAbrufe = [];
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const antwort = (route, status, obj) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(obj) });
async function speicher(ctx) {
  await ctx.route(`${SB_URL}/storage/v1/**`, async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    const pfad = decodeURIComponent(url.pathname);
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    let t = /^\/storage\/v1\/object\/sign\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'GET') {
      const o = sb.objekte.get(t[1]);
      if (!o) return antwort(route, 400, { error: 'not found' });
      speicherAbrufe.push(t[1]);
      return route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body });
    }
    if (t && m === 'POST') {
      if (!sb.objekte.has(t[1])) return antwort(route, 400, { error: 'not found' });
      return antwort(route, 200, { signedURL: `/object/sign/pixinotes/${t[1].split('/').map(encodeURIComponent).join('/')}?token=sig` });
    }
    t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/(.+)$/.exec(pfad);
    if (t) {
      if (m === 'POST' || m === 'PUT') { sb.objekte.set(t[1], { body: req.postDataBuffer() ?? Buffer.alloc(0), mime: req.headers()['content-type'] ?? 'application/octet-stream' }); return antwort(route, 200, { Key: `pixinotes/${t[1]}` }); }
      if (m === 'GET') { const o = sb.objekte.get(t[1]); return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : antwort(route, 400, { error: 'not found' }); }
      if (m === 'DELETE') { sb.objekte.delete(t[1]); return antwort(route, 200, {}); }
    }
    return antwort(route, 200, []);
  });
  await ctx.route('https://extern.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><head><title>Fremd</title></head><body style="margin:0;height:3000px"><h1 id="fremd">Fremde Seite</h1></body></html>' }));
}
const TOOL = `<!doctype html><html><head><meta charset="utf-8"><title>Rechner</title><style>body{margin:0;font-family:sans-serif}#lang{height:4000px;background:linear-gradient(#fff,#9cf)}#kasten{position:fixed;top:10px;right:10px;width:200px;height:120px;overflow:auto;border:1px solid #333;background:#fff}#kasten div{height:900px}</style></head><body><h1 id="titel">Mein Rechner</h1><div id="kasten"><div>innen</div></div><div id="lang">lang</div><script>localStorage.setItem('gestartet','ja');</script></body></html>`;
const stand371 = {
  boards: [board('bx', 'Planung', [
    note('x1', 'Planung Notiz', 40, 60),
    { id: 'h1', type: 'htmlapp', width: 380, height: 300, position: { x: 330, y: 60 }, data: { name: 'Rechner', size: 0 } },
    { id: 'w1', type: 'htmlapp', width: 380, height: 300, position: { x: 760, y: 60 }, data: { name: 'Wiki', size: 0, live: true, url: 'https://extern.test/seite' } },
  ])],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }],
  activeId: 'bx', view: 'board',
};
async function geraet2(name, stand, anker = '') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'de-DE' });
  await dienste(ctx);
  await speicher(ctx);
  await ctx.addInitScript(({ st, konfig }) => {
    if (window !== window.top) return;   // nicht in den Rahmen der Tools (abgeschottet, kein Speicher)
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: { url: SB_URL, key: SB_KEY } });
  const P = await ctx.newPage();
  P.fehler = [];
  P.on("pageerror", (e) => { P.fehler.push(e.message); console.log(`    PAGEERROR[${name}]:`, e.message, String(e.stack).split("\n").slice(0, 4).join(" | ")); });
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/${anker}`, { waitUntil: 'networkidle' });
  await geladen(P);   // M585: statt 1,5 s fest – die folgenden Schritte warten selbst auf Konto, Board und Kanal
  return { ctx, P, name };
}
/** Der Rahmen (iframe) mit dieser Klasse, in dem das Element #id steht — oder null */
async function rahmen(P, klasse, id) {
  for (const f of P.frames()) {
    if (f === P.mainFrame()) continue;
    try {
      const el = await f.frameElement();
      if (!(await el.evaluate((e, k) => e.classList.contains(k), klasse))) continue;
      if (await f.evaluate((i) => !!document.getElementById(i), id)) return f;
    } catch { /* Rahmen ist gerade weg */ }
  }
  return null;
}
const anteil = (f, sel = null) => f.evaluate((s) => { const e = s ? document.querySelector(s) : document.scrollingElement; return e.scrollTop / Math.max(1, e.scrollHeight - e.clientHeight); }, sel);
const folie = (P) => P.locator('.presenter .presenter-count').textContent().catch(() => '');
const imVortrag = (P) => P.locator('.presenter').count();
const vortragStart = async (P) => { await P.locator('.dock button[aria-label="Mehr"]').click(); await P.locator('.dock-menu button', { hasText: 'Präsentieren' }).first().click(); await P.waitForSelector('.presenter .presenter-count'); };   // M585


const standTeam = {
  boards: [board('bx', 'Planung', [note('x1', 'Erste Folie', 40, 60), note('x2', 'Zweite Folie', 420, 60)])],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }],
  activeId: 'bx', view: 'board',
};
const fluege = (P) => P.evaluate(() => [...document.querySelectorAll('[data-taste="reakt-flug"]')].map((el) => ({ zeichen: el.dataset.zeichen, name: el.dataset.name, schild: el.querySelector('.reakt-name').textContent, ich: el.classList.contains('ich') })));
const chip = (P) => P.evaluate(() => {
  const el = document.querySelector('[data-taste="timer-chip"]');
  if (!el) return null;
  const zeit = el.querySelector('[data-taste="timer-zeit"]').textContent;
  const m = /^(\d+):(\d\d)$/.exec(zeit);
  return { zeit, sek: m ? Number(m[1]) * 60 + Number(m[2]) : null, von: el.querySelector('.gruppen-timer-von').textContent, um: el.classList.contains('um'), imVortrag: el.classList.contains('im-vortrag'), z: Number(getComputedStyle(el).zIndex) };
});
const idVon = (name) => sb.live.find((l) => l.meta?.name === name)?.meta?.id;


// ══ M512 ═════════════════════════════════════════════════════════════
/** Die Uhr oben: Text und Sekunden („1:29:58" oder „4:05") */
const uhr = (P) => P.evaluate(() => {
  const el = document.querySelector('[data-taste="timer-chip"]');
  if (!el) return null;
  const zeit = el.querySelector('[data-taste="timer-zeit"]').textContent;
  const t = zeit.split(':').map(Number);
  const sek = /^\d+(:\d\d){1,2}$/.test(zeit) ? t.reduce((a, b) => a * 60 + b, 0) : null;
  return { zeit, sek, von: el.querySelector('.gruppen-timer-von').textContent, um: el.classList.contains('um') };
});
const feld = (P) => P.locator('[data-taste="timer-eingabe"]');
const info = (P) => P.locator('[data-taste="timer-frei-info"]').textContent().catch(() => '');
/** Liste der Gruppe öffnen, Dauer ins freie Feld tippen; mit start=true auch abschicken (Enter) */
async function eingeben(P, text, { start = false, enter = true } = {}) {
  await gruppeAuf(P);
  await warteBis(P, async () => (await feld(P).count()) === 1, 6000);
  await feld(P).fill('');
  await feld(P).pressSequentially(text, { delay: 15 });
  await P.waitForTimeout(120);
  if (start) {
    if (enter) await feld(P).press('Enter');
    else await P.locator('[data-taste="timer-frei-start"]').click();
    await P.waitForTimeout(250);
  }
}

console.log('\n════ Aufbau ════');
const A = await geraet2('A', standTeam);
await anmelden(A.P, 'anna@example.de', 'geheim123', true);
const uidA = nutzerId('anna@example.de');
await warteBis(A.P, () => !!zeile(uidA, 'umgebung.json'), 8000);
await dialogOeffnen(A.P, 'Planung');
await A.P.locator('[data-taste="einladung-anlegen"]').click();
await warteBis(A.P, async () => (await A.P.locator('[data-taste="einladung-adresse"]').count()) === 1, 6000);
const token = /#e=(.+)$/.exec(await A.P.locator('[data-taste="einladung-adresse"]').inputValue().catch(() => ''))?.[1] ?? '';
await schliessen(A.P);
await warteBis(A.P, () => sb.live.length >= 1, 8000);
const topic = `realtime:pn-${kanalVon(uidA, 'bx')}`;
const beitreten = async (kurz, name, geraetFn = geraet2) => {
  const g = await geraetFn(kurz, standB, `#e=${token}`);
  await warteBis(g.P, async () => !!(await boardVon(g.P, 'bx')), 15000);
  await g.P.locator('[data-taste="gast-name"]').fill(name);
  await g.P.locator('[data-taste="gast-name-ok"]').click(); await g.P.waitForTimeout(500);
  return g;
};
const G = await beitreten('G', 'Gerd');
await warteBis(G.P, async () => /2 dabei/.test(await zahl(G.P)), 15000);
await warteBis(A.P, async () => /2 dabei/.test(await zahl(A.P)), 15000);
const annaName = await G.P.evaluate(() => document.querySelector('[data-taste="live-chip"]')?.dataset.name ?? '');

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: 90 Minuten ════');
await gruppeAuf(A.P);
pruefe('A1 Schnellwahl bleibt und reicht jetzt bis 60 Minuten', JSON.stringify(await A.P.locator('[data-taste="timer-min"]').evaluateAll((b) => b.map((x) => Number(x.dataset.min)))) === '[1,2,3,5,10,15,30,60]');
pruefe('A2 daneben ein freies Feld mit Zahlentastatur', (await feld(A.P).count()) === 1 && (await feld(A.P).getAttribute('inputmode')) === 'numeric');
await eingeben(A.P, '90');
pruefe('A3 vor dem Start steht darunter, was verstanden wurde: „= 1:30:00"', (await info(A.P)) === '= 1:30:00', await info(A.P));
await A.P.screenshot({ path: `${SD}/m512-a-liste.png` });
const schwach = [...await kontrastScan(A.P, '[data-taste="timer-wahl"]'), ...await randScan(A.P, '[data-taste="timer-frei"]')];
pruefe('A3b Schrift ≥ 4,5:1 und Feldrand ≥ 3:1 in der Timer-Zeile', schwach.length === 0, schwach.map(trefferZeile).join(' | '));
await feld(A.P).press('Enter');
await warteBis(G.P, async () => !!(await uhr(G.P)), 8000);
let ua = await uhr(A.P); let ug = await uhr(G.P);
console.log('    Anna:', JSON.stringify(ua), '· Gerd:', JSON.stringify(ug));
pruefe('A4 Enter startet: bei Anna läuft 1:30:00 bzw. 1:29:5x „von dir"', ua && /^1:(30:00|29:5\d)$/.test(ua.zeit) && ua.von === 'von dir', JSON.stringify(ua));
pruefe('A5 bei Gerd läuft dieselbe Uhr mit Stunden — „von ' + annaName + '"', ug && /^1:(30:00|29:5\d)$/.test(ug.zeit) && Math.abs(ug.sek - ua.sek) <= 2 && ug.von === `von ${annaName}`, JSON.stringify(ug));
pruefe('A6 nach dem Start ist die Liste zu und das Feld leer', (await A.P.locator('[data-taste="live-liste"]').count()) === 0);
await A.P.waitForTimeout(2300);
const ua2 = await uhr(A.P); const ug2 = await uhr(G.P);
pruefe('A7 sie zählt herunter, bei beiden im Gleichschritt', ua2.sek < ua.sek && Math.abs(ug2.sek - ua2.sek) <= 2, `${ua2.zeit} / ${ug2.zeit}`);
await G.P.screenshot({ path: `${SD}/m512-a-90min.png` });
const H = await beitreten('H', 'Hanna');
await warteBis(H.P, async () => !!(await uhr(H.P)), 12000);
const uh = await uhr(H.P); const ua3 = await uhr(A.P);
pruefe('A8 Hanna kommt später dazu und sieht den Stand (Stunden, gleiche Restzeit)', uh && /^1:29:\d\d$/.test(uh.zeit) && Math.abs(uh.sek - ua3.sek) <= 3, `${JSON.stringify(uh)} / ${ua3?.zeit}`);

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Formen ════');
const formen = [['1h30', '= 1:30:00'], ['1:30', '= 1:30:00'], ['1,5 h', '= 1:30:00'], ['1.5h', '= 1:30:00'], ['90m', '= 1:30:00'], ['90 min', '= 1:30:00'],
  ['45s', '= 0:45'], ['2h', '= 2:00:00'], ['1h 5m 30s', '= 1:05:30'], ['12h', '= 12:00:00'], ['0:45', '= 45:00'], ['7', '= 7:00']];
const gelesen = [];
for (const [text, soll] of formen) {
  await eingeben(G.P, text);
  const ist = await info(G.P);
  gelesen.push(`${text}→${ist}`);
  pruefe(`B1 „${text}" wird als ${soll.slice(2)} verstanden`, ist === soll, ist);
}
const falsch = [['abc', /Dauer wie 90/], ['5s', /Mindestens 10 Sekunden/], ['13h', /Höchstens 12 Stunden/], ['1:75', /Dauer wie 90/], ['30m 1h', /Dauer wie 90/], ['0', /Mindestens/]];
for (const [text, re] of falsch) {
  await eingeben(G.P, text, { start: true });
  const ist = await info(G.P);
  const offen = (await G.P.locator('[data-taste="live-liste"]').count()) === 1;
  const rot = (await feld(G.P).getAttribute('aria-invalid')) === 'true';
  pruefe(`B2 „${text}" wird abgelehnt: ${re.source}`, re.test(ist) && offen && rot, `${ist} offen=${offen} rot=${rot}`);
}
const schwachB = await kontrastScan(G.P, '[data-taste="timer-frei"]');
pruefe('B2b die Fehlermeldung ist gut lesbar (≥ 4,5:1)', schwachB.length === 0, schwachB.map(trefferZeile).join(' | '));
const ugB = await uhr(G.P);
pruefe('B3 nach den Ablehnungen läuft weiter Annas 90-Minuten-Uhr (nichts wurde gestartet)', ugB && ugB.sek > 5300 && ugB.von === `von ${annaName}`, JSON.stringify(ugB));
await feld(G.P).fill('1h30');
pruefe('B4 Tippen nimmt die Fehlermeldung weg', (await info(G.P)) === '= 1:30:00' && (await feld(G.P).getAttribute('aria-invalid')) === 'false');
// Tippen im Feld löst keine Tastenkürzel des Boards aus (f = einpassen, n = Notiz …)
const vorKarten = (await boardVon(G.P, 'bx'))?.nodes?.length;
await feld(G.P).fill('');
await feld(G.P).pressSequentially('fnt', { delay: 20 });
await G.P.waitForTimeout(400);
pruefe('B5 Buchstaben im Feld bleiben im Feld (keine Tastenkürzel, Liste bleibt offen)', (await feld(G.P).inputValue()) === 'fnt' && (await G.P.locator('[data-taste="live-liste"]').count()) === 1 && (await boardVon(G.P, 'bx'))?.nodes?.length === vorKarten);
await G.P.keyboard.press('Escape'); await G.P.waitForTimeout(200);
pruefe('B6 Esc schließt die Liste', (await G.P.locator('[data-taste="live-liste"]').count()) === 0);

// ══ C ═══════════════════════════════════════════════════════════════
console.log('\n════ C: Anhalten, späterer Start, Ende ════');
// Gerd startet über „Start" einen späteren Lauf: 1:30 (= anderthalb Stunden) ersetzt Annas Uhr bei allen
await eingeben(G.P, '2:15', { start: true, enter: false });
await warteBis(A.P, async () => /^2:1[45]:\d\d$/.test((await uhr(A.P))?.zeit ?? ''), 8000);
ua = await uhr(A.P);
pruefe('C1 Gerds 2:15 (Knopf „Start") gilt bei allen — „von Gerd"', ua && /^2:1[45]:\d\d$/.test(ua.zeit) && ua.von === 'von Gerd' && /^2:1[45]/.test((await uhr(H.P))?.zeit ?? ''), JSON.stringify(ua));
await A.P.locator('[data-taste="timer-zu"]').click();
await warteBis(G.P, async () => !(await uhr(G.P)) && !(await uhr(H.P)), 6000);
pruefe('C2 Anna hält an: die Uhr ist bei allen weg', !(await uhr(A.P)) && !(await uhr(G.P)) && !(await uhr(H.P)));
await A.P.waitForTimeout(3500);
pruefe('C3 … und bleibt weg', !(await uhr(A.P)) && !(await uhr(G.P)) && !(await uhr(H.P)));
// Anhalten auch über die Liste
await eingeben(A.P, '45s', { start: true });
await warteBis(G.P, async () => (await uhr(G.P))?.sek > 30, 6000);
pruefe('C4 „45s" läuft als 0:45 bei allen', (await uhr(A.P))?.sek <= 45 && (await uhr(G.P))?.sek <= 45 && (await uhr(G.P))?.sek > 30);
await gruppeAuf(H.P);
await H.P.locator('[data-taste="timer-stopp"]').click();
await warteBis(A.P, async () => !(await uhr(A.P)), 6000);
pruefe('C5 Hanna hält über „Anhalten" in der Liste an', !(await uhr(A.P)) && !(await uhr(G.P)) && !(await uhr(H.P)));
// Ende mit beschleunigter Uhr: Anna startet 90 Minuten, dann springt ihre Uhr um 89 Min. 56 s vor
await eingeben(A.P, '90', { start: true });
await warteBis(H.P, async () => (await uhr(H.P))?.sek > 5000, 8000);
await A.P.evaluate(() => { const echt = Date.now.bind(Date); const vor = 90 * 60_000 - 4000; Date.now = () => echt() + vor; });
// Annas nächste Wiederholung (alle 3 s) trägt die kurze Restzeit zu Gerd und Hanna
await warteBis(G.P, async () => ((await uhr(G.P))?.sek ?? 99) <= 4, 8000);
pruefe('C6 die vorgestellte Uhr kommt über den Kanal bei Gerd an (Restzeit wenige Sekunden)', ((await uhr(G.P))?.sek ?? 99) <= 4, JSON.stringify(await uhr(G.P)));
await warteBis(A.P, async () => !!(await uhr(A.P))?.um && !!(await uhr(G.P))?.um && !!(await uhr(H.P))?.um, 10000);
ua = await uhr(A.P);
pruefe('C7 abgelaufen: „Zeit ist um" bei allen', ua?.um && ua.zeit === 'Zeit ist um' && (await uhr(G.P))?.um && (await uhr(H.P))?.um, JSON.stringify([ua, await uhr(G.P)]));
await G.P.screenshot({ path: `${SD}/m512-c-um.png` });
await warteBis(A.P, async () => !(await uhr(A.P)), 14000);
pruefe('C8 die Schlussmeldung verschwindet von selbst', !(await uhr(A.P)));
await A.P.evaluate(() => { location.reload(); }).catch(() => {});   // Annas Uhr wieder echt
await A.P.waitForTimeout(2500);
await warteBis(A.P, async () => /3 dabei/.test(await zahl(A.P)), 15000);

// ══ D ═══════════════════════════════════════════════════════════════
console.log('\n════ D: Empfänger und Takt ════');
const idG = idVon('Gerd');
fakeSenden(topic, 'timer', { v: idG, lauf: Date.now() + 10, rest: 11 * 3_600_000, dauer: 11 * 3_600_000 });
await warteBis(A.P, async () => /^1[01]:\d\d:\d\d$/.test((await uhr(A.P))?.zeit ?? ''), 6000);
pruefe('D1 elf Stunden von außen kommen an („10:59:5x")', /^1[01]:\d\d:\d\d$/.test((await uhr(A.P))?.zeit ?? ''), JSON.stringify(await uhr(A.P)));
fakeSenden(topic, 'timer', { v: idG, lauf: Date.now() + 20, rest: 13 * 3_600_000, dauer: 13 * 3_600_000 });
await A.P.waitForTimeout(600);
pruefe('D2 dreizehn Stunden werden verworfen (über der Grenze)', /^1[01]:/.test((await uhr(A.P))?.zeit ?? ''), JSON.stringify(await uhr(A.P)));
// Takt: Wie oft wird die Anzeige neu gezeichnet? Höchstens etwa einmal je Sekunde
const takte = await A.P.evaluate(async () => {
  const el = document.querySelector('[data-taste="timer-zeit"]');
  let n = 0; const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(el, { characterData: true, childList: true, subtree: true });
  await new Promise((r) => setTimeout(r, 3200));
  mo.disconnect(); return n;
});
pruefe('D3 die Uhr springt einmal je Sekunde (3,2 s → 3–4 Änderungen)', takte >= 2 && takte <= 4, String(takte));
// Verdeckter Tab: kein Sekundentakt; beim Zurückkehren steht die richtige Restzeit da
const ruhig = await A.P.evaluate(async () => {
  const el = document.querySelector('[data-taste="timer-zeit"]');
  const vorher = el.textContent;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 2300));
  const waehrend = el.textContent;
  delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 50));
  return { vorher, waehrend, nachher: el.textContent };
});
const sek = (z) => z.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
pruefe('D4 im verdeckten Tab steht die Anzeige still, beim Zurückkehren rechnet sie aus dem Ende nach', ruhig.waehrend === ruhig.vorher && sek(ruhig.vorher) - sek(ruhig.nachher) >= 2, JSON.stringify(ruhig));
await A.P.locator('[data-taste="timer-zu"]').click();
await warteBis(G.P, async () => !(await uhr(G.P)), 6000);
fakeSenden(topic, 'timer', { v: idG, lauf: Date.now() + 30, rest: 60_000, dauer: 9e12 });
await warteBis(A.P, async () => !!(await uhr(A.P)), 6000);
const balken = await A.P.evaluate(() => getComputedStyle(document.querySelector('[data-taste="timer-chip"]')).getPropertyValue('--anteil'));
pruefe('D5 unsinnige Gesamtdauer wird nicht übernommen (Balken voll statt winzig)', parseFloat(balken) > 90, balken);
await A.P.locator('[data-taste="timer-zu"]').click();

// ══ E ═══════════════════════════════════════════════════════════════
console.log('\n════ E: Telefon ════');
async function telefon(name, stand, anker = '') {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'de-DE' });
  await dienste(ctx);
  await speicher(ctx);
  await ctx.addInitScript(({ st, konfig }) => {
    if (window !== window.top) return;
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: { url: SB_URL, key: SB_KEY } });
  const P = await ctx.newPage();
  P.fehler = [];
  P.on('pageerror', (e) => { P.fehler.push(e.message); console.log(`    PAGEERROR[${name}]:`, e.message); });
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/${anker}`, { waitUntil: 'networkidle' });
  await geladen(P);   // M585: statt 1,5 s fest – die folgenden Schritte warten selbst auf Konto, Board und Kanal
  return { ctx, P, name };
}
const T = await beitreten('T', 'Tom', telefon);
await warteBis(T.P, async () => (await T.P.locator('[data-taste="live-auf"]').count()) === 1, 15000);
await gruppeAuf(T.P);
await warteBis(T.P, async () => (await feld(T.P).count()) === 1, 8000);
await feld(T.P).scrollIntoViewIfNeeded();
const masse = await T.P.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right) }; };
  return {
    feld: r(document.querySelector('[data-taste="timer-eingabe"]')),
    start: r(document.querySelector('[data-taste="timer-frei-start"]')),
    zeiten: [...document.querySelectorAll('[data-taste="timer-min"]')].map(r),
    schrift: parseFloat(getComputedStyle(document.querySelector('[data-taste="timer-eingabe"]')).fontSize),
    breite: innerWidth,
  };
});
console.log('    Telefon:', JSON.stringify({ feld: masse.feld, start: masse.start, schrift: masse.schrift, breite: masse.breite }));
pruefe('E1 Feld und „Start" sind mindestens 44 px hoch, Schnellwahl 44 × 44', masse.feld.h >= 44 && masse.start.h >= 44 && masse.start.w >= 44 && masse.zeiten.every((z) => z.w >= 44 && z.h >= 44), JSON.stringify(masse).slice(0, 300));
pruefe('E2 Schrift 16 px (iOS zoomt beim Antippen nicht hinein), nichts ragt aus dem Bildschirm', masse.schrift >= 16 && masse.feld.r <= masse.breite && masse.start.r <= masse.breite);
pruefe('E3 Zahlentastatur (inputmode numeric, Eingabetaste „Los")', (await feld(T.P).getAttribute('inputmode')) === 'numeric' && (await feld(T.P).getAttribute('enterkeyhint')) === 'go');
await feld(T.P).tap();
await feld(T.P).fill('25');
await T.P.screenshot({ path: `${SD}/m512-e-liste.png` });
await T.P.locator('[data-taste="timer-frei-start"]').tap();
await warteBis(A.P, async () => /^2[45]:\d\d$/.test((await uhr(A.P))?.zeit ?? ''), 8000);
pruefe('E4 am Telefon „25" + Start → 25 Minuten bei allen', /^2[45]:\d\d$/.test((await uhr(A.P))?.zeit ?? '') && /^2[45]:\d\d$/.test((await uhr(T.P))?.zeit ?? ''), JSON.stringify([await uhr(A.P), await uhr(T.P)]));
await T.P.screenshot({ path: `${SD}/m512-e-telefon.png` });
await T.P.locator('[data-taste="timer-zu"]').tap();
await warteBis(A.P, async () => !(await uhr(A.P)), 6000);
pruefe('E5 anhalten am Telefon', !(await uhr(A.P)) && !(await uhr(T.P)));

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Texte ════');
const de = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf-8');
const en = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf-8');
const wb = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf-8'));
pruefe('F1 „Was ist neu" DE/EN nennt M512', /\(M512\)/.test(de) && /\(M512\)/.test(en));
pruefe('F2 die Hilfe sagt nicht mehr „1 bis 15 Minuten"', !/1 bis 15 Minuten/.test(de) && !/1 to 15 minutes/.test(en));
pruefe('F3 neue Texte stehen im Wörterbuch', ['Eigene Dauer, z. B. 90', 'Mindestens 10 Sekunden.', 'Höchstens 12 Stunden.', 'Bitte eine Dauer wie 90, 1h30 oder 45s eingeben.', 'Minuten, oder 1h30 · 1:30 · 45s'].every((k) => wb[k]));
const fehlerAlle = [A, G, H, T].flatMap((g) => g.P.fehler ?? []);
pruefe('F4 keine Skriptfehler', fehlerAlle.length === 0, JSON.stringify(fehlerAlle).slice(0, 400));

console.log(`\n  m512-timer-frei: ${ok} bestanden, ${bad} fehlgeschlagen`);
await browser.close(); app.close();
process.exit(bad ? 1 : 0);
