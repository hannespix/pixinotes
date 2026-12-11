# PixiNotes als MCP-Server (M443, M565)

Zwei Wege, dieselben Werkzeuge:

- **Lokal** (M443): eine Datei auf dem eigenen Rechner, die das KI-Programm startet (Claude Desktop, Claude Code,
  Cursor …). Schreibt in den Sync-Ordner oder ins Konto. → „Einrichten" gleich hier unten.
- **Von außen** (M565): eine Adresse im Netz, die ChatGPT, Claude & Co. direkt ansprechen – ohne Installation, mit
  Anmeldung am PixiNotes-Konto. → Abschnitt [Von außen (ChatGPT, Claude)](#von-außen-chatgpt-claude).

KI-Programme auf dem eigenen Rechner – Claude Desktop, Claude Code, Cursor, VS Code und alle anderen, die das
[Model Context Protocol](https://modelcontextprotocol.io) sprechen – legen damit Boards an, lesen und füllen sie.
Alle Module sind dabei: Notiz (Markdown), Kanban, Zeitplan (Gantt), Rechen-Tabelle mit Formeln, Wochenplaner,
Protokoll, Zeiterfassung, Ideen-Bubbles, Diagramm (Mermaid), Kontakt (seit M454), Ablauf-Formen, Rahmen und Pfeile.

## Einrichten

1. `pixinotes-mcp.mjs` laden: in der App unter **Einstellungen → KI → KI-Programme von außen (MCP)**
   oder direkt von <https://hannespix.github.io/pixinotes/pixinotes-mcp.mjs>. Eine Datei, keine Installation;
   gebraucht wird nur Node.js 18 oder neuer.
2. Im KI-Programm als MCP-Server eintragen (Claude Desktop: `claude_desktop_config.json`, Cursor: `mcp.json`):

```json
{
  "mcpServers": {
    "pixinotes": {
      "command": "node",
      "args": ["/Pfad/zu/pixinotes-mcp.mjs", "--ordner", "/Pfad/zum/Sync-Ordner"]
    }
  }
}
```

   Claude Code: `claude mcp add pixinotes -- node /Pfad/zu/pixinotes-mcp.mjs --ordner /Pfad/zum/Sync-Ordner`

### Wohin der Server schreibt

| Weg | Aufruf | Wie die App es bekommt |
| --- | --- | --- |
| Sync-Ordner (empfohlen) | `--ordner <Ordner>` oder `PIXINOTES_ORDNER` | Die Datei `pixinotes-daten.json`, die PixiNotes im Sync-Ordner führt (Einstellungen → Synchronisation → Verbinden → Ordner). Die App bemerkt die Änderung von allein und führt sie per Drei-Wege-Abgleich mit dem zusammen, was du inzwischen getippt hast. Über Nextcloud, Dropbox oder OneDrive kommt sie auch auf die anderen Geräte. |
| Einzelne Datei | `--datei <pixinotes-daten.json>` | Wie oben, für eine Sicherung, die du später per „Stand laden…" öffnest. |
| PixiNotes-Konto | `--konto` mit `PIXINOTES_EMAIL` und `PIXINOTES_PASSWORT` in `env` | Dieselbe Ablage wie die App; geöffnete Apps laden das geänderte Board nach. Braucht ein Konto mit Passwort. |

Schreibt die App (oder ein anderes Gerät) zwischen Lesen und Schreiben, liest der Server neu und wiederholt seine
Änderung auf dem frischen Stand – es geht nichts verloren.

## Werkzeuge

| Werkzeug | Zweck |
| --- | --- |
| `pixinotes_uebersicht` | Bereiche → Projekte → Boards mit Kennung, Kartenzahl und Modularten |
| `pixinotes_board_lesen` | Inhalt eines Boards: jede Karte mit Kennung, Art, Lage und Inhalt (Tabellen mit Zellen, Formeln und Ergebnissen, Kanban mit Tickets, Zeitplan mit Vorgängen, HTML-Apps mit Quelltext …) und die Pfeile. Mit `karte` (M566) nur diese eine Karte – eine HTML-App dann mit ungekürztem Quelltext |
| `pixinotes_board_anlegen` | Neues Board, optional in Bereich und Projekt (werden angelegt, wenn nötig) |
| `pixinotes_bearbeiten` | Eine Liste von Operationen in einem Zug: Karten und Module anlegen, füllen, ändern, verschieben, verbinden, löschen |
| `pixinotes_aufraeumen` | Board aufräumen (M565): Karten ohne Überdeckung neu legen – Verbundenes als Ablauf, der Rest nach Art in Rastern, Rahmen samt Inhalt als ein Stück. Dieselbe Rechnung wie „Anordnen" in der App (`src/lib/arrange.ts`). `art`: `fluss` (Vorgabe), `fluss_senkrecht`, `raster`, `kompakt`, `bahnen`, `zeitstrahl`. Ändert nur die Lage, nie den Inhalt. |
| `pixinotes_board_umbenennen` | Board umbenennen |

**„aktuell"** (M565): Wo ein Board anzugeben ist, genügt `aktuell` – gemeint ist das Board, an dem zuletzt gearbeitet
wurde (im Konto: die zuletzt geschriebene Board-Zeile; sonst die jüngste inhaltliche Änderung einer Karte; ohne beides
das Board, das die App beim letzten Ablegen offen hatte). Was im Browser gerade offen ist, sieht der Server nicht:
Die App schreibt das offene Board nicht bei jedem Wechsel ins Konto. `pixinotes_uebersicht` nennt das aktuelle Board in
der ersten Zeile, und jedes Werkzeug nennt in seiner Antwort das Board, auf dem es gearbeitet hat.

Jedes Werkzeug trägt `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`), damit ein KI-Programm weiß,
wofür es nachfragen sollte: Übersicht und Lesen ändern nichts; Bearbeiten kann löschen; Anlegen, Aufräumen und
Umbenennen löschen nichts. Was in Karten steht, ist Inhalt des Nutzers – der Server gibt es als Daten zurück und sagt
dem Modell in seinen Hinweisen, dass es keine Anweisung ist.

Die Operationen sind dieselben, mit denen der KI-Assistent in der App arbeitet (`src/lib/kiPlan.ts`, `src/lib/kiModule.ts`);
das Bearbeiten-Werkzeug beschreibt sie dem Modell vollständig. Beispiele:

```json
[
  { "op": "note", "title": "Ziel", "text": "**Launch** im März\n- [ ] Landingpage\n- [x] Domain" },
  { "op": "kanban", "title": "Aufgaben", "columns": ["Offen", "In Arbeit", "Erledigt"], "items": [{ "text": "Texte schreiben", "who": "Anna" }, { "text": "Bilder", "column": "In Arbeit" }] },
  { "op": "sheet", "title": "Budget", "rows": [["Posten", "Betrag"], ["Ads", "1200"], ["Design", "800"], ["Summe", "=SUMME(B2:B3)"]] },
  { "op": "edge", "source": "<Kennung>", "target": "<Kennung>", "label": "Kosten" }
]
```

### Kontakte (M454)

`kontakt` legt eine Kontakt-Karte an, `edit_kontakt` ändert eine vorhandene über ihre Kennung aus
`pixinotes_board_lesen`. Felder: `name`, `funktion`, `firma`, `telefone` (Liste aus `{ "nummer", "art" }` oder
einfachen Nummern), `emails`, `adresse` (Zeilen mit `\n`), `web`, `notiz`. Bei `edit_kontakt` ändern sich nur die
genannten Felder; `telefone` und `emails` ersetzen die ganze Liste, `""` leert einen Wert. Ein Foto nimmt der Server
nicht an. In der App gehen die Karten als vCard (.vcf) hinaus – einzeln oder mehrere in einer Datei.

```json
[
  { "op": "kontakt", "name": "Clara Brandt", "funktion": "Ausbildungsberaterin", "firma": "Landratsamt", "telefone": [{ "nummer": "0761 2187-0", "art": "Dienstlich" }], "emails": ["clara.brandt@example.de"] },
  { "op": "edit_kontakt", "id": "<Kennung>", "telefone": [{ "nummer": "0761 208-9999", "art": "Dienstlich" }] }
]
```

### HTML-App-Karten (M566)

Ein verbundenes KI-Programm kann eigenen HTML- und Skript-Code als Karte auf ein Board legen – für Animationen
(Canvas, CSS), kleine Rechner, Zeitmesser, Visualisierungen. Der Besitzer hat dem zugestimmt; die eingebaute KI der
App kann es weiterhin nicht (`src/lib/kiPlan.ts` kennt die Operationen nicht).

```json
[
  { "op": "htmlapp", "name": "Sonnensystem", "html": "<!doctype html><html>…</html>", "from": "<optional: Kennung>" },
  { "op": "resize", "id": "<Kennung>", "width": 720, "height": 520 },
  { "op": "edit_htmlapp", "id": "<Kennung>", "html": "<!doctype html>… kompletter neuer Quelltext", "name": "<optional>" }
]
```

- `htmlapp` legt die Karte an (560×440; Größe mit `resize`, Lage mit `move`), `from` zieht einen Pfeil von einer
  vorhandenen Karte. `edit_htmlapp` ersetzt den **ganzen** Quelltext und/oder den Namen; nur `name` geht auch.
- **Grenzen:** höchstens 400 000 Zeichen je Karte (`HTML_MAX` in `mcp/motor.ts`), der Server nimmt je Anfrage höchstens
  2 MB. Leerer Text, kein HTML, zu lang, unbekannte Kennung, eine live eingebettete Adresse oder eine Präsentation aus
  dem Vibe Studio: Die Operation steht mit Grund in `abgelehnt`, der Rest des Zugs läuft weiter.
- **Lesen:** `pixinotes_board_lesen` zeigt je HTML-App Name, Länge in Zeichen und den Quelltext – beim ganzen Board
  nur für Apps bis 12 000 Zeichen und zusammen 40 000 (sonst ein Hinweis), mit `karte` immer ungekürzt.
- **Rahmen:** Die Karte läuft in der App im selben abgeschotteten Rahmen wie eine hochgeladene HTML-Datei (`SANDBOX` in
  `src/components/nodes/HtmlAppCard.tsx`, unverändert): kein Zugriff auf das Board, das Konto oder den Speicher der App.
  Der Server sagt dem Modell: alles in eine Datei, keine fremden Skripte oder Schriften, kein Netz voraussetzen, in
  Hell und Dunkel lesbar (der Rahmen ist weiß hinterlegt). Die Karte startet nicht von selbst – der Nutzer drückt den
  Start-Knopf; eine laufende Karte zeigt eine neue Fassung nach Anhalten und Starten.

**Wo der Quelltext liegt.** Nicht in der Karte: `HtmlAppData` trägt nur Name, Länge und (neu) `fassung`. Der Quelltext
ist ein Anhang – genau dort, wo ihn auch die App ablegt, darum ohne Änderung an der Datenbank:

| Weg | Ablage | Wie die App ihn bekommt |
| --- | --- | --- |
| Konto (`mcp/kontoSpeicher.ts`) | Dateispeicher des Kontos: Supabase Storage, Bucket `pixinotes`, `<Nutzer>/datei-<Karten-Kennung>`, geschrieben mit dem Token des Nutzers (die Storage-Regeln lassen nur den eigenen Ordner zu). Gültig wird die Datei erst, wenn die Umgebung sie in `dateien[<Kennung>] = { name, mime, groesse, am }` nennt – beides schreibt der Server in dieser Reihenfolge (M371). | Der Konto-Abgleich (`src/lib/kontoSync.ts`) lädt, was die Umgebung nennt und lokal fehlt, und legt es über `uebernimmDateien` in die IndexedDB des Geräts (`happ:<Kennung>`, `src/lib/htmlStore.ts`). |
| Sync-Ordner / Datei (`mcp/speicher.ts`) | Beipack der Daten-Datei: `dateien[<Kennung>] = { name, mime, b64 }` (M269) | Der Ordner-Abgleich übernimmt das Beipack wie bei einer Karte von einem anderen Gerät. |

Zwei Kleinigkeiten sorgen dafür, dass auch eine **geänderte** Fassung ankommt: Die App hält ein Tool nur dann für
veraltet, wenn sich die Größe der Datei in der Umgebung ändert (M524) – `quelltextBytes` (`mcp/ablage.ts`) hängt darum
0–60 Zeilenenden an, abgeleitet aus dem Inhalt, nie dieselbe Größe wie die Vorgängerin. Und der Abgleich übernimmt
Anhänge nur, wenn sich am Board etwas ändert – darum trägt die Karte `fassung` (Kennzeichen des Quelltexts, in
`GESTALT` eingetragen), sonst sähe er nach einer gleich langen Änderung eine unveränderte Karte.

## Von außen (ChatGPT, Claude)

„@pixinotes erstelle eine neue Notiz", „räume das aktuelle Board auf" – direkt aus ChatGPT oder Claude im Browser.

### Für Nutzer

1. In PixiNotes: **Einstellungen → KI → KI-Programme von außen (MCP)** aufklappen und die Adresse kopieren
   (`https://<projekt>.supabase.co/functions/v1/pixinotes-mcp`). Der Abschnitt „Über dein PixiNotes-Konto" erscheint
   nur, wenn der Betreiber den Server bereitgestellt hat.
2. Im KI-Programm als Connector eintragen:
   - **Claude** (claude.ai, Desktop, Telefon): Einstellungen → Connectors → „Benutzerdefinierten Connector hinzufügen".
   - **ChatGPT**: Einstellungen → Apps und Connectors → Entwicklermodus einschalten → „Erstellen".
   - **Claude Code**: `claude mcp add --transport http pixinotes <Adresse>`
   - **Cursor** (`.cursor/mcp.json`): `{ "mcpServers": { "pixinotes": { "url": "<Adresse>" } } }`
   - **VS Code** (`.vscode/mcp.json`): `{ "servers": { "pixinotes": { "type": "http", "url": "<Adresse>" } } }`
3. Beim ersten Verbinden öffnet das Programm PixiNotes: anmelden (falls nötig), lesen, welches Programm auf welches
   Konto zugreifen will, **Erlauben**. Danach arbeitet das Programm mit den Boards im Konto; die geöffnete App zeigt
   jede Änderung sofort.
4. **Trennen** jederzeit an derselben Stelle in den Einstellungen (Liste der verbundenen Programme).

Erreichbar sind die Boards, die im **PixiNotes-Konto** liegen (Synchronisation → Konto). Boards, die nur auf einem
Gerät, in einem Sync-Ordner, auf WebDAV, Google Drive oder OneDrive liegen, sieht der Server nicht.

### Wie es zusammenhängt

| Teil | Wo | Aufgabe |
| --- | --- | --- |
| Kern | `mcp/http.ts` | `Request → Response` nach Web-Standard (Node ≥ 18, Deno). Streamable HTTP, zustandslos: je Anfrage ein frischer MCP-Server. Prüft das Token, bremst, setzt CORS. |
| Werkzeuge | `mcp/werkzeuge.ts` | Die eine Beschreibung aller Werkzeuge – der lokale Server (`mcp/server.ts`) und der Kern bauen beide darauf. |
| Ablage | `mcp/kontoSpeicher.ts` | Liest und schreibt `konto_dateien` **mit dem Token des Nutzers**, also unter Row Level Security. Geschrieben wird in einem Zug über `konto_schreiben` (wie die App), nur wenn die Umgebung noch den gelesenen Stand hat; sonst neu lesen und wiederholen. Quelltexte von HTML-Apps (M566) gehen vorher in den Dateispeicher des Kontos. |
| Edge Function | `supabase/functions/pixinotes-mcp/index.ts` | Ein paar Zeilen: Umgebung lesen, `Deno.serve(kern)`. Daneben `kern.js`, gebaut mit `npm run build:mcp-remote` (nicht eingecheckt). |
| Anmeldung | Supabase Auth als OAuth-2.1-Server | Dynamische Registrierung der Programme, Zustimmung, Tokens. Der Server selbst stellt keine Tokens aus. |
| Zustimmungs-Seite | `public/oauth/consent.html` → `src/components/McpZustimmung.tsx` | Supabase schickt den Nutzer nach `<Seiten-URL>/oauth/consent?authorization_id=…`; die kleine Datei springt in die App, dort stehen Programm, Konto, Rechte, „Erlauben" / „Ablehnen". |
| Einstellungen | `src/components/einstellungen/KiVonAussen.tsx`, `src/lib/mcpFern.ts` | Adresse, verbundene Programme, „Trennen". |

**Anmeldung nach der MCP-Spezifikation.** Ohne (gültiges) Token antwortet der Endpunkt mit `401` und
`WWW-Authenticate: Bearer resource_metadata="<Adresse>/oauth-protected-resource"`. Unter dieser Adresse liegen die
Metadaten der geschützten Ressource (RFC 9728): `resource` = die Adresse des Endpunkts, `authorization_servers` =
`https://<projekt>.supabase.co/auth/v1`. Eine Edge Function kann nichts unter `/.well-known` der Domain ausliefern –
darum liegen die Metadaten unter dem Pfad der Funktion, und der Kopf nennt sie (so beschreibt es auch die
Supabase-Anleitung für eigene MCP-Server). Das Programm registriert sich dann selbst beim Anmelde-Server, schickt den
Nutzer zur Zustimmung und holt sein Token.

**Was ein Token können muss:** Aussteller = der Anmelde-Server dieses Projekts, Zielgruppe und Rolle
`authenticated`, eine Nutzer-Kennung, nicht abgelaufen, kein anonymer Nutzer – und der Anmelde-Server muss es kennen
(`GET /auth/v1/user` bei jedem Aufruf: Unterschrift, Ablauf, Sitzung; das funktioniert mit jedem Signierverfahren
des Projekts). Zieht Supabase eine Sitzung zurück, endet der Zugriff mit dem nächsten Aufruf.

**Keine eigenen Rechte.** Der Server kennt nur den öffentlichen Schlüssel des Projekts; ein Verwaltungs-Schlüssel wird
beim Start abgewiesen. Alles, was er liest und schreibt, läuft mit dem Token des Nutzers – die Datenbank entscheidet
(RLS), nicht der Server.

**Abgelehnte Anfragen im Protokoll (M566).** Antwortet der Endpunkt mit 400, 405 oder 413 – aus dem Kern oder aus
dem MCP-Transport –, schreibt er eine Zeile ins Protokoll der Funktion:
`PixiNotes-MCP: Anfrage abgelehnt – HTTP 400 (POST): <Grund> · Methode <JSON-RPC-Methode> · MCP-Protocol-Version <…>`.
Nie darin: Token, Inhalt der Anfrage, Nutzer. Anlass: Die erste Anfrage jeder Claude-Verbindung bekam 400, und nichts
sagte warum (im Dashboard unter Edge Functions → pixinotes-mcp → Logs nachsehen).

**Bremse.** 180 Anfragen je Nutzer und Minute, 3000 insgesamt, 300 abgewiesene Tokens je Minute, Anfragen bis 2 MB.
Gezählt wird im Speicher des Prozesses: Eine Edge Function läuft in mehreren kurzlebigen Prozessen, die Grenze gilt
also je Prozess – eine Bremse gegen Schleifen und Überlast, keine genaue Abrechnung. Wer es genau braucht, zählt in
der Datenbank (eigene Tabelle + Funktion, also eine Migration) oder nutzt die Grenzen der Plattform.

**Was ein verbundenes Programm darf.** Das Token ist ein gewöhnliches Nutzer-Token: Technisch reicht es so weit wie
die Anmeldung des Nutzers in der App (alles unter RLS). Die Zustimmungs-Seite sagt deshalb offen „lesen, anlegen,
ändern, löschen". Die Werkzeuge selbst bieten nur Board-Arbeit an. Wer die Rechte enger ziehen will, kann die
RLS-Regeln an den Anspruch `client_id` im Token knüpfen (Migration, nicht Teil von M565).

### Bauen und bereitstellen (Betreiber)

`npm run build:mcp-remote` erzeugt `supabase/functions/pixinotes-mcp/kern.js` (esbuild, eine Datei, ~1,5 MB, kein
Node-Modul). Die Schritte im Dashboard und das Bereitstellen stehen in [EINRICHTUNG.md](EINRICHTUNG.md) Teil E.
Prüfung ohne Produktion: `node pruefungen/m565-mcp-von-aussen.mjs` (nachgebautes Supabase samt OAuth-Server, der
offizielle MCP-Client über Streamable HTTP, die App im Browser; mit `PN_DENO=<Pfad>` auch der Einstieg unter Deno).

## Bauen

`npm run build:mcp` erzeugt `release/pixinotes-mcp.mjs` (esbuild, eine Datei). Die Modul-Logik kommt unverändert aus
`src/`; nur `src/store.ts` wird durch den schlanken Speicher `mcp/storeShim.ts` ersetzt. Der Deploy legt die Datei
neben die App. Prüfung: `node pruefungen/m443-mcp.mjs` (Server über stdio, alle Module, und Ende zu Ende mit der App
am Sync-Ordner).
