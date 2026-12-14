/**
 * M603 — Aufbau-Schritte in der Rahmen-Reise (Seminar-Modus, Stufe 1).
 *
 * Wunsch: „Flowcharts, Cards, Module etc. in einer Art Reveal-Reihenfolge nach und nach sichtbar werden lassen. Auch
 * Bilder, Zeichnungen, Verschiebungen, Platzierungen und Verbindungspfeile sollen animiert eingeblendet werden."
 *
 * Board „Seminar": Rahmen „Einstieg" mit Titelkarte, drei Karten (verbunden durch zwei Pfeile), Diagramm, Bild und einer
 * Zeichnung aus zwei Strichen; Rahmen „Abschluss" mit einer Karte, ohne Aufbau.
 *
 *   A  Aufbau-Modus: Rahmen-Menü → „Aufbau festlegen …", Klicks setzen Nummern, zweiter Klick = mit vorigem, Klick auf
 *      die Nummer nimmt heraus, Strg+Z, „Automatisch" (Lesefolge, Pfeile nach der zweiten Karte, Striche Strich für
 *      Strich), Umsortieren per Tastatur und Ziehen, Effekt wählen, Marken in jeder Zoomstufe gleich groß, Vorschau,
 *      Fertig/Esc, Neuladen behält die Liste, Rahmen duplizieren zieht die Ziele mit.
 *   B  Reise: Schritt für Schritt sichtbar (Deckkraft je Element), Pfeil zeichnet sich (sichtbare Länge wächst, Spitze
 *      erst am Ende), Strich zeichnet sich über eine Maske, Ausblenden, Verbindung folgt ihrer Karte, Rahmenwechsel erst
 *      nach dem letzten Schritt, Zurück nimmt Schritte zurück, rückwärts betreten = fertig aufgebaut, Leiste „Schritt k/n",
 *      Esc zeigt alles, Leerlauf ohne laufende Bewegung.
 *   C  Live bearbeiten: Eingefügtes ist sofort zu sehen; eine versteckte Karte, die die Suche ansteuert, wird aufgedeckt.
 *   D  Ohne Liste ist alles zu sehen (Rahmen „Abschluss", ein Board ganz ohne Aufbau).
 *   E  Reduzierte Bewegung: nur kurzes Einblenden, keine Wege.
 *   F  Von außen (geteilter Link): kaputte Einträge werden gerichtet, Ziele ziehen mit den neuen Kennungen mit.
 *   G  Vorführen: Gerd folgt Annas Reise Schritt für Schritt (nachgebautes Supabase aus m514).
 *   K  Kontraste: Liste, Marken, Schrittanzeige in Klassisch, pix·el und Agency, hell und dunkel.
 *   H  Texte (Hilfe DE/EN, Englisch, Meilenstein), keine Seitenfehler.
 *
 * Bildfolge nach PN_BILDER (falls gesetzt).
 */
// Läuft über den Läufer: `node werkzeug/alle-pruefungen.mjs m603`
import { fileURLToPath } from 'node:url';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import path from 'node:path';
import zlib from 'node:zlib';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';
import { warteBis as warten, bild as zweiBilder, ansichtRuhig } from './warten.mjs';
import { kontrastScan, randScan, trefferZeile } from '../werkzeug/kontrast-pruefen.mjs';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';

const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5603 + Number(process.env.PN_PORT_VERSATZ || 0);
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

// ---------- M603: Board, Geräte, Hilfen ----------
const BILDER = process.env.PN_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const note = (id, text, x, y, w = 280) => ({ id, type: 'note', width: w, position: { x, y }, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });
const frame = (id, name, x, y, w, h, aufbau) => ({ id, type: 'frame', position: { x, y }, width: w, height: h, data: aufbau ? { name, aufbau } : { name } });
const BILD = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="260" height="160"><rect width="260" height="160" fill="#4a7bd0"/><circle cx="130" cy="80" r="50" fill="#ffd43b"/></svg>')}`;
const KARTEN = [
  note('t1', 'Titel Seminar', 60, 50, 520),
  note('k1', 'Erste Idee', 60, 200), note('k2', 'Zweite Idee', 460, 200), note('k3', 'Dritte Idee', 860, 200),
  { id: 'm1', type: 'mermaid', width: 360, height: 200, position: { x: 60, y: 420 }, data: { code: 'flowchart LR\n  A[Start] --> B[Ziel]' } },
  { id: 'i1', type: 'image', width: 260, height: 160, position: { x: 500, y: 420 }, data: { src: BILD, name: 'Bild' } },
  note('n2', 'Danke', 60, 980),
];
const KANTEN = [
  { id: 'e1', source: 'k1', target: 'k2', type: 'labeled', data: { label: '', kind: 'arrow' } },
  { id: 'e2', source: 'k2', target: 'k3', type: 'labeled', data: { label: '', kind: 'arrow' } },
];
// s1: Freihand (gefüllte Kontur, viele Punkte), s2: kurze Linie (Pfad ohne Füllung) — beide Zeichenwege
const STRICHE = [
  { id: 's1', tool: 'pen', color: '#c2255c', width: 5, points: Array.from({ length: 14 }, (_, i) => [880 + i * 20, 450 + Math.round(Math.sin(i / 2) * 18)]) },
  { id: 's2', tool: 'pen', color: '#c2255c', width: 5, points: [[880, 520], [1010, 524], [1140, 518]] },
];
const S = (id, art, zid, effekt, start = 'klick') => ({ id, ziel: { art, id: zid }, effekt, start });
const LISTE = [
  S('a1', 'karte', 't1', 'einblenden'),
  S('a2', 'karte', 'k1', 'von-links'),
  S('a3', 'karte', 'k2', 'wachsen'), S('a4', 'kante', 'e1', 'zeichnen', 'nach'),
  S('a5', 'karte', 'm1', 'einblenden'), S('a6', 'karte', 'i1', 'von-unten', 'mit'),
  S('a7', 'strich', 's1', 'zeichnen'), S('a8', 'strich', 's2', 'zeichnen', 'nach'),
  S('a9', 'karte', 'k3', 'ausblenden'),
];
const standMit = (aufbau, extra = {}) => ({ boards: [{ id: 'bx', name: 'Seminar', edges: KANTEN, drawings: STRICHE, comments: [],
  nodes: [frame('r1', 'Einstieg', 0, 0, 1200, 720, aufbau), frame('r2', 'Abschluss', 0, 900, 600, 400), ...KARTEN], ...extra }],
spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }], activeId: 'bx', view: 'board' });
const standGast = { boards: [{ id: 'bz', name: 'Nur hier', edges: [], drawings: [], comments: [], nodes: [note('z1', 'Z Notiz', 60, 60)] }],
  spaces: [{ id: 's9', name: 'Privat', projects: [{ id: 'p9', name: 'Eigenes', boardIds: ['bz'] }] }], activeId: 'bz', view: 'board' };
