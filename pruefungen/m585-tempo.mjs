/**
 * M585 — Entwicklung schneller. Ohne Browser und ohne Port: geprüft werden die Regeln, die das Tempo halten.
 *   A  Bauen: npm run build = werkzeug/bauen.mjs (Typen + Web-Build gleichzeitig), build:dist nur vite, check nur tsc;
 *      die Typprüfung inkrementell mit derselben tsconfig (gleich streng).
 *   B  Ports: jede Reihe mit eigenem Server verschiebt ihre Ports um PN_PORT_VERSATZ (oder nimmt Port 0); die
 *      Bereiche des Läufers überlappen nicht, treffen keinen von fetch/Chromium gesperrten Port und bleiben unter
 *      den Absender-Ports von Linux. Der Läufer setzt den Versatz und sperrt den verschobenen Port.
 *   C  Wartezeiten: neue Reihen (ab M585) kommen mit wenig festen Pausen aus (werkzeug/wartezeiten.mjs).
 *
 * Läuft aus dem Repository: node werkzeug/alle-pruefungen.mjs m585
 */
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { wartestellen } from '../werkzeug/wartezeiten.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
let ok = 0; let fehl = 0;
const pruefe = (name, bed, info = '') => { if (bed) { ok += 1; console.log(`  ✓ ${name}`); } else { fehl += 1; console.log(`  ✗ ${name}${info ? ` — ${String(info).slice(0, 400)}` : ''}`); } };
const lies = (p) => readFileSync(path.join(repo, p), 'utf-8');

// ── A Bauen ──
const pkg = JSON.parse(lies('package.json'));
pruefe('A1 npm run build → werkzeug/bauen.mjs (Typen + Web-Build gleichzeitig)', pkg.scripts.build === 'node werkzeug/bauen.mjs', pkg.scripts.build);
pruefe('A2 build:dist nur vite, check nur Typen', pkg.scripts['build:dist'] === 'node werkzeug/bauen.mjs --nur-vite' && pkg.scripts.check === 'node werkzeug/bauen.mjs --nur-typen');
const bauen = lies('werkzeug/bauen.mjs');
pruefe('A3 Typprüfung inkrementell über die tsconfig des Projekts (kein eigener, lockerer Schalter)', /'-p', '\.', '--incremental'/.test(bauen) && !/--skipLibCheck|--noStrict|strict:\s*false|--noUnused\w*\s+false/.test(bauen));
const ts = JSON.parse(lies('tsconfig.json')).compilerOptions;
pruefe('A4 tsconfig bleibt streng (strict, noUnusedLocals/Parameters, noEmit)', ts.strict && ts.noUnusedLocals && ts.noUnusedParameters && ts.noEmit);
pruefe('A5 CI baut mit vollem Typcheck (pruefen.yml → npm run build)', /run:\s*npm run build\s*$/m.test(lies('.github/workflows/pruefen.yml')));
// Fehler in einem Schritt → Rückgabe 1 (ohne echten Build: ein unbekanntes Werkzeug simulieren geht nicht, also Quelltext)
pruefe('A6 scheitert ein Schritt, bricht bauen.mjs den anderen ab und endet mit 1', /k\.kill\('SIGTERM'\)/.test(bauen) && /process\.exit\(fehler \? 1 : 0\)/.test(bauen));

