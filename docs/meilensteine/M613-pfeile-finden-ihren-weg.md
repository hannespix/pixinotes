# M613 — Verbindungen finden ihren Weg
PR: siehe Merge-Titel „… (M613)" · Prüfreihe: `pruefungen/m613-pfeilwege.mjs` (Port 5613) · Datum: 2026-12-23

## Warum
Wunsch des Besitzers: Pfeile werden oft von Karten überdeckt. Seit M132 wich eine Verbindung nur mit einem Bogen in
vier Stufen (70–240 Punkte) aus; reichte das nicht, lief sie unter der Karte hindurch. Winkel-Pfeile wichen gar nicht
aus, die eigenen Karten zählten nicht mit, und angedockt wurde immer an der zugewandten Seite, auch wenn sie
zugestellt war. Grundlage ist eine freigegebene, bedienbare Skizze. Dieser Meilenstein ist nur der **Weg**; ganze Wege
hervorheben und Farben je Bereich (M614) und Abspielen (M615) bauen darauf auf.

## Was
- Zuerst der weiche Bogen (ohne die geraden Stummel von M137, mit längeren Griffen: ruhiger). Liegt eine Karte darauf,
  läuft der Pfeil durch die Lücken um sie herum, weich gerundet. Winkel-Pfeile ebenso, rechtwinklig mit kleinem Radius.
- Liegt das Ziel klar rechts oder links, geht es rechts hinaus und links hinein. Ist eine Seite zugestellt, dockt der
  Pfeil an einer freien an.
