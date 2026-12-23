/**
 * M573 — „Gute Laune" über die MCP-Schnittstelle und Dateien wieder heraus.
 *
 * Zwei Wünsche aus dem Gebrauch:
 *   1. Ein verbundenes KI-Programm soll Pixi (M501), Mops und Boxer (M570) und die Flüssige Schrift (M500) anlegen
 *      und einstellen können (Operationen pixi, hund, fluessig, edit_schmuck; edit_title).
 *   2. Es soll Dateien von Karten ABHOLEN können — vor allem die aktuelle Word-Datei einer Word-Notiz (M569), dazu
 *      ihr Original, jede Datei- und Bild-Karte (Werkzeug pixinotes_datei_abrufen). Binäres nie als Base64: am Konto
 *      als kurzlebige signierte Adresse des Dateispeichers, lokal als Datei in einem freigegebenen Ordner.
 *
 * Gegen die Produktion läuft hier NICHTS. Supabase ist als echter HTTP-Server nachgebaut (Gerüst aus m568, dazu die
 * signierte LESE-Adresse des Dateispeichers mit Ablauf und stellbarer Uhr). Gesprochen wird mit dem OFFIZIELLEN
 * MCP-Client; Word-Dateien liest ein eigener Leser hier in Node und — wenn installiert — python-docx.
 *
 *   A  Schmuck-Karten an der Schnittstelle (Kern der Edge Function, Konto): genau die Karte, die das ＋-Menü anlegt;
 *      Name, Farbe, Schlafen, Text, Zähigkeit; Ablehnungen; Lesen; Einstellen; edit_title.
 *   D  Dateien abrufen an der Schnittstelle: Text direkt, Adresse auf Zeit (Bytes gleich, nur dieses Objekt, läuft ab),
 *      Bild zum Ansehen, Notiz als Word-Datei; Ablehnungen; zwei Nutzer; Aufräumen; das Board bleibt, wie es ist;
 *      nichts Geheimes im Protokoll.
 *   B  Mit der offenen App: Die Schmuck-Karten erscheinen, sind zu sehen und lebendig (Augen folgen, Hund bellt,
 *      Flüssigkeit rechnet), gleichen den Karten aus dem ＋-Menü, Änderungen von außen erscheinen ohne Klick; ein
 *      zweites Gerät bekommt sie; in Ruhe schreibt niemand.
 *   W  Word mit der offenen App, zwei Geräte: Word-Notiz bearbeiten → die abgerufene .docx enthält die Änderung und
 *      ist Byte für Byte die Datei, die die App herunterlädt; das Original Byte für Byte; kein Abgleich-Kreisel;
 *      „Speicher aufräumen" kennt den Abruf-Platz.
 *   C  Der lokale Server (stdio): Dateien nur in den Ordner aus --dateien-nach, nie darüber hinaus, nie über Vorhandenes.
 *   G  Quellen: keine Migration, kein Verwaltungs-Schlüssel, eine Quelle für beide Server, Doku, Hilfe.
 *
 * Aufruf: `node pruefungen/m573-mcp-gute-laune-und-dateien.mjs [Abschnitt …]`; `M573_BILDER=<Ordner>` legt Bildschirmfotos ab.
 */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { syncWeg } from '../werkzeug/einstellungen-bedienen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.M573_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5573 + Number(process.env.PN_PORT_VERSATZ || 0);
const SB_PORT = 7573 + Number(process.env.PN_PORT_VERSATZ || 0);   // 6573 läge im Bereich, den fetch sperrt („bad port")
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
const TMP = mkdtempSync(path.join(os.tmpdir(), 'pn-m573-'));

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
const PNG_KLEIN = png(120, 80, () => [0, 80, 200]);                       // blau, 120×80 — klein genug fürs Board
const PNG_GROSS = png(400, 400, rauschen(7));                             // ~480 KB: zu groß zum Einbetten → Datei-Karte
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
const WORD_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const b64 = (buf) => Buffer.from(buf).toString('base64');

// ══ Word: ZIP, unabhängige Leser, Test-Dokumente (aus m569) ════════════════════════════════════════════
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
/** python-docx: Absätze (Vorlage, Text, fette Stücke), Tabellen, Bilder — oder null, wenn nicht installiert */
function pythonLesen(datei) {
  if (!PY) return null;
  const skript = 'import sys, json\nfrom docx import Document\nd = Document(sys.argv[1])\nprint(json.dumps({"absaetze": [{"vorlage": p.style.name, "text": p.text, "fett": [r.text for r in p.runs if r.bold]} for p in d.paragraphs], "tabellen": [[[c.text for c in r.cells] for r in t.rows] for t in d.tables], "bilder": len(d.inline_shapes), "seite": [d.sections[0].page_width.twips, d.sections[0].page_height.twips]}))';
  const r = spawnSync('python3', ['-I', '-c', skript, datei], { encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) return { fehler: r.stderr.slice(-400) };
  return JSON.parse(r.stdout);
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const escx = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lauf = (t, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${escx(t)}</w:t></w:r>`;
const absatz = (inhalt, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inhalt}</w:p>`;
const zelle = (t) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr>${absatz(lauf(t))}</w:tc>`;
const BILD = png(160, 90, () => [46, 158, 99]);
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
const einfachPfad = path.join(TMP, 'm573-angebot.docx'); writeFileSync(einfachPfad, EINFACH);
const reichPfad = path.join(TMP, 'm573-vertrag.docx'); writeFileSync(reichPfad, REICH);
/** Eine Word-Datei prüfen: Paket-Regeln (eigener Leser) und — wenn installiert — python-docx */
function wordPruefen(bytes, name) {
  const eigen = docxLesen(bytes);
  const datei = path.join(TMP, `lesen-${randomUUID().slice(0, 8)}-${name.replace(/[^\w.-]/g, '_')}`);
  writeFileSync(datei, bytes);
  const py = pythonLesen(datei);
  return { eigen, py, regeln: Object.values(eigen.regeln).every(Boolean), pyText: py && !py.fehler ? py.absaetze.map((a) => a.text).join('\n') : null, pyFehler: py?.fehler ?? '' };
}
/** python-docx fehlt: gilt als bestanden, wird aber gesagt */
const pyOk = (w, fn) => (w.py === null ? true : !w.py.fehler && fn(w.py, w.pyText));

// ══ Der Kern: gebaut wie für die Edge Function; der lokale Server als eine Datei ═════════════════════
execFileSync(process.execPath, [path.join(__repo, 'werkzeug', 'mcp-fern-bauen.mjs')], { cwd: __repo, stdio: 'ignore' });
const KERN_DATEI = path.join(__repo, 'supabase', 'functions', 'pixinotes-mcp', 'kern.js');
const { httpKern } = await import(`${new URL(`file://${KERN_DATEI}`).href}?t=${Date.now()}`);
const LOKAL = path.join(TMP, 'pixinotes-mcp-lokal.mjs');
if (will('C')) {
  // in eine eigene Datei bauen — release/pixinotes-mcp.mjs baut der Workflow, die Prüfreihe fasst sie nicht an
  const { build } = await import('esbuild');
  const { importMetaEnv, umlenken } = await import('../werkzeug/mcp-gemeinsam.mjs');
  const banner = /const banner = `([\s\S]*?)`;/.exec(lies('werkzeug/mcp-bauen.mjs'))?.[1] ?? '';
  await build({ entryPoints: [path.join(__repo, 'mcp', 'server.ts')], outfile: LOKAL, bundle: true, platform: 'node', format: 'esm', target: 'node18', plugins: [umlenken], banner: { js: banner }, define: { 'import.meta.env': importMetaEnv }, logLevel: 'error', legalComments: 'none' });
}

// ══ Nachgebautes Supabase: Anmeldung, konto_dateien, konto_schreiben, Dateispeicher (mit Lese-Adressen auf Zeit), Edge Function ══
const sb = {
  nutzer: new Map(),      // email → { id, email, passwort }
  tokens: new Map(),      // token → { uid, bis }
  refresh: new Map(),
  zeilen: new Map(),      // `${uid}/${name}` → Zeile
  objekte: new Map(),     // `${uid}/${name}` → { body: Buffer, mime, am, groesse? }   (Dateispeicher, Bucket „pixinotes")
  uploads: new Map(),     // Token einer signierten Upload-Adresse → { schluessel, bis }
  sockets: [],
  n: 0,
  lesen: new Map(),      // Token einer signierten LESE-Adresse → { schluessel, bis, dauer, uid }
  uhr: 0,                // die Uhr des Dateispeichers vorstellen (ms) — für den Ablauf einer Adresse
  schrieb: 0,            // wie oft eine Zeile des Kontos (Board, Umgebung) eine neue Version bekam
};
const jetzt = () => Date.now() + sb.uhr;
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
  sb.schrieb += 1;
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
const kern = httpKern({ supabaseUrl: SB_URL, anonKey: SB_KEY, resource: MCP_URL, fetch: kernFetch, melden: (z) => gemeldet.push(z) });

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

    // ---- Dateispeicher: LESEN über eine signierte Adresse — OHNE Anmeldung; das Token gilt für genau ein Objekt und läuft ab (M573) ----
    const s = /^\/storage\/v1\/object\/sign\/pixinotes\/(.+)$/.exec(pfad);
    if (s && m === 'GET') {
      const a = sb.lesen.get(url.searchParams.get('token') ?? '');
      if (!a || a.schluessel !== s[1]) return sende(400, { statusCode: '400', error: 'InvalidSignature', message: 'signature verification failed' });
      if (a.bis < jetzt()) return sende(400, { statusCode: '400', error: 'InvalidJWT', message: '"exp" claim timestamp check failed' });
      const o = sb.objekte.get(a.schluessel);
      if (!o) return sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      const als = url.searchParams.get('download');
      return sende(200, o.body, { 'content-type': o.mime, ...(als !== null ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(als)}` } : {}) });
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

    // Eine Lese-Adresse ausstellen: nur für ein Objekt, das dieser Nutzer lesen darf (die Regel „eigene Dateien lesen") —
    // ein fremder Ordner und ein fehlendes Objekt sehen für ihn gleich aus: „nicht gefunden"
    if (s && m === 'POST') {
      const dauer = Number(body().expiresIn);
      if (!s[1].startsWith(`${uid}/`) || !sb.objekte.has(s[1])) return sende(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      if (!(dauer > 0)) return sende(400, { statusCode: '400', error: 'InvalidRequest', message: 'expiresIn is required' });
      const marke = `les-${randomUUID()}-${++sb.n}`;
      sb.lesen.set(marke, { schluessel: s[1], bis: jetzt() + dauer * 1000, dauer, uid });
      return sende(200, { signedURL: `/object/sign/pixinotes/${s[1].split('/').map(encodeURIComponent).join('/')}?token=${marke}` });
    }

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
      const such = String(body().search ?? '');
      return sende(200, [...sb.objekte.entries()].filter(([k]) => k.startsWith(pre) && k.slice(pre.length).includes(such)).map(([k, o]) => ({ name: k.slice(pre.length), id: `o-${k}`, updated_at: new Date(o.am).toISOString(), created_at: new Date(o.am).toISOString(), metadata: { size: o.body.length } })));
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
/** Ein Werkzeug rufen: der Text der Antwort, ob sie ein Fehler ist, und ein angehängtes Bild (als Bytes) */
const ruf = async (c, name, args = {}) => {
  try {
    const r = await c.callTool({ name, arguments: args });
    const b = (r.content ?? []).find((x) => x.type === 'image');
    return { text: (r.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join('\n'), fehler: !!r.isError, bild: b ? { mime: b.mimeType, bytes: Buffer.from(b.data, 'base64') } : null };
  } catch (e) { return { text: String(e?.message ?? e), fehler: true, bild: null, geworfen: true }; }
};
const kennung = (text) => /\[([^\]]+)\]/.exec(text)?.[1];
/** Die Kennungen der neuen Karten aus der Antwort von pixinotes_bearbeiten („Neu: [id] note, [id] pixi") */
const neueKarten = (text) => [...(/^Neu: (.+)$/m.exec(text)?.[1] ?? '').matchAll(/\[([^\]]+)\] (\w+)/g)].map((m) => ({ id: m[1], art: m[2] }));
const neueKarte = (text) => /liegt als [^[\n]*\[([^\]]+)\]/.exec(text)?.[1] ?? '';
const hoch = (c, args) => ruf(c, 'pixinotes_hochladen', args);
/** Was der Server WÄHREND eines Abrufs am Konto getan hat (jede seiner Anfragen) */
const abrufSpur = [];
/** … und wie viele Zeilen des Kontos (Boards, Umgebung) dabei eine neue Version bekamen */
const abrufZeilen = { n: 0 };
const abrufen = async (c, args) => { const ab = protokoll.length; const z0 = sb.schrieb; const r = await ruf(c, 'pixinotes_datei_abrufen', args); abrufSpur.push(...protokoll.slice(ab).filter((p) => p.von === 'mcp')); abrufZeilen.n += sb.schrieb - z0; return r; };
/** Die Download-Adresse aus der Antwort (eine eigene Zeile) */
const adresseAus = (text) => /^https?:\/\/\S+$/m.exec(text)?.[0] ?? '';
/** Eine Adresse laden wie ein Mensch im Browser oder curl: OHNE Anmeldung, ohne Schlüssel */
const holen = async (adresse) => { const r = await fetch(adresse, { headers: { 'x-von': 'curl' } }); return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()), typ: r.headers.get('content-type') ?? '', ablage: decodeURIComponent(r.headers.get('content-disposition') ?? '') }; };
const abrufPlaetze = (uid) => objekteVon(uid).filter((k) => k.startsWith(`${uid}/abruf-`));
/** Schreibt diese Anfrage des Servers etwas, das die App oder ein Abgleich je zu sehen bekommt? (alles außer dem Abruf-Platz) */
const fasstBoardAn = (p) => /\/rest\/v1\/rpc\/(konto_schreiben|board_aendern)$/.test(p.pfad) || (p.pfad === '/rest/v1/konto_dateien' && p.m !== 'GET')
  || (p.m !== 'GET' && p.pfad.startsWith('/storage/v1/object/') && !/^\/storage\/v1\/object\/(sign\/pixinotes\/[^/]+\/(abruf|datei)-|pixinotes\/[^/]+\/abruf-|list\/pixinotes$)/.test(p.pfad));
