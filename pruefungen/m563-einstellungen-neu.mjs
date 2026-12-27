/**
 * M563 — Einstellungen neu: ein Blatt aus aufklappbaren Bereichen, EIN Zeilenmuster, vier Schalter weniger.
 *
 *   A  Aufbau: neun Bereiche; beim Öffnen ist nur „Aussehen" aufgeklappt. Jeder Kopf ist ein Knopf
 *      (aria-expanded, aria-controls → Bereich mit role=region), klappt mit Maus und Tastatur auf und zu, ohne
 *      dass er oder das Fenster springt; die Sitzung merkt sich, was offen war.
 *   B  Ein Muster: gleiche linke Kante aller Zeilen, gleiche Höhe aller Zeilen ohne Erklärsatz, genau drei Arten
 *      von Bedienelementen (Schalter, Segment, Auswahlfeld) mit Namen für Vorleser; keine Bausteine von früher.
 *   C  Jede beibehaltene Option ist da und wirkt (Stichproben je Bereich); Formulare folgen „Statuszeile + ein
 *      Knopf, Felder erst nach dem Klick" (Synchronisation, KI, Konten).
 *   D  Die vier entfernten Schalter gibt es nicht mehr, ihr Verhalten ist fest: das Rad verschiebt und Strg+Rad
 *      zoomt (auch mit alter Vorliebe „Rad zoomt"), Finger-Gesten sind an (auch mit alter Vorliebe „aus"),
 *      Eingehendes wartet im Eingang (auch mit alter Einstellung „aus"), kein Konfetti (auch mit alter Vorliebe „an").
 *   E  Verweise von außen (auch die früheren Reiter-Namen) klappen genau ihren Bereich auf und rollen dorthin.
 *   F  Suche: das Feld oben zeigt nur passende Bereiche, aufgeklappt, der Treffer ist markiert.
 *   G  Telefon (390 px): kein waagrechtes Rollen, Bedienelemente bleiben im Fenster.
 *   H  Weniger Text: Wörter beim Öffnen und je Bereich gegenüber dem Stand vor M563.
 *   I  Farben und Fokus: Schrift ≥ 4,5:1, Ränder und Fokusringe ≥ 3:1 — hell und dunkel, in allen drei Designs.
 *   J  „Was ist neu" nennt M563; die Einstellungen stecken weiter in einem nachgeladenen Paket.
 */
// Läuft aus dem Repository: `node pruefungen/m563-einstellungen-neu.mjs`
// Voraussetzung: `npm run build` und ein Chromium (PW_CHROMIUM).
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { BEREICHE, einstBereich, einstOeffnen, kiFormular, syncWeg, zeilenNamen } from '../werkzeug/einstellungen-bedienen.mjs';
import { fokusScan, kontrastScan, randScan } from '../werkzeug/kontrast-pruefen.mjs';

