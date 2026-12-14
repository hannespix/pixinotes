/**
 * M607 — Board als PDF (Dock ⋯ → „Board als PDF …").
 *
 * Geprüft wird an den erzeugten Dateien selbst: Downloads abfangen, PDFs mit pdf.js (liegt im Projekt) öffnen,
 * ZIPs auspacken.
 *   A  Dialog: aus dem Dock erreichbar, drei Aufteilungen (die erste gewählt und empfohlen), Fokus im Dialog,
 *      Optionen (Format, Kommentare, Archiv, Auswahl), Esc schließt.
 *   B  Ein Dokument: Deckblatt, Inhaltsverzeichnis mit Seitenzahlen und Sprungzielen, Lesezeichen (Kapitel mit
 *      Karten darunter), Kapitel in der Reihenfolge der Rahmenpfeile, „Weitere Karten" am Ende, Text durchsuchbar
 *      (Umlaute, ß, €), errechnete Tabellenwerte, Kanban/Protokoll/Kontakt/Ideen/Wochenplan als Text, Links klickbar,
 *      Kommentare, die eingebettete PDF als echte Seiten, Bild des Rahmens, Metadaten (Titel, Autor, Sprache).
 *      Während des Exports keine Anfrage ins Netz.
 *   C  Je Rahmen eine PDF (ZIP): Dateinamen nummeriert nach Rahmen, „Weitere Karten" zuletzt, jede Datei gültig.
 *   D  Je Karte eine Datei (ZIP): Originalformate (Bild, PDF-Datei unverändert, Tabelle als CSV, Kontakt als vCard,
 *      Notiz zusätzlich als Word), ohne Originalformate nur PDFs; Namen eindeutig.
 *   E  Nur Auswahl: ein markierter Rahmen bringt nur sein Kapitel.
 *   F  Großes Board: Fortschritt im Dialog, „Abbrechen" bricht ab (kein Download), die Seite bleibt bedienbar.
 *   G  Englisch: Kapitel- und Verzeichnistexte folgen der Sprache der Oberfläche.
 *   H  Querformat: Seiten sind breiter als hoch.
 *   I  Leeres Board: Dialog sagt es gleich, der Knopf ist aus.
 */
