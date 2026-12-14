# M600 – Prüfreihe m507 wieder grün (Pixelschrift in „Klassisch")

**Was der Nutzer merkt:** nichts – nur die Prüfung ist wieder verlässlich.

## Warum
m507 B prüfte „Klassisch lädt die Pixelschrift nicht" auf einem Board, auf dem auch Pixi steht. Seit M590 hat Pixi eine
Sprechblase, die in jedem Design in der Pixelschrift spricht (wie die Hunde). Ihr fester, anfangs leerer Knoten lässt
Chromium die Schrift schon beim Zeichnen der Karte laden (der Zeilenkasten braucht die Maße der ersten Schrift) – so
gewollt und klein (eine woff2). Die Prüfung war dadurch auf dem Hauptzweig rot, unabhängig von M598.

## Änderung
`pruefungen/m507-design-pixel.mjs`: Die Klassisch-Prüfungen der Schrift (A „lädt nicht", C „nicht geladen") laufen auf
dem Board ohne Pixi (`ALLE({ ohnePixi: true })`); pix·el behält alle Karten.

## Prüfung
`node werkzeug/alle-pruefungen.mjs m507` – 53/53 grün.
