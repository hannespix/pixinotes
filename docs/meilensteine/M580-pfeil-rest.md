# M580 — Pfeile: die übrigen Paare und „Neues in der Quelle"
PR: #285 · Prüfreihe: `pruefungen/m580-pfeil-rest.mjs` (Port 5580) · Datum: 2026-12-13

## Warum
M577–M579 haben Pfeile zwischen Modulen Daten tragen lassen (Notiz → Kontakt, Aufgaben, Termine, mit KI genauer).
Offen waren die Paare, die man im Büroalltag ebenso zieht: aus dem Kanban einen Statusbericht, aus einer Tabelle ein
Diagramm, aus einer CSV eine Tabelle, aus Notiz oder Mail eine Protokoll-Sitzung, aus einem Ticket eine Fokus-Runde.
Und: Wer einmal übernommen hat, merkt nicht, wenn in der Quelle etwas dazukommt. Gebaut auf demselben Weg (keine zweite
Mechanik): Tabelle `EINTRAEGE` (lib/pfeilUebernahme.ts) ↔ `PFEIL_UEBERNAHME_PAARE` (Start-Paket), Leser + `ListenZiel`,
Vorschau (`PfeilVorschau`), ein Rückgängig-Schritt (`schritt`), Beschriftung des Pfeils, Menüpunkt „Aus verbundener …
übernehmen", KI nur über „Mit KI genauer lesen" mit Rückfrage.

## Was
Neue Leser und Ziele in **`lib/pfeilWeitere.ts`** (nachgeladen, nie im Start-Paket):

| Paar | Regel | Ziel | KI |
|---|---|---|---|
| Kanban → Notiz | überfällig / offen / erledigt je Person („Anna Berg: a; b"), überfällig „seit n Tagen" | **Statusbericht**: leere Notiz füllen, sonst unten anhängen (Leerzeile, „Statusbericht", „Stand TT.MM.JJJJ", „Aus: …", Abschnitte als Überschrift + Absätze) | Fließtext „Zusammenfassung (KI)" |
| Protokoll → Notiz | neueste Sitzung: offene/erledigte Punkte je Person, Beschlüsse | dto. | dto. |
| Tabelle → Diagramm | Zahlenspalten (≥ 60 % Zahlen, gerechnete Formeln), Beschriftung aus der ersten Text-Spalte, Kopfzeile als Name | Mermaid: **eine** Spalte, positiv, ≤ 10 Zeilen → `pie`, sonst `xychart-beta` (erste Spalte `bar`, weitere `line`); Marke `%% pfeil:<id>` | — |
| Datei (CSV/TSV/Excel) → Tabelle | Zeilen (Trenner geraten, Anführungszeichen); „=" am Anfang wird „＝" (keine Formel von außen) | leer füllen, sonst unter die letzte Zeile; gleiche Zeilen fallen weg | PDF: Tabelle per KI |
| Notiz / E-Mail → Protokoll | „Teilnehmer:", „Beschluss:", „Datum:", Aufgaben wie M578; Mail ohne Zitat, Tag = Schreibtag | **neue Sitzung** (Datum, Titel aus Betreff/Überschrift, Teilnehmende, Beschlüsse, „Offene Punkte" als Kästchen mit @Person und Frist), `herkunft` = `<quelle>\|s`; später Neues kommt in dieselbe Sitzung | Sitzung aus Fließtext |
| Kanban → Zeiterfassung | offene Tickets, „In Arbeit" zuerst, nichts vorgewählt, **genau eins** wählbar (`nurEins`) | **Fokus-Runde** (M574, 25 min) mit dem Ticket als Bemerkung; der Abschnitt trägt `ticket: {boardId,nodeId,itemId}` und zeigt „Ticket ↗" | — |

- **Bedienung wie M578**: Pfeil ziehen → Vorschau („Statusbericht aus dem Kanban: 3 Abschnitte – übernehmen?",
  „Aus der Tabelle: Diagramm aus 2 Zahlenspalten", „Fokus-Runde auf ein Ticket – woran arbeitest du?"); Hinweise sagen,
  was passiert („Die Notiz hat schon Text – der Bericht kommt unten dazu, mit Datum. Nichts wird ersetzt.",
  „Diagrammart: Balkendiagramm … · Beschriftung: Januar, Februar, März.", „Neue Sitzung am …"). Eigener Knopftext je
  Ziel (`ListenZiel.knopf`): „Mit 2 ersetzen", wenn das Diagramm eigenen Inhalt hat (leer, Vorlage oder schon aus der
  Tabelle gebaut gilt nicht als eigen), „Fokus-Runde starten (25 min)". Nichts gefunden: ruhiger Hinweis, der Pfeil bleibt.
- **Richtung zählt jetzt**: Für Paare in beiden Richtungen (Notiz ↔ Kanban, Notiz ↔ Protokoll) gilt die Pfeilspitze als
  Ziel (`pfeilUebernahmePaar` bevorzugt die gezogene Richtung). Darum ist m578 B1 jetzt „noch einmal holen" über das ⋯.
