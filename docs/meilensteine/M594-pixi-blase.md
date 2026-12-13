# M594 — Pixis Sprechblase schneidet längere Sätze nicht mehr ab
PR: siehe Merge · Prüfreihe: `pruefungen/m594-pixi-blase.mjs` (Port 5594) · Datum: 2026-12-13

## Warum
Seit M590 sprechen Pixi, Mops und Boxer längere Sätze (bis etwa 50 Zeichen, englisch oft mehr). Auf den Bildern aus
M590 lief Pixis Blase einzeilig weit über die Figur hinaus, „dran!" bzw. „spannend." fehlten.

**Ursache:** Die Blase umbrach erst ab ihrer Höchstbreite von 96 Rasterpunkten (2 × Pixi). Sätze um 30 Zeichen passten
gerade noch in eine Zeile — die Blase ragte dann über die Karte daneben, und die lag im Stapel darüber (spätere Karte,
gleicher z-index) und deckte das Satzende zu. Die Hunde hatten dasselbe Problem; beim Boxer im Bild fiel es nur nicht
auf, weil sein Satz länger war, umbrach und die Ideen-Karte keinen Hintergrund hat. Am Rand des Bildes oder unter den
schwebenden Leisten oben (Logo, Aktionen, Reiter) war die Blase außerdem zum Teil unsichtbar.

## Was
- **Pixi bricht um** wie die Hunde: Höchstbreite 80 Rasterpunkte (gut 1,5 × Figur), Zeilen ausgeglichen
  (`text-wrap: balance`), mittig über der Figur.
- **Höchstens drei Zeilen**, danach „…" (`-webkit-line-clamp: 3`); ein überlanges Wort bricht (`overflow-wrap: anywhere`).
  Gilt für Pixi, Mops und Boxer.
- **Über den Nachbarn:** Spricht eine Figur, liegt ihre Karte über den Karten daneben (z-index 1001, auch über einer
  gewählten Karte), bis die Blase wieder verschwindet.
- **Im Bild:** Liefe die Blase am linken oder rechten Rand hinaus, rückt sie nach innen — die Spitze bleibt über der
  Figur. Ist oben kein Platz (Rand des Boards oder eine der schwebenden Leisten), klappt sie unter die Figur, Spitze
  nach oben.
- Hell und dunkel unverändert (Tokens `--hund-blase-*`), in jeder Zoomstufe gleich: Die Blase wächst wie bei den
  Hunden mit der Figur (Inhalt, kein Bedienelement — M527 betrifft sie nicht).

## Wie
- `PixiCard.tsx`, `HundCard.tsx`: Der Text steht in einem inneren Span (`.pixi-blase-text`, `.hund-blase-text`), der auf
  drei Zeilen kürzt — die Blase selbst darf nicht `overflow: hidden` tragen, sonst fiele ihre Spitze (`::after`) weg.
  Weiter EIN Textknoten, nur sein Inhalt und `data-an` wechseln (M491). `data-lang` entfällt: Umbrechen gilt immer,
  kurze Sätze bleiben von selbst einzeilig.
- `lib/blaseLage.ts`: `blaseEinpasser(blase).planen()` misst einmal je Satz im nächsten Bild (dann hat der Übersetzer
  den englischen Text schon eingesetzt) und setzt `--blase-dx` (Karten-Pixel, Zoom herausgerechnet) bzw. `data-unten`.
  Grenzen: `.react-flow`, sonst das Fenster (Folie); Leisten oben: `.logo-wrap, .top-actions, .tabs`.
- CSS (`79-maskottchen.css`, `80-hunde.css`): `translate: calc(-50% + var(--blase-dx, 0px)) …`, Spitze mit
  `clamp()` über der Figur, `[data-unten]`-Varianten; die Ebene über den Nachbarn per
  `.react-flow__node:is(-pixi, -hund):has(… [data-an]) { z-index: 1001 !important }` (wie bei der BlockNote-Vorschlagsliste).

## Prüfung
`m594` (A–G): A Deutsch — Pixi (Notiz-Ausschnitt, Termin morgen), Mops (Kontakt), Boxer (Ideen): Text ganz sichtbar
(`scrollWidth ≤ clientWidth`, `scrollHeight ≤ clientHeight`), höchstens drei Zeilen (Zeilen aus `Range.getClientRects`),
Pixi bricht lange Sätze um, Blase im Bild und nicht unter den Leisten, mittig, Spitze über der Figur; B Figur liegt beim
Sprechen über den Karten daneben; C dasselbe auf Englisch; D hinein- und herausgezoomt; E am rechten Rand nach innen
gerückt, an der Oberkante unter die Figur geklappt; F überlanger Text und ein Wort ohne Bruchstelle: drei Zeilen, kein
Überlauf; G hell und dunkel, Kontrast ≥ 4,5:1, Bilder (`PN_IDEEN=<ordner>`). Alte Reihen m501, m590, m570, m589, m502,
m475, m397.