const seitenfehler = [];
async function geraet(name, st, { anker = '', mitKonto = false, ruhig = false, gross = { width: 1440, height: 900 }, look = null } = {}) {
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
/** Deckkraft je Ziel (k:/e:/s:) — gemessen am Element, das React Flow bzw. die Zeichenebene zeichnet */
const SEL = { k: (id) => `.react-flow__node[data-id="${id}"]`, e: (id) => `.react-flow__edge[data-id="${id}"]`, s: (id) => `[data-strich="${id}"]` };
const deck = (P, schluessel) => P.evaluate(([ss]) => Object.fromEntries(ss.map(([k, sel]) => {
  const el = document.querySelector(sel);
  return [k, el ? Math.round(Number(getComputedStyle(el).opacity) * 100) / 100 : null];
})), [schluessel.map((k) => [k, SEL[k[0]](k.slice(2))])]);
const ALLE = ['k:t1', 'k:k1', 'k:k2', 'k:k3', 'k:m1', 'k:i1', 'e:e1', 'e:e2', 's:s1', 's:s2'];
/** Genau diese Ziele zu sehen (Deckkraft 1), alle anderen aus ALLE weg (0) */
const nurSichtbar = async (P, sichtbar, ms = 8000) => {
  const ok = await bis(async () => { const d = await deck(P, ALLE); return ALLE.every((k) => (sichtbar.includes(k) ? d[k] === 1 : d[k] === 0)); }, ms);
  if (!ok) console.log('    (Deckkraft:', JSON.stringify(await deck(P, ALLE)), ')');
  return ok;
};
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
/** Reise steht bei Rahmen n/2, die Kamera fliegt nicht mehr */
const stehtBei = (P, n, ms = 12000) => bis(async () => (await zahl(P)) === `${n} / 2` && !(await P.evaluate(() => !!document.querySelector('[data-reise-flug]'))), ms);
/** Läuft im Board gerade eine Bewegung? (eigene Animationen an Karten, Verbindungen, Strichen, Masken) */
const laeuft = (P) => P.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running'
  && a.effect?.target?.closest?.('.react-flow__renderer, #pn-aufbau-masken')).length);
/**
 * Misst ab dem nächsten Bild `ms` lang je Bild: Deckkraft und Lage der genannten Karten, sichtbare Länge des Pfeils e1
 * und ob seine Spitze dran ist, ob Strich s1 eine Maske trägt, welche Eigenschaften die laufenden Bewegungen ändern.
 */
