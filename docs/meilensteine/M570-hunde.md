# M570 — Mops und Boxer als Karten: alle Animationen, Augen folgen dem Zeiger
PR: #273 (Nachprüfung im Folge-PR) · Prüfreihe: `pruefungen/m570-hunde.mjs` (Port 5570) · Datum: 2026-12-12

## Warum
Nutzerwunsch: „In dem Chat mit dem zentralen E-Mail-Verwaltungs-Workflow haben wir zwei richtig cool animierte Hunde
eingefügt. Könnten wir diese beiden Hunde, also den Mops und den Boxer, auch mit allen Animationen in Pixi-Nodes
einfügen als Module, sodass man diese einzeln einfügen kann?“ Quelle: die Rückläufer-Liste (Abschnitt „7 Mops und
Boxer“ in `pets.js`, „8 Raum, Schatten, Zusammenspiel“ in `room.js`), Stand Dezember 2026, ruhige Büro-Fassung.
Herkunft steht im Kopf von `lib/hundeMotor.ts`.

## Was
- Zwei Einträge unter ＋ → **Gute Laune → Mops** und **Gute Laune → Boxer** (Suchwörter u. a. „hund“, „mops“, „boxer“,
  „maskottchen“). Ein Kartentyp `hund` mit `data.rasse`. Rahmenlos wie Pixi (M501), Schatten auf dem Board-Grund,
  an den Griffen skalierbar mit festem Seitenverhältnis; die Figur steht immer in einem ganzen Vielfachen
  (`image-rendering: pixelated`), auch auf einer größeren Karte.
- **Alle Animationen der Büro-Fassung**, Zeichnung Pixel für Pixel übernommen:
  - Grundhaltung: Atmen, Blinzeln (Mops gern einäugig oder nacheinander), wandernder Blick, Mops schielt nach außen
    und zieht die Zunge ein, Boxer sabbert (Faden wächst, reißt, Tropfen, Pfütze, dann die andere Lefze).
  - Gemeinsam (zufällig, 1–4,5 s Pause): neigen, zunge, hecheln, wedeln, hopsen, lecken, schnuppern, ohren, schlafen
    (Schnarchblase, Z, „Chrr-püh …“/„Chrrrr …“), wuff.
  - Nur Mops: niesen, schielen (innen/rollen/hoch/weit), glotzen, betteln, grunzen, pupsen.
  - Nur Boxer: boxen, wackeln, derp, seufzen, schuetteln, gaehnen, prusten.
  - Nur als Reaktion: freuen (Herzen), achtung (Ausrufezeichen, Mops mit Glupschaugen), ratlos (Fragezeichen).
  - Sprechblasen wie im Original (Pixelschrift, eigene Spitze).
- **Augen folgen dem Zeiger** über das ganze Board (drei Sekunden nach der letzten Bewegung, Totzone über dem Hund).
- **Klick oder Tipp auf die gezeichneten Pixel** (nicht auf die durchsichtige Ecke): freuen, wuff, hopsen oder wedeln.
- **Einnicken** nach zwei Minuten ohne Eingabe (Maus, Finger, Taste), aufwachen beim nächsten Lebenszeichen.
- **Bedienung nur im Fokus** (M421, alle fünf Listen): Name per Doppelklick unter dem Hund, Mond = „Schlafen
  erlauben“ (aus: kein Nickerchen von selbst, kein Einnicken — ein zufälliges „schlafen“ wird zu „wuff“).
- Präsentation: der Hund lebt auf der Folie (`slide-hund`). Export (HTML, Zwischenablage, E-Mail, Drucken): Standbild
  als PNG aus dem gerade gezeichneten Bild, dreifach vergrößert und `pixelated`; ohne Board ein Platzhalter
  „[Mops]“/„[Boxer]“. Text/Suche/KI lesen „Hund (Mops) „Name““.

### Gruppe „Gute Laune“ im ＋-Menü (Nachprüf-PR)
Wunsch des Eigentümers: „Vielleicht könnte man die Hunde und den Pixi und so weiter in eine extra Kategorie im Menü
packen … Was hält einen bei der Arbeit bei Laune?“ Neue, letzte Modul-Gruppe **Gute Laune** (englisch „Good vibes“)
in `Dock.tsx` mit **Pixi, Mops, Boxer, Flüssige Schrift** — alles, was nur Freude macht und nichts ordnet. „Ordnen“
behält Rahmen, Kontakt, Portal. Suchwörter der vier um „gute laune“, „spass“, „spaß“, „fun“, „deko“ ergänzt (englisch
„good vibes“, „mood“, „fun“, „decoration“). Hilfe (beide Sprachen) nennt die Gruppe; die Wege in den Modul-Einträgen
heißen jetzt „＋ → Gute Laune → …“. Prüfreihe m570 P, angepasst m316 (A2 Gruppen) und m296 (sechs Gruppen).