const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
const DIST = path.join(__repo, 'dist');
const PORT = 5563 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  let f = join(DIST, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0].slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  r.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' }[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));
let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${typeof info === 'string' ? info : JSON.stringify(info)}`); }
};
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

const stand = {
  boards: [{ id: 'b1', name: 'Planung', edges: [], drawings: [], comments: [], nodes: [
    { id: 'n1', type: 'note', width: 240, position: { x: 60, y: 60 }, data: { color: 'yellow', blocks: [{ type: 'paragraph', content: 'Antrag prüfen' }] } },
    { id: 'n3', type: 'note', width: 300, height: 160, autoFit: false, position: { x: 60, y: 420 }, data: { color: 'mint', blocks: [{ id: 'h1', type: 'checkListItem', props: { checked: false }, content: 'Letzter Haken' }] } },
  ] }],
  spaces: [{ id: 's1', name: 'Arbeit', projects: [{ id: 'p1', name: 'Allgemein', boardIds: ['b1'] }, { id: 'p2', name: 'Privat', boardIds: [] }] }],
  activeId: 'b1', view: 'board',
};
async function seite({ vorlieben = null, breite = 1440, hoehe = 900, telefon = false, eingangAus = false, beruehrung = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: breite, height: hoehe }, deviceScaleFactor: 1, acceptDownloads: true, hasTouch: telefon || beruehrung, isMobile: telefon });
  await ctx.addInitScript(({ st, v, eingangAus }) => {
    if (localStorage.getItem('pixinotes-board')) return;
    localStorage.setItem('pixinotes-onboarded', '1');
    if (v) localStorage.setItem('pixinotes-einstellungen', JSON.stringify({ schliff: 2, ...v }));
    if (eingangAus) localStorage.setItem('pixinotes-eingang-sammeln', '0');   // die Einstellung von vor M563
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: st }));
  }, { st: stand, v: vorlieben, eingangAus });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => { bad += 1; console.log('    PAGEERROR:', e.message); });
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForSelector('.react-flow__node[data-id="n1"]', { timeout: 20000 });
  await P.waitForTimeout(800);
  return { ctx, P };
}
const vorlieben = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-einstellungen') ?? '{}'));
const zustand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);
const offene = (P) => P.locator('.einst-kopf[aria-expanded="true"]').evaluateAll((ks) => ks.map((k) => k.id.replace('einst-kopf-', '')));
async function warteBis(P, fn, ms = 8000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) { if (await fn()) return true; await P.waitForTimeout(150); }
  return fn();
}
/** Einstellungen über das Ereignis öffnen (wie ein Verweis von außen) */
const verweis = (P, bereich) => P.evaluate((b) => window.dispatchEvent(new CustomEvent('pixinotes:einstellungen', { detail: { bereich: b } })), bereich);
const schliessen = async (P) => { await P.keyboard.press('Escape'); await P.waitForSelector('.einst', { state: 'detached' }); };

// ══ A: Aufbau ═══════════════════════════════════════════════════════
console.log('════ A: Aufbau – aufklappbare Bereiche ════');
{
  const { ctx, P } = await seite();
  await einstOeffnen(P);
  const titel = await P.locator('.einst-kopf-titel').allTextContents();
  pruefe('A1 neun Bereiche in fester Reihenfolge', titel.join('|') === 'Aussehen|Board|Schreiben & Stift|Suche|KI|Synchronisation|Konten & Kalender|Sichern & Export|Zurücksetzen', titel.join('|'));
  pruefe('A2 beim Öffnen ist genau ein Bereich aufgeklappt: Aussehen', (await offene(P)).join(',') === 'aussehen', (await offene(P)).join(','));
  const aria = await P.evaluate(() => [...document.querySelectorAll('.einst-kopf')].map((k) => {
    const ziel = document.getElementById(k.getAttribute('aria-controls') ?? '');
    return k.tagName === 'BUTTON' && ['true', 'false'].includes(k.getAttribute('aria-expanded')) && !!ziel && ziel.getAttribute('role') === 'region'
      && ziel.getAttribute('aria-labelledby') === k.id && (k.getAttribute('aria-expanded') === 'true') === !ziel.hidden && k.closest('h3') !== null;
  }));
  pruefe('A3 jeder Kopf ist ein Knopf in einer Überschrift mit aria-expanded und aria-controls auf seinen Bereich (role=region)', aria.length === 9 && aria.every(Boolean), aria);
  pruefe('A4 jede Kopfzeile zeigt rechts ihren Stand (außer „Zurücksetzen")', (await P.locator('.einst-kopf-stand').count()) === 8
    && /System · Klassisch/.test(await P.locator('#einst-kopf-aussehen .einst-kopf-stand').innerText())
    && /Nicht verbunden/.test(await P.locator('#einst-kopf-sync .einst-kopf-stand').innerText())
    && /Aus/.test(await P.locator('#einst-kopf-ki .einst-kopf-stand').innerText()), await P.locator('.einst-kopf-stand').allTextContents());

  // Auf- und zuklappen: der Kopf und das Fenster bleiben, wo sie sind
  const fenster = () => P.locator('.einst').boundingBox();
  // M564: erst messen, wenn das Fenster steht — unter Last fiel die Messung sonst in den Ausklang des Einblendens
  // (y 73,002 statt 72) und A6 war zu Unrecht rot. Die Grenze (< 1 px) bleibt.
  let f0 = await fenster();
  for (let i = 0; i < 25; i += 1) { await P.waitForTimeout(60); const f = await fenster(); const still = Math.abs(f.y - f0.y) < 0.01 && Math.abs(f.height - f0.height) < 0.01; f0 = f; if (still) break; }
  const sprung = [];
  for (const id of BEREICHE) {
    const kopf = P.locator(`#einst-kopf-${id}`);
    await kopf.scrollIntoViewIfNeeded();
    const war = (await kopf.getAttribute('aria-expanded')) === 'true';
    const y0 = (await kopf.boundingBox()).y;
    await kopf.click();
    const y1 = (await kopf.boundingBox()).y;
    const dann = (await kopf.getAttribute('aria-expanded')) === 'true';
    const inhalt = await P.locator(`#einst-inhalt-${id}`).evaluate((el) => ({ hidden: el.hidden, hoehe: el.getBoundingClientRect().height, zeilen: el.querySelectorAll('.einst-zeile').length }));
    await kopf.click();
    const y2 = (await kopf.boundingBox()).y;
    const zurueck = (await kopf.getAttribute('aria-expanded')) === 'true';
    if (dann === war || zurueck !== war || Math.abs(y1 - y0) > 1 || Math.abs(y2 - y0) > 1 || (dann ? (inhalt.hidden || inhalt.hoehe < 40 || inhalt.zeilen < 1) : !inhalt.hidden)) sprung.push({ id, war, dann, zurueck, y0, y1, y2, inhalt });
  }
  pruefe('A5 jeder Bereich klappt auf und zu; sein Kopf springt dabei nicht (≤ 1 px)', sprung.length === 0, sprung);
  const f1 = await fenster();
  pruefe('A6 das Fenster behält Größe und Lage beim Auf- und Zuklappen', Math.abs(f0.height - f1.height) < 1 && Math.abs(f0.y - f1.y) < 1 && Math.abs(f0.width - f1.width) < 1, { f0, f1 });

  // Tastatur
  await P.locator('#einst-kopf-board').focus();
  await P.keyboard.press('Enter');
  const mitEnter = (await offene(P)).includes('board');
  await P.keyboard.press('Space');
  const mitLeer = !(await offene(P)).includes('board');
  pruefe('A7 Eingabe und Leertaste auf dem Kopf klappen auf und zu', mitEnter && mitLeer, { mitEnter, mitLeer });
  await P.keyboard.press('Enter');
  await P.keyboard.press('Tab');
  const imBereich = await P.evaluate(() => !!document.activeElement?.closest('#einst-inhalt-board'));
  pruefe('A8 Tab führt vom Kopf in den aufgeklappten Bereich', imBereich, await P.evaluate(() => document.activeElement?.outerHTML.slice(0, 120)));
  // Sitzung merkt sich den Zustand
  await schliessen(P);
  await einstOeffnen(P);
  pruefe('A9 nach Schließen und Öffnen sind dieselben Bereiche offen (Aussehen, Board)', (await offene(P)).join(',') === 'aussehen,board', (await offene(P)).join(','));
  await P.locator('.einst').screenshot({ path: `${SD}/m563-a-aufbau.png` });
  await ctx.close();
}

