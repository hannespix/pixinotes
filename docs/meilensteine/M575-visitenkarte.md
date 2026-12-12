# M575 — Visitenkarte am Kontakt: fotografieren, lesen, schön zeigen
PR: #279 · Prüfreihe: `pruefungen/m575-visitenkarte.mjs` (Port 5575) · Datum: 2026-12-12

## Warum
Nutzerwunsch: „Könnte man beim Kontaktmodul auch eine Visitenkarte abfotografieren und anzeigen und diese dann per OCR
auslesen und dann die Informationen da reinmachen, aber auch die Visitenkarte irgendwie schick und schön da anzeigen?"

## Was
- **Anhängen** an eine Kontakt-Karte (Bedienung erst im Fokus, M421): Bild auf die Karte **ziehen**; Karte markieren →
  Bild-Symbol → **„Bild wählen …"**, **„Aus der Zwischenablage"**, am Finger **„Foto aufnehmen"** (Kamera über
  `capture="environment"`); im Karten-Fokus **Strg+V**. Ohne Visitenkarte wird ein Bild die Vorderseite, sonst die
  Rückseite; liegen beide da, ersetzt es die gezeigte Seite. Ein Bild, das schon auf dem Board liegt, wird über
  „als Kontakt" (Chip unter dem Bild, wenn sein erkannter Text Rufnummer oder E-Mail enthält) bzw. „Als Kontakt
  (Visitenkarte)" im Bildtext-Menü zu einem Kontakt mit Pfeil „Visitenkarte" (gibt es den Kontakt schon — gleiche
  E-Mail oder gleicher Name —, bekommt er die Visitenkarte und nur leere Felder werden gefüllt).
- **Lesen** auf dem Gerät (Texterkennung M452, deu+eng): Name, Funktion, Firma, Rufnummern mit Art (Dienstlich, Mobil,
  Fax), E-Mails, Anschrift, Webseite. **Nichts wird still überschrieben:** leere Felder werden gefüllt und 20 s leise
  markiert; wo etwas anderes steht, erscheint ein **Vorschlag** („Übernehmen"/„Dazunehmen", „Verwerfen", „Alle …");
  was keinem Feld sicher zuzuordnen ist (Leitspruch, Abteilung neben der Rolle, Öffnungszeiten), geht in eine leere
  Notiz bzw. als Vorschlag ans Ende. Die Übernahme ist **ein** Schritt im Verlauf (Strg+Z nimmt alle Felder zurück,
  das Bild bleibt; das nächste Strg+Z nimmt das Bild); der Hinweis unten nennt die Felder und hat „Rückgängig".
  Eine leere Karte verlässt nach der Übernahme das Formular und zeigt den Kontakt.
