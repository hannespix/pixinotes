# M549 — Inhalte von PDFs und Dokumenten in der Suche
PR: #… · Prüfreihe: `pruefungen/m549-dokumente-suche.mjs` (Port 5549) · Datum: 2026-11-30

> Nummer vom Orchestrator vergeben; `M549-agency-marke.md` trägt dieselbe Nummer (Wortmarke Agency). Die
> Prüfreihe `m549-agency-marke.mjs` gibt es seit M561 nicht mehr — `m549-dokumente-suche.mjs` ist die einzige m549-Reihe.

## Warum
Wunsch des Besitzers: „kann man die inhalte von pdfs etc auch durchsuchbar machen? dass man die inhalte (vielleicht
optional?) in der global suche auch angezeigt bekommt?" Bisher fand Strg+K von einer Datei-Karte nur Name und Titel;
die Textebene der PDF las nur die KI (M269), und das je Anfrage neu.

## Was
- **Strg+K findet Wörter im Inhalt** von PDFs (Textebene), Word-Dokumenten (.docx), Excel-Mappen (.xlsx) und
  Text-Dateien (txt, md, csv … — alles, was `vorschauArt` als `text` erkennt) — mit Faltung (Umlaute, ß, M534),
  einem Tippfehler je Wort und Wörtern in beliebiger Folge wie die übrige Suche.
- Der Treffer zeigt Datei, Board, Alter und einen **Ausschnitt mit markiertem Suchwort** samt Marke **„Seite n"**
  (PDF, Word) bzw. „Im Dokument" (Text, Excel). Ein Klick **öffnet das Board und die Karte aufgeklappt auf dieser
  Seite**; eine schon offene Karte blättert dorthin.
- **Gescannte PDFs** ohne Textebene: Die Suche nennt sie in einer Zeile unter den Treffern („1 gescannte PDF ohne
  Textebene – ihr Inhalt wird nicht durchsucht: …"), ihr Treffer nach Namen trägt die Marke „gescannt, kein Text".
- **Einstellung** Einstellungen → Dienste → „Inhalte von Dokumenten" → „Inhalte von Dokumenten durchsuchen",
  **Vorgabe an** (wer Strg+K benutzt, erwartet, dass ein Wort aus der eingefügten PDF gefunden wird; es bleibt alles
  auf dem Gerät und kostet nur Leerlauf). **Aus** = nichts wird mehr ausgelesen, der abgelegte Text wird gelöscht,
  die Suche zeigt keine Inhalts-Treffer.

## Wie (Architektur)
- `src/lib/dokumentSucheStand.ts` (klein; mit der Suche geladen, nicht im Start-JS): Einstellung
  (`localStorage['pixinotes-dokumentsuche']` = `an`/`aus`, `dokumentSucheAn`, `setDokumentSucheAn`,
  `useDokumentSucheAn`), Arbeitsspeicher `DOK` (`texte`: Karten-Kennung → `DokumentText`, `falt`: gefalteter
  Gesamttext je Karte, einmal gebildet), `dokumentArt(n)`, `dokumentFingerabdruck(n)` (wie `bildFingerabdruck`:
  Stichproben-Streuwert der data-URL, sonst Größe + Name), `dokumentText(n)` (nur bei passendem Fingerabdruck und
  eingeschalteter Einstellung), `useDokumentTexteStand()` (die offene Suche baut ihren Index neu, sobald ein Text da ist).
- `src/lib/dokumentSuche.ts` (nachgeladen, App.tsx startet es wie den Bildtext nach `BILDTEXT_NACH_MS + 500`, außerhalb
  des Zugs): eigene IndexedDB **`pixinotes-dokumenttext`**, Store `texte`, Schlüssel = Karten-Kennung, Wert
  `{ fp, seiten[], nummern, gescannt?, fehler?, gekuerzt?, am }`. `dokumentTexteLaden()` holt alles einmal je Sitzung
  (die Suche ruft es beim ersten Öffnen); `dokumentSucheStarten()` plant im Leerlauf (`requestIdleCallback`), nicht im
  verdeckten Tab, nicht im Zug (`zugLaeuft`), ein Dokument nach dem anderen, das offene Board zuerst; nach einem
  Abgleich (`pixinotes:dateien-da`) neu. Gelesen wird nur, was auf dem Gerät liegt (`loadFile` oder eingebettete
  data-URL) — große Anhänge, die erst beim Öffnen aus dem Konto kommen (M329), werden dafür nicht geladen.
  Aufräumen 30 s nach dem Start: Texte von Karten, die es nicht mehr gibt. `dokumentTexteLoeschen()` beim Ausschalten.
- `src/lib/dokumentTextLesen.ts` (nachgeladen, nur wenn ein Dokument wartet): `dokumentLesen(blob, art)`. PDF über den
  gemeinsamen pdf.js-Worker (`getPdfjs` aus `lib/pdf.ts`, jetzt exportiert), Zeilen nach `hasEOL`; alle Seiten leer
  → `gescannt`. Word über DOMParser auf `word/document.xml` mit den **Seitenregeln von docx-preview**
  (`splitBySection`: „Seitenumbruch oberhalb", erster Lauf mit `w:br type=page` oder `w:lastRenderedPageBreak` je
  Absatz teilt) — so stimmt „Seite 2" mit der Seite der Word-Karte (M337) überein. Excel über `leseXlsx` (Werte, keine
  Formeln). **Grenzen:** `MAX_SEITEN` 300, `MAX_ZEICHEN` 250 000 je Dokument (darüber `gekuerzt`).
