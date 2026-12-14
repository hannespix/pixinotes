# M603 — Aufbau-Schritte: Rahmen bauen sich in der Rahmen-Reise Schritt für Schritt auf
PR: #309 · Prüfreihe: `pruefungen/m603-aufbau-schritte.mjs` (Port 5603) · Datum: 2026-12-14

Stufe 1 des „Seminar-Modus". Darauf bauen auf: [M604](M604-aufbau-bewegung.md) (Bewegen, Hervorheben, Kamera-Schritte,
Dauer und Pause, Aufbau des ganzen Boards), [M605](M605-aufbau-teile.md) (Schritte in Karten) und [M606](M606-referentenansicht.md) (Referentenansicht und Publikum).

## Warum
Wunsch des Besitzers: „Für eine Präsentationssituation soll es möglich sein, Flowcharts, Cards, Module etc. in einer Art
Reveal-Reihenfolge nach und nach sichtbar werden zu lassen. Auch Bilder, Zeichnungen, Verschiebungen, Platzierungen und
Verbindungspfeile sollen animiert eingeblendet oder animiert werden … quasi eine Art Seminar-Modus (mit/ohne
UI-Einblendung, auch live editierbar während der Präsentation etc.)"

## Was
- **Aufbau festlegen:** Rahmen-Menü → „Aufbau festlegen …" (mit Zahl der Schritte).
  - Die Kamera passt den Rahmen ein und lässt rechts Platz für eine schlanke Liste (am Telefon unten).
  - Man klickt Karten, Bilder, Module, Pfeile und Striche in der gewünschten Reihenfolge an. Jedes bekommt eine
    Nummernmarke.
  - Ein zweiter Klick auf das zuletzt gesetzte macht es „mit vorigem" (gleiche Nummer, umgekehrte Marke).
  - Ein Klick auf eine Nummer nimmt das Element heraus.
  - In der Liste: umsortieren (Griff ziehen oder Pfeiltasten/Pos1/Ende am Griff), Effekt und Auslösung je Schritt.
  - „Automatisch" schlägt eine Reihenfolge vor: Lesefolge der Karten (`lib/kartenFolge.ts`), jeder Pfeil direkt nach
    seiner zweiten Karte („nach vorigem"), Zeichnungen nach Lage, Strich für Strich.
  - „Vorschau" spielt den Aufbau einmal ab; Esc hält sie an. „Fertig" oder Esc schließt.
  - Jede Änderung ist ein Rückgängig-Schritt (Strg+Z). Auf dem Board bleiben keine Knöpfe zurück.
- **Reise (M514):**
  - Weiter (→, Leertaste, Bild↓/Klicker, Wischen, Knopf) zeigt zuerst den nächsten Schritt. Erst nach dem letzten
    Schritt fährt die Kamera zum nächsten Rahmen.
  - Zurück nimmt Schritte zurück. Wer rückwärts in einen Rahmen kommt, findet ihn fertig aufgebaut.
  - Pos1 baut den ersten Rahmen von vorn auf; Ende zeigt den letzten fertig.
  - Die Leiste zeigt „Schritt 2/5" (nur bei Rahmen mit Aufbau). Esc beendet: alles ist wieder zu sehen.
  - Rahmen vor uns stehen noch leer da (beim Vorbeifliegen sieht man nichts vorweg), Rahmen hinter uns fertig.
- **Effekte:**
  - Karten, Module, Bilder: Einblenden, Wachsen, von links/rechts/oben/unten hereingleiten, Ausblenden.
  - Verbindungen zeichnen sich vom Anfang zum Ende; die Spitze kommt erst am Ende.
  - Striche ziehen sich nach, auch gefüllte Freihand-Konturen (über eine mitlaufende Maske).
  - Eine Verbindung ohne eigenen Eintrag erscheint mit ihrer Karte (nach deren Effekt). Ein an eine Karte geankerter
    Strich ebenso.
  - Bei `prefers-reduced-motion`: nur ein kurzes Einblenden (160 ms), keine Wege, kein Zeichnen.
- **Live bearbeiten:** Alles bleibt bedienbar. Neu Angelegtes steht in keinem Aufbau und ist sofort zu sehen. Spricht man
  ein verstecktes Element über Suche, Auswahl oder Fokus an, wird es bis zum Ende der Reise aufgedeckt. Warum: Sonst
  bearbeitete man etwas, das man nicht sieht (Tippen, Löschen, Verschieben ins Leere).
- **Vorführen (M387):** Wer folgt, sieht dieselben Schritte. Gesendet wird nur das Ereignis „Schritt n im Rahmen r",
  geschrieben wird nichts.
- **Oberfläche:** Alt+B blendet wie bisher ein/aus; die Reise blendet sie selbst aus (M510).

## Datenmodell (für M604–M606)
Die Liste liegt **am Rahmen** in `data.aufbau` (`FrameData`, `src/types.ts`). Damit reist sie mit Abgleich,
Teilen, Export, Duplizieren und Rückgängig, ohne dass einer dieser Wege etwas Neues wissen muss.

```ts
interface AufbauZiel   { art: 'karte' | 'kante' | 'strich'; id: string; teil?: string }
type AufbauEffekt      = 'einblenden' | 'wachsen' | 'von-links' | 'von-rechts' | 'von-oben' | 'von-unten' | 'zeichnen' | 'ausblenden';
type AufbauStart       = 'klick' | 'mit' | 'nach';
interface AufbauSchritt { id: string; ziel: AufbauZiel; effekt: AufbauEffekt | (string & {}); start: AufbauStart; dauer?: number }
// FrameData: { name, color?, aufbau?: AufbauSchritt[] }
```

- **Reihenfolge = Listenreihenfolge.** `klick` beginnt eine neue Klick-Gruppe. `mit` startet zugleich mit dem vorigen
  Eintrag, `nach` nach dessen Ende (`aufbauZeitplan`). Einträge vor dem ersten `klick` bilden die automatische Gruppe:
  Sie laufen, sobald die Kamera beim Rahmen landet (Stufe 0).
- **Sichtbarkeit je Stufe** (`aufbauVersteckt`): Je Ziel zählt der erste Eintrag. Lässt er es erscheinen, ist es vorher
  versteckt; blendet er es aus, ist es vorher zu sehen. Jeder gelaufene Eintrag setzt den Stand. Ein Ziel darf mehrmals
  vorkommen (erscheinen … ausblenden … wieder erscheinen).
- **Unbekannte Effekte sind neutral.** Ein Eintrag mit einem Effekt, den diese Fassung nicht kennt, ändert die
  Sichtbarkeit nicht und zählt als Schritt (die Gruppen bleiben gleich). So kann M604 `bewegen`, `hervorheben`,
  `kamera` ergänzen, ohne dass ältere Geräte die Nummern verschieben oder etwas verstecken.
  - Vorschlag M604: Felder, die ein Effekt braucht, als optionale Felder am Schritt (`nach?: {x, y}` für Bewegen,
    `farbe?` für Hervorheben, `ansicht?: {x, y, zoom}` bzw. `ziel` = Karte für die Kamera). Die Gestalt-Prüfung
    (`aufbauSchritt` in `lib/sicherGestalt.ts`) richtet dann diese Felder; unbekannte Felder lässt sie heute stehen.
- **Teile in Karten (M605):** `ziel.teil` ist reserviert (Text, bis 200 Zeichen), etwa eine Block-Kennung einer Notiz,
  ein Ticket im Kanban, ein Knoten im Diagramm. Schlüssel `k:<karte>#<teil>`. Heute ignoriert die Anzeige solche
  Einträge (`gruppeAbspielen` überspringt sie), die Gruppen zählen sie mit. M605 braucht je Kartenart einen Weg, Teile
  im DOM zu finden (`data-teil`) und zu verstecken; die Sichtbarkeitsrechnung stimmt schon.
- **Dauer:** `dauer` in ms (0–20 000). Ohne Angabe: Einblenden 420, Ausblenden 380, Gleiten/Wachsen 520, Pfeil zeichnen
  700, Strich nach Länge (220–1100). Eine Oberfläche dafür gibt es noch nicht (M604/M606).
- **Live-Ereignis:** `zeig`-Nachricht des Vorführkanals (`lib/vorfuehren.ts`) trägt `schritt` (Ganzzahl 0–1000) neben
  `rahmen`. M606 (Referentenansicht) kann denselben Stand lesen: `reiseStand()` → `{ boardId, rahmen, schritt, gefolgt }`.
- **Ein Ziel gehört genau einem Aufbau.** Setzt man es im Aufbau-Modus in einen anderen Rahmen, wandert es dorthin.

## Wie (Architektur)
- `src/types.ts`: Typen oben, `FrameData.aufbau`.
- `src/lib/aufbau.ts` (nachgeladen, ohne DOM): `aufbauVon`, `vorhandenAus`/`zielDa`/`aufbauWirksam`, `aufbauGruppen`,
  `klickZahl`, `aufbauNummern`, `aufbauVersteckt`, `reiseVersteckt` (Rahmen vor/hinter uns, Verbindungen ohne Eintrag
  folgen ihrer Karte, geankerte Striche ihrem Anker), `aufbauZeitplan`, `schrittNeu`, `verschieben`, `strichMitte`,
  `imRahmen`, `aufbauAutomatisch`.
- `src/lib/aufbauAnzeige.ts` (nachgeladen, DOM):
  - **Versteckt heißt nur Anzeige:** ein Stylesheet `#pn-aufbau-versteckt` mit `opacity: 0; pointer-events: none`
    (beides `!important`, React Flow setzt `pointer-events` inline). Es wird nur neu geschrieben, wenn sich die Menge
    ändert. Kein Knoten wird ein- oder ausgehängt, keine Daten ändern sich (M491).
  - **Bewegung:** Web Animations API, nur im Übergang. Erscheinen mit `fill: 'backwards'` und Verzögerung (bis zum Beginn
    unsichtbar). Ausblenden hält das Element bis zum Ende sichtbar; dann greift das Versteck, und die Animation wird
    verworfen. Danach läuft nichts mehr (Leerlauf ohne Bilder, M535).
  - Gleiten über die Einzeleigenschaft `translate` (React Flows `transform` bleibt unberührt), Weg 140 Bildschirmpunkte
    unabhängig vom Zoom.
  - Pfeile: `stroke-dasharray`/`-dashoffset` am `.react-flow__edge-path`; `marker-end/-start` werden für die Dauer
    abgenommen und danach wieder gesetzt.
  - Striche: Linien (`fill="none"`) direkt; gefüllte Freihand-Konturen über eine `<mask>` in
    `svg#pn-aufbau-masken` (am `body`), deren Mittellinie sich zeichnet.
  - `anhalten()` bricht alles ab (Zurück, Sprung, Ende), `aufbauAnzeigeEnde()` zeigt alles.
- `src/lib/aufbauIds.ts` (klein, Start-Paket): `aufbauIdsNeu` schreibt die Ziele um, wenn Kennungen neu vergeben werden.
  Aufgerufen in `store/duplizieren.ts` (Strg+D, Einfügen), `lib/share.ts` `cloneSharedBoard` (geteilter Link) und
  `store/struktur.ts` (Board duplizieren, Stand als Kopie). Ziele ohne neue Kennung fallen weg.
- `src/lib/sicherGestalt.ts`: `GESTALT.frame` mit `aufbau: 'listeOpt'` und Eintrags-Prüfung `aufbauSchritt`. Ein Schritt
  ohne Ziel fällt weg; `start` wird `klick`, wenn unbekannt; `effekt` muss Text sein; `dauer` 0–20 000; `teil` Text.
- `src/lib/rahmenReise.ts`: `ReiseStand.schritt`, `rahmenReiseStarten(…, schritt)`, `reiseRahmenSetzen(rahmen, schritt)`;
  Zustand des Aufbau-Modus `aufbauModusStand`/`aufbauModusSetzen` (schließt die Reise und umgekehrt).
- `src/components/RahmenReiseHost.tsx` lädt `RahmenReise` bzw. `AufbauModus` nach.
- `src/components/RahmenReise.tsx`: Stufe aus `stand.schritt`; ein `useLayoutEffect` setzt das Versteck und spielt im
  selben Bild die Gruppe ab, wenn die Stufe um genau eins steigt (sonst wird nur gesetzt). `schritt()` blättert erst
  Schritte, dann Rahmen. `freigelegt`: angesprochene versteckte Ziele. Leiste: `.rr-schritt` (`data-taste="reise-schritt"`).
- `src/components/AufbauModus.tsx`: Klicks im Modus fangen `pointerdown`/`click` in der Erfassungsphase ab (Striche
  zuerst über den Abstand zur Linie, dann Verbindungen, dann Karten); die leere Fläche und der eigene Rahmen schwenken
  wie immer. Marken in `AnsichtPortal` (`.aufbau-marke`, `scale: var(--pn-inv)`, M527). Liste `aside.aufbau-liste`.
- `src/components/SelectionToolbar.tsx`: Menüpunkt `data-taste="aufbau-festlegen"` mit Zahl (`.aufbau-zahl`).
- `src/lib/vorfuehren.ts` / `Vorfuehren.tsx`: `schritt` im Ereignis, beim Folgen an `rahmenReiseStarten` übergeben.
- `src/components/StrichPfad.tsx`: Pfade tragen `data-strich`.
- CSS: `src/styles/35-rahmen-reise.css` (Leiste, Marken, Liste).
- MCP (`mcp/`): reicht `data` der Karten unverändert durch; der Aufbau bleibt beim Bearbeiten über MCP erhalten. Keine
  Änderung nötig, die Edge Function wurde nicht neu verteilt.

## Grenzen / offen
- **Aufbau ohne Rahmen** (für das ganze Board): mit [M604](M604-aufbau-bewegung.md) gebaut. Ursprünglich offen: Vorschlag: eine Liste am Board (`board.aufbau`),
  die die Reise als „Rahmen 0" vor alle Rahmen stellt, und ein Eintrag im Board-Menü. Die Rechnung in `lib/aufbau.ts`
  hängt nicht am Rahmen; nur `aufbauVon` und die Reise-Reihenfolge müssten es kennen.
- Die Präsentation (Presenter, Folien) kennt die Schritte nicht; sie zeigt Rahmen wie bisher fertig.
- Rückwärts innerhalb eines Rahmens springt ohne Bewegung (wie eine Folienpräsentation).
- Dauer je Schritt hat noch keine Oberfläche (mit [M604](M604-aufbau-bewegung.md) erledigt).
- Start-JS: Ins Start-Paket kommen nur `aufbauIds.ts`, der Reise-Zustand und der Host (wenige hundert Byte). Die
  Größen-Grenze aus m588 (A1, 2 060 000 B) war schon vor M603 auf dem Hauptzweig überschritten.
