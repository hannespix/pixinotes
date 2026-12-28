// M459: Was lib/dates.ts nachlädt — nur die deutsche Erkennung. Ein `import('chrono-node')` brächte alle Sprachen
// mit; über diese Datei schüttelt der Build das Übrige ab.
// M531: dazu Englisch („by Friday") — chrono bringt die englischen Regeln ohnehin mit (Grundeinstellung der Bibliothek)
import { de, en, type Chrono } from 'chrono-node';

/** M621: Wörter vor einem Wochentag, mit denen nie heute gemeint ist („kommenden Montag", „nächste Woche am Montag") */
const NIE_HEUTE = /(?:^|[^\p{L}])(?:n(?:ä|ae)chste[rnsm]?|kommende[rnsm]?|next|coming)\s+(?:(?:woche|week)[\s,]+(?:am\s+|on\s+)?)?$/iu;
/**
 * M621: „nächsten Montag" liest die Bibliothek montags richtig als in einer Woche, „nächster" und „kommenden Montag" aber
 * als heute (sie kennt die Wörter nicht und überspringt sie). „Montag" und „am Montag" bleiben montags heute (M390).
 */
function nieHeute(sprache: Chrono): Chrono {
  const c = sprache.clone();
  c.refiners.push({
    refine: (kontext, ergebnisse) => {
      const heute = kontext.refDate.toDateString();
      for (const r of ergebnisse) {
        if (!r.start.isCertain('weekday') || r.start.isCertain('day') || r.start.date().toDateString() !== heute || !NIE_HEUTE.test(kontext.text.slice(0, r.index))) continue;
        for (const s of [r.start, r.end]) {
          if (!s) continue;
          const d = s.date(); d.setDate(d.getDate() + 7);
          s.imply('day', d.getDate()); s.imply('month', d.getMonth() + 1); s.imply('year', d.getFullYear());
        }
      }
      return ergebnisse;
    },
  });
  return c;
}
export const chronoDe = nieHeute(de.casual);
export const chronoEn = nieHeute(en.casual);
