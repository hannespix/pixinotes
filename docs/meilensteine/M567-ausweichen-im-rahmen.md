# M567 — Karten in Rahmen weichen beim Ziehen wieder aus
PR: siehe Merge-Titel „… (M567)" · Prüfreihe: `pruefungen/m567-ausweichen-im-rahmen.mjs` (Port 5567) · Datum: 2026-12-12

## Warum
Der Eigentümer: „Die coole Ausweich-Funktion der Cards und Module gibt es nicht mehr. Kann man das nicht doch irgendwie
sauber (optimal?) wieder einführen?" Gemessen am Hauptzweig: Frei liegende Karten wichen aus wie seit M481 (131–300
Punkte, keine Überdeckung nach dem Ablegen). Lag die Nachbarin aber in einem Rahmen, glitt sie 0 Punkte — die gezogene
Karte landete auf ihr. Das war seit M481 Absicht (`zugStarten`: „kein Rahmen-Inhalt, dort ist die Ordnung gewollt"),
denn eine ausweichende Karte konnte aus ihrem Rahmen rutschen (Mitgliedschaft = Mittelpunkt im Rahmen, M149/M150) und
der Rahmen zöge sie danach nicht mehr mit. Wer sein Board nur mit Rahmen gliedert, sah deshalb gar kein Ausweichen mehr.

## Was
- **Rahmen-Inhalt weicht aus** — mit Maus und Finger, mit Kette (M485), auch bei „weniger Bewegung" (dann einstufig).
- **Die Ordnung der Rahmen bleibt:** Eine ausweichende Karte ändert nie, in welchen Rahmen ihr Mittelpunkt liegt
  (auch verschachtelt: die ganze Menge bleibt gleich), und sie ragt nicht (weiter) über einen Rahmenrand als vorher.
  Eine **freie Karte rutscht nicht in einen Rahmen hinein** (das konnte vorher passieren).
- **Am Rahmenrand die andere Richtung:** Solange Platz ist, weicht die Karte auf dem kürzesten Weg (wie M481). Passt der
  nicht mehr, springt sie auf die nächste der vier Seiten der gezogenen Karte, die kürzeste zuerst — aber nur auf einen
  **freien Platz**. Ist nirgends Platz, **bleibt sie liegen** (die gezogene Karte landet dann auf ihr, wie bisher).
- **Kein Flattern:** Eine gewählte Seite bleibt, solange sie passt; neu gewählt wird nur mit etwas Luft. Außerdem für
  alle Karten (auch ohne Rahmen): Steht die gezogene Karte genau schräg vor einer anderen (beide Wege gleich weit),
  sprang diese bisher bei jedem Zittern zwischen „zur Seite" und „nach oben" — jetzt bleibt die Richtung.
- Unverändert: Rahmen selbst weichen nicht aus und heben sich nicht; mehr als 6 gezogene Karten → nichts; Archiviertes
  und Verstecktes; Stapel (was beim Greifen schon unter der Karte lag); Alt = frei; Stillhalten = Stapeln (M504);
  Fanglinien; ein Strg+Z nimmt Zug und Ausweichen zurück; im Zug wird nichts in den Stand geschrieben.

## Die Regel (genau)
Je ausweichender Karte, in dieser Reihenfolge (`ausweichen` → `weg` in `src/lib/ziehGefuehl.ts`):
1. Hat sie im vorigen Durchgang eine **Seite** gewählt (Schritt 3) und passt diese noch zur Grenze, bleibt sie — auch
   noch, bis die gezogene Karte 2 × Luft weiter weg ist als der Ausweich-Abstand (Nachlauf).
2. **Kürzester Weg** (`wegVektor`, Achse der geringsten Eindringtiefe + 12 Punkte), wenn er zur Grenze passt. An der
   Diagonale bleibt die Achse des vorigen Durchgangs, bis die andere um mehr als die Luft kürzer ist. Wer zuletzt
   liegen blieb (Schritt 4), nimmt ihn erst wieder, wenn er mit Luft passt.
3. Sonst eine der **vier Seiten** (`seitenWeg`: ganz aus der Schiebenden heraus, rechts/links/unten/oben), die kürzeste
   zuerst, wenn sie mit Luft zur Grenze passt **und der Platz frei ist** (keine andere Karte an ihrem Platz, niemand in
   diesem Durchgang schon dorthin ausgewichen).
4. Sonst bleibt die Karte **liegen**.
„Zur Grenze passen" (`gilt`): Der Kasten bleibt im Schnitt der Rahmen, in denen die Karte liegt (ragte sie vorher über
einen Rand, darf sie dort so weit ragen wie vorher); der Mittelpunkt bleibt in diesen Rahmen und kommt in keinen
anderen. Der Rahmentitel liegt über dem Kasten (`top: -30px`) und zählt nicht. „Luft" = `wahlSpiel(zoom)`: 8
Flächen-Punkte, mindestens 6 Bildschirm-Punkte (die Hand zittert in Bildschirm-Punkten), höchstens 24.
Die **Kette** rechnet je Karte dieselben vier Schritte gegen die verschobene Nachbarin, dazu wie bisher: nie in die
gezogene Karte hinein, nie von einer Karte angestoßen, an der sie schon vorher lag.

