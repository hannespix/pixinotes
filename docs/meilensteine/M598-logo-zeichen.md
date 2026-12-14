# M598 — Das Logo zeigt das App-Zeichen, daneben den Namen
PR: #304 · Prüfreihe: `pruefungen/m598-logo-zeichen.mjs` · Datum: 2026-12-14

## Warum
Der Logo-Knopf oben links zeigte nur die Wortmarke „Pixi**Notes**“ in der Serife (Newsreader, M416). Der Besitzer
hat gesehen, wie Android die installierte App zeigt – das App-Zeichen (M583) links, daneben „PixiNotes“ in einer
ruhigen serifenlosen Schrift – und fand das deutlich professioneller. Vorgabe des Orchestrators dazu: in allen drei
Looks sauber; das Zeichen bleibt überall dasselbe Motiv (daran erkennt man die App), nur die Wortmarke folgt dem Look.

## Was
- **Klassisch:** App-Zeichen (24 px, Rundung wie das PWA-Symbol) + „PixiNotes“ in der UI-Schrift (Geist), Gewicht 600,
  eine Spur Laufweite, 16 px (Telefon 15 px). Vorher Newsreader 21 px mit leichterem „Notes“.
- **pix·el:** dasselbe Motiv mit harten Kanten – Kachel ohne Rundung, Ecken um ein Rahmen-Pixel gestuft (wie die
  Rahmen), P mit gekappten Ecken statt Bogen, Zettel gerade und eckig, `shape-rendering: crispEdges`. Der Name bleibt
  in der Pixelschrift (am Telefon 20 statt 24 px, sonst passen die Aktionen bei 360 Punkten nicht daneben).
- **Agency:** Zeichen vor der eigenen Wortmarke „pixi·notes“ (M561), gerundet wie die Knöpfe des Looks (`--r-sm`).
  Der Trennpunkt bleibt – er steht mitten in der Wortmarke und konkurriert nicht mit dem Zeichen.
- **Querschnitt:** „Besser lesbar“ setzt den Namen in Atkinson; hoher Kontrast legt eine 1-px-Kontur in Textfarbe
  (`currentColor`) um das Zeichen; erzwungene Farben (Windows-Kontrast) lassen das Zeichen bunt
  (`forced-color-adjust: none`). In Agency dunkel hatte der Verlauf auf `#30332c` nur 2,95:1 – dort bekommt das
  Zeichen einen feinen Ring (`--feld-rand`), in den anderen Looks nicht.
- **Schmal:** bis 359 Punkte steht nur das Zeichen (der Name steht weiter im `aria-label`), ab 360 Zeichen + Name in
  jedem Look. In der Übersicht steht der Strich unter dem Namen, nicht unter dem Zeichen.
- Fokus-Modus (Logo aus), Präsentation, Druck, Klick/Enter zur Übersicht und die Beschriftung bleiben wie sie waren.

## Wie (Architektur)
- `src/components/AppZeichen.tsx` – Inline-SVG (wenige hundert Bytes, auf jeder Pixeldichte scharf), eigene
  Verlauf-ID je Kopie (`useId`), Variante `eckig` für pix·el. Pfad und Farben gleich `werkzeug/app-zeichen.mjs`
  (dort jetzt `export const P_PFAD`); Prüfreihe m598 B1 vergleicht beides. Das Werkzeug selbst lädt Playwright und
  gehört nicht ins Start-Paket, deshalb die zweite Abschrift.
- `src/components/AboutMenu.tsx` – Knopf `.logo.logo--zeichen` mit `<AppZeichen eckig={design === 'pixel'} />`, dann
  `.logo-name` („PixiNotes“, `translate="no"`) bzw. die Agency-Wortmarke.
- Tokens in `src/styles/00-tokens.css`: `--logo-zeichen` (24px), `--logo-zeichen-rund` (22 % der Kante; pix·el 0,
  Agency `var(--r-sm)`), `--logo-luft` (8px), `--logo-zeichen-ring` (transparent; Agency dunkel `var(--feld-rand)`).
- Regeln: `.logo--zeichen`, `.logo-zeichen`, `.logo-name` und die schmale Stufe in
  `src/styles/70-kopfleiste-schrift-netz.css` (Kopfleiste) sowie die Schrift der Wortmarke dort im Schrift-Abschnitt;
  pix·el-Ecken in `90-design-pixel.css`; Kontur bei hohem Kontrast in `56-fokus-gliederung.css`. Die alten
  `.logo span`-Gewichte (05, 70) sind entfallen – der Name ist ein Wort in einem Gewicht.
- Rundung über den Rahmen (`border-radius` + `overflow: hidden`) statt im SVG: so geht die Kontur mit der Rundung
  und jeder Look setzt sie per Token. Die gestufte Ecke in pix·el ist ein `clip-path` am SVG (nicht am Rahmen –
  sonst würde die Kontur bei hohem Kontrast mit abgeschnitten).
- Angepasste Reihen (mit Kommentar M598): m416 A4 (Name in Geist statt Serife), m547 F (Klassisch: Zeichen +
  `.logo-name`), m561 (pix·el-Name als `.logo-name`; Agency am Telefon bis 135 + 32 px breit).

## Grenzen / offen
- Die Prüfreihe setzt den Fokus-Modus über die Klasse am App-Rahmen, nicht über eine echte Karte im Fokus.
- Das Zeichen in der Kopfleiste ist eine Abschrift der Werkzeug-Form; ändert sich das App-Zeichen, beide anpassen
  (m598 B1 meldet eine Abweichung).
