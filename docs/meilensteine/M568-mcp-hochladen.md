# M568 — KI-Programme legen Bilder und Dateien aufs Board (MCP)
PR: siehe Merge · Prüfreihe: `pruefungen/m568-mcp-hochladen.mjs` · Datum: 2026-12-12

## Warum
Wunsch des Eigentümers: „Baue ein PixiNotes-Werkzeug, das das Hochladen von Bildern und Dateien erlaubt – per MCP von
Claude." Bisher konnte ein verbundenes KI-Programm Notizen, Module und HTML-Apps anlegen (M443, M565, M566), aber kein
Bild und keine Datei.

Das eigentliche Problem ist nicht die Karte, sondern der Weg zum Inhalt: Ein KI-Programm kann einem Werkzeug nur
übergeben, was es selbst als Argument schreibt. Einen Anhang aus dem Gespräch bekommt es zu sehen, nicht als Bytes in
die Hand. „Nur Base64" wäre für echte Fotos und PDFs nutzlos.

## Was
- Neues Werkzeug **`pixinotes_hochladen`** (beide Server): legt ein Bild oder eine Datei als Karte auf ein Board. Die
  Endung des Namens bestimmt die Art (png, jpg, gif, webp, svg → Bild; sonst Datei-Karte).
- Fünf Wege zum Inhalt, genau einer je Aufruf – die Beschreibung des Werkzeugs sagt dem Modell, wann welcher taugt:
  `text` (SVG, Markdown, CSV … bis 1 000 000 Zeichen), `base64` (Datei bis 1 MB), `url` (der Server holt, bis 20 MB),
  Upload in zwei Schritten (`upload_anfordern` → curl → `upload_kennung`, bis 50 MB, nur Konto), `pfad` (nur der lokale
  Server, nur aus `--dateien-aus`-Ordnern).
- Dieselbe Operation `{"op":"hochladen", …}` in `pixinotes_bearbeiten` für `text` und `base64`.
- `pixinotes_board_lesen` zeigt Bilder und Dateien mit Name, Typ, Größe (und erkanntem Text) – nie den Inhalt.
- Hinweise des Servers sagen offen: Ein Anhang aus dem Gespräch lässt sich nicht durchreichen.
- Version des Servers: 1.3.0.

## Wie (Architektur)
- **`mcp/hochladen.ts`** (neu, ohne Node-Module): Grenzen (`TEXT_MAX`, `BASE64_MAX`, `ADRESSE_MAX`, `ADRESSE_ZEIT_MS`,
  `ADRESSE_SPRUENGE`, `BILD_EINBETTEN_MAX`, `DATEI_EINBETTEN_MAX`, `BOARD_EINBETTEN_MAX`, `SVG_MAX`), die Liste der
  Arten `TYPEN` mit Prüfung der ersten Bytes, `dateiNameSaeubern`, `svgPruefen`, `bildMasse`, `inhaltPruefen`,
  `ipGesperrt`/`adressePruefen`/`adresseHolen`, `quelleLesen(op, hilfen)` (genau eine Quelle → geprüfter `Inhalt`).
- **`mcp/motor.ts`**: `ausfuehren(stand, board, ops, hilfen)` liest die Quellen VOR dem gemeinsamen Speicher
  (WeakMap `geprueft` – bei einer Wiederholung nach gleichzeitigem Schreiben wird nichts zweimal geholt); `hochladen()`
  baut mit `makeImage`/`makeFile` genau die Karten der App; `bildOderDateiLesen` für das Lesen.
- **`mcp/werkzeuge.ts`**: `serverBauen(sp, opt)` mit `ServerOptionen { holen, aufloesen, pfadLesen }`; das Schema des
  Werkzeugs zeigt `pfad` nur mit `pfadLesen`, `upload_*` nur, wenn die Ablage `uploadAdresse` kann.
- **`mcp/ablage.ts`**: `Anhang { text? | bytes? | liegt? }`, `Speicher.anhangMax`, `uploadAdresse?`, `uploadPruefen?`,
  `anhangLoeschen?`.