// ══ B: Ein Zeilenmuster ════════════════════════════════════════════
console.log('\n════ B: Ein Zeilenmuster, drei Bedienelemente ════');
{
  const { ctx, P } = await seite();
  await einstOeffnen(P, ...BEREICHE);
  const m = await P.evaluate(() => {
    const body = document.querySelector('.einst-liste');
    const zeilen = [...document.querySelectorAll('.einst-inhalt .einst-zeile')].filter((z) => !z.closest('.einst-formular, .einst-mehr'));
    const links = zeilen.map((z) => Math.round(z.querySelector('.einst-name').getBoundingClientRect().left - body.getBoundingClientRect().left));
    const rechts = zeilen.filter((z) => z.querySelector('.einst-wert')).map((z) => Math.round(body.getBoundingClientRect().right - z.querySelector('.einst-wert').getBoundingClientRect().right));
    const ohneSatz = zeilen.filter((z) => !z.querySelector('.einst-hinweis')).map((z) => Math.round(z.getBoundingClientRect().height));
    const mitSatz = zeilen.filter((z) => z.querySelector('.einst-hinweis')).map((z) => Math.round(z.getBoundingClientRect().height));
    const titelLinks = [...document.querySelectorAll('.einst-kopf-titel')].map((t) => Math.round(t.getBoundingClientRect().left - body.getBoundingClientRect().left));
    return { n: zeilen.length, links: [...new Set(links)], rechts: [...new Set(rechts)], ohneSatz: [...new Set(ohneSatz)], minMitSatz: Math.min(...mitSatz), titelLinks: [...new Set(titelLinks)] };
  });
  // M564: drei Zeilen weniger (Bewegung beim Ziehen, Pfeilschatten, ein Such-Schalter statt zwei) – 23 statt 26
  pruefe(`B1 alle ${m.n} Zeilen beginnen an derselben linken Kante – bündig mit den Titeln der Bereiche`, m.n >= 22 && m.links.length === 1 && m.titelLinks.length === 1 && m.links[0] === m.titelLinks[0], m);
  pruefe('B2 … und enden an derselben rechten Kante', m.rechts.length === 1, m.rechts);
  pruefe('B3 Zeilen ohne Erklärsatz sind alle gleich hoch; mit Satz nie niedriger', m.ohneSatz.length === 1 && m.minMitSatz >= m.ohneSatz[0], m);
  const arten = await P.evaluate(() => {
    const inhalt = [...document.querySelectorAll('.einst-inhalt')];
    const q = (s) => inhalt.flatMap((el) => [...el.querySelectorAll(s)]);
    return {
      schalter: q('input[type="checkbox"]').length, schalterOhneRolle: q('input[type="checkbox"]:not([role="switch"])').length,
      segmente: q('.seg').length, segOhneGruppe: q('.seg:not([role="group"])').length, segOhneName: q('.seg').filter((s) => !document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent.trim()).length,
      segKnopfOhnePressed: q('.seg button:not([aria-pressed])').length,
      auswahl: q('select').length, auswahlFremd: q('select:not(.einst-auswahl)').length,
      schalterOhneName: q('input[role="switch"]').filter((s) => !document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent.trim()).length,
      felderOhneName: q('input.einst-feld, select.einst-auswahl').filter((s) => !document.getElementById(s.getAttribute('aria-labelledby') ?? '')?.textContent.trim()).length,
      radio: q('input[type="radio"], input[type="range"]').length,
      knopfFremd: q('button').filter((b) => !b.matches('.einst-knopf, .seg button, .accent-swatch, .modell-zeile, .on-book-name')).length,
      frueher: document.querySelectorAll('.einst .modal-row, .einst .modal-row-check, .einst .modal-hint, .einst .modal-note, .einst .modal-buttons, .einst .modal-section, .einst .modal-details, .einst .modal-tabs').length,
    };
  });
  // M564: drei Schalter weniger (siehe B1) – sieben statt zehn
  pruefe('B4 an/aus ist immer ein Schalter (role=switch) mit Namen', arten.schalter >= 7 && arten.schalterOhneRolle === 0 && arten.schalterOhneName === 0, arten);
  pruefe('B5 Alternativen sind Segmente (role=group, benannt, aria-pressed) oder ein Auswahlfeld – sonst nichts', arten.segmente >= 5 && arten.segOhneGruppe === 0 && arten.segOhneName === 0 && arten.segKnopfOhnePressed === 0 && arten.auswahl >= 1 && arten.auswahlFremd === 0 && arten.radio === 0 && arten.felderOhneName === 0, arten);
  pruefe('B6 ein Knopf-Stil; keine Bausteine von früher (modal-row, modal-hint, modal-note, Reiter)', arten.knopfFremd === 0 && arten.frueher === 0, arten);
  // der kleine Aufklapper: höchstens zwei Ebenen
  const tief = await P.evaluate(() => { document.querySelectorAll('.einst details').forEach((d) => { d.open = true; }); return document.querySelectorAll('.einst details details').length; });
  pruefe('B7 Aufklapper in Aufklappern gibt es nicht (höchstens zwei Ebenen)', tief === 0, String(tief));
  await ctx.close();
}

