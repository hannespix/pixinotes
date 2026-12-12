# M569 — Word-Dateien als Notiz bearbeiten, mit aktueller Word-Datei auf Abruf
PR: #272 · Prüfreihe: `pruefungen/m569-notiz-mit-word.mjs` · Datum: 2026-12-12

## Warum
Frage des Eigentümers: Lassen sich Word-Dateien so einbinden, dass man sie bearbeiten kann (nicht nur ansehen) und die
.docx von selbst aktuell bleibt? Zugesagt war „Weg A": Die Datei wird als Notiz bearbeitet, das Original bleibt als erste
Fassung erhalten, und PixiNotes sagt **vor** der ersten Änderung, was eine Notiz nicht tragen kann.

Bis hierher gab es nur „Als Notiz übernehmen" (M184): Die Datei-Karte wurde durch eine Notiz ersetzt, der Weg zurück zur
Word-Datei fehlte, das Original war danach nicht mehr an der Karte, und was der Leser fallen ließ (Links, Bilder,
Farben, verbundene Zellen, Kopfzeilen, Fußnoten …), fiel ohne ein Wort.

## Was
- Auf der Karte einer `.docx` steht (im Fokus der Karte) **Bearbeiten**. Trägt die Notiz alles, wird die Karte sofort
  zur Notiz – dieselbe Karte, dieselbe Stelle, dieselben Pfeile und Kommentare.
