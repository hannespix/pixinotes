# CLAUDE.md — Einstieg für Agenten und LLMs (PixiNotes)

Diese Datei liest jeder Agent zuerst. Sie sagt, **was** PixiNotes ist, **wie**
hier gearbeitet wird und **wo** das Wissen liegt. Antworten, Oberfläche,
Bezeichner und Commit-Texte sind **Deutsch**.

## 1. Produkt in drei Sätzen
Browserbasiertes, unendliches Whiteboard für den Büroalltag: E-Mails, Dateien,
Notizen (BlockNote), Kanban, Gantt, Tabellen mit Formeln, Diagramme als Karten
auf einer React-Flow-Fläche. Local-first (localStorage + IndexedDB), optional
Sync über Ordner/WebDAV/Konto (Supabase) und Live-Team (Realtime), KI-Aktionen
mit eigenem Schlüssel oder Ollama. Läuft als Web-App (GitHub Pages) **und** als
eine portable HTML-Datei (`release/pixinotes.html`).

Leitbild: **„Weniger ist mehr"** (`docs/UMBAU.md` §2) — ruhige, flache
Oberfläche, Bedienung erst im Fokus, keine neuen Knöpfe ohne Grund.

## 2. Wissenskarte
| Was | Wo |
|---|---|
| Vision, Datenmodell, Architektur, Roadmap | `docs/KONZEPT.md` |
| Leitsätze + Etappen-Tabelle bis M441 (Architektur-Notizen je Meilenstein) | `docs/UMBAU.md` §4 |
| Meilensteine ab M442 (eine Datei je Meilenstein) | `docs/meilensteine/` |
| Entwicklungsgeschichte (Phasen, Wendepunkte, Lehren) | `docs/HISTORIE.md` |
| Arbeitsweise mehrerer Agenten parallel | `docs/AGENTEN.md` |
| MCP-Server für KI-Programme von außen (`mcp/`; lokal `npm run build:mcp`, übers Konto `npm run build:mcp-remote` → Edge Function, M565) | `docs/MCP.md` |
| Audits (Design, Logik, Code/Security) mit Befund-Listen | `docs/AUDIT.md` |
| Einrichtung für den Betreiber (Google, Microsoft, Supabase, Variablen) | `docs/EINRICHTUNG.md` |
| E2E-Prüfreihen (eine je Meilenstein) | `pruefungen/` + `pruefungen/README.md` |
| Werkzeuge (Prüfungen parallel, Sprache, App-Zeichen) | `werkzeug/` |
| Server (Supabase-Migrationen, RLS) | `supabase/migrations/` |

**Wichtig:** Vor einer Änderung an einem Bereich in `docs/UMBAU.md` und
`docs/meilensteine/` nach dem Dateinamen bzw. der Funktion suchen
(`grep -n "FocusSheet" docs/UMBAU.md docs/meilensteine/*`). Dort steht, warum
etwas so gebaut ist — viele scheinbar umständliche Lösungen sind Antworten auf
konkrete Fehler.

## 3. Stack und Struktur
React 18 + TypeScript (strict, `noUnusedLocals/Parameters`), Vite 6, Zustand
(`src/store.ts`, ein Store), `@xyflow/react` (Fläche), BlockNote (Notizen),
pdf.js, mermaid, chrono-node, libphonenumber-js. Keine Test-Bibliothek: geprüft
wird **Ende-zu-Ende mit playwright-core** gegen den gebauten `dist/`.

```
src/App.tsx            Rahmen, Ansichten, Overlays
src/store.ts           Einstieg des Zustand-Stores (setzt die Scheiben zusammen, exportiert alles)
src/store/             Store in Scheiben (M480): typen (BoardState, Board, Strich),
                       struktur (Bereiche/Projekte/Boards), karten, kanten, zeichnen,
                       kommentare, ansicht (Dialoge, Einstellungen), verlauf (Undo),
                       abgleich (importSync, Import), hinweise (Toast), schutz
                       (Leseschutz, Sperren, Gruppenrechte), speicher (persist,
                       Single-Writer, migrate), start, selektoren
src/types.ts           Datenmodell (Karte = Node mit data je Typ)
src/components/        Oberfläche; nodes/ = ein Kartentyp je Datei (*Card.tsx)
src/lib/               Logik ohne JSX (ein Thema je Datei, deutsche Namen)
src/sprache/en.json    englische Oberfläche (werkzeug/sprache-*.mjs)
src/index.css          nur @import der Teildateien in fester Reihenfolge (M475)
src/styles/NN-*.css    Stylesheet je Bereich; 00-tokens = CSS-Variablen/Hell/Dunkel,
                       99-bedienung-im-fokus = M421-Listen (immer zuletzt)
pruefungen/mNNN-*.mjs  E2E-Reihe je Meilenstein
release/               portable Single-File + PWA-Beiwerk
```

