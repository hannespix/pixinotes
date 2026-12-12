# M574 — Fokus-Runde in der Zeiterfassung, Hunde mit Aufgabe
PR: #277 · Prüfreihe: `pruefungen/m574-fokus-und-hunde.mjs` (Port 5574) · Datum: 2026-12-12

## Warum
Der Eigentümer fand zwei Ideen gut: „Hunde mit Aufgabe statt nur Deko: Der Mops bettelt nach 50 Minuten Arbeit in der
Zeiterfassung um eine Pause. Der Boxer jubelt, wenn ein Kanban-Ticket in ‚Erledigt' landet. Stehen beide nah beieinander,
spielen sie miteinander." und „Fokus-Timer in der Zeiterfassung: 25 oder 50 Minuten an einer Aufgabe, danach ein
Pausenhinweis; die Zeit wird auf die Aufgabe gebucht." Schwerpunkt „vor allem auf der produktiven Seite": Der Nutzen
(Pause, Fokus, Erfolg sehen) steht vor dem Gag.

## Was
### Fokus-Runde (Zeiterfassung)
- Ein neuer Knopf **Fokus** in der Erfassungs-Leiste (neben Arbeit, Pause, Stop). Erst der Klick zeigt die Wahl: ein
  Feld „Woran arbeitest du? (optional)" und **25 min** / **50 min** (Enter im Feld: 25).
- Die Runde ist **gewöhnliche Arbeitszeit**: Sie startet einen Arbeits-Abschnitt (oder übernimmt den laufenden). Ist eine
  Aufgabe genannt, steht sie als **Bemerkung am Abschnitt**; lief schon Arbeit ohne diese Bemerkung, beginnt für die
  Runde ein eigener Abschnitt (was davor lief, gehört nicht zur Aufgabe).