// ══ C: Optionen wirken ═════════════════════════════════════════════
console.log('\n════ C: Jede Option ist da und wirkt ════');
{
  const { ctx, P } = await seite();
  await einstOeffnen(P, 'aussehen', 'board', 'schreiben', 'suche');
  const alle = [];
  for (const b of ['aussehen', 'board', 'schreiben', 'suche']) alle.push(...await zeilenNamen(P, b));
  // M564: „Bewegung beim Ziehen" und „Pfeilschatten" sind entfallen, „Text in Bildern" + „Inhalte von Dokumenten" sind ein
  // Schalter; „Handschrift online erkennen" steht nur da, wenn der Browser Schrift nicht selbst erkennt (hier: nicht)
  const selbst = await P.evaluate(() => typeof navigator.createHandwritingRecognizer === 'function');
  pruefe(`C0 Aussehen · Board · Schreiben & Stift · Suche: alle ${selbst ? 14 : 15} Zeilen (M614: „Weg hervorheben", M619: „Als App installieren")`, alle.join('|') === ['Erscheinungsbild|Design|Akzentfarbe|Anzeigegröße|Besser lesbar|Sprache|Als App installieren|Hintergrund|Einrasten|Weg hervorheben|Rechtschreibung prüfen|Handschrift vorschlagen', ...(selbst ? [] : ['Handschrift online erkennen']), 'Gehirn|Bilder und Dokumente durchsuchen'].join('|'), alle.join('|'));
  const html = (name) => P.evaluate((n) => document.documentElement.dataset[n], name);

  await P.locator('[data-taste="erscheinungsbild"] button', { hasText: 'Dunkel' }).click();
  pruefe('C1 Erscheinungsbild „Dunkel" färbt die App dunkel und steht im Kopf', (await html('theme')) === 'dark' && /Dunkel/.test(await P.locator('#einst-kopf-aussehen .einst-kopf-stand').innerText()));
  await P.locator('[data-taste="erscheinungsbild"] button', { hasText: 'Hell' }).click();
  await P.locator('[data-design-wahl="agency"]').click();
  const agency = (await html('design')) === 'agency' && (await P.locator('.akzent-agency').count()) === 1;
  await P.locator('[data-design-wahl="pixel"]').click();
  const pixel = (await html('design')) === 'pixel' && (await P.locator('.akzent-pixel').count()) === 1;
  await P.locator('[data-design-wahl="klassisch"]').click();
  pruefe('C2 Design: Agency und pix·el schalten um und bringen ihre Farbe mit; Klassisch zeigt wieder fünf Akzentfarben', agency && pixel && (await P.locator('.accent-swatch').count()) === 5, { agency, pixel });
  await P.locator('.accent-swatch[aria-label="Akzentfarbe Grün"]').click();
  pruefe('C3 Akzentfarbe „Grün" gilt', (await html('accent')) === 'gruen', await html('accent'));
  await P.locator('select[data-taste="anzeige"]').selectOption({ label: '130 %' });
  await P.waitForTimeout(300);
  pruefe('C4 Anzeigegröße 130 % (Auswahlfeld) vergrößert die App', Math.abs((await vorlieben(P)).anzeige - 1.3) < 0.01 && (await P.locator('select[data-taste="anzeige"] option').count()) === 5, (await vorlieben(P)).anzeige);
  await P.locator('select[data-taste="anzeige"]').selectOption({ label: '100 %' });
  pruefe('C5 Sprache: Umschalter Deutsch · English, Deutsch gewählt', (await P.locator('[data-taste="sprache"] button').allTextContents()).join(',') === 'Deutsch,English' && (await P.locator('[data-sprache-wahl="de"]').getAttribute('aria-pressed')) === 'true');

  await P.locator('[data-board-muster="linien"]').click();
  await P.waitForTimeout(300);
  pruefe('C6 Hintergrund „Linien" gilt und steht im Kopf', (await vorlieben(P)).boardMuster === 'linien' && /Linien/.test(await P.locator('#einst-kopf-board .einst-kopf-stand').innerText()), (await vorlieben(P)).boardMuster);
  await P.locator('[data-einrasten="raster"]').click(); await P.waitForTimeout(200);
  const raster = (await vorlieben(P)).gridSnap === true;
  await P.locator('[data-einrasten="aus"]').click(); await P.waitForTimeout(200);
  let v = await vorlieben(P);
  pruefe('C7 Einrasten: „Raster" schaltet den Raster-Fang, „Aus" auch die Fanglinien ab', raster && v.gridSnap === false && v.fangLinien === false, { raster, g: v.gridSnap, f: v.fangLinien });
  await P.locator('[data-einrasten="fang"]').click();
  await P.waitForTimeout(300);
  v = await vorlieben(P);
  // M564: beides ist fest – die Bewegung folgt dem System, der Pfeilschatten ist immer an (Wirkung: Reihen m564, m481, m432)
  pruefe('C8 „Bewegung beim Ziehen" und „Pfeilschatten" sind keine Schalter mehr; Vorlieben und Stand kennen sie nicht (M564)',
    (await P.locator('[data-taste="zieh-bewegung"], [data-taste="pfeil-schatten"]').count()) === 0 && !('ziehBewegung' in v) && !('pfeilSchatten' in (await zustand(P))) && (await P.locator('.board-wrap[data-zieh]').count()) === 1, { v: Object.keys(v).join(','), p: (await zustand(P)).pfeilSchatten });

  await P.locator('input[data-taste="rechtschreibung"]').uncheck();
  pruefe('C9 „Rechtschreibung prüfen" (bei Schreiben & Stift) schaltet ab und steht im Kopf', (await P.evaluate(() => localStorage.getItem('pixinotes-rechtschreibung'))) === '0' && await warteBis(P, async () => /aus/.test(await P.locator('#einst-kopf-schreiben .einst-kopf-stand').innerText())));
  await P.locator('input[data-taste="handschrift-online"]').check();
  await P.locator('input[data-taste="handschrift-auto"]').uncheck();
  await P.waitForTimeout(300);
  v = await vorlieben(P);
  pruefe('C10 Handschrift: „online erkennen" (nur, weil dieser Browser Schrift nicht selbst erkennt – M564) und „vorschlagen" sind Schalter und wirken; kein Schalter für die KI-Verbesserung',
    (await P.locator('[data-taste="handschrift-ki"]').count()) === 0 && v.handschriftOnline === true && v.handschriftAuto === false, { o: v.handschriftOnline, a: v.handschriftAuto });

  // M564: ein Schalter für beides – er schreibt beide alten Schlüssel
  const kopfAn = /Bilder und Dokumente/.test(await P.locator('#einst-kopf-suche .einst-kopf-stand').innerText());
  await P.locator('input[data-taste="inhalt-suche-an"]').uncheck();
  const aus = await P.evaluate(() => ['pixinotes-bildtext', 'pixinotes-dokumentsuche'].filter((k) => localStorage.getItem(k) === 'aus').length);
  pruefe('C11 „Bilder und Dokumente durchsuchen" schaltet beides ab; der Kopf sagt vorher „Bilder und Dokumente", danach „Nur Text"', kopfAn && aus === 2 && (await P.locator('[data-taste="bild-text-an"], [data-taste="dokument-suche-an"]').count()) === 0 && await warteBis(P, async () => /Nur Text/.test(await P.locator('#einst-kopf-suche .einst-kopf-stand').innerText())), String(aus));
  pruefe('C12 Gehirn: aus zeigt keinen Aufklapper', (await P.locator('[data-taste="gehirn-erweitert"]').count()) === 0);
  await P.locator('input[data-taste="gehirn-an"]').check();
  await P.waitForSelector('[data-taste="gehirn-erweitert"]');
  await P.locator('[data-taste="gehirn-erweitert"] > summary').click();
  const gehirn = await P.evaluate(() => ({ bereiche: document.querySelectorAll('[data-taste="gehirn-erweitert"] .brain-scope input[role="switch"]').length, anbieter: document.querySelectorAll('select[data-taste="gehirn-anbieter"] option').length, neu: document.querySelectorAll('[data-taste="gehirn-neu"]').length }));
  pruefe('C13 Gehirn an: der Aufklapper hält Bereiche (Schalter je Bereich), Anbieter (4) und „Index neu aufbauen"', await warteBis(P, async () => (await zustand(P)).brain.on === true) && gehirn.bereiche === 1 && gehirn.anbieter === 4 && gehirn.neu === 1, gehirn);
  await P.locator('input[data-taste="gehirn-an"]').uncheck();

  // KI: Status + ein Knopf, Felder erst nach Klick
  await einstBereich(P, 'ki');
  pruefe('C14 KI: Statuszeile „Aus" + Knopf „Einrichten", noch kein Feld', (await P.locator('#einst-inhalt-ki select, #einst-inhalt-ki input').count()) === 0 && (await P.locator('[data-taste="ki-einrichten"]').innerText()) === 'Einrichten');
  await kiFormular(P);
  pruefe('C15 … danach sieben Anbieter im Auswahlfeld', (await P.locator('select[data-taste="ki-anbieter"] option').count()) === 7);
  await P.locator('select[data-taste="ki-anbieter"]').selectOption('anthropic');
  const cloud = (await P.locator('select[data-taste="ki-modell"] option').count()) >= 2 && (await P.locator('input[data-taste="ki-schluessel"]').count()) === 1;
  await P.locator('input[data-taste="ki-schluessel"]').fill('sk-test');
  const bereit = await warteBis(P, async () => /Anthropic \(Claude\) · claude/.test(await P.locator('[data-taste="ki-stand"]').innerText()));
  await P.locator('select[data-taste="ki-anbieter"]').selectOption('ollama');
  const lokal = (await P.locator('input[data-taste="ki-url"]').inputValue()) === 'http://localhost:11434' && (await P.locator('input[data-taste="ki-schluessel"]').count()) === 0 && (await zustand(P)).ai.apiKey === '';
  pruefe('C16 Anthropic zeigt Modell und Schlüssel, der Stand nennt Anbieter und Modell; Ollama zeigt die Server-URL und vergisst den Schlüssel', cloud && bereit && lokal, { cloud, bereit, lokal });
  await P.locator('select[data-taste="ki-anbieter"]').selectOption('none');
  pruefe('C17 KI-Programme von außen (MCP) liegen im Aufklapper', (await P.locator('[data-taste="mcp"]').count()) === 1 && !(await P.locator('[data-taste="mcp"]').evaluate((d) => d.open)));

  // Synchronisation: Status + ein Knopf
  await einstBereich(P, 'sync');
  pruefe('C18 Synchronisation: „Nicht verbunden" + EIN Knopf, kein Weg und kein Feld', (await P.locator('.seg-weg').count()) === 0 && (await P.locator('#einst-inhalt-sync input:not([type="file"])').count()) === 0 && (await P.locator('[data-taste="sync-verbinden"]').count()) === 1);
  await syncWeg(P, 'WebDAV');
  const wege = (await P.locator('.seg-weg button').allTextContents()).join(',');
  const dav = (await P.locator('[data-taste="webdav-url"], [data-taste="webdav-benutzer"], [data-taste="webdav-passwort"]').count()) === 3 && (await P.locator('[data-taste="webdav-verbinden"]').isDisabled());
  await syncWeg(P, 'Ordner');
  const ordner = (await P.locator('[data-taste="ordner-verbinden"]').count()) === 1 && (await P.locator('[data-taste="webdav-url"]').count()) === 0;
  await syncWeg(P, 'Konto');
  const konto = (await P.locator('[data-taste="konto-google"]').count()) === 1 && (await P.locator('[data-taste="konto-ms"]').count()) === 1;
  pruefe('C19 nach „Verbinden": Weg Konto · Ordner · WebDAV, jeder mit seinen Feldern', wege === 'Konto,Ordner,WebDAV' && dav && ordner && konto, { wege, dav, ordner, konto });
  await P.locator('[data-taste="team-sync"] > summary').click();
  pruefe('C20 Team-Ordner im Aufklapper: Projekt-Auswahl, „verbinden" und „beitreten"', (await P.locator('select[data-taste="team-projekt"] option').count()) === 2 && (await P.locator('[data-taste="team-verbinden"]').count()) === 1 && (await P.locator('[data-taste="team-beitreten"]').count()) === 1);

  // Konten & Kalender
  await einstBereich(P, 'konten');
  pruefe('C21 Konten: Google und Microsoft 365 als Statuszeilen', (await zeilenNamen(P, 'konten')).join(',') === 'Google,Microsoft 365');
  // M564: App-ID und Tenant sind Betreiber-Felder – sie stehen (nur, wenn der Build sie nicht mitbringt) im Aufklapper
  // „Für Betreiber"; mit bekannter App-ID zeigt „Verbinden" nur noch „Auch OneNote lesen"
  const msOhne = (await P.locator('[data-taste="ms-nicht-eingerichtet"]').count()) === 1 && (await P.locator('[data-taste="ms-oeffnen"]').count()) === 0;
  await P.locator('[data-taste="ms-betreiber"] > summary').click();
  const msFelder = await P.locator('[data-taste="ms-betreiber"] input[data-taste="ms-app-id"], [data-taste="ms-betreiber"] input[data-taste="ms-tenant"]').count();
  await P.locator('input[data-taste="ms-app-id"]').fill('11111111-2222-3333-4444-555555555555');
  await P.locator('[data-taste="ms-oeffnen"]').click();
  pruefe('C22 Microsoft: ohne App-ID „noch nicht eingerichtet"; App-ID und Tenant unter „Für Betreiber"; danach zeigt „Verbinden" „Auch OneNote lesen"', msOhne && msFelder === 2
    && (await P.locator('[data-taste="ms-formular"] input[data-taste="ms-mit-notes"]').count()) === 1 && (await P.locator('[data-taste="ms-formular"] [data-taste="ms-verbinden"]').count()) === 1
    && (await P.locator('[data-taste="ms-formular"] [data-taste="ms-app-id"], [data-taste="ms-formular"] [data-taste="ms-tenant"]').count()) === 0, { msOhne, msFelder });

  // Sichern & Export
  await einstBereich(P, 'daten');
  pruefe('C23 Sichern & Export: fünf Zeilen', (await zeilenNamen(P, 'daten')).join('|') === 'Alles sichern|Sicherung einspielen|Automatisch sichern|Markdown-Export|OneNote-Import', (await zeilenNamen(P, 'daten')).join('|'));
  const dl = P.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await P.locator('[data-taste="alles-sichern"]').click();
  const d = await dl;
  pruefe('C24 „Alles sichern" liefert eine .pixinotes-Datei; Zeile und Kopf nennen die Sicherung', !!d && /\.pixinotes$/.test(d.suggestedFilename())
    && await warteBis(P, async () => /Letzte Sicherung: .*heute/.test(await P.locator('[data-taste="letzte-sicherung"]').innerText()) && /Gesichert heute/.test(await P.locator('#einst-kopf-daten .einst-kopf-stand').innerText())),
  d ? d.suggestedFilename() : 'kein Download');
  pruefe('C25 „Sicherung einspielen", „Automatisch sichern" (Schalter) und „Markdown-Export" sind da', (await P.locator('[data-taste="sicherung-einspielen"]').count()) === 1 && (await P.locator('input[data-taste="auto-sicherung"][role="switch"]').count()) === 1 && (await P.locator('[data-taste="markdown-export"]').count()) === 1);
  await P.locator('.einst').screenshot({ path: `${SD}/m563-c-daten.png` });

  // Zurücksetzen: doppelte Rückfrage
  await einstBereich(P, 'leeren');
  const fragen = [];
  let antwort = 'nein';
  P.on('dialog', (dlg) => {
    fragen.push(`${dlg.type()}:${dlg.message().slice(0, 40)}`);
    if (antwort === 'nein') return dlg.dismiss();
    return dlg.type() === 'prompt' ? dlg.accept('LEEREN') : dlg.accept();
  });
  await P.locator('[data-taste="alles-leeren"]').click();
  await P.waitForTimeout(400);
  const blieb = (await zustand(P)).boards.find((b) => b.id === 'b1')?.nodes.length === 2 && (await P.locator('.einst').count()) === 1;
  pruefe('C26 „Alles leeren" fragt nach; Abbrechen löscht nichts', fragen.length === 1 && /^confirm:Wirklich ALLES leeren/.test(fragen[0]) && blieb, fragen);
  antwort = 'ja';
  await P.locator('[data-taste="alles-leeren"]').click();
  const leer = await warteBis(P, async () => !(await zustand(P)).boards.some((b) => b.nodes.some((n) => n.id === 'n1')));
  pruefe('C27 … nach Bestätigung UND dem Wort LEEREN ist alles geleert, das Fenster schließt', leer && fragen.length === 3 && /^prompt:/.test(fragen[2]) && (await P.locator('.einst').count()) === 0, fragen);
  await ctx.close();
}

