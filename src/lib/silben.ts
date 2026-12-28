/**
 * M618: Lange deutsche Wörter in schmalen Spalten (Kanban-Ticket, Wochenplan) trennen — mit Trennstrich, nie mit einem
 * einzelnen Buchstaben auf der nächsten Zeile („Dienstbesprechun|g").
 *
 * Das kann der Browser selbst (`hyphens: auto`), wenn er ein Wörterbuch für die Sprache der Seite hat. Nicht jeder hat
 * eines: Chromium lädt es erst nach, manche nie. Dort setzt `trennbar` weiche Trennstellen (U+00AD) nach einer kleinen
 * Silbenregel. Hat der Browser ein Wörterbuch, bleibt der Text unverändert — seine Trennung ist besser, und eine weiche
 * Trennstelle im Wort würde sie ausschalten.
 */
const VOKAL = 'aeiouyäöüAEIOUYÄÖÜ';
/** So darf im Deutschen eine Silbe beginnen (mehr als ein Mitlaut); alles andere trennt vor dem letzten Mitlaut */
const ANLAUT = /(?:sch[lmnrw]?|sp[rl]?|st[r]?|ch|ph|th|qu|[bdfgkpt]r|[bfgkp]l|kn|pf|zw)$/i;
/** Fugen-s: „Schulungs|unterlagen", „Arbeits|zeit", „Sicherheits|dienst" */
const FUGE = /(?:ungs|heits|keits|schafts|ions|täts|beits|burts|tags|dienst)$/i;
/** … und Wortteile, vor denen getrennt wird, wo die Silbenregel den Mitlaut herüberzöge („Wochen|abschluss") */
const TEIL = /^(?:ab|an|arbeit|auf|aus|ein|ent|er|über|um|unter)[a-zäöüß]{4}/;

function wortTrennen(wort: string): string {
  const stellen: number[] = [];
  let i = 0;
  while (i < wort.length) {
    if (!VOKAL.includes(wort[i])) { i += 1; continue; }
    while (i < wort.length && VOKAL.includes(wort[i])) i += 1;      // Vokalgruppe (ei, au, ie …) bleibt zusammen
    const von = i;
    while (i < wort.length && !VOKAL.includes(wort[i])) i += 1;     // Mitlaute bis zum nächsten Vokal
    if (i >= wort.length) break;
    const mitte = wort.slice(von, i);
    if (!mitte) continue;
    // Fuge zuerst: die Grenze der Wortteile ist die lesbarste Stelle
    let fuge = -1;
    for (let k = i; k > von; k -= 1) if (FUGE.test(wort.slice(0, k))) { fuge = k; break; }
    if (fuge < 0 && von > 2 && /^[nrlt]$/.test(mitte) && TEIL.test(wort.slice(i).toLowerCase())) fuge = i;
    // „st" allein ist zweideutig (Kis-ten, Be-stand) — dort lieber gar nicht trennen als falsch
    if (fuge < 0 && mitte.toLowerCase() === 'st') continue;
    const anlaut = ANLAUT.exec(mitte)?.[0].length ?? 1;
    stellen.push(fuge >= 0 ? fuge : i - (/^ck$/i.test(mitte) ? 0 : Math.min(anlaut, mitte.length)));
  }
  // Vorn und hinten bleiben mindestens drei Zeichen stehen; welche Stelle gilt, entscheidet der Browser am Platz
  let aus = ''; let zuletzt = 0;
  for (const s of stellen) {
    if (s < 3 || s - zuletzt < 2 || wort.length - s < 3) continue;
    aus += `${wort.slice(zuletzt, s)}\u00AD`; zuletzt = s;
  }
  return aus + wort.slice(zuletzt);
}

const wbuch: Record<string, boolean> = {};
/** Trennt dieser Browser die Sprache von selbst? Einmal gemessen: ein langes Wort in einem schmalen Kasten bricht um — oder nicht. */
function hatWoerterbuch(sprache: string): boolean {
  if (sprache in wbuch) return wbuch[sprache];
  if (typeof document === 'undefined' || !document.body) return false;
  const e = document.createElement('div');
  e.lang = sprache;
  e.style.cssText = 'position:absolute;visibility:hidden;width:60px;font:12px/12px sans-serif;hyphens:auto;-webkit-hyphens:auto';
  e.textContent = sprache === 'en' ? 'internationalization' : 'Dienstbesprechungen';
  document.body.appendChild(e);
  wbuch[sprache] = e.offsetHeight > 18;
  e.remove();
  return wbuch[sprache];
}

const DEUTSCH = /[äöüß]|sch|ung|heit|keit|lich|pf|tz|zt|ieren|haft|wort|arbeit/i;
/**
 * `lang` für einen Kartentext: In der englischen Oberfläche sind die Karten oft trotzdem deutsch, und der Browser trennt
 * nach der Sprache des Elements. Sonst undefined — dann gilt die Sprache der Seite.
 */
export const textSprache = (text: string): 'de' | undefined => (document.documentElement.lang === 'en' && DEUTSCH.test(text) ? 'de' : undefined);

/** Text mit weichen Trennstellen in langen Wörtern — nur zum Anzeigen, nie zum Speichern oder Vergleichen */
export function trennbar(text: string): string {
  // „E-Akte", „S-Bahn": nach einem einzelnen Buchstaben nicht umbrechen (U+2060, unsichtbar)
  if (/\p{L}-\p{L}/u.test(text)) text = text.replace(/(?<![\p{L}\d-])\p{L}-(?=\p{L})/gu, (m) => `${m}\u2060`);
  if (!/\p{L}{10}/u.test(text) || hatWoerterbuch(textSprache(text) ?? document.documentElement.lang ?? 'de')) return text;
  return text.replace(/(?<![\p{L}\d@./_-])\p{L}{10,}(?![\p{L}\d@/_])/gu, wortTrennen);
}
