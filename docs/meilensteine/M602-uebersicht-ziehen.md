# M602 — Kacheln in der Übersicht überall greifen; verschobene Karten sichtbar im Ziel-Board
PR: #… · Prüfreihe: `pruefungen/m602-uebersicht-ziehen.mjs` (Port 5602) · Datum: 2026-12-14

## Warum
Fehlerbericht: „Die Übersicht scheint manchmal etwas buggy. Die einzelnen Cards kann man manchmal schwer verschieben.
Wenn man ganz oben auf den Rand tippt, kann man das Drag and Drop benutzen. Wenn man auf die Schrift tippt oder so, geht
es nicht. Und wenn Karten verschoben wurden von einem in ein anderes Board, dann scheinen sie manchmal nicht richtig,
also unsichtbar." Genutzt wird oft am Handy oder Tablet.

## Ursachen
**Ziehen nur am Rand** (Hierarchie-Übersicht, `OverviewCanvas` in `Overview.tsx`):
- Titel (`InlineName`) und Vorschau (`BoardMiniMap`, `svg.ov-minimap`) trugen `nodrag`. Zusammen ist das fast die ganze
  Kachel. React Flow (d3-drag) startet dort keinen Zug.
- Weil React Flow jedem ziehbaren Knoten `nopan` gibt, schwenkte die Fläche dort auch nicht. Titel und Vorschau waren
  tote Stellen: weder ziehen noch schwenken.
- Am Finger kam die **Touch-Anpassung** von Chrome dazu: Ein Tipp auf die kleine Zeile unter dem Titel landet auf dem
  nächsten klickbaren Element, also auf einer Mini-Karte (`rect` mit `onClick`). Gemessen mit
  `Input.dispatchTouchEvent`: Ziel war `ov-mini-karte` statt `ov-board-meta`. Am Finger ging deshalb nur der obere Rand.
- `nodeClickDistance` stand auf 0. d3-drag schluckte darum den Klick nach jeder noch so kleinen Bewegung. Mit 1–5 Punkten
  Zucken öffnete die Kachel nicht, gezogen wurde aber auch nicht (die Schwelle liegt bei 6 Punkten).
- Ein zweiter Finger während eines React-Flow-Zugs brach den Zug ohne `onNodeDragStop` ab. `ziehe` blieb gesetzt, und die
  Kachel schwebte beim nächsten Neu-Layout weiter gehoben an der alten Fingerstelle. Abgefangen war bisher nur der Zug
  von Bereichen und Projekten.

**Unsichtbar nach „In Board verschieben"** (`moveNodesToBoard` in `store/karten.ts`):
- Die freie Stelle wurde neben der **alten Lage** gesucht, also in Koordinaten des Quell-Boards. Das Ziel-Board kam
  beim Aufschlagen mit seinem gemerkten Ausschnitt zurück (`gemerkteAnsicht`, M249). Die Karte lag dann oft weit
  außerhalb des Bildes: im Store vorhanden, auf dem Schirm nicht zu sehen. Die Prüfreihe misst es: Karte bei
  (2600, 1800) auf Alpha, nach Beta verschoben, dort 0 % im Bild.
- Karten mit Elternknoten (`parentId`, etwa aus einem Import) liegen relativ zu ihm. Blieb der Elternknoten im alten
  Board, wanderte der Verweis trotzdem mit. Wanderte er umgekehrt mit (Rahmen verschieben), blieb das Kind zurück: Die
  Rahmen-Mitgliedschaft rechnet mit der Lage, die bei einem Kind relativ ist. In beiden Fällen zeigt ein `parentId`
  auf etwas, das es auf diesem Board nicht gibt.
- Ein nur zum Lesen geteiltes Ziel stand in der Liste. Der Leseschutz (M360) verwarf den Teil fürs Ziel, das Löschen im
  Quell-Board blieb. Die Karte war weg.
- Hält ein Kollege die Karte gesperrt (Kartensperre, Gastrechte), konnte dasselbe halb passieren.

## Was
- **Maus:** Die Kachel lässt sich an jeder Stelle ziehen (Rand, Titel, Zeile, Vorschau). Klick öffnet das Board, auch mit
  kleinem Zucken. Klick auf eine Mini-Karte zeigt die Karte auf dem Board wie bisher (M561). Doppelklick auf den Titel
  benennt um. Beim Ziehen wird kein Text markiert.
- **Finger:** Die Kachel kurz halten (260 ms), bis sie sich hebt (kurzes Vibrieren, wo erlaubt), dann ziehen. Am Rand der
  Fläche rollt die Ansicht mit. Wischen ohne Halten schiebt die Übersicht, auch über Kacheln hinweg; vorher ging das nur
  in den Fugen. Ein Tipp öffnet das Board. Ein zweiter Finger bricht den Zug ab, und die Kachel rastet zurück.
  Warum Halten: Am Telefon füllen die Kacheln fast die ganze Breite. Zöge jede Berührung sofort, ließe sich die Übersicht
  nur noch in den 16-Punkte-Fugen bewegen. So macht es auch der Startbildschirm eines Telefons.
