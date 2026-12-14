/**
 * M605 — Aufbau-Schritte in Karten hinein (`ziel.teil`): Diagramm-Formen und -Pfeile, Absätze einer Notiz, Tickets und
 * Spalten eines Kanbans, Zeilen einer Tabelle, Ideen und Gruppen der Ideen-Bubbles.
 *
 * Board „Seminar": Rahmen „Einstieg" mit Diagramm m1 (A[Start] -->|ja| B(Ziel) --> C{Frage}), Notiz n1 (Titel, Punkt
 * eins, Punkt zwei), Kanban kb (Spalte „Offen": i1, i2; Spalte „Fertig": i3), Tabelle sh (Zeilen 1–3) und Ideen bu (Eins,
 * Zwei). Aufbau: A · B (Pfeil A→B zeichnet sich nach) · C · Punkt eins · Punkt zwei · Ticket i2 · Zeile 2 · Idee Zwei.
 *
 *   A  Aufbau-Modus: „Teile einzeln aufbauen …" an Diagramm, Notiz, Kanban (Je Spalte), Tabelle, Ideen (Nach Gruppe);
 *      Haken, Klick auf Teile in der Karte, Nummern an den Teilen mit fester Bildschirmgröße (M527), Esc, Strg+Z,
 *      „Keine Teile", Neuladen.
 *   B  Reise: Sichtbarkeit je Teil vor und nach jedem Schritt in allen fünf Kartenarten; der Pfeil zeichnet sich
 *      (stroke-dashoffset); Zurück; nichts wird ein- oder ausgehängt (M491); Leerlauf 0 Bilder.
 *   W  WebGL-Tropfen (M596): eine versteckte Idee wird nicht gezeichnet, nach dem Schritt schon.
 *   C  Gelöschter Teil wird übergangen, ein neuer Teil ist sofort zu sehen.
 *   E  Reduzierte Bewegung: nur kurzes Einblenden.
 *   F  Von außen (geteilter Link) und Duplizieren: `teil` bleibt, die Karten-Kennung wird umgeschrieben.
 *   G  Vorführen und Abgleich: Gerd bekommt die Teil-Schritte und sieht dieselben Teile (nachgebautes Supabase aus m604).
 *   S  Start-Paket ≤ 2 060 000 B (wie m588 A1), die neuen Module sind nicht im Start.
 *   K  Kontraste der Teile-Liste; H Texte.
 *
 * Bildfolge nach PN_BILDER (falls gesetzt).
 */
// Läuft über den Läufer: `node werkzeug/alle-pruefungen.mjs m605`
import { fileURLToPath } from 'node:url';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import path from 'node:path';
import zlib from 'node:zlib';
import { mkdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';
import { warteBis as warten, bild as zweiBilder, ansichtRuhig } from './warten.mjs';
import { kontrastScan, trefferZeile } from '../werkzeug/kontrast-pruefen.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';

const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5000 + 605 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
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

// ---------- M605: Board, Geräte, Hilfen ----------
const BILDER = process.env.PN_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const frame = (id, name, x, y, w, h, aufbau) => ({ id, type: 'frame', position: { x, y }, width: w, height: h, data: aufbau ? { name, aufbau } : { name } });
const MERMAID = 'flowchart LR\n  A[Start] -->|ja| B(Ziel)\n  B --> C{Frage}';
const KARTEN = [
  { id: 'm1', type: 'mermaid', width: 420, height: 240, position: { x: 40, y: 50 }, data: { code: MERMAID } },
  { id: 'n1', type: 'note', width: 280, position: { x: 520, y: 50 }, data: { color: 'yellow', blocks: [
    { id: 'b1', type: 'heading', content: 'Titel' }, { id: 'b2', type: 'bulletListItem', content: 'Punkt eins' }, { id: 'b3', type: 'bulletListItem', content: 'Punkt zwei' }] } },
  { id: 'kb', type: 'kanban', width: 460, height: 280, position: { x: 40, y: 340 }, data: { title: 'Plan', cols: ['Offen', 'Fertig'],
    items: [{ id: 'i1', text: 'Eins', col: 0 }, { id: 'i2', text: 'Zwei', col: 0 }, { id: 'i3', text: 'Drei', col: 1 }] } },
  { id: 'sh', type: 'sheet', width: 340, height: 200, position: { x: 540, y: 340 }, data: { cells: { A1: 'Kopf', B1: 'Wert', A2: 'Zwei', B2: '2', A3: 'Drei', B3: '3' }, rows: 4, cols: 2 } },
  { id: 'bu', type: 'bubbles', width: 380, height: 380, position: { x: 920, y: 50 }, data: { title: 'Ideen', ideen: {
    u1: { text: 'Eins', von: 'g:x', t: 1 }, u2: { text: 'Zwei', von: 'g:x', t: 2 }, u3: { text: 'Drei', von: 'g:x', t: 3, g: 'g1' } },
  stimmen: {}, gruppen: { g1: { name: 'Gruppe', farbe: 2, t: 1 } }, abstimmung: { phase: 'aus', punkte: 3, t: 0 } } },
];
const T = (id, karte, teil, effekt, start = 'klick', x = {}) => ({ id, ziel: { art: 'karte', id: karte, teil }, effekt, start, ...x });
const LISTE = [
  T('a1', 'm1', 'A', 'wachsen'), T('a2', 'm1', 'B', 'wachsen'), T('a3', 'm1', 'A->B', 'zeichnen', 'nach'), T('a4', 'm1', 'C', 'wachsen'),
  T('a5', 'n1', 'b2', 'einblenden'), T('a6', 'n1', 'b3', 'von-links'), T('a7', 'kb', 'i2', 'einblenden'), T('a8', 'sh', 'z2', 'einblenden'),
  T('a9', 'bu', 'u2', 'wachsen'),
];
const standMit = (aufbau, extra = {}) => ({ boards: [{ id: 'bx', name: 'Seminar', edges: [], drawings: [], comments: [],
  nodes: [frame('r1', 'Einstieg', 0, 0, 1340, 680, aufbau), ...KARTEN], ...extra }],
spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }], activeId: 'bx', view: 'board' });
const standGast = { boards: [{ id: 'bz', name: 'Nur hier', edges: [], drawings: [], comments: [], nodes: [{ id: 'z1', type: 'note', width: 280, position: { x: 60, y: 60 }, data: { color: 'yellow', blocks: [{ id: 'z1b', type: 'paragraph', content: 'Z Notiz' }] } }] }],
  spaces: [{ id: 's9', name: 'Privat', projects: [{ id: 'p9', name: 'Eigenes', boardIds: ['bz'] }] }], activeId: 'bz', view: 'board' };
