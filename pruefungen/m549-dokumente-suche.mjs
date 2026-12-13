/**
 * M549 — Inhalte von Dokumenten in der Suche (Strg+K).
 *
 *   A  AUSLESEN: PDF (drei Seiten, Textebene), Word (zwei Seiten), Text-Datei und eine gescannte PDF auf einem Board,
 *      das nicht offen ist, werden nach dem Start im Leerlauf ausgelesen und auf dem Gerät abgelegt (IndexedDB) —
 *      der Leser kommt erst nach dem Laden, nicht im Start.
 *   B  FINDEN: Ein Wort von Seite 2 der PDF steht als Treffer mit „Seite 2" und markiertem Ausschnitt da; ohne Umlaute
 *      und mit Tippfehler ebenso; Wörter in beliebiger Folge; Word-Treffer mit Seite 2; Text-Datei „Im Dokument".
 *   C  ÖFFNEN: Klick auf den Treffer öffnet das Board, die Karte aufgeklappt auf Seite 2.
 *   D  GESCANNT: Die Suche nennt die PDF ohne Textebene, ihr Treffer (nach Namen) trägt die Marke „gescannt, kein Text".
 *   E  NEULADEN: Treffer sofort da — der Leser (und pdf.js) wird nicht noch einmal geladen.
 *   F  STAND: Im localStorage-Stand steht nichts vom ausgelesenen Text.
 *   G  EINSTELLUNG: aus → kein Treffer mehr im Inhalt, die Ablage ist leer; wieder an → wird neu ausgelesen.
 *   H  LEISTUNG: 30 Dokumente mit je 250 000 Zeichen — Suche öffnet und antwortet flüssig.
 *   I  „Was ist neu" nennt M549, Einstellungen zeigen den Schalter.
 */
// Läuft aus dem Repository: `node pruefungen/m549-dokumente-suche.mjs` (braucht dist/; anderer Stand: PN_DIST=…)
import { fileURLToPath } from 'node:url';
import { einstBereich } from '../werkzeug/einstellungen-bedienen.mjs';   // M563
import path from 'node:path';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = process.env.PN_DIST ?? path.join(__repo, 'dist');
const BILDER = process.env.PN_BILDER ?? '';
if (BILDER) mkdirSync(BILDER, { recursive: true });
const PORT = 5549 + Number(process.env.PN_PORT_VERSATZ || 0);

let anfragen = [];
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  anfragen.push({ pfad, t: Date.now() });
  let f = join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[extname(f)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};

