/**
 * M300 — Einstellungen entrümpelt.
 *
 * M563: Die Einstellungen sind jetzt ein Blatt aus neun aufklappbaren Bereichen; die Reihe prüft dieselben Dinge
 * am neuen Aufbau (A Bereiche, B Aussehen, C Sichern & Export, D Synchronisation, E KI/Suche/Konten). Die
 * Beschreibung darunter ist der Stand von M300.
 *
 * Vier Reiter statt sechs, nach Alltagsnähe geordnet; ein Sync-Weg zur Zeit;
 * Team-Sync über einen Wähler; Konten gebündelt; Bild-Export als Aktion am
 * Board. Die Reihe prüft:
 *   A  Reiter: Design · Daten · Synchronisation · Dienste, Design ist offen.
 *   B  Design: vier Gruppen, Erscheinungsbild als Umschalter, Fokus-Umschalter
 *      folgen dem Haupt-Häkchen, kein Erklärtext über zwei Sätze.
 *   C  Daten: Sichern & Laden zuerst, kein Word-Abschnitt, OneNote verweist
 *      auf die Dienste, Starter in einem Satz.
 *   D  Synchronisation: Weg-Umschalter zeigt einen Weg zur Zeit, Team-Sync
 *      mit Wähler statt Knopf je Projekt, Obergrenze als letzte Option.
 *   E  Dienste: KI, Gehirn als Häkchen, Konten mit Google und Microsoft
 *      (OneNote im selben Formular).
 *   F  Kein Fuß mehr im Fenster, kein Daten-Eintrag mehr im Logo-Menü.
 *   G  Bild-Export aus dem Dock (⋯ → Als Bild exportieren) liefert eine Datei.
 *   H  Quelltext: alte Reiter-Namen werden umgeleitet.
 */
// Läuft aus dem Repository: `node pruefungen/m300-einstellungen.mjs`
// Voraussetzung: `npm run build` und ein Chromium (PW_CHROMIUM).
import { fileURLToPath } from 'node:url';
import { einstBereich, syncWeg, zeilenNamen } from '../werkzeug/einstellungen-bedienen.mjs';   // M563
import path from 'node:path';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
import { cssQuelle } from '../werkzeug/css-quelle.mjs';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';

const DIST = path.join(__repo, 'dist');
const PORT = 4521 + Number(process.env.PN_PORT_VERSATZ || 0);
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
const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });
async function seite() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { localStorage.setItem('pixinotes-onboarded', '1'); });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log('    PAGEERROR:', e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(1500);
  // M370: Der Start ist leer. Diese Reihe prüft an den Beispielen — also laden (wie früher beim ersten Start
  // von selbst) und mit offenem Board neu laden.
  { const bsp = P.locator('[data-taste="leer-beispiele"]');
    if (await bsp.count()) {
      await bsp.click(); await P.waitForTimeout(1500);
      const mitBoard = await P.evaluate(() => { const j = JSON.parse(localStorage.getItem('pixinotes-board')); j.state.view = 'board'; return JSON.stringify(j); });
      await ctx.addInitScript((j) => { if (sessionStorage.getItem('pn-bsp')) return; sessionStorage.setItem('pn-bsp', '1'); localStorage.setItem('pixinotes-board', j); }, mitBoard);
      await P.reload({ waitUntil: 'networkidle' }); await P.waitForTimeout(1500);
    } }
  return { ctx, P };
}
const oeffne = async (P) => { await P.locator('[data-taste="einstellungen"]').click(); await P.waitForSelector('.einst'); };
const kopfTitel = (P) => P.locator('.einst-kopf-titel').allTextContents();
/** Sätze zählen, Abkürzungen ausgenommen — über die Erklärtexte eines Bereichs (M563: .einst-hinweis, .einst-notiz) */
const zuLang = (P, ...bereiche) => P.evaluate((ids) => ids.flatMap((id) => [...document.querySelectorAll(`#einst-inhalt-${id} .einst-hinweis, #einst-inhalt-${id} .einst-notiz`)])
  .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
  .filter((t) => {
    const o = t.replace(/\b(z\. ?B\.|u\. ?a\.|d\. ?h\.|bzw\.|ca\.|Nr\.|vgl\.|inkl\.|ggf\.|evtl\.|usw\.|etc\.|Abs\.|lit\.|Art\.|S\.)/g, '');
    return (o.match(/[.!?]["“”)]?(\s+(?=[A-ZÄÖÜ„"(\d])|$)/g) ?? []).length > 2;
  }).map((t) => t.slice(0, 80)), bereiche);