const seitenfehler = [];
async function geraet(name, st, { anker = '', mitKonto = false, ruhig = false, gross = { width: 1440, height: 900 }, look = null, anfragen = null } = {}) {
  const ctx = await browser.newContext({ viewport: gross, deviceScaleFactor: 1, locale: 'de-DE', reducedMotion: ruhig ? 'reduce' : 'no-preference', colorScheme: look?.theme === 'dark' ? 'dark' : 'light' });
  if (mitKonto) await dienste(ctx);
  await ctx.addInitScript(({ s, konfig, look }) => {
    if (window !== window.top) return;
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    sessionStorage.setItem('pixinotes-hint-shown', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, ...(look ? { ui: { accent: 'orange', ...look } } : {}) }));
    if (konfig) localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    if (s) localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
  }, { s: st, konfig: mitKonto ? { url: SB_URL, key: SB_KEY } : null, look });
  const P = await ctx.newPage();
  if (anfragen) P.on('request', (q) => anfragen.push(new URL(q.url()).pathname));
  P.on('pageerror', (e) => { seitenfehler.push(`${name}: ${e.message}`); console.log(`    PAGEERROR[${name}]:`, e.message); });
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/${anker}`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 20000 }).catch(() => {});
  await zweiBilder(P, 4);
  return { ctx, P, name };
}
const bis = (fn, ms = 12000) => warten(fn, { ms });
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const boardVon = (P, id) => zustand(P).then((s) => s.boards.find((b) => b.id === id));
const aufbauVon = async (P, rahmen = 'r1', board = 'bx') => (await boardVon(P, board))?.nodes.find((n) => n.id === rahmen)?.data.aufbau ?? [];
const teileIn = async (P, karte, rahmen = 'r1') => (await aufbauVon(P, rahmen)).filter((s) => s.ziel.id === karte && s.ziel.teil).map((s) => s.ziel.teil);
const inReise = (P) => P.evaluate(() => document.documentElement.hasAttribute('data-rahmen-reise'));
const schrittText = (P) => P.locator('[data-taste="reise-schritt"]').textContent({ timeout: 300 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const kopf = (P, id) => P.locator(`.react-flow__node[data-id="${id}"] .frame-head`);
const bild = async (P, name) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, name) }); };
const frei = async (P) => {
  await P.keyboard.press('Escape'); await zweiBilder(P);
  await P.evaluate(() => document.activeElement?.blur?.());
  const pkt = await P.evaluate(() => {
    for (const [x, y] of [[1400, 860], [1400, 120], [40, 860], [720, 880]]) {
      const el = document.elementFromPoint(x, y);
      if (el?.classList.contains('react-flow__pane')) return [x, y];
    }
    return [1400, 860];
  });
  await P.mouse.click(pkt[0], pkt[1]); await zweiBilder(P);
};
const einpassen = async (P) => { await frei(P); await P.keyboard.press('f'); await ansichtRuhig(P); };
const bereit = (P) => bis(async () => P.evaluate(() => !!document.querySelector('.react-flow__node[data-id="m1"] [data-teil="A"]')
  && !!document.querySelector('.react-flow__node[data-id="n1"] .bn-block-outer[data-id="b2"]')
  && !!document.querySelector('.react-flow__node[data-id="bu"] .bub-blase[data-teil="u2"]')), 20000);
const ruhtReise = (P) => bis(async () => !(await P.evaluate(() => !!document.querySelector('[data-reise-flug]'))), 12000);
const laeuft = (P) => P.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running'
  && a.effect?.target?.closest?.('.react-flow__renderer, #pn-aufbau-masken')).length);
const ruht = (P) => bis(async () => (await laeuft(P)) === 0, 6000);
/** Deckkraft je Teil (das Element selbst: der Aufbau versteckt über ein Stylesheet am Teil) */
const TEILE = {
  A: '[data-id="m1"] g.node[data-teil="A"]', B: '[data-id="m1"] g.node[data-teil="B"]', C: '[data-id="m1"] g.node[data-teil="C"]',
  AB: '[data-id="m1"] path[data-teil="A->B"]', ABl: '[data-id="m1"] g.edgeLabel[data-teil="A->B"]', BC: '[data-id="m1"] path[data-teil="B->C"]',
  b1: '[data-id="n1"] .bn-block-outer[data-id="b1"]', b2: '[data-id="n1"] .bn-block-outer[data-id="b2"]', b3: '[data-id="n1"] .bn-block-outer[data-id="b3"]',
  i1: '[data-id="kb"] .kanban-item[data-teil="i1"]', i2: '[data-id="kb"] .kanban-item[data-teil="i2"]', i3: '[data-id="kb"] .kanban-item[data-teil="i3"]',
  z1: '[data-id="sh"] tr[data-teil="z1"]', z2: '[data-id="sh"] tr[data-teil="z2"]', z3: '[data-id="sh"] tr[data-teil="z3"]',
  u1: '[data-id="bu"] .bub-blase[data-teil="u1"]', u2: '[data-id="bu"] .bub-blase[data-teil="u2"]',
};
const sicht = (P) => P.evaluate((T) => Object.fromEntries(Object.entries(T).map(([k, sel]) => {
  const el = document.querySelector(sel);
  return [k, el ? Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 : null];
})), TEILE);
/** Was bei Stufe n zu sehen sein soll (1 = sichtbar) */
const ERSCHEINT = [['A'], ['B', 'AB', 'ABl'], ['C', 'BC'], ['b2'], ['b3'], ['i2'], ['z2'], ['u2']];
const soll = (stufe) => {
  const o = Object.fromEntries(Object.keys(TEILE).map((k) => [k, 1]));
  for (let i = stufe; i < ERSCHEINT.length; i += 1) for (const k of ERSCHEINT[i]) o[k] = 0;
  return o;
};
// sichtbar = Deckkraft über 0,5 (Tickets in der letzten Spalte stehen gewollt bei 0,75)
const abweichung = (ist, s) => Object.keys(s).filter((k) => (ist[k] > 0.5 ? 1 : ist[k]) !== s[k]).map((k) => `${k}=${ist[k]}≠${s[k]}`).join(' ');
/** Misst ab dem nächsten Bild `ms` lang: Eigenschaften und Dauer der laufenden Bewegungen, Strichversatz des Pfeils A→B
 *  und ob in den Karten- oder Pfeil-Ebenen etwas ein- oder ausgehängt wird */
const messenStart = (P, ms) => P.evaluate((ms) => {
  const m = { fertig: false, props: new Set(), laengste: 0, haengen: 0, versatz: [], deckA: [] };
  window.__m = m;
  const mo = new MutationObserver((l) => { for (const r of l) m.haengen += [...r.addedNodes, ...r.removedNodes].filter((n) => n.nodeType === 1).length; });
  for (const sel of ['.react-flow__nodes', '.react-flow__edges']) { const el = document.querySelector(sel); if (el) mo.observe(el, { childList: true }); }
  const t0 = performance.now();
  const f = () => {
    const t = performance.now() - t0;
    for (const a of document.getAnimations()) {
      if (a.constructor !== Animation || !a.effect?.target?.closest?.('.react-flow__renderer')) continue;
      for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) m.props.add(p);
      m.laengste = Math.max(m.laengste, Number(a.effect.getTiming().duration) || 0);
    }
    const pf = document.querySelector('[data-id="m1"] path[data-teil="A->B"]');
    if (pf) m.versatz.push(Math.round(parseFloat(getComputedStyle(pf).strokeDashoffset) || 0));
    const b = document.querySelector('[data-id="m1"] g.node[data-teil="B"]');
    if (b) m.deckA.push(Math.round(Number(getComputedStyle(b).opacity) * 100) / 100);
    if (t < ms) requestAnimationFrame(f); else { m.fertig = true; mo.disconnect(); }
  };
  requestAnimationFrame(f);
}, ms);
const messenErgebnis = async (P) => {
  await bis(() => P.evaluate(() => window.__m?.fertig), 15000);
  return P.evaluate(() => ({ props: [...window.__m.props], laengste: window.__m.laengste, haengen: window.__m.haengen, versatz: window.__m.versatz, deckB: window.__m.deckA }));
};
/** Bilder, die in `ms` angefordert werden (requestAnimationFrame) */
const bilderIn = (P, ms) => P.evaluate((ms) => new Promise((ok) => {
  const orig = window.requestAnimationFrame; let n = 0;
  window.requestAnimationFrame = (cb) => { n += 1; return orig.call(window, cb); };
  setTimeout(() => { window.requestAnimationFrame = orig; ok(n); }, ms);
}), ms);
/** Anteil der Bildpunkte im Umriss eines Elements, die sich von der häufigsten Farbe dort abheben */
const gemalt = async (P, sel) => {
  const r = await P.evaluate((sel) => { const b = document.querySelector(sel)?.getBoundingClientRect(); return b ? { x: b.left, y: b.top, width: b.width, height: b.height } : null; }, sel);
  if (!r || r.width < 4) return -1;
  const png = await P.screenshot({ clip: r });
  return P.evaluate(async (b64) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    const zaehl = new Map();
    for (let i = 0; i < d.length; i += 4) { const k = `${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3}`; zaehl.set(k, (zaehl.get(k) ?? 0) + 1); }
    const h = [...zaehl.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map((x) => Number(x) << 3);
    let anders = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - h[0]) + Math.abs(d[i + 1] - h[1]) + Math.abs(d[i + 2] - h[2]) > 40) anders += 1;
    return Math.round((anders / (d.length / 4)) * 1000) / 1000;
  }, png.toString('base64'));
};
const aufbauOeffnen = async (P, rahmen = 'r1') => {
  await kopf(P, rahmen).click({ button: 'right' });
  await P.locator('[data-taste="aufbau-festlegen"]').click();
  await bis(async () => (await P.locator('[data-taste="aufbau-liste"]').count()) === 1);
  await ansichtRuhig(P);
};
const teileZu = async (P) => {
  await P.keyboard.press('Escape');
  await bis(async () => (await P.locator('[data-taste="aufbau-teile-liste"]').count()) === 0, 4000);
};
/** Eine Karte im Aufbau-Modus anklicken (legt ihren Schritt an und wählt ihn) und ihre Teile aufklappen */
const teileVonKarte = async (P, id, ecke = { x: 14, y: 14 }) => {
  await P.locator(`.react-flow__node[data-id="${id}"]`).click({ position: ecke });
  await zweiBilder(P);
  await P.locator('[data-taste="aufbau-teile"]').click();
  await bis(async () => (await P.locator('[data-taste="aufbau-teile-liste"]').count()) === 1, 4000);
  await bis(async () => (await teileIn(P, id)).length > 0, 4000);     // „Automatisch" füllt beim ersten Öffnen
  await zweiBilder(P, 3);
};
/** Den n-ten Schritt in der Liste wählen (ein zweiter Klick wählt ihn ab) */
const waehlen = async (P, n) => {
  for (let i = 0; i < 2; i += 1) {
    if (await P.locator('[data-taste="aufbau-teile"]').isEnabled()) return;
    await P.locator('[data-taste="aufbau-schritt"]').nth(n).locator('[data-taste="aufbau-wahl"]').click();
    await zweiBilder(P);
  }
};
const zoom = (P) => P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: Aufbau-Modus – Teile wählen ════');
{
  const A = await geraet('A', standMit(undefined));
  await bereit(A.P); await einpassen(A.P);
  await aufbauOeffnen(A.P);
  await teileVonKarte(A.P, 'm1');
  let t = await bis(async () => { const x = await teileIn(A.P, 'm1'); return x.length === 5 && x; }, 4000) || await teileIn(A.P, 'm1');
  const l0 = await aufbauVon(A.P);
  pruefe('A1 „Teile einzeln aufbauen …" am Diagramm: Liste mit fünf Teilen, „Automatisch" in Quellreihenfolge, Pfeile nach ihren Formen',
    JSON.stringify(t) === JSON.stringify(['A', 'B', 'A->B', 'C', 'B->C']) && await A.P.locator('[data-taste="aufbau-teil-haken"]').count() === 5
    && l0.find((s) => s.ziel.teil === 'A->B')?.start === 'nach' && l0.find((s) => s.ziel.teil === 'A->B')?.effekt === 'zeichnen' && l0.find((s) => s.ziel.teil === 'A')?.effekt === 'wachsen',
    JSON.stringify(l0.map((s) => `${s.ziel.teil ?? s.ziel.id}:${s.effekt}:${s.start}`)));
  const marken = await A.P.evaluate(() => [...document.querySelectorAll('[data-taste="aufbau-teil-marke"]')].map((m) => {
    const z = m.dataset.ziel.split('#')[1]; const b = m.getBoundingClientRect();
    const t = document.querySelector(`.react-flow__node[data-id="m1"] [data-teil="${CSS.escape(z)}"]`)?.getBoundingClientRect();
    const naehe = t ? Math.max(0, t.left - (b.left + b.width / 2), (b.left + b.width / 2) - t.right, t.top - (b.top + b.height / 2), (b.top + b.height / 2) - t.bottom) : 999;
    return { z, w: Math.round(b.width), naehe: Math.round(naehe), text: m.textContent.trim(), ring: m.classList.contains('ring'), g: m.dataset.gruppe };
  }));
  // M606: der Pfeil „nach vorigem" trägt einen Ring in der Gruppe seiner Form statt derselben Nummer daneben
  pruefe('A2 an jedem Teil eine Marke (Form 1/2/3, Pfeil als Ring in der Gruppe seiner Form)', marken.length === 5 && marken.every((m) => m.naehe <= 24)
    && marken.find((m) => m.z === 'A->B')?.ring === true && marken.find((m) => m.z === 'A->B')?.text === '' && marken.find((m) => m.z === 'A->B')?.g === marken.find((m) => m.z === 'B')?.text, JSON.stringify(marken));
  await bild(A.P, 'a1-teile.png');
  const z0 = await zoom(A.P); const w0 = marken[0].w;
  await A.P.mouse.move(700, 520); await A.P.keyboard.down('Control'); await A.P.mouse.wheel(0, -500); await zweiBilder(A.P); await A.P.mouse.wheel(0, -500); await A.P.keyboard.up('Control');
  await ansichtRuhig(A.P); await zweiBilder(A.P, 4);
  const z1 = await zoom(A.P);
  const w1 = await A.P.locator('[data-taste="aufbau-teil-marke"]').first().evaluate((m) => Math.round(m.getBoundingClientRect().width));
  pruefe('A3 die Nummern behalten ihre Bildschirmgröße beim Zoomen (M527)', Math.abs(z1 - z0) / z0 > 0.2 && Math.abs(w1 - w0) <= 1, `zoom ${z0.toFixed(2)}→${z1.toFixed(2)}, ${w0}→${w1} px`);
  await einpassen(A.P).catch(() => {});
  // einpassen drückt Esc: das klappt die Teile zu (der Aufbau-Modus bleibt)
  const nochModus = await A.P.locator('[data-taste="aufbau-liste"]').count();
  pruefe('A4 Esc klappt zuerst nur die Teile zu, der Aufbau-Modus bleibt', nochModus === 1 && await A.P.locator('[data-taste="aufbau-teile-liste"]').count() === 0);
  await waehlen(A.P, 0);
  await A.P.locator('[data-taste="aufbau-teile"]').click();
  await bis(async () => (await A.P.locator('[data-taste="aufbau-teile-liste"]').count()) === 1, 4000);
  // Klick auf den Teil C in der Karte nimmt ihn heraus, der Haken bringt ihn zurück
  await A.P.locator('.react-flow__node[data-id="m1"] g.node[data-teil="C"]').click({ force: true });
  t = await bis(async () => { const x = await teileIn(A.P, 'm1'); return !x.includes('C') && x; }, 4000);
  pruefe('A5 Klick auf einen nummerierten Teil in der Karte nimmt ihn heraus', Array.isArray(t) && t.length === 4, JSON.stringify(t));
  await A.P.locator('[data-teil-zeile="C"] [data-taste="aufbau-teil-haken"]').check();
  t = await bis(async () => { const x = await teileIn(A.P, 'm1'); return x.includes('C') && x; }, 4000);
  pruefe('A6 der Haken nimmt ihn wieder auf (hinter den Teilen dieser Karte)', Array.isArray(t) && t.at(-1) === 'C', JSON.stringify(t));
  await A.P.evaluate(() => document.activeElement?.blur?.());
  await A.P.keyboard.press('Control+z');
  pruefe('A7 Strg+Z nimmt es zurück', await bis(async () => !(await teileIn(A.P, 'm1')).includes('C'), 4000));
  await A.P.keyboard.press('Control+Shift+z').catch(() => {});
  await A.P.keyboard.press('Control+y').catch(() => {});
  await bis(async () => (await teileIn(A.P, 'm1')).includes('C'), 3000);
  if (!(await teileIn(A.P, 'm1')).includes('C')) await A.P.locator('[data-teil-zeile="C"] [data-taste="aufbau-teil-haken"]').check();
  await teileZu(A.P);
  // Notiz: Absätze; „Keine Teile"
  await teileVonKarte(A.P, 'n1');
  t = await teileIn(A.P, 'n1');
  pruefe('A8 Notiz: die Absätze der obersten Ebene (Kennung = Block)', JSON.stringify(t) === JSON.stringify(['b1', 'b2', 'b3']), JSON.stringify(t));
  await A.P.locator('[data-taste="aufbau-teile-leeren"]').click();
  pruefe('A9 „Keine Teile" nimmt die Teile heraus, der Schritt der Karte bleibt', await bis(async () => (await teileIn(A.P, 'n1')).length === 0 && (await aufbauVon(A.P)).some((s) => s.ziel.id === 'n1' && !s.ziel.teil), 4000));
  await A.P.locator('[data-teil-zeile="b2"] [data-taste="aufbau-teil-haken"]').check();
  await A.P.locator('[data-teil-zeile="b3"] [data-taste="aufbau-teil-haken"]').check();
  await bis(async () => (await teileIn(A.P, 'n1')).length === 2, 4000);
  // Klick auf einen Absatz in der Karte
  await A.P.locator('.react-flow__node[data-id="n1"] .bn-block-outer[data-id="b1"]').click({ force: true });
  pruefe('A10 Klick auf einen Absatz in der Notiz nimmt ihn auf', await bis(async () => (await teileIn(A.P, 'n1')).includes('b1'), 4000), JSON.stringify(await teileIn(A.P, 'n1')));
  await teileZu(A.P);
  // Kanban: je Spalte
  await teileVonKarte(A.P, 'kb', { x: 14, y: 8 });
  pruefe('A11 Kanban „Automatisch": die Tickets', JSON.stringify(await teileIn(A.P, 'kb')) === JSON.stringify(['i1', 'i2', 'i3']), JSON.stringify(await teileIn(A.P, 'kb')));
  await A.P.locator('[data-taste="aufbau-teile-auto-gruppe"]').click();
  pruefe('A12 Kanban „Je Spalte": ein Schritt je Spalte', await bis(async () => JSON.stringify(await teileIn(A.P, 'kb')) === '["spalte:0","spalte:1"]', 4000), JSON.stringify(await teileIn(A.P, 'kb')));
  await teileZu(A.P);
  // Tabelle: Zeilen (Kopfzeile bleibt stehen)
  await teileVonKarte(A.P, 'sh', { x: 14, y: 8 });
  pruefe('A13 Tabelle: Zeilen mit Inhalt nach der Kopfzeile', JSON.stringify(await teileIn(A.P, 'sh')) === '["z2","z3"]', JSON.stringify(await teileIn(A.P, 'sh')));
  await teileZu(A.P);
  // Ideen: nach Gruppe
  await teileVonKarte(A.P, 'bu', { x: 14, y: 8 });
  const bu0 = await teileIn(A.P, 'bu');
  await A.P.locator('[data-taste="aufbau-teile-auto-gruppe"]').click();
  const bu1 = await bis(async () => { const x = await teileIn(A.P, 'bu'); return x.includes('gruppe:g1') && x; }, 4000);
  pruefe('A14 Ideen: „Automatisch" je Idee, „Nach Gruppe" die Gruppe und die freien Ideen', JSON.stringify(bu0) === '["u1","u2","u3"]'
    && Array.isArray(bu1) && bu1.includes('u1') && bu1.includes('u2') && !bu1.includes('u3'), `${JSON.stringify(bu0)} → ${JSON.stringify(bu1)}`);
  await bild(A.P, 'a2-ideen.png');
  await teileZu(A.P);
  const vorher = await aufbauVon(A.P);
  await A.P.locator('[data-taste="aufbau-fertig"]').click();
  await bis(async () => (await A.P.locator('[data-taste="aufbau-liste"]').count()) === 0);
  await A.P.reload({ waitUntil: 'networkidle' }); await A.P.waitForSelector('.react-flow__node'); await zweiBilder(A.P, 4);
  const nachher = await aufbauVon(A.P);
  pruefe('A15 Neuladen behält alle Teil-Schritte', nachher.length === vorher.length && JSON.stringify(nachher.map((s) => s.ziel)) === JSON.stringify(vorher.map((s) => s.ziel)), `${vorher.length}/${nachher.length}`);
  await A.ctx.close();
}

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Reise – Teile erscheinen Schritt für Schritt ════');
{
  const B = await geraet('B', standMit(LISTE));
  await bereit(B.P); await einpassen(B.P);
  pruefe('B1 außerhalb der Reise ist alles zu sehen', abweichung(await sicht(B.P), soll(ERSCHEINT.length)) === '', abweichung(await sicht(B.P), soll(ERSCHEINT.length)));
  await kopf(B.P, 'r1').dblclick();
  await ruhtReise(B.P); await ansichtRuhig(B.P); await ruht(B.P);
  pruefe('B2 Reise beginnt mit „Schritt 0/8"', await bis(async () => (await schrittText(B.P)) === 'Schritt 0/8'), await schrittText(B.P));
  let s = await sicht(B.P);
  pruefe('B3 Stufe 0: alle aufgeführten Teile versteckt (Pfeil B→C mit seiner Form), der Rest steht', abweichung(s, soll(0)) === '', abweichung(s, soll(0)));
  await bild(B.P, 'b0.png');
  let haengen = 0; const fehler = [];
  for (let st = 1; st <= ERSCHEINT.length; st += 1) {
    await messenStart(B.P, st === 2 ? 1300 : 700);
    await B.P.keyboard.press('ArrowRight');
    const m = await messenErgebnis(B.P);
    haengen += m.haengen;
    await ruht(B.P);
    s = await sicht(B.P);
    if (abweichung(s, soll(st))) fehler.push(`${st}: ${abweichung(s, soll(st))}`);
    if (st === 2) {
      const v = m.versatz.filter((x) => x > 0);
      pruefe('B4 Schritt 2: der Pfeil A→B zeichnet sich (Strichversatz läuft gegen 0), die Form B wächst',
        m.props.includes('strokeDashoffset') && v.length > 3 && m.versatz.at(-1) === 0 && m.props.includes('transform'), `${m.props.join(',')} ${m.versatz.filter((_, i) => i % 6 === 0).join(',')}`);
      pruefe('B5 … die Form B ist mitten im Übergang halb zu sehen', m.deckB.some((d) => d > 0.05 && d < 0.95), m.deckB.filter((_, i) => i % 6 === 0).join(','));
      await bild(B.P, 'b2.png');
    }
  }
  pruefe('B6 nach jedem Schritt genau die Teile dieses Schritts dazu (Diagramm, Notiz, Kanban, Tabelle, Ideen)', fehler.length === 0, fehler.join(' | '));
  pruefe('B7 nichts wird ein- oder ausgehängt (M491)', haengen === 0, `haengen=${haengen}`);
  await bild(B.P, 'b8.png');
  // Leerlauf
  await ruht(B.P); await zweiBilder(B.P, 4);
  const bilder = await bilderIn(B.P, 1200);
  pruefe('B8 im Leerlauf läuft nichts (keine Bewegung, ≤ 2 Bilder in 1,2 s)', (await laeuft(B.P)) === 0 && bilder <= 2, `bilder=${bilder}`);
  // zurück
  for (let i = 0; i < 6; i += 1) await B.P.keyboard.press('ArrowLeft');
  await bis(async () => (await schrittText(B.P)) === 'Schritt 2/8', 4000); await ruht(B.P);
  s = await sicht(B.P);
  pruefe('B9 Zurück: die Teile späterer Schritte sind wieder versteckt', abweichung(s, soll(2)) === '', `${await schrittText(B.P)} ${abweichung(s, soll(2))}`);
  await B.P.keyboard.press('ArrowLeft'); await ruht(B.P);
  s = await sicht(B.P);
  pruefe('B10 … und der Pfeil verschwindet mit seiner Form', s.AB === 0 && s.B === 0 && s.A === 1, JSON.stringify({ A: s.A, B: s.B, AB: s.AB }));
  await B.P.keyboard.press('Escape');
  await bis(async () => !(await inReise(B.P)), 6000); await ruht(B.P);
  pruefe('B11 nach der Reise ist wieder alles zu sehen', abweichung(await sicht(B.P), soll(ERSCHEINT.length)) === '', abweichung(await sicht(B.P), soll(ERSCHEINT.length)));
  await B.ctx.close();
}

// ══ W ═══════════════════════════════════════════════════════════════
console.log('\n════ W: WebGL-Tropfen ════');
{
  const B = await geraet('W', standMit([T('w1', 'bu', 'u2', 'einblenden')]));
  await bereit(B.P); await einpassen(B.P);
  const gl = await bis(async () => (await B.P.locator('[data-id="bu"] .bub.gl').count()) === 1, 8000);
  await kopf(B.P, 'r1').dblclick(); await ruhtReise(B.P); await ansichtRuhig(B.P); await ruht(B.P); await zweiBilder(B.P, 6);
  const vorher = await gemalt(B.P, '[data-id="bu"] .bub-form[data-teil="u2"]');
  const nachbar = await gemalt(B.P, '[data-id="bu"] .bub-form[data-teil="u1"]');
  await B.P.keyboard.press('ArrowRight'); await ruht(B.P); await zweiBilder(B.P, 6);
  const nachher = await gemalt(B.P, '[data-id="bu"] .bub-form[data-teil="u2"]');
  pruefe('W1 der WebGL-Zeichner malt eine versteckte Idee nicht, nach dem Schritt schon (die Nachbar-Idee steht)', gl && vorher >= 0 && vorher < 0.05 && nachher > 0.15 && nachbar > 0.15,
    `gl=${gl} vorher=${vorher} nachher=${nachher} nachbar=${nachbar}`);
  await bild(B.P, 'w1.png');
  await B.ctx.close();
}

// ══ C ═══════════════════════════════════════════════════════════════
console.log('\n════ C: Gelöscht und neu ════');
{
  const B = await geraet('C', standMit([T('c1', 'n1', 'b2', 'einblenden'), T('c2', 'n1', 'weg', 'einblenden'), T('c3', 'kb', 'iweg', 'einblenden'), T('c4', 'kb', 'i2', 'einblenden')]));
  await bereit(B.P); await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick(); await ruhtReise(B.P); await ansichtRuhig(B.P);
  pruefe('C1 gelöschte Teile werden übergangen: „Schritt 0/2"', await bis(async () => (await schrittText(B.P)) === 'Schritt 0/2'), await schrittText(B.P));
  await B.P.keyboard.press('ArrowRight'); await ruht(B.P);
  await B.P.keyboard.press('ArrowRight'); await ruht(B.P);
  const s = await sicht(B.P);
  pruefe('C2 … die übrigen erscheinen nacheinander', s.b2 === 1 && s.i2 === 1 && (await schrittText(B.P)) === 'Schritt 2/2', JSON.stringify({ b2: s.b2, i2: s.i2 }));
  await B.P.keyboard.press('ArrowLeft'); await B.P.keyboard.press('ArrowLeft'); await ruht(B.P);
  // ein neues Ticket während der Reise
  const kb = B.P.locator('.react-flow__node[data-id="kb"]');
  await kb.click({ position: { x: 14, y: 8 } }); await zweiBilder(B.P);
  const feld = kb.locator('.kanban-add input');
  await feld.focus(); await feld.fill('Neu dazu'); await feld.press('Enter');
  const neu = await bis(async () => B.P.evaluate(() => {
    const el = [...document.querySelectorAll('[data-id="kb"] .kanban-item')].find((x) => /Neu dazu/.test(x.textContent));
    return el ? Number(getComputedStyle(el).opacity) : false;
  }), 6000);
  pruefe('C3 ein neues Ticket während der Reise ist sofort zu sehen (i2 bleibt versteckt)', neu === 1 && (await sicht(B.P)).i2 === 0, `neu=${neu} i2=${(await sicht(B.P)).i2}`);
  await B.ctx.close();
}

// ══ E ═══════════════════════════════════════════════════════════════
console.log('\n════ E: Reduzierte Bewegung ════');
{
  const B = await geraet('E', standMit(LISTE), { ruhig: true });
  await bereit(B.P); await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick(); await ruhtReise(B.P); await ansichtRuhig(B.P); await ruht(B.P);
  await B.P.keyboard.press('ArrowRight'); await ruht(B.P);
  await messenStart(B.P, 700); await B.P.keyboard.press('ArrowRight');
  const m = await messenErgebnis(B.P);
  await ruht(B.P);
  const s = await sicht(B.P);
  pruefe('E1 Form und Pfeil blenden nur kurz ein (nur Deckkraft, ≤ 200 ms), danach stehen sie', m.props.length > 0 && m.props.every((p) => p === 'opacity') && m.laengste <= 200 && s.B === 1 && s.AB === 1,
    `${m.props.join(',')} ${m.laengste}`);
  await B.ctx.close();
}

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Von außen und Duplizieren ════');
{
  const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const liste = [...LISTE, { id: 'k1', ziel: { art: 'karte', id: 'm1', teil: 5 }, effekt: 'einblenden', start: 'klick' },
    { id: 'k2', ziel: { art: 'karte', id: 'm1', teil: 'x'.repeat(300) }, effekt: 'einblenden', start: 'klick' }];
  const payload = { app: 'pixinotes-board', version: 2, board: { id: 'fremd', name: 'Geteiltes Seminar', edges: [], drawings: [], comments: [],
    nodes: [frame('r1', 'Einstieg', 0, 0, 1340, 680, liste), ...KARTEN] } };
  const B = await geraet('F', standGast, { anker: `#b=${b64url(zlib.gzipSync(JSON.stringify(payload)))}` });
  const gb = await bis(async () => (await zustand(B.P))?.boards.find((b) => /Geteiltes Seminar/.test(b.name)), 12000);
  const r = gb?.nodes.find((n) => n.type === 'frame');
  const l = r?.data.aufbau ?? [];
  const neuM = gb?.nodes.find((n) => n.type === 'mermaid')?.id;
  const ab = l.find((s) => s.ziel.teil === 'A->B');
  pruefe('F1 geteilter Link: Teil-Schritte kommen an, die Karten-Kennung ist umgeschrieben, die Teil-Kennung bleibt',
    !!ab && ab.ziel.id === neuM && neuM !== 'm1' && l.filter((s) => s.ziel.teil).length >= 9, JSON.stringify(l.slice(0, 4).map((s) => s.ziel)));
  pruefe('F2 kaputte Teil-Angaben (Zahl, zu lang) fallen weg', l.every((s) => s.ziel.teil === undefined || (typeof s.ziel.teil === 'string' && s.ziel.teil.length <= 200)),
    JSON.stringify(l.slice(-2).map((s) => s.ziel)));
  await B.ctx.close();
  const D = await geraet('F-dup', standMit(LISTE));
  const zeileB = D.P.locator('.tabs.spalte .side-board', { hasText: 'Seminar' }).first();
  await zeileB.hover(); await zweiBilder(D.P);
  await zeileB.locator('.ebenen-menu-knopf').click();
  await D.P.locator('.ebenen-menu [role="menuitem"]', { hasText: 'Duplizieren' }).click();
  const kopie = await bis(async () => (await zustand(D.P)).boards.find((b) => b.id !== 'bx'), 6000);
  const kr = kopie?.nodes.find((n) => n.type === 'frame');
  const kids = new Set((kopie?.nodes ?? []).map((n) => n.id));
  pruefe('F3 Duplizieren: Teil-Schritte zeigen auf die Karten der Kopie, die Teil-Kennungen bleiben',
    !!kr && kr.data.aufbau.length === LISTE.length && kr.data.aufbau.every((s, i) => kids.has(s.ziel.id) && s.ziel.id !== LISTE[i].ziel.id && s.ziel.teil === LISTE[i].ziel.teil),
    JSON.stringify(kr?.data.aufbau.map((s) => `${s.ziel.id}#${s.ziel.teil}`)));
  await D.ctx.close();
}

