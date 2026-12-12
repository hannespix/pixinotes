# M571 — Das Seiten-Erscheinungsbild wird beim Ziehen nicht mehr dauernd neu gemeldet
PR: siehe Merge-Titel „… (M571)" · Prüfreihe: `pruefungen/m571-ruhiges-html.mjs` (Port 5571) · Datum: 2026-12-12

## Warum
Nebenbefund aus M570: Während eines Karten-Zugs meldete ein MutationObserver am `<html>` etwa einmal je Mausbewegung
eine Änderung an `data-theme`, `data-design` oder `data-lesbar`, obwohl sich nichts änderte. Die Hunde-Karte malte
deshalb 450-mal je Zug neu, bis sie das selbst abfing. Welches Attribut und wer schreibt, war nicht ermittelt.

## Ursache (gemessen)
`lib/anzeige.ts` (`initAnzeige`) hing mit `useBoard.subscribe` am **ganzen** Store und schrieb bei **jeder**
Store-Änderung `data-lesbar`, `data-kontrast` und `data-glas` neu — immer mit demselben Wert. Ein Zug ändert den Store
je Mausbewegung (die Lage der Karte), also drei Meldungen je Bewegung. Dasselbe galt für jede andere Store-Änderung
(Tippen, Auswählen, Schwenken …). `data-theme` und `data-design` waren es **nicht**: `App.tsx` schreibt sie nur, wenn
sich der Look ändert (dann allerdings alle drei auf einmal, auch die unveränderten).

Gemessen mit einem Beobachter am `<html>` (alle Attribute, alter Wert): 60 Mausbewegungen → 180 Meldungen
(`data-lesbar` 60, `data-kontrast` 60, `data-glas` 60), davon 0 mit geändertem Wert. Nachher: 0.

Wer davon umsonst arbeitete:
- **Flüssige Schrift** (`lib/fluessig/motor.ts`, Beobachter auf `data-design`/`data-lesbar`): je Meldung für **jede**
  Fläche `farbeNeu()` (ein `getComputedStyle`) und `abtasten(true)` (Schrift messen, Text rastern, Teilchen neu
  setzen) — je Mausbewegung, mitten im Zug, obwohl M525 die Flüssige Schrift im Zug anhält. **Das war der teure Teil.**
- **Hunde** (`lib/hundeTakt.ts`): seit M570 mit Vergleich abgefangen (der Rückruf lief weiter, tat aber nichts).
- Nicht betroffen: `lib/lesbareSchrift.ts` (`useThema`, nur `data-theme`) und `lib/designAttr.ts` (`useDesign`, nur
  `data-design`) — ihre Filter enthielten keines der drei Attribute. Diagramme hören auf `ui.theme` im Store, nicht
  auf das Attribut.
- **Nicht** betroffen ist der Stil: Ein gleichwertiges `setAttribute` macht in Chromium den Stil nicht ungültig
  (Gegenprobe: 100 × `data-lesbar` mit gleichem Wert schreiben und den Stil erzwingen kostet 0,003 ms je Durchgang,
  ohne Schreiben 0,002 ms; 6 900 Elemente).

## Was
- Sichtbar ändert sich nichts. Beim Ziehen, Tippen, Auswählen, Schwenken wird am `<html>` nichts mehr geschrieben.
- Ein echter Wechsel (Hell/Dunkel, Design, „Besser lesbar", Anzeigegröße, Akzentfarbe) meldet **genau das Attribut,
  das sich ändert, einmal**. Vorher meldete z. B. ein Akzentwechsel auch `data-theme` und `data-design`.
- Kleine Verbesserung nebenbei: Die System-Einstellung „weniger Transparenz" wirkt jetzt sofort (eigener
  `change`-Hörer). Vorher erst mit der nächsten Store-Änderung — das fiel nur nicht auf, weil die dauernd kommt.

## Wie (Architektur)
- `src/lib/anzeige.ts`
  - `wurzelAttr(name, wert | null)` (neu, exportiert): schreibt ein Attribut am `<html>` nur, wenn sich der Wert
    ändert; `null` entfernt es.
  - `initAnzeige`: Das Store-Abo vergleicht zuerst `anzeige`, `lesbareSchrift`, `hoherKontrast` mit dem vorigen Stand
    (drei Vergleiche je Store-Änderung, sonst nichts); nur bei einer Änderung läuft `apply`, und auch das
    schreibt Attribute und Stil-Eigenschaften nur bei Abweichung. Kein
    `matchMedia` mehr je Store-Änderung: die Abfrage `prefers-reduced-transparency` wird einmal angelegt und meldet
    sich über `change`.
  - `wurzelStil(name, wert | null)` (neu, exportiert): dasselbe für Stil-Eigenschaften am `<html>` (`zoom`, `--pn-anz`,
    `--pn-gegen`, `--kb`, `--kopf-*`).
