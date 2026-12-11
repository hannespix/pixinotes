# M565 — PixiNotes aus ChatGPT und Claude: MCP über das Konto, mit Anmeldung und Zustimmung
PR: #265 · Prüfreihe: `pruefungen/m565-mcp-von-aussen.mjs` · Datum: 2026-12-09

## Warum
Wunsch des Besitzers: „Können wir analog wie im Repo vave.log eine MCP-Schnittstelle erstellen, damit wir einen
PixiNotes-Account direkt mit einer beliebigen KI von außen ansprechen können? Ich will z. B. auf ChatGPT oder Claude
sagen: @pixinotes erstelle eine neue Notiz, räume das aktuelle Board auf."

Seit M443 gibt es einen MCP-Server — aber nur lokal (stdio): Eine Datei auf dem eigenen Rechner, die das KI-Programm
startet. ChatGPT und Claude im Browser erreichen nur Server im Netz (Streamable HTTP über HTTPS, Anmeldung per
OAuth 2.1).

## Was
- **Ein Endpunkt im Netz** (`https://<projekt>.supabase.co/functions/v1/pixinotes-mcp`), den man in Claude oder
  ChatGPT als Connector einträgt. Dieselben Werkzeuge wie lokal, Ablage = das PixiNotes-Konto des angemeldeten Nutzers.
- **Anmeldung und Zustimmung**: Das Programm meldet sich selbst beim Anmelde-Server an (Supabase Auth als
  OAuth-2.1-Server, dynamische Registrierung); der Nutzer landet in PixiNotes auf einer ruhigen Seite: welches
  Programm, welches Konto, was es darf (lesen · anlegen und ändern · löschen), „Ablehnen" / „Erlauben". Nicht
  angemeldet → erst anmelden, dann kommt die Anfrage von selbst zurück (auch über ein Neuladen hinweg).
- **Einstellungen → KI → „KI-Programme von außen (MCP)"**: Adresse zum Kopieren, je ein Satz für Claude und ChatGPT,
  die verbundenen Programme mit „Trennen". Der Abschnitt erscheint nur, wenn unter der Adresse wirklich der
  PixiNotes-Server antwortet — nachgesehen wird erst beim Aufklappen.
- **Neues Werkzeug `pixinotes_aufraeumen`** (auch lokal): legt Karten ohne Überdeckung neu, mit derselben Rechnung wie
  „Anordnen" in der App. Arten: `fluss`, `fluss_senkrecht`, `raster`, `kompakt`, `bahnen`, `zeitstrahl`.
- **„aktuell" als Board-Angabe** (auch lokal): das Board, an dem zuletzt gearbeitet wurde. Die Übersicht nennt es in
  der ersten Zeile, jede Antwort nennt das Board, auf dem gearbeitet wurde.
- **Nichts davon ist in der Produktion eingeschaltet.** Der Betreiber schaltet den OAuth-Server ein und stellt die
  Function bereit (docs/EINRICHTUNG.md Teil E). Bis dahin sieht die App aus wie vorher.

## Wie (Architektur)
**Server** (`mcp/`)
- `mcp/werkzeuge.ts` — `serverBauen(speicher)`: die EINE Beschreibung aller sechs Werkzeuge (Titel, Beschreibung,
  `annotations`), für beide Server. `mcp/server.ts` ist nur noch der stdio-Einstieg.
- `mcp/http.ts` — `httpKern(konfig)`: `Request → Response` nach Web-Standard, ohne Node-Modul (Node ≥ 18, Deno).
  Streamable HTTP zustandslos (`WebStandardStreamableHTTPServerTransport`, `sessionIdGenerator: undefined`,
  `enableJsonResponse`), je Anfrage ein frischer Server. Reihenfolge: OPTIONS (CORS) → Metadaten
  (`…/oauth-protected-resource`, RFC 9728) → nur POST → Bremse → Bearer-Token → Ansprüche (`anspruechePruefen`:
  Aussteller `<projekt>/auth/v1`, Zielgruppe und Rolle `authenticated`, `sub` = UUID, `exp`, nicht anonym) →
  `GET /auth/v1/user` (kennt der Anmelde-Server das Token, gehört es diesem Nutzer?) → Bremse je Nutzer → Körper
  (JSON, ≤ 2 MB, kein Stapel) → MCP. Ohne/mit untauglichem Token: `401` +
  `WWW-Authenticate: Bearer resource_metadata="…"`. `schluesselPruefen` weist einen Verwaltungs-Schlüssel ab.
