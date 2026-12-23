/**
 * M569 — Notiz mit Word-Anbindung: Eine Word-Datei wird als Notiz bearbeitet, das Original bleibt an der Karte,
 * und aus dem Text entsteht jederzeit die aktuelle Word-Datei (auf jedem Gerät dieselben Bytes).
 *
 * Gegen die Produktion läuft hier NICHTS. Das Konto ist im Node-Prozess nachgebaut (Gerüst aus m524), alle
 * Test-Dokumente entstehen hier (erfundene Inhalte).
 *
 * Die erzeugten Word-Dateien liest NICHT unser eigener Leser gegen: sondern (1) ein eigenes Entpacken hier in Node
 * (ZIP-Verzeichnis, wohlgeformtes XML, Text je Absatz), (2) python-docx und (3) LibreOffice, wenn sie auf der
 * Maschine sind (sonst steht „übersprungen" in der Ausgabe — kein Fehler). Echtes Microsoft Word ist nicht dabei.
 *
 *   A  Schlichte Datei: „Bearbeiten" macht ohne Frage eine Notiz – dieselbe Karte, Original in der Ablage.
 *   B  Bearbeiten und herunterladen: die geladenen Bytes enthalten die Änderung (unabhängige Leser).
 *   C  Kreis: docx → Notiz → docx → Notiz ist stabil; zwei Downloads ohne Änderung sind Byte für Byte gleich;
 *      ohne Änderung wird nichts geschrieben.
 *   D  Datei mit Kopfzeile, Fußnote, Kommentar: Die Karte sagt es, bevor sich etwas ändert; Abbrechen lässt alles,
 *      „Trotzdem bearbeiten" wandelt um und merkt sich, was fehlt.
 *   E  Original: herunterladen (Byte für Byte), wiederherstellen, Rückgängig holt die bearbeitete Fassung zurück.
 *   F  Rückgängig der Umwandlung; „Als Notiz übernehmen" im ⋯ geht denselben Weg; „Als Word-Datei" für jede Notiz.
 *   H  Konto, zwei Geräte: das zweite bekommt die Notiz, errechnet dieselbe Datei; das Original reist EINMAL;
 *      in Ruhe schreibt niemand (kein Kreisel); Änderung drüben → dieselben Bytes hier.
 *   I  Beide Geräte ändern gleichzeitig ohne Verbindung: verschiedene Absätze werden zusammengeführt, bei demselben
 *      Absatz gilt eine Fassung; sie einigen sich auf EINEN Stand und errechnen dieselbe Datei.
 *   J  Sicherung des Boards: enthält die Notiz samt Original; auf einem frischen Gerät eingespielt ist beides da.
 *   K  MCP (Motor des Servers): board_lesen zeigt den aktuellen Text; eine Änderung von außen lässt den Word-Bezug stehen.
 *   M  Die Regel des absatzweisen Zusammenführens für sich (lib/syncMerge.ts, ohne Browser).
 *   L  Quellen und Grenzen: Start-Paket, fünf Listen, Gestalt-Tabelle, Hilfe, keine Seitenfehler.
 *
 * Aufruf: `node pruefungen/m569-notiz-mit-word.mjs [Abschnitt …]`; `M569_BILDER=<Ordner>` legt zwei Bildschirmfotos ab.
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { build } from 'esbuild';
import { einstBereich, syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';
import { umlenken } from '../werkzeug/mcp-gemeinsam.mjs';
import { kennungVon } from './konto-stand.mjs';   // M612
import * as WT from './warten.mjs';   // M585: auf Zustände warten

const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M569_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5569 + Number(process.env.PN_PORT_VERSATZ || 0);
const APP = `http://localhost:${PORT}`;
const NUR = process.argv.slice(2).filter((a) => !a.startsWith('--')).map((a) => a.toUpperCase());
const will = (abschnitt) => NUR.length === 0 || NUR.includes(abschnitt);
const lies = (p) => readFileSync(path.join(__repo, p), 'utf8');

const app = http.createServer((q, r) => {
  let f = path.join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = path.join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
async function warteBis(fn, ms = 15000, takt = 150) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { try { if (await fn()) return true; } catch { /* gleich noch einmal */ } await warte(takt); }
  try { return !!(await fn()); } catch { return false; }
}

/* ══════════ ZIP: schreiben (Store) und lesen (Store + Deflate) — unabhängig vom Code der App ══════════ */
const crcTab = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTab[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipStore(eintraege) {
  const teile = []; const zentral = []; let offset = 0;
  for (const [name, inhalt] of eintraege) {
    const nameB = Buffer.from(name); const daten = Buffer.from(inhalt); const crc = crc32(daten);
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0); kopf.writeUInt16LE(20, 4); kopf.writeUInt32LE(crc, 14); kopf.writeUInt32LE(daten.length, 18); kopf.writeUInt32LE(daten.length, 22); kopf.writeUInt16LE(nameB.length, 26);
    teile.push(kopf, nameB, daten);
    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0); z.writeUInt16LE(20, 4); z.writeUInt16LE(20, 6); z.writeUInt32LE(crc, 16); z.writeUInt32LE(daten.length, 20); z.writeUInt32LE(daten.length, 24); z.writeUInt16LE(nameB.length, 28); z.writeUInt32LE(offset, 42);
    zentral.push(z, nameB);
    offset += 30 + nameB.length + daten.length;
  }
  const zBuf = Buffer.concat(zentral); const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(eintraege.length, 8); ende.writeUInt16LE(eintraege.length, 10); ende.writeUInt32LE(zBuf.length, 12); ende.writeUInt32LE(offset, 16);
  return Buffer.concat([...teile, zBuf, ende]);
}
/** ZIP lesen: Name → { daten, zeit (DOS-Zeit+Datum), crcStimmt } in der Reihenfolge des Verzeichnisses */
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e -= 1;
  if (e < 0) throw new Error('kein ZIP');
  const zahl = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16);
  const aus = new Map();
  for (let i = 0; i < zahl; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Verzeichnis kaputt');
    const methode = buf.readUInt16LE(p + 10); const zeit = buf.readUInt32LE(p + 12); const crc = buf.readUInt32LE(p + 16);
    const gepackt = buf.readUInt32LE(p + 20); const nLen = buf.readUInt16LE(p + 28); const xLen = buf.readUInt16LE(p + 30); const kLen = buf.readUInt16LE(p + 32); const ort = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nLen).toString('utf8');
    const start = ort + 30 + buf.readUInt16LE(ort + 26) + buf.readUInt16LE(ort + 28);
    const roh = buf.subarray(start, start + gepackt);
    const daten = methode === 0 ? Buffer.from(roh) : zlib.inflateRawSync(roh);
    aus.set(name, { daten, zeit, crcStimmt: crc32(daten) === crc });
    p += 46 + nLen + xLen + kLen;
  }
  return aus;
}