- Kein Weg (Karten lückenlos): Der Bogen bleibt wie bisher und trägt die Marke `verdeckt`.
- Beschriftungen sitzen auf dem Weg und rücken ein Stück weiter, wenn sie sonst über einer Karte lägen.
- Beim Ziehen bleibt jeder Pfeil, wie er ist, solange er frei ist; er weicht der gezogenen Karte aus und kehrt zurück,
  wenn sie weg ist. Nach dem Ablegen wird genau gerechnet; ändert sich dabei ein Weg, gleitet die Linie in 0,2 s hinüber
  (nicht bei „weniger Bewegung").

## Wie (Architektur)
- **`src/lib/kantenWeg.ts`** (Start, ohne JSX; ersetzt `floatingEdge.ts`): `Karte` (Lage, wie man sie sieht, samt Winkel),
  `Kasten`, `Weg`. `dock` (Seitenmitte und Richtung, drehen sich mit, M400), `seitenWahl`, `direkt` (Bogen bzw.
  React Flows Winkel-Route, Parallel-Versatz M132 durch Teilen des Bogens), `trifft` (Punkte gegen Kästen; nahe den
  Enden mit weniger Luft, damit eine bündige Nachbarin nichts verstellt), `umkreis` (Kasten einer schrägen Karte).
  `auffrischen` führt die Kästen aller Karten je Stand (M486/M491: `version`, `geaendert`), jetzt auch mit der
  Aufbau-Lage (M604).
- **`wegHolen(merk, a, b, winklig, versatz, breite)`** läuft im Abo der Kante (`useSyncExternalStore` in
  `LabeledEdge.tsx`) und liefert bei gleichem Ergebnis **dasselbe Objekt** — nur dann bleibt die Kante ungerendert.
  Jeder Weg kennt die Fläche `f`, in der eine bewegte Karte ihn ändern kann: Bogen = sein Umfang, gesuchter Weg = das
  Suchfenster, kein Weg = überall. Zwei Betriebsarten:
  - *Ruhe:* genau und ohne Vorgeschichte — gleiches Board, gleicher Weg (auch nach Strg+Z und Neuladen).
  - *Unruhe* (`unruhig()`: eigener Zug, Karten landen noch, oder Änderungen kommen dicht an dicht, etwa weil im
    Live-Team jemand zieht): der Weg von vor dem Zug (`ruhe`), sonst der jetzige, solange er frei ist; erst dann suchen,
    mit Vorzug für den bisherigen Weg. Gegen Hin-und-her: verschiedene Abstände für „bleiben" und „zurückkehren",
    250 ms Ruhe vor der Rückkehr, Rabatt auf dem alten Weg und seinen Seiten.
  - *Rechenzeit:* Im Zug prüft eine Kante nur, was der Linie selbst nahe kommt (`enge`), und je Bild läuft höchstens
    **eine Suche**. Eine einzelne Linie weicht sofort aus; müssen viele zugleich weichen (`andrang`), pausiert jede bis
    zu 120 ms und zieht so lange nur mit (`mitziehen`, gleicher Eckenradius). Nach einer teuren Suche dauert die Pause
    fünfmal so lang wie die Suche. Nach dem Ablegen 8 ms je Bild. Geweckt werden nur die Verbindungen (`wegHoeren`),
    nicht jede Karte. Wer hier etwas ändert, misst m491 L2 (Maus → Bild, höchstens 15 ms über dem Board ohne
    Verbindungen): Ohne diese Bremsen lag es 6 ms höher.
- **`src/lib/wegSuche.ts`** (nachgeladen, 8 KB): `suche` — A* auf einem sparsamen Raster. Linien 16 Punkte neben jeder
  Karte und mitten in jeder Lücke, jede nur so lang, bis eine Karte sie aufhält (das macht das Raster zehnmal
  kleiner als volle Linien), gerechnet nur aus den Karten im Suchfenster (`linien`). Kosten: Länge, 60 je Knick, 70 für
  eine andere als die zugewandte Seite, Aufschlag für Kartennähe; unter 5 Punkten ist zu. Alle freien Seiten sind Start
  bzw. Ziel zugleich.
  Zuerst ein Fenster von 320 Punkten um beide Karten, dann das ganze Board. Reicht an den gefundenen Seiten ein Bogen,
  wird es ein Bogen. `runden` rundet; schneidet die Rundung eine Karte, mit kleinerem Radius. Dazu `labelPlatz`,
  `mitteVon`, `angleichen`, `gleiten` (WAAPI auf `d`: rechnet der Browser, endet von selbst).
- **Laden:** erst, wenn ein Bogen verstellt ist, sonst still im Leerlauf (`App.tsx`). Bis sie da ist, bleibt eine
  verstellte Verbindung beim ersten Zeichnen unsichtbar (`wartet`) statt gleich zu springen.
- **`KantenOptionen.tsx`**: die Optionen der gewählten Verbindung (M146/M147) als eigenes Paket, schafft den Platz im Start.
- **`aufbauAnzeige.ts`** (M604 „Bewegen"): Wechselt dabei die Bauart des Pfads (Bogen ↔ Weg), gleitet er über `angleichen`.

### Für M614/M615
`wegVon(id)` → `Weg` des gezeichneten Pfeils: `d`, `p` (dicht abgetastete Punkte), `e` (Enden), `seiten`, `ecken`, `verdeckt`;
`mitteVon(p, anteil)` liefert den Punkt bei einem Anteil der Länge. Im DOM trägt der Pfad einer verdeckten Verbindung die
Klasse `verdeckt`. Änderungen meldet die Kante selbst (sie rendert neu, `wegMerken` im Layout-Effekt).

## Messwerte
| | vor M613 | jetzt |
|---|---|---|
| Board der Skizze, 16 Kurven: unter einer Karte | 2 | 0 |
| dasselbe Board als Winkel-Pfeile | 4 | 0 |
| drei volle Zufalls-Boards, 120 Verbindungen | 54 | 0 |
| M491 (200 Karten, 100 Verbindungen), Bildzeit beim Ziehen, Median | 16,7 ms | 16,7 ms |
| Maus → Bild dort, Median aus 8 Läufen im Wechsel (ohne Verbindungen: 18,9 ms) | 31,9 ms | 33,6 ms |
| Start-JS (Grenze m588: 2 060 000 B) | 2 058 623 B | 2 058 779 B |

Nachgeladen: `wegSuche` 7,8 kB, `KantenOptionen` 2,9 kB. Eine Suche dauert im Median 1–3 ms, quer über ein sehr volles
Board einzeln bis 40 ms; danach pausiert sie entsprechend länger.

## Grenzen / offen
- Zwei verschiedene Verbindungen dürfen dieselbe Gasse nehmen und liegen dort übereinander (wie in der Skizze). Eigene
  Spuren je Pfeil wären ein nächster Schritt; Verbindungen zwischen **denselben** Karten liegen nebeneinander.
- m491 L2 (Maus → Bild, höchstens 15 ms über dem Board ohne Verbindungen) war schon vorher knapp (12,7–14,4 ms) und
  bleibt es (12,7–14,7 ms).
- Lücken unter 10 Punkten gelten als zu.
- Auf Boards mit mehr als 40 Karten im Suchfenster ist der Weg nicht garantiert der allerkürzeste (Suche zielstrebiger,
  im Schnitt gut 1 % teurer).
- Der weiche Übergang braucht `d` als CSS-Eigenschaft (Chromium, Firefox); in Safari wechselt der Weg ohne Übergang.
- Schräge Karten zählen als Hindernis mit ihrem umschließenden Rechteck.

## Prüfreihe
`m613-pfeilwege`: A Board der Skizze, Z Zufalls-Boards mit Gegenprobe (Breitensuche: gibt es einen Weg?), S Seiten,
K Winkel, E eingemauert, B/P/R/G Beschriftung, mehrere Pfeile, Rahmen, schräge Karte, D Ziehen, N Nachladen, H hell und
dunkel, L Leistung. `PN_DIST=<alter Build>` zeigt den Stand davor (A1, Z1, S3, K1, B2, P1 rot), `M613_NUR=DZ` einzelne
Abschnitte.
