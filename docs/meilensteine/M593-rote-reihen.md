# M593 — Rote Reihen m295 (D3) und m315 (A4)
Prüfreihen: `pruefungen/m295-kanban-schliff.mjs`, `pruefungen/m315-gestalt.mjs` · Datum: 2026-12-13

## m315 A4 — echter Befund
A4 verlangt: kein `backdrop-filter` in der eigenen Stilvorlage (M315, flach und schnell). Seit M547 weichte das Design
„Agency" den Hintergrund hinter Dialogen mit `blur(3px)` (`91-design-agency.css`). Der Weichzeichner ist entfernt; damit
der Dialog trotzdem klar vom Board absetzt, ist `--agency-abdunkler` etwas kräftiger (hell 0,44 → 0,52, dunkel
0,46 → 0,56). Gilt nur im Design „Agency".

## m295 D3 — Reihe las zu früh
D3 (und C6) lasen den gespeicherten Stand nach einer festen Pause. Gespeichert wird gebündelt (`store/speicher.ts`);
unter Last (mehrere Bahnen, andere Agenten) kam das Schreiben später als die Pause. Kein Fehler der App: Die Reihe wartet
jetzt bis zu 5 s darauf, dass der gespeicherte Stand die Bedingung erfüllt (`gespeichertBis`), statt einmal nachzusehen.
