# M621 — Feinschliff: nichts blendet, nichts liegt halb verdeckt
PR: siehe Merge-Titel „… (M621)" · Prüfreihe: `pruefungen/m621-feinschliff.mjs` (Port 5621) · Datum: 2026-12-28

## Warum
Zweiter Rundgang am Bildschirm nach M618/M619. Im Dunkeln leuchteten Prozess-Formen und Termine fast weiß (Leuchtdichte
rund 0,9 neben Karten von 0,02), Rahmen lagen als helles Mittelgrau dahinter. Beschriftungen von Pfeilen steckten halb
unter Karten („ozess dazu"), im Beispiel „E-Akte" überdeckten sich Zeitplan, Rahmentitel und Notiz. Kleineres kam dazu:
einzelne Kachel in der zweiten Zeile, umbrechende Frist, ein Baum, der mit jedem Besuch länger wurde.

## Was
- **Dunkel:** Formen, Rahmen und Termine zeigen einen ruhigen Ton **derselben** Farbe, Schrift ≥ 4,5:1. Dunklere eigene
  Farben bleiben genau. Gespeichert und exportiert (Bild, PDF) wird unverändert die gewählte Farbe.
- **Beschriftung am Pfeil:** auf dem Pfeil; fehlt der Platz, daneben; zwischen zwei hohen Karten hochkant auf der Linie.
  Gewählt oder beim Tippen liegt sie waagerecht über den Karten.
- **Beispiele** (nur neue): „E-Akte" ohne Überdeckung, „Meldepflichtig?" und „Genehmigt?" passen in ihre Raute.
- **Übersicht:** Kacheln werden bis 152 statt 200 breit, wenn dadurch weniger Zeilen nötig sind — nie auf Kosten der Schrift.
- **Frist auf Tickets:** immer eine Zeile. Ist die Spalte schmal, entfällt der Wochentag, bei „überfällig!" zuletzt das Datum.
- **Spalte links:** Das Projekt, in dem man ist, geht von selbst auf und beim Wechsel wieder zu. Von Hand Geöffnetes bleibt.
- **Fokusring** an den Aufklappern „Technische Einzelheiten" (Fehlerkasten) und „Für Betreiber" (Outlook-Fenster).
- **Zielkarte gewählt:** nur der Auswahlrahmen. Der goldene Rand aus M614 lag sonst als zweite Linie dicht darin (M586).
- **Fristen lesen:** „nächster Montag" und „kommenden Montag" sind montags in einer Woche, nicht heute (alle Wochentage,
  auch englisch „coming Monday"). „Montag" und „am Montag" bleiben montags heute, solange die
  Uhrzeit (ohne Angabe: Mittag) nicht vorbei ist.
- **Kreisdiagramm:** Zahlen in schmalen Stücken sitzen mittig statt auf der weißen Trennlinie.

## Wie (Architektur)
- `lib/lesbareSchrift.ts` `nachtPapier(farbe)`: dunkelt helle Füllungen auf Leuchtdichte 0,54 ab und macht sie satter (sonst
  bliebe von blassem Pastell Grau); `null` = dunkel genug. In JS statt `oklch(from …)`: Chromium verliert bei sehr
  blassen Farben den Farbton (`none`), Hellblau wurde Rosa. Ergebnis als `--shape-nacht` am Element.
- Alle Nacht-Regeln gelten nur unter `[data-theme='dark']:not([data-alles-zeigen])` — das Attribut steht während jeder
  Aufnahme (`allesZeigen`), darum bleibt der Export, wie er war. Neue Nacht-Farben brauchen dieselbe Bedingung.
- Rahmen: `--rahmen-nacht` (`nachtTon`) mit `--nacht-rahmen-anteil` auf dem Grund. Wochenplan: Klasse `nacht`, `--block`.
- `lib/wegSuche.ts` `labelPlatz`: Reihenfolge auf dem Weg → daneben → hochkant (`Weg.hoch`) → nächster freier Fleck. Der
  Umkreis `w.f` schließt die Beschriftung ein, damit eine Karte, die nur ihr nahe kommt, neu rechnen lässt. Gerechnet wird
  wie bisher nur, wenn sich ein Weg ändert, nicht je Bild (M491).
- `Overview.tsx` `layoutHierarchy`: `mass(b)` zählt Zeilen und größte Breite; eine schmalere Kachel gilt nur, wenn die
  Zeile in die bisherige Breite passt (die Breite bestimmt die Größe der Schrift). Die Breite steht fest,
  solange die Struktur dieselbe ist (`kachel`, `structureKey`): Nach dem Ablegen bleibt der Ausschnitt stehen, neue Maße
  liefen sonst rechts aus dem Bild (m602 B). Schmale Kacheln sind etwas höher (`bh`), damit die Vorschau Platz behält.
- `Navigation.tsx`: `offeneProjekte` = nur von Hand; das eigene kommt aus `aktivesProjekt`, `zu` merkt „eigenes zugeklappt".
  `nachlauf` (600 ms) hält das vorige Projekt offen, bis ein Doppelklick (Umbenennen) sicher vorbei ist.

- `lib/chronoKern.ts` `nieHeute`: ein eigener Nachschritt der Datumserkennung. Die Bibliothek kennt nur „nächsten/m", die
  anderen Formen überspringt sie und liest den bloßen Tag. Alle Leser (Fristen, Kalender, Pfeil, KI-Beleg) nehmen ihn mit.

## Nachlauf (eigener PR): Pfeil anklicken wählt aus, Entf löscht
Ein Klick auf die Mitte eines Pfeils ohne Beschriftung öffnete „Beziehung…"; Entf wirkte im leeren Feld, der Pfeil blieb,
und am Finger ging die Tastatur auf. Ursache: Das leere Schild ist unsichtbar, nimmt aber Klicks an (`pointer-events: all`).
Seit M618 (Kasten so breit wie sein Text) sitzt sein „+" genau auf der Mitte; davor lag dort nur der Rand. m391 F3 hatte das
gemeldet; ich hielt es für einen Fehler der Reihe und habe trotzdem gemergt.
- **Regel** (`LabeledEdge.tsx`, `nurWaehlen`): Ist der Pfeil beim Drücken noch nicht gewählt, wählt der Klick nur aus.
  Geschrieben wird im Schild des gewählten Pfeils. Eine sichtbare Beschriftung ändert die Maus wie bisher sofort (m618 C3),
  der Finger beim zweiten Tipp.
- **Unsichtbares ✕:** Fuhr die Maus über das leere Schild, waren daneben auch „Stil" und ✕ klickbar, ohne sichtbar zu
  sein: Ein Klick knapp neben die Mitte konnte den Pfeil löschen. Diese Knöpfe gibt es dort jetzt erst nach der Auswahl.
- Prüfpunkt K in m621: Maus und Finger, mit und ohne Beschriftung, vier Stellen, Entf und Rückgängig. m391 unverändert grün.

## Alte Reihen, die flatterten oder rot waren
- **m582** („2%" im Kreis): Die App lag falsch. Mermaid setzt die Grundlinie auf den Schwerpunkt des Stücks, die Zahl
  rutschte auf die Trennlinie (3,2–4,1:1). Behoben mit `dominant-baseline: central`; Reihe unverändert.
- **m586** (Kontaktkarte, eine Linie zu viel): Die App lag falsch (goldener Rand, siehe oben). Die feste Pause von 200 ms
  traf mal vor, mal in das Aufleuchten nach 230 ms, darum fiel es nur manchmal auf. Die Reihe wartet jetzt auf den
  Endzustand; die Erwartung ist dieselbe.
- **m578 D3** (Montag, 28.12.): Die Reihe rechnete falsch. Im Text steht „Workshop Montag 9:00–12:00" ohne „nächsten", das
  ist montags vor 9 Uhr heute; die Erwartung begann immer bei morgen.
- **m615 P1** (Rechenzeit): Die Messung lag falsch. `TaskDuration` läuft in der Vorgabe in Uhrzeit und zählt das Warten auf
  einen freien Kern mit (unter Last 17,0 statt 11,7 ms, ruhig gleich). Jetzt `threadTicks`; Grenzen 10 und 24 ms bleiben und
  gelten ohne Umrechnung auf die Last, also strenger als vorher.

## Geänderte Erwartungen in alten Reihen (Verhalten bewusst neu)
- m619 U5: Bei 1440 steht „Werkzeugkasten" jetzt in der ersten Zeile (prüft m621 U1). Umbruch und Zug über Zeilen hinweg
  misst U5–U7 deshalb bei 1120; die nächste Zeile beginnt dort mit „Selbstorganisation".
- m509 C: „Nur hier" liegt in einem verlassenen, jetzt zugeklappten Projekt; die Reihe klappt es vor dem Klick auf.

## Grenzen / offen
- Bestehende Boards ordnet nichts um; auch ein schon geladenes Beispiel bleibt, wie es ist.
- Im sehr weiten Zoom am Telefon wächst der Rahmentitel mit und kann eine Beschriftung berühren (weiter Zoom: M620).