- **Karte in ein anderes Board:**
  - Sie steht dort, wo man auf dem Ziel-Board hinsieht: in der Mitte des gemerkten Ausschnitts, an der nächsten freien
    Stelle.
  - War das Ziel in dieser Sitzung noch nicht offen, steht sie rechts neben dessen Inhalt, oben bündig. Das Einpassen
    beim Aufschlagen zeigt sie dann mit.
  - Sie behält alle Felder (Inhalt, Maße, Zeiten), kommt ohne fremden `parentId` an (Lage dann absolut) und ohne
    `hidden`, `dragging` oder `selected`. Kinder eines verschobenen Elternknotens gehen mit.
  - Ein Strg+Z nimmt beide Boards zurück, wie bisher.
  - Nur zum Lesen geteilte Boards stehen nicht mehr in der Liste. Verwirft ein Schutz den Schritt halb, wird er ganz
    zurückgenommen, mit Hinweis.

## Wie (Architektur)
- `src/components/Overview.tsx`, `OverviewCanvas`:
  - Die Kachel-Rechnung steckt in `kachelZugBeginnt` / `kachelZugSchritt` / `kachelZugEndet` / `kachelZugAbbrechen`. Die
    Maus nutzt sie aus den React-Flow-Ereignissen, der Finger aus dem eigenen Zug. Die Window-Listener lesen die neueste
    Fassung über den Ref `kachelZug`.
  - Finger-Zug: `fingerAufsetzen` (aus `onTouchStartCapture` der Fläche, läuft vor d3) setzt auf `.ovc-tile` die Klasse
    `nodrag` und nimmt dem Knoten für diese Berührung `nopan`. d3-drag und d3-zoom prüfen beides genau beim
    `touchstart`, die Berührung geht also ans Schwenken.
  - Nach `FINGER_HALTEN_MS` (260 ms, Spielraum `FINGER_SPIELRAUM` 9 Punkte) beginnt der eigene Zug. Die
    Window-Listener im Capture schlucken `touchmove`, damit d3-zoom nicht mehr schwenkt. Die Lage rechnet
    `fingerLage` aus dem Fingerpunkt (`inLayout`, Ansicht) minus Griffversatz. Auto-Schwenk am Rand (`FINGER_RAND`
    44 Punkte) läuft in einem 30-ms-Takt. `dragging` setzen wir als `className` selbst, weil React Flow die Klasse nur bei
    eigenen Zügen setzt.
  - `fingerZugEnde` nimmt `nodrag` nach 450 ms wieder weg (nach den Ersatz-Mausereignissen des Tipps) und setzt `nopan`
    zurück. Nach einem Zug schluckt es den Klick.
  - ReactFlow-Prop `nodeClickDistance={6}`. Der zweite Finger bricht auch einen React-Flow-Kachelzug ab
    (`kachelZugAbbrechen`).
- `InlineName`: neue Prop `ziehbar` (kein `nodrag` außerhalb des Bearbeitens). `BoardMiniMap`: `svg.ov-minimap` ohne
  `nodrag`.
- `src/styles/25-board-formen-mermaid.css`: `.ov-canvas .ovc-tile` ohne Textauswahl und Systemmenü bei langem Druck
  (`-webkit-touch-callout`); das Namensfeld bleibt auswählbar.
- `src/lib/boardAnsicht.ts` (neu): `gemerkteAnsicht` liegt jetzt hier statt in `Board.tsx`, weil auch der Store sie liest.
  `sichtbarerAusschnitt(boardId)` rechnet den Ausschnitt in Flächen-Koordinaten.
- `store/karten.ts` `moveNodesToBoard`: Kinder (`parentId` in der Auswahl) kommen mit, die Ausdehnung rechnet absolut
  (`absolut`). Wunschlage aus `sichtbarerAusschnitt`, sonst rechts neben dem Inhalt. Dazu `findFreeSpot`, `parentId`/`extent`/`hidden`/`dragging` abstreifen, Leseschutz-Ziel abweisen, Nachprüfung mit
  `undo()` bei halbem Schritt. `SelectionToolbar.tsx` listet keine Nur-lesen-Boards mehr als Ziel.

## Prüfreihe
`m602-uebersicht-ziehen.mjs`, Abschnitte A (Maus), B (Finger am Tablet), C (Handy), L (drei Looks, hell und dunkel),
D (Karte in ein anderes Board), V (Video mit `PN_IDEEN`). Gegen den Build davor (`PN_DIST`) sind diese Punkte rot:
- A1 (Titel, Vorschau), A5
- B1 (Titel, Vorschau), B3, B6
- C1, C2
- D3 (Karte zu 0 % im Bild), D7, D7b (Kind mit verwaistem Elternknoten bleibt auf dem alten Board), D8, D9

## Grenzen / offen
- **Abgleich bei gleichzeitiger Änderung:** Verschiebt Gerät X eine Karte nach B, während Gerät Y sie auf A bearbeitet,
  liefert `dreiWegeMerge` (`lib/syncMerge.ts`) beide Fassungen: die bearbeitete auf A und die verschobene auf B, mit
  derselben Kennung. Der Abgleich je Board kennt keine „Bewegung zwischen Boards".
  - Ohne gleichzeitige Änderung stimmt der Abgleich.
  - Die Lösung wäre eine Nacharbeit nach dem Zusammenführen: Kennung auf zwei Boards, wobei eines sie in der Basis
    hatte → die Fassung im neuen Board behalten und den Inhalt der bearbeiteten übernehmen.
  - Bewusst nicht in diesem Schritt: Der Abgleich ist ein Hotspot (M524), dafür braucht es eine eigene Prüfreihe.
- Am Finger gibt es während des Haltens noch kein sichtbares Zeichen. Die Kachel hebt sich erst nach 260 ms.
- Die Netz-Ansicht war nicht betroffen: Dort ist der ganze Board-Knoten griffig.