// ══ D: Vier Schalter weniger, festes Verhalten ═════════════════════
console.log('\n════ D: Entfernte Schalter – festes Verhalten ════');
{
  // Alte Vorlieben, die das Gegenteil sagen: Rad zoomt, Finger-Gesten aus, Konfetti an, Eingang nicht sammeln
  const { ctx, P } = await seite({ vorlieben: { wheelZoom: true, fingerGesten: false, konfetti: true }, eingangAus: true, beruehrung: true });
  await einstOeffnen(P, ...BEREICHE);
  await P.evaluate(() => document.querySelectorAll('.einst details').forEach((el) => { el.open = true; }));
  const text = await P.locator('.einst').innerText();
  pruefe('D1 kein Schalter mehr für Konfetti, Mausrad, Finger-Gesten und Eingang', !/Konfetti|Mausrad|Finger-Gesten|Eingang/.test(text)
    && (await P.locator('[data-taste="konfetti"], [data-taste="finger-gesten"], [data-taste="eingang-sammeln"]').count()) === 0);
  await schliessen(P);

  const frei = await P.evaluate(() => { for (let y = 800; y > 150; y -= 40) for (let x = 500; x < 1400; x += 40) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return [x, y]; return [900, 600]; });
  // Finger-Gesten: Zwei-Finger-Tipp = Rückgängig – auch mit alter Vorliebe „aus"
  await P.locator('.react-flow__node[data-id="n1"]').click({ position: { x: 20, y: 8 } });
  await P.keyboard.press('Delete');
  const weg = await warteBis(P, async () => !(await zustand(P)).boards[0].nodes.some((n) => n.id === 'n1'));
  await P.evaluate(async ([x, y]) => {
    const el = document.elementFromPoint(x, y) ?? document.body;
    const touch = (i, px) => new Touch({ identifier: 200 + i, target: el, clientX: px, clientY: y, touchType: 'direct' });
    const ts = [touch(0, x), touch(1, x + 50)];
    const ev = (typ, touches, changed) => new TouchEvent(typ, { bubbles: true, cancelable: true, composed: true, touches, targetTouches: touches, changedTouches: changed });
    el.dispatchEvent(ev('touchstart', ts, ts));
    await new Promise((r) => setTimeout(r, 80));
    el.dispatchEvent(ev('touchend', [], ts));
  }, frei);
  const zurueck = await warteBis(P, async () => (await zustand(P)).boards[0].nodes.some((n) => n.id === 'n1'), 5000);
  pruefe('D2 Finger-Gesten sind immer an: Zwei-Finger-Tipp nimmt das Löschen zurück – auch mit alter Vorliebe „aus"', weg && zurueck, { weg, zurueck });

  // Eingang: was die Erweiterung schickt, wartet dort – auch mit alter Einstellung „aus"
  await P.evaluate(async () => {
    for (let i = 0; i < 100 && document.documentElement.dataset.pixinotesEingang !== 'bereit'; i += 1) await new Promise((r) => setTimeout(r, 50));
    window.postMessage({ typ: 'pixinotes-erweiterung', id: `t-${Math.random()}`, sendung: { v: 1, art: 'seite', titel: 'Fährplan Amrum', text: 'Die Fähre fährt stündlich ab Dagebüll.', adresse: 'https://example.org/artikel' } }, location.origin);
  });
  const imEingang = await warteBis(P, async () => ((await zustand(P)).boards.find((b) => b.id === 'pixinotes-eingang')?.nodes.length ?? 0) > 0, 8000);
  pruefe('D3 Eingehendes wartet im Eingang, kein Empfangs-Dialog – auch mit alter Einstellung „nicht sammeln"', imEingang && (await P.locator('.geteilt-modal').count()) === 0, { imEingang, dialog: await P.locator('.geteilt-modal').count() });

  // Konfetti: der letzte Haken wirft nichts – auch mit alter Vorliebe „an"
  await P.evaluate(() => {
    window.__leinwand = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeName === 'CANVAS') window.__leinwand += 1; }).observe(document.body, { childList: true });
  });
  await P.keyboard.press('Escape');
  const box = await P.locator('.react-flow__node[data-id="n3"] input[type=checkbox]').first().boundingBox();
  await P.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const gesetzt = await warteBis(P, async () => (await zustand(P)).boards[0].nodes.find((k) => k.id === 'n3').data.blocks[0].props?.checked === true);
  await P.waitForTimeout(1200);
  const js = readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
  pruefe('D4 kein Konfetti beim letzten Haken – auch mit alter Vorliebe „an"; die Bibliothek ist nicht mehr im Paket', gesetzt && (await P.evaluate(() => window.__leinwand)) === 0 && !/disableForReducedMotion/.test(js), { gesetzt, leinwand: await P.evaluate(() => window.__leinwand) });
  // Rad: verschiebt; Strg+Rad zoomt
  const sicht = () => P.evaluate(() => { const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(document.querySelector('.react-flow__viewport').style.transform); return { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) }; });
  await P.mouse.move(frei[0], frei[1]);
  const s0 = await sicht();
  await P.mouse.wheel(0, 240);
  await warteBis(P, async () => (await sicht()).y !== s0.y, 3000);
  const s1 = await sicht();
  pruefe('D5 das Mausrad verschiebt die Fläche und zoomt nicht – auch mit alter Vorliebe „Rad zoomt"', Math.abs(s1.z - s0.z) < 0.001 && s1.y < s0.y - 50, { s0, s1 });
  await P.keyboard.down('Control');
  await P.mouse.wheel(0, -300);
  await P.keyboard.up('Control');
  await warteBis(P, async () => (await sicht()).z > s1.z + 0.02, 4000);
  const s2 = await sicht();
  pruefe('D6 Strg+Rad zoomt', s2.z > s1.z + 0.02, { s1, s2 });

  // die nächste Änderung einer Vorliebe schreibt die Datei neu – ohne die entfallenen Felder
  await einstOeffnen(P, 'board');
  await P.locator('[data-einrasten="aus"]').click();   // M564: „Bewegung beim Ziehen" ist kein Schalter mehr
  await warteBis(P, async () => !('konfetti' in (await vorlieben(P))), 4000);
  const v = await vorlieben(P);
  pruefe('D7 die Vorlieben schreiben die entfallenen Felder nicht mehr', !('wheelZoom' in v) && !('fingerGesten' in v) && !('konfetti' in v), Object.keys(v).join(','));
  await ctx.close();
}