/* ══════════ Unabhängige Leser einer Word-Datei ══════════ */
const entx = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Wohlgeformt? Jedes öffnende Element wird in der richtigen Reihenfolge geschlossen, eine Wurzel. */
function wohlgeformt(xml) {
  const stapel = []; let wurzeln = 0;
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  const rumpf = xml.replace(/^﻿?<\?xml[^>]*\?>/, '');
  if (/<(?![/A-Za-z_])/.test(rumpf.replace(/<!--[\s\S]*?-->/g, ''))) return false;
  let m;
  while ((m = re.exec(rumpf))) {
    if (m[1]) { if (stapel.pop() !== m[2]) return false; }
    else { if (!stapel.length) wurzeln += 1; if (!m[4]) stapel.push(m[2]); }
  }
  return stapel.length === 0 && wurzeln === 1;
}
/** Eigener Leser hier in Node: Paket-Regeln (OOXML/OPC) prüfen und den Text je Absatz herausziehen */
function docxLesen(bytes) {
  const z = unzip(Buffer.from(bytes));
  const namen = [...z.keys()];
  const text = (n) => z.get(n)?.daten.toString('utf8') ?? '';
  const dok = text('word/document.xml');
  const rels = text('word/_rels/document.xml.rels');
  const typen = text('[Content_Types].xml');
  const absaetze = [...dok.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)].map((m) => {
    const t = [...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:br\/>|<w:tab\/>/g)].map((x) => (x[1] !== undefined ? entx(x[1]) : x[0] === '<w:br/>' ? '\n' : '\t')).join('');
    return { text: t, vorlage: /<w:pStyle w:val="([^"]+)"/.exec(m[0])?.[1] ?? '', fett: [...m[0].matchAll(/<w:r>(?:<w:rPr>((?:(?!<\/w:rPr>).)*)<\/w:rPr>)?((?:(?!<\/w:r>).)*)<\/w:r>/g)].filter((r) => /<w:b\/>/.test(r[1] ?? '')).map((r) => [...r[2].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((x) => entx(x[1])).join('')) };
  });
  const ziele = [...rels.matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"(?:[^>]*TargetMode="([^"]+)")?/g)].map((m) => ({ id: m[1], ziel: entx(m[2]), aussen: m[3] === 'External' }));
  const benutzt = [...dok.matchAll(/r:(?:id|embed)="([^"]+)"/g)].map((m) => m[1]);
  return {
    namen, absaetze, klartext: absaetze.map((a) => a.text).join('\n'),
    tabellen: (dok.match(/<w:tbl>/g) ?? []).length, bilder: (dok.match(/<pic:pic[ >]/g) ?? []).length,
    regeln: {
      inhaltstypenZuerst: namen[0] === '[Content_Types].xml',
      pflichtteile: ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'].every((n) => z.has(n)),
      crc: [...z.values()].every((x) => x.crcStimmt),
      xml: namen.filter((n) => /\.(xml|rels)$/.test(n)).every((n) => wohlgeformt(text(n))),
      hauptteil: /Target="word\/document\.xml"/.test(text('_rels/.rels')) && /PartName="\/word\/document\.xml"/.test(typen),
      // jede benutzte Beziehung gibt es, jedes innere Ziel liegt im Paket, jeder Teil hat einen Inhaltstyp
      beziehungen: benutzt.every((id) => ziele.some((t) => t.id === id)) && ziele.filter((t) => !t.aussen).every((t) => z.has(`word/${t.ziel}`)),
      typen: namen.filter((n) => n !== '[Content_Types].xml').every((n) => new RegExp(`PartName="/${n.replace(/[.[\]]/g, '\\$&')}"`).test(typen) || new RegExp(`Extension="${n.split('.').pop()}"`).test(typen)),
      wurzel: /^<\?xml[^>]*\?>\s*<w:document /.test(dok) && /<w:body>[\s\S]*<w:sectPr>[\s\S]*<\/w:sectPr><\/w:body><\/w:document>\s*$/.test(dok),
    },
    zeiten: [...new Set([...z.values()].map((x) => x.zeit))],
  };
}
const PY = (() => { const r = spawnSync('python3', ['-I', '-c', 'import docx; print(docx.__version__)'], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; })();
const LO = ['soffice', 'libreoffice'].find((n) => spawnSync(n, ['--version'], { encoding: 'utf8', timeout: 20000 }).status === 0) ?? '';
/** python-docx: Absätze (Vorlage, Text, fette Stücke), Tabellen, Bilder — oder null, wenn nicht installiert */
function pythonLesen(datei) {
  if (!PY) return null;
  const skript = 'import sys, json\nfrom docx import Document\nd = Document(sys.argv[1])\nprint(json.dumps({"absaetze": [{"vorlage": p.style.name, "text": p.text, "fett": [r.text for r in p.runs if r.bold]} for p in d.paragraphs], "tabellen": [[[c.text for c in r.cells] for r in t.rows] for t in d.tables], "bilder": len(d.inline_shapes), "seite": [d.sections[0].page_width.twips, d.sections[0].page_height.twips]}))';
  const r = spawnSync('python3', ['-I', '-c', skript, datei], { encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) return { fehler: r.stderr.slice(-400) };
  return JSON.parse(r.stdout);
}
/** LibreOffice: öffnen und als Text ausgeben — oder null, wenn nicht installiert */
function libreLesen(datei) {
  if (!LO) return null;
  const aus = mkdtempSync(path.join(tmpdir(), 'm569-lo-'));
  const r = spawnSync(LO, ['--headless', `-env:UserInstallation=${pathToFileURL(path.join(aus, 'profil')).href}`, '--convert-to', 'txt:Text (encoded):UTF8', '--outdir', aus, datei], { encoding: 'utf8', timeout: 120000 });
  const txt = path.join(aus, `${path.basename(datei, '.docx')}.txt`);
  if (r.status !== 0 || !existsSync(txt)) return { fehler: (r.stderr || r.stdout || 'kein Ergebnis').slice(-300) };
  return { text: readFileSync(txt, 'utf8') };
}

/* ══════════ Test-Dokumente (erfunden) ══════════ */
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escx = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lauf = (t, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${escx(t)}</w:t></w:r>`;
const absatz = (inhalt, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inhalt}</w:p>`;
const zelle = (t) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${absatz(lauf(t))}</w:tc>`;
function png(w, h, [r, g, b]) {
  const stueck = (typ, daten) => { const len = Buffer.alloc(4); len.writeUInt32BE(daten.length); const td = Buffer.concat([Buffer.from(typ), daten]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const zeile = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => [r, g, b][i % 3])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), stueck('IHDR', ihdr), stueck('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: h }, () => zeile)))), stueck('IEND', Buffer.alloc(0))]);
}
const BILD = png(160, 90, [46, 158, 99]);
const bildXml = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1524000" cy="857250"/><wp:docPr id="1" name="Bild 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="bild.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdBild"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1524000" cy="857250"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
const STILE = `${KOPF}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>`
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/><w:basedOn w:val="Standard"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>'
  + '<w:style w:type="paragraph" w:styleId="berschrift2"><w:name w:val="heading 2"/><w:basedOn w:val="Standard"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style></w:styles>';
const NUMMERN = `${KOPF}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="o"/><w:pPr><w:ind w:left="1440" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
const liste = (t, num, ebene = 0) => absatz(lauf(t), `<w:numPr><w:ilvl w:val="${ebene}"/><w:numId w:val="${num}"/></w:numPr>`);
const SEITE = '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1417" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/>';
const RUMPF = absatz(lauf('Angebot Nordhafen'), '<w:pStyle w:val="berschrift1"/>')
  + absatz(lauf('WORTMARKER-ALPHA: Wir bieten die Sanierung der Kaimauer ') + lauf('zum Festpreis', '<w:b/>') + lauf(' an – gültig ') + lauf('vier Wochen', '<w:i/>') + lauf('.'))
  + absatz(lauf('Leistungen'), '<w:pStyle w:val="berschrift2"/>')
  + liste('Bestandsaufnahme', 1) + liste('Taucheinsatz', 1, 1) + liste('Betonsanierung', 1)
  + liste('Angebot prüfen', 2) + liste('Auftrag erteilen', 2)
  + `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr>${zelle('Posten')}${zelle('Betrag')}</w:tr><w:tr>${zelle('Gerüst')}${zelle('4.200 €')}</w:tr><w:tr>${zelle('Beton & Stahl')}${zelle('18.650 €')}</w:tr></w:tbl>`
  + absatz(`<w:r>${bildXml}</w:r>`)
  + absatz(lauf('Mehr unter ') + `<w:hyperlink r:id="rIdLink">${lauf('example.org/nordhafen')}</w:hyperlink>` + lauf('.'));
const TYPEN = (mehr = '') => `${KOPF}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${mehr}</Types>`;
const PAKET_RELS = `${KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
const RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DOK_RELS = (mehr = '') => `${KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="${RT}/styles" Target="styles.xml"/><Relationship Id="rIdN" Type="${RT}/numbering" Target="numbering.xml"/><Relationship Id="rIdBild" Type="${RT}/image" Target="media/bild.png"/><Relationship Id="rIdLink" Type="${RT}/hyperlink" Target="https://example.org/nordhafen" TargetMode="External"/>${mehr}</Relationships>`;
/** Schlicht: Überschriften, fett/kursiv, Listen in zwei Ebenen, Tabelle, Bild, Link — nichts, was eine Notiz nicht trägt */
const EINFACH = zipStore([
  ['[Content_Types].xml', TYPEN()], ['_rels/.rels', PAKET_RELS], ['word/_rels/document.xml.rels', DOK_RELS()],
  ['word/document.xml', `${KOPF}<w:document ${W}><w:body>${RUMPF}<w:sectPr>${SEITE}</w:sectPr></w:body></w:document>`],
  ['word/styles.xml', STILE], ['word/numbering.xml', NUMMERN], ['word/media/bild.png', BILD],
]);
/** Reich: dazu Kopf- und Fußzeile, eine Fußnote, ein Kommentar am Rand */
const REICH = zipStore([
  ['[Content_Types].xml', TYPEN('<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>')],
  ['_rels/.rels', PAKET_RELS],
  ['word/_rels/document.xml.rels', DOK_RELS(`<Relationship Id="rIdK" Type="${RT}/header" Target="header1.xml"/><Relationship Id="rIdF" Type="${RT}/footer" Target="footer1.xml"/><Relationship Id="rIdFn" Type="${RT}/footnotes" Target="footnotes.xml"/><Relationship Id="rIdKo" Type="${RT}/comments" Target="comments.xml"/>`)],
  ['word/document.xml', `${KOPF}<w:document ${W}><w:body>${RUMPF}`
    + absatz(`<w:commentRangeStart w:id="0"/>${lauf('WORTMARKER-BETA: Die Gewährleistung beträgt fünf Jahre')}<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>${lauf('.')}<w:r><w:footnoteReference w:id="2"/></w:r>`)
    + `<w:sectPr><w:headerReference w:type="default" r:id="rIdK"/><w:footerReference w:type="default" r:id="rIdF"/>${SEITE}</w:sectPr></w:body></w:document>`],
  ['word/styles.xml', STILE], ['word/numbering.xml', NUMMERN], ['word/media/bild.png', BILD],
  ['word/header1.xml', `${KOPF}<w:hdr ${W}>${absatz(lauf('Hafenbau Beispiel GmbH – vertraulich'))}</w:hdr>`],
  ['word/footer1.xml', `${KOPF}<w:ftr ${W}>${absatz(lauf('Seite ') + '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' + lauf('1') + '<w:r><w:fldChar w:fldCharType="end"/></w:r>')}</w:ftr>`],
  ['word/footnotes.xml', `${KOPF}<w:footnotes ${W}><w:footnote w:type="separator" w:id="0">${absatz('<w:r><w:separator/></w:r>')}</w:footnote><w:footnote w:type="continuationSeparator" w:id="1">${absatz('<w:r><w:continuationSeparator/></w:r>')}</w:footnote><w:footnote w:id="2">${absatz(lauf('Nach VOB/B, erfundenes Beispiel.'))}</w:footnote></w:footnotes>`],
  ['word/comments.xml', `${KOPF}<w:comments ${W}><w:comment w:id="0" w:author="Erika Beispiel" w:initials="EB">${absatz(lauf('Bitte mit der Rechtsabteilung klären.'))}</w:comment></w:comments>`],
]);
const einfachPfad = path.join(SD, 'm569-angebot.docx'); writeFileSync(einfachPfad, EINFACH);
const reichPfad = path.join(SD, 'm569-vertrag.docx'); writeFileSync(reichPfad, REICH);

/* ══════════ Geräte ══════════ */
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
const RUHIG = { fangLinien: false, gridSnap: false };
const brett = (id, name, nodes = []) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standMit = (boards, n = 1) => ({ boards, spaces: [{ id: `s${n}`, name: 'Arbeit', projects: [{ id: `p${n}`, name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board', ...RUHIG });
async function geraet(name, stand, { konto = false, pixel = 1, spalte = konto } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: pixel, reducedMotion: 'reduce', acceptDownloads: true });
  if (konto) await dienste(ctx, name);
  await ctx.addInitScript(({ st, konfig, spalte }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    // mit Seitenspalte (Boards wechseln, Board-Menü) oder ohne (mehr Platz für die Karten)
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify(spalte ? { schliff: 2 } : { schliff: 2, navLinks: false }));
    localStorage.setItem('pixinotes:author', 'Tester');
    if (konfig) localStorage.setItem('pixinotes-supabase', JSON.stringify(konfig));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, konfig: konto ? { url: SB_URL, key: SB_KEY } : null, spalte });
  const P = await ctx.newPage();
  const g = { ctx, P, name, fehler: [], toasts: [] };
  P.on('pageerror', (e) => { g.fehler.push(e.message); console.log(`    PAGEERROR[${name}]:`, e.message); });
  P.on('dialog', (d) => d.accept());
  await P.exposeFunction('__m569Toast', (text) => { g.toasts.push(text); });
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.evaluate(() => {
    const gesehen = new WeakSet();
    new MutationObserver(() => { for (const el of document.querySelectorAll('.toast')) { if (gesehen.has(el)) continue; gesehen.add(el); setTimeout(() => window.__m569Toast(el.textContent ?? ''), 60); } }).observe(document.body, { childList: true, subtree: true });
  });
  await WT.geladen(P);   // M585: statt 1 s fest
  return g;
}
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const boardVon = async (P, id) => { const s = await zustand(P); return s.boards.find((b) => b.id === (id ?? s.activeId)); };
const karteVon = async (P, kid, bid) => (await boardVon(P, bid))?.nodes.find((n) => n.id === kid);
/** Klartext der Blöcke einer Notiz (für Vergleiche: ohne Kennungen, ohne Vorgaben des Editors) */
const blockText = (bloecke) => {
  const st = (s) => (typeof s === 'string' ? s : Array.isArray(s) ? s.map((x) => (x.type === 'link' ? `[${st(x.content)}](${x.href})` : `${x.styles?.bold ? '*' : ''}${x.styles?.italic ? '/' : ''}${x.text ?? ''}`)).join('') : s && Array.isArray(s.rows) ? s.rows.map((r) => r.cells.map((c) => st(Array.isArray(c) ? c : c.content)).join(' | ')).join(' ¶ ') : '');
  const lauf2 = (l, t) => l.flatMap((b) => [`${'  '.repeat(t)}${b.type}${b.props?.level ? b.props.level : ''}${b.type === 'image' ? `(${String(b.props?.url ?? '').length})` : ''}: ${st(b.content)}`, ...lauf2(b.children ?? [], t + 1)]);
  const zeilen = lauf2(bloecke ?? [], 0);
  while (zeilen.length && /^paragraph: $/.test(zeilen[zeilen.length - 1])) zeilen.pop();   // der Editor hält am Ende einen leeren Absatz bereit
  return zeilen.join('\n');
};
/** Eine Datei aufs Board legen (über das Dateifeld, wie in m337); liefert die Kennung der neuen Karte */
async function ablegen(P, datei) {
  const vorher = new Set((await boardVon(P)).nodes.map((n) => n.id));
  const felder = P.locator('input[type="file"]');
  const n = await felder.count();
  for (let i = 0; i < n; i++) {
    try { await felder.nth(i).setInputFiles(datei); } catch { continue; }
    if (await warteBis(async () => (await boardVon(P)).nodes.some((k) => !vorher.has(k.id)), 2500)) break;
  }
  const kid = (await boardVon(P)).nodes.find((k) => !vorher.has(k.id))?.id ?? null;
  await allesZeigen(P);
  return kid;
}
/** Alle Karten ins Bild holen (eine neu abgelegte Karte kann außerhalb landen) */
async function allesZeigen(P) {
  await leerKlick(P);
  // „F" passt alles ein — aber nur drücken, wenn der Fokus sicher nicht in einem Text liegt (sonst stünde dort ein „f")
  const frei = await P.evaluate(() => { const a = document.activeElement; if (a && a !== document.body) a.blur?.(); const b = document.activeElement; return !b || b === document.body || !(b.isContentEditable || /^(INPUT|TEXTAREA)$/.test(b.tagName)); });
  if (frei) await P.keyboard.press('f');
  await WT.ansichtRuhig(P, { ruhe: 250 });   // M585: bis das Einpassen steht
}
const knoten = (P, kid) => P.locator(`.react-flow__node[data-id="${kid}"]`);
/** Zeiger auf die Karte (dann blendet ihre Bedienung ein) — auf ihre Kopfzeile, nicht auf die Mitte (dort kann anderes liegen) */
const zeig = async (P, kid) => { await knoten(P, kid).locator('.file-kopf, [data-word-kopf]').first().hover(); await P.waitForTimeout(350); };
/** Ein Eintrag der Geräte-Ablage als Bytes (Buffer) — oder null */
const ablageBytes = async (P, schluessel) => {
  const b64 = await P.evaluate((k) => new Promise((fertig) => {
    const q = indexedDB.open('pixinotes-sync');
    q.onerror = () => fertig(null);
    q.onsuccess = () => {
      let os; try { os = q.result.transaction('kv').objectStore('kv'); } catch { fertig(null); return; }
      const g = os.get(k);
      g.onerror = () => fertig(null);
      g.onsuccess = async () => {
        const v = g.result;
        if (!(v instanceof Blob)) { fertig(null); return; }
        const u = new Uint8Array(await v.arrayBuffer()); let t = '';
        for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000));
        fertig(btoa(t));
      };
    };
  }), schluessel);
  return b64 ? Buffer.from(b64, 'base64') : null;
};
const laden = async (P, klick, ms = 15000) => {
  try { const [d] = await Promise.all([P.waitForEvent('download', { timeout: ms }), klick()]); return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }; }
  catch (e) { await P.screenshot({ path: path.join(SD, 'm569-kein-download.png') }).catch(() => {}); throw e; }
};
/** Die aktuelle Fassung über die Kopfzeile der Word-Notiz herunterladen */
const aktuelle = async (P, kid) => { await zeig(P, kid); return laden(P, () => knoten(P, kid).locator('[data-taste="word-herunterladen"]').click()); };
/** In einer Notiz ans Ende des Blocks mit diesem Text tippen */
async function tippen(P, kid, anker, text) {
  const ziel = knoten(P, kid).locator('.note-editor').getByText(anker, { exact: false }).first();
  await ziel.click();
  // der erste Klick weckt den Editor (M338) — danach liegt der Cursor im Block; ans Zeilenende und schreiben
  await knoten(P, kid).locator('.note-editor [contenteditable="true"]').first().waitFor({ timeout: 8000 });
  await knoten(P, kid).locator('.note-editor').getByText(anker, { exact: false }).first().click();
  await P.keyboard.press('End');
  await P.keyboard.type(text, { delay: 8 });
  // M585: statt 900 ms fest – bis der Text im gespeicherten Stand steht
  await WT.gespeichert(P, (s) => JSON.stringify(s.boards).includes(text.trim()), { ms: 8000 });
}
/** Auswahl aufheben: Klick auf eine freie Stelle der Leinwand */
const leerKlick = async (P) => {
  const p = await P.evaluate(() => { for (let y = 860; y >= 150; y -= 26) for (let x = 1400; x >= 360; x -= 26) { if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; } return null; });
  if (p) await P.mouse.click(p[0], p[1]);
  await warte(150);
};

/* ══════════ Nachgebautes Konto (Gerüst aus m524, ohne Störungen) ══════════ */
const SB_URL = 'https://test.supabase.co';
const SB_KEY = 'anon-test-key';
const T0 = Date.now();
const sb = { nutzer: new Map(), tokens: new Map(), refresh: new Map(), zeilen: new Map(), sockets: [], objekte: new Map(), n: 0 };
/** Protokoll aller Anfragen ans Konto: { t, geraet, art, info } */
const protokoll = [];
const log = (geraet, art, info = '') => { protokoll.push({ t: Date.now() - T0, geraet, art, info }); if (process.argv.includes('--laut')) console.log(`    ${((Date.now() - T0) / 1000).toFixed(2).padStart(7)} ${geraet} ${art.padEnd(9)} ${info}`); };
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
const sitzungFuer = (u) => { const bis = Date.now() + 3600e3; const t = jwt(u, bis), r = `rt-${++sb.n}`; sb.tokens.set(t, { uid: u.id, bis }); sb.refresh.set(r, u.id); return { access_token: t, refresh_token: r, expires_in: 3600, token_type: 'bearer', user: { id: u.id, email: u.email } }; };
const uidAus = (req) => { const t = /^Bearer (.+)$/.exec(req.headers()['authorization'] ?? '')?.[1]; const e = t && sb.tokens.get(t); return e && e.bis >= Date.now() ? e.uid : null; };
const nutzerVon = (uid) => [...sb.nutzer.values()].find((x) => x.id === uid);
const zeile = (uid, name) => sb.zeilen.get(`${uid}/${name}`);
const zeileText = (uid, name) => zeile(uid, name)?.inhalt ?? '';
const melden = (uid, name, type) => {
  for (const s of sb.sockets) {
    if (!s.uid || s.uid !== uid) continue;
    if (!(s.filter ?? []).some((f) => f.table === 'konto_dateien' && f.filter === `user_id=eq.${uid}`)) continue;
    try { s.ws.send(JSON.stringify({ topic: 'realtime:konto', event: 'postgres_changes', payload: { ids: [1], data: { type, schema: 'public', table: 'konto_dateien', record: { name, user_id: uid }, old_record: { name, user_id: uid } } }, ref: null })); } catch { /* zu */ }
  }
};
const schreib = (uid, name, inhalt, mime, groesse) => {
  const z = zeile(uid, name);
  const neu = z ? Object.assign(z, { inhalt, mime, groesse, version: z.version + 1, updated_at: new Date().toISOString() }) : { user_id: uid, name, inhalt, mime, groesse, version: 1, updated_at: new Date().toISOString() };
  sb.zeilen.set(`${uid}/${name}`, neu);
  melden(uid, name, z ? 'UPDATE' : 'INSERT');
  return neu;
};
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
/** Geräte, die gerade vom Konto getrennt sind (Funkloch) */
const offline = new Set();
async function dienste(ctx, geraetName) {
  const json = (route, status, obj) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(obj) }).catch(() => {});
  await ctx.route(`${SB_URL}/**`, async (route) => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method(); const pfad = decodeURIComponent(url.pathname);
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
    if (offline.has(geraetName)) return route.abort('internetdisconnected').catch(() => {});
    const body = () => { try { return JSON.parse(req.postData() ?? '{}'); } catch { return {}; } };
    const eq = (k) => /^eq\.(.+)$/.exec(url.searchParams.get(k) ?? '')?.[1];
    if ((req.headers()['apikey'] ?? '') !== SB_KEY) return json(route, 401, { message: 'No API key found in request' });
    if (pfad === '/auth/v1/signup' && m === 'POST') { const { email, password } = body(); const u = { id: sb.nutzer.get(email)?.id ?? `uid-${++sb.n}`, email, passwort: password }; sb.nutzer.set(email, u); return json(route, 200, sitzungFuer(u)); }
    if (pfad === '/auth/v1/token' && m === 'POST') {
      const art = url.searchParams.get('grant_type');
      if (art === 'password') { const { email, password } = body(); const u = sb.nutzer.get(email); return !u || u.passwort !== password ? json(route, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' }) : json(route, 200, sitzungFuer(u)); }
      if (art === 'refresh_token') { const uid2 = sb.refresh.get(body().refresh_token); return uid2 ? json(route, 200, sitzungFuer(nutzerVon(uid2))) : json(route, 400, { error: 'invalid_grant' }); }
    }
    if (pfad === '/auth/v1/user' && m === 'GET') { const u = uidAus(req); return u ? json(route, 200, { id: u, email: nutzerVon(u)?.email }) : json(route, 401, {}); }
    if (pfad === '/auth/v1/logout') return route.fulfill({ status: 204, body: '' });
    const uid = uidAus(req);
    if (!uid) return json(route, 401, { message: 'JWT expired' });
    const t = /^\/storage\/v1\/object\/(?:authenticated\/)?pixinotes\/(.+)$/.exec(pfad);
    if (t) {
      const schluessel = t[1];
      if (m === 'POST' || m === 'PUT') { const inhalt = req.postDataBuffer() ?? Buffer.alloc(0); sb.objekte.set(schluessel, { body: inhalt, mime: req.headers()['content-type'] ?? 'application/octet-stream' }); log(geraetName, 'datei-auf', `${schluessel} ${inhalt.length} B`); return json(route, 200, { Key: `pixinotes/${schluessel}` }); }
      if (m === 'GET') { const o = sb.objekte.get(schluessel); log(geraetName, 'datei-ab', `${schluessel} ${o ? o.body.length : '–'} B`); return o ? route.fulfill({ status: 200, contentType: o.mime, headers: cors, body: o.body }) : json(route, 400, { error: 'not found' }); }
      if (m === 'DELETE') { sb.objekte.delete(schluessel); log(geraetName, 'datei-weg', schluessel); return json(route, 200, {}); }
    }
    if (pfad.startsWith('/storage/v1/')) return json(route, 200, []);
    if (pfad === '/rest/v1/rpc/konto_schreiben' && m === 'POST') {
      const b = body(); const alt = zeile(uid, 'umgebung.json'); const wenn = b.p_wenn_version;
      const namen = (b.p_dateien ?? []).map((d) => d.name).join(',');
      if ((wenn === null && alt) || (wenn !== null && String(alt?.version ?? '') !== String(wenn))) { log(geraetName, 'stapel-nein', namen); return json(route, 400, { code: 'P0001', message: 'vorbedingung' }); }
      for (const d of b.p_dateien ?? []) schreib(uid, d.name, d.inhalt ?? '', d.mime ?? 'application/json', d.groesse ?? 0);
      const u = schreib(uid, 'umgebung.json', b.p_umgebung, 'application/json', String(b.p_umgebung ?? '').length);
      log(geraetName, 'stapel', `[${namen}]`);
      return json(route, 200, u.version);
    }
    if (pfad === '/rest/v1/rpc/board_aendern' && m === 'POST') {
      const b = body(); const p = b.p_patch ?? {}; const name = `board-${b.p_board_id}.json`; const z = zeile(b.p_besitzer, name);
      if (b.p_besitzer !== uid || !z) return json(route, 400, { code: 'P0002', message: 'kein board' });
      const vor = z.version;
      const neu = schreib(uid, name, JSON.stringify(patchAuf(JSON.parse(z.inhalt), p)), 'application/json', 0);
      const um = zeile(uid, 'umgebung.json'); let umVor = null; let umNeu = null;
      if (um) { umVor = um.version; const u = JSON.parse(um.inhalt); u.boards[b.p_board_id] = `v${neu.version}`; u.savedAt = b.p_saved_at || new Date().toISOString(); u.basisEtag = String(um.version); umNeu = schreib(uid, 'umgebung.json', JSON.stringify(sortiert(u)), 'application/json', 0).version; }
      log(geraetName, 'patch', `${b.p_board_id} ${['nodes', 'edges', 'drawings', 'comments'].filter((a) => p[a]).map((a) => `${a}:${(p[a].set ?? []).map((o) => o.id).join('+')}`).join(' ')}`);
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
      return json(route, 405, { message: 'nur GET/DELETE im Mock' });
    }
    return json(route, 404, { message: `unbekannt: ${m} ${pfad}` });
  });
  await ctx.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const eintrag = { ws, uid: null, filter: [], geraet: geraetName };
    sb.sockets.push(eintrag);
    ws.onMessage((roh) => {
      const j = JSON.parse(String(roh));
      if (typeof j.topic === 'string' && j.topic.startsWith('realtime:pn-')) return;
      if (j.event === 'phx_join') { const e = sb.tokens.get(j.payload?.access_token); eintrag.uid = e?.uid ?? null; eintrag.filter = j.payload?.config?.postgres_changes ?? []; ws.send(JSON.stringify({ topic: j.topic, event: 'phx_reply', payload: { status: 'ok', response: { postgres_changes: eintrag.filter.map((_, i) => ({ id: i + 1 })) } }, ref: j.ref })); }
      else if (j.event === 'heartbeat') ws.send(JSON.stringify({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: j.ref }));
      else if (j.event === 'access_token') { const e = sb.tokens.get(j.payload?.access_token); if (e) eintrag.uid = e.uid; }
    });
    ws.onClose(() => { sb.sockets = sb.sockets.filter((s) => s !== eintrag); });
  });
}
async function anmelden(P, email, pass, neu) {
  await P.locator('[data-taste="einstellungen"]').first().click();
  await P.waitForSelector('.einst');
  await einstBereich(P, 'Daten');   // M585: wartet selbst, bis die Bereiche offen sind
  await syncWeg(P, 'Konto'); await P.waitForTimeout(300);
  await P.locator('[data-taste="konto-email"]').fill(email);
  if ((await P.locator('[data-taste="konto-mail"] details[open]').count()) === 0) { await P.locator('[data-taste="konto-mail"] details summary').click(); await P.waitForTimeout(150); }
  await P.locator('[data-taste="konto-pass"]').fill(pass);
  await P.locator(`[data-taste="${neu ? 'konto-neu' : 'konto-passwort'}"]`).click();
  await warteBis(async () => (await P.locator('[data-taste="konto-stand"]').count()) > 0, 10000);
  await P.waitForTimeout(400);
  await WT.escapeZu(P);   // M585
}
async function boardWechseln(P, name, projekt) {
  const kopf = P.locator('.tabs.spalte .side-proj:not(.auf) .side-proj-head', { hasText: projekt }).first();
  if (await kopf.count()) { await kopf.click(); await P.waitForTimeout(400); }
  await P.locator('.tabs.spalte .side-board', { hasText: name }).first().click(); await P.waitForTimeout(700);
}
const SCHREIBT = new Set(['patch', 'stapel', 'datei-auf']);
/** Das Konto bekommt eine Weile nichts mehr geschrieben */
async function serverRuhig(ms = 3500, hoechstens = 40000) {
  const ende = Date.now() + hoechstens;
  while (Date.now() < ende) {
    const letzter = [...protokoll].reverse().find((e) => SCHREIBT.has(e.art));
    if (!letzter || Date.now() - T0 - letzter.t > ms) return true;
    await warte(250);
  }
  return false;
}
const alleFehler = [];

// ══ A–G: ein Gerät ═══════════════════════════════════════════════════════
let einzel = null;
const einzelGeraet = async () => { einzel ??= await geraet('E', standMit([brett('b1', 'Word')])); return einzel; };
/** Die gebündelte Vorgeschichte für spätere Abschnitte: Kennung der Notiz aus der schlichten Datei */
let kidEinfach = null;
async function einfachAlsNotiz(P) {
  if (kidEinfach && (await karteVon(P, kidEinfach))?.type === 'note') return kidEinfach;
  kidEinfach = await ablegen(P, einfachPfad);
  await zeig(P, kidEinfach);
  await knoten(P, kidEinfach).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await karteVon(P, kidEinfach))?.type === 'note', 15000);
  await P.waitForTimeout(500);
  return kidEinfach;
}

if (will('A')) {
  console.log('\n════ A: Schlichte Word-Datei – „Bearbeiten" macht ohne Frage eine Notiz ════');
  const { P } = await einzelGeraet();
  const kid = await ablegen(P, einfachPfad);
  kidEinfach = kid;
  const vor = await karteVon(P, kid);
  pruefe('A1 die .docx liegt als Datei-Karte auf dem Board', vor?.type === 'file' && vor.data.name === 'm569-angebot.docx', [vor?.type, vor?.data?.name]);
  await zeig(P, kid);
  const knopf = knoten(P, kid).locator('[data-taste="word-bearbeiten"]');
  pruefe('A2 die Karte bietet „Bearbeiten" an', (await knopf.count()) === 1 && /Bearbeiten/.test(await knopf.textContent()), await knopf.count());
  await knopf.click();
  const wurde = await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 15000);
  await P.waitForTimeout(600);
  const nach = await karteVon(P, kid);
  pruefe('A3 ohne Rückfrage: dieselbe Karte (gleiche Kennung, gleiche Stelle) ist jetzt eine Notiz', wurde && nach.position.x === vor.position.x && nach.position.y === vor.position.y && (await P.locator('[data-word-frage]').count()) === 0, [nach?.type, nach?.position, vor?.position]);
  const w = nach?.data?.word;
  pruefe('A4 die Notiz kennt ihre Datei (Name, Größe), nennt keine Verluste und trägt das Original NICHT im Board-Stand', w?.name === 'm569-angebot.docx' && w.size === EINFACH.length && !w.verluste && nach.data.dataUrl === undefined && !JSON.stringify(nach).includes(EINFACH.subarray(0, 60).toString('base64')), w);
  const t = blockText(nach.data.blocks);
  pruefe('A5 Überschriften, fett/kursiv, Listen in zwei Ebenen, Tabelle, Bild und Link sind da',
    /^heading1: Angebot Nordhafen/.test(t) && t.includes('WORTMARKER-ALPHA: Wir bieten die Sanierung der Kaimauer *zum Festpreis an – gültig /vier Wochen.') && t.includes('heading2: Leistungen')
    && /bulletListItem: Bestandsaufnahme\n {2}bulletListItem: Taucheinsatz\nbulletListItem: Betonsanierung\nnumberedListItem: Angebot prüfen\nnumberedListItem: Auftrag erteilen/.test(t)
    && t.includes('table: Posten | Betrag ¶ Gerüst | 4.200 € ¶ Beton & Stahl | 18.650 €') && /image\(\d{3,}\)/.test(t) && t.includes('[example.org/nordhafen](https://example.org/nordhafen)'), t);
  const orig = await ablageBytes(P, `file:${kid}`);
  pruefe('A6 das Original liegt unverändert in der Geräte-Ablage unter der Kennung der Karte', !!orig && orig.equals(EINFACH), orig?.length);
  const kopf = knoten(P, kid).locator('[data-word-kopf]');
  pruefe('A7 die Notiz zeigt, dass sie ein Word-Dokument ist (Kopfzeile mit Dateiname)', (await kopf.count()) === 1 && (await kopf.textContent()).includes('m569-angebot.docx'), await kopf.count());
  const bild = await knoten(P, kid).locator('.note-editor img').first().evaluate((el) => ({ w: el.naturalWidth, h: el.naturalHeight })).catch(() => null);
  pruefe('A8 das Bild aus der Datei wird in der Notiz gezeigt (160 × 90)', bild?.w === 160 && bild.h === 90, bild);
}

if (will('B')) {
  console.log('\n════ B: Bearbeiten und herunterladen – die geladene Datei enthält die Änderung ════');
  const { P } = await einzelGeraet();
  const kid = await einfachAlsNotiz(P);
  await tippen(P, kid, 'Angebot Nordhafen', ' – ZUSATZ-EINS äöü & <Kai>');
  const getippt = await warteBis(async () => blockText((await karteVon(P, kid)).data.blocks).includes('ZUSATZ-EINS'), 8000);
  pruefe('B1 der getippte Text steht in der Notiz', getippt, blockText((await karteVon(P, kid))?.data.blocks).slice(0, 120));
  const d = await aktuelle(P, kid);
  const datei = path.join(SD, 'm569-aktuell.docx'); writeFileSync(datei, d.bytes);
  pruefe('B2 heruntergeladen wird unter dem Namen der Datei (.docx)', d.name === 'm569-angebot.docx' && d.bytes.length > 2000, [d.name, d.bytes.length]);
  const e = docxLesen(d.bytes);
  pruefe('B3 [eigener Leser] Paket nach den Regeln: Inhaltstypen zuerst, Pflichtteile, Prüfsummen, wohlgeformtes XML, jede Beziehung hat ihr Ziel, jeder Teil seinen Typ', Object.values(e.regeln).every(Boolean), e.regeln);
  pruefe('B4 [eigener Leser] die Datei enthält die Änderung – samt Umlauten, & und spitzen Klammern', e.absaetze[0]?.text === 'Angebot Nordhafen – ZUSATZ-EINS äöü & <Kai>' && e.absaetze[0].vorlage === 'Heading1', e.absaetze[0]);
  pruefe('B5 [eigener Leser] der übrige Inhalt ist da: fett, Listen, Tabelle (1), Bild (1), Link',
    e.absaetze.some((a) => a.text.startsWith('WORTMARKER-ALPHA') && a.fett.includes('zum Festpreis')) && e.absaetze.filter((a) => a.vorlage === 'ListParagraph').length === 5 && e.tabellen === 1 && e.bilder === 1 && e.klartext.includes('Beton & Stahl') && e.klartext.includes('example.org/nordhafen'),
    { listen: e.absaetze.filter((a) => a.vorlage === 'ListParagraph').length, tabellen: e.tabellen, bilder: e.bilder });
  const py = pythonLesen(datei);
  if (!py) console.log('  – B6 [python-docx] übersprungen: nicht installiert');
  else pruefe(`B6 [python-docx ${PY}] öffnet die Datei: Überschrift mit der Änderung, fettes Stück, Tabelle 3 × 2, ein Bild, A4`,
    !py.fehler && py.absaetze[0].text === 'Angebot Nordhafen – ZUSATZ-EINS äöü & <Kai>' && py.absaetze[0].vorlage === 'Heading 1' && py.absaetze.some((a) => a.fett.includes('zum Festpreis'))
    && JSON.stringify(py.tabellen) === JSON.stringify([[['Posten', 'Betrag'], ['Gerüst', '4.200 €'], ['Beton & Stahl', '18.650 €']]]) && py.bilder === 1 && py.seite[0] === 11906 && py.seite[1] === 16838, py.fehler ?? { erster: py.absaetze[0], tabellen: py.tabellen, bilder: py.bilder, seite: py.seite });
  const lo = libreLesen(datei);
  if (!lo) console.log('  – B7 [LibreOffice] übersprungen: nicht installiert');
  else pruefe('B7 [LibreOffice] öffnet die Datei und gibt den Text mit der Änderung, den Listenpunkten und der Tabelle aus',
    !lo.fehler && lo.text.includes('Angebot Nordhafen – ZUSATZ-EINS äöü & <Kai>') && lo.text.includes('Taucheinsatz') && lo.text.includes('18.650 €') && /1\.\s+Angebot prüfen/.test(lo.text), lo.fehler ?? lo.text.slice(0, 300));
  // Die Datei, die docx-preview (die Seitenansicht der App, ein fremder Leser) daraus zeichnet: wieder aufs Board legen und aufklappen
  const kid2 = await ablegen(P, datei);
  await knoten(P, kid2).locator('[data-taste="pdf-aufklappen"]').click();
  const gezeichnet = await warteBis(async () => (await knoten(P, kid2).locator('section.docx').count()) > 0 && (await knoten(P, kid2).locator('.word-laedt').count()) === 0, 20000);
  const seitenText = gezeichnet ? await knoten(P, kid2).locator('section.docx').first().textContent() : '';
  pruefe('B8 [docx-preview] die Seitenansicht zeichnet die erzeugte Datei: Überschrift mit der Änderung, Tabelle, Bild', gezeichnet && seitenText.includes('ZUSATZ-EINS äöü & <Kai>') && seitenText.includes('18.650 €') && (await knoten(P, kid2).locator('section.docx img, section.docx image').count()) >= 1, seitenText.slice(0, 200));
  // … und aufgeräumt: die zweite Karte wieder weg (ein Schritt zurück genügt nicht – sie wurde abgelegt, nicht umgewandelt)
  await knoten(P, kid2).locator('.file-kopf').click(); await P.keyboard.press('Delete'); await P.waitForTimeout(500);
  pruefe('B9 (aufgeräumt) die Prüf-Karte ist wieder weg', !(await karteVon(P, kid2)));
}

if (will('C')) {
  console.log('\n════ C: Kreis – docx → Notiz → docx → Notiz bleibt stabil; gleiche Bytes; ohne Änderung wird nichts geschrieben ════');
  const { P } = await einzelGeraet();
  const kid = await einfachAlsNotiz(P);
  await leerKlick(P);
  await P.waitForTimeout(900);
  const standVor = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  const d1 = await aktuelle(P, kid);
  await P.waitForTimeout(700);
  const d2 = await aktuelle(P, kid);
  pruefe('C1 zweimal herunterladen ohne Änderung: Byte für Byte dieselbe Datei', d1.bytes.equals(d2.bytes), [d1.bytes.length, d2.bytes.length]);
  const z = docxLesen(d1.bytes);
  pruefe('C2 keine Uhrzeit in der Datei: alle Einträge tragen denselben festen Zeitstempel (01.01.1980)', z.zeiten.length === 1 && z.zeiten[0] === 0x00210000, z.zeiten.map((x) => x.toString(16)));
  await leerKlick(P);
  await P.waitForTimeout(1200);
  const standNach = await P.evaluate(() => localStorage.getItem('pixinotes-board'));
  pruefe('C3 Herunterladen ändert nichts am Board: der gespeicherte Stand ist Zeichen für Zeichen derselbe', standVor === standNach, [standVor.length, standNach.length]);
  // Die erzeugte Datei wieder aufs Board, wieder bearbeiten: dieselben Blöcke, und daraus wieder dieselben Bytes
  const datei = path.join(SD, 'm569-kreis.docx'); writeFileSync(datei, d1.bytes);
  const kid2 = await ablegen(P, datei);
  await zeig(P, kid2);
  await knoten(P, kid2).locator('[data-taste="word-bearbeiten"]').click();
  const wurde = await warteBis(async () => (await karteVon(P, kid2))?.type === 'note', 15000);
  await P.waitForTimeout(500);
  const a = await karteVon(P, kid); const b = await karteVon(P, kid2);
  pruefe('C4 die von PixiNotes erzeugte Datei wird ohne Frage wieder zur Notiz (sie enthält nichts, was verloren ginge)', wurde && !b.data.word?.verluste, b?.data?.word);
  pruefe('C5 … mit demselben Inhalt wie die Notiz, aus der sie kam', blockText(a.data.blocks) === blockText(b.data.blocks), `\n${blockText(a.data.blocks)}\n≠\n${blockText(b.data.blocks)}`);
  const d3 = await aktuelle(P, kid2);
  pruefe('C6 … und daraus entsteht Byte für Byte wieder dieselbe Datei (zweite Runde = erste Runde)', d3.bytes.equals(d1.bytes), [d3.bytes.length, d1.bytes.length]);
  await knoten(P, kid2).locator('[data-word-kopf]').click(); await P.keyboard.press('Delete'); await P.waitForTimeout(500);
}

let kidReich = null;
if (will('D') || will('E')) {
  console.log('\n════ D: Datei mit Kopfzeile, Fußnote und Kommentar – die Karte sagt es, bevor sich etwas ändert ════');
  const { P } = await einzelGeraet();
  const kid = await ablegen(P, reichPfad);
  kidReich = kid;
  // (ohne die gemessene Höhe: die misst jedes Gerät selbst, und mit der Frage ist die Karte höher)
  // ohne gemessene Maße und Stapelfolge: Ein Klick holt die Karte nach vorn (zIndex) – das ist keine Änderung an der Datei
  const kern = (n) => JSON.stringify({ ...n, measured: undefined, zIndex: undefined });
  const vor = kern(await karteVon(P, kid));
  await zeig(P, kid);
  await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').click();
  const frage = knoten(P, kid).locator('[data-word-frage]');
  const da = await warteBis(async () => (await frage.count()) === 1, 15000);
  const text = da ? await frage.textContent() : '';
  const punkte = da ? await frage.locator('li').allTextContents() : [];
  pruefe('D1 statt umzuwandeln fragt die Karte – auf der Karte selbst, kein Dialog über dem Board', da && (await P.locator('.modal, [role="dialog"]').count()) === 0, { da, dialoge: await P.locator('.modal, [role="dialog"]').count() });
  pruefe('D2 die Liste nennt in Alltagssprache, was fehlen würde: Kopf- und Fußzeilen, Fußnoten (1), Kommentare am Rand (1)', punkte.length === 3 && punkte[0] === 'Kopf- und Fußzeilen' && punkte[1] === 'Fußnoten (1)' && punkte[2] === 'Kommentare am Rand (1)', punkte);
  pruefe('D3 … und dass das Original bleibt', /Das Original bleibt unverändert an der Karte/.test(text), text.slice(-160));
  pruefe('D4 bis hierher ist nichts verändert: Die Karte ist dieselbe Datei-Karte', kern(await karteVon(P, kid)) === vor);
  if (BILDER) {
    const g2 = await geraet('Bild', standMit([brett('b9', 'Angebote')]), { pixel: 2 });
    const k2 = await ablegen(g2.P, reichPfad);
    await zeig(g2.P, k2); await knoten(g2.P, k2).locator('[data-taste="word-bearbeiten"]').click();
    await g2.P.waitForSelector('[data-word-frage]', { timeout: 15000 }); await allesZeigen(g2.P);
    await knoten(g2.P, k2).locator('[data-word-frage]').hover(); await g2.P.waitForTimeout(500);   // Zeiger auf der Frage: kein Tooltip des Kartenkopfs im Bild
    const r = await knoten(g2.P, k2).boundingBox();
    await g2.P.screenshot({ path: path.join(BILDER, 'm569-verlust-hinweis.png'), clip: { x: Math.max(0, r.x - 60), y: Math.max(0, r.y - 50), width: r.width + 120, height: r.height + 100 } });
    alleFehler.push(...g2.fehler); await g2.ctx.close();
  }
  await frage.locator('[data-taste="word-abbrechen"]').click(); await P.waitForTimeout(400);
  const nachAbbruch = kern(await karteVon(P, kid));
  pruefe('D5 „Abbrechen": die Frage ist weg, die Datei-Karte unverändert, „Bearbeiten" steht wieder da', (await frage.count()) === 0 && nachAbbruch === vor && (await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').count()) === 1,
    { frage: await frage.count(), gleich: nachAbbruch === vor, knopf: await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').count(), ab: (() => { let i = 0; while (i < vor.length && vor[i] === nachAbbruch[i]) i += 1; return [vor.slice(Math.max(0, i - 60), i + 160), nachAbbruch.slice(Math.max(0, i - 60), i + 160)]; })() });
  await zeig(P, kid);
  await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await frage.count()) === 1, 15000);
  await frage.locator('[data-taste="word-trotzdem"]').click();
  const wurde = await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 15000);
  await P.waitForTimeout(500);
  const n = await karteVon(P, kid);
  pruefe('D6 „Trotzdem bearbeiten": jetzt ist es eine Notiz mit dem Text des Dokuments', wurde && blockText(n.data.blocks).includes('WORTMARKER-BETA: Die Gewährleistung beträgt fünf Jahre.'), blockText(n?.data?.blocks ?? []).slice(-200));
  pruefe('D7 Kopfzeile, Fußnotentext und Kommentar stehen nicht in der Notiz – und die Notiz merkt sich, was das Original mehr enthält', !/vertraulich|VOB\/B|Rechtsabteilung/.test(JSON.stringify(n.data.blocks)) && JSON.stringify(n.data.word.verluste) === JSON.stringify(['kopf', 'fussnoten:1', 'kommentare:1']), n.data.word);
  pruefe('D8 das Original liegt unverändert in der Ablage (mit Kopfzeile, Fußnote, Kommentar)', (await ablageBytes(P, `file:${kid}`))?.equals(REICH) === true);
}

if (will('E')) {
  console.log('\n════ E: Das Original – ansehen, was es mehr enthält, herunterladen, wiederherstellen ════');
  const { P } = await einzelGeraet();
  const kid = kidReich;
  await tippen(P, kid, 'WORTMARKER-BETA', ' BEARBEITET-ZWEI');
  await warteBis(async () => blockText((await karteVon(P, kid)).data.blocks).includes('BEARBEITET-ZWEI'), 8000);
  await zeig(P, kid);
  await knoten(P, kid).locator('[data-taste="word-original"]').click(); await P.waitForTimeout(300);
  const feld = knoten(P, kid).locator('.word-original');
  const punkte = await feld.locator('li').allTextContents();
  pruefe('E1 „Original" zeigt an der Notiz, was das Original mehr enthält', (await feld.count()) === 1 && punkte.join('|') === 'Kopf- und Fußzeilen|Fußnoten (1)|Kommentare am Rand (1)', punkte);
  const o = await laden(P, () => feld.locator('[data-taste="word-original-laden"]').click());
  pruefe('E2 „Original herunterladen" liefert die Ausgangsdatei Byte für Byte, erkennbar benannt', o.bytes.equals(REICH) && o.name === 'm569-vertrag (Original).docx', [o.name, o.bytes.length, REICH.length]);
  const d = await aktuelle(P, kid);
  const e = docxLesen(d.bytes);
  pruefe('E3 die aktuelle Fassung enthält die Bearbeitung – und weder Kopfzeile noch Fußnote noch Kommentar', e.klartext.includes('BEARBEITET-ZWEI') && !e.namen.some((x) => /header|footer|footnotes|comments/.test(x)) && Object.values(e.regeln).every(Boolean), e.namen);
  if (BILDER) {
    const g2 = await geraet('Bild', standMit([brett('b9', 'Angebote')]), { pixel: 2 });
    const k2 = await ablegen(g2.P, einfachPfad);
    await zeig(g2.P, k2); await knoten(g2.P, k2).locator('[data-taste="word-bearbeiten"]').click();
    await warteBis(async () => (await karteVon(g2.P, k2))?.type === 'note', 15000); await g2.P.waitForTimeout(600);
    await allesZeigen(g2.P);
    await tippen(g2.P, k2, 'Auftrag erteilen', ' bis 30. Mai');
    await g2.P.keyboard.down('Shift'); for (let i = 0; i < 11; i++) await g2.P.keyboard.press('ArrowLeft'); await g2.P.keyboard.up('Shift');
    await g2.P.waitForTimeout(900);
    const r = await knoten(g2.P, k2).boundingBox();
    await g2.P.screenshot({ path: path.join(BILDER, 'm569-bearbeiten.png'), clip: { x: Math.max(0, r.x - 70), y: Math.max(0, r.y - 110), width: Math.min(1440 - Math.max(0, r.x - 70), r.width + 140), height: Math.min(900 - Math.max(0, r.y - 110), r.height + 170) } });
    alleFehler.push(...g2.fehler); await g2.ctx.close();
  }
  await zeig(P, kid);
  await feld.locator('[data-taste="word-original-zurueck"]').click();
  const zurueck = await warteBis(async () => (await karteVon(P, kid))?.type === 'file', 10000);
  await P.waitForTimeout(500);
  const f = await karteVon(P, kid);
  pruefe('E4 „Original wiederherstellen": dieselbe Karte ist wieder die Datei-Karte mit der Ausgangsdatei', zurueck && f.data.name === 'm569-vertrag.docx' && f.data.size === REICH.length && f.data.blocks === undefined && f.data.word === undefined && (await ablageBytes(P, `file:${kid}`))?.equals(REICH) === true, f?.data);
  await knoten(P, kid).locator('[data-taste="pdf-aufklappen"]').click();
  const gezeichnet = await warteBis(async () => (await knoten(P, kid).locator('section.docx').count()) > 0 && (await knoten(P, kid).locator('.word-laedt').count()) === 0, 20000);
  const seitenText = gezeichnet ? await knoten(P, kid).locator('.word-inhalt').textContent() : '';
  pruefe('E5 aufgeklappt zeigt sie das Original – mit Kopfzeile, ohne die Bearbeitung', gezeichnet && /vertraulich/.test(seitenText) && !/BEARBEITET-ZWEI/.test(seitenText), seitenText.slice(0, 200));
  await leerKlick(P);
  await P.keyboard.press('Control+z');
  const wieder = await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 8000);
  pruefe('E6 Rückgängig (Strg+Z) holt die bearbeitete Fassung zurück – nichts ist verloren', wieder && blockText((await karteVon(P, kid)).data.blocks).includes('BEARBEITET-ZWEI') && (await karteVon(P, kid)).data.word?.name === 'm569-vertrag.docx');
}

