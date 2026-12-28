# M617 — Finden, Öffnen, Aufgaben: Boards gehen eingepasst auf, die Suche wählt das Richtige vor
PR: siehe Merge-Titel „… (M617)" · Prüfreihe: `pruefungen/m617-finden-oeffnen-aufgaben.mjs` (Port 5617) · Datum: 2026-12-27

## Warum
Durchsicht von Bedienung und Design: Wer im laufenden Betrieb ein Board öffnete, sah die Hälfte seiner Karten angeschnitten
(9 von 18 Boards; frisch geladen passte dasselbe Board). Die Suche stellte für „Pro" einen Befehl über das Board
„Prozesse & Mindmap", und Enter öffnete die erste *Karte*, nicht die hervorgehobene Zeile. Die Aufgaben-Ansicht klebte am linken
Rand, hatte drei Zeilen Filter, und die Zahl in der Spalte (55) passte nicht zur Liste (6). Dazu fünf rote bzw. wackelnde
Reihen im Nachtlauf (Issue #327).

## Was
- **Board öffnen:** Ohne gemerkten Ausschnitt zeigt jedes Board alle Karten – über Suche, Spalte, Portal, Übersicht, Tastatur,
  auch am Handy und Tablet. Der eigene Ausschnitt bleibt; wer gleich selbst schwenkt, dem rückt nichts nach. Eine einzelne,
  sehr hohe Karte füllt die Breite und beginnt oben, statt ein Strich in der Mitte zu sein.
- **Doppelklick auf eine Kachel der Übersicht** öffnet nur das Board. Der zweite Klick traf vorher schon die Fläche und legte
  dort eine leere gelbe Notiz an.
- **Suche:** Reihenfolge über alle Arten: gleich > fängt so an > ein Wort im Titel fängt so an > steht im Titel > Schlagwort
  eines Befehls > Text > Umfeld > ähnlich. Oben steht und gewählt ist der beste Treffer, Enter öffnet genau ihn. Der ruhende
  Zeiger nimmt die Vorwahl nicht an sich. Fußzeile in einer Zeile, am Handy ohne Tasten.
- **Strg+K und gleich lostippen:** Alles landet im Suchfeld, auch aus einer Tabellen-Zelle heraus (vorher verloren, in der Zelle, oder
  „n" legte eine Notiz an).
- **Aufgaben:** mittig auf dem freien Platz neben der Spalte; zwei Zeilen Filter: oben *woraus* (dieses Board | Alle Boards, beide
  mit Zahl, anderes Board, Suche), unten *was davon*. „Alle zeigen" am Ende der Liste. Die Wahl bleibt. Aus der Übersicht
  heraus zeigt sie alle Boards.
- **Einstellungen** gehen vom ersten Bild an im gewünschten Bereich auf (vorher blitzte der zuletzt offene auf).
- **✕ am Handy** schließt eine Karte auch in der ersten halben Sekunde.
- **Gäste per Link** sehen jede Änderung des Besitzers binnen Sekunden. Etwa eine von zwanzig kam vorher erst nach 19 bis 26 s
  an, oder verschwand beim Gast kurz wieder.

## Nachtlauf Issue #327 – je Reihe
| Reihe | Ursache | Lösung |
|---|---|---|
| m563 E4 | **App.** `useEffect` setzte den Wunsch-Bereich erst nach dem ersten Bild | `useLayoutEffect` in `Settings.tsx` |
| m614 H2 | **App.** Die Doppeltipp-Sperre (M521) schluckte 500 ms lang jeden Tipp, auch den auf ✕ | nur noch Tipps nahe am ersten (48 px) |
| m615 E1 | **Messung.** Die Pfeile blenden im Zug weich zurück; gemessen wurde mittendrin (0,90–0,93) | warten, bis der Übergang steht |
| m382 E3 | **App.** War eine Tabellen-Zelle ausgewählt, nahm die Tabelle Strg+K und alles Weitere an sich; dazu gingen Zeichen verloren, bis das Suchfeld den Fokus hatte | `SheetCard.tsx` `ablageTaste` lässt Strg+K durch; `lib/suchVorab.ts`; die Reihe tippt jetzt ohne Pause |
| m373 G1 | **App.** Drei Lücken im Live-Abgleich, siehe unten. Nachgestellt mit einer Schleife (abstimmen, auswerten, zurücksetzen; alter Stand: 5 von rund 40 Runden über 9 s, bis 26 s; jetzt 60 Runden, höchstens 7 s) | `gastSync.ts` `holen` und `kontoAenderungenSenden`; neue Prüfpunkte G6 und G7 in m373 mit steuerbarem Server |

Dazu m494 D (dunkel, Hilfe): Die Aufklapper der Hilfe (M619) hatten nur den Fokusring des Browsers, im Dunkeln 1,16:1 –
jetzt der eigene Ring wie in den Einstellungen.

## Wie (Architektur)
- `Board.tsx` `AnschluesseVermessen`: meldet eine Karte erst nach, wenn React Flow sie einmal vermessen hat. Seit M544 rief jede
  schon geladene Kartenart `updateNodeInternals` *vor* der ersten Messung und verbrauchte damit das wartende `fitView` – mit den
  Maßen einer einzigen Karte. Frisch geladen kam die Kartenart später, darum passte es dort.
- `Board.tsx` „Erstes Aufschlagen": passt in den ersten 4 s nach, wenn sich Kartenmaße ändern (Kanban ist zuerst ein
  Platzhalter); endet bei Zeiger, Rad, Taste, Sprung, Fokus oder fremder Ansicht. `druecke`: Ein Doppelklick gehört
  dem Board nur, wenn beide Klicks dort unten waren.
- `lib/suchRang.ts` (`RANG`, `titelRang`); `SearchOverlay.tsx`: eine flache Liste `zeilen` über alle Abschnitte, `wahl`,
  `ausfuehren`; Muster combobox → listbox → group → option mit `aria-activedescendant`.
- `lib/suchVorab.ts`: sammelt bei jedem Öffnen Tasten, bis das Suchfeld den Fokus hat (`Suche()` in `App.tsx`, `grab` in
  `SearchOverlay.tsx`).
- `gastSync.ts` `holen`: Was während des Lesens über den Kanal kommt, wird nicht mehr mit dem gelesenen Stand verworfen
  (`ohneVersion` trägt den Zeitpunkt `am`, `wartend` behält neuere Nummern).
- `gastSync.ts` `kontoAenderungenSenden`: Bekannt ist den anderen nur, was wirklich geschrieben wurde (`konto-geschrieben` trägt
  jetzt `{ boards, am }`, `Geschrieben` in `kontoSync.ts`). Was während des Schreibens dazukam, reist früh mit und mit dem Schreiben,
  das es sichert, noch einmal – vorher meldete das zweite nichts, und wer dazwischen gelesen hatte, blieb ohne die Änderung.
  `eigenOffen` merkt sich dafür, wann etwas geändert wurde.
- Schreibt die Zusammenführung (`gegen` in `Geschrieben`), wird gemeldet, was sich gegenüber dem *gelesenen* Stand ändert: Hatte ein
  Gast die Karte als Ganzes überschrieben und heilt das Gerät des Besitzers sie, erfuhr es vorher niemand – es war ja schon gemeldet.
- `TaskHub.tsx`: `pn-aufgaben-umfang` ('alle' | 'board') in localStorage; Store-Feld `tasksAusUebersicht`.
- `data-taste`: `aufgaben-board`, `aufgaben-alle`, `aufgaben-alle-zeigen`.

## Bewusst so gelassen
- Vom Board aus beginnt die Aufgaben-Ansicht weiter bei **diesem Board** (M231, Wunsch des Nutzers: „alles" war eine Wand aus
  Zeilen). Der Widerspruch 55/6 ist gelöst, indem beide Zahlen am Umschalter stehen und die eigene Wahl jetzt bleibt.

## Geänderte Erwartungen
- m335: Die PDF-Karte steht nach dem Laden ganz im Bild (vorher angeschnitten); die Breite der Seite wird in Board-Punkten
  gemessen, geklickt wird vorn auf den Eintrag.
- m373: G6/G7 neu. G6 ist gegen den alten Stand immer rot, G7 nur in etwa jedem dritten Lauf (die Karte rettet sich dort oft
  über den Gast zurück).
- m523 L3: „Alle Boards" ist ein Umschalter, kein Auswahlfeld. m382 E3: tippt ohne feste Pause. m615 E1: siehe oben.