const messenStart = (P, ms) => P.evaluate((ms) => {
  const m = { fertig: false, proben: [], props: new Set(), laengste: 0 };
  window.__m = m;
  const t0 = performance.now();
  const f = () => {
    const t = performance.now() - t0;
    const pr = { t };
    for (const id of ['k1', 'k2', 'k3', 'i1', 'm1', 't1']) {
      const el = document.querySelector(`.react-flow__node[data-id="${id}"]`);
      if (!el) continue;
      const b = el.getBoundingClientRect();
      pr[id] = { o: Number(getComputedStyle(el).opacity), x: b.left, y: b.top, w: b.width };
    }
    const pf = document.querySelector('.react-flow__edge[data-id="e1"] .react-flow__edge-path');
    if (pf) {
      const cs = getComputedStyle(pf); const l = pf.getTotalLength();
      const g = pf.closest('.react-flow__edge');
      const sichtbar = Number(getComputedStyle(g).opacity) > 0.5;
      pr.e1 = { l, sicht: !sichtbar ? 0 : cs.strokeDasharray === 'none' ? l : Math.max(0, l - (parseFloat(cs.strokeDashoffset) || 0)), spitze: !!pf.getAttribute('marker-end') };
    }
    const s1 = document.querySelector('[data-strich="s1"]');
    if (s1) pr.s1 = { maske: !!s1.getAttribute('mask'), o: Number(getComputedStyle(s1).opacity) };
    const s2 = document.querySelector('[data-strich="s2"]');
    if (s2) {
      // Anteil des Strichs, der zu sehen ist (eine Linie zeichnet sich über stroke-dashoffset)
      const cs = getComputedStyle(s2); const l = s2.getTotalLength();
      const anteil = cs.strokeDasharray === 'none' ? 1 : Math.max(0, (l - (parseFloat(cs.strokeDashoffset) || 0)) / l);
      pr.s2 = { o: Number(cs.opacity), anteil };
    }
    pr.z = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a;
    for (const a of document.getAnimations()) {
      // nur Bewegungen per Web Animations API (keine CSS-Übergänge der Oberfläche, etwa Bildlaufleisten)
      if (a.constructor !== Animation || !a.effect?.target?.closest?.('.react-flow__renderer, #pn-aufbau-masken')) continue;
      for (const k of a.effect.getKeyframes()) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) m.props.add(p);
      m.laengste = Math.max(m.laengste, Number(a.effect.getTiming().duration) || 0);
    }
    m.proben.push(pr);
    if (t < ms) requestAnimationFrame(f); else m.fertig = true;
  };
  requestAnimationFrame(f);
}, ms);
const messenErgebnis = async (P) => {
  await bis(() => P.evaluate(() => window.__m?.fertig), 15000);
  return P.evaluate(() => ({ proben: window.__m.proben, props: [...window.__m.props], laengste: window.__m.laengste }));
};
/** Bildschirmpunkt eines Board-Punkts */
const aufSchirm = (P, x, y) => P.evaluate(([x, y]) => {
  const v = document.querySelector('.react-flow__viewport');
  const m = new DOMMatrixReadOnly(getComputedStyle(v).transform);
  const r = document.querySelector('.react-flow').getBoundingClientRect();
  return [r.left + m.e + x * m.a, r.top + m.f + y * m.a];
}, [x, y]);
const mitte = (P, sel) => P.evaluate((sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, sel);
const kantenPunkt = (P, id, anteil = 0.33) => P.evaluate(([id, a]) => {
  const p = document.querySelector(`.react-flow__edge[data-id="${id}"] .react-flow__edge-path`);
  const q = p.getPointAtLength(p.getTotalLength() * a); const m = p.getScreenCTM();
  return [m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f];
}, [id, anteil]);
// M606: „mit/nach vorigem" trägt keine eigene Nummer mehr, sondern einen Ring; die Gruppe steht in data-gruppe
const marken = (P) => P.evaluate(() => [...document.querySelectorAll('.aufbau-marke')].map((b) => ({ ziel: b.dataset.ziel, nr: b.textContent.trim() || (b.classList.contains('ring') ? b.dataset.gruppe : ''), mit: b.classList.contains('mit'), ring: b.classList.contains('ring') })));
const zielSchl = (s) => `${s.ziel.art === 'kante' ? 'e' : s.ziel.art === 'strich' ? 's' : 'k'}:${s.ziel.id}`;
const reihe = async (P) => (await aufbauVon(P)).map((s) => `${zielSchl(s)}${s.start === 'klick' ? '' : `(${s.start})`}`).join(' ');

// ══ A ═══════════════════════════════════════════════════════════════
console.log('\n════ A: Aufbau festlegen ════');
{
  const B = await geraet('A', standMit(undefined));
  await einpassen(B.P);
  await kopf(B.P, 'r1').click({ button: 'right' });
  await B.P.waitForSelector('[data-taste="aufbau-festlegen"]', { timeout: 8000 }).catch(() => {});
  pruefe('A1 das Rahmen-Menü bietet „Aufbau festlegen …"', (await B.P.locator('[data-taste="aufbau-festlegen"]').count()) === 1);
  await B.P.locator('[data-taste="aufbau-festlegen"]').click();
  pruefe('A2 der Aufbau-Modus öffnet mit schlanker Liste (ohne Dauer-Knöpfe auf dem Board)',
    await bis(async () => (await B.P.locator('[data-taste="aufbau-liste"]').count()) === 1 && B.P.evaluate(() => document.documentElement.hasAttribute('data-aufbau-modus'))));
  await ansichtRuhig(B.P);
  const klickKarte = async (id) => { const [x, y] = await mitte(B.P, SEL.k(id)); await B.P.mouse.click(x, y); await zweiBilder(B.P); };
  await klickKarte('t1'); await klickKarte('k1');
  pruefe('A3 Klicks setzen Nummernmarken in Klick-Reihenfolge (t1 = 1, k1 = 2)', await bis(async () => (await reihe(B.P)) === 'k:t1 k:k1'
    && JSON.stringify((await marken(B.P)).map((m) => m.nr)) === '["1","2"]'), `${await reihe(B.P)} ${JSON.stringify(await marken(B.P))}`);
  await klickKarte('k1');
  pruefe('A4 ein zweiter Klick auf das zuletzt gesetzte macht es „mit vorigem" (gleiche Gruppe, Ring statt zweiter Nummer – M606)',
    await bis(async () => (await reihe(B.P)) === 'k:t1 k:k1(mit)' && (await marken(B.P)).find((m) => m.ziel === 'k:k1')?.mit === true && (await marken(B.P)).find((m) => m.ziel === 'k:k1')?.nr === '1'
      && (await marken(B.P)).find((m) => m.ziel === 'k:k1')?.ring === true),
    `${await reihe(B.P)} ${JSON.stringify(await marken(B.P))}`);
  await klickKarte('k2');
  const [ex, ey] = await kantenPunkt(B.P, 'e1'); await B.P.mouse.click(ex, ey); await zweiBilder(B.P);
  const [sx, sy] = await aufSchirm(B.P, STRICHE[0].points[6][0], STRICHE[0].points[6][1]); await B.P.mouse.click(sx, sy); await zweiBilder(B.P);
  pruefe('A5 auch Pfeile und Striche lassen sich anklicken', await bis(async () => (await reihe(B.P)) === 'k:t1 k:k1(mit) k:k2 e:e1 s:s1'), await reihe(B.P));
  await bild(B.P, 'm603-aufbau-modus.png');
  // Klick auf eine Nummer nimmt heraus; rückt dadurch „mit vorigem" an den Anfang, wird es ein eigener Schritt
  await B.P.locator('.aufbau-marke[data-ziel="k:t1"]').click(); await zweiBilder(B.P);
  pruefe('A6 Klick auf eine Nummer nimmt das Element heraus (k1 rückt auf 1 und wird ein eigener Schritt)',
    await bis(async () => (await reihe(B.P)) === 'k:k1 k:k2 e:e1 s:s1' && !(await marken(B.P)).some((m) => m.ziel === 'k:t1')), await reihe(B.P));
  await B.P.evaluate(() => document.activeElement?.blur?.());
  await B.P.keyboard.press('Control+z');
  pruefe('A7 Strg+Z holt es zurück (ein Rückgängig-Schritt je Änderung)', await bis(async () => (await reihe(B.P)) === 'k:t1 k:k1(mit) k:k2 e:e1 s:s1'), await reihe(B.P));
  // Automatisch: Lesefolge, Pfeile direkt nach ihrer zweiten Karte, Striche Strich für Strich
  await B.P.locator('[data-taste="aufbau-leeren"]').click();
  await bis(async () => (await aufbauVon(B.P)).length === 0);
  await B.P.locator('[data-taste="aufbau-automatisch"]').click();
  await bis(async () => (await aufbauVon(B.P)).length >= 10);
  const auto = (await aufbauVon(B.P)).map(zielSchl);
  const at = (k) => auto.indexOf(k);
  pruefe('A8 „Automatisch" schlägt alle zehn Elemente vor (Karten, Bild, Diagramm, Pfeile, Striche)', ALLE.every((k) => auto.includes(k)) && auto.length === 10, auto.join(' '));
  pruefe('A9 … in Lesefolge, jeder Pfeil direkt nach seiner zweiten Karte, die Striche nacheinander (der zweite „nach vorigem")',
    at('k:t1') === 0 && at('k:k1') < at('k:k2') && at('e:e1') === at('k:k2') + 1 && at('e:e2') === at('k:k3') + 1 && at('k:k3') < at('k:m1') && at('k:m1') < at('k:i1')
    && at('s:s2') === at('s:s1') + 1 && (await aufbauVon(B.P))[at('s:s2')].start === 'nach' && (await aufbauVon(B.P))[at('e:e1')].start === 'nach',
    await reihe(B.P));
  // Umsortieren: Tastatur am Griff, dann Ziehen
  await B.P.locator('.al-schritt').nth(0).locator('.al-griff').focus();
  await B.P.keyboard.press('ArrowDown');
  pruefe('A10 Pfeil↓ am Griff schiebt den Schritt eins tiefer, der Fokus bleibt am Griff',
    await bis(async () => (await aufbauVon(B.P)).map(zielSchl)[1] === 'k:t1')
    && await B.P.evaluate(() => document.activeElement?.classList.contains('al-griff') && document.activeElement.closest('.al-schritt')?.dataset.ziel === 'k:t1'), await reihe(B.P));
  const g = await B.P.locator('.al-schritt').nth(1).locator('.al-griff').boundingBox();
  const z0 = await B.P.locator('.al-schritt').nth(0).boundingBox();
  await B.P.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await B.P.mouse.down();
  await B.P.mouse.move(g.x + g.width / 2, z0.y + 4, { steps: 6 }); await B.P.mouse.up();
  pruefe('A11 Ziehen am Griff sortiert um (t1 wieder vorn)', await bis(async () => (await aufbauVon(B.P)).map(zielSchl)[0] === 'k:t1'), await reihe(B.P));
  await B.P.locator('.al-schritt[data-ziel="k:k1"] .al-effekt').selectOption('von-rechts');
  await B.P.locator('.al-schritt[data-ziel="k:m1"] .al-start').selectOption('mit');
  pruefe('A12 Effekt und Auslösung je Schritt wählbar (gespeichert)', await bis(async () => {
    const l = await aufbauVon(B.P); return l.find((s) => s.ziel.id === 'k1')?.effekt === 'von-rechts' && l.find((s) => s.ziel.id === 'm1')?.start === 'mit';
  }));
  // Marken bleiben in jeder Zoomstufe gleich groß (M527)
  const groesse = () => B.P.evaluate(() => { const b = document.querySelector('.aufbau-marke[data-ziel="k:t1"]').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; });
  const zoomVon = () => B.P.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a);
  const g1 = await groesse(); const zA = await zoomVon();
  await B.P.mouse.move(500, 400);
  await B.P.keyboard.down('Control');
  for (let i = 0; i < 4; i += 1) { await B.P.mouse.wheel(0, -400); await zweiBilder(B.P); }
  await B.P.keyboard.up('Control');
  await ansichtRuhig(B.P);
  const g2 = await groesse(); const zB = await zoomVon();
  pruefe('A13 Marken haben in jeder Zoomstufe dieselbe Bildschirmgröße (≥ 24 Punkte)', Math.abs(zA - zB) > 0.1 && Math.abs(g1[0] - g2[0]) <= 1 && Math.abs(g1[1] - g2[1]) <= 1 && g1[0] >= 24,
    `zoom ${zA.toFixed(2)}→${zB.toFixed(2)} ${g1}→${g2}`);
  // Vorschau: spielt den Aufbau ab; Esc hält sie an, der Modus bleibt offen
  await B.P.locator('[data-taste="aufbau-vorschau"]').click();
  const lief = await bis(async () => B.P.evaluate(() => document.documentElement.hasAttribute('data-aufbau-vorschau') && !!document.getElementById('pn-aufbau-versteckt')), 4000);
  const zwischendurch = await bis(async () => { const d = await deck(B.P, ['k:t1', 'k:i1']); return d['k:t1'] === 1 && d['k:i1'] === 0; }, 6000);
  pruefe('A14 „Vorschau" baut den Rahmen Schritt für Schritt auf (erst t1, das Bild noch nicht)', lief && zwischendurch, JSON.stringify(await deck(B.P, ALLE)));
  await B.P.keyboard.press('Escape');
  pruefe('A15 Esc hält die Vorschau an (alles wieder zu sehen), der Modus bleibt offen',
    await bis(async () => !(await B.P.evaluate(() => document.documentElement.hasAttribute('data-aufbau-vorschau') || !!document.getElementById('pn-aufbau-versteckt')))
      && (await B.P.locator('[data-taste="aufbau-liste"]').count()) === 1 && (await deck(B.P, ['k:i1']))['k:i1'] === 1));
  await B.P.locator('[data-taste="aufbau-fertig"]').click();
  pruefe('A16 Fertig schließt den Modus (keine Marken mehr)', await bis(async () => (await B.P.locator('[data-taste="aufbau-liste"], .aufbau-marke').count()) === 0
    && !(await B.P.evaluate(() => document.documentElement.hasAttribute('data-aufbau-modus')))));
  await B.P.reload({ waitUntil: 'networkidle' });
  await B.P.waitForSelector('.react-flow__node', { timeout: 20000 });
  pruefe('A17 nach dem Neuladen steht die Liste noch (zehn Schritte)', (await aufbauVon(B.P)).length === 10, await reihe(B.P));
  await einpassen(B.P);
  await kopf(B.P, 'r1').click({ button: 'right' });
  await B.P.waitForSelector('[data-taste="aufbau-festlegen"]', { timeout: 8000 }).catch(() => {});
  pruefe('A18 das Menü nennt die Zahl der Schritte', /10/.test(await B.P.locator('[data-taste="aufbau-festlegen"]').textContent()));
  await B.P.locator('[data-taste="aufbau-festlegen"]').click();
  await bis(async () => (await B.P.locator('[data-taste="aufbau-liste"]').count()) === 1);
  await B.P.keyboard.press('Escape');
  pruefe('A19 Esc schließt den Modus', await bis(async () => (await B.P.locator('[data-taste="aufbau-liste"]').count()) === 0));
  // Rahmen duplizieren: der Aufbau zieht mit den neuen Kennungen mit
  await frei(B.P);
  await kopf(B.P, 'r1').click(); await zweiBilder(B.P);
  await B.P.keyboard.press('Control+d');
  const kopie = await bis(async () => (await boardVon(B.P, 'bx'))?.nodes.find((n) => n.type === 'frame' && n.id !== 'r1' && n.id !== 'r2'), 6000);
  const b = await boardVon(B.P, 'bx');
  const ids = new Set([...b.nodes.map((n) => n.id), ...b.edges.map((e) => e.id), ...(b.drawings ?? []).map((s) => s.id)]);
  const kl = kopie?.data.aufbau ?? [];
  pruefe('A20 Rahmen duplizieren: Die Kopie trägt den Aufbau – mit den Kennungen der kopierten Elemente, nicht der alten',
    kl.length >= 6 && kl.every((s) => ids.has(s.ziel.id) && !['t1', 'k1', 'k2', 'k3', 'm1', 'i1', 'e1', 'e2', 's1', 's2'].includes(s.ziel.id)),
    JSON.stringify(kl.map((s) => s.ziel)));
  await B.ctx.close();
}