// Läuft über `node werkzeug/alle-pruefungen.mjs m607` (Voraussetzung: `npm run build`, Chromium)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { warteBis, bild } from './warten.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const DIST = path.join(__repo, 'dist');
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const PORT = 5607 + Number(process.env.PN_PORT_VERSATZ || 0);
const pdfjs = await import(path.join(__repo, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'));

const app = http.createServer((q, r) => {
  const p = q.url.split('?')[0];
  let f = join(DIST, p === '/' ? 'index.html' : p.slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => { if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${info}`); } };

// ── Bausteine des Demo-Boards ──
/** kleines PNG (rot/blau gestreift) ohne Bibliothek */
function png(w = 48, h = 32) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (typ, daten) => { const l = Buffer.alloc(4); l.writeUInt32BE(daten.length); const td = Buffer.concat([Buffer.from(typ), daten]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const roh = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; const rot = (x >> 3) % 2 === 0; roh[o] = rot ? 210 : 40; roh[o + 1] = 60; roh[o + 2] = rot ? 50 : 200; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(roh)), chunk('IEND', Buffer.alloc(0))]);
}
async function testPdf() {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  for (const t of ['Eingebettete Seite Eins', 'Eingebettete Seite Zwei']) d.addPage([400, 300]).drawText(t, { x: 40, y: 150, size: 18, font: f });
  return Buffer.from(await d.save());
}
const PNG = png();
const PDF = await testPdf();
const absatz = (text) => ({ id: Math.random().toString(36).slice(2), type: 'paragraph', content: text });

function demoNodes() {
  return [
    { id: 'fA', type: 'frame', position: { x: 0, y: 0 }, width: 1000, height: 640, style: { width: 1000, height: 640 }, data: { name: 'Planung' } },
    { id: 'fB', type: 'frame', position: { x: 1150, y: 0 }, width: 900, height: 640, style: { width: 900, height: 640 }, data: { name: 'Umsetzung' } },
    { id: 'fC', type: 'frame', position: { x: 0, y: 760 }, width: 1000, height: 560, style: { width: 1000, height: 560 }, data: { name: 'Anhänge' } },
    { id: 'n1', type: 'note', width: 340, position: { x: 40, y: 60 }, data: { color: 'yellow', blocks: [
      { id: 'h1', type: 'heading', props: { level: 2 }, content: 'Projektziele' },
      absatz('Grüße an alle: äöü ÄÖÜ ß – Budget 1.234,50 €'),
      { id: 'l1', type: 'bulletListItem', content: 'Erster Punkt der Liste' },
      { id: 'c1', type: 'checkListItem', props: { checked: true }, content: 'Erledigte Aufgabe' },
      { id: 'c2', type: 'checkListItem', props: { checked: false }, content: 'Offene Aufgabe' },
      { id: 'lk', type: 'paragraph', content: [{ type: 'text', text: 'Siehe ', styles: {} }, { type: 'link', href: 'https://example.org/plan', content: [{ type: 'text', text: 'Projektseite', styles: {} }] }] },
      { id: 'tb', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Spalte A', styles: {} }], [{ type: 'text', text: 'Spalte B', styles: {} }]] }, { cells: [[{ type: 'text', text: 'Wert eins', styles: {} }], [{ type: 'text', text: 'Wert zwei', styles: {} }]] }] } },
    ] } },
    { id: 'k1', type: 'kanban', width: 340, height: 300, position: { x: 520, y: 60 }, data: { title: 'Aufgabenliste', items: [
      { id: 'i1', text: 'Angebot schreiben', col: 0, due: '2026-12-01', who: 'Mia', note: 'mit Anlage' },
      { id: 'i2', text: 'Raum buchen', col: 2 },
    ] } },
    { id: 's1', type: 'sheet', width: 360, height: 220, position: { x: 1200, y: 60 }, data: { title: 'Kosten', cols: 2, rows: 4, cells: { A1: 'Posten', B1: 'Betrag', A2: 'Miete', B2: '1200', A3: 'Strom', B3: '34', A4: 'Summe', B4: '=B2+B3' } } },
    { id: 'm1', type: 'minutes', width: 380, height: 320, position: { x: 1620, y: 60 }, data: { title: 'Jour fixe', entries: [
      { id: 'e1', date: '2026-11-30', attendees: 'Anna, Ben', blocks: [{ id: 't1', type: 'heading', props: { level: 3 }, content: 'Budgetplanung' }, { id: 't2', type: 'checkListItem', props: { checked: false }, content: 'Angebote einholen' }], decisions: [{ id: 'd1', text: 'Wir starten im Januar' }] },
    ] } },
    { id: 'w1', type: 'week', width: 360, height: 260, position: { x: 1200, y: 340 }, data: { title: 'Wochenplan Team', days: 5, from: 480, to: 1080, entries: [{ id: 'we1', day: 1, start: 540, dur: 60, text: 'Teamrunde', who: 'Ben' }] } },
    { id: 'im', type: 'image', width: 240, height: 160, position: { x: 40, y: 840 }, data: { src: `data:image/png;base64,${PNG.toString('base64')}`, name: 'streifen.png', titel: 'Streifenbild' } },
    { id: 'pf', type: 'file', width: 260, height: 300, position: { x: 340, y: 840 }, data: { name: 'anlage.pdf', size: PDF.length, mime: 'application/pdf', dataUrl: `data:application/pdf;base64,${PDF.toString('base64')}` } },
    { id: 'mm', type: 'mermaid', width: 300, height: 220, position: { x: 660, y: 840 }, data: { code: 'graph LR\n  A[Start] --> B[Ziel]' } },
    { id: 'kt', type: 'kontakt', width: 300, height: 200, position: { x: 1200, y: 900 }, data: { name: 'Erika Mustermann', firma: 'Beispiel GmbH', telefone: [{ art: 'Büro', nummer: '+49 30 1234567' }], emails: ['erika@example.org'] } },
    { id: 'bb', type: 'bubbles', width: 360, height: 300, position: { x: 1560, y: 900 }, data: { title: 'Ideensammlung', frage: 'Was machen wir zuerst?', ideen: { a: { text: 'Workshop planen', von: 'g:1', t: 1 }, b: { text: 'Umfrage starten', von: 'g:1', t: 2 } }, stimmen: { 'a|g:1': { n: 2, t: 3 } }, gruppen: {}, abstimmung: { phase: 'fertig', punkte: 3, t: 4 } } },
    { id: 'px', type: 'pixi', width: 80, height: 80, position: { x: 1700, y: 1300 }, data: { name: 'Pixi' } },
    { id: 'ar', type: 'note', width: 300, archived: true, position: { x: 2200, y: 0 }, data: { color: 'pink', blocks: [absatz('Archivierte Notiz')] } },
  ];
}
const demoEdges = () => [{ id: 'eAC', source: 'fA', target: 'fC', data: {} }];
const demoKommentare = () => [{ id: 'co1', nodeId: 'n1', msgs: [{ author: 'Anna', text: 'Bitte Budget prüfen', at: '2026-12-01T10:00:00Z' }] }];
const stand = (nodes, name = 'Demo Board', edges = demoEdges(), comments = demoKommentare()) => ({
  boards: [{ id: 'b1', name, edges, drawings: [], comments, nodes }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }] }],
  activeId: 'b1', view: 'board', cardFocus: false, navLinks: false,
});

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
let fremd = [];
async function seite(st, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`) && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), (r) => { fremd.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(([s, en]) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: s }));
    localStorage.setItem('pixinotes:author', 'Tester');
    if (en) localStorage.setItem('pixinotes-sprache', 'en');
  }, [st, !!opt.en]);
  const P = await ctx.newPage();
  const fehler = [];
  P.on('pageerror', (e) => { fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`);
  await P.waitForSelector(opt.leer ? '.dock' : '.react-flow__node', { state: 'visible' });
  return { ctx, P, fehler };
}
async function dialogOeffnen(P) {
  await P.locator('.dock button[aria-label="Mehr"]').click().catch(async () => { await P.locator('.dock button[title="Mehr"]').click(); });
  await P.locator('.dock-menu-more [data-taste="dock-board-pdf"]').click();
  await P.waitForSelector('.board-pdf[role="dialog"]');
  await bild(P);
}
async function erzeugen(P, ms = 120000) {
  const dl = P.waitForEvent('download', { timeout: ms }).catch(() => null);
  await P.locator('[data-taste="board-pdf-los"]').click();
  const d = await dl;
  if (!d) return null;
  const f = path.join(SD, `m607-${d.suggestedFilename()}`);
  await d.saveAs(f);
  return { name: d.suggestedFilename(), bytes: readFileSync(f), pfad: f };
}
async function pdfLesen(bytes) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, isEvalSupported: false }).promise;
  const seiten = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const tc = await p.getTextContent();
    const ops = await p.getOperatorList();
    const annots = await p.getAnnotations();
    const vp = p.getViewport({ scale: 1 });
    seiten.push({
      text: tc.items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('').replace(/\s+/g, ' '),
      bilder: ops.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject).length,
      links: annots.filter((a) => a.subtype === 'Link'),
      w: vp.width, h: vp.height,
    });
  }
  const outline = await doc.getOutline();
  const meta = await doc.getMetadata();
  return { doc, seiten, outline: outline ?? [], meta, text: seiten.map((s) => s.text).join(' \n ') };
}
/** ZIP (unkomprimiert, wie lib/zip.ts) auspacken: Name → Bytes */
function zipLesen(buf) {
  const aus = new Map();
  let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const groesse = buf.readUInt32LE(i + 18); const nl = buf.readUInt16LE(i + 26); const el = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nl).toString('utf8');
    const start = i + 30 + nl + el;
    aus.set(name, buf.subarray(start, start + groesse));
    i = start + groesse;
  }
  return aus;
}
const enthaelt = (text, s) => text.replace(/\s+/g, ' ').includes(s);

// ══ A: Dialog ══
console.log('\n════ A: Dialog ════');
{
  const { P, ctx } = await seite(stand(demoNodes()));
  await P.locator('.dock button[aria-label="Mehr"]').click();
  const eintrag = P.locator('.dock-menu-more [data-taste="dock-board-pdf"]');
  pruefe('A1 Dock ⋯ hat „Board als PDF …"', (await eintrag.count()) === 1 && /Board als PDF/.test(await eintrag.innerText()));
  await eintrag.click();
  await P.waitForSelector('.board-pdf[role="dialog"]');
  const radios = P.locator('.board-pdf input[type="radio"]');
  pruefe('A2 drei Aufteilungen, die erste gewählt und „empfohlen"', (await radios.count()) === 3 && await radios.nth(0).isChecked()
    && /empfohlen/.test(await P.locator('.board-pdf-wahl').nth(0).innerText()));
  await warteBis(() => P.evaluate(() => document.activeElement?.getAttribute('name') === 'board-pdf-aufteilung'));
  pruefe('A3 Fokus liegt im Dialog (auf der Aufteilung)', await P.evaluate(() => document.activeElement?.getAttribute('name') === 'board-pdf-aufteilung'));
  pruefe('A4 Dialog mit Namen (aria-labelledby) und aria-modal', await P.evaluate(() => { const d = document.querySelector('.board-pdf'); return d?.getAttribute('aria-modal') === 'true' && document.getElementById(d.getAttribute('aria-labelledby'))?.textContent === 'Board als PDF'; }));
  pruefe('A5 Optionen: Format, Kommentare, Archiv, Auswahl', (await P.locator('.board-pdf select').count()) === 1 && (await P.locator('.board-pdf input[type="checkbox"]').count()) === 3);
  await P.keyboard.press('ArrowDown');
  pruefe('A6 Pfeiltaste wählt die nächste Aufteilung (Tastatur)', await radios.nth(1).isChecked());
  await P.keyboard.press('ArrowDown');
  await bild(P);
  pruefe('A7 „Je Karte" blendet „Originalformate" ein', (await P.locator('.board-pdf', { hasText: 'Originalformate' }).count()) === 1);
  await P.keyboard.press('Escape');
  await warteBis(async () => (await P.locator('.board-pdf').count()) === 0);
  pruefe('A8 Esc schließt den Dialog', (await P.locator('.board-pdf').count()) === 0);
  await ctx.close();
}

// ══ B: Ein Dokument ══
console.log('\n════ B: Ein Dokument ════');
let pdfB = null;
{
  const { P, ctx, fehler } = await seite(stand(demoNodes()));
  await P.waitForSelector('.react-flow__node-mermaid svg', { timeout: 20000 }).catch(() => null);
  fremd = [];
  await dialogOeffnen(P);
  const t0 = Date.now();
  const dl = await erzeugen(P);
  console.log(`    erstellt in ${Date.now() - t0} ms: ${dl?.name} (${dl?.bytes.length} B)`);
  pruefe('B1 Download: eine PDF mit dem Namen des Boards', !!dl && dl.name === 'Demo Board.pdf', dl?.name ?? 'kein Download');
  if (dl) {
    pdfB = dl;
    const r = await pdfLesen(dl.bytes);
    const s = r.seiten;
    console.log(`    ${s.length} Seiten; Lesezeichen: ${r.outline.map((o) => `${o.title}[${o.items.map((x) => x.title).join('|')}]`).join(' · ')}`);
    pruefe('B2 Deckblatt: Name, Datum, „Erstellt mit PixiNotes", Bild des Boards', enthaelt(s[0].text, 'Demo Board') && enthaelt(s[0].text, 'Erstellt mit PixiNotes') && /\d{4}/.test(s[0].text) && s[0].bilder >= 1, s[0].text.slice(0, 160));
    pruefe('B3 Seite 2: Inhaltsverzeichnis mit Kapiteln und Seitenzahlen', enthaelt(s[1].text, 'Inhalt') && /Planung\s*\.*\s*\d+/.test(s[1].text.replace(/\s+/g, ' ')) && enthaelt(s[1].text, 'Weitere Karten'), s[1].text.slice(0, 300));
    const sprung = s[1].links.filter((l) => l.dest);
    pruefe('B4 Einträge im Verzeichnis springen zur Stelle (interne Verweise)', sprung.length >= 4, String(sprung.length));
    const titel = r.outline.map((o) => o.title);
    pruefe('B5 Lesezeichen: Inhalt, Kapitel in Reihenfolge der Rahmenpfeile (Planung → Anhänge → Umsetzung), Weitere Karten zuletzt',
      JSON.stringify(titel) === JSON.stringify(['Inhalt', 'Planung', 'Anhänge', 'Umsetzung', 'Weitere Karten']), JSON.stringify(titel));
    const planung = r.outline.find((o) => o.title === 'Planung');
    pruefe('B6 Lesezeichen der Karten unter ihrem Kapitel (Umlaute korrekt)', !!planung && planung.items.some((x) => x.title === 'Projektziele') && planung.items.some((x) => x.title === 'Aufgabenliste')
      && r.outline.find((o) => o.title === 'Anhänge')?.items.some((x) => x.title === 'Streifenbild'), JSON.stringify(planung?.items.map((x) => x.title)));
    pruefe('B7 Text durchsuchbar, Umlaute, ß und €', enthaelt(r.text, 'Grüße an alle: äöü ÄÖÜ ß – Budget 1.234,50 €'));
    pruefe('B8 Notiz: Liste, Kästchen, Tabelle als Text', enthaelt(r.text, 'Erster Punkt der Liste') && enthaelt(r.text, 'Offene Aufgabe') && enthaelt(r.text, 'Wert zwei'));
    const link = s.flatMap((x) => x.links).find((l) => l.url === 'https://example.org/plan');
    pruefe('B9 Link aus der Notiz ist klickbar', !!link);
    pruefe('B10 Kanban: Spalten, Karten, Fälligkeit, Person', enthaelt(r.text, 'Angebot schreiben') && enthaelt(r.text, '01.12.2026') && enthaelt(r.text, '@Mia') && enthaelt(r.text, 'To Do'));
    pruefe('B11 Tabelle mit errechneten Werten (Summe 1234)', enthaelt(r.text, 'Summe') && /Summe\s*1\.?234/.test(r.text), r.text.match(/Summe.{0,20}/)?.[0]);
    pruefe('B12 Protokoll: Teilnehmende, TOP, Aufgabe, Beschluss', enthaelt(r.text, 'Anna, Ben') && enthaelt(r.text, 'Budgetplanung') && enthaelt(r.text, 'Angebote einholen') && enthaelt(r.text, 'Wir starten im Januar'));
    pruefe('B13 Wochenplan und Kontakt als Text, E-Mail klickbar', enthaelt(r.text, 'Teamrunde') && enthaelt(r.text, 'Erika Mustermann') && s.flatMap((x) => x.links).some((l) => l.url === 'mailto:erika@example.org'));
    pruefe('B14 Ideen-Bubbles mit Punkten', enthaelt(r.text, 'Workshop planen') && /2 Punkte/.test(r.text));
    pruefe('B15 Kommentar an der Notiz', enthaelt(r.text, 'Bitte Budget prüfen') && enthaelt(r.text, 'Anna'));
    const eins = s.findIndex((x) => enthaelt(x.text, 'Eingebettete Seite Eins'));
    pruefe('B16 eingebettete PDF als echte Seiten (Text der Originalseiten, Seitengröße 400×300)', eins > 0 && enthaelt(s[eins + 1]?.text ?? '', 'Eingebettete Seite Zwei') && Math.round(s[eins].w) === 400 && Math.round(s[eins].h) === 300);
    const kap = s.findIndex((x) => enthaelt(x.text, 'Planung') && enthaelt(x.text, 'Karten') && x.bilder >= 1);
    pruefe('B17 Kapitelseite mit Bild des Rahmens', kap > 1, String(kap));
    pruefe('B18 archivierte Karte bleibt draußen, Pixi hat keinen eigenen Abschnitt', !enthaelt(r.text, 'Archivierte Notiz') && !r.outline.some((o) => o.items.some((x) => /Pixi/.test(x.title))));
    pruefe('B19 Metadaten: Titel, Autor PixiNotes', r.meta.info.Title === 'Demo Board' && r.meta.info.Author === 'PixiNotes', JSON.stringify(r.meta.info));
    const lib = await PDFDocument.load(dl.bytes);
    pruefe('B20 Sprache des Dokuments: de', String(lib.catalog.lookup((await import('pdf-lib')).PDFName.of('Lang'))?.decodeText?.() ?? '') === 'de');
    pruefe('B21 Fußzeile „Seite x von y" auf Inhaltsseiten', s.slice(1).some((x) => new RegExp(`Seite \\d+ von ${s.length}`).test(x.text)));
    pruefe('B22 Mermaid-Diagramm als Bild', s.some((x) => x.bilder >= 1 && enthaelt(x.text, 'Diagramm')));
    pruefe('B23 keine Anfrage ins Netz während des Exports', fremd.length === 0, fremd.join(', '));
    pruefe('B24 Dialog schließt sich, keine Fehler', (await P.locator('.board-pdf').count()) === 0 && fehler.length === 0, fehler.join(' | '));
  }
  await ctx.close();
}

// ══ C: Je Rahmen ══
console.log('\n════ C: Je Rahmen eine PDF ════');
{
  const { P, ctx } = await seite(stand(demoNodes()));
  await dialogOeffnen(P);
  await P.locator('.board-pdf input[value="rahmen"]').check();
  const dl = await erzeugen(P);
  pruefe('C1 Download: eine ZIP mit Board-Namen', !!dl && dl.name === 'Demo Board - PDF je Rahmen.zip', dl?.name);
  if (dl) {
    const z = zipLesen(dl.bytes);
    const namen = [...z.keys()];
    console.log(`    ${namen.join(' · ')}`);
    pruefe('C2 je Rahmen eine PDF, nummeriert, Weitere Karten zuletzt', JSON.stringify(namen) === JSON.stringify(['01 Planung.pdf', '02 Anhänge.pdf', '03 Umsetzung.pdf', '04 Weitere Karten.pdf']), JSON.stringify(namen));
    let gueltig = true; let anhangSeiten = false;
    for (const [n, b] of z) {
      const r = await pdfLesen(b).catch(() => null);
      if (!r) { gueltig = false; continue; }
      if (n === '02 Anhänge.pdf') anhangSeiten = r.seiten.some((x) => enthaelt(x.text, 'Eingebettete Seite Eins')) && enthaelt(r.seiten[0].text, 'Anhänge');
    }
    pruefe('C3 jede PDF gültig; „Anhänge" mit Kapitelkopf und eingebetteter PDF', gueltig && anhangSeiten);
  }
  await ctx.close();
}

// ══ D: Je Karte ══
console.log('\n════ D: Je Karte eine Datei ════');
{
  const { P, ctx } = await seite(stand(demoNodes()));
  await dialogOeffnen(P);
  await P.locator('.board-pdf input[value="karten"]').check();
  await P.locator('.board-pdf label', { hasText: 'Notizen zusätzlich als Word' }).locator('input').check();
  const dl = await erzeugen(P);
  pruefe('D1 Download: eine ZIP mit Board-Namen', !!dl && dl.name === 'Demo Board - Datei je Karte.zip', dl?.name);
  if (dl) {
    const z = zipLesen(dl.bytes);
    const namen = [...z.keys()];
    console.log(`    ${namen.join(' · ')}`);
    pruefe('D2 je Karte eine Datei (10 Karten + 1 Word)', namen.length === 11, String(namen.length));
    pruefe('D3 Bild als PNG im Original', namen.some((n) => /Streifenbild\.png$/.test(n)) && Buffer.compare(z.get(namen.find((n) => /\.png$/.test(n))), PNG) === 0);
    const pdfName = namen.find((n) => /anlage\.pdf$/.test(n));
    pruefe('D4 PDF-Datei unverändert', !!pdfName && Buffer.compare(z.get(pdfName), PDF) === 0, pdfName);
    const csv = namen.find((n) => /Kosten\.csv$/.test(n));
    pruefe('D5 Tabelle als CSV mit errechnetem Wert', !!csv && /Summe;1\.?234/.test(z.get(csv).toString('utf8')), csv);
    pruefe('D6 Kontakt als vCard', namen.some((n) => /Erika Mustermann\.vcf$/.test(n) && /BEGIN:VCARD/.test(z.get(n).toString())));
    pruefe('D7 Notiz als PDF und Word', namen.some((n) => /Projektziele\.pdf$/.test(n)) && namen.some((n) => /Projektziele\.docx$/.test(n) && z.get(n)[0] === 0x50));
    pruefe('D8 Namen nummeriert und eindeutig', namen.every((n) => /^\d{2} /.test(n)) && new Set(namen).size === namen.length);
    const notiz = await pdfLesen(z.get(namen.find((n) => /Projektziele\.pdf$/.test(n))));
    pruefe('D9 Notiz-PDF enthält den Text', enthaelt(notiz.text, 'Grüße an alle'));
  }
  // ohne Originalformate: nur PDFs
  await dialogOeffnen(P);
  await P.locator('.board-pdf input[value="karten"]').check();
  await P.locator('.board-pdf label', { hasText: 'Originalformate' }).locator('input').uncheck();
  const dl2 = await erzeugen(P);
  if (dl2) {
    const namen = [...zipLesen(dl2.bytes).keys()];
    pruefe('D10 ohne Originalformate: 10 PDFs, Endung nicht doppelt', namen.length === 10 && !namen.some((n) => /\.pdf\.pdf$/.test(n)) && namen.every((n) => /\.pdf$/.test(n)), namen.join(', '));
  } else pruefe('D10 ohne Originalformate: Download', false);
  await ctx.close();
}

// ══ E: Nur Auswahl ══
console.log('\n════ E: Nur Auswahl ════');
{
  const { P, ctx } = await seite(stand(demoNodes()));
  await P.locator('.react-flow__node[data-id="fC"] .frame-name').click();
  await warteBis(async () => (await P.locator('.react-flow__node[data-id="fC"].selected').count()) === 1);
  await dialogOeffnen(P);
  const box = P.locator('.board-pdf label', { hasText: 'Nur Auswahl' }).locator('input');
  pruefe('E1 „Nur Auswahl (1)" ist an', await box.isChecked() && /\(1\)/.test(await P.locator('.board-pdf label', { hasText: 'Nur Auswahl' }).innerText()));
  const dl = await erzeugen(P);
  if (dl) {
    const r = await pdfLesen(dl.bytes);
    pruefe('E2 nur das Kapitel des markierten Rahmens', JSON.stringify(r.outline.map((o) => o.title)) === JSON.stringify(['Inhalt', 'Anhänge']) && !enthaelt(r.text, 'Angebot schreiben'), JSON.stringify(r.outline.map((o) => o.title)));
  } else pruefe('E2 Download', false);
  await ctx.close();
}

// ══ F: Großes Board, Fortschritt, Abbrechen ══
console.log('\n════ F: Großes Board ════');
{
  // 12 Rahmen mit je 8 Notizen: Aufnahmen und Seiten genug, um mitten im Lauf abzubrechen
  const viele = [];
  for (let r = 0; r < 12; r++) {
    const fx = (r % 4) * 1400; const fy = Math.floor(r / 4) * 1000;
    viele.push({ id: `r${r}`, type: 'frame', position: { x: fx, y: fy }, width: 1300, height: 900, style: { width: 1300, height: 900 }, data: { name: `Abschnitt ${r + 1}` } });
    for (let k = 0; k < 8; k++) {
      const i = r * 8 + k;
      viele.push({ id: `g${i}`, type: 'note', width: 280, position: { x: fx + 30 + (k % 4) * 310, y: fy + 60 + Math.floor(k / 4) * 420 }, data: { color: 'yellow', blocks: [{ id: `g${i}h`, type: 'heading', props: { level: 2 }, content: `Karte Nummer ${i + 1}` }, ...Array.from({ length: 10 }, (_, z) => absatz(`Absatz ${z + 1} der Karte ${i + 1}: Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor.`))] } });
    }
  }
  const { P, ctx, fehler } = await seite(stand(viele, 'Großes Board', [], []));
  await dialogOeffnen(P);
  let downloads = 0;
  P.on('download', () => { downloads += 1; });
  await P.locator('[data-taste="board-pdf-los"]').click();
  const fortschritt = await warteBis(async () => {
    const t = await P.locator('.board-pdf-fortschritt').innerText().catch(() => '');
    return /Schritt (\d+) von (\d+)/.test(t) && Number(/Schritt (\d+)/.exec(t)[1]) >= 3 ? t : '';
  }, { ms: 60000 });
  pruefe('F1 Fortschritt im Dialog („Schritt x von y", Balken)', !!fortschritt && (await P.locator('.board-pdf-fortschritt progress').count()) === 1, fortschritt);
  // die Seite bleibt bedienbar: eine Auswertung in der Seite kommt ohne lange Blockade zurück
  const t0 = Date.now(); await P.evaluate(() => 1); const antwort = Date.now() - t0;
  pruefe('F2 Seite bleibt bedienbar (Antwort < 1500 ms)', antwort < 1500, `${antwort} ms`);
  await P.locator('[data-taste="board-pdf-abbrechen"]').click();
  await warteBis(async () => (await P.locator('[data-taste="board-pdf-los"]').count()) === 1, { ms: 30000 });
  pruefe('F3 Abbrechen: Dialog wieder bereit, Hinweis „abgebrochen"', (await P.locator('[data-taste="board-pdf-los"]').count()) === 1 && /abgebrochen/i.test(await P.locator('.toast').innerText().catch(() => '')));
  // M585 bewusst fest: Nachweis, dass nach dem Abbrechen KEIN Download mehr kommt
  await P.waitForTimeout(1500);
  pruefe('F4 kein Download nach dem Abbrechen, keine Fehler', downloads === 0 && fehler.length === 0, `${downloads} / ${fehler.join(' | ')}`);
  // vollständig: 96 Karten → Verzeichnis über mehrere Seiten
  const dl = await erzeugen(P, 240000);
  if (dl) {
    const r = await pdfLesen(dl.bytes);
    console.log(`    großes Board: ${r.seiten.length} Seiten, ${dl.bytes.length} B`);
    const vzSeiten = r.seiten.filter((x) => /Karte Nummer \d+\s*\.*\s*\d+/.test(x.text) && !enthaelt(x.text, 'Absatz 1 der')).length;
    pruefe('F5 großes Board vollständig: 12 Kapitel, 96 Karten, Verzeichnis über mehrere Seiten', enthaelt(r.text, 'Absatz 10 der Karte 96') && vzSeiten >= 2 && r.outline.length === 13 && r.outline.flatMap((o) => o.items).length === 96, `${vzSeiten} VZ-Seiten`);
  } else pruefe('F5 Download', false);
  await ctx.close();
}

// ══ G: Englisch ══
console.log('\n════ G: Englisch ════');
{
  const { P, ctx } = await seite(stand(demoNodes()), { en: true });
  await P.locator('.dock button[aria-label="More"], .dock button[aria-label="Mehr"]').first().click();
  await P.locator('.dock-menu-more [data-taste="dock-board-pdf"]').click();
  await P.waitForSelector('.board-pdf[role="dialog"]');
  pruefe('G1 Dialog auf Englisch', /Board as PDF/.test(await P.locator('.board-pdf h2').innerText()) && /recommended/.test(await P.locator('.board-pdf').innerText()));
  const dl = await erzeugen(P);
  if (dl) {
    const r = await pdfLesen(dl.bytes);
    pruefe('G2 PDF auf Englisch: Contents, Other cards, Page x of y, Created with PixiNotes', r.outline[0]?.title === 'Contents' && r.outline.some((o) => o.title === 'Other cards')
      && /Page \d+ of \d+/.test(r.text) && enthaelt(r.text, 'Created with PixiNotes'), JSON.stringify(r.outline.map((o) => o.title)));
    const lib = await PDFDocument.load(dl.bytes);
    pruefe('G3 Sprache des Dokuments: en', String(lib.catalog.lookup((await import('pdf-lib')).PDFName.of('Lang'))?.decodeText?.() ?? '') === 'en');
  } else pruefe('G2 Download', false);
  await ctx.close();
}

// ══ H: Querformat ══
console.log('\n════ H: Querformat ════');
{
  const { P, ctx } = await seite(stand(demoNodes()));
  await dialogOeffnen(P);
  await P.locator('.board-pdf select').selectOption('quer');
  const dl = await erzeugen(P);
  if (dl) {
    const r = await pdfLesen(dl.bytes);
    pruefe('H1 A4 quer: eigene Seiten breiter als hoch', r.seiten[0].w > r.seiten[0].h && Math.round(r.seiten[0].w) === 842);
  } else pruefe('H1 Download', false);
  await ctx.close();
}

// ══ I: Leeres Board ══
console.log('\n════ I: Leeres Board ════');
{
  const { P, ctx } = await seite(stand([], 'Leer', [], []), { leer: true });
  await dialogOeffnen(P);
  const knopf = P.locator('[data-taste="board-pdf-los"]');
  pruefe('I1 leeres Board: Hinweis im Dialog', (await P.locator('.board-pdf').innerText()).includes('noch keine Karten'));
  pruefe('I2 leeres Board: Erstellen-Knopf ist aus', await knopf.isDisabled());
  await ctx.close();
}

if (pdfB) writeFileSync(path.join(SD, 'm607-beispiel.pdf'), pdfB.bytes);
await browser.close();
app.close();
console.log(`\n${ok} ok, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
