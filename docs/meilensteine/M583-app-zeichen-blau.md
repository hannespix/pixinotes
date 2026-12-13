# M583 — Das App-Zeichen ist wieder blau und freundlich
PR: #287 · Prüfreihe: `pruefungen/m583-app-zeichen.mjs` · Datum: 2026-12-13

## Warum
Mit M397 (ruhigeres Erscheinungsbild) wurde das App-Zeichen dunkel: Grund `#1b1e24`, weißes P, kleines gelbes
Quadrat. Der Besitzer fand es ernst und traurig; das blau-violette Zeichen davor gefiel ihm besser. Gewählt wurde
„Variante A": das alte Blau, aufgeräumt.

## Was
- Verlauf von Blau `#4f7cff` nach Violett `#7c5cff` (oben links → unten rechts), weißes P mit runden Enden,
  schräg liegender gelber Zettel `#ffd56b` (−8°), kein Schatten.
- Gilt für die PWA-Symbole, das Favicon im Tab (`index.html`, `mitmachen.html`) und die Browser-Erweiterung.
- `manifest.webmanifest`: `theme_color` wieder `#4f7cff` (wie vor M397). `background_color` bleibt.
- Der Verlauf ist eine bewusste Ausnahme nur für das App-Zeichen; die Oberfläche bleibt flach (M397).

## Wie (Architektur)
- `werkzeug/app-zeichen.mjs` ist die eine Quelle: `zeichen({ rund, rand, id, klein })` baut das SVG,
  `faviconUrl()` die data-URL. Jede gemalte Größe bekommt eine eigene Verlauf-ID (`pnz-<px>`), damit mehrere
  Zeichen auf einer Seite sich nicht gegenseitig den Verlauf wegnehmen.
  - `node werkzeug/app-zeichen.mjs public/icons` malt `icon-180` (eckig, für apple-touch – iOS rundet selbst),
    `icon-192`/`icon-512` (rx 22) und `icon-maskable-512` (randvoller Verlauf, P und Zettel auf 70 % verkleinert,
    sie reichen bis 36 % vom Mittelpunkt, die sichere Zone ist 40 %) und setzt das Favicon in `index.html` und
    `mitmachen.html` neu (Ersatz des `<link rel="icon" href="data:…">`).
  - `node werkzeug/app-zeichen.mjs erweiterung/icons erweiterung` malt 16/32/48/128 px. Für 16 und 32 px gilt
    `klein: true`: Strich 13 statt 10,5 und der Zettel gerade, damit P und Zettel im Raster scharf bleiben.
- Das Favicon (SVG, 16 px im Tab) bleibt die volle Fassung; es skaliert im Browser sauber.
- `pruefungen/m397-ohne-emoji.mjs` angepasst: A4 erwartet `theme_color` `#4f7cff` (die Statusleiste der laufenden
  App per `<meta name="theme-color">` bleibt beim App-Grund `#f3f4f6`), C3 erlaubt den Verlauf im Favicon, C5 lässt
  größere PNGs zu (Verlauf, bis 120 KB).

## Grenzen / offen
- `<meta name="theme-color">` in `index.html` bleibt beim Grund (M397: Statusleiste in der Farbe des App-Grunds);
  nur das Manifest trägt das Blau – es färbt z. B. den Startbildschirm der installierten App.
- Installierte Apps übernehmen das neue Zeichen erst, wenn das Betriebssystem das Manifest neu liest.
- In der Oberfläche selbst kommt das Zeichen nicht vor (Kopf zeigt die Wortmarke).
