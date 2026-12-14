/**
 * M606 — Referentenansicht und Publikum (letzte Stufe des Seminar-Modus).
 *
 * Board „Seminar": Rahmen „Einstieg" (Diagramm, Notiz, Kanban, Tabelle, Ideen; Aufbau aus Teil-Schritten wie m605, dazu
 * Sprechernotizen) und Rahmen „Vertiefung" (eine Notiz, die erscheint).
 *
 *   A  Referentenfenster (R in der Reise): zweites Fenster; „Rahmen 1/2 · Schritt 0/8"; der nächste Schritt in Worten
 *      („Diagramm · Form Start wächst"); Schema jetzt/danach; Weiter/Zurück/Pos1 aus beiden Fenstern, Tasten im
 *      Referentenfenster; am Rahmenende „Nächster Rahmen"; das Hauptfenster zeigt keine Leiste (Publikum), Esc holt sie.
 *   N  Notizen: im Referentenfenster tippen → am Rahmen gespeichert; Neuladen → wieder da, das Referentenfenster
 *      verbindet sich mit der neuen Reise; im Aufbau-Modus lesen und ändern.
 *   U  Uhr nur im Referentenfenster: die Stoppuhr läuft, Pause/Zurücksetzen; im Hauptfenster in Ruhe 0 Bilder und keine
 *      Änderung am DOM, solange das Referentenfenster tickt.
 *   F  Kein zweites Fenster (Popup gesperrt): die Ansicht klappt als Leiste im Hauptfenster auf und steuert die Reise.
 *   B  Bearbeiten: die Oberfläche kommt, die Reise bleibt (Rahmen, Schritt); eine neue Karte ist sofort zu sehen;
 *      „Weiter präsentieren" und Esc kehren zurück; ein Klick auf eine Karte im Schema öffnet sie im Hauptfenster.
 *   M  Aufbau-Modus: die Nummern an Teilen überdecken keinen Text (Rechtecke), „nach vorigem" trägt keine zweite Nummer.
 *   G  Publikum: Gerd folgt über den Live-Kanal (nachgebautes Supabase) Teilen, Bewegen, Hervorheben und Kamera; bei
 *      ihm keine Leiste, Esc zeigt sie.
 *   S  Start-Paket ≤ 2 060 000 B (m588 A1), Referentenansicht nicht im Start. K Kontraste. H Texte.
 *
 * Bildfolge nach PN_BILDER (falls gesetzt).
 */
// Läuft über den Läufer: `node werkzeug/alle-pruefungen.mjs m606`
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
const PORT = 5000 + 606 + Number(process.env.PN_PORT_VERSATZ || 0);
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

// ---------- M606: Board, Geräte, Hilfen ----------
const BILDER = process.env.PN_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const frame = (id, name, x, y, w, h, data = {}) => ({ id, type: 'frame', position: { x, y }, width: w, height: h, data: { name, ...data } });
const MERMAID = 'flowchart LR\n  A[Start] -->|ja| B(Ziel)\n  B --> C{Frage}';
const KARTEN = [
  { id: 'm1', type: 'mermaid', width: 420, height: 240, position: { x: 40, y: 50 }, data: { code: MERMAID } },
  { id: 'n1', type: 'note', width: 280, position: { x: 520, y: 50 }, data: { color: 'yellow', blocks: [
    { id: 'b1', type: 'heading', content: 'Titel' }, { id: 'b2', type: 'bulletListItem', content: 'Punkt eins' }, { id: 'b3', type: 'bulletListItem', content: 'Punkt zwei' }] } },
  { id: 'kb', type: 'kanban', width: 460, height: 280, position: { x: 40, y: 340 }, data: { title: 'Plan', cols: ['Offen', 'Fertig'],
    items: [{ id: 'i1', text: 'Eins', col: 0 }, { id: 'i2', text: 'Zwei', col: 0 }, { id: 'i3', text: 'Drei', col: 1 }] } },
  { id: 'sh', type: 'sheet', width: 340, height: 200, position: { x: 540, y: 340 }, data: { cells: { A1: 'Kopf', B1: 'Wert', A2: 'Zwei', B2: '2', A3: 'Drei', B3: '3' }, rows: 4, cols: 2 } },
  { id: 'bu', type: 'bubbles', width: 380, height: 380, position: { x: 920, y: 50 }, data: { title: 'Ideen', ideen: {
    u1: { text: 'Eins', von: 'g:x', t: 1 }, u2: { text: 'Zwei', von: 'g:x', t: 2 } }, stimmen: {}, gruppen: {}, abstimmung: { phase: 'aus', punkte: 3, t: 0 } } },
  { id: 'n2', type: 'note', width: 300, position: { x: 60, y: 880 }, data: { color: 'blue', blocks: [{ id: 'c1', type: 'paragraph', content: 'Vertiefung Text' }] } },
];
const T = (id, karte, teil, effekt, start = 'klick', x = {}) => ({ id, ziel: { art: 'karte', id: karte, ...(teil ? { teil } : {}) }, effekt, start, ...x });
const LISTE = [
  T('a1', 'm1', 'A', 'wachsen'), T('a2', 'm1', 'B', 'wachsen'), T('a3', 'm1', 'A->B', 'zeichnen', 'nach'), T('a4', 'm1', 'C', 'wachsen'),
  T('a5', 'n1', 'b2', 'einblenden'), T('a6', 'n1', 'b3', 'von-links'), T('a7', 'kb', 'i2', 'einblenden'), T('a8', 'sh', 'z2', 'einblenden'),
  T('a9', 'bu', 'u2', 'wachsen'),
];
const NOTIZ = 'Begrüßen, dann den Ablauf zeigen';
const standMit = (liste = LISTE, notizen = NOTIZ) => ({ boards: [{ id: 'bx', name: 'Seminar', edges: [], drawings: [], comments: [],
  nodes: [frame('r1', 'Einstieg', 0, 0, 1340, 680, { aufbau: liste, ...(notizen ? { notizen } : {}) }), frame('r2', 'Vertiefung', 0, 800, 900, 400, { aufbau: [T('v1', 'n2', null, 'einblenden')] }), ...KARTEN] }],
spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }], activeId: 'bx', view: 'board' });
const standGast = { boards: [{ id: 'bz', name: 'Nur hier', edges: [], drawings: [], comments: [], nodes: [{ id: 'z1', type: 'note', width: 280, position: { x: 60, y: 60 }, data: { color: 'yellow', blocks: [{ id: 'z1b', type: 'paragraph', content: 'Z Notiz' }] } }] }],
  spaces: [{ id: 's9', name: 'Privat', projects: [{ id: 'p9', name: 'Eigenes', boardIds: ['bz'] }] }], activeId: 'bz', view: 'board' };
