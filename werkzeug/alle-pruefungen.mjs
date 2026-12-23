// Alle Prüfungen (pruefungen/m*.mjs) nebeneinander laufen lassen statt nacheinander.
//
//   node werkzeug/alle-pruefungen.mjs                 → alle, vier gleichzeitig
//   node werkzeug/alle-pruefungen.mjs --bahnen 2      → zwei gleichzeitig
//   node werkzeug/alle-pruefungen.mjs m39 m40         → nur Dateien, deren Name so beginnt
//   node werkzeug/alle-pruefungen.mjs --bericht datei → schreibt je Datei eine Zeile dorthin, am Ende „FERTIG"
//   node werkzeug/alle-pruefungen.mjs --geaendert     → nur Reihen, die zu den seit dem Hauptzweig geänderten
//                                                       Dateien passen (M448, für schnelle Agenten-Läufe)
//   node werkzeug/alle-pruefungen.mjs --geaendert --basis origin/anderer-zweig   → gegen einen anderen Stand
//   node werkzeug/alle-pruefungen.mjs --geaendert --nur-zeigen                   → nur auflisten, nichts starten
//   node werkzeug/alle-pruefungen.mjs --ohne-datenbank → Reihen an der lokalen Datenbank (psql/pntest) auslassen
//                                                       (M468, der nächtliche CI-Lauf hat kein Postgres)
//   node werkzeug/alle-pruefungen.mjs --json datei    → Ergebnis je Reihe als JSON (nach jeder Reihe neu
//                                                       geschrieben, auch ein abgebrochener Lauf hinterlässt Daten)
//   node werkzeug/alle-pruefungen.mjs --nur-zeigen    → Auswahl auflisten (Trockenlauf), nichts starten
//   node werkzeug/alle-pruefungen.mjs m414 m383 --wiederhole 10 --bahnen 6
//                                                     → Auswahl zehnmal unter Last, ohne Einzelwiederholung;
//                                                       meldet je Reihe „x von 10 grün" und Flattern (M484)
//   node werkzeug/alle-pruefungen.mjs … --ablage ordner → volle Ausgabe jedes roten Laufs als Datei dorthin (M484)
//   node werkzeug/alle-pruefungen.mjs m383 --wartezeiten → misst je Reihe die echten festen Pausen (waitForTimeout)
//                                                       je Quelltextzeile (M585, werkzeug/wartezeiten-haken.mjs)
//   node werkzeug/alle-pruefungen.mjs m465 --zeitreise 60 → als wäre heute in 60 Tagen: findet feste Termine in den
//                                                       Reihen, die bald ablaufen (M612, werkzeug/zeitreise-haken.mjs)
//
// M518: Reihen mit Zeitmessung (sie binden werkzeug/maschinen-last.mjs ein) laufen allein, wenn sonst keine Bahn belegt
// ist – meist am Ende. Die Schlusszeile und das JSON zählen die Prüfpunkte (Zeilen ✓/✗) über alle Reihen.
//
// Jede Prüfung startet ihren eigenen kleinen Server und Browser. Was sich dabei in die Quere käme, läuft nie
// gleichzeitig: Dateien mit demselben Port, und die Prüfungen an der lokalen Datenbank (eine gemeinsame Datenbank).
// Fällt eine Datei durch, wird sie am Ende EINMAL allein wiederholt – unter Last kann eine Wartezeit knapp werden;
// was auch allein durchfällt, ist ein echter Fehler. Rückgabewert 1, wenn danach noch etwas rot ist.
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, appendFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fehlerKurz } from './fehler-kurz.mjs';   // M612: auch bei einem Abbruch steht die Stelle im Bericht

