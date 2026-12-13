# M582 — Diagramme: Balken, Linien und Tortenstücke heben sich vom Grund ab
PR: #286 · Prüfreihe: `pruefungen/m582-diagramm-kontrast.mjs` (Port 5582) · Datum: 2026-12-13

## Warum
Am Bild aus M580 (Pfeil Tabelle → Diagramm) waren im hellen Erscheinungsbild die Balken fast weiß auf weiß und die
Linie hellblau. Ursache sind die Themen von mermaid, nicht M580:

| Diagramm | vorher (gemessen am gezeichneten Pixel, Kontrast zum Grund) |
|---|---|
| xychart hell, ohne Schema | Balken `#eee` **1,16:1**, Linien `#6bb8e4` / `#8acb88` **2,19 / 1,91:1** (Palette des Themas `neutral`) |
| Kreis hell, ohne Schema | Stücke grau `#f4f4f4 … #555` mit `pieOpacity 0.7` → **1,00 … 3,41:1**, Farbfelder der Legende ab 1,00:1 |
| Kreis dunkel, ohne Schema | Stücke fast schwarz (`#0b0000`, `#3b0048`, 70 %) → **1,04 … 1,69:1** |
| xychart dunkel, ohne Schema | Balken 4,01:1, Linien 3,27:1 — schon in Ordnung, aber eigene Fläche `#333` statt des Grunds |
| xychart mit Schema (alle fünf), hell | Palette des Themas `base` (Pastell `#fff4dd …`): Balken **1,01:1**, Linien **1,22 / 1,81:1** |
| xychart mit Schema, dunkel | dieselbe Pastell-Palette auf **heller** Fläche `#f4f4f4`, dazu die helle Schrift des Schemas: Beschriftung **1,02 … 1,15:1** |
| Kreis mit Schema (M91 `fullVars`) | Pastelltöne mit 70 %: Stücke ab **1,00:1** (hell) bzw. **1,06:1** (dunkel); Prozentzahl 2,08 … 4,20:1 |

## Was
- **Ohne Farbschema** bekommen Kreis und xychart sechs Reihenfarben aus den neuen Tokens `--diagramm-1…6`
  (`src/styles/00-tokens.css`, hell und dunkel): Akzent (`--accent-fill` bzw. im Dunkeln `--accent-strong`), Orange,
  Grün, Violett, Rosa, Grau — unterschieden über den Farbton. Hell ≥ 4,2:1 auf `--bg`, Weiß darauf ≥ 4,6:1; dunkel
  ≥ 5,8:1 auf Grund und Karte, dunkle Schrift darauf ≥ 6,6:1.
- **Mit Farbschema** bleibt der Farbton des Schemas: eine Helligkeitsleiter mit sechs Stufen innerhalb der Spanne, in der
  beide Grenzen halten (`leiterReihen`); die ersten drei (Balken + zwei Linien) liegen über die ganze Spanne,
  Nachbarstücke im Kreis mindestens 0,4 der Spanne auseinander.
- Tortenstücke mit voller Deckkraft (`pieOpacity 1`), getrennt durch eine 2-px-Linie in der Farbe des Grunds;
  Prozentzahl Weiß (hell) bzw. `#16191e` (dunkel). Titel, Legende und Achsenbeschriftung in `--ink`, Achsenlinien in
  `--muted` bzw. der Randfarbe des Schemas.
- Das xychart zeichnet keine eigene Fläche mehr (`backgroundColor: transparent`): es steht auf dem Board wie jede
  andere Diagrammart — im Dunkeln mit Schema vorher eine helle Kachel.

Nachher (Prüfreihe, kleinster Wert über alle Schemata): Balken ≥ 4,13:1, Linien ≥ 4,66:1 (hell) / 8,10:1 (dunkel),
Stücke und Farbfelder ≥ 4,13:1, Prozentzahlen ≥ 4,52:1, Beschriftung ≥ 10:1. Ohne Schema hell: Balken 4,17, Linien
4,66, Stücke 4,22, Prozent 4,65; dunkel: 8,04 / 8,10 / 6,89 / 6,69.

