# M607 — Board als PDF: ein Dokument, je Rahmen oder je Karte
PR: #310 · Prüfreihe: `pruefungen/m607-board-pdf.mjs` (Port 5607) · Datum: 2026-12-14

## Warum
Wunsch des Besitzers: „PDF-Export eines ganzen Boards anbieten. Entweder jedes Modul/Card als extra Datei (in ZIP) oder
eine große PDF-Datei mit allen Modulen des Boards, oder per Inhaltsrahmen je eine Datei.“ Bisher gab es nur
„Als Bild exportieren“ (M300): ein Bild der Fläche, auch als PDF – Text darin ist nicht durchsuchbar, lange Notizen,
Tabellen und PDF-Anhänge fehlen.

## Was
- Dock ⋯ → **„Board als PDF …“** öffnet einen Dialog (kein neuer Dauerknopf) mit drei Aufteilungen:
  1. **Ein Dokument (empfohlen, vorausgewählt):** Deckblatt (Name, Datum, „n Rahmen · n Karten“, Gesamtbild),
     Inhaltsverzeichnis mit Seitenzahlen und Sprüngen, PDF-Lesezeichen (Inhalt, je Rahmen, je Karte). Je Rahmen ein
     Kapitel: scharfes Bild des Rahmens, danach je Karte der volle Inhalt als echter Text. Karten außerhalb von Rahmen
     im Kapitel „Weitere Karten“ am Ende. Rahmen in der Reihenfolge der Rahmen-Reise (Pfeile zwischen Rahmen, M514/M530),
     Karten in Lesefolge (`lib/kartenFolge.ts`).
  2. **Je Rahmen eine PDF** in einer ZIP-Datei (Dateiname = Nummer + Rahmentitel), dazu eine PDF „Weitere Karten“.
  3. **Je Karte eine Datei** in einer ZIP-Datei. Schalter „Originalformate, wo sinnvoll“ (Standard an): Bild und Datei
     im Original, Tabelle als CSV (Semikolon, BOM, berechnete Werte), Kontakt als vCard; Notiz zusätzlich als Word
     (Schalter), sonst PDF. Aus → alles PDF.
- Optionen: A4 hoch/quer, Kommentare mitnehmen (an), archivierte Karten (aus), nur Auswahl (an, wenn etwas markiert ist –
  ein markierter Rahmen bringt seinen Inhalt mit).
- Inhalt je Kartenart: Notiz mit Überschriften, Listen, Checklisten, Zitat, Code, Tabellen, Bildern, Farben,
  durchgestrichen/unterstrichen und anklickbaren Links; Kanban (Spalten, Tickets mit Fälligkeit/Zuständigen); Gantt
  (Bild + Tabelle); Wochenplan; Protokoll (Sitzung, Teilnehmende, Tagesordnung, Verlauf und Aufgaben, Beschlüsse);
  Tabelle (berechnete Werte); Kontakt (anklickbar mailto/tel/Web, Visitenkarte); E-Mail; Ideen-Bubbles (Rangfolge mit
  Punkten, Gruppen); Mermaid als Bild (sonst Code); HTML-App mit Hinweis + Bild; Kalender als Bild; Bild groß; PDF-Karte
  mit ihren echten Seiten; Pixi, Hunde, Flüssige Schrift und Portale nur im Rahmenbild.
- Fortschritt im Dialog („Schritt n von m“, `<progress>`), Abbrechen jederzeit, die Oberfläche bleibt bedienbar.
- PDF-Metadaten: Titel (im Fenstertitel angezeigt), Autor/Ersteller „PixiNotes“, Sprache `de` bzw. `en`. Die Texte im PDF
  folgen der Sprache der Oberfläche.

## Wie (Architektur)
- **Bibliothek:** `pdf-lib` 1.17.1 + `@pdf-lib/fontkit` 1.1.1, nur nachgeladen (`import('../lib/boardPdf/export')` im
  Dialog). jsPDF kann keine fremden PDF-Seiten übernehmen, pdf-lib schon (`copyPages`), dazu Outline, Link-Annotationen,
  `setLanguage`. Chunks: `export-*.js` ≈ 588 KB (≈ 282 KB gzip, enthält pdf-lib, Satz und die Schriften),
  `fontkit.es-*.js` ≈ 717 KB (≈ 331 KB gzip), Dialog `BoardPdf-*.js` ≈ 6 KB. Start-Bundle unverändert (m502).