const repo = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const wert = (name, sonst) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : sonst; };
const bahnen = Math.max(1, Number(wert('--bahnen', 4)) || 4);
const bericht = wert('--bericht', '');
const jsonDatei = wert('--json', '');
const ohneDatenbank = args.includes('--ohne-datenbank');
const basis = wert('--basis', '');
const nurGeaendert = args.includes('--geaendert');
const nurZeigen = args.includes('--nur-zeigen');
// M484: --wiederhole N – jede Reihe N-mal in die Warteschlange, ohne den Einzellauf am Ende. So zeigt sich Flattern
// unter Last (rot neben grün) statt im „beim zweiten Mal grün" unterzugehen.
const wiederhole = Math.max(1, Number(wert('--wiederhole', 1)) || 1);
const ablage = wert('--ablage', '');
const zeitreise = Number(wert('--zeitreise', 0)) || 0;
const mitWartezeiten = args.includes('--wartezeiten');
if (ablage) mkdirSync(ablage, { recursive: true });
const filter = args.filter((a) => !a.startsWith('--'));
// M585: Port-Versatz dieses Laufs (unten je Worktree gewählt, siehe BEREICHE)
let versatz = Number(process.env.PN_PORT_VERSATZ || 0);

let dateien = readdirSync(path.join(repo, 'pruefungen'))
  .filter((n) => /^m\d.*\.mjs$/.test(n) && (filter.length === 0 || filter.some((f) => n.startsWith(f))))
  .sort();

