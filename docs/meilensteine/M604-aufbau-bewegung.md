# M604 — Aufbau mit Bewegung: Gleiten, Hervorheben, Kamera, Dauer, Pause und der Aufbau des ganzen Boards
PR: #311 · Prüfreihe: `pruefungen/m604-aufbau-bewegung.mjs` (Port 5604) · Datum: 2026-12-14

Stufe 2 des „Seminar-Modus" nach [M603](M603-aufbau-schritte.md). Danach: [M605](M605-aufbau-teile.md) (Schritte in Karten hinein) und M606
(Referentenansicht und Publikum).

## Warum
M603 ließ Elemente erscheinen und verschwinden. Der Wunsch des Besitzers nannte auch „Verschiebungen, Platzierungen"
und eine Präsentation, die auf Einzelheiten zeigt. Dafür fehlten drei Effekte (eine Karte gleitet woandershin, eine
Karte tritt hervor, die Kamera fährt auf einen Ausschnitt), die Dauer je Schritt war nicht bedienbar, und ein Board ohne
Rahmen konnte gar nicht Schritt für Schritt präsentiert werden.

## Was
- **Bewegen:** Die Karte gleitet zur Ziel-Lage `nach: { x, y }`; Zurück lässt sie zurückgleiten. Pfeile folgen ihr
  während der Fahrt. Nur die Anzeige ändert sich, die gespeicherte Lage nicht. Mehrere Bewegungen derselben Karte
  laufen nacheinander (jede beginnt, wo die vorige endete).
  - Im Aufbau-Modus: Schritt einer Karte in der Liste wählen, „Bewegen". Eine gestrichelte Geisterkarte erscheint am
    Ziel, ein gestrichelter Pfeil zeigt den Weg. Den Geist zieht man an die Ziel-Stelle (Pfeiltasten: 10 Punkte,
    mit Umschalt 50).
- **Hervorheben:** Die Karte pulsiert (Größe und Leuchten in der Akzentfarbe). „Rest abdunkeln" (Standard: an) lässt
  alles andere im Rahmen auf 18 % Deckkraft zurücktreten, bis zum nächsten Klick-Schritt.
- **Kamera:** Die Ansicht fährt auf `ansicht: { x, y, w, h }`.
  - „Kamera hier" nimmt den sichtbaren Ausschnitt links der Liste (vorher hinzoomen).
  - „Ausschnitt" lässt einen Ausschnitt auf der Fläche aufziehen.
  - Am Ende fährt die Kamera mit einem zusätzlichen Schritt zurück auf den ganzen Rahmen (die Liste sagt es).
    Der nächste Kamera-Schritt fährt vom vorigen Ausschnitt direkt weiter.
- **Dauer und Pause je Schritt:** Ein Klick auf den Namen eines Schritts klappt seine Einstellungen auf:
  - Dauer: Normal (je Effekt), Schnell 0,3 s, Langsam 1,5 s, Sehr langsam 3 s oder in Millisekunden.
  - Bei „mit vorigem" eine Verzögerung, bei „nach vorigem" eine Pause (`verzoegerung`, ms).
