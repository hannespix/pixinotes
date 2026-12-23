# M615 — Weg abspielen: Karten und Pfeile erscheinen der Reihe nach
PR: siehe Merge-Titel „… (M615)" · Prüfreihe: `pruefungen/m615-weg-abspielen.mjs` (Port 5615) · Datum: 2026-12-23

## Warum
Versprochen mit der Skizze zu M613/M614: Beim Erzählen (Seminar) soll sich ein Weg Schritt für Schritt aufbauen, mit und
ohne Bedienung, und das Board soll dabei bearbeitbar bleiben.

## Was
- **„Weg abspielen"** im Menü der Karte neben „Weg hervorheben", Taste **W**. Kein neuer Knopf auf dem Board.
- Stufe für Stufe: erst zeichnen sich die Pfeile von der Quelle zum Ziel (ein Licht läuft mit), dann erscheinen ihre
  Karten; das Ziel mit goldenem Rand zuletzt. Was noch kommt, ist ganz weg; was nicht zum Weg gehört, tritt zurück.
- **Steuern:** → / Leertaste / Bild↓ / Tipp auf die freie Fläche weiter, ← / Umschalt+Leertaste / Bild↑ zurück, Pos1 und
  Ende, P anhalten, Esc beendet. Dieselben Tasten wie in der Rahmen-Reise. Leiste „3 von 6" mit 44-px-Knöpfen.
- **Vorführen:** läuft ohne Oberfläche (Alt+B) und mitten in der Rahmen-Reise; dort verschwindet die Leiste nach kurzer Ruhe ganz.
- **Als Aufbau übernehmen:** Aus den Stufen werden gewöhnliche Aufbau-Schritte (M603), ein Rückgängig-Schritt.

## Entscheidungen
- **Reihenfolge = längster Weg, nicht kürzester.** Eine Karte kommt erst, wenn alle da sind, die zu ihr führen. Sonst
  stünde das Ziel nach der ersten Abkürzung da. Pfeile zurück (Kreise) halten nichts auf und kommen mit ihrer späteren Karte.
- **Von der Karte nach vorn.** Führt nichts weiter, der Weg, der zu ihr führt, von allen seinen Anfängen her: Wer das Ziel
  antippt, will hören, wie man hinkommt. Ohne Verbindung fehlt der Eintrag, W tut nichts.
- **Von selbst oder von Hand:** Auf dem Board läuft es sofort los (1,5 s je Stufe, eine Kamerafahrt kommt dazu); beim
  Vorführen wartet es. Jede eigene Handlung übernimmt die Steuerung. Am Ende heißt derselbe Knopf „noch einmal".
- **Bearbeiten geht weiter:** Karten sind anfassbar, Tippen schreibt (dann gehören alle Tasten dem Text). Beim Ziehen
  zeigen sich die Pfeile des Boards und folgen der Karte. Neue Verbindungen gehören sofort zum Weg. Ist die Karte am
  Anfang weg, endet es.
- **Der Beginn nimmt nichts vorweg:** Leiste („1 von n") und Stufe 1 erscheinen im selben Bild, der Rest blendet in 260 ms
  aus, eine laufende Hervorhebung geht direkt über. Danach steht Stufe 1 volle 1,5 s. Lehre: `spielSetzen(true)` muss vor
  dem Abwählen laufen, sonst gilt das als „lösen" und das ganze Board steht wieder da (Prüfpunkte G, Bild für Bild).
- **Kamera:** Ist der ganze Weg lesbar im Bild, steht sie. Passt er lesbar (Zoom ab 0,55), fährt sie einmal. Sonst fährt
  sie je Stufe, aber nur, wenn eine neue Karte fehlt, und nimmt gleich mit, was danach kommt. Am Handy geht sie heran,
  bis man lesen kann. Danach ist die Ansicht von vorher wieder da, außer jemand hat sie selbst bewegt.
- **Aufbau-Ziel:** der kleinste Rahmen, in dem der ganze Weg liegt, sonst das Board („Rahmen 0"). Steht dort schon ein
  Aufbau, fragt die Leiste: Anhängen (Vorhandenes bleibt an seinem Platz), Ersetzen, Abbrechen. Stehen Ziele in anderen
  Aufbauten, wechseln sie nach der Rückfrage hierher (ein Ziel gehört genau einem Aufbau, `reiseVersteckt`).
- **Esc-Reihenfolge:** Text → Abspielen → Oberfläche/Reise.

## Wie (Architektur)
- `src/lib/wegStufen.ts` `abspielFolge(kanten, start)` → `{ stufen: [{ linien, karten, rueck }], um, ziele }`, rein.
- `src/lib/wegLicht.ts`: `zeige` kennt jetzt `noch` (unsichtbar) und `neu` (zeichnet sich / erscheint). `spielSetzen(true)`
  legt alle Auslöser von M614 still (Store, Tippen, Zeiger), nur so übersteht das Bild eine Änderung am Board. Marken
  werden nur noch als Unterschied gesetzt; alles abzunehmen und neu zu setzen ließ die Übergänge aller Karten neu laufen.
- `src/components/WegSpiel.tsx` (nachgeladen über `RahmenReiseHost`): Uhr, Tasten, Kamera, Leiste, Ansage. Zustand:
  `wegStand`/`wegSetzen` in `lib/rahmenReise.ts`. Solange er steht, kehren Reise und Board-Tasten um; das
  Referentenfenster blättert über `wegHaken`.
- In der Reise gibt `RahmenReise.tsx` die Karten und Pfeile des Wegs frei, solange er läuft (`imWeg`). Danach gilt die
  Stufe des Aufbaus wieder.
- `src/lib/wegAufbau.ts`: Vorschlag und Schreiben. Reine Ansicht bleibt alles andere: kein Store, kein Abgleich, kein Export.
- „Weniger Bewegung": ohne Zeichnen, Kamera springt. Vorleseprogramme: `aria-live="polite"`, „Stufe 3 von 6: Programm, …".
- **Platz im Start:** Das Anordnen (`lib/anordnen.ts`, `lib/rahmenAnordnen.ts`) lädt nach und liegt mit der Auswahl-Leiste im
  Leerlauf bereit; `lib/arrange.ts` behält Maße, freie Plätze und Rahmen-Mitglieder. Start-JS 2 059 504 → 2 049 3xx B.

## Grenzen / offen
- Wer live zuschaut, sieht das Abspielen nicht (reine Ansicht). Dafür ist „Als Aufbau übernehmen" da: Den Aufbau sehen alle.
- Pfeile, die gegen ihre Zeichenrichtung laufen, blenden im übernommenen Aufbau ein, statt sich zu zeichnen.
- 200 Karten: Die Seite rechnet je Bild rund 2,5 ms; mit Kamerafahrt so viel wie bei jedem Zoomen.
