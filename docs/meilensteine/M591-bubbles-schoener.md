# M591 — Ideen-Bubbles schöner und lebendiger
PR: siehe Merge-Titel „… (M591)" · Prüfreihe: `pruefungen/m591-bubbles-schoener.mjs` (Port 5591) · Datum: 2026-12-13

## Warum
Bestellt vom Besitzer (Paket 1), Bildschirmfoto des Stands davor: Silbentrennung mitten im Wort („Schau-fenster",
„Lichtpla-nung"), graue freie Ideen, viel leere Fläche mit wenig Leben. Dazu als höchste Priorität: „Der physikalische
Effekt, wenn die Bubbles miteinander verlaufen … soll noch viel mehr in den Vordergrund. Diese Design-Idee mit den
verlaufenden Bubbles, dem Liquification, dem Übergang und dem Anziehen soll noch mehr herausgearbeitet werden."

Umgesetzt in Schritten: Teil 1 (PR #298) Flüssig-Effekt, Text, Farbe. Teil 2 Stimmen → Größe, Leerzustand, Aufsteigen,
Platzen, Ergebnis-Feier mit Treppchen, Pixi — dazu drei Rückmeldungen des Besitzers: ein langes Einzelwort weich trennen
statt „Vaterlan…", eine Idee hervorheben („Lange Inhalte … man kann sie überhaupt nicht ganz lesen"), keine Blase an der
Unterkante einer kleinen Karte anschneiden. Teil 3 (geplant): „für alle hervorheben" über den geteilten Zustand.

## Was (Teil 1)
- **Text ganz statt getrennt.** Kein Wort wird mehr mitten im Wort umbrochen, nirgends ein Strich eingefügt. Die Zeilen
  enden an Wortgrenzen (oder hinter einem Bindestrich, der schon im Text steht), jede Zeile nutzt so viel Breite, wie der
  Kreis auf ihrer Höhe hat. Die Schrift wird in halben Punkten kleiner, nie unter 11 Punkte (14 auf der Folie); passt es
  dann nicht, wächst die Blase bis zu einem Drittel, und erst wenn auch das nicht reicht, endet der Text mit „…".
- **Freie Ideen in Farbe.** Statt Grau eine sanfte eigene Farbe aus acht Pastelltönen (im Dunkeln tiefe, gedämpfte
  Töne), aus der Kennung der Idee abgeleitet: auf jedem Gerät dieselbe, nichts wird gespeichert. Gruppen behalten ihre
  kräftigen Farben. Dazu ein Lichtreflex oben links wie bei einer Seifenblase.
- **Flüssig (Tropfen-Look):**
  - *Anziehen:* Nähert man eine gezogene Idee einer anderen Blase (oder einer Gruppe), strecken sich beide schon vorher
    einander entgegen; in Reichweite greifen Fäden, ein Hals wächst — je näher, desto dicker. An der Naht läuft die
    Farbe der einen in die der anderen.
  - *Herausreißen:* Zieht man weg, dehnt sich der Hals weiter (erst weiter weg als beim Verbinden), wird dünn und reißt;
    die Reste ziehen sich in beide Tropfen zurück, beide federn zurück (Rückschnellen).
  - *Verschmelzen:* Fällt eine Idee in eine Gruppe, schwappt sie nach wie Gelee, die Nachbarn wackeln mit; ihre Farbe
    gleicht sich gut eine Sekunde lang der Gruppe an (an der Naht bleibt solange ein Verlauf).
  - *Oberfläche:* schnelle Blasen ziehen sich in Flugrichtung lang; in einer Gruppe platten sich Blasen beim Schieben
    aneinander ab, statt hart abzuprallen; was sich bewegt, atmet ganz ruhig und kommt danach zur Ruhe. Lichtkante oben
    links, ein Hauch Tiefe unten rechts.
  - Auch der KI-Wirbel (M543) und das Verschieben ganzer Gruppen nutzen das (Tempo → Streckung).
- **Bewegung reduzieren:** kein Hals, kein Wackeln, keine Verformung — nur die ruhige verschmolzene Form.

## Wie (Architektur)
- `src/lib/bubblesSatz.ts` (neu): `blasenSatz(text, r, { fsMax, fsMin, messen })` → `{ zeilen, leer, breiten, fs, r,
  gekuerzt, rest, wortKappen }`. Umbruch nur an `stuecke()` (Wörter; bei Bindestrich-Wörtern die Stücke bis zum Strich),
  Zeilenbreite = Sehne des Kreises auf Höhe der Zeile (`sehne`, Ober-/Unterlänge zu 12 % abgezogen), Schrift von oben
  in 0,5er-Schritten, dann Radius × 1,12 / 1,24 / 1,35 (`WACHSEN_MAX`) bei kleinster Schrift, sonst gekürzt beim
  ursprünglichen Radius (größer würde die Blase für einen abgeschnittenen Text nur Platz verschwenden).
- `src/lib/bubblesFluessig.ts` (neu): Gelee als symmetrischer, spurfreier Tensor `(da, db)` mit gedämpfter Feder je
  Schritt (`geleeSchritt`, FEDER 0,16, DAEMPFUNG 0,2, höchstens 0,26), Anstöße addieren sich (`anstossen` = Ziel dieses
  Schritts, `schubsen` = Stoß in die Geschwindigkeit), `verformung()` → `rotate(θ) scale(1+m, 1/(1+m)) rotate(−θ)`
  hinter dem translate, **gestuft** (Stärke 0,004, Richtung 4°), damit unmerkliche Änderungen dieselbe Zeichenkette
  ergeben und nicht neu geschrieben werden. Hals: `reichweite()` (Verbinden ab `ein` = 0,7·r + 16, Reißen ab `aus` =
  1,9·ein + 18 — Hysterese, darum dehnt er sich beim Wegziehen), `halsDicke()`, `halsScheiben()` (HALS_N = 7 Scheiben
  von innen aus A bis innen in B, in der Mitte am dünnsten; nach dem Riss `einzug` 0…1 in RISS_MS = 260 ms). Die Idee
  eines Halses aus kleinen Tropfen stammt vom Zeiger-Tropfen in Liquid Type (`hannespix/liquidtype`, `src/cursor.mjs`,
  Kopie in pix-el `site/liquid/cursor.js`); übernommen ist die Idee, nicht der Code (dort WebGL-Umriss).
- `src/components/nodes/BubblesCard.tsx`:
  - `Koerper` + `gel`, `ph` (Phase fürs Atmen), `ox/oy` (Neigung zum Nachbarn), `leb` (wie lebhaft, fürs Atmen);
    `len/wort/wortText` entfallen.
  - `radienSetzen` setzt den Text (`satzRef`, `setSatzTakt` → einmal neu zeichnen, wenn sich Zeilen ändern), Radius =
    `satz.r`. `zeichnen` skaliert nur noch `fontSize = satz.fs · k.r / satz.r` — keine Messung je Bild (vorher
    `getComputedStyle` je Größenänderung). `blasenStand` enthält jetzt den ganzen Text und „verdeckt".
  - `textVon(b)` rendert die Zeilen: `.bub-z` (block, nowrap, `max-width` in em = Sehne × 1,05, `text-overflow:
    ellipsis` als Netz), Leerzeichen zwischen den Zeilen am Anfang der Folgezeile (dort nicht gezeichnet, kein umschließendes Inline-Element – sonst zählt, wer Zeilen misst, drei statt einer), gekürzt `.ende` (::after „…") bzw. `.kappen`
    (ein einzelnes zu langes Wort, der Browser schneidet mit „…"), der Rest unsichtbar in `.bub-z-rest` — **textContent
    der Blase bleibt der ganze Wortlaut** (Suche, Prüfreihen, Vorleser über `title`).
  - `fluessigSchritt(ks, gezogen)` je Physik-Schritt (nur `tropfen && !ruhig`): nächste Blase zur gezogenen
    (Randabstand; ein verbundener Hals hält bis `aus`), Hals an/aus mit Ruck bzw. `rissStarten` (Rückschnellen),
    Neigung `ox/oy`, Tempo → Streckung, Atmen je Blase nach ihrem eigenen `leb`, Federn. Quetschen in der Gruppe im
    Überlappungs-Schritt (erste Runde, gleiche Gruppe). `fluessigRuht()` gehört zur Ruhe-Bedingung (drei Stellen).
  - `halsZeichnen()` aus `zeichnen`: 7 feste `.bub-hals`-Scheiben in der Formen-Schicht (im Filter, also verschmolzen;
    ohne Hals Größe 0 — nichts wird mitten im Zug ein- oder ausgehängt, M491), Farbe je Scheibe `color-mix` von A nach B.
  - Schwappen beim Hineinfallen: `radienSetzen` erkennt den Gruppenwechsel eines Körpers (`k.g !== b.gruppe`).
  - Freie Farben: `freiFarbe(id)` (FNV-1a mit Durchmischung am Ende — ohne sie bekamen Kennungen, die sich nur im letzten
    Zeichen unterscheiden, fast immer dieselbe Farbe), `var(--bub-frei-N)`; Schrift `lesbareSchrift(tokenFarbe(…))`
    je Thema (`useThema`). Form im Tropfen-Look direkt in der Token-Farbe (nicht noch einmal mit dem Grund gemischt).
  - Gruppennamen: Breite/Höhe nur noch gemessen, wenn sich Text, Schriftgröße oder Schrift ändern (`namenMass`,
    `schriftStand`) — vorher las jedes Bild `offsetWidth` und erzwang mitten im Zeichnen eine Stilrechnung für alle eben
    gesetzten Blasen (gemessen: 5–7 erzwungene Stilrechnungen je Bild beim Ziehen, jetzt 1).
- `src/styles/00-tokens.css`: `--bub-frei-1…8`, `--bub-glanz`, `--bub-tiefe`, `--bub-reflex` (hell und dunkel).
- `src/styles/66-entscheidungs-bubbles.css`: `.bub-text` ohne Trennung (`hyphens: manual`, kein `overflow-wrap`),
  über die volle Breite der Blase (das Polster rechnet der Satz selbst), `.bub-z`, `.bub-z-rest`, `.bub-hals`, Reflex
  `.bub-blase::before`, Lichtkante/Tiefe als `inset`-Schatten der Blase, Farbübergang der Formen 1,2 s.

## Technik geprüft: SVG-Filter oder WebGL?
Gemessen mit 50 Ideen in vier Gruppen, eine Idee 3 s ziehen, 4-fache CPU-Drosselung, Kopflos-Chromium (zeichnet ohne
Grafikkarte, also schlechter als jedes echte Gerät), je drei Läufe abwechselnd mit dem Stand davor:

| Stand | Bilder/s | Rechenzeit der Karte je Bild (rAF) | erzwungene Stilrechnungen je Bild |
|---|---|---|---|
| vorher | 6,2–9,0 | 24–51 ms | 5,3–7,2 |
| M591, Glanz im Filter (verworfen) | 4,0–5,1 | 19–27 ms | 1,0 |
| M591 | 7,5–9,1 | 18–26 ms | 0,9–1,0 |

- Der Filter selbst bleibt der teure Teil: Jeder weitere Filterschritt (Versatz, Ausschnitt, Fläche) läuft über die
  ganze Bühne. Eine Lichtkante im Filter (vier Schritte, dazu vier für die Tiefe) halbierte beim Ziehen die Bildrate —
  darum liegen Lichtkante und Tiefe jetzt als `inset`-Schatten auf den Blasen selbst.
- Hals, Gelee und Atmen kosten in der Rechnung kaum etwas (je Schritt ein paar Schleifen über die Körper); teuer wäre
  nur, was sie neu schreiben — darum die gestufte Verformung und Atmen nur bei Blasen, die sich bewegen.
- **Entscheidung: SVG-Filter behalten.** Er zoomt mit dem Board (DOM, keine eigene Auflösung), läuft auf Safari und
  Telefonen (seit M415 im Einsatz) und bleibt bei 50 Blasen so schnell wie vorher. Ein WebGL-Metaball-Renderer (wie die
  Pixel-Flüssigkeit in pix-el) wäre ein eigener Canvas je Karte mit eigener Auflösung je Zoomstufe, Text und Bedienung
  weiter im DOM darüber, und bräuchte trotzdem diesen Filter als Rückfall — der Aufwand lohnt erst, wenn der Filter auf
  echten Geräten zu langsam wird. Nichts davon liegt im Start-Paket (alles in der nachgeladenen Karte).

## Was (Teil 2)
- **Langes Einzelwort:** erst kleinere Schrift, dann etwas größere Blase, dann weich getrennt — nur an Silbengrenzen
  (`silben()` in `lib/bubblesSatz.ts`: zwischen zwei Silbenkernen kommt der letzte Mitlaut oder ein zulässiger Anlaut
  wie „pl", „tr", „fl" zur nächsten Silbe; „sch/ch/ck/ph/th/qu" und Doppelvokale bleiben zusammen; Fugen-s nach „-ung",
  „-heit", „-keit", „-schaft", „-tät", „-ion", „-ling", „-tum" bleibt vorn). Bevorzugt an starken Grenzen (mehrere
  Mitlaute oder Fugen-s — dort liegen meist die Wortfugen), eine Zeile wird nicht kaum gefüllt an einer schwachen
  Grenze beendet. Der Strich ist gezeichnet (`.bub-z.trenn::after`), nicht im Text. Getrennt wird nur ein Wort, das auch
  bei kleinster Schrift breiter ist als die breiteste Zeile der größtmöglichen Blase; erst wenn auch so nichts passt,
  kommt „…". Nach dem Bild entschieden: „Vater-/landsliebe-/leidampf-/hochhaus-/museum" statt „Vaterlan…".
- **Zeilen ohne Kästen:** Eine Zeile ist ein schlichtes Inline-Stück (`.bub-z`), getrennt durch `<br>` — ein Block je
  Zeile hatte einen eigenen Kasten über dem Text (m422 zählte drei Zeilen statt einer). Gekürzt wird in `bubblesSatz`
  selbst (vor „…"), nicht vom Browser. Der Rest steht unsichtbar in `.bub-z-rest` (vorher `.bub-rest` — das war schon der
  Name der Zeile „… Punkten übrig" und blendete sie aus).
- **Stimmen → Größe:** `blasenRadius` deckelt den Punkte-Anteil (`STIMMEN_WACHSEN_MAX` = 0,66, etwa sieben Punkte);
  solange der Zwischenstand verborgen ist, zählen keine Punkte (auch die eigenen nicht). Die Größe federt (`vr` im
  Körper, Feder 0,09, Dämpfung 0,75 — eine neue Blase schwingt so etwa 10 % über ihre Größe hinaus); bei reduzierter
  Bewegung wie bisher ohne Überschwingen.
- **Leerzustand:** vier halb durchsichtige Platzhalter-Blasen in den freien Farben, sie schweben vier Takte und stehen
  dann (keine Dauer-Animation), dazu „Erste Idee eintragen und Enter – sie steigt als Blase auf."
- **Aufsteigen:** `ideeDazu` merkt die neue Kennung (`startAuf`); `radienSetzen` legt ihren Körper unten an die Bühne
  (über dem Eingabefeld), mit Schwung nach oben und etwas zur Seite (Bogen), klein, mit Gelee-Schubs (wackelt). Ideen
  anderer Geräte kommen wie bisher vom Rand. Eine neue Blase steht bis zum ersten Setzen oben links — dieses eine Bild
  ist jetzt unsichtbar (`.bub-blase:not([style*='translate'])`).
- **Platzen:** Verschwindet ein Körper, dessen Idee gelöscht ist (`weg`), zeichnet `platzen()` (`lib/bubblesEffekte.ts`)
  in `.bub-effekte` einen Ring und acht Tröpfchen als Web-Animationen (nach der Uhr), danach sind alle Stücke wieder
  aus dem DOM. Die Stelle wird gemerkt (`geplatzt`); kommt die Idee binnen zwei Minuten zurück (Strg+Z), entsteht sie
  dort und dieselbe Animation läuft rückwärts. Verschmelzen oder Verdecken platzt nicht.
- **Ergebnis:** Springt die Phase hier auf „fertig", leuchtet die Siegerblase (`.feiert .sieger`), `konfetti()` wirft
  28 Stücke in den Farben der besten Ideen (gut zwei Sekunden, danach weg), Pixi bekommt `gewonnenMelden(x, y)`. Danach
  das **Siegertreppchen** (`lib/bubblesTreppchen.ts`): Es sind die Blasen selbst — sie bekommen Anker auf ihren Klötzen
  (Platz 2 links, 1 Mitte, 3 rechts; Gleichstand nebeneinander auf demselben Klotz, der nächste Platz zählt weiter wie
  `platz`), die übrigen werden klein und rücken nach oben, Gruppen-Tropfen, Ringe und Namen treten zurück. Antippen,
  Ziehen, Hervorheben bleiben. Der Knopf oben (`bub-treppchen`, Klasse `bub-ansicht` → steht schon in allen fünf
  M421-Listen) schaltet zur bisherigen Ansicht. Wer ein ausgewertetes Board öffnet, sieht das Treppchen ohne Feier.
  Klötze in Gold, Silber, Bronze als Tokens (`--bub-klotz-*`, hell und dunkel). Auf der Folie (`gross`) größer.
- **Pixi** (M590 baut die Figur weiter, darum minimal): `lib/arbeitsEreignis.ts` kennt den Anlass `gewonnen` mit
  Bildschirm-Punkt; `PixiCard` schaut dorthin, sagt „Gewonnen!" in seiner Sprechblase und jubelt.
- **Hervorheben:** Außerhalb der Abstimmung ist die gewählte Idee hervorgehoben (Klick ohne Bewegung, Enter, Leertaste);
  beim Abstimmen bleibt der Klick die Stimme (so war es, Prüfreihen und Gewohnheit hängen daran) — dort hebt ein langer
  Druck (0,45 s ohne Bewegung) oder die Leertaste hervor, Enter stimmt ab. `satzHervor()` sucht den Radius, bei dem der
  ganze Text mit mindestens 16 Punkten (Folie 22) passt (mindestens 1,35-mal so groß, höchstens 44 % der kurzen
  Bühnenseite), Zeilen für 86 % des Radius — unten bleibt Platz für `.bub-detail` (Punkte, Gruppe, Namen; hier ist auch
  der Platz für Beschreibung oder Kommentare aus Paket 2). Passt es auch so nicht, läuft der ganze Text scrollbar in der
  Blase (`.bub-z-voll`). Die Blase rückt in die Mitte, die anderen werden auf 72 % verkleinert und gedimmt. Schließen:
  erneuter Klick, Klick daneben, Esc (hinter `overlayOffen()`), eine andere Idee. `aria-expanded` an der Blase,
  `aria-label` mit dem ganzen Text. Nur auf diesem Gerät (geteilt: Teil 3). Vor einer Silbentrennung wächst die
  hervorgehobene Blase lieber noch bis um die Hälfte („Messestand" in einer Zeile statt „Mes-/sestand").
- **Leiste unten:** Mit einer Wahl erscheint unten die Leiste (Gruppe, Bearbeiten, Löschen) über der Bühne. Seit der
  Tipp die Idee hervorhebt, ordnen sich die übrigen neu — und landeten in einer kleinen Karte unter der Leiste, wo sie
  niemand mehr antippen konnte (gefunden in m373). Jetzt misst ein Layout-Effekt, wie viel der Bühne die Leiste deckt
  (`leiste`, nur wenn eine Leiste da ist, sonst keine Messung), und die Wände der Physik liegen darüber (`hoeheFrei`);
  bleiben dann weniger als 96 Punkte, gilt die ganze Bühne.
- **Kleine Karte:** Kein Satz wird größer als die Bühne (`rMax` in `blasenSatz`, `rGrenze` = halbe kurze Seite − 6) —
  in einer kleinen Karte, deren Schrittleiste umbricht, wuchs eine Blase für ihren Text über die Unterkante.
- `mitmachen.html` (Teilnehmer-Seite) ist unverändert: dort gibt es keine Blasen, nur eine Liste.

## Prüfreihe
`pruefungen/m591-bubbles-schoener.mjs` (Port 5591 + `PN_PORT_VERSATZ`, `M591_BILDER=<ordner>` legt Bilder ab,
`M591_DROSSEL` ändert die Drosselung in E):
A Text (Zeilen an Wortgrenzen, unveränderter Text, kein Überlauf, ≥ 11 Punkte, „…" bei sehr langem Wort, Bindestrich),
B Farbe (Sättigung als Bildpunkt, mehrere Töne, stabil nach Neuladen und auf zweitem Gerät, Kontrast ≥ 4,5:1, Reflex,
Gruppen unterscheidbar — hell und dunkel), C Flüssig (vorher Abstand, Brücke beim Annähern, Farbverlauf an der Naht,
Gelee, Riss beim Wegziehen, Ruhe danach, kein rAF-Takt — hell und dunkel), D Bewegung reduzieren, E Leistung,
A10 langes Einzelwort getrennt, F Stimmen (größer, Obergrenze, weich, verborgen gleich groß), G Leerzustand,
I Aufsteigen und Ploppen, K Platzen und Strg+Z, L Feier, Treppchen, Umschalten, Gleichstand, Kontrast der Klötze, Ruhe,
reduzierte Bewegung, M Pixi „Gewonnen!", N Hervorheben (ganzer Text, Detail, andere zurück, Esc, Wechsel, Ziehen hebt
nicht hervor, Abstimmen-Klick bleibt, langer Druck, reduzierte Bewegung — hell und dunkel), O kleine Karten,
H Hilfe/Datei.
