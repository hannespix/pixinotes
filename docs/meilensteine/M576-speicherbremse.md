# M576 — Visitenkarte trotz vieler Bilder: die Speicherbremse misst, was wirklich im localStorage liegt
PR: siehe Merge-Titel „… (M576)" · Prüfreihe: `pruefungen/m576-speicherbremse.mjs` (Port 5576) · Datum: 2026-12-12

## Warum
Meldung des Besitzers: Beim Anhängen eines Fotos als Visitenkarte an einen Kontakt (M575) kommt **immer**
„Speicher fast voll – die Visitenkarte passt nicht mehr ins Board." Er hat viele Boards mit vielen Bildern.

Ursache: `canEmbed` (`src/lib/nodes.ts`) rechnete `JSON.stringify(boards).length + neu < 4 000 000` — den Stand im
**Arbeitsspeicher** samt aller Bilder als data-URL. Seit M532 liegt jedes Bild ab `AUSLAGERN_AB` (10 000 Zeichen) in
der Geräte-Ablage (IndexedDB), im localStorage steht nur ein Verweis (gut 50 Zeichen). Die Bremse maß also Bilder, die
gar nicht mehr dort liegen (M532 nannte das unter „Grenzen" als „die alte Bremse"). Ab rund 4 Mio. Zeichen Bildern über
alle Boards scheiterte jedes Einbetten. Normale Bilder wichen auf eine Datei-Karte in der Geräte-Ablage aus
(`importFiles.ts`), die Visitenkarte hatte keinen Ausweg.

Nachgestellt (Prüfreihe gegen den Hauptzweig vor M576, Stand wie beim Besitzer: 20 Bilder zu je 250 000 Zeichen auf
vier Boards, im localStorage nur Verweise, 4 k Zeichen): A1 genau die gemeldete Meldung, die Visitenkarte hängt nicht
an; B1 ein eingefügtes Bild wird Datei-Karte (10 von 15 Prüfpunkten rot, s. u.).

## Was der Nutzer merkt
- Visitenkarten, eingefügte Bilder, Bilder in Notizen, bearbeitete Bilder und kleine Anhänge werden wieder
  **eingebettet**, auch wenn auf anderen Boards viele Bilder liegen.
- **„Speicher fast voll"** erscheint nur noch, wenn der localStorage wirklich voll ist (sehr viel Text) oder der Browser
  keine Geräte-Ablage hat (IndexedDB gesperrt). Die Visitenkarte nennt dann den Ausweg (Einstellungen → Sichern & Export
  → „Alles sichern", danach nicht mehr gebrauchte Boards löschen).
- **Neu, zweite Grenze je Board:** Wäre **das Board** mit allen Bildern größer als 5 Mio. Zeichen, sagt der Hinweis
  „Dieses Board ist zu groß für den Abgleich (über 5 MB …)". Die Visitenkarte wird dann nicht angehängt (Ausweg: Bilder
  löschen oder den Kontakt auf ein anderes Board legen); ein eingefügtes Bild wird wie bisher Datei-Karte in der
  Geräte-Ablage; auf einem anderen Board geht es normal weiter.

## Wie (Architektur)
- **`src/lib/nodes.ts`**: `einbettenPruefen(n, boardId?)` → `'ok' | 'voll' | 'board'`; `canEmbed(n, boardId?)` bleibt
  als Kurzform. Ist der Haken `einbettenMass.f` gesetzt (s. u.), rechnet er; sonst die alte, strenge Rechnung (alle
  Boards samt Bildern < 4 Mio. Zeichen). nodes.ts importiert die Ablage bewusst **nicht**: Es steckt auch im MCP-Server
  (`mcp/motor.ts`, gebündelt mit esbuild), der sonst die ganze Speicherschicht mitzöge.
- **`src/lib/einbetten.ts`**: `einbettenBereit()` lädt die Ablage (`ablageModul()`) und wartet auf ihre Probe.
- **`src/store/ablageIdb.ts`** (nachgeladen):
  - `einbettenBereit()`: Probe-Schreiben in die IndexedDB (`pixinotes-ablage-probe`, im selben Zug gelöscht). Gelingt
    sie, setzt sie `einbettenMass.f = einbettenMessen`. Läuft einmal beim Laden des Moduls (also schon beim Start, wenn
    der Stand Bilder hat — dann rechnen auch Wege, die nicht warten, wie Strg+V, mit der Ablage).
  - `einbettenMessen(neu, boardId)`: (1) **gespeicherter Stand** = `speicherAuswahl` ohne Boards + je Board die Länge mit
    Verweisen statt großer data-URLs (`messe`: Ersetzer setzt einen 52-Zeichen-Platzhalter, `VERWEIS_LAENGE`); das neue
    Bild zählt ab `AUSLAGERN_AB` ebenfalls nur mit 52. Grenze `SPEICHER_BUDGET` = 4 Mio. wie bisher → sonst `'voll'`.
    Auch noch nicht gesicherte data-URLs zählen als Verweis (der Leerlauf sichert sie gleich; bis dahin fängt der
    Ersatzspeicher aus M532 ein gescheitertes Schreiben auf). (2) **Board, wie es reist** (mit allen Bildern) + neu
    < `BOARD_BUDGET` = 5 Mio. → sonst `'board'`. Ziel ist `boardId`, sonst das aktive Board.
  - Kosten (M525): gemessen wird nur beim Einbetten. Je **Board-Objekt** merkt sich `massVon` (WeakMap) beide Längen —
    ein unverändertes Board kostet beim nächsten Bild nichts, nur das geänderte wird neu gemessen. Ein Durchlauf mit
    Ersetzer, kein zweites Stringify (die Reise-Länge ergibt sich aus den ersetzten Längen).
  - Rückfall: Scheitert nach der Probe ein Sichern (`A.zaehler.fehler` steigt), rechnet `einbettenMessen` wieder streng.
