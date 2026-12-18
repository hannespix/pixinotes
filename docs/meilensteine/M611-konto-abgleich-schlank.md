# M611 — Konto-Abgleich schlank: Bilder und Dateien liegen im Dateispeicher, im Board des Kontos ein Verweis
PR: #319 · Prüfreihe: `pruefungen/m611-konto-abgleich-schlank.mjs` · Datum: 2026-12-16

## Warum
Befund beim Betreiber (Supabase, nur Größen und Zähler erhoben): Das Platten-Budget wurde verbraucht.

- `public.konto_dateien` hält je Board eine Zeile `board-<id>.json`. Drei Boards wogen je rund 4,9 MB, davon 91–99 %
  eingebettete data-URLs (PDF, JPEG, PNG, SVG, XLSX; 18–19 Stück je Board).
- `board_aendern` (kartenweises Schreiben, M383): 133 Aufrufe (~430 am Tag), im Mittel 2,8 s, je Aufruf rund 4,9 MB
  Schreibprotokoll und 20 MB Zwischenspeicher — der Server liest die ganze Zeile, zerlegt sie, fügt die Karte ein und
  schreibt die ganze Zeile neu, auch wenn nur eine Notiz verschoben wurde.
- `konto_schreiben`: 44 Aufrufe, rund 1,8 MB Schreibprotokoll je Aufruf.
- Realtime: `konto_dateien` steht in der Publikation; `realtime.list_changes` (30 499 Aufrufe) schrieb 6 GB
  Zwischenspeicher — jede geänderte Zeile wird für jedes lauschende Gerät ganz umgerechnet.
- Summe: rund 10 GB Zwischenspeicher und 850 MB Schreibprotokoll am Tag, bei 51 MB Datenbank.

Ursache ist nicht die Zahl der Änderungen, sondern dass jede die großen Inhalte mitbewegt.

## Bestandsaufnahme: Wer liest und schreibt das Board-JSON auf dem Server?
| Weg | Datei | Liest | Schreibt | Seit M611 |
|---|---|---|---|---|
| Eigenes Konto | `lib/kontoSync.ts` (`kontoLesen`, `kontoWriteRoh`), `konto_schreiben`, `board_aendern` | ganze Zeile | ganze Zeile oder Patch | Verweise hinaus, Inhalte herein |
| Geteiltes Board, Gast mit Konto | `kontoSync.ts` (`fremdZeile`, `fremdSchreiben`, `board_aendern`) | Zeile des Besitzers | Patch oder ganze Zeile | liest Verweise über Adressen an der Freigabe; schreibt bekannte Verweise zurück |
| Gast per Link | `lib/gastSync.ts` (`gast_lesen`, `gast_aendern`, `gast_schreiben`) | Zeile des Besitzers | Patch oder ganze Zeile | wie oben, Adressen am Link |
| Live-Kanal (Mitlesen) | `gastSync.ts`, `liveKanal.ts` | — | Patches bis 60 000 Zeichen zwischen Geräten | unverändert (Store-Form, geht nicht über die Datenbank) |
| Teilen-Link | `lib/linkTeilen.ts`, `board_links` | eigene Ablage | eigene Ablage | unverändert (liest aus dem Store) |
| Versionen | `lib/boardVersionen.ts` | — | nur auf dem Gerät (IndexedDB) | unverändert |
| Sicherung, Export | Store | — | Datei | unverändert (Inhalte, keine Verweise — Prüfpunkt B9) |
| Ordner, WebDAV, Google Drive, OneDrive | `lib/syncFolder.ts`, `kontoSync.ts` | ganze Datei | ganze Datei | unverändert (Store-Form) |
| MCP-Server (lokal und Edge Function) | `mcp/kontoSpeicher.ts`, `mcp/abruf.ts` | ganze Zeilen | ganze Zeilen (`konto_schreiben`) | trägt Verweise unverändert weiter; „Datei abrufen" löst sie auf |
| Aufräumen | `lib/kontoAufraeumen.ts` | Kennungen der Karten | löscht `datei-`/`zustand-`/`abruf-`-Objekte | unverändert; `inhalt-`-Objekte fasst es nicht an |