Hotspots (viele Änderungen, Konfliktgefahr): `src/store/` (neue Aktion in die
Scheibe ihres Themas, Typ in `store/typen.ts` → `BoardState`; `store.ts` nur
anfassen für einen neuen öffentlichen Namen), `src/styles/`, `Board.tsx`,
`App.tsx`, `HelpOverlay*.tsx`, `Settings.tsx`.

## 4. Befehle
```bash
npm ci                                   # ~10 s
npm run check                            # nur Typprüfung (tsc, inkrementell), 4–30 s
npm run build                            # Typprüfung + Web-Build GLEICHZEITIG nach dist/, ~20–35 s (M585)
npm run build:dist                       # nur Web-Build nach dist/ – schnelle Prüfrunden, ~20 s
npm run build:single                     # portable release/pixinotes.html
node pruefungen/m441-fokus-wischen.mjs   # eine Prüfreihe (braucht dist/)
node werkzeug/alle-pruefungen.mjs m43 m44 --bahnen 3   # mehrere parallel (eigene Ports je Worktree)
```
Prüfreihen nur über `werkzeug/alle-pruefungen.mjs` starten: es gibt jedem Worktree einen eigenen
Port-Bereich (`PN_PORT_VERSATZ`, M585). Neue Reihen: Port `5000 + N + Number(process.env.PN_PORT_VERSATZ || 0)`
und auf Bedingungen warten statt fester Pausen (`docs/AGENTEN.md`).
Chromium: `/opt/pw-browsers/chromium` (sonst `PW_CHROMIUM=…`).

## 5. Arbeitsweise (vollautomatisch)
- **Hauptzweig** (Default, deployt): `claude/notes-whiteboard-design-bnwvxj`.
  Jeder Push dorthin baut und veröffentlicht GitHub Pages
  (<https://hannespix.github.io/pixinotes/>).
- **Meilensteine** `M<Nummer>` fortlaufend; jede sichtbare Änderung bekommt
  eine Nummer. Nächste freie Nummer: höchste aus `docs/meilensteine/`,
  `pruefungen/` und offenen PR-Titeln + 1. Parallel arbeitende Agenten
  bekommen ihre Nummer vom Orchestrator.
- **Ablauf je Aufgabe:** eigener Branch → Änderung → `npm run build` →
  neue Prüfreihe `pruefungen/mNNN-thema.mjs` + betroffene alte Reihen grün →
  `docs/meilensteine/MNNN-thema.md` → Commit → PR auf den Hauptzweig →
  **sofort selbst mergen**, wenn PR-Prüfung (`.github/workflows/pruefen.yml`)
  und lokale Reihen grün sind. Keine Rückfrage, kein Warten auf Review.
- **`release/pixinotes.html` nie im PR ändern.** Die Datei baut und committet
  der Workflow `release.yml` nach jedem Merge selbst (ebenso den MCP-Server
  `release/pixinotes-mcp.mjs`, M443) (vorher war sie die
  häufigste Konfliktquelle zwischen parallelen PRs).
- **Keine Zeilen mehr an die Etappen-Tabelle in `docs/UMBAU.md` anhängen** —
  stattdessen `docs/meilensteine/MNNN-*.md` (Vorlage dort im README).
- Vor dem Merge den Hauptzweig einmischen (`git fetch origin <haupt> && git
  merge origin/<haupt>`), Konflikte lösen, erneut bauen.
- Hilfe-Texte: neue Funktionen kurz in `HelpOverlay.tsx` **und**
  `HelpOverlayEn.tsx`; neue Oberflächentexte englisch in `src/sprache/en.json`
  (`node werkzeug/sprache-ernten.mjs` zeigt, was fehlt).

## 6. Konventionen
- Deutsch in Bezeichnern (`kartenFolge`, `fokusAnsicht`), Kommentare erklären
  das **Warum** und nennen den Meilenstein (`// M421: …`).
- Keine Emojis in der Oberfläche (Prüfreihe m397, `werkzeug/ohne-emoji.mjs`);
  Symbole aus `components/Icons.tsx`.
- Neue Bedien-Elemente in Karten in **alle fünf** Listen des Blocks „Bedienung
  nur im Fokus" in `src/styles/99-bedienung-im-fokus.css` eintragen (M421;
  Übergang, Zeiger ruht, Zeiger mit Verzug, Finger, `data-nur-board` aus M510).
  Prüfreihe m475 B2 meldet eine fehlende Liste.
