# M606 — Referentenansicht und Publikum
PR: #313 · Prüfreihe: `pruefungen/m606-referentenansicht.mjs` (Port 5606) · Datum: 2026-12-14

Letzte Stufe des „Seminar-Modus" nach [M603](M603-aufbau-schritte.md), [M604](M604-aufbau-bewegung.md) und
[M605](M605-aufbau-teile.md).

## Warum
Mit M603–M605 baut sich ein Rahmen Schritt für Schritt auf. Wer vorträgt, braucht wie in PowerPoint oder Keynote eine
eigene Ansicht: was als Nächstes kommt, die eigenen Notizen, die Zeit. Das Publikum soll nur die Präsentation sehen,
ohne Bedienleisten. Und mitten im Vortrag kurz etwas ändern, ohne die Stelle zu verlieren.

## Was
- **Referentenansicht** (Taste **R** in der Rahmen-Reise oder Knopf „Referentenansicht" in der Leiste):
  - öffnet ein **zweites Fenster** (dieselbe App mit `?referent=<Sitzung>`, gleiche Herkunft, kein Netz). Das
    Hauptfenster zeigt dem Publikum die Reise ohne Oberfläche.
  - Kopf: „Rahmen 2/6 · Schritt 3/7", Rahmen-Name, Uhrzeit und **Stoppuhr** seit dem Öffnen mit Anhalten und
    Zurücksetzen.
  - **Als Nächstes** in Worten: „Diagramm · Form Ziel wächst", dazu „zugleich"/„danach" für Schritte der Gruppe; am
    Rahmenende „Nächster Rahmen · Rahmen Vertiefung baut sich auf", nach einer Kamerafahrt „fährt zurück auf den ganzen
    Rahmen", zuletzt „Ende der Reise".
  - **Jetzt / Danach** als kleines Schema (Kästen und Linien in der Lage der Karten, Neues gelb umrandet, Verschwindendes
    gestrichelt, Hervorgehobenes kräftig, Kamera-Ausschnitt als Rahmen). Ein Klick auf einen Kasten öffnet die Karte im
    Hauptfenster im Fokus.
  - **Sprechernotizen** je Rahmen (`data.notizen`), direkt im Fenster bearbeitbar; im Aufbau-Modus unter
    „Sprechernotizen" in der Liste.
  - Knöpfe Zurück / Weiter / Bearbeiten / Ende; Tasten im Referentenfenster: → Bild↓ Leertaste, ← Bild↑, Pos1, Ende
    (Klicker). Beide Fenster steuern dieselbe Reise.
  - **Ohne zweites Fenster** (Popup gesperrt, Telefon ≤ 640 px): dieselbe Ansicht als einklappbare Leiste rechts bzw.
    unten im Hauptfenster (nur für den Vortragenden gedacht, ein Hinweis sagt es).
- **Publikum:** Ist das Referentenfenster verbunden oder folgt das Gerät einer Vorführung (M387), ist die Reise-Leiste
  unsichtbar. Esc (bzw. Zeiger, Fokus, der erste Tipp) holt sie, ein zweites Esc beendet. Gäste folgen Teilen,
  Bewegen, Hervorheben und Kamera wie bisher (nur die Schrittnummer reist).
- **Bearbeiten** (Knopf im Referentenfenster oder in der Leiste): Im Hauptfenster kommt die Oberfläche zurück, die
  Reise bleibt an ihrer Stelle (Zähler und Schritt bleiben in der Leiste stehen). Neue Karten sind sofort zu sehen
  (M603). „Weiter präsentieren" bzw. Esc kehrt zurück und passt den Rahmen wieder ein.
- **Vollbild**-Knopf in der Reise-Leiste (wo der Browser es kann).
- **Aufbau-Modus, Feinschliff der Nummern:** Nummern an Teilen stehen links vor dem Teil (Absätze, Tickets, Zeilen)
  bzw. außen an der oberen linken Ecke (Diagramm-Formen), nicht mehr über dem Text. Pfeile tragen kleine Ringe auf der
  Linie, dort wo keine Beschriftung steht (im weiten Zoom außen an der Beschriftung). Ein Schritt „mit/nach vorigem"
  zeigt keine zweite Nummer mehr, sondern einen Ring; der Zeiger auf einer Marke hebt die ganze Gruppe hervor. Liegen
  kurze Zeilen im weiten Zoom so dicht, dass sich zwei Marken berühren würden, rückt die spätere eine Markenbreite nach
  links (Nachtrag, PR #NACHTRAG). Diagramme heißen im Schema und in „Als Nächstes" nach ihrer ersten Form, nicht
  „flowchart LR".
- **Wochenplan-Termine als Teile** (Vorschlag aus M605): `data-teil` an jedem Termin, Reihenfolge Tag, Beginn;
  „Woche · Termin Begrüßung".
- **PDF (M607):** „Sprechernotizen mitnehmen" im Dialog „Board als PDF" (nur wenn es Notizen gibt, Standard aus) setzt
  sie unter das Bild des Rahmens.

## Wie (Architektur)
- `lib/referentKanal.ts` — Kanal zwischen den Fenstern: `BroadcastChannel` (`pixinotes-referent-<Sitzung>`) **und**
  `postMessage` an das bekannte Gegenüber (in der portablen Datei ist die Herkunft `null`, dort trägt nur
  `postMessage`). Doppelte Zustellung wird über Absender + laufende Nummer verworfen. Nachrichten: `stand`, `befehl`,
  `hallo`, `wer`, `tschuess`.
- `lib/referent.ts` (Hauptfenster) — Sitzung in `sessionStorage`, Fenster öffnen bzw. eingebettet, `referentStandMelden`
  schickt nur, wenn verbunden **und** der Stand sich geändert hat. Die Uhr läuft nur im Referentenfenster.
- `lib/referentStand.ts` — baut aus `reiseStand()`, `aufbauGruppen`, `reiseVersteckt`, `reiseLage`, `kameraBei` und
  `zielName()` den Stand samt Schema (höchstens 160 Kästen). Gerechnet wird im Hauptfenster, nur bei offener
  Referentenansicht (`useMemo` auf Rahmen/Schritt/Karten).
- `lib/aufbauNamen.ts` — `zielName`, `kartenText`, `kuerzen`, Arten und Verben (aus `AufbauModus.tsx` gelöst, damit die
  Referentenansicht sie ohne den Aufbau-Modus nutzt).
- `components/ReferentAnsicht.tsx` (Fenster und Leiste), `components/ReferentFenster.tsx` (Wurzel im zweiten Fenster).
  `main.tsx` rendert bei `?referent=` nur diese (nachgeladen) statt `App`, ohne Kopfmaß und Fokus-Wecker;
  `store/speicher.ts` macht das Fenster zum `follower` (kein Schreiber-Schloss, kein Speichern).
- Schreiben bleibt im Hauptfenster: Notizen aus dem Referentenfenster kommen als Befehl und laufen über
  `updateNodeDataOnBoard`. `sicherGestalt`: `frame.notizen` = `textOpt`.
- Start-Paket: alles neu nachgeladen (`ReferentAnsicht`, `ReferentFenster`, `referentKanal` eigene Chunks; der Rest im
  Chunk der Rahmen-Reise).

## Prüfreihe
- **A** Referentenfenster: zweites Fenster, Kopf, nächster Schritt in Worten, Schema, Notizen, Weiter/Zurück aus beiden
  Fenstern und per Taste, Rahmenende, Publikum ohne Leiste, Esc, Ende, Wiederverbinden ohne drittes Fenster.
- **N** Notizen tippen → gespeichert, Neuladen, Wiederverbinden, Aufbau-Modus lesen/ändern/leeren.
- **U** Stoppuhr, Pause, Zurücksetzen; Hauptfenster in Ruhe: 0 Bilder, keine DOM-Änderung; Referentenfenster ohne Bildtakt.
- **F** Popup gesperrt → Leiste im Hauptfenster steuert. **B** Bearbeiten, neue Karte sichtbar, Esc / „Weiter
  präsentieren", Klick im Schema öffnet die Karte.
- **M** Marken überdecken keinen Text (Rechtecke, drei Zoomstufen), keine doppelte Nummer, Gruppe hebt sich hervor.
- **W** Wochenplan-Termine als Teile. **G** Gerd folgt über den Live-Kanal Teil, Bewegen, Hervorheben, Kamera; ohne
  Leiste, Esc zeigt sie. **S** Start-Paket. **K** Kontraste. **H** Texte.

## Grenzen / offen
- **Mitmachen-Gäste** (`mitmachen.html`) folgen der Reise nicht: Die schlanke Seite hat keinen Live-Kanal und kein Board,
  sie ist zum Beitragen da (Ideen, Abstimmung). Eine Reise dort hieße Fläche, Aufbau-Rechnung und Realtime-Anschluss in
  das kleine Paket zu holen; wer zuschauen soll, bekommt den Board-Link (Vorführen, M387).
- Sprechernotizen gibt es je Rahmen, nicht für den Aufbau des ganzen Boards (Rahmen 0).
- Das Schema ist eine Skizze (Kästen, Linien), kein verkleinertes Live-Bild — ein zweites Board im zweiten Fenster
  kostete Speicher und Rechenzeit während des Vortrags.
- Protokoll-TOPs sind noch keine Teile (ein TOP ist Überschrift samt folgender Blöcke im Editor — eigener Meilenstein).