Woher die data-URLs kommen: Bild-Karten (`data.src`), eingebettete Dateien (`data.dataUrl` an Datei- und
Tabellen-Karten), Kontakt-Fotos und Visitenkarten, Anhänge in E-Mail-Karten — überall dort, wo ein Inhalt klein genug
war, um „überall mitzureisen".

## Was
- Der Abgleich mit dem PixiNotes-Konto schickt große eingebettete Inhalte nicht mehr im Board. Jede data-URL ab
  10 000 Zeichen (dieselbe Schwelle wie die Ablage des Geräts, M532) liegt **einmal** als Objekt
  `inhalt-<Kennung>` im Dateispeicher des Kontos; im Board steht ein Verweis.
- Für den Nutzer ändert sich nichts: Bilder, PDFs und Tabellen stehen auf allen Geräten wie bisher; Sicherung, Export,
  Teilen-Link und Start ohne Netz tragen die Inhalte selbst.
- Gemessen (Prüfreihe, Board mit Bild und PDF): Zeile im Konto 57,9 KB → 2,6 KB; eine Notiz verschieben 382 B; das Bild
  verschieben 1,3 KB (vorher die ganze Karte samt Bild); zweites Gerät lädt 3 KB Zeile und jeden Inhalt genau einmal.
  Auf die echten Boards übertragen: aus rund 4,9 MB je Schreibvorgang werden wenige KB.
- Ein Board, das auf dem Server noch in der alten, dicken Form liegt, bleibt lesbar und wird mit der nächsten eigenen
  Änderung schlank (83,8 KB → 4,0 KB in der Prüfreihe) — kein Massenlauf.

## Wie (Architektur)
**Übersetzung an der Grenze zum Server** — `src/lib/kontoInhalte.ts` (nachgeladen, nicht im Start-Paket),
`src/lib/kontoVerweis.ts` (Kennung und Verweis, auch für den MCP-Server), `src/lib/kontoPlatzhalter.ts` (erzeugt von
`werkzeug/konto-platzhalter.mjs`). Store, Zusammenführung, Vorfahren (`basisMerken`, Ring der Basen), `gelesen`,
Live-Kanal und alle anderen Wege sehen weiter die data-URL selbst.

- **Kennung** = Prüfsumme des Inhalts wie in der Geräte-Ablage (`store/ablage.ts`, cyrb53 mit zwei Startwerten + Länge).
  Derselbe Inhalt hat überall dieselbe Kennung: Er wird nur einmal hochgeladen, und ein Gerät findet einen Inhalt des
  Kontos in seinem Store oder seiner Ablage, ohne das Netz zu fragen. data-URLs mit Zeichen außerhalb von ASCII
  bekommen keine Kennung und bleiben im Board (der Dateispeicher hält Text als UTF-8).