- CSS: neue Regeln in die Teildatei ihres Bereichs unter `src/styles/` (an den
  thematisch passenden Abschnitt, nicht ans Dateiende), nie in `src/index.css`
  (dort nur @import, Prüfreihe m475). Neue Teildatei = freie Nummer zwischen den
  Nachbarn + @import an derselben Stelle; die Nummern geben die Kaskade vor,
  `99-…` bleibt zuletzt. Ein Umbau, der nur verschieben soll, wird mit
  `werkzeug/css-vergleich.mjs` (gebautes CSS) und `werkzeug/bild-vergleich.mjs`
  (Bildschirmfotos zweier Builds) belegt (M475).
- Neue Tastenkürzel nur hinter `overlayOffen()` (`lib/overlay.ts`).
- Eigene Mauszeiger nur über `--zeiger-*` im ersten `:root` von `src/styles/00-tokens.css` bzw. `lib/zeiger.ts`, immer mit Kontur und System-Fallback; kein nacktes `crosshair`, `cursor: none` nur mit sichtbarem Ersatz (M464).
- Zähl-Texte über `zahlWort(n, 'Karte', 'Karten')` in `lib/sprache.ts` — nie `${n} Karten` oder „Karte(n)" (M461).
- Neue Zeit-/Merkfelder, die jedes Gerät selbst stempelt (wie `geaendert`, `spalteSeit`), in die Listen von `lib/abgleichZeiten.ts` eintragen — sonst erzeugen sie im Abgleich Schein-Konflikte (M472).
- Abgleich (M524): Was ein Gerät vom Server einarbeitet, wird im selben Zug seine Basis (`basisMerken` vor dem eigenen Schreiben) — sonst hält es Übernommenes später für eigene Änderungen und schreibt Altes zurück. Was von selbst entsteht (erkannter Text, gemessene Höhen, Eingesammeltes), läuft in `runDerived` und löst kein Hochladen aus; Karten vergleicht man mit `kanonText`/`vergleichsText`, nie nach Schlüsselfolge oder `measured`. Neue Wege mit `pruefungen/m524-konto-ruecksetzer.mjs` (steuerbarer Konto-Server, drei Geräte) gegenprüfen.
- Daten von außen (Links, Dateien, Sync, Live-Kanal) laufen durch
  `lib/sicher.ts`. Die Gestalt-Prüfung dazu (`lib/sicherGestalt.ts`, M522) lädt nach: Ein neuer Weg, der im
  Start-Paket Fremdes annimmt, ruft vorher `await gestaltLaden()`; eine neue Kartenart oder ein neues Listen-Feld
  kommt in die Tabelle `GESTALT` (sonst kann eine Karte von außen die ganze App zu Fall bringen).