### Ereignisse aus PixiNotes (statt der Werkzeug-Ereignisse)
| Original (`petReact`) | PixiNotes | Reaktion |
|---|---|---|
| Mail wird ins Fenster gezogen | Datei/Mail wird ins Fenster gezogen (`dragenter` mit Dateien) | alle: achtung |
| gespeichert | Datei abgelegt (`drop` mit Dateien) | alle: freuen (versetzt um 220 ms) |
| Adresse eingetragen | eine Karte wird auf einem Hund abgelegt | Mops hopst, Boxer wedelt |
| — | eine Karte wird über einen Hund gezogen | dieser Hund: achtung |
| Fehlermeldung | **weggelassen**: Hinweise (Toasts) tragen kein Fehler-Kennzeichen; das zu erkennen hieße, Texte zu raten | — |
| in allen drei Datenbanken korrigiert | **weggelassen**: kein Gegenstück | — |

Alles hört nur auf Fenster-Ereignisse, die ohnehin feuern (capture, passiv) — kein Store-Abo, kein Blick in Karten.
Im Zug wird die Lage jedes Hundes einmal zu Beginn gelesen (`getBoundingClientRect`), danach nur verglichen.
Dazu `pixinotes:hund` (CustomEvent `{ name, id? }`) für die Prüfreihe und künftige Auslöser.

### Anders als im Original (mit Grund)
- **Kein Raum** (Wand, Boden, Fensterschatten aus `room.js`): auf dem Board steht der Hund frei; der Schatten am Boden
  bleibt (Token `--hund-schatten`).
- **10 Zeilen Luft oben** (`OBEN`): Herzen, Z und Ausrufezeichen fliegen im Original aus dem Bild in den Raum; auf
  einer Karte würden sie abgeschnitten. Canvas daher Mops 56×74, Boxer 72×106 statt 56×64 / 72×96.
- **Effektfarben als Tokens** (`--hund-herz`, `--hund-effekt`, `--hund-sabber`, Sprechblase): im Dunkeln heller,
  damit sie auf dem Board-Grund ≥ 3:1 stehen. Fell, Kontur und Augen bleiben wie gezeichnet.
- **Pixelschrift Jersey 10** (im Repo vorhanden) statt Jersey 15 — keine neue Schrift für eine Sprechblase. Die
  Blase nennt die Schrift mit Rückfall in `var(--font-pixel, 'PN Jersey', …)`, weil `--font-pixel` nur im Design
  „pix·el“ (M507) gesetzt ist; sonst stünde sie in der Sans.
- **Nickerchen beim Einnicken** dauert, bis jemand weckt (im Original ebenso über `idleNap`); ein zufälliges
  Nickerchen endet von selbst.
- **Bewegung reduzieren**: keine Zufallsaktionen, kein Atmen, kein Sabber, kein wandernder Blick, kein Einnicken;
  Blinzeln und der Blick zum Zeiger bleiben, ein Klick zeigt nur die Sprechblase.
- **Takt** über setTimeout statt `requestAnimationFrame`, gemeinsam für alle Hunde (siehe unten).

## Wie (Architektur)
- `lib/hundeMotor.ts` (ohne JSX, nur nachgeladen): Palette (16 Indizes), `Layer` mit Kontur und Scherung, `eye`,
  Zeichnung Mops/Boxer, alle Aktionen als Funktionen über die Bildnummer, `machen`, `starten`, `schritt`, `angeklickt`,
  `getroffen`, `einnicken`, `wecken`. Rassefremde Aktionen werden übergangen. Zufall über `zufallSetzen` austauschbar.
- `lib/hundeTakt.ts`: EIN Takt (100 ms) für alle Hunde; läuft nur, wenn mindestens einer im Bild ist, der Tab sichtbar
  ist und kein Zug läuft (`zugLaeuft`/`zugBeobachten`, M491/M525). Im Zug darf nur der Hund weiterrechnen, über dem der
  Zeiger gerade steht. Lebenszeichen, Datei-Ereignisse, `pixinotes:hund`, MutationObserver auf `data-theme`,
  `data-design`, `data-lesbar` (Farben neu) — nur bei echtem Wechsel: Die App setzt die Attribute im Zug bei jeder
  Bewegung mit gleichem Wert neu, das hätte jeden Hund je Mausbewegung neu gemalt (Prüfreihe m570 M2 fand 450 Malvorgänge
  bei zehn Hunden in einem Zug).
- `components/nodes/HundCard.tsx` (Chunk `HundCard-…`, ~25 KB): `HundFigur` (Canvas, Bühne in ganzen Vielfachen,
  Sprechblase), `beleben()` malt über `Uint32Array`/`putImageData` nur bei geänderten Pixeln und setzt
  `data-aktion/-schlaf/-blick/-ruht` nur bei Änderung; Blick über den gemeinsamen Zeiger aus M501 (`lib/pixiZeiger.ts`);
  `IntersectionObserver` + `visibilitychange` → `data-ruht`.