- **Verweis** = ein gültiges, kleines PNG (`data:image/png;base64,…`, 320×84, „Inhalt liegt im PixiNotes-Konto.
  Erscheint er nicht: PixiNotes neu laden."), dahinter Marke und Kennung (`pixinotes-inhalt:1:<Kennung>`, Base64).
  Erkannt wird er am festen Anfang (`verweisKennung`).
- **Hinaus** (`kontoWriteRoh`): Für jedes geänderte eigene Board erst `sicherstellen` (einmal je zehn Minuten das
  Verzeichnis des Dateispeichers lesen, Fehlendes hochladen), dann `schlank` — ersetzt wird nur, was sicher dort steht
  (`istGesichert`). Patches für `board_aendern` reisen ebenso. Der **Stempel** eines Boards gilt weiter seinem Inhalt in
  Store-Form: Er bleibt derselbe wie bei älteren Fassungen, und ein unverändertes Board wird nicht angefasst.
- **Dicke Karten** (`fettKarten`): Beim Lesen merkt sich das Gerät, welche Karten eines eigenen Boards auf dem Server
  noch große Inhalte tragen. Beim nächsten eigenen Patch dieses Boards gehen sie in derselben Fassung, nur mit Verweis,
  mit — ausschließlich, wenn der Server die Vorbedingung prüft (`vorbedingung === 'ja'`, M529): Er schreibt dann nur auf
  genau dem Stand, den das Gerät kennt, die Karte kann keine neuere eines anderen Geräts ersetzen.
- **Herein** (`zeileEinsetzen` → `einsetzen`): je Verweis der Inhalt, in dieser Reihenfolge: Store und zuletzt Gelesenes
  (`lokalFinden`, erst Länge, dann Prüfsumme), Ablage des Geräts (IndexedDB), Dateispeicher. Was aus dem Netz kommt,
  zählt nur mit passender Prüfsumme. Erst danach `boardVonAussen` (alle Prüfungen wie bisher).
- **Gäste**: In den Dateispeicher des Besitzers schreibt nur dessen Gerät. Es trägt die signierten Adressen der Inhalte
  (30 Tage, wie Anhänge seit M384) in `board_freigaben.dateien` bzw. `board_einladungen.dateien` ein — Einträge
  `inhalt-<Kennung>` (`anhangListe`; `inhalteHaken.freigeben` erneuert sie nach dem Hochladen, vor dem Schreiben der
  Zeile). Gäste lösen darüber auf (`gastEinsetzen`, `fremdInhaltHolen`; nur Adressen des eigenen Servers) und schicken
  genau die Verweise zurück, die sie in der Zeile gesehen haben (`istBekannt`). Fügt ein Gast etwas Neues ein, reist es
  im Board; das Gerät des Besitzers macht es mit seinem nächsten Schreiben schlank.
- **Offene Verweise** (`offenMerken`): Lässt sich ein Inhalt nicht holen (Objekt fehlt, Adresse noch nicht an der
  Freigabe, kein Netz), bleibt der Verweis stehen — die Karte zeigt das Platzhalter-Bild — und wird als Verweis
  zurückgeschrieben. Das Gerät liest das Board nach 20 s, 2 min, 10 min, 1 h wieder (sofort bei neuen Adressen oder
  „online"); klappt es, wird der Stand eingearbeitet (`nachgeloest`), ohne dass etwas ins Konto geschrieben wird.
- **Der Platzhalter ist nicht das Bild** (`lib/inhaltVerweis.ts`, im Start-Paket, erkennt den Verweis ohne das
  Platzhalter-Bild): Solange ein Verweis offen ist, legt die Bild- bzw. Datei-Karte ihre Höhe nicht an das Bild an und
  die Texterkennung liest es nicht. Ohne das übernahm die Karte Form (Höhe 200 → 53) und Schrift des Platzhalters als
  abgeleitete Angaben — sie reisten mit dem nächsten Schreiben ins Konto und zu allen Geräten (Prüfpunkt X2b,
  Gegenprobe ohne die Regel: rot).
- **Kontowechsel**: Was ein Gerät über den Dateispeicher weiß (gesicherte Kennungen, Adressen, dicke Karten), gilt je
  Konto und wird beim Abmelden, Löschen und bei einer anderen Nutzer-Kennung verworfen.
- **Selbstheilung** (`inhalteNachsehen`): Verweist das Konto auf einen Inhalt, den das Gerät selbst hat, sieht es nach,
  ob das Objekt im Dateispeicher steht, und lädt es sonst (wieder) hoch.
- **Weniger Lesen**: Der Blick auf geteilte Boards alle 60 s holt nur noch die Version (`fremdZeile(…, true)`), nicht
  mehr jedes Mal den Inhalt.

### Entscheidung: ältere App-Fassungen
Geprüft wurden drei Wege: eine Formatmarke mit „bitte aktualisieren" (alte Fassungen kennen sie nicht und läsen die
Zeilen trotzdem), ein neuer Zeilenname (alte Geräte sähen das Board als gelöscht) und ein Verweis, den auch alte
Fassungen unbeschadet durchreichen. Gewählt ist der dritte: Der Verweis ist ein gültiges kleines Bild.

- Eine alte Fassung hält ihn für ein kleines Bild: Er besteht ihre strengen Prüfungen (`lib/sicher.ts`, auch die für
  Kontakt-Fotos), liegt unter ihrer Auslager-Schwelle, wird unverändert gespeichert und **unverändert zurückgeschrieben**.
  Der Inhalt im Dateispeicher bleibt unberührt.
- Das alte Gerät zeigt an der Stelle den Hinweis „PixiNotes neu laden" statt des Bildes (ein eingebettetes PDF oder eine
  Tabelle lässt sich dort nicht öffnen), bis es aktualisiert ist; danach setzt es die Inhalte wieder ein — aus seiner
  eigenen Ablage oder dem Dateispeicher.