- Im Kopf der Karte läuft die **Restzeit** („● Fokus · 18:42") — immer sichtbar (kein Bedien-Element), im weiten Zoom
  in Bildschirm-Größe (`--pn-inv`). Sie übersteht Neuladen und Abgleich: gespeichert ist das Ende der Runde.
- **Ende:** ein ruhiger Hinweis in der App („Fokus-Runde geschafft: 25 Minuten an „…". Zeit für eine kurze Pause.") mit
  dem Knopf **5 Minuten Pause**; derselbe Vorschlag bleibt auf der Karte stehen (mit „Weiter arbeiten"), bis gewählt
  ist — längstens eine Stunde. „5 Minuten Pause" beendet den Arbeits-Abschnitt (damit ist die Runde gebucht) und
  startet einen Pausen-Abschnitt mit eigener Uhr; ist sie um: „Die Pause ist vorbei." mit **Weiter arbeiten** (Hinweis)
  bzw. **Nächste Runde** / „Weiter arbeiten" (Karte). Ist das Fenster verdeckt, wartet der Hinweis, bis es wieder vorn
  ist; eine Systemmitteilung gibt es nur, wenn der Nutzer sie der App schon erlaubt hat (Aufgaben-Zentrale) — gefragt
  wird nicht.
- **Nichts schreibt sich von selbst:** Am Ende der Runde ändert sich nur die Anzeige; geschrieben wird, wenn jemand
  drückt. Wer von Hand auf Arbeit/Pause/Stop schaltet, beendet die Runde; der Fokus-Knopf beendet sie, ohne die Zeit
  anzuhalten.
- Nach dem Neuladen auf einem **anderen Board** kommt der Hinweis trotzdem (gemerkte Karten-Kennung in
  `localStorage['pixinotes-fokus']`); sein Knopf bucht auf der Karte des anderen Boards.

### Hunde reagieren auf Arbeit
| Was passiert | Wo es gemeldet wird | Reaktion | Wie oft |
|---|---|---|---|
| Fokus-Runde zu Ende | Wecker der Runde (`fokusRunde.ts`) | Mops bettelt („Pause?"), Boxer gähnt („Uaaah …") | einmal je Runde |
| 50 Minuten Arbeit ohne Pause (ohne Runde) | Zeitgeber in `hundeTakt.ts`, Beginn aus der Zeiterfassungs-Karte | dasselbe | einmal je Arbeitsphase; nicht, wenn die Runde in dieser Phase schon gemahnt hat |
| Pause vorbei | Wecker | Mops „Weiter!", Boxer schüttelt sich | einmal |
| Ticket landet in „Erledigt" (Ziehen, Pfeil, Auswahl im Ticket) | `KanbanCard.tryMoveTo` | Boxer freut sich oder boxt, Mops hopst oder freut sich; Pixi: Freudensprung | je Ticket, höchstens alle 1,5 s |
| Aufgabe in der Aufgaben-Zentrale abgehakt | `lib/tasks.ts → logDone` | wie oben | wie oben |
| Punkt der Checkliste im Ticket abgehakt | Ticket-Fenster | beide wedeln (klein) | wie oben |
| Zwei Hunde stehen dicht beieinander | Takt der Hunde | Duett (siehe unten) | das erste nach ½–1½ min, dann alle 1½–4 min |

- Nur **eigene Handlung** zählt: Abgleich, Live-Team, ein mitlesendes Fenster, Rückgängig/Wiederholen und KI-Aktionen
  laufen nicht über die meldenden Stellen.
- **Duett:** Abstand der Figuren höchstens 0,6 Hundebreiten (die größere zählt). Gemessen wird einmal, wenn das nächste
  Duett ansteht, und gemerkt; neu erst nach dem Ablegen einer Karte oder wenn ein Hund dazukommt/geht — nie je Bild.
  Fünf Duette aus vorhandenen Aktionen (Ruf und schiefer Kopf, Stupsen, Spielaufforderung, Schnuppern, der Mops bettelt
  „Spielen?"); beide schauen dabei zum anderen. Neu ist nur die kleine Aktion `stupsen` (Schnauze zum anderen hin).
  Ein Klick oder ein Ereignis beendet den Teil des betroffenen Hundes.
- **Regeln aus M570 gelten weiter:** „Bewegung reduzieren" → keine Aktion, kein Duett; von „Pause?" bleibt die
  Sprechblase. Eingenickte Hunde weckt die fällige Pause (sie betteln, dann nicken sie wieder ein). Takt ruht außerhalb
  des Bildes, im verdeckten Tab und im Zug; im Zug misst auch kein Duett.
- **Ohne Hunde keine Kosten:** kein Listener auf `pixinotes:arbeit`, kein Takt, kein Zeitgeber der Hunde, keine
  Nähe-Messung. (Das Teil `HundCard` lädt die App wie alle Kartenteile im Leerlauf vor, M446 — es läuft dann aber nichts.)
  Eine Meldung ist dann ein `dispatchEvent` ohne Hörer.

## Wie (Architektur)
- **Datenmodell** (`types.ts`): `TimeData.fokus?: TimeFokus` mit `{ art: 'fokus' | 'pause', bis: number /* ms */, min:
  number, aufgabe?: string, runde?: number /* nur Pause: Länge der Runde davor */ }`. Kein Zeitfeld im Sinn von
  `lib/abgleichZeiten.ts` (M472): Nur wer die Runde startet oder beendet, schreibt es; kein Gerät stempelt von selbst.
  `sicherGestalt.ts`: `time.fokus` als `objektOpt`; gelesen wird nur über `fokusVon()` (prüft Art, Ende, Länge).
- **`lib/fokusRunde.ts`** (Chunk `fokusRunde-…`, mit der Zeiterfassungs-Karte nachgeladen; `main.tsx` lädt ihn beim
  Start nur, wenn `pixinotes-fokus` gesetzt ist): reine Funktionen `fokusStarten`, `pauseStarten`, `weiterArbeiten`,
  `laufendenSchliessen` (aus `TimeCard.closeRunning` hierher), `phaseSeit`, `fokusStand`, `restText`; der **Wecker**
  (`fokusMerken`, EIN `setTimeout` bis zum nächsten Ende aller bekannten Runden, Zähler `window.__pnFokus`), der am Ende
  mit einem gezielten Blick in genau diese Karte prüft, ob die Runde noch gilt, dann `hinweisMitKnopf` und
  `arbeitMelden('pause' | 'weiter')`. `pauseJetzt` / `weiterJetzt` schreiben über `updateNodeDataOnBoard` (ein
  Rückgängig-Schritt). Wer das Ende um mehr als drei Minuten verpasst (Rechner schlief), bekommt keinen Hinweis mehr.
- **`lib/arbeitsEreignis.ts`** (winzig): Fenster-Ereignis `pixinotes:arbeit` mit `{ anlass: 'erledigt' | 'pause' |
  'weiter' | 'phase', klein? }`, `arbeitMelden()`, dazu der Merker `phaseMelden(id, seit)` / `phasen()` (je
  Zeiterfassungs-Karte: seit wann ohne Pause gearbeitet wird). Kein Zeitgeber, kein Store.
- **`TimeCard.tsx`**: Knopf, Wahl (in `.time-rec`, damit gilt M421 ohne neue Listen-Einträge), Kopf-Anzeige
  `.time-fokus` mit `FokusRest` (schreibt jede Sekunde nur den Text eines Knotens, ruht im verdeckten Tab und im Zug),
  Vorschlag `.time-fokus-ende` (Zustand, bleibt sichtbar). Effekte melden Runde und Arbeitsphase; beim Aushängen bleibt
  beides stehen, solange es die Karte noch gibt (Board gewechselt).
- **`lib/hundeTakt.ts`**: hört `pixinotes:arbeit` nur, solange Hunde angemeldet sind; `phasePlanen` (EIN Zeitgeber bis
  Beginn + 50 min, `window.__pnHundPhase`, Merker `gebettelt` je Karte|Beginn); Duett: `duettIn` zählt Bilder im Takt,
  `paareMessen` (eine `getBoundingClientRect` je sichtbarem Hund), `duettVersuchen`, Zähler `window.__pnHundDuett`.
  Prüf-Schalter wie `__pnHundSchlafMs`: `__pnHundDuettBilder`, `__pnHundPhaseMs`.
- **`lib/hundeDuett.ts`**: die fünf Duette als Schritt-Folgen je Rolle und Rasse, `duettWaehlen`.
- **`lib/hundeMotor.ts`**: `starten(d, name, { richtung, wort })`, `frei`, `duett` (Folge, Blick zum Partner),
  Aktion `stupsen`; `neigen`/`schnuppern`/`ratlos` nehmen eine Richtung, `betteln`/`wuff`/`gaehnen` ein eigenes Wort.
  `HundCard.tsx`: `data-duett` am Hund, Reaktion mit Wort (bei „Bewegung reduzieren" nur die Blase).
- **Pixi** (`pixiVerhalten.ts → jubeln`, `PixiCard.tsx`): ein Listener je Pixi auf `pixinotes:arbeit`.
- CSS: `src/styles/30-zeichnen-rahmen-zeit.css` (Abschnitt Zeiterfassung). Texte: `src/sprache/en.json` (auch die
  Sprechblasen), Hilfe in beiden Sprachen.

## Prüfung
`m574` (A–L): Runde starten (ein Knopf, Wahl, Buchung, Ende gespeichert), Restzeit minuten- und sekundengenau, sichtbar
ohne Karten-Fokus und im weiten Zoom; Neuladen mitten in der Runde; Ende mit Hinweis, Vorschlag, nichts von selbst
geschrieben, Pause bucht 25 Minuten, Pausen-Uhr, nächste Runde, Stop; laufende Arbeit, eigener Abschnitt mit Aufgabe,
Abbruch, kaputte Daten, vergessene Runde; zweites Gerät mit demselben Stand; Neuladen auf anderem Board; Mops bettelt
genau einmal (mit Runde, ohne Runde nach 50 Minuten, neue Phase nach Pause), reduzierte Bewegung, eingenickte Hunde;
Ticket erledigt → Reaktion, nicht bei Rückgängig/Wiederholen und nicht im mitlesenden Fenster; Duett nur bei Nähe,
eine Messung, selten; ohne Hunde keine Listener/Zeitgeber; zehn Hunde beim Ziehen; Englisch; Start-Paket.
Lange Wartezeiten springt die Reihe mit `clock.fastForward` (nur die letzten Sekunden Bild für Bild), wo Bilder
zählen (Duette, Vielfalt der Aktionen) läuft die Uhr Bild für Bild: 80 Prüfpunkte in rund 3 Minuten statt einer halben
Stunde.

## Messwerte
- Zehn Hunde, eine Karte ziehen (m574 J): Bildzeit Median ohne Hunde 16,7 ms, mit zehn 16,7 ms (90 %: 16,7 / 16,7 ms);
  im Zug kein Takt-Bild, keine Nähe-Messung.
- Duett ohne Eingriff (m574 H6): in zehn Minuten 1 bis 7 Duette, das erste frühestens nach 25 s; Nähe einmal gemessen.
- Wecker: genau ein Zeitgeber je laufender Runde, ohne Runde keiner; die Restzeit schreibt je Sekunde nur einen Textknoten.
- Start-Paket: 2 053 440 B in 5 Dateien (Grenze M502: 2 065 000 B); `fokusRunde`, `TimeCard`, `HundCard`, `hundeDuett`
  sind nachgeladen, im Start steht nur der Blick auf `localStorage['pixinotes-fokus']` und `arbeitsEreignis` (winzig).

## Grenzen / offen
- **Kachel:** Die Zeiterfassung gehört nicht zu den Kachel-Typen (`KACHEL_TYPEN`: Kanban, Zeitplan, Wochenplan,
  Protokoll) — eine Kachel-Zeile für die Restzeit gibt es darum nicht; im weiten Zoom bleibt sie lesbar.
- **Aufgabe ohne Ticket-Bezug:** Die Aufgabe ist freier Text (Bemerkung am Abschnitt), keine Verknüpfung mit einem
  Kanban-Ticket.
- **Zweites Gerät:** Die Runde reist als Teil der Karte mit jedem Abgleich; den Hinweis am Ende zeigt jedes Gerät, das
  die Karte kennt (ihr Board offen hatte). Geprüft ist das mit übertragenem Stand, nicht gegen einen Konto-Server.
- **Haken in Notiz-Checklisten** lösen kein Ereignis aus (der Editor meldet einzelne Haken nicht; nur über die
  Aufgaben-Zentrale abgehakt zählt).
- **Duette des Originals** (`regie.js`) lagen nicht vor; die fünf hier sind neu geschrieben.
- Die Sprechblasen „Box! Box!", „Chrrrr …", „Chrr-püh …", „Pfffft" bleiben in beiden Sprachen gleich (Lautmalerei).
