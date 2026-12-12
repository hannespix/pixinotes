# M572 — Platz tauschen in vollen Rahmen
PR: siehe Merge-Titel „… (M572)" · Prüfreihe: `pruefungen/m572-platz-tauschen.mjs` (Port 5572) · Datum: 2026-12-12

## Warum
Offene Grenze aus M567: In einem dicht gefüllten Rahmen weicht eine Karte nur so weit aus, wie der Rahmen Platz lässt;
die vierte Stufe der Kette und jede Karte am Rahmenrand bleibt liegen, und nach dem Ablegen überdecken sich zwei Karten.
Wer einen angeordneten Rahmen (Reihe oder Raster) umsortieren will, muss Karten erst hinaus- und wieder hineinziehen.

## Was
- **Aufrücken in der Reihe:** Zieht man in einem vollen Rahmen eine Karte auf eine andere derselben Zeile, rücken das
  Ziel und alle Karten dazwischen um einen Platz zum frei gewordenen hin — wie beim Umsortieren einer Liste. Die Reihe
  wird mit den alten Lücken neu gesetzt; darum passt es auch mit ungleich breiten Karten.
- **Aufrücken im Raster:** In einem Raster (andere Zeile) wird in Lesereihenfolge umsortiert: wer zwischen Heimplatz und
  Ziel liegt, rückt einen Platz weiter (Zeile für Zeile) und nimmt genau die Ecke seines neuen Platzes ein.
- **Spalte, Tausch:** Passt das nicht (ungleich große Plätze), rücken die Karten einer Spalte auf; sonst tauschen Ziel und
  gezogene Karte den Platz. Passt nichts davon, bleibt es beim Ausweichen aus M567.
- **Beim Ablegen** rastet die gezogene Karte in den frei gewordenen Platz ein (gleitet von der Loslass-Stelle hin). Zieht
  man sie zurück über ihren alten Platz, gleiten alle zurück und sie rastet wieder dort ein.
- Nur Anzeige im Zug; in den Stand kommt alles erst beim Ablegen, im selben Strg+Z wie der Zug. Keine Karte verlässt ihren
  Rahmen (Mittelpunkt-Regel, M149), nichts liegt danach übereinander, der Rahmen wächst nicht.
- **Hat der Rahmen Platz, ändert sich nichts:** Getauscht wird nur, wo das Ausweichen nicht aufgeht.
- Unverändert: Stillhalten = Stapeln (geht vor, ein laufender Tausch wird zurückgenommen), Alt = frei, Finger wie Maus,
  „weniger Bewegung", mehrere gezogene Karten (kein Tausch, nur Ausweichen). Keine neuen
  Schalter.

## Die Regel (genau)
Je Zug-Ereignis (`ordnen` in `zugStarten`):
1. Gibt es keinen „gemeinten" Platz: Ausweichen wie M567 (`aus.setze`). Steht die gezogene Karte danach zu mindestens
   `TAUSCH_AB` (30 % der kleineren Fläche) über einem Geschwister-Platz und geht das Ausweichen nicht auf
   (`aus.ungeloest()`: eine Karte bleibt liegen, oder eine ausgewichene liegt jetzt auf einer, auf der sie vorher nicht
   lag), wird der Plan für diesen Platz gerechnet (`tauschPlan`); passt er, ist der Platz gemeint (`aus.lege`).
2. Solange ein Platz gemeint ist, liegt der Plan fest. Ein anderer Platz (auch der Heimplatz) löst ihn nur ab, wenn er
   mindestens `TAUSCH_AB` und um `TAUSCH_WECHSEL` (15 Prozentpunkte) mehr gedeckt ist; aufgegeben wird er erst unter
   `TAUSCH_LOS` (8 %) — dann gleiten alle zurück und es gilt wieder 1.
3. Ein Plan (`tauschPlan`, reine Rechnung): Reihe (`REIHE_DECKUNG` 50 % senkrechte Deckung) → Raster in Lesereihenfolge →
   Spalte → Tausch. Er gilt nur, wenn danach nichts überlappt (gegen alle Karten an ihrem Platz und untereinander), jede
   bewegte Karte zur Grenze aus M567 passt (`gilt`) und die gezogene im selben Rahmen landet.
„Geschwister" sind die ausweichbereiten Karten mit genau derselben Menge Rahmen wie die gezogene beim Greifen (nur bei
einer einzelnen gezogenen Karte).

## Wie (Architektur)
- **Nur `src/lib/ziehGefuehl.ts`** (nachgeladen, Start-JS unverändert):
  - `ausweichen(…)` bekommt `lege(plan)` (feste Lagen je Karte über dasselbe `setzen` — `ende`, `beruehrt`, `zurueck`
    gelten unverändert) und `ungeloest()` (nur gerechnet, wenn ein Platz zu 30 % gedeckt ist).
  - Neu: `tauschPlan(heim, ziel, geschwister, andere, daheim)`, `leseFolge`, `quer`, `ueberlappt`, Typen `Platz`,
    `TauschPlan`, Konstanten `TAUSCH_AB`, `TAUSCH_WECHSEL`, `TAUSCH_LOS`, `REIHE_DECKUNG`.
  - `zugStarten`: Geschwister, Heimplatz und Rahmen-Zugehörigkeit einmal beim Greifen; `ordnen()` ersetzt die zwei
    Aufrufe von `aus.setze(box)`; `verweilt` (Stapeln) und Alt nehmen einen Tausch zurück (`tauschAus`); `ende` hängt die
    Landung der gezogenen Karte an die Lagen. Board.tsx übernimmt sie unverändert (`setNodePositions` in `mutedHistory`,
    `aufloesen` → `aufStapelGleiten` lässt die Karte von der Loslass-Stelle auf den Platz gleiten — derselbe Weg wie beim
    Stapeln, M504).