- **`mcp/kontoSpeicher.ts`**: Dateien Byte für Byte in `pixinotes/<Nutzer>/datei-<Kennung>`; signierte Upload-Adresse
  (`POST /storage/v1/object/upload/sign/…` mit dem Token des Nutzers, ohne `x-upsert`); Prüfen über Auskunft +
  Teil-Abruf (`Range`); `KONTO_DATEI_MAX` 50 MB. **`mcp/speicher.ts`**: Beipack mit Bytes, `anhangMax` 10 MB.
- **`mcp/http.ts`**: `FernKonfig.holen`/`aufloesen` (Vorgabe `Deno.resolveDns`). **`mcp/server.ts`**:
  `--dateien-aus`/`PIXINOTES_DATEIEN_AUS`, `pfadLeser` (echter Pfad muss im freigegebenen Ordner liegen), `dns.lookup`.
- **Wo es liegt:** Bild bis 400 KB als data-Adresse in `image.data.src` (im Board). Alles andere als Datei-Karte, Inhalt
  im Dateispeicher + `umgebung.dateien[<Kennung>]` bzw. im Beipack; bis 300 KB zusätzlich `file.data.dataUrl`.
  Kein neues Feld an den Karten – `src/lib/sicherGestalt.ts` bleibt, wie es ist. In `src/` ändert sich nur die Hilfe.
- **Keine Migration, keine neue Regel:** Die signierte Adresse stellt Supabase aus, wenn der Nutzer im Ordner anlegen
  darf („pixinotes eigene Dateien anlegen", `20261106120000_konto_dateien.sql`).
- Abweichung vom ersten Entwurf: kein Argument „Art Bild/Datei" – die Endung entscheidet (eine als Datei erzwungene
  PNG zeigt die App trotzdem als Bild; ein PDF lässt sich nicht zum Bild erklären).

## Grenzen / offen
- **Anhänge aus dem Gespräch** kann kein Chat-Programm weiterreichen. Bleibt: selbst aufs Board ziehen, eine Adresse
  nennen, oder (mit Befehlszeile) der Upload in zwei Schritten.
- **Signierte Upload-Adresse** läuft durch den Kontext des KI-Programms: ein Platz, zwei Stunden (fest), ein Upload,
  bis 50 MB; nichts lesen, nichts löschen. Sie steht in keiner Protokollzeile. Aufs Board kommt die Datei erst durch
  Schritt 2 mit Anmeldung und Prüfung.
- **Waisen:** Eine hochgeladene Datei ohne Schritt 2 bleibt im Dateispeicher, bis der Nutzer „Speicher aufräumen"
  (M529) ausführt – dort erscheint sie nach einem Tag. Der Server räumt selbst nur weg, was die Prüfung im zweiten
  Schritt nicht besteht. Ein zeitgesteuertes Aufräumen bräuchte eine Migration (nicht gebaut).
- **Nur gelesen, nicht am echten Dienst geprüft:** das Format der Antwort beim Ausstellen der Adresse, dass der Upload
  ohne `apikey` durch das Gateway geht, die Feldnamen der Auskunft (`size`, `content_type`), Teil-Abrufe, und ob
  `Deno.resolveDns` in der Edge-Laufzeit erlaubt ist (wenn nicht: es gelten die Prüfung der Adresse und jedes
  Weiterleitungs-Ziels). Die Prüfreihe stellt den Dienst nach, wie die Dokumentation ihn beschreibt.
- **DNS-Umschalten** zwischen Auflösen und Holen lässt sich mit `fetch` nicht schließen (die Laufzeit holt über den
  Namen). Der Server holt ohne jede Anmeldung und nur über https/443.
- Ein Upload über zwei Schritte ist immer eine Datei-Karte (auch ein kleines Bild); bei Bildern verlangt Schritt 2 den
  richtigen `Content-Type`.
- Große Rasterbilder werden nicht verkleinert (die App rechnet beim eigenen Import auf 1600 px herunter; der Server
  hat keinen Bild-Kodierer) – über 400 KB werden sie eine Datei-Karte, die das Bild zeigt.
- HTML wird nicht als Datei angenommen (dafür die HTML-App, M566); HEIC/TIFF/BMP gehen als Datei, nicht als Bild.