console.log('════ A: Bereiche (M563: ein Blatt aus aufklappbaren Bereichen statt Reitern) ════');
const { ctx, P } = await seite();
await oeffne(P);
{
  const titel = await kopfTitel(P);
  pruefe('A1 neun Bereiche: Aussehen · Board · Schreiben & Stift · Suche · KI · Synchronisation · Konten & Kalender · Sichern & Export · Zurücksetzen',
    JSON.stringify(titel) === JSON.stringify(['Aussehen', 'Board', 'Schreiben & Stift', 'Suche', 'KI', 'Synchronisation', 'Konten & Kalender', 'Sichern & Export', 'Zurücksetzen']), titel.join(' | '));
  const offen = await P.locator('.einst-kopf[aria-expanded="true"] .einst-kopf-titel').allTextContents();
  pruefe('A2 beim Öffnen ist nur „Aussehen" aufgeklappt', offen.join(',') === 'Aussehen', offen.join(','));
}

console.log('════ B: Aussehen ════');
{
  const z = await zeilenNamen(P, 'aussehen');
  // M619: „Als App installieren" zog aus dem ⋯ des Docks hierher (gehört zur App, nicht zum Board)
  pruefe('B1 sieben Zeilen: Erscheinungsbild, Design, Akzentfarbe, Anzeigegröße, Besser lesbar, Sprache, Als App installieren', z.join(',') === 'Erscheinungsbild,Design,Akzentfarbe,Anzeigegröße,Besser lesbar,Sprache,Als App installieren', z.join(' | '));
  const seg = P.locator('[data-taste="erscheinungsbild"] button');
  pruefe('B2 Erscheinungsbild ist ein Umschalter mit System · Hell · Dunkel', (await seg.allTextContents()).join(',') === 'System,Hell,Dunkel');
  pruefe('B3 … der aktive Zustand ist sichtbar (Hintergrundfarbe)', await P.locator('[data-taste="erscheinungsbild"] button.on').evaluate((b) => {
    const cs = getComputedStyle(b); return cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.fontWeight !== '400';
  }));
  await seg.nth(2).click();
  await P.waitForTimeout(200);
  const dunkel = await P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-einstellungen') ?? '{}').ui?.theme ?? JSON.parse(localStorage.getItem('pixinotes-board') ?? '{}').state?.ui?.theme ?? null);
  pruefe('B4 „Dunkel" landet in den Vorlieben', dunkel === 'dark', String(dunkel));
  await seg.nth(0).click();
  // M314: Fokus-Umschalter sind automatisch (Handy: Tipp, PC: Doppelklick, Blatt) — keine Zeilen mehr
  pruefe('B5 keine Fokus-Umschalter mehr (automatisch)', (await P.locator('.einst-zeile', { hasText: 'Karte im Fokus' }).count()) === 0 && (await P.locator('.seg[aria-label="Fokus am PC öffnen mit"]').count()) === 0);
  // M563: „Konfetti beim Erledigen" gibt es nicht mehr
  pruefe('B6 „Besser lesbar" ist ein Schalter; kein Konfetti-Schalter mehr', (await P.locator('[data-taste="besser-lesbar"][role="switch"]').count()) === 1 && (await P.locator('.einst-zeile', { hasText: 'Konfetti' }).count()) === 0);
  pruefe('B7 kein Erklärtext hat mehr als zwei Sätze', (await zuLang(P, 'aussehen')).length === 0, JSON.stringify(await zuLang(P, 'aussehen')));
  pruefe('B8 kein „Mehr dazu"-Sprung mehr', (await P.locator('.modal-body .link-btn', { hasText: 'Mehr dazu' }).count()) === 0);
  await P.locator('.modal').screenshot({ path: `${SD}/m300-b-design.png` });
}

console.log('════ C: Sichern & Export ════');
{
  await einstBereich(P, 'daten');
  await P.waitForTimeout(250);
  const g = await zeilenNamen(P, 'daten');
  pruefe('C1 Zeilen: Alles sichern · Sicherung einspielen · Automatisch sichern · Markdown-Export · OneNote-Import',
    g.join(',') === 'Alles sichern,Sicherung einspielen,Automatisch sichern,Markdown-Export,OneNote-Import', g.join(' | '));
  pruefe('C2 kein Word-Abschnitt ohne Knopf mehr', !g.some((t) => /Word/.test(t)));
  pruefe('C3 keine Starter-Umgebung mehr in den Einstellungen', !g.some((t) => /Starter/.test(t)));
  pruefe('C4 der OneNote-Import hat kein eigenes Konto-Formular', (await P.locator('#einst-inhalt-daten input[type="text"]').count()) === 0);
  pruefe('C5 kein Erklärtext hat mehr als zwei Sätze', (await zuLang(P, 'daten')).length === 0, JSON.stringify(await zuLang(P, 'daten')));
  await P.locator('.modal').screenshot({ path: `${SD}/m300-c-daten.png` });
  await P.locator('[data-taste="onenote-konto"]').click();
  await P.waitForTimeout(300);
  pruefe('C6 „Konto verbinden" am OneNote-Import klappt „Konten & Kalender" auf und rollt dorthin',
    (await P.locator('#einst-kopf-konten').getAttribute('aria-expanded')) === 'true'
    && await P.evaluate(() => { const k = document.querySelector('#einst-kopf-konten').getBoundingClientRect(); const b = document.querySelector('.einst-liste').getBoundingClientRect(); return k.top >= b.top - 2 && k.bottom <= b.bottom + 2; }));
}

