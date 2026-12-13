# M593 — Rote Reihen m295 (D3) und m315 (A4)
Prüfreihen: `pruefungen/m295-kanban-schliff.mjs`, `pruefungen/m315-gestalt.mjs` · Datum: 2026-12-13

## m315 A4 — zwei Regeln widersprachen sich
A4 verlangt: kein `backdrop-filter` in der eigenen Stilvorlage (M315, flacher Standard-Look). Seit M547 weicht das
gewählte Design „Agency" den Hintergrund hinter Dialogen mit `blur(3px)` (`91-design-agency.css`) – bewusst, weil es
vave.log nachbildet, und m547 C verlangt genau diese Unschärfe. Ein erster Versuch, die Unschärfe zu entfernen, machte
m547 rot. Entschieden: Der Standard-Look bleibt ohne Weichzeichner, ein gewähltes Design darf ihn haben. A4 zählt
deshalb Regeln unter `html[data-design=…]` nicht mit; die App ist unverändert.

## m295 D3 — Reihe las zu früh
D3 (und C6) lasen den gespeicherten Stand nach einer festen Pause. Gespeichert wird gebündelt (`store/speicher.ts`);
unter Last (mehrere Bahnen, andere Agenten) kam das Schreiben später als die Pause. Kein Fehler der App: Die Reihe wartet
jetzt bis zu 5 s darauf, dass der gespeicherte Stand die Bedingung erfüllt (`gespeichertBis`), statt einmal nachzusehen.