- **Schrift:** Atkinson Hyperlegible (`@fontsource`, latin + latin-ext, 400/700 normal/kursiv, ≈ 89 KB woff) per Vite
  `?inline` (läuft offline und in der portablen Datei), als Teilmenge eingebettet. Zeichen, die die Schrift nicht hat
  (☐ ☑ ✓ → ◆ …), zeichnet `schrift.ts` als Vektorpfad (`SYMBOLE`), Unbekanntes als Kästchen.
- `src/lib/boardPdf/plan.ts` — `gliederung(nodes, edges, {archiv, auswahl, …})` → Kapitel; Karte gehört zum kleinsten
  Rahmen, der ihre Mitte enthält (absolute Lage inkl. `parentId`); `OHNE_ABSCHNITT`; `dateiName()` (bereinigt,
  eindeutig, keine doppelte Endung).
- `src/lib/boardPdf/inhalt.ts` — `kartenBloecke(n, …)` liefert je Kartenart `SatzBlock[]`; `notizBloecke` setzt
  BlockNote-Inhalt um; Links nur https/mailto/tel (`sichereAdresse`).
- `src/lib/boardPdf/satz.ts` — `Setzer`: Seiten, Zeilenumbruch über Läufe, Überschriften mit Platz für das Folgende,
  Tabellen mit wiederholtem Kopf, Bilder (`pxJePt` 1 bei Kartenbildern, 2 bei Aufnahmen), PDF-Seiten anhängen,
  Inhaltsverzeichnis (nachträglich hinter das Deckblatt eingefügt), Fußzeilen „Seite n von m“; `lesezeichenSetzen()`
  baut `/Outlines` von Hand (pdf-lib hat keine API).
- `src/lib/boardPdf/bilder.ts` — `aufnahme()` über `bereichAlsBild()` (neu in `lib/exporter.ts`, nutzt denselben
  Filter wie `exportBoard`, JPEG 0.86, Faktor 2, höchstens 2200 px Kante); `dateiInhalt()` liest Dateien aus der
  IndexedDB bzw. data:/blob: – nie aus dem Netz. `allesZeigen()` (`lib/fernRuhe`) einmal für den ganzen Lauf.
- `src/lib/boardPdf/export.ts` — `boardPdfErstellen(board, optionen, melde, abbruch)`; Download über `lib/zip.ts`.
  ZIP-Namen mit „ - “ statt Gedankenstrich: Chromium (headless) macht aus Download-Namen mit Nicht-ASCII-Zeichen
  „download“.
- `src/components/BoardPdf.tsx` (Dialog), `src/lib/boardPdfOffen.ts` (offen/zu ohne Store-Feld, damit
  `store/typen.ts` unberührt bleibt), Eintrag in `Dock.tsx`, Fenster in `App.tsx` (`BoardPdfFenster`),
  CSS in `styles/32-dialoge-pdf.css` (`.board-pdf*`), Texte in `sprache/en.json`.

## Prüfreihe
`pruefungen/m607-board-pdf.mjs` (58 Punkte): Dialog per Tastatur, Ein Dokument (Lesezeichen-Reihenfolge, Umlaute/€ als
Text, Links, eingebettete PDF-Seiten, Metadaten, Sprache, keine Anfrage nach außen), ZIP je Rahmen und je Karte
(Originale, CSV, keine doppelten Endungen), Auswahl, großes Board (12 Rahmen × 8 Notizen) mit Abbruch, Englisch,
Querformat, leeres Board. Liest die Downloads mit pdf.js und pdf-lib; legt `pruefungen/ablage/m607-beispiel.pdf` ab.

## Grenzen / offen
- **Kein getaggtes PDF** (Struktur für Screenreader): pdf-lib kann keine Tag-Struktur schreiben. Titel, Sprache,
  Lesezeichen, echter Text und Lesefolge sind da.
- Kein Eintrag im Rahmen-Menü (dort arbeitete M603 gleichzeitig); die Auswahl eines Rahmens + „Nur Auswahl“ deckt
  „diesen Rahmen als PDF“ ab.
- Verschlüsselte PDF-Anhänge, die pdf-lib nicht lesen kann, erscheinen als Hinweis statt als Seiten.
- Tabellen gehen als CSV, nicht als XLSX (keine weitere Bibliothek).
- Große Boards mit vielen Rahmen ergeben große Dateien (Rahmenbilder als JPEG, je Rahmen etwa 1 MB).