- **KI-Paare als Liste** `PFEIL_KI_PAARE` (18) statt „jede Text-Quelle mit jedem Ziel" — m579 J1 prüft die Liste.
- **Ein Datum im Bericht wird keine Frist**: Der Stand steht als eigene Überschrift „Stand 13.12.2026"; `fristenDerNotiz`
  (lib/fristAnker.ts) behandelt Überschriften „Stand <Datum>" wie die Datumsüberschrift der Tagesnotiz. Das
  Sitzungsdatum der Beschlüsse steht nur in der Vorschau. Vorher hing an der Notiz ab morgen „überfällig!".

### „Neues in der Quelle"
- **Wann**: nur nach einer **eigenen** Änderung an einer Karte (`updateNodeData`/`updateNodeDataOnBoard` außerhalb von
  `runDerived`; Abgleich und Mitlesen setzen den Stand im Ganzen und kommen hier nicht vorbei). `quelleGeaendert`
  (lib/pfeilNeuStand.ts, Start-Paket, ~100 Zeilen) kostet je Änderung ein `Set.add` und das Neustellen eines Zeitgebers.
- **Erst wenn die Quelle 1,5 s ruht** (nachlaufend; während des Tippens rechnet nichts), **nie im Zug** (`zugLaeuft()` →
  verschieben). Dann nur die Pfeile, die diese Karte berühren, deren Ziel „Neues" kennt (`NEUES_ZIELE`) und die schon
  Daten getragen haben (Zahl-Beschriftung wie „3 Aufgaben" oder in dieser Sitzung benutzt). Ein Pfeil mit eigener
  Beschriftung („gehört zu") wird nie geprüft.
- **Rechnen**: nachgeladen `neuesZaehlen` — dieselben Regel-Leser und `sichten` wie die Übernahme (`listenLesen`), **nie
  die KI**; abzüglich dessen, was auf diesem Gerät schon in einer Vorschau zu sehen war (`pixinotes-pfeil-gesehen`, je
  Paar höchstens 300 Schlüssel, 200 Paare).
- **Anzeige**: `PfeilNeuPunkt` in der `CardShell` des Ziels: ein Punkt oben rechts (Akzentfarbe), im Fokus/unter dem
  Zeiger daneben „1 neu · Übernehmen" (`.pfeil-neu-text` in allen fünf Listen von 99-bedienung-im-fokus.css). Titel
  „Neu in der Notiz: 1 Aufgabe – übernehmen (zeigt erst eine Vorschau)". Klick → Vorschau nur mit dem Neuen. Nach der
  Vorschau (übernommen oder verworfen) ist der Punkt weg.

### Nebenbei
- **NoteCard**: Übernimmt der Editor einen Stand von außen (`extEpoch`), schreibt `onChange` ihn nicht mehr zurück. Das
  Zurückschreiben (mit Block-Kennungen des Editors) war ein eigener Schritt im Verlauf — ein Strg+Z nahm dann nur ihn
  zurück, nicht die Übernahme.
- **NoteCard `NoteAboFeeds`** hörte auf alle Boards und zeichnete beim Ziehen **jede** Notiz je Mausbewegung neu (gemessen
  mit 200 Karten: 210 Renders je Bewegung). Jetzt `useImZugFest` (M525): 60.
- **PfeilVorschau**: Wächst die Box (leere Box → KI-Rückfrage → Funde), rückt sie nach oben, statt unten aus dem Bild zu
  laufen (ResizeObserver).
- **Tabellen-Ziel** führt seinen Merker beim Übernehmen nach — die Beschriftung „4 Zeilen" zählt im selben Schritt.

## Gemessen (Prüfreihe T, 200 Karten, 50 beschriftete Pfeile, Chromium headless)
- Leerlauf: 0 Prüfungen. Eine Tipp-Folge: 1 Prüfung.
- Ziehen eines Kanbans: keine andere Karte zeichnet neu; ~60 Renders je Mausbewegung ohne, ~47 mit wartender Prüfung;
  die Prüfung läuft erst nach dem Ablegen.
- Erste Prüfung 130–260 ms (inkl. Nachladen der Leser), jede weitere 2–5 ms.
- Start-JS (m502): 2 061 855 B (Grenze 2 065 000 B).

## Offen
- **Notiz → Diagramm** (nummerierte Schritte → Flussdiagramm) nicht gebaut: Die bestehende Verbindung Notiz → Mermaid
  (`mermaidFromNote`) zeichnet die Checkliste schon von selbst; ein zweiter Weg daneben bräuchte erst eine Entscheidung,
  welcher gilt.
- PDF → Tabelle nur über die KI (kein eigener PDF-Tabellenleser).
- „Neues" kennen Kanban, Kalender, Wochenplan, Zeitplan, Notiz, Diagramm, Tabelle, Protokoll — nicht Kontakt (eine
  Person ist keine Liste) und nicht die Zeiterfassung (eine Runde wählt man bewusst).
- Der gesehene Stand gilt je Gerät; auf einem zweiten Gerät erscheint der Punkt erst nach dessen eigener Änderung.