/** Schreibt die App gerade ins Konto? */
const appSchreibt = (p) => p.von === 'app' && (/\/rest\/v1\/rpc\/(konto_schreiben|board_aendern)$/.test(p.pfad) || (p.m !== 'GET' && p.m !== 'OPTIONS' && /^\/storage\/v1\/object\/(?!list\/|info\/)/.test(p.pfad)));
async function serverRuhig(ms = 3000, hoechstens = 45000) {
  const ende = Date.now() + hoechstens; let gesehen = protokoll.length; let seit = Date.now();
  while (Date.now() < ende) {
    await warte(250);
    const neu = protokoll.slice(gesehen).some(appSchreibt); gesehen = protokoll.length;
    if (neu) seit = Date.now(); else if (Date.now() - seit >= ms) return true;
  }
  return false;
}
/** Karten direkt im Konto ablegen (über dieselbe Funktion, mit der die App einzelne Karten schreibt) */
const serverKartenSetzen = async (token, uid, bid, nodes) => (await fetch(`${SB_URL}/rest/v1/rpc/board_aendern`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${token}`, 'content-type': 'application/json', 'x-von': 'curl' }, body: JSON.stringify({ p_besitzer: uid, p_board_id: bid, p_patch: { nodes: { set: nodes } }, p_saved_at: new Date().toISOString() }) })).status;
/** Objekte nach sortierten Schlüsseln vergleichen */
const sortiert = (x) => (Array.isArray(x) ? x.map(sortiert) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortiert(x[k])])) : x);
const gleich = (a, b) => JSON.stringify(sortiert(a)) === JSON.stringify(sortiert(b));
const rgb = (hex) => `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`;
const BLAU = '#cfe3f7'; const ROSA = '#f7cfd9';
const geheim = { tokens: [], adressen: [] };   // was in keiner Protokollzeile stehen darf


// ══ A: Schmuck-Karten an der Schnittstelle ═════════════════════════════
if (will('A')) {
  console.log('\n════ A: Pixi, Mops, Boxer, Flüssige Schrift – anlegen, einstellen, lesen (Schnittstelle, Konto) ════');
  const anna = nutzerAnlegen('anna@example.test');
  const annaToken = sitzungFuer(anna).access_token; geheim.tokens.push(annaToken);
  const c = await klient(annaToken);
  const werkzeuge = (await c.listTools()).tools;
  const wb = werkzeuge.find((x) => x.name === 'pixinotes_bearbeiten');
  const hinweis = c.getInstructions() ?? '';
  pruefe('A1 acht Werkzeuge; „Bearbeiten" beschreibt pixi, hund, fluessig und edit_schmuck – mit dem Satz, sie nur auf Wunsch zu setzen; die Hinweise des Servers sagen dasselbe',
    werkzeuge.length === 8 && ['"op":"pixi"', '"op":"hund"', '"op":"fluessig"', '"op":"edit_schmuck"'].every((t) => wb.description.includes(t)) && /NUR setzen, wenn der Nutzer es möchte, nie von dir aus/.test(wb.description)
    && /mops\|boxer/.test(wb.description) && /höchstens|bis 32 Zeichen/.test(wb.description) && /nie von dir aus/.test(hinweis) && /Pixi/.test(hinweis) && /tragen keinen Inhalt/.test(hinweis), [werkzeuge.map((x) => x.name), hinweis.slice(-500)]);

  const bid = kennung((await ruf(c, 'pixinotes_board_anlegen', { name: 'Gute Laune' })).text) ?? '';
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'note', title: 'Quelle', text: 'Hier beginnt es' }, { op: 'kanban', title: 'Aufgaben', items: [{ text: 'eins' }] }] });
  const karten = () => serverBoard(anna.id, bid).nodes;
  const karte = (id) => karten().find((n) => n.id === id);
  const quelle = karten()[0].id; const kanban = karten()[1].id;
  const tun = async (ops) => { const vor = new Set(karten().map((n) => n.id)); const r = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops }); return { r, neu: karten().filter((n) => !vor.has(n.id)) }; };
  const form = (n) => n && [n.type, n.width, n.height, n.autoFit, JSON.stringify(sortiert(n.data))].join(' ');

  // ── schlicht: genau die Karte aus der Fabrik der App ──
  const s = await tun([{ op: 'pixi' }, { op: 'hund', rasse: 'mops' }, { op: 'hund', rasse: 'boxer' }, { op: 'fluessig', text: 'Hallo' }]);
  const [pixi, mops, boxer, fl] = s.neu;
  pruefe('A2 ohne Wünsche: Pixi 192×192 ohne Daten, Mops 168×222, Boxer 216×318 (rasse gesetzt), Flüssige Schrift 440×220 mit Text – jede mit fester Größe (autoFit aus), wie makePixi/makeHund/makeFluessig sie anlegen',
    /4 von 4/.test(s.r.text) && form(pixi) === 'pixi 192 192 false {}' && form(mops) === 'hund 168 222 false {"rasse":"mops"}' && form(boxer) === 'hund 216 318 false {"rasse":"boxer"}' && form(fl) === 'fluessig 440 220 false {"text":"Hallo"}', [s.r.text, s.neu.map(form)]);
  const antwortKarten = neueKarten(s.r.text);
  const frei = s.neu.every((a, i) => s.neu.every((b, j) => i >= j || a.position.x + a.width <= b.position.x || b.position.x + b.width <= a.position.x || a.position.y + a.height <= b.position.y || b.position.y + b.height <= a.position.y));
  pruefe('A3 die Antwort nennt jede neue Karte mit Kennung und Art; die vier liegen nebeneinander, ohne einander zu überdecken',
    antwortKarten.map((k) => k.art).join(' ') === 'pixi hund hund fluessig' && antwortKarten.every((k, i) => k.id === s.neu[i].id) && frei, [antwortKarten, s.neu.map((n) => [n.position, n.width, n.height])]);

  // ── mit Wünschen: nur Werte, die auch die Karte selbst setzt ──
  const w = await tun([
    { op: 'pixi', name: '  Pia\n', farbe: 'blau', schlafen: false, from: quelle },
    { op: 'hund', rasse: 'boxer', name: 'Bruno', schlafen: false },
    { op: 'hund', rasse: 'mops', name: 'Mopsi', schlafen: true },
    { op: 'fluessig', text: 'Sommerfest', zaeh: 'zaeh', farbe: 'akzent', lebendig: true },
    { op: 'pixi', farbe: '#F7CFD9' },
    { op: 'pixi', farbe: 'Standard', name: 'x'.repeat(60) },
    { op: 'fluessig', text: 'Ruhig', zaeh: 'mittel', farbe: 'schrift', lebendig: false },
  ]);
  const [pia, bruno, mopsi, sommer, rosa, lang, ruhig] = w.neu;
  pruefe('A4 Pixi mit Namen, Farbe aus der Palette („blau" → Himmelblau) und „bleibt wach"; der Name ist gesäubert (eine Zeile, ohne Rand); ein Pfeil führt von der Quell-Karte hin',
    /7 von 7/.test(w.r.text) && gleich(pia?.data, { name: 'Pia', farbe: BLAU, schlafen: false }) && pia.type === 'pixi' && pia.width === 192 && serverBoard(anna.id, bid).edges.some((e) => e.source === quelle && e.target === pia.id), [w.r.text, pia?.data]);
  pruefe('A5 Boxer mit Namen, der wach bleibt; Mops mit Namen – „schlafen": true ist die Vorgabe und wird nicht gespeichert', gleich(bruno?.data, { rasse: 'boxer', name: 'Bruno', schlafen: false }) && bruno.height === 318 && gleich(mopsi?.data, { rasse: 'mops', name: 'Mopsi' }), [bruno?.data, mopsi?.data]);
  pruefe('A6 Flüssige Schrift mit Zähigkeit, Akzentfarbe und Tropfen; Vorgaben (mittel, Schriftfarbe, ruhig) werden nicht gespeichert', gleich(sommer?.data, { text: 'Sommerfest', zaeh: 'zaeh', farbe: 'akzent', lebendig: true }) && gleich(ruhig?.data, { text: 'Ruhig' }), [sommer?.data, ruhig?.data]);
  pruefe('A7 Farbe auch als Wert der Palette (#F7CFD9 → Rosa); „Standard" speichert keine Farbe; ein Name hat höchstens 40 Zeichen', gleich(rosa?.data, { farbe: ROSA }) && gleich(lang?.data, { name: 'x'.repeat(40) }), [rosa?.data, lang?.data]);

  // ── Ablehnungen ──
  const ab = await tun([{ op: 'pixi', farbe: 'neon' }, { op: 'hund', rasse: 'dackel' }, { op: 'hund', name: 'Ohne Rasse' }, { op: 'fluessig', text: 'x'.repeat(33) }, { op: 'fluessig', text: '   ' }, { op: 'pixi', schlafen: 'ja' }, { op: 'fluessig', text: 'Gut', zaeh: 'dick' }, { op: 'fluessig', text: 'Gut', farbe: 'rot' }]);
  pruefe('A8 abgelehnt mit Grund, nichts angelegt: Farbe außerhalb der Palette (mit der Liste der möglichen), unbekannte oder fehlende Rasse, Text zu lang (über 32 Zeichen) oder leer, „schlafen" kein Ja/Nein, unbekannte Zähigkeit oder Farbe',
    ab.neu.length === 0 && /0 von 8/.test(ab.r.text) && /möglich sind: standard, grün, gelb, rosa, blau, flieder/.test(ab.r.text) && (ab.r.text.match(/"rasse" ist "mops" oder "boxer"/g) ?? []).length === 2 && /zu lang \(höchstens 32 Zeichen/.test(ab.r.text)
    && /der Text fehlt/.test(ab.r.text) && /"schlafen" ist true oder false/.test(ab.r.text) && /"zaeh" ist/.test(ab.r.text) && /"farbe" ist "schrift" oder "akzent"/.test(ab.r.text), ab.r.text);

  // ── Lesen ──
  const gelesen = (await ruf(c, 'pixinotes_board_lesen', { board: bid })).text;
  pruefe('A9 Lesen zeigt jede Schmuck-Karte mit Art, Name und Einstellung – und sagt, dass sie keinen Inhalt trägt',
    gelesen.includes(`[${pia.id}] · pixi ·`) && gelesen.includes('Maskottchen Pixi „Pia" · Farbe Himmelblau · bleibt immer wach – Schmuck ohne Inhalt') && gelesen.includes('Maskottchen Pixi (ohne Namen) · Farbe Standard · darf nach langer Ruhe einschlafen')
    && gelesen.includes(`[${bruno.id}] · hund ·`) && gelesen.includes('Hund (Boxer) „Bruno" · bleibt immer wach') && gelesen.includes('Hund (Mops) „Mopsi" · darf nach langer Ruhe einschlafen') && gelesen.includes('Hund (Mops) (ohne Namen)')
    && gelesen.includes(`[${sommer.id}] · fluessig ·`) && gelesen.includes('Flüssige Schrift (Schmuck-Überschrift): „Sommerfest" · Zähigkeit zaeh · Farbe akzent · lebendig (Tropfen fallen)') && gelesen.includes('„Ruhig" · Zähigkeit mittel · Farbe schrift · ruhig'), gelesen);

  // ── Einstellen ──
  const e = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [
    { op: 'edit_schmuck', id: pia.id, name: 'Pixel', farbe: 'standard', schlafen: true },
    { op: 'edit_schmuck', id: bruno.id, name: '' },
    { op: 'edit_schmuck', id: mopsi.id, schlafen: false },
    { op: 'edit_schmuck', id: sommer.id, text: 'Winterfest', zaeh: 'mittel', farbe: 'schrift', lebendig: false },
    { op: 'edit_schmuck', id: lang.id, farbe: 'rosa' },
    { op: 'edit_schmuck', id: ruhig.id, zaeh: 'fluessig' },
  ] });
  pruefe('A10 edit_schmuck ändert nur die genannten Felder: Name neu oder weg („"), Farbe, Schlafen, Text, Zähigkeit – Vorgaben verschwinden wieder aus den Daten, die Größe der Karte bleibt',
    /6 von 6/.test(e.text) && gleich(karte(pia.id).data, { name: 'Pixel' }) && gleich(karte(bruno.id).data, { rasse: 'boxer', schlafen: false }) && gleich(karte(mopsi.id).data, { rasse: 'mops', name: 'Mopsi', schlafen: false })
    && gleich(karte(sommer.id).data, { text: 'Winterfest' }) && gleich(karte(lang.id).data, { name: 'x'.repeat(40), farbe: ROSA }) && gleich(karte(ruhig.id).data, { text: 'Ruhig', zaeh: 'fluessig' })
    && karte(pia.id).width === 192 && karte(bruno.id).height === 318 && karte(sommer.id).width === 440, [e.text, [pia, bruno, mopsi, sommer, lang, ruhig].map((n) => karte(n.id).data)]);
  const t = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_title', id: rosa.id, title: 'Rosalie' }, { op: 'edit_title', id: mops.id, title: 'Knut' }, { op: 'edit_title', id: fl.id, title: 'Guten Morgen' }, { op: 'edit_title', id: kanban, title: 'Neue Aufgaben' }] });
  pruefe('A11 edit_title geht auch hier: Der „Titel" einer Figur ist ihr Name, der einer Flüssigen Schrift ihr Text – und bei einem Modul wie bisher sein Titel',
    /4 von 4/.test(t.text) && gleich(karte(rosa.id).data, { farbe: ROSA, name: 'Rosalie' }) && gleich(karte(mops.id).data, { rasse: 'mops', name: 'Knut' }) && gleich(karte(fl.id).data, { text: 'Guten Morgen' }) && karte(kanban).type === 'kanban' && JSON.stringify(karte(kanban).data).includes('Neue Aufgaben'), [t.text, karte(rosa.id).data, karte(mops.id).data, karte(fl.id).data]);
  const vorher = JSON.stringify(karten());
  const n = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_schmuck', id: bruno.id, farbe: 'blau' }, { op: 'edit_schmuck', id: bruno.id, rasse: 'mops' }, { op: 'edit_schmuck', id: quelle, name: 'x' }, { op: 'edit_schmuck', id: pia.id }, { op: 'edit_schmuck', id: sommer.id, text: 'y'.repeat(40) }, { op: 'edit_title', id: fl.id, title: '' }, { op: 'edit_schmuck', id: 'gibtsnicht', name: 'x' }] });
  pruefe('A12 abgelehnt mit Grund, nichts geändert: Farbe für einen Hund, die Rasse wechseln, edit_schmuck auf eine Notiz oder eine unbekannte Karte, nichts zu ändern, Text zu lang oder leer',
    /0 von 7/.test(n.text) && JSON.stringify(karten()) === vorher && /eine Farbe hat nur Pixi/.test(n.text) && /die Rasse lässt sich nicht ändern/.test(n.text) && (n.text.match(/keine Pixi-, Hunde- oder Flüssige-Schrift-Karte/g) ?? []).length === 2 && /nichts zu ändern/.test(n.text) && /zu lang/.test(n.text) && /darf nicht leer/.test(n.text), n.text);
  await c.close();
}

// ══ D: Dateien abrufen an der Schnittstelle ════════════════════════════
if (will('D')) {
  console.log('\n════ D: Dateien abrufen – Text direkt, Adresse auf Zeit, Bild zum Ansehen, Notiz als Word-Datei (Schnittstelle, Konto) ════');
  const dora = nutzerAnlegen('dora@example.test'); const emil = nutzerAnlegen('emil@example.test');
  const doraToken = sitzungFuer(dora).access_token; const emilToken = sitzungFuer(emil).access_token; geheim.tokens.push(doraToken, emilToken);
  const c = await klient(doraToken);
  const werkzeuge = (await c.listTools()).tools;
  const w = werkzeuge.find((x) => x.name === 'pixinotes_datei_abrufen');
  const hinweis = c.getInstructions() ?? '';
  const felder = w?.inputSchema?.properties ?? {};
  pruefe('D1 das Werkzeug pixinotes_datei_abrufen: Pflicht sind Board und Karte; „fassung" (aktuell, original) und „als" (auto, adresse, bild); es ändert kein Board (nur lesend, nicht zerstörend)',
    !!w && JSON.stringify(w.inputSchema.required) === '["board","karte"]' && JSON.stringify(felder.fassung?.enum) === '["aktuell","original"]' && JSON.stringify(felder.als?.enum) === '["auto","adresse","bild"]'
    && w.annotations?.readOnlyHint === true && w.annotations?.destructiveHint === false && w.annotations?.openWorldHint === false, [Object.keys(felder), w?.annotations]);
  pruefe('D2 die Beschreibung nennt die Wege und die Grenze: kein Base64, kleine Textdateien als Text, sonst eine Adresse für 15 Minuten, die genau eine Datei nur zum Lesen öffnet und ein Schlüssel auf Zeit ist; die Hinweise und „Lesen" verweisen darauf',
    /Base64 gibt es nicht/.test(w.description) && /kommen direkt als Text/.test(w.description) && /gilt 15 Minuten/.test(w.description) && /genau diese eine Datei und nur zum Lesen/.test(w.description) && /Schlüssel auf Zeit/.test(w.description) && /nicht speichern, nicht an Dritte/.test(w.description)
    && /„fassung": „original"/.test(w.description) && !/--dateien-nach/.test(w.description) && /pixinotes_datei_abrufen/.test(hinweis) && /kurzlebige Download-Adresse \(15 Minuten\)/.test(hinweis) && /nie als Base64/.test(hinweis)
    && /ihren Inhalt liefert pixinotes_datei_abrufen/.test(werkzeuge.find((x) => x.name === 'pixinotes_board_lesen').description), w.description);

  const bid = kennung((await ruf(c, 'pixinotes_board_anlegen', { name: 'Unterlagen' })).text) ?? '';
  const an = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'note', title: 'Bericht', text: 'Erste Zeile mit Umlauten: äöü ß – „Zitat"\n\n- Punkt eins\n- Punkt zwei' }, { op: 'pixi', name: 'Pia' }, { op: 'htmlapp', name: 'Uhr', html: '<!doctype html><html><body><p>tick</p></body></html>' }] });
  const [notiz, pixi, app] = neueKarten(an.text).map((k) => k.id);
  const csvId = neueKarte((await hoch(c, { board: bid, name: 'zahlen.csv', text: CSV })).text);
  const pdfId = neueKarte((await hoch(c, { board: bid, name: 'angebot.pdf', base64: b64(PDF) })).text);
  const pngId = neueKarte((await hoch(c, { board: bid, name: 'punkt.png', base64: b64(PNG_KLEIN) })).text);
  const svgId = neueKarte((await hoch(c, { board: bid, name: 'skizze.svg', text: SVG })).text);
  const grossId = neueKarte((await hoch(c, { board: bid, name: 'rauschen.png', base64: b64(PNG_GROSS) })).text);
  const pfadVon = (adresse) => decodeURIComponent(new URL(adresse).pathname);
  const vorbereitet = [notiz, pixi, app, csvId, pdfId, pngId, svgId, grossId].every(Boolean) && serverKarte(dora.id, pngId)?.type === 'image' && serverKarte(dora.id, grossId)?.type === 'file' && !!objekt(dora.id, pdfId) && !objekt(dora.id, pngId);
  pruefe('D3 vorbereitet: Notiz, Pixi, HTML-App; CSV, PDF und ein großes Bild als Datei-Karten (Inhalt im Dateispeicher), ein kleines PNG und ein SVG als Bild-Karten (Inhalt im Board)', vorbereitet, [an.text, csvId, pdfId, pngId, svgId, grossId]);
  abrufSpur.length = 0; abrufZeilen.n = 0;

  // ── Text direkt ──
  const objVor = objekteVon(dora.id).length;
  const rCsv = await abrufen(c, { board: bid, karte: csvId });
  pruefe('D4 eine kleine Textdatei (CSV) kommt direkt als Text – Zeichen für Zeichen, mit Name, Typ und Größe; keine Adresse, nichts wird bereitgelegt',
    !rCsv.fehler && rCsv.text.includes(`– Inhalt:\n${CSV}`) && /„zahlen\.csv" \(der Inhalt der Datei-Karte · text\/csv · \d+ B/.test(rCsv.text) && !adresseAus(rCsv.text) && objekteVon(dora.id).length === objVor && !abrufSpur.some((p) => p.pfad.includes('/object/sign/')) && /Board: „Unterlagen"/.test(rCsv.text), rCsv.text);
  const rSvg = await abrufen(c, { board: bid, karte: svgId });
  pruefe('D5 ein SVG aus dem Board kommt ebenfalls als Text (sein Quelltext, Umlaute heil)', !rSvg.fehler && rSvg.text.includes(SVG) && /image\/svg\+xml/.test(rSvg.text) && !adresseAus(rSvg.text), rSvg.text.slice(0, 300));

  // ── Adresse auf Zeit: eine Datei, die schon im Dateispeicher liegt ──
  const rPdf = await abrufen(c, { board: bid, karte: pdfId });
  const aPdf = adresseAus(rPdf.text); geheim.adressen.push(aPdf);
  const uPdf = new URL(aPdf || 'http://x/');
  const gPdf = await holen(aPdf);
  pruefe('D6 ein PDF kommt als Download-Adresse – nicht als Base64: Die Antwort ist kurz, nennt Name, Typ, Größe, „gültig 15 Minuten" und dass die Adresse nur diese eine Datei zum Lesen öffnet',
    !rPdf.fehler && !!aPdf && rPdf.text.length < 1200 && !rPdf.text.includes(b64(PDF).slice(0, 60)) && /„angebot\.pdf" \(der Inhalt der Datei-Karte · application\/pdf · /.test(rPdf.text) && /gültig 15 Minuten/.test(rPdf.text) && /genau diese eine Datei, nur zum Lesen/.test(rPdf.text) && /Nicht speichern, nicht an Dritte/.test(rPdf.text), rPdf.text);
  pruefe('D7 … die Adresse zeigt direkt auf den Anhang der Karte (<Nutzer>/datei-<Karte>) – nichts wird kopiert; geladen OHNE Anmeldung: Byte für Byte das PDF, als Download unter seinem Namen',
    pfadVon(aPdf) === `/storage/v1/object/sign/pixinotes/${dora.id}/datei-${pdfId}` && uPdf.searchParams.get('download') === 'angebot.pdf' && gPdf.status === 200 && gPdf.bytes.equals(PDF) && /application\/pdf/.test(gPdf.typ) && /attachment/.test(gPdf.ablage) && gPdf.ablage.includes('angebot.pdf')
    && abrufPlaetze(dora.id).length === 0, [pfadVon(aPdf), gPdf.status, gPdf.ablage, abrufPlaetze(dora.id)]);
  pruefe('D8 … verlangt hat der Server beim Dateispeicher eine Lese-Adresse für genau 900 Sekunden, mit dem Token des Nutzers', sb.lesen.get(uPdf.searchParams.get('token'))?.dauer === 900 && sb.lesen.get(uPdf.searchParams.get('token')).uid === dora.id, sb.lesen.get(uPdf.searchParams.get('token')));
  const rGross = await abrufen(c, { board: bid, karte: grossId });
  const gGross = await holen(adresseAus(rGross.text)); geheim.adressen.push(adresseAus(rGross.text));
  const rCsvAdr = await abrufen(c, { board: bid, karte: csvId, als: 'adresse' });
  const gCsv = await holen(adresseAus(rCsvAdr.text)); geheim.adressen.push(adresseAus(rCsvAdr.text));
  pruefe(`D9 ebenso das große Bild (${Math.round(PNG_GROSS.length / 1024)} KB, Datei-Karte): Adresse, Bytes gleich; und mit „als": „adresse" gibt es auch für die CSV eine Adresse statt des Texts`,
    gGross.status === 200 && gGross.bytes.equals(PNG_GROSS) && pfadVon(adresseAus(rGross.text)).endsWith(`/datei-${grossId}`) && !rCsvAdr.text.includes('Jänner') && gCsv.bytes.toString('utf8') === CSV && abrufPlaetze(dora.id).length === 0, [rGross.text.slice(0, 200), gGross.status, gCsv.status]);

  // ── Adresse auf Zeit: was nur im Board liegt oder errechnet ist, legt der Server bereit ──
  const rPng = await abrufen(c, { board: bid, karte: pngId });
  const aPng = adresseAus(rPng.text); geheim.adressen.push(aPng);
  const gPng = await holen(aPng);
  const platzPng = abrufPlaetze(dora.id);
  pruefe('D10 ein Bild, das nur im Board liegt: Der Server legt es zum Abholen bereit – an EINEM eigenen Platz <Nutzer>/abruf-<Karte>-<Stempel>, mit seinem Typ; die Adresse zeigt genau dorthin, die Bytes sind die des Bildes',
    !rPng.fehler && platzPng.length === 1 && platzPng[0].startsWith(`${dora.id}/abruf-${pngId}-`) && pfadVon(aPng) === `/storage/v1/object/sign/pixinotes/${platzPng[0]}` && sb.objekte.get(platzPng[0]).mime === 'image/png' && gPng.status === 200 && gPng.bytes.equals(PNG_KLEIN) && new URL(aPng).searchParams.get('download') === 'punkt.png', [rPng.text.slice(0, 200), platzPng, pfadVon(aPng || 'http://x/')]);
  const rBild = await abrufen(c, { board: bid, karte: pngId, als: 'bild' });
  const rBildGross = await abrufen(c, { board: bid, karte: grossId, als: 'bild' });
  pruefe('D11 „als": „bild" hängt das Bild zum Ansehen an (als Bild-Inhalt, mit Typ) – für das Bild im Board wie für die Datei-Karte; ohne Adresse, ohne etwas bereitzulegen',
    !rBild.fehler && rBild.bild?.mime === 'image/png' && rBild.bild.bytes.equals(PNG_KLEIN) && !adresseAus(rBild.text) && /als Bild angehängt/.test(rBild.text) && rBildGross.bild?.bytes.equals(PNG_GROSS) && abrufPlaetze(dora.id).length === 1, [rBild.text, rBild.bild?.mime, rBildGross.text.slice(0, 160)]);

  // ── Eine Notiz als Word-Datei ──
  const rNotiz = await abrufen(c, { board: bid, karte: notiz });
  const aNotiz = adresseAus(rNotiz.text); geheim.adressen.push(aNotiz);
  const gNotiz = await holen(aNotiz);
  const wNotiz = gNotiz.status === 200 ? wordPruefen(gNotiz.bytes, 'bericht.docx') : null;
  const platzNotiz = abrufPlaetze(dora.id).filter((k) => k.includes(`abruf-${notiz}-`));
  pruefe('D12 eine gewöhnliche Notiz kommt als Word-Datei: „<Titel>.docx", errechnet aus ihrem Stand, bereitgelegt mit dem Word-Typ; die Antwort sagt, was es ist',
    !rNotiz.fehler && new URL(aNotiz || 'http://x/').searchParams.get('download') === 'Bericht.docx' && /die Notiz als Word-Datei · application\/vnd\.openxmlformats/.test(rNotiz.text) && platzNotiz.length === 1 && sb.objekte.get(platzNotiz[0]).mime === WORD_MIME && gNotiz.status === 200, [rNotiz.text.slice(0, 260), platzNotiz]);
  pruefe('D13 … die Datei ist ein gültiges Word-Paket (eigener Leser: Pflichtteile, Prüfsummen, wohlgeformtes XML, Beziehungen) mit Überschrift, Text samt Umlauten und beiden Listenpunkten',
    !!wNotiz && wNotiz.regeln && wNotiz.eigen.absaetze[0].text === 'Bericht' && wNotiz.eigen.klartext.includes('Erste Zeile mit Umlauten: äöü ß – „Zitat"') && wNotiz.eigen.klartext.includes('Punkt eins') && wNotiz.eigen.klartext.includes('Punkt zwei'), wNotiz && [wNotiz.eigen.regeln, wNotiz.eigen.klartext]);
  pruefe(`D14 … und ${PY ? `python-docx ${PY} öffnet sie und liest denselben Text` : 'python-docx ist hier nicht installiert (übersprungen)'}`, !!wNotiz && pyOk(wNotiz, (py, text) => text.includes('Erste Zeile mit Umlauten: äöü ß') && py.absaetze[0].text === 'Bericht'), wNotiz?.pyFehler || wNotiz?.pyText);
  const rNotiz2 = await abrufen(c, { board: bid, karte: notiz });
  const aNotiz2 = adresseAus(rNotiz2.text); geheim.adressen.push(aNotiz2);
  const gleicherPlatz = abrufPlaetze(dora.id).filter((k) => k.includes(`abruf-${notiz}-`));
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_note', id: notiz, text: '## Bericht\n\nZweite Fassung: geändert von außen.' }] });
  const rNotiz3 = await abrufen(c, { board: bid, karte: notiz });
  const aNotiz3 = adresseAus(rNotiz3.text); geheim.adressen.push(aNotiz3);
  const g3 = await holen(aNotiz3); const g1nochmal = await holen(aNotiz);
  const zweiPlaetze = abrufPlaetze(dora.id).filter((k) => k.includes(`abruf-${notiz}-`));
  pruefe('D15 derselbe Stand noch einmal: derselbe Platz, eine neue Adresse, dieselben Bytes; nach einer Änderung der Notiz ein NEUER Platz mit dem neuen Text – die frühere Adresse liefert weiter die frühere Fassung, nie eine andere',
    gleicherPlatz.length === 1 && gleicherPlatz[0] === platzNotiz[0] && aNotiz2 !== aNotiz && pfadVon(aNotiz2) === pfadVon(aNotiz) && zweiPlaetze.length === 2 && pfadVon(aNotiz3) !== pfadVon(aNotiz)
    && docxLesen(g3.bytes).klartext.includes('Zweite Fassung: geändert von außen.') && g1nochmal.bytes.equals(gNotiz.bytes) && (await holen(aNotiz2)).bytes.equals(gNotiz.bytes), [gleicherPlatz, zweiPlaetze]);

  // ── Ablehnungen ──
  const neinOriginal = await abrufen(c, { board: bid, karte: notiz, fassung: 'original' });
  const neinKarte = await abrufen(c, { board: bid, karte: 'gibtsnicht01' });
  const neinPixi = await abrufen(c, { board: bid, karte: pixi });
  const neinApp = await abrufen(c, { board: bid, karte: app });
  const neinBildPdf = await abrufen(c, { board: bid, karte: pdfId, als: 'bild' });
  const neinBildSvg = await abrufen(c, { board: bid, karte: svgId, als: 'bild' });
  const neinFassung = await abrufen(c, { board: bid, karte: notiz, fassung: 'entwurf' });
  const neinBoard = await abrufen(c, { board: 'Gibt es nicht', karte: notiz });
  pruefe('D16 abgelehnt mit Grund: „original" bei einer Notiz ohne Word-Datei; unbekannte Karte; unbekanntes Board; eine Karte ohne Datei (Pixi) mit dem Verweis aufs Lesen; die HTML-App mit dem Verweis auf „karte"; „bild" bei PDF und SVG; eine unbekannte Fassung',
    neinOriginal.fehler && /entstand nicht aus einer Word-Datei/.test(neinOriginal.text) && neinKarte.fehler && /Keine Karte „gibtsnicht01" auf dem Board „Unterlagen"/.test(neinKarte.text) && neinBoard.fehler
    && neinPixi.fehler && /Art „pixi" trägt keine Datei/.test(neinPixi.text) && /pixinotes_board_lesen/.test(neinPixi.text) && neinApp.fehler && /Quelltext einer HTML-App liefert pixinotes_board_lesen/.test(neinApp.text)
    && neinBildPdf.fehler && /geht nur bei Bildern/.test(neinBildPdf.text) && neinBildSvg.fehler && /SVG kommt ohne „als" als Text/.test(neinBildSvg.text) && neinFassung.fehler, [neinOriginal.text, neinKarte.text, neinPixi.text, neinApp.text, neinBildPdf.text, neinBildSvg.text, neinFassung.text.slice(0, 160), neinBoard.text.slice(0, 120)]);

  // Karten, wie sie ein Gerät hinterlassen kann: Datei noch nicht hochgeladen; Datei nur in der Karte; Bild aus dem Netz
  const gesetzt = await serverKartenSetzen(doraToken, dora.id, bid, [
    { id: 'verloren0001', type: 'file', position: { x: 0, y: 1400 }, width: 240, data: { name: 'verloren.pdf', size: 1234, mime: 'application/pdf' } },
    { id: 'inkarte00001', type: 'file', position: { x: 300, y: 1400 }, width: 240, data: { name: 'klein.pdf', size: PDF.length, mime: 'application/pdf', dataUrl: `data:application/pdf;base64,${b64(PDF)}` } },
    { id: 'ausdemnetz01', type: 'image', position: { x: 600, y: 1400 }, width: 200, height: 100, data: { src: 'https://bilder.pixinotes-pruefung.de/fotos/haus.png', name: 'haus.png' } },
  ]);
  const rVerloren = await abrufen(c, { board: bid, karte: 'verloren0001' });
  const rInKarte = await abrufen(c, { board: bid, karte: 'inkarte00001' });
  const gInKarte = await holen(adresseAus(rInKarte.text)); geheim.adressen.push(adresseAus(rInKarte.text));
  const rNetz = await abrufen(c, { board: bid, karte: 'ausdemnetz01' });
  pruefe('D17 eine Datei-Karte, deren Inhalt noch auf keinem Weg im Konto liegt: abgelehnt mit dem Hinweis, PixiNotes auf dem Gerät zu öffnen; liegt der Inhalt nur in der Karte, wird er bereitgelegt (Bytes gleich); ein Bild aus dem Netz wird nicht geholt – die Antwort nennt seine Adresse',
    gesetzt === 200 && rVerloren.fehler && /liegt in dieser Ablage nicht vor/.test(rVerloren.text) && /noch nicht hochgeladen/.test(rVerloren.text) && !rInKarte.fehler && gInKarte.bytes.equals(PDF) && pfadVon(adresseAus(rInKarte.text)).includes('/abruf-inkarte00001-')
    && !rNetz.fehler && rNetz.text.includes('https://bilder.pixinotes-pruefung.de/fotos/haus.png') && /liegt nicht in PixiNotes/.test(rNetz.text), [gesetzt, rVerloren.text, rInKarte.text.slice(0, 160), rNetz.text]);

  // ── Zwei Nutzer; die Adresse gilt für genau ein Objekt ──
  const ce = await klient(emilToken);
  const eBoard = kennung((await ruf(ce, 'pixinotes_board_anlegen', { name: 'Emils Board' })).text) ?? '';
  await ruf(ce, 'pixinotes_bearbeiten', { board: eBoard, ops: [{ op: 'note', title: 'Emil', text: 'privat' }] });
  const fremdBoard = await abrufen(ce, { board: bid, karte: pdfId });
  const fremdKarte = await abrufen(ce, { board: eBoard, karte: pdfId });
  const quer = await fetch(`${SB_URL}/storage/v1/object/sign/pixinotes/${dora.id}/datei-${pdfId}`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${emilToken}`, 'content-type': 'application/json', 'x-von': 'curl' }, body: JSON.stringify({ expiresIn: 900 }) });
  const vertauscht = new URL(aPdf); vertauscht.pathname = vertauscht.pathname.replace(`datei-${pdfId}`, `datei-${csvId}`);
  const gVertauscht = await holen(vertauscht.href);
  const ohneToken = new URL(aPdf); ohneToken.searchParams.delete('token');
  const gOhne = await holen(ohneToken.href);
  pruefe('D18 zwei Nutzer: Emil kommt nicht auf Doras Board und findet ihre Karte nicht auf seinem; mit seiner Anmeldung stellt ihm der Dateispeicher keine Adresse für ihre Datei aus; Doras Adresse öffnet keine andere Datei (auch keine eigene) und ohne ihr Token nichts',
    fremdBoard.fehler && !adresseAus(fremdBoard.text) && fremdKarte.fehler && /Keine Karte/.test(fremdKarte.text) && quer.status === 400 && gVertauscht.status === 400 && !gVertauscht.bytes.includes('Jänner') && gOhne.status === 400 && abrufPlaetze(emil.id).length === 0, [fremdBoard.text.slice(0, 100), fremdKarte.text, quer.status, gVertauscht.status, gOhne.status]);

  // ── Ablauf ──
  const rFrisch = await abrufen(c, { board: bid, karte: pdfId });
  const aFrisch = adresseAus(rFrisch.text); geheim.adressen.push(aFrisch);
  sb.uhr = 14 * 60 * 1000;
  const nach14 = await holen(aFrisch);
  sb.uhr = 15 * 60 * 1000 + 2000;
  const nach15 = await holen(aFrisch);
  const rNeu = await abrufen(c, { board: bid, karte: pdfId });
  const nachNeu = await holen(adresseAus(rNeu.text)); geheim.adressen.push(adresseAus(rNeu.text));
  sb.uhr = 0;
  pruefe('D19 die Adresse läuft ab: nach 14 Minuten lädt sie noch, nach 15 Minuten weist der Dateispeicher sie ab (kein Inhalt) – ein neuer Abruf gibt eine neue, gültige',
    nach14.status === 200 && nach14.bytes.equals(PDF) && nach15.status === 400 && !nach15.bytes.includes('%PDF') && /exp/.test(nach15.bytes.toString('utf8')) && nachNeu.status === 200 && nachNeu.bytes.equals(PDF), [nach14.status, nach15.status, nach15.bytes.toString('utf8').slice(0, 120), nachNeu.status]);

  // ── Aufräumen ──
  const alt = Date.now() - 2 * 3600_000;
  const altePlaetze = abrufPlaetze(dora.id);
  for (const k of altePlaetze) sb.objekte.get(k).am = alt;
  sb.objekte.set(`${dora.id}/abruf-jung-1`, { body: Buffer.from('jung'), mime: 'text/plain', am: Date.now() - 30 * 60_000 });      // Adresse eben erst abgelaufen
  sb.objekte.set(`${dora.id}/datei-altlast`, { body: Buffer.from('alt'), mime: 'text/plain', am: alt });                          // kein Abruf-Platz: nie anfassen
  sb.objekte.set(`${dora.id}/zustand-alt`, { body: Buffer.from('{}'), mime: 'application/json', am: alt });
  sb.objekte.set(`${emil.id}/abruf-fremd-1`, { body: Buffer.from('emil'), mime: 'text/plain', am: alt });
  const dateienVor = objekteVon(dora.id).filter((k) => k.includes('/datei-')).sort();
  const rAuf = await abrufen(c, { board: bid, karte: pngId });   // derselbe Stand wie in D10: derselbe Platz, eben neu geschrieben
  const uebrig = abrufPlaetze(dora.id).sort();
  pruefe(`D20 der Server räumt hinter sich auf: Beim nächsten Abruf fallen seine bereitgelegten Dateien weg, die älter als eine Stunde sind (hier ${altePlaetze.length - 1}) – nicht die eben bereitgelegte, nicht die jüngere, kein Anhang, kein Speicherstand, nichts im Ordner eines anderen`,
    !rAuf.fehler && altePlaetze.length >= 3 && gleich(uebrig, [`${dora.id}/abruf-jung-1`, platzPng[0]].sort()) && (await holen(adresseAus(rAuf.text))).bytes.equals(PNG_KLEIN) && gleich(objekteVon(dora.id).filter((k) => k.includes('/datei-')).sort(), dateienVor)
    && sb.objekte.has(`${dora.id}/zustand-alt`) && sb.objekte.has(`${emil.id}/abruf-fremd-1`), [altePlaetze, uebrig]);
  geheim.adressen.push(adresseAus(rAuf.text));

  // ── Das Board bleibt, wie es ist ──
  const um = serverUmgebung(dora.id);
  const schreibend = abrufSpur.filter(fasstBoardAn);
  pruefe(`D21 kein Abruf ändert ein Board oder die Umgebung: In ${abrufSpur.length} Anfragen des Servers während der Abrufe steht kein Schreiben an Board, Umgebung oder Anhang – geschrieben und gelöscht wird nur am Abruf-Platz; keine Zeile des Kontos bekam eine neue Version, die Umgebung nennt keinen Abruf-Platz (kein Gerät erfährt davon, kein Abgleich fasst ihn an)`,
    schreibend.length === 0 && abrufZeilen.n === 0 && abrufSpur.some((p) => p.m === 'POST' && /\/object\/pixinotes\/[^/]+\/abruf-/.test(p.pfad)) && abrufSpur.some((p) => p.m === 'DELETE' && p.pfad.includes('/abruf-')) && !JSON.stringify(um).includes('abruf') && !zeile(dora.id, `board-${bid}.json`).inhalt.includes('abruf-')
    && abrufSpur.filter((p) => p.pfad.startsWith('/storage/')).every((p) => p.pfad.includes(`/${dora.id}/`) || p.pfad.includes(`/${emil.id}/`) || p.pfad === '/storage/v1/object/list/pixinotes'), [schreibend.map((p) => `${p.m} ${p.pfad}`), abrufZeilen.n]);

  // ── Nichts Geheimes im Protokoll ──
  const zeilen = [...gemeldet, ...konsole].join('\n');
  pruefe(`D22 was der Server meldet und auf die Konsole schreibt (${gemeldet.length + konsole.length} Zeilen): kein Token, keine Download-Adresse und kein Teil davon, kein Dateiinhalt, kein Nutzer`,
    geheim.adressen.filter(Boolean).length >= 8 && !geheim.tokens.some((t) => zeilen.includes(t) || zeilen.includes(t.split('.')[1])) && !geheim.adressen.filter(Boolean).some((a) => zeilen.includes(a) || zeilen.includes(new URL(a).searchParams.get('token')))
    && !/token=|les-[0-9a-f]{8}/.test(zeilen) && !/object\/sign/.test(zeilen) && !zeilen.includes('Jänner') && !zeilen.includes(dora.id) && !/dora@|emil@/.test(zeilen) && !/Bearer/i.test(zeilen), zeilen.slice(0, 600));
  pruefe('D23 die Ablehnungen sind Antworten an das Modell, keine abgelehnten Anfragen: Im Protokoll der Laufzeit steht dazu nichts (dort nur die abgelehnten GET-Anfragen, mit denen der Client einen Strom versucht)', gemeldet.every((z) => /HTTP 405 \(GET\)/.test(z)), gemeldet);
  await c.close(); await ce.close();
}