/* ---------- Mini-PDF mit Textebene (Helvetica, WinAnsi — Umlaute als Latin-1) ---------- */
function pdfMachen(seiten) {
  // seiten: Liste von Zeilen-Listen; null = Seite ohne Text (nur ein Rechteck, wie ein Scan)
  const objekte = [];
  const n = seiten.length;
  objekte[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = seiten.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objekte[2] = `<< /Type /Pages /Kids [${kids}] /Count ${n} >>`;
  objekte[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  seiten.forEach((zeilen, i) => {
    const seiteNr = 4 + i * 2;
    const inhaltNr = seiteNr + 1;
    objekte[seiteNr] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${inhaltNr} 0 R >>`;
    let strom;
    if (!zeilen) strom = '0.6 g 60 500 470 260 re f';
    else {
      strom = 'BT /F1 14 Tf 60 780 Td 18 TL\n' + zeilen.map((z) => `(${z.replace(/[\\()]/g, (c) => `\\${c}`)}) Tj T*`).join('\n') + '\nET';
    }
    objekte[inhaltNr] = { strom: Buffer.from(strom, 'latin1') };
  });
  const teile = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let laenge = teile[0].length;
  const offsets = [];
  for (let i = 1; i < objekte.length; i++) {
    offsets[i] = laenge;
    const o = objekte[i];
    const b = typeof o === 'string'
      ? Buffer.from(`${i} 0 obj\n${o}\nendobj\n`, 'latin1')
      : Buffer.concat([Buffer.from(`${i} 0 obj\n<< /Length ${o.strom.length} >>\nstream\n`, 'latin1'), o.strom, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
    teile.push(b); laenge += b.length;
  }
  const xref = [`xref\n0 ${objekte.length}\n0000000000 65535 f \n`, ...offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
  teile.push(Buffer.from(`${xref}trailer\n<< /Size ${objekte.length} /Root 1 0 R >>\nstartxref\n${laenge}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(teile);
}

/* ---------- Mini-ZIP (Store) und Word-Dokument, wie in m337 ---------- */
const crcTab = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTab[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zipStore(eintraege) {
  const teile = []; const zentral = []; let offset = 0;
  for (const [name, inhalt] of eintraege) {
    const nameB = Buffer.from(name); const daten = Buffer.from(inhalt); const crc = crc32(daten);
    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0); kopf.writeUInt16LE(20, 4);
    kopf.writeUInt32LE(crc, 14); kopf.writeUInt32LE(daten.length, 18); kopf.writeUInt32LE(daten.length, 22); kopf.writeUInt16LE(nameB.length, 26);
    teile.push(kopf, nameB, daten);
    const z = Buffer.alloc(46);
    z.writeUInt32LE(0x02014b50, 0); z.writeUInt16LE(20, 4); z.writeUInt16LE(20, 6);
    z.writeUInt32LE(crc, 16); z.writeUInt32LE(daten.length, 20); z.writeUInt32LE(daten.length, 24); z.writeUInt16LE(nameB.length, 28); z.writeUInt32LE(offset, 42);
    zentral.push(z, nameB);
    offset += 30 + nameB.length + daten.length;
  }
  const zBuf = Buffer.concat(zentral); const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(eintraege.length, 8); ende.writeUInt16LE(eintraege.length, 10);
  ende.writeUInt32LE(zBuf.length, 12); ende.writeUInt32LE(offset, 16);
  return Buffer.concat([...teile, zBuf, ende]);
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const absatz = (t) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
const wordDoc = zipStore([
  ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>`
    + absatz('Projektbericht Gartenbau') + absatz('Der Bericht beginnt auf der ersten Seite.')
    + '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
    + absatz('Bestellung der Zaunpfähle aus Lärchenholz für den Nordhang.')
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>'],
]);

const PDF = pdfMachen([
  ['Jahresbericht 2026', 'Seite eins handelt vom Wetter.'],
  ['Der Quartalsbericht zur Lärmschutzwand liegt vor.', 'Das Übergabeprotokoll folgt im Mai.'],
  ['Seite drei: Anhang mit Zahlen.'],
]);
const SCAN = pdfMachen([null, null]);
const dataUrl = (mime, buf) => `data:${mime};base64,${buf.toString('base64')}`;
const datei = (id, name, mime, buf, x) => ({ id, type: 'file', position: { x, y: 0 }, width: 260, data: { name, mime, size: buf.length, dataUrl: dataUrl(mime, buf) } });
const note = (id, text, x = 0) => ({ id, type: 'note', width: 300, position: { x, y: 0 }, data: { color: 'yellow', blocks: [{ id: `${id}b`, type: 'paragraph', content: text }] } });

const STAND = {
  boards: [
    { id: 'b1', name: 'Start', edges: [], drawings: [], comments: [], nodes: [note('n1', 'Willkommen')] },
    { id: 'b2', name: 'Akten', edges: [], drawings: [], comments: [], nodes: [
      datei('f1', 'jahresbericht.pdf', 'application/pdf', PDF, 0),
      datei('f2', 'bericht.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', wordDoc, 320),
      datei('f3', 'notizen.txt', 'text/plain', Buffer.from('Einkauf\nDas Kassenbuch liegt im Schrank.\n'), 640),
      datei('f4', 'scan-vertrag.pdf', 'application/pdf', SCAN, 960),
    ] },
  ],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1', 'b2'] }] }],
  activeId: 'b1', view: 'board', cardFocus: false, navLinks: false,
};

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
async function kontext(stand) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  await ctx.route((u) => !u.href.startsWith(`http://localhost:${PORT}`) && !u.href.startsWith('data:') && !u.href.startsWith('blob:'), (r) => r.fulfill({ status: 404, body: '' }));
  await ctx.addInitScript((st) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, navLinks: false }));
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
    localStorage.setItem('pixinotes:author', 'Tester');
  }, stand);
  const P = await ctx.newPage();
  P.fehler = [];
  P.on('pageerror', (e) => { P.fehler.push(e.message); console.log('    PAGEERROR:', e.message); });
  P.on('dialog', (d) => d.accept());
  return { ctx, P };
}
/** Wie viele Texte liegen in der Ablage des Geräts? (null = es gibt die Ablage nicht) */
const ablage = (P) => P.evaluate(() => new Promise((ok) => {
  const req = indexedDB.open('pixinotes-dokumenttext');
  req.onupgradeneeded = () => { req.transaction.abort(); ok(null); };
  req.onerror = () => ok(null);
  req.onsuccess = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains('texte')) { db.close(); ok(null); return; }
    const t = db.transaction('texte', 'readonly');
    const g = t.objectStore('texte').getAll();
    const k = t.objectStore('texte').getAllKeys();
    t.oncomplete = () => { db.close(); ok(k.result.map((key, i) => ({ key, seiten: g.result[i].seiten.length, gescannt: !!g.result[i].gescannt }))); };
  };
}));
const warteBis = async (P, f, ms = 30000, takt = 250) => {
  const bis = Date.now() + ms;
  for (;;) { const w = await f(); if (w || Date.now() > bis) return w; await P.waitForTimeout(takt); }
};
async function suche(P, q) {
  if (!(await P.$('.search-box'))) { await P.keyboard.press('Control+k'); await P.waitForSelector('.search-box input'); }
  await P.fill('.search-box input', '');
  await P.fill('.search-box input', q);
  await P.waitForTimeout(150);
  return P.evaluate(() => [...document.querySelectorAll('.search-hit')].map((h) => ({ text: h.textContent, marke: h.querySelector('[data-taste="treffer-im-dokument"]')?.textContent ?? '', mark: [...h.querySelectorAll('mark')].map((m) => m.textContent) })));
}
const schliessen = async (P) => { if (await P.$('.search-box')) await P.keyboard.press('Escape'); await P.waitForTimeout(100); };
const geladen = (name, ab = 0) => anfragen.filter((a) => a.t >= ab && a.pfad.startsWith('/assets/') && a.pfad.split('/').pop().startsWith(`${name}-`));