- Enthält die Datei mehr, als eine Notiz trägt, **fragt die Karte zuerst** und zählt in Alltagssprache auf, was nicht
  mitkommt („Kopf- und Fußzeilen", „Fußnoten (1)", „Kommentare am Rand (2)" …). **Trotzdem bearbeiten** oder
  **Abbrechen** – vorher ändert sich nichts.
- Die Notiz trägt oben eine schmale Kopfzeile mit dem Dateinamen. Dort: **Herunterladen** (die aktuelle Fassung als
  Word-Datei, unter dem Namen des Originals) und **Original** (was fehlt; „Original herunterladen" Byte für Byte;
  „Original wiederherstellen" macht aus der Karte wieder die Datei-Karte – Rückgängig holt die Notiz zurück).
- Jede Notiz lässt sich im ⋯-Menü → Weitergeben **Als Word-Datei (.docx)** herunterladen.
- „Als Notiz übernehmen" im ⋯-Menü einer Word-Datei geht jetzt denselben Weg (mit Frage, Original bleibt).
- **Für jede Notiz neu:** Schreiben zwei Geräte ohne Verbindung an verschiedenen Absätzen derselben Notiz, führt der
  Abgleich beides zusammen. Vorher gewann eine Fassung ganz, die Arbeit des anderen Geräts war ohne Hinweis weg.

### Was erhalten bleibt, was verloren geht
Erhalten (Word → Notiz → Word, mit unabhängigen Lesern gegengeprüft): Überschriften (Ebene 1–3, tiefere werden Ebene
3), Absätze, Aufzählungen, Nummerierungen (mit Startzahl) und Checklisten in Ebenen, Zitate, Quelltext, Tabellen
(verbundene Zellen, Kopfzeile, Zellfarbe, ungleiche Spaltenbreiten), Bilder im Fluss mit Bildunterschrift und Breite,
fett, kursiv, unterstrichen, durchgestrichen, Schrift- und Markierfarbe (auf die Palette der Notiz gerundet), Links,
Ausrichtung, Einzug, Seitenmaß, Ränder und Grundschrift des Originals.

Verloren – und auf der Karte **vorher** genannt: Kopf- und Fußzeilen (samt Seitenzahlen), Fußnoten/Endnoten,
Kommentare, nachverfolgte Änderungen (der Text bleibt im angenommenen Stand), Felder (Inhaltsverzeichnis, Datum,
Querverweise – ihr zuletzt gezeigter Text bleibt als gewöhnlicher Text), Textfelder und Formen, eingebettete Objekte
und Diagramme, Formeln, Bilder in nicht tragbaren Formaten (EMF/WMF) oder über dem Speicherbudget, Bilder in
Tabellenzellen, verschachtelte Tabellen, mehrspaltiger Satz, hoch-/tiefgestellter Text, abweichende Schriftarten
einzelner Stellen, Stift-Anmerkungen auf den Seiten der Datei-Karte (bleiben am Original).

Stillschweigend verloren (nicht genannt, weil es den Inhalt nicht ändert): Formatvorlagen als solche (die Wirkung
Überschrift/Liste bleibt), Seitenumbrüche, Abstände vor/nach Absätzen, Silbentrennung, Dokument-Eigenschaften.

## Wie (Architektur)
### Datenmodell – eine Karte, zwei Dinge
- Die Word-Notiz ist eine **gewöhnliche Notiz** (`type: 'note'`) mit dem Zusatzfeld `data.word`
  (`WordBezug` in `src/types.ts`: `name`, `size`, `mime?`, `verluste?` als Kennwörter, `layout?` Seitenmaß/Ränder/
  Grundschrift, `ref?`/`titel?` der früheren Datei-Karte). Erkennung überall über `wordVon(n)` (`lib/wordBezug.ts`,
  im Start-Paket, winzig). Alles, was Notizen können (Rückgängig, Suche, Fokus, gemeinsames Tippen, MCP, Abgleich je
  Feld), gilt ohne einen Sonderweg.
- Umgewandelt wird **an Ort und Stelle**: neue Store-Aktion `karteErsetzen(id, bauen)` (`store/karten.ts`) – ein
  Rückgängig-Schritt, Kennung bleibt, also bleiben Pfeile, Kommentare, Gruppen und der Ablage-Platz.
- **Das Original** bleibt unverändert der Anhang der Karte: Ablage-Platz `file:<Karten-Id>` in der IndexedDB, im
  Konto `datei-<Karten-Id>`. Dafür zählt die Word-Notiz überall als „Karte mit Anhang": `anhangKarte`
  (`lib/syncFolder.ts` → Konto, Ordner-Beipack, Sicherung, Teilen-Link), `anhaengeMitnehmen` (`store/karten.ts`,
  Kopieren/Duplizieren), `anhaenge` (`lib/boardVersionen.ts`), das Aufräumen verwaister Dateien (`App.tsx`). Das
  Original ist damit genau so sicher wie der Inhalt jeder Datei-Karte und reist **einmal** (es ändert sich nie).
- **Die aktuelle Word-Datei wird nicht gespeichert, sondern abgeleitet** – bei jedem Herunterladen frisch aus den
  Blöcken der Notiz (`wordAktuell(id)` in `lib/wordNotiz.ts`, nimmt den Stand des offenen Editors, sonst den des
  Stores). Das ist die Abweichung von der Formulierung „es entsteht eine aktuelle .docx an der Karte" und die
  eigentliche Entwurfsentscheidung:
  - Eine gespeicherte abgeleitete Datei müsste jedes Gerät nach jeder Änderung neu schreiben und hochladen. Zwei
    Geräte, die denselben Text bekommen, schrieben beide – das ist genau die Sorte Kreisel, gegen die M524 gebaut
    wurde. Dazu käme je Tastendruck-Pause ein Upload von der Größe des Dokuments samt Bildern.
  - Abgeleitet gibt es nichts, was zwei Geräte verschieden schreiben könnten: Der Schreiber ist **bestimmt**
    (`lib/wordSchreiben.ts`: ZIP ungepackt, festes Datum 1980-01-01, feste Reihenfolge der Teile, Beziehungen und
    Bilder zählen in der Reihenfolge ihres Auftretens, keine Zufallskennung, keine Uhr, keine Gerätesprache). Derselbe
    Notiz-Stand ergibt auf jedem Gerät dieselben Bytes. Abgleich, Sicherung und MCP sehen den Text der Notiz – also
    immer den aktuellen Stand.
  - „Automatisch speichern" heißt damit: Karte und Konto, wie bei jeder Notiz. Eine Datei auf der Festplatte entsteht
    erst mit dem Herunterladen.
- Nichts Neues im localStorage (M532): `data.word` ist ein kleines Objekt, das Original liegt in der IndexedDB. Der
  Ablage-Platz `file:<id>` ist der der Datei-Karten und wird von deren Aufräumen verschont, solange die Karte lebt;
  ein Eintrag in `genannt()` (M538, ausgelagerte data-URLs) ist nicht nötig, weil kein neuer Verweis-Ort entsteht.
- Gestalt von außen (M522): `note.felder.word: 'objektOpt'` in `lib/sicherGestalt.ts`.

### Lesen, Prüfen, Schreiben (alles nachgeladen)
- `lib/wordLesen.ts` (~19 KB): `wordLesen(buf)` → `{ blocks, verluste, layout, bildZeichen }`. Liest direkt in Blöcke
  (der ältere Weg `lib/docx.ts` über HTML bleibt für die Vorschau-Suche) und ist das Gegenstück zum Schreiber: Was der
  schreibt, liest dieser wieder genauso. Meldet als Kennwort, was er nicht tragen kann (`kopf`, `fussnoten:n`,
  `kommentare:n`, `aenderungen`, `felder`, `textfelder`, `objekte`, `formeln`, `bilder:n`, `zellbilder:n`, `tabellen`,
  `spalten`, `hochtief`, `schrift`).
- `lib/wordSchreiben.ts` (~18 KB): `docxAusBloecken(bloecke, layout)` → `Uint8Array`.
- `lib/wordNotiz.ts` (~5 KB): `wordBearbeitenStarten(id)` → `'fertig' | 'frage' | 'fehler'`, `wordTrotzdem`,
  `wordFrageSchliessen`, `wordHerunterladen`, `originalHerunterladen` (Ablage, sonst Konto),
  `originalWiederherstellen`. Ergänzt zwei Verluste, die nur die App kennt: `bildergross:n` (Bilder über dem
  Einbett-Budget) und `anmerkungen:n` (Stift-Striche auf den Seiten).
- `lib/wordVerlust.ts`: Kennwort → Satz in Alltagssprache (Oberfläche deutsch, englisch über `sprache/en.json`).
- Oberfläche: `components/nodes/WordFrage.tsx` (Knopf und Frage in der Datei-Karte), `components/nodes/WordKopf.tsx`
  (Kopfzeile der Notiz); Stile in `styles/32-dialoge-pdf.css`; `.word-bearbeiten` und `.word-kopf-knoepfe` stehen in
  allen fünf Listen von `styles/99-bedienung-im-fokus.css` (die Knöpfe bleiben stehen, solange „Original" offen ist).
  Farben nur aus vorhandenen Token.
- `lib/textNotiz.ts`: der docx-Zweig von „Als Notiz übernehmen" ruft `wordBearbeitenStarten`.
- `werkzeug/sprache-ernten.mjs`: `wordLesen.ts`/`wordSchreiben.ts` ausgenommen (nur technische Zeichenketten).

### Zusammenführen bei gleichzeitigem Bearbeiten
`lib/syncMerge.ts` → `absaetzeMischen` (aus `karteFeldweise`): Haben beide Seiten den Text einer Notiz geändert, wird
`data.blocks` nicht mehr als EIN Feld entschieden, sondern je Absatz (Block der obersten Ebene, mit Kennung): nur
drüben geändert → von drüben; nur hier → von hier; derselbe Absatz auf beiden → hiesig (zählt als Konflikt); neue
Absätze beider Seiten bleiben; Bearbeiten schlägt Löschen; die Reihenfolge führt die Seite, die umgestellt hat. Der
leere Absatz am Ende, den jedes Gerät beim Tippen anlegt, bleibt einer. Verglichen wird mit `kanonText` (M524). Gilt
für Konto, Ordner/WebDAV und Gäste (alle über `dreiWegeMerge`). Live im Team läuft weiter über Yjs (M477).

### Kein Kreisel – wie belegt
Prüfreihe m569 mit nachgebautem Konto (Gerüst aus m524) und zwei Geräten:
- H2/H10: Das Original wird genau **einmal** hochgeladen und nie ersetzt.
- H5/H9, I4: Beide Geräte errechnen aus demselben Stand **Byte für Byte dieselbe** Word-Datei.
- H6, I6: Nach dem Einarbeiten 9 s bzw. 8 s ohne ein einziges Schreiben am Konto; Herunterladen auf beiden Geräten
  löst kein Schreiben aus.
- C: Word → Notiz → Word → Notiz bleibt stehen; zwei Downloads ohne Änderung sind Byte für Byte gleich.

## Messwerte
- Start-Paket (JS, roh): 2 048 387 B → 2 050 955 B (+2 568 B; Grenze 2 065 000 B). Nachgeladen: wordLesen 19,3 KB,
  wordSchreiben 17,7 KB, wordNotiz 5,4 KB, WordKopf 2,4 KB, WordFrage 1,9 KB, wordVerlust 1,2 KB.
- Prüfreihe m569: 87 von 87 Prüfpunkten grün (Abschnitte A–M; zwei Geräte am nachgebauten Konto in H und I).
- Ältere Reihen auf diesem Stand: `werkzeug/alle-pruefungen.mjs --geaendert` 79 von 80 Dateien grün (2590 Prüfpunkte
  grün, 1 rot: m315 A4, schon auf dem Hauptzweig rot – `backdrop-filter` im Agency-Design, nicht von hier; m299 fiel
  im ersten Lauf an zwei zu langen Texten dieser Änderung auf, sie sind gekürzt). Dazu Abgleich-Reihen einzeln:
  m477, m487, m532, m533, m538 (a–c), m269, m502, m373, m377, m378, m380 → 13 von 13 grün (421 Prüfpunkte); auf dem
  letzten Build noch einmal m299, m337, m381, m397, m524, m472, m475, m483, m502, m406, m332 → 11 von 11 (299).
- Womit die erzeugten Dateien geprüft wurden: (1) eigenes Entpacken in Node in der Prüfreihe (ZIP-Verzeichnis,
  wohlgeformtes XML, Pflicht-Teile und Beziehungen nach OPC, Text je Absatz), (2) python-docx 1.2.0 (öffnet, Absätze,
  Tabellen, Bilder), (3) LibreOffice (wandelt in Text und PDF; das PDF wurde angesehen), (4) docx-preview (die Vorschau
  der App nach „Original wiederherstellen"). **Echtes Microsoft Word stand nicht zur Verfügung** – dass Word die
  Dateien ohne Reparatur-Hinweis öffnet, ist damit wahrscheinlich, aber nicht belegt.

## Grenzen / offen
- **Derselbe Absatz auf zwei Geräten ohne Verbindung geändert:** Für diesen Absatz gilt eine Fassung (die des
  Geräts, das zusammenführt); das Gerät sagt es nur, wenn der Abgleich ohnehin einen Hinweis zeigt. Eine Tabelle ist
  EIN Absatz. Zeichenweises Mischen gibt es nur live im Team (Yjs).
- **Geräte mit einer älteren Fassung der App am selben Konto:** Sie zeigen die Word-Notiz als gewöhnliche Notiz
  (der Text bleibt, `data.word` bleibt beim Bearbeiten stehen), kennen sie aber nicht als Karte mit Anhang. Schreibt
  so ein Gerät ins Konto, räumt es `datei-<id>` dort als verwaist ab (`kontoSync.ts`, Schritt „verwaiste weg"); das
  Gerät mit der neuen Fassung, auf dem das Original liegt, reicht es beim nächsten Schreiben nach (M529). Verloren
  geht dabei nichts, solange das Original auf einem Gerät liegt – aber bis alle Geräte neu geladen sind, kann das
  Original im Konto zeitweise fehlen („Das Original liegt nicht auf diesem Gerät …"). Nicht gemessen, aus dem Code
  gelesen. Abhilfe: die anderen Geräte einmal neu laden; eine Versions-Schranke im Abgleich gibt es nicht.
- **Keine Datei auf der Festplatte:** Die Word-Datei entsteht beim Herunterladen. Ein Ordner-Abgleich legt das
  Original in den Beipack, nicht die aktuelle Fassung als `.docx` neben die Board-Datei.
- **Team-Ordner-Spiegel** (`pixinotes-anlagen/`, `ref`): zeigt weiter das Original; die aktuelle Fassung wird dort
  nicht nachgeführt.
- **MCP** sieht den Text der Notiz (aktuell), nicht die Word-Datei als Bytes. `mcp/` ist unverändert – die Edge
  Function muss nicht neu ausgerollt werden.
- Farben werden auf die Palette der Notiz gerundet, Überschriften ab Ebene 4 werden Ebene 3, Schriftarten einzelner
  Stellen gehen verloren (genannt). Wer ein Dokument mit festem Layout (Briefkopf, Formular) weitergeben muss, bleibt
  beim Original – die Karte sagt das vorher.
- Bilder über dem Einbett-Budget der Notiz kommen nicht mit (genannt als „Bilder, die zu groß sind").
- `.doc` (altes Format) und `.odt` sind nicht abgedeckt.
- Die Verlust-Liste nennt Arten, keine Stellen im Dokument.