console.log('════ D: Synchronisation ════');
{
  await einstBereich(P, 'sync');
  await P.waitForTimeout(250);
  pruefe('D1 Stand zuerst: „Nicht verbunden" und EIN Knopf „Verbinden" — Weg und Felder erst nach dem Klick',
    /Nicht verbunden/.test(await P.locator('#einst-inhalt-sync .einst-zeile').first().innerText()) && (await P.locator('[data-taste="sync-verbinden"]').count()) === 1
    && (await P.locator('.seg-weg').count()) === 0 && (await P.locator('#einst-inhalt-sync input:not([type="file"])').count()) === 0);
  await P.locator('[data-taste="sync-verbinden"]').click();
  const wege = await P.locator('.seg-weg button').allTextContents();
  // M317: Konto (Google Drive / OneDrive) steht als erster Weg davor
  pruefe('D2 der Weg-Umschalter bietet Konto, Ordner und WebDAV (Chrome am PC)', wege.join(',') === 'Konto,Ordner,WebDAV', wege.join(','));
  pruefe('D3 „Ordner" ist vorgewählt und zeigt seinen Knopf', (await P.locator('.seg-weg button.on').textContent()) === 'Ordner' && (await P.locator('[data-taste="ordner-verbinden"]').count()) === 1);
  pruefe('D4 die WebDAV-Felder sind dabei nicht zu sehen', (await P.locator('input[placeholder^="https://cloud"]').count()) === 0);
  await syncWeg(P, 'WebDAV');
  await P.waitForTimeout(150);
  pruefe('D5 „WebDAV" zeigt die Felder und blendet den Ordner-Knopf aus', (await P.locator('input[placeholder^="https://cloud"]').count()) === 1 && (await P.locator('[data-taste="ordner-verbinden"]').count()) === 0);
  await P.locator('[data-taste="team-sync"] > summary').click();
  const auswahl = await P.locator('[data-taste="team-projekt"] option').count();
  pruefe('D6 Team-Ordner: ein Wähler mit allen Projekten und EIN Verbinden-Knopf', auswahl >= 2 && (await P.locator('button', { hasText: 'Mit Team-Ordner verbinden' }).count()) === 1, `Optionen: ${auswahl}`);
  pruefe('D7 … keine Liste unverbundener Projekte mehr', (await P.locator('.psync-row').count()) === 0);
  pruefe('D8 kein „Text kopieren" neben „Einladen" mehr', (await P.locator('button', { hasText: 'Text kopieren' }).count()) === 0);
  pruefe('D9 keine Obergrenze mehr zu wählen (fest 25 MB)', (await P.locator('.seg-obergrenze').count()) === 0);
  pruefe('D10 kein Erklärtext in der Synchronisation hat mehr als zwei Sätze', (await zuLang(P, 'sync')).length === 0, JSON.stringify(await zuLang(P, 'sync')));
  await P.locator('.modal').screenshot({ path: `${SD}/m300-d-sync.png` });
}