// ══ E: Verweise ════════════════════════════════════════════════════
console.log('\n════ E: Verweise von außen ════');
{
  const { ctx, P } = await seite();
  const erwartet = { ki: 'ki', kalender: 'konten', export: 'daten', sync: 'sync', konto: 'sync', dienste: 'ki', daten: 'daten', design: 'aussehen' };
  const falsch = [];
  for (const [name, ziel] of Object.entries(erwartet)) {
    await verweis(P, name);
    await P.waitForSelector(`#einst-inhalt-${ziel}:not([hidden])`, { timeout: 8000 }).catch(() => {});
    await P.waitForTimeout(150);
    const auf = (await offene(P)).join(',');
    const imBild = await P.evaluate((id) => { const k = document.getElementById(`einst-kopf-${id}`).getBoundingClientRect(); const b = document.querySelector('.einst-liste').getBoundingClientRect(); return k.top >= b.top - 2 && k.bottom <= b.bottom + 2; }, ziel);
    if (auf !== ziel || !imBild) falsch.push({ name, ziel, auf, imBild });
    if (name === 'konto') pruefe('E2 „konto" (Einladung, Freigabe) zeigt gleich das Anmelde-Formular mit dem Weg „Konto"', (await P.locator('.seg-weg button.on').innerText().catch(() => '')) === 'Konto');
    await schliessen(P);
  }
  pruefe('E1 ki · kalender · export · sync · konto · dienste · daten · design klappen genau ihren Bereich auf, der Kopf steht im Bild', falsch.length === 0, falsch);
  // letzter Bereich am Ende der Liste: es wird dorthin gerollt
  await verweis(P, 'export');
  await P.waitForSelector('#einst-inhalt-daten:not([hidden])');
  pruefe('E3 zum Bereich wird gerollt (er steht nicht mehr am Anfang der Liste)', await warteBis(P, () => P.evaluate(() => document.querySelector('.einst-liste').scrollTop > 40), 3000));
  await schliessen(P);
  // echte Wege: der Status-Chip der Synchronisation, das KI-Menü ohne eingerichtete KI
  await P.evaluate(() => { window.dispatchEvent(new CustomEvent('pixinotes:sync-status', { detail: { source: 'ordner', state: 'conflict' } })); });
  const wolke = P.locator('.sync-status');
  await wolke.waitFor({ timeout: 5000 }).catch(() => {});
  if (await wolke.count()) { await wolke.click(); await P.waitForSelector('.einst'); }
  pruefe('E4 der Status-Chip öffnet „Synchronisation"', (await P.locator('.einst').count()) === 1 && (await offene(P)).join(',') === 'sync', await offene(P).catch(() => []));
  await ctx.close();
}

