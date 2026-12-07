// M563: Die Einstellungen in Prüfreihen bedienen — an EINER Stelle.
//
// Die Einstellungen sind ein Blatt aus aufklappbaren Bereichen (aussehen · board · schreiben · suche · ki · sync ·
// konten · daten · leeren). Rund achtzig Reihen brauchen sie nur als Weg (anmelden, sichern, einen Schalter umlegen);
// sie sollen nicht wissen müssen, wie man dorthin kommt. Ändert sich der Aufbau wieder, ändert sich nur diese Datei.
//
//   await einstOeffnen(P, 'sync');          // Zahnrad + Bereich aufklappen
//   await einstBereich(P, 'board', 'ki');   // Einstellungen sind schon offen: Bereiche aufklappen
//   await syncWeg(P, 'Konto');              // Synchronisation → „Verbinden" → Weg wählen (Konto · Ordner · WebDAV · Datei)

/** Die früheren Reiter (bis M563): Wer „Daten" sagt, bekommt alles aufgeklappt, was dort stand */
const FRUEHER = {
  Darstellung: ['aussehen', 'board', 'schreiben'],
  Daten: ['daten', 'sync', 'leeren'],
  Dienste: ['ki', 'suche', 'schreiben', 'konten'],
};
export const BEREICHE = ['aussehen', 'board', 'schreiben', 'suche', 'ki', 'sync', 'konten', 'daten', 'leeren'];

/** Bereiche aufklappen (die Einstellungen müssen offen sein oder gerade aufgehen); schon offene bleiben offen */
export async function einstBereich(P, ...namen) {
  await P.waitForSelector('.einst', { timeout: 15000 });
  const ids = namen.flatMap((n) => FRUEHER[n] ?? [n]);
  for (const id of ids) {
    const kopf = P.locator(`#einst-kopf-${id}`);
    if ((await kopf.getAttribute('aria-expanded')) !== 'true') await kopf.click();
    await P.waitForSelector(`#einst-inhalt-${id}:not([hidden])`, { timeout: 15000 });
  }
}

/** Einstellungen über das Zahnrad öffnen und Bereiche aufklappen */
export async function einstOeffnen(P, ...namen) {
  if (!(await P.locator('.einst').count())) await P.locator('[data-taste="einstellungen"]').first().click();
  await einstBereich(P, ...namen);
}

/** Synchronisation: das Formular zeigen (Knopf „Verbinden", falls es noch zu ist) und den Weg wählen */
export async function syncWeg(P, weg = 'Konto') {
  await einstBereich(P, 'sync');
  if (!(await P.locator('[data-taste="sync-formular"]').count())) await P.locator('[data-taste="sync-verbinden"]').click();
  await P.waitForSelector('[data-taste="sync-formular"]', { timeout: 15000 });
  await P.locator('.seg-weg button', { hasText: weg }).click();
}

/** KI: das Formular zeigen (Knopf „Einrichten" bzw. „Ändern") */
export async function kiFormular(P) {
  await einstBereich(P, 'ki');
  if (!(await P.locator('[data-taste="ki-formular"]').count())) await P.locator('[data-taste="ki-einrichten"]').click();
  await P.waitForSelector('[data-taste="ki-formular"]', { timeout: 15000 });
}

/** Die Namen der Zeilen eines Bereichs in der Reihenfolge der Anzeige — ohne Felder in Formularen und Aufklappern */
export const zeilenNamen = (P, bereich) => P.locator(`#einst-inhalt-${bereich} .einst-zeile`).evaluateAll((zs) => zs
  .filter((z) => !z.closest('.einst-formular, .einst-mehr')).map((z) => z.querySelector('.einst-name')?.textContent.trim() ?? ''));
