# M610 — Zwei rote Prüfreihen nach M603/M607
PR: siehe Merge-Titel „… (M610)" · Prüfreihen: `m464`, `m312` · Datum: 2026-12-15

## Warum
Nach M603 ff. und M607 waren auf dem Hauptzweig zwei alte Reihen rot (gefunden bei M609):
- **m464 A3:** `.aufbau-rechteck-flaeche` (Ausschnitt aufziehen im Aufbau-Modus, M604) nutzte ein nacktes
  `cursor: crosshair` — Regel M464: eigene Zeiger nur über `--zeiger-*` mit Kontur und System-Fallback.
- **m312 C2:** Die Reihe kannte den Eintrag „Board als PDF" (M607) im ⋯-Menü des Docks noch nicht.

## Was
- `src/styles/35-rahmen-reise.css`: `cursor: var(--zeiger-fadenkreuz)` (gleiches Fadenkreuz wie auf dem Board, mit Kontur).
- `pruefungen/m312-rahmen.mjs` C2: erwartet „Board als PDF" zwischen „Als Bild exportieren" und „Alles einpassen".

## Geprüft
m312, m464, m603, m604 grün.