const { ctx, P } = await kontext(STAND);

// ══ A: Auslesen ═════════════════════════════════════════════
console.log('\n════ A: Auslesen im Leerlauf ════');
anfragen = [];
const t0 = Date.now();
await P.goto(`http://localhost:${PORT}/`);
await P.waitForSelector('.react-flow__node', { state: 'visible' });
await P.waitForLoadState('load');
const tLoad = Date.now();
const vorher = geladen('dokumentTextLesen', t0);
pruefe('A1 Der Leser ist nicht im Start (lädt erst danach im Leerlauf)', vorher.length === 0 || vorher[0].t - tLoad > 2500, vorher.map((a) => a.t - tLoad));
const liste = await warteBis(P, async () => { const l = await ablage(P); return l && l.length >= 4 ? l : null; }, 45000);
pruefe('A2 Alle vier Dokumente liegen ausgelesen auf dem Gerät (IndexedDB)', liste?.length === 4, liste);
const f1 = liste?.find((e) => e.key === 'f1'); const f2 = liste?.find((e) => e.key === 'f2'); const f4 = liste?.find((e) => e.key === 'f4');
pruefe('A3 PDF mit drei Seiten, Word mit zwei Seiten', f1?.seiten === 3 && f2?.seiten === 2, { f1, f2 });
pruefe('A4 Die PDF ohne Textebene ist als gescannt vermerkt', f4?.gescannt === true && f4.seiten === 0, f4);
const lesen = geladen('dokumentTextLesen', t0);
pruefe('A5 Der Leser kam nach dem Laden der Seite', lesen.length > 0 && lesen[0].t >= tLoad, lesen.map((a) => a.t - tLoad));

