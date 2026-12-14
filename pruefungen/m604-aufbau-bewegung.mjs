/**
 * M604 — Bewegen, Hervorheben, Kamera, Dauer und Pause im Aufbau; Aufbau des ganzen Boards („Rahmen 0").
 *
 * Board „Seminar": Rahmen „Einstieg" (k1, k2 mit Pfeil e1, k3, Diagramm m1), Rahmen „Abschluss" (n2), Karte x1 außerhalb.
 * Aufbau von „Einstieg": k1 + k2 + Pfeil · k2 gleitet nach unten (1,2 s) · k1 pulsiert, der Rest dunkelt ab · Kamera
 * auf das Diagramm · (virtueller Schritt: Kamera zurück) → Abschluss.
 *
 *   A  Aufbau-Modus: Geist + gestrichelter Weg, Kamera-Kasten, Hervorheben-Marke; „Bewegen" an einer gewählten Karte,
 *      Geist ziehen, „Ausschnitt" aufziehen, „Kamera hier", Dauer und Pause, Abdunkeln, Strg+Z; Board-Aufbau über das
 *      Rechtsklick-Menü der Fläche; Neuladen behält alles.
 *   B  Reise: Lage vor/während/nach dem Gleiten und rückwärts, gespeicherte Lage unverändert, Pfeil folgt, nichts wird
 *      ein- oder ausgehängt (M491); Abdunkeln (Deckkraft), Kamera-Ausschnitt und Rückkehr am Rahmenende; Leerlauf.
 *   C  Dauer und Pause: Einblenden in 300 ms, der nächste Schritt „nach vorigem" erst nach 600 ms Pause.
 *   D  Board ohne Rahmen: Reise über den Board-Aufbau (Kürzel), ohne Aufbau ein Hinweis.
 *   E  Reduzierte Bewegung: die Karte springt, die Kamera springt.
 *   F  Von außen und Duplizieren: kaputte Felder fallen weg, Kennungen werden umgeschrieben (auch im Board-Aufbau).
 *   G  Vorführen: Gerd sieht Gleiten, Abdunkeln und Kamera mit (nachgebautes Supabase aus m603).
 *   S  Start-Paket ≤ 2 060 000 B (wie m588 A1), der Aufbau-Modus ist nicht im Start.
 *   K  Kontraste der neuen Bedienelemente; H Texte.
 *
 * Bildfolge nach PN_BILDER (falls gesetzt).
 */
// Läuft über den Läufer: `node werkzeug/alle-pruefungen.mjs m604`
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
const PORT = 5000 + 604 + Number(process.env.PN_PORT_VERSATZ || 0);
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