- Fügt ein altes Gerät ein neues Bild ein, liegt es wie früher im Board; neue Geräte machen es beim nächsten eigenen
  Schreiben schlank.
- Bekannte Schönheitsfehler in der Übergangszeit: Ein altes Gerät liest per Texterkennung den Hinweistext des
  Platzhalters und legt die Höhe einer rahmenlosen Bild-Karte an den Platzhalter an; beides schreibt es mit seiner
  nächsten Änderung ins Konto (der Text heilt sich auf neuen Geräten von selbst, `ocrFuer` passt dann nicht; die Höhe
  legt ein neues Gerät wieder an, sobald es das Bild lädt). Der Inhalt selbst ist nie betroffen. Ein altes Gerät des **Besitzers**
  schreibt die Adressliste für Gäste ohne die `inhalt-`-Einträge (Gäste sehen dann Platzhalter, bis ein aktuelles Gerät
  des Besitzers wieder schreibt).

### Realtime: Signal statt Zeilen-Mitschnitt (Teil 1 eingespielt am 18.12.2026, Teil 2 vorbereitet)
Die App nutzt vom Mitschnitt nur Tabelle, Zeilenname, Besitzer und Art der Änderung (`realtimeStarten`). Mit schlanken
Zeilen kostet der Mitschnitt schon rund ein Tausendstel. Ganz aus dem Weg nimmt ihn:

- `supabase/migrations/20261216100000_konto_signal.sql` — Auslöser `konto_dateien_signal` an `konto_dateien`: nach
  jeder Änderung an `umgebung.json` ein Broadcast (`realtime.send`, rund 200 Byte) an das private Thema
  `konto:<user_id>`, bei Board-Zeilen mit Freigabe an `board:<user_id>:<board_id>`; Richtlinie
  `pixinotes_konto_signal_lesen` an `realtime.messages` (eigenes Thema; Board-Thema nur mit Freigabe). Ein Fehler beim
  Senden bricht das Schreiben nie ab. Rückweg steht in der Datei.
- `supabase/migrations/20261216110000_konto_dateien_aus_publikation.sql` — nimmt `konto_dateien` aus
  `supabase_realtime`. Erst nach Teil 1 und wenn die Geräte aktualisiert sind: Ältere Fassungen gleichen dann über
  ihren Abruf ab (10 s eigene, 60 s geteilte Boards), es geht nichts verloren.
- Client (`sbRealtime` in `lib/kontoSupabase.ts`, Parameter `signale`): tritt den Themen zusätzlich bei. Ohne die
  Migration lehnt der Server ab — dann gilt für die Sitzung der bisherige Weg allein (`signalAus`), ebenso, wenn die
  Verbindung gleich nach dem Beitritt abreißt. Prüfpunkte R1–R3 (nachgebauter Server mit und ohne Migration).