// ══ G ═══════════════════════════════════════════════════════════════
console.log('\n════ G: Abgleich und Vorführen – Gerd sieht dieselben Teile ════');
async function kontoPanel(P) {
  await P.locator('[data-taste="einstellungen"]').click();
  await P.waitForSelector('.einst'); await zweiBilder(P);
  await einstBereich(P, 'Daten'); await zweiBilder(P);
  await syncWeg(P, 'Konto'); await zweiBilder(P);
}
async function schliessen(P) { await P.keyboard.press('Escape'); await zweiBilder(P, 4); }
async function anmelden(P, email, pass) {
  await kontoPanel(P);
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) { await P.locator('[data-taste="konto-mail"] details summary').click(); await zweiBilder(P); }
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator('[data-taste="konto-neu"]').click();
  await bis(async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 10000);
  await schliessen(P);
}
async function dialogOeffnen(P, name) {
  const z = P.locator('.tabs.spalte .side-board', { hasText: name }).first();
  await z.hover(); await zweiBilder(P);
  await z.locator('.ebenen-menu-knopf').click(); await zweiBilder(P);
  await P.locator('[data-taste="board-freigeben"]').click();
  await P.waitForSelector('[data-taste="einladung-optionen"], [data-taste="freigabe-ohne-konto"], [data-taste="freigabe-verlassen"]', { timeout: 4000 }).catch(() => {});
  await P.evaluate(() => document.querySelectorAll('.freigabe-dialog details').forEach((d) => { d.open = true; }));
}
{
  const A = await geraet('GA', standMit(LISTE), { mitKonto: true });
  await anmelden(A.P, 'anna@example.de', 'geheim123');
  const uidA = nutzerId('anna@example.de');
  await bis(() => !!zeile(uidA, 'board-bx.json'), 8000);
  await dialogOeffnen(A.P, 'Seminar');
  await A.P.locator('[data-taste="einladung-anlegen"]').click();
  await bis(async () => (await A.P.locator('[data-taste="einladung-adresse"]').count()) === 1, 6000);
  const token = /#e=(.+)$/.exec(await A.P.locator('[data-taste="einladung-adresse"]').inputValue().catch(() => ''))?.[1] ?? '';
  await schliessen(A.P);
  const G = await geraet('G', standGast, { anker: `#e=${token}`, mitKonto: true });
  await bis(async () => !!(await boardVon(G.P, 'bx')), 12000);
  await bis(async () => (await G.P.locator('[data-taste="gast-name"]').count()) === 1, 8000);
  await G.P.locator('[data-taste="gast-name"]').fill('Gerd');
  await G.P.locator('[data-taste="gast-name-ok"]').click(); await zweiBilder(G.P, 4);
  pruefe('G1 Abgleich: Gerd bekommt die Teil-Schritte', await bis(async () => JSON.stringify((await aufbauVon(G.P)).map((s) => s.ziel.teil)) === JSON.stringify(LISTE.map((s) => s.ziel.teil)), 10000));
  await bereit(G.P);
  await bis(async () => (await A.P.locator('[data-taste="live-auf"]').count()) > 0, 10000);
  await bereit(A.P); await einpassen(A.P);
  await kopf(A.P, 'r1').dblclick();
  await ruhtReise(A.P);
  pruefe('G2 Gerd folgt: „Schritt 0/8", die Teile sind auch bei ihm versteckt', await bis(async () => (await schrittText(G.P)) === 'Schritt 0/8' && abweichung(await sicht(G.P), soll(0)) === '', 15000),
    `${await schrittText(G.P)} ${abweichung(await sicht(G.P), soll(0))}`);
  await A.P.keyboard.press('ArrowRight'); await A.P.keyboard.press('ArrowRight');
  pruefe('G3 Anna → → : Gerd sieht Start, Ziel und den Pfeil dazwischen, die Frage noch nicht', await bis(async () => (await schrittText(G.P)) === 'Schritt 2/8' && (await laeuft(G.P)) === 0
    && abweichung(await sicht(G.P), soll(2)) === '', 15000), `${await schrittText(G.P)} ${abweichung(await sicht(G.P), soll(2))}`);
  for (let i = 0; i < 4; i += 1) await A.P.keyboard.press('ArrowRight');
  pruefe('G4 Anna → ×4: bei Gerd stehen auch die Absätze und das Ticket', await bis(async () => (await schrittText(G.P)) === 'Schritt 6/8' && (await laeuft(G.P)) === 0
    && abweichung(await sicht(G.P), soll(6)) === '', 15000), `${await schrittText(G.P)} ${abweichung(await sicht(G.P), soll(6))}`);
  await A.P.keyboard.press('Escape');
  pruefe('G5 Anna beendet → bei Gerd ist wieder alles zu sehen', await bis(async () => !(await inReise(G.P)) && (await laeuft(G.P)) === 0 && abweichung(await sicht(G.P), soll(ERSCHEINT.length)) === '', 12000));
  await A.ctx.close(); await G.ctx.close();
}

