# M573 — KI-Programme holen Dateien ab (auch die aktuelle Word-Datei) und setzen Pixi, Mops und Boxer (MCP)
PR: #PRNUMMER · Prüfreihe: `pruefungen/m573-mcp-gute-laune-und-dateien.mjs` · Datum: 2026-12-12

## Warum
Zwei Wünsche aus dem Gebrauch der Schnittstelle (M443, M565, M566, M568):

1. Die „Gute Laune"-Karten – Pixi (M501), Mops und Boxer (M570), Flüssige Schrift (M500) – ließen sich von außen
   nicht anlegen. `lib/kiPlan.ts` kennt sie nicht (mit Absicht: Die eingebaute KI soll Inhalt bauen, keinen Schmuck),
   also kannte sie auch `pixinotes_bearbeiten` nicht.
2. Seit M569 ist eine bearbeitete Word-Datei eine Notiz mit `data.word`; ihre aktuelle .docx entsteht im Browser bei
   Bedarf aus der Notiz. Über die Schnittstelle sah ein KI-Programm nur den Text. „Gib mir die aktuelle Word-Datei"
   ging nicht – und überhaupt kam keine Datei wieder heraus (`pixinotes_board_lesen`: Name, Typ, Größe, nie Inhalt).

## Was
- **Vier Operationen in `pixinotes_bearbeiten`:** `pixi`, `hund` (`rasse`: `mops` | `boxer`), `fluessig`,
  `edit_schmuck`; dazu `edit_title` für diese drei Arten (Name bzw. Text). Felder und Beispiele: `docs/MCP.md`
  („Schmuck"). Die Beschreibung des Werkzeugs und die Hinweise des Servers sagen dem Modell: nur auf Wunsch setzen.
- **`pixinotes_board_lesen`** zeigt Schmuck-Karten mit Art, Name und Einstellung und nennt eine Word-Notiz als solche
  („Word-Notiz – entstand aus der Datei „…"").
- **Neues Werkzeug `pixinotes_datei_abrufen`** (`board`, `karte`, `fassung?`: `aktuell` | `original`, `als?`: `auto` |
  `adresse` | `bild`): Datei-Karte, Bild-Karte, jede Notiz als Word-Datei; bei einer Word-Notiz die aktuelle Fassung
  oder das Original. Kleine Textdateien kommen als Text, ein Bild auf Wunsch zum Ansehen, alles andere als
  Download-Adresse für 15 Minuten (Konto) oder als Datei in einem freigegebenen Ordner (lokal, `--dateien-nach`).
  Nie Base64.
- Version des Servers: 1.4.0. Acht Werkzeuge.

## Wie (Architektur)
- **`mcp/motor.ts`**: `schmuck(o, b, place)` (in `zusatz` eingehängt) baut die Karten mit `makePixi`, `makeHund`,
  `makeFluessig` aus `src/lib/nodes.ts` – dieselbe Fabrik wie das ＋-Menü – und setzt nur Werte, die auch die Karte
  selbst setzt: `name` (gesäubert, `SCHMUCK_NAME_MAX` 40), `farbe` (Pixi: ein Wert aus `PIXI_FARBEN`, angesprochen
  über ein Wort; Flüssige Schrift: `akzent`), `schlafen: false`, `zaeh`, `lebendig: true`. Vorgaben werden wie in
  `PixiCard`/`HundCard`/`FluessigCard` nicht gespeichert (`updateNodeData` mit `undefined` nimmt das Feld heraus).
  `schmuckLesen(n)` für das Lesen. Die Gestalt-Prüfung (`lib/sicherGestalt.ts`: `pixi`, `hund`, `fluessig`) brauchte
  kein neues Feld. `opsBeschreibung()` nennt die vier Operationen.
- **`mcp/abruf.ts`** (neu, ohne Node-Module): `karteAbrufen(n, fassung, als, { sp, dateiSchreiben? })`.
  `quelleVon` sagt, was eine Karte an Datei trägt (Anhang · errechnet/eingebettet · Bild aus dem Netz · Grund);
  die aktuelle Word-Fassung errechnet `docxAusBloecken` aus `src/lib/wordSchreiben.ts` – derselbe Schreiber wie in
  der App, derselbe Stand ergibt dieselben Bytes. Grenzen: `TEXT_DIREKT_MAX` 100 000, `BILD_ANSEHEN_MAX` 1 MB,
  `ABRUF_GILT_S` 900, `ABRUF_AUFRAEUMEN_MS` eine Stunde.
- **`mcp/ablage.ts`**: `Speicher.anhangBytes(id, max)` (Pflicht), `anhangAuskunft?`, `abrufAdresse?`, `abrufAblegen?`,
  `abrufAufraeumen?`.
- **`mcp/kontoSpeicher.ts`**: `abrufAdresse(art, kennung, name, giltS)` holt eine signierte Lese-Adresse
  (`POST /storage/v1/object/sign/pixinotes/<Nutzer>/<art>-<kennung>`, `{ expiresIn }`, Token des Nutzers), prüft,
  dass der Dienst sie für genau diesen Platz ausgestellt hat, und baut die Adresse selbst aus dem eigenen, kodierten
  Pfad und dem Token der Antwort (rohe und kodierte Pfade des Dienstes gehen beide; sonst geht nichts weiter); `abrufAblegen` schreibt
  `<Nutzer>/abruf-<kennung>` (`ABRUF_PREFIX`), `abrufAufraeumen` löscht dort, was älter als eine Stunde ist (höchstens
  25, nie etwas anderes). Liegt die Datei schon als Anhang im Dateispeicher (`datei-<Karten-Kennung>`: Datei-Karte,
  Word-Original), zeigt die Adresse direkt darauf.
- **`mcp/speicher.ts`**: `anhangBytes` aus dem Beipack der Sync-Datei.
- **`mcp/werkzeuge.ts`**: das Werkzeug; `ServerOptionen.dateiSchreiben`; die Beschreibung nennt je nach Server nur
  die Wege, die es dort gibt. `readOnlyHint` ist `true`, außer der lokale Server darf schreiben.
- **`mcp/server.ts`**: `--dateien-nach "<Ordner>"` / `PIXINOTES_DATEIEN_NACH`; `dateiSchreiber(ordner)`: nur der
  letzte Teil des Namens, kein führender Punkt, `flag: 'wx'` (nie überschreiben, keiner Verknüpfung folgen), gleiche
  Datei bleibt, sonst Nummer `(2)` … `(99)`.
- **`src/lib/kontoAufraeumen.ts`**: „Speicher aufräumen" kennt `abruf-` und zählt es nach der Schonfrist (24 h) immer
  als verwaist – gleich, ob es die Karte noch gibt.

**Wo die abrufbare Datei liegt, und warum das keinen Kreisel macht:** Errechnetes liegt unter
`pixinotes/<Nutzer>/abruf-<Karten-Kennung>-<Stempel des Inhalts>`. Der Platz gehört zu keiner Karte: Die Umgebung
(`umgebung.dateien`) nennt ihn nicht, kein Board verweist auf ihn, `lib/kontoSync.ts` kennt nur `datei-`/`zustand-`.
Kein Gerät lädt ihn, keines schreibt seinetwegen; ein Abruf ändert weder ein Board noch die Umgebung (M524: nichts,
was von selbst entsteht, darf ein Hochladen auslösen – hier entsteht es gar nicht erst in einem Stand).

**Keine Migration, keine neue Regel:** Die Regeln „pixinotes eigene Dateien lesen/anlegen/aendern/loeschen" aus
`20261106120000_konto_dateien.sql` gelten für den ganzen Ordner `<Nutzer>/…`. Signierte Lese-Adressen mit dem Token
des Nutzers nutzt die App schon für Teilen-Links (`lib/linkTeilen.ts`, `<Nutzer>/link-…`). Kein Verwaltungs-Schlüssel.

## Geprüft (`pruefungen/m573-mcp-gute-laune-und-dateien.mjs`)
Supabase ist als echter HTTP-Server nachgebaut (Gerüst aus m568, dazu die signierte Lese-Adresse mit Ablauf und
stellbarer Uhr); gesprochen wird mit dem offiziellen MCP-Client; Word-Dateien liest ein eigener Leser und python-docx.
- **A (12)** Schmuck-Karten an der Schnittstelle: genau die Karte der Fabrik, Wünsche, Ablehnungen, Lesen, Einstellen.
- **D (23)** Abrufen an der Schnittstelle: Text, Adresse (Bytes gleich, 900 s, nur dieses Objekt, läuft ab), Bild,
  Notiz als Word-Datei, Ablehnungen, zwei Nutzer, Aufräumen, Board unverändert, nichts Geheimes im Protokoll.
- **B (13)** mit der offenen App: Pixi zu sehen und die Augen folgen dem Zeiger, der Mops bellt, die Flüssigkeit
  rechnet; gleiche Gestalt wie die Karten aus dem ＋-Menü; Einstellen von außen erscheint ohne Klick; zweites Gerät;
  in Ruhe schreibt niemand.
- **W (15)** Word mit zwei Geräten: bearbeiten → die abgerufene .docx enthält die Änderung und ist Byte für Byte der
  Download der App; Original Byte für Byte; sechs Abrufe, dann 9 s ohne ein Schreiben; „Speicher aufräumen".
- **C (10)** lokaler Server: ohne `--dateien-nach` keine Datei; mit: nur in den Ordner, nie hinaus, nie über Vorhandenes.
- **G (8)** Quellen.

## Grenzen / offen
- **Die Download-Adresse läuft durch den Kontext des KI-Programms** (und womöglich in den Gesprächsverlauf). Sie
  öffnet 15 Minuten lang genau eine Datei zum Lesen; wer sie in dieser Zeit sieht, kann die Datei laden. Kürzer wäre
  für einen Menschen, der im Gespräch klickt, zu knapp. Wer das nicht will: lokaler Server mit `--dateien-nach`.
- **Am echten Dateispeicher nicht gelaufen.** Dass Supabase die Lese-Adresse mit dem Token aus der OAuth-Anmeldung
  ausstellt, folgt aus den Regeln und aus dem gleichen Weg in `linkTeilen.ts`; geprüft ist es am nachgebauten Dienst.
  Nach dem Bereitstellen der Edge Function einmal am echten Konto abrufen (Word-Notiz, PDF-Karte, kleines Bild).
- **Ein Bild aus dem Netz** (`src` ist eine http-Adresse) holt der Server nicht – die Antwort nennt die Adresse.
- **Ein Anhang, den noch kein Gerät hochgeladen hat**, ist für den Server nicht da (Meldung mit dem Hinweis, PixiNotes
  auf dem Gerät zu öffnen). Das Original einer Word-Notiz gibt es nur, solange es im Konto bzw. im Beipack liegt.
- **Schmuck:** Die Rasse eines Hundes lässt sich nicht ändern; die Größe der Karten ändert `resize` wie bei jeder
  Karte. Was eine Figur gerade tut (Blick, Aktion, Schlaf), ist Anzeige und über die Schnittstelle nicht zu sehen.
- **`readOnlyHint: true` am Konto**, obwohl der Server eine errechnete Datei bereitlegt: Das Board und alles, was ein
  Gerät sieht, bleibt unverändert; der Abruf-Platz ist ein Zwischenlager, das der Server selbst wieder räumt.
- Die eingebaute KI der App kennt weder die Schmuck-Operationen noch das Abrufen (dort lädt der Nutzer selbst herunter).