- `src/App.tsx` (Look-Effekt): `data-theme`, `data-accent`, `data-design`, `data-look-von` über `wurzelAttr`.
- `src/lib/viewport.ts`: `--kb` und `data-keyboard` nur bei Wechsel. Der `scroll` des `visualViewport` kommt beim Wischen
  und Zwei-Finger-Zoomen je Bild; jede Zuweisung meldete `style` an den Farb-Beobachter der Flüssigen Schrift (der
  hört auch auf `style`) — dieselbe Falle wie beim Ziehen, nur am Handy.
- `src/lib/kopfmass.ts`: `--kopf-links/-oben/-voll/-rest` und `data-kopf-eng` nur bei Wechsel (der ResizeObserver
  misst auch, wenn sich am Ergebnis nichts ändert).
- `src/lib/fluessig/motor.ts`: Zähler `pixinotesFluessig.farben` und `.abtastungen` (wie oft eine Fläche Farbe bzw.
  Schriftform neu liest) — nur für die Prüfreihe.
- Die Beobachter selbst sind unverändert; `lib/hundeTakt.ts` behält seinen Vergleich (schadet nicht, fremde Datei).

## Messwerte (ehrlich)
Aufbau (Skript im Scratchpad, nicht im Repo): 200 Karten im Raster + gezogene Karte (alle im DOM), Zoom 0,62,
1440 × 900, Bildpunkt 1, Chromium ohne Grafikkarte. Je Lauf 60 gleiche Mausbewegungen quer über das Raster (Nachbarn
weichen aus), nach jeder ein Bild abgewartet. Gemessen über CDP (`Performance.getMetrics`): Skript + Stil + Layout des
Haupt-Fadens je Mausbewegung, Zahl der Stil-Neuberechnungen, dazu die mittlere Bildzeit (`requestAnimationFrame`).
Drei Szenen: **Notizen** (nur Notizen), **Flüssig** (sechs Karten Flüssige Schrift), **voll** (8 Diagramme, 8 animierte
SVG-Bilder, 4 Hunde, 2 Flüssige Schrift, Rest Notizen). Vorher = Hauptzweig (bfe56c0), nachher = dieser Stand. Die
Maschine war nicht ruhig (andere Agenten testeten parallel, freier Rechenanteil in Spalte „frei").

Meldungen am `<html>` je Zug (60 Bewegungen): **vorher 180** (`data-lesbar`, `data-kontrast`, `data-glas` je 60, alle mit
unverändertem Wert), **nachher 0** — in jedem Lauf.

Runde 1 (je 6 Läufe, Mittel [kleinster–größter]):

| Szene | | Skript+Stil+Layout je Bewegung | Stil-Neuberechnungen je Zug | Bildzeit Mittel | Bilder > 20 ms | frei |
|---|---|---|---|---|---|---|
| Notizen | vorher | 29,7 ms [25,1–34,3] | 252 | 24,3 ms | 34 % | 0,8 |
| Notizen | nachher | 28,2 ms [24,5–33,8] | 226 | 21,8 ms | 26 % | 0,8 |
| Flüssig | vorher | 39,3 ms [33,1–45,1] | 306 | 26,3 ms | 37 % | 0,7 |
| Flüssig | nachher | 28,9 ms [26,8–32,4] | 253 | 23,9 ms | 35 % | 0,9 |
| voll | vorher | 40,3 ms [37,7–46,8] | 313 | 27,3 ms | 39 % | 0,7 |
| voll | nachher | 29,4 ms [25,3–34,8] | 253 | 23,3 ms | 32 % | 0,7 |

Runde 2 (je 4 Läufe, Maschine stark belegt, frei 0,3–0,6):

| Szene | | Skript+Stil+Layout je Bewegung | Stil-Neuberechnungen je Zug | Bildzeit Mittel | frei |
|---|---|---|---|---|---|
| Notizen | vorher | 37,5 ms [30,0–55,0] | 243 | 29,4 ms | 0,5 |
| Notizen | nachher | 30,7 ms [29,2–33,5] | 246 | 25,1 ms | 0,7 |
| voll | vorher | 40,1 ms [35,3–48,6] | 308 | 28,1 ms | 0,4 |
| voll | nachher | 36,0 ms [32,8–40,1] | 258 | 27,3 ms | 0,4 |

Lesart:
- **Belegt ist nur:** Mit Flüssiger Schrift auf dem Board fällt je Mausbewegung etwa eine Stil-Neuberechnung weg
  (313 → 253 bzw. 306 → 253 je Zug, in beiden Runden gleich) und Skript+Stil+Layout sinken in Runde 1 um rund 10 ms je
  Bewegung (−25 bis −27 %). Das ist die Flüssige Schrift: ihr Beobachter las je Meldung die Farbe (`getComputedStyle`
  erzwingt die Stil-Neuberechnung mitten im Zug) und tastete die Schrift neu ab.
- **Ohne Flüssige Schrift ist kein Gewinn belegt:** In der Notizen-Szene bleibt die Zahl der Stil-Neuberechnungen in
  Runde 2 gleich, Skript+Stil+Layout liegen im Rauschen. Die Meldungen selbst kosten fast nichts, und der Stil wurde nie
  ungültig. Die etwas besseren Bildzeiten nachher (2–4 ms) liegen innerhalb der Streuung unter fremder Last.
- „Das Ziehen wird spürbar flüssiger" stimmt also **nur für Boards mit Flüssiger Schrift** (und galt bis M570 für Boards
  mit Hunden). In Runde 2 (Maschine zu 60 % fremd belegt) war auch auf dem vollen Board kaum noch ein Unterschied
  messbar (40,1 → 36,0 ms). Für alle anderen Boards ist es Aufräumen ohne spürbaren Effekt.