// ---------- M604: Board, Geräte, Hilfen ----------
const BILDER = process.env.PN_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const note = (id, text, x, y, w = 280) => ({ id, type: 'note', width: w, position: { x, y }, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });
const frame = (id, name, x, y, w, h, aufbau) => ({ id, type: 'frame', position: { x, y }, width: w, height: h, data: aufbau ? { name, aufbau } : { name } });
const KARTEN = [
  note('k1', 'Erste Idee', 60, 100), note('k2', 'Zweite Idee', 500, 100), note('k3', 'Dritte Idee', 60, 400),
  { id: 'm1', type: 'mermaid', width: 340, height: 220, position: { x: 820, y: 300 }, data: { code: 'flowchart LR\n  A[Start] --> B[Ziel]' } },
  note('n2', 'Danke', 60, 1000),
  note('x1', 'Außerhalb', 1400, 100),
];
const KANTEN = [{ id: 'e1', source: 'k1', target: 'k2', type: 'labeled', data: { label: '', kind: 'arrow' } }];
const S = (id, art, zid, effekt, start = 'klick', x = {}) => ({ id, ziel: { art, id: zid }, effekt, start, ...x });
const ANSICHT = { x: 800, y: 280, w: 380, h: 260 };
const LISTE = [
  S('a1', 'karte', 'k1', 'einblenden'), S('a2', 'karte', 'k2', 'einblenden', 'mit'), S('a3', 'kante', 'e1', 'zeichnen', 'nach'),
  S('a4', 'karte', 'k2', 'bewegen', 'klick', { nach: { x: 500, y: 400 }, dauer: 1200 }),
  S('a5', 'karte', 'k1', 'hervorheben', 'klick', { abdunkeln: true }),
  S('a6', 'karte', 'r1', 'kamera', 'klick', { ansicht: ANSICHT }),
];
const standMit = (aufbau, extra = {}, boardAufbau) => ({ boards: [{ id: 'bx', name: 'Seminar', edges: KANTEN, drawings: [], comments: [],
  nodes: [frame('r1', 'Einstieg', 0, 0, 1200, 720, aufbau), frame('r2', 'Abschluss', 0, 900, 600, 400), ...KARTEN], ...(boardAufbau ? { aufbau: boardAufbau } : {}), ...extra }],
spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }], activeId: 'bx', view: 'board' });
const standGast = { boards: [{ id: 'bz', name: 'Nur hier', edges: [], drawings: [], comments: [], nodes: [note('z1', 'Z Notiz', 60, 60)] }],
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
const inReise = (P) => P.evaluate(() => document.documentElement.hasAttribute('data-rahmen-reise'));
const zahl = (P) => P.locator('[data-taste="reise-zahl"]').textContent({ timeout: 500 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const schrittText = (P) => P.locator('[data-taste="reise-schritt"]').textContent({ timeout: 300 }).then((t) => t.replace(/\s+/g, ' ').trim()).catch(() => '');
const deck = (P, ids) => P.evaluate((ids) => Object.fromEntries(ids.map((id) => {
  const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
  return [id, el ? Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 : null];
})), ids);
/** Lage einer Karte auf dem Board (aus dem Bildschirm zurückgerechnet) */
const lage = (P, id) => P.evaluate((id) => {
  const v = document.querySelector('.react-flow__viewport'); const m = new DOMMatrixReadOnly(getComputedStyle(v).transform);
  const r = document.querySelector('.react-flow').getBoundingClientRect(); const b = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect();
  return { x: Math.round((b.left - r.left - m.e) / m.a), y: Math.round((b.top - r.top - m.f) / m.a) };
}, id);
/** Mitte des sichtbaren Ausschnitts auf dem Board und Zoom */
const kamera = (P) => P.evaluate(() => {
  const v = document.querySelector('.react-flow__viewport'); const m = new DOMMatrixReadOnly(getComputedStyle(v).transform);
  const r = document.querySelector('.react-flow').getBoundingClientRect();
  return { z: m.a, x: Math.round((r.width / 2 - m.e) / m.a), y: Math.round((r.height / 2 - m.f) / m.a) };
});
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
const ruhtReise = (P) => bis(async () => !(await P.evaluate(() => !!document.querySelector('[data-reise-flug]'))), 12000);
const laeuft = (P) => P.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running'
  && a.effect?.target?.closest?.('.react-flow__renderer, #pn-aufbau-masken')).length);
/**
 * Misst ab dem nächsten Bild `ms` lang je Bild: Board-Lage und Deckkraft der Karten, das Ende des Pfeils e1, den Zoom,
 * die Eigenschaften der laufenden Bewegungen — und ob in den Karten- und Pfeil-Ebenen etwas ein- oder ausgehängt wird.
 */
const messenStart = (P, ms) => P.evaluate((ms) => {
  const m = { fertig: false, proben: [], props: new Set(), laengste: 0, haengen: 0 };
  window.__m = m;
  const mo = new MutationObserver((l) => { for (const r of l) m.haengen += [...r.addedNodes, ...r.removedNodes].filter((n) => n.nodeType === 1).length; });
  for (const sel of ['.react-flow__nodes', '.react-flow__edges']) { const el = document.querySelector(sel); if (el) mo.observe(el, { childList: true }); }
  const t0 = performance.now();
  const f = () => {
    const t = performance.now() - t0;
    const v = document.querySelector('.react-flow__viewport'); const vm = new DOMMatrixReadOnly(getComputedStyle(v).transform);
    const rf = document.querySelector('.react-flow').getBoundingClientRect();
    const pr = { t, z: vm.a, mx: (rf.width / 2 - vm.e) / vm.a, my: (rf.height / 2 - vm.f) / vm.a };
    for (const id of ['k1', 'k2', 'k3', 'm1', 'x1', 'n2']) {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
      if (!el) continue;
      const b = el.getBoundingClientRect();
      pr[id] = { o: Number(getComputedStyle(el).opacity), x: (b.left - rf.left - vm.e) / vm.a, y: (b.top - rf.top - vm.f) / vm.a };
    }
    const pf = document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path');
    if (pf) { const l = pf.getTotalLength(); const q = pf.getPointAtLength(l); pr.e1 = { x: q.x, y: q.y }; }
    for (const a of document.getAnimations()) {
      if (a.constructor !== Animation || !a.effect?.target?.closest?.('.react-flow__renderer, #pn-aufbau-masken')) continue;
      for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) m.props.add(p);
      m.laengste = Math.max(m.laengste, Number(a.effect.getTiming().duration) || 0);
    }
    m.proben.push(pr);
    if (t < ms) requestAnimationFrame(f); else { m.fertig = true; mo.disconnect(); }
  };
  requestAnimationFrame(f);
}, ms);
const messenErgebnis = async (P) => {
  await bis(() => P.evaluate(() => window.__m?.fertig), 15000);
  return P.evaluate(() => ({ proben: window.__m.proben, props: [...window.__m.props], laengste: window.__m.laengste, haengen: window.__m.haengen }));
};
const rund = (a) => a.map(Math.round).join(',');
const aufbauOeffnen = async (P, rahmen = 'r1') => {
  await kopf(P, rahmen).click({ button: 'right' });
  await P.locator('[data-taste="aufbau-festlegen"]').click();
  await bis(async () => (await P.locator('[data-taste="aufbau-liste"]').count()) === 1);
  await ansichtRuhig(P);
};
const schrittZeile = (P, nr) => P.locator('[data-taste="aufbau-schritt"]').nth(nr);

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: Aufbau-Modus ════');
{
  const A = await geraet('A', standMit(LISTE));
  await einpassen(A.P);
  await aufbauOeffnen(A.P);
  pruefe('A1 Geisterkarte am Ziel der Bewegung, gestrichelter Weg mit Spitze, Kamera-Kasten und Hervorheben-Marke',
    await A.P.locator('[data-taste="aufbau-geist"]').count() === 1 && await A.P.locator('.aufbau-wege line[marker-end]').count() === 1
    && await A.P.locator('[data-taste="aufbau-kamera"]').count() === 1 && await A.P.locator('.aufbau-marke[data-effekt="hervorheben"]').count() === 1);
  const weg = await A.P.evaluate(() => { const l = document.querySelector('.aufbau-wege line'); return { strich: getComputedStyle(l).strokeDasharray, x1: +l.getAttribute('x1'), y1: +l.getAttribute('y1'), x2: +l.getAttribute('x2'), y2: +l.getAttribute('y2') }; });
  pruefe('A2 … der Weg ist gestrichelt und führt von der Karte (Mitte y≈) nach unten zum Geist (+300)', weg.strich !== 'none' && Math.abs(weg.y2 - weg.y1 - 300) < 2 && Math.abs(weg.x2 - weg.x1) < 2, JSON.stringify(weg));
  await bild(A.P, 'a1-modus.png');
  // k3 hat noch keinen Schritt → Zeile von k1 wählen, „Bewegen"
  await schrittZeile(A.P, 0).locator('[data-taste="aufbau-wahl"]').click();
  pruefe('A3 Klick auf einen Schritt klappt Dauer und mehr auf', await bis(async () => (await A.P.locator('[data-taste="aufbau-mehr"]').count()) === 1, 4000));
  await A.P.locator('[data-taste="aufbau-bewegen"]').click();
  await bis(async () => (await aufbauVon(A.P)).length === 7, 4000);
  let l = await aufbauVon(A.P);
  const neu = l.at(-1);
  pruefe('A4 „Bewegen" legt einen Schritt für die gewählte Karte an (Ziel zunächst etwas versetzt), ein zweiter Geist erscheint',
    l.length === 7 && neu.effekt === 'bewegen' && neu.ziel.id === 'k1' && !!neu.nach && await bis(async () => (await A.P.locator('[data-taste="aufbau-geist"]').count()) === 2, 4000), JSON.stringify(neu));
  // Geist ziehen: 100/80 Bildschirmpunkte
  const z = (await kamera(A.P)).z;
  const g = await A.P.locator(`[data-taste="aufbau-geist"][data-schritt="${neu.id}"]`).boundingBox();
  await A.P.mouse.move(g.x + 30, g.y + 20); await A.P.mouse.down(); await A.P.mouse.move(g.x + 130, g.y + 100, { steps: 8 }); await A.P.mouse.up();
  await bis(async () => (await aufbauVon(A.P)).find((s) => s.id === neu.id).nach.y !== neu.nach.y, 4000);
  l = await aufbauVon(A.P);
  const n2 = l.find((s) => s.id === neu.id).nach;
  pruefe('A5 den Geist ziehen setzt das Ziel (um die gezogene Strecke ÷ Zoom)', Math.abs(n2.x - neu.nach.x - 100 / z) < 3 && Math.abs(n2.y - neu.nach.y - 80 / z) < 3, `${JSON.stringify(neu.nach)} → ${JSON.stringify(n2)} (z ${z.toFixed(2)})`);
  await A.P.locator(`[data-taste="aufbau-geist"][data-schritt="${neu.id}"]`).focus();
  await A.P.keyboard.press('ArrowRight');
  pruefe('A6 Pfeiltaste am Geist verschiebt fein (+10)', await bis(async () => (await aufbauVon(A.P)).find((s) => s.id === neu.id).nach.x === n2.x + 10, 4000));
  await bild(A.P, 'a2-bewegen.png');
  // Ausschnitt aufziehen
  await A.P.locator('[data-taste="aufbau-kamera-rechteck"]').click();
  await bis(async () => (await A.P.locator('[data-taste="aufbau-rechteck-flaeche"]').count()) === 1, 4000);
  await A.P.mouse.move(400, 300); await A.P.mouse.down(); await A.P.mouse.move(700, 500, { steps: 6 }); await A.P.mouse.up();
  await bis(async () => (await aufbauVon(A.P)).length === 8, 4000);
  l = await aufbauVon(A.P);
  const kam = l.at(-1);
  pruefe('A7 „Ausschnitt" aufziehen legt einen Kamera-Schritt an (300×200 Punkte ÷ Zoom)', kam.effekt === 'kamera' && !!kam.ansicht && Math.abs(kam.ansicht.w - 300 / z) < 3 && Math.abs(kam.ansicht.h - 200 / z) < 3, JSON.stringify(kam));
  // Dauer, Pause, Abdunkeln an diesem bzw. anderen Schritten
  const kz = await A.P.locator('[data-taste="aufbau-schritt"]').count();
  await schrittZeile(A.P, kz - 1).locator('[data-taste="aufbau-dauer"]').selectOption('1500');
  pruefe('A8 Dauer „Langsam" setzt 1500 ms', await bis(async () => (await aufbauVon(A.P)).at(-1).dauer === 1500, 4000));
  await schrittZeile(A.P, kz - 1).locator('[data-taste="aufbau-dauer-ms"]').fill('700'); await A.P.keyboard.press('Enter');
  pruefe('A9 … oder als Zahl in Millisekunden (700)', await bis(async () => (await aufbauVon(A.P)).at(-1).dauer === 700, 4000));
  // Pause am Pfeil-Schritt (nach vorigem)
  await schrittZeile(A.P, 2).locator('[data-taste="aufbau-wahl"]').click();
  await schrittZeile(A.P, 2).locator('[data-taste="aufbau-verzoegerung"]').fill('400'); await A.P.keyboard.press('Enter');
  pruefe('A10 Pause bei „nach vorigem" (400 ms)', await bis(async () => (await aufbauVon(A.P))[2].verzoegerung === 400, 4000));
  await schrittZeile(A.P, 4).locator('[data-taste="aufbau-wahl"]').click();
  await schrittZeile(A.P, 4).locator('[data-taste="aufbau-abdunkeln"]').uncheck();
  pruefe('A11 „Rest abdunkeln" lässt sich abschalten', await bis(async () => !(await aufbauVon(A.P))[4].abdunkeln, 4000));
  await A.P.evaluate(() => document.activeElement?.blur?.());
  await A.P.keyboard.press('Control+z');
  pruefe('A12 Strg+Z nimmt es zurück', await bis(async () => (await aufbauVon(A.P))[4].abdunkeln === true, 4000));
  // Kamera hier: auf das Diagramm zoomen, dann übernehmen
  pruefe('A13 Hinweis: am Ende fährt die Kamera zurück', await A.P.locator('[data-taste="aufbau-kamera-ende"]').count() === 1);
  await A.P.locator('[data-taste="aufbau-kamera-hier"]').click();
  await bis(async () => (await aufbauVon(A.P)).length === 9, 4000);
  l = await aufbauVon(A.P);
  // sichtbar ist die Fläche links der Liste: oben links bis zur linken Kante der Liste
  const soll = await A.P.evaluate(() => {
    const v = document.querySelector('.react-flow__viewport'); const m = new DOMMatrixReadOnly(getComputedStyle(v).transform);
    const r = document.querySelector('.react-flow').getBoundingClientRect(); const li = document.querySelector('[data-taste="aufbau-liste"]').getBoundingClientRect();
    return { x: Math.round((r.left - r.left - m.e) / m.a), y: Math.round((-m.f) / m.a), r: Math.round((li.left - r.left - m.e) / m.a) };
  });
  const kh = l.at(-1).ansicht;
  pruefe('A14 „Kamera hier" nimmt den sichtbaren Ausschnitt (links der Liste)', l.at(-1).effekt === 'kamera' && Math.abs(kh.x - soll.x) < 30 && Math.abs(kh.y - soll.y) < 30 && Math.abs(kh.x + kh.w - soll.r) < 60,
    `${JSON.stringify(kh)} / ${JSON.stringify(soll)}`);
  await A.P.locator('[data-taste="aufbau-fertig"]').click();
  await bis(async () => (await A.P.locator('[data-taste="aufbau-liste"]').count()) === 0);
  // Board-Aufbau über das Rechtsklick-Menü der Fläche
  await frei(A.P);
  const pkt = await A.P.evaluate(() => { for (let y = 860; y > 120; y -= 40) for (let x = 1400; x > 300; x -= 40) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; return null; });
  await A.P.mouse.click(pkt[0], pkt[1], { button: 'right' });
  await A.P.locator('[data-taste="board-aufbau-festlegen"]').click();
  await bis(async () => (await A.P.locator('[data-taste="aufbau-liste"]').count()) === 1);
  await A.P.locator('.react-flow__node[data-id="k3"]').click();
  await zweiBilder(A.P);
  const ohne = (await boardVon(A.P, 'bx')).aufbau ?? [];
  await A.P.locator('.react-flow__node[data-id="x1"]').click();
  const ba = await bis(async () => ((await boardVon(A.P, 'bx')).aufbau ?? []).length === 1 && (await boardVon(A.P, 'bx')).aufbau, 4000);
  pruefe('A15 Board-Aufbau: eine Karte in einem Rahmen nimmt er nicht (der Rahmen hat seinen eigenen), die Karte außerhalb schon',
    ohne.length === 0 && Array.isArray(ba) && ba[0].ziel.id === 'x1', JSON.stringify(ba));
  await A.P.keyboard.press('Escape');
  await bis(async () => (await A.P.locator('[data-taste="aufbau-liste"]').count()) === 0);
  await A.P.reload({ waitUntil: 'networkidle' }); await A.P.waitForSelector('.react-flow__node'); await zweiBilder(A.P, 4);
  l = await aufbauVon(A.P);
  pruefe('A16 Neuladen behält Ziele, Ausschnitte, Dauer, Pause und den Board-Aufbau', l.length === 9 && l.find((s) => s.id === neu.id)?.nach?.x === n2.x + 10
    && l[2].verzoegerung === 400 && l.filter((s) => s.effekt === 'kamera').length === 3 && ((await boardVon(A.P, 'bx')).aufbau ?? []).length === 1, JSON.stringify(l.map((s) => s.effekt)));
  await A.ctx.close();
}

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Reise – Gleiten, Abdunkeln, Kamera ════');
{
  const B = await geraet('B', standMit(LISTE));
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick();
  await ruhtReise(B.P); await ansichtRuhig(B.P);
  pruefe('B1 die Reise beginnt mit „Schritt 0/5" (vier Klicks + Kamera zurück)', await bis(async () => (await schrittText(B.P)) === 'Schritt 0/5'), await schrittText(B.P));
  const z0 = (await kamera(B.P)).z;
  await B.P.keyboard.press('ArrowRight');
  pruefe('B2 → k1 und k2 erscheinen', await bis(async () => { const d = await deck(B.P, ['k1', 'k2']); return d.k1 === 1 && d.k2 === 1; }));
  await bis(async () => (await laeuft(B.P)) === 0, 4000);
  // Schritt 2: k2 gleitet in 1,2 s von y 100 nach y 400
  await messenStart(B.P, 1700); await B.P.keyboard.press('ArrowRight');
  let m = await messenErgebnis(B.P);
  const ys = m.proben.map((p) => p.k2.y); const ey = m.proben.map((p) => p.e1?.y ?? 0);
  const ziel = m.proben.findIndex((p) => p.k2.y > 399.5);
  pruefe('B3 → k2 gleitet: erst an der gespeicherten Lage (100), dann dazwischen, am Ende bei 400', Math.abs(ys[0] - 100) < 3 && ys.some((y) => y > 150 && y < 350) && Math.abs(ys.at(-1) - 400) < 3,
    `${rund(ys.filter((_, i) => i % 8 === 0))}`);
  let steigend = true; for (let i = 1; i < ys.length; i += 1) if (ys[i] + 0.5 < ys[i - 1]) steigend = false;
  pruefe('B4 … gleichmäßig ohne Sprung zurück, in etwa der eingestellten Dauer (1,2 s)', steigend && ziel > 0 && m.proben[ziel].t > 1000 && m.proben[ziel].t < 1600, `${Math.round(m.proben[ziel]?.t)} ms`);
  pruefe('B5 der Pfeil folgt: sein Ende wandert mit (dazwischen, am Ende ≈ 300 tiefer)', ey.some((y) => y > ey[0] + 50 && y < ey[0] + 250) && Math.abs(ey.at(-1) - ey[0] - 300) < 5, `${rund(ey.filter((_, i) => i % 8 === 0))}`);
  pruefe('B6 nur WAAPI-Bewegung (translate, Pfad d), nichts wird ein- oder ausgehängt (M491)', m.props.includes('translate') && m.haengen === 0, `${m.props.join(',')} haengen=${m.haengen}`);
  pruefe('B7 die gespeicherte Lage bleibt (500/100)', JSON.stringify((await boardVon(B.P, 'bx')).nodes.find((n) => n.id === 'k2').position) === '{"x":500,"y":100}');
  await bild(B.P, 'b1-bewegt.png');
  await bis(async () => (await laeuft(B.P)) === 0, 4000);
  pruefe('B8 im Leerlauf läuft nichts mehr', (await laeuft(B.P)) === 0);
  // zurück: gleitet zurück
  await messenStart(B.P, 1700); await B.P.keyboard.press('ArrowLeft');
  m = await messenErgebnis(B.P);
  const zy = m.proben.map((p) => p.k2.y);
  pruefe('B9 ← gleitet zurück (400 → dazwischen → 100)', Math.abs(zy[0] - 400) < 3 && zy.some((y) => y > 150 && y < 350) && Math.abs(zy.at(-1) - 100) < 3 && (await schrittText(B.P)) === 'Schritt 1/5', rund(zy.filter((_, i) => i % 8 === 0)));
  await B.P.keyboard.press('ArrowRight');
  await bis(async () => Math.abs((await lage(B.P, 'k2')).y - 400) < 3, 4000);
  // Schritt 3: k1 hebt sich hervor, der Rest dunkelt ab
  await messenStart(B.P, 1200); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  const d = await deck(B.P, ['k1', 'k2', 'k3', 'm1']);
  pruefe('B10 → k1 pulsiert (scale), der Rest dunkelt ab: k1 1, k2/k3/m1 0,18', m.props.includes('scale') && d.k1 === 1 && d.k2 === 0.18 && d.k3 === 0.18 && d.m1 === 0.18, `${m.props.join(',')} ${JSON.stringify(d)}`);
  pruefe('B11 … das Abdunkeln läuft weich (Zwischenwerte)', m.proben.some((p) => p.k3.o > 0.25 && p.k3.o < 0.95));
  await bild(B.P, 'b2-abgedunkelt.png');
  // Schritt 4: Kamera auf das Diagramm
  await B.P.keyboard.press('ArrowRight');
  await bis(async () => (await kamera(B.P)).z > z0 * 1.6, 6000);
  await ruhtReise(B.P); await ansichtRuhig(B.P);
  const k4 = await kamera(B.P);
  const d4 = await deck(B.P, ['k1', 'k2', 'k3', 'm1']);
  pruefe('B12 → die Kamera fährt auf den Ausschnitt (Mitte 990/410, stärkerer Zoom)', Math.abs(k4.x - 990) < 30 && Math.abs(k4.y - 410) < 30 && k4.z > z0 * 1.6, `${JSON.stringify(k4)} z0 ${z0.toFixed(2)}`);
  pruefe('B13 … das Abdunkeln endet mit dem nächsten Schritt', Object.values(d4).every((x) => x === 1), JSON.stringify(d4));
  await bild(B.P, 'b3-kamera.png');
  // Schritt 5 (virtuell): zurück auf den Rahmen
  await B.P.keyboard.press('ArrowRight');
  await bis(async () => Math.abs((await kamera(B.P)).z - z0) < z0 * 0.1, 6000); await ansichtRuhig(B.P);
  const k5 = await kamera(B.P);
  pruefe('B14 → „Schritt 5/5": die Kamera fährt zurück auf den ganzen Rahmen', (await schrittText(B.P)) === 'Schritt 5/5' && Math.abs(k5.z - z0) < z0 * 0.1 && (await zahl(B.P)) === '1 / 2', `${await schrittText(B.P)} ${JSON.stringify(k5)}`);
  await B.P.keyboard.press('ArrowRight');
  pruefe('B15 → erst jetzt zum nächsten Rahmen', await bis(async () => (await zahl(B.P)) === '2 / 2'));
  await ruhtReise(B.P);
  await B.P.keyboard.press('ArrowLeft');
  await bis(async () => (await zahl(B.P)) === '1 / 2'); await ruhtReise(B.P); await ansichtRuhig(B.P);
  pruefe('B16 rückwärts betreten: fertig aufgebaut (k2 unten, nichts abgedunkelt, Kamera auf dem Rahmen)', Math.abs((await lage(B.P, 'k2')).y - 400) < 3
    && Object.values(await deck(B.P, ['k1', 'k2', 'k3'])).every((x) => x === 1) && Math.abs((await kamera(B.P)).z - z0) < z0 * 0.15, `${JSON.stringify(await lage(B.P, 'k2'))} ${(await kamera(B.P)).z}`);
  await B.P.keyboard.press('Escape');
  await bis(async () => !(await inReise(B.P)));
  pruefe('B17 Esc: k2 steht wieder an seiner gespeicherten Lage, kein Abdunkeln mehr', await bis(async () => Math.abs((await lage(B.P, 'k2')).y - 100) < 3)
    && !(await B.P.evaluate(() => document.documentElement.hasAttribute('data-aufbau-dunkel'))));
  await B.ctx.close();
}