- Schweres nachladen (`import()`), nicht in den Start-Bundle ziehen (M321).
- Bedienung in jeder Zoomstufe (M527): Griffe, Knöpfe, Leisten und Klickzonen auf dem Board haben eine feste Bildschirm-Größe (`calc(… * var(--pn-inv))` bzw. `scale: var(--pn-inv)`), nur Inhalt zoomt mit; schwebende Editor-Leisten gehören in eine Ebene außerhalb der Karte (`NoteToolbar aufDemBoard`), nicht in den gezoomten Knoten. Im weiten Zoom (`[data-weit]`, Karte = Griff) stehen Griffe vor der Kante. Prüfreihe m527 misst es je Zoomstufe.
- Titel im weiten Zoom (M620): Eine neue Kartenart bekommt ihren Titel in `weitSchild` (`lib/weitTitel.ts`, `null` = spricht für sich, z. B. Bilder). `fitView` nur mit `einpassRand(…)` (`lib/boardZoom.ts`). Am Finger liegt nichts dauerhaft über dem Kartentext — Bedienung gehört in die Auswahl-Leiste. Prüfreihe m620.
- Leistung beim Ziehen (M491): in `:has()` keine `[style*=…]`-Selektoren (jede Inline-Stil-Änderung berechnet sonst das ganze Dokument neu); mitten im Zug nichts ins DOM ein- oder aushängen, sondern feste Plätze per Inline-Stil zeigen/verstecken. Prüfreihe m491 (T) fängt beides ab.
- Leistung je Änderung (M525): Nichts darf bei **jeder** Store-Änderung den ganzen Stand anfassen (kein `JSON.stringify` über Boards, keine Schleife über alle Karten in einem Store-Abo) — Speichern baut seinen Text erst beim Schreiben (`store/speicher.ts`). Store-Objekte nie an Ort und Stelle ändern: der Speicher merkt sich den Text je Karte/Board am Objekt. Ansichten, die auf `boards` oder das ganze Board hören und keine Karten-Lage zeigen, nehmen `useImZugFest` (`lib/imZugFest.ts`); Karten bekommen ihre Lage nicht als Anlass zum Neuzeichnen (`guard` in `Board.tsx`, sonst `mitLage`). Prüfreihe m525 (R) zählt die Renders beim Ziehen.
- Leistung im Leerlauf (M535): Was dauernd rechnet, hält an, wenn niemand hinsieht — Diagramme zeichnet nur `mermaidZeichnen` (`lib/mermaid.ts`, eigener unsichtbarer Rahmen), nie `mermaid.render` im Board-Dokument; animierte SVG-Bilder zeigen im Zug und außerhalb des Bildes ein Standbild (`lib/bildStandbild.ts`); laufende Tools melden sich in `lib/toolsLaufen.ts`. Große, selten gebrauchte Teile eines Start-Moduls in eine eigene, nur nachgeladen eingebundene Datei legen (Rollup zerteilt kein Modul). Prüfreihe m535.
- Keine großen data-URLs im localStorage-Stand (M532): Der Speicher lagert jede `data:`-URL ab 10 000 Zeichen über `store/ablage.ts` (nachgeladen) in die IndexedDB aus und schreibt nur einen Verweis; der Store selbst hält weiter die data-URL (Export, Teilen, Abgleich unverändert). Ein neuer Weg, der einen Stand von außen übernimmt und danach `flushPersist()` braucht, ruft vorher `await ablageVorab(boards)` (`store/speicher.ts`); wer `localStorage['pixinotes-board']` selbst liest, setzt Verweise mit `ablageIdb.verweiseEinsetzen` ein (Vorbild `adoptPersistedState`). Prüfreihe m532. Verwaiste Einträge räumt `store/ablageAufraeumen.ts` (M538) nach sieben Tagen ab — wer den Verweis an einer neuen Stelle aufhebt (außer Stand, Ersatzspeicher, Rettungskopie, Rückgängig), trägt sie dort in `genannt()` ein. Wer den Aufbau des gespeicherten Stands so ändert, dass eine ältere Fassung ihn nicht lesen kann, zählt `SPEICHERFORMAT` (`store/speicher.ts`) hoch; Stände von außen setzen Verweise über `standGeprueft` wieder ein (M538).
- Keine großen data-URLs im Stand des PixiNotes-Kontos (M611): Was als Board-Zeile zum Server geht, läuft durch `schlank`, was von dort kommt, durch `einsetzen` (`lib/kontoInhalte.ts`, nachgeladen) — jede `data:`-URL ab 10 000 Zeichen liegt einmal als `inhalt-<Kennung>` im Dateispeicher, im Board steht ein Verweis (selbst ein gültiges kleines Bild, damit ältere Fassungen ihn unverändert durchreichen). Ein Verweis geht nur hinaus, wenn sein Objekt dort steht; einer, der sich nicht auflösen lässt, bleibt Verweis. Store, Vorfahren, Stempel, Export und die anderen Abgleich-Wege bleiben in Store-Form (mit Inhalt). Prüfreihe m611 misst die Bytes je Anfrage.
- Kontraste (M492/M494): neue Farben nur als Token in `00-tokens.css` mit Hell- und Dunkelwert; Schrift auf frei gewählten Farben über `lib/lesbareSchrift.ts`; prüfen mit `werkzeug/kontrast-pruefen.mjs` (Text ≥ 4,5:1, Ränder/Fokus ≥ 3:1).
- Gemeinsames Tippen (M477/M487/M493): Änderungen an Inhalten, die gerade gemeinsam bearbeitet werden (Notiz, Protokoll, Ticket-Felder), laufen über das Yjs-Dokument (`lib/notizGemeinsamKern.ts`), nie am Dokument vorbei in den Store.
- Mitlesen (M364/M388/M533): Was ein Gerät von einer Karte, die ein anderer hält, nur live mitliest (`liveStaende` in `lib/gastSync.ts`), ist Anzeige — geschrieben und verglichen wird der gesicherte Stand (`originale`, `liveHaken.vor`). Eine eigene Änderung an so einer Karte baut auf dem gesicherten Stand auf (`aufGesichertem`), nie auf dem Mitgelesenen. Ein Gast schreibt eine Karte, die eben noch ein anderer hielt, erst nach einem Blick auf den Server (`vorSchreibenNachsehen`, wie M524 beim Konto) und schickt dabei die gesehene Version als Vorbedingung im Patch mit (`wenn`, M538): Geschrieben wird je Karte als Ganzes, scheitert die Vorbedingung, liest er neu und führt je Feld zusammen. Gegenprüfen mit `pruefungen/m533-tippen-unter-last.mjs` (verzögerte und verlorene Nachrichten je Gerät, CPU-Drosselung).
- Prüfreihen messen **Verhalten** (Pixel, Downloads, abgefangene Anfragen),
  nicht Klassennamen. Jede Reihe startet ihren eigenen Server auf einem festen
  Port — neue Reihen nehmen einen freien Port (siehe `docs/AGENTEN.md`).
- Commits: Betreff = was der Nutzer merkt (deutsch, ohne Präfix), Rumpf = warum.