const seitenfehler = [];
const fehlerHoeren = (P, name) => P.on('pageerror', (e) => { seitenfehler.push(`${name}: ${e.message}`); console.log(`    PAGEERROR[${name}]:`, e.message); });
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
  fehlerHoeren(P, name);
  P.on('dialog', (d) => d.accept());
  await P.goto(`http://localhost:${PORT}/${anker}`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node', { timeout: 20000 }).catch(() => {});
  await zweiBilder(P, 4);
  return { ctx, P, name };
}
const bis = (fn, ms = 12000) => warten(fn, { ms });
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const boardVon = (P, id) => zustand(P).then((s) => s.boards.find((b) => b.id === id));
const knoten = async (P, id, board = 'bx') => (await boardVon(P, board))?.nodes.find((n) => n.id === id);
const aufbauVon = async (P, rahmen = 'r1', board = 'bx') => (await knoten(P, rahmen, board))?.data.aufbau ?? [];
const inReise = (P) => P.evaluate(() => document.documentElement.hasAttribute('data-rahmen-reise'));
const schrittText = (P) => P.locator('[data-taste="reise-schritt"]').textContent({ timeout: 300 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const zahl = (P) => P.locator('[data-taste="reise-zahl"]').textContent({ timeout: 300 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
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
const bilderIn = (P, ms) => P.evaluate((ms) => new Promise((ok) => {
  const orig = window.requestAnimationFrame; let n = 0;
  window.requestAnimationFrame = (cb) => { n += 1; return orig.call(window, cb); };
  setTimeout(() => { window.requestAnimationFrame = orig; ok(n); }, ms);
}), ms);
/** Änderungen am DOM des ganzen Dokuments in `ms` (Knoten, Attribute, Text) */
const domAenderungenIn = (P, ms) => P.evaluate((ms) => new Promise((ok) => {
  let n = 0; const mo = new MutationObserver((l) => { n += l.length; });
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  setTimeout(() => { mo.disconnect(); ok(n); }, ms);
}), ms);
const deck = (P, ids) => P.evaluate((ids) => Object.fromEntries(ids.map((id) => {
  const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  return [id, el ? Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 : null];
})), ids);
const lage = (P, id) => P.evaluate((id) => {
  const v = document.querySelector('.react-flow__viewport'); const m = new DOMMatrixReadOnly(getComputedStyle(v).transform);
  const r = document.querySelector('.react-flow').getBoundingClientRect(); const b = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect();
  return { x: Math.round((b.left - r.left - m.e) / m.a), y: Math.round((b.top - r.top - m.f) / m.a) };
}, id);
const zoomVon = (P) => P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);
const leisteDeck = (P) => P.evaluate(() => { const l = document.querySelector('.rahmen-reise-leiste'); return l ? Math.round(Number(getComputedStyle(l).opacity) * 100) / 100 : -1; });
const teilDeck = (P, sel) => P.evaluate((sel) => { const el = document.querySelector(sel); return el ? Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 : -1; }, sel);
/** Reise auf r1 starten und warten, bis die Kamera steht */
const reiseStarten = async (P) => { await bereit(P); await einpassen(P); await kopf(P, 'r1').dblclick(); await ruhtReise(P); await ansichtRuhig(P); await ruht(P); };
/** R drücken → das Referentenfenster (eine zweite Seite im selben Kontext) */
const referentAuf = async (B) => {
  const [R] = await Promise.all([B.ctx.waitForEvent('page', { timeout: 10000 }), B.P.keyboard.press('r')]);
  fehlerHoeren(R, `${B.name}-ref`);
  await R.waitForLoadState('domcontentloaded');
  await R.waitForSelector('[data-taste="referent"]', { timeout: 15000 });
  return R;
};
const refStelle = (R) => R.locator('.ref-stelle').first().textContent({ timeout: 500 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
// textContent statt innerText: der Kopf steht in Kapitälchen (text-transform)
const refNaechster = (R) => R.locator('[data-taste="referent-naechster"]').evaluate((e) => [...e.querySelectorAll('h2, li')].map((x) => x.textContent).join(' '), null, { timeout: 500 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const aufbauOeffnen = async (P, rahmen = 'r1') => {
  await kopf(P, rahmen).click({ button: 'right' });
  await P.locator('[data-taste="aufbau-festlegen"]').click();
  await bis(async () => (await P.locator('[data-taste="aufbau-liste"]').count()) === 1);
  await ansichtRuhig(P);
};

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: Referentenfenster ════');
let videoR = null;
{
  const A = await geraet('A', standMit());
  await reiseStarten(A.P);
  pruefe('A0 die Reise läuft bei „Schritt 0/8"', (await inReise(A.P)) && (await schrittText(A.P)) === 'Schritt 0/8', await schrittText(A.P));
  const R = await referentAuf(A);
  pruefe('A1 R öffnet ein zweites Fenster mit der Referentenansicht (selbe App, Parameter referent)', /[?&]referent=/.test(R.url()) && (await R.title()).includes('Referentenansicht'), R.url());
  pruefe('A2 Kopf: „Rahmen 1/2 · Schritt 0/8" und der Rahmen-Name', await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 8000)
    && (await R.locator('.ref-titel').first().textContent()) === 'Einstieg', await refStelle(R));
  pruefe('A3 der nächste Schritt in Worten: „Diagramm · Form Start wächst"', await bis(async () => /Nächster Schritt 1\/8/.test(await refNaechster(R)) && /Diagramm · Form Start wächst/.test(await refNaechster(R)), 4000), await refNaechster(R));
  const kaesten = await R.evaluate(() => ({ jetzt: Number(document.querySelector('[data-taste="referent-schema-jetzt"]')?.dataset.kaesten ?? -1), danach: Number(document.querySelector('[data-taste="referent-schema-danach"]')?.dataset.kaesten ?? -1),
    neu: document.querySelectorAll('[data-taste="referent-schema-danach"] .ref-kasten.neu').length }));
  pruefe('A4 Vorschau jetzt und danach als Schema (Karten des Rahmens, im Danach der neue Teil markiert)', kaesten.jetzt >= 5 && kaesten.danach >= 5 && kaesten.neu >= 1, JSON.stringify(kaesten));
  pruefe('A5 Sprechernotizen des Rahmens stehen im Referentenfenster', (await R.locator('[data-taste="referent-notizen"]').inputValue()) === NOTIZ);
  pruefe('A6 im Hauptfenster (Publikum) ist die Reise-Leiste unsichtbar', await bis(async () => (await leisteDeck(A.P)) === 0, 4000), String(await leisteDeck(A.P)));
  // Weiter aus dem Referentenfenster → beide Fenster gleich
  await R.locator('[data-taste="referent-weiter"]').click();
  pruefe('A7 „Weiter" im Referentenfenster: Hauptfenster und Referentenfenster stehen bei Schritt 1/8', await bis(async () => (await schrittText(A.P)) === 'Schritt 1/8' && (await refStelle(R)) === 'Rahmen 1/2 · Schritt 1/8', 6000),
    `${await schrittText(A.P)} | ${await refStelle(R)}`);
  pruefe('A8 … und nennt den nächsten: „Diagramm · Form Ziel wächst", danach zugleich der Pfeil', await bis(async () => /Form Ziel wächst/.test(await refNaechster(R)) && /Pfeil/.test(await refNaechster(R)), 4000), await refNaechster(R));
  await A.P.keyboard.press('ArrowRight');
  pruefe('A9 Pfeil im Hauptfenster: das Referentenfenster folgt (Schritt 2/8)', await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 2/8', 6000), await refStelle(R));
  await R.bringToFront(); await R.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await R.keyboard.press('ArrowLeft');
  pruefe('A10 Taste ← im Referentenfenster (Klicker): zurück auf Schritt 1/8 in beiden', await bis(async () => (await schrittText(A.P)) === 'Schritt 1/8' && (await refStelle(R)) === 'Rahmen 1/2 · Schritt 1/8', 6000),
    `${await schrittText(A.P)} | ${await refStelle(R)}`);
  await R.keyboard.press('End');
  pruefe('A11 Ende: letzter Rahmen „Rahmen 2/2"', await bis(async () => (await refStelle(R)).startsWith('Rahmen 2/2 · Schritt') && (await zahl(A.P)) === '2 / 2', 8000), await refStelle(R));
  await R.keyboard.press('Home');
  await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 8000);
  for (let i = 0; i < 8; i += 1) await R.keyboard.press('ArrowRight');
  pruefe('A12 am Rahmenende: „Nächster Rahmen · Rahmen Vertiefung baut sich auf"', await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 8/8' && /Nächster Rahmen.*Vertiefung baut sich auf/.test(await refNaechster(R)), 10000),
    `${await refStelle(R)} | ${await refNaechster(R)}`);
  await R.keyboard.press('ArrowRight');
  pruefe('A13 Weiter am Rahmenende fährt zum nächsten Rahmen, beide Fenster', await bis(async () => (await zahl(A.P)) === '2 / 2' && (await refStelle(R)) === 'Rahmen 2/2 · Schritt 0/1', 8000));
  // Esc im Hauptfenster: erst die Leiste, dann Ende
  await A.P.bringToFront();
  await A.P.keyboard.press('Escape');
  pruefe('A14 Esc im Hauptfenster holt zuerst die Leiste (Reise läuft weiter)', await bis(async () => (await leisteDeck(A.P)) === 1, 3000) && await inReise(A.P), String(await leisteDeck(A.P)));
  await bild(A.P, 'a-haupt.png'); await bild(R, 'a-referent.png');
  await R.locator('[data-taste="referent-ende"]').click();
  pruefe('A15 „Ende" im Referentenfenster beendet die Reise; das Fenster sagt es', await bis(async () => !(await inReise(A.P)) && (await R.locator('[data-taste="referent-leer"]').count()) === 1, 6000));
  // erneut starten: das offene Fenster verbindet sich wieder (kein drittes Fenster)
  await kopf(A.P, 'r1').dblclick(); await ruhtReise(A.P);
  const seiten0 = A.ctx.pages().length;
  await A.P.keyboard.press('r'); await zweiBilder(A.P, 4);
  pruefe('A16 R in einer neuen Reise holt dasselbe Fenster zurück (kein drittes)', await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 6000) && A.ctx.pages().length === seiten0, `${A.ctx.pages().length}/${seiten0} ${await refStelle(R)}`);
  await A.ctx.close();
}

// ══ N ═══════════════════════════════════════════════════════════════
console.log('\n════ N: Sprechernotizen ════');
{
  const A = await geraet('N', standMit(LISTE, ''));
  await reiseStarten(A.P);
  const R = await referentAuf(A);
  await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 6000);
  const feld = R.locator('[data-taste="referent-notizen"]');
  await feld.click(); await feld.pressSequentially('Frage ans Publikum stellen', { delay: 8 });
  pruefe('N1 im Referentenfenster getippt → am Rahmen gespeichert (Hauptfenster)', await bis(async () => (await knoten(A.P, 'r1'))?.data.notizen === 'Frage ans Publikum stellen', 6000),
    String((await knoten(A.P, 'r1'))?.data.notizen));
  pruefe('N2 das Referentenfenster baut kein zweites Board auf (keine Fläche, kein eigener Speicher-Schreiber)', (await R.locator('.react-flow').count()) === 0);
  await R.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await A.P.bringToFront();
  await A.P.reload({ waitUntil: 'networkidle' });
  await bereit(A.P);
  pruefe('N3 nach dem Neuladen sind die Notizen noch da', (await knoten(A.P, 'r1'))?.data.notizen === 'Frage ans Publikum stellen');
  await reiseStarten(A.P);
  pruefe('N4 neue Reise: das Referentenfenster verbindet sich wieder und zeigt die Notizen', await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8'
    && (await R.locator('[data-taste="referent-notizen"]').inputValue()) === 'Frage ans Publikum stellen', 10000), await refStelle(R));
  await A.P.keyboard.press('Escape'); await A.P.keyboard.press('Escape');
  await bis(async () => !(await inReise(A.P)), 4000);
  await bereit(A.P); await einpassen(A.P); await aufbauOeffnen(A.P);
  const auf = A.P.locator('[data-taste="aufbau-notizen-auf"]');
  if (!(await auf.evaluate((d) => d.open))) await auf.locator('summary').click();
  const ta = A.P.locator('[data-taste="aufbau-notizen"]');
  pruefe('N5 im Aufbau-Modus stehen die Notizen unter „Sprechernotizen"', (await ta.inputValue()) === 'Frage ans Publikum stellen');
  await ta.fill('Neu: zuerst die Tabelle'); await zweiBilder(A.P, 3);
  pruefe('N6 … und lassen sich dort ändern', await bis(async () => (await knoten(A.P, 'r1'))?.data.notizen === 'Neu: zuerst die Tabelle', 4000));
  await ta.fill(''); await zweiBilder(A.P, 3);
  pruefe('N7 leer gemacht → das Feld verschwindet aus dem Rahmen', await bis(async () => !('notizen' in ((await knoten(A.P, 'r1'))?.data ?? {})), 4000));
  await A.ctx.close();
}

// ══ U ═══════════════════════════════════════════════════════════════
console.log('\n════ U: Uhr und Leerlauf ════');
{
  const A = await geraet('U', standMit());
  await reiseStarten(A.P);
  const R = await referentAuf(A);
  await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 6000);
  const ms = () => R.locator('[data-taste="referent-stoppuhr"]').getAttribute('data-ms').then(Number);
  const t0 = await ms(); await R.waitForTimeout(2300); const t1 = await ms();
  pruefe('U1 die Stoppuhr läuft im Referentenfenster (seit dem Start)', t1 - t0 >= 1000, `${t0} → ${t1}`);
  pruefe('U2 Uhrzeit steht daneben', /^\d{1,2}:\d{2}/.test((await R.locator('[data-taste="referent-uhrzeit"]').textContent()) ?? ''));
  await R.locator('[data-taste="referent-pause"]').click();
  const p0 = await ms(); await R.waitForTimeout(1500); const p1 = await ms();
  pruefe('U3 Pause hält die Stoppuhr an', p1 === p0 && (await R.locator('[data-taste="referent-pause"]').getAttribute('aria-pressed')) === 'true', `${p0} → ${p1}`);
  await R.locator('[data-taste="referent-zuruecksetzen"]').click();
  pruefe('U4 Zurücksetzen: 0:00', await bis(async () => (await ms()) < 1000, 2000), String(await ms()));
  await R.locator('[data-taste="referent-pause"]').click();
  // Hauptfenster in Ruhe: keine Bilder, keine Änderungen, obwohl das Referentenfenster tickt
  await ruht(A.P); await A.P.waitForTimeout(400);
  const [bilder, aend] = await Promise.all([bilderIn(A.P, 2200), domAenderungenIn(A.P, 2200)]);
  pruefe('U5 im Hauptfenster läuft in Ruhe nichts (0 Bilder, keine DOM-Änderung) – die Uhr tickt nur im Referentenfenster', bilder <= 1 && aend === 0, `Bilder ${bilder}, Änderungen ${aend}`);
  const [rb] = await Promise.all([bilderIn(R, 2200)]);
  pruefe('U6 auch das Referentenfenster zeichnet in Ruhe nicht dauernd (die Uhr tickt je Sekunde, kein Bildtakt)', rb <= 4, `Bilder ${rb}`);
  await A.ctx.close();
}

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Kein zweites Fenster – Leiste im Hauptfenster ════');
{
  const A = await geraet('F', standMit());
  await A.P.evaluate(() => { window.open = () => null; });
  await reiseStarten(A.P);
  await A.P.keyboard.press('r');
  pruefe('F1 Popup gesperrt: die Referentenansicht steht als Leiste im Hauptfenster', await bis(async () => (await A.P.locator('[data-taste="referent-leiste"]').count()) === 1, 6000) && A.ctx.pages().length === 1);
  const L = A.P.locator('[data-taste="referent-leiste"]');
  pruefe('F2 … mit Stelle, nächstem Schritt und Notizen', await bis(async () => /Rahmen 1\/2 · Schritt 0\/8/.test(await L.innerText()) && /Form Start wächst/.test(await L.innerText()), 4000)
    && (await L.locator('[data-taste="referent-notizen"]').inputValue()) === NOTIZ, (await L.innerText()).slice(0, 200));
  await L.locator('[data-taste="referent-weiter"]').click();
  pruefe('F3 „Weiter" in der Leiste steuert die Reise', await bis(async () => (await schrittText(A.P)) === 'Schritt 1/8' && /Schritt 1\/8/.test(await L.innerText()), 4000), await schrittText(A.P));
  await L.locator('[data-taste="referent-aufklappen"]').click();
  pruefe('F4 die Leiste klappt zu und wieder auf', await bis(async () => (await L.locator('[data-taste="referent-notizen"]').count()) === 0, 2000));
  await L.locator('[data-taste="referent-aufklappen"]').click();
  await A.ctx.close();
}

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Bearbeiten, ohne die Reise zu verlieren ════');
{
  const A = await geraet('B', standMit());
  await reiseStarten(A.P);
  const R = await referentAuf(A);
  await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 6000);
  await R.locator('[data-taste="referent-weiter"]').click(); await R.locator('[data-taste="referent-weiter"]').click();
  await bis(async () => (await schrittText(A.P)) === 'Schritt 2/8', 6000);
  await R.locator('[data-taste="referent-bearbeiten"]').click();
  const html = (P) => P.evaluate(() => ({ nurBoard: document.documentElement.hasAttribute('data-nur-board'), reise: document.documentElement.hasAttribute('data-rahmen-reise'), bearbeiten: document.documentElement.hasAttribute('data-reise-bearbeiten') }));
  pruefe('B1 „Bearbeiten": im Hauptfenster kommt die Oberfläche, die Reise bleibt (Schritt 2/8)', await bis(async () => { const h = await html(A.P); return !h.nurBoard && h.reise && h.bearbeiten; }, 4000)
    && (await schrittText(A.P)) === 'Schritt 2/8', JSON.stringify(await html(A.P)));
  pruefe('B2 das Referentenfenster zeigt „Weiter präsentieren"', (await R.locator('[data-taste="referent-bearbeiten"]').getAttribute('aria-pressed')) === 'true'
    && /Weiter präsentieren/.test(await R.locator('[data-taste="referent-bearbeiten"]').textContent()));
  await A.P.bringToFront();
  const vor = (await boardVon(A.P, 'bx')).nodes.length;
  await A.P.mouse.click(720, 860); await A.P.keyboard.press('Escape').catch(() => {});
  await A.P.evaluate(() => document.activeElement?.blur?.());
  await A.P.keyboard.press('n');
  const neu = await bis(async () => { const b = await boardVon(A.P, 'bx'); return b.nodes.length === vor + 1 && b.nodes.at(-1).id; }, 4000);
  pruefe('B3 eine neue Karte im Bearbeiten ist sofort zu sehen (nicht im Aufbau versteckt)', !!neu && (await deck(A.P, [neu]))[neu] > 0.5, `${neu} ${JSON.stringify(neu ? await deck(A.P, [neu]) : {})}`);
  await A.P.keyboard.press('Escape'); await zweiBilder(A.P, 2);
  await A.P.evaluate(() => document.activeElement?.blur?.());
  await A.P.keyboard.press('Escape');
  pruefe('B4 Esc kehrt zur Präsentation zurück (Oberfläche weg, Schritt 2/8)', await bis(async () => { const h = await html(A.P); return h.nurBoard && h.reise && !h.bearbeiten; }, 4000) && (await schrittText(A.P)) === 'Schritt 2/8', JSON.stringify(await html(A.P)));
  pruefe('B5 … und das Referentenfenster weiß es', await bis(async () => (await R.locator('[data-taste="referent-bearbeiten"]').getAttribute('aria-pressed')) === 'false', 4000));
  await R.locator('[data-taste="referent-bearbeiten"]').click();
  await bis(async () => (await html(A.P)).bearbeiten, 4000);
  await A.P.locator('[data-taste="reise-weiter-praesentieren"]').click();
  pruefe('B6 „Weiter präsentieren" in der Leiste des Hauptfensters kehrt ebenfalls zurück', await bis(async () => !(await html(A.P)).bearbeiten && (await html(A.P)).nurBoard, 4000));
  await R.locator('[data-taste="referent-schema-jetzt"] .ref-kasten.klickbar[data-id="n1"]').click();
  pruefe('B7 Klick auf eine Karte im Schema öffnet sie im Hauptfenster im Fokus (die Reise bleibt)', await bis(async () => (await A.P.locator('.focus-head').count()) > 0, 4000) && await inReise(A.P));
  await A.ctx.close();
}

// ══ M ═══════════════════════════════════════════════════════════════
console.log('\n════ M: Nummern im Aufbau-Modus überdecken nichts ════');
{
  const A = await geraet('M', standMit());
  await bereit(A.P); await einpassen(A.P); await aufbauOeffnen(A.P);
  await bis(async () => (await A.P.locator('[data-taste="aufbau-teil-marke"]').count()) === LISTE.length, 6000);
  const messen = () => A.P.evaluate(() => {
    const rect = (el) => el.getBoundingClientRect();
    const schnitt = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    // Text, den keine Marke bedecken darf: Notiz-Absätze, Beschriftungen im Diagramm, Tickets, Zellen, Blasen
    const texte = [...document.querySelectorAll('.react-flow__node[data-id="n1"] .bn-inline-content, .react-flow__node[data-id="m1"] .nodeLabel, .react-flow__node[data-id="m1"] .edgeLabel span, .react-flow__node[data-id="m1"] foreignObject span')]
      .filter((e) => e.textContent.trim() && rect(e).width > 1).map((e) => ({ t: e.textContent.trim(), r: rect(e) }));
    const marken = [...document.querySelectorAll('[data-taste="aufbau-teil-marke"], [data-taste="aufbau-marke"]')].map((m) => ({ z: m.dataset.ziel, text: m.textContent.trim(), ring: m.classList.contains('ring'), g: m.dataset.gruppe, r: rect(m) }));
    const decken = [];
    for (const m of marken) for (const t of texte) { const f = schnitt(m.r, t.r); if (f > 4) decken.push(`${m.z}↔${t.t}:${Math.round(f)}`); }
    const nummern = marken.filter((m) => m.text).map((m) => m.text);
    // Marken an Teilen untereinander (Absätze im weiten Zoom liegen dicht)
    const teil = [...document.querySelectorAll('[data-taste="aufbau-teil-marke"]')].map((m) => ({ z: m.dataset.ziel, r: rect(m) }));
    const stapel = [];
    teil.forEach((a, i) => teil.slice(i + 1).forEach((b) => { const f = schnitt(a.r, b.r); if (f > 4) stapel.push(`${a.z}↔${b.z}:${Math.round(f)}`); }));
    return { decken, stapel, doppelt: nummern.filter((n, i) => nummern.indexOf(n) !== i), texte: texte.length, marken: marken.map((m) => `${m.z}:${m.text || (m.ring ? '○' : '')}:${m.g}`) };
  });
  const ergebnisse = [];
  const z0 = await zoomVon(A.P);
  for (const faktor of [1, 2.2, 0.55]) {
    if (faktor !== 1) {
      await A.P.mouse.move(600, 360); await A.P.keyboard.down('Control');
      for (let i = 0; i < 6; i += 1) { await A.P.mouse.wheel(0, faktor > 1 ? -220 : 220); await zweiBilder(A.P); if (faktor > 1 ? (await zoomVon(A.P)) >= z0 * faktor : (await zoomVon(A.P)) <= z0 * faktor) break; }
      await A.P.keyboard.up('Control'); await ansichtRuhig(A.P); await zweiBilder(A.P, 6);
    }
    ergebnisse.push({ zoom: Math.round((await zoomVon(A.P)) * 100) / 100, ...(await messen()) });
    if (faktor === 1) await bild(A.P, 'm-marken.png');
  }
  const r0 = ergebnisse[0];
  pruefe('M1 die Nummern an den Teilen überdecken keinen Text der Karten (Notiz-Absätze, Diagramm-Beschriftungen) – in drei Zoomstufen',
    r0.texte >= 4 && ergebnisse.every((e) => e.decken.length === 0), JSON.stringify(ergebnisse.map((e) => ({ z: e.zoom, d: e.decken }))));
  pruefe('M1b die Marken an Teilen liegen nicht übereinander (kurze Absätze im weiten Zoom: die spätere rückt nach links)',
    ergebnisse.every((e) => e.stapel.length === 0), JSON.stringify(ergebnisse.map((e) => ({ z: e.zoom, s: e.stapel }))));
  pruefe('M2 keine Nummer doppelt: der Pfeil A→B (nach vorigem) trägt einen Ring statt der Nummer seiner Form', r0.doppelt.length === 0 && r0.marken.some((m) => /^k:m1#A->B:○:2$/.test(m)), JSON.stringify(r0.marken));
  const zeigt = await A.P.locator('[data-taste="aufbau-teil-marke"][data-ziel="k:m1#B"]').boundingBox();
  if (zeigt) await A.P.mouse.move(zeigt.x + zeigt.width / 2, zeigt.y + zeigt.height / 2);
  pruefe('M3 Zeiger auf Nummer 2: Form und Pfeil ihrer Gruppe heben sich gemeinsam hervor', await bis(async () => (await A.P.locator('.aufbau-marke.gruppe-an').count()) === 2, 2000), String(await A.P.locator('.aufbau-marke.gruppe-an').count()));
  await A.ctx.close();
}

// ══ W ═══════════════════════════════════════════════════════════════
console.log('\n════ W: Wochenplan – Termine als Teile ════');
{
  const woche = { id: 'wk', type: 'week', width: 640, height: 420, position: { x: 40, y: 50 }, data: { title: 'Seminarwoche', days: 5, from: 480, to: 1080, entries: [
    { id: 'w2', day: 1, start: 600, dur: 90, text: 'Gruppenarbeit', color: 1 }, { id: 'w1', day: 0, start: 540, dur: 60, text: 'Begrüßung', color: 0 }] } };
  const st = { boards: [{ id: 'bw', name: 'Woche', edges: [], drawings: [], comments: [], nodes: [frame('rw', 'Plan', 0, 0, 720, 520, { aufbau: [T('t1', 'wk', 'w1', 'einblenden'), T('t2', 'wk', 'w2', 'von-links')] }), woche] }],
    spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bw'] }] }], activeId: 'bw', view: 'board' };
  const A = await geraet('W', st);
  await bis(async () => (await A.P.locator('.react-flow__node[data-id="wk"] .week-entry[data-teil="w2"]').count()) === 1, 10000);
  await einpassen(A.P);
  await kopf(A.P, 'rw').dblclick(); await ruhtReise(A.P); await ruht(A.P);
  const d = () => Promise.all(['w1', 'w2'].map((w) => teilDeck(A.P, `.react-flow__node[data-id="wk"] [data-teil="${w}"]`)));
  pruefe('W1 Wochenplan: die Termine tragen data-teil und sind zu Beginn versteckt („Schritt 0/2")', (await schrittText(A.P)) === 'Schritt 0/2' && (await d()).every((x) => x >= 0 && x < 0.1), JSON.stringify(await d()));
  await A.P.keyboard.press('ArrowRight');
  pruefe('W2 → zuerst der Termin am Montag (Reihenfolge der Liste), der Dienstag wartet', await bis(async () => { const [a, b] = await d(); return a > 0.9 && b < 0.1 && (await laeuft(A.P)) === 0; }, 6000), JSON.stringify(await d()));
  await A.P.keyboard.press('ArrowRight');
  pruefe('W3 → dann der Dienstag', await bis(async () => { const [a, b] = await d(); return a > 0.9 && b > 0.9 && (await laeuft(A.P)) === 0; }, 6000), JSON.stringify(await d()));
  await A.P.keyboard.press('Escape'); await A.P.keyboard.press('Escape');
  await bis(async () => !(await inReise(A.P)), 4000);
  await aufbauOeffnen(A.P, 'rw');
  const name = await A.P.locator('[data-taste="aufbau-schritt"]').first().innerText().catch(() => '');
  pruefe('W4 im Aufbau-Modus heißt der Schritt „Woche · Termin Begrüßung"', /Woche · Termin/.test(name) && /Begrüßung/.test(name), name.replace(/\s+/g, ' '));
  await A.ctx.close();
}

// ══ G ═══════════════════════════════════════════════════════════════
console.log('\n════ G: Publikum – Gerd folgt Teilen, Bewegen, Hervorheben und Kamera ════');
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
  // Teil (Form A), Bewegen (n1), Hervorheben (Kanban, Tabelle abgedunkelt), Kamera auf das Diagramm
  const LISTE_G = [
    T('g1', 'm1', 'A', 'wachsen'),
    { id: 'g2', ziel: { art: 'karte', id: 'n1' }, effekt: 'bewegen', start: 'klick', nach: { x: 520, y: 120 } },
    { id: 'g3', ziel: { art: 'karte', id: 'kb' }, effekt: 'hervorheben', start: 'klick', abdunkeln: true },
    { id: 'g4', ziel: { art: 'karte', id: 'r1' }, effekt: 'kamera', start: 'klick', ansicht: { x: 40, y: 50, w: 420, h: 240 } },
  ];
  const A = await geraet('GA', standMit(LISTE_G), { mitKonto: true });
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
  await bis(async () => (await aufbauVon(G.P)).length === LISTE_G.length, 10000);
  await bereit(G.P);
  await bis(async () => (await A.P.locator('[data-taste="live-auf"]').count()) > 0, 10000);
  await reiseStarten(A.P);
  const R = await referentAuf(A);
  await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/5', 6000);
  pruefe('G1 Gerd folgt: Schritt 0/5, Form A noch versteckt', await bis(async () => (await schrittText(G.P)) === 'Schritt 0/5'
    && (await teilDeck(G.P, '.react-flow__node[data-id="m1"] [data-teil="A"]')) < 0.1, 15000), await schrittText(G.P));
  pruefe('G2 bei Gerd (Publikum) ist die Leiste unsichtbar', await bis(async () => (await leisteDeck(G.P)) === 0, 4000), String(await leisteDeck(G.P)));
  await R.locator('[data-taste="referent-weiter"]').click();
  pruefe('G3 Weiter im Referentenfenster → bei Gerd wächst Form A (Teil)', await bis(async () => (await schrittText(G.P)) === 'Schritt 1/5' && (await laeuft(G.P)) === 0
    && (await teilDeck(G.P, '.react-flow__node[data-id="m1"] [data-teil="A"]')) > 0.9, 15000), await schrittText(G.P));
  await R.locator('[data-taste="referent-weiter"]').click();
  pruefe('G4 … die Notiz bewegt sich auch bei Gerd an ihr Ziel', await bis(async () => (await schrittText(G.P)) === 'Schritt 2/5' && (await laeuft(G.P)) === 0
    && Math.abs((await lage(G.P, 'n1')).y - 120) <= 3, 15000), JSON.stringify(await lage(G.P, 'n1')));
  await R.locator('[data-taste="referent-weiter"]').click();
  pruefe('G5 … Kanban tritt hervor, die Tabelle wird abgedunkelt', await bis(async () => (await schrittText(G.P)) === 'Schritt 3/5' && (await laeuft(G.P)) === 0
    && (await deck(G.P, ['sh'])).sh < 0.5 && (await deck(G.P, ['kb'])).kb > 0.9, 15000), JSON.stringify(await deck(G.P, ['sh', 'kb'])));
  const z0 = await zoomVon(G.P);
  await R.locator('[data-taste="referent-weiter"]').click();
  pruefe('G6 … und die Kamera fährt bei Gerd auf das Diagramm (näher)', await bis(async () => (await schrittText(G.P)) === 'Schritt 4/5' && (await zoomVon(G.P)) > z0 * 1.5, 15000), `${z0} → ${await zoomVon(G.P)}`);
  pruefe('G6b das Referentenfenster kündigt die Rückfahrt an: „Kamera fährt zurück auf den ganzen Rahmen"', await bis(async () => /Kamera\s+fährt zurück auf den ganzen Rahmen/.test(await refNaechster(R)), 4000), await refNaechster(R));
  await bild(G.P, 'g-gerd.png');
  await G.P.keyboard.press('Escape');
  pruefe('G7 Esc bei Gerd zeigt ihm die Leiste (er folgt weiter)', await bis(async () => (await leisteDeck(G.P)) === 1, 3000) && await inReise(G.P));
  await R.locator('[data-taste="referent-ende"]').click();
  pruefe('G8 „Ende" im Referentenfenster beendet auch bei Gerd', await bis(async () => !(await inReise(G.P)), 12000));
  await A.ctx.close(); await G.ctx.close();
}

// ══ S ═══════════════════════════════════════════════════════════════
console.log('\n════ S: Start-Paket ════');
{
  const anfragen = [];
  const st = standMit([T('s1', 'n1', 'b2', 'einblenden')]); st.boards[0].nodes = st.boards[0].nodes.filter((n) => n.type === 'frame' || n.type === 'note');
  const B = await geraet('S', st, { anfragen });
  await B.P.waitForLoadState('networkidle');
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
  console.log(`    Start-JS ${summe} B in ${js.length} Dateien`);
  pruefe('S1 Start-JS ≤ 2 060 000 B (wie m588 A1)', summe <= 2_060_000 && summe > 1_000_000, String(summe));
  pruefe('S2 Referentenansicht, Kanal und Stand sind nicht im Start', !js.some((f) => /^(ReferentAnsicht|ReferentFenster|referent|referentKanal|referentStand|RahmenReise)-/.test(f)), js.join(', '));
  await B.ctx.close();
}

// ══ K ═══════════════════════════════════════════════════════════════
console.log('\n════ K: Kontraste ════');
{
  const fehlt = [];
  for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['agency', 'light'], ['pixel', 'dark']]) {
    const B = await geraet(`K-${design}-${theme}`, standMit(), { look: { design, theme } });
    await reiseStarten(B.P);
    const R = await referentAuf(B);
    await bis(async () => (await refStelle(R)) === 'Rahmen 1/2 · Schritt 0/8', 6000); await zweiBilder(R, 3);
    const text = await kontrastScan(R, '[data-taste="referent"]');
    if (text.length) fehlt.push(`${design}/${theme} Fenster: ${text.map(trefferZeile).join(' | ')}`);
    if (design === 'klassisch' && theme === 'light') await bild(R, 'k-referent-hell.png');
    if (design === 'klassisch' && theme === 'dark') await bild(R, 'k-referent-dunkel.png');
    await B.P.keyboard.press('Escape'); await B.P.keyboard.press('Escape');
    await bis(async () => !(await inReise(B.P)), 4000);
    await bereit(B.P); await einpassen(B.P); await aufbauOeffnen(B.P); await zweiBilder(B.P, 3);
    const marken = [...await kontrastScan(B.P, '.aufbau-marke.an-teil'), ...await kontrastScan(B.P, '[data-taste="aufbau-notizen-auf"]')];
    if (marken.length) fehlt.push(`${design}/${theme} Marken: ${marken.map(trefferZeile).join(' | ')}`);
    await B.ctx.close();
  }
  pruefe('K1 Referentenfenster und Marken: Schrift ≥ 4,5:1 in Klassisch, Agency und pix·el, hell und dunkel', fehlt.length === 0, fehlt.join('\n      '));
}

// ══ H ═══════════════════════════════════════════════════════════════
console.log('\n════ H: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 Hilfe nennt M606 (Referentenansicht)', /M606/.test(hilfe) && /Referentenansicht/.test(hilfe));
  pruefe('H2 englische Hilfe nennt M606', /M606/.test(hilfeEn) && /Presenter view/.test(hilfeEn));
  const keys = ['Referentenansicht', 'Bearbeiten', 'Weiter präsentieren', 'Sprechernotizen', 'Stoppuhr anhalten', 'Nächster Rahmen', 'Ende der Reise', 'wächst', 'zeichnet sich'];
  pruefe('H3 englische Oberfläche: neue Knöpfe und Bezeichnungen übersetzt', keys.every((k) => typeof en[k] === 'string' && en[k].length > 0), keys.filter((k) => !en[k]).join(', '));
  pruefe('H4 Meilenstein-Datei, in M603 verlinkt', existsSync(path.join(__repo, 'docs/meilensteine/M606-referentenansicht.md'))
    && /M606-referentenansicht\.md/.test(readFileSync(path.join(__repo, 'docs/meilensteine/M603-aufbau-schritte.md'), 'utf8')));
  pruefe('H5 keine Seitenfehler', seitenfehler.length === 0, seitenfehler.slice(0, 3).join(' | '));
}
await browser.close(); app.close();
console.log(`\nM606: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