// ══ Browser ════════════════════════════════════════════════════════════
const browser = ['B', 'W'].some(will) ? await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] }) : null;
const note = (id, text, x, y) => ({ id, type: 'note', width: 220, position: { x, y }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: text }] } });
const brett = (id, name, nodes) => ({ id, name, edges: [], drawings: [], comments: [], nodes });
const standMit = (boards) => ({ boards, spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: boards.map((b) => b.id) }] }], activeId: boards[0].id, view: 'board', fangLinien: false, gridSnap: false });
/** Ein Gerät; `bewegt`: ohne „Bewegung reduzieren“ — damit Pixi und die Hunde sich rühren */
async function geraet(stand, vorher = null, bewegt = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: bewegt ? 'no-preference' : 'reduce', locale: 'de-DE', acceptDownloads: true });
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
const boardVon = async (P, id) => { const s = await zustand(P); return s.boards.find((b) => b.id === (id ?? s.activeId)); };
const karteVon = async (P, kid, bid) => (await boardVon(P, bid))?.nodes.find((n) => n.id === kid);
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
  await P.waitForTimeout(800);
}
const knoten = (P, kid) => P.locator(`.react-flow__node[data-id="${kid}"]`);
/** Zeiger auf die Karte (dann blendet ihre Bedienung ein) — auf ihre Kopfzeile, nicht auf die Mitte (dort kann anderes liegen) */
const zeig = async (P, kid) => { await knoten(P, kid).locator('.file-kopf, [data-word-kopf]').first().hover(); await P.waitForTimeout(350); };
const laden = async (P, klick, ms = 15000) => {
  try { const [d] = await Promise.all([P.waitForEvent('download', { timeout: ms }), klick()]); return { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) }; }
  catch (e) { await P.screenshot({ path: path.join(BILDER || TMP, 'm573-kein-download.png') }).catch(() => {}); throw e; }
};
/** Die aktuelle Fassung über die Kopfzeile der Word-Notiz herunterladen */
const aktuelle = async (P, kid) => { await zeig(P, kid); return laden(P, () => knoten(P, kid).locator('[data-taste="word-herunterladen"]').click()); };
/** In einer Notiz ans Ende des Blocks mit diesem Text tippen */
async function tippen(P, kid, anker, text) {
  const ziel = knoten(P, kid).locator('.note-editor').getByText(anker, { exact: false }).first();
  await ziel.click();
  await P.waitForTimeout(500);
  // der erste Klick weckt den Editor (M338) — danach liegt der Cursor im Block; ans Zeilenende und schreiben
  await knoten(P, kid).locator('.note-editor [contenteditable="true"]').first().waitFor({ timeout: 8000 });
  await knoten(P, kid).locator('.note-editor').getByText(anker, { exact: false }).first().click();
  await P.keyboard.press('End');
  await P.keyboard.type(text, { delay: 8 });
  await P.waitForTimeout(900);
}
/** Auswahl aufheben: Klick auf eine freie Stelle der Leinwand */
const leerKlick = async (P) => {
  const p = await P.evaluate(() => { for (let y = 860; y >= 150; y -= 26) for (let x = 1400; x >= 360; x -= 26) { if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; } return null; });
  if (p) await P.mouse.click(p[0], p[1]);
  await warte(150);
};
const bild = async (P, name) => { if (BILDER) await P.screenshot({ path: path.join(BILDER, name) }); };
/** Pixi am Schirm: Größe, Farbe des Körpers, Name, wohin die Augen schauen (dx in Rasterpunkten; aus m501) */
const pixiLage = (P, id) => P.evaluate((id) => {
  const p = document.querySelector(`.react-flow__node[data-id="${id}"] .pixi`);
  if (!p) return null;
  const svg = p.querySelector('svg'); const s = svg.getBoundingClientRect(); const e = s.width / 48;
  const f = p.querySelector('.pixi-fill'); const fr = f.getBoundingClientRect(); const a = p.querySelector('.pixi-anker').getBoundingClientRect();
  const t = p.closest('.react-flow__node').querySelector('.pixi-titel');
  return { breite: s.width, augeX: s.left + 24 * e, augeY: s.top + 28 * e, dx: Math.round((a.left + a.width / 2 - (fr.left + fr.width / 2)) / e), farbe: getComputedStyle(f).fill, label: svg.getAttribute('aria-label'), name: t ? (t.value ?? t.textContent ?? '').trim() : '' };
}, id);
/** Ein Hund am Schirm: Zeichenfläche, bemalte Pixel, Prüfsumme des Bildes, Aktion, Sprechblase (aus m570) */
const hundLage = (P, id) => P.evaluate((id) => {
  const h = document.querySelector(`.react-flow__node[data-id="${id}"] .hund`);
  const c = h?.querySelector('canvas');
  if (!c || !c.width) return null;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let summe = 0; let gemalt = 0;
  for (let i = 0; i < d.length; i += 4) { summe = (summe * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) >>> 0; if (d[i + 3]) gemalt += 1; }
  const b = h.querySelector('.hund-blase');
  return { rasse: h.dataset.rasse, aktion: h.dataset.aktion, summe, gemalt, w: c.width, h: c.height, breite: c.getBoundingClientRect().width, label: c.getAttribute('aria-label'), blase: b?.hasAttribute('data-an') ? b.textContent : '' };
}, id);
const ausloesen = (P, name, id) => P.evaluate(([name, id]) => window.dispatchEvent(new CustomEvent('pixinotes:hund', { detail: { name, id } })), [name, id]);
/** Die Flüssige Schrift am Schirm: läuft die Flüssigkeit (oder zeigt die Karte ohne WebGL2 den Text), wie viel Tinte steht da */
const flLage = (P, id) => P.evaluate((id) => {
  const k = document.querySelector(`.react-flow__node[data-id="${id}"]`); const b = k?.querySelector('.fl-buehne');
  if (!b) return null;
  const c = b.querySelector('canvas.fl-flaeche'); let tinte = 0;
  if (c && c.width && !c.hidden) { try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n += 1; tinte = n / (c.width * c.height); } catch { tinte = -1; } }
  return { stand: b.dataset.stand, label: c?.getAttribute('aria-label') ?? '', tinte, ersatz: b.querySelector('.fl-ersatz-text')?.textContent ?? '', akzent: !!k.querySelector('.fl-farbe-akzent'), takte: window.pixinotesFluessig?.takte ?? 0 };
}, id);
/** Ein Modul über das ＋-Menü anlegen, wie es ein Mensch tut */
async function ausMenue(P, modul, wort) {
  if (!(await P.locator('.modul-suche input').count())) { await P.locator('.dock .dock-add-wrap').nth(0).locator('button').first().click(); await P.waitForSelector('.modul-suche input'); }
  await P.fill('.modul-suche input', wort); await P.waitForTimeout(250);
  await P.locator(`.modul-kachel[data-modul="${modul}"]`).click();
  await P.waitForTimeout(700);
}