// ══ S ═══════════════════════════════════════════════════════════════
console.log('\n════ S: Start-Paket ════');
{
  const anfragen = [];
  // wie m588: nur Notizen und ein Rahmen samt Teil-Aufbau (die Module kommen mit ihren Karten)
  const st = standMit([T('s1', 'n1', 'b2', 'einblenden')]); st.boards[0].nodes = st.boards[0].nodes.filter((n) => n.type === 'frame' || n.type === 'note');
  const B = await geraet('S', st, { anfragen });
  await B.P.waitForLoadState('networkidle');
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
  console.log(`    Start-JS ${summe} B in ${js.length} Dateien`);
  pruefe('S1 Start-JS ≤ 2 060 000 B (wie m588 A1)', summe <= 2_060_000 && summe > 1_000_000, String(summe));
  pruefe('S2 Teile, Diagramm-Teile und Aufbau-Modus sind nicht im Start', !js.some((f) => /^(aufbauTeile|mermaidTeile|aufbauTeilStand|AufbauModus|RahmenReise|aufbau)-/.test(f)), js.join(', '));
  await B.ctx.close();
}

// ══ K ═══════════════════════════════════════════════════════════════
console.log('\n════ K: Kontraste ════');
{
  const fehlt = [];
  for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['agency', 'light'], ['pixel', 'dark']]) {
    const B = await geraet(`K-${design}-${theme}`, standMit(LISTE), { look: { design, theme } });
    await bereit(B.P); await einpassen(B.P);
    await aufbauOeffnen(B.P);
    await waehlen(B.P, 0);
    await B.P.locator('[data-taste="aufbau-teile"]').click();
    await bis(async () => (await B.P.locator('[data-taste="aufbau-teile-liste"]').count()) === 1, 4000);
    await zweiBilder(B.P, 3);
    const text = [...await kontrastScan(B.P, '[data-taste="aufbau-teile-liste"]'), ...await kontrastScan(B.P, '.aufbau-marke.an-teil')];
    if (text.length) fehlt.push(`${design}/${theme}: ${text.map(trefferZeile).join(' | ')}`);
    if (design === 'klassisch' && theme === 'light') await bild(B.P, 'k-hell.png');
    await B.ctx.close();
  }
  pruefe('K1 Teile-Liste und Nummern an den Teilen: Schrift ≥ 4,5:1 in Klassisch, Agency und pix·el, hell und dunkel', fehlt.length === 0, fehlt.join('\n      '));
}