console.log('════ E: KI · Suche · Schreiben & Stift · Konten & Kalender ════');
{
  await einstBereich(P, 'ki', 'suche', 'schreiben', 'konten');
  await P.waitForTimeout(250);
  pruefe('E1 KI: Stand „Aus" und ein Knopf „Einrichten" — der Anbieter erst nach dem Klick',
    /Aus/.test(await P.locator('[data-taste="ki-stand"]').innerText()) && (await P.locator('[data-taste="ki-anbieter"]').count()) === 0);
  await P.locator('[data-taste="ki-einrichten"]').click();
  pruefe('E1b … danach steht das Auswahlfeld „Anbieter" da', (await P.locator('select[data-taste="ki-anbieter"]').count()) === 1);
  pruefe('E2 das Gehirn ist ein Schalter, keine Auswahlliste', (await P.locator('input[data-taste="gehirn-an"][role="switch"]').count()) === 1);
  const konten = await zeilenNamen(P, 'konten');
  pruefe('E3 Konten: Google und Microsoft 365', konten.join(',') === 'Google,Microsoft 365', konten.join(','));
  // M564: App-ID und Tenant stehen wie bei Google unter „Für Betreiber" (nur, wenn der Build sie nicht mitbringt) –
  // ohne bekannte App-ID gibt es keinen Knopf „Verbinden", mit ihr öffnet er das Formular
  pruefe('E3b ohne App-ID: Microsoft „noch nicht eingerichtet", kein Knopf „Verbinden"', (await P.locator('[data-taste="ms-nicht-eingerichtet"]').count()) === 1 && (await P.locator('[data-taste="ms-oeffnen"]').count()) === 0);
  await P.locator('[data-taste="ms-betreiber"] > summary').click();
  await P.locator('input[data-taste="ms-app-id"]').fill('11111111-2222-3333-4444-555555555555');
  await P.locator('[data-taste="ms-oeffnen"]').click();
  pruefe('E4 Microsoft: OneNote im selben Formular („Auch OneNote lesen")', (await P.locator('[data-taste="ms-formular"] .einst-zeile', { hasText: 'Auch OneNote lesen' }).count()) === 1);
  pruefe('E5 kein Erklärtext hat mehr als zwei Sätze', (await zuLang(P, 'ki', 'suche', 'schreiben', 'konten')).length === 0, JSON.stringify(await zuLang(P, 'ki', 'suche', 'schreiben', 'konten')));
  await P.locator('.modal').screenshot({ path: `${SD}/m300-e-dienste.png` });
}

console.log('════ F: Fuß und Logo-Menü ════');
{
  pruefe('F1 kein Fuß mit Version und Rechtlichem mehr im Fenster', (await P.locator('.modal .modal-foot').count()) === 0);
  await P.locator('.modal-x').click();
  await P.locator('[data-taste="hilfe"]').click();
  await P.waitForTimeout(400);
  // M312: Das Logo-Menü ist aufgelöst — das Logo öffnet die Hilfe, Einstellungen bleiben beim Zahnrad
  pruefe('F2 das Logo öffnet die Hilfe (kein Logo-Menü mehr)', (await P.locator('.help-modal').count()) === 1 && (await P.locator('.about-menu').count()) === 0);
  await P.keyboard.press('Escape');
}

console.log('════ G: Bild-Export aus dem Dock ════');
{
  await P.locator('.dock button[aria-label="Mehr"]').click().catch(async () => { await P.locator('.dock button[title="Mehr"]').click(); });
  await P.waitForTimeout(200);
  const eintrag = P.locator('.dock-menu-more button', { hasText: 'Als Bild exportieren' });
  pruefe('G1 Dock ⋯ hat „Als Bild exportieren …"', (await eintrag.count()) === 1);
  await eintrag.click();
  await P.waitForSelector('.bild-export');
  pruefe('G2 das Fenster bietet Format, Auflösung, Hintergrund, Kopfzeile, Auswahl', (await P.locator('.bild-export select').count()) === 3 && (await P.locator('.bild-export input[type="checkbox"]').count()) === 2);
  const dl = P.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await P.locator('.bild-export .modal-buttons button').click();
  const d = await dl;
  pruefe('G3 „Exportieren" liefert eine PNG-Datei', !!d && /\.png$/i.test(d.suggestedFilename()), d ? d.suggestedFilename() : 'kein Download');
  await P.waitForTimeout(300);
  pruefe('G4 … und das Fenster schließt sich', (await P.locator('.bild-export').count()) === 0);
}
await ctx.close();

console.log('════ H: Quelltext ════');
{
  const s = readFileSync(join(__repo, 'src/components/Settings.tsx'), 'utf8');
  pruefe('H1 alte Reiter-Namen (dienste, kalender, export) werden umgeleitet', /const ZIEL[^]*?dienste: 'ki'[^]*?kalender: 'konten'[^]*?export: 'daten'/.test(s));
  pruefe('H2 keine Bild-Export-Optionen mehr in den Einstellungen', !/expFormat|exportBoard/.test(s));
  const css = cssQuelle(__repo);
  pruefe('H3 der Seg-Schalter hat jetzt eine Regel für den aktiven Zustand', /\.seg button\.on/.test(css));
}

await browser.close();
app.close();
console.log(`\n${ok} bestanden, ${bad} durchgefallen`);
process.exit(bad ? 1 : 0);