// ══ B: Schmuck-Karten mit der offenen App ══════════════════════════════
if (will('B')) {
  console.log('\n════ B: Die App ist offen – Pixi, Mops, Boxer und Flüssige Schrift der KI erscheinen, sind zu sehen und lebendig ════');
  const carla = nutzerAnlegen('carla@example.test', 'carla-passwort-1');
  const g = await geraet(standMit([brett('plan', 'Planung', [note('k1', 'Karte eins', 0, 0)])]), null, true);
  const { P } = g;
  await P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node');
  await anmelden(P, carla.email, carla.passwort);
  const oben = await warteBis(() => serverBoards(carla.id).length === 1 && !!serverUmgebung(carla.id));
  pruefe('B1 die App legt ihren Stand im Konto ab', oben, zeilenVon(carla.id).map((z) => z.name));
  const token = sitzungFuer(carla).access_token; geheim.tokens.push(token);
  const c = await klient(token);

  const r = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'pixi', name: 'Pia', farbe: 'blau', schlafen: false }, { op: 'hund', rasse: 'mops', name: 'Mopsi', schlafen: false }, { op: 'hund', rasse: 'boxer', schlafen: false }, { op: 'fluessig', text: 'Hallo', lebendig: true }] });
  const [pia, mops, boxer, fl] = neueKarten(r.text).map((k) => k.id);
  // dicht nebeneinander legen — so sind alle in normaler Zoomstufe im Bild
  const mv = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'move', id: pia, x: 300, y: 0 }, { op: 'move', id: mops, x: 540, y: 0 }, { op: 'move', id: boxer, x: 760, y: 0 }, { op: 'move', id: fl, x: 0, y: 340 }] });
  const imStand = await warteBis(async () => { const b = await boardVon(P, 'plan'); return [pia, mops, boxer, fl].every((k) => b.nodes.some((n) => n.id === k && (k !== fl || n.position.y === 340))); }, 30000, 250);
  await allesZeigen(P);
  const amSchirm = await warteBis(() => P.evaluate((ids) => ids.every((k) => !!document.querySelector(`.react-flow__node[data-id="${k}"]`)), [pia, mops, boxer, fl]), 20000);
  pruefe('B2 „stell Pixi, einen Mops, einen Boxer und eine flüssige Überschrift aufs Board": Die vier Karten erscheinen in der offenen App ohne Klick – auf dem Board, das dort gerade offen ist',
    !r.fehler && /4 von 4/.test(r.text) && /Planung/.test(r.text) && /4 von 4/.test(mv.text) && imStand && amSchirm, [r.text, mv.text, imStand, amSchirm]);

  // ── Pixi ──
  await warteBis(async () => ((await pixiLage(P, pia))?.breite ?? 0) > 20, 15000);
  const p0 = await pixiLage(P, pia);
  pruefe('B3 Pixi ist zu sehen: gezeichnet, im gewählten Himmelblau, mit dem Namen „Pia" unter der Figur (auch für Vorleseprogramme)',
    p0?.breite > 30 && p0.farbe === rgb(BLAU) && p0.label === 'Pixi „Pia“, das Maskottchen' && p0.name === 'Pia', p0);
  const blick = async (x, y, passt) => { await P.mouse.move(x, y, { steps: 6 }); let k = 0; return warteBis(async () => { k += 1; await P.mouse.move(x + (k % 2), y); return passt(await pixiLage(P, pia)); }, 9000, 150); };
  const links = await blick(Math.max(6, p0.augeX - 420), p0.augeY, (v) => v.dx < 0);
  const rechts = await blick(Math.min(1434, p0.augeX + 420), p0.augeY, (v) => v.dx > 0);
  pruefe('B4 … und lebendig: Die Augen folgen dem Zeiger nach links und nach rechts', links && rechts, [links, rechts, await pixiLage(P, pia)]);

  // ── Mops und Boxer ──
  await warteBis(async () => ((await hundLage(P, mops))?.gemalt ?? 0) > 0 && ((await hundLage(P, boxer))?.gemalt ?? 0) > 0, 15000);
  const hm = await hundLage(P, mops); const hb = await hundLage(P, boxer);
  pruefe('B5 Mops und Boxer sind zu sehen: jeder auf seiner Zeichenfläche (56×74 und 72×106) mit vielen bemalten Pixeln; der Mops heißt „Mopsi"',
    hm?.gemalt > 1000 && hb?.gemalt > 1800 && hm.w === 56 && hm.h === 74 && hb.w === 72 && hb.h === 106 && hm.rasse === 'mops' && hb.rasse === 'boxer' && hm.label === 'Mops „Mopsi“' && hb.label === 'Boxer' && hm.breite > 20, [hm, hb]);
  await P.mouse.move(1380, 860);
  await ausloesen(P, 'wuff', mops);
  const bilder = new Set(); const aktionen = new Set(); const blasen = new Set();   // M612: auch die Sprechblase – fing er etwas Neues an („Pup!"), stand am Ende dessen Wort da
  for (let i = 0; i < 45; i += 1) { const z = await hundLage(P, mops); bilder.add(z.summe); if (z.aktion) aktionen.add(z.aktion); if (z.blase) blasen.add(z.blase); await warte(100); }
  pruefe(`B6 … und lebendig: Der Mops bellt auf Zuruf – die Aktion läuft, das Bild bewegt sich (${bilder.size} verschiedene Bilder in 4,5 s), die Sprechblase sagt „Wuff!"`, // die Aktion kann in 4,5 s schon vorbei sein und der Mops etwas Neues anfangen – gezählt wird, ob „wuff" lief
    aktionen.has('wuff') && bilder.size >= 2 && blasen.has('Wuff!'), [[...aktionen], bilder.size, [...blasen]]);

  // ── Flüssige Schrift ──
  await warteBis(async () => ['laeuft', 'ersatz'].includes((await flLage(P, fl))?.stand), 40000, 250);
  await warteBis(async () => { const z = await flLage(P, fl); return z?.stand === 'ersatz' || z?.tinte > 0.003; }, 40000, 300);
  const f0 = await flLage(P, fl); await warte(1500); const f1 = await flLage(P, fl);
  console.log(`    (Flüssige Schrift: ${f0?.stand === 'laeuft' ? `die Flüssigkeit läuft, ${(f0.tinte * 100).toFixed(1)} % der Fläche tragen Tinte, ${f1.takte - f0.takte} Rechentakte in 1,5 s` : 'ohne WebGL2 zeigt die Karte den Text als Schrift'})`);
  pruefe('B7 die Flüssige Schrift ist zu sehen: Die Fläche trägt den Text „Hallo" als Tinte, und mit „lebendig" rechnet die Flüssigkeit weiter (ohne WebGL2 stünde der Text als Schrift da)',
    f0?.label === 'Flüssige Schrift: Hallo' && (f0.stand === 'laeuft' ? f0.tinte > 0.003 && f1.takte > f0.takte : f0.stand === 'ersatz' && f0.ersatz === 'Hallo'), [f0, f1]);
  await bild(P, 'm573-schmuck.png');

  // ── Dieselben Karten aus dem ＋-Menü der App ──
  const vorApp = new Set((await boardVon(P, 'plan')).nodes.map((n) => n.id));
  for (const [modul, wort] of [['pixi', 'maskottchen'], ['mops', 'mops'], ['boxer', 'boxer'], ['fluessig', 'liquid']]) await ausMenue(P, modul, wort);
  await P.keyboard.press('Escape'); await leerKlick(P);
  const appDa = await warteBis(async () => (await boardVon(P, 'plan')).nodes.filter((n) => !vorApp.has(n.id)).length === 4, 15000);
  const obenApp = await warteBis(() => { const ids = serverBoard(carla.id, 'plan')?.nodes.map((n) => n.id) ?? []; return ids.length === 9; }, 30000, 300);
  const sv = serverBoard(carla.id, 'plan').nodes;
  const ausApp = sv.filter((n) => !vorApp.has(n.id));
  const gestalt = (n) => n && [n.type, n.width, n.height, n.autoFit, n.data.rasse ?? '-'].join(' ');
  const felder = (n) => n && Object.keys(n).filter((k) => !['selected', 'measured', 'dragging', 'zIndex'].includes(k)).sort().join(',');
  const paar = (art, rasse, id) => [ausApp.find((n) => n.type === art && (n.data.rasse ?? '') === rasse), sv.find((n) => n.id === id)];
  const paare = [paar('pixi', '', pia), paar('hund', 'mops', mops), paar('hund', 'boxer', boxer), paar('fluessig', '', fl)];
  pruefe('B8 gegen die Karten aus dem ＋-Menü der App gehalten: gleiche Art, gleiche Größe, feste Größe, gleiche Felder der Karte – die KI legt genau die Karte an, die die App selbst anlegt',
    appDa && obenApp && paare.every(([a, m]) => !!a && !!m && gestalt(a) === gestalt(m) && felder(a) === felder(m)) && gleich(Object.keys(paare[0][0].data), []) && gleich(Object.keys(paare[1][0].data), ['rasse']) && Object.keys(paare[3][0].data).includes('text'),
    paare.map(([a, m]) => [gestalt(a), gestalt(m), felder(a), felder(m), a && Object.keys(a.data)]));

  // ── Einstellen von außen, bei offener App ──
  const e = await ruf(c, 'pixinotes_bearbeiten', { board: 'aktuell', ops: [{ op: 'edit_schmuck', id: pia, name: 'Pixel', farbe: 'rosa' }, { op: 'edit_title', id: mops, title: 'Knut' }, { op: 'edit_schmuck', id: fl, text: 'Moin', farbe: 'akzent' }] });
  await allesZeigen(P);
  const neuDa = await warteBis(async () => { const p = await pixiLage(P, pia); const h = await hundLage(P, mops); const f = await flLage(P, fl); return p?.name === 'Pixel' && p.farbe === rgb(ROSA) && h?.label === 'Mops „Knut“' && f?.label === 'Flüssige Schrift: Moin' && f.akzent; }, 30000, 300);
  pruefe('B9 „nenn ihn Pixel und mach ihn rosa, der Mops heißt Knut, die Überschrift sagt Moin in der Akzentfarbe": In der offenen App ändern sich Name, Farbe und Text ohne Klick',
    /3 von 3/.test(e.text) && neuDa, [e.text, await pixiLage(P, pia), (await hundLage(P, mops))?.label, await flLage(P, fl)]);
  const lesen = (await ruf(c, 'pixinotes_board_lesen', { board: 'aktuell' })).text;
  pruefe('B10 Lesen zeigt alle acht Schmuck-Karten – die der KI mit ihren neuen Namen, die aus dem ＋-Menü der App ebenso', lesen.includes('Maskottchen Pixi „Pixel" · Farbe Rosa · bleibt immer wach') && lesen.includes('Hund (Mops) „Knut"') && lesen.includes('Flüssige Schrift (Schmuck-Überschrift): „Moin"')
    && (lesen.match(/Maskottchen Pixi/g) ?? []).length === 2 && (lesen.match(/Hund \((Mops|Boxer)\)/g) ?? []).length === 4 && (lesen.match(/Flüssige Schrift \(Schmuck-Überschrift\)/g) ?? []).length === 2, lesen);

  // ── In Ruhe schreibt niemand: lebendig sein ist Anzeige, kein Inhalt ──
  await serverRuhig(3500);
  const marke = protokoll.length;
  for (let i = 0; i < 10; i += 1) { await P.mouse.move(420 + i * 70, 260 + (i % 2) * 260, { steps: 4 }); await warte(120); }
  await ausloesen(P, 'wuff', boxer);
  await warte(7000);
  const geschrieben = protokoll.slice(marke).filter(appSchreibt);
  pruefe('B11 der Zeiger wandert, Pixi schaut hinterher, der Boxer bellt – in 8 s schreibt die App nichts ins Konto (Blick, Aktion und Flüssigkeit sind Anzeige, kein Stand)', geschrieben.length === 0, geschrieben.map((p) => `${p.m} ${p.pfad}`));

  // ── Ein zweites Gerät ──
  const g2 = await geraet(standMit([brett('leer', 'Leer', [])]), null, true);
  const P2 = g2.P;
  await P2.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await anmelden(P2, carla.email, carla.passwort);
  const dort = await warteBis(async () => (await zustand(P2)).boards.some((b) => b.id === 'plan' && [pia, mops, boxer, fl].every((k) => b.nodes.some((n) => n.id === k))), 30000);
  await P2.locator('.tabs.spalte .side-board', { hasText: 'Planung' }).first().click();
  await P2.waitForSelector('.react-flow__node', { timeout: 20000 });
  await allesZeigen(P2);
  await warteBis(async () => ((await pixiLage(P2, pia))?.breite ?? 0) > 10 && ((await hundLage(P2, mops))?.gemalt ?? 0) > 0, 20000);
  const p2 = await pixiLage(P2, pia); const h2 = await hundLage(P2, mops); const f2 = await flLage(P2, fl);
  const arten2 = (await boardVon(P2, 'plan')).nodes.map((n) => n.type).sort().join(' ');
  await bild(P2, 'm573-zweites-geraet.png');
  pruefe('B12 ein zweites Gerät meldet sich an: Alle Schmuck-Karten kommen mit – Pixi rosa mit Namen „Pixel", der Mops „Knut" gezeichnet, die Überschrift „Moin"',
    dort && p2?.name === 'Pixel' && p2.farbe === rgb(ROSA) && h2?.gemalt > 1000 && h2.label === 'Mops „Knut“' && f2?.label === 'Flüssige Schrift: Moin' && arten2 === 'fluessig fluessig hund hund hund hund note pixi pixi', [dort, p2, h2, f2, arten2]);
  pruefe('B13 keine Seitenfehler auf beiden Geräten', g.fehler.length === 0 && g2.fehler.length === 0, [...g.fehler, ...g2.fehler].slice(0, 3));
  await c.close(); await g.ctx.close(); await g2.ctx.close();
}

