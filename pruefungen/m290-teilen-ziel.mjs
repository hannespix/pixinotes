/**
 * M290 — „kann man auf Android irgendwie eine Teilen-mit-Funktion wählen bei
 * anderen Apps und dann die PWA PixiNotes als Ziel auswählen? … dann in der
 * App auswählen wohin es kopiert/eingefügt wird"
 *
 * Ja — über das Web Share Target. Damit das trägt, müssen drei Dinge
 * zusammenspielen, und genau die prüft diese Reihe:
 *  1. Das Manifest meldet PixiNotes im Teilen-Menü an (sonst taucht es dort
 *     gar nicht auf).
 *  2. Der Service Worker fängt die POST-Anfrage ab. Ohne ihn liefe sie gegen
 *     eine Adresse, die es auf GitHub Pages nicht gibt — ein statischer Server
 *     nimmt keine Formulare an.
 *  3. Die App legt das Geteilte in den Eingang (M478; seit M563 immer) – von dort
 *     sortiert man es ein, statt dass es blind irgendwo landet.
 *
 * Der Teilen-Dialog von Android selbst lässt sich im Prüflauf nicht bedienen
 * (das ist Betriebssystem, kein Browser-Fenster). Nachgestellt wird deshalb
 * exakt das, was Android schickt: ein POST mit multipart/form-data an
 * „./teilen-ziel".
 */
// Läuft aus dem Repository: `node pruefungen/m290-teilen-ziel.mjs`
// Voraussetzung: `npm run build` und ein Chromium (PW_CHROMIUM).
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const __repo = fileURLToPath(new URL('..', import.meta.url));
const SD = path.join(__repo, 'pruefungen', 'ablage');
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
mkdirSync(SD, { recursive: true });
const CHROMIUM = process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium';
import { chromium } from 'playwright-core';
import http from 'node:http';
import { extname, join } from 'node:path';

const DIST = path.join(__repo, 'dist');
const PORT = 4510 + Number(process.env.PN_PORT_VERSATZ || 0);
const app = http.createServer((q, r) => {
  const pfad = q.url.split('?')[0];
  let f = join(DIST, pfad === '/' ? 'index.html' : pfad.slice(1));
  if (!existsSync(f)) f = join(DIST, 'index.html');
  const typ = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  }[extname(f)] ?? 'application/octet-stream';
  r.writeHead(200, { 'Content-Type': typ, 'Service-Worker-Allowed': '/' });
  r.end(readFileSync(f));
});
await new Promise((x) => app.listen(PORT, x));

let ok = 0; let bad = 0;
const pruefe = (n, gut, info = '') => {
  if (gut) { ok += 1; console.log(`  ✓ ${n}`); } else { bad += 1; console.log(`  ✗ ${n} ${info}`); }
};

const browser = await chromium.launch({ executablePath: CHROMIUM, args: ['--no-sandbox'] });

async function seite(viewport = { width: 1280, height: 860 }, finger = false) {
  const ctx = await browser.newContext({ viewport, hasTouch: finger, isMobile: finger });
  await ctx.addInitScript(() => {
    // M563: Die alte Einstellung „nicht sammeln" bleibt hier gesetzt – sie darf nichts mehr bewirken
    localStorage.setItem('pixinotes-eingang-sammeln', '0');
    localStorage.setItem('pixinotes-onboarded', '1');
    localStorage.setItem('pixinotes-board', JSON.stringify({ version: 5, state: {
      boards: [
        { id: 'b0', name: 'Schreibtisch', edges: [], drawings: [], comments: [], nodes: [
          { id: 'n1', type: 'note', position: { x: 60, y: 60 }, width: 300, height: 200,
            data: { color: 'yellow', blocks: [{ id: 'p1', type: 'paragraph', props: {},
              content: [{ type: 'text', text: 'Sammelnotiz', styles: {} }], children: [] }] } }] },
        { id: 'b1', name: 'Urlaub', edges: [], drawings: [], comments: [], nodes: [] },
      ],
      spaces: [{ id: 's1', name: 'Privat', projects: [{ id: 'p1', name: 'Alltag', boardIds: ['b0', 'b1'] }] }],
      activeId: 'b0', view: 'board', cardFocus: true } }));
  });
  const P = await ctx.newPage();
  P.on('pageerror', (e) => console.log('    PAGEERROR:', e.message));
  await P.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(2000);
  // Auf den Service Worker warten — er ist der Empfänger des Teilens
  const swDa = await P.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready.catch(() => null);
    return !!reg?.active;
  });
  return { ctx, P, swDa };
}

