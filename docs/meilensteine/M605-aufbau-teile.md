# M605 — Aufbau-Schritte in Karten hinein: Formen und Pfeile, Absätze, Tickets, Zeilen, Ideen
PR: #312 · Prüfreihe: `pruefungen/m605-aufbau-teile.mjs` (Port 5605) · Datum: 2026-12-14

Stufe 3 des „Seminar-Modus" nach [M603](M603-aufbau-schritte.md) und [M604](M604-aufbau-bewegung.md). Danach: M606
(Referentenansicht und Publikum).

## Warum
Bis M604 erschien eine Karte als Ganzes. Für eine Präsentation will der Besitzer auch das Innere aufbauen: ein
Ablaufdiagramm Kasten für Kasten mit Pfeilen, die sich dazwischen zeichnen, eine Notiz Punkt für Punkt, ein Kanban
Ticket für Ticket. Das Datenmodell hatte das Feld dafür schon (`ziel.teil`, M603), es fehlten Kennungen je Kartenart,
die Anzeige in der Reise und die Bedienung im Aufbau-Modus.

## Was
- **Teile je Kartenart** (`lib/aufbauTeile.ts`, `teileVon`):
  - **Diagramm** (nur `flowchart`/`graph`): Formen mit der Kennung aus dem Quelltext (`A`), Pfeile als `A->B`
    (`lib/mermaidTeile.ts` liest den Quelltext; `flowTeileMarkieren` schreibt nach dem Zeichnen `data-teil` an
    `g.node`, `path.flowchart-link` und die Beschriftung). Pfeile ohne eigenen Schritt folgen ihren Formen: Ist eine der
    beiden versteckt, ist es der Pfeil auch (`teilFolgen`).
  - **Notiz:** die Blöcke der obersten Ebene (Absätze, Aufzählungen, Überschriften), Kennung = Block-Kennung.
  - **Kanban:** Tickets (Kennung des Tickets) oder Spalten (`spalte:0`).
  - **Tabelle:** Zeilen (`z2`); eine Zeile gibt es, solange die Tabelle so viele Zeilen hat.
  - **Ideen-Bubbles:** Ideen (Kennung der Idee) oder Gruppen (`gruppe:g1`).
- **Reise:** Versteckt wird wie bei Karten über das Stylesheet `#pn-aufbau-versteckt` (Selektor
  `[data-id="karte"] [data-teil="…"]`), nichts wird ein- oder ausgehängt (M491). Bewegung nur im Übergang (WAAPI):
  Formen wachsen, Pfeile zeichnen sich über `stroke-dashoffset` (die Spitze kommt am Ende), die Beschriftung blendet
  gegen Ende ein; Absätze, Tickets, Zeilen und Ideen blenden ein oder gleiten 60 Bildschirmpunkte herein. Leerlauf 0
  Bilder. Reduzierte Bewegung: nur ein kurzes Einblenden (160 ms).
  - Gelöschte Teile übergeht die Reise still (`teilDa` in `zielDa`), neue Teile stehen sofort da (nur Aufgeführtes ist
    versteckt).
  - **WebGL-Tropfen (M596):** Der Zeichner liest je Bild die versteckten und gerade erscheinenden Teile aus
    `lib/aufbauTeilStand.ts` (ein kleines Register, das `aufbauAnzeige` füllt) und malt versteckte Ideen nicht bzw.
    mit der Deckkraft des Übergangs; nach dem Übergang ruht er wieder.
- **Aufbau-Modus:** Karte in der Liste wählen (oder anklicken), **„Teile einzeln aufbauen …"**:
  - Die Liste zeigt die Teile der Karte mit Haken, Nummer und Art. Beim ersten Öffnen füllt **„Automatisch"** in der
    Reihenfolge der Karte; im Diagramm zeichnen sich Pfeile „nach vorigem" hinter der späteren ihrer beiden Formen.
    **„Je Spalte"** (Kanban) bzw. **„Nach Gruppe"** (Ideen: Gruppen und freie Ideen) fasst zusammen, **„Keine Teile"**
    leert.
  - Bei offener Teile-Liste nimmt ein Klick in die Karte den getroffenen Teil auf bzw. heraus. An jedem Teil steht seine
    Nummer in fester Bildschirmgröße (M527).
  - Neue Teil-Schritte stehen hinter dem letzten Schritt derselben Karte. Esc klappt erst die Teile zu, Strg+Z nimmt
    jede Änderung zurück.
- **Vorführen (M387), Abgleich, Teilen, Duplizieren:** Gesendet wird weiter nur der Schritt, wer folgt, sieht dieselben
  Teile. `ziel.teil` reist mit; die Gestalt-Prüfung lässt nur Text bis 200 Zeichen zu (sonst fällt das Feld weg und der
  Schritt gilt der ganzen Karte). Beim Kopieren wird die Karten-Kennung umgeschrieben, die Teil-Kennung bleibt.

## Wie (Architektur)
- `aufbau.ts`: `effekteFuer(art, teil)` (Teile: Zeichnen nur bei Pfeilen), `vorhandenAus` kennt Teile, `reiseVersteckt`
  ergänzt die mitgehenden Pfeile.
- `aufbauAnzeige.ts`: `teilAbspielen`, `wachsenTeil` (SVG über das `transform`-Attribut der Form, HTML über `scale`),
  `teilElemente(karte, teil)` für die Nummern im Aufbau-Modus.
- Start-Paket unverändert klein: `aufbauTeile`, `mermaidTeile`, `aufbauTeilStand` laden mit Aufbau-Modus, Reise,
  Diagramm- bzw. Ideen-Karte nach (Start-JS 2 057 111 B).

## Prüfreihe
- **A** Aufbau-Modus: Teile an Diagramm, Notiz, Kanban (Je Spalte), Tabelle und Ideen (Nach Gruppe); Haken, Klick in
  die Karte, Nummern am Teil mit fester Größe beim Zoomen, Esc, Strg+Z, „Keine Teile", Neuladen.
- **B** Reise: Sichtbarkeit je Teil vor und nach jedem Schritt in allen fünf Kartenarten, der Pfeil zeichnet sich,
  Zurück, nichts ein- oder ausgehängt, Leerlauf.
- **W** WebGL-Tropfen malen versteckte Ideen nicht (Bildpunkte gezählt).
- **C** Gelöschte Teile übergangen, neues Ticket während der Reise sofort sichtbar.
- **E** Reduzierte Bewegung. **F** Geteilter Link (kaputte Teil-Angaben) und Duplizieren.
- **G** Abgleich und Vorführen auf einer zweiten Seite (nachgebautes Supabase). **S** Start-Paket. **K** Kontraste.
  **H** Texte.

## Grenzen / offen
- Diagramme: nur Flussdiagramme (`flowchart`/`graph`); Sequenz-, Gantt- und andere Mermaid-Arten bleiben ganze Karten.
  Untergraphen (`subgraph`) sind keine eigenen Teile, ihre Formen schon.
- Notiz: nur die oberste Ebene; eingerückte Punkte gehen mit ihrem Elternpunkt.
- Protokoll-TOPs und Wochenplan: noch keine Teile (Vorschlag: TOP-Kennung bzw. Tag als `teil`, gleicher Weg).
- Die Präsentation (Presenter, Folien) kennt die Schritte weiterhin nicht, auch keine Teil-Schritte.
- Bewegen und Hervorheben gelten für ganze Karten, nicht für Teile.
