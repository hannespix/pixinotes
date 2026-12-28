# M620 — Boards sind am Handy und Tablet auf den ersten Blick lesbar
PR: siehe Merge-Titel „… (M620)" · Prüfreihe: `pruefungen/m620-lesbar-am-finger.mjs` (Port 5620) · Datum: 2026-12-28

## Warum
Ein eingepasstes Board steht am Telefon bei 20 bis 35 %. Die Schrift ist dann 2 bis 4 Bildpunkte hoch: Man sah
Kästchen, die alle gleich aussahen. Rund 41 Punkte je Seite blieben beim Einpassen leer. Am Tablet lag auf jeder Notiz
dauerhaft der Farbpunkt (28 Punkte) über dem Text und über jeder Karte eine Griff-Pille mit Schatten.

## Was
- **Titel im weiten Zoom** (unter ~45 %, alle Geräte): Jede Karte zeigt ihren Titel in 11 bis 13 Bildpunkten (Notizen mit
  großer Schrift bis 16), so viele Zeilen, wie hineinpassen, dann „…". Ohne Titel der Name der Kartenart, Kalender mit
  Monat und Jahr. Der Inhalt tritt zurück, bei Modulen deckt der Titel nur die Kopfzeile ab.
- **Frei bleiben** Bilder, Bild- und Videodateien, Diagramme, Formen, Rahmen, Pixi, Hunde, flüssige Schrift, Notizen nur
  mit Bild, die Zeiterfassung mit laufender Fokus-Runde (Restzeit, M574) und Karten, auf denen kein Wort Platz hat.
- **Einpassen** auf schmaler Fläche (Fenster ≤ 900 Punkte): 14 Punkte Rand am Handy, 28 am Tablet, oben und unten bis an
  Kopfleiste und Dock. Karten werden am Handy dadurch ~18 % größer. Am Rechner unverändert.
- **Farbe der Notiz am Finger:** Knopf „Farbe" in der Auswahl-Leiste (Muster „Form und Farbe", M618), auch für mehrere
  zugleich und mit eigener Farbe. Kein Farbpunkt mehr auf der Karte, im ⋯ steht sie dort nicht doppelt. Maus wie bisher.
- **Griffe am Finger:** an ruhenden Karten nur ein leiser Strich; Greiffläche unverändert 56 × 22. Gewählt: die Pille.
- **Tickets in der offenen Karte am Telefon** 12,3 statt 10,1 Bildpunkte.

## Wie (Architektur)
- `lib/weitTitel.ts`: `weitSchild` (Text und Art „blatt"/„kopf" je Kartentyp, `null` = frei) und `weitMass` (Größe und
  Zeilen aus der Kartengröße am Schirm). `components/nodes/WeitTitel.tsx` (nachgeladen) zeichnet; `WeitStelle.tsx` ist
  der Platz in `CardShell` vor dem Körper. Stil in `styles/62-…` (`.weit-halt`, `.weit-titel`).
- **Kein Rechnen beim Zoomen:** `Board.tsx` meldet mit `weitMelden(inv)` erst, wenn der Zoom ruht (wie `--pn-inv`), und
  Null außerhalb des weiten Zooms — dann ist kein Schild im Dokument. Die Karte liest Typ, Daten und Maße aus
  `nodeLookup`, nie ihre Lage (Ziehen zeichnet nichts neu). Beim Heranholen über 55 % treten die Titel sofort zurück.
- Der Inhalt bleibt im Baum (Deckkraft, nicht `visibility`): Vorleseprogramme lesen die Karte wie bisher, das Schild ist
  `aria-hidden`. In Aufnahmen (`data-alles-zeigen`) und in der Rahmen-Reise gibt es keine Schilder.
- Papierfarben: nur bekannte `sticky-*`-Klassen wandern aufs Schild (`PAPIER`). Eine Notiz ohne Farbfeld liegt auf der
  Kartenfläche des Themas — sonst stünde dunkle Schrift auf dunklem Grund (Fund von m492).
- Rollbalken (M346): bleibt mit der Maus greifbar, der Titel macht ihm Platz; am Finger tritt er im weiten Zoom zurück.
- `lib/boardZoom.ts`: `einpassRand(bisher)` für **alle** `fitView`-Aufrufe (Board, Dock, Fingergesten, Kontextmenü).
- **Vollbild der Karte (Fehler schon im Hauptzweig, vermutlich seit M618):** Ein Wisch nach rechts blätterte zur vorigen Karte *und* galt dem Browser als
  „Zurück" (M534) — die Karte schloss sich. `FocusSheet.tsx` (`zug`) nimmt den waagerechten Wisch jetzt selbst
  (preventDefault), außer der Inhalt darunter kann seitlich noch weiter. `overscroll-behavior` allein half nicht. Sichtbar
  war es nur in der Browserversion der Prüfumgebung (Chrome 149), nicht in der neueren hier (159).
- Geänderte Prüfreihen, je mit Kommentar: m389 C2 misst die Farben hinter dem Knopf „Farbe". m356 A1/D1 und m392 A6
  gingen vom alten Startzoom aus; seit M617 gehen Boards eingepasst auf (Strichstärke wird jetzt am Schirm gemessen, die
  Maus zielt auf den sichtbaren Teil der hohen Karte). m527 D2 wartet, bis die Leiste der Verbindung da ist.

- Nachlauf m596 A3: Der weggerissene Tropfen hielt genau auf der Reißgrenze zur unbeteiligten Nachbarblase „Filz"; zwei
  Punkte entschieden, ob dort ein Hals stehen bleibt. Die App verhält sich richtig, der Zug endet jetzt im Freien.

## Weg vom Überblick zum Lesen (gemessen, 412 × 880, echte Berührungen)
Ein Tipp auf eine 50 × 22 bis 115 × 80 Punkte große Karte bei 25 % öffnet sie in 350 bis 480 ms mit 11,6 bis 38 Punkten
Schrift; ✕ führt zum selben Ausschnitt zurück. Auch ein Tipp mit 5 Punkten Zittern auf der noch gewählten Karte öffnet
sie und verschiebt sie nicht. Bis auf die Ticket-Schrift war nichts zu beheben.

## Grenzen / offen
- Formen und Diagramme behalten ihre kleine Schrift: Ihr Text ist der Inhalt, ein Schild darüber verdeckte die Form.
- Sehr lange Titel auf kleinen Karten enden mit „…"; der volle Titel steht nach dem Tipp im Kopf der offenen Karte.
- Der Griff bleibt am Finger als Strich sichtbar: Ein Finger auf dem Notiztext schwenkt das Board, ohne Griff ließe
  sich eine Notiz auf dem Board nicht ziehen.
