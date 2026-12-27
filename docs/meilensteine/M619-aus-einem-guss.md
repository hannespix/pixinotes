# M619 — Aus einem Guss: Begrüßung, Menüs, Spalte, Übersicht, Hilfe
PR: siehe Merge-Titel „… (M619)" · Prüfreihe: `pruefungen/m619-aus-einem-guss.mjs` (Port 5619) · Datum: 2026-12-27

## Warum
Audit der Bedienung und des Aussehens am Bildschirm (hell, dunkel, drei Designs, Handy bis Rechner). Einzelteile waren
gut, passten aber nicht zusammen: Am Telefon nannte die Begrüßung Tastenkürzel, hinter jedem Fenster lag ein anderer
Schleier, das ⋯ der Leiste sah anders aus als jedes andere Menü, in der Spalte waren zwei Orte zugleich markiert.
Die Übersicht passte alles ins Bild — bei vier Bereichen blieb Schrift von 6 bis 8 Punkten, während rechts Platz leer war.

## Was
- **Worte je Eingabeart:** Begrüßung und Willkommens-Notiz sagen am Finger „Doppeltipp", „zwei Finger", „die Lupe oben",
  am Rechner Doppelklick, Mausrad und Strg+K. Das Suchfeld der Navigation zeigt am Finger kein „Strg K".
- **Ein Schleier** hinter allen Fenstern, hell und dunkel, je Design ein stimmiger Ton.
- **Eine Titelschrift:** Fenster- und Seitentitel (auch Begrüßung, leeres Board, Aufgaben, Navigation) stehen in der
  Titelschrift des Designs. Das Logo bleibt, wie es ist (M598/M601).
- **⋯ der Leiste:** Gruppen (tun) · Weitergeben · Aufräumen (UMBAU §2), Zeilen wie im Rechtsklick-Menü, Kürzel rechts.
  „Als App installieren" steht unter Einstellungen → Aussehen und wie bisher in der Suche.
- **Gleiche Funktion, gleiches Zeichen:** Einpassen ist überall derselbe Rahmen, „Oberfläche ausblenden" ein Auge mit
  Strich. Tagesnotiz, App von URL und Boxer haben eigene Symbole (vorher doppelt vergeben).
- **Palette:** Hinweis in einer Zeile; am Telefon bleibt das Suchfeld stehen, und die Liste läuft unten weich aus.
- **Impressum · Datenschutz:** am Fuß der Spalte; ohne Spalte in der Ecke unten rechts.
- **Spalte:** nur der Ort, an dem man ist, ist markiert. Zahlen stehen auf einer Kante, das ⋯ blendet sie beim Zeigen über.
- **Einstellungen:** „Glatt · Punktiert" statt „Clean · Dots".
- **Übersicht:** öffnet lesbar (jede Schrift ≥ 11 Punkte bei 17 Boards, Rechner bis Handy) statt eingepasst. Projekte
  brechen in Zeilen um und nutzen die Breite; was nicht ins Bild passt, liegt darunter (Mausrad, Finger). Die Vorschau
  füllt ihre Kachel. Am Finger ist das ⋯ ein leises Zeichen, der Name bleibt frei (bis drei Zeilen).
- **Hilfe:** „Erste Schritte" hat sechs kurze Punkte mit Symbol, am Finger ohne Tasten. Die bisherigen Texte stehen
  vollständig darunter und klappen auf; die Hilfe-Suche findet sie und öffnet den Teil mit dem Treffer.
- **Dunkel:** Der Streifen hinter der Spalte war warm-braun, alles andere kühl — jetzt eine Farbe. Ebenso Präsentation,
  Ausschneiden, Sprechblasen und die Board-Tönung „Grau". Gelb und Rosa bleiben warm, das sind Farben.

## Wie (Architektur)
- `--schleier` in `00-tokens.css` (ersetzt `--agency-abdunkler`), eine Regel in `50-flaechen-politur.css`; Einzelfarben in
  20/32/48/52/56 sind entfernt. Neue Fenster nehmen `background: var(--schleier)`.
- Titel: Liste `.modal-head h2, .nav-head > b, .taskhub-head h2, .onb h2, .leer-titel …` in `70-…`, `90-…`, `91-…`. Ein
  neuer Titel kommt in alle drei.
- `body { background: var(--bg) }`: Der braune Streifen war der Rest einer alten Papierfarbe.
- `finger = matchMedia('(pointer: coarse)')` in `Onboarding.tsx`, `starter.ts`, `Dock.tsx` (Palette).
- `Rechtliches` in `TopActions.tsx`: ein Baustein, zwei Plätze (`Tabs.tsx`, `App.tsx`); ab 861 px mit Spalte blendet CSS
  die Ecke aus.
- `Navigation.tsx`: Klasse `hier` (aktueller Ort) neben `active` (geöffnetes Board, in Übersicht und Aufgaben nur halbfett).

- Übersicht (`Overview.tsx`): `raum` = verfügbare Breite in Kachel-Maß bei `LESBAR` 0,9; `layoutHierarchy` bricht
  Projekte darin um (`zeilen`), alle Bereiche werden gleich breit. **Während eines Kachel-Zugs bleibt die Zeile jedes
  Projekts stehen** (`fest`): Das Ziel wächst mit (M440); bräche es dabei um, spränge es unter der Kachel weg.
  `spaltenFuer(n)` gilt für Layout und Ablegeplatz (`platzFuer`) — beide müssen dieselbe Spaltenzahl nehmen.
  `onInit` setzt den Ausschnitt statt `fitView`; ändert sich die Breite (Spalte auf/zu), rastet die Ansicht neu ein.
- `BoardMiniMap`: Breite und Höhe strecken getrennt, Untergrenze 900 × 420 (eine einzelne Notiz füllt nicht alles).
- Hilfe: `<details className="help-mehr">`; die Suche merkt sich in `data-suche`, was sie selbst geöffnet hat.

## Geänderte Erwartungen in alten Reihen (Verhalten bewusst neu)
- m296 B1, m312 B15/C2/D3: Gruppen im ⋯, Impressum und Datenschutz am Fuß der Spalte.
- m300 B1, m314 B2, m563 C0, m516: „Als App installieren" in den Einstellungen.
- m552: „Glatt/Punktiert/Linien/Kreuze".
- m440: breiterer Schirm (1840), damit beide Projekte nebeneinander stehen und der Zug wie bisher nach rechts geht.
- m454: Klick auf die Zeile unter dem Namen statt in die Kachelmitte (dort liegt jetzt eine Mini-Karte, M561).
- m523 I: hoher Schirm, damit alle Bereichsnamen zum Messen im Bild sind.

## Grenzen / offen
- Ein Klick in die Vorschau zeigt weiter die getroffene Karte (M285/M561). Die Vorschau ist größer, das kommt also öfter
  vor; am Finger öffnet die Kachel wie bisher das Board (M389).
- Wer sehr viele Bereiche hat, rollt in der Übersicht. Bewusst: lesbar vor vollständig. Herauszoomen geht weiter.
- Netz-Ansicht: unverändert, nur der Umschalter und die Filter sitzen mit Spalte weiter oben.