// ══ F: Suche ═══════════════════════════════════════════════════════
console.log('\n════ F: Suche in den Einstellungen ════');
{
  const { ctx, P } = await seite();
  await einstOeffnen(P);
  await P.locator('[data-taste="einst-suche"]').fill('rechtschr');
  await P.waitForTimeout(250);
  const sichtbar = await P.locator('.einst-bereich').evaluateAll((bs) => bs.map((b) => b.dataset.bereich));
  pruefe('F1 „rechtschr" zeigt nur „Schreiben & Stift", aufgeklappt', sichtbar.join(',') === 'schreiben' && (await offene(P)).join(',') === 'schreiben', sichtbar.join(','));
  const treffer = await P.locator('.einst-zeile[data-treffer] .einst-name').allTextContents();
  pruefe('F2 … und markiert die Zeile „Rechtschreibung prüfen"', treffer.join(',') === 'Rechtschreibung prüfen', treffer.join(','));
  await P.locator('[data-taste="einst-suche"]').fill('webdav');
  await P.waitForTimeout(250);
  pruefe('F3 „webdav" führt zur Synchronisation', (await P.locator('.einst-bereich').evaluateAll((bs) => bs.map((b) => b.dataset.bereich))).join(',') === 'sync');
  await P.locator('[data-taste="einst-suche"]').fill('xyzzy');
  await P.waitForTimeout(250);
  pruefe('F4 ohne Treffer steht „Keine Einstellung gefunden."', (await P.locator('.einst-bereich').count()) === 0 && /Keine Einstellung gefunden/.test(await P.locator('.einst-leer').innerText()));
  await P.locator('[data-taste="einst-suche"]').fill('');
  await P.waitForTimeout(250);
  pruefe('F5 geleert: wieder alle neun Bereiche, offen ist wie vorher nur „Aussehen"', (await P.locator('.einst-bereich').count()) === 9 && (await offene(P)).join(',') === 'aussehen', (await offene(P)).join(','));
  await ctx.close();
}