// ── B Ports ──
const ordner = path.join(repo, 'pruefungen');
// Ausnahmen (Reihen, die den Versatz noch nicht tragen dürfen) – derzeit keine
const NOCH_OHNE = [];
const ohne = [];
for (const n of readdirSync(ordner).filter((x) => /^m\d.*\.mjs$/.test(x))) {
  const t = readFileSync(path.join(ordner, n), 'utf-8');
  const hatServer = /\.listen\(|mitTimerTeam\(/.test(t);
  if (!hatServer || /PN_PORT_VERSATZ|listen\(0\b|mitTimerTeam\(/.test(t) || NOCH_OHNE.some((p) => n.startsWith(p))) continue;
  ohne.push(n);
}
pruefe('B1 jede Reihe mit Server verschiebt ihre Ports um PN_PORT_VERSATZ (oder nimmt Port 0)', ohne.length === 0, ohne.join(', '));
const fest = [];
for (const n of readdirSync(ordner).filter((x) => /^m\d.*\.mjs$/.test(x) && !NOCH_OHNE.some((p) => x.startsWith(p)))) {
  const t = readFileSync(path.join(ordner, n), 'utf-8');
  // eine ausgeschriebene Adresse mit Port 4xxx–7xxx gilt nur auf dem Basis-Port (m513 prüfte so die Mitmach-Adresse)
  if (/(localhost|127\.0\.0\.1):[4-7]\d{3}\b/.test(t)) fest.push(n);
}
pruefe('B2 keine ausgeschriebenen Adressen mit festem Port (statt dessen ${PORT})', fest.length === 0, fest.join(', '));
const laeufer = lies('werkzeug/alle-pruefungen.mjs');
const bereiche = JSON.parse(/const BEREICHE = (\[[^\]]+\])/.exec(laeufer)?.[1] ?? '[]');
const basis = [];
for (const n of readdirSync(ordner).filter((x) => /^m\d.*\.mjs$/.test(x))) {
  for (const m of readFileSync(path.join(ordner, n), 'utf-8').matchAll(/\b(?:[A-Z_]*PORT[A-Z_0-9]*|DAV|ALLEIN)\s*=\s*(?:Number\(process\.env\.\w+\s*\?\?\s*\(?)?(\d{4,5})\b/g)) basis.push(Number(m[1]));
}
basis.push(5458 + 2000);   // m458: Fernsteuerungs-Port = PORT + 2000
const min = Math.min(...basis); const max = Math.max(...basis);
// Sperrliste von fetch (https://fetch.spec.whatwg.org/#bad-port) – Chromium sperrt dieselben
const GESPERRT = new Set([1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);
pruefe('B3 Läufer kennt mindestens drei Worktree-Bereiche', bereiche.length >= 4 && bereiche[0] === 0, JSON.stringify(bereiche));
pruefe('B4 Bereiche überlappen sich nicht (Abstand > Breite der Basis-Ports)', bereiche.every((b, i) => i === 0 || b - bereiche[i - 1] > max - min), `${min}–${max}, ${bereiche}`);
const getroffen = bereiche.slice(1).flatMap((b) => basis.map((p) => p + b)).filter((p) => GESPERRT.has(p));
pruefe('B5 kein verschobener Port liegt auf der Sperrliste von fetch/Chromium', getroffen.length === 0, getroffen.join(', '));
pruefe('B6 alle verschobenen Ports unter den Absender-Ports von Linux (32768) und gültig', max + bereiche.at(-1) < 32768, String(max + bereiche.at(-1)));
const zeigen = (env) => spawnSync(process.execPath, ['werkzeug/alle-pruefungen.mjs', 'm458', 'm513', 'm558', 'm565', '--nur-zeigen'], { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env } }).stdout;
const z0 = zeigen({ PN_PORT_VERSATZ: '0' }); const z8 = zeigen({ PN_PORT_VERSATZ: '8000' });
pruefe('B7 Läufer sperrt den verschobenen Port (auch zweite Server, SB_PORT, Timer-Reihen)', /m458-erweiterung\s+\[port:13458, port:14458\]/.test(z8) && /m558-timer-anzeige\s+\[port:13558\]/.test(z8) && /port:14565/.test(z8) && /m513-bubbles-qr\s+\[port:5513/.test(z0), z8);
pruefe('B8 Läufer setzt PN_PORT_VERSATZ je Worktree (Bereich-Sperre, Wunsch aus dem Pfad)', /process\.env\.PN_PORT_VERSATZ = String\(versatz\)/.test(laeufer) && /nehmen\(`bereich:\$\{k\}`\)/.test(laeufer));

// ── C Wartezeiten ──
// Gilt für Reihen ab M588 (M586/M587 entstanden, während diese Regel noch nicht galt). Gezählt werden feste Pausen
// OHNE Kommentar auf derselben Zeile – eine begründete Pause (Nachweis, dass nichts passiert; Gesten-Takt; Video)
// ist erlaubt, eine stumme nicht.
const neu = readdirSync(ordner).filter((x) => /^m(\d{3})/.test(x) && Number(/^m(\d{3})/.exec(x)[1]) >= 585 && !/^m58[67]/.test(x));
const zuViel = neu.map((n) => [n, wartestellen(readFileSync(path.join(ordner, n), 'utf-8')).ohneGrund]).filter(([, s]) => s > 8000);
pruefe('C1 neue Reihen (ab M588) mit höchstens 8 s fester Pausen ohne Begründung (auf Bedingungen warten, pruefungen/warten.mjs)', zuViel.length === 0, zuViel.map(([n, s]) => `${n} ${s} ms`).join(', '));
pruefe('C2 werkzeug/wartezeiten.mjs zählt waitForTimeout und setTimeout-Pausen (und erkennt begründete)', wartestellen('await P.waitForTimeout(300);\nawait new Promise((r) => setTimeout(r, 1500));\nawait P.waitForTimeout(ms);').summe === 1800
  && wartestellen('await P.waitForTimeout(300);\nawait P.waitForTimeout(900);   // Nachweis, dass nichts kommt').ohneGrund === 300);

console.log(`\nm585-tempo: ${ok} bestanden, ${fehl} fehlgeschlagen`);
process.exit(fehl ? 1 : 0);