- `mcp/kontoSpeicher.ts` — Ablage `konto_dateien`, jetzt auch mit **gegebenem Token** (`anmeldung: { token, userId }`).
  Schreiben in einem Zug über `rpc/konto_schreiben` mit Vorbedingung (Version der Umgebung); „vorbedingung" →
  `Konflikt` → `werkzeuge.ts` liest neu und wiederholt (bis viermal). Vorher wurden Boards einzeln und ohne
  Vorbedingung abgelegt. Die Reihe der Umgebung bleibt erhalten, `activeId` fasst der Server nicht an. Liest
  `updated_at` je Board (`Stand.geschrieben`).
- `mcp/ablage.ts` — `Speicher`, `Konflikt`, `stempel` ohne Node-Module; `mcp/speicher.ts` behält den Datei-Speicher.
- `mcp/motor.ts` — `aufraeumen` (rein rechnend, `computeArrangement` aus `src/lib/arrange.ts`; die gemessene
  Kartengröße kennt nur die App, darum `kartenGroesse`: feste Größe, sonst aus dem Inhalt geschätzt, eher zu groß),
  `ueberlappungen`, `aktuellesBoard`, `MEINT_AKTUELL`. `ausfuehren` erledigt alles Asynchrone VOR dem Setzen des
  gemeinsamen Speichers (`storeShim`) und leert ihn danach — sonst könnten sich zwei Nutzer im selben Prozess mischen.
- Bau: `werkzeug/mcp-fern-bauen.mjs` (`npm run build:mcp-remote`, esbuild `platform: 'neutral'`, bricht ab, wenn ein
  Node-Modul im Bündel landet) → `supabase/functions/pixinotes-mcp/kern.js` (**1,51 MB**, nicht eingecheckt:
  `.gitignore`). Gemeinsames mit dem lokalen Bau in `werkzeug/mcp-gemeinsam.mjs`. Einstieg
  `supabase/functions/pixinotes-mcp/index.ts`: liest `SUPABASE_URL`, `SUPABASE_ANON_KEY`, wahlweise
  `PIXINOTES_MCP_URL`; `Deno.serve(kern)`.

**App**
- `public/oauth/consent.html` — die Datei unter dem Pfad, zu dem Supabase schickt (`<Seiten-URL>/oauth/consent`;
  GitHub Pages liefert `consent.html` ohne Endung aus). Prüft die Kennung und springt mit `?mcp-zustimmung=<id>` in
  die App. Der Service Worker lässt Navigationen ans Netz durch; die portable Datei ist nicht betroffen.
- `src/App.tsx` — ein Blick beim Start (`mcpZustimmungNoetig`: Parameter in der Adresse oder gemerkte Anfrage
  `localStorage pixinotes-mcp-zustimmung`, 15 min) lädt `src/components/McpZustimmung.tsx` nach.
- `src/lib/mcpFern.ts` — `mcpAdresse`, `mcpBereit`, `anfrageLesen`, `entscheiden`, `verbindungen`, `trennen`: dieselben
  Aufrufe wie `supabase.auth.oauth.*` in supabase-js, direkt über REST mit `kontoAnfrage` (kein SDK im Paket):
  `GET/POST /auth/v1/oauth/authorizations/<id>[/consent]`, `GET/DELETE /auth/v1/user/oauth/grants`.
  `sichereRueckkehr`: Wohin es nach der Entscheidung geht, nennt der Anmelde-Server — geöffnet wird nur https, http
  zum eigenen Rechner und App-eigene Schemata, nie `javascript:`/`data:`. Namen von außen werden gesäubert und gekürzt.
