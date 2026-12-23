# M612 — Nachtlauf wieder grün: Live-Kanal meldet jedes Schreiben, ein Tipp öffnet nur die Karte, die Tabelle verliert kein Zeichen
PR: siehe Merge-Titel „… (M612)" · Prüfreihen: `m373`, `m390`, `m465`, `m468`, `m501`, `m519`, `m520`, `m532`, `m545`, `m569`,
`m575`, `m591`, `m609` (keine eigene Reihe – jede Änderung wird dort geprüft, wo sie hingehört) · Datum: 2026-12-23

## Warum
Der Nachtlauf (M468) war elf Reihen rot (Issue „Nachtlauf rot"). Zwei davon zeigten echte Fehler der App, ein dritter kam
beim Nachlaufen dazu (m520); der Rest waren veraltete oder ungenaue Erwartungen.

## Was der Nutzer merkt
- **Gäste sehen Ideen wieder binnen Sekunden.** Änderte ein Gast etwas, während beim Besitzer gerade Eigenes offen war,
  kam dessen Änderung erst nach bis zu 20 s beim Gast an.
- **Am Telefon öffnet der Tipp auf eine verkleinerte E-Mail-Karte nur die Karte.** Traf er dabei einen Anhang,
  „Antworten" oder eine Frist, wurde die Datei gleich mit geladen bzw. das Mail-Programm sprang an.
- **In der Rechen-Tabelle geht beim schnellen Lostippen kein Zeichen verloren.** Auf einem langsamen Gerät wurde aus
  „=B2+B3" ein „B2+B3".

## Je Reihe: Ursache und Lösung
| Reihe | Ursache | Lösung |
|---|---|---|
| m373 G2 | **App.** `checkKontoRemote` → `einarbeiten` schreibt über `kontoWeg().schreiben` selbst ins Konto, meldete es dem Live-Kanal aber nicht; das Merkzeichen „ungesichert" war danach weg. Gemessen: 15,9–19,3 s (4 von 6 Runden), seither 3,4–3,9 s | `geschriebenMelden()` in `lib/kontoSync.ts`, gerufen von `kontoWrite` **und** `kontoWeg().schreiben`. Grenze der Reihe geschärft: 11 → 8 s |
| m519 H | **App und Reihe.** (a) Der Tipp, der die Karte öffnet, lief beim Anhang mit (`blob:`-Download) – örtlich traf die Reihe den Anhang je nach Kamerafahrt selten, auf dem GitHub-Rechner fast immer. (b) Der zweite Tipp ging erst hinaus, wenn die Seite den ersten verarbeitet hatte; auf dem langsamen Rechner lagen so über 500 ms dazwischen, die Schonfrist (M521) war zu Recht um. (c) Der erste Tipp kam dort, bevor die Kamera stand, traf das Kästchen der Notiz und setzte – mit Absicht so – den Haken | (a) `onTippVorab` in `Board.tsx` + `data-tipp-oeffnet`; (b) zweiter Tipp nach der Uhr, Abstand am `timeStamp` des Ereignisses gemessen (dieselbe Uhr wie die App); (c) erst tippen, wenn das Board steht, dazu je Karte zwei Stellen in groß. Neu: gezielter Tipp auf Anhang, Antworten, Frist |
| m569 H6/H10/I5, m575 H3/H4 | Folge von M611: Große Inhalte liegen als `inhalt-…` im Dateispeicher, im Board steht ein Verweis | siehe unten |
| m465 A5 | fester Termin 15.12.2026 war vorbei; überfällige Fristen bekommen absichtlich keinen Chip | Frist = 15. des übernächsten Monats |
| m390 | Reihe lädt Module in Node; die lesen seit kurzem `location` | `location` nachgestellt (dasselbe Objekt wie `window.location`) |
| m545 D | Beim Umschalten auf „Nur Inhalt" steht oben rund 2,4 s der Hinweis „Bedienung einblenden F" (M426); die Messung nahm ihn als oberen Rand des Inhalts mit (dy −36). Kein Sprung der App | warten, bis der Hinweis da war **und** weg ist; beides ist jetzt selbst ein Prüfpunkt |
| m532 | Ein Wort aus 560 000 „x": Chromium 149 (GitHub-Rechner) rechnet am Umbruch quadratisch lange (20 000 Zeichen 2,5 s, 80 000 Zeichen 19 s), Chromium 159 nicht. Reproduziert mit 149 | gleich viel Text in Wörtern |
| m591 F3/K3 | Die Bubbles rechnen nach der Uhr (M496). Braucht ein Bild auf dem GitHub-Rechner 90 ms, holt das nächste alles nach: kein Zwischenbild, an dem „weich" messbar wäre | `bildUhr`: für die Seite vergehen je Bild genau 1/60 s; K3 misst den „alten Ort" unmittelbar vor dem Platzen (beim Auswählen rückt und wächst die Blase noch) |
| m501 I2 | Sagt Pixi etwas zu einer Nachbarkarte (M590, zufälliger Takt), misst die Sprechblase einmal je Satz im nächsten Bild ihre Lage (M594). Fiel das in die 1,5 s Ruhe, zählte die Reihe ein Bild. Gezeigt am Aufrufer auf dem GitHub-Rechner (`blaseEinpasser.planen` ← `sagen` ← `reagieren`, 1 von 8 Läufen) | Sätze mitzählen: erlaubt ist höchstens ein Bild je Satz (und nie mehr als zwei); eine Dauerschleife käme auf Dutzende |
| m609 A6 | Auf dem GitHub-Rechner glättet Chromium Schrift über Farb-Teilpunkte; die orangen Säume der Buchstaben unter dem Strich zählten als „rot" ([3, 4.3] statt [0.9, 2.9]). Die Bildpunkte des Strichs sind auf beiden Rechnern dieselben | nur das Rot des Strichs zählen (Grün und Blau gleich weit unten); Grenzen unverändert |
| m520 D2 (kein Teil der elf, auf GitHub aber immer wieder rot) | **App.** Die Zelle markierte ihren Inhalt erst ein Bild nach dem Öffnen (`requestAnimationFrame`); stand da schon das erste getippte Zeichen, überschrieb es das zweite | `SheetCard.tsx`: markieren im `useLayoutEffect` beim Öffnen. Neu D2b mit künstlich spätem Bild (vorher rot) |
| m273 T5a (Wackler) | 600 ms feste Pause vor dem Blick in den verzögert geschriebenen Speicher | auf den Eintrag warten |
| m387 C8 (Wackler) | Breite mitten im weichen Übergang gemessen (`.fz-heim`, 160 ms; 1170 von 1247 Punkten) | warten, bis beide stehen |
| m573 B6 (Wackler) | Nach dem Bellen fing der Mops von sich aus etwas Neues an, am Ende stand dessen Wort in der Blase | jede Sprechblase der 4,5 s zählt, wie bei den Aktionen |

## Geänderte Erwartungen, begründet
- **m569:** vorher „genau ein Objekt im Dateispeicher". Jetzt: `datei-<Karte>` genau einmal hochgeladen; daneben höchstens
  ein `inhalt-…`, und nur, wenn es Byte für Byte das Original enthält und unter dessen Kennung liegt. Eine errechnete
  Word-Datei – darum geht es dort – fiele weiter auf.
- **m575:** vorher „das Bild steht im Board-Stand". Jetzt wird der Konto-Stand als Ganzes gelesen
  (`pruefungen/konto-stand.mjs`: jeder Verweis durch sein Objekt ersetzt); verlangt sind Zeichen für Zeichen dasselbe Bild
  und kein Verweis ohne Objekt.
- **m591:** F3 verlangt fest ≥ 60 ms Bild-Zeit mit Zwischenbildern statt einer Grenze, die sich nach der Bildrate richtete.
- **m501, m609:** siehe Tabelle.

## Wie (Architektur)
- `Board.tsx` `onTippVorab` (`onClickCapture` der Fläche): Liegt ein Tipp auf einem Knopf in einem Bereich mit
  `data-tipp-oeffnet` und ist keine Karte offen, bekommt ihn `onNodeClick`; öffnet das die Karte, endet das Ereignis dort.
  Markiert sind Anhänge und Knopfzeilen der E-Mail-Karte und `DueChips`. Verweise fängt weiter M519 ab.
- `werkzeug/fehler-kurz.mjs`: Bricht eine Reihe ab, nennt der Bericht Meldung, worauf gewartet wurde, die Zeile mit
  Quelltext und den letzten Prüfpunkt (vorher nur `name: 'TimeoutError'`). Volle Ausgaben roter Läufe: Artefakt
  `nachtlauf-rot/` (`--ablage`).
- `--zeitreise N` (`werkzeug/zeitreise-haken.mjs`, Eingabe `zeitreise` im Workflow): „heute" in N Tagen, in Node und in
  jeder Seite – findet Termine, die ablaufen.
- Workflow: Läufe auf anderem Zweig, mit Auswahl oder Zeitreise fassen das Issue nicht an.

## Feste Termine
Geprüft mit `--zeitreise 10` (2. Januar 2027, 52 Reihen) und `--zeitreise 60` (21. Februar 2027, 111 Reihen, in denen
ein Datum oder „heute"/„morgen" vorkommt). Abgelaufen wäre am 1. Januar **m520 G2**: Der Reiter einer Sitzung zeigt die
Jahreszahl, sobald sie nicht im laufenden Jahr liegt – die Daten stehen jetzt im laufenden Jahr. Sonst nichts; `m463 C6`
ist auf Zeitreise rot, weil der dort gestartete MCP-Server die echte Uhr hat.

## Grenzen / offen
- **Doppelt hochgeladenes Original (m569):** Eine frisch abgelegte kleine Datei trägt ihr Original zunächst in der Karte;
  schreibt das Gerät genau dann, liegt es als `inhalt-…` im Dateispeicher, nach der Umwandlung in eine Notiz noch einmal
  als `datei-…`. Vor M611 reiste es ebenso doppelt (im Board). Beim ersten Hochladen ist die Umwandlung noch nicht bekannt,
  und das zweite Gerät braucht `datei-…`; gelöscht wird nichts, weil ein älterer Stand noch darauf verweisen kann. Es
  bleibt ein kleines verwaistes Objekt.
- **Wackler** (erst beim zweiten Mal grün: m496, m514, m525, m537, m590, m596) sind nicht angefasst – ohne
  belegte Ursache wäre das nur Lockern. Mit `nachtlauf-rot/` liegt künftig ihre volle Ausgabe vor.