- Die Bildzeit liegt in diesem Aufbau weit über 16,7 ms (Software-Rasterung, 200 Karten im Bild, fremde Last); sie taugt
  nur zum Vergleich vorher/nachher, nicht als Aussage über echte Geräte.

## Prüfung
`m571` (zählt, misst keine Zeit): A im Zug mit Maus und Finger keine Meldung am `<html>`, kein Neulesen in der
Flüssigen Schrift, kein Malen der Hunde (der Zug führt an den Hunden vorbei: über einen Hund, auf den gerade eine Karte
gezogen wird, darf er weiterspielen und malt dann zu Recht) · B Tippen, Anlegen, Auswählen, Schwenken, Zoomen ebenso · C echte Wechsel:
Dunkel (eine Meldung; Fläche, Karten, Diagramm, Hund, Pixi, Flüssige Schrift färben um), Akzent (nur `data-accent`),
pix·el und zurück, „Besser lesbar" (je eine Meldung an drei Attributen), Anzeigegröße, „System" folgt dem Gerät,
„weniger Transparenz" wirkt sofort · D Neustart mit gemerkten Einstellungen.
Gegenprobe gegen den Stand davor (`PN_DIST`): 16 von 32 Prüfpunkten rot (A2, A3, A6, B2, B3, C1, C5, C7–C13, C15, C17;
A3/C5/C9/C12 auch, weil der alte Stand die Zähler der Flüssigen Schrift noch nicht hat).

## Grenzen / offen
- Der erste Beobachter der Flüssigen Schrift hört auch auf `class` und `style` des `<html>` (Fokus-Maße
  `--fokus-*`, `folie-hand`): dort liest jede Fläche bei jeder Änderung ihre Farbe (`getComputedStyle`), zeichnet aber
  nur bei geänderter Tinte. Im Karten-Zug ändert sich dort nichts (gemessen: 0 Meldungen); nicht angefasst.
- `lib/hundeTakt.ts` vergleicht weiter selbst (M570) — jetzt doppelt gesichert.
- Die Änderung an `lib/viewport.ts` (Wischen/Zwei-Finger-Zoomen am Handy) deckt die Prüfreihe nicht ab — in Chromium
  ohne echtes Gerät lässt sich der `scroll` des `visualViewport` nicht verlässlich auslösen. Sie folgt derselben Regel
  wie der Rest (nur bei Wechsel schreiben); gemessen ist sie nicht.
- Die Messung lief auf einer belegten Maschine ohne Grafikkarte; ein echtes Gerät wurde nicht gemessen.
