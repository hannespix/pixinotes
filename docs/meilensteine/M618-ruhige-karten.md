# M618 — Ruhige Karten: Tickets, Pfeil-Beschriftungen, Formen und Diagramme
PR: siehe Merge-Titel „… (M618)" · Prüfreihe: `pruefungen/m618-ruhige-karten.mjs` (Port 5618) · Datum: 2026-12-27

## Warum
Durchsicht von Bedienung und Design auf Handy, Tablet und Rechner in allen drei Designs. Am Finger trug jedes
Kanban-Ticket drei bis vier große Knöpfe (es gibt kein Zeigen, also standen sie immer da) – das Kanban wuchs dadurch aus
seinem Rahmen. Unter jeder Prozess-Form schwebten drei namenlose Knöpfe über der Pfeil-Beschriftung. Diagramme sahen
mit grauen Kästen in Arial nach einem anderen Programm aus. Und mehrere kleine Dinge logen oder störten: leere
Zeiterfassung, „⟳ Auto-Abgleich: 4 neu" beim bloßen Öffnen, „1 ausgewählt", „Änderung unbekannt", Spaltenname unter der
Zahl, „Dienstbesprechun|g".

## Was
- **Kanban am Finger:** Ticket wie am Rechner. Tipp öffnet das Ticket-Fenster; an dessen Fuß „‹ vorige Spalte",
  „nächste Spalte ›", „Löschen" (auf allen Geräten). Halten und Ziehen wie bisher. Auf dem Board gehört der Tipp am
  Finger der Karte, erst in der offenen Karte dem Ticket. ✕/Archivieren der Spalte erscheinen, wenn der Name angetippt ist.
- **Offene Karte am Telefon:** Spalten mindestens 200 breit, waagerecht rollbar; am Anschlag blättert der Wisch im
  Vollbild zur Nachbarkarte (M441). Beim Ziehen eines Tickets rollen die Spalten am Rand von selbst weiter.
- **Kanban allgemein:** Zahl immer frei, Name mit „…" und Tooltip, Spalten bis zum Kartenboden, „+ Neues Ticket" am Fuß
  der ersten Spalte (dort landet es). Lange Wörter mit Trennstrich, auch im Wochenplan.
- **Pfeil-Beschriftung:** Kasten so breit wie der Text, mittig, auch beim Tippen. Stil und ✕ als Pille daneben.
- **Prozess-Formen:** „Form und Farbe" in der Auswahl-Leiste (und im ⋯), mit Namen, auch für mehrere zugleich.
- **Auswahl-Leiste:** Anzahl sichtbar erst ab zwei; für Vorleseprogramme immer.
- **Diagramme:** Schrift, Flächen, Linien, Ecken und ein leiser Akzentton aus den Tokens, je Design und hell/dunkel.
- **Meldung:** Der erste Abgleich nach dem Öffnen läuft still, spätere sagen „2 Aufgaben ins Kanban übernommen.".
- **Zeiterfassung:** „Heute noch keine Zeiten" mit dem letzten erfassten Tag (Klick zeigt ihn).
- **Fokus-Kopf:** Ohne bekannten Zeitpunkt steht dort nichts mehr (das ⋯-Menü nennt es weiter, M463).

## Wie (Architektur)
- `KanbanCard.tsx`: `onClick` am Ticket (`gezogen` hält den Klick nach einem Zug ab), `tryMoveTo` meldet, ob verschoben
  wurde (WIP, Abhängigkeit), `.ticket-tun`, `.kanban-col-tun` (Breite 0, liegt über dem Namensende), `stillAbgleich`.
- `lib/dragTickets.ts`: Der touchmove-Hörer hängt ab dem Aufsetzen und ist nicht passiv – sonst hätte der Browser die
  Spalten schon zu rollen begonnen, bevor nach 220 ms der Zug feststeht. `amRand` rollt am Rand weiter.
- `Board.tsx` (`onTouchMove`, `pan.nativ`): React Flow lehnte an der offenen Karte die ersten Bewegungen ab
  (preventDefault), der Browser durfte deshalb nie seitlich rollen. Im Fokus erreichen sie React Flow jetzt nicht mehr.
- `lib/silben.ts` `trennbar()`: Hat der Browser kein deutsches Wörterbuch (einmal gemessen), setzt eine kleine
  Silbenregel weiche Trennstellen – nur in der Anzeige, nie im gespeicherten Text. Sonst reicht `hyphens: auto`.
- `FormMenue.tsx` (nachgeladen); `.shape-toolbar` ist weg. Das Menü steht neben der Form (`toggleMenu`, `neben`).
- `lib/mermaid.ts`: `ruheVars` (Thema `base` mit Werten aus den Tokens), `ruheCss` (Ecken, dünne Mindmap-Äste),
  `appSchrift` (Namen mit Bindestrich lässt mermaids Prüfung nicht durch). Reihenfolge: gewähltes Schema (M91) → Thema im
  Code (`%%{init: {'theme': …}}%%` oder `config:` im Vorspann) → Tokens. Ein Vorspann nur mit `title:` bekommt sie dazu.
  Karte und Folie zeichnen bei Design- und Akzentwechsel neu. Farben stehen fest im SVG, also auch in Export und PDF.
- Geänderte Erwartungen: m430 B3 (keine Leiste am Finger), m453 B2 (Kopf schweigt), m531 F2 (Ort der Form-Bedienung),
  m582 C (Flussdiagramm nicht mehr #eee) – jeweils mit Kommentar.

## Grenzen / offen
- Die Silbenregel kennt keine Wörter; sie trennt vorsichtig, aber nicht immer an der Wortfuge.
- Trennstriche in Prozess-Formen gibt es nur, wo der Browser ein Wörterbuch hat (der Text ist ein Editor-Inhalt).
- Sankey-Diagramme behalten mermaids eigene Farben; mermaid lässt sie nicht über das Thema setzen.