**Keine der beiden Migrationen ist eingespielt.** Das Verhalten des echten Realtime-Dienstes (Beitritt zu einem privaten
Thema ohne Richtlinie, Form der Nachricht aus `realtime.send`) ließ sich hier nur am Nachbau prüfen — nach dem
Einspielen von Teil 1 mit zwei Geräten gegenprüfen, bevor Teil 2 folgt (Anleitung im Kopf der Dateien).

### Weniger Schreiben: bündeln?
Geprüft, nicht geändert. Die Wartezeit vor dem Hochladen (1 s live, 2,5 s sonst, spätestens 6 s; M524) fasst schon
mehrere Änderungen zu einem Aufruf je Board zusammen. Länger warten hieße: das andere Gerät sieht eine Änderung später
und hält währenddessen einen älteren Stand in der Hand — genau das Fenster, das M524/M533/M538 klein halten. Mit
schlanken Zeilen kostet ein Aufruf den Server wenige KB; die Zahl der Aufrufe ist dann nicht mehr das Problem.

### `board_aendern` auf dem Server
Keine neue Fassung vorbereitet: Die Funktion liest und schreibt weiter die ganze Zeile, die jetzt klein ist. Eine
Tabelle je Karte wäre der nächste Schritt, falls Boards mit sehr vielen Karten (nicht: großen Inhalten) zum Problem
werden — das ist ein eigener Umbau mit eigener Migration.

## Regeln für später
- Im Stand des Kontos stehen keine großen data-URLs. Wer einen neuen Weg baut, der Board-Zeilen des PixiNotes-Kontos
  liest oder schreibt, geht durch `einsetzen` bzw. `schlank` (`lib/kontoInhalte.ts`).
- Ein Verweis geht nur hinaus, wenn sein Objekt im Dateispeicher steht; ein Verweis, der sich nicht auflösen lässt,
  bleibt Verweis.
- Der Stempel eines Boards gilt der Store-Form — nicht dem Text mit Verweisen.
- Was eine Karte von selbst aus ihrem Bild ableitet (Höhe, erkannter Text, Vorschau), fragt vorher
  `istInhaltVerweis` (`lib/inhaltVerweis.ts`) — der Platzhalter ist nicht das Bild.
- Wer das Platzhalter-Bild ändert, trägt den bisherigen Anfang in `PLATZHALTER_FRUEHER` ein (sonst werden alte
  Verweise nicht mehr erkannt).