if (will('F')) {
  console.log('\n════ F: Rückgängig der Umwandlung; „Als Notiz übernehmen" im ⋯; „Als Word-Datei" für jede Notiz ════');
  const g = await geraet('F', standMit([brett('b2', 'Menü', [{ id: 'n1', type: 'note', width: 280, position: { x: 700, y: 80 }, data: { color: 'yellow', blocks: [{ type: 'heading', props: { level: 2 }, content: 'Besprechung Hafenamt' }, { type: 'bulletListItem', content: 'Termin abstimmen' }, { type: 'checkListItem', props: { checked: true }, content: 'Unterlagen schicken' }] } }])]));
  const { P } = g;
  const kid = await ablegen(P, einfachPfad);
  const vor = await karteVon(P, kid);
  await zeig(P, kid);
  await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 15000);
  await P.waitForTimeout(600); await leerKlick(P);
  await P.keyboard.press('Control+z');
  const zurueck = await warteBis(async () => (await karteVon(P, kid))?.type === 'file', 8000);
  const f = await karteVon(P, kid);
  pruefe('F1 EIN Schritt zurück macht aus der Notiz wieder die Datei-Karte (Name, Größe, Lage wie zuvor)', zurueck && f.data.name === vor.data.name && f.data.size === vor.data.size && f.position.x === vor.position.x && f.data.word === undefined, f?.data && Object.keys(f.data));
  await P.waitForTimeout(400);
  pruefe('F2 … und sie lässt sich weiter aufklappen (der Inhalt ist da)', (await knoten(P, kid).locator('[data-taste="pdf-aufklappen"]').count()) === 1 && (await ablageBytes(P, `file:${kid}`))?.equals(EINFACH) === true);
  // ⋯-Menü der Auswahl: „Als Notiz übernehmen" nimmt für Word-Dateien denselben Weg (Original bleibt)
  await knoten(P, kid).locator('.file-kopf').click(); await P.waitForTimeout(400);
  await P.keyboard.press('Shift+F10').catch(() => {});
  let offen = await warteBis(async () => (await P.locator('[data-taste="als-notiz"]').count()) > 0, 1500);
  if (!offen) { await knoten(P, kid).locator('.file-kopf').click({ button: 'right' }); offen = await warteBis(async () => (await P.locator('[data-taste="als-notiz"]').count()) > 0, 3000); }
  if (offen) await P.evaluate(() => document.querySelector('[data-taste="als-notiz"]').click());
  const ueber = await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 15000);
  const n = await karteVon(P, kid);
  pruefe('F3 „Als Notiz übernehmen" im ⋯: dieselbe Karte wird zur Notiz MIT Word-Bezug – das Original bleibt', offen && ueber && n.data.word?.name === 'm569-angebot.docx' && (await ablageBytes(P, `file:${kid}`))?.equals(EINFACH) === true, { offen, typ: n?.type });
  // Eine gewöhnliche Notiz als Word-Datei
  await leerKlick(P);
  await knoten(P, 'n1').click({ position: { x: 8, y: 8 } }); await P.waitForTimeout(400);
  await knoten(P, 'n1').click({ button: 'right', position: { x: 8, y: 8 } });
  const da = await warteBis(async () => (await P.locator('[data-taste="notiz-als-word"]').count()) > 0, 4000);
  const d = da ? await laden(P, () => P.evaluate(() => document.querySelector('[data-taste="notiz-als-word"]').click())) : null;
  const e = d ? docxLesen(d.bytes) : null;
  pruefe('F4 jede Notiz lässt sich im ⋯ „Als Word-Datei (.docx)" herunterladen – benannt nach ihrer Überschrift', !!d && d.name === 'Besprechung Hafenamt.docx' && Object.values(e.regeln).every(Boolean) && e.absaetze[0].text === 'Besprechung Hafenamt' && e.absaetze[0].vorlage === 'Heading2' && e.klartext.includes('Termin abstimmen') && e.klartext.includes('☑ Unterlagen schicken'), d ? [d.name, e.absaetze.map((a) => a.text)] : 'kein Menüpunkt');
  pruefe('F5 … die gewöhnliche Notiz bleibt dabei eine gewöhnliche Notiz (kein Word-Bezug, kein Anhang)', (await karteVon(P, 'n1')).data.word === undefined && (await ablageBytes(P, 'file:n1')) === null);
  pruefe('F6 keine Seitenfehler', g.fehler.length === 0, g.fehler.slice(0, 3));
  alleFehler.push(...g.fehler); await g.ctx.close();
}

