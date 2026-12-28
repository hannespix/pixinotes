# M622 — Erst lesen, dann bearbeiten: Eine Auswahl zeigt nur noch ihren Rand
PR: siehe Merge-Titel „… (M622)" · Prüfreihe: `pruefungen/m622-erst-lesen.mjs` (Port 5622) · Datum: 2026-12-28

## Warum
Nutzerwunsch: Wer eine Karte antippt, will sie oft nur lesen und dann die nächste. Mit dem ersten Tipp stand aber alles
auf einmal da — Größen-Griffe, Punkte, Drehknopf, Karten-Leiste, Präsentieren, „+ Ticket" — und nahm am Telefon 11,8 % des
Schirms. Karten nacheinander anzusehen hieß, jedes Mal an der Bedienung vorbeizuschauen.

Gemessen (von Bedienung bedeckt nach dem ersten Tipp bzw. Klick, Beispiel-Board): Telefon 11,8 → 5,9 % (Diagramm 13,9 → 5,9),
Tablet hoch 6,8 → 4,4 % (Kanban 9,1), quer 13 → 6,3 %, PC 1 → 0,1 % (Diagramm 6,1 → 0,1).

## Was
Zwei Stufen je Auswahl: **ruhig** (dünner Rand) und **Werkzeuge**. Jede neue Auswahl beginnt ruhig.
- **Finger, öffenbare Karte:** Tipp 1 holt sie nach vorn, unten steht eine Zeile: ‹ · „⋮ Bearbeiten" · ›. „Bearbeiten"
  bringt Leiste, Präsentieren und die Karten-Aktionen, „Fertig" nimmt sie. Tipp 2 gilt dem Inhalt (Cursor, Ticket).
- **Notiz am Finger:** Tipp 1 öffnet nur; vorher stand sofort der Cursor im Text und die Bildschirmtastatur fuhr aus.
- **„Größe, Pfeile"** steht am Finger vorn in der Werkzeug-Leiste der offenen Karte: schließt sie, holt sie ganz ins Bild
  und zeigt dort sofort Leiste, Griffe, ＋ und Drehknopf. Nicht bei nur zum Lesen geteilten oder fremden, geschützten Karten.
- **Der öffnende Tipp tut in der Karte nichts:** Im Wochenplan legte er einen Eintrag an, im Kalender öffnete er „Neuer
  Termin", im Zeitplan die Bearbeiten-Zeile. Knöpfe und Häkchen (Start der Zeiterfassung, Aufgabe abhaken) wirken weiter.
- **Bild und Flüssige Schrift:** Lupe, „Bild bearbeiten" und die Bedienung der Schrift gehören am Finger zu den Werkzeugen.
- **Tipp auf die gedimmte Nachbarkarte** springt direkt zu ihr und löst dort nichts aus. Leere Fläche, Formen, Verweise und
  Rahmen schließen wie bisher (M333). Maus und Stift: Ein Klick daneben
  schließt wie bisher — auf einem breiten Schirm liegt fast überall eine Nachbarkarte.
- **Finger, was nicht aufgeht** (Form, Verweis, Rahmen): Rand und ⋮ daneben; ⋮ oder ein zweiter Tipp holt die Werkzeuge,
  der dritte Tipp (oder ein Doppeltipp) schreibt in die Form. „Öffnen" im Verweis wirkt weiter beim ersten Tipp.
- **Maus:** Klick = Rand und ⋮, der Cursor steht wie bisher sofort im Text. ⋮ oder Rechtsklick holt die Leiste. Größe, ＋,
  Drehknopf und Farbpunkt erscheinen am **Kartenrand** (16 Punkte), auch an nicht gewählten Karten; greifbar sind Größe und
  ＋ dort immer. Mitten auf der Karte steht nichts mehr, der Verschiebe-Griff ist ein leiser Strich (wie M620 am Finger).
- **Diagramm:** Der erste Klick markiert den Schritt, ohne Leiste. Ist das Diagramm gewählt, holt ein Klick genau auf einen
  Schritt oder Pfeil die Leiste für ihn; am Finger nur „Bearbeiten".
- **Esc** räumt von oben ab: Menü, Werkzeuge, Karte bzw. Auswahl. **Mehrere** gewählte Karten zeigen ihre Leiste sofort.
- **Keine Größen-Griffe in der offenen Karte am Finger**, auch nicht mit Werkzeugen (siehe unten).

## Wie (Architektur)
- **`lib/werkzeuge.ts` ist die einzige Quelle:** `werkzeuge(an)`, `werkzeugeOffen()`, `useWerkzeuge()`. Flüchtig, nicht im
  Store: nichts wird gespeichert, abgeglichen oder rückgängig. Gemerkt ist die Auswahl (Board, offene Karte, gewählte
  Kennungen), für die sie geholt wurden; weicht der Store davon ab, fällt die Stufe von selbst. Das Abo besteht nur,
  solange sie offen sind.
- `SelectionToolbar.tsx` rechnet „mehrere gewählt" dazu und trägt das Ergebnis als `data-werkzeuge` an `.board-wrap`. Griffe,
  ＋, Drehknopf und Griff-Pille hängen in `styles/63-ruhige-auswahl.css` daran — beim Umschalten zeichnet keine Karte neu
  (M525). Dort sitzen auch die beiden Esc-Stufen (`zuerst`, `danach`).
- `KartenKnopf.tsx`: ⋮ neben der Karte, als React-Flow-`NodeToolbar` bildschirmgroß in jeder Zoomstufe (28 Punkte, am Finger 44
  zum Treffen und 34 zu sehen), gemessen und verschoben wie die Leiste (M521): rechts neben der oberen Ecke, sonst darüber,
  sonst links, nur bei bildschirmfüllenden Karten in der sichtbaren Ecke. Ragt er über die Karte, rückt die Leiste höher.