// ══ W: Word mit der offenen App, zwei Geräte ═══════════════════════════
if (will('W')) {
  console.log('\n════ W: Word-Notiz bearbeiten und die aktuelle .docx abholen – zwei Geräte, kein Kreisel ════');
  const wanda = nutzerAnlegen('wanda@example.test', 'wanda-passwort-1');
  const A = await geraet(standMit([brett('bw', 'Angebote', [note('k0', 'Daneben', 60, 60)])]));
  await A.P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await A.P.waitForSelector('.react-flow__node');
  await anmelden(A.P, wanda.email, wanda.passwort);
  await warteBis(() => !!serverBoard(wanda.id, 'bw') && !!serverUmgebung(wanda.id));
  const B = await geraet(standMit([brett('leer', 'Leer', [])]));
  await B.P.goto(`${APP}/`, { waitUntil: 'networkidle' });
  await anmelden(B.P, wanda.email, wanda.passwort);
  await warteBis(async () => !!(await boardVon(B.P, 'bw')), 30000);
  await B.P.locator('.tabs.spalte .side-board', { hasText: 'Angebote' }).first().click();
  await B.P.waitForSelector('.react-flow__node[data-id="k0"]', { timeout: 20000 });
  await serverRuhig(2500);

  // Gerät A legt die Word-Datei ab und macht sie zur Notiz
  const kid = await ablegen(A.P, einfachPfad);
  await zeig(A.P, kid);
  await knoten(A.P, kid).locator('[data-taste="word-bearbeiten"]').click();
  await warteBis(async () => (await karteVon(A.P, kid, 'bw'))?.type === 'note', 15000);
  await tippen(A.P, kid, 'Angebot Nordhafen', ' ABRUF-EINS');
  await leerKlick(A.P);
  const oben = await warteBis(() => { const n = serverKarte(wanda.id, kid); return n?.type === 'note' && JSON.stringify(n.data.blocks).includes('ABRUF-EINS') && !!objekt(wanda.id, kid); }, 40000, 300);
  const drueben = await warteBis(async () => { const n = await karteVon(B.P, kid, 'bw'); return n?.type === 'note' && blockText(n.data.blocks).includes('ABRUF-EINS'); }, 40000, 300);
  await serverRuhig(3500);
  await allesZeigen(A.P); await allesZeigen(B.P);
  pruefe('W1 vorbereitet wie im Alltag: Eine Word-Datei liegt auf dem Board, „Bearbeiten" macht sie zur Notiz, ein Mensch schreibt weiter – im Konto steht die Notiz mit Word-Bezug, das Original liegt unverändert im Dateispeicher, das zweite Gerät hat beides',
    oben && drueben && objekt(wanda.id, kid)?.body.equals(EINFACH) && serverKarte(wanda.id, kid)?.data.word?.name === 'm573-angebot.docx', [oben, drueben, serverKarte(wanda.id, kid)?.data?.word]);

  const token = sitzungFuer(wanda).access_token; geheim.tokens.push(token);
  const c = await klient(token);
  const pfadVon = (adresse) => decodeURIComponent(new URL(adresse || 'http://x/').pathname);
  const gelesen = (await ruf(c, 'pixinotes_board_lesen', { board: 'bw' })).text;
  pruefe('W2 Lesen sagt, was die Karte ist: eine Word-Notiz, entstanden aus „m573-angebot.docx" – mit ihrem aktuellen Text und dem Verweis, wo es die Datei gibt; ohne Dateiinhalt',
    gelesen.includes('Word-Notiz – entstand aus der Datei „m573-angebot.docx"') && gelesen.includes('pixinotes_datei_abrufen') && gelesen.includes('ABRUF-EINS') && gelesen.includes('Beton & Stahl') && !gelesen.includes(EINFACH.toString('base64').slice(0, 80)), gelesen.slice(0, 500));

  // ── die aktuelle Fassung ──
  const r1 = await abrufen(c, { board: 'bw', karte: kid });
  const a1 = adresseAus(r1.text); geheim.adressen.push(a1);
  const g1 = await holen(a1);
  const w1 = g1.status === 200 ? wordPruefen(g1.bytes, 'aktuell.docx') : null;
  pruefe('W3 „gib mir die aktuelle Word-Datei": eine Download-Adresse auf den Abruf-Platz der Karte, unter dem Namen der Datei; die Antwort sagt, dass die Fassung aus der Notiz errechnet ist',
    !r1.fehler && /die aktuelle Fassung als Word-Datei, errechnet aus der Notiz/.test(r1.text) && new URL(a1 || 'http://x/').searchParams.get('download') === 'm573-angebot.docx' && pfadVon(a1).startsWith(`/storage/v1/object/sign/pixinotes/${wanda.id}/abruf-${kid}-`) && g1.status === 200 && /wordprocessingml/.test(g1.typ), [r1.text.slice(0, 300), g1.status, g1.typ]);
  pruefe('W4 … die abgerufene Datei enthält die Änderung: gültiges Word-Paket, die Überschrift heißt „Angebot Nordhafen ABRUF-EINS", Tabelle und Bild sind dabei',
    !!w1 && w1.regeln && w1.eigen.absaetze[0].text === 'Angebot Nordhafen ABRUF-EINS' && w1.eigen.klartext.includes('WORTMARKER-ALPHA') && w1.eigen.klartext.includes('Beton & Stahl') && w1.eigen.tabellen === 1 && w1.eigen.bilder === 1, w1 && [w1.eigen.regeln, w1.eigen.klartext.slice(0, 200), w1.eigen.tabellen, w1.eigen.bilder]);
  pruefe(`W5 … ${PY ? `python-docx ${PY} öffnet sie: derselbe Text, eine Tabelle, ein Bild` : 'python-docx ist hier nicht installiert (übersprungen)'}`, !!w1 && pyOk(w1, (py, text) => text.includes('Angebot Nordhafen ABRUF-EINS') && py.tabellen.length === 1 && py.bilder === 1 && py.tabellen[0][2][0] === 'Beton & Stahl'), w1?.pyFehler || w1?.pyText?.slice(0, 200));
  const dA = await aktuelle(A.P, kid); const dB = await aktuelle(B.P, kid);
  pruefe('W6 … und sie ist Byte für Byte die Datei, die „Herunterladen" in der App liefert – auf beiden Geräten (ein Schreiber für App und Server)', g1.bytes.equals(dA.bytes) && dA.bytes.equals(dB.bytes) && dA.name === 'm573-angebot.docx', [g1.bytes.length, dA.bytes.length, dB.bytes.length, dA.name]);

  // ── das Original ──
  const objVor = objekteVon(wanda.id).length;
  const r2 = await abrufen(c, { board: 'bw', karte: kid, fassung: 'original' });
  const a2 = adresseAus(r2.text); geheim.adressen.push(a2);
  const g2 = await holen(a2);
  pruefe('W7 „fassung": „original" liefert die Datei von damals: die Adresse zeigt direkt auf den Anhang der Karte (nichts wird kopiert), der Download heißt „… (Original).docx" und ist Byte für Byte die Ausgangsdatei',
    !r2.fehler && /das unveränderte Original der Word-Datei/.test(r2.text) && pfadVon(a2) === `/storage/v1/object/sign/pixinotes/${wanda.id}/datei-${kid}` && new URL(a2 || 'http://x/').searchParams.get('download') === 'm573-angebot (Original).docx' && g2.bytes.equals(EINFACH) && objekteVon(wanda.id).length === objVor, [r2.text.slice(0, 260), pfadVon(a2), g2.bytes.length]);

  // ── das zweite Gerät schreibt weiter ──
  await tippen(B.P, kid, 'WORTMARKER-ALPHA', ' ABRUF-ZWEI');
  await leerKlick(B.P);
  const zurueck = await warteBis(async () => blockText((await karteVon(A.P, kid, 'bw')).data.blocks).includes('ABRUF-ZWEI') && JSON.stringify(serverKarte(wanda.id, kid).data.blocks).includes('ABRUF-ZWEI'), 40000, 300);
  await serverRuhig(3500);
  const r3 = await abrufen(c, { board: 'bw', karte: kid });
  const a3 = adresseAus(r3.text); geheim.adressen.push(a3);
  const g3 = await holen(a3);
  const eA = await aktuelle(A.P, kid);
  pruefe('W8 das zweite Gerät schreibt weiter → der nächste Abruf trägt beide Änderungen, liegt an einem neuen Platz und gleicht wieder Byte für Byte dem Download der App; die frühere Adresse liefert weiter die frühere Fassung',
    zurueck && g3.status === 200 && /ABRUF-EINS[\s\S]*ABRUF-ZWEI/.test(docxLesen(g3.bytes).klartext) && pfadVon(a3) !== pfadVon(a1) && g3.bytes.equals(eA.bytes) && (await holen(a1)).bytes.equals(g1.bytes), [zurueck, g3.status, pfadVon(a3) !== pfadVon(a1), g3.bytes.length, eA.bytes.length]);

  // ── Kein Kreisel ──
  await serverRuhig(4000);
  const marke = protokoll.length;
  const umV = zeile(wanda.id, 'umgebung.json').version; const bV = zeile(wanda.id, 'board-bw.json').version;
  const textA = blockText((await karteVon(A.P, kid, 'bw')).data.blocks);
  for (let i = 0; i < 3; i += 1) {
    const x = await abrufen(c, { board: 'bw', karte: kid }); geheim.adressen.push(adresseAus(x.text)); await holen(adresseAus(x.text));
    const y = await abrufen(c, { board: 'bw', karte: kid, fassung: 'original' }); geheim.adressen.push(adresseAus(y.text)); await holen(adresseAus(y.text));
  }
  await warte(9000);
  const seit = protokoll.slice(marke);
  const appSchrieb = seit.filter(appSchreibt);
  const appAmAbruf = protokoll.filter((p) => p.von === 'app' && p.pfad.includes('abruf-'));
  const hochgeladen = protokoll.filter((p) => p.von === 'app' && (p.m === 'POST' || p.m === 'PUT') && p.pfad.endsWith(`/datei-${kid}`));
  pruefe('W9 kein Kreisel: sechs Abrufe samt Download, dann 9 s Ruhe – keines der beiden Geräte schreibt etwas ins Konto, Board und Umgebung behalten ihre Version, der Text der Notiz steht auf beiden unverändert',
    appSchrieb.length === 0 && zeile(wanda.id, 'umgebung.json').version === umV && zeile(wanda.id, 'board-bw.json').version === bV && blockText((await karteVon(A.P, kid, 'bw')).data.blocks) === textA && blockText((await karteVon(B.P, kid, 'bw')).data.blocks) === textA,
    [appSchrieb.map((p) => `${p.m} ${p.pfad}`), [umV, zeile(wanda.id, 'umgebung.json').version], [bV, zeile(wanda.id, 'board-bw.json').version]]);
  pruefe(`W10 … die App hat den Abruf-Platz nie angefasst (keine Anfrage an abruf-…), der Server während der Abrufe nichts außer ihm (${abrufPlaetze(wanda.id).length} Plätze); das Original reiste genau EINMAL ins Konto und liegt dort unverändert`,
    appAmAbruf.length === 0 && seit.filter((p) => p.von === 'mcp').filter(fasstBoardAn).length === 0 && hochgeladen.length === 1 && objekt(wanda.id, kid).body.equals(EINFACH) && abrufPlaetze(wanda.id).length === 2 && !JSON.stringify(serverUmgebung(wanda.id)).includes('abruf'),
    [appAmAbruf.map((p) => `${p.m} ${p.pfad}`), hochgeladen.length, abrufPlaetze(wanda.id)]);

  // ── Eine Word-Datei, von der die Notiz nicht alles trägt ──
  const kid2 = await ablegen(A.P, reichPfad);
  // die neue Karte landet in der Bildmitte, also auf der großen Notiz: von außen daneben legen (auch das kommt ohne Klick an)
  await warteBis(() => !!serverKarte(wanda.id, kid2), 30000, 300);
  const erste = serverKarte(wanda.id, kid);
  const daneben = { x: Math.round(erste.position.x + (erste.width ?? 300) + 120), y: Math.round(erste.position.y) };
  await ruf(c, 'pixinotes_bearbeiten', { board: 'bw', ops: [{ op: 'move', id: kid2, x: daneben.x, y: daneben.y }] });
  await warteBis(async () => (await karteVon(A.P, kid2, 'bw'))?.position.x === daneben.x, 30000, 300);
  await allesZeigen(A.P);
  await zeig(A.P, kid2);
  await knoten(A.P, kid2).locator('[data-taste="word-bearbeiten"]').click();
  const frage = knoten(A.P, kid2).locator('[data-word-frage]');
  await warteBis(async () => (await frage.count()) === 1, 15000);
  await frage.locator('[data-taste="word-trotzdem"]').click();
  await warteBis(async () => (await karteVon(A.P, kid2, 'bw'))?.type === 'note', 15000);
  await leerKlick(A.P);
  const oben2 = await warteBis(() => serverKarte(wanda.id, kid2)?.type === 'note' && !!objekt(wanda.id, kid2), 40000, 300);
  await serverRuhig(3000);
  const r4 = await abrufen(c, { board: 'bw', karte: kid2 });
  geheim.adressen.push(adresseAus(r4.text));
  const g4 = await holen(adresseAus(r4.text));
  const r4o = await abrufen(c, { board: 'bw', karte: kid2, fassung: 'original' });
  geheim.adressen.push(adresseAus(r4o.text));
  const g4o = await holen(adresseAus(r4o.text));
  pruefe('W11 eine Word-Datei mit Kopfzeile, Fußnote und Kommentar: Die Antwort sagt in Alltagssprache, was die aktuelle Fassung nicht trägt, und nennt den Weg zum Original – das Original kommt vollständig (Byte für Byte)',
    oben2 && !r4.fehler && /Die Notiz trägt nicht alles, was im Original stand: Kopf- und Fußzeilen; Fußnoten \(1\); Kommentare am Rand \(1\)\./.test(r4.text) && /„fassung": „original"/.test(r4.text) && docxLesen(g4.bytes).klartext.includes('WORTMARKER-BETA') && !/vertraulich|VOB\/B/.test(docxLesen(g4.bytes).klartext) && g4o.bytes.equals(REICH), [r4.text, g4.status, g4o.bytes.length]);

  // ── Die KI ändert die Notiz und holt die Datei ──
  const ed = await ruf(c, 'pixinotes_bearbeiten', { board: 'bw', ops: [{ op: 'edit_note', id: kid, text: '## Angebot Nordhafen\n\nNEU-VON-AUSSEN: Der Festpreis gilt bis Jahresende.\n\n- Punkt A\n- Punkt B' }] });
  const beiA = await warteBis(async () => blockText((await karteVon(A.P, kid, 'bw')).data.blocks).includes('NEU-VON-AUSSEN'), 40000, 300);
  await serverRuhig(3500);
  const r5 = await abrufen(c, { board: 'bw', karte: kid });
  geheim.adressen.push(adresseAus(r5.text));
  const g5 = await holen(adresseAus(r5.text));
  await allesZeigen(A.P);
  const eA2 = await aktuelle(A.P, kid);
  const t5 = g5.status === 200 ? docxLesen(g5.bytes).klartext : '';
  pruefe('W12 der ganze Weg von außen: Die KI schreibt die Word-Notiz neu (edit_note) und holt die Datei – sie trägt den neuen Text, nicht mehr den alten, heißt weiter „m573-angebot.docx" und gleicht dem Download der App; das Original bleibt abrufbar',
    /1 von 1/.test(ed.text) && beiA && t5.includes('NEU-VON-AUSSEN: Der Festpreis gilt bis Jahresende.') && t5.includes('Punkt B') && !t5.includes('ABRUF-EINS') && g5.bytes.equals(eA2.bytes) && serverKarte(wanda.id, kid).data.word?.name === 'm573-angebot.docx' && objekt(wanda.id, kid).body.equals(EINFACH), [ed.text, beiA, t5.slice(0, 200), g5.bytes.length, eA2.bytes.length]);

  // ── „Speicher aufräumen" in der App kennt den Abruf-Platz ──
  const plaetze = abrufPlaetze(wanda.id).sort();
  sb.objekte.get(plaetze[0]).am = Date.now() - 2 * 24 * 3600_000;   // einer liegt seit vorgestern
  await A.P.locator('[data-taste="einstellungen"]').first().click();
  await syncWeg(A.P, 'Konto');
  await A.P.waitForSelector('[data-taste="konto-aufraeumen"]', { timeout: 15000 });
  await A.P.locator('[data-taste="konto-aufraeumen"] summary').click();
  await A.P.locator('[data-taste="konto-aufraeumen-pruefen"]').click();
  await warteBis(async () => (await A.P.locator('[data-taste="konto-aufraeumen-stand"]').count()) > 0, 15000);
  const stand = await A.P.locator('[data-taste="konto-aufraeumen-stand"]').innerText();
  const vorLoeschen = sb.objekte.has(plaetze[0]);
  await A.P.locator('[data-taste="konto-aufraeumen-loeschen"]').click();
  const weg = await warteBis(() => !sb.objekte.has(plaetze[0]), 10000);
  await warte(600);
  await bild(A.P, 'm573-speicher-aufraeumen.png');
  pruefe(`W13 „Speicher aufräumen" in der App: Der Abruf-Platz von vorgestern zählt als Datei ohne Verweis (obwohl es seine Karte noch gibt), die ${plaetze.length - 1} jüngeren bleiben; nach der Bestätigung ist genau er gelöscht – die Originale beider Word-Notizen bleiben`,
    plaetze.length >= 3 && /1 Datei ohne Verweis/.test(stand) && /jüngere Datei/.test(stand) && vorLoeschen && weg && gleich(abrufPlaetze(wanda.id).sort(), plaetze.slice(1)) && objekt(wanda.id, kid)?.body.equals(EINFACH) && objekt(wanda.id, kid2)?.body.equals(REICH), [stand, plaetze, abrufPlaetze(wanda.id)]);
  await A.P.keyboard.press('Escape'); await warte(300);
  const zeilen = [...gemeldet, ...konsole].join('\n');
  pruefe('W14 nichts davon steht im Protokoll des Servers: keine Adresse, kein Token, kein Text der Notiz', !geheim.adressen.filter(Boolean).some((a) => zeilen.includes(new URL(a).searchParams.get('token'))) && !/token=|object\/sign/.test(zeilen) && !zeilen.includes('ABRUF-EINS') && !zeilen.includes(wanda.id), zeilen.slice(0, 400));
  pruefe('W15 keine Seitenfehler auf beiden Geräten', A.fehler.length === 0 && B.fehler.length === 0, [...A.fehler, ...B.fehler].slice(0, 3));
  await c.close(); await A.ctx.close(); await B.ctx.close();
}
await browser?.close();