- **Mit KI genauer lesen** nur, wenn eine KI eingerichtet ist (M454, eigener Schlüssel oder Ollama), nie von selbst:
  im ⋯ der Bild-Seite, erst nach einer Rückfrage, die den Dienst nennt („Das Bild der Visitenkarte und der erkannte
  Text gehen an OpenAI …"). Die Antwort läuft durch dieselbe Zusammenführung (Vorschläge statt Überschreiben).
- **Zeigen:** Die Kontakt-Karte hat zwei Seiten — Daten und Visitenkarte. Das Bild-Symbol oder das kleine Bild unten
  an den Daten **dreht die Karte um** (0,5 s; mit „wenig Bewegung" sofort, ohne Drehung). Die Bild-Seite zeigt die
  Karte im eigenen Seitenverhältnis, flach mit 1-px-Rand, hell und dunkel aus Tokens; Klick (markiert) oder ⤢ öffnet
  die Bild-Lupe (M374). Werkzeuge der Bild-Seite: Kontaktdaten zeigen, Vorder-/Rückseite, Lupe, ⋯ (Zuschneiden und
  gerade richten mit dem Bild-Editor M395, Noch einmal lesen, Mit KI genauer lesen …, Erkannten Text kopieren,
  Rückseite hinzufügen/ersetzen, Vorderseite ersetzen, Bild herunterladen, entfernen).
- **Export:** HTML-Export, Druckansicht, „formatiert kopieren", Präsentation (alle über `nodeToHtml`) zeigen Vorder- und
  Rückseite unter den Daten. Die **vCard bleibt ohne Bild** (Adressbücher erwarten dort das Porträt, `foto`).
  Markdown unverändert.

## Wie (Architektur)
- **Datenfelder** an `KontaktData` (`types.ts`): `karteVorne`, `karteHinten` (data:image/jpeg), `karteText` (erkannter
  Rohtext, abgeleitet) und `karteTextFuer` (Fingerabdruck der Bilder, zu denen der Text gehört). Nicht `foto`.
- **Bild** (`lib/visitenkarteBild.ts`, nachgeladen): `visitenkarteVorbereiten(quelle, { zuschneiden })` lädt mit
  EXIF-Drehung (`createImageBitmap(…, { imageOrientation: 'from-image' })`), sucht die Karte im Foto (`kartenRahmen`:
  Fläche, die sich vom einheitlichen Rand abhebt; nichts geschnitten, wenn der Rand unruhig ist, die Fläche an einen
  Bildrand stößt oder Seitenverhältnis/Dichte nicht nach Karte aussehen), richtet schief Liegendes bis ±12° gerade
  (`schraeglage`, Projektionsprofil), verkleinert auf höchstens **1200 Punkte** an der langen Seite und speichert JPEG
  (Qualität 0,86 → 0,78 → 0,68, dann kleiner) unter **400 000 Zeichen** (`ZIEL_ZEICHEN`). Gemessen an den Musterkarten:
  43 000–56 000 Zeichen (rund 32–42 KB) bei sauberen Karten, 162 000 Zeichen (rund 120 KB) beim verrauschten Foto. Für die Erkennung eine eigene Fassung (`ocrFassung`: ~1800 Punkte, Graustufen,
  Kontrast gestreckt, helle Schrift auf dunklem Grund umgekehrt) — sie wird nicht gespeichert.
- **Erkennung** (`lib/ocrEngine.ts` `erkenneZeilen(bild, { verstreut })`): Zeilen mit Lage, Höhe (ohne Unterlängen) und
  Sicherheit; eine Zeile wird an großen Wortabständen (> 1,6 × Zeilenhöhe) in Spalten geteilt, damit „Lindenweg 12" und
  „T +49 …" nebeneinander nicht verschmelzen. Findet der erste Durchgang keinen Namen, holt ein zweiter mit
  „verstreutem Text" (Seitenaufteilung 11) übersehene Zeilen dazu (gesperrte Versalien neben dem Logo).
- **Lesen** (`lib/visitenkarteText.ts`, rein, ohne Store/DOM): `visitenkarteLesen(zeilen)` — Anschrift (PLZ Ort, Straße
  davor in derselben Spalte, Land), E-Mail, Web (auch ohne „www."), Rufnummern (libphonenumber über
  `lib/kontaktMuster.ts`; Art aus Kürzeln T/Tel./Fon/Telefon/Phone, M/Mobil/Mobile/Handy, F/Fax/Telefax, sonst Mobil
  an der Vorwahl 015x–017x), Name nach Punkten (Wortbild, Vornamenliste, Übereinstimmung mit der E-Mail-Adresse,
  Schriftgröße; Versalien → „Martin Weber"), Funktion (Rolle vor Abteilung, zweisprachig zwei Zeilen), Firma
  (Rechtsform/Behörde, Domain, Schriftgröße; Firmenzeile darüber in derselben Spalte wird angehängt). Gemeinsame
  Muster mit der Mail-Signatur (M457) liegen in `lib/kontaktMuster.ts`. `vkZusammenfuehren(alt, neu, unsicher)` →
  `{ patch, gefuellt, vorschlaege }`.
- **Ablauf** (`lib/visitenkarte.ts`, nachgeladen): `visitenkarteAnhaengen(boardId, id, quelle, seite)` — Bild vorbereiten,
  `canEmbed` prüfen, Bild als eigener Schritt (`schritt` = `pushHistory` bzw. `pushHistoryBoards` + `mutedHistory`),
  Erkennung, Rohtext per `runDerived` (kein Verlauf, kein Hochladen, M524), Übernahme als zweiter Schritt; dazu
  `visitenkarteNeuLesen`, `visitenkarteKi`, `vorschlagAnnehmen`, `visitenkarteEntfernen`, `bildAlsKontakt`. Daten von
  außen laufen durch `kontaktVonAussen`/`textVonAussen` (`lib/sicher.ts`). Prüfhaken `window.__pnVkLetzte` (Zeilen und
  Gelesenes, kein Bild).
- **Gerätezustand** (`lib/visitenkarteStand.ts`, klein, im Kontakt-Chunk): „wird gelesen", frisch gefüllte Felder,
  Vorschläge — je Karte, nicht gespeichert, nicht abgeglichen.
- **Oberfläche:** `components/nodes/KontaktCard.tsx` (zwei Seiten in einer Rasterzelle, `.kontakt-seiten.gedreht`,
  Ziehen/Einfügen), `components/nodes/KontaktVisitenkarte.tsx` (nachgeladen: `VkMenue`, `VkWerkzeug`, `VkHinweise`),
  Zuschneiden über `BILD_BEARBEITEN` mit `{ id, feld }` (`BildEditorHost.tsx`), Chips `BildTextChips.tsx`
  (`data-taste="bildtext-kontakt"`) und `BildTextMenue.tsx` (`bild-als-kontakt`). CSS in
  `src/styles/15-reiter-dock-toast.css` (Abschnitt M575), `.kontakt-tools` und `.vk-menue` in allen fünf Listen von
  `99-bedienung-im-fokus.css`.
- **Speicher und Abgleich:** Das Bild ist eine data-URL > 10 000 Zeichen und wird vom Speicher (M532) wie jedes große
  Feld in die IndexedDB ausgelagert; im localStorage steht `pixinotes-ablage:…`. Ins Konto, in Sicherungen und an
  andere Geräte geht das ganze Bild (keine Verweise). `lib/sicher.ts` (`karteEntschaerfen`) lässt an Kontakten nur
  `data:image/png|jpeg|gif|webp;base64` bis 1,5 MB durch, `lib/sicherGestalt.ts` kennt die vier Felder als Text.
- **KI und MCP:** `kiLesen` nennt „Kontakt (mit Visitenkarte als Bild)" — die Bilddaten gehen nie als Text an die KI
  oder an MCP. `edit_kontakt` ändert nur genannte Felder, die Visitenkarte bleibt. `mcp/` braucht nichts.
- **Start:** Nichts davon im Start-Bundle (m502: Start-JS 2 053 877 B, Grenze 2 065 000 B; vor dem Einmischen des
  Hauptzweigs 2 052 668 B). Ein Kontakt ohne Visitenkarte lädt nur `KontaktCard` + `visitenkarteStand`
  (0,6 KB); Bildbearbeitung, Lesen und Menüs kommen erst beim Anhängen bzw. Zeigen.

## Trefferquote (Messung)
Zehn erfundene Musterkarten (`pruefungen/daten/visitenkarten.mjs`), mit Chromium als Bild abgenommen, „Fotos" gedreht
auf einem Tisch mit Schatten, Unschärfe und Rauschen. **Echte Handyfotos gab es keine** — Licht, Perspektive (Trapez),
Spiegelungen, gewölbte Karten und echte Kameraunschärfe sind nicht gemessen. 1 = richtig, 0 = falsch/leer,
– = steht nicht auf der Karte.

| Layout | Name | Funktion | Firma | Anschrift | Web | Rufnummern | Art | E-Mail |
|---|---|---|---|---|---|---|---|---|
| hell, quer, zwei Spalten | 1 | 1 | 1 | 1 | 1 | 2/2 | 2/2 | 1 |
| dunkel, helle Schrift | 1 | 1 | 1 | **0** | 1 | 2/2 | 2/2 | 1 |
| Hochformat, zentriert | 1 | 1 | 1 | 1 | – | 2/2 | 2/2 | 1 |
| Logo-Fläche links | 1 | 1 | **0** | 1 | 1 | 2/2 | 2/2 | 1 |
| zweisprachig | 1 | 1 | 1 | 1 | 1 | 2/2 | 2/2 | 1 |
| Kürzel in einer Zeile (T/F/M/E/W) | 1 | 1 | 1 | 1 | 1 | 3/3 | 3/3 | 1 |
| Foto, 4° gedreht, Tisch | 1 | 1 | 1 | 1 | 1 | 2/2 | 2/2 | 1 |
| Foto, −7°, Holz, unscharf, Rauschen | 1 | 1 | 1 | 1 | 1 | 1/1 | 1/1 | 1 |
| minimal, Firma groß | 1 | 1 | 1 | – | 1 | 1/1 | 1/1 | 1 |
| Behörde, Name in Versalien, Postfach | 1 | 1 | 1 | 1 | 1 | 2/2 | 2/2 | 1 |

Gesamt 76 von 78 Feldern (97 %); die Prüfreihe misst sechs davon bei jedem Lauf (zuletzt 97,9 %) und verlangt ≥ 85 %
sowie für die sauberen Layouts Name, Firma, E-Mail und alle Rufnummern. Keine erfundene Rufnummer auf allen Karten.
Die beiden Fehler sind **Umlaute, die die Erkennung verliert**: „Am Sagewerk 3" statt „Am Sägewerk 3" (helle Schrift auf
Dunkel), „Bergquell Getranke AG" statt „Getränke AG" (weiße Schrift auf Grün) — die Felder sind gefüllt, nur ein
Buchstabe stimmt nicht. Erste Messung vor dem Feinschliff: 62 von 78; behoben wurden u. a. verschmolzene Spalten
(Straße in der Notiz), ein auf die Logo-Fläche geschnittenes Bild (nichts gelesen), „Felix Hartmann" als Firma,
„Name · Grafiker" in einem Feld und ein fehlender Name in gesperrten Versalien.

Zeit je Karte auf diesem Rechner 4–7 s (beim ersten Mal kommen rund 9 MB Sprachdaten aus `dist/ocr` dazu).

## Grenzen / offen
- Keine Perspektiv-Entzerrung (Trapez): Ein schräg von oben fotografiertes Kärtchen wird nur zugeschnitten und gedreht;
  „Zuschneiden und gerade richten" im ⋯ hilft von Hand. Kein automatisches Erkennen der Karte auf unruhigem Grund
  (dann wird nicht geschnitten).
- Umlaute auf farbigem Grund (siehe Messung); Schreibschrift, sehr kleine Schrift (< 7 pt bei 1200 Punkten),
  Karten mit mehreren Personen, nicht lateinische Schrift — nicht gemessen.
- Name ohne bekannten Vornamen, ohne E-Mail-Bezug und in gleicher Schriftgröße wie der Rest kann als Firma oder Notiz
  landen; dann hilft der Vorschlag/Stift.
- Die Rückseite wird mitgelesen, ihre Angaben laufen in dieselbe Zusammenführung (keine eigene Rückseiten-Logik).
- Kachel/weiter Zoom: Die Karte zeigt, was sie zuletzt zeigte (Daten oder Bild); keine eigene Kachel-Ansicht.
- Kamera nur über das Datei-Feld mit `capture` (der Browser fragt); kein Live-Sucher.