- **Aufbau des ganzen Boards („Rahmen 0"):** Rechtsklick auf die freie Fläche → „Aufbau des Boards festlegen …".
  - Er baut die Karten auf, die in keinem Rahmen liegen; Karten in Rahmen weist er mit einem Hinweis ab, weil Rahmen
    ihren eigenen Aufbau haben.
  - Die Reise beginnt mit ihm, vor allen Rahmen. Mit ihm startet sie auch auf einem Board ohne Rahmen
    (Alt+Umschalt+P oder „Schritt für Schritt präsentieren" im selben Menü).
  - Ein Board ganz ohne Rahmen und Aufbau meldet beim Kürzel, was zu tun ist.
- **Vorführen (M387):** Gesendet wird weiter nur der Schritt; wer folgt, rechnet Lage, Abdunkeln und Kamera selbst
  daraus und sieht dasselbe.
- **Reduzierte Bewegung:** Die Karte springt ans Ziel (ein kurzes Einblenden), die Kamera springt, kein Pulsieren
  (das Abdunkeln bleibt als Hinweis).

## Wie (Architektur)
- **Datenmodell** (`types.ts`): `AufbauEffekt` um `bewegen`, `hervorheben`, `kamera` erweitert; `AufbauSchritt` um
  `nach`, `ansicht`, `abdunkeln`, `verzoegerung`. `BoardDoc.aufbau` (`store/typen.ts`) für den Board-Aufbau,
  `setBoardAufbau` in `store/struktur.ts`.
  - Ältere Geräte kennen die neuen Effekte nicht. Sie behandeln sie neutral: kein Versteck, kein Eintritt.
  - Der zusätzliche Kamera-Schritt am Ende gibt bei ihnen einen Schritt weniger. Beim Folgen begrenzen sie einfach.
- **Punkte beziehen sich auf den Rahmen** (seine linke obere Ecke; beim Board 0/0), nicht auf das Board. Abweichend vom
  ersten Vorschlag: So bleibt ein Aufbau richtig, wenn jemand den Rahmen samt Inhalt verschiebt oder dupliziert.
  Eine Kamera ist ein Schritt mit dem Ziel `{ art: 'karte', id: <Rahmen> }` (beim Board `'#board'`).
- **Rechnen** (`lib/aufbau.ts`, nachgeladen):
  - `aufbauLage`/`reiseLage`: Anzeige-Lage je Karte zur Stufe.
  - `aufbauDunkel`/`reiseDunkel`: was abgedunkelt wird.
  - `kameraBei`: Ausschnitt zur Stufe; `null` nach dem letzten Klick-Schritt bedeutet „zurück".
  - `stufenZahl`: Klick-Gruppen plus der Kamera-Rückweg.
  - `aufbauZeitplan` addiert die Pause; `reiseStart` steht jetzt ebenfalls hier (aus `rahmenReise.ts`).
- **Anzeige-Lage ohne Speichern:** `lib/aufbauLage.ts` (im Start-Paket, wenige hundert Byte) hält
  `{ id: { dx, dy, von } }`. `Board.tsx` setzt es als Lage in die Knoten-Liste für React Flow. Pfeile, Griffe und alles,
  was an der Lage hängt, folgen damit von selbst.
  - Der Eintrag gilt nur, solange die gespeicherte Lage `von` entspricht. Zieht jemand die Karte während der Reise,
    gilt seine neue Lage.
- **Gleiten nach FLIP** (`lib/aufbauAnzeige.ts`, `lageWechseln`): Erst die Lage setzen, dann im MutationObserver auf
  `style` (Knoten) und `d` (Pfeile) per WAAPI vom alten Bild zum neuen fahren: `translate` an der Karte, `d` als
  `path(…)` am Pfeil, `translate` an der Beschriftung.
  - Nichts wird ein- oder ausgehängt (M491). Nach dem Übergang läuft keine Animation mehr (Leerlauf 0).
- **Abdunkeln:** Stylesheet `#pn-aufbau-dunkel` mit `html[data-aufbau-dunkel]`. Ohne `!important`, damit der
  WAAPI-Übergang darüber liegen kann.
- **Kamera:** `RahmenReise.tsx` fliegt zum Ausschnitt, und zwar zum Startzeitpunkt des Kamera-Schritts nach dem
  Zeitplan. Das geht über dieselbe Flug-Funktion wie beim Rahmenwechsel (React Flow, reduzierte Bewegung = Sprung).
- **Verlauf:** Der Board-Aufbau steht in `HistoryEntry.aufbau` (`store/verlauf.ts`); Strg+Z nimmt Änderungen daran
  zurück. Versionen (`boardVersionen.ts`) sichern und setzen ihn mit ein.
- **Von außen und Abgleich:**
  - `sicherGestalt.ts` prüft `nach`, `ansicht`, `dauer`, `verzoegerung`, `abdunkeln` und `board.aufbau`. Kaputte
    Felder fallen weg, der Eintrag bleibt.
  - `syncMerge.ts` führt `aufbau` dreiwegig zusammen. `gastSync.ts` schickt den Stand, wenn sich der Board-Aufbau
    ändert.
  - `aufbauIds.ts` (`boardAufbauNeu`) schreibt die Kennungen um: beim Duplizieren, beim Teilen per Link, bei
    „Stand als Kopie" und beim Import. `'#board'` bleibt.
  - `importBoard` übernimmt jetzt den Board-Aufbau. Er fiel vorher beim Öffnen eines geteilten Links weg.
- **Start-Paket (m588 A1):** Auf dem Hauptzweig war es schon vor M604 zu groß (2 062 600 B > 2 060 000 B).
  - Ausgelagert: Der Inhalt der ⋯-Menüs an Board, Projekt und Bereich steht jetzt in `EbenenMenuInhalt.tsx`. Die Hülle
    (Knopf, Portal, `insBild`, Dialog-Zustände) bleibt in `EbenenMenu.tsx`.
  - Nachgeladen wird beim Zeigen auf ⋯ bzw. bei Fokus, sonst im Leerlauf (`App.tsx`). Ein ResizeObserver holt das
    Menü nach dem Nachladen noch einmal ins Bild.
  - `reiseStart` lädt mit dem Kürzel nach.
  - Ergebnis: 2 057 005 B (A1 grün, gemessen nach dem Einmischen von M607).

## Prüfung
`pruefungen/m604-aufbau-bewegung.mjs`:
- **A** Aufbau-Modus: Geist, Weg, Kamera-Kasten, Bewegen, Ziehen und Pfeiltasten, Ausschnitt, Kamera hier, Dauer,
  Pause, Abdunkeln, Strg+Z, Board-Aufbau, Neuladen.
- **B** Reise:
  - Lage vor, während und nach dem Gleiten und rückwärts. Die gespeicherte Lage bleibt, der Pfeil folgt, nichts wird
    eingehängt, im Leerlauf läuft nichts.
  - Deckkraft beim Abdunkeln. Kamera-Ausschnitt und Rückkehr am Rahmenende, rückwärts betreten, Esc.
- **C** Dauer und Pause, gemessen am Verlauf der Deckkraft.
- **D** Board ohne Rahmen (Kürzel und Menü), ohne Aufbau ein Hinweis.
- **E** Reduzierte Bewegung (Sprung).
- **F** Geteilter Link mit kaputten Feldern; Duplizieren über das nachgeladene ⋯-Menü.
- **G** Vorführen auf einer zweiten Seite (nachgebautes Supabase): Abgleich, Gleiten, Abdunkeln, Kamera, Ende.
- **S** Start-Paket ≤ 2 060 000 B, Aufbau und Menü-Inhalt nicht im Start.
- **K** Kontraste. **H** Texte.

## Grenzen / offen
- Bewegen gilt für Karten, nicht für Pfeile oder Striche als eigenes Ziel (Pfeile folgen ihren Karten).
- Die Kamera-Kästen und Geister zeigen das Ziel am Ende des Aufbaus. Bewegt sich eine Karte zweimal, zeigt der zweite
  Weg vom ersten Ziel aus.
- Die Präsentation (Presenter, Folien) kennt die Schritte weiterhin nicht.
- Vorschlag für M605: dieselben Schritte in Karten hinein (Kanban-Spalten, Zeilen, Absätze). Die Lage-Schicht
  (`aufbauLage.ts`) und der Zeitplan lassen sich dafür wiederverwenden. Das Ziel bräuchte nur ein `teil`, das es im
  Typ schon gibt.