// M448: --geaendert – welche Reihen betrifft der eigene Stand? Gezählt werden die Dateien, die sich seit dem
// gemeinsamen Vorfahren mit dem Hauptzweig geändert haben (Commits, ungespeicherte und neue Dateien). Eine Reihe
// läuft, wenn (a) sie selbst geändert ist, (b) ihre Meilenstein-Nummer zu einer geänderten Datei gehört
// (docs/meilensteine/M441-….md → m441), (c) ihr Quelltext den Dateinamen nennt („HelpOverlay.tsx",
// „syncMerge") oder (d) ein Wort des Dateinamens in ihrem Namen steckt (GanttCard.tsx → m271-gantt, m273-gantt-ui).
// Das ist eine Auswahl für schnelle Läufe, kein Ersatz für die volle Reihe vor großen Umbauten.
if (nurGeaendert) {
  const git = (...a) => { const r = spawnSync('git', a, { cwd: repo, encoding: 'utf8' }); return r.status === 0 ? r.stdout : ''; };
  const haupt = 'claude/notes-whiteboard-design-bnwvxj';
  const ref = [basis, `origin/${haupt}`, haupt].find((r) => r && git('rev-parse', '--verify', '--quiet', r).trim());
  if (!ref) { console.log(`--geaendert: kein Vergleichsstand gefunden (origin/${haupt}); bitte --basis <ref> angeben`); process.exit(2); }
  const vorfahr = git('merge-base', 'HEAD', ref).trim() || ref;
  const geaendert = [...new Set([
    ...git('diff', '--name-only', vorfahr).split('\n'),
    ...git('ls-files', '--others', '--exclude-standard').split('\n'),
  ].map((z) => z.trim()).filter(Boolean))];
  // Wörter, die fast jeder Dateiname trägt – sie würden die halbe Reihe auswählen
  const allgemein = new Set(['card', 'cards', 'karte', 'overlay', 'help', 'index', 'main', 'types', 'lib', 'utils', 'test', 'readme', 'view', 'menu', 'button', 'icons', 'sprache', 'pruefungen', 'meilensteine']);
  // Komponenten heißen oft englisch, Reihen deutsch (FocusSheet.tsx ↔ m441-fokus-wischen)
  const deutsch = { focus: 'fokus', note: 'notiz', notes: 'notiz', table: 'tabelle', calendar: 'kalender', settings: 'einstellungen', present: 'vortrag', presentation: 'vortrag', pen: 'stift', draw: 'stift', share: 'teilen', archive: 'archiv', comment: 'kommentar', shape: 'formen', arrow: 'pfeile', edge: 'pfeile', image: 'bild', export: 'export', search: 'suche', template: 'vorlagen', group: 'gruppe' };
  const woerter = (name) => name.replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2').toLowerCase().split(/[^a-z0-9äöüß]+/).map((w) => deutsch[w] ?? w).filter((w) => w.length >= 4 && !allgemein.has(w) && !/^\d+$/.test(w));
  const grund = new Map();
  const merke = (n, g) => { if (!grund.has(n)) grund.set(n, g); };
  const texte = new Map(dateien.map((n) => [n, readFileSync(path.join(repo, 'pruefungen', n), 'utf-8')]));
  for (const datei of geaendert) {
    const name = path.basename(datei);
    const stamm = name.replace(/\.[^.]+$/, '');
    const nr = /^m(\d{3})/i.exec(name)?.[1] ?? (/meilensteine\/M(\d{3})/.exec(datei)?.[1]);
    const nennbar = !allgemein.has(stamm.toLowerCase()) && stamm.length >= 4;
    const ws = datei.startsWith('src/') ? woerter(stamm) : [];
    const muster = new RegExp(`\\b${stamm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
    const nennt = (n) => datei.startsWith('src/') && (texte.get(n).includes(name) || (nennbar && muster.test(texte.get(n))));
    // Hilfe-Texte (HelpOverlay*.tsx) lesen über 50 Reihen mit – wer nur dort etwas ändert, will nicht die halbe
    // Reihe abwarten. Was mehr als 30 Reihen nennen, zählt deshalb nicht als Grund (Hinweis statt Auswahl).
    const nennende = dateien.filter(nennt);
    if (nennende.length > 30) console.log(`--geaendert: ${name} nennen ${nennende.length} Reihen – übergangen (bei Verdacht die volle Reihe)`);
    for (const n of dateien) {
      if (datei === `pruefungen/${n}`) merke(n, 'selbst geändert');
      else if (nr && n.startsWith(`m${nr}`)) merke(n, `Meilenstein ${nr}: ${datei}`);
      else if (nennende.length <= 30 && nennende.includes(n)) merke(n, `nennt ${name}`);
      // M585: ein Reihen-Wort, das nur der Anfang eines langen Datei-Worts ist, zählt nicht mehr („seite" in
      // 42-netz-seitenleiste.css wählte m335-pdf-seiten, m358-letzte-seite …) – erst ab drei Vierteln der Länge
      else if (ws.some((w) => n.replace(/\.mjs$/, '').split('-').slice(1).some((t) => t.length >= 4 && (t.startsWith(w) || (w.startsWith(t) && t.length >= 0.75 * w.length))))) merke(n, `Name passt zu ${datei}`);
    }
  }
  // Wächter-Reihen zählen Kacheln/Menüeinträge oder prüfen Längen und Listen (Tooltips, Hilfe, „Was ist neu",
  // Einstellungen, Text in Bildern). Fast jeder neue Meilenstein ändert dort etwas – sie laufen deshalb bei
  // --geaendert immer mit (Befund M448: m296, m299, m300, m312, m314, m316 brachen nach Merges).
  const WAECHTER = ['m296', 'm299', 'm300', 'm312', 'm314', 'm316', 'm381', 'm397'];
  for (const n of dateien) if (WAECHTER.some((w) => n.startsWith(`${w}-`))) merke(n, 'Wächter (zählt/prüft Listen)');
  console.log(`--geaendert: ${geaendert.length} geänderte Datei(en) seit ${ref} (${vorfahr.slice(0, 8)}) → ${grund.size} Reihe(n)`);
  for (const [n, g] of [...grund].sort()) console.log(`  ${n.replace(/\.mjs$/, '')}  ← ${g}`);
  if (grund.size === 0) console.log('  keine passende Reihe – für Änderungen an store.ts, src/styles/, App.tsx die volle Reihe laufen lassen');
  dateien = dateien.filter((n) => grund.has(n));
}
/** Was eine Datei für sich allein braucht: ihre Ports, und die gemeinsame Datenbank */
const sperren = (name) => {
  const text = readFileSync(path.join(repo, 'pruefungen', name), 'utf-8');
  const s = new Set();
  // M585: Ports, die die Reihe um PN_PORT_VERSATZ verschiebt (const PORT = 5444 + Number(process.env.PN_PORT_VERSATZ …),
  // werden mit dem Versatz dieses Laufs gesperrt; fest im Text stehende Ports (listen(4703), localhost:…) wie bisher
  const schiebt = /PN_PORT_VERSATZ|mitTimerTeam\(/.test(text) ? versatz : 0;
  for (const m of text.matchAll(/\b(?:[A-Z_]*PORT[A-Z_0-9]*|DAV|ALLEIN)\s*=\s*(?:Number\(process\.env\.\w+\s*\?\?\s*\(?)?(\d{4,5})\b|mitTimerTeam\(\s*(\d{4,5})\b/g)) s.add(`port:${Number(m[1] ?? m[2]) + schiebt}`);
  for (const m of text.matchAll(/listen\(\s*(\d{4,5})\b|localhost:(\d{4,5})\b|127\.0\.0\.1:(\d{4,5})\b/g)) s.add(`port:${m[1] ?? m[2] ?? m[3]}`);
  // nur, wer wirklich die lokale Datenbank startet – „postgres_changes" in den Gruppen-Prüfungen ist ein Ereignisname
  if (/\bpsql\b|pntest/.test(text)) s.add('datenbank');
  // M518: Reihen, die ZEIT messen (Bildzeit, Bilder je Sekunde) und dafür die Maschine mitmessen
  // (werkzeug/maschinen-last.mjs), laufen allein: nicht neben einer anderen Reihe dieses Laufs und – über die
  // gemeinsame Sperre – nicht neben der Zeitmessung eines anderen Worktrees. Sie kommen dran, sobald keine Bahn
  // mehr belegt ist. So gilt ihre Grenze im Nachtlauf unverändert; umgerechnet wird nur bei fremder Last.
  if (/maschinen-last\.mjs/.test(text)) s.add('zeitmessung');
  return [...s];
};
// M468: --ohne-datenbank – dieselbe Erkennung wie für die Sperre („braucht Datenbank", M448). Ausgelassen, nicht
// gelöscht: Ausgabe und JSON nennen die Reihen, damit niemand sie für geprüft hält.
const ausgelassen = ohneDatenbank ? dateien.filter((n) => sperren(n).includes('datenbank')) : [];
if (ausgelassen.length) {
  console.log(`--ohne-datenbank: ${ausgelassen.length} Reihe(n) ausgelassen (brauchen die lokale Datenbank): ${ausgelassen.map((n) => n.replace(/\.mjs$/, '')).join(', ')}`);
  dateien = dateien.filter((n) => !ausgelassen.includes(n));
}
if (nurZeigen) {
  // bei --geaendert steht die Auswahl samt Grund schon oben
  if (!nurGeaendert) { console.log(`${dateien.length} Reihe(n):`); for (const n of dateien) console.log(`  ${n.replace(/\.mjs$/, '')}  [${sperren(n).join(', ') || 'ohne Sperre'}]`); }
  process.exit(0);
}
const verlauf = new Map(dateien.map((n) => [n, []]));
const belegt = new Set();
// Sperren über alle Worktrees: Mehrere Agenten starten dieselben alten Reihen (feste Ports 4431–4776) zugleich.
// Ein Verzeichnis je Sperre unter os.tmpdir() (mkdir ist atomar), darin die PID des Halters. Stirbt der Halter,
// gilt die Sperre als frei. So warten Läufe aus verschiedenen Worktrees aufeinander, statt an EADDRINUSE zu scheitern.
const SPERR_DIR = path.join(tmpdir(), 'pixinotes-pruef-sperren');
mkdirSync(SPERR_DIR, { recursive: true });
const sperrPfad = (s) => path.join(SPERR_DIR, s.replace(/[^a-z0-9]/gi, '_'));
const lebt = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const nehmen = (s) => {
  const p = sperrPfad(s);
  try { mkdirSync(p); writeFileSync(path.join(p, 'pid'), String(process.pid)); return true; } catch { /* belegt */ }
  let pid = 0;
  try { pid = Number(readFileSync(path.join(p, 'pid'), 'utf-8')); } catch { /* gerade im Anlegen */ return false; }
  if (pid && !lebt(pid)) { rmSync(p, { recursive: true, force: true }); return nehmen(s); }
  return false;
};
const freigeben = (s) => { try { if (Number(readFileSync(path.join(sperrPfad(s), 'pid'), 'utf-8')) === process.pid) rmSync(sperrPfad(s), { recursive: true, force: true }); } catch { /* schon frei */ } };
const allesNehmen = (liste) => {
  const genommen = [];
  for (const s of liste) { if (nehmen(s)) genommen.push(s); else { genommen.forEach(freigeben); return false; } }
  return true;
};
// M585: Eigener Port-Bereich je Worktree. Jede Reihe lauscht auf Basis + PN_PORT_VERSATZ (Basis 4431–7573). Ohne
// Versatz liefen zwei Agenten mit derselben Reihe auf denselben Port und warteten über die Sperren aufeinander (oder
// früher an EADDRINUSE je 20 s). Die Bereiche: 0 (Hauptstand), 8000, 16000, 24000 → 12431–31573. Sie überlappen sich
// nicht (Breite der Basis ~3 200), liegen über allen Ports, die fetch/Chromium sperren (höchster: 10080), und unter
// dem Bereich, aus dem Linux die Absender-Ports nimmt (32768–60999). Ein Worktree nimmt seinen Wunschbereich (aus dem
// Pfad), sonst einen freien; sind alle belegt, teilen sich zwei Läufe einen Bereich – die Port-Sperren halten sie dann
// wie bisher auseinander. PN_PORT_VERSATZ von außen gesetzt: gilt unverändert.
const BEREICHE = [0, 8000, 16000, 24000];
const bereichSperren = [];
if (process.env.PN_PORT_VERSATZ === undefined) {
  const imWorktree = /[\\/]\.claude[\\/]worktrees[\\/]/.test(repo) || /[\\/]worktrees?[\\/]/.test(repo);
  let h = 0; for (const z of repo) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  const wunsch = imWorktree ? 1 + (h % (BEREICHE.length - 1)) : 0;
  const reihenfolge = [wunsch, ...BEREICHE.keys()].filter((k, i, a) => a.indexOf(k) === i && (k > 0 || !imWorktree));
  const frei = reihenfolge.find((k) => nehmen(`bereich:${k}`));
  if (frei !== undefined) bereichSperren.push(`bereich:${frei}`);
  versatz = BEREICHE[frei ?? wunsch];
  process.env.PN_PORT_VERSATZ = String(versatz);
}
if (versatz) console.log(`Ports: Bereich +${versatz} (PN_PORT_VERSATZ) – eigene Ports, kein Warten auf andere Worktrees`);
// M484: bei --wiederhole stehen die Durchgänge hintereinander (erst alle Reihen einmal, dann alle ein zweites Mal …),
// damit jede Reihe in jedem Durchgang neben anderen läuft und nicht ihre eigenen Wiederholungen abwartet.
const offen = Array.from({ length: wiederhole }, (_, d) => dateien.map((name) => ({ name, durchgang: d + 1, sperren: sperren(name) }))).flat();
process.on('exit', () => { for (const s of [...belegt, ...bereichSperren]) freigeben(s); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
const ergebnis = new Map();
if (bericht) writeFileSync(bericht, '');
const start = Date.now();
// M468: maschinenlesbares Ergebnis für den Nachtlauf (Zusammenfassung, Issue „Nachtlauf rot"). Nach jeder Reihe neu
// geschrieben – bricht der Lauf ab (Zeitlimit), bleibt der Stand bis dahin lesbar („fertig": false).
const jsonStand = { start: new Date(start).toISOString(), bahnen, fertig: false, gesamt: dateien.length, ausgelassen: ausgelassen.map((n) => n.replace(/\.mjs$/, '')), reihen: {} };
const jsonSchreiben = () => { if (jsonDatei) writeFileSync(jsonDatei, `${JSON.stringify({ ...jsonStand, minuten: Number(((Date.now() - start) / 60000).toFixed(1)), reihen: Object.values(jsonStand.reihen) }, null, 1)}\n`); };
const merkeJson = (name, r, zweiter) => {
  const reihe = name.replace(/\.mjs$/, '');
  const summe = (r.aus.match(/^.*\d+ bestanden.*$/gm) ?? []).pop()?.trim() ?? '';
  const fehler = r.rc === 0 ? [] : fehlerKurz(r.aus, repo, { zeilen: 8, breite: 300, rc: r.rc });
  // M518: Prüfpunkte zählen – an den Zeilen ✓/✗ der Reihe, nicht an ihrer Schlusszeile (die heißt je nach Reihe
  // „bestanden", „ok", „grün" oder „✓"; zwölf Reihen hatten deshalb keine Summe und fehlten in jeder Gesamtzahl)
  const gut = (r.aus.match(/^\s*✓/gm) ?? []).length; const schlecht = (r.aus.match(/^\s*✗/gm) ?? []).length;
  const alt = jsonStand.reihen[reihe];
  jsonStand.reihen[reihe] = zweiter
    ? { ...alt, rot: r.rc !== 0, rc: r.rc, sek: alt.sek + r.sek, summe: summe || alt.summe, gut, schlecht, wiederholt: true, fehler: r.rc === 0 ? alt.fehler : fehler }
    : { reihe, rot: r.rc !== 0, rc: r.rc, sek: r.sek, summe, gut, schlecht, wiederholt: false, fehler };
  jsonSchreiben();
};
jsonSchreiben();

const einmal = (name) => new Promise((fertig) => {
  const t0 = Date.now();
  let aus = '';
  // M585: --wartezeiten misst je Reihe die echten festen Pausen (werkzeug/wartezeiten-haken.mjs)
  const haken = mitWartezeiten ? ['--import', path.join(repo, 'werkzeug', 'wartezeiten-haken.mjs')] : [];
  if (zeitreise) haken.push('--import', path.join(repo, 'werkzeug', 'zeitreise-haken.mjs'));
  const kind = spawn('timeout', ['600', process.execPath, ...haken, path.join('pruefungen', name)], { cwd: repo, env: { ...process.env, ...(zeitreise ? { PN_ZEITREISE: String(zeitreise) } : {}) } });
  kind.stdout.on('data', (d) => { aus += d; });
  kind.stderr.on('data', (d) => { aus += d; });
  kind.on('close', (rc) => fertig({ rc: rc ?? 1, sek: Math.round((Date.now() - t0) / 1000), aus }));
});
// M448: Andere Agenten arbeiten in eigenen Worktrees und starten dieselben Reihen auf denselben festen Ports.
// „EADDRINUSE" heißt dann nur „Port gerade fremd belegt", kein Fehler der App – warten und neu starten
// (bis zu sechsmal, je 20 s), statt die Reihe als rot zu melden.
const lauf = async (name) => {
  for (let versuch = 1; ; versuch += 1) {
    const r = await einmal(name);
    if (r.rc === 0 || !/EADDRINUSE/.test(r.aus) || versuch >= 6) return r;
    console.log(`${name.replace(/\.mjs$/, '')} | Port fremd belegt – Versuch ${versuch + 1} in 20 s`);
    await new Promise((x) => setTimeout(x, 20000));
  }
};
const zeile = (name, r, zusatz = '') => {
  const summe = (r.aus.match(/^.*\d+ bestanden.*$/gm) ?? []).pop()?.trim() ?? '';
  const kurz = `${name.replace(/\.mjs$/, '')} | rc=${r.rc} | ${r.sek}s | ${summe}${zusatz}`;
  console.log(kurz);
  if (mitWartezeiten) console.log(r.aus.split('\n').filter((z) => z.startsWith('[wartezeiten]')).map((z) => `    ${z.slice(14)}`).join('\n'));
  if (bericht) {
    appendFileSync(bericht, `${kurz}\n`);
    if (r.rc !== 0) appendFileSync(bericht, `${fehlerKurz(r.aus, repo, { rc: r.rc }).join('\n')}\n`);
  }
};

await new Promise((alleFertig) => {
  let laufend = 0;
  let wartet = false; // eine Nachfrage gleichzeitig, wenn fremde Worktrees Ports halten
  const weiter = () => {
    if (offen.length === 0 && laufend === 0) { alleFertig(); return; }
    while (laufend < bahnen) {
      if (belegt.has('zeitmessung')) break;                        // M518: eine Zeitmessung läuft – nichts daneben
      const i = offen.findIndex((d) => (laufend === 0 || !d.sperren.includes('zeitmessung')) && d.sperren.every((s) => !belegt.has(s)) && allesNehmen(d.sperren));
      if (i < 0) { if (offen.length && !wartet) { wartet = true; setTimeout(() => { wartet = false; weiter(); }, 3000); } break; }
      const d = offen.splice(i, 1)[0];
      for (const s of d.sperren) belegt.add(s);
      laufend += 1;
      lauf(d.name).then((r) => {
        verlauf.get(d.name).push(r);
        if (ablage && r.rc !== 0) writeFileSync(path.join(ablage, `${d.name.replace(/\.mjs$/, '')}-${d.durchgang}.txt`), r.aus);
        if (wiederhole > 1) {
          zeile(d.name, r, ` | Durchgang ${d.durchgang}/${wiederhole}${r.rc === 0 ? '' : ' | ROT'}`);
          if (r.rc !== 0 && !bericht) console.log(fehlerKurz(r.aus, repo, { zeilen: 8, breite: 300, rc: r.rc }).map((z) => `    ${z}`).join('\n'));
        } else {
          ergebnis.set(d.name, r);
          merkeJson(d.name, r, false);
          // M448: auch der erste Fehlschlag kommt mit Grund in den Bericht – sonst ist ein Wackler, der beim
          // Wiederholen grün wird, hinterher nicht mehr zu finden
          zeile(d.name, r, r.rc === 0 ? '' : ' | erster Lauf rot, wird allein wiederholt');
        }
        for (const s of d.sperren) { belegt.delete(s); freigeben(s); }
        laufend -= 1;
        weiter();
      });
    }
  };
  weiter();
});

if (wiederhole > 1) {
  const minuten = ((Date.now() - start) / 60000).toFixed(1);
  console.log(`\n--wiederhole ${wiederhole}: ${minuten} min bei ${bahnen} Bahnen`);
  const flattern = [];
  for (const [name, rs] of verlauf) {
    const gruen = rs.filter((r) => r.rc === 0).length;
    const sek = rs.map((r) => r.sek);
    console.log(`  ${name.replace(/\.mjs$/, '')}: ${gruen} von ${rs.length} grün · ${Math.min(...sek)}–${Math.max(...sek)} s${gruen < rs.length ? (gruen ? ' · FLATTERT' : ' · IMMER ROT') : ''}`);
    if (gruen < rs.length) flattern.push(name.replace(/\.mjs$/, ''));
    jsonStand.reihen[name] = { reihe: name.replace(/\.mjs$/, ''), rot: gruen < rs.length, gruen, laeufe: rs.length, sek: sek.reduce((a, b) => a + b, 0), wiederholt: false, fehler: [] };
  }
  if (flattern.length) console.log(`nicht stabil: ${flattern.join(', ')}`);
  jsonStand.fertig = true;
  jsonSchreiben();
  if (bericht) appendFileSync(bericht, 'FERTIG\n');
  process.exit(flattern.length ? 1 : 0);
}

// Was durchfiel, einmal allein
const rot = [...ergebnis].filter(([, r]) => r.rc !== 0).map(([name]) => name).sort();
const bleibtRot = [];
for (const name of rot) {
  const sp = sperren(name);
  while (!allesNehmen(sp)) await new Promise((x) => setTimeout(x, 3000));
  sp.forEach((s) => belegt.add(s));
  const r = await lauf(name);
  sp.forEach((s) => { belegt.delete(s); freigeben(s); });
  zeile(name, r, r.rc === 0 ? ' | allein wiederholt: grün' : ' | auch allein rot');
  if (ablage && r.rc !== 0) writeFileSync(path.join(ablage, `${name.replace(/\.mjs$/, '')}-allein.txt`), r.aus);
  merkeJson(name, r, true);
  if (r.rc !== 0) { bleibtRot.push(name); if (!bericht) console.log(fehlerKurz(r.aus, repo, { rc: r.rc }).join('\n')); }
}
const minuten = ((Date.now() - start) / 60000).toFixed(1);
const punkte = Object.values(jsonStand.reihen).reduce((a, x) => [a[0] + (x.gut ?? 0), a[1] + (x.schlecht ?? 0)], [0, 0]);
console.log(`\n${dateien.length - bleibtRot.length} von ${dateien.length} Dateien grün · ${rot.length - bleibtRot.length} erst beim zweiten Mal · ${punkte[0]} Prüfpunkte grün, ${punkte[1]} rot · ${minuten} min bei ${bahnen} Bahnen`);
if (bleibtRot.length) console.log(`rot: ${bleibtRot.join(', ')}`);
if (ausgelassen.length) console.log(`ausgelassen (Datenbank): ${ausgelassen.map((n) => n.replace(/\.mjs$/, '')).join(', ')}`);
jsonStand.fertig = true;
jsonSchreiben();
if (bericht) appendFileSync(bericht, 'FERTIG\n');
process.exit(bleibtRot.length ? 1 : 0);