- `SearchOverlay.tsx`: Eintrag je Karte trägt `dok`; der gefaltete Inhalt hängt hinten am Such-Text (ein Index).
  Steht keines der Wörter in Name/Titel/Board/Bildtext, ist es ein Inhalts-Treffer: `dokFund` sucht die Seite (erst
  alle Wörter auf einer Seite, sonst die erste mit einem Wort; Seiten gefaltet in einer `WeakMap` je Text gemerkt) und
  die Fundstelle (genau, sonst über die uFuzzy-`ranges` bei Tippfehlern). Klick: `pdfAufklappen` + `seiteMerken`
  (Geräte-Ansicht wie ein Klick auf „Aufklappen"), `focusNode`, dann `DOKUMENT_BEFEHL` `{ was: 'aufschlagen', zu }`.
- `pdfSeiten.ts`/`FileCard.tsx`: neuer Befehl `'aufschlagen'` — die Karte klappt auf (gemerkt), eine offene Seite
  blättert nur, wenn ihre Seitenzahl schon bekannt ist (sonst gilt die gemerkte Seite; vorher begrenzte das Blättern
  einer eben aufgeklappten Seite auf Seite 1).

**Warum je Gerät und nicht mit dem Board-Stand:** Der Text eines Dokuments ist schnell hunderttausende Zeichen groß.
Im Board-Stand ließe er den localStorage-Stand platzen (M532) und machte jede Board-Zeile im Konto um so viel größer —
bei jedem Abgleich Verkehr (M524/M529). Er ist jederzeit aus der Datei neu zu gewinnen; jedes Gerät, das die Datei
hat, liest sie selbst (beim Bildtext reist der Text mit, weil er klein ist und die Erkennung teuer).

## Prüfreihe
A Auslesen im Leerlauf, Leser nicht im Start · B Finden (Seite 2, Ausschnitt, Markierung, ohne Umlaut, Tippfehler,
Wortfolge, Word Seite 2, Text-Datei, Name ohne Marke, Fuß) · D gescannte PDF · C Klick öffnet auf Seite 2, offene
Karte blättert · F nichts im localStorage-Stand · E Neuladen: Treffer sofort, Leser und pdf.js werden nicht geladen ·
G Einstellung aus (Ablage leer, kein Treffer) und wieder an · H 30 Dokumente × 250 000 Zeichen (gemessen: erstes
Öffnen bis Treffer ~0,2 s, je Eingabe 20–80 ms) · I Hilfe. Gegen den Stand davor rot (A2–B8, B10, D, dann Abbruch in C).

## Grenzen / offen
- **Keine Texterkennung für Scans** — gescannte PDFs werden nur genannt. Die vorhandene Bild-Erkennung (M452,
  tesseract) je Seite laufen zu lassen, wäre teuer (je Seite Sekunden, ~8 MB Engine) und gehört in einen eigenen
  Meilenstein.
- Dateien, die nur im Konto oder Team-Ordner liegen, werden erst durchsuchbar, wenn sie auf dem Gerät sind (Karte
  einmal geöffnet bzw. Abgleich); kein Herunterladen nur fürs Durchsuchen.
- Word-Seiten folgen den gespeicherten Seitenmarken; ein Dokument ohne Umbrüche ist eine lange Seite (wie in der Karte).
- Excel und Text-Dateien haben keine Seiten; der Klick springt zur Karte. Andere Formate (pptx, odt, rtf) nicht.
- Geteilte Boards (Gast, nur lesen) werden mit ausgelesen — der Text bleibt auf dem Gerät, wie ein Blick in die Vorschau.
