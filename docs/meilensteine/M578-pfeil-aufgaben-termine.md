# M578 — Pfeile tragen Aufgaben und Termine
PR: #… · Prüfreihe: `pruefungen/m578-pfeil-aufgaben-termine.mjs` (Port 5578) · Datum: 2026-12-12

## Warum
Wunsch des Eigentümers: Bei allen sinnvollen Pfeil-Verbindungen zwischen Modulen sollen Daten übernommen werden.
M577 hat dafür den Mechanismus gebaut (Tabelle Quelle × Ziel → Leser + Übernahme, Auslöser nur `onConnect`).
M578 füllt ihn mit dem häufigsten Fall: Aufgaben und Termine. Abgestimmte Regeln: nur bei eigener Handlung; **erst
zeigen, dann ändern** (Vorschau am Pfeilende, nur Eindeutiges sofort); nichts überschreiben, keine Doppel; ein
Strg+Z; der Pfeil bekommt eine Beschriftung; später holt „Aus verbundener … übernehmen" nur Neues. Regeln zuerst
(offline, chrono-node), KI kommt in M579.

## Was
- **→ Kanban** aus Notiz, E-Mail, Protokoll, Datei mit Text und Ideen-Sammlung: Pfeil ziehen (Maus oder Finger, in
  beide Richtungen) → unter dem Kanban erscheint „Aus der Notiz: 3 Aufgaben gefunden – übernehmen?" mit einer Liste
  (Häkchen, Frist, Person). Erst **„3 übernehmen"** legt die Tickets an: erste Spalte, Text ohne Marke/Person/Frist-
  Wendung, Frist (`due`), Person (`who`), Priorität aus „!/!!/!!!", Rückverweis zur Quelle (Sprung-Chip), Herkunft.
  „Verwerfen" (oder Esc) lässt alles, wie es ist; der Pfeil bleibt.