// ══ B: Finden ═══════════════════════════════════════════════
console.log('\n════ B: Finden ════');
let h = await suche(P, 'Lärmschutzwand');
let pdfHit = h.find((x) => /jahresbericht\.pdf/.test(x.text));
pruefe('B1 Ein Wort von Seite 2 der PDF wird gefunden – mit „Seite 2"', pdfHit?.marke === 'Seite 2', h);
pruefe('B2 Der Ausschnitt zeigt die Stelle, das Wort ist markiert', /Quartalsbericht zur Lärmschutzwand/.test(pdfHit?.text ?? '') && (pdfHit?.mark ?? []).some((m) => /Lärmschutzwand/.test(m)), pdfHit);
pruefe('B3 Der Treffer nennt das Board', /Akten/.test(pdfHit?.text ?? ''), pdfHit);
h = await suche(P, 'larmschutzwand');
pruefe('B4 Ohne Umlaut gefunden („larmschutzwand")', h.some((x) => /jahresbericht/.test(x.text) && x.marke === 'Seite 2'), h);
h = await suche(P, 'Lärmschutzwnd');
pruefe('B5 Mit Tippfehler gefunden („Lärmschutzwnd")', h.some((x) => /jahresbericht/.test(x.text) && x.marke === 'Seite 2'), h);
h = await suche(P, 'übergabeprotokoll quartalsbericht');
pruefe('B6 Mehrere Wörter in beliebiger Folge (beide auf Seite 2)', h.some((x) => /jahresbericht/.test(x.text) && x.marke === 'Seite 2'), h);
h = await suche(P, 'Zaunpfahle');
pruefe('B7 Word-Dokument: Treffer auf Seite 2', h.some((x) => /bericht\.docx/.test(x.text) && x.marke === 'Seite 2' && /Lärchenholz/.test(x.text)), h);
h = await suche(P, 'Kassenbuch');
pruefe('B8 Text-Datei: Treffer „Im Dokument"', h.some((x) => /notizen\.txt/.test(x.text) && x.marke === 'Im Dokument'), h);
h = await suche(P, 'jahresbericht');
pruefe('B9 Treffer im Dateinamen tragen keine Inhalts-Marke', h.some((x) => /jahresbericht\.pdf/.test(x.text) && !x.marke), h);
const fuss = await P.textContent('.search-footer');
pruefe('B10 Der Fuß der Suche sagt, dass sie im Inhalt von Dokumenten sucht', /Inhalt von PDFs/.test(fuss ?? ''), fuss);

// ══ D: Gescannt ═════════════════════════════════════════════
console.log('\n════ D: Gescannte PDF ════');
h = await suche(P, 'vertrag');
const hinweis = await P.$eval('[data-taste="gescannte-pdfs"]', (e) => e.textContent).catch(() => '');
pruefe('D1 Die Suche nennt die gescannte PDF ohne Textebene', /1 gescannte PDF/.test(hinweis) && /scan-vertrag\.pdf/.test(hinweis), hinweis);
pruefe('D2 Ihr Treffer (nach Namen) trägt die Marke „gescannt, kein Text"', h.some((x) => /scan-vertrag/.test(x.text) && /gescannt, kein Text/.test(x.text)), h);
if (BILDER) {
  await suche(P, 'Lärmschutzwand');
  await P.screenshot({ path: join(BILDER, 'm549-suche-pdf-treffer.png') });
}