// ══ C: Lokaler Server (stdio) ══════════════════════════════════════════
if (will('C')) {
  console.log('\n════ C: Der lokale Server (stdio) – abgerufene Dateien nur in den Ordner aus --dateien-nach ════');
  const ordner = path.join(TMP, 'Nextcloud', 'PixiNotes'); const ziel = path.join(TMP, 'Abgeholt'); const privat = path.join(TMP, 'Privat');
  for (const o of [ordner, ziel, privat]) mkdirSync(o, { recursive: true });
  writeFileSync(path.join(privat, 'geheim.txt'), 'streng geheim');
  const datei = path.join(ordner, 'pixinotes-daten.json');
  const lokal = async (...mehr) => { const c = new Client({ name: 'pruefung', version: '1' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [LOKAL, '--ordner', ordner, ...mehr], stderr: 'ignore' })); return c; };
  const lokalAbrufen = (c, args) => ruf(c, 'pixinotes_datei_abrufen', args);

  // Inhalt anlegen (über den Server selbst), dann Karten dazu, wie ein Gerät sie in die Sync-Datei schreibt
  let c = await lokal();
  const bid = kennung((await ruf(c, 'pixinotes_board_anlegen', { name: 'Lokal' })).text) ?? '';
  const an = await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'note', title: 'Bericht', text: 'Lokale Zeile eins' }, { op: 'pixi', name: 'Pia' }] });
  const [notiz, pixi] = neueKarten(an.text).map((k) => k.id);
  const csvId = neueKarte((await hoch(c, { board: bid, name: 'zahlen.csv', text: CSV })).text);
  const pdfId = neueKarte((await hoch(c, { board: bid, name: 'angebot.pdf', base64: b64(PDF) })).text);
  const pngId = neueKarte((await hoch(c, { board: bid, name: 'punkt.png', base64: b64(PNG_KLEIN) })).text);
  await c.close();
  const j = JSON.parse(readFileSync(datei, 'utf8'));
  const dateiKarte = (id, name, x) => ({ id, type: 'file', width: 240, position: { x, y: 1200 }, data: { name, size: PDF.length, mime: 'application/pdf' } });
  j.boards.find((x) => x.id === bid).nodes.push(
    { id: 'wordnotiz001', type: 'note', width: 320, position: { x: 0, y: 900 }, data: { color: 'white', blocks: [{ type: 'heading', props: { level: 1 }, content: [{ type: 'text', text: 'Angebot Nordhafen', styles: {} }] }, { type: 'paragraph', content: [{ type: 'text', text: 'LOKAL-MARKER: bearbeitet in PixiNotes.', styles: {} }] }], word: { name: 'm573-angebot.docx', size: EINFACH.length, mime: WORD_MIME } } },
    dateiKarte('ausbruch0001', '../Privat/ausbruch.pdf', 0), dateiKarte('falle0000001', 'falle.pdf', 300), dateiKarte('punktdatei01', '.versteckt.pdf', 600), dateiKarte('absolut00001', path.join(privat, 'absolut.pdf'), 900),
  );
  const pdfPack = { mime: 'application/pdf', b64: b64(PDF) };
  j.dateien = { ...(j.dateien ?? {}), wordnotiz001: { name: 'm573-angebot.docx', mime: WORD_MIME, b64: b64(EINFACH) }, ausbruch0001: { name: 'ausbruch.pdf', ...pdfPack }, falle0000001: { name: 'falle.pdf', ...pdfPack }, punktdatei01: { name: 'versteckt.pdf', ...pdfPack }, absolut00001: { name: 'absolut.pdf', ...pdfPack } };
  writeFileSync(datei, JSON.stringify(j));
  const vorbereitet = [notiz, pixi, csvId, pdfId, pngId].every(Boolean) && !!j.dateien[pdfId];

  // ── ohne --dateien-nach ──
  c = await lokal();
  const wOhne = (await c.listTools()).tools.find((x) => x.name === 'pixinotes_datei_abrufen');
  const oCsv = await lokalAbrufen(c, { board: bid, karte: csvId });
  const oPdf = await lokalAbrufen(c, { board: bid, karte: pdfId });
  const oNotiz = await lokalAbrufen(c, { board: bid, karte: notiz });
  const oAdr = await lokalAbrufen(c, { board: bid, karte: pdfId, als: 'adresse' });
  const oBild = await lokalAbrufen(c, { board: bid, karte: pngId, als: 'bild' });
  await c.close();
  pruefe('C1 ohne --dateien-nach schreibt der lokale Server keine Datei: Text (CSV) und das Bild zum Ansehen gibt es, PDF und Word-Datei werden mit dem Hinweis auf --dateien-nach abgelehnt; eine Download-Adresse gibt es ohne Konto nicht; das Werkzeug ist als nur lesend gemeldet',
    vorbereitet && wOhne?.annotations?.readOnlyHint === true && /--dateien-nach/.test(wOhne.description) && !/Sie gilt 15 Minuten/.test(wOhne.description) && !oCsv.fehler && oCsv.text.includes(CSV) && oPdf.fehler && /--dateien-nach "<Ordner>"/.test(oPdf.text) && oNotiz.fehler && /--dateien-nach/.test(oNotiz.text)
    && oAdr.fehler && /nur mit dem PixiNotes-Konto/.test(oAdr.text) && oBild.bild?.bytes.equals(PNG_KLEIN) && readdirSync(ziel).length === 0, [wOhne?.annotations, oCsv.text.slice(0, 80), oPdf.text, oNotiz.text, oAdr.text]);

  // ── mit --dateien-nach ──
  symlinkSync(path.join(privat, 'geheim.txt'), path.join(ziel, 'falle.pdf'));   // dort liegt schon eine Verknüpfung nach draußen
  c = await lokal('--dateien-nach', ziel);
  const wMit = (await c.listTools()).tools.find((x) => x.name === 'pixinotes_datei_abrufen');
  const hinweis = c.getInstructions() ?? '';
  const standVor = readFileSync(datei, 'utf8');
  const zielEcht = realpathSync(ziel);
  const im = (name) => path.join(zielEcht, name);
  const mPdf = await lokalAbrufen(c, { board: bid, karte: pdfId });
  pruefe('C2 mit --dateien-nach: Das PDF liegt als Datei im freigegebenen Ordner, die Antwort nennt den Pfad (keine Adresse, kein Base64); das Werkzeug ist jetzt als schreibend gemeldet und beschreibt den Weg',
    !mPdf.fehler && mPdf.text.includes(im('angebot.pdf')) && existsSync(im('angebot.pdf')) && readFileSync(im('angebot.pdf')).equals(PDF) && !/https?:\/\//.test(mPdf.text) && mPdf.text.length < 600 && wMit.annotations.readOnlyHint === false && /Ordner, den der Nutzer beim Start freigegeben hat/.test(wMit.description) && /als Datei in den freigegebenen Ordner/.test(hinweis), [mPdf.text, wMit.annotations]);
  const mNotiz = await lokalAbrufen(c, { board: bid, karte: notiz });
  const mWord = await lokalAbrufen(c, { board: bid, karte: 'wordnotiz001' });
  const mOrig = await lokalAbrufen(c, { board: bid, karte: 'wordnotiz001', fassung: 'original' });
  const wN = existsSync(im('Bericht.docx')) ? wordPruefen(readFileSync(im('Bericht.docx')), 'Bericht.docx') : null;
  const wW = existsSync(im('m573-angebot.docx')) ? wordPruefen(readFileSync(im('m573-angebot.docx')), 'angebot.docx') : null;
  pruefe('C3 die Notiz kommt als „Bericht.docx", die Word-Notiz als ihre aktuelle Fassung „m573-angebot.docx" (gültige Word-Pakete mit dem Text von jetzt), ihr Original als „m573-angebot (Original).docx" – Byte für Byte die Ausgangsdatei aus dem Beipack',
    !mNotiz.fehler && !mWord.fehler && !mOrig.fehler && !!wN && wN.regeln && wN.eigen.klartext.includes('Lokale Zeile eins') && !!wW && wW.regeln && wW.eigen.klartext.includes('LOKAL-MARKER: bearbeitet in PixiNotes.') && wW.eigen.absaetze[0].text === 'Angebot Nordhafen'
    && existsSync(im('m573-angebot (Original).docx')) && readFileSync(im('m573-angebot (Original).docx')).equals(EINFACH) && mOrig.text.includes(im('m573-angebot (Original).docx')), [mNotiz.text, mWord.text, mOrig.text, readdirSync(ziel)]);
  pruefe(`C4 … ${PY ? `python-docx ${PY} liest beide errechneten Dateien` : 'python-docx ist hier nicht installiert (übersprungen)'}`, !!wN && !!wW && pyOk(wN, (_, t) => t.includes('Lokale Zeile eins')) && pyOk(wW, (_, t) => t.includes('LOKAL-MARKER')), [wN?.pyFehler, wW?.pyFehler]);
  const liste1 = readdirSync(ziel).sort();
  const mPdf2 = await lokalAbrufen(c, { board: bid, karte: pdfId });
  const mWord2 = await lokalAbrufen(c, { board: bid, karte: 'wordnotiz001' });
  pruefe('C5 derselbe Stand noch einmal: dieselbe Datei, derselbe Pfad – kein Doppel im Ordner', mPdf2.text.includes(im('angebot.pdf')) && mWord2.text.includes(im('m573-angebot.docx')) && gleich(readdirSync(ziel).sort(), liste1), [mPdf2.text, readdirSync(ziel)]);

  // ── Nie aus dem Ordner hinaus, nie über Vorhandenes ──
  const mAus = await lokalAbrufen(c, { board: bid, karte: 'ausbruch0001' });
  const mAbs = await lokalAbrufen(c, { board: bid, karte: 'absolut00001' });
  const mPunkt = await lokalAbrufen(c, { board: bid, karte: 'punktdatei01' });
  pruefe('C6 der Name einer Karte ist kein Pfad: „../Privat/ausbruch.pdf" und ein absoluter Pfad landen als bloßer Dateiname IM freigegebenen Ordner, eine Punkt-Datei ohne ihren Punkt – außerhalb entsteht nichts',
    !mAus.fehler && existsSync(im('ausbruch.pdf')) && !mAbs.fehler && existsSync(im('absolut.pdf')) && !mPunkt.fehler && existsSync(im('versteckt.pdf')) && !existsSync(im('.versteckt.pdf')) && gleich(readdirSync(privat), ['geheim.txt']) && !existsSync(path.join(TMP, 'ausbruch.pdf'))
    && [mAus, mAbs, mPunkt].every((r) => /liegt als Datei auf diesem Rechner:\n/.test(r.text) && path.dirname(/^\/.+$/m.exec(r.text)?.[0] ?? '') === zielEcht), [mAus.text, mAbs.text, mPunkt.text, readdirSync(privat)]);
  const mFalle = await lokalAbrufen(c, { board: bid, karte: 'falle0000001' });
  pruefe('C7 liegt unter dem Namen schon eine Verknüpfung nach draußen, wird ihr nicht gefolgt und nichts überschrieben: Die Datei bekommt eine Nummer („falle (2).pdf"), das Ziel der Verknüpfung bleibt unberührt',
    !mFalle.fehler && mFalle.text.includes(im('falle (2).pdf')) && readFileSync(im('falle (2).pdf')).equals(PDF) && lstatSync(path.join(ziel, 'falle.pdf')).isSymbolicLink() && readFileSync(path.join(privat, 'geheim.txt'), 'utf8') === 'streng geheim', [mFalle.text, readdirSync(ziel)]);
  const mCsv = await lokalAbrufen(c, { board: bid, karte: csvId });
  const mPixi = await lokalAbrufen(c, { board: bid, karte: pixi });
  pruefe('C8 Text bleibt Text (die CSV wird nicht geschrieben), eine Karte ohne Datei wird abgelehnt – und kein Abruf hat die Sync-Datei verändert',
    !mCsv.fehler && mCsv.text.includes(CSV) && !existsSync(im('zahlen.csv')) && mPixi.fehler && /trägt keine Datei/.test(mPixi.text) && readFileSync(datei, 'utf8') === standVor, [mCsv.text.slice(0, 80), mPixi.text]);
  // eine Änderung: die frühere Datei bleibt liegen, die neue bekommt eine Nummer
  const altBytes = readFileSync(im('Bericht.docx'));
  await ruf(c, 'pixinotes_bearbeiten', { board: bid, ops: [{ op: 'edit_note', id: notiz, text: '## Bericht\n\nLokale Zeile zwei' }] });
  const mNotiz2 = await lokalAbrufen(c, { board: bid, karte: notiz });
  pruefe('C9 nach einer Änderung der Notiz: Die neue Fassung liegt als „Bericht (2).docx" daneben – die frühere Datei wird nie überschrieben',
    !mNotiz2.fehler && mNotiz2.text.includes(im('Bericht (2).docx')) && docxLesen(readFileSync(im('Bericht (2).docx'))).klartext.includes('Lokale Zeile zwei') && readFileSync(im('Bericht.docx')).equals(altBytes), [mNotiz2.text, readdirSync(ziel)]);
  await c.close();
  c = await lokal('--dateien-nach', path.join(TMP, 'gibt-es-nicht'));
  const nPdf = await lokalAbrufen(c, { board: bid, karte: pdfId });
  await c.close();
  pruefe('C10 zeigt --dateien-nach auf einen Ordner, den es nicht gibt, legt der Server ihn nicht an und schreibt nichts', nPdf.fehler && /--dateien-nach/.test(nPdf.text) && !existsSync(path.join(TMP, 'gibt-es-nicht')), nPdf.text);
}