- **Leistung:** Je Zug-Ereignis eine Schleife über die Geschwister (Deckung); `ungeloest` nur über Platz ≥ 30 %;
  `tauschPlan` nur beim Wechsel des gemeinten Platzes (Rahmen mit 25 Karten: 25 × alle Karten Vergleiche). Im Zug wird
  nichts ein- oder ausgehängt und nichts aus dem Stand gelesen (M491/M525).

## Messwerte
- 200 Karten in acht vollen Rahmen (5 × 5, Zoom 0,23), Zug quer durch einen Rahmen: Median 16,7 ms je Bild (m572 L2;
  p90 50–67 ms auf der belegten Maschine ohne Grafikkarte — derselbe Aufbau wie m567 L2).
- Gegenprobe: dieselbe Prüfreihe gegen den Stand vor M572 → 15 von 35 Prüfpunkten rot (R1, R3, R4, M1, G1–G3, U1, U2,
  H1, H2, V1, F1, F2, L4): nichts rückt auf, nach dem Ablegen überdecken sich Karten (R4 r0/r2, G3 g4/g7, L4 k44/k49), und
  zwischen zwei Plätzen wechselte die Nachbarin vorher bei jedem Zittern ihr Ziel (V1).

## Grenzen / offen
- **Rahmen wachsen nicht mit (Teil 2 nicht umgesetzt).** Geprüft und verworfen, weil es mit drei bestehenden Regeln
  kollidiert: (1) Die Mitgliedschaft hängt am Mittelpunkt (M149/M150) — eine ausweichende Karte könnte höchstens bis zur
  Hälfte über den Rand rücken, der Rahmen wüchse um eine halbe Karte und das Raster wäre danach verschoben. (2) M542
  lässt nur Rahmen mit Auto-Größe wachsen und prüft beim Wachsen keine Nachbar-Rahmen; das zu ergänzen ändert ein
  bestehendes Verhalten außerhalb des Zugs. (3) „Erst tauschen, nur wenn das nicht passt wachsen" hieße, je Zug-Ereignis
  zwischen zwei Ausweich-Grenzen umzuschalten — ohne eigene Hysterese flattert das an der Grenze, mit ihr wird die Regel
  undurchsichtig. Der häufigste Fall für „Rahmen soll wachsen" ist ohnehin ein anderer: eine Karte **von außen** in einen
  vollen Rahmen legen (Einfügen statt Tauschen). Vorschlag für einen eigenen Meilenstein: Einfügen in Lesereihenfolge,
  die letzte Karte rückt auf einen neuen Platz, ein Rahmen mit Auto-Größe wächst um genau einen Platz, wenn dabei kein
  Nachbar-Rahmen berührt wird.
- Getauscht wird nur innerhalb desselben Rahmens (dieselbe Menge Rahmen) und nur mit einer gezogenen Karte; Karten, die
  beim Greifen schon unter der gezogenen lagen (Stapel), nehmen nicht teil.
- Ein Raster wird über Zeilen erkannt (senkrechte Deckung ≥ 50 %). Unordentliche Rahmen ergeben eine Lesereihenfolge,
  deren Plätze oft nicht passen — dann greifen Spalte/Tausch oder das Ausweichen.
- Stillhalten über einer Karte stapelt weiterhin (M504); wer tauschen will, lässt ohne Pause los. Der Stapel-Zeiger ist
  der Griff der Karte — steht er über keinem Ziel (genau ausgerichtete Reihe, Griff knapp über dem Ziel), wird nicht
  gestapelt, und Loslassen tauscht.
- Der Tausch gilt für Karten in Rahmen; frei liegende Karten weichen weiter nur aus (M481/M485).

## Prüfreihe
`m572-platz-tauschen` (misst Pixel und den gespeicherten Stand): R volle Reihe (Aufrücken im Zug nur Anzeige, abgelegt im
Stand, keine Überdeckung, ein Strg+Z) · M von rechts nach links, Rahmen nicht gewachsen, Rahmen ziehen → alle wandern mit
· G Raster 3 × 3 in Lesereihenfolge · U ungleich breit · H zurück auf den Heimplatz · K nichts passt → Ausweichen ·
V kein Flattern zwischen zwei Plätzen · S Stapeln geht vor · A Alt · F Finger · P mit Platz kein Tausch · L 200 Karten in
acht vollen Rahmen (Takt, kein Rahmenwechsel, keine Überdeckung) · T Texte.
