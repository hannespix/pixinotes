// M622: Der Weg zu Leiste und Griffen einer gewählten Karte – derselbe, den der Nutzer geht. Seit M622 zeigt ein Klick
// oder Tipp auf eine Karte nur ihren Rand („Erst lesen, dann bearbeiten"); die Werkzeuge holt der sichtbare Knopf:
// ⋮ neben der Karte auf dem Board, „Bearbeiten" in der Fußzeile der offenen Karte. Wer in einer Prüfreihe an der
// Auswahl-Leiste, den Griffen oder den Karten-Aktionen der Fußzeile arbeitet, ruft davor `werkzeugeHolen(P)`.
//
//   import { werkzeugeHolen, werkzeugeWeg } from './werkzeuge.mjs';
//   await P.mouse.click(x, y); await werkzeugeHolen(P);
//   await P.click('.sel-toolbar [data-taste="duplizieren"]');

const KNOPF = '.karten-knopf, [data-taste="fokus-bearbeiten"]';

const umschalten = async (P, an, ms) => {
  const ziel = P.locator(KNOPF).filter({ visible: true }).first();
  // Mehrere gewählte Karten zeigen die Leiste von selbst – dort gibt es keinen Knopf
  const ende = Date.now() + ms;
  for (;;) {
    if (an && await P.locator('.react-flow__node.selected').count() > 1 && await P.locator('.sel-toolbar').count()) return true;
    if (await ziel.count()) break;
    if (Date.now() > ende) throw new Error(`Kein Knopf für die Werkzeuge zu sehen (${KNOPF}) – ist eine Karte gewählt?`);
    await new Promise((r) => setTimeout(r, 40));
  }
  if ((await ziel.getAttribute('aria-expanded')) !== String(an)) await ziel.click({ timeout: ms });
  await P.waitForSelector(`:is(${KNOPF})[aria-expanded="${an}"]`, { timeout: ms });
  return true;
};

/** Holt die Werkzeuge der gewählten bzw. offenen Karte; stehen sie schon da, geschieht nichts */
export const werkzeugeHolen = (P, ms = 6000) => umschalten(P, true, ms);
/** … und nimmt sie wieder weg */
export const werkzeugeWeg = (P, ms = 6000) => umschalten(P, false, ms);