// ══ C ═══════════════════════════════════════════════════════════════
console.log('\n════ C: Dauer und Pause ════');
{
  const L2 = [S('c1', 'karte', 'k1', 'einblenden', 'klick', { dauer: 300 }), S('c2', 'karte', 'k3', 'einblenden', 'nach', { dauer: 300, verzoegerung: 600 })];
  const B = await geraet('C', standMit(L2));
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick(); await ruhtReise(B.P);
  await bis(async () => (await schrittText(B.P)) === 'Schritt 0/1');
  await messenStart(B.P, 1800); await B.P.keyboard.press('ArrowRight');
  const m = await messenErgebnis(B.P);
  const k1voll = m.proben.find((p) => p.k1.o >= 0.99)?.t; const k3an = m.proben.find((p) => p.k3.o > 0.03)?.t; const k3voll = m.proben.find((p) => p.k3.o >= 0.99)?.t;
  pruefe('C1 Dauer 300 ms: k1 ist nach etwa 0,3 s voll da', k1voll > 200 && k1voll < 500, `${Math.round(k1voll)} ms`);
  pruefe('C2 Pause 600 ms: k3 beginnt erst nach 0,3 + 0,6 s und ist 0,3 s später voll da', k3an > 820 && k3an < 1100 && k3voll - k3an < 450, `${Math.round(k3an)} → ${Math.round(k3voll)} ms`);
  await B.ctx.close();
}

