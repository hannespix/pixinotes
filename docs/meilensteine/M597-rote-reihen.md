# M597 – Zwei rote Prüfreihen nach M591 wieder grün

**Was der Nutzer merkt:** In „Was ist neu" stehen die beiden Bubbles-Neuerungen aus M591 jetzt als ein Eintrag
(„Ideabubbles flüssig und lebendig"), statt zweimal hintereinander mit derselben Nummer.

## Warum

Nach M591 Teil 2 (PR #301) waren zwei Prüfreihen auf dem Hauptzweig rot, unabhängig von M596:

- **m299 C3** prüft, dass „Was ist neu" mit der höchsten Ausbaustufe beginnt und danach Stufe um Stufe abfällt.
  Teil 1 und Teil 2 von M591 hatten je einen eigenen Eintrag mit „(M591)" – die Folge 591, 591, 590 fällt nicht ab.
  Beide Einträge sind in HelpOverlay.tsx und HelpOverlayEn.tsx zu einem zusammengeführt (Text unverändert).
- **m381 F1** prüft, dass jeder Oberflächentext ein englisches Gegenstück hat. Die Silbentrennung in
  `src/lib/bubblesSatz.ts` führt Buchstabenfolgen wie `'äu'` als Zeichenketten; das Ernte-Werkzeug hielt die
  Umlaut-Folge für einen deutschen Text. Die Datei enthält keine Oberflächentexte und steht jetzt in der Liste
  `OHNE` von `werkzeug/sprache-ernten.mjs` (wie andere reine Logik-Dateien).

## Prüfung

`node werkzeug/alle-pruefungen.mjs m381 m299 m591 m397 --bahnen 3` grün.