- **Aufrufer** warten vor dem Prüfen auf `einbettenBereit()` (sonst rechnete das erste Bild einer Sitzung, bevor die
  Ablage geladen ist, streng): `visitenkarte.ts` (beide Wege, mit `boardId`), `importFiles.ts` (einmal je Aufruf),
  `notizBild.ts`, `BildEditorHost.tsx`, Einfügen in `Board.tsx`, `wordNotiz.ts`, `FileCard.tsx`.
- **Meldungen** je Grund: Visitenkarte (zwei neue Texte, `'voll'` mit Ausweg), `importFiles.ts` (je Grund einmal je
  Sitzung, `vollGemeldet` ist jetzt ein Set), `notizBild.ts`, `BildEditorHost.tsx`. Englisch in `src/sprache/en.json`.

### Grenzen beim Abgleich (Quelle)
| Weg | Grenze | Quelle |
|---|---|---|
| PixiNotes-Konto, je Board eine Zeile `board-<id>.json` | `char_length(inhalt) <= 6 * 1024 * 1024` (6 291 456 Zeichen) | `supabase/migrations/20261106120000_konto_dateien.sql`, Bedingung `konto_dateien_groesse` (nie geändert) |
| `konto_schreiben` | schreibt alle geänderten Boards in **einer** Transaktion — eine zu große Zeile lässt den ganzen Zug scheitern | `20261117100000_team_haertung.sql` |
| `board_aendern`, `gast_aendern` (kartenweise) | `length(p_patch::text) > 6000000` → abgewiesen; App schickt Patches über `PATCH_MAX_ZEICHEN` (4 Mio.) gar nicht, sondern das ganze Board | Migrationen `…board_aendern_vorbedingung.sql`, `…gast_aendern_vorbedingung.sql`; `kontoSync.ts` |
| `gast_schreiben`, `freigabe_schreiben` | `p_inhalt` ≤ 12 Mio., die Tabelle darunter aber 6 MiB | `20261117100000_team_haertung.sql` |
| Live-Kanal | keine harte Grenze: Änderungen über `DELTA_MAX_ZEICHEN` (60 000) gehen nur als Anstoß, den Rest holt der Abgleich | `lib/gastSync.ts` |
| Ordner, WebDAV | keine Grenze in der App (eine Datei für den ganzen Stand) | `lib/syncFolder.ts`, `lib/webdav.ts` |
| Google Drive / OneDrive | Boards gehen in einem Stück hoch (`uploadType=media`/`multipart` bzw. `PUT …/content`); ob die Dienste darüber eine Grenze setzen, steht nicht im Code (Vermutung: Drive empfiehlt den einfachen Upload bis 5 MB) | `lib/kontoSync.ts` |

Vor M576 hielt die alte Bremse nebenbei jedes Board unter 4 Mio. Zeichen. `BOARD_BUDGET` (5 Mio.) ersetzt das je Board:
Luft bis zur Konto-Grenze (6,29 Mio.) für Text, der danach noch dazukommt, und unter 5 MB für Drive.

## Prüfreihe
`pruefungen/m576-speicherbremse.mjs` legt den Stand wie beim Besitzer an (leere Seite `/saat` derselben Herkunft:
Bilder in die IndexedDB unter ihrem echten Verweis, im localStorage nur Verweise).
- A Visitenkarte bei 5 Mio. Zeichen Bildern auf vier anderen Boards: angehängt, kein Hinweis, nur Verweise im Stand,
  nach dem Neuladen da (6 Punkte). B Strg+V → Bild-Karte (2). C strenge Rechnung: 4 Mio. Text → „Browser-Speicher fast
  voll" mit Ausweg; ohne IndexedDB (jedes `indexedDB.open` wirft) 3,95 Mio. Bilder im localStorage → abgewiesen; mit
  Platz → angenommen (3). D Board mit 4,96 Mio. Bildern → „zu groß für den Abgleich", Strg+V → Datei-Karte, anderes Board
  → Bild-Karte (3). E Konto (nachgebaut wie m575): Bilder und Visitenkarte gehen ganz ins Konto, keine Zeile über
  6 MiB, Gerät B zeigt die Visitenkarte, bei B nur Verweise im localStorage (6). Z keine Seitenfehler.
- Gegen den Hauptzweig vor M576: 5 grün, 10 rot (A1–A3, A5, B1, B2, C1, D1–D3).
- m303 und m392 füllten das Budget bis auf ~20 000 Zeichen mit Text und erwarteten, dass „jedes echte Bild" es sprengt.
  Mit der Ablage kostet ein Bild nur seinen Verweis — der Ballast füllt das Budget jetzt ganz (4 Mio. Zeichen).

## Grenzen / offen
- Die Board-Grenze gilt auch ohne Konto (ein Board über 5 MB ist auch für Teilen-Links, Versionen und Export schwer).
- Gemessen wird das aktive Board (bzw. das der Visitenkarte). Wer Bilder in den Eingang legt (`importFiles` mit
  `ablegen`), wird gegen das aktive Board geprüft.
- Bilder, die über andere Wege ins Board kommen (Abgleich, Import einer Sicherung, MCP-Hochladen), prüft die Bremse
  nicht — ein Board kann so über 5 MB wachsen; der Konto-Abgleich dieses Boards scheitert dann an der Tabelle. Eine
  Warnung dort wäre ein eigener Schritt.
- Ob Google Drive/OneDrive Boards über 5 MB in einem Stück annehmen, ist nicht geprüft (kein Zugang in den Prüfreihen).