- **→ Kalender / Wochenplan** aus Notiz, E-Mail, Protokoll: Termine mit Tag, Uhrzeit, Ende („10–11 Uhr", „9:00–12:00"),
  Dauer („90 Minuten" → Ende), Ort („Ort: …", „in Raum 3.12"). Kalender: eigener Termin (`myEvents`), ohne Uhrzeit
  ganztägig. Wochenplan: nur mit Uhrzeit und nur, wenn die Woche passt (Datum in der laufenden Woche oder nur ein
  Wochentag wie „Dienstag 10 Uhr"), am Wochenende nur bei 7-Tage-Plan, innerhalb der Zeiten des Plans — sonst ein
  Hinweis in der Vorschau, warum er nicht kommt. Eine **.ics-Einladung** im Anhang einer Mail ist eindeutig: sie geht
  **sofort** in den Kalender (Hinweis mit „Rückgängig"), der Rest der Mail in die Vorschau.
- **Kanban → Zeitplan**: offene Tickets mit Frist als Vorgänge — Start heute (eine schon verstrichene Frist: Meilenstein
  am Fristtag), Ende = Frist, Person mit. Ohne Frist und Erledigtes nicht.
- **Kontakt → Kanban / Zeitplan**: der Name des Kontakts als Person — angeboten für offene Tickets bzw. Vorgänge
  **ohne** Person, nichts vorgewählt (die Wahl trifft man): „Clara Wolf als Person eintragen – bei welchen Tickets?".
- **Beschriftung**: Der Pfeil zeigt die Zahl („3 Aufgaben", „4 Termine", „2 Vorgänge") — im selben Rückgängig-Schritt
  wie die Übernahme, nur wenn er leer ist oder schon eine solche Zahl trägt (eine eigene Beschriftung bleibt).
- **Rückgängig**: erstes Strg+Z (oder „Rückgängig" im Hinweis) nimmt Einträge und Beschriftung, der Pfeil bleibt; das
  zweite nimmt den Pfeil. Strg+Z bei offener Vorschau nimmt den Pfeil und schließt die Vorschau.
- **Später**: Im ⋯ des Ziels (Rechtsklick) steht „Aus verbundener Notiz übernehmen" (Mail, Protokoll, Datei,
  Ideen-Sammlung, Kanban, „Person aus verbundenem Kontakt eintragen") — die Vorschau zeigt nur Neues
  („Schon im Kanban: 1 Aufgabe"). Steht nichts Neues da: „Nichts Neues aus der Notiz: 2 Aufgaben schon im Kanban."

### Erkennungsregeln (lib/pfeilLeser.ts)
- **Aufgabe**: Zeile mit offenem Kästchen als Text („[ ] …", „☐"), Marke am Anfang („TODO:", „To-do:", „Aufgabe:",
  „Offener Punkt:", „Action Item:", „Nächster Schritt:"), Person („@Anna", „@anna.berg" → „Anna Berg") oder Frist
  (Datum hinter „bis", „spätestens", „Frist:", „fällig am", „Abgabe:"). Eine Frage („…?") ohne Marke nicht.
  **Abgehakte** Kästchen („[x]", „☑", „✓") werden **nicht** übernommen — erledigt, im Kanban nur Rauschen; das Abo
  der Verbindung (M169) hält es genauso. Die Vorschau nennt sie („1 abgehakter Punkt nicht übernommen").
- **Checklisten und Listen einer Notiz** (bzw. die Checkliste der neuesten Protokoll-Sitzung) liest der Leser **nicht**:
  Die holt seit M169/M182 das Aufgaben-Abo der Verbindung sofort und hält sie im Abgleich (erledigt ↔ offen). Das ist
  das „Eindeutige, sofort". Die Vorschau sagt es („Von selbst über die Verbindung: 1 Checklisten-Punkt"); kommt nur
  das, heißt der Hinweis „Verbunden: Das Kanban holt 2 offene Punkte aus der Notiz von selbst." und der Pfeil bekommt
  die Zahl gleich mit (Teil des Pfeil-Schritts).
- **Termin**: Zeile mit bestimmtem Tag (chrono-node de, plus deutsche Kurzdaten „14.01." aus `kurzdaten`) — außer der
  Tag steht hinter einer Frist-Wendung („Abgabe bis 20.01." ist eine Aufgabe). Vergangene Tage nicht (Hinweis).
  Notiz: Absätze, Überschriften, Zitate, Aufzählungen (wie der Kalender, M272), keine Checklisten.
- **Schreib-Tag**: relative Angaben zählen vom Tag, an dem der Text entstand — Notiz: Frist-Anker je Block (M390),
  Mail: Datum der Mail („bis Freitag" in einer Mail vom Mo 07.12. → Fr 11.12.), Protokoll: Sitzungstag.
- **Mail**: Betreff (ohne „AW:/WG:") und Text bis zum zitierten Verlauf (`ohneZitat`, M457). **Protokoll**: neueste
  Sitzung, Text und Beschlüsse (ein Beschluss ohne Marke/Person/Frist bleibt ein Beschluss). **Datei**: Text aus
  `dateiTextVonKarte` (PDF, Word, Tabelle, Text). **Ideen-Sammlung**: Ideen nach Stimmen; wurde abgestimmt, nur Ideen
  mit Stimmen.

### Doppel-Schutz
Jeder übernommene Eintrag trägt `herkunft = "<Quell-Karte>|<Art>|<Schlüssel>"` (Ticket: `KanbanItem.herkunft`,
Termin: `MyEvent.herkunft`, Wochenplan: `WeekEntry.herkunft`, Vorgang: `GanttRow.herkunft = "<Kanban>|<Ticket>"`).
`sichten` des Ziels sortiert aus, was an der Herkunft **oder** am Inhalt (gleicher normalisierter Text; Termin: gleicher
Tag + Titel; Wochenplan: Tag + Beginn + Titel; Vorgang: Name + Ende) schon da ist — auch im Kanban-Archiv. So erkennt
ein zweites Übernehmen ein Ticket auch, wenn sein Text inzwischen geändert wurde. Die Herkunft ist **Inhalt, kein
Zeitstempel** (jedes Gerät liest denselben Wert) — kein Eintrag in `lib/abgleichZeiten.ts` nötig, kein Schein-Konflikt.
Zusätzlich: der Kalender zeigt den Notiz-Termin (✎, M272) nicht mehr, sobald er als eigener Termin übernommen ist
(`CalendarCard`: `uebernommen` je Notiz und Tag); der Zeitplan zeigt für übernommene Tickets keine Abo-Raute mehr
(`GanttCard` `aboRows`); das Kanban holt per Pfeil übernommene Vorgänge nicht als Tickets zurück (`KanbanCard`
`syncFromBoards`, Echo-Schutz über `herkunft`). Übernommene Tickets tragen `link: { boardId, nodeId }` **ohne**
`itemId` — der Auto-Abgleich (M169) verfolgt nur eingesammelte Punkte und erledigt dieses Ticket nicht, wenn sich die
Zeile ändert.

## Wie (Architektur)
- **Paare** `src/lib/pfeilUebernahmeArten.ts` (Start-Paket): 14 neue Paare, `QUELLE_NAME` für Protokoll, Datei,
  Ideen-Sammlung, Kanban, Kontakt. Die Tabelle `EINTRAEGE` in `lib/pfeilUebernahme.ts` nennt dieselben (m577 K2,
  m578 L5).
- **Ablauf** `lib/pfeilUebernahme.ts`: `uebernahme()` lädt für Kanban/Kalender/Wochenplan/Zeitplan ein **Listen-Ziel**
  (`listenZiel(art)` → `lib/pfeilListenZiele.ts`, nachgeladen) und läuft `listenUebernahme()`: Quellen lesen (Kandidaten
  mit `quelleId`), `ziel.sichten` (Doppel, Gründe), `eindeutig` → `listeAnwenden` sofort, Rest → Vorschau
  (`components/PfeilVorschau.tsx` `vorschauZeigen`), Annehmen → `listeAnwenden` = **ein** Schritt (`pushHistory` bzw.
  `pushHistoryBoards` + `mutedHistory`: `ziel.anwenden` + `beschriften`), Hinweis mit `'schritt'` (M390).
  `PfeilKandidat` hat neu `schluessel`, `quelleId`, `eindeutig`, `vorgewaehlt`; `PfeilLeser` neu `selbst` (vom Abo
  erwartete Punkte, nur für Hinweis/Beschriftung).
- **Leser** `lib/pfeilLeser.ts` (nachgeladen): `quellZeilen`, `aufgabeAusZeile`, `aufgabenAus`, `vomAboNoch`,
  `terminAusZeile`, `termineAus` (samt `.ics` über `parseIcs`), `vorgaengeAus`, `personAus`. Datum über `detectDates`
  (nach `fristenLaden()`) bzw. `chronoDe` direkt (für Spannen und Wochentag-ohne-Datum `nurWochentag`).
- **Ziele** `lib/pfeilListenZiele.ts`: `kanbanZiel`, `kalenderZiel`, `wochenZiel` (`platzImPlan`: Spalten/Zeilen-Achse,
  Uhrzeit, Woche, Wochenende, Raster), `ganttZiel` — je `sichten`, `anwenden` (schreibt über `updateNodeDataOnBoard`,
  Zeitstempel der Tickets wie immer über `zeitNachPatch`), `zaehlen`.
- **Vorschau** `components/PfeilVorschau.tsx`: eigene kleine React-Wurzel am Ende von `<body>` (wie ThemenDialog),
  nichts im Start-Paket, kein Eingriff in App.tsx. Lage einmal beim Öffnen unter der Ziel-Karte gemessen (bildschirmfest,
  zoomt nicht mit — M527; rechnet nicht dauernd — M535). Schließt sich, sobald `gilt()` false wird (Pfeil weg, Ziel weg,
  anderes Board). CSS: `src/styles/40-verbinden-attribute.css` (`.pfeil-vorschau`), nur Tokens.
- **Menüpunkt** `SelectionToolbar.tsx`: „Aus verbundener … übernehmen" jetzt an jedem Ziel mit verbundener Quelle aus
  der Tabelle (vorher nur Kontakt).
- **Auslöser** unverändert nur `store/kanten.ts` `onConnect` und der Menüpunkt (M577). Abgleich, Live-Team, Import,
  MCP, Rückgängig/Wiederholen laufen nicht dort vorbei — m578 J prüft zweites Fenster und Import.
- **Start-Paket**: nur die Paar-Liste (+ rund 0,6 KB); Leser, Ziele und Vorschau laden beim ersten passenden Pfeil
  (Chunks `pfeilUebernahme`, `pfeilLeser`, `pfeilListenZiele`, `PfeilVorschau`).

## Schnittstelle für M579 (KI)
Unverändert aus M577: ein Eintrag kann `ki?: PfeilLeser` tragen; seine Kandidaten (Felder `{ art: 'aufgabe' | 'termin'
| 'vorgang' | 'person', … }` wie in `lib/pfeilLeser.ts`) laufen durch dasselbe `sichten`, dieselbe Vorschau und
dasselbe `anwenden`. Nie beim Pfeil-Ziehen, nur nach Rückfrage.

## Prüfreihe
`pruefungen/m578-pfeil-aufgaben-termine.mjs`: A Notiz → Kanban Feld für Feld · B keine Doppel, Menüpunkt nur Neues,
eigene Beschriftung bleibt · C Rückgängig, Verwerfen, Häkchen, Strg+Z bei offener Vorschau · D Kalender mit Datumsfällen
(absolut, Wochentag mit Spanne, ganztägig, relativ mit Dauer, Frist, Vergangenes), Notiz-Termin nicht doppelt ·
E Mail: .ics sofort, Text in die Vorschau, zitierter Verlauf draußen, Frist vom Mail-Datum · F Wochenplan · G Kanban →
Zeitplan, kein Echo zurück · H Kontakt → Kanban/Zeitplan · I Protokoll, Datei, Ideen-Sammlung · J zweites Fenster,
Import · K Finger · L nichts gefunden, Start-Paket, Paare = Tabelle, Kontrast hell/dunkel, keine Seitenfehler.

## Grenzen / offen
- Regeln, keine KI: Eine Aufgabe ohne Marke, Person oder Frist („Wir sollten das Angebot noch einholen") wird nicht
  erkannt; Fließtext mit „bis …" in der Vergangenheitsform kann als Aufgabe erscheinen — die Vorschau fängt beides ab
  (abwählen), M579 kann genauer lesen.
- Eine Zeile ergibt höchstens einen Termin (der erste Tag in der Zeile). Datumsspannen ohne Jahr („vom 3. bis 5.12.")
  kommen nur als ein Tag. Serien aus .ics: nur der erste Termin.
- Kanban → Zeitplan: Start ist „heute" — ein Ticket kennt seinen Anlege-Tag nicht. Übernommene Vorgänge folgen dem
  Ticket danach nicht (Kopie); für die laufende Anzeige bleibt das Abo (Raute) der Verbindung, solange nicht übernommen.
- Kontakt → Kanban/Zeitplan: nur Einträge **ohne** Person, nichts vorgewählt. „Neu übernommene Tickets" werden nicht
  automatisch gewählt — die Auswahl in der Vorschau ist die Wahl.
- Wochenplan ohne eigenes Datum: „die Woche passt" heißt laufende Woche (Mo–So) oder nur ein Wochentag genannt.
- Die Vorschau steht bildschirmfest an der Stelle, an der sie aufging — wer die Fläche danach verschiebt, sieht sie
  nicht mehr direkt am Pfeilende (bewusst: kein dauerndes Nachmessen).
- Gemeinsam bearbeitete Kanbans (Live-Team, M493): die Übernahme schreibt wie das Abo über den Store; gleichzeitiges
  Tippen in einem Ticket-Feld ist davon nicht betroffen (neue Tickets, kein Feld-Inhalt).
- Wiederholen (Strg+Y) bringt Einträge und Beschriftung zurück, nicht die Vorschau.
