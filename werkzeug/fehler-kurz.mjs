// M612: Aus der vollen Ausgabe einer roten Prüfreihe das Nötige für Bericht und Issue des Nachtlaufs.
//
// Bis dahin standen dort nur die Zeilen mit „✗" oder „Error". Brach eine Reihe mit einem Zeitlimit ab, blieb davon
// genau `name: 'TimeoutError'` übrig – m532 war so über Wochen rot, ohne dass der Bericht sagte, WO. Darum bei einem
// Abbruch zusätzlich: worauf gewartet wurde, welche Zeile der Reihe das war (mit ihrem Quelltext) und welcher
// Prüfpunkt zuletzt durchlief.
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * @param {string} aus   Ausgabe der Reihe (stdout und stderr)
 * @param {string} [repo] Wurzel des Repos (für den Quelltext der Zeile); ohne sie steht nur die Zeilennummer da
 * @param {{ zeilen?: number, breite?: number, rc?: number }} [grenzen]
 * @returns {string[]}
 */
export function fehlerKurz(aus, repo = '', { zeilen = 12, breite = 400, rc = 1 } = {}) {
  const alle = aus.replace(/\u001b\[[0-9;]*m/g, '').split('\n');   // Playwright färbt sein „Call log"
  const stelle = alle.findIndex((z) => /^\s+at .*pruefungen[\\/][^:)]+\.mjs:\d+/.test(z));
  const punkte = alle.filter((z) => /✗/.test(z));
  const abbruch = [];
  if (stelle >= 0) {
    // Die Meldung steht über den „at"-Zeilen: „locator.click: Timeout 30000ms exceeded." bzw. „ReferenceError: …"
    let kopf = '';
    for (let i = stelle - 1; i >= 0 && i > stelle - 60 && !kopf; i -= 1) if (/Timeout \d+ms exceeded|^\s*(?:Uncaught )?\w*Error\b.*:/.test(alle[i]) || /^(?:locator|page|frame|keyboard|mouse|browser\w*|elementHandle)\.\w+: /.test(alle[i])) kopf = alle[i].trim();
    const wartet = alle.slice(Math.max(0, stelle - 60), stelle).find((z) => /^\s*- .*waiting for/.test(z))?.trim() ?? '';
    abbruch.push(`  ABBRUCH ${kopf || 'mit Fehler'}${wartet ? ` · ${wartet}` : ''}`);
    const orte = alle.slice(stelle, stelle + 12).map((z) => /pruefungen[\\/]([^:)]+\.mjs):(\d+)/.exec(z)).filter(Boolean).slice(0, 3);
    for (const [, roh, nr] of orte) {
      let datei = roh;
      try { datei = decodeURIComponent(roh); } catch { /* wie sie dasteht */ }
      let text = '';
      try { if (repo) text = readFileSync(path.join(repo, 'pruefungen', datei), 'utf-8').split('\n')[Number(nr) - 1]?.trim() ?? ''; } catch { /* nur die Nummer */ }
      abbruch.push(`    bei ${datei}:${nr}${text ? `  ${text.slice(0, 200)}` : ''}`);
    }
    const letzter = alle.slice(0, stelle).filter((z) => /^\s*[✓✗]/.test(z)).pop()?.trim();
    abbruch.push(`    letzter Prüfpunkt davor: ${letzter ?? 'keiner – die Reihe brach vor dem ersten ab'}`);
  }
  if (rc === 124) {   // `timeout 600` hat die Reihe beendet: sie hing oder wurde nicht fertig
    const letzter = alle.filter((z) => /^\s*[✓✗]/.test(z)).pop()?.trim();
    abbruch.push(`  ZEITLIMIT nach 600 s – letzter Prüfpunkt: ${letzter ?? 'keiner'}`);
  }
  // Ohne erkannte Stelle wie bisher jede Zeile mit „Error"
  const rest = stelle >= 0 ? [] : alle.filter((z) => !/✗/.test(z) && /Error|error/.test(z));
  // Der Abbruch zuerst: Sind viele Punkte rot, fiele er sonst hinten aus der Liste
  return [...abbruch, ...punkte, ...rest].slice(0, zeilen).map((z) => z.slice(0, breite));
}
