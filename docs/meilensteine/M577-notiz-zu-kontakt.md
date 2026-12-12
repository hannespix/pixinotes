# M577 — Pfeil von der Notiz zum Kontakt übernimmt die Kontaktdaten
PR: #281 · Prüfreihe: `pruefungen/m577-notiz-zu-kontakt.mjs` (Port 5577) · Datum: 2026-12-12

## Warum
Nutzerwunsch: „Wenn in einer Notiz Kontaktdaten zu finden sind, soll man diese mit einem Pfeil zu einer Kontaktkarte
verbinden und daraus sollen dann die Kontaktdaten in die Contact Card extrahiert werden."
Ergänzung des Eigentümers: Langfristig sollen alle sinnvollen Pfeile zwischen Modulen Daten tragen (auch KI-gestützt).
M577 baut deshalb den ersten Fall eines kleinen allgemeinen Mechanismus — eine Tabelle „Quelle-Art × Ziel-Art →
Leser + Übernahme" — statt eines Sonderfalls.

## Was
- **Pfeil ziehen** (Maus oder Finger, vom Anschlusspunkt) von einer Notiz zu einer Kontakt-Karte **oder umgekehrt**:
  Quelle der Daten ist immer die Notiz. PixiNotes liest Name, Funktion, Firma, Rufnummern mit Art, E-Mail, Anschrift
  und Webseite aus dem Notiztext — auf dem Gerät, ohne KI, mit demselben Leser wie Visitenkarte (M575) und
  Mail-Signatur (M457).
- **Regel wie M575:** leere Felder füllen und 20 s leise markieren; wo schon etwas steht, ein **Vorschlag** unter den
  Daten („Aus der Notiz – hier stand schon etwas:", Übernehmen/Dazunehmen, Verwerfen, Alle …). Unsicheres wird **nicht
  geraten**: Fließtext der Notiz kommt in kein Feld und auch nicht ins Notizfeld des Kontakts. Ein leerer Kontakt
  verlässt danach sein Formular und zeigt die Daten.
- **Mehrere Personen in einer Notiz:** nie mischen. Der Kontakt nimmt den Block, der zu ihm passt (gleicher Name,
  gleiche E-Mail oder Rufnummer). Ist er leer und es gibt mehrere, oder nennt die Notiz eine **andere** Person als
  den Kontakt, fragt die Karte: „In der Notiz stehen 2 Personen – welche gehört hierher?" mit je „Übernehmen" und
  „Keine davon". Vor der Antwort ändert sich nichts.
- **Rückgängig:** Der Pfeil ist ein Schritt, die Übernahme ein zweiter. Das erste Strg+Z (oder „Rückgängig" im
  Hinweis) nimmt **nur die Übernahme**, der Pfeil bleibt; das zweite nimmt den Pfeil. Begründung: wie bei der
  Visitenkarte (Bild bleibt, Felder gehen) — wer den Pfeil wollte, aber nicht diese Daten (falsche Person, schon
  gepflegt), muss den Pfeil nicht neu ziehen; wer beides nicht wollte, drückt zweimal. Wiederholen bringt beides
  zurück, ohne ein zweites Mal zu lesen.
- **Nichts gefunden:** ruhiger Hinweis „In der Notiz stehen keine Kontaktdaten – der Pfeil bleibt.", kein Fehler.
- **Später:** Im ⋯ (oder per Rechtsklick) eines Kontakts mit Pfeil zu einer Notiz steht **„Aus verbundener Notiz
  übernehmen"** (bei Mail/Bild entsprechend, bei mehreren Arten „Aus verbundenen Karten übernehmen") — z. B. nachdem
  die Notiz ergänzt wurde. Spätere Änderungen an der Notiz übernimmt **nichts automatisch**.
- **Weitere Einträge (Bonus):** Pfeil **Mail → Kontakt** (Kopf und Signatur, `signaturLesen` aus M457; zitierter
  Verlauf bleibt draußen) und **Bild → Kontakt** (erkannter Text des Bildes, M452; fehlt er, wird er jetzt auf dem
  Gerät erkannt). Dieselben Regeln.

