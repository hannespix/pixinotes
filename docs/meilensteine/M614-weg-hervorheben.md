# M614 — Karte antippen, und ihr ganzer Weg leuchtet
PR: siehe Merge-Titel „… (M614)" · Prüfreihe: `pruefungen/m614-weg-hervorheben.mjs` (Port 5614) · Datum: 2026-12-23

## Warum
Wunsch des Besitzers: Verbindungen sollen zeigen, was zusammengehört, und Farbe soll etwas bedeuten. Grundlage ist
dieselbe freigegebene Skizze wie bei M613. Abspielen (M615) baut darauf auf.

## Was
- **Karte antippen:** Alles, was über beliebig viele Stufen zu ihr hin- und von ihr wegführt, leuchtet; der Rest tritt
  zurück. Ein Licht läuft den Weg der Reihe nach entlang, dreimal, dann ist Ruhe.
- **Farbe mit Bedeutung:** Eine leuchtende Linie geht von der Farbe des Bereichs (farbiger Rahmen) der ersten Karte in
  die der zweiten über; ohne Rahmen zählt die Farbe der Karte, sonst der Akzent. Endet der Weg an einer Karte, bekommt
  sie einen goldenen Rand. Eine selbst gewählte Pfeilfarbe bleibt immer.
- **Zeiger auf einer Linie** (Maus): nur sie und ihre zwei Karten, leiser.
- **Verdeckte Pfeile** (`wegVon(id).verdeckt`, M613) scheinen dabei gestrichelt durch die Karten.
- Esc, Tipp ins Leere oder ein zweiter Tipp in die Karte löst es. „Mehr" → „Weg hervorheben" für Tastatur und Handy;
  Schalter in Einstellungen → Board (`wegLicht`, Standard an). Kein neuer Knopf auf dem Board.

## Entscheidungen zur Bedienung
- **Wann:** ein einfacher Tipp auf eine noch nicht gewählte Karte, erst nach 230 ms. So lösen Doppelklick (Schreiben)
  und Ziehen nichts aus. Knöpfe, Links, Häkchen und Felder in der Karte tun nur ihre eigene Sache.
- **Zweiter Tipp in dieselbe Karte = jetzt wird gearbeitet** → aus. Ebenso beim ersten Zeichen, beim Ziehen, bei einer
  zweiten gewählten Karte, anderem Werkzeug, Fokus, Präsentation, Aufbau. Es kommt danach nicht von selbst zurück.
  Leisten, Zoom und Übersicht lösen nichts: Man will den Weg ja auch heranholen.
- **Handy:** Ein Tipp öffnet dort die Karte. Der Weg leuchtet deshalb, wenn man sie wieder schließt, es sei denn, man
  hat darin geschrieben. Gleiches gilt mit „Mit einem Klick öffnen".
- **Über eine Linie fahren** zählt erst nach 160 ms Verweilen, sonst flackerte das Board bei jeder Mausbewegung.
- **Ruhe:** Ohne Auslöser sieht alles aus wie nach M613.

## Wie (Architektur)
- **`src/lib/wegStufen.ts`** — reine Rechnung, ohne DOM und Store. `richtung(kante)` (Spitze wie in `LabeledEdge`; keine
  oder zwei Spitzen = beide Richtungen), `stufen(kanten, start, vor)` → `{ tiefe, schritte }` (Breitensuche, jede Karte
  einmal, Kreise enden), `wegUm(kanten, start)` → `{ karten, linien: Map<id, { stufe, um }>, ziele }`.
- **`src/lib/wegLicht.ts`** — nachgeladen (`wegLichtLaden` in `Board.tsx`; im Leerlauf und beim ersten Zeigerdruck),
  meldet sich beim Laden selbst an.
  - `zeige({ karten, linien, ziele?, leise?, runden? })` hebt **genau das** hervor, `zeigeWeg(id)`, `zeigeLinie(id)`,
    `aus()`. Das ist die Schnittstelle für M615; `runden: 0` = ohne Licht.
  - Zustand ist `data-weg-licht` (`an` / `leise` / `aus`) an der Fläche und `data-licht` (`an` / `ziel`) an Karten und
    Beschriftungen. Die Regeln stehen in `src/styles/78-weg-licht.css`, Farben als `--licht-*` in `00-tokens.css`.
  - Die Linien des Boards bleiben unberührt: Ihre Ebene tritt als Ganzes zurück, die leuchtenden sind eine eigene
    Zeichnung zwischen Linien und Karten (`.pn-licht`), der verdeckte Teil liegt in einer zweiten über den Karten.
  - **Beide Plätze sind Schatten-Bäume, einmal angelegt.** Grund (gemessen, 200 Karten): Jedes Ein- oder Aushängen in
    der Fläche lässt Chromium wegen der `:has()`-Regeln den Stil aller Karten neu rechnen, 40–60 ms je Mal. Im
    Schatten-Baum nicht. Verweise (`url(#…)`) reichen nicht über seine Grenze, darum hat jeder seine eigenen Verläufe.
  - Das Licht bewegt sich über `Element.animate` mit `transform` und `opacity` (Punkte aus `wegVon(id).p`), rechnet
    also nichts in der App. Höchstens 24 zugleich, Halt im verdeckten Tab (M535).
  - Beim Ziehen fällt nur das Attribut weg (`aus(true)`); aufgeräumt wird nach dem Ablegen (M491).
- `linienFarbe(farbe, grund)` macht aus den blassen Flächenfarben eine kräftige Linie: gleicher Ton, mindestens 3:1 zum
  Board **und** zur eigenen Rahmenfläche (im Dunkeln ist die ein mittleres Grau). Gelb wird im Hellen zu Bernstein.
- **Reine Ansicht:** nichts davon im Store, im gespeicherten Stand, im Abgleich oder bei anderen. Bild und PDF zeigen das
  Board wie immer (`html[data-alles-zeigen]` nimmt alles zurück).
- „Weniger Bewegung": kein Licht, kein Überblenden. Ohne Farbe bleibt der Weg an Stärke und Zurücktreten erkennbar.

## Angepasst
- `pruefungen/m564-einstellungen-runde2.mjs` A2 zählt die Zeilen des Bereichs „Board" auf; die neue Zeile gehört dazu.

## Grenzen / offen
- Bei mehr als 24 Linien laufen die Lichter auf den ersten 24 der Reihe nach; leuchten tun alle.
- Ein Rahmen, der selbst verbunden ist, leuchtet mit allem, was in ihm liegt; dessen eigene Pfeile zählen nicht dazu.
- Verschiebt jemand anderes eine Karte des Wegs, wird er nach kurzer Ruhe nachgezeichnet, ohne neuen Lichtlauf.