- CSS `src/styles/80-hunde.css`; Tokens `--hund-*` in `00-tokens.css` (hell/dunkel); `.hund-tools` in den fünf
  M421-Listen und in der `[data-fest]`-Liste.
- Registrierung: `types.ts` (`HundData`, `HundNode`), `lib/nodes.ts` (`makeHund`, `HUND_GROESSE`), `Board.tsx`
  (`KARTEN_LADER.hund`, fest beim Skalieren), `Dock.tsx`, `Icons.tsx` (`IHund`), `KartenSymbol`, `FocusSheet`,
  `Overview`, `VersionenDialog`, `Presenter.tsx`, `serialize.ts`, `serializeFormate.ts` (PNG-Standbild),
  `kiModule.ts`, `sicherGestalt.ts` (`name`, `rasse`), `sicher.ts` (unbekannte Rasse → Mops).
- Datenmodell: `{ type: 'hund', data: { rasse: 'mops'|'boxer', name?: string, schlafen?: boolean } }` — der Zustand
  der Animation wird nie gespeichert oder abgeglichen.
- `mcp/` unverändert; `kiModule.ts` (vom MCP-Server mitgebaut) liest den Typ als „Schmuck ohne Inhalt“.

## Prüfung
`m570` (A–O): Anlegen über ＋/Suche, rahmenlos, Canvas-Größen, ganze Vielfache; Fellfarben je Rasse; jede Aktion je
Rasse mit beschleunigter Uhr (bewegt sich, endet, Sprechblasen), rassefremde Aktion übergangen, 10 Minuten Zufall
(≥ 12 verschiedene, Pausen, kein Nickerchen ohne Option), Sabber; Blick in vier Richtungen und gemessene Pupillen;
Klick (Ecke ohne, Mitte mit Reaktion), Tipp; Einnicken nach 2 min, Schnarchblase, Option aus, Aufwachen; Takt ruht
außerhalb des Bildes und im verdeckten Tab, Malen nur bei Änderung; reduzierte Bewegung; Hell/Dunkel mit
Kontrasten; Skalieren scharf; Stand nur mit Optionen; Drucken mit PNG, Präsentation; zehn Hunde beim Ziehen;
Datei-Ereignisse; Start-Paket ohne Hund-Code. Alte Reihen m501, m550, m475, m397, m299, m491, m525, m535, m502.

## Messwerte
- Start-Paket (Skripte aus `index.html`, statisch gemessen): 2 050 955 B → 2 052 532 B (+1 577 B für Registrierung,
  Dock-Einträge, Symbol, Gestalt-Prüfung). Start-CSS: +2 991 B (Datei 80 und Tokens). Grenze aus M502: 2 065 000 B.
- Hund-Code nachgeladen: Chunk `HundCard-…` ≈ 25 KB, `pixiZeiger-…` (mit Pixi geteilt) 0,6 KB.
- Zehn Hunde, Karte im Zug (Prüfreihe M, 1440×900, Bildpunkt 1): Bildzeit Median 16,7 ms ohne und mit Hunden,
  90 %-Wert 16,7 / 16,7 ms; im Zug 0 Hund-Schritte, 0 Malvorgänge, 0 DOM-Einhängungen.
- Takt ohne Zug: etwa 10 Schritte je Sekunde und Hund im Bild, gemalt nur bei geänderten Pixeln (weniger Malvorgänge als
  Schritte); außerhalb des Bildes und im verdeckten Tab 0.

## Nebenbefund
Während eines Zugs meldet ein MutationObserver auf `<html>` (Filter `data-theme`, `data-design`, `data-lesbar`) etwa
eine Änderung je Mausbewegung, obwohl sich das Aussehen nicht ändert — welches der drei Attribute neu gesetzt wird, ist
nicht ermittelt (Kandidaten: `App.tsx` setzt `dataset.theme`/`design` in einem Effekt, `lib/anzeige.ts` `dataset.lesbar`). Für die
Hunde ist das abgefangen (Vergleich vor dem Umfärben); andere Beobachter dieser Attribute (z. B. `lib/lesbareSchrift.ts`,
`lib/designAttr.ts`) bekämen die Meldungen weiter — nicht in diesem Meilenstein geändert.

## Grenzen
- Effekte (Herzen, Z) können bei sehr schmalen Karten noch an den Rand stoßen; die 10 Zeilen Luft reichen für die
  Effekte der Büro-Fassung.
- Fehlermeldung → ratlos und „drei Datenbanken korrigiert“ → wuff gibt es nicht (siehe Tabelle).
- Die Eskalations-Edition (`wild.js`), Duette (`regie.js`) und der Fokus-Modus (`fokus.js`) des Originals sind nicht
  enthalten (eigene Dateien, im Original nicht Teil der Büro-Fassung).