// ══ H ═══════════════════════════════════════════════════════════════
console.log('\n════ H: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 Hilfe nennt M605 (Teile einzeln aufbauen)', /M605/.test(hilfe) && /Teile einzeln aufbauen/.test(hilfe));
  pruefe('H2 englische Hilfe nennt M605', /M605/.test(hilfeEn) && /Build parts one by one/.test(hilfeEn));
  const keys = ['Teile einzeln aufbauen …', 'Teile der Karte', 'Keine Teile', 'Je Spalte', 'Nach Gruppe', 'Absatz', 'Diagramm · Form', 'Diagramm · Pfeil'];
  pruefe('H3 englische Oberfläche: neue Knöpfe und Bezeichnungen übersetzt', keys.every((k) => typeof en[k] === 'string' && en[k].length > 0), keys.filter((k) => !en[k]).join(', '));
  pruefe('H4 Meilenstein-Datei, in M603 verlinkt', existsSync(path.join(__repo, 'docs/meilensteine/M605-aufbau-teile.md'))
    && /M605-aufbau-teile\.md/.test(readFileSync(path.join(__repo, 'docs/meilensteine/M603-aufbau-schritte.md'), 'utf8')));
  pruefe('H5 keine Seitenfehler', seitenfehler.length === 0, seitenfehler.slice(0, 3).join(' | '));
}
await browser.close(); app.close();
console.log(`\nM605: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