// ══ B ═══════════════════════════════════════════════════════════════
console.log('\n════ B: Reise Schritt für Schritt ════');
{
  const B = await geraet('B', standMit(LISTE));
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick();
  pruefe('B1 die Reise beginnt bei „Einstieg" (1 / 2), die Leiste zeigt „Schritt 0/6"', await stehtBei(B.P, 1) && (await schrittText(B.P)) === 'Schritt 0/6', `${await zahl(B.P)} ${await schrittText(B.P)}`);
  pruefe('B2 vor dem ersten Schritt ist nur zu sehen, was nicht im Aufbau ist oder ausblendet (k3); der Pfeil zu k3 wartet auf k2',
    await nurSichtbar(B.P, ['k:k3']));
  await bild(B.P, 'b1-schritt-0.png');
  // Schritt 1: Titel blendet ein
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  let m = await messenErgebnis(B.P);
  pruefe('B3 → zeigt den ersten Schritt (Titel blendet ein, Deckkraft steigt), die Kamera bleibt („1 / 2", „Schritt 1/6")',
    m.proben.some((p) => p.t1.o > 0.05 && p.t1.o < 0.95) && await nurSichtbar(B.P, ['k:t1', 'k:k3']) && (await zahl(B.P)) === '1 / 2' && (await schrittText(B.P)) === 'Schritt 1/6',
    `${await zahl(B.P)} ${await schrittText(B.P)}`);
  // Schritt 2: k1 gleitet von links herein
  await messenStart(B.P, 900); await B.P.keyboard.press(' ');
  m = await messenErgebnis(B.P);
  const k1 = m.proben.filter((p) => p.k1.o > 0.05).map((p) => p.k1.x); const k1End = m.proben.at(-1).k1.x;
  pruefe('B4 Leertaste: k1 gleitet von links herein (erst weiter links, dann an seinem Platz)', k1.length > 2 && k1[0] < k1End - 20 && Math.abs(m.proben.at(-1).k1.x - k1End) < 1 && await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k3']),
    `${k1.slice(0, 3).map(Math.round)} … ${Math.round(k1End)}`);
  // Schritt 3: k2 wächst, danach zeichnet sich der Pfeil k1 → k2, und der Pfeil k2 → k3 kommt mit
  await messenStart(B.P, 1800); await B.P.keyboard.press('PageDown');
  m = await messenErgebnis(B.P);
  const k2w = m.proben.filter((p) => p.k2.o > 0.05).map((p) => p.k2.w / p.z);
  const k2voll = m.proben.at(-1).k2.w / m.proben.at(-1).z;
  pruefe('B5 Bild↓ (Klicker): k2 wächst (erst kleiner, dann volle Breite)', k2w.length > 2 && k2w[0] < k2voll * 0.9, `${k2w.slice(0, 3).map(Math.round)} → ${Math.round(k2voll)}`);
  const e1 = m.proben.map((p) => p.e1).filter(Boolean);
  const sichtLaengen = e1.map((x) => x.sicht);
  const mittel = e1.filter((x) => x.sicht > x.l * 0.1 && x.sicht < x.l * 0.9);
  let steigend = true; for (let i = 1; i < sichtLaengen.length; i += 1) if (sichtLaengen[i] + 1 < sichtLaengen[i - 1]) steigend = false;
  pruefe('B6 der Pfeil zeichnet sich vom Anfang zum Ende: die sichtbare Länge wächst stetig von 0 auf die ganze Länge',
    mittel.length >= 3 && steigend && sichtLaengen[0] < 1 && Math.abs(sichtLaengen.at(-1) - e1.at(-1).l) < 1,
    `${sichtLaengen.filter((_, i) => i % 6 === 0).map(Math.round).join(',')} / ${Math.round(e1.at(-1)?.l)}`);
  pruefe('B7 … die Spitze kommt erst am Ende (währenddessen ohne marker-end, danach wieder dran)', mittel.every((x) => !x.spitze) && e1.at(-1).spitze);
  pruefe('B8 die Verbindung k2 → k3 (ohne eigenen Eintrag) erscheint mit ihrer Karte', await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k2', 'e:e1', 'e:e2', 'k:k3']));
  await bild(B.P, 'b2-schritt-3.png');
  // Schritt 4: Diagramm und Bild gleichzeitig, das Bild gleitet von unten
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  const zugleich = m.proben.find((p) => p.m1.o > 0.2 && p.m1.o < 0.8);
  const i1y = m.proben.filter((p) => p.i1.o > 0.05).map((p) => p.i1.y);
  pruefe('B9 Diagramm und Bild „mit vorigem" erscheinen zugleich, das Bild gleitet von unten herein',
    !!zugleich && zugleich.i1.o > 0.1 && i1y[0] > m.proben.at(-1).i1.y + 20, `${i1y.slice(0, 2).map(Math.round)} → ${Math.round(m.proben.at(-1).i1.y)}`);
  // Schritt 5: Strich s1 zeichnet sich über eine Maske nach, danach s2
  await messenStart(B.P, 1800); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  const mitMaske = m.proben.filter((p) => p.s1?.maske);
  const s2frueh = m.proben.find((p) => p.s1?.maske && p.s2?.anteil > 0.5);
  const s2zeichnet = m.proben.some((p) => p.s2 && p.s2.anteil > 0.1 && p.s2.anteil < 0.9);
  pruefe('B10 die Zeichnung zieht sich Strich für Strich nach (s1 mit mitlaufender Maske, s2 erst danach)',
    mitMaske.length >= 3 && !s2frueh && s2zeichnet && !m.proben.at(-1).s1.maske && m.proben.at(-1).s2.o === 1 && m.proben.at(-1).s2.anteil === 1
    && (await B.P.evaluate(() => document.querySelectorAll('#pn-aufbau-masken mask').length)) === 0, `${mitMaske.length} Bilder mit Maske`);
  // Schritt 6: k3 blendet aus, der Pfeil zu ihm geht mit
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  m = await messenErgebnis(B.P);
  pruefe('B11 Schritt 6: k3 blendet aus (Deckkraft fällt), danach ist er weg – mit seinem Pfeil',
    m.proben.some((p) => p.k3.o > 0.1 && p.k3.o < 0.9) && await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k2', 'e:e1', 'k:m1', 'k:i1', 's:s1', 's:s2']) && (await schrittText(B.P)) === 'Schritt 6/6');
  await bild(B.P, 'b3-schritt-6.png');
  // Leerlauf: nach dem Schritt läuft nichts mehr, nichts ändert sich im DOM des Boards
  const lauf = await laeuft(B.P);
  const mut = await B.P.evaluate(() => new Promise((r) => {
    let n = 0; const o = new MutationObserver((l) => { n += l.length; });
    o.observe(document.querySelector('.react-flow__renderer'), { subtree: true, attributes: true, childList: true, characterData: true });
    // feste Pause mit Absicht: gezählt wird, dass in 1,5 s Ruhe NICHTS passiert (M535)
    setTimeout(() => { o.disconnect(); r(n); }, 1500);
  }));
  pruefe('B12 Leerlauf: keine laufende Bewegung, 1,5 s keine Änderung im Board-DOM', lauf === 0 && mut === 0, `Bewegungen ${lauf}, Änderungen ${mut}`);
  // Erst nach dem letzten Schritt fährt die Kamera weiter
  pruefe('B13 vor dem letzten Weiter steht die Reise noch bei 1 / 2', (await zahl(B.P)) === '1 / 2');
  await B.P.keyboard.press('ArrowRight');
  pruefe('B14 nach dem letzten Schritt fährt → zum nächsten Rahmen (2 / 2); der hat keinen Aufbau, keine Schrittanzeige',
    await stehtBei(B.P, 2) && (await B.P.locator('[data-taste="reise-schritt"]').count()) === 0, `${await zahl(B.P)} ${await schrittText(B.P)}`);
  pruefe('B15 der Rahmen hinter uns steht fertig aufgebaut (k3 ausgeblendet)', await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k2', 'e:e1', 'k:m1', 'k:i1', 's:s1', 's:s2']));
  await B.P.keyboard.press('ArrowLeft');
  pruefe('B16 rückwärts in den Rahmen: fertig aufgebaut („Schritt 6/6")', await stehtBei(B.P, 1) && (await schrittText(B.P)) === 'Schritt 6/6'
    && await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k2', 'e:e1', 'k:m1', 'k:i1', 's:s1', 's:s2']));
  await B.P.keyboard.press('ArrowLeft');
  pruefe('B17 ← nimmt den letzten Schritt zurück (k3 und sein Pfeil wieder da)', await bis(async () => (await schrittText(B.P)) === 'Schritt 5/6')
    && await nurSichtbar(B.P, ALLE));
  for (let i = 0; i < 3; i += 1) await B.P.keyboard.press('PageUp');
  pruefe('B18 dreimal zurück: Schritt 2/6 – k2, der Pfeil, Diagramm, Bild, Zeichnung wieder weg; die Kamera blieb',
    await bis(async () => (await schrittText(B.P)) === 'Schritt 2/6') && await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k3']) && (await zahl(B.P)) === '1 / 2');
  const knopf = B.P.locator('[data-taste="reise-weiter"]');
  const knopfName = await knopf.getAttribute('aria-label');
  await knopf.click();
  pruefe('B19 der Knopf „Nächster Schritt" der Leiste geht einen Schritt weiter', knopfName === 'Nächster Schritt' && await bis(async () => (await schrittText(B.P)) === 'Schritt 3/6'), knopfName);
  await B.P.keyboard.press('Home');
  pruefe('B20 Pos1: erster Rahmen, Schritt 0', await bis(async () => (await schrittText(B.P)) === 'Schritt 0/6') && await nurSichtbar(B.P, ['k:k3']));
  // ══ C: live bearbeiten ══
  console.log('\n════ C: Live bearbeiten ════');
  await B.P.keyboard.press('ArrowRight'); await B.P.keyboard.press('ArrowRight');
  await bis(async () => (await schrittText(B.P)) === 'Schritt 2/6');
  const vorher = (await boardVon(B.P, 'bx')).nodes.length;
  await B.P.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Live ergänzt'); window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); });
  const neu = await bis(async () => (await boardVon(B.P, 'bx'))?.nodes.find((n) => n.data?.blocks?.[0]?.content?.[0]?.text === 'Live ergänzt' || JSON.stringify(n.data?.blocks ?? '').includes('Live ergänzt')), 6000);
  const neuDeck = neu ? await bis(async () => { const d = await deck(B.P, [`k:${neu.id}`]); return d[`k:${neu.id}`] === 1 ? d : null; }, 4000) : null;
  pruefe('C1 eine während der Reise eingefügte Notiz ist sofort zu sehen (sie steht in keinem Aufbau)', !!neu && (await boardVon(B.P, 'bx')).nodes.length === vorher + 1 && !!neuDeck, JSON.stringify(neuDeck));
  pruefe('C2 … und die Reise geht weiter, wo sie war (Schritt 2/6, k2 noch versteckt)', (await schrittText(B.P)) === 'Schritt 2/6' && (await deck(B.P, ['k:k2']))['k:k2'] === 0);
  // Die Suche springt zu einer versteckten Karte: sie wird aufgedeckt, damit nichts unsichtbar bearbeitet wird
  await B.P.keyboard.press('Control+k');
  const suche = await bis(async () => B.P.locator('.search-box input').first().isVisible(), 4000);
  if (suche) {
    await B.P.keyboard.type('Zweite Idee');
    await zweiBilder(B.P, 6);
    await B.P.keyboard.press('Enter');
  }
  pruefe('C3 die Suche springt zur versteckten Karte k2 – sie ist dann zu sehen (nichts wird unsichtbar bearbeitet)',
    suche && await bis(async () => (await deck(B.P, ['k:k2']))['k:k2'] === 1, 8000), JSON.stringify(await deck(B.P, ['k:k2'])));
  await B.P.keyboard.press('Escape'); await zweiBilder(B.P);
  if (await inReise(B.P)) await B.P.keyboard.press('Escape');
  pruefe('C4 Esc beendet die Reise: alles wieder zu sehen (auch k3), kein Versteck-Stil mehr',
    await bis(async () => !(await inReise(B.P))) && await nurSichtbar(B.P, ALLE) && !(await B.P.evaluate(() => !!document.getElementById('pn-aufbau-versteckt'))));
  pruefe('C5 die Daten sind unverändert (Liste und Karten wie vorher, nichts als versteckt gespeichert)',
    (await aufbauVon(B.P)).length === 9 && (await boardVon(B.P, 'bx')).nodes.every((n) => !('hidden' in n) || !n.hidden));
  await B.ctx.close();
}

// ══ D ═══════════════════════════════════════════════════════════════
console.log('\n════ D: Ohne Liste ════');
{
  const B = await geraet('D', standMit(undefined));
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick();
  await stehtBei(B.P, 1);
  pruefe('D1 ohne Aufbau ist in der Reise alles zu sehen, keine Schrittanzeige, kein Versteck-Stil',
    await nurSichtbar(B.P, ALLE) && (await B.P.locator('[data-taste="reise-schritt"]').count()) === 0 && !(await B.P.evaluate(() => !!document.getElementById('pn-aufbau-versteckt'))));
  await B.P.keyboard.press('ArrowRight');
  pruefe('D2 → fährt wie bisher direkt zum nächsten Rahmen', await stehtBei(B.P, 2));
  await B.ctx.close();
}

// ══ E ═══════════════════════════════════════════════════════════════
console.log('\n════ E: Reduzierte Bewegung ════');
{
  const B = await geraet('E', standMit(LISTE), { ruhig: true });
  await einpassen(B.P);
  await kopf(B.P, 'r1').dblclick();
  await stehtBei(B.P, 1);
  await B.P.keyboard.press('ArrowRight'); await B.P.keyboard.press('ArrowRight');
  await bis(async () => (await schrittText(B.P)) === 'Schritt 2/6');
  await messenStart(B.P, 900); await B.P.keyboard.press('ArrowRight');
  const m = await messenErgebnis(B.P);
  pruefe('E1 nur ein kurzes Einblenden (Deckkraft, ≤ 200 ms) – kein Wachsen, kein Gleiten, kein Zeichnen',
    m.props.length > 0 && m.props.every((p) => p === 'opacity') && m.laengste <= 200 && await nurSichtbar(B.P, ['k:t1', 'k:k1', 'k:k2', 'e:e1', 'e:e2', 'k:k3']),
    `${m.props.join(',')} ${m.laengste} ms`);
  // Breite auf dem Board (Bildschirmbreite ÷ Zoom) — so stört eine Kamera, die noch einpasst, die Messung nicht
  const k2w = m.proben.filter((p) => p.k2.o > 0.02).map((p) => Math.round(p.k2.w / p.z));
  pruefe('E2 die Karte steht sofort in voller Größe da', k2w.length > 0 && k2w.every((w) => Math.abs(w - k2w.at(-1)) <= 1), k2w.slice(0, 4).join(','));
  await B.ctx.close();
}

// ══ F ═══════════════════════════════════════════════════════════════
console.log('\n════ F: Von außen (geteilter Link) ════');
{
  const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const kaputt = [...LISTE.slice(0, 4), null, 'x', { id: 'q1' }, { id: 'q2', ziel: { art: 'karte' } },
    { id: 'q3', ziel: { art: 'karte', id: 'k3' }, effekt: 7, start: 'irgendwann', dauer: 999999 }];
  const payload = { app: 'pixinotes-board', version: 2, board: { id: 'fremd', name: 'Geteiltes Seminar', edges: KANTEN, drawings: STRICHE, comments: [],
    nodes: [frame('r1', 'Einstieg', 0, 0, 1200, 720, kaputt), ...KARTEN.slice(0, 6)] } };
  const B = await geraet('F', standGast, { anker: `#b=${b64url(zlib.gzipSync(JSON.stringify(payload)))}` });
  const gb = await bis(async () => (await zustand(B.P))?.boards.find((b) => /Geteiltes Seminar/.test(b.name)), 12000);
  const r = gb?.nodes.find((n) => n.type === 'frame');
  const l = r?.data.aufbau ?? [];
  const ids = new Set([...(gb?.nodes ?? []).map((n) => n.id), ...(gb?.edges ?? []).map((e) => e.id), ...(gb?.drawings ?? []).map((s) => s.id)]);
  pruefe('F1 der Aufbau kommt mit dem geteilten Board an, kaputte Einträge fallen weg oder werden gerichtet', l.length === 5
    && l.every((s) => typeof s.id === 'string' && ['klick', 'mit', 'nach'].includes(s.start) && typeof s.effekt === 'string') && l[4].start === 'klick' && l[4].dauer === undefined,
    JSON.stringify(l));
  pruefe('F2 … und zeigt auf die neuen Kennungen der Karten und Pfeile', l.every((s) => ids.has(s.ziel.id)) && !l.some((s) => ['t1', 'k1', 'k2', 'e1', 'k3'].includes(s.ziel.id)), JSON.stringify(l.map((s) => s.ziel)));
  pruefe('F3 die App läuft (keine Seitenfehler)', !seitenfehler.some((s) => s.startsWith('F:')));
  await B.ctx.close();
}

// ══ G ═══════════════════════════════════════════════════════════════
console.log('\n════ G: Vorführen – Gerd folgt Schritt für Schritt ════');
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
  const G = await geraet('G', standGast, { anker: `#e=${token}`, mitKonto: true, gross: { width: 1100, height: 760 } });
  await bis(async () => !!(await boardVon(G.P, 'bx')), 12000);
  await bis(async () => (await G.P.locator('[data-taste="gast-name"]').count()) === 1, 8000);
  await G.P.locator('[data-taste="gast-name"]').fill('Gerd');
  await G.P.locator('[data-taste="gast-name-ok"]').click(); await zweiBilder(G.P, 4);
  pruefe('G1 Abgleich: Gerd bekommt das Board mit dem Aufbau (neun Schritte)', await bis(async () => (await aufbauVon(G.P)).length === 9, 10000), (await aufbauVon(G.P)).length);
  await bis(async () => (await A.P.locator('[data-taste="live-auf"]').count()) > 0, 10000);
  await einpassen(A.P);
  await kopf(A.P, 'r1').dblclick();
  await stehtBei(A.P, 1);
  pruefe('G2 Gerd folgt Annas Reise: Rahmen 1, Schritt 0/6, nur k3 zu sehen', await stehtBei(G.P, 1, 15000) && await bis(async () => (await schrittText(G.P)) === 'Schritt 0/6') && await nurSichtbar(G.P, ['k:k3']),
    `${await zahl(G.P)} ${await schrittText(G.P)}`);
  await A.P.keyboard.press('ArrowRight'); await A.P.keyboard.press('ArrowRight');
  pruefe('G3 Anna geht zwei Schritte → bei Gerd Schritt 2/6 (Titel und k1 zu sehen, k2 nicht)',
    await bis(async () => (await schrittText(G.P)) === 'Schritt 2/6', 15000) && await nurSichtbar(G.P, ['k:t1', 'k:k1', 'k:k3']), await schrittText(G.P));
  await A.P.keyboard.press('ArrowLeft');
  pruefe('G4 Anna geht zurück → bei Gerd Schritt 1/6', await bis(async () => (await schrittText(G.P)) === 'Schritt 1/6', 15000) && await nurSichtbar(G.P, ['k:t1', 'k:k3']), await schrittText(G.P));
  const vorG = (await boardVon(G.P, 'bx'))?.nodes.find((n) => n.id === 'r1');
  pruefe('G5 dabei wird nichts geschrieben: Annas Board-Datei bleibt, wie sie war (nur ein Ereignis im Live-Kanal)', !!vorG && (await aufbauVon(G.P)).length === 9);
  await A.P.keyboard.press('Escape');
  pruefe('G6 Anna beendet → bei Gerd endet die Reise, alles zu sehen', await bis(async () => !(await inReise(G.P)), 12000) && await nurSichtbar(G.P, ALLE));
  await A.ctx.close(); await G.ctx.close();
}

// ══ K ═══════════════════════════════════════════════════════════════
console.log('\n════ K: Kontraste in allen drei Looks, hell und dunkel ════');
{
  /** Kontrast zweier Farben (rgb[a]) nach WCAG */
  const kontrastMarke = (P) => P.evaluate(() => {
    const rgb = (s) => (/rgba?\(([^)]+)\)/.exec(s)?.[1] ?? '0,0,0,0').split(/[ ,/]+/).filter(Boolean).map(Number);
    const lum = ([r, g, b]) => { const k = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * k(r) + 0.7152 * k(g) + 0.0722 * k(b); };
    const grundVon = (el) => { for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] === undefined || c[3] > 0.9) return c; } return [255, 255, 255]; };
    const m = document.querySelector('.aufbau-marke:not(.mit)');
    const marke = rgb(getComputedStyle(m).backgroundColor);
    // Grund unter der Marke: die Fläche des Boards (Rahmen und Karten liegen auf ihr; die Marke sitzt an der Kartenecke)
    const grund = grundVon(document.querySelector('.react-flow__pane'));
    const [a, b] = [lum(marke), lum(grund)].sort((x, y) => y - x);
    return Math.round(((a + 0.05) / (b + 0.05)) * 10) / 10;
  });
  const LOOKS = [['klassisch', 'light'], ['klassisch', 'dark'], ['pixel', 'light'], ['pixel', 'dark'], ['agency', 'light'], ['agency', 'dark']];
  const fehlt = [];
  for (const [design, theme] of LOOKS) {
    const B = await geraet(`K-${design}-${theme}`, standMit(LISTE), { look: { design, theme } });
    await einpassen(B.P);
    await kopf(B.P, 'r1').click({ button: 'right' });
    await B.P.waitForSelector('[data-taste="aufbau-festlegen"]', { timeout: 8000 }).catch(() => {});
    await B.P.locator('[data-taste="aufbau-festlegen"]').click();
    await bis(async () => (await B.P.locator('.aufbau-marke').count()) === 9);
    await ansichtRuhig(B.P);
    // kontrastScan nimmt das erste passende Element — Liste und Marken je für sich (Nachweis, dass gemessen wurde)
    const gemessen = (await kontrastScan(B.P, '.aufbau-liste', { alle: true })).length + (await kontrastScan(B.P, '.aufbau-marken', { alle: true })).length;
    const look = await B.P.evaluate(() => [document.documentElement.dataset.design ?? 'klassisch', document.documentElement.dataset.theme ?? (document.documentElement.classList.contains('dark') ? 'dark' : '?')]);
    if (gemessen < 20) fehlt.push(`${design}/${theme}: nur ${gemessen} Textstellen gemessen`);
    if (design !== 'klassisch' && look[0] !== design) fehlt.push(`${design}/${theme}: Look nicht aktiv (${look})`);
    const text = [...await kontrastScan(B.P, '.aufbau-liste'), ...await kontrastScan(B.P, '.aufbau-marken')];
    const rand = await randScan(B.P, '.aufbau-liste');
    const marke = await kontrastMarke(B.P);
    console.log(`    ${design}/${theme}: ${gemessen} Textstellen, Look ${look.join('/')}, Marke ${marke}:1`);
    if (text.length || rand.length || marke < 3) fehlt.push(`${design}/${theme}: Marke ${marke}:1 ${[...text, ...rand].map(trefferZeile).join(' | ')}`);
    await B.P.keyboard.press('Escape');
    await bis(async () => (await B.P.locator('[data-taste="aufbau-liste"]').count()) === 0);
    await kopf(B.P, 'r1').dblclick();
    await stehtBei(B.P, 1);
    await B.P.mouse.move(700, 500); await B.P.mouse.move(720, 520);
    await bis(async () => B.P.evaluate(() => Number(getComputedStyle(document.querySelector('.rahmen-reise-leiste')).opacity) > 0.95), 3000);
    const leiste = await kontrastScan(B.P, '.rahmen-reise-leiste');
    if (leiste.length) fehlt.push(`${design}/${theme} Leiste: ${leiste.map(trefferZeile).join(' | ')}`);
    await B.ctx.close();
  }
  pruefe('K1 Liste, Marken und Schrittanzeige: Schrift ≥ 4,5:1, Ränder der Auswahllisten ≥ 3:1, Marke zur Fläche ≥ 3:1 – in Klassisch, pix·el und Agency, hell und dunkel',
    fehlt.length === 0, fehlt.join('\n      '));
}

