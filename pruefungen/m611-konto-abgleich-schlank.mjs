/**
 * M611 — Konto-Abgleich schlank: Große eingebettete Inhalte liegen im Dateispeicher, im Board des Kontos ein Verweis.
 *
 * Anlass: Ein Board mit eingebetteten Bildern und PDFs wog im Konto mehrere Megabyte; jede kleine Änderung ließ den
 * Server die ganze Zeile lesen und neu schreiben. Diese Reihe misst am nachgebauten Konto-Server (Gerüst aus m524),
 * WAS an den Server geht — Bytes je Anfrage — und dass dabei nichts verloren geht:
 *
 *   U  Übersetzung (lib/kontoInhalte.ts): Kennung wie die Ablage des Geräts, Verweis als gültiges kleines Bild
 *      (besteht die strenge Bild-Prüfung älterer Fassungen), hin und zurück ohne Unterschied, Prüfsumme, Sonderfälle
 *   A  Gerät A lädt ein Board mit Bild und PDF hoch: Inhalte genau einmal im Dateispeicher, Zeile ohne data-URL;
 *      eine kleine Änderung danach kostet wenige KB und lädt nichts erneut
 *   B  zweites Gerät: sieht Bild und PDF vollständig, holt jeden Inhalt einmal; A ändert Text, B verschiebt das Bild →
 *      beides kommt an, kein Konflikt, kein Rückschreiber; Sicherung enthält das Bild; Start ohne Netz zeigt es
 *   L  Zeile in der alten, dicken Form (ältere App-Fassung): bleibt lesbar und wird mit dem nächsten eigenen Schreiben
 *      schlank — ohne dass sich der Inhalt ändert
 *   G  Gast per Link: bekommt die Adressen vom Gerät des Besitzers, sieht das Bild, schreibt mit Verweis zurück
 *   X  Verweis ohne erreichbares Objekt: ruhiger Platzhalter, nichts wird überschrieben; ein Gerät, das den Inhalt
 *      hat, reicht das Objekt nach, danach erscheint das Bild
 *   R  Signal statt Zeilen-Mitschnitt (vorbereitete Migration 20261216100000): Ein Server ohne die Migration lehnt
 *      die Signal-Themen ab und alles läuft wie bisher (A–X); mit ihr kommen Änderungen über das Signal an, auch wenn
 *      der Mitschnitt der Tabelle abgeschaltet ist
 *
 * Aufruf: node pruefungen/m611-konto-abgleich-schlank.mjs [U A B L G X R] [--laut]
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import path from 'node:path';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { deflateSync, crc32 } from 'node:zlib';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const PORT = 5611 + Number(process.env.PN_PORT_VERSATZ || 0);
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (abschnitt) => NUR.length === 0 || NUR.includes(abschnitt);
const LAUT = process.argv.includes('--laut');
const SD = mkdtempSync(path.join(tmpdir(), 'm611-'));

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
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

// ---------- Testinhalte ----------
/** Ein echtes PNG aus Rauschen (lässt sich nicht kleinrechnen): rund 37 000 Zeichen als data-URL */
function png(breite, hoehe, saat) {
  const stueck = (art, daten) => {
    const kopf = Buffer.alloc(8); kopf.writeUInt32BE(daten.length, 0); kopf.write(art, 4, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(art, 'latin1'), daten])) >>> 0, 0);
    return Buffer.concat([kopf, daten, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(breite, 0); ihdr.writeUInt32BE(hoehe, 4); ihdr[8] = 8; ihdr[9] = 2;
  const roh = Buffer.alloc((breite * 3 + 1) * hoehe);
  let s = saat >>> 0;
  for (let i = 0; i < roh.length; i += 1) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; roh[i] = i % (breite * 3 + 1) === 0 ? 0 : s >>> 24; }
  return `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), stueck('IHDR', ihdr), stueck('IDAT', deflateSync(roh)), stueck('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const BILD = png(96, 96, 611);
const BILD_2 = png(80, 80, 4711);
/** Ein kleines, gültiges PDF mit Füllzeilen (rund 20 000 Zeichen als data-URL) */
const PDF = `data:application/pdf;base64,${Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n${Array.from({ length: 220 }, (_, i) => `% Zeile ${i} ${'pixinotes '.repeat(6)}`).join('\n')}\ntrailer<</Root 1 0 R>>\n%%EOF\n`, 'latin1').toString('base64')}`;
/** Kennung eines Inhalts — die Rechnung der Geräte-Ablage (store/ablage.ts, M532), hier unabhängig nachgebaut */
function kennung(s) {
  const streu = (seed) => {
    let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < s.length; i += 1) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  };
  return `${streu(1).toString(36)}-${streu(7).toString(36)}-${s.length}`;
}
const K_BILD = kennung(BILD); const K_PDF = kennung(PDF); const K_BILD_2 = kennung(BILD_2);
/** Größte data-URL in einem Text (Zeichen) — 0: keine */
const groessteDataUrl = (text) => Math.max(0, ...[...String(text).matchAll(/data:[^"\\]*/g)].map((m) => m[0].length));

// ══ U: Übersetzung ═════════════════════════════════════════════════════
let ki = null;
{
  const datei = path.join(SD, 'kontoInhalte.mjs');
  execFileSync(path.join(__repo, 'node_modules/.bin/esbuild'), [path.join(__repo, 'src/lib/kontoInhalte.ts'), '--bundle', '--format=esm', '--platform=node', '--external:../store/ablageIdb', `--outfile=${datei}`, '--log-level=error']);
  ki = await import(pathToFileURL(datei).href);
}
if (will('U')) {
  console.log('\n════ U: Übersetzung – Kennung, Verweis, hin und zurück ════');
  pruefe('U1 die Kennung eines Inhalts ist die der Geräte-Ablage (gleiche Rechnung, gleiche Länge)', ki.kennungVon(BILD) === K_BILD && ki.kennungVon(PDF) === K_PDF, `${ki.kennungVon(BILD)} / ${K_BILD}`);
  const v = ki.verweisVon(K_BILD);
  pruefe('U2 ein Verweis nennt seine Kennung; ein gewöhnliches kleines Bild ist kein Verweis', ki.verweisKennung(v) === K_BILD && ki.verweisKennung(png(8, 8, 1)) === null && ki.verweisKennung(BILD) === null);
  // die strenge Bild-Prüfung älterer Fassungen (lib/sicher.ts, Kontakt-Foto) und ihre Schwelle fürs Auslagern
  pruefe('U3 der Verweis ist ein kleines PNG, das die strenge Bild-Prüfung älterer Fassungen besteht', /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(v) && v.length < 2000 && Buffer.from(v.slice(v.indexOf(',') + 1), 'base64').subarray(1, 4).toString('latin1') === 'PNG', `${v.length} Zeichen`);
  const karte = { id: 'i1', type: 'image', position: { x: 1, y: 2 }, data: { src: BILD, alt: 'x', zwei: [BILD, 'klein'], tief: { pdf: PDF } } };
  const board = { id: 'b', name: 'B', nodes: [karte, { id: 'n1', type: 'note', data: { blocks: [] } }] };
  const duenn = ki.schlank(board, () => true);
  const text = JSON.stringify(duenn);
  pruefe('U4 schlank: keine große data-URL mehr, Schlüsselfolge unverändert, Unbeteiligtes dasselbe Objekt', groessteDataUrl(text) < 2000 && JSON.stringify(Object.keys(duenn.nodes[0].data)) === JSON.stringify(Object.keys(karte.data)) && duenn.nodes[1] === board.nodes[1], `${groessteDataUrl(text)}`);
  pruefe('U5 … nur was erlaubt ist: ohne gesichertes Objekt bleibt der Inhalt im Board', ki.schlank(board, () => false).nodes[0].data.src === BILD && ki.schlank(board, (k) => k === K_PDF).nodes[0].data.tief.pdf !== PDF);
  pruefe('U6 … ein Verweis bleibt beim erneuten Schreiben derselbe Verweis', JSON.stringify(ki.schlank(JSON.parse(text), () => true)) === text);
  {
    // ein anderes Gerät: hat nichts, holt aus dem Dateispeicher
    const lager = new Map([[K_BILD, BILD], [K_PDF, PDF]]);
    const e = await ki.einsetzen(JSON.parse(text), { wurzeln: () => [], holen: async (k) => lager.get(k) ?? null, boardId: 'b' });
    pruefe('U7 einsetzen: aus dem Dateispeicher geholt ergibt genau den Stand von vorher', JSON.stringify(e.wert) === JSON.stringify(board) && e.offen.length === 0 && e.verweise.length === 2);
    pruefe('U8 … ein Gast kennt danach genau diese Verweise (und schickt nur sie als Verweis zurück)', ki.istBekannt('b', K_BILD) && !ki.istBekannt('b', K_BILD_2) && !ki.istBekannt('anderes', K_BILD));
    // dieses Gerät hat den Inhalt selbst: kein Netz nötig
    let gefragt = 0;
    const e2 = await ki.einsetzen(JSON.parse(text), { wurzeln: () => [board], holen: async () => { gefragt += 1; return null; } });
    pruefe('U9 hat das Gerät den Inhalt selbst, fragt es den Dateispeicher nicht', JSON.stringify(e2.wert) === JSON.stringify(board) && gefragt === 0 && e2.lokal.length === 2);
    // falscher Inhalt unter der Kennung, oder gar nichts
    const e3 = await ki.einsetzen(JSON.parse(text), { wurzeln: () => [], holen: async (k) => (k === K_BILD ? BILD_2 : null) });
    pruefe('U10 falscher oder fehlender Inhalt: Der Verweis bleibt stehen (nichts Falsches, nichts Leeres)', e3.offen.length === 2 && JSON.stringify(e3.wert) === text);
  }
  {
    const e = await ki.einsetzen(board, { wurzeln: () => [] });
    pruefe('U11 eine Zeile in der alten Form: unverändert gelesen, die dicke Karte ist vermerkt', e.wert === board && e.fett.join() === 'i1' && e.verweise.length === 0);
    const umlaut = `data:image/svg+xml;utf8,${'<svg>ä</svg>'.repeat(1200)}`;
    pruefe('U12 eine data-URL mit Zeichen außerhalb von ASCII bleibt im Board (käme als Text nicht sicher zurück)', ki.kennungVon(umlaut) === null && ki.schlank({ a: umlaut }, () => true).a === umlaut);
    pruefe('U13 offene Verweise: gemerkt, „weniger offen" erkannt, erledigt vergessen', ki.offenMerken('o', ['x', 'y']) === false && ki.offenIn('o') > 15000 && ki.offenMerken('o', ['x']) === true && ki.offenMerken('o', []) === true && ki.offenIn('o') === null);
  }
  {
    // sicherstellen: lädt nur, was das Verzeichnis nicht nennt, und genau einmal
    ki.lagerVergessen();
    const oben = [];
    const zugang = { liste: async () => new Set([K_PDF]), hochladen: async (k, t) => { oben.push([k, t.length]); return 'ok'; } };
    const n = await ki.sicherstellen(ki.inhalteIn(board), zugang);
    const n2 = await ki.sicherstellen(ki.inhalteIn(board), zugang);
    pruefe('U14 sicherstellen lädt nur, was im Dateispeicher fehlt – und kein zweites Mal', n === 1 && n2 === 0 && oben.length === 1 && oben[0][0] === K_BILD && oben[0][1] === BILD.length && ki.istGesichert(K_BILD) && ki.istGesichert(K_PDF));
    ki.lagerVergessen();
    const n3 = await ki.sicherstellen(ki.inhalteIn(board), { liste: async () => null, hochladen: async () => 'ok' });
    pruefe('U15 ist das Verzeichnis nicht lesbar, gilt nichts als gesichert (der Inhalt reist dann wie bisher)', n3 === 0 && !ki.istGesichert(K_BILD));
  }
}

if (will('U')) {
  // Der MCP-Server liest die Zeilen des Kontos so, wie sie dort stehen — beim Abrufen einer Karte löst er den Verweis auf
  const datei = path.join(SD, 'abruf.mjs');
  execFileSync(path.join(__repo, 'node_modules/.bin/esbuild'), [path.join(__repo, 'mcp/abruf.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${datei}`, '--log-level=error']);
  const { karteAbrufen } = await import(pathToFileURL(datei).href);
  const karte = { id: 'i1', type: 'image', position: { x: 0, y: 0 }, data: { src: ki.verweisVon(K_BILD), name: 'rauschen.png' } };
  const sp = (inhalt) => ({ name: 'Test', anhangBytes: async () => null, inhaltLesen: async (k) => (k === K_BILD ? inhalt : null) });
  const r = await karteAbrufen(karte, 'aktuell', 'bild', { sp: sp(BILD) });
  pruefe('U16 MCP-Server: „Datei abrufen" liefert für eine Bild-Karte mit Verweis das Bild aus dem Dateispeicher', r.bild?.mimeType === 'image/png' && r.bild.data === BILD.slice(BILD.indexOf(',') + 1), JSON.stringify(r).slice(0, 160));
  const r2 = await karteAbrufen(karte, 'aktuell', 'bild', { sp: sp(BILD_2) });
  const r3 = await karteAbrufen(karte, 'aktuell', 'bild', { sp: sp(null) });
  pruefe('U17 … ist der Inhalt nicht zu bekommen (oder ein anderer), sagt er das – und liefert nie das Platzhalter-Bild', 'grund' in r2 && 'grund' in r3 && !r2.bild && !r3.bild, JSON.stringify([r2, r3]).slice(0, 200));
}

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const T0 = Date.now();
const zeit = () => ((Date.now() - T0) / 1000).toFixed(2).padStart(7);

// ---------- Nachgebautes Supabase (Gerüst aus m524; dazu: Verzeichnis und signierte Adressen des Dateispeichers,
// board_aendern mit Vorbedingung, eine Freigabe mit Adressliste, Gast per Link) ----------
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const TOKEN_G = 'gasttoken6112345678901234';
const sb = {
  nutzer: new Map(), tokens: new Map(), refresh: new Map(), zeilen: new Map(), sockets: [], objekte: new Map(), n: 0, freigabeDateien: [],
  /** Kennt der Server die Signal-Themen (Migration 20261216100000)? Ohne sie lehnt er den Beitritt ab — wie heute */
  signalDa: false, signalBeitritte: [],
  /** `konto_dateien` aus der Publikation genommen (Migration 20261216110000): kein Zeilen-Mitschnitt mehr */
  ohneMitschnitt: false,
};
/** Protokoll: { t, geraet, art, info, status, bytes } — `bytes` = Länge dessen, was das Gerät geschickt hat */
const protokoll = [];
const log = (geraet, art, info = '', status = 200, bytes = 0) => {
  protokoll.push({ t: Date.now() - T0, geraet, art, info, status, bytes });
  if (LAUT) console.log(`    ${zeit()} ${geraet.padEnd(2)} ${art.padEnd(9)} ${status} ${bytes ? `${bytes} B ` : ''}${info}`);
};
const steuer = { offline: new Set() };
const seit = (marke, geraet, art, enthaelt = '') => protokoll.slice(marke).filter((p) => (!geraet || p.geraet === geraet) && p.art === art && p.info.includes(enthaelt));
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
const sortiert = (x) => Array.isArray(x) ? x.map(sortiert) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort((p, q) => p.length - q.length || (p < q ? -1 : 1)).map((k) => [k, sortiert(x[k])])) : x;
const b64url = (s) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (u, bis) => `${b64url('{"alg":"HS256"}')}.${b64url(JSON.stringify({ sub: u.id, email: u.email, exp: Math.floor(bis / 1000) }))}.sig${++sb.n}`;
const sitzungFuer = (u) => {
  const bis = Date.now() + 3600_000;
  const t = jwt(u, bis), r = `rt-${++sb.n}`;
  sb.tokens.set(t, { uid: u.id, bis }); sb.refresh.set(r, u.id);
  return { access_token: t, refresh_token: r, expires_in: 3600, token_type: 'bearer', user: { id: u.id, email: u.email } };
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
const melden = (uid, name, type) => {
  // das Signal der Datenbank: nur für die Umgebung, nur an das Thema des Besitzers, ohne Inhalt
  if (name === 'umgebung.json') {
    for (const s of sb.sockets) {
      if (steuer.offline.has(s.geraet) || !s.signale.has(`realtime:konto:${uid}`)) continue;
      try { s.ws.send(JSON.stringify({ topic: `realtime:konto:${uid}`, event: 'broadcast', payload: { event: 'konto', type: 'broadcast', payload: { name, user_id: uid, type } }, ref: null })); } catch { /* zu */ }
    }
  }
  if (sb.ohneMitschnitt) return;
  for (const s of sb.sockets) {
    if (!s.uid || s.uid !== uid || steuer.offline.has(s.geraet)) continue;
    if (!(s.filter ?? []).some((f) => f.table === 'konto_dateien' && f.filter === `user_id=eq.${uid}`)) continue;
    try { s.ws.send(JSON.stringify({ topic: 'realtime:konto', event: 'postgres_changes', payload: { ids: [1], data: { type, schema: 'public', table: 'konto_dateien', record: { name, user_id: uid }, old_record: { name, user_id: uid } } }, ref: null })); } catch { /* zu */ }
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
/** Wie board_aendern/gast_aendern auf dem Server: Patch einfügen, Umgebung nachführen */
const boardPatchen = (besitzer, boardId, p, savedAt) => {
  const name = `board-${boardId}.json`;
  const z = zeile(besitzer, name);
  const vor = z.version;
  const neu = schreib(besitzer, name, JSON.stringify(patchAuf(JSON.parse(z.inhalt), p)), 'application/json', 0);
  const um = zeile(besitzer, 'umgebung.json');
  const umVor = um.version;
  const u = JSON.parse(um.inhalt);
  u.boards[boardId] = `v${neu.version}`; u.savedAt = savedAt || new Date().toISOString(); u.basisEtag = String(um.version);
  const umNeu = schreib(besitzer, 'umgebung.json', JSON.stringify(sortiert(u)), 'application/json', 0).version;
  return { version: neu.version, vor, umgebung: umNeu, umgebung_vor: umVor, geprueft: true };
};
/** Welche Felder einer Karte sich gegenüber dem Stand des Servers ändern (nur Feldnamen, für das Protokoll) */
const anders = (x, y, pfad = '') => {
  if (JSON.stringify(x) === JSON.stringify(y)) return [];
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) || Array.isArray(y)) return [pfad || '.'];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => anders(x[k], y[k], pfad ? `${pfad}.${k}` : k));
};
const kartenKurz = (p) => { const vorher = new Map((serverBoard()?.nodes ?? []).map((n) => [n.id, n])); return (p.nodes?.set ?? []).map((o) => `${o.id}[${vorher.has(o.id) ? anders(vorher.get(o.id), o).slice(0, 6).join(',') : 'NEU'}]`).join('+'); };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
let besitzerUid = '';
function serverBoard() { try { return JSON.parse(zeileText(besitzerUid, 'board-bx.json')); } catch { return null; } }
async function dienste(ctx, geraet) {
  const json = (route, status, obj) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(obj) }).catch(() => {});
  await ctx.route(`${SB_URL}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const m = req.method();
    const pfad = decodeURIComponent(url.pathname);
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (steuer.offline.has(geraet)) { log(geraet, 'offline', pfad, 0); return route.abort('internetdisconnected').catch(() => {}); }
    const laenge = (req.postDataBuffer() ?? Buffer.alloc(0)).length;
    const body = () => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } };
    const eq = (k) => /^eq\.(.+)$/.exec(url.searchParams.get(k) ?? '')?.[1];
    // ---- signierte Adresse: ohne Anmeldung, ohne Schlüssel ----
    let t = /^\/storage\/v1\/object\/sign\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'GET') {
      const o = url.searchParams.get('token') === 'sig' ? sb.objekte.get(t[1]) : null;
      log(geraet, 'sign-ab', `${t[1]} ${o ? o.body.length : '–'} B`, o ? 200 : 400);
      return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : json(route, 400, { error: 'not found' });
    }
    if ((req.headers()['apikey'] ?? '') !== SB_KEY) return json(route, 401, { message: 'No API key found in request' });
    // ---- Gast per Link (ohne Anmeldung) ----
    if (pfad === '/rest/v1/rpc/gast_lesen' || pfad === '/rest/v1/rpc/gast_stand' || pfad === '/rest/v1/rpc/gast_aendern') {
      const b = body();
      const z = besitzerUid ? zeile(besitzerUid, 'board-bx.json') : null;
      if (b.p_token !== TOKEN_G || !z) return json(route, 200, null);
      if (pfad === '/rest/v1/rpc/gast_stand') return json(route, 200, { version: z.version, rolle: 'bearbeiten', optionen: {} });
      if (pfad === '/rest/v1/rpc/gast_lesen') {
        log(geraet, 'gast-lesen', `v${z.version} ${z.inhalt.length} Zeichen, ${sb.freigabeDateien.length} Adressen`);
        return json(route, 200, { board_id: 'bx', rolle: 'bearbeiten', besitzer: besitzerUid, inhalt: z.inhalt, version: z.version, dateien: sb.freigabeDateien, kanal: 'k611', optionen: {} });
      }
      const { wenn: _w, ...p } = b.p_patch ?? {};
      const kurz = kartenKurz(p);
      const r = boardPatchen(besitzerUid, 'bx', p);
      log(geraet, 'gast-patch', `nodes:${kurz}`, 200, laenge);
      return json(route, 200, { version: r.version, vor: r.vor, geprueft: true });
    }
    // ---- Auth ----
    if (pfad === '/auth/v1/signup' && m === 'POST') {
      const { email, password } = body();
      const u = { id: sb.nutzer.get(email)?.id ?? `uid-${++sb.n}`, email, passwort: password };
      sb.nutzer.set(email, u);
      besitzerUid ||= u.id;   // das erste Konto ist das des Besitzers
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
    const uid = uidAus(req);
    if (!uid) { log(geraet, 'auth', pfad, 401); return json(route, 401, { message: 'JWT expired' }); }
    // ---- Dateispeicher ----
    if (pfad === '/storage/v1/object/list/pixinotes' && m === 'POST') {
      const liste = [...sb.objekte.entries()].filter(([k]) => k.startsWith(`${uid}/`)).map(([k, o], i) => ({ name: k.slice(uid.length + 1), id: `o${i}`, updated_at: o.am, created_at: o.am, metadata: { size: o.body.length } }));
      log(geraet, 'verzeichnis', `${liste.length} Objekte`);
      return json(route, 200, liste);
    }
    t = /^\/storage\/v1\/object\/sign\/pixinotes\/(.+)$/.exec(pfad);
    if (t && m === 'POST') {
      const da = sb.objekte.has(t[1]) && t[1].startsWith(`${uid}/`);
      log(geraet, 'signieren', t[1], da ? 200 : 400);
      return da ? json(route, 200, { signedURL: `/object/sign/pixinotes/${t[1].split('/').map(encodeURIComponent).join('/')}?token=sig` }) : json(route, 400, { error: 'not found' });
    }
    t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/(.+)$/.exec(pfad);
    if (t) {
      const schluessel = t[1];
      if (!schluessel.startsWith(`${uid}/`)) return json(route, 403, { error: 'fremder Ordner' });
      if (m === 'POST' || m === 'PUT') {
        const inhalt = req.postDataBuffer() ?? Buffer.alloc(0);
        sb.objekte.set(schluessel, { body: inhalt, mime: req.headers()['content-type'] ?? 'application/octet-stream', am: new Date().toISOString() });
        log(geraet, 'datei-auf', schluessel, 200, inhalt.length);
        return json(route, 200, { Key: `pixinotes/${schluessel}` });
      }
      if (m === 'GET') {
        const o = sb.objekte.get(schluessel);
        log(geraet, 'datei-ab', `${schluessel} ${o ? o.body.length : '–'} B`, o ? 200 : 400);
        return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : json(route, 400, { error: 'not found' });
      }
      if (m === 'DELETE') { sb.objekte.delete(schluessel); return json(route, 200, {}); }
    }
    if (pfad.startsWith('/storage/v1/')) return json(route, 200, []);
    // ---- RPCs ----
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body();
      const alt = zeile(uid, 'umgebung.json');
      const wenn = b.p_wenn_version;
      const namen = (b.p_dateien ?? []).map((d) => `${d.name}(${String(d.inhalt ?? '').length})`).join(',');
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) { log(geraet, 'stapel', `VORBEDINGUNG [${namen}]`, 400, laenge); return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime ?? 'application/json', d.groesse ?? 0);
      const u = schreib(uid, 'umgebung.json', b.p_umgebung, 'application/json', String(b.p_umgebung ?? '').length);
      log(geraet, 'stapel', `[${namen}] → Umgebung v${u.version}`, 200, laenge);
      return json(route, 200, u.version);
    }
    if (pfad === '/rest/v1/rpc/board_aendern' && m === 'POST') {
      const b = body();
      const p = b.p_patch ?? {};
      const kurz = `${b.p_board_id} nodes:${kartenKurz(p)}`;
      const z = zeile(b.p_besitzer, `board-${b.p_board_id}.json`);
      if (b.p_besitzer !== uid || !z) return json(route, 400, { code: 'P0002', message: 'kein board' });
      const um = zeile(uid, 'umgebung.json');
      // Vorbedingung wie die Migration 20261125100000: nichts schreiben, wenn inzwischen ein anderer geschrieben hat
      if (b.p_wenn_umgebung != null && um && Number(b.p_wenn_umgebung) !== um.version) { log(geraet, 'patch', `${kurz} VORBEDINGUNG (Server v${um.version}, Gerät v${b.p_wenn_umgebung})`, 400, laenge); return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
      const r = boardPatchen(uid, b.p_board_id, p, b.p_saved_at);
      log(geraet, 'patch', `${kurz} → Board v${r.version}`, 200, laenge);
      return json(route, 200, r);
    }
    if (pfad === '/rest/v1/rpc/freigaben_annehmen' && m === 'POST') return json(route, 200, 0);
    if (pfad === '/rest/v1/rpc/freigaben_fuer_mich' && m === 'POST') return json(route, 200, []);
    if (pfad === '/rest/v1/rpc/board_kanal' && m === 'POST') return json(route, 200, null);
    // Eine Freigabe des Boards bx an ein anderes Konto: Daran schreibt das Gerät des Besitzers die Adressen (M384)
    if (pfad === '/rest/v1/board_freigaben') {
      if (m === 'GET' && eq('besitzer') === uid && uid === besitzerUid) return json(route, 200, [{ board_id: 'bx', dateien: sb.freigabeDateien }]);
      if (m === 'PATCH' && eq('besitzer') === uid && eq('board_id') === 'bx') { sb.freigabeDateien = body().dateien ?? []; log(geraet, 'adressen', `${sb.freigabeDateien.map((d) => d.id.slice(0, 14)).join(' ')}`, 200, laenge); return route.fulfill({ status: 204, headers: cors, body: '' }); }
      return json(route, 200, []);
    }
    if (pfad === '/rest/v1/board_einladungen') return json(route, 200, []);
    // ---- konto_dateien ----
    if (pfad === '/rest/v1/konto_dateien') {
      const fName = eq('name');
      const select = (url.searchParams.get('select') ?? '*').split(',');
      const projiziere = (z) => (select.includes('*') ? z : Object.fromEntries(select.map((k) => [k, z[k]])));
      let x = zeilenVon(uid); if (fName !== undefined) x = x.filter((z) => z.name === fName);
      if (m === 'GET') {
        const art = select.includes('inhalt') || select.includes('*') ? 'lesen' : fName ? 'kopf' : 'liste';
        const antwort = JSON.stringify(x.map(projiziere));
        log(geraet, art, `${fName ?? '(alle)'} v${x[0]?.version ?? '–'} ${art === 'lesen' ? `${antwort.length} Zeichen` : ''}`);
        return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: antwort }).catch(() => {});
      }
      if (m === 'DELETE') { for (const z of x) sb.zeilen.delete(`${uid}/${z.name}`); return route.fulfill({ status: 204, headers: cors, body: '' }); }
      return json(route, 405, { message: 'nur GET/DELETE im Mock' });
    }
    return json(route, 404, { message: `unbekannt: ${m} ${pfad}` });
  });
  await ctx.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const eintrag = { ws, uid: null, filter: [], geraet, signale: new Set() };
    sb.sockets.push(eintrag);
    ws.onMessage((roh) => {
      const j = JSON.parse(String(roh));
      if (j.event === 'phx_join' && /^realtime:(konto|board):/.test(String(j.topic))) {
        // privater Kanal: nur mit der Richtlinie aus der Migration, nur das eigene Thema
        const e = sb.tokens.get(j.payload?.access_token);
        const darf = sb.signalDa && j.payload?.config?.private === true && !!e && j.topic === `realtime:konto:${e.uid}`;
        sb.signalBeitritte.push({ geraet, topic: j.topic, darf });
        if (darf) eintrag.signale.add(j.topic);
        ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: darf ? { status: 'ok', response: {} } : { status: 'error', response: { reason: 'Unauthorized: You do not have permissions to read from this Channel topic' } }, ref: j.ref }));
        return;
      }
      if (j.event === 'phx_join' && typeof j.topic === 'string' && !j.topic.startsWith('realtime:pn-') && j.topic === 'realtime:konto') {
        const e = sb.tokens.get(j.payload?.access_token);
        eintrag.uid = e?.uid ?? null;
        eintrag.filter = j.payload?.config?.postgres_changes ?? [];
        ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: { postgres_changes: eintrag.filter.map((_, i) => ({ id: i + 1 })) } }, ref: j.ref }));
      } else if (j.event === 'phx_join') {
        ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: j.ref }));
      } else if (j.event === 'heartbeat') {
        ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: j.ref }));
      } else if (j.event === 'access_token') {
        const e = sb.tokens.get(j.payload?.access_token); if (e) eintrag.uid = e.uid;
      }
    });
    ws.onClose(() => { sb.sockets = sb.sockets.filter((s) => s !== eintrag); });
  });
}

// ---------- Geräte ----------
const note = (id, text, x, y) => ({ id, type: 'note', width: 130, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const RUHIG = { fangLinien: false, gridSnap: false };
const standA = () => ({
  boards: [{ id: 'bx', name: 'Planung', edges: [], drawings: [], comments: [], nodes: [
    // (weit genug auseinander, dass kein Zug dieser Reihe eine Karte unter eine andere schiebt)
    note('n1', 'Erste Notiz', 0, 0), note('n2', 'Zweite Notiz', 0, 330),
    { id: 'i1', type: 'image', width: 200, position: { x: 240, y: 0 }, data: { src: BILD, name: 'rauschen.png' } },
    { id: 'f1', type: 'file', width: 300, position: { x: 620, y: 0 }, data: { name: 'bericht.pdf', mime: 'application/pdf', size: 1400, dataUrl: PDF } },
  ] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['bx'] }] }],
  activeId: 'bx', view: 'board', ...RUHIG,
});
const standLeer = (n) => ({
  boards: [{ id: `leer${n}`, name: 'Neu', edges: [], drawings: [], comments: [], nodes: [] }],
  spaces: [{ id: `sl${n}`, name: 'Privat', projects: [{ id: `pl${n}`, name: 'Eigenes', boardIds: [`leer${n}`] }] }],
  activeId: `leer${n}`, view: 'board', ...RUHIG,
});
async function geraet(name, stand, adresse = '') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce', acceptDownloads: true });
  await dienste(ctx, name);
  await ctx.addInitScript(({ st, konfig }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2 }));
    localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    if (st) localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: { url: SB_URL, key: SB_KEY } });
  const P = await ctx.newPage();
  const g = { ctx, P, name, toasts: [], fehler: [] };
  P.on('pageerror', (e) => { g.fehler.push(e.message); console.log(`    PAGEERROR[${name}]:`, e.message); });
  P.on('dialog', (d) => d.accept());
  await P.exposeFunction('__m611Toast', (text) => { g.toasts.push(text); if (LAUT) console.log(`    ${zeit()} ${name.padEnd(2)} TOAST     ${text}`); });
  await P.goto(`http://localhost:${PORT}/${adresse}`, { waitUntil: 'networkidle' });
  await P.evaluate(() => {
    const gesehen = new WeakSet();
    new MutationObserver(() => { for (const el of document.querySelectorAll('.toast')) { if (gesehen.has(el)) continue; gesehen.add(el); setTimeout(() => window.__m611Toast(el.textContent ?? ''), 60); } }).observe(document.body, { childList: true, subtree: true });
  });
  await P.waitForSelector('.react-flow__pane', { timeout: 20000 });
  return g;
}
async function warteBis(fn, ms = 20000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await warte(150); }
  return !!(await fn());
}
async function anmelden(P, email, pass, neu) {
  await P.locator('[data-taste="einstellungen"]').click();
  await einstBereich(P, 'Daten');
  await syncWeg(P, 'Konto');
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) await P.locator('[data-taste="konto-mail"] details summary').click();
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator(`[data-taste="${neu ? 'konto-neu' : 'konto-passwort'}"]`).click();
  await warteBis(async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 15000);
  await P.keyboard.press('Escape');
  await P.waitForSelector('.einst', { state: 'detached', timeout: 10000 }).catch(() => {});
}
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const karteVon = (P, id, boardId = 'bx') => zustand(P).then((s) => s.boards.find((b) => b.id === boardId)?.nodes.find((n) => n.id === id));
/** Das Bild einer Karte, wie es auf dem Bildschirm steht: Breite des geladenen Bildes und seine Quelle */
const bildVon = (P, id) => P.evaluate((kid) => {
  const img = document.querySelector(`.react-flow__node[data-id="${kid}"] img`);
  return img ? { breite: img.naturalWidth, src: img.getAttribute('src') ?? '' } : null;
}, id);
/** Ein Eintrag der Geräte-Ablage (IndexedDB) — dort liegt, was der Store an großen Inhalten hält */
const ausAblage = (P, k) => P.evaluate((schluessel) => new Promise((fertig) => {
  const auf = indexedDB.open('pixinotes-sync');
  auf.onerror = () => fertig(null);
  auf.onsuccess = () => { try { const r = auf.result.transaction('kv').objectStore('kv').get(schluessel); r.onsuccess = () => fertig(r.result ?? null); r.onerror = () => fertig(null); } catch { fertig(null); } };
}), `pixinotes-ablage:${k}`);
const lagenVon = (P) => P.evaluate(() => Object.fromEntries([...document.querySelectorAll('.react-flow__node')].map((el) => {
  const m = /translate\(\s*(-?[\d.e+-]+)px,\s*(-?[\d.e+-]+)px/.exec(el.style.transform) ?? [];
  return [el.dataset.id, `${Math.round(Number(m[1]))},${Math.round(Number(m[2]))}`];
})));
const greifpunkt = (P, id) => P.evaluate((kid) => {
  const karte = document.querySelector(`.react-flow__node[data-id="${kid}"]`);
  if (!karte) return null;
  const r = karte.getBoundingClientRect();
  for (const dy of [7, 9, 5, 11, r.height - 7, r.height / 2]) {
    for (let dx = 14; dx < r.width - 14; dx += 12) {
      const x = r.left + dx; const y = r.top + dy;
      if (x < 330 || x > 1380 || y < 110 || y > 840) continue;
      const el = document.elementFromPoint(x, y);
      if (el && el.closest('.react-flow__node') === karte && !el.closest('.nodrag, button, input, [contenteditable="true"], .react-flow__resize-control')) return [x, y];
    }
  }
  return null;
}, id);
/** Karte mit Alt ziehen (niemand weicht aus); liefert die neue Lage oder null */
async function ziehen(P, id, dx, dy) {
  const g = await greifpunkt(P, id);
  if (!g) return null;
  const vorher = (await lagenVon(P))[id];
  await P.mouse.move(g[0], g[1]); await P.keyboard.down('Alt'); await P.mouse.down();
  await P.mouse.move(g[0] + dx / 2, g[1] + dy / 2, { steps: 4 });
  await P.mouse.move(g[0] + dx, g[1] + dy, { steps: 4 }); await P.mouse.up(); await P.keyboard.up('Alt');
  let neu = vorher;
  await warteBis(async () => { neu = (await lagenVon(P))[id]; return neu !== vorher; }, 2000);
  return neu === vorher ? null : neu;
}
const leerKlick = async (P) => {
  const p = await P.evaluate(() => {
    for (let y = 760; y >= 500; y -= 26) for (let x = 1400; x >= 360; x -= 26) { if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; }
    return null;
  });
  if (p) await P.mouse.click(p[0], p[1]);
};
const serverKarte = (id) => serverBoard()?.nodes.find((n) => n.id === id);
const lage = (n) => (n ? `${Math.round(n.position.x)},${Math.round(n.position.y)}` : '–');
const objektNamen = () => [...sb.objekte.keys()].filter((k) => k.includes('/inhalt-')).map((k) => k.slice(k.indexOf('/') + 1)).sort();
/** Das Konto ist auf dem Stand des Geräts: nichts Ungesichertes mehr */
const gesichert = (P) => warteBis(() => P.evaluate(() => !localStorage.getItem('pixinotes:konto-dirty')), 20000);

if (will('A') || will('B') || will('L') || will('G') || will('X') || will('R')) {
  // ══ A ═════════════════════════════════════════════════════════════════
  console.log('\n════ A: Hochladen – Inhalte einmal in den Dateispeicher, die Zeile ohne data-URL ════');
  const A = await geraet('A', standA());
  const dick = JSON.stringify(standA().boards[0]).length;
  await anmelden(A.P, 'ich@beispiel.de', 'geheim-611', true);
  await warteBis(() => !!zeile(besitzerUid, 'board-bx.json') && !!zeile(besitzerUid, 'umgebung.json'));
  await gesichert(A.P);
  {
    const text = zeileText(besitzerUid, 'board-bx.json');
    const auf = seit(0, 'A', 'datei-auf', '/inhalt-');
    console.log(`    Board mit Inhalten: ${kb(dick)} · im Konto: ${kb(text.length)} · Dateispeicher: ${auf.map((p) => kb(p.bytes)).join(' + ')}`);
    pruefe(`A1 die Zeile im Konto trägt keine große data-URL mehr (${kb(text.length)} statt ${kb(dick)})`, text.length > 300 && text.length < 6000 && groessteDataUrl(text) < 2000, `${text.length} Zeichen, größte data-URL ${groessteDataUrl(text)}`);
    pruefe('A2 Bild und PDF liegen im Dateispeicher – unter ihrer Kennung, je genau einmal hochgeladen', JSON.stringify(objektNamen()) === JSON.stringify([`inhalt-${K_BILD}`, `inhalt-${K_PDF}`].sort()) && auf.length === 2, `${objektNamen()} / ${auf.length} Uploads`);
    pruefe('A3 … als die data-URL selbst (Text): genau der Inhalt der Karte', sb.objekte.get(`${besitzerUid}/inhalt-${K_BILD}`)?.body.toString('utf8') === BILD && sb.objekte.get(`${besitzerUid}/inhalt-${K_PDF}`)?.body.toString('utf8') === PDF);
    pruefe('A4 im Board steht dafür je ein Verweis mit der Kennung des Inhalts', ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD && ki.verweisKennung(serverKarte('f1')?.data.dataUrl) === K_PDF);
    pruefe('A5 auf dem Gerät selbst hat sich nichts geändert: Das Bild steht da, der Store hält den Inhalt', (await bildVon(A.P, 'i1'))?.breite === 96 && (await bildVon(A.P, 'i1'))?.src === BILD);
    // die Ablage des Geräts nennt denselben Inhalt mit derselben Kennung (M532) — daran findet ein Gerät Inhalte des Kontos bei sich
    const k = await karteVon(A.P, 'i1');
    pruefe('A6 die Ablage des Geräts führt den Inhalt unter derselben Kennung', k?.data.src === `pixinotes-ablage:${K_BILD}` || k?.data.src === BILD, String(k?.data.src).slice(0, 60));
  }
  {
    const marke = protokoll.length;
    const neu = await ziehen(A.P, 'n2', 40, 40);
    await warteBis(() => lage(serverKarte('n2')) === neu);
    await gesichert(A.P);
    const schreiben = [...seit(marke, 'A', 'patch'), ...seit(marke, 'A', 'stapel')];
    const bytes = schreiben.reduce((s, p) => s + p.bytes, 0);
    console.log(`    kleine Änderung (Notiz verschoben): ${schreiben.length} Anfrage(n), ${bytes} B`);
    pruefe(`A7 eine kleine Änderung danach kostet wenige KB (${bytes} B) – und geht kartenweise`, !!neu && schreiben.length >= 1 && bytes > 0 && bytes < 4000 && seit(marke, 'A', 'patch').length >= 1, `${schreiben.map((p) => `${p.art} ${p.bytes}`)}`);
    pruefe('A8 … kein Inhalt wird erneut hochgeladen', seit(marke, 'A', 'datei-auf').length === 0);
    // das Bild selbst verschieben: Die Karte reist – mit Verweis
    const marke2 = protokoll.length;
    const neuBild = await ziehen(A.P, 'i1', 30, 40);
    await warteBis(() => lage(serverKarte('i1')) === neuBild);
    await gesichert(A.P);
    const p2 = seit(marke2, 'A', 'patch');
    pruefe(`A9 das Bild verschieben: Die Karte reist mit Verweis (${p2.reduce((s, p) => s + p.bytes, 0)} B), nichts wird hochgeladen`, !!neuBild && p2.length >= 1 && p2.every((p) => p.bytes < 4000) && seit(marke2, 'A', 'datei-auf').length === 0 && ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD, `${p2.map((p) => p.bytes)}`);
  }
  {
    // Das Gerät des Besitzers schreibt nach dem Hochladen die signierten Adressen an Link und Freigabe (wie bei Anhängen)
    pruefe('A10 die Adressen der Inhalte stehen an der Freigabe des Boards (für Gäste)', await warteBis(() => sb.freigabeDateien.filter((d) => d.id.startsWith('inhalt-')).length === 2, 15000) && sb.freigabeDateien.every((d) => /^https:\/\/test\.supabase\.co\/storage\/v1\/object\/sign\/pixinotes\//.test(d.url)), JSON.stringify(sb.freigabeDateien.map((d) => d.id)));
  }

  // ══ B ═════════════════════════════════════════════════════════════════
  let B = null;
  if (will('B') || will('L') || will('X')) {
    console.log('\n════ B: Zweites Gerät – sieht alles, holt jeden Inhalt einmal; gleichzeitige Änderungen ════');
    const marke = protokoll.length;
    B = await geraet('B', standLeer(2));
    await anmelden(B.P, 'ich@beispiel.de', 'geheim-611', false);
    await warteBis(async () => (await zustand(B.P)).boards.some((b) => b.id === 'bx'));
    await B.P.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click().catch(() => {});
    await warteBis(async () => (await bildVon(B.P, 'i1'))?.breite === 96);
    const bild = await bildVon(B.P, 'i1');
    pruefe('B1 das zweite Gerät zeigt das Bild vollständig (dieselbe data-URL wie auf Gerät A)', bild?.breite === 96 && bild.src === BILD, `${bild?.breite} / ${bild?.src.length}`);
    await warteBis(async () => (await ausAblage(B.P, K_PDF)) === PDF, 8000);
    const f = await karteVon(B.P, 'f1');
    pruefe('B2 … und hält das PDF vollständig (Byte für Byte der Inhalt von Gerät A)', (f?.data.dataUrl === PDF) || (f?.data.dataUrl === `pixinotes-ablage:${K_PDF}` && (await ausAblage(B.P, K_PDF)) === PDF), String(f?.data.dataUrl).slice(0, 50));
    const geholt = seit(marke, 'B', 'datei-ab', '/inhalt-');
    const gelesen = seit(marke, 'B', 'lesen', 'board-bx.json');
    pruefe(`B3 dafür lud es eine kleine Zeile (${gelesen[0]?.info.match(/(\d+) Zeichen/)?.[1]} Zeichen) und jeden Inhalt genau einmal`, geholt.length === 2 && gelesen.length >= 1 && gelesen.every((p) => Number(p.info.match(/(\d+) Zeichen/)?.[1]) < 8000), `${geholt.length} Abrufe`);
    pruefe('B4 … ohne selbst etwas hochzuladen oder zurückzuschreiben', seit(marke, 'B', 'datei-auf').length === 0 && seit(marke, 'B', 'patch').length === 0 && seit(marke, 'B', 'stapel').length === 0, `${seit(marke, 'B', 'stapel').map((p) => p.info)}`);
    {
      // A ändert Text (verschiebt eine Notiz), B verschiebt das Bild — praktisch gleichzeitig
      const m2 = protokoll.length;
      const [lageN, lageI] = await Promise.all([ziehen(A.P, 'n1', 20, 40), ziehen(B.P, 'i1', 30, 30)]);
      await warteBis(() => lage(serverKarte('n1')) === lageN && lage(serverKarte('i1')) === lageI, 25000);
      await gesichert(A.P); await gesichert(B.P);
      await warteBis(async () => (await lagenVon(A.P)).i1 === lageI && (await lagenVon(B.P)).n1 === lageN, 25000);
      const la = await lagenVon(A.P); const lb = await lagenVon(B.P);
      pruefe('B5 A verschiebt eine Notiz, B das Bild: Beides kommt auf dem Server und auf beiden Geräten an', !!lageN && !!lageI && la.i1 === lageI && la.n1 === lageN && lb.i1 === lageI && lb.n1 === lageN, `A ${JSON.stringify(la)} B ${JSON.stringify(lb)} soll n1=${lageN} i1=${lageI}`);
      const pB = seit(m2, 'B', 'patch');
      pruefe(`B6 … das Bild reiste von B als Verweis (${pB.map((p) => p.bytes).join('+')} B), nicht als Inhalt; nichts wurde hochgeladen`, pB.length >= 1 && pB.every((p) => p.bytes < 4000) && seit(m2, '', 'datei-auf').length === 0 && seit(m2, '', 'stapel').every((p) => p.bytes < 6000));
      pruefe('B7 … kein Konflikt, kein Rückschreiber: Der Server hält weiter den Verweis, beide Geräte das Bild', ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD && (await bildVon(A.P, 'i1'))?.src === BILD && (await bildVon(B.P, 'i1'))?.src === BILD && ![...A.toasts, ...B.toasts].some((t) => /weichen ab|Konflikt/i.test(t)), `${[...A.toasts, ...B.toasts].join(' | ')}`);
      // Ruhe: Kein Gerät schreibt hinterher noch etwas (ein Rückschreiber käme binnen eines Takts)
      const m3 = protokoll.length;
      // M585 bewusst fest: Es wird gemessen, dass in einem vollen Abgleich-Takt (10 s) NICHTS geschrieben wird
      await warte(11000);
      pruefe('B8 … und danach bleibt es ruhig (kein Gerät schreibt einen älteren Stand nach)', seit(m3, '', 'patch').length === 0 && seit(m3, '', 'stapel').length === 0 && seit(m3, '', 'datei-auf').length === 0, `${protokoll.slice(m3).filter((p) => ['patch', 'stapel', 'datei-auf'].includes(p.art)).map((p) => `${p.geraet} ${p.art} ${p.info}`)}`);
    }
    {
      // Sicherung von Gerät B: Der Export liest aus dem Store — dort steht der Inhalt, nicht der Verweis
      await B.P.locator('[data-taste="einstellungen"]').click();
      await einstBereich(B.P, 'daten');
      const [dl] = await Promise.all([B.P.waitForEvent('download'), B.P.locator('[data-taste="alles-sichern"]').click()]);
      const pfad = path.join(SD, 'sicherung.pixinotes'); await dl.saveAs(pfad);
      const datei = readFileSync(pfad).toString('latin1');
      // (die Sicherung legt große Inhalte als Dateien ab oder als Text ins Board — beides zählt; der Verweis nicht)
      const drin = (dataUrl) => datei.includes(dataUrl.slice(dataUrl.indexOf(',') + 1, dataUrl.indexOf(',') + 400)) || datei.includes(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64').subarray(40, 240).toString('latin1'));
      pruefe('B9 „Alles sichern" auf dem zweiten Gerät enthält Bild und PDF als Inhalt – keinen Verweis', drin(BILD) && drin(PDF) && !datei.includes(Buffer.from('pixinotes-inhalt:1:').toString('base64').slice(0, 20)) && !datei.includes('pixinotes-inhalt:1:'), `${datei.length} B, Bild ${drin(BILD)}, PDF ${drin(PDF)}`);
      await B.P.keyboard.press('Escape');
      await B.P.waitForSelector('.einst', { state: 'detached', timeout: 10000 }).catch(() => {});
    }
    {
      // Start ohne Netz: Der Stand des Geräts trägt die Inhalte selbst
      steuer.offline.add('B');
      await B.P.reload({ waitUntil: 'domcontentloaded' });
      await warteBis(async () => (await bildVon(B.P, 'i1'))?.breite === 96, 20000);
      pruefe('B10 Start ohne Netz: Das Bild steht da (der Store hält den Inhalt, nicht den Verweis)', (await bildVon(B.P, 'i1'))?.src === BILD);
      steuer.offline.delete('B');
      await B.P.evaluate(() => window.dispatchEvent(new Event('online')));
    }
  }

  // ══ L ═════════════════════════════════════════════════════════════════
  if (will('L')) {
    console.log('\n════ L: Zeile in der alten Form – lesbar, und mit dem nächsten eigenen Schreiben schlank ════');
    // Ein Gerät mit älterer App-Fassung schreibt das Board mit allen Inhalten darin (hier: direkt auf dem Server)
    const alt = serverBoard();
    alt.nodes = alt.nodes.map((n) => (n.id === 'i1' ? { ...n, data: { ...n.data, src: BILD } } : n.id === 'f1' ? { ...n, data: { ...n.data, dataUrl: PDF } } : n));
    // (das neue Bild in genau der Gestalt, die ein Gerät einer Bildkarte gibt — sonst richtete das erste Gerät, das sie
    // zeigt, sie erst her und schriebe sie von sich aus zurück; das hat mit dieser Reihe nichts zu tun)
    const vorlage = alt.nodes.find((n) => n.id === 'i1');
    alt.nodes.push({ ...vorlage, id: 'i2', position: { x: 700, y: 380 }, data: { ...vorlage.data, src: BILD_2, name: 'neu.png' } });
    const z = schreib(besitzerUid, 'board-bx.json', JSON.stringify(alt), 'application/json', 0);
    const um = JSON.parse(zeileText(besitzerUid, 'umgebung.json'));
    um.boards.bx = `v${z.version}`; um.savedAt = new Date().toISOString(); um.basisEtag = String(zeile(besitzerUid, 'umgebung.json').version);
    const marke = protokoll.length;
    schreib(besitzerUid, 'umgebung.json', JSON.stringify(sortiert(um)), 'application/json', 0);
    const dickZeichen = zeileText(besitzerUid, 'board-bx.json').length;
    await warteBis(async () => (await bildVon(A.P, 'i2'))?.breite === 80, 25000);
    pruefe(`L1 die dicke Zeile (${kb(dickZeichen)}) wird gelesen wie bisher: Das neue Bild erscheint, das alte bleibt`, (await bildVon(A.P, 'i2'))?.src === BILD_2 && (await bildVon(A.P, 'i1'))?.src === BILD);
    // M585 bewusst fest: gemessen wird, dass das Gerät von sich aus NICHTS schreibt (kein Massenlauf) — ein Takt
    await warte(11000);
    pruefe('L2 … und bleibt liegen, solange niemand das Board ändert (kein Massenlauf)', seit(marke, 'A', 'patch').length === 0 && seit(marke, 'A', 'stapel').length === 0 && zeileText(besitzerUid, 'board-bx.json').length === dickZeichen, `${seit(marke, 'A', 'patch').map((p) => p.info)}`);
    const m2 = protokoll.length;
    const neu = await ziehen(A.P, 'n2', 30, 30);
    await warteBis(() => lage(serverKarte('n2')) === neu && zeileText(besitzerUid, 'board-bx.json').length < 8000, 25000);
    await gesichert(A.P);
    const text = zeileText(besitzerUid, 'board-bx.json');
    const pA = seit(m2, 'A', 'patch');
    pruefe(`L3 mit der nächsten eigenen Änderung wird die Zeile schlank (${kb(dickZeichen)} → ${kb(text.length)}); der Patch dazu: ${pA.map((p) => p.bytes).join('+')} B`, !!neu && text.length < 8000 && groessteDataUrl(text) < 2000 && pA.every((p) => p.bytes < 8000), `${text.length} Zeichen, Zug ${neu}, Server ${lage(serverKarte('n2'))}`);
    pruefe('L4 … nur das neue Bild ging dafür in den Dateispeicher (die bekannten lagen schon dort)', seit(m2, 'A', 'datei-auf').length === 1 && seit(m2, 'A', 'datei-auf')[0].info.endsWith(`inhalt-${K_BILD_2}`) && objektNamen().length === 3, `${seit(m2, 'A', 'datei-auf').map((p) => p.info)}`);
    const s = serverBoard();
    pruefe('L5 … am Inhalt hat sich dabei nichts geändert: dieselben Karten an derselben Stelle, je mit ihrem Verweis', s.nodes.length === alt.nodes.length && ['i1', 'i2', 'f1', 'n1'].every((id) => lage(s.nodes.find((n) => n.id === id)) === lage(alt.nodes.find((n) => n.id === id))) && ki.verweisKennung(serverKarte('i2')?.data.src) === K_BILD_2 && ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD && ki.verweisKennung(serverKarte('f1')?.data.dataUrl) === K_PDF);
    pruefe('L6 … und auf den Geräten stehen weiter die Bilder', (await bildVon(A.P, 'i1'))?.src === BILD && (await bildVon(A.P, 'i2'))?.src === BILD_2 && (!B || await warteBis(async () => (await bildVon(B.P, 'i2'))?.src === BILD_2, 25000)));
  }

  // ══ G ═════════════════════════════════════════════════════════════════
  if (will('G')) {
    console.log('\n════ G: Gast per Link – Adressen vom Gerät des Besitzers, zurück mit Verweis ════');
    await warteBis(() => sb.freigabeDateien.filter((d) => d.id.startsWith('inhalt-')).length === objektNamen().length, 15000);
    const marke = protokoll.length;
    const G = await geraet('G', null, `#e=${TOKEN_G}`);
    await warteBis(async () => (await bildVon(G.P, 'i1'))?.breite === 96, 25000);
    pruefe('G1 der Gast sieht das Bild vollständig (über die signierte Adresse am Link geholt)', (await bildVon(G.P, 'i1'))?.src === BILD && seit(marke, 'G', 'sign-ab', `inhalt-${K_BILD}`).length === 1, `${(await bildVon(G.P, 'i1'))?.breite} / ${seit(marke, 'G', 'sign-ab').map((p) => p.info)}`);
    // Gäste nennen erst ihren Namen
    if (await G.P.locator('.modal input[placeholder="Dein Name"]').count()) {
      await G.P.locator('.modal input[placeholder="Dein Name"]').fill('Gast');
      await G.P.locator('.modal button', { hasText: 'Mitmachen' }).click();
      await G.P.waitForSelector('.modal', { state: 'detached', timeout: 10000 }).catch(() => {});
    }
    const m2 = protokoll.length;
    const neu = await ziehen(G.P, 'i1', 20, 20);
    await warteBis(() => lage(serverKarte('i1')) === neu, 20000);
    const pG = seit(m2, 'G', 'gast-patch');
    pruefe(`G2 der Gast verschiebt das Bild: Es reist als Verweis zurück (${pG.map((p) => p.bytes).join('+')} B)`, !!neu && pG.length >= 1 && pG.every((p) => p.bytes < 4000) && ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD, `${pG.map((p) => `${p.bytes} ${p.info}`)} Zug ${neu} Server ${lage(serverKarte('i1'))} Hinweise ${G.toasts.join(' | ')}`);
    if (LAUT) await G.P.screenshot({ path: path.join(SD, 'gast.png') }).then(() => console.log(`    Bild: ${path.join(SD, 'gast.png')}`));
    pruefe('G3 … und beim Besitzer bleibt das Bild das Bild', await warteBis(async () => (await lagenVon(A.P)).i1 === neu && (await bildVon(A.P, 'i1'))?.src === BILD, 25000), JSON.stringify(await lagenVon(A.P)));
    await G.ctx.close();
  }

  // ══ X ═════════════════════════════════════════════════════════════════
  if (will('X')) {
    console.log('\n════ X: Verweis ohne erreichbares Objekt – Platzhalter, nichts überschrieben, später nachgeholt ════');
    await gesichert(A.P);
    const schluessel = `${besitzerUid}/inhalt-${K_BILD}`;
    const objekt = sb.objekte.get(schluessel);
    sb.objekte.delete(schluessel);
    const E = await geraet('E', standLeer(5));
    await anmelden(E.P, 'ich@beispiel.de', 'geheim-611', false);
    await warteBis(async () => (await zustand(E.P)).boards.some((b) => b.id === 'bx'));
    await E.P.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click().catch(() => {});
    await warteBis(async () => ((await bildVon(E.P, 'i1'))?.breite ?? 0) > 0, 20000);
    const bild = await bildVon(E.P, 'i1');
    pruefe('X1 fehlt das Objekt, zeigt die Karte den ruhigen Platzhalter (der Verweis ist selbst ein gültiges Bild)', bild?.breite === 320 && ki.verweisKennung(bild.src) === K_BILD && E.fehler.length === 0, `${bild?.breite} ${E.fehler}`);
    pruefe('X2 … die anderen Inhalte des Boards sind da', (await ausAblage(E.P, K_PDF)) === PDF || (await karteVon(E.P, 'f1'))?.data.dataUrl === PDF);
    // Der Platzhalter ist nicht das Bild: Was die Karte von selbst aus ihrem Bild ableitet (Höhe anlegen, Text
    // erkennen), bleibt aus — sonst reiste beides mit dem nächsten Schreiben ins Konto und zu allen Geräten
    const vorX = serverKarte('i1');
    const gelesenAlsText = await warteBis(async () => /PixiNotes-Konto|neu laden/i.test(String((await karteVon(E.P, 'i1'))?.data.ocrText ?? '')), 6000);
    const m1 = protokoll.length;
    const neu = await ziehen(E.P, 'i1', 20, 20);
    await warteBis(() => lage(serverKarte('i1')) === neu, 20000);
    pruefe('X2b der Platzhalter gilt nicht als Bild: Seine Form und seine Schrift landen weder an der Karte noch im Konto', !gelesenAlsText && serverKarte('i1')?.height === vorX?.height && (await karteVon(E.P, 'i1'))?.height === vorX?.height
      && serverKarte('i1')?.data.ocrText === vorX?.data.ocrText && serverKarte('i1')?.data.ocrFuer === vorX?.data.ocrFuer,
    `Höhe ${vorX?.height} → Gerät ${(await karteVon(E.P, 'i1'))?.height}, Konto ${serverKarte('i1')?.height}; Text am Gerät: ${String((await karteVon(E.P, 'i1'))?.data.ocrText ?? '').slice(0, 40)}`);
    pruefe('X3 das Gerät verschiebt die Karte: Im Konto steht weiter derselbe Verweis (nichts überschrieben), auf Gerät A weiter das Bild', !!neu && ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD && seit(m1, 'E', 'datei-auf').length === 0 && await warteBis(async () => (await lagenVon(A.P)).i1 === neu, 25000) && (await bildVon(A.P, 'i1'))?.src === BILD, `${String(serverKarte('i1')?.data.src).slice(-40)}`);
    // Ein Gerät, das den Inhalt hat, sieht beim nächsten Lesen nach und reicht das Objekt nach
    const m2 = protokoll.length;
    await A.P.reload({ waitUntil: 'domcontentloaded' });
    const nachgereicht = await warteBis(() => sb.objekte.has(schluessel), 40000);
    pruefe('X4 Gerät A (hat den Inhalt) reicht das fehlende Objekt beim nächsten Lesen nach', nachgereicht && sb.objekte.get(schluessel)?.body.toString('utf8') === BILD && seit(m2, 'A', 'datei-auf', `inhalt-${K_BILD}`).length === 1, `${seit(m2, 'A', 'datei-auf').map((p) => p.info)}`);
    if (!nachgereicht) sb.objekte.set(schluessel, objekt);
    // Gerät E versucht es nach wachsender Pause wieder (erste Stufe 20 s, dazu ein Takt)
    const da = await warteBis(async () => (await bildVon(E.P, 'i1'))?.breite === 96, 60000);
    pruefe('X5 … danach erscheint das Bild auf dem Gerät, das nur den Platzhalter hatte – von selbst', da && (await bildVon(E.P, 'i1'))?.src === BILD, `${(await bildVon(E.P, 'i1'))?.breite}`);
    const m3 = protokoll.length;
    await gesichert(E.P);
    // M585 bewusst fest: gemessen wird, dass das Nachholen kein Schreiben auslöst (ein Takt)
    await warte(11000);
    pruefe('X6 … ohne dass dafür etwas ins Konto geschrieben wird', seit(m3, 'E', 'patch').length === 0 && seit(m3, 'E', 'stapel').length === 0 && ki.verweisKennung(serverKarte('i1')?.data.src) === K_BILD, `${protokoll.slice(m3).filter((p) => p.geraet === 'E' && ['patch', 'stapel'].includes(p.art)).map((p) => p.info)}`);
    await E.ctx.close();
  }
  // ══ R ═════════════════════════════════════════════════════════════════
  if (will('R')) {
    console.log('\n════ R: Signal statt Zeilen-Mitschnitt – mit und ohne die vorbereitete Migration ════');
    const abgelehnt = sb.signalBeitritte.filter((b) => b.geraet === 'A');
    pruefe('R1 ohne die Migration: Gerät A fragte nach dem Signal-Thema, wurde abgewiesen – und gleicht trotzdem live ab (oben)', abgelehnt.length >= 1 && abgelehnt.every((b) => !b.darf && b.topic === `realtime:konto:${besitzerUid}`) && sb.sockets.some((s) => s.geraet === 'A' && s.filter.length > 0), JSON.stringify(abgelehnt));
    // Der Server bekommt die Migration; `konto_dateien` ist aus dem Mitschnitt genommen
    sb.signalDa = true; sb.ohneMitschnitt = true;
    const S = await geraet('S', standLeer(7));
    await anmelden(S.P, 'ich@beispiel.de', 'geheim-611', false);
    await warteBis(async () => (await zustand(S.P)).boards.some((b) => b.id === 'bx'));
    await S.P.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click().catch(() => {});
    await warteBis(() => sb.sockets.some((s) => s.geraet === 'S' && s.signale.has(`realtime:konto:${besitzerUid}`)), 15000);
    pruefe('R2 mit der Migration: Das Gerät hört auf das Signal-Thema seines Kontos', sb.sockets.some((s) => s.geraet === 'S' && s.signale.has(`realtime:konto:${besitzerUid}`)));
    await warteBis(async () => !!(await lagenVon(S.P)).n1, 15000);
    await gesichert(A.P);
    // Zweimal: Eine Änderung von A steht auf S, lange bevor dessen Abruf (alle 10 s) an der Reihe wäre
    const dauern = [];
    for (const [dx, dy] of [[24, 0], [0, 24]]) {
      await leerKlick(A.P);
      const m = protokoll.length;
      const neu = await ziehen(A.P, 'n1', dx, dy);
      await warteBis(() => seit(m, 'A', 'patch').length > 0, 15000);
      const t0 = seit(m, 'A', 'patch')[0]?.t ?? 0;
      await warteBis(async () => (await lagenVon(S.P)).n1 === neu, 9000);
      const gelesen = seit(m, 'S', 'lesen', 'board-bx.json')[0];
      dauern.push(gelesen && (await lagenVon(S.P)).n1 === neu ? gelesen.t - t0 : 99999);
      await gesichert(A.P);
    }
    pruefe(`R3 ohne Mitschnitt, nur über das Signal: Die Änderung wird ${dauern.join(' ms und ')} ms nach dem Schreiben gelesen (der Abruf käme erst nach bis zu 10 s)`, dauern.every((d) => d < 2500), `${dauern}`);
    await S.ctx.close();
    sb.signalDa = false; sb.ohneMitschnitt = false;
  }
  pruefe('Z1 kein Gerät hatte einen Skriptfehler', A.fehler.length === 0 && (!B || B.fehler.length === 0), `${[...A.fehler, ...(B?.fehler ?? [])].join(' | ')}`);
  await A.ctx.close();
  if (B) await B.ctx.close();
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