// ══ H–I: Konto, zwei Geräte ══════════════════════════════════════════════
if (will('H') || will('I')) {
  console.log('\n════ H: Konto, zwei Geräte – dieselbe Datei auf beiden, das Original reist einmal, in Ruhe schreibt niemand ════');
  const A = await geraet('A', standMit([brett('bw', 'Angebote', [{ id: 'k0', type: 'note', width: 200, position: { x: 60, y: 60 }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Daneben' }] } }])]), { konto: true });
  await anmelden(A.P, 'anna@example.de', 'geheim123', true);
  const uid = sb.nutzer.get('anna@example.de')?.id ?? '';
  await warteBis(() => !!zeile(uid, 'umgebung.json') && !!zeile(uid, 'board-bw.json'), 15000);
  const B = await geraet('B', standMit([brett('leer1', 'Neu')], 2), { konto: true });
  await anmelden(B.P, 'anna@example.de', 'geheim123', false);
  await warteBis(async () => !!(await boardVon(B.P, 'bw')), 30000);
  await boardWechseln(B.P, 'Angebote', 'Allgemein');
  await serverRuhig(3000);
  await allesZeigen(A.P);
  const serverBoard = () => { try { return JSON.parse(zeileText(uid, 'board-bw.json')); } catch { return null; } };
  const serverUmgebung = () => { try { return JSON.parse(zeileText(uid, 'umgebung.json')); } catch { return null; } };

  // A legt die Datei ab und bearbeitet sie
  const kid = await ablegen(A.P, einfachPfad);
  await zeig(A.P, kid);
  await knoten(A.P, kid).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await karteVon(A.P, kid, 'bw'))?.type === 'note', 15000);
  await tippen(A.P, kid, 'Angebot Nordhafen', ' KONTO-EINS');
  await leerKlick(A.P);
  const drueben = await warteBis(async () => { const n = await karteVon(B.P, kid, 'bw'); return n?.type === 'note' && blockText(n.data.blocks).includes('KONTO-EINS'); }, 40000, 300);
  await serverRuhig(3500);
  await allesZeigen(B.P);
  const nB = await karteVon(B.P, kid, 'bw');
  pruefe('H1 das zweite Gerät bekommt die Notiz mit Text und Word-Bezug – ohne Klick', drueben && nB.data.word?.name === 'm569-angebot.docx' && (await knoten(B.P, kid).locator('[data-word-kopf]').count()) === 1, nB?.type);
  const auf = protokoll.filter((e) => e.art === 'datei-auf' && e.info.includes(`datei-${kid}`));
  pruefe('H2 das Original reist ins Konto: genau EIN Hochladen, Byte für Byte die Ausgangsdatei, in der Umgebung genannt', auf.length === 1 && auf[0].geraet === 'A' && [...sb.objekte.entries()].some(([k, o]) => k.endsWith(`datei-${kid}`) && o.body.equals(EINFACH)) && JSON.stringify(serverUmgebung()?.dateien ?? {}).includes(kid), auf.map((e) => `${e.geraet} ${e.info}`));
  const sk = serverBoard()?.nodes.find((n) => n.id === kid);
  pruefe('H3 im Konto steht die Karte als Notiz mit Word-Bezug – ohne die Datei im Board-Stand', sk?.type === 'note' && sk.data.word?.size === EINFACH.length && sk.data.dataUrl === undefined && zeileText(uid, 'board-bw.json').length < 60000, [sk?.type, zeileText(uid, 'board-bw.json').length]);
  const dA = await aktuelle(A.P, kid);
  const dB = await aktuelle(B.P, kid);
  pruefe('H4 beide Geräte errechnen aus der Notiz Byte für Byte dieselbe Word-Datei', dA.bytes.equals(dB.bytes) && docxLesen(dB.bytes).absaetze[0].text === 'Angebot Nordhafen KONTO-EINS', [dA.bytes.length, dB.bytes.length]);
  // Ruhe: Karten ansehen, markieren, herunterladen — das Konto bekommt NICHTS geschrieben
  await serverRuhig(4000);
  const marke = protokoll.length;
  await knoten(B.P, kid).locator('[data-word-kopf]').click(); await B.P.waitForTimeout(600); await leerKlick(B.P);
  await knoten(A.P, kid).locator('[data-word-kopf]').click(); await A.P.waitForTimeout(600); await leerKlick(A.P);
  await aktuelle(B.P, kid); await aktuelle(A.P, kid);
  await warte(9000);
  const geschrieben = protokoll.slice(marke).filter((e) => SCHREIBT.has(e.art));
  pruefe('H5 kein Kreisel: ansehen, markieren und herunterladen auf beiden Geräten – in 9 s schreibt keines etwas ins Konto', geschrieben.length === 0, geschrieben.map((e) => `${e.geraet} ${e.art} ${e.info}`));
  // M612: Seit M611 liegt im Dateispeicher zweierlei: `datei-<Karte>` (das Original einer Karte) und `inhalt-<Kennung>`
  // (ein großer Inhalt, der im Board selbst steckt). Eine frisch abgelegte kleine Datei trägt ihr Original zunächst IN der
  // Karte – schreibt das Gerät genau dann, reist sie einmal als `inhalt-` (bis M611 im Board, dort hat es niemand
  // gezählt). Erst als Notiz hängt das Original an der Karte. Erlaubt ist darum höchstens EIN solches Objekt, und nur mit
  // genau dem Original darin; jeder andere Inhalt (eine errechnete Word-Datei) wäre einer, der nie reisen darf.
  const originalUrl = (o) => { const m = /^data:[^,]*;base64,(.*)$/s.exec(o.body.toString('utf8')); return !!m && Buffer.from(m[1], 'base64').equals(EINFACH); };
  const eingebettet = () => [...sb.objekte.entries()].filter(([k]) => k.includes('/inhalt-'));
  const fremdes = () => [...sb.objekte.entries()].filter(([k, o]) => !(k.endsWith(`/datei-${kid}`) && o.body.equals(EINFACH))
    && !(k.includes('/inhalt-') && originalUrl(o) && k.endsWith(`/inhalt-${kennungVon(o.body.toString('utf8'))}`))).map(([k]) => k);
  const reisen = (art) => protokoll.filter((e) => e.art === 'datei-auf' && e.info.includes(`/${art}-`));
  pruefe('H6 … und eine errechnete Word-Datei ist nie hochgeladen worden (im Dateispeicher liegt nichts als das Original)',
    [...sb.objekte.keys()].filter((k) => k.includes(kid)).length === 1 && fremdes().length === 0 && eingebettet().length <= 1 && reisen('datei').length === 1 && reisen('inhalt').length <= 1,
    { objekte: [...sb.objekte.keys()], fremdes: fremdes() });
  // B hat das Original nicht auf dem Gerät → „Original herunterladen" holt es aus dem Konto
  // Das Original kommt auf dem zweiten Gerät von selbst an (aus dem Konto geholt) — sonst holt es der Klick
  const vonSelbst = await warteBis(async () => (await ablageBytes(B.P, `file:${kid}`))?.equals(EINFACH) === true, 6000, 400);
  console.log(`    (das Original lag auf dem zweiten Gerät ${vonSelbst ? 'schon in der Ablage – aus dem Konto geholt' : 'noch nicht in der Ablage'})`);
  await allesZeigen(B.P);
  await zeig(B.P, kid);
  await knoten(B.P, kid).locator('[data-taste="word-original"]').click(); await B.P.waitForTimeout(300);
  const oB = await laden(B.P, () => knoten(B.P, kid).locator('[data-taste="word-original-laden"]').click(), 20000);
  pruefe('H7 „Original herunterladen" auf dem zweiten Gerät (es hat die Datei nie selbst gesehen): aus dem Konto geholt, Byte für Byte die Ausgangsdatei', oB.bytes.equals(EINFACH) && protokoll.some((e) => e.geraet === 'B' && e.art === 'datei-ab' && e.info.includes(kid)), [oB.bytes.length]);
  pruefe('H8 … und liegt danach auch dort in der Ablage', (await ablageBytes(B.P, `file:${kid}`))?.equals(EINFACH) === true);
  await knoten(B.P, kid).locator('[data-taste="word-original"]').click(); await leerKlick(B.P);
  // B ändert → A errechnet dieselbe neue Datei
  await tippen(B.P, kid, 'WORTMARKER-ALPHA', ' KONTO-ZWEI');
  await leerKlick(B.P);
  const zurueck = await warteBis(async () => blockText((await karteVon(A.P, kid, 'bw')).data.blocks).includes('KONTO-ZWEI'), 40000, 300);
  await serverRuhig(3500);
  const eA = await aktuelle(A.P, kid); const eB = await aktuelle(B.P, kid);
  pruefe('H9 Änderung auf dem zweiten Gerät kommt auf dem ersten an – wieder dieselben Bytes auf beiden, mit beiden Änderungen', zurueck && eA.bytes.equals(eB.bytes) && /KONTO-EINS[\s\S]*KONTO-ZWEI/.test(docxLesen(eA.bytes).klartext), [eA.bytes.length, eB.bytes.length]);
  pruefe('H10 das Original ist dabei nie ein zweites Mal gereist und nie ersetzt worden (je Objekt genau ein Hochladen, Inhalt unverändert)',
    reisen('datei').length === 1 && reisen('inhalt').length === eingebettet().length && eingebettet().length <= 1 && fremdes().length === 0
      && protokoll.filter((e) => e.art === 'datei-auf').length === sb.objekte.size && [...sb.objekte.entries()].some(([k, o]) => k.endsWith(`datei-${kid}`) && o.body.equals(EINFACH)),
    protokoll.filter((e) => e.art === 'datei-auf').map((e) => `${e.geraet} ${e.info}`));

  if (will('I')) {
    console.log('\n════ I: Beide Geräte ändern gleichzeitig – sie einigen sich auf EINEN Stand und errechnen dieselbe Datei ════');
    await serverRuhig(3500);
    // Beide verlieren die Verbindung, beide schreiben an VERSCHIEDENEN Stellen, dann kommen beide zurück
    offline.add('A'); offline.add('B');
    await tippen(A.P, kid, 'Angebot Nordhafen', ' VON-A');
    await tippen(B.P, kid, 'Betonsanierung', ' VON-B');
    await leerKlick(A.P); await leerKlick(B.P);
    await warte(1500);
    offline.delete('A'); await A.P.evaluate(() => window.dispatchEvent(new Event('online')));
    await warte(2500);
    offline.delete('B'); await B.P.evaluate(() => window.dispatchEvent(new Event('online')));
    const einig = await warteBis(async () => {
      const a = blockText((await karteVon(A.P, kid, 'bw')).data.blocks); const b = blockText((await karteVon(B.P, kid, 'bw')).data.blocks);
      const s = blockText(serverBoard()?.nodes.find((n) => n.id === kid)?.data.blocks ?? []);
      return a === b && a === s && (await serverRuhig(2500, 3000));
    }, 60000, 500);
    const tA = blockText((await karteVon(A.P, kid, 'bw')).data.blocks);
    pruefe('I1 nach dem Wiederverbinden zeigen beide Geräte und das Konto denselben Text', einig, `A: ${tA.slice(0, 80)} … | B: ${blockText((await karteVon(B.P, kid, 'bw')).data.blocks).slice(0, 80)}`);
    const beide = tA.includes('VON-A') && tA.includes('VON-B');
    pruefe('I2 beide Änderungen stehen im gemeinsamen Stand – verschiedene Absätze werden zusammengeführt, keine Fassung schlägt die andere', beide, tA.slice(0, 200));
    // Zweite Runde: beide ändern DENSELBEN Absatz. Das lässt sich nicht mischen – eine Fassung gilt (die Grenze),
    // aber auf beiden dieselbe, und alles andere im Dokument bleibt.
    await serverRuhig(3500);
    offline.add('A'); offline.add('B');
    await tippen(A.P, kid, 'Angebot Nordhafen', ' GLEICH-A');
    await tippen(B.P, kid, 'Angebot Nordhafen', ' GLEICH-B');
    await leerKlick(A.P); await leerKlick(B.P);
    await warte(1500);
    offline.delete('A'); await A.P.evaluate(() => window.dispatchEvent(new Event('online')));
    await warte(2500);
    offline.delete('B'); await B.P.evaluate(() => window.dispatchEvent(new Event('online')));
    const einig2 = await warteBis(async () => {
      const a = blockText((await karteVon(A.P, kid, 'bw')).data.blocks); const b = blockText((await karteVon(B.P, kid, 'bw')).data.blocks);
      const s = blockText(serverBoard()?.nodes.find((n) => n.id === kid)?.data.blocks ?? []);
      return a === b && a === s && /GLEICH-/.test(a) && (await serverRuhig(2500, 3000));
    }, 60000, 500);
    const t2 = blockText((await karteVon(A.P, kid, 'bw')).data.blocks);
    const genauEine = t2.includes('GLEICH-A') !== t2.includes('GLEICH-B');
    console.log(`    (derselbe Absatz auf beiden geändert: es gilt die Fassung von ${t2.includes('GLEICH-A') ? 'A' : 'B'} – siehe Grenzen)`);
    pruefe('I3 derselbe Absatz auf beiden geändert: genau EINE Fassung gilt, auf beiden Geräten und im Konto dieselbe; der Rest des Dokuments bleibt', einig2 && genauEine && t2.includes('VON-A') && t2.includes('VON-B'), t2.slice(0, 240));
    const fA = await aktuelle(A.P, kid); const fB = await aktuelle(B.P, kid);
    pruefe('I4 aus dem gemeinsamen Stand errechnen beide Byte für Byte dieselbe Word-Datei', fA.bytes.equals(fB.bytes), [fA.bytes.length, fB.bytes.length]);
    const w = (await karteVon(A.P, kid, 'bw')).data.word; const wB = (await karteVon(B.P, kid, 'bw')).data.word;
    pruefe('I5 der Word-Bezug ist auf beiden derselbe, das Original im Konto unberührt', JSON.stringify(w) === JSON.stringify(wB) && reisen('datei').length === 1 && fremdes().length === 0 && protokoll.filter((e) => e.art === 'datei-auf').length === sb.objekte.size,
      { gleich: JSON.stringify(w) === JSON.stringify(wB), auf: protokoll.filter((e) => e.art === 'datei-auf').map((e) => e.info), fremdes: fremdes() });
    await serverRuhig(4000);
    const marke2 = protokoll.length;
    await warte(8000);
    pruefe('I6 danach kehrt Ruhe ein: 8 s ohne ein einziges Schreiben', protokoll.slice(marke2).filter((e) => SCHREIBT.has(e.art)).length === 0, protokoll.slice(marke2).filter((e) => SCHREIBT.has(e.art)).map((e) => `${e.geraet} ${e.art}`));
  }
  pruefe('H11 keine Seitenfehler auf beiden Geräten', A.fehler.length === 0 && B.fehler.length === 0, [...A.fehler, ...B.fehler].slice(0, 3));
  alleFehler.push(...A.fehler, ...B.fehler);
  await A.ctx.close(); await B.ctx.close();
}

// ══ J: Sicherung des Boards ══════════════════════════════════════════════
if (will('J')) {
  console.log('\n════ J: Sicherung – die Notiz reist samt Original, auf einem frischen Gerät ist beides da ════');
  const g = await geraet('J', standMit([brett('bj', 'Verträge')]), { spalte: true });
  const { P } = g;
  const kid = await ablegen(P, einfachPfad);
  await zeig(P, kid); await knoten(P, kid).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await karteVon(P, kid))?.type === 'note', 15000);
  await tippen(P, kid, 'Angebot Nordhafen', ' SICHERUNG-EINS'); await leerKlick(P);
  const zeileB = P.locator('.side-board.aktiv, .side-board[aria-current="page"]').first();
  const menue = (await zeileB.count()) ? zeileB : P.locator('.side-board').filter({ hasText: 'Verträge' }).last();
  await menue.locator('.ebenen-menu-knopf').click({ force: true }); await P.waitForTimeout(400);
  const [d] = await Promise.all([P.waitForEvent('download', { timeout: 20000 }), P.locator('[data-taste="board-sicherung"]').click()]);
  const ziel = path.join(SD, 'm569-sicherung.pixinotes'); await d.saveAs(ziel);
  const roh = readFileSync(ziel);
  let teile = null; try { teile = unzip(roh); } catch { teile = null; }
  const inhalt = teile ? [...teile.values()].map((x) => x.daten) : [roh];
  const alsText = Buffer.concat(inhalt).toString('latin1');
  pruefe('J1 die Sicherung enthält die Notiz mit Word-Bezug und dem bearbeiteten Text', alsText.includes('"word"') && alsText.includes('m569-angebot.docx') && alsText.includes('SICHERUNG-EINS'), roh.length);
  pruefe('J2 … und das Original Byte für Byte (als eigener Teil oder kodiert im Beipack)', inhalt.some((b) => b.equals(EINFACH)) || alsText.includes(EINFACH.toString('base64').slice(0, 400)), teile ? [...teile.keys()] : 'kein ZIP');
  const h = await geraet('J2', standMit([brett('c0', 'Leer')], 3), { spalte: true });
  await h.P.locator('[data-taste="einstellungen"]').first().click(); await h.P.waitForSelector('.einst');
  await einstBereich(h.P, 'Daten'); await h.P.waitForTimeout(300);
  await h.P.locator('.modal input[type="file"][accept*="pixinotes"]').first().setInputFiles(ziel);
  await h.P.waitForSelector('[data-taste="sicherung-zahlen"]', { timeout: 10000 });
  await h.P.locator('[data-taste="sicherung-einspielen"]').click();
  const da = await warteBis(async () => (await zustand(h.P)).boards.some((b) => b.nodes.some((n) => n.data?.word)), 15000);
  await h.P.keyboard.press('Escape'); await h.P.waitForTimeout(600);
  const st = await zustand(h.P);
  const bz = st.boards.find((b) => b.nodes.some((n) => n.data?.word));
  const nz = bz?.nodes.find((n) => n.data?.word);
  pruefe('J3 auf einem frischen Gerät eingespielt: die Notiz ist da – mit Word-Bezug und bearbeitetem Text', da && nz.type === 'note' && blockText(nz.data.blocks).includes('SICHERUNG-EINS'), nz?.type);
  const orig = nz ? await ablageBytes(h.P, `file:${nz.id}`) : null;
  pruefe('J4 … und ihr Original liegt dort in der Ablage, Byte für Byte', !!orig && orig.equals(EINFACH), orig?.length);
  // Das Aufräumen verwaister Dateien (8 s nach dem Start) lässt das Original einer Word-Notiz liegen
  await h.P.reload({ waitUntil: 'networkidle' }); await h.P.waitForTimeout(10500);
  const nachher = nz ? await ablageBytes(h.P, `file:${nz.id}`) : null;
  pruefe('J5 nach Neuladen und dem Aufräumen verwaister Dateien liegt das Original weiter in der Ablage', !!nachher && nachher.equals(EINFACH), nachher?.length);
  pruefe('J6 keine Seitenfehler', g.fehler.length === 0 && h.fehler.length === 0, [...g.fehler, ...h.fehler].slice(0, 3));
  alleFehler.push(...g.fehler, ...h.fehler);
  await g.ctx.close(); await h.ctx.close();
}

// ══ K: MCP ═══════════════════════════════════════════════════════════════
if (will('K')) {
  console.log('\n════ K: MCP – board_lesen zeigt den aktuellen Text; eine Änderung von außen lässt den Word-Bezug stehen ════');
  const { P } = await einzelGeraet();
  const kid = await einfachAlsNotiz(P);
  await tippen(P, kid, 'Betonsanierung', ' MCP-SICHT'); await leerKlick(P); await P.waitForTimeout(800);
  const st = await zustand(P);
  const aus = path.join(mkdtempSync(path.join(tmpdir(), 'm569-mcp-')), 'motor.mjs');
  // Der Motor des MCP-Servers, gebaut wie der Server selbst (werkzeug/mcp-bauen.mjs) — ohne release/ anzufassen
  await build({ entryPoints: [path.join(__repo, 'mcp', 'motor.ts')], outfile: aus, bundle: true, platform: 'node', format: 'esm', target: 'node18', plugins: [umlenken], logLevel: 'error', legalComments: 'none',
    define: { 'import.meta.env': '{"BASE_URL":"/","MODE":"production","DEV":false,"PROD":true}' },
    banner: { js: "import { createRequire as __r } from 'node:module'; const require = __r(import.meta.url);\nif (typeof globalThis.localStorage === 'undefined') { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; }\nif (typeof globalThis.window === 'undefined') { globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {}; globalThis.dispatchEvent = () => true; }\nif (typeof globalThis.navigator === 'undefined') { try { globalThis.navigator = { language: 'de-DE', languages: ['de-DE'], userAgent: 'node' }; } catch { /* nur lesbar */ } }\nif (typeof globalThis.document === 'undefined') { globalThis.document = { documentElement: { lang: 'de', dataset: {}, style: { setProperty() {} } }, addEventListener() {}, removeEventListener() {}, querySelector: () => null, createElement: () => ({ style: {} }) }; }" } });
  const motor = await import(pathToFileURL(aus).href);
  const stand = { boards: st.boards, spaces: st.spaces, activeId: st.activeId };
  const b = motor.boardFinden(stand, st.activeId);
  const gelesen = motor.boardLesen(stand, b, { karte: kid });
  pruefe('K1 pixinotes_board_lesen zeigt die Word-Notiz als Notiz mit ihrem aktuellen Text (auch dem eben getippten)', /· note ·/.test(gelesen) && gelesen.includes('Angebot Nordhafen') && gelesen.includes('MCP-SICHT') && gelesen.includes('Beton & Stahl'), gelesen.slice(0, 300));
  pruefe('K2 … ohne den Inhalt der Datei (kein Base64, kein ZIP-Kopf)', !gelesen.includes(EINFACH.toString('base64').slice(0, 80)) && gelesen.length < 6000, gelesen.length);
  const r = await motor.ausfuehren(stand, b.id, [{ op: 'edit_note', id: kid, text: '## Angebot Nordhafen\n\nVon außen neu gefasst: VON-AUSSEN-EINS\n\n- Punkt eins\n- Punkt zwei' }]);
  const nn = r.stand.boards.find((x) => x.id === b.id).nodes.find((n) => n.id === kid);
  pruefe('K3 eine Änderung von außen (edit_note) ersetzt den Text und lässt den Word-Bezug stehen – die Karte bleibt ein Word-Dokument', r.ergebnis.erledigt === 1 && nn.type === 'note' && JSON.stringify(nn.data.blocks).includes('VON-AUSSEN-EINS') && nn.data.word?.name === 'm569-angebot.docx' && nn.data.word.size === EINFACH.length, [r.ergebnis, nn?.data?.word]);
  // M573: Seit dem Abrufen kennt der Server die Word-Notiz — er NENNT sie beim Lesen und errechnet ihre Datei (mcp/abruf.ts, derselbe
  // Schreiber wie die App). Ändern tut er sie weiter wie jede Notiz: kein eigener Zweig beim Bearbeiten, der Bezug bleibt stehen (K3).
  pruefe('K4 der Server nennt die Word-Notiz beim Lesen (M573) und ändert sie wie jede Notiz: kein eigener Zweig beim Bearbeiten, Hochladen oder in den beiden Servern', /^Word-Notiz – entstand aus der Datei „m569-angebot\.docx"/m.test(gelesen) && (lies('mcp/motor.ts').match(/wordVon\(/g) ?? []).length === 1 && !/wordVon|data\.word|WordBezug/.test(['mcp/server.ts', 'mcp/http.ts', 'mcp/hochladen.ts'].map(lies).join('\n')));
}

// ══ M: Absatzweises Zusammenführen – die Regel selbst, ohne Browser ═════
if (will('M')) {
  console.log('\n════ M: Zwei Fassungen einer Notiz – Absatz für Absatz zusammengeführt (die Regel für sich) ════');
  const aus = path.join(mkdtempSync(path.join(tmpdir(), 'm569-misch-')), 'misch.mjs');
  await build({ entryPoints: [path.join(__repo, 'src', 'lib', 'syncMerge.ts')], outfile: aus, bundle: true, platform: 'node', format: 'esm', target: 'node18', logLevel: 'error', legalComments: 'none',
    define: { 'import.meta.env': '{"BASE_URL":"/","MODE":"production","DEV":false,"PROD":true}' } });
  const { dreiWegeMerge } = await import(pathToFileURL(aus).href);
  const ab = (id, t) => ({ id, type: 'paragraph', props: {}, content: t ? [{ type: 'text', text: t, styles: {} }] : [], children: [] });
  const stand = (bl, mehr = {}) => ({ boards: [{ id: 'b', name: 'B', nodes: [{ id: 'k', type: 'note', position: { x: 0, y: 0 }, data: { color: 'white', blocks: bl, word: { name: 'a.docx', size: 1 }, ...mehr } }], edges: [] }], spaces: [] });
  const misch = (B, L, F) => { const e = dreiWegeMerge(stand(B), stand(L), stand(F)); return { text: e.boards[0].nodes[0].data.blocks.map((x) => (x.content ?? []).map((c) => c.text).join('') || '∅').join(' | '), konflikte: e.bericht.konflikte, word: e.boards[0].nodes[0].data.word }; };
  const B = [ab('1', 'eins'), ab('2', 'zwei'), ab('3', 'drei')];
  let r = misch(B, [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei')], [ab('1', 'eins'), ab('2', 'zwei'), ab('3', 'drei B')]);
  pruefe('M1 verschiedene Absätze geändert: beide Änderungen bleiben, kein Konflikt', r.text === 'eins A | zwei | drei B' && r.konflikte === 0, r);
  r = misch(B, [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei')], [ab('1', 'eins B'), ab('2', 'zwei'), ab('3', 'drei X')]);
  pruefe('M2 derselbe Absatz auf beiden: die hiesige Fassung dieses Absatzes gilt und zählt als Konflikt – der andere Absatz kommt trotzdem von drüben', r.text === 'eins A | zwei | drei X' && r.konflikte === 1, r);
  r = misch(B, [ab('1', 'eins'), ab('a', 'neu A'), ab('2', 'zwei'), ab('3', 'drei')], [ab('1', 'eins'), ab('2', 'zwei'), ab('3', 'drei'), ab('b', 'neu B')]);
  pruefe('M3 neue Absätze beider Seiten bleiben, jeder an seiner Stelle', r.text === 'eins | neu A | zwei | drei | neu B' && r.konflikte === 0, r);
  r = misch(B, [ab('1', 'eins'), ab('3', 'drei')], [ab('1', 'eins B'), ab('2', 'zwei'), ab('3', 'drei')]);
  pruefe('M4 hier gelöscht, drüben anderswo geändert: die Löschung gilt, die Änderung auch', r.text === 'eins B | drei' && r.konflikte === 0, r);
  r = misch(B, [ab('1', 'eins'), ab('3', 'drei')], [ab('1', 'eins'), ab('2', 'zwei B'), ab('3', 'drei')]);
  pruefe('M5 hier gelöscht, drüben genau diesen Absatz bearbeitet: Bearbeiten schlägt Löschen (nichts Geschriebenes geht verloren)', r.text === 'eins | zwei B | drei', r);
  r = misch(B, [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei'), ab('x', '')], [ab('1', 'eins'), ab('2', 'zwei B'), ab('3', 'drei'), ab('y', '')]);
  pruefe('M6 der leere Absatz am Ende, den jedes Gerät für sich anlegt, bleibt EINER', r.text === 'eins A | zwei B | drei | ∅', r);
  r = misch(B, [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei')], [ab('3', 'drei'), ab('1', 'eins'), ab('2', 'zwei')]);
  pruefe('M7 drüben umgestellt, hier Text geändert: die neue Reihenfolge und der neue Text', r.text === 'drei | eins A | zwei' && r.konflikte === 0, r);
  // Beide Richtungen ergeben denselben Text, wenn kein Absatz doppelt geändert ist – sonst pendelten zwei Geräte
  const hin = misch(B, [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei')], [ab('1', 'eins'), ab('2', 'zwei'), ab('3', 'drei B'), ab('n', 'neu')]);
  const her = misch(B, [ab('1', 'eins'), ab('2', 'zwei'), ab('3', 'drei B'), ab('n', 'neu')], [ab('1', 'eins A'), ab('2', 'zwei'), ab('3', 'drei')]);
  pruefe('M8 von beiden Geräten aus gerechnet kommt derselbe Text heraus', hin.text === her.text && hin.text === 'eins A | zwei | drei B | neu', [hin.text, her.text]);
  pruefe('M9 der Word-Bezug bleibt beim Zusammenführen an der Karte', r.word?.name === 'a.docx', r.word);
}

// ══ L: Quellen, Grenzen ══════════════════════════════════════════════════
if (will('L')) {
  console.log('\n════ L: Start-Paket, Listen, Gestalt, Hilfe ════');
  const html = readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const startDateien = [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => m[1].replace(/^\.?\//, '')))];
  const startBytes = startDateien.reduce((s, f) => s + statSync(path.join(DIST, f)).size, 0);
  const START_JS_GRENZE = 2_065_000;   // wie m502
  pruefe(`L1 das Start-Paket bleibt unter der Grenze (${startBytes.toLocaleString('de-DE')} B von ${START_JS_GRENZE.toLocaleString('de-DE')} B)`, startBytes > 500_000 && startBytes <= START_JS_GRENZE, startBytes);
  const assets = readdirSync(path.join(DIST, 'assets'));
  const startText = startDateien.map((f) => readFileSync(path.join(DIST, f), 'utf8')).join('\n');
  const nach = (n) => assets.find((a) => a.startsWith(`${n}-`) && a.endsWith('.js'));
  pruefe('L2 Lesen, Schreiben und Umwandeln sind eigene, nachgeladene Teile – nicht im Start-Paket', ['wordLesen', 'wordSchreiben', 'wordNotiz', 'WordKopf', 'WordFrage'].every((n) => !!nach(n) && !startDateien.some((f) => f.endsWith(nach(n)))) && !startText.includes('w:tblGrid') && !startText.includes('footnoteReference'), ['wordLesen', 'wordSchreiben', 'wordNotiz', 'WordKopf', 'WordFrage'].map(nach));
  const css = lies('src/styles/99-bedienung-im-fokus.css');
  pruefe('L3 die neue Bedienung steht in allen fünf Listen „Bedienung nur im Fokus"', (css.match(/\.word-bearbeiten, \.word-kopf-knoepfe/g) ?? []).length === 5, (css.match(/\.word-bearbeiten/g) ?? []).length);
  pruefe('L4 Gestalt-Prüfung kennt das neue Feld; Karten mit Anhang zählen die Word-Notiz mit (Abgleich, Sicherung, Link, Aufräumen, Kopie, Versionen)',
    /note: \{ felder: \{[^}]*word: 'objektOpt'/.test(lies('src/lib/sicherGestalt.ts')) && /const w = wordVon\(n\);\s*\n\s*if \(w\) return \{ id: n\.id, name: w\.name/.test(lies('src/lib/syncFolder.ts'))
    && /n\.type === 'sheet' \|\| !!wordVon\(n\)/.test(lies('src/App.tsx')) && /\|\| !!wordVon\(n\)\)/.test(lies('src/store/karten.ts')) && /ANHANG_TYPEN\.has\(n\.type \?\? ''\) \|\| !!wordVon\(n\)/.test(lies('src/lib/boardVersionen.ts')));
  pruefe('L5 die Hilfe erklärt es – deutsch und englisch', /Word-Datei[\s\S]{0,400}Bearbeiten/.test(lies('src/components/HelpOverlay.tsx')) && /M569/.test(lies('src/components/HelpOverlay.tsx')) && /Word file[\s\S]{0,400}Edit/.test(lies('src/components/HelpOverlayEn.tsx')));
  const en = JSON.parse(lies('src/sprache/en.json'));
  pruefe('L6 die neuen Texte haben ihre englische Fassung', ['Trotzdem bearbeiten', 'Original wiederherstellen', 'Original herunterladen', 'Kopf- und Fußzeilen', 'Fußnoten', 'Kommentare am Rand', 'Als Word-Datei (.docx)'].every((k) => typeof en[k] === 'string' && en[k]), ['Trotzdem bearbeiten', 'Original wiederherstellen', 'Original herunterladen', 'Kopf- und Fußzeilen', 'Fußnoten', 'Kommentare am Rand', 'Als Word-Datei (.docx)'].filter((k) => !en[k]));
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  pruefe('L7 keine Emojis in den neuen Oberflächen-Texten (die Kästchen ☐/☑ der Word-Datei sind Inhalt, keine Oberfläche)', !['src/components/nodes/WordKopf.tsx', 'src/components/nodes/WordFrage.tsx', 'src/lib/wordVerlust.ts', 'src/lib/wordNotiz.ts'].some((f) => emoji.test(lies(f))));
}

if (einzel) { pruefe('Z1 keine Seitenfehler auf dem Gerät der Abschnitte A–E, K', einzel.fehler.length === 0, einzel.fehler.slice(0, 3)); await einzel.ctx.close(); }
console.log(`\n(unabhängige Leser: eigener Leser in Node · python-docx ${PY || 'nicht installiert'} · LibreOffice ${LO ? 'vorhanden' : 'nicht installiert'} · docx-preview in der App. Microsoft Word: nicht geprüft.)`);
await browser.close(); app.close();
console.log(`\n${bad === 0 ? '✓' : '✗'} M569: ${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad === 0 ? 0 : 1);