- `lib/randNaehe.ts` (nachgeladen mit der ersten Mausbewegung): setzt `data-rand` an den einen Knoten, an dessen Kante die
  Maus steht; je Bild höchstens eine Messung, nicht im Zug, hält 44 Punkte nach außen (Weg zum Drehknopf).
- `lib/tippSperre.ts`: die Doppeltipp-Sperre aus M521/M617, jetzt gemeinsam für Öffnen (Board) und Sprung (`FocusSheet.tsx`,
  `nachbarUnter`). Gedimmte Karten nehmen keine Zeiger mehr an — React Flow schrieb `pointer-events: all` an den Knoten, ein
  Tipp daneben setzte bisher den Cursor in die gedimmte Notiz.
- `Board.tsx`: `gewaehltVor` (war die Karte vor diesem Druck gewählt?) für den zweiten Tipp; `onDruckVorab`/`onTippVorab`
  halten den öffnenden Tipp vom Inhalt fern (`nurLesend`: alles außer Knöpfen, Feldern, Verweisen). Was schon auf
  `pointerdown` wählt, prüft es selbst (`oeffnetNur` in `GanttCard.tsx`).
- „Größe, Pfeile" nutzt den vorhandenen Sprung `focusNode(…, { einpassen: true, griffe: true })`: `modulAusschnitt`
  (`lib/boardZoom.ts`) lässt dafür ringsum Platz für Leiste, ＋, ⋮ und Drehknopf und zeigt die Karte immer ganz; nach der
  Kamerafahrt wählt `Board.tsx` sie und holt die Werkzeuge.
- `TooltipLayer.tsx`: Nach dem eigenen Klick erklärt die Sprechblase den Knopf erst wieder, wenn die Maus ihn verlassen hat.
  „Fertig (Esc)" lag sonst auf der Leiste, die der Klick eben geöffnet hatte — bei einer Form auf dem Löschen-Knopf.
- Leiste und ⋮ rechnen den Scroll-Versatz der Fläche heraus: Der Browser rollt sie für ein Bild, wenn er zu einem Knopf am
  Rand springt (Tab-Taste). Maß die Leiste genau dann, stand sie danach 30 Punkte daneben (m521 O1). `overflow: clip` wäre
  kürzer, sperrt aber jedes Hinrollen — auch das von Hilfsprogrammen und Prüfreihen (m566, m599).
- Fußzeile der offenen Karte: Raster 1fr/auto/1fr, damit „Bearbeiten" und „Fertig" an derselben Stelle stehen. Bei
  Dokumenten nur das Zeichen ⋮; Blättern, Stift und Kommentar bleiben ohne Umweg da.

## Entscheidungen
- **Größe in der offenen Karte am Finger:** Am Telefon füllt sie den Schirm (M519). Am Tablet passt die Kamera nach jeder
  Änderung neu ein: Man zieht an der Ecke, und die Karte sieht danach gleich groß aus. Dafür führt „Größe, Pfeile" in
  einem Tipp dorthin, wo die Griffe etwas nützen.
- **Rand statt Knopf für Griffe am PC:** Wer verbindet oder die Größe ändert, ist mit der Maus ohnehin am Rand — kein Klick mehr.
- Keine neue Einstellung, keine eingeblendete Belehrung.

## Geänderte Prüfreihen
Reihen, die an Leiste, Griffen oder Karten-Aktionen arbeiten, holen sie jetzt über den sichtbaren Knopf
(`pruefungen/werkzeuge.mjs`, `werkzeugeHolen(P)`) — denselben Weg wie der Nutzer. Was sie danach prüfen, ist unverändert.
Bewusst neue Erwartungen:
- m301 C1: Am Finger kommen die ＋ mit ⋮ (vorher mit dem Antippen); neu: ohne ⋮ keine. E2: Hilfetext.
- m374 B7a/F3a: Mitten auf dem gewählten Bild stehen keine Punkte; am Finger liegen Lupe und „Bild bearbeiten" erst mit den
  Werkzeugen auf dem Bild. B7 misst am Kartenrand.
- m363 B4: Ohne Werkzeug-Zeile ist die PDF-Seite am Telefon fast ganz zu sehen; gemessen wird der Weg gegen den Anfang.
- m620 F4/F8: Griff-Pille mit den Werkzeugen, Farbpunkt mit der Maus am Kartenrand statt mitten auf der Karte.
- m482: schließt die offene Karte, bevor sie die nächste anfasst (gedimmte Karten nehmen keinen Klick mehr an).
- m389 C3: ein Esc mehr (Menü, Werkzeuge, Karte).
- m531 E1/E3: Der Hinweis „Klick auf Schritt …" gehört zur Werkzeug-Stufe des Diagramms.

## Nebenbei behoben
- Flüssige Schrift: Der Anschlusspunkt sprang beim Zeigen zwischen „berührt" und „nicht berührt"; ein Pfeil ließ sich
  dann nicht ziehen. Zwei Regeln aus M374 und M544 widersprachen sich, sichtbar wurde es erst mit M622.
- m578 D3 war jeden Montag ab 9 Uhr rot: „Montag 9:00–12:00" meint montags immer heute, weil der Fristen-Anker (M390) nur den
  Tag der Niederschrift kennt. Falsch war die Erwartung der Prüfreihe, nicht die App.

## Grenzen / offen
- Der ⋮-Knopf kann am Telefon bei dicht liegenden Karten die Ecke einer Nachbarkarte bedecken (34 Punkte, vorher die Leiste).