### Abweichungen vom Vorschlag des Auftrags
- **Freier Platz für den Seitenwechsel (neu):** Der Vorschlag nahm die nächstbeste Richtung, sobald sie zur Rahmen-Regel
  passt. Ein Seitenwechsel ist aber ein Sprung über eine ganze Kartenlänge; landete er auf der nächsten Karte, schöbe er
  die weiter (Kette) — in einem dicht gefüllten Rahmen eine Kaskade aus einem kleinen Stups. Darum springt eine Karte nur
  auf freien Platz; sonst bleibt sie liegen. Der kürzeste Weg (Schritt 2) schiebt wie seit M481/M485 auch auf Nachbarn.
- **Luft und Nachlauf statt nur „Richtung behalten":** „Behalten, solange gültig" allein flattert an zwei Stellen weiter —
  an der Berührgrenze (Kontakt weg → zurück → Kontakt → Sprung) und zwischen „liegen bleiben" und einer gerade wieder
  gültigen Richtung. Darum zusätzlich Nachlauf (Schritt 1) und Luft beim Neuwählen (Schritte 2–3).
- **Achsen-Hysterese auch ohne Rahmen:** Beim Messen fiel auf, dass der kürzeste Weg selbst an der Diagonale flattert
  (seit M481, auch bei freien Karten). Das ist dieselbe Klage („springt bei jeder kleinen Mausbewegung"), also dort mit
  behoben. Sonst verhalten sich Karten auf Boards ohne Rahmen wie vorher (m481, m485, m504 unverändert grün).
- **Überhang:** „Lag sie ganz im Rahmen, bleibt sie ganz darin" ist verallgemeinert zu „ragt nie weiter über einen Rand
  als vorher" — sonst dürfte eine Karte, die 5 Punkte übersteht, beliebig weit hinaus.

## Wie (Architektur)
- **Nur `src/lib/ziehGefuehl.ts`** (nachgeladen, Start-JS unverändert):
  - `Grenze` + `rahmenGrenze(k, rahmen)`: je Kandidat **einmal beim Greifen** (`zugStarten`) — erlaubter Bereich für den
    Kasten (`x1…y2`), für den Mittelpunkt (`mx1…my2`) und die fremden Rahmen (`fremd`). Ohne Rahmen auf dem Board gibt
    es keine Grenze. Im Zug wird nichts aus dem Stand gelesen (M525).
  - `gilt(g, k, v, spiel)`, `seitenWeg(schieber, andere, abstand, seite)`, `wahlSpiel(zoom)`, Typ `Wahl`
    (`'x' | 'y' | 0…3 | 'aus'`).
  - `ausweichen(kandidaten, abstand, stufen, hindernisse, spiel)`: neue Parameter `hindernisse` (wo Karten liegen —
    dieselbe Liste wie die Stapel-Ziele aus M504, `stapelbar`) und `spiel`. Die Wahl je Karte steht in `wahl`
    (Map, nur Karten mit Kontakt; je Durchgang neu geschrieben, damit alle Stufen denselben vorigen Stand lesen);
    `zurueck()` leert sie. `Ausweicher` trägt optional `grenze`.
  - `wegVektor(schieber, andere, abstand, achse?)`: vierter Parameter verlangt den Weg auf einer bestimmten Achse
    (für die Hysterese); ohne ihn unverändert — Stapel-Erkennung (`stapeln`), „lag schon darunter" und
    „nicht in die gezogene Karte" rufen ihn wie bisher.
  - `zugStarten`: `imRahmen(k)` als Ausschluss entfällt; `stapelbar` wird vor `ausweichen` gebaut.
- Kein neues Element, kein CSS, keine neuen Oberflächentexte (nur Hilfe DE/EN). Der Kanten-Beobachter (M485/M491)
  bekommt wie bisher `aus.beruehrt`.
- **Leistung:** Je Zug-Ereignis wie vorher ein `wegVektor` je Kandidat; alles Weitere nur für Karten mit Kontakt
  (Grenze prüfen: ein paar Vergleiche je fremdem Rahmen; freier Platz: eine Schleife über die Karten, nur wenn ein
  Seitenwechsel ansteht). Nichts wird im Zug ein- oder ausgehängt, kein `getComputedStyle`, kein Lesen aus dem Store.

## Messwerte
- 200 Karten in acht Rahmen (Zoom 0,23), Zug quer über das Board: Median 16,7 ms je Bild, p90 16,7 ms (m567 L2;
  ruhige Maschine). m481 I2 (200 freie Karten) unverändert 16,7 ms.
- Gegenprobe: dieselbe Prüfreihe gegen den Stand vor M567 → 19 Prüfpunkte rot (A1, A4, B1, B2, B4, G1–G3, D2, E1,
  E3, E4, E6, W1, W3, W5, F1, F2, R1): Rahmen-Inhalt 0 Punkte, und die freie Karte in D2 rutschte mit ihrer Mitte
  7 Punkte in den Rahmen.

## Grenzen / offen
- **Dicht gefüllte Rahmen:** Der kürzeste Weg schiebt wie bei freien Karten auch auf Nachbarn (Kette bis drei Stufen);
  die vierte bleibt liegen, und am Rahmenrand bleibt eine Karte liegen, statt hinauszurutschen. Nach dem Ablegen können
  sich darum im Rahmen zwei Karten überdecken (wie seit M485 auch außerhalb). Ein echtes „Platz tauschen" im Raster
  (wie die Kacheln der Übersicht) wäre ein eigener Meilenstein.
- **Rahmen mit Auto-Größe (M542)** wachsen beim Ausweichen nicht mit — die Karte bleibt im jetzigen Rahmen.
- Die Grenze wird beim Greifen gerechnet. Ändert jemand im Live-Team mitten im Zug einen Rahmen, gilt bis zum Ablegen
  die alte Grenze (wie alle Lagen des Zugs, M481).
- Die gezogene Karte selbst ist frei: Sie kann wie bisher in einen Rahmen hinein- oder herausgezogen werden.
- Rahmen sind kein Hindernis für freie Karten: Eine freie Karte darf beim Ausweichen über einen Rahmenrand ragen,
  solange ihr Mittelpunkt draußen bleibt.

## Prüfreihe
`m567-ausweichen-im-rahmen` (misst Pixel und den gespeicherten Stand): A Rahmen-Inhalt weicht aus, bleibt im Rahmen, nur
Anzeige, abgelegt im Stand, ein Strg+Z · B am Rand erst zum Rand, dann nach unten · G kein Flattern an der Rahmengrenze
(genau ein Wechsel bei 14 Mal Hin und Her) und an der Diagonale (kein Wechsel bei 16 Mal) · C kein Platz → bleibt liegen ·
D freie Karte nicht in den Rahmen · E verschachtelt · K/E7/E8/W8 Rahmen danach ziehen → dieselben Karten wandern mit ·
W Kette im Rahmen, am Rand nicht hinaus, ein Strg+Z · S Stillhalten und Alt · F Finger · R weniger Bewegung ·
L 200 Karten in Rahmen: Takt, kein Rahmenwechsel, nichts ragt hinaus · T Texte.
Alte Reihen: keine verlangte ausdrücklich „Rahmen-Inhalt weicht nicht aus"; angepasst wurde keine.