## Prüfung
`pruefungen/m611-konto-abgleich-schlank.mjs` (nachgebauter Konto-Server nach m524, misst Bytes je Anfrage), 57 Punkte:
U Übersetzung und MCP-Abruf · A Hochladen, kleine Änderung · B zweites Gerät, gleichzeitige Änderungen, Sicherung,
Start ohne Netz · L Zeile in alter Form · G Gast per Link · X Verweis ohne Objekt, Nachreichen · R Signal mit und ohne
Migration. Angepasst: `m581-boardgroesse.mjs` (ihr Server nimmt keine `inhalt-`-Objekte an — sie prüft weiter die Grenze
der Zeile, also den Fall „Dateispeicher nimmt nichts"). Start-Paket 2 058 623 B (vorher 2 058 500 B, Grenze 2 060 000 B; die 123 B sind die Erkennung des Platzhalters).

## Grenzen / offen
- **Aufräumen**: `inhalt-`-Objekte, auf die kein Board mehr verweist, löscht noch niemand („Speicher aufräumen" kennt
  den Namen nicht und lässt sie liegen — auch in älteren Fassungen). Sie sind nach Inhalt benannt, wachsen also nur mit
  neuen Inhalten. Ein späteres Aufräumen muss alle Zeilen des Kontos UND die Inhalte der Geräte bedenken (ein Gerät,
  das lange offline war, verweist noch darauf) — mit langer Schonfrist, nur von Hand, wie M529/M538.
- **Bestehende dicke Zeilen** werden erst schlank, wenn ein Gerät mit aktueller App das Board ändert; beim ersten Patch
  einer Sitzung weiß das Gerät noch nicht, ob der Server die Vorbedingung prüft — die dicken Karten gehen dann mit dem
  zweiten.
- **MCP-Server**: schreibt weiter ganze Zeilen; ein über MCP hochgeladenes Bild liegt zunächst im Board, bis ein Gerät
  es schlank macht. „Datei abrufen" löst Verweise auf (`mcp/abruf.ts`, `inhaltLesen`). Die **ausgerollte Edge Function**
  kennt das erst nach einem neuen Ausrollen — bis dahin meldet sie für eingebettete Bilder schlanker Boards das
  Platzhalter-Bild. Nicht Teil dieses Meilensteins (kein Ausrollen).
- **Unaufgelöste Verweise im Store** (Inhalt nirgends zu bekommen) gehen als Platzhalter-Bild in Export, Teilen-Link
  und die anderen Abgleich-Wege. Das ist die ehrliche Anzeige eines fehlenden Inhalts, kein neuer Verlust. Eine
  Datei-Karte lädt in dem Zustand das Platzhalter-Bild unter dem Namen der Datei herunter (eine PDF- oder
  Tabellen-Vorschau öffnet nicht) — unschön, aber nur solange der Inhalt fehlt; ein eigener Hinweis an der Karte wäre
  ein Folgeschritt.
- **Live-Kanal**: trägt Patches in Store-Form zwischen den Geräten (bis 60 000 Zeichen) — das läuft nicht über die
  Datenbank und ist unverändert.
- **Google Drive, OneDrive, Ordner, WebDAV**: unverändert eine Datei mit allem darin.

## Nachtrag 18.12.2026: eingespielt und am echten Dienst gemessen

Mit Freigabe des Eigentümers:

- **Teil 1 der Migration** (`20261216100000_konto_signal.sql`) ist eingespielt. Geprüft: Auslöser `konto_dateien_signal`
  hängt an `konto_dateien`, die Leseregel `pixinotes_konto_signal_lesen` steht an `realtime.messages`, die Funktion
  dürfen nur `postgres` und `service_role` aufrufen. Eine Probe-Nachricht über `realtime.send` kam im Thema an und wurde
  zurückgerollt. Ob die Geräte den privaten Themen beitreten, zeigt erst das nächste Schreiben eines Geräts
  (`select count(*) from realtime.messages where topic like 'konto:%'`).
- **Edge Function `pixinotes-mcp`** neu ausgerollt (Version 6) mit dem Kern des Commits `9c1f0f9`; der selbst gebaute
  Kern und die Datei im Repository haben dieselbe Prüfsumme. Ohne Token antwortet sie mit 401, mit Anmeldung liefert
  sie die Übersicht.
- **Teil 2** (`konto_dateien` aus der Publikation) ist NICHT eingespielt. Er eilt nicht mehr: siehe Messung.

Messung am echten Dienst (Zähler von `pg_stat_statements` seit dem Start der Datenbank am 15.12., nur Größen):

| | bis M611 | zwei Tage danach |
|---|---|---|
| `board_aendern`: Schreibprotokoll je Aufruf | 133 Aufrufe, 650 MB (rund 4,9 MB je Aufruf) | 45 weitere Aufrufe, 1,3 MB (rund 29 KB je Aufruf) |
| `board_aendern`: Zwischenspeicher auf der Platte | 2 708 MB | 0,4 MB dazu |
| Realtime-Mitschnitt (`list_changes`): Zwischenspeicher | 6 085 MB | nichts dazu (bei 24 757 weiteren Abfragen) |
| Dateispeicher | 0 Objekte | 16 Objekte, 1,2 MB |

Vier Board-Zeilen sind noch größer als 1 MB (die größte 5,07 MB): Sie wurden seit dem Update nicht geschrieben und
kosten in diesem Zustand nichts. Die erste Änderung an einer solchen Zeile kostet noch einmal ihre volle Größe, mit der
zweiten Änderung derselben Sitzung wird sie schlank.
