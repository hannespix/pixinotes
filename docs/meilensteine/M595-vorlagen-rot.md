# M595 — Board aus Vorlage liegt wieder ganz im Bild
PR: #299 · Prüfreihe: `pruefungen/m379-vorlagen.mjs` (unverändert) · Datum: 2026-12-13

## Warum
m379 war auf dem Hauptzweig rot (B1–B9, D0), auch im Nachtlauf und schon vor M585: Ab der zweiten Vorlage in einer
Sitzung lag das neue Board in voller Größe da, rechts und unten abgeschnitten (Besprechung: Kanban halb außerhalb,
Workshop: nur die erste Rahmen-Station zu sehen). Nichts überlappte, alle Karten waren da – nur das Einpassen fehlte.
Das ist ein Fehler der App, nicht der Reihe: Wer eine Vorlage wählt, soll das ganze neue Board sehen.

## Ursache
`boardAusVorlage` (`src/store/struktur.ts`) zählt `importEpoch` hoch (Notizen lesen ihren Inhalt nur beim Mount).
Damit hängt `App.tsx` den `ReactFlowProvider key={importEpoch}` samt `Board` neu ein. Das Signal
`pixinotes:einpassen` aus `VorlagenDialog` kam aber synchron noch beim **alten** Board an; dessen Wecker
(60/260/520 ms) räumte der Aufräum-Effekt beim Aushängen sofort weg. Das neue Board kannte das Signal nicht.
Eingepasst hat nur React Flow selbst beim Aufbauen (`fitView`-Eigenschaft) – und zwar beim ersten
`updateNodeInternals`, oft bevor alle Karten gemessen waren. Beim ersten Mal (Module noch nicht geladen) traf es
zufällig, ab dem zweiten Mal rechnete es mit einem Teil der Karten. Das Einpassen nach M379 war damit seit dem Umbau
auf den Voll-Remount wirkungslos; der Fehler zeigte sich je nach Messreihenfolge.

## Was
- Eine Vorlage (neues Board, leeres Board füllen) und das Zurückholen einer Version passen das Board wieder ein,
  sobald die Karten gemessen sind – auch die zweite, dritte … Vorlage einer Sitzung.
- Wer in den ersten Sekunden selbst schwenkt, zoomt oder das Board wechselt, behält seine Ansicht.

## Wie (Architektur)
`src/components/Board.tsx`:
- Modulweiter Wunsch `einpassenWunsch = { boardId, seit }` (neben `gemerkteAnsicht`). Der Horcher auf
  `pixinotes:einpassen` setzt ihn; er überlebt den Neuaufbau von Provider und Board.
- `einpassenPlanen()` stellt Wecker bei 60, 260, 520, 1000, 1600, 2400 ms (Notizen melden ihre Höhe spät, unter
  Last noch später) und ruft `fitView({ padding: 0.12, maxZoom: anzRef.current, duration: 0 })`. `maxZoom` folgt jetzt
  dem Anzeige-Faktor wie alle Einpass-Grenzen (M268).
- Ein Effekt auf `[activeId, importEpoch]` übernimmt einen offenen Wunsch (höchstens 4 s alt) im neu
  eingehängten Board.
- Weicht die Ansicht vor einem Wecker von der zuletzt eingepassten ab (Nutzer hat geschwenkt) oder ist ein anderes
  Board offen, verfällt der Wunsch.

## Grenzen / offen
- Die Prüfreihe blieb unverändert; ihre Annahmen (1440×900, Seitenleiste links) stimmen.
- React Flows eigenes `fitView` beim Aufbauen bleibt (Padding 0,25); das Einpassen danach nimmt 0,12 wie bisher.
