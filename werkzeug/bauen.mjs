// M585: Bauen mit Typprüfung und Web-Build GLEICHZEITIG statt nacheinander.
//
//   node werkzeug/bauen.mjs            → Typprüfung (tsc) und Web-Build (vite) parallel  = npm run build
//   node werkzeug/bauen.mjs --nur-vite → nur der Web-Build nach dist/                    = npm run build:dist
//   node werkzeug/bauen.mjs --nur-typen → nur die Typprüfung                             = npm run check
//
// Vorher lief `tsc -b && vite build` nacheinander (gut eine Minute). tsc schreibt nichts (noEmit), vite prüft keine
// Typen – die beiden sind voneinander unabhängig und dürfen nebeneinander laufen. Scheitert einer, wird der andere
// abgebrochen und das Ganze endet mit Fehler (Rückgabewert 1).
//
// Die Typprüfung läuft inkrementell: `tsc -p . --incremental` merkt sich die Ergebnisse je Datei in
// node_modules/.cache/pixinotes/tsc.tsbuildinfo. Der zweite Lauf ohne Änderung dauert ~4 s statt ~30 s, nach einer
// Änderung wird nur neu geprüft, was davon abhängt. Gleich streng wie vorher (dieselbe tsconfig.json). Das alte
// `tsc -b` war NIE schneller beim zweiten Mal: mit noEmit fehlt ihm die Ausgabe „src/App.js", es hielt den Stand
// deshalb immer für veraltet. Ein frischer Worktree (frisches node_modules) prüft beim ersten Mal alles.
//
// Ausgabe: je Werkzeug gesammelt und als Block ausgegeben, sobald es fertig ist (nicht ineinander verschränkt);
// die lange Dateiliste von vite wird auf die Zusammenfassung gekürzt (`--voll` zeigt alles).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const nurVite = args.includes('--nur-vite');
const nurTypen = args.includes('--nur-typen');
const voll = args.includes('--voll');
const bin = (n) => path.join(repo, 'node_modules', '.bin', n);
const infoDatei = path.join(repo, 'node_modules', '.cache', 'pixinotes', 'tsc.tsbuildinfo');
mkdirSync(path.dirname(infoDatei), { recursive: true });

const schritte = [];
if (!nurVite) schritte.push({ name: 'Typen', befehl: bin('tsc'), args: ['-p', '.', '--incremental', '--tsBuildInfoFile', infoDatei, '--pretty', String(Boolean(process.stdout.isTTY))] });
if (!nurTypen) schritte.push({ name: 'Web-Build', befehl: bin('vite'), args: ['build'] });

const t0 = Date.now();
const sek = (t) => ((Date.now() - t) / 1000).toFixed(1);
const kinder = [];
let fehler = false;

/** vite listet jede erzeugte Datei (über 200 Zeilen) – ohne --voll nur Warnungen, Fehler und die Schlusszeile */
const kuerzen = (aus) => {
  if (voll) return aus;
  const ohneFarbe = (z) => z.replace(/\x1b\[[0-9;]*m/g, '');
  const istDatei = (z) => /^\s*dist\/\S+\s+[\d.,]+ kB/.test(ohneFarbe(z));
  const zeilen = aus.split('\n');
  const dateien = zeilen.filter(istDatei).length;
  const rest = zeilen.filter((z) => !istDatei(z) && !/^(transforming|rendering chunks|computing gzip)/.test(ohneFarbe(z)));
  const fertigZeile = rest.findIndex((z) => /built in/.test(ohneFarbe(z)));
  if (dateien) rest.splice(fertigZeile >= 0 ? fertigZeile : rest.length, 0, `(${dateien} Dateien nach dist/ geschrieben – Liste mit --voll)`);
  return rest.join('\n');
};

const laeufe = schritte.map((s) => new Promise((fertig) => {
  const t = Date.now();
  let aus = '';
  // Farben nur am Terminal (die Ausgabe läuft über eine Pipe; picocolors färbt bei gesetztem FORCE_COLOR immer)
  const env = { ...process.env };
  if (process.stdout.isTTY) env.FORCE_COLOR = '1'; else delete env.FORCE_COLOR;
  const kind = spawn(s.befehl, s.args, { cwd: repo, env });
  kinder.push(kind);
  kind.stdout.on('data', (d) => { aus += d; });
  kind.stderr.on('data', (d) => { aus += d; });
  kind.on('error', (e) => { aus += String(e); });
  kind.on('close', (rc, signal) => {
    const abgebrochen = signal && fehler;
    const text = (s.name === 'Web-Build' ? kuerzen(aus) : aus).trim();
    if (!abgebrochen) {
      console.log(`── ${s.name} ${rc === 0 ? 'fertig' : 'FEHLGESCHLAGEN'} nach ${sek(t)} s ──`);
      if (text) console.log(text);
    } else console.log(`── ${s.name} abgebrochen (anderer Schritt fehlgeschlagen) ──`);
    if (rc !== 0 && !abgebrochen) {
      fehler = true;
      // der andere Schritt ist dann ohnehin vergeblich – nicht auf ihn warten
      for (const k of kinder) if (k !== kind && k.exitCode === null) k.kill('SIGTERM');
    }
    fertig(rc === 0);
  });
}));

await Promise.all(laeufe);
console.log(`${fehler ? 'Bauen fehlgeschlagen' : 'Bauen fertig'} nach ${sek(t0)} s (${schritte.map((s) => s.name).join(' + ')}${schritte.length > 1 ? ' gleichzeitig' : ''})`);
process.exit(fehler ? 1 : 0);