// ══ G: Quellen ═════════════════════════════════════════════════════════
if (will('G')) {
  console.log('\n════ G: Quellen – keine Migration, kein Verwaltungs-Schlüssel, eine Quelle für beide Server, Doku, Hilfe ════');
  const mcpDateien = ['mcp/abruf.ts', 'mcp/hochladen.ts', 'mcp/motor.ts', 'mcp/werkzeuge.ts', 'mcp/kontoSpeicher.ts', 'mcp/server.ts', 'mcp/speicher.ts', 'mcp/ablage.ts'];
  const mcp = mcpDateien.map(lies).join('\n');
  const regeln = lies('supabase/migrations/20261106120000_konto_dateien.sql');
  pruefe('G1 kein Verwaltungs-Schlüssel, nirgends; keine neue Migration, keine neue Regel am Dateispeicher – die Lese-Adresse braucht nur die Regel „eigene Dateien lesen", das Bereitlegen „anlegen/ändern", das Aufräumen „löschen" (alle aus M329, für den ganzen eigenen Ordner)',
    !/service_role|SERVICE_ROLE|sb_secret/.test(mcp) && !readdirSync(path.join(__repo, 'supabase', 'migrations')).some((f) => /m573|abruf|abrufen/i.test(f))
    && ['lesen', 'anlegen', 'aendern', 'loeschen'].every((r) => new RegExp(`create policy "pixinotes eigene Dateien ${r}" on storage\\.objects`).test(regeln)) && /\(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text|foldername/.test(regeln));
  const lokal = lies('mcp/server.ts'); const fern = lies('mcp/http.ts'); const abruf = lies('mcp/abruf.ts'); const wz = lies('mcp/werkzeuge.ts');
  pruefe('G2 eine Quelle für beide Server: acht Werkzeuge in werkzeuge.ts (Version 1.4.0); das Abrufen steht in abruf.ts ohne Node-Module (läuft auch in der Edge Function) und nutzt denselben Word-Schreiber wie die App',
    !/registerTool/.test(lokal) && !/registerTool/.test(fern) && (wz.match(/registerTool\(/g) ?? []).length === 8 && /export const VERSION = '1\.4\.0'/.test(wz) && !/from 'node:|require\(/.test(abruf) && /from '\.\.\/src\/lib\/wordSchreiben'/.test(abruf) && /docxAusBloecken\(/.test(abruf));
  pruefe('G3 Dateien auf den Rechner schreibt nur der lokale Server, nur mit --dateien-nach: „nur anlegen" (wx), der echte Pfad des Ordners, kein Folgen von Verknüpfungen; die Edge Function hat keinen solchen Weg',
    /--dateien-nach/.test(lokal) && /flag: 'wx'/.test(lokal) && /realpath/.test(lokal) && /lstat/.test(lokal) && !/dateiSchreiben|writeFile|node:fs/.test(fern) && /opt\.dateiSchreiben/.test(wz));
  pruefe('G4 die Adresse gilt 15 Minuten und wird nur weitergereicht, wenn der Dateispeicher sie für genau diesen Platz ausgestellt hat; die Dauer steht an einer Stelle',
    /export const ABRUF_GILT_S = 15 \* 60;/.test(abruf) && /ziel !== `\/object\/sign\/\$\{BUCKET\}\/\$\{userId\}\/\$\{objektName\}`/.test(lies('mcp/kontoSpeicher.ts')) && /expiresIn: giltS/.test(lies('mcp/kontoSpeicher.ts')));
  pruefe('G5 der Abgleich der App kennt den Abruf-Platz nicht (er nennt ihn nirgends, also lädt und löscht er ihn nie); „Speicher aufräumen" kennt ihn und zählt ihn nach der Schonfrist immer als verwaist',
    !/abruf-/i.test(lies('src/lib/kontoSync.ts')) && /\(datei\|zustand\|abruf\)/.test(lies('src/lib/kontoAufraeumen.ts')) && /m\[1\] !== 'abruf'/.test(lies('src/lib/kontoAufraeumen.ts')) && /export const ABRUF_PREFIX = 'abruf-'/.test(lies('mcp/kontoSpeicher.ts')));
  const plan = lies('src/lib/kiPlan.ts') + lies('src/lib/kiModule.ts');
  const motor = lies('mcp/motor.ts'); const gestalt = lies('src/lib/sicherGestalt.ts');
  pruefe('G6 die Schmuck-Karten kommen aus den Fabriken der App (makePixi, makeHund, makeFluessig), ihre Farben aus der Palette der Karte; die Gestalt-Prüfung kennt alle drei Arten – ein neues Feld war nicht nötig; die eingebaute KI der App kennt die Operationen nicht',
    /makePixi\(/.test(motor) && /makeHund\(/.test(motor) && /makeFluessig\(/.test(motor) && /PIXI_FARBEN/.test(motor) && /pixi: \{ felder:/.test(gestalt) && /hund: \{ felder:/.test(gestalt) && /fluessig: \{ felder:/.test(gestalt) && !/"op":"(pixi|hund|fluessig|edit_schmuck)"/.test(plan));
  const doku = lies('docs/MCP.md');
  const notizen = readdirSync(path.join(__repo, 'docs/meilensteine')).join(' ');
  pruefe('G7 Meilenstein-Notiz und docs/MCP.md beschreiben beides: das Werkzeug, die Fassungen, die Adresse (15 Minuten, ein Schlüssel auf Zeit im Kontext des KI-Programms), den Abruf-Platz und sein Aufräumen, --dateien-nach, die Schmuck-Operationen',
    /M573/.test(notizen) && /pixinotes_datei_abrufen/.test(doku) && /„original"|"original"/.test(doku) && /15 Minuten/.test(doku) && /abruf-/.test(doku) && /--dateien-nach/.test(doku) && /edit_schmuck/.test(doku) && /Schlüssel auf Zeit/.test(doku) && /Speicher aufräumen/.test(doku));
  pruefe('G8 die Hilfe nennt beides – deutsch und englisch', /<li><b>[^<]*\(M573\)<\/b>/.test(lies('src/components/HelpOverlay.tsx')) && /<li><b>[^<]*\(M573\)<\/b>/.test(lies('src/components/HelpOverlayEn.tsx')) && /Word/.test(/<li><b>[^<]*\(M573\)<\/b>[^\n]*/.exec(lies('src/components/HelpOverlay.tsx'))?.[0] ?? '') && /Word/.test(/<li><b>[^<]*\(M573\)<\/b>[^\n]*/.exec(lies('src/components/HelpOverlayEn.tsx'))?.[0] ?? ''));
}

app.close(); sbServer.close(); sbServer.closeAllConnections?.();
rmSync(TMP, { recursive: true, force: true });
console.log(`\nM573: ${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
