# M586 — Eine saubere Kontur je Karte (Kontaktkarte und alle Module)
PR: #291 · Prüfreihe: `pruefungen/m586-kontakt-umrandung.mjs` · Datum: 2026-12-13

## Warum
Meldung des Besitzers: „Grafikfehler bei Umrandungen" an der Kontaktkarte (dunkel). Ausgewählt lag im Auswahlrahmen
eine zweite graue Umrandung mit eigenem Radius, die Ecken passten nicht zueinander; nicht ausgewählt wirkte die Kontur
doppelt bzw. versetzt. Erweitert auf Wunsch: „auch die anderen Module prüfen" — ein Durchgang über alle Kartentypen.

## Was
- Jede Karte hat genau eine Kontur an der Kante: den Ring der Kartenhülle. Inhalt und Hülle haben denselben Radius,
  der Auswahlrahmen liegt konzentrisch im Abstand der Notiz.
- Um eine markierte Karte steht nur noch der Auswahlrahmen — die eckige graue Linie knapp außerhalb ist weg (betraf
  alle Karten mit Größengriffen).
- Diagramm und Rahmen zeigen ihre Auswahl wie gedacht nur mit der eigenen Kontur, auch direkt nach dem Anklicken.

Betroffen waren (Ursache in Klammern):
| Karte | vorher |
|---|---|
| Kontakt, Portal | eigener Rand (`--border`, `--r-lg` = 6 px) im Ring der Hülle (`--r` = 4 px): zwei Linien, Ecken versetzt |
| Kontakt mit Visitenkarte | Rand der Seite (6 px) im Ring der Hülle |
| Rahmen | Rand des Rahmens (6 px) im Ring der Hülle, ausgewählt Akzent-Rand **und** Auswahlrahmen |
| Wochenplan, Zeiterfassung, HTML-App | Fläche mit 6 px im 4-px-Ring: in den Ecken ein Spalt |
| Protokoll | eckige Fläche ragte in den Ecken über den runden Ring |
| Diagramm (Mermaid) | ausgewählt + Fokus: solider Auswahlrahmen um die gestrichelte Kontur |
| alle mit Größengriffen | sichtbare Resize-Linie eine halbe Greifzone vor der Kante (außerhalb des Auswahlrahmens) |

Ohne Befund: Notiz, E-Mail, Datei, Bild, Kanban, Gantt, Kalender, Tabelle, Ideen (Bubbles), Form, Flüssige Schrift,
Pixi, Hunde (Gantts innerer Kasten ist die Zeitleiste, kein Kartenrand).

## Wie (Architektur)
- Grundsatz: **Die Kontur trägt die Kartenhülle** (`.react-flow__node`, `box-shadow: var(--card-shadow)`,
  `border-radius: var(--r)`, Auswahl `outline` in `62-greifen-tastatur-teilen.css`). Eine Karte zeichnet keinen eigenen
  Rand an der Kante und rundet ihre Fläche mit `--r`. Wer eine eigene Kontur braucht (Rahmen, Diagramm, Visitenkarte),
  nimmt der Hülle Ring und Auswahlrahmen per `:has()` ab — immer auch für `.selectable.selected:is(:focus, :focus-visible)`,
  denn die Fokus-Regel in `62-…` ist gleich stark und steht später.
- `15-reiter-dock-toast.css`: `.kontakt-card` ohne `border`, Radius `--r`; mit Visitenkarte trägt `.mit-vk .kontakt-seite`
  den Ring (`box-shadow: var(--card-shadow)`, Radius `--r`) und die Hülle hat keinen — so dreht die Kontur beim Umdrehen
  mit. `.portal-card` ohne Rand, Radius `--r`. `.vk-ziel` Radius `--r`.
- `30-zeichnen-rahmen-zeit.css`: `.week-card`, `.time-card` Radius `--r`; Rahmen: Hülle ohne Ring/Auswahlrahmen.
- `48-kanban-module.css`: `.happ-card` Radius `--r`. `52-phone-termine-protokoll.css`: `.minutes-card` Radius `--r`.
- `25-board-formen-mermaid.css`: `.react-flow__resize-control.line` mit `border-color: transparent` (die Greifzone von
  10 px bleibt); Mermaid-Auswahl auch mit Fokus ohne Auswahlrahmen.
- Keine neuen Farben, keine neuen Bedienelemente (Listen in `99-bedienung-im-fokus.css` unverändert).
- Prüfreihe (Port 5586, `M586_PORT`): A misst für alle 21 Kartentypen (+ Kontakt schlank und mit Visitenkarte) in
  hell/dunkel, ruhend/ausgewählt, Zoom 75 % und weit (32 %, `[data-weit]`) per `getComputedStyle` alle an der Kante
  gemalten Ränder, Ringe, Umrisse und Flächen: höchstens eine Kontur, genau eine Auswahl, keine sichtbare Resize-Linie,
  ein Radius. B legt bei 100 % und Pixeldichte 2 einen Pixelschnitt durch die Unterkante (Kontakt voll, schlank mit
  Pfeil, Visitenkarte, Notiz und E-Mail zum Vergleich). C: Auswahlrahmen ≥ 3:1. Gegen den Build davor: 194 rot.
  `--bilder <ordner>` legt je Karte und Zustand ein Bild ab.

## Grenzen / offen
- Die Kontur im Dunkeln ist der (leise) Ring der Hülle wie bei allen anderen Karten — der bisherige, deutlichere Rand
  der Kontaktkarte fällt weg; einheitlich statt Sonderfall.
- Formen (`shape`) zeichnen ihre Gestalt selbst und sind vom Radius-Vergleich ausgenommen, ebenso rahmenlose Bilder,
  Pixi, Hunde und Flüssige Schrift (kein Kasten). Flüssige Schrift wird nur ruhend gemessen (nur die Buchstaben fangen
  den Zeiger).
- Hoher Kontrast (`data-kontrast='hoch'`) gibt jeder Fläche bewusst einen Rand zusätzlich zum Ring — jetzt mit
  demselben Radius.
