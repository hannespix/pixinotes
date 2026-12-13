// M585: Auf Zustände warten statt auf die Uhr – gemeinsame Helfer für Prüfreihen.
//
// Eine feste Pause (`waitForTimeout(500)`) ist auf ruhiger Maschine zu lang und unter Last zu kurz. Diese Helfer
// warten, bis eingetreten ist, was die Reihe als Nächstes braucht, und kehren dann SOFORT zurück. Feste Pausen bleiben
// nur, wo die Zeit selbst geprüft wird (Entprellen, „nach 1,5 s Ruhe", Nachweis, dass etwas NICHT passiert) – mit
// Kommentar, warum (docs/AGENTEN.md, „Prüfreihen, die unter Last nicht flattern").
//
//   import { warteBis, bild, stabil, gespeichert } from './warten.mjs';
//   await warteBis(async () => (await P.locator('.toast').count()) > 0);          // bis eine Bedingung gilt
//   await bild(P);                                                               // zwei Bilder: React hat gezeichnet
//   await stabil(() => P.locator('.react-flow__node').count(), { ruhe: 300 });     // bis sich ein Wert nicht mehr ändert
//   await gespeichert(P);                                                        // bis der Stand im localStorage steht

/**
 * Wartet, bis `fn()` etwas Wahres liefert (Node-seitig, `fn` darf async sein). Gibt den Wert zurück; nach `ms` den
 * letzten Wert (falsy) – die Prüfung danach meldet dann den Fehler mit Inhalt, statt hier abzubrechen.
 */
export async function warteBis(fn, { ms = 15000, takt = 50 } = {}) {
  const ende = Date.now() + ms;
  for (;;) {
    let w;
    try { w = await fn(); } catch { w = undefined; }
    if (w || Date.now() >= ende) return w;
    await new Promise((r) => setTimeout(r, takt));
  }
}

/**
 * Wartet `n` gezeichnete Bilder der Seite ab: Nach einem Klick hat React dann gerendert und der Browser gezeichnet.
 * Ersetzt kurze „Luft holen"-Pausen vor Locator-Aktionen. Steht das Fenster still (kein Bild in 1 s), geht es weiter.
 */
export function bild(P, n = 2) {
  return P.evaluate((n) => new Promise((fertig) => {
    let i = 0;
    const halt = setTimeout(fertig, 1000);
    const f = () => { i += 1; if (i >= n) { clearTimeout(halt); fertig(); } else requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }), n).catch(() => {});
}

/**
 * Wartet, bis `fn()` für `ruhe` ms denselben Wert liefert (JSON-Vergleich) – etwa „die Karten haben sich gesetzt"
 * oder „der Abgleich hat nichts mehr nachgeliefert". Gibt den Wert zurück.
 */
export async function stabil(fn, { ruhe = 400, ms = 15000, takt = 50 } = {}) {
  const ende = Date.now() + ms;
  let letzter = JSON.stringify(await fn());
  let seit = Date.now();
  while (Date.now() < ende) {
    await new Promise((r) => setTimeout(r, takt));
    const jetzt = JSON.stringify(await fn());
    if (jetzt !== letzter) { letzter = jetzt; seit = Date.now(); } else if (Date.now() - seit >= ruhe) break;
  }
  return letzter === undefined ? undefined : JSON.parse(letzter);
}

/**
 * Wartet, bis der gespeicherte Stand (`localStorage['pixinotes-board']`) `bedingung(state)` erfüllt – ohne Bedingung,
 * bis er sich `ruhe` ms nicht mehr ändert (der Speicher schreibt verzögert). Gibt den Stand zurück.
 */
export async function gespeichert(P, bedingung, { ruhe = 400, ms = 15000 } = {}) {
  const lesen = () => P.evaluate(() => localStorage.getItem('pixinotes-board')).catch(() => null);
  if (bedingung) {
    const ok = await warteBis(async () => { const t = await lesen(); const s = t ? JSON.parse(t).state : null; return s && (await bedingung(s)) ? s : null; }, { ms });
    if (ok) return ok;
  }
  const t = await stabil(lesen, { ruhe, ms });
  return t ? JSON.parse(t).state : null;
}

/** Die Ansicht der Fläche steht still (Einpassen/Schwenken mit Animation ist fertig): Transform `ruhe` ms gleich */
export function ansichtRuhig(P, { ruhe = 200, ms = 8000 } = {}) {
  return stabil(() => P.evaluate(() => document.querySelector('.react-flow__viewport')?.style.transform ?? '').catch(() => ''), { ruhe, ms });
}

const OFFEN = '[role="dialog"][aria-modal="true"], [role="menu"]';
/**
 * Escape drücken und warten, bis ein offener (modaler) Dialog bzw. ein offenes Menü weniger da ist (statt einer festen
 * Pause). Nur modale Dialoge zählen: Leisten wie „Aufgaben" sind auch role="dialog", schließen aber nicht mit Escape.
 * War nichts offen (Escape beendet nur das Bearbeiten), genügen zwei Bilder.
 */
export async function escapeZu(P, { ms = 5000 } = {}) {
  const vorher = await P.locator(OFFEN).count().catch(() => 0);
  await P.keyboard.press('Escape');
  if (vorher) await warteBis(async () => (await P.locator(OFFEN).count().catch(() => 0)) < vorher, { ms });
  await bild(P);
}

/** Nach `goto`: die App steht (Fläche oder ein Dialog davor) und hat zwei Bilder gezeichnet */
export async function geladen(P, { ms = 20000 } = {}) {
  await P.waitForSelector('.react-flow__pane, [role="dialog"]', { timeout: ms }).catch(() => {});
  await bild(P, 3);
}