// ══ C: Öffnen ═══════════════════════════════════════════════
console.log('\n════ C: Klick öffnet die Seite ════');
await suche(P, 'Lärmschutzwand');
await P.click('.search-hit:has([data-taste="treffer-im-dokument"])');
const offen = await warteBis(P, () => P.evaluate(() => {
  const k = document.querySelector('.react-flow__node[data-id="f1"]');
  const s = k?.querySelector('.pdf-seite');
  return s && k.querySelector('.pdf-seite canvas')?.width > 0 ? { seite: s.getAttribute('data-seite'), nr: k.querySelector('.pdf-seite-nr')?.value } : null;
}), 20000);
pruefe('C1 Klick öffnet das Board mit der Karte aufgeklappt', !!offen, offen);
pruefe('C2 … auf Seite 2', offen?.seite === '2' && offen?.nr === '2', offen);
// Schon offen auf Seite 2: ein Treffer von Seite 1 blättert dorthin
await suche(P, 'Wetter');
await P.click('.search-hit:has([data-taste="treffer-im-dokument"])');
const blaettert = await warteBis(P, () => P.evaluate(() => document.querySelector('.react-flow__node[data-id="f1"] .pdf-seite')?.getAttribute('data-seite') === '1'), 10000);
pruefe('C3 Eine schon offene Karte blättert zur Seite des Treffers (Seite 1)', blaettert);

// ══ F: Stand ════════════════════════════════════════════════
console.log('\n════ F: localStorage-Stand ════');
const stand = await P.evaluate(() => localStorage.getItem('pixinotes-board') ?? '');
pruefe('F1 Der ausgelesene Text steht nicht im localStorage-Stand', !/Quartalsbericht|Kassenbuch|Zaunpf/.test(stand), stand.length);

// ══ E: Neuladen ═════════════════════════════════════════════
console.log('\n════ E: Neuladen ohne erneutes Auslesen ════');
// Zurück auf das Board ohne Dokumente — sonst lädt die Vorschau der PDF-Karte pdf.js ohnehin
await suche(P, 'Start');
await P.click('.search-cmds button[title="Board öffnen"]:has-text("Start")');
await warteBis(P, () => P.evaluate(() => !!document.querySelector('.react-flow__node[data-id="n1"]') && !document.querySelector('.react-flow__node[data-id="f1"]')), 10000);
await P.waitForTimeout(1500);   // der Stand ist gespeichert
anfragen = [];
const tNeu = Date.now();
await P.reload();
await P.waitForSelector('.react-flow__node', { state: 'visible' });
await P.waitForTimeout(400);
h = await suche(P, 'Lärmschutzwand');
pruefe('E1 Nach dem Neuladen ist der Treffer sofort da', h.some((x) => /jahresbericht/.test(x.text) && x.marke === 'Seite 2'), h);
await schliessen(P);
await P.waitForTimeout(8000);   // der Wächter läuft nach gut 4,5 s — er findet nichts zu tun
pruefe('E2 Der Leser wird nicht noch einmal geladen', geladen('dokumentTextLesen', tNeu).length === 0, geladen('dokumentTextLesen', tNeu));
console.log('    offen nach dem Neuladen:', await P.evaluate(() => [...document.querySelectorAll('.react-flow__node')].map((n) => n.getAttribute('data-id')).join(',')));
pruefe('E3 pdf.js wird nicht geladen', anfragen.filter((a) => /\/assets\/(pdf|pdf\.worker)[^/]*\.js$/.test(a.pfad)).length === 0, anfragen.map((a) => a.pfad).filter((p) => p.includes('pdf')));

