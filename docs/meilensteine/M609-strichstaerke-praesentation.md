# M609 — Strichstärke in der Präsentation
PR: siehe Merge-Titel „… (M609)" · Prüfreihe: `pruefungen/m609-strichstaerke-praesentation.mjs` (Port 5609) · Datum: 2026-12-15

## Warum
Wunsch des Besitzers: „Im Präsentationsmodus kann man mit dem Pen schreiben … aber hier kann man die Linienstärke des
Stifts und des Markers etc. nicht wählen."

Die Zeichenschicht der Präsentation (M394, `FolienStift.tsx`) hatte feste Stärken (`DICKE = { pen: 3.2, marker: 18 }`,
Radierer-Radius 11). Auf dem Board gibt es seit M354 je Werkzeug drei Stufen und einen Regler.

## Was
- Die Werkzeug-Säule der Präsentation zeigt zwischen Werkzeugen und Farben die **drei Stufen** des gewählten Werkzeugs –
  dieselben Namen und dieselben Punkte wie auf dem Board: Stift Fein / Mittel / Dick (1,2 / 2,2 / 4), Textmarker
  Schmal / Mittel / Breit (8 / 14 / 22), Radierer Klein / Mittel / Groß (6 / 12 / 24).
- **Eine Wahl für beide:** Was in der Präsentation gewählt wird, gilt danach auf dem Board und umgekehrt
  (`localStorage['pixinotes-stift-staerken']`, wie seit M354).
- Stärken in Schirmpunkten wie auf dem Board: „Fein" ist auf der Folie so dick wie „Fein" auf dem Board bei Zoom 1
  (der Wurzel-Zoom der Anzeige zählt wie dort mit). Der Radierer nimmt wie der Strich-Radierer des Boards 1,2 × die
  gewählte Größe als Radius.
- Schon gezeichnete Striche bleiben, wie sie sind – sie tragen ihre Breite (`width`) selbst; nur neue Striche nehmen die
  Wahl. Druck des Stifts (`druck`) unverändert.
- Ohne eigene Wahl beginnt der Stift jetzt wie auf dem Board auf **Fein** (vorher fest 3,2), der Marker auf Mittel (vorher 18).

## Wie (Architektur)
- `src/lib/stiftStaerken.ts` (neu): `STAERKEN` (Stufen, min/max/schritt/vorgabe – aus `DrawingLayer.tsx` herausgelöst),
  `staerkenLesen()`, `staerkeSetzen(alt, w, x)` (begrenzt, schreibt den Speicher, liefert den neuen Stand),
  `staerkeWas(w)` (Strichstärke / Markerbreite / Radierergröße), `istStufe(jetzt, w)`.
- `DrawingLayer.tsx` nimmt alles von dort; die Stufen-Knöpfe tragen jetzt auch `aria-pressed`. Kein Ereignis zwischen den
  Teilen: Das Board ist während der Präsentation ausgehängt und liest die Wahl beim Einhängen; die Präsentation liest sie
  bei jedem Öffnen (`useEffect` auf `open`).
- `Presenter.tsx`: Zustand `staerken`, Gruppe `.folien-staerken` (`role="group"`, `aria-label` = `staerkeWas`) mit
  Knöpfen `.folien-dicke` (`data-taste="folien-dicke"`, `data-staerke`, `aria-pressed`, `aria-label` „Strichstärke fein" …);
  gibt `staerken` an `FolienStift`.
- `FolienStift.tsx`: `dicke(st, tool) = st[tool] · wurzelZoom()`, `radius(st) = st.eraser · 1,2 · wurzelZoom()`; gelesen
  über `staerkenRef`, damit ein laufender Zug den aktuellen Stand nimmt. Gespeicherte Breite wie bisher
  `dicke / k` (Folien-Einheiten).
- CSS in `src/styles/64-gruppenarbeit-bild.css` neben `.folien-farben` (Säule) und im Abschnitt für flache Schirme
  (quer). Punkt `#e9ebee` auf `#26231e`, gewählte Stufe mit weißem Ring – in allen Designs dieselbe dunkle Säule.
- Start-Paket: +125 B im Haupt-Chunk (Herauslösen + `aria-pressed`); Knöpfe und Rechnung liegen im nachgeladenen
  Presenter/FolienStift.

## Andere Präsentationswege
- **Rahmen-Reise (M603 ff.) und Referentenansicht (M606):** gezeichnet wird dort nur im Bearbeiten-Modus mit der
  gewöhnlichen Zeichenleiste des Boards – die hat die Stufen schon (M354). Die Referentenansicht zeichnet nicht.
- **„Nur Inhalt":** blendet die Werkzeug-Säule bewusst ganz aus (`.presenter.rein .folien-palette` in `72-netz-nur-inhalt-formen.css`); daran
  ändert M609 nichts.
- **Karten-Fokus:** Board-Zeichenleiste (M354).

## Grenzen / offen
- Kein stufenloser Regler in der Säule – sie soll schmal bleiben. Ein am Board per Regler gesetzter Zwischenwert gilt in
  der Präsentation weiter, dann ist dort keine Stufe gedrückt.
- Keine Tastenkürzel für die Stärke (das Board hat auch keine).