## Wie (Architektur)
- **Tabelle** `src/lib/pfeilUebernahme.ts` (nachgeladen): `EINTRAEGE: PfeilEintrag[]` (Quelle, Ziel, Leser) und
  `ZIELE: Record<ZielArt, PfeilZiel>`. Ablauf `uebernahme(boardId, zielId, quellIds, anlass)`: alle Quellen lesen →
  Kandidaten sammeln → `ziel.waehlen` → `ziel.uebernehmen` oder `ziel.wahlAnbieten`; Hinweis mit `showToast(…,
  'schritt')` (M390: „Rückgängig" nimmt genau diesen Schritt). Einstiege: `nachEigenemPfeil(boardId, a, b)`,
  `ausVerbundener(boardId, zielId)`, `wahlTreffen(zielId, i | null)`, `verbundeneQuellen(board, zielId)`.
- **Paare im Start-Paket** `src/lib/pfeilUebernahmeArten.ts` (klein): `PFEIL_UEBERNAHME_PAARE`,
  `pfeilUebernahmePaar(a, b)`, `quellArtenFuer`, `verbundeneQuellArten`, `QUELLE_NAME` (Menütext, Dativ). Der Store
  lädt die Tabelle nur, wenn das Paar passt. **Neue Paare in beiden Dateien eintragen** — Prüfreihe m577 K2
  vergleicht.
- **Auslöser = eigene Handlung:** einzig `store/kanten.ts` `onConnect` (React Flow ruft es beim Ziehen eines Pfeils,
  Maus wie Finger) und der Menüpunkt in `SelectionToolbar.tsx` (`data-taste="aus-verbundener"`). Abgleich (Konto,
  Ordner, zwischen Fenstern), Live-Team, Rückgängig/Wiederholen, Import, MCP und KI-Pläne legen Pfeile über den
  Board-Stand bzw. `addLabeledEdge` an und kommen nie an `onConnect` vorbei — kein Kreisel (M524). Nur lesbare Boards
  (`geteiltRolle === 'lesen'`) lösen nichts aus.
- **Leser Notiz** `src/lib/kontaktAusText.ts` `kontakteInText(text)` (rein, ohne Store/DOM): Notiz → Klartext über
  `blocksToText` (lib/serialize.ts); Zeilen säubern (Aufzählungszeichen, Kästchen), an Kommas teilen; Sätze
  (≥ 6 Wörter oder Satzzeichen am Ende) und Überschriften („Kontakt:") weglassen; „Name:", „Firma:", „Funktion:" …
  als sichere Angaben; Name mitten im Satz („Rückruf von Anna Berg") herauslösen, wenn der Vorname bekannt ist;
  ein neuer sicherer Name beginnt eine neue Person. Je Person `visitenkarteLesen(zeilen, { notiz: true })`.
- **Notiz-Modus im Leser** `visitenkarteLesen(…, { notiz: true })` (lib/visitenkarteText.ts): Name nur mit Beleg
  (bekannter Vorname oder Spur in der E-Mail-Adresse, Schwelle 5 statt 2,5 — deutsche Hauptwörter „Neue Kunden"
  sehen sonst wie Namen aus), Funktion und Firma nur nahe am Namen und ohne Satzzeichen, keine Rückfall-Regeln über
  Schriftgröße/Lage. Ohne Option unverändert (m575 misst weiter dieselbe Trefferquote). `VORNAMEN` und `wieName` sind
  dafür exportiert.
- **Ziel Kontakt** `src/lib/kontaktUebernahme.ts` `kontaktZiel`: `waehlen` (gleiche Person über `gleichePerson` —
  E-Mail, Rufnummer, `personSchluessel`; sonst leerer Kontakt bzw. Kandidat ohne Namen → nehmen; andere Person oder
  mehrere → fragen), `uebernehmen` (`vkZusammenfuehren(alt, neu, [])` — Unsicheres leer —, ein Schritt über
  `pushHistory`/`pushHistoryBoards` + `mutedHistory`), Anzeige über `lib/visitenkarteStand.ts`.
- **Gerätezustand** `VkStand` (lib/visitenkarteStand.ts) neu: `quelle` („der Notiz" — Titel der Vorschläge),
  `wahl` (`{ titel, kandidaten }`), `liest: 'pfeil'`. Die Visitenkarte setzt `quelle`/`wahl` zurück, wenn sie liest.
  Anzeige in `KontaktVisitenkarte.tsx` `VkHinweise` (`.vk-wahl`, `data-taste="pfeil-wahl"`, `"pfeil-wahl-keine"`).
- **Start:** Ins Start-Paket kommt nur `pfeilUebernahmeArten.ts` (rund 1 KB); Leser, Tabelle und Ziel laden beim
  ersten passenden Pfeil (Chunk `pfeilUebernahme`). Ein Pfeil Notiz → Notiz lädt nichts (m577 K1).

## Schnittstelle für weitere Einträge (auch KI)
```ts
interface PfeilKandidat { label: string; unter?: string; felder: unknown }     // felder: Form kennt das Ziel
interface PfeilLeser {
  art: 'geraet' | 'ki';
  dienst?: () => string;               // nur 'ki': wem die Daten geschickt werden — steht in der Rückfrage
  lesen(quelle: AppNode, ziel: AppNode, boardId: string): Promise<PfeilKandidat[]>;
  leer?(quelle: AppNode): string;      // Hinweis, wenn nichts gefunden
}
interface PfeilEintrag { quelle: string; ziel: string; leser: PfeilLeser; ki?: PfeilLeser }
interface PfeilZiel {
  art: string; datenWort: string;      // „Kontaktdaten" — für „In der Notiz stehen keine …"
  waehlen(ziel, kandidaten): number | 'frage';
  uebernehmen(boardId, zielId, kandidat, aus): { text: string; geaendert: boolean };   // Leeres füllen, Rest Vorschlag, EIN Schritt
  wahlAnbieten(zielId, titel, kandidaten): void;   // Antwort über wahlTreffen(zielId, i | null)
  liest(zielId, an): void;
}
```
- **Neuer Eintrag** (z. B. Notiz → Kanban, Mail → Kalender): Leser schreiben (ohne Store, ohne Netz), Eintrag in
  `EINTRAEGE`, Paar in `PFEIL_UEBERNAHME_PAARE`, Menütext in `QUELLE_NAME`; für ein neues Ziel einen `PfeilZiel` in
  `ZIELE` (Übernahme als ein Schritt, nichts überschreiben, Wahl statt Mischen). Erkennung „eigene Handlung",
  Hinweise, Rückgängig und Menüpunkt kommen aus dem gemeinsamen Ablauf.
- **KI-Leser (noch nicht gebaut):** `ki: { art: 'ki', dienst: () => 'OpenAI …', lesen }` am Eintrag. Er läuft **nie**
  beim Pfeil-Ziehen, sondern nur über einen eigenen Menüpunkt („Mit KI genauer übernehmen …"), der vorher wie M575
  „Mit KI genauer lesen" fragt und `dienst()` nennt; nur bei eingerichteter KI (`aiReady`). Die Antwort läuft durch
  `kontaktVonAussen` bzw. die Prüfung von außen des Ziels und dieselbe Wahl/Übernahme.

## Prüfreihe
`pruefungen/m577-notiz-zu-kontakt.mjs`: A Maus, leerer Kontakt, Feld für Feld · B umgekehrte Richtung · C vorhandene
Felder bleiben, Vorschläge, Übernehmen, Strg+Z · D zwei Personen (Wahl, passender Name, andere Person, „Keine davon",
Kontrast) · E nichts gefunden · F Rückgängig/„Rückgängig" im Hinweis/Wiederholen · G Pfeil beim Laden löst nichts
aus, Menüpunkt später · H zweites Fenster (Abgleich) und Board-Import lösen nichts aus · I Finger (CDP-Berührung vom
Anschlusspunkt) · J Mail → Kontakt, Bild mit erkanntem Text → Kontakt · K Start-Paket, Paare = Tabelle.

## Grenzen / offen
- Der Leser ist eine Heuristik ohne KI: Namen mit seltenem Vornamen zählen nur mit Beleg (E-Mail-Adresse oder
  „Name:"); stehen zwei Personen ohne bekannte Vornamen und ohne „Name:" untereinander, werden sie nicht getrennt
  (sie landen als eine Person mit Vorschlägen bzw. ohne Namen). Zwei Personen in **einer** Zeile werden nicht
  getrennt.
- Fließtext mit Rollen-Wort direkt neben dem Namen („Projektleiter") kann als Funktion gelesen werden — dann hilft
  der Vorschlag bzw. Strg+Z.
- Die Feldliste im Hinweis („Name, Funktion, …") wird im Englischen als Ganzes nicht übersetzt (wie M575).
- Abgleich zwischen zwei Geräten über das Konto ist nicht eigens nachgestellt: Der Weg ist derselbe wie zwischen zwei
  Fenstern (Stand kommt an, `onConnect` läuft nicht) — m577 H prüft Fenster und Import.
- Bild → Kontakt liest nur den erkannten Text (ohne Lage/Schriftgröße). Für Visitenkarten bleibt „Bild auf die
  Kontakt-Karte ziehen" (M575) der genauere Weg.
- Kein KI-Leser in M577 (Schnittstelle steht, siehe oben).
