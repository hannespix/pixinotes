/**
 * M568 — Bilder und Dateien über die MCP-Schnittstelle: Ein verbundenes KI-Programm legt sie als Karten auf ein Board
 * (lokal über stdio und von außen über die Edge Function).
 *
 * Gewünscht: „Baue ein PixiNotes-Werkzeug, das das Hochladen von Bildern und Dateien erlaubt – per MCP von Claude."
 * Ein KI-Programm kann nur übergeben, was es selbst als Argument schreibt. Darum mehrere Wege zum Inhalt:
 * Text (SVG, CSV …), Base64 (klein), Adresse (der Server holt), Upload in zwei Schritten (einmalige Adresse des
 * Dateispeichers + curl), lokal ein Pfad aus freigegebenen Ordnern.
 *
 * Gegen die Produktion läuft hier NICHTS, ins Internet geht NICHTS. Supabase ist als echter HTTP-Server nachgebaut
 * (Gerüst aus m566, dazu die signierte Upload-Adresse des Dateispeichers), das Internet als eingesetztes `fetch`.
 * Gesprochen wird mit dem OFFIZIELLEN MCP-Client.
 *
 *   U  Der Prüfkern für sich: gesperrte Adressen (IPv4, IPv6, Namen), SVG, Dateinamen, Maße, das Holen
 *      (Zeitlimit, Größe beim Lesen, Weiterleitungen, was mitreist).
 *   A  Die Schnittstelle (Kern der Edge Function, Konto): jeder Weg legt die richtige Karte an; wo Bild und Datei
 *      liegen; Ablehnungen; der Upload in zwei Schritten mit echtem curl; Lesen ohne Binärinhalt; Wiederholung nach
 *      gleichzeitigem Schreiben; zwei Nutzer; nichts Geheimes im Protokoll.
 *   B  Mit der offenen App (Konto): Das Bild ist zu sehen (Maße, Farbe), die Datei-Karte zeigt und lädt den Inhalt
 *      herunter; die App löscht nichts davon beim eigenen Speichern; ein zweites Gerät bekommt alles.
 *   C  Der lokale Server (stdio) mit Sync-Ordner: Beipack; Pfad nur aus freigegebenen Ordnern.
 *   G  Quellen: keine Migration, kein Verwaltungs-Schlüssel, Sandbox unverändert, eine Quelle für beide Server, Doku.
 *
 * Aufruf: `node pruefungen/m568-mcp-hochladen.mjs [Abschnitt …]`; `M568_BILDER=<Ordner>` legt Bildschirmfotos ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M568_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5568 + Number(process.env.PN_PORT_VERSATZ || 0);
const SB_PORT = 7568 + Number(process.env.PN_PORT_VERSATZ || 0);   // 6568 läge im Bereich, den fetch sperrt („bad port")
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
const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads';

// ══ Probe-Dateien — alle hier erzeugt, nichts Fremdes, nichts Persönliches ═════════════════════════════
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Ein PNG (RGB) aus einer Farbfunktion */
function png(w, h, farbe) {
  const roh = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const [r, g, b] = farbe(x, y); const i = y * (w * 3 + 1) + 1 + x * 3; roh[i] = r; roh[i + 1] = g; roh[i + 2] = b; }
  const stueck = (typ, daten) => { const kopf = Buffer.alloc(4); kopf.writeUInt32BE(daten.length); const td = Buffer.concat([Buffer.from(typ, 'latin1'), daten]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([kopf, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), stueck('IHDR', ihdr), stueck('IDAT', zlib.deflateSync(roh)), stueck('IEND', Buffer.alloc(0))]);
}
/** Rauschen aus einer festen Folge — lässt sich nicht zusammenpressen, das PNG wird so groß wie seine Bildpunkte */
const rauschen = (saat) => { let z = saat >>> 0; return () => { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; return [(z >>> 8) & 0xff, (z >>> 16) & 0xff, (z >>> 24) & 0xff]; }; };
const PNG_KLEIN = png(120, 80, () => [0, 80, 200]);                       // blau, 120×80
const PNG_GROSS = png(400, 400, rauschen(7));                             // ~480 KB: zu groß zum Einbetten
const PNG_FOTO = png(640, 360, (x) => (x < 320 ? [0, 150, 60] : rauschen(x)()));   // „Foto" von einer Adresse
/** Ein einseitiges PDF (300×200 Punkte), das pdf.js lesen kann */
function pdf(zeile) {
  const inhalt = `BT /F1 18 Tf 20 100 Td (${zeile}) Tj ET`;
  const objekte = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let aus = '%PDF-1.4\n'; const ab = [];
  objekte.forEach((o, i) => { ab.push(aus.length); aus += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = aus.length;
  aus += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n${ab.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(aus, 'latin1');
}
const PDF = pdf('Angebot 4711');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#d40000"/><circle cx="200" cy="150" r="60" fill="#ffd400"/><text x="200" y="285" text-anchor="middle" font-size="20" fill="#ffffff">Größe: Übersicht</text></svg>';
const CSV = 'Monat;Umsatz;Bemerkung\nJänner;1200;gut\nFebruar;980;mäßig – „Sturm"\nMärz;1430;sehr gut\n';
const b64 = (buf) => Buffer.from(buf).toString('base64');
const ausDataUrl = (u) => Buffer.from(String(u).slice(String(u).indexOf(',') + 1), 'base64');

// ══ Der Kern: gebaut wie für die Edge Function; der Prüfkern und der lokale Server je als eine Datei ═════
execFileSync(process.execPath, [path.join(__repo, 'werkzeug', 'mcp-fern-bauen.mjs')], { cwd: __repo, stdio: 'ignore' });
const KERN_DATEI = path.join(__repo, 'supabase', 'functions', 'pixinotes-mcp', 'kern.js');
const { httpKern } = await import(`${new URL(`file://${KERN_DATEI}`).href}?t=${Date.now()}`);
const { build } = await import('esbuild');
const PRUEFKERN = path.join(os.tmpdir(), `pn-m568-kern-${process.pid}.mjs`);
await build({ entryPoints: [path.join(__repo, 'mcp', 'hochladen.ts')], outfile: PRUEFKERN, bundle: true, platform: 'neutral', format: 'esm', logLevel: 'error' });
const kernTeile = await import(new URL(`file://${PRUEFKERN}`).href);
const LOKAL = path.join(os.tmpdir(), `pn-m568-${process.pid}.mjs`);
if (will('C')) {
  // in eine eigene Datei bauen — release/pixinotes-mcp.mjs baut der Workflow, die Prüfreihe fasst sie nicht an
  const { importMetaEnv, umlenken } = await import('../werkzeug/mcp-gemeinsam.mjs');
  const banner = /const banner = `([\s\S]*?)`;/.exec(lies('werkzeug/mcp-bauen.mjs'))?.[1] ?? '';
  await build({ entryPoints: [path.join(__repo, 'mcp', 'server.ts')], outfile: LOKAL, bundle: true, platform: 'node', format: 'esm', target: 'node18', plugins: [umlenken], banner: { js: banner }, define: { 'import.meta.env': importMetaEnv }, logLevel: 'error', legalComments: 'none' });
}

// ══ Das nachgestellte Internet: was der Server „holt" ══════════════════════════════════════════════════
// Die Namen sehen öffentlich aus (Endungen wie .test sperrt der Server von sich aus); aufgelöst werden sie hier.
const NAMEN = {
  'bilder.pixinotes-pruefung.de': ['93.184.216.34'],
  'weiter.pixinotes-pruefung.de': ['93.184.216.34', '2606:2800:220:1:248:1893:25c8:1946'],
  'intern.pixinotes-pruefung.de': ['10.0.0.5'],                 // öffentlicher Name, privates Ziel
  'halb.pixinotes-pruefung.de': ['93.184.216.34', 'fd00::17'],   // eine der Adressen ist privat
};
const aufgeloest = [];
const aufloesen = async (host) => { aufgeloest.push(host); if (!NAMEN[host]) throw new Error('NXDOMAIN'); return NAMEN[host]; };
/** Jede Anfrage ins „Internet": { url, kopf, credentials, redirect } */
const netzAnfragen = [];
const netz = { gezogen: 0 };
const antwort = (daten, typ, kopf = {}) => new Response(daten, { status: 200, headers: { 'content-type': typ, ...kopf } });
const weiter = (ziel, status = 302) => new Response(null, { status, headers: { location: ziel } });
const netzFetch = async (u, init = {}) => {
  const url = new URL(String(u));
  netzAnfragen.push({ url: url.href, kopf: Object.fromEntries(new Headers(init.headers ?? {})), credentials: init.credentials, redirect: init.redirect });
  const p = url.pathname;
  if (url.hostname === 'bilder.pixinotes-pruefung.de') {
    if (p === '/fotos/haus.png') return antwort(PNG_FOTO, 'image/png', { 'content-length': String(PNG_FOTO.length) });
    if (p === '/gross.png') return antwort(PNG_GROSS, 'image/png');
    if (p === '/dokument') return antwort(PDF, 'application/pdf; qs=1');
    if (p === '/seite') return antwort('<!doctype html><title>Startseite</title>', 'text/html; charset=utf-8');
    if (p === '/falsch.png') return antwort('<html>kein Bild</html>', 'image/png');
    if (p === '/programm.exe') return antwort(Buffer.from('MZ\x90\x00'), 'application/octet-stream');
    if (p === '/weg.png') return new Response('nicht da', { status: 404 });
    if (p === '/riesig.zip') return new Response('PK\x03\x04', { status: 200, headers: { 'content-type': 'application/zip', 'content-length': String(30 * 1024 * 1024) } });
    if (p === '/endlos.zip') {
      // ohne Längenangabe, hört nie auf — der Server muss beim Lesen abbrechen
      let erster = true;
      return new Response(new ReadableStream({ pull(c) { const teil = new Uint8Array(256 * 1024); if (erster) { teil.set([0x50, 0x4b, 0x03, 0x04]); erster = false; } netz.gezogen += teil.byteLength; c.enqueue(teil); } }), { status: 200, headers: { 'content-type': 'application/zip' } });
    }
    if (p === '/haengt.png') return new Promise((_, nein) => { init.signal?.addEventListener('abort', () => nein(new DOMException('abgebrochen', 'AbortError'))); });
  }
  if (url.hostname === 'weiter.pixinotes-pruefung.de') {
    if (p === '/gut') return weiter('https://bilder.pixinotes-pruefung.de/fotos/haus.png');
    if (p === '/relativ') return weiter('/gut', 307);
    if (p === '/zu-privat') return weiter('https://192.168.1.10/geheim.png');
    if (p === '/zu-meta') return weiter('https://169.254.169.254/latest/meta-data/x.png');
    if (p === '/zu-http') return weiter('http://bilder.pixinotes-pruefung.de/fotos/haus.png');
    if (p === '/zu-intern') return weiter('https://intern.pixinotes-pruefung.de/a.png');
    if (p === '/zu-lokal') return weiter('https://localhost/a.png');
    const kette = /^\/kette\/(\d+)$/.exec(p);
    if (kette) return weiter(`/kette/${Number(kette[1]) + 1}`);
  }
  return new Response('unbekannt', { status: 404 });
};

// ══ Nachgebautes Supabase: Anmeldung, konto_dateien, konto_schreiben, Dateispeicher, Edge Function ═════════════
const sb = {
  nutzer: new Map(),      // email → { id, email, passwort }
  tokens: new Map(),      // token → { uid, bis }
  refresh: new Map(),
  zeilen: new Map(),      // `${uid}/${name}` → Zeile
  objekte: new Map(),     // `${uid}/${name}` → { body: Buffer, mime, am, groesse? }   (Dateispeicher, Bucket „pixinotes")
  uploads: new Map(),     // Token einer signierten Upload-Adresse → { schluessel, bis }
  sockets: [],
  n: 0,
};
/** Jede Anfrage an den nachgebauten Dienst: { von: 'mcp' | 'app' | 'ki' | 'curl', m, pfad, status } */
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
const serverKarte = (uid, kid) => serverBoards(uid).flatMap((b) => b.nodes).find((n) => n.id === kid);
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
/** Was der Kern meldet (abgelehnte Anfragen) und was er sonst auf die Konsole schreibt */
const gemeldet = [];
const konsole = [];
for (const art of ['warn', 'error', 'info']) { const echt = console[art]; console[art] = (...a) => { konsole.push(a.map(String).join(' ')); echt(...a); }; }
const kern = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch, melden: (z) => gemeldet.push(z), holen: netzFetch, aufloesen });

const sbServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, SB_URL);
  const m = req.method;
  const pfad = decodeURIComponent(url.pathname);
  const von = req.headers['x-von'] === 'mcp' ? 'mcp' : /^curl\//.test(req.headers['user-agent'] ?? '') || req.headers['x-von'] === 'curl' ? 'curl' : 'app';
  const teile = []; for await (const t of req) teile.push(t);
  const roh = Buffer.concat(teile);
  const body = () => { try { return JSON.parse(roh.toString('utf8') || '{}'); } catch { return {}; } };
  const sende = (status, obj, kopf = {}) => {
    protokoll.push({ von, m, pfad, status, suche: url.search, kopf: req.headers });
    const daten = obj === undefined ? '' : Buffer.isBuffer(obj) ? obj : typeof obj === 'string' ? obj : JSON.stringify(obj);
    res.writeHead(status, { ...CORS, ...(daten.length && !Buffer.isBuffer(obj) ? { 'content-type': 'application/json' } : {}), ...kopf });
    res.end(daten);
  };
  try {
    // ---- Die Edge Function ----
    if (pfad.startsWith('/functions/v1/pixinotes-mcp')) {
      const anfrage = new Request(`${SB_URL}${req.url}`, { method: m, headers: req.headers, body: m === 'GET' || m === 'HEAD' ? undefined : roh });
      const erg = await kern(anfrage);
      protokoll.push({ von: 'ki', m, pfad, status: erg.status, suche: url.search });
      res.writeHead(erg.status, Object.fromEntries(erg.headers));
      return res.end(Buffer.from(await erg.arrayBuffer()));
    }
    if (m === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

    // ---- Dateispeicher: Hochladen an eine signierte Adresse — OHNE Anmeldung, das Token in der Adresse genügt ----
    // (so beschreibt es der Dienst: gilt zwei Stunden, für genau diesen Platz; liegt dort schon etwas, wird ohne
    //  „x-upsert" abgewiesen)
    let t = /^\/storage\/v1\/object\/upload\/sign\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'PUT') {
      const u = sb.uploads.get(url.searchParams.get('token') ?? '');
      if (!u || u.schluessel !== t[1] || u.bis < Date.now()) return sende(400, { statusCode: '400', error: 'InvalidSignature', message: 'Invalid signature' });
      if (sb.objekte.has(u.schluessel) && req.headers['x-upsert'] !== 'true') return sende(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      if (roh.length > 50 * 1024 * 1024) return sende(400, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
      sb.objekte.set(u.schluessel, { body: roh, mime: req.headers['content-type'] ?? 'application/octet-stream', am: Date.now() });
      return sende(200, { Key: `pixinotes/${u.schluessel}` });
    }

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
    // Eine signierte Upload-Adresse ausstellen: nur, wo der Nutzer anlegen darf (die Regel „eigene Dateien anlegen")
    if (t && m === 'POST') {
      if (!t[1].startsWith(`${uid}/`)) return sende(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      const marke = `sig-${randomUUID()}-${++sb.n}`;
      sb.uploads.set(marke, { schluessel: t[1], bis: Date.now() + 2 * 3600 * 1000 });
      return sende(200, { url: `/object/upload/sign/pixinotes/${t[1].split('/').map(encodeURIComponent).join('/')}?token=${marke}`, token: marke });
    }
    t = /^\/storage\/v1\/object\/info\/authenticated\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'GET') { const o = sb.objekte.get(t[1]); return o && t[1].startsWith(`${uid}/`) ? sende(200, { name: t[1], size: o.groesse ?? o.body.length, content_type: o.mime }) : sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); }
    t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/([^/]+)\/(.+)$/.exec(pfad);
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
        if (!o) return sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        const bereich = /^bytes=(\d+)-(\d+)?$/.exec(req.headers.range ?? '');
        if (bereich) {
          const ab = Number(bereich[1]); const bis = Math.min(o.body.length - 1, bereich[2] === undefined ? o.body.length - 1 : Number(bereich[2]));
          return sende(206, o.body.subarray(ab, bis + 1), { 'content-type': o.mime, 'content-range': `bytes ${ab}-${bis}/${o.groesse ?? o.body.length}` });
        }
        return sende(200, o.body, { 'content-type': o.mime });
      }
      if (m === 'DELETE') { sb.objekte.delete(schluessel); return sende(200, {}); }
    }
    if (pfad === '/storage/v1/object/list/pixinotes' && m === 'POST') {
      const pre = `${String(body().prefix ?? '').replace(/\/$/, '')}/`;
      if (!pre.startsWith(`${uid}/`)) return sende(200, []);
      return sende(200, [...sb.objekte.entries()].filter(([k]) => k.startsWith(pre)).map(([k, o]) => ({ name: k.slice(pre.length), id: `o-${k}`, updated_at: new Date(o.am).toISOString(), created_at: new Date(o.am).toISOString(), metadata: { size: o.body.length } })));
    }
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
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }[path.extname(f)] ?? 'application/octet-stream' });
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
/** Die Kennung der neuen Karte aus der Antwort des Werkzeugs („… liegt als Bild-Karte [id] auf dem Board.") */
const neueKarte = (text) => /liegt als [^[\n]*\[([^\]]+)\]/.exec(text)?.[1] ?? '';
const hoch = (c, args) => ruf(c, 'pixinotes_hochladen', args);
/** Die Antwort auf „upload_anfordern" zerlegen */
const anforderung = (text) => ({ id: /^Kennung: (\S+)$/m.exec(text)?.[1] ?? '', befehl: /^curl .+$/m.exec(text)?.[0] ?? '', adresse: /"(http[^"]+token=[^"]+)"/.exec(text)?.[1] ?? '' });
/** Den Befehl aus der Antwort ausführen, wie ihn ein Mensch (oder Claude Code) in der Befehlszeile ausführt */
const curlDa = (() => { try { execFileSync('curl', ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
async function befehlAusfuehren(befehl, ordner) {
  if (curlDa) {
    // nicht blockierend: Der nachgebaute Dateispeicher läuft in diesem Prozess und muss dem Befehl antworten können
    return new Promise((fertig) => {
      execFile('bash', ['-c', befehl], { cwd: ordner, env: { ...process.env, NO_PROXY: 'localhost,127.0.0.1', no_proxy: 'localhost,127.0.0.1' }, timeout: 30000 },
        (fehler, _aus, err) => fertig(fehler ? { ok: false, mit: 'curl', grund: String(err || fehler.message).replace(/token=\S+/g, 'token=…').slice(0, 200) } : { ok: true, mit: 'curl' }));
    });
  }
  // ohne curl auf der Maschine: dieselbe Anfrage von Hand (PUT, Typ wie im Befehl)
  const datei = /-T "([^"]+)"/.exec(befehl)?.[1]; const typ = /-H "Content-Type: ([^"]+)"/.exec(befehl)?.[1]; const adresse = /"(http[^"]+)"$/.exec(befehl)?.[1];
  const r = await fetch(adresse, { method: 'PUT', headers: { ...(typ ? { 'content-type': typ } : {}), 'x-von': 'curl' }, body: readFileSync(path.join(ordner, datei)) });
  return { ok: r.ok, mit: 'fetch', grund: String(r.status) };
}

// ══ U: Der Prüfkern ════════════════════════════════════════════════════
if (will('U')) {
  console.log('\n════ U: Der Prüfkern – gesperrte Adressen, SVG, Namen, Maße, das Holen ════');
  const { ipGesperrt, adressePruefen, svgPruefen, dateiNameSaeubern, bildMasse, adresseHolen, typVon, b64ZuBytes, inhaltPruefen } = kernTeile;
  const privat = ['127.0.0.1', '127.9.9.9', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.255.1', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '192.0.2.5', '198.18.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:c0a8:0101', '64:ff9b::a00:1', '2001:db8::1', '2002:c0a8:0101::1', 'kein-ip', '999.1.1.1'];
  const oeffentlich = ['93.184.216.34', '8.8.8.8', '1.1.1.1', '172.32.0.1', '172.15.0.1', '192.169.0.1', '100.63.0.1', '2606:2800:220:1:248:1893:25c8:1946', '2a00:1450:4001:81b::200e', '::ffff:8.8.8.8', '64:ff9b::808:808'];
  pruefe(`U1 gesperrt: dieser Rechner, private Netze, Link-Local (auch die Metadaten-Adresse), Netze hinter dem Anbieter, Multicast, Dokumentation – IPv4, IPv6 und IPv4 in IPv6 (${privat.length} Fälle)`, privat.every((ip) => ipGesperrt(ip) === true), privat.filter((ip) => !ipGesperrt(ip)));
  pruefe(`U2 … öffentliche Adressen bleiben frei, auch knapp neben den privaten Bereichen (${oeffentlich.length} Fälle)`, oeffentlich.every((ip) => ipGesperrt(ip) === false), oeffentlich.filter((ip) => ipGesperrt(ip)));
  const neinAdr = ['http://bilder.pixinotes-pruefung.de/a.png', 'ftp://bilder.pixinotes-pruefung.de/a.png', 'file:///etc/passwd', 'data:image/png;base64,AAAA', 'https://127.0.0.1/a.png', 'https://2130706433/a.png', 'https://0x7f.1/a.png', 'https://0177.0.0.1/a.png',
    'https://[::1]/a.png', 'https://[::ffff:10.0.0.1]/a.png', 'https://[fe80::1]/a.png', 'https://192.168.1.1/a.png', 'https://169.254.169.254/latest', 'https://localhost/a.png', 'https://LOCALHOST./a.png', 'https://drucker/a.png', 'https://nas.local/a.png',
    'https://dienst.internal/a.png', 'https://x.home.arpa/a.png', 'https://nutzer:passwort@bilder.pixinotes-pruefung.de/a.png', 'https://bilder.pixinotes-pruefung.de:8443/a.png', 'https://bilder.pixinotes-pruefung.de:22/a.png', 'kein link', '', 42];
  const jaAdr = ['https://bilder.pixinotes-pruefung.de/a.png', 'https://bilder.pixinotes-pruefung.de:443/a.png', 'HTTPS://Bilder.Pixinotes-Pruefung.de/a.png?x=1#y', 'https://93.184.216.34/a.png', 'https://[2606:2800:220:1:248:1893:25c8:1946]/a.png'];
  pruefe(`U3 Adressen: nur https, kein Zugang im Namen, nur Anschluss 443, keine privaten Ziele – auch nicht als Zahl, hexadezimal, oktal, in Klammern oder als Name wie „localhost" (${neinAdr.length} abgelehnt, ${jaAdr.length} erlaubt)`,
    neinAdr.every((a) => 'grund' in adressePruefen(a)) && jaAdr.every((a) => 'url' in adressePruefen(a)), [neinAdr.filter((a) => !('grund' in adressePruefen(a))), jaAdr.filter((a) => !('url' in adressePruefen(a)))]);

  const wurzel = (innen) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${innen}</svg>`;
  const boese = {
    skript: wurzel('<script>alert(1)</script>'), skriptGross: wurzel('<SCRIPT href="x.js"/>'), skriptNamensraum: wurzel('<svg:script>alert(1)</svg:script>'),
    onload: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', onclick: wurzel('<rect width="5" height="5" onclick=\'x()\'/>'), onbegin: wurzel('<animate onbegin=alert(1) attributeName="x"/>'),
    fremd: wurzel('<foreignObject><iframe src="x"></iframe></foreignObject>'), javascript: wurzel('<a href="javascript:alert(1)"><rect/></a>'), verkleidet: wurzel('<a href="java&#115;cript:alert(1)"><rect/></a>'),
    tab: wurzel('<a xlink:href="java\tscript:alert(1)"><rect/></a>'), setzen: wurzel('<set attributeName="href" to="javascript:alert(1)"/>'), dataHtml: wurzel('<a href="data:text/html,<script>1</script>"><rect/></a>'),
    netzBild: wurzel('<image href="https://bilder.pixinotes-pruefung.de/z.png"/>'), netzOhneSchema: wurzel('<image href="//bilder.pixinotes-pruefung.de/z.png"/>'), netzStil: wurzel('<style>rect{fill:url(https://bilder.pixinotes-pruefung.de/z.png)}</style>'),
    stilImport: wurzel('<style>@import "x.css";</style>'), entitaet: `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${wurzel('<text>&x;</text>')}`, kodierung: `<?xml version="1.0" encoding="UTF-16"?>${wurzel('')}`,
    xslt: `<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="x.xsl"?>${wurzel('')}`, dataXml: wurzel('<a href="data:application/xhtml+xml,x"><rect/></a>'), useData: wurzel('<use href="data:image/svg+xml;base64,PHN2Zz4=#a"/>'), keinSvg: '<html><body>hallo</body></html>',
  };
  const gut = [SVG, wurzel('<image href="data:image/png;base64,iVBORw0KGgo="/><use href="#a"/><a href="#b"><rect id="a"/></a>'), `<?xml version="1.0" encoding="UTF-8"?>\n${wurzel('<style>rect{fill:url(#verlauf)}</style><text>Montage: einmal = 3</text>')}`];
  pruefe(`U4 SVG: abgelehnt wird Skript in jeder Form (Element, Ereignis-Attribut, javascript: auch verkleidet), eingebettetes HTML, Verweise ins Netz, XML-Entitäten, fremde Kodierung (${Object.keys(boese).length} Fälle)`,
    Object.values(boese).every((s) => typeof svgPruefen(s) === 'string'), Object.entries(boese).filter(([, s]) => svgPruefen(s) === null).map(([k]) => k));
  pruefe('U5 … ein gewöhnliches SVG geht durch: eingebettete Bilder, Verweise ins eigene Dokument, Stil, Umlaute', gut.every((s) => svgPruefen(s) === null), gut.map((s) => svgPruefen(s)));
  const namen = [['../../etc/passwd.txt', 'passwd.txt'], ['C:\\Users\\x\\foto.PNG', 'foto.PNG'], ['  bericht\u202Egnp.exe.pdf ', 'berichtgnp.exe.pdf'], ['.htaccess.txt', 'htaccess.txt'], ['a<b>:c|d?.csv', 'a_b__c_d_.csv'], ['zeile\num\tbruch.md', 'zeileumbruch.md'], ['Übersicht 2026.pdf', 'Übersicht 2026.pdf'], [`${'x'.repeat(300)}.pdf`, `${'x'.repeat(116)}.pdf`], [42, ''], ['...', '']];
  pruefe('U6 Dateinamen: nur der letzte Teil eines Pfads, keine Steuer- und Richtungszeichen, keine Zeichen, die ein Dateisystem nicht mag, kein führender Punkt, höchstens 120 Zeichen mit Endung',
    namen.every(([roh, soll]) => dateiNameSaeubern(roh) === soll), namen.map(([roh]) => dateiNameSaeubern(roh)));
  const typen = { 'a.exe': false, 'a.html': false, 'a.htm': false, 'a.xhtml': false, 'a.js.bat': false, 'a.docm': false, 'a.jar': false, 'a.lnk': false, 'a.scr': false, 'ohne-endung': false, 'a.png': true, 'A.JPG': true, 'a.svg': true, 'a.pdf': true, 'a.csv': true, 'a.docx': true, 'a.mp4': true, 'a.zip': true };
  pruefe('U7 Arten: eine feste Liste nach der Endung – Programme, Skript-Starter, Makro-Formate und HTML sind nicht dabei (HTML mit Verweis auf die HTML-App)',
    Object.entries(typen).every(([n, ja]) => ('grund' in typVon(n)) !== ja) && /HTML-App/.test(typVon('a.html').grund), Object.entries(typen).filter(([n, ja]) => ('grund' in typVon(n)) === ja).map(([n]) => n));
  const gif = Buffer.from('47494638396103000200800000000000ffffff2c00000000030002000002028c0a003b', 'hex');
  pruefe('U8 Maße aus dem Kopf der Datei: PNG, GIF, SVG (viewBox und width/height)',
    JSON.stringify(bildMasse('image/png', PNG_KLEIN)) === '{"w":120,"h":80}' && JSON.stringify(bildMasse('image/gif', gif)) === '{"w":3,"h":2}' && JSON.stringify(bildMasse('image/svg+xml', Buffer.from(SVG))) === '{"w":400,"h":300}'
    && JSON.stringify(bildMasse('image/svg+xml', Buffer.from('<svg width="64px" height="48" viewBox="0 0 1 1"></svg>'))) === '{"w":64,"h":48}' && bildMasse('image/png', Buffer.from('zu kurz')) === null);
  pruefe('U9 Inhalt gegen Namen: Die ersten Bytes müssen zur Endung passen; Text ohne Null-Bytes; leere Datei und Übergröße mit Grund',
    'inhalt' in inhaltPruefen('a.png', PNG_KLEIN, PNG_KLEIN.length, 1e6) && /kein\(e\) PDF/.test(inhaltPruefen('a.pdf', PNG_KLEIN, PNG_KLEIN.length, 1e6).grund ?? '') && /kein Text/.test(inhaltPruefen('a.csv', Buffer.from([65, 0, 66]), 3, 1e6).grund ?? '')
    && /leer/.test(inhaltPruefen('a.txt', Buffer.alloc(0), 0, 1e6).grund ?? '') && /zu groß/.test(inhaltPruefen('a.png', PNG_KLEIN, PNG_KLEIN.length, 100).grund ?? '')
    && b64ZuBytes('nicht base64!') === null && b64ZuBytes('QUJD')?.length === 3 && b64ZuBytes('data:text/plain;base64,QUJD')?.length === 3 && b64ZuBytes('QUJ') !== null && b64ZuBytes('Q') === null);

  // Das Holen
  netzAnfragen.length = 0; aufgeloest.length = 0;
  const h1 = await adresseHolen('https://weiter.pixinotes-pruefung.de/relativ', { fetch: netzFetch, aufloesen });
  const kette1 = netzAnfragen.map((a) => new URL(a.url).pathname);
  pruefe('U10 geholt über zwei Weiterleitungen (eine davon relativ): Jede Station fragt der Server selbst an und löst ihren Namen vorher auf',
    !('grund' in h1) && Buffer.from(h1.bytes).equals(PNG_FOTO) && h1.typ === 'image/png' && h1.name === 'haus.png' && kette1.join(' ') === '/relativ /gut /fotos/haus.png' && aufgeloest.length === 3, [h1.grund, kette1, aufgeloest]);
  pruefe('U11 dabei reist nichts mit: kein Cookie, keine Anmeldung, kein Schlüssel – und die Laufzeit folgt Weiterleitungen nicht von selbst',
    netzAnfragen.every((a) => a.credentials === 'omit' && a.redirect === 'manual' && Object.keys(a.kopf).sort().join(',') === 'accept,user-agent' && a.kopf['user-agent'] === 'PixiNotes-MCP'), netzAnfragen.map((a) => [a.credentials, a.redirect, a.kopf]));
  netzAnfragen.length = 0;
  const sprung = {};
  for (const p of ['zu-privat', 'zu-meta', 'zu-http', 'zu-intern', 'zu-lokal', 'kette/1']) sprung[p] = await adresseHolen(`https://weiter.pixinotes-pruefung.de/${p}`, { fetch: netzFetch, aufloesen });
  const gefragt = netzAnfragen.map((a) => new URL(a.url).host);
  pruefe('U12 Weiterleitung auf ein privates Ziel (Zahl, Metadaten-Adresse, „localhost", Name mit privater Adresse) oder auf http: abgelehnt – das Ziel wird nie angefragt; mehr als drei Sprünge: abgelehnt',
    ['zu-privat', 'zu-meta', 'zu-http', 'zu-intern', 'zu-lokal'].every((p) => /leitet weiter auf ein Ziel/.test(sprung[p].grund ?? '')) && /zu oft/.test(sprung['kette/1'].grund ?? '')
    && gefragt.every((h) => h === 'weiter.pixinotes-pruefung.de') && gefragt.filter((h) => h === 'weiter.pixinotes-pruefung.de').length === 5 + 4, [Object.fromEntries(Object.entries(sprung).map(([k, v]) => [k, v.grund])), gefragt.length]);
  netzAnfragen.length = 0;
  const dnsPrivat = await adresseHolen('https://intern.pixinotes-pruefung.de/a.png', { fetch: netzFetch, aufloesen });
  const dnsHalb = await adresseHolen('https://halb.pixinotes-pruefung.de/a.png', { fetch: netzFetch, aufloesen });
  pruefe('U13 ein öffentlicher Name, der auf eine private Adresse zeigt (auch nur mit einer seiner Adressen): nicht geholt, nicht einmal angefragt',
    /zeigt ins private Netz/.test(dnsPrivat.grund ?? '') && /zeigt ins private Netz/.test(dnsHalb.grund ?? '') && netzAnfragen.length === 0, [dnsPrivat.grund, dnsHalb.grund, netzAnfragen.length]);
  netz.gezogen = 0;
  const endlos = await adresseHolen('https://bilder.pixinotes-pruefung.de/endlos.zip', { fetch: netzFetch, aufloesen, max: 1_000_000 });
  const riesig = await adresseHolen('https://bilder.pixinotes-pruefung.de/riesig.zip', { fetch: netzFetch, aufloesen, max: 1_000_000 });
  pruefe(`U14 Größe beim Lesen: Eine Antwort ohne Längenangabe, die nie endet, wird nach der Grenze abgebrochen (gelesen ${Math.round(netz.gezogen / 1024)} KB bei 977 KB Grenze); eine angekündigte Übergröße gar nicht erst gelesen`,
    /zu groß \(mehr als/.test(endlos.grund ?? '') && netz.gezogen > 1_000_000 && netz.gezogen < 3_000_000 && /zu groß \(30 MB/.test(riesig.grund ?? ''), [endlos.grund, netz.gezogen, riesig.grund]);
  const start = Date.now();
  const haengt = await adresseHolen('https://bilder.pixinotes-pruefung.de/haengt.png', { fetch: netzFetch, aufloesen, zeitMs: 400 });
  const dauer = Date.now() - start;
  const seite = await adresseHolen('https://bilder.pixinotes-pruefung.de/seite', { fetch: netzFetch, aufloesen });
  const weg = await adresseHolen('https://bilder.pixinotes-pruefung.de/weg.png', { fetch: netzFetch, aufloesen });
  pruefe(`U15 Zeitlimit (hier 0,4 s, abgebrochen nach ${dauer} ms); eine Webseite ist keine Datei; HTTP 404 mit Grund`,
    /nicht rechtzeitig/.test(haengt.grund ?? '') && dauer < 3000 && /Webseite \(HTML\)/.test(seite.grund ?? '') && /HTTP 404/.test(weg.grund ?? ''), [haengt.grund, dauer, seite.grund, weg.grund]);
  pruefe('U16 die Grenzen in Zahlen: Text 1 000 000 Zeichen, Base64 1 MB, Adresse 20 MB in 20 s mit höchstens 3 Sprüngen, Bild im Board bis 400 KB, SVG bis 5 MB',
    kernTeile.TEXT_MAX === 1_000_000 && kernTeile.BASE64_MAX === 1024 * 1024 && kernTeile.ADRESSE_MAX === 20 * 1024 * 1024 && kernTeile.ADRESSE_ZEIT_MS === 20_000 && kernTeile.ADRESSE_SPRUENGE === 3 && kernTeile.BILD_EINBETTEN_MAX === 400_000 && kernTeile.SVG_MAX === 5 * 1024 * 1024);
}

// ══ A: Die Schnittstelle ═══════════════════════════════════════════════
const geheim = { tokens: [], adressen: [] };   // was in keiner Protokollzeile stehen darf
if (will('A')) {
  console.log('\n════ A: Die Schnittstelle – jeder Weg legt die richtige Karte an; Ablehnungen; Upload in zwei Schritten ════');
  const anna = nutzerAnlegen('anna@example.test');
  const ben = nutzerAnlegen('ben@example.test');
  const annaToken = sitzungFuer(anna).access_token; geheim.tokens.push(annaToken);
  const c = await klient(annaToken);
  const werkzeuge = (await c.listTools()).tools;
  const w = werkzeuge.find((x) => x.name === 'pixinotes_hochladen');
  const felder = Object.keys(w?.inputSchema?.properties ?? {});
  const hinweis = c.getInstructions() ?? '';
  pruefe('A1 das Werkzeug pixinotes_hochladen: Pflicht ist nur das Board; Quellen text, base64, url und der Upload in zwei Schritten; KEIN Pfad (den gibt es nur lokal); es sind acht Werkzeuge (seit M573 mit pixinotes_datei_abrufen)',
    !!w && JSON.stringify(w.inputSchema.required) === '["board"]' && ['name', 'titel', 'text', 'base64', 'url', 'upload_anfordern', 'upload_kennung', 'x', 'y', 'breite', 'from'].every((f) => felder.includes(f)) && !felder.includes('pfad') && !felder.includes('art') && werkzeuge.length === 8
    && w.annotations?.openWorldHint === true && w.annotations?.destructiveHint === false && w.annotations?.readOnlyHint === false, [felder, werkzeuge.map((x) => x.name)]);
  pruefe('A2 die Beschreibung sagt, wann welcher Weg taugt, und nennt die Grenzen in Zahlen; die Hinweise sagen offen, dass ein Anhang aus dem Gespräch nicht durchgereicht werden kann',
    /nur übergeben, was du selbst als Argument schreibst/.test(w.description) && /1\.000\.000 Zeichen/.test(w.description) && /bis 1 MB/.test(w.description) && /bis 20 MB/.test(w.description) && /bis 50 MB/.test(w.description) && /391 KB/.test(w.description)
    && /Befehlszeile/.test(w.description) && /keine Webseite/.test(w.description) && /ohne Skript/.test(w.description) && /NICHT durchreichen/.test(hinweis) && /aufs Board zu ziehen/.test(hinweis) && /"op":"hochladen"/.test(werkzeuge.find((x) => x.name === 'pixinotes_bearbeiten').description), w.description);

  const an = await ruf(c, 'pixinotes_board_anlegen', { name: 'Unterlagen' });
  const bid = kennung(an.text) ?? '';
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'note', title: 'Quelle', text: 'Hier beginnt es' }] });
  const quelle = serverBoard(anna.id, bid).nodes[0].id;

  // ── Weg 1: Text ──
  const r1 = await hoch(c, { board: bid, name: 'skizze.svg', text: SVG, titel: 'Lageplan', from: quelle });
  const k1 = serverKarte(anna.id, neueKarte(r1.text));
  pruefe('A3 Text → SVG: eine Bild-Karte, das Bild als data-Adresse IM Board (image/svg+xml, Bytes unverändert, Umlaute heil), Name gesäubert, Titel, Pfeil von der Quell-Karte',
    !r1.fehler && /Bild-Karte/.test(r1.text) && /Unterlagen/.test(r1.text) && k1?.type === 'image' && /^data:image\/svg\+xml;base64,/.test(k1.data.src) && ausDataUrl(k1.data.src).toString('utf8') === SVG && k1.data.name === 'skizze.svg' && k1.data.titel === 'Lageplan'
    && serverBoard(anna.id, bid).edges.some((e) => e.source === quelle && e.target === k1.id), [r1.text, k1 && { ...k1, data: { ...k1.data, src: k1.data.src?.slice(0, 40) } }]);
  pruefe('A4 … Größe der Karte aus dem Bild: höchstens 260 breit, Höhe im Seitenverhältnis (400×300 → 260×195); nichts im Dateispeicher, kein Eintrag in der Umgebung',
    k1?.width === 260 && k1.height === 195 && objekteVon(anna.id).length === 0 && !serverUmgebung(anna.id)?.dateien?.[k1.id], [k1?.width, k1?.height, objekteVon(anna.id)]);
  const vorher = protokoll.length;
  const r2 = await hoch(c, { board: bid, name: 'ordner/../zahlen.csv', text: CSV });
  const k2 = serverKarte(anna.id, neueKarte(r2.text));
  const o2 = objekt(anna.id, k2?.id); const m2 = serverUmgebung(anna.id)?.dateien?.[k2?.id];
  pruefe('A5 Text → CSV: eine Datei-Karte mit Name (ohne Pfad), Größe in Bytes, Typ; der Inhalt zusätzlich in der Karte, weil er klein ist',
    !r2.fehler && /Datei-Karte/.test(r2.text) && k2?.type === 'file' && k2.data.name === 'zahlen.csv' && k2.data.size === Buffer.byteLength(CSV) && k2.data.mime === 'text/csv' && ausDataUrl(k2.data.dataUrl).toString('utf8') === CSV && k2.width === 240, [r2.text, k2?.data && { ...k2.data, dataUrl: '…' }]);
  pruefe('A6 … der Inhalt liegt im Dateispeicher des Kontos unter <Nutzer>/datei-<Karten-Kennung> (Bytes gleich, text/csv mit UTF-8), und die Umgebung nennt ihn (Name, Typ, Größe, Zeitpunkt)',
    !!o2 && o2.body.toString('utf8') === CSV && /^text\/csv; charset=utf-8$/.test(o2.mime) && m2?.name === 'zahlen.csv' && m2.mime === 'text/csv' && m2.groesse === o2.body.length && typeof m2.am === 'number', [o2?.mime, m2]);
  const zug = protokoll.slice(vorher).filter((p) => p.von === 'mcp');
  const hochIdx = zug.findIndex((p) => p.m === 'POST' && p.pfad.includes('/storage/v1/object/pixinotes/'));
  pruefe('A7 Reihenfolge wie in der App: erst die Datei, dann Board und Umgebung in einem Zug – und nur im eigenen Ordner',
    hochIdx >= 0 && zug.findIndex((p) => p.pfad === '/rest/v1/rpc/konto_schreiben') > hochIdx && zug.filter((p) => p.pfad.includes('/storage/')).every((p) => p.pfad.includes(`/pixinotes/${anna.id}/`) && p.status === 200), zug.map((p) => `${p.m} ${p.pfad} ${p.status}`));

  // ── Weg 2: Base64 ──
  const r3 = await hoch(c, { board: bid, name: 'punkt.png', base64: b64(PNG_KLEIN), x: 900, y: 40, breite: 240 });
  const k3 = serverKarte(anna.id, neueKarte(r3.text));
  const r3b = await hoch(c, { board: bid, name: 'punkt2.png', base64: `data:image/png;base64,${b64(PNG_KLEIN)}` });
  const k3b = serverKarte(anna.id, neueKarte(r3b.text));
  pruefe('A8 Base64 → PNG: Bild-Karte mit denselben Bytes; gewünschte Lage und Breite gelten, die Höhe folgt dem Bild (120×80 → 240×160); ohne Wunsch so breit wie das Bild (120×80); auch als data-Adresse geschrieben',
    !r3.fehler && k3?.type === 'image' && ausDataUrl(k3.data.src).equals(PNG_KLEIN) && /^data:image\/png;base64,/.test(k3.data.src) && k3.position.x === 900 && k3.position.y === 40 && k3.width === 240 && k3.height === 160
    && k3b?.type === 'image' && k3b.width === 120 && k3b.height === 80 && ausDataUrl(k3b.data.src).equals(PNG_KLEIN) && /120×80/.test(r3.text), [r3.text, k3?.position, k3?.width, k3?.height, k3b?.width]);
  const r4 = await hoch(c, { board: bid, name: 'rauschen.png', base64: b64(PNG_GROSS) });
  const k4 = serverKarte(anna.id, neueKarte(r4.text));
  const o4 = objekt(anna.id, k4?.id);
  pruefe(`A9 ein Bild über 400 KB (${Math.round(PNG_GROSS.length / 1024)} KB) steht nicht im Board: Datei-Karte (image/png, ohne eingebetteten Inhalt, Höhe im Seitenverhältnis), die Bytes liegen im Dateispeicher als image/png`,
    !r4.fehler && /Datei-Karte, die das Bild zeigt/.test(r4.text) && k4?.type === 'file' && k4.data.mime === 'image/png' && k4.data.dataUrl === undefined && k4.data.size === PNG_GROSS.length && k4.width === 240 && k4.height === 240
    && !!o4 && o4.body.equals(PNG_GROSS) && o4.mime === 'image/png' && serverUmgebung(anna.id).dateien[k4.id].groesse === PNG_GROSS.length && JSON.stringify(serverBoard(anna.id, bid)).length < 60_000, [r4.text, k4?.data, o4?.mime]);
  const r5 = await hoch(c, { board: bid, name: 'angebot.pdf', base64: b64(PDF) });
  const k5 = serverKarte(anna.id, neueKarte(r5.text));
  pruefe('A10 Base64 → PDF: Datei-Karte application/pdf, Bytes im Dateispeicher gleich', !r5.fehler && k5?.type === 'file' && k5.data.mime === 'application/pdf' && objekt(anna.id, k5.id)?.body.equals(PDF) && objekt(anna.id, k5.id).mime === 'application/pdf', r5.text);

  // ── Weg 3: Adresse ──
  netzAnfragen.length = 0; aufgeloest.length = 0;
  const r6 = await hoch(c, { board: bid, url: 'https://weiter.pixinotes-pruefung.de/gut' });
  const k6 = serverKarte(anna.id, neueKarte(r6.text));
  pruefe('A11 Adresse → der Server holt (über eine Weiterleitung): Bild-Karte mit den geholten Bytes; ohne „name" heißt die Datei wie in der Adresse; 640×360 → 260×146',
    !r6.fehler && k6?.type === 'image' && ausDataUrl(k6.data.src).equals(PNG_FOTO) && k6.data.name === 'haus.png' && k6.width === 260 && k6.height === 146 && /^data:/.test(k6.data.src), [r6.text, k6?.data?.name, k6?.width, k6?.height]);
  pruefe('A12 … an die fremde Adresse reist nichts vom Nutzer: keine Anmeldung, kein Schlüssel, kein Cookie; und der Name wurde vor dem Holen aufgelöst',
    netzAnfragen.length === 2 && netzAnfragen.every((a) => a.credentials === 'omit' && !('authorization' in a.kopf) && !('apikey' in a.kopf) && !('cookie' in a.kopf) && !JSON.stringify(a).includes(annaToken.slice(0, 30))) && aufgeloest.length === 2, [netzAnfragen.map((a) => a.kopf), aufgeloest]);
  const r7 = await hoch(c, { board: bid, url: 'https://bilder.pixinotes-pruefung.de/dokument?id=7', titel: 'Angebot Müller' });
  const k7 = serverKarte(anna.id, neueKarte(r7.text));
  const r7b = await hoch(c, { board: bid, url: 'https://bilder.pixinotes-pruefung.de/gross.png', name: 'luftbild.png' });
  const k7b = serverKarte(anna.id, neueKarte(r7b.text));
  pruefe('A13 Adresse ohne Endung: Die Endung kommt vom Inhaltstyp der Antwort (dokument.pdf), der Inhalt wird trotzdem geprüft; ein großes Bild von einer Adresse wird eine Datei-Karte unter dem gewünschten Namen',
    !r7.fehler && k7?.type === 'file' && k7.data.name === 'dokument.pdf' && k7.data.titel === 'Angebot Müller' && objekt(anna.id, k7.id)?.body.equals(PDF) && k7b?.type === 'file' && k7b.data.name === 'luftbild.png' && objekt(anna.id, k7b.id)?.body.equals(PNG_GROSS), [r7.text, r7b.text]);

  // ── Ablehnungen: nichts davon darf etwas hinterlassen ──
  const kartenVor = serverBoard(anna.id, bid).nodes.length; const objekteVor = objekteVon(anna.id).length; const versionVor = zeile(anna.id, 'umgebung.json').version;
  netzAnfragen.length = 0;
  const nein = {};
  const faelle = {
    http: { url: 'http://bilder.pixinotes-pruefung.de/fotos/haus.png' },
    privat: { url: 'https://192.168.1.20/a.png' }, schleife: { url: 'https://127.0.0.1/a.png' }, v6: { url: 'https://[::1]/a.png' }, meta: { url: 'https://169.254.169.254/latest/meta-data/' }, zahl: { url: 'https://2130706433/a.png' },
    lokal: { url: 'https://localhost/a.png' }, zugang: { url: 'https://nutzer:pw@bilder.pixinotes-pruefung.de/fotos/haus.png' }, anschluss: { url: 'https://bilder.pixinotes-pruefung.de:8443/fotos/haus.png' },
    dns: { url: 'https://intern.pixinotes-pruefung.de/a.png' }, sprungPrivat: { url: 'https://weiter.pixinotes-pruefung.de/zu-privat' }, sprungMeta: { url: 'https://weiter.pixinotes-pruefung.de/zu-meta' }, sprungHttp: { url: 'https://weiter.pixinotes-pruefung.de/zu-http' },
    sprungDns: { url: 'https://weiter.pixinotes-pruefung.de/zu-intern' }, kette: { url: 'https://weiter.pixinotes-pruefung.de/kette/1' },
    seite: { url: 'https://bilder.pixinotes-pruefung.de/seite' }, weg: { url: 'https://bilder.pixinotes-pruefung.de/weg.png' }, riesig: { url: 'https://bilder.pixinotes-pruefung.de/riesig.zip' }, endlos: { url: 'https://bilder.pixinotes-pruefung.de/endlos.zip' },
    falscherInhalt: { url: 'https://bilder.pixinotes-pruefung.de/falsch.png' }, programm: { url: 'https://bilder.pixinotes-pruefung.de/programm.exe' },
    exe: { name: 'werkzeug.exe', base64: b64(Buffer.from('MZ\x90\x00')) }, html: { name: 'seite.html', text: '<!doctype html><script>alert(1)</script>' }, ohneEndung: { name: 'notizen', text: 'x' }, ohneName: { text: 'x' },
    pngAlsText: { name: 'bild.png', text: 'kein Bild' }, pdfAlsText: { name: 'a.pdf', text: '%PDF-1.4' }, pngAlsPdf: { name: 'a.pdf', base64: b64(PNG_KLEIN) }, textAlsPng: { name: 'a.png', base64: b64(Buffer.from('<html>')) },
    kaputt: { name: 'a.png', base64: 'das ist kein base64 !!!' }, kaputt2: { name: 'a.png', base64: 'QUJDR' }, leer: { name: 'a.txt', base64: '====' }, zuGross: { name: 'a.zip', base64: b64(Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(1024 * 1024)])) },
    svgSkript: { name: 'a.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><script>fetch("/x")</script></svg>' }, svgOnload: { name: 'a.svg', text: '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>' },
    svgAdresse: { name: 'a.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="9" height="9"/></a></svg>' }, svgNetz: { name: 'a.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://bilder.pixinotes-pruefung.de/z.png"/></svg>' },
    svgBase64: { name: 'a.svg', base64: b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')) }, keinSvg: { name: 'a.svg', text: 'nur Text' },
    zweiQuellen: { name: 'a.txt', text: 'x', base64: 'QUJD' }, keineQuelle: { name: 'a.txt' }, falschesBoard: { board: 'gibt-es-nicht', name: 'a.txt', text: 'x' }, pfad: { name: 'a.txt', pfad: '/etc/passwd' },
  };
  for (const [k, a] of Object.entries(faelle)) nein[k] = await hoch(c, { board: bid, ...a });
  const grund = (k, muster) => nein[k].fehler && muster.test(nein[k].text);
  pruefe('A14 Adressen abgelehnt mit Grund: http, private und lokale Ziele (Zahl, IPv6, Metadaten, „localhost", Name mit privater Adresse), Zugang im Namen, fremder Anschluss',
    grund('http', /nur https/) && ['privat', 'schleife', 'v6', 'meta', 'zahl', 'lokal'].every((k) => grund(k, /private, lokale und interne Adressen/)) && grund('zugang', /Zugangsdaten/) && grund('anschluss', /443/) && grund('dns', /zeigt ins private Netz/),
    Object.fromEntries(['http', 'privat', 'schleife', 'v6', 'meta', 'zahl', 'lokal', 'zugang', 'anschluss', 'dns'].map((k) => [k, nein[k].text])));
  pruefe('A15 Weiterleitungen auf private Ziele, auf http oder im Kreis: abgelehnt; Webseite, 404, angekündigte und unangekündigte Übergröße, falscher Inhalt, Programm: abgelehnt',
    ['sprungPrivat', 'sprungMeta', 'sprungHttp', 'sprungDns'].every((k) => grund(k, /leitet weiter auf ein Ziel/)) && grund('kette', /zu oft/) && grund('seite', /Webseite/) && grund('weg', /HTTP 404/) && grund('riesig', /zu groß \(30 MB, über eine Adresse höchstens 20 MB\)/)
    && grund('endlos', /zu groß \(mehr als 20 MB\)/) && grund('falscherInhalt', /kein\(e\) PNG-Bild/) && grund('programm', /\.exe werden nicht angenommen/), Object.fromEntries(['sprungPrivat', 'sprungMeta', 'sprungHttp', 'sprungDns', 'kette', 'seite', 'weg', 'riesig', 'endlos', 'falscherInhalt', 'programm'].map((k) => [k, nein[k].text])));
  const privatGefragt = netzAnfragen.filter((a) => /192\.168|127\.0|169\.254|localhost|\[::1\]|intern\./.test(new URL(a.url).host) || a.url.startsWith('http:'));
  pruefe('A16 … und kein gesperrtes Ziel wurde auch nur angefragt', privatGefragt.length === 0 && netzAnfragen.length > 10, privatGefragt.map((a) => a.url));
  pruefe('A17 Arten und Inhalt: Programm, HTML (mit Verweis auf die HTML-App), ohne Endung, ohne Name; Rasterbild oder PDF als Text; Inhalt passt nicht zur Endung',
    grund('exe', /\.exe werden nicht angenommen/) && grund('html', /HTML-App/) && grund('ohneEndung', /braucht eine Endung/) && grund('ohneName', /Name der Datei fehlt/) && grund('pngAlsText', /Rasterbild/) && grund('pdfAlsText', /keine Text-Datei/)
    && grund('pngAlsPdf', /kein\(e\) PDF/) && grund('textAlsPng', /kein\(e\) PNG-Bild/), Object.fromEntries(['exe', 'html', 'ohneEndung', 'ohneName', 'pngAlsText', 'pdfAlsText', 'pngAlsPdf', 'textAlsPng'].map((k) => [k, nein[k].text])));
  pruefe('A18 kaputtes Base64, leere Datei, über 1 MB als Base64 (mit Hinweis auf die anderen Wege); SVG mit Skript, Ereignis-Attribut, javascript:, Verweis ins Netz – auch als Base64; kein SVG',
    grund('kaputt', /kein gültiges Base64/) && grund('kaputt2', /kein gültiges Base64/) && grund('leer', /kein gültiges Base64|leer/) && grund('zuGross', /zu groß.*(Adresse|zwei Schritten)/) && grund('svgSkript', /Skript/) && grund('svgOnload', /Ereignis-Attribute/)
    && grund('svgAdresse', /Skript-Adresse/) && grund('svgNetz', /verweist ins Netz/) && grund('svgBase64', /Skript/) && grund('keinSvg', /kein SVG/), Object.fromEntries(['kaputt', 'kaputt2', 'leer', 'zuGross', 'svgSkript', 'svgOnload', 'svgAdresse', 'svgNetz', 'svgBase64', 'keinSvg'].map((k) => [k, nein[k].text])));
  pruefe('A19 zwei Quellen, keine Quelle, unbekanntes Board; ein Pfad wird von außen gar nicht erst angenommen (das Feld gibt es dort nicht)',
    grund('zweiQuellen', /Genau EINE Quelle/) && grund('keineQuelle', /Die Quelle fehlt/) && grund('falschesBoard', /Kein Board/) && grund('pfad', /Die Quelle fehlt/), [nein.zweiQuellen.text, nein.keineQuelle.text, nein.pfad.text]);
  pruefe(`A20 nichts davon hat etwas hinterlassen: keine Karte, keine Datei, kein Schreibvorgang im Konto (${Object.keys(faelle).length} Ablehnungen)`,
    Object.values(nein).every((r) => r.fehler) && serverBoard(anna.id, bid).nodes.length === kartenVor && objekteVon(anna.id).length === objekteVor && zeile(anna.id, 'umgebung.json').version === versionVor, Object.entries(nein).filter(([, r]) => !r.fehler).map(([k]) => k));

  // ── Weg 4: Upload in zwei Schritten ──
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pn-m568-hoch-'));
  const GROSS_PDF = Buffer.concat([PDF, Buffer.from(`\n% ${'Anhang '.repeat(60_000)}\n`)]);   // ~420 KB
  writeFileSync(path.join(tmp, 'bericht 2026.pdf'), GROSS_PDF);
  const vorAnf = { karten: serverBoard(anna.id, bid).nodes.length, objekte: objekteVon(anna.id).length, version: zeile(anna.id, 'umgebung.json').version };
  const s1 = await hoch(c, { board: bid, name: 'bericht 2026.pdf', upload_anfordern: true });
  const anf = anforderung(s1.text); geheim.adressen.push(anf.adresse, new URL(anf.adresse || 'http://x/?token=leer').searchParams.get('token'));
  pruefe('A21 Schritt 1 (upload_anfordern): Antwort mit Kennung, fertigem curl-Befehl (PUT, Datei, Inhaltstyp, Adresse) und dem zweiten Aufruf; die Adresse zeigt auf GENAU den Platz dieser Kennung im Ordner des Nutzers; noch ist nichts geschrieben',
    !s1.fehler && /^[a-z0-9]{12}$/.test(anf.id) && anf.befehl === `curl -sS -f -X PUT -T "bericht 2026.pdf" -H "Content-Type: application/pdf" "${anf.adresse}"` && new URL(anf.adresse).pathname === `/storage/v1/object/upload/sign/pixinotes/${anna.id}/datei-${anf.id}`
    && s1.text.includes(`"upload_kennung":"${anf.id}"`) && /zwei Stunden/.test(s1.text) && /nur einmal/.test(s1.text) && /höchstens 50 MB/.test(s1.text) && /Speicher aufräumen/.test(s1.text)
    && serverBoard(anna.id, bid).nodes.length === vorAnf.karten && objekteVon(anna.id).length === vorAnf.objekte && zeile(anna.id, 'umgebung.json').version === vorAnf.version, s1.text.replace(/token=[^"]+/, 'token=…'));
  const signiert = protokoll.filter((p) => p.von === 'mcp' && p.m === 'POST' && p.pfad.includes('/object/upload/sign/'));
  pruefe('A22 ausgestellt hat sie der Dateispeicher auf das Token des NUTZERS (kein Verwaltungs-Schlüssel), ohne „x-upsert" – ein zweiter Upload an dieselbe Adresse kann nichts überschreiben',
    signiert.length === 1 && signiert[0].status === 200 && signiert[0].kopf.authorization === `Bearer ${annaToken}` && signiert[0].kopf['x-upsert'] === undefined && signiert[0].kopf.apikey === SB_KEY, signiert.map((p) => [p.pfad, p.status]));
  const zuFrueh = await hoch(c, { board: bid, name: 'bericht 2026.pdf', upload_kennung: anf.id });
  pruefe('A23 Schritt 2 vor dem Hochladen: klare Auskunft, dass unter der Kennung noch nichts liegt – keine Karte', zuFrueh.fehler && /liegt keine Datei/.test(zuFrueh.text) && serverBoard(anna.id, bid).nodes.length === vorAnf.karten, zuFrueh.text);
  const lauf = await befehlAusfuehren(anf.befehl, tmp);
  const oHoch = objekt(anna.id, anf.id);
  const hochAnfrage = protokoll.filter((p) => p.m === 'PUT' && p.pfad.includes('/object/upload/sign/')).pop();
  pruefe(`A24 der Befehl aus der Antwort läuft, wie er dasteht (${lauf.mit}): Die Datei liegt danach im Dateispeicher (${Math.round(GROSS_PDF.length / 1024)} KB, application/pdf) – hochgeladen OHNE Anmeldung, nur mit der Adresse`,
    lauf.ok && !!oHoch && oHoch.body.equals(GROSS_PDF) && oHoch.mime === 'application/pdf' && hochAnfrage?.status === 200 && hochAnfrage.kopf.authorization === undefined && hochAnfrage.kopf.apikey === undefined, [lauf, oHoch?.mime, hochAnfrage?.status]);
  const nochmal = await befehlAusfuehren(anf.befehl, tmp);
  pruefe('A25 die Adresse taugt nur einmal: Ein zweiter Upload wird abgewiesen, die Datei bleibt, wie sie ist', !nochmal.ok && objekt(anna.id, anf.id).body.equals(GROSS_PDF), nochmal);
  pruefe('A26 solange Schritt 2 fehlt, ist die Datei eine Waise: keine Karte, kein Eintrag in der Umgebung (die App räumt so etwas nach einem Tag über „Speicher aufräumen" weg)',
    !serverUmgebung(anna.id).dateien?.[anf.id] && !serverKarte(anna.id, anf.id));
  const gelesenVor = protokoll.length;
  const s2 = await hoch(c, { board: bid, name: 'bericht 2026.pdf', upload_kennung: anf.id, titel: 'Jahresbericht' });
  const kUp = serverKarte(anna.id, anf.id);
  const mUp = serverUmgebung(anna.id).dateien?.[anf.id];
  const lesen = protokoll.slice(gelesenVor).filter((p) => p.von === 'mcp' && p.pfad.includes(`datei-${anf.id}`));
  pruefe('A27 Schritt 2 (upload_kennung): Datei-Karte unter genau dieser Kennung (Name, Größe wie im Dateispeicher, Typ, Titel), die Umgebung nennt die Datei – der Inhalt bleibt, wo er liegt, und wird nicht noch einmal übertragen',
    !s2.fehler && neueKarte(s2.text) === anf.id && kUp?.type === 'file' && kUp.data.name === 'bericht 2026.pdf' && kUp.data.size === GROSS_PDF.length && kUp.data.mime === 'application/pdf' && kUp.data.dataUrl === undefined && kUp.data.titel === 'Jahresbericht'
    && mUp?.groesse === GROSS_PDF.length && mUp.mime === 'application/pdf' && mUp.name === 'bericht 2026.pdf' && objekt(anna.id, anf.id).body.equals(GROSS_PDF) && !lesen.some((p) => p.m === 'POST' || p.m === 'PUT' || p.m === 'DELETE'), [s2.text, kUp?.data, mUp, lesen.map((p) => `${p.m} ${p.status}`)]);
  const teil = lesen.find((p) => p.m === 'GET' && p.status === 206);
  pruefe('A28 … geprüft hat der Server nur den Anfang der Datei (Teil-Abruf der ersten 4096 Bytes) und die Auskunft des Dateispeichers', !!teil && teil.kopf.range === 'bytes=0-4095' && lesen.some((p) => p.pfad.includes('/object/info/')), lesen.map((p) => `${p.m} ${p.pfad.slice(-40)} ${p.status} ${p.kopf.range ?? ''}`));
  const doppelt = await hoch(c, { board: bid, name: 'bericht 2026.pdf', upload_kennung: anf.id });
  pruefe('A29 dieselbe Kennung ein zweites Mal: abgelehnt („gehört schon zu einer Karte"), es bleibt bei einer Karte und der Datei',
    doppelt.fehler && /gehört schon zu einer Karte/.test(doppelt.text) && serverBoard(anna.id, bid).nodes.filter((n) => n.id === anf.id).length === 1 && objekt(anna.id, anf.id).body.equals(GROSS_PDF), doppelt.text);

  // Was die Prüfung im zweiten Schritt nicht besteht, bleibt nicht liegen
  const zweiSchritte = async (name, inhalt, { ohneTyp = false, typ = null, schritt2Name = name } = {}) => {
    const a = anforderung((await hoch(c, { board: bid, name, upload_anfordern: true })).text);
    geheim.adressen.push(a.adresse);
    writeFileSync(path.join(tmp, name), inhalt);
    let befehl = a.befehl;
    if (ohneTyp) befehl = befehl.replace(/ -H "Content-Type: [^"]+"/, ' -H "Content-Type:"');
    if (typ) befehl = befehl.replace(/-H "Content-Type: [^"]+"/, `-H "Content-Type: ${typ}"`);
    const l = await befehlAusfuehren(befehl, tmp);
    const erg = await hoch(c, { board: bid, name: schritt2Name, upload_kennung: a.id });
    return { id: a.id, lauf: l, erg, da: !!objekt(anna.id, a.id), karte: serverKarte(anna.id, a.id) };
  };
  const falsch = await zweiSchritte('vertrag.pdf', Buffer.from('<html><script>alert(1)</script></html>'));
  const svgBoese = await zweiSchritte('logo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
  const bildOhneTyp = await zweiSchritte('foto.png', PNG_FOTO, { typ: 'text/html' });
  const umbenannt = await zweiSchritte('tabelle.csv', Buffer.from(CSV), { schritt2Name: 'tabelle.exe' });
  pruefe('A30 im zweiten Schritt abgelehnt UND aus dem Dateispeicher entfernt: Inhalt passt nicht zur Endung; SVG mit Skript; ein Bild, das mit falschem Inhaltstyp hochgeladen wurde',
    [falsch, svgBoese, bildOhneTyp].every((x) => x.lauf.ok && x.erg.fehler && /wieder entfernt/.test(x.erg.text) && !x.da && !x.karte) && /kein\(e\) PDF/.test(falsch.erg.text) && /Skript/.test(svgBoese.erg.text) && /als „text\/html" hochgeladen, erwartet wird „image\/png"/.test(bildOhneTyp.erg.text),
    [falsch.erg.text, svgBoese.erg.text, bildOhneTyp.erg.text, falsch.da, svgBoese.da, bildOhneTyp.da]);
  pruefe('A31 ein anderer Name im zweiten Schritt ändert die Art nicht durch die Hintertür: „.exe" wird abgelehnt (die Datei bleibt für den richtigen Namen liegen)', umbenannt.erg.fehler && /\.exe werden nicht angenommen/.test(umbenannt.erg.text) && umbenannt.da && !umbenannt.karte, umbenannt.erg.text);
  const richtig = await hoch(c, { board: bid, name: 'tabelle.csv', upload_kennung: umbenannt.id });
  const ohneTyp = await zweiSchritte('archiv.zip', Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(2000, 7)]), { ohneTyp: true });
  const svgGut = await zweiSchritte('wappen.svg', Buffer.from(SVG));
  pruefe('A32 … mit dem richtigen Namen geht sie durch; eine Datei ohne Inhaltstyp (kein Bild) wird angenommen; ein sauberes SVG wird eine Datei-Karte, die das Bild zeigt (400×300 → 240×180)',
    !richtig.fehler && serverKarte(anna.id, umbenannt.id)?.data.mime === 'text/csv' && !ohneTyp.erg.fehler && ohneTyp.karte?.data.mime === 'application/zip' && !svgGut.erg.fehler && svgGut.karte?.type === 'file' && svgGut.karte.data.mime === 'image/svg+xml' && svgGut.karte.width === 240 && svgGut.karte.height === 180,
    [richtig.text, ohneTyp.erg.text, svgGut.erg.text]);
  // Eine Datei, die der Dateispeicher größer meldet, als die Karte tragen darf
  const zuGrossId = 'zugross00abcd';
  sb.objekte.set(`${anna.id}/datei-${zuGrossId}`, { body: Buffer.from('PK\x03\x04rest'), mime: 'application/zip', am: Date.now(), groesse: 60 * 1024 * 1024 });
  const zuGrossErg = await hoch(c, { board: bid, name: 'alles.zip', upload_kennung: zuGrossId });
  pruefe('A33 meldet der Dateispeicher mehr als 50 MB: abgelehnt mit Zahl und Grenze, entfernt', zuGrossErg.fehler && /zu groß \(60 MB, erlaubt sind hier 50 MB\)/.test(zuGrossErg.text) && !objekt(anna.id, zuGrossId), zuGrossErg.text);
  // Eine Kennung, die schon eine Karte ist: nie prüfen, nie verwerfen
  const fremdeKennung = await hoch(c, { board: bid, name: 'zahlen.csv', upload_kennung: k2.id });
  const keinFormat = await hoch(c, { board: bid, name: 'a.pdf', upload_kennung: '../../etc/passwd' });
  const anfMitQuelle = await hoch(c, { board: bid, name: 'a.pdf', upload_anfordern: true, text: 'x' });
  const anfExe = await hoch(c, { board: bid, name: 'a.exe', upload_anfordern: true });
  const anfBoard = await hoch(c, { board: 'gibt-es-nicht', name: 'a.pdf', upload_anfordern: true });
  pruefe('A34 die Kennung einer vorhandenen Karte ist kein Upload (deren Datei bleibt unberührt); eine Kennung mit Pfadzeichen wird nicht angenommen; Anfordern prüft Name, Art und Board, bevor es eine Adresse ausstellt',
    fremdeKennung.fehler && /gehört schon zu einer Karte/.test(fremdeKennung.text) && objekt(anna.id, k2.id).body.toString('utf8') === CSV && keinFormat.fehler && /keine Upload-Kennung/.test(keinFormat.text)
    && anfMitQuelle.fehler && /schließen sich aus/.test(anfMitQuelle.text) && anfExe.fehler && /\.exe/.test(anfExe.text) && anfBoard.fehler && /Kein Board/.test(anfBoard.text)
    && protokoll.filter((p) => p.von === 'mcp' && p.m === 'POST' && p.pfad.includes('/object/upload/sign/')).every((p) => p.pfad.includes(`/pixinotes/${anna.id}/datei-`)), [fremdeKennung.text, keinFormat.text, anfMitQuelle.text, anfExe.text]);

  // ── Lesen ──
  const lese = await ruf(c, 'pixinotes_board_lesen', { board: bid });
  pruefe('A35 Lesen zeigt Bilder und Dateien mit Name, Typ und Größe – nie den Inhalt: keine data-Adresse, kein Base64',
    !lese.fehler && /Bild „skizze\.svg" · Titel „Lageplan" · image\/svg\+xml · etwa \d+ Bytes \(im Board eingebettet\)/.test(lese.text) && /Bild „punkt\.png" · image\/png · etwa \d+ Bytes/.test(lese.text) && /Datei „zahlen\.csv" · text\/csv · 9\d Bytes/.test(lese.text)
    && /Datei „rauschen\.png" · image\/png · 4\d\d KB/.test(lese.text) && /Datei „bericht 2026\.pdf" · Titel „Jahresbericht" · application\/pdf · 4\d\d KB/.test(lese.text) && !/base64|data:image|data:text/.test(lese.text) && !/[A-Za-z0-9+/]{120,}/.test(lese.text) && lese.text.length < 6000, lese.text.slice(0, 1500));
  const eine = await ruf(c, 'pixinotes_board_lesen', { board: bid, karte: k4.id });
  pruefe('A36 … auch mit „karte" bleibt es bei Name, Typ, Größe', !eine.fehler && /Datei „rauschen\.png" · image\/png/.test(eine.text) && eine.text.length < 600, eine.text);

  // ── Dieselbe Operation in pixinotes_bearbeiten ──
  const zusammen = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [
    { op: 'note', title: 'Ablauf', text: 'siehe Skizze' },
    { op: 'hochladen', name: 'ablauf.svg', text: SVG.replace('#d40000', '#0050c8') },
    { op: 'hochladen', name: 'liste.md', text: '# Liste\n\n- eins\n- zwei\n' },
    { op: 'hochladen', name: 'bild.png', url: 'https://bilder.pixinotes-pruefung.de/fotos/haus.png' },
    { op: 'hochladen', name: 'x.pdf', upload_kennung: anf.id },
    { op: 'hochladen', name: 'boese.svg', text: '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>' },
  ] });
  const neuDort = serverBoard(anna.id, bid).nodes.slice(-3);
  pruefe('A37 pixinotes_bearbeiten kennt die Operation „hochladen" für das, was das Modell selbst schreibt (Text, Base64) – in einem Zug mit anderen Karten; Adresse und Upload-Kennung nimmt nur pixinotes_hochladen',
    /^3 von 6/.test(zusammen.text) && /holt nur das Werkzeug pixinotes_hochladen/.test(zusammen.text) && /nur mit dem PixiNotes-Konto und über das Werkzeug pixinotes_hochladen|über das Werkzeug pixinotes_hochladen/.test(zusammen.text) && /Skript/.test(zusammen.text)
    && neuDort.map((n) => n.type).join(',') === 'note,image,file' && neuDort[2].data.name === 'liste.md' && neuDort[2].data.mime === 'text/markdown' && /liegt als Bild-Karte/.test(zusammen.text), zusammen.text);
  const untereinander = serverBoard(anna.id, bid).nodes.filter((n) => n.id !== k3.id);
  const ueberdeckt = untereinander.some((a, i) => untereinander.some((b, j) => j > i && typeof a.height === 'number' && typeof b.height === 'number'
    && a.position.x < b.position.x + b.width && b.position.x < a.position.x + a.width && a.position.y < b.position.y + b.height && b.position.y < a.position.y + a.height));
  pruefe('A38 neue Karten legen sich unter den vorhandenen Inhalt – keine zwei Karten mit bekannter Höhe überdecken sich', !ueberdeckt, untereinander.map((n) => [n.type, n.position.x, n.position.y, n.width, n.height]));

  // ── Gleichzeitig schreibt ein anderes Gerät: Der Server wiederholt — und holt die Datei kein zweites Mal ──
  let angekommen; let freigeben;
  steuer.halt = { angekommen: null, frei: new Promise((r) => { freigeben = r; }) };
  const erreicht = new Promise((r) => { angekommen = r; }); steuer.halt.angekommen = angekommen;
  const vb = steuer.vorbedingungen; const objVor = objekteVon(anna.id).length; const kartenDavor = serverBoard(anna.id, bid).nodes.length;
  netzAnfragen.length = 0;
  const rennen = hoch(c, { board: bid, url: 'https://bilder.pixinotes-pruefung.de/gross.png', name: 'rennen.png' });
  await erreicht;
  schreib(anna.id, 'umgebung.json', zeile(anna.id, 'umgebung.json').inhalt);   // die App war schneller
  freigeben();
  const rErg = await rennen; const rid = neueKarte(rErg.text);
  pruefe('A39 schreibt die App dazwischen, wiederholt der Server: genau eine neue Karte, genau eine neue Datei unter derselben Kennung – und die Adresse wurde nur EINMAL geholt',
    steuer.vorbedingungen > vb && !rErg.fehler && serverBoard(anna.id, bid).nodes.length === kartenDavor + 1 && objekteVon(anna.id).length === objVor + 1 && objekt(anna.id, rid)?.body.equals(PNG_GROSS) && !!serverUmgebung(anna.id).dateien[rid] && netzAnfragen.length === 1,
    [steuer.vorbedingungen - vb, rErg.text, objekteVon(anna.id).length - objVor, netzAnfragen.length]);

  // ── Ein anderer Nutzer ──
  const benToken = sitzungFuer(ben).access_token; geheim.tokens.push(benToken);
  const cb = await klient(benToken);
  const fremd = await hoch(cb, { board: bid, name: 'a.txt', text: 'x' });
  const fremdKennung = await hoch(cb, { board: 'aktuell', name: 'bericht 2026.pdf', upload_kennung: anf.id });
  const eigen = await ruf(cb, 'pixinotes_board_anlegen', { name: 'Bens Board' });
  const benDatei = await hoch(cb, { board: kennung(eigen.text), name: 'bens.txt', text: 'von Ben' });
  const benAnf = anforderung((await hoch(cb, { board: kennung(eigen.text), name: 'bens.pdf', upload_anfordern: true })).text);
  geheim.adressen.push(benAnf.adresse);
  // Ben versucht, mit seiner Anmeldung eine Adresse für Annas Ordner zu bekommen — direkt am Dateispeicher
  const quer = await fetch(`${SB_URL}/storage/v1/object/upload/sign/pixinotes/${anna.id}/datei-quer00000001`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${benToken}`, 'content-type': 'application/json' }, body: '{}' });
  pruefe('A40 zwei Nutzer: Ben kommt nicht auf Annas Board und nicht an ihre Upload-Kennung; seine Datei und seine Upload-Adresse liegen in SEINEM Ordner; eine Adresse für Annas Ordner stellt ihm der Dateispeicher nicht aus',
    fremd.fehler && fremdKennung.fehler && !benDatei.fehler && objekteVon(ben.id).length === 1 && objekteVon(ben.id)[0].startsWith(`${ben.id}/datei-`) && new URL(benAnf.adresse).pathname.startsWith(`/storage/v1/object/upload/sign/pixinotes/${ben.id}/datei-`)
    && quer.status === 403 && objekt(anna.id, anf.id).body.equals(GROSS_PDF), [fremd.text.slice(0, 60), fremdKennung.text.slice(0, 80), quer.status]);

  // ── Nichts Geheimes im Protokoll ──
  const zeilen = [...gemeldet, ...konsole].join('\n');
  pruefe(`A41 was der Server meldet und auf die Konsole schreibt (${gemeldet.length + konsole.length} Zeilen): kein Token, keine signierte Adresse, kein Dateiinhalt, kein Nutzer`,
    !geheim.tokens.some((t) => zeilen.includes(t) || zeilen.includes(t.split('.')[1])) && !geheim.adressen.filter(Boolean).some((a) => zeilen.includes(a)) && !/token=sig-/.test(zeilen) && !zeilen.includes('Jänner') && !zeilen.includes(anna.id) && !/anna@|ben@/.test(zeilen) && !/Bearer/i.test(zeilen), zeilen.slice(0, 600));
  pruefe('A42 die Ablehnungen eines Werkzeugs sind Antworten an das Modell, keine abgelehnten Anfragen: Im Protokoll der Laufzeit steht dazu nichts (dort nur die abgelehnten GET-Anfragen, mit denen der Client einen Strom versucht)', gemeldet.every((z) => /HTTP 405 \(GET\)/.test(z)) && gemeldet.length <= 4, gemeldet);
  await c.close(); await cb.close();
  rmSync(tmp, { recursive: true, force: true });
}

// ══ Browser ════════════════════════════════════════════════════════════
const browser = ['B', 'C'].some(will) ? await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] }) : null;
const note = (id, text, x, y) => ({ id, type: 'note', width: 220, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standMit = (boards) => ({ boards, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board', fangLinien: false, gridSnap: false });
async function geraet(stand, vorher = null) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'de-DE', acceptDownloads: true });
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
const karteAmSchirm = (P, id) => P.locator(`.react-flow__node[data-id="${id}"]`);
/**
 * Was das Bild einer Karte wirklich zeigt: geladen, eigene Maße, Maße am Schirm, und die Farbe an einer Stelle
 * (das Bild auf eine Leinwand gemalt und den Bildpunkt gelesen) — dazu, welches Element es ist.
 */
const bildMessen = (P, id, stelle = [0.5, 0.5]) => P.evaluate(async ({ k, st }) => {
  const el = document.querySelector(`.react-flow__node[data-id="${k}"] img`);
  if (!el) return null;
  if (!el.complete || !el.naturalWidth) return { geladen: false };
  const r = el.getBoundingClientRect();
  const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(el, 0, 0, c.width, c.height);
  let farbe = null;
  try { farbe = [...g.getImageData(Math.floor(c.width * st[0]), Math.floor(c.height * st[1]), 1, 1).data].slice(0, 3); } catch (e) { farbe = String(e); }
  const knoten = el.closest('.react-flow__node');
  return { geladen: true, tag: el.tagName, nw: el.naturalWidth, nh: el.naturalHeight, w: r.width, h: r.height, farbe, quelle: el.src.slice(0, 5), skripte: knoten.querySelectorAll('script, iframe, object, embed, svg script').length };
}, { k: id, st: stelle });
const nahe = (a, b, t = 12) => Array.isArray(a) && a.every((x, i) => Math.abs(x - b[i]) <= t);
/** Auf den Download einer Karte klicken und die heruntergeladenen Bytes lesen */
async function herunterladen(P, klick) {
  const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 15000 }), klick()]);
  return { name: dl.suggestedFilename(), bytes: readFileSync(await dl.path()) };
}

// ══ B: Mit der offenen App ═════════════════════════════════════════════
if (will('B')) {
  console.log('\n════ B: Die App ist offen – Bild und Datei der KI erscheinen, sind zu sehen und lassen sich herunterladen ════');
  const carla = nutzerAnlegen('carla@example.test', 'carla-passwort-1');
  const g = await geraet(standMit([brett('plan', 'Planung', [note('k1', 'Karte eins', 200, 160)]), brett('ideen', 'Ideen', [note('i1', 'Idee eins', 100, 100)])]));
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, carla.email, carla.passwort);
  const oben = await warteBis(() => serverBoards(carla.id).length === 2 && !!serverUmgebung(carla.id));
  pruefe('B1 die App legt ihren Stand im Konto ab (zwei Boards)', oben, zeilenVon(carla.id).map((z) => z.name));
  const token = sitzungFuer(carla).access_token;
  const c = await klient(token);
  const erscheint = (id, art) => warteBis(() => P.evaluate(({ k, a }) => !!document.querySelector(`.react-flow__node[data-id="${k}"].react-flow__node-${a}`), { k: id, a: art }));

  // Bild aus Text (SVG)
  // Die Karten bekommen feste Lagen rund um die vorhandene Notiz: So liegen sie im Bild, ohne dass die Prüfung die
  // Ansicht verschieben muss, und in normaler Zoomstufe (im weiten Zoom ist die ganze Karte nur Griff, M527)
  const r1 = await hoch(c, { board: 'aktuell', name: 'skizze.svg', text: SVG, x: -220, y: -200 });
  const id1 = neueKarte(r1.text);
  const da1 = await erscheint(id1, 'image');
 
  await warteBis(async () => (await bildMessen(P, id1))?.geladen);
  const m1 = await bildMessen(P, id1); const ecke1 = await bildMessen(P, id1, [0.05, 0.05]);
  await bild(P, 'b-svg.png');
  pruefe('B2 „lege die Skizze aufs Board" (SVG als Text): Die Bild-Karte erscheint ohne Klick, das Bild ist geladen und zu sehen – im Seitenverhältnis 4:3, gelber Kreis in der Mitte, roter Grund in der Ecke',
    !r1.fehler && /Planung/.test(r1.text) && da1 && m1?.geladen && m1.w > 40 && Math.abs(m1.w / m1.h - 4 / 3) < 0.03 && nahe(m1.farbe, [255, 212, 0]) && nahe(ecke1.farbe, [212, 0, 0]), [r1.text, m1, ecke1]);
  pruefe('B3 … gezeigt wird das SVG als <img> aus einer eingebetteten Adresse (dort läuft kein Skript, nichts wird nachgeladen) – in der Karte kein Skript, kein Rahmen, kein Objekt',
    m1?.tag === 'IMG' && m1.quelle === 'data:' && m1.skripte === 0, m1);

  // Bild aus Base64 (PNG)
  const r2 = await hoch(c, { board: 'plan', name: 'punkt.png', base64: b64(PNG_KLEIN), x: -220, y: 40 });
  const id2 = neueKarte(r2.text);
  await erscheint(id2, 'image');
  await warteBis(async () => (await bildMessen(P, id2))?.geladen);
  const m2 = await bildMessen(P, id2);
  const breite2 = (await zustand(P)).boards.find((b) => b.id === 'plan').nodes.find((n) => n.id === id2);
  pruefe('B4 PNG als Base64: geladen mit seinen eigenen Maßen (120×80), blau, die Karte so breit wie das Bild und im Verhältnis 3:2',
    m2?.geladen && m2.nw === 120 && m2.nh === 80 && nahe(m2.farbe, [0, 80, 200]) && Math.abs(m2.w / m2.h - 1.5) < 0.03 && breite2?.width === 120 && breite2.type === 'image', [m2, breite2?.width]);

  // Großes Bild von einer Adresse → Datei-Karte, die das Bild zeigt
  const holVor = protokoll.length;
  const r3 = await hoch(c, { board: 'plan', url: 'https://bilder.pixinotes-pruefung.de/gross.png', name: 'luftbild.png', x: 80, y: -200 });
  const id3 = neueKarte(r3.text);
  await erscheint(id3, 'file');
  const geholt = await warteBis(() => protokoll.slice(holVor).some((p) => p.von === 'app' && p.m === 'GET' && p.pfad.endsWith(`/${carla.id}/datei-${id3}`) && p.status === 200));
  await warteBis(async () => (await bildMessen(P, id3))?.geladen);
  const m3 = await bildMessen(P, id3);
  await bild(P, 'b-grosses-bild.png');
  pruefe(`B5 ein großes Bild von einer Adresse (${Math.round(PNG_GROSS.length / 1024)} KB): Das Gerät holt es von selbst aus dem Dateispeicher, die Datei-Karte zeigt es als Bild (400×400, quadratisch am Schirm)`,
    !r3.fehler && geholt && m3?.geladen && m3.nw === 400 && m3.nh === 400 && Math.abs(m3.w / m3.h - 1) < 0.03 && m3.tag === 'IMG' && m3.quelle === 'blob:', [r3.text, geholt, m3]);
  const roh = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  pruefe('B6 … und das große Bild steht nicht im Stand des Browsers (der bleibt klein)', roh.length < 200_000 && !roh.includes(b64(PNG_GROSS).slice(0, 200)), roh.length);

  // Datei aus Text (CSV): Vorschau und Download
  const r4 = await hoch(c, { board: 'plan', name: 'zahlen.csv', text: CSV, x: -220, y: 180 });
  const id4 = neueKarte(r4.text);
  await erscheint(id4, 'file');
  const vorschau = await warteBis(async () => ((await karteAmSchirm(P, id4).locator('pre').first().textContent().catch(() => '')) ?? '').includes('Februar;980;mäßig'));
  const kopf4 = `${await karteAmSchirm(P, id4).locator('.file-titel').first().evaluate((e) => e.value ?? e.textContent).catch(() => '')} ${(await karteAmSchirm(P, id4).textContent()) ?? ''}`;
  const dl4 = await herunterladen(P, () => karteAmSchirm(P, id4).locator('button[title="Herunterladen"]').first().click());
  await bild(P, 'b-csv.png');
  pruefe('B7 CSV als Text: Die Datei-Karte nennt Name und Größe und zeigt den Inhalt als Text (Umlaute heil); ein Klick lädt genau diese Bytes unter diesem Namen herunter',
    !r4.fehler && vorschau && /zahlen\.csv/.test(kopf4) && dl4.name === 'zahlen.csv' && dl4.bytes.toString('utf8') === CSV, [r4.text, kopf4.slice(0, 80), dl4.name, dl4.bytes.length]);

  // PDF über den Upload in zwei Schritten
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pn-m568-b-'));
  writeFileSync(path.join(tmp, 'angebot.pdf'), PDF);
  const s1 = await hoch(c, { board: 'plan', name: 'angebot.pdf', upload_anfordern: true });
  const anf = anforderung(s1.text); geheim.adressen.push(anf.adresse);
  const lauf = await befehlAusfuehren(anf.befehl, tmp);
  const s2 = await hoch(c, { board: 'plan', name: 'angebot.pdf', upload_kennung: anf.id, x: 430, y: -225 });
  await erscheint(anf.id, 'file');
  const seiten = await warteBis(async () => /1 Seite/.test((await karteAmSchirm(P, anf.id).textContent().catch(() => '')) ?? ''), 30000);
  const gemalt = await warteBis(() => P.evaluate((k) => { const cv = document.querySelector(`.react-flow__node[data-id="${k}"] canvas`); return !!cv && cv.width > 20 && cv.height > 20; }, anf.id), 15000);
  await bild(P, 'b-pdf.png');
  pruefe('B8 PDF über zwei Schritte (Adresse anfordern, curl, abschließen): Die Datei-Karte erscheint, das Gerät holt das PDF aus dem Dateispeicher, liest es („1 Seite") und zeichnet die erste Seite',
    lauf.ok && !s2.fehler && seiten && gemalt, [lauf, s2.text, (await karteAmSchirm(P, anf.id).textContent().catch(() => '')) ?? '']);
  await karteAmSchirm(P, anf.id).locator('.pdf-thumb').click();   // die gezeichnete erste Seite: ein Klick klappt auf
  await karteAmSchirm(P, anf.id).locator('[data-taste="pdf-seite-wrap"]').waitFor({ state: 'visible', timeout: 15000 });
  const dlPdf = await herunterladen(P, () => karteAmSchirm(P, anf.id).locator('button[aria-label="Herunterladen"]').first().click());
  pruefe('B9 … aufgeklappt und heruntergeladen: dieselben Bytes, die curl hochgeladen hat', dlPdf.name === 'angebot.pdf' && dlPdf.bytes.equals(PDF), [dlPdf.name, dlPdf.bytes.length, PDF.length]);

  // Der Mensch arbeitet weiter: Die App schreibt ihren Stand — die Dateien der KI dürfen dabei nicht als Waisen verschwinden
  const versionVor = zeile(carla.id, 'umgebung.json').version;
  await neueNotiz(P, 'Mensch schreibt weiter');
  const appOben = await warteBis(() => zeile(carla.id, 'umgebung.json').version > versionVor && JSON.stringify(serverBoards(carla.id)).includes('Mensch schreibt weiter'));
  const um = serverUmgebung(carla.id);
  const planNachher = serverBoard(carla.id, 'plan');
  pruefe('B10 die App speichert Eigenes: Alle fünf Karten der KI stehen weiter im Konto, Umgebung und Dateispeicher behalten die drei Dateien (Bytes gleich, nichts gelöscht)',
    appOben && [id1, id2, id3, id4, anf.id].every((k) => planNachher.nodes.some((n) => n.id === k)) && [id3, id4, anf.id].every((k) => !!um.dateien?.[k]) && objekt(carla.id, id3).body.equals(PNG_GROSS) && objekt(carla.id, id4).body.toString('utf8') === CSV && objekt(carla.id, anf.id).body.equals(PDF)
    && !protokoll.some((p) => p.von === 'app' && p.m === 'DELETE' && /datei-/.test(p.pfad)) && ausDataUrl(planNachher.nodes.find((n) => n.id === id2).data.src).equals(PNG_KLEIN), [Object.keys(um.dateien ?? {}), planNachher.nodes.map((n) => n.id)]);

  // Ein zweites Gerät desselben Nutzers
  const g2 = await geraet(standMit([brett('leer', 'Leer', [])]));
  const P2 = g2.P;
  await P2.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await anmelden(P2, carla.email, carla.passwort);
  const dort = await warteBis(async () => (await zustand(P2)).boards.some((b) => b.id === 'plan' && [id1, id2, id3, id4, anf.id].every((k) => b.nodes.some((n) => n.id === k))), 30000);
  await P2.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click();
  await P2.waitForSelector(`.react-flow__node[data-id="${id1}"]`, { timeout: 20000 });
  await warteBis(async () => (await bildMessen(P2, id1))?.geladen && (await bildMessen(P2, id2))?.geladen && (await bildMessen(P2, id3))?.geladen, 30000);
  const z1 = await bildMessen(P2, id1); const z2 = await bildMessen(P2, id2); const z3 = await bildMessen(P2, id3);
  await bild(P2, 'b-zweites-geraet.png');
  pruefe('B11 ein zweites Gerät meldet sich an: Alle Karten kommen mit; SVG, PNG und das große Bild sind dort zu sehen (gleiche Farben und Maße)',
    dort && nahe(z1?.farbe, [255, 212, 0]) && z2?.nw === 120 && nahe(z2.farbe, [0, 80, 200]) && z3?.nw === 400 && z3.nh === 400, [dort, z1, z2, z3]);
  const dl2 = await herunterladen(P2, () => karteAmSchirm(P2, id4).locator('button[title="Herunterladen"]').first().click());
  const seiten2 = await warteBis(async () => /1 Seite/.test((await karteAmSchirm(P2, anf.id).textContent().catch(() => '')) ?? ''), 30000);
  pruefe('B12 … die CSV lässt sich dort mit denselben Bytes herunterladen, das PDF wird gelesen („1 Seite")', dl2.name === 'zahlen.csv' && dl2.bytes.toString('utf8') === CSV && seiten2, [dl2.name, seiten2]);
  pruefe('B13 keine Seitenfehler auf beiden Geräten', g.fehler.length === 0 && g2.fehler.length === 0, [...g.fehler, ...g2.fehler].slice(0, 3));
  await c.close(); await g.ctx.close(); await g2.ctx.close();
  rmSync(tmp, { recursive: true, force: true });
}

// ══ C: Lokaler Server (stdio) mit Sync-Ordner ══════════════════════════
if (will('C')) {
  console.log('\n════ C: Der lokale Server (stdio) – Bild im Board, Datei im Beipack der Sync-Datei; ein Pfad nur aus freigegebenen Ordnern ════');
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'pn-m568-'));
  const ordner = path.join(tmp, 'Nextcloud', 'PixiNotes'); mkdirSync(ordner, { recursive: true });
  const frei = path.join(tmp, 'Freigabe'); const privat = path.join(tmp, 'Privat'); mkdirSync(frei); mkdirSync(privat); mkdirSync(path.join(frei, 'unter'));
  writeFileSync(path.join(frei, 'foto.png'), PNG_GROSS);
  writeFileSync(path.join(frei, 'unter', 'klein.png'), PNG_KLEIN);
  writeFileSync(path.join(frei, 'notizen.exe'), 'MZ');
  writeFileSync(path.join(privat, 'schluessel.txt'), 'streng geheim');
  symlinkSync(path.join(privat, 'schluessel.txt'), path.join(frei, 'harmlos.txt'));   // Verknüpfung aus dem freigegebenen Ordner hinaus
  const datei = path.join(ordner, 'pixinotes-daten.json');
  const imOrdner = (n) => path.join(ordner, path.basename(n));
  const g = await geraet(standMit([brett('alt', 'Altes Board', [note('n1', 'Meine Notiz', 0, 0)])]), async (ctx) => {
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

  const lokal = async (...mehr) => { const c = new Client({ name: 'pruefung', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [LOKAL, '--ordner', ordner, ...mehr], stderr: 'ignore' })); return c; };
  const ohne = await lokal();
  const wOhne = (await ohne.listTools()).tools.find((x) => x.name === 'pixinotes_hochladen');
  const pfadOhne = await hoch(ohne, { board: 'alt', name: 'a.png', pfad: path.join(frei, 'foto.png') });
  await ohne.close();
  const c = await lokal('--dateien-aus', frei);
  const wMit = (await c.listTools()).tools.find((x) => x.name === 'pixinotes_hochladen');
  const lokalHinweis = c.getInstructions() ?? '';
  pruefe('C2 ohne --dateien-aus kennt der lokale Server keinen Pfad (das Feld fehlt, ein Aufruf damit hat keine Quelle); mit der Angabe gibt es ihn – den Upload in zwei Schritten gibt es mit dem Sync-Ordner nicht',
    !!wOhne && !('pfad' in wOhne.inputSchema.properties) && pfadOhne.fehler && /Die Quelle fehlt/.test(pfadOhne.text) && 'pfad' in wMit.inputSchema.properties && !('upload_anfordern' in wMit.inputSchema.properties) && /--dateien-aus/.test(wMit.description)
    && /bis 10 MB/.test(wMit.description) && /freigegebenen Ordnern/.test(lokalHinweis), [Object.keys(wOhne?.inputSchema?.properties ?? {}), pfadOhne.text]);

  const r1 = await hoch(c, { board: 'Altes Board', name: 'skizze.svg', text: SVG, x: -440, y: -380 });
  const id1 = neueKarte(r1.text);
  const r2 = await hoch(c, { board: 'alt', pfad: path.join(frei, 'foto.png'), x: -150, y: -380 });
  const id2 = neueKarte(r2.text);
  const r3 = await hoch(c, { board: 'alt', pfad: 'unter/klein.png', titel: 'Punkt', x: -440, y: -150 });
  const id3 = neueKarte(r3.text);
  const r4 = await hoch(c, { board: 'alt', name: 'zahlen.csv', text: CSV, x: 260, y: -380 });
  const id4 = neueKarte(r4.text);
  const inDatei = JSON.parse(readFileSync(datei, 'utf8'));
  const knoten = (id) => inDatei.boards.find((b) => b.id === 'alt').nodes.find((n) => n.id === id);
  pruefe('C3 lokal, Text → SVG: In der Sync-Datei steht die Bild-Karte mit dem Bild als data-Adresse; nichts im Beipack', !r1.fehler && knoten(id1)?.type === 'image' && ausDataUrl(knoten(id1).data.src).toString('utf8') === SVG && !inDatei.dateien?.[id1], r1.text);
  pruefe(`C4 lokal, Pfad aus dem freigegebenen Ordner: Die große Datei (${Math.round(PNG_GROSS.length / 1024)} KB) wird eine Datei-Karte, ihr Inhalt reist im Beipack (Base64, Bytes gleich, image/png); der Name kommt vom Pfad`,
    !r2.fehler && knoten(id2)?.type === 'file' && knoten(id2).data.name === 'foto.png' && knoten(id2).data.size === PNG_GROSS.length && inDatei.dateien?.[id2]?.mime === 'image/png' && Buffer.from(inDatei.dateien[id2].b64, 'base64').equals(PNG_GROSS), r2.text);
  pruefe('C5 … ein Pfad ohne Wurzel meint den freigegebenen Ordner (unter/klein.png → Bild-Karte 120×80 mit Titel)', !r3.fehler && knoten(id3)?.type === 'image' && ausDataUrl(knoten(id3).data.src).equals(PNG_KLEIN) && knoten(id3).data.titel === 'Punkt' && knoten(id3).width === 120, r3.text);
  pruefe('C6 lokal, Text → CSV: Datei-Karte, Inhalt im Beipack (text/csv, Bytes gleich)', !r4.fehler && knoten(id4)?.type === 'file' && inDatei.dateien?.[id4]?.mime === 'text/csv' && Buffer.from(inDatei.dateien[id4].b64, 'base64').toString('utf8') === CSV, r4.text);

  const kartenVor = inDatei.boards.find((b) => b.id === 'alt').nodes.length;
  const aussen = await hoch(c, { board: 'alt', pfad: path.join(privat, 'schluessel.txt') });
  const hoch2 = await hoch(c, { board: 'alt', pfad: '../Privat/schluessel.txt' });
  const hoch3 = await hoch(c, { board: 'alt', pfad: path.join(frei, '..', 'Privat', 'schluessel.txt') });
  const verknuepft = await hoch(c, { board: 'alt', pfad: path.join(frei, 'harmlos.txt') });
  const system = await hoch(c, { board: 'alt', pfad: '/etc/hostname', name: 'host.txt' });
  const fehlt = await hoch(c, { board: 'alt', pfad: path.join(frei, 'gibt-es-nicht.png') });
  const verzeichnis = await hoch(c, { board: 'alt', pfad: path.join(frei, 'unter'), name: 'unter.zip' });
  const programm = await hoch(c, { board: 'alt', pfad: path.join(frei, 'notizen.exe') });
  const nachher = JSON.parse(readFileSync(datei, 'utf8'));
  const allesGleich = [aussen, hoch2, hoch3, verknuepft, system, fehlt, verzeichnis].every((r) => r.fehler && /gibt es nicht, oder sie liegt nicht in einem freigegebenen Ordner/.test(r.text));
  pruefe('C7 außerhalb des freigegebenen Ordners wird nichts gelesen: absoluter Pfad, „../", eine Verknüpfung, die hinausführt, Systemdateien – immer dieselbe Meldung (sie verrät nicht, ob es die Datei gibt); auch ein Verzeichnis oder eine fehlende Datei',
    allesGleich && nachher.boards.find((b) => b.id === 'alt').nodes.length === kartenVor && !JSON.stringify(nachher).includes(Buffer.from('streng geheim').toString('base64')) && !JSON.stringify(nachher).includes('streng geheim'), [aussen.text, verknuepft.text, system.text]);
  pruefe('C8 auch aus dem freigegebenen Ordner gilt die Liste der Arten (.exe abgelehnt); eine private Adresse holt auch der lokale Server nicht',
    programm.fehler && /\.exe werden nicht angenommen/.test(programm.text) && (await hoch(c, { board: 'alt', url: 'https://127.0.0.1/a.png' })).fehler && /private, lokale/.test((await hoch(c, { board: 'alt', url: 'https://192.168.0.1/a.png' })).text), programm.text);
  const lese = await ruf(c, 'pixinotes_board_lesen', { board: 'alt' });
  pruefe('C9 der lokale Server liest Bild und Datei mit Name, Typ, Größe – ohne Inhalt', /Bild „skizze\.svg" · image\/svg\+xml/.test(lese.text) && /Datei „foto\.png" · image\/png · 4\d\d KB/.test(lese.text) && !/base64/.test(lese.text), lese.text.slice(0, 500));

  const da = await warteBis(() => P.evaluate((ids) => ids.every((id) => !!document.querySelector(`.react-flow__node[data-id="${id}"]`)), [id1, id2, id3, id4]), 30000, 400);
 
  await warteBis(async () => (await bildMessen(P, id1))?.geladen && (await bildMessen(P, id2))?.geladen && (await bildMessen(P, id3))?.geladen, 30000, 300);
  const m1 = await bildMessen(P, id1); const m2 = await bildMessen(P, id2); const m3 = await bildMessen(P, id3);
  await bild(P, 'c-lokal.png');
  pruefe('C10 die App bemerkt die Änderung im Ordner und zeigt alles ohne Klick: das SVG (gelber Kreis), die große Datei aus dem Beipack als Bild (400×400), das kleine PNG (120×80, blau)',
    da && nahe(m1?.farbe, [255, 212, 0]) && m2?.nw === 400 && m2.nh === 400 && m3?.nw === 120 && nahe(m3.farbe, [0, 80, 200]), [da, m1, m2, m3]);
  const dl = await herunterladen(P, () => karteAmSchirm(P, id4).locator('button[title="Herunterladen"]').first().click());
  pruefe('C11 die CSV aus dem Beipack lässt sich mit denselben Bytes herunterladen', dl.name === 'zahlen.csv' && dl.bytes.toString('utf8') === CSV, [dl.name, dl.bytes.length]);
  pruefe('C12 keine Seitenfehler', g.fehler.length === 0, g.fehler.slice(0, 3));
  await c.close(); await g.ctx.close();
  rmSync(tmp, { recursive: true, force: true }); rmSync(LOKAL, { force: true });
}
await browser?.close();

// ══ G: Quellen ═════════════════════════════════════════════════════════
if (will('G')) {
  console.log('\n════ G: Quellen – keine Migration, kein Verwaltungs-Schlüssel, Sandbox unverändert, eine Quelle für beide Server, Doku ════');
  const karte = lies('src/components/nodes/HtmlAppCard.tsx');
  pruefe('G1 die Sandbox der HTML-App-Karte ist unverändert', /const SANDBOX = '([^']+)';/.exec(karte)?.[1] === SANDBOX && (karte.match(/sandbox=\{SANDBOX\}/g) ?? []).length === 2);
  // (mcp/http.ts nennt „sb_secret_" nur, um einen solchen Schlüssel abzuweisen — m565 prüft das)
  const mcp = ['mcp/hochladen.ts', 'mcp/motor.ts', 'mcp/werkzeuge.ts', 'mcp/kontoSpeicher.ts', 'mcp/server.ts', 'mcp/speicher.ts', 'mcp/ablage.ts'].map(lies).join('\n');
  pruefe('G2 kein Verwaltungs-Schlüssel, nirgends; keine neue Migration, keine neue Regel am Dateispeicher (die signierte Adresse braucht nur die Regel „eigene Dateien anlegen" aus M329)',
    !/service_role|SERVICE_ROLE|sb_secret/.test(mcp) && !readdirSync(path.join(__repo, 'supabase', 'migrations')).some((f) => /m568|hochladen|upload/i.test(f))
    && /create policy "pixinotes eigene Dateien anlegen" on storage\.objects for insert to authenticated/.test(lies('supabase/migrations/20261106120000_konto_dateien.sql')) && /file_size_limit[\s\S]{0,80}52428800/.test(lies('supabase/migrations/20261106120000_konto_dateien.sql')));
  const lokal = lies('mcp/server.ts'); const fern = lies('mcp/http.ts');
  pruefe('G3 eine Quelle für beide Server: Das Werkzeug steht in werkzeuge.ts (acht Werkzeuge seit M573), die Prüfung in hochladen.ts – ohne Node-Module, damit sie auch in der Edge Function läuft',
    !/registerTool/.test(lokal) && !/registerTool/.test(fern) && (lies('mcp/werkzeuge.ts').match(/registerTool\(/g) ?? []).length === 8 && !/from 'node:|require\(/.test(lies('mcp/hochladen.ts')) && /export const VERSION = '1\.\d+\.\d+'/.test(lies('mcp/werkzeuge.ts')));
  pruefe('G4 der Pfad-Weg ist nur im lokalen Server gebaut und nur mit --dateien-aus; geprüft wird der echte Pfad (Verknüpfungen aufgelöst)',
    /--dateien-aus/.test(lokal) && /realpath/.test(lokal) && !/pfadLesen|realpath|node:fs/.test(fern) && /opt\.pfadLesen \?/.test(lies('mcp/werkzeuge.ts')));
  const plan = lies('src/lib/kiPlan.ts') + lies('src/lib/kiModule.ts');
  pruefe('G5 die eingebaute KI der App kennt die Operation nicht; die Karten sind die der App (makeImage, makeFile) – die Gestalt-Prüfung braucht kein neues Feld',
    !/"op":"hochladen"|'hochladen'/.test(plan) && /makeImage\(/.test(lies('mcp/motor.ts')) && /makeFile\(/.test(lies('mcp/motor.ts')) && /image: \{ felder: \{[^}]*src: 'text'/.test(lies('src/lib/sicherGestalt.ts')) && /file: \{ felder: \{[^}]*name: 'text'/.test(lies('src/lib/sicherGestalt.ts')));
  const doku = lies('docs/MCP.md');
  const notizen = readdirSync(path.join(__repo, 'docs/meilensteine')).join(' ');
  pruefe('G6 Meilenstein-Notiz und docs/MCP.md beschreiben das Hochladen: Wege, Grenzen in Zahlen, was ein Chat-Programm kann und was nicht, die signierte Adresse als Grenze',
    /M568/.test(notizen) && /pixinotes_hochladen/.test(doku) && /upload_anfordern/.test(doku) && /--dateien-aus/.test(doku) && /zwei Stunden/.test(doku) && /20 MB/.test(doku) && /50 MB/.test(doku) && /Speicher aufräumen/.test(doku) && /Anhang aus dem Gespräch/.test(doku));
  pruefe('G7 die Hilfe nennt das Hochladen – deutsch und englisch', /<li><b>[^<]*Bilder und Dateien[^<]*\(M568\)<\/b>[^\n]*nicht<\/b> weiterreichen/.test(lies('src/components/HelpOverlay.tsx')) && /<li><b>[^<]*images and files[^<]*\(M568\)<\/b>[^\n]*cannot<\/b> be passed on/.test(lies('src/components/HelpOverlayEn.tsx')));
}

app.close(); sbServer.close(); sbServer.closeAllConnections?.();
rmSync(PRUEFKERN, { force: true });
console.log(`\nM568: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
