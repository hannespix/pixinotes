# M601 — Agency zeigt das Logo von Klassisch, ohne Unterstrich
PR: #307 · Prüfreihe: `pruefungen/m601-agency-logo.mjs` · Datum: 2026-12-14

## Warum
Wunsch des Besitzers, wörtlich: „Das Agency Logo bitte ändern: es soll so aussehen wie bei Classic. Classic ohne
Unterstrich?“ Seit M598 stand in Agency das App-Zeichen vor der eigenen Wortmarke „pixi·notes“ (M561, Readex Pro,
violetter Trennpunkt). Neben dem App-Zeichen wirkten zwei Marken nebeneinander; Klassisch zeigt mit Zeichen und
„PixiNotes“ das, was man vom Telefon kennt.

## Was
- **Agency = Klassisch im Inhalt:** App-Zeichen mit derselben Rundung (22 % der Kante, nicht mehr `--r-sm`) und
  „PixiNotes“ in Geist, 600, 16 px (Telefon 15 px), Laufweite 0,01 em – genau wie Klassisch. Der Knopf ist gleich breit
  (gleicher Innenabstand 14 px statt 12 px).
- **Die Wortmarke „pixi·notes“ entfällt** samt CSS (`.agency-wortmarke`, `.agency-pixi`, `.agency-trennpunkt`,
  `.agency-notes`).
- **Ohne Unterstrich:** In Agency steht in der Übersicht kein Strich unter dem Namen (wie bisher, `::before` aus); auch
  beim Zeigen und mit Tastaturfokus keine Linie. Der Fokusring (3 px, Agency-Violett) bleibt – er ist Fokus, keine
  Unterstreichung. Klassisch behält seinen Strich.
- **Bleibt Agency:** Fläche und Hover-Fläche des Knopfs (`--surface`, `--agency-hover`), Rundung des Knopfs, im Dunkeln
  der feine Ring um das Zeichen (`--logo-zeichen-ring`, sonst 2,95:1).
- Hoher Kontrast, „Besser lesbar“ (Atkinson), erzwungene Farben: wie Klassisch. Bei hohem Kontrast setzt
  `56-fokus-gliederung.css` die Fläche fest (`!important`); dort bleibt der Strich der Übersicht als einziger sichtbarer
  Hinweis auf den Ort stehen (so war es schon seit M561).

## Wie (Architektur)
- `src/components/AboutMenu.tsx`: ein Markup für alle Looks – `<AppZeichen eckig={pixel} />` + `.logo-name`;
  `AgencyMarke` entfernt, Doku-Absatz M561/M598/M601 angepasst.
- Neues Token `--font-marke` (`70-kopfleiste-schrift-netz.css`, `:root`): die Schrift des Namens im Logo. Agency setzt
  `--font-ui` auf Readex; das Logo soll trotzdem Geist zeigen, darum `.logo { font-family: var(--font-marke) }`. Dazu
  `--font-geist` als gemeinsamer Stapel (`--font-ui` und `--font-marke` zeigen darauf). Ein `var(--font-ui)` in
  `--font-marke` ginge nicht: eigene Eigenschaften werden am selben Element (`html`) aufgelöst, wo Agency `--font-ui`
  schon umgesetzt hat. pix·el und „Besser lesbar“ setzen die Schrift weiter mit eigenen, stärkeren Regeln.
- `00-tokens.css`: Agency setzt `--logo-zeichen-rund` nicht mehr (Rundung wie Klassisch).
- `91-design-agency.css`: Abschnitt „Logo (M561, M601)“ nur noch mit Fläche, Hover und „kein Strich“; der eigene
  Innenabstand (12 px) entfällt.
- `70-kopfleiste-schrift-netz.css`: die schmale Stufe (≤ 359 px) blendet nur noch `.logo-name` aus.
- Hilfe: Eintrag M601 in `HelpOverlay.tsx` und `HelpOverlayEn.tsx`.
- Angepasste Reihen (Kommentar M601): m547 D (Logo wie Klassisch statt Wortmarke; Foto `agency-logo`), m561 (Name in
  Geist, keine Wortmarke, Telefon-Breite gleich Klassisch ± 2 px), m598 A2/C4 (Agency in Geist, Rundung 22 %).

## Prüfreihe m601
Agency hell/dunkel × breit/Handy (DPR 2) gegen Klassisch im selben Zustand: Zeichen pixelgleich (ohne die runden Ecken,
dort scheint der Grund des Looks durch), Name pixelgleich als Schriftabdeckung (unabhängig von Grund- und Textfarbe),
Schrift/Größe/Gewicht/Laufweite gleich, Knopf gleich breit (± 2 px), keine Wortmarke, Kontrast (Name ≥ 4,5:1, Zeichen
≥ 3:1). Ohne Unterstrich: Übersicht ohne `::before` und ohne Linie im Bild; Zeigen und Fokus ohne Unterstreichung,
Fokusring ≥ 3:1; Klassisch behält den Strich. Lesbar, hoher Kontrast, erzwungene Farben; Klick und Enter zur Übersicht.

## Grenzen / offen
- Die älteren „Was ist neu“-Einträge zur Agency-Wortmarke (M549–M561, M598) bleiben als Geschichte stehen.