- `src/components/einstellungen/KiVonAussen.tsx` — der Abschnitt im Aufklapper (Zeilen-Muster der Einstellungen).
- Stil: `src/styles/72-netz-nur-inhalt-formen.css` (`.mcp-zu*`, `.mcp-adresse`). Texte: `src/sprache/en.json`.

**Geklärt aus der Supabase-Dokumentation** (Guides „Build your own MCP server", „MCP Authentication", „Getting
Started with OAuth 2.1 Server")
- Die Function braucht **`verify_jwt` aus** (`--no-verify-jwt` bzw. `[functions.pixinotes-mcp] verify_jwt = false`):
  Sonst weist das Gateway die erste Anfrage ohne Token selbst ab, und das Programm erfährt nie, wo es sich anmelden
  soll. Die Function prüft jedes Token selbst.
- Die Metadaten der Ressource liegen bei einer Edge Function **unter dem Pfad der Function**
  (`…/pixinotes-mcp/oauth-protected-resource`), nicht unter `/.well-known` der Domain; der `WWW-Authenticate`-Kopf
  nennt die Adresse. Der Kern beantwortet zusätzlich jeden Pfad, der auf `/oauth-protected-resource…` endet.
- Supabases eigene Middleware prüft Tokens über JWKS und verlangt dafür asymmetrische Schlüssel. Dieser Kern fragt
  stattdessen den Anmelde-Server (`/auth/v1/user`) — das geht mit jedem Signierverfahren des Projekts (auch HS256)
  und bemerkt eine beendete Sitzung sofort; Preis: ein zusätzlicher Aufruf je Anfrage.
- Zustimmungs-Adresse = Site URL (ohne Schrägstrich am Ende) + Authorization Path + `?authorization_id=…`.

**Entscheidungen**
- *Gebaute Datei nicht einchecken:* 1,5 MB Erzeugnis, das bei jeder Änderung an `src/lib/` veraltet — und eine
  ständige Konfliktquelle paralleler PRs (wie früher `release/pixinotes.html`). Gebaut wird vor dem Bereitstellen.
- *Keine `supabase/config.toml`:* Sie würde beim nächsten `supabase config push` mehr als diese eine Einstellung
  berühren; das Flag `--no-verify-jwt` genügt.
- *Bremse im Speicher statt in der Datenbank:* 180/min je Nutzer (wie vave.log), dazu 3000/min gesamt und 300
  abgewiesene Tokens/min. Sie gilt je Prozess der Function — gegen Schleifen und Überlast, keine Abrechnung. Genau
  ginge es nur mit einer Zähltabelle (Migration); bewusst nicht gebaut.
- *„aktuell" ohne Änderung an der App:* `umgebung.activeId` taugt allein nicht — die App schreibt die Umgebung nur bei
  Änderungen am Aufbau neu; wer das Board wechselt und weiterarbeitet, schreibt nur dieses Board (gemessen: m565 C9
  war damit rot). Den Wechsel jedes Mal ins Konto zu schreiben, hieße ein Schreiben ohne inhaltliche Änderung auf
  jedem Gerät (M472/M524). Darum: die zuletzt geschriebene Board-Zeile (`updated_at`), sonst die jüngste inhaltliche
  Änderung einer Karte (M453), bei Gleichstand (in einem Zug abgelegt) `activeId`. Gleichstand heißt im Konto genau
  dieselbe Zeit (die Datenbank stempelt alle Zeilen eines Schreibens gleich); ein Fenster von zwei Sekunden hielt in
  der Prüfreihe einen schnellen Wechsel für einen Zug (C9 je nach Lauf rot).
- *Abschnitt in den Einstellungen nur, wenn der Server antwortet:* So gibt es nach dem Merge keine Adresse, die ins
  Leere führt, und nach dem Bereitstellen keinen neuen Build.

## Geprüft (ohne Produktion)
`node pruefungen/m565-mcp-von-aussen.mjs` — Supabase samt OAuth-Server als HTTP-Server im Node-Prozess nachgebaut, die
Function = der gebaute Kern, gesprochen mit dem offiziellen MCP-Client (`@modelcontextprotocol/sdk`):
- A Zugang: 401 + Kopf, Metadaten, der offizielle Client findet Anmelde-Server und Registrierung; zehn untaugliche
  Tokens; CORS, Methoden, Körper; Verwaltungs-Schlüssel; Bremse.
- B Werkzeuge: Liste und `annotations`, anlegen, Notiz, lesen, aufräumen (66 Überdeckungen → 0), zwei Nutzer, zwei
  Nutzer gleichzeitig.
- C Offene App: Notiz erscheint ohne Klick; Rennen App gegen Server (Vorbedingung greift, nichts verloren);
  Aufräumen am Bildschirm gemessen (37 → 0); „aktuell" folgt dem Wechsel.
- D Zustimmung: der ganze OAuth-Weg mit dem offiziellen Client (Registrierung → Zustimmung in der App → Code →
  Token → Werkzeuge), zweites Mal ohne Rückfrage, Ablehnen, abgelaufen, Skript-Adresse, nicht angemeldet.
- E Einstellungen: Adresse, Kopieren, Liste, Trennen; nichts, solange der Server fehlt.
- F Einstieg unter Deno (nur mit `PN_DENO`), G Quellen.

## Grenzen / offen
- **Gegen echtes Supabase ist nichts gelaufen.** Angenommen, nicht gemessen: das Verhalten des OAuth-Servers (Beta) —
  Form der Antworten von `/oauth/authorizations` und `/user/oauth/grants` (aus `auth-js` abgelesen), Site URL +
  Pfad, dass „Trennen" auch laufende Sitzungen beendet (die App verspricht nur „spätestens nach einer Stunde"); dass
  GitHub Pages `/oauth/consent` aus `consent.html` bedient; dass ChatGPT und Claude die Metadaten unter dem Pfad der
  Function annehmen (der offizielle Client tut es); Unterschiede der Edge-Laufzeit zu Deno.