// ══ G: Telefon ═════════════════════════════════════════════════════
console.log('\n════ G: Telefon (390 px) ════');
{
  const { ctx, P } = await seite({ breite: 390, hoehe: 800, telefon: true });
  await P.evaluate(() => window.dispatchEvent(new CustomEvent('pixinotes:einstellungen', { detail: {} })));
  await einstBereich(P, ...BEREICHE);
  await P.locator('[data-taste="sync-verbinden"]').tap();
  await P.locator('[data-taste="ki-einrichten"]').tap();
  await P.waitForTimeout(300);
  const m = await P.evaluate(() => {
    const liste = document.querySelector('.einst-liste');
    const fenster = document.querySelector('.einst').getBoundingClientRect();
    const raus = [...liste.querySelectorAll('.einst-zeile, .seg, .einst-knopf, .einst-auswahl, .einst-feld, .einst-schalter, .einst-kopf')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > fenster.right + 1 || r.left < fenster.left - 1); }).map((el) => `${el.className}:${Math.round(el.getBoundingClientRect().right)}`);
    const klein = [...liste.querySelectorAll('.einst-knopf, .seg button, .einst-auswahl, .einst-feld, .einst-kopf')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height < 35.5; }).map((el) => `${el.className}:${Math.round(el.getBoundingClientRect().height)}`);
    const links = [...new Set([...liste.querySelectorAll('.einst-inhalt .einst-zeile')].filter((z) => !z.closest('.einst-formular, .einst-mehr')).map((z) => Math.round(z.querySelector('.einst-name').getBoundingClientRect().left)))];
    return { quer: liste.scrollWidth - liste.clientWidth, seite: document.documentElement.scrollWidth - window.innerWidth, breit: Math.round(fenster.width), raus, klein, links };
  });
  pruefe('G1 das Fenster füllt den Bildschirm, nichts rollt waagrecht', m.breit === 390 && m.quer <= 0 && m.seite <= 0, m);
  pruefe('G2 kein Bedienelement ragt aus dem Fenster', m.raus.length === 0, m.raus.slice(0, 6));
  pruefe('G3 Tippziele sind mindestens 36 Punkte hoch', m.klein.length === 0, m.klein.slice(0, 6));
  pruefe('G4 auch hier beginnen alle Zeilen an einer Kante', m.links.length === 1, m.links);
  await P.screenshot({ path: `${SD}/m563-g-telefon.png` });
  await ctx.close();
}

// ══ H: Weniger Text ════════════════════════════════════════════════
console.log('\n════ H: Weniger Text als vorher ════');
{
  // Stand vor M563 (gemessen am Hauptzweig 88b5c5f, 1440 × 900, frische App): Wörter im Körper der drei Reiter
  const VORHER = { Darstellung: 219, Daten: 226, Dienste: 261, zusammen: 706 };
  const { ctx, P } = await seite();
  await einstOeffnen(P);
  const woerter = (sel) => P.evaluate((s) => [...document.querySelectorAll(s)].map((el) => el.innerText.trim()).join(' ').split(/\s+/).filter(Boolean).length, sel);
  const start = await woerter('.einst-liste');
  await einstBereich(P, ...BEREICHE);
  const je = {};
  for (const b of BEREICHE) je[b] = await woerter(`#einst-inhalt-${b}`);
  const zusammen = Object.values(je).reduce((a, b) => a + b, 0);
  console.log(`    Wörter beim Öffnen: ${start} (vorher ${VORHER.Darstellung}) · alle Bereiche aufgeklappt: ${zusammen} (vorher ${VORHER.zusammen}) · je Bereich: ${JSON.stringify(je)}`);
  pruefe(`H1 beim Öffnen stehen ${start} Wörter da – weniger als ein Drittel von vorher (219)`, start < VORHER.Darstellung / 3, String(start));
  pruefe(`H2 alle Bereiche aufgeklappt: ${zusammen} Wörter – unter 45 % von vorher (706)`, zusammen < VORHER.zusammen * 0.45, JSON.stringify(je));
  pruefe('H3 kein Bereich zeigt aufgeklappt mehr als 70 Wörter', Object.values(je).every((n) => n <= 70), JSON.stringify(je));
  await ctx.close();
}

// ══ I: Farben und Fokus ════════════════════════════════════════════
console.log('\n════ I: Kontraste – hell, dunkel, drei Designs ════');
for (const [name, ui] of [['Klassisch hell', { theme: 'light', accent: 'blau', design: 'klassisch' }], ['Klassisch dunkel', { theme: 'dark', accent: 'blau', design: 'klassisch' }],
  ['pix·el hell', { theme: 'light', accent: 'blau', design: 'pixel' }], ['pix·el dunkel', { theme: 'dark', accent: 'blau', design: 'pixel' }],
  ['Agency hell', { theme: 'light', accent: 'blau', design: 'agency' }], ['Agency dunkel', { theme: 'dark', accent: 'blau', design: 'agency' }]]) {
  const { ctx, P } = await seite({ vorlieben: { ui } });
  await einstOeffnen(P, ...BEREICHE);
  await P.locator('[data-taste="sync-verbinden"]').click();
  await P.locator('[data-taste="ki-einrichten"]').click();
  await P.locator('select[data-taste="ki-anbieter"]').selectOption('anthropic');
  await P.waitForTimeout(300);
  const schrift = await kontrastScan(P, '.einst', { alle: true });
  const rand = await randScan(P, '.einst', { alle: true });
  const fokus = await fokusScan(P, '.einst', { schritte: 26, alle: true });
  const kurz = (liste, grenze) => liste.filter((x) => x.v < grenze).slice(0, 5).map((x) => `${x.v} ${x.quelle ?? ''} „${x.text}" ${x.pfad}`);
  pruefe(`I ${name}: ${schrift.length} Texte ≥ 4,5:1, ${rand.length} Ränder und ${fokus.length} Fokusringe ≥ 3:1`,
    schrift.length > 30 && rand.length >= 5 && fokus.length > 10 && !kurz(schrift, 4.5).length && !kurz(rand, 3).length && !kurz(fokus, 3).length,
    JSON.stringify({ schrift: kurz(schrift, 4.5), rand: kurz(rand, 3), fokus: kurz(fokus, 3) }));
  await ctx.close();
}

// ══ J: Was ist neu, Paket ═════════════════════════════════════════
console.log('\n════ J: Was ist neu · nachgeladen ════');
{
  const dateien = readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js'));
  const js = dateien.map((f) => readFileSync(path.join(DIST, 'assets', f), 'utf8')).join('\n');
  pruefe('J1 „Was ist neu" nennt M563 (deutsch und englisch)', js.includes('Einstellungen neu geordnet (M563)') && js.includes('Settings, reorganised (M563)'));
  const index = readFileSync(path.join(DIST, 'index.html'), 'utf8');
  const paket = dateien.find((f) => /^Settings-/.test(f));
  pruefe('J2 die Einstellungen sind ein eigenes, nachgeladenes Paket (nicht im Start)', !!paket && !index.includes(paket), String(paket));
  const en = JSON.parse(readFileSync(path.join(__repo, 'src/sprache/en.json'), 'utf8'));
  const namen = ['Aussehen', 'Board', 'Schreiben & Stift', 'Suche', 'KI', 'Synchronisation', 'Konten & Kalender', 'Sichern & Export', 'Zurücksetzen', 'Einstellung suchen', 'Nicht verbunden', 'Verbinden'];
  pruefe('J3 die Namen der Bereiche stehen im englischen Wörterbuch', namen.every((n) => typeof en[n] === 'string' && en[n].length > 0), namen.filter((n) => !en[n]).join(', '));
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad ? 1 : 0);