// ══ D ═══════════════════════════════════════════════════════════════
console.log('\n════ D: Board ohne Rahmen ════');
{
  const st = { boards: [{ id: 'bo', name: 'Ohne Rahmen', edges: [], drawings: [], comments: [], nodes: [note('o1', 'Eins', 60, 60), note('o2', 'Zwei', 500, 60), note('o3', 'Drei', 60, 300)],
    aufbau: [S('b1', 'karte', 'o1', 'einblenden'), S('b2', 'karte', 'o2', 'bewegen', 'klick', { nach: { x: 500, y: 300 }, dauer: 400 }), S('b3', 'karte', 'o3', 'einblenden', 'mit')] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bo', 'bl'] }] }], activeId: 'bo', view: 'board' };
  st.boards.push({ id: 'bl', name: 'Leer', edges: [], drawings: [], comments: [], nodes: [note('l1', 'Nur eine Karte', 60, 60)] });
  const B = await geraet('D', st);
  await frei(B.P);
  await B.P.keyboard.press('Alt+Shift+P');
  pruefe('D1 Alt+Umschalt+P startet die Reise auch ohne Rahmen: „Schritt 0/2", o1 und o3 noch nicht zu sehen', await bis(async () => (await inReise(B.P)) && (await schrittText(B.P)) === 'Schritt 0/2')
    && await bis(async () => { const d = await deck(B.P, ['o1', 'o2', 'o3']); return d.o1 === 0 && d.o2 === 1 && d.o3 === 0; }), `${await schrittText(B.P)} ${JSON.stringify(await deck(B.P, ['o1', 'o2', 'o3']))}`);
  await B.P.keyboard.press('ArrowRight');
  pruefe('D2 → o1 erscheint', await bis(async () => (await deck(B.P, ['o1'])).o1 === 1));
  await B.P.keyboard.press('ArrowRight');
  pruefe('D3 → o2 gleitet nach unten, o3 kommt mit', await bis(async () => Math.abs((await lage(B.P, 'o2')).y - 300) < 3 && (await deck(B.P, ['o3'])).o3 === 1, 5000), JSON.stringify(await lage(B.P, 'o2')));
  await bild(B.P, 'd1-board.png');
  await B.P.keyboard.press('Escape');
  await bis(async () => !(await inReise(B.P)));
  pruefe('D4 Esc: alles zu sehen, o2 an seiner Lage', await bis(async () => Math.abs((await lage(B.P, 'o2')).y - 60) < 3) && Object.values(await deck(B.P, ['o1', 'o2', 'o3'])).every((x) => x === 1));
  // Rechtsklick-Menü: „Schritt für Schritt präsentieren"
  const pkt = await B.P.evaluate(() => { for (let y = 860; y > 120; y -= 40) for (let x = 1400; x > 300; x -= 40) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; return null; });
  await B.P.mouse.click(pkt[0], pkt[1], { button: 'right' });
  await B.P.locator('[data-taste="board-aufbau-praesentieren"]').click();
  pruefe('D5 das Rechtsklick-Menü der Fläche startet sie ebenso', await bis(async () => (await inReise(B.P)) && (await schrittText(B.P)) === 'Schritt 0/2'));
  await B.P.keyboard.press('Escape'); await bis(async () => !(await inReise(B.P)));
  // Board ganz ohne Rahmen und Aufbau
  await B.P.evaluate(() => { const s = window.__pnStore?.getState?.(); s?.openBoard?.('bl'); });
  const leer = B.P.locator('.tabs.spalte .side-board', { hasText: 'Leer' }).first();
  if (await leer.count()) await leer.click();
  await bis(async () => (await zustand(B.P)).activeId === 'bl', 6000);
  await frei(B.P);
  await B.P.keyboard.press('Alt+Shift+P');
  pruefe('D6 ohne Rahmen und Aufbau: keine Reise, ein Hinweis sagt, was zu tun ist', await bis(async () => /keinen Rahmen und keinen Aufbau/.test(await B.P.locator('.toast, [role="status"]').allTextContents().then((t) => t.join(' ')).catch(() => '')), 5000) && !(await inReise(B.P)));
  await B.ctx.close();
}

// ══ E ═══════════════════════════════════════════════════════════════
console.log('\n════ E: Reduzierte Bewegung ════');
{
  const B = await geraet('E', standMit(LISTE), { ruhig: true });
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick(); await ruhtReise(B.P);
  await bis(async () => (await schrittText(B.P)) === 'Schritt 0/5');
  await B.P.keyboard.press('ArrowRight'); await bis(async () => (await deck(B.P, ['k2'])).k2 === 1);
  await bis(async () => (await laeuft(B.P)) === 0, 4000);
  let m;
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  const ys = m.proben.map((p) => p.k2.y);
  pruefe('E1 die Karte springt ans Ziel (kein Zwischenwert), höchstens ein kurzes Einblenden', !ys.some((y) => y > 110 && y < 390) && Math.abs(ys.at(-1) - 400) < 3 && m.props.every((p) => p === 'opacity') && m.laengste <= 200,
    `${rund(ys.filter((_, i) => i % 6 === 0))} ${m.props.join(',')} ${m.laengste}`);
  await B.P.keyboard.press('ArrowRight'); await bis(async () => (await deck(B.P, ['k3'])).k3 === 0.18);
  const z0 = (await kamera(B.P)).z;
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  const zs = [...new Set(m.proben.map((p) => Math.round(p.z * 100)))];
  pruefe('E2 die Kamera springt (keine Zwischen-Zoomstufen)', zs.length <= 2 && Math.max(...zs) > z0 * 160, zs.join(','));
  await B.ctx.close();
}

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Von außen und Duplizieren ════');
{
  const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const kaputt = [
    S('q1', 'karte', 'k2', 'bewegen', 'klick', { nach: { x: 500, y: 400 }, dauer: 800, verzoegerung: 100 }),
    S('q2', 'karte', 'k1', 'bewegen', 'klick', { nach: { x: 'a', y: 3 } }),
    S('q3', 'karte', 'r1', 'kamera', 'klick', { ansicht: { x: 0, y: 0, w: -5, h: 10 } }),
    S('q4', 'karte', 'r1', 'kamera', 'klick', { ansicht: ANSICHT, abdunkeln: 'ja', dauer: -1 }),
  ];
  const payload = { app: 'pixinotes-board', version: 2, board: { id: 'fremd', name: 'Geteiltes Seminar', edges: KANTEN, drawings: [], comments: [],
    aufbau: [S('qb', 'karte', 'x1', 'einblenden'), { id: 'kaputt' }],
    nodes: [frame('r1', 'Einstieg', 0, 0, 1200, 720, kaputt), ...KARTEN] } };
  const B = await geraet('F', standGast, { anker: `#b=${b64url(zlib.gzipSync(JSON.stringify(payload)))}` });
  const gb = await bis(async () => (await zustand(B.P))?.boards.find((b) => /Geteiltes Seminar/.test(b.name)), 12000);
  const r = gb?.nodes.find((n) => n.type === 'frame');
  const l = r?.data.aufbau ?? [];
  const ids = new Set((gb?.nodes ?? []).map((n) => n.id));
  pruefe('F1 gültige Ziele, Ausschnitte, Dauer und Pause kommen an', l[0]?.nach?.y === 400 && l[0].dauer === 800 && l[0].verzoegerung === 100 && l.at(-1)?.ansicht?.w === ANSICHT.w, JSON.stringify(l));
  pruefe('F2 kaputte Ziele, Ausschnitte und Werte fallen weg (Eintrag bleibt, Feld nicht)', !l[1]?.nach && !l[2]?.ansicht && l[3]?.abdunkeln === undefined && l[3]?.dauer === undefined, JSON.stringify(l.slice(1)));
  pruefe('F3 Board-Aufbau kommt mit, kaputter Eintrag fällt weg, Ziel und Kamera-Rahmen zeigen auf die neuen Kennungen',
    gb?.aufbau?.length === 1 && ids.has(gb.aufbau[0].ziel.id) && gb.aufbau[0].ziel.id !== 'x1' && l.at(-1).ziel.id === r.id && r.id !== 'r1', JSON.stringify(gb?.aufbau));
  await B.ctx.close();
  // Duplizieren über das ⋯-Menü des Boards (der Inhalt des Menüs kommt nachgeladen)
  const D = await geraet('F-dup', standMit(LISTE, {}, [S('ba', 'karte', 'x1', 'einblenden'), S('bk', 'karte', '#board', 'kamera', 'klick', { ansicht: ANSICHT })]));
  const zeileB = D.P.locator('.tabs.spalte .side-board', { hasText: 'Seminar' }).first();
  await zeileB.hover(); await zweiBilder(D.P);
  await zeileB.locator('.ebenen-menu-knopf').click();
  await D.P.locator('.ebenen-menu [role="menuitem"]', { hasText: 'Duplizieren' }).click();
  const kopie = await bis(async () => (await zustand(D.P)).boards.find((b) => b.id !== 'bx'), 6000);
  const kids = new Set((kopie?.nodes ?? []).map((n) => n.id));
  const kr = kopie?.nodes.find((n) => n.type === 'frame' && n.data.name === 'Einstieg');
  pruefe('F4 Duplizieren (⋯-Menü, nachgeladen): Rahmen- und Board-Aufbau zeigen auf die Karten der Kopie, „#board" bleibt',
    !!kr && kr.data.aufbau.length === 6 && kr.data.aufbau.every((s) => s.ziel.art !== 'karte' || kids.has(s.ziel.id) || false)
    && kr.data.aufbau.find((s) => s.effekt === 'kamera').ziel.id === kr.id && kopie.aufbau?.length === 2 && kids.has(kopie.aufbau[0].ziel.id) && kopie.aufbau[1].ziel.id === '#board',
    JSON.stringify({ r: kr?.data.aufbau.map((s) => s.ziel.id), b: kopie?.aufbau?.map((s) => s.ziel.id) }));
  await D.ctx.close();
}

// ══ G ═══════════════════════════════════════════════════════════════
console.log('\n════ G: Vorführen – Gerd sieht dasselbe ════');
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
  const A = await geraet('GA', standMit(LISTE, {}, [S('ba', 'karte', 'x1', 'einblenden')]), { mitKonto: true });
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
  pruefe('G1 Abgleich: Gerd bekommt Rahmen-Aufbau (mit Ziel, Ausschnitt, Dauer) und Board-Aufbau',
    await bis(async () => { const l = await aufbauVon(G.P); const b = await boardVon(G.P, 'bx'); return l.length === 6 && l[3].nach?.y === 400 && l[3].dauer === 1200 && l[5].ansicht?.w === ANSICHT.w && b.aufbau?.length === 1; }, 10000));
  // Anna ändert den Board-Aufbau → kommt bei Gerd an (Abgleich des neuen Felds)
  await bis(async () => (await A.P.locator('[data-taste="live-auf"]').count()) > 0, 10000);
  await einpassen(A.P);
  await kopf(A.P, 'r1').dblclick();
  await ruhtReise(A.P);
  pruefe('G2 Gerd folgt: Rahmen „Einstieg", Schritt 0/5', await bis(async () => (await schrittText(G.P)) === 'Schritt 0/5', 15000), `${await zahl(G.P)} ${await schrittText(G.P)}`);
  await A.P.keyboard.press('ArrowRight'); await A.P.keyboard.press('ArrowRight');
  pruefe('G3 Anna → → : bei Gerd gleitet k2 ans Ziel (y 400), seine gespeicherte Lage bleibt', await bis(async () => (await schrittText(G.P)) === 'Schritt 2/5' && Math.abs((await lage(G.P, 'k2')).y - 400) < 3, 15000)
    && (await boardVon(G.P, 'bx')).nodes.find((n) => n.id === 'k2').position.y === 100, `${await schrittText(G.P)} ${JSON.stringify(await lage(G.P, 'k2'))}`);
  await A.P.keyboard.press('ArrowRight');
  pruefe('G4 Anna → : bei Gerd dunkelt der Rest ab', await bis(async () => (await deck(G.P, ['k3'])).k3 === 0.18, 15000));
  const zg = (await kamera(G.P)).z;
  await A.P.keyboard.press('ArrowRight');
  pruefe('G5 Anna → : bei Gerd fährt die Kamera auf das Diagramm', await bis(async () => { const k = await kamera(G.P); return k.z > zg * 1.3 && Math.abs(k.x - 990) < 60; }, 15000), JSON.stringify(await kamera(G.P)));
  await A.P.keyboard.press('Escape');
  pruefe('G6 Anna beendet → bei Gerd endet die Reise, k2 wieder an seiner Lage', await bis(async () => !(await inReise(G.P)) && Math.abs((await lage(G.P, 'k2')).y - 100) < 3, 12000));
  await A.ctx.close(); await G.ctx.close();
}

// ══ S ═══════════════════════════════════════════════════════════════
console.log('\n════ S: Start-Paket ════');
{
  const anfragen = [];
  // wie m588: ohne Diagramm (Mermaid kommt mit seiner Karte), aber mit Rahmen samt Aufbau
  const st = standMit(LISTE); st.boards[0].nodes = st.boards[0].nodes.filter((n) => n.type !== 'mermaid');
  const B = await geraet('S', st, { anfragen });
  await B.P.waitForLoadState('networkidle');
  const js = [...new Set(anfragen)].filter((p) => p.startsWith('/assets/') && p.endsWith('.js')).map((p) => p.split('/').pop());
  const summe = js.reduce((a, f) => a + statSync(join(DIST, 'assets', f)).size, 0);
  console.log(`    Start-JS ${summe} B in ${js.length} Dateien`);
  pruefe('S1 Start-JS ≤ 2 060 000 B (wie m588 A1)', summe <= 2_060_000 && summe > 1_000_000, String(summe));
  pruefe('S2 Aufbau-Modus, Reise und Inhalt der ⋯-Menüs sind nicht im Start', !js.some((f) => /^(AufbauModus|RahmenReise|EbenenMenuInhalt|aufbau)-/.test(f)), js.join(', '));
  await B.ctx.close();
}

// ══ K ═══════════════════════════════════════════════════════════════
console.log('\n════ K: Kontraste ════');
{
  const fehlt = [];
  for (const [design, theme] of [['klassisch', 'light'], ['klassisch', 'dark'], ['agency', 'light'], ['pixel', 'dark']]) {
    const B = await geraet(`K-${design}-${theme}`, standMit(LISTE), { look: { design, theme } });
    await einpassen(B.P);
    await aufbauOeffnen(B.P);
    await schrittZeile(B.P, 3).locator('[data-taste="aufbau-wahl"]').click();
    await bis(async () => (await B.P.locator('[data-taste="aufbau-mehr"]').count()) === 1, 4000);
    const text = [...await kontrastScan(B.P, '.al-werkzeuge'), ...await kontrastScan(B.P, '[data-taste="aufbau-mehr"]'), ...await kontrastScan(B.P, '.aufbau-geist')];
    if (text.length) fehlt.push(`${design}/${theme}: ${text.map(trefferZeile).join(' | ')}`);
    await B.ctx.close();
  }
  pruefe('K1 Werkzeuge, Einstellungen je Schritt und Geist: Schrift ≥ 4,5:1 in Klassisch, Agency und pix·el, hell und dunkel', fehlt.length === 0, fehlt.join('\n      '));
}

// ══ H ═══════════════════════════════════════════════════════════════
console.log('\n════ H: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 Hilfe nennt M604 (Bewegen, Hervorheben, Kamera)', /M604/.test(hilfe) && /Bewegen/.test(hilfe) && /Kamera hier/.test(hilfe));
  pruefe('H2 englische Hilfe nennt M604', /M604/.test(hilfeEn) && /Camera here/.test(hilfeEn));
  const keys = ['Bewegen', 'Hervorheben', 'Kamera hier', 'Ausschnitt', 'Dauer', 'Rest abdunkeln (bis zum nächsten Schritt)', 'Aufbau des Boards festlegen …', 'Schritt für Schritt präsentieren'];
  pruefe('H3 englische Oberfläche: neue Knöpfe und Menüeinträge übersetzt', keys.every((k) => typeof en[k] === 'string' && en[k].length > 0), keys.filter((k) => !en[k]).join(', '));
  pruefe('H4 Meilenstein-Datei, in M603 verlinkt', existsSync(path.join(__repo, 'docs/meilensteine/M604-aufbau-bewegung.md'))
    && /M604-aufbau-bewegung\.md/.test(readFileSync(path.join(__repo, 'docs/meilensteine/M603-aufbau-schritte.md'), 'utf8')));
  pruefe('H5 keine Seitenfehler', seitenfehler.length === 0, seitenfehler.slice(0, 3).join(' | '));
}
await browser.close(); app.close();
console.log(`\nM604: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