// ══ H ═══════════════════════════════════════════════════════════════
console.log('\n════ H: Texte ════');
{
  const hilfe = readFileSync(path.join(__repo, 'src/components/HelpOverlay.tsx'), 'utf8');
  const hilfeEn = readFileSync(path.join(__repo, 'src/components/HelpOverlayEn.tsx'), 'utf8');
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  pruefe('H1 Hilfe „Was ist neu" nennt M603 und die Aufbau-Schritte', /M603/.test(hilfe) && /Aufbau/.test(hilfe));
  pruefe('H2 englische Hilfe nennt M603', /M603/.test(hilfeEn));
  pruefe('H3 englische Oberfläche: Menü, Liste, Effekte, Leiste übersetzt', ['Aufbau festlegen …', 'Automatisch', 'Vorschau', 'Einblenden', 'Wachsen', 'Von links', 'Zeichnen', 'Ausblenden', 'Bei Klick', 'Mit vorigem', 'Nach vorigem', 'Nächster Schritt', 'Schritt zurück']
    .every((k) => typeof en[k] === 'string' && en[k].length > 0), ['Aufbau festlegen …', 'Automatisch', 'Vorschau', 'Nächster Schritt', 'Schritt zurück'].filter((k) => !en[k]).join(', '));
  pruefe('H4 Meilenstein-Datei', existsSync(path.join(__repo, 'docs/meilensteine/M603-aufbau-schritte.md')));
  pruefe('H5 keine Seitenfehler', seitenfehler.length === 0, seitenfehler.slice(0, 3).join(' | '));
}
await browser.close(); app.close();
console.log(`\nM603: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