// ══ G: Einstellung ══════════════════════════════════════════
console.log('\n════ G: Einstellung aus/an ════');
await P.locator('button[title^="Einstellungen"]').first().click();
await P.waitForTimeout(600);
await einstBereich(P, 'suche');   // M563: Bereich „Suche"; M564: ein gemeinsamer Schalter mit „Text in Bildern"
await P.waitForSelector('input[data-taste="inhalt-suche-an"]', { state: 'attached', timeout: 10000 });
const schalter = await P.$eval('input[data-taste="inhalt-suche-an"]', (e) => e.checked);
pruefe('G1 Einstellungen → Suche: „Bilder und Dokumente durchsuchen" ist an (Vorgabe; M564: ein Schalter für beides)', schalter === true);
await P.$eval('input[data-taste="inhalt-suche-an"]', (e) => e.scrollIntoView({ block: 'center' }));
if (BILDER) {
  const box = await P.$eval('input[data-taste="inhalt-suche-an"]', (e) => { const s = e.closest('.einst-bereich'); const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await P.screenshot({ path: join(BILDER, 'm549-einstellung.png'), clip: { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 10), width: box.width + 20, height: box.height + 20 } });
}
await P.click('input[data-taste="inhalt-suche-an"]');
const leer = await warteBis(P, async () => { const l = await ablage(P); return l && l.length === 0; }, 8000);
pruefe('G2 Aus: die Ablage ist leer', leer, await ablage(P));
await P.keyboard.press('Escape');
await P.waitForTimeout(300);
h = await suche(P, 'Lärmschutzwand');
pruefe('G3 Aus: kein Treffer im Inhalt mehr', !h.some((x) => x.marke), h);
await schliessen(P);
await P.evaluate(() => localStorage.setItem('pixinotes-dokumentsuche', 'an'));
await P.reload();
await P.waitForSelector('.react-flow__node', { state: 'visible' });
const wieder = await warteBis(P, async () => { const l = await ablage(P); return l && l.length >= 4; }, 45000);
pruefe('G4 Wieder an: die Dokumente werden neu ausgelesen', wieder);
h = await suche(P, 'Lärmschutzwand');
pruefe('G5 … und wieder gefunden', h.some((x) => x.marke === 'Seite 2'), h);
await schliessen(P);
pruefe('G6 Keine Fehler auf der Seite', P.fehler.length === 0, P.fehler);
await ctx.close();

// ══ H: Leistung ═════════════════════════════════════════════
console.log('\n════ H: Leistung mit vielen großen Dokumenten ════');
{
  const streuwert = (s) => { let x = 5381; const schritt = Math.max(1, Math.floor(s.length / 4096)); for (let i = 0; i < s.length; i += schritt) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return `${s.length.toString(36)}-${x.toString(36)}`; };
  const ANZ = 30;
  const nodes = [];
  for (let i = 0; i < ANZ; i++) nodes.push({ id: `g${i}`, type: 'file', position: { x: (i % 6) * 300, y: Math.floor(i / 6) * 200 }, width: 260, data: { name: `akte-${i}.pdf`, mime: 'application/pdf', size: 1000 + i } });
  const stand = { ...STAND, boards: [STAND.boards[0], { id: 'b3', name: 'Archiv', edges: [], drawings: [], comments: [], nodes }], spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1', 'b3'] }] }] };
  const { ctx: c2, P: Q } = await kontext(stand);
  await Q.goto(`http://localhost:${PORT}/`);
  await Q.waitForSelector('.react-flow__node', { state: 'visible' });
  const eintraege = nodes.map((n, i) => ({ key: n.id, fp: `datei-${n.data.size}-${streuwert(n.data.name)}`, i }));
  await Q.evaluate((liste) => new Promise((ok, fehler) => {
    const worte = ['Vertrag', 'Rechnung', 'Gärtnerei', 'Bewässerung', 'Lieferschein', 'Pflanzplan', 'Böschung', 'Angebot', 'Kostenstelle', 'Aufmaß'];
    const req = indexedDB.open('pixinotes-dokumenttext', 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('texte')) req.result.createObjectStore('texte'); };
    req.onerror = () => fehler(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const t = db.transaction('texte', 'readwrite');
      for (const e of liste) {
        const seiten = [];
        for (let s = 0; s < 100; s++) {
          let txt = '';
          for (let w = 0; txt.length < 2500; w++) txt += `${worte[(w * 7 + s + e.i) % worte.length]} ${(w * 13 + s) % 997} `;
          seiten.push(txt);
        }
        if (e.i === 17) seiten[63] += ' Sonderfall Zierquittenhecke am Ende.';
        t.objectStore('texte').put({ fp: e.fp, seiten, nummern: true, am: Date.now() }, e.key);
      }
      t.oncomplete = () => { db.close(); ok(); };
      t.onerror = () => fehler(t.error);
    };
  }), eintraege);
  await Q.reload();
  await Q.waitForSelector('.react-flow__node', { state: 'visible' });
  await Q.waitForTimeout(500);
  const messe = (q) => Q.evaluate((q) => new Promise((ok) => {
    const feld = document.querySelector('.search-box input');
    const setze = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const ab = performance.now();
    setze.call(feld, q);
    feld.dispatchEvent(new Event('input', { bubbles: true }));
    const warte = () => {
      const hits = [...document.querySelectorAll('.search-hit')];
      if (hits.length && hits.some((x) => x.textContent.includes(q.split(' ')[0].slice(0, 4)) || x.querySelector('[data-taste="treffer-im-dokument"]'))) {
        ok({ ms: performance.now() - ab, hits: hits.map((x) => x.textContent) });
      } else if (performance.now() - ab > 15000) ok({ ms: 99999, hits: hits.map((x) => x.textContent) });
      else requestAnimationFrame(warte);
    };
    requestAnimationFrame(warte);
  }), q);
  const ab = Date.now();
  await Q.keyboard.press('Control+k');
  await Q.waitForSelector('.search-box input');
  // Erstes Öffnen: Texte aus der Ablage holen und den Index bauen
  const bereit = await warteBis(Q, () => Q.evaluate(() => [...document.querySelectorAll('.search-footer')].length > 0), 10000, 50);
  const r1 = await messe('Zierquittenhecke');
  const erstes = Date.now() - ab;
  console.log(`    erstes Öffnen bis Treffer: ${erstes} ms, Suche ${Math.round(r1.ms)} ms`);
  pruefe('H1 30 Dokumente × 250 000 Zeichen: das seltene Wort auf Seite 64 wird gefunden', bereit && r1.hits.some((x) => /akte-17\.pdf/.test(x) && /Seite 64/.test(x)), r1.hits.slice(0, 3));
  pruefe('H2 … erstes Öffnen bis zum Treffer unter 4 s', erstes < 4000, erstes);
  const zeiten = [];
  for (const q of ['Bewässerung', 'Böschung Aufmaß', 'Pflanzpln', 'Kostenstelle 42', 'Zierquitten']) zeiten.push((await messe(q)).ms);
  console.log(`    Suchzeiten: ${zeiten.map((z) => Math.round(z)).join(', ')} ms`);
  pruefe('H3 Jede weitere Eingabe antwortet unter 600 ms', Math.max(...zeiten) < 600, zeiten.map(Math.round));
  pruefe('H4 Der Index nimmt nichts in den localStorage-Stand', !(await Q.evaluate(() => (localStorage.getItem('pixinotes-board') ?? '').includes('Zierquitten'))));
  await c2.close();
}

// ══ I: Hilfe ════════════════════════════════════════════════
console.log('\n════ I: Hilfe ════');
{
  // Die Hilfe-Texte stehen im gebauten Stand (nachgeladener Teil der Hilfe)
  const js = readdirSync(join(DIST, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(DIST, 'assets', f), 'utf8')).join('\n');
  pruefe('I1 „Was ist neu" nennt M549 auf Deutsch und Englisch', js.includes('Inhalte von Dokumenten in der Suche (M549)') && js.includes('Document contents in search (M549)'));
  pruefe('I2 Meilenstein-Notiz vorhanden', existsSync(path.join(__repo, 'docs/meilensteine/M549-dokumente-suche.md')));
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