- **Nur Boards im PixiNotes-Konto.** Was nur lokal, im Sync-Ordner, auf WebDAV, Google Drive oder OneDrive liegt,
  erreicht der Server nicht. Geteilte Boards anderer (Freigaben) und Anhänge im Dateispeicher ebenfalls nicht.
- **Rechte des Tokens:** Es ist ein Nutzer-Token — technisch so weit wie die Anmeldung in der App (unter RLS). Die
  Zielgruppe lässt sich nicht an diesen Endpunkt binden. Enger ginge es über RLS-Regeln auf `client_id`
  (Migration; nicht Teil von M565).
- **Kartengröße beim Aufräumen ist geschätzt**, wo die Karte keine feste Höhe hat. Sehr lange Notizen können nach dem
  Aufräumen größere Lücken haben als in der App.
- **Kein Rückgängig für Änderungen von außen** in der App (wie bei jedem anderen Gerät); „Versionen" hilft.
- Die Function muss nach Änderungen an `mcp/` oder der Modul-Logik neu gebaut und bereitgestellt werden — von Hand.

## Nachtrag: Bereitstellen ohne Rechner mit dem Repository

Beim ersten Bereitstellen (Freigabe des Eigentümers) nahm das Verwaltungs-Werkzeug den Kern nicht an: Es erwartet die
Dateien als Text, und `kern.js` hat auch verkleinert 865 KB. Erster Versuch: den Kern neben die App legen und von
GitHub Pages laden — der Bündler von Supabase lehnt diese Herkunft ab („Cannot import from hannespix.github.io").
`raw.githubusercontent.com` nimmt er an (mit einer Adresse geprüft, die es nicht gibt: „Module not found" statt
„Cannot import"). Deshalb legt der Workflow „Single-File nachbauen" den Kern als `release/pixinotes-mcp-kern.js` ins
Repository, und `supabase/functions/pixinotes-mcp/einstieg-aus-dem-netz.ts` lädt ihn von einem festen Commit. Gebündelt
wird beim Bereitstellen: Die Function läuft mit genau diesem Stand, bis sie neu bereitgestellt wird. Der Weg über die
CLI (`index.ts` + lokales `kern.js`) bleibt.