## Wie (Architektur)
- `src/lib/mermaid.ts`, Block „M582: Reihenfarben":
  - `reihenrahmen(dunkel)` liest die Gründe `--bg`, `--surface-card`, `--surface` und `--ink`/`--muted` über
    `tokenFarbe` (lib/lesbareSchrift.ts) im Board-Dokument.
  - `reiheHaelt(c, r)` hält den Farbton und mischt nur so weit zu Schwarz (hell) bzw. Weiß (dunkel), bis ≥ 3:1 zu
    **jedem** Grund und ≥ 4,5:1 zur Schrift auf der Reihe gelten. Damit halten auch andere Designs (pix·el, Agency)
    und Akzentfarben die Grenze, ohne eigene Werte.
  - `standardReihen` (Tokens), `leiterReihen` (Schema, `aufLeuchte` = Farbton auf Ziel-Leuchtdichte),
    `reihenVars` (pie1…12, pieOpacity/Stroke/Textfarben, `xyChart` vollständig — ein Teil-Objekt würde mermaid mit
    den Werten des Standard-Themas auffüllen, im Dunkeln dunkle Schrift).
  - `buildMermaidSource`: ohne Schema nur für `pie`, `xychart-beta`, `xychart` (`MIT_REIHEN`, `diagrammArt` liest die
    erste Zeile ohne `%%`) eine Frontmatter mit `themeVariables`; das Thema bleibt `neutral`/`dark` — mermaid wendet
    Überschreibungen nach `updateColors()` erneut an, daher greifen `pie1…` auch im neutralen Thema, das sie sonst fest
    aus `cScale` setzt. Andere Arten bekommen weiter keinen Vorspann (Code unverändert).
  - `fullVars` (Schemata, M91) ersetzt seine Kreis-Variablen durch `reihenVars(leiterReihen(...))`; Quadrant, Gantt,
    Zeitstrahl/Mindmap (`cScale…`) bleiben.
- Die Farben entstehen beim Bauen der Quelle (`buildMermaidSource`, Board-Dokument), gezeichnet wird weiter im Rahmen
  (M535). Karte und Folie zeichnen bei einem Wechsel hell/dunkel neu (`uiTheme`).

## Prüfreihe
`pruefungen/m582-diagramm-kontrast.mjs` misst Pixel: Bildschirmfoto der Karte mit nur Balken, nur Linien bzw. nur
Stücken und ohne sie (über ein eingeschobenes Stylesheet `visibility: hidden`), an denselben Punkten verglichen. Linien:
Kern aus einem 7×7-Fenster (Kantenglättung). Punkt im Tortenstück: Gitter + `isPointInFill`, der Punkt mit dem größten
Abstand zum Rand. Schrift: berechnete Füllfarbe gegen den gemessenen Grund. Je Hell/Dunkel: ohne Schema und alle fünf
Schemata; dazu C „andere Arten unverändert" (Flussdiagramm-Kasten `#eee`, Zeitstrahl-Linien ≥ 3:1). Gegen den alten
Build: 89 ✓ / 66 ✗; neu 155 ✓.

## Grenzen / offen
- **Zeitstrahl und Mindmap** nicht umgefärbt: mermaid malt dort mit `cScale…/cScaleLabel…` auch die Verbindungslinien;
  ein Versuch mit den Reihenfarben ließ die Linien auf dem Grund verschwinden (Zeitstrahl hell 1,45:1). Ihre Kästen
  tragen Schrift und bleiben lesbar; die Mindmap hat seit M389 eine feste Kontur (`.mm-schlicht`). Im Dunkeln sind die
  Zeitstrahl-Kästen weiter sehr dunkel (Schrift hell, lesbar) — eigener Meilenstein, falls gewünscht.
- Mit Schema unterscheiden sich die Reihen nur über die Helligkeit (die Spanne ist im Hellen eng: Leuchtdichte
  0,03 … 0,18, weil Weiß auf dem Stück lesbar bleiben muss). Wer stark unterschiedliche Reihen will, nimmt „ohne Schema".
- Ein Code mit eigener Frontmatter bleibt unberührt (wie bisher).
- Wechselt nur Design oder Akzent (nicht hell/dunkel), zeichnet ein schon offenes Diagramm erst beim nächsten Rendern
  mit den neuen Tokens.
