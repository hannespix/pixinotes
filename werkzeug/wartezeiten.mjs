// M585: Feste Wartezeiten der Prüfreihen auflisten – wo die Reihen nur die Uhr abwarten statt auf einen Zustand.
//
//   node werkzeug/wartezeiten.mjs            → die 25 Reihen mit der größten Summe, dazu die Gesamtsumme
//   node werkzeug/wartezeiten.mjs --alle     → alle Reihen
//   node werkzeug/wartezeiten.mjs m383 m364  → nur Reihen, deren Name so beginnt (mit Zeilen der größten Pausen)
//   node werkzeug/wartezeiten.mjs --werte    → wie oft welcher Wert vorkommt (300 ms, 500 ms …)
//   node werkzeug/wartezeiten.mjs --json     → maschinenlesbar
//   node werkzeug/alle-pruefungen.mjs m383 --wartezeiten → die ECHTE Pausenzeit beim Lauf, je Zeile (mit Schleifen)
//
// Gezählt wird jede Stelle `waitForTimeout(<Zahl>)` und `setTimeout(<fn>, <Zahl>)` / `setTimeout(r, <Zahl>)` mit einer
// Zahl im Quelltext – einmal je Stelle, auch wenn sie in einer Schleife steht (die echte Wartezeit kann also größer
// sein). Stellen mit einem Ausdruck (`waitForTimeout(ms)`) stehen als „ohne Zahl" daneben. Was die Seite SELBST per
// setTimeout plant (in page.evaluate/addInitScript), wartet nicht im Testlauf, wird aber mitgezählt – die Liste ist
// ein Wegweiser, keine Stoppuhr.
//
// Regel (docs/AGENTEN.md): neue Reihen warten auf Bedingungen (waitForFunction, Locator-Zustand, warteBis aus
// pruefungen/warten.mjs); eine feste Pause nur mit Kommentar, warum (Entprellen, „nach 1,5 s Ruhe", Zeitmessung,
// Nachweis, dass etwas NICHT passiert).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const filter = args.filter((a) => !a.startsWith('--'));
const ordner = path.join(repo, 'pruefungen');

/** Steht hinter der Pause auf derselben Zeile ein Kommentar, ist sie begründet (Regel: feste Pause nur mit „warum") */
const begruendet = (zeile, ab) => /\/\/\s*\S/.test(zeile.slice(ab));

/** Feste Wartestellen einer Datei: [{ zeile, ms, text, begruendet }], Summe, Summe ohne Begründung, Stellen ohne Zahl */
export function wartestellen(text) {
  const stellen = [];
  let ohneZahl = 0;
  text.split('\n').forEach((z, i) => {
    for (const m of z.matchAll(/waitForTimeout\(\s*([^)]*)\)/g)) {
      const n = /^[\d_]+$/.test(m[1].trim()) ? Number(m[1].replace(/_/g, '')) : NaN;
      if (Number.isFinite(n)) stellen.push({ zeile: i + 1, ms: n, text: z.trim(), begruendet: begruendet(z, m.index) }); else ohneZahl += 1;
    }
    for (const m of z.matchAll(/setTimeout\(\s*[\w$]+\s*,\s*([\d_]+)\s*\)/g)) stellen.push({ zeile: i + 1, ms: Number(m[1].replace(/_/g, '')), text: z.trim(), begruendet: begruendet(z, m.index) });
  });
  const summe = stellen.reduce((a, s) => a + s.ms, 0);
  return { stellen, ohneZahl, summe, ohneGrund: stellen.filter((s) => !s.begruendet).reduce((a, s) => a + s.ms, 0) };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const reihen = readdirSync(ordner).filter((n) => /^m\d.*\.mjs$/.test(n) && (!filter.length || filter.some((f) => n.startsWith(f)))).sort()
    .map((n) => ({ reihe: n.replace(/\.mjs$/, ''), ...wartestellen(readFileSync(path.join(ordner, n), 'utf-8')) }));
  const gesamt = reihen.reduce((a, r) => a + r.summe, 0);
  const stellen = reihen.reduce((a, r) => a + r.stellen.length, 0);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ gesamtMs: gesamt, stellen, reihen: reihen.map(({ reihe, summe, ohneGrund, stellen: s, ohneZahl }) => ({ reihe, summeMs: summe, ohneGrundMs: ohneGrund, stellen: s.length, ohneZahl })) }, null, 1));
  } else if (args.includes('--werte')) {
    const werte = new Map();
    for (const r of reihen) for (const s of r.stellen) werte.set(s.ms, (werte.get(s.ms) ?? 0) + 1);
    for (const [ms, n] of [...werte].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`${String(ms).padStart(6)} ms  ${String(n).padStart(5)}×`);
  } else {
    const sortiert = [...reihen].sort((a, b) => b.summe - a.summe);
    const zeigen = filter.length || args.includes('--alle') ? sortiert : sortiert.slice(0, 25);
    for (const r of zeigen) {
      console.log(`${r.reihe.padEnd(34)} ${(r.summe / 1000).toFixed(1).padStart(6)} s  ${String(r.stellen.length).padStart(4)} Stellen${r.ohneZahl ? ` (+${r.ohneZahl} ohne Zahl)` : ''}${r.summe > r.ohneGrund ? ` · davon begründet ${((r.summe - r.ohneGrund) / 1000).toFixed(1)} s` : ''}`);
      if (filter.length) for (const s of [...r.stellen].sort((a, b) => b.ms - a.ms).slice(0, 12)) console.log(`    Z. ${String(s.zeile).padStart(4)}  ${String(s.ms).padStart(5)} ms  ${s.text.slice(0, 110)}`);
    }
    console.log(`\n${reihen.length} Reihen · ${stellen} feste Wartestellen · Summe ${(gesamt / 1000).toFixed(0)} s ≈ ${(gesamt / 60000).toFixed(0)} min`);
  }
}