/** Genau das, was Android schickt: multipart-POST an ./teilen-ziel */
const teile = (P, { mitBild = true, text = '' } = {}) => P.evaluate(async ([mitBild, text]) => {
  const fd = new FormData();
  if (mitBild) {
    const c = document.createElement('canvas'); c.width = 300; c.height = 200;
    const x = c.getContext('2d'); x.fillStyle = '#0a7d40'; x.fillRect(0, 0, 300, 200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    fd.append('dateien', new File([blob], 'urlaubsfoto.png', { type: 'image/png' }));
  }
  if (text) { fd.append('titel', 'Geteilter Titel'); fd.append('text', text); }
  const antwort = await fetch('./teilen-ziel', { method: 'POST', body: fd, redirect: 'follow' });
  return { url: antwort.url, status: antwort.status, umgeleitet: antwort.redirected };
}, [mitBild, text]);

const eingang = (P) => P.evaluate(() => new Promise((ok) => {
  const a = indexedDB.open('pixinotes-geteilt', 1);
  a.onsuccess = () => {
    const db = a.result;
    if (!db.objectStoreNames.contains('eingang')) { ok(null); return; }
    const g = db.transaction('eingang', 'readonly').objectStore('eingang').get('letztes');
    g.onsuccess = () => ok(g.result
      ? { titel: g.result.titel, text: g.result.text,
          dateien: g.result.dateien.map((d) => ({ name: d.name, typ: d.typ, groesse: d.blob.size })) }
      : null);
    g.onerror = () => ok(null);
  };
  a.onerror = () => ok(null);
}));

const stand = (P) => P.evaluate(() => JSON.parse(localStorage.getItem('pixinotes-board')).state);

// ══ T1: Ohne Manifest-Eintrag steht PixiNotes gar nicht im Teilen-Menü ══
console.log('════ T1: Anmeldung im Teilen-Menü ════');
{
  const m = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
  const st = m.share_target;
  console.log('    share_target:', JSON.stringify(st));
  pruefe('T1a das Manifest meldet ein Teilen-Ziel an', !!st, JSON.stringify(Object.keys(m)));
  pruefe('T1b als POST mit multipart (nur so kommen DATEIEN mit)',
    st?.method?.toUpperCase() === 'POST' && st?.enctype === 'multipart/form-data', JSON.stringify(st));
  pruefe('T1c Bilder sind ausdrücklich erlaubt',
    (st?.params?.files?.[0]?.accept ?? []).some((a) => a.startsWith('image/')), JSON.stringify(st?.params?.files));
  pruefe('T1d Titel, Text und Adresse werden ebenfalls angenommen',
    !!st?.params?.title && !!st?.params?.text && !!st?.params?.url, JSON.stringify(st?.params));
}

// ══ T2: Der Service Worker nimmt das Geteilte an ════════════════════
console.log('\n════ T2: Empfang im Service Worker ════');
{
  const { ctx, P, swDa } = await seite();
  pruefe('T2a der Service Worker läuft (ohne ihn geht gar nichts)', swDa);
  const a = await teile(P, { text: 'Fähre nach Amrum buchen' });
  console.log('    Antwort:', JSON.stringify(a));
  pruefe('T2b die POST-Anfrage endet in der App, nicht im Nichts',
    /\?geteilt=1$/.test(a.url), JSON.stringify(a));
  const e = await eingang(P);
  console.log('    Eingang:', JSON.stringify(e));
  pruefe('T2c die geteilte Datei liegt in der Geräte-Ablage',
    e?.dateien?.length === 1 && e.dateien[0].groesse > 0, JSON.stringify(e));
  pruefe('T2d und der geteilte Text ebenfalls',
    /Amrum/.test(e?.text ?? ''), JSON.stringify(e));
  await ctx.close();
}

// ══ T3: Geteiltes wartet im Eingang ═════════════════════════════════
// M563: Der Schalter „Eingehendes im Eingang sammeln" ist entfallen – Geteiltes wartet IMMER im Eingang (M478) und
// wird von dort einsortiert (aufs Board, auf ein anderes, in eine Notiz – das misst m478/m488). Der Empfangs-Dialog,
// den diese Reihe früher in T3–T7 prüfte, fragt beim Teilen nicht mehr; hier bleibt, dass nichts verloren geht.
console.log('\n════ T3: Geteiltes wartet im Eingang (kein Empfangs-Dialog) ════');
const imEingang = async (P) => (await stand(P)).boards.find((x) => x.id === 'pixinotes-eingang')?.nodes ?? [];
{
  const { ctx, P } = await seite();
  await teile(P, { text: 'Notiz aus dem Browser' });
  await P.goto(`http://localhost:${PORT}/?geteilt=1`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(2200);
  pruefe('T3a kein Empfangs-Dialog mitten in der Arbeit – auch mit der alten Einstellung „nicht sammeln"', await P.locator('.geteilt-modal').count() === 0);
  const k = await imEingang(P);
  console.log('    im Eingang:', JSON.stringify(k.map((n) => n.type)));
  pruefe('T3b das Bild und der geteilte Text liegen im Eingang', k.some((n) => n.type === 'image') && k.some((n) => n.type === 'note' && /Notiz aus dem Browser/.test(JSON.stringify(n.data.blocks))), JSON.stringify(k.map((n) => n.type)));
  const st = await stand(P);
  pruefe('T3c die Boards bleiben unberührt, man steht weiter auf dem eigenen', st.boards.find((x) => x.id === 'b0').nodes.length === 1 && st.boards.find((x) => x.id === 'b1').nodes.length === 0 && st.activeId === 'b0', st.activeId);
  pruefe('T3d die Geräte-Ablage ist geleert', (await eingang(P)) === null);
  pruefe('T3e die Marke verschwindet aus der Adresse (kein zweites Mal beim Neuladen)', !(await P.evaluate(() => location.search.includes('geteilt'))));
  await P.reload({ waitUntil: 'networkidle' });
  await P.waitForTimeout(2200);
  // (das Neuladen setzt in dieser Reihe den Stand zurück – geprüft wird, dass nichts mehr bereitliegt und niemand fragt)
  pruefe('T3f nach dem Neuladen liegt nichts mehr bereit und kein Dialog fragt', (await eingang(P)) === null && await P.locator('.geteilt-modal').count() === 0);
  await P.screenshot({ path: `${SD}/m290-eingang.png` });
  await ctx.close();
}

// ══ T7: Am Telefon — dort passiert das Teilen ═══════════════════════
console.log('\n════ T7: Telefon ════');
{
  const { ctx, P } = await seite({ width: 390, height: 844 }, true);
  await teile(P, { text: 'Vom Handy geteilt' });
  await P.goto(`http://localhost:${PORT}/?geteilt=1`, { waitUntil: 'networkidle' });
  await P.waitForTimeout(2400);
  const k = await imEingang(P);
  pruefe('T7a auch am Telefon: kein Dialog, Bild und Text warten im Eingang', await P.locator('.geteilt-modal').count() === 0 && k.some((n) => n.type === 'image') && k.some((n) => /Vom Handy geteilt/.test(JSON.stringify(n.data?.blocks ?? ''))), JSON.stringify(k.map((n) => n.type)));
  await P.screenshot({ path: `${SD}/m290-telefon.png` });
  await ctx.close();
}

console.log(`\n  ${ok} bestanden, ${bad} durchgefallen`);
await browser.close();
app.close();
process.exit(bad ? 1 : 0);
