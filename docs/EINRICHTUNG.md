# Einrichtung für den Betreiber (einmalig)

Damit **„Mit Google anmelden"** (PixiNotes-Konto, M479), die **Google-Verknüpfung**
(Kalender/Drive, M442) und **Outlook live** (M466) funktionieren, braucht es je einen
OAuth-Client bei Google und Microsoft. Alle Werte unten sind fertig zum Kopieren.
Nach Teil C einmal neu veröffentlichen (Teil D).

## A. Google

1. Zustimmungsbildschirm: <https://console.cloud.google.com/auth/branding>
   (Projekt anlegen, falls gefragt; App-Name `PixiNotes`, deine E-Mail als Support-Adresse)
2. Zielgruppe „Extern", dich als Testnutzer eintragen: <https://console.cloud.google.com/auth/audience>
3. Client anlegen: <https://console.cloud.google.com/auth/clients/create>
   - Anwendungstyp: **Webanwendung**, Name: `PixiNotes`
   - Autorisierte JavaScript-Quellen:
     ```
     https://hannespix.github.io
     ```
   - Autorisierte Weiterleitungs-URIs:
     ```
     https://dckzqvbrffmemdzamtqr.supabase.co/auth/v1/callback
     ```
   - Client-ID und Clientschlüssel notieren.
4. Supabase → Google einschalten: <https://supabase.com/dashboard/project/dckzqvbrffmemdzamtqr/auth/providers>
   → „Google" → Enable, Client-ID und Client Secret aus Schritt 3 einfügen → Save.
5. Supabase → Weiterleitungen: <https://supabase.com/dashboard/project/dckzqvbrffmemdzamtqr/auth/url-configuration>
   - Site URL:
     ```
     https://hannespix.github.io/pixinotes/
     ```
   - Redirect URLs → „Add URL":
     ```
     https://hannespix.github.io/pixinotes/**
     ```

Hinweis: Kalender (`calendar.readonly`) und Drive (`drive.appdata`) sind bei Google „sensible"
Bereiche. Im Modus „Testing" funktionieren sie für eingetragene Testnutzer (bis 100) ohne
Prüfung durch Google. „Mit Google anmelden" braucht nur E-Mail/Profil.

## B. Microsoft (Outlook, Kalender, OneDrive)

1. App registrieren: <https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/CreateApplicationBlade>
   - Name: `PixiNotes`
   - Kontotypen: **Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten**
   - Umleitungs-URI: Plattform **Single-Page-Anwendung (SPA)**:
     ```
     https://hannespix.github.io/pixinotes/
     ```
   - Registrieren → **Anwendungs-ID (Client-ID)** kopieren.
2. Weitere Umleitungs-URI (gleiche App → Authentifizierung → SPA → URI hinzufügen):
   ```
   https://hannespix.github.io/pixinotes/index.html
   ```
3. API-Berechtigungen → Berechtigung hinzufügen → Microsoft Graph → **Delegiert**:
   ```
   User.Read
   Mail.Read
   Calendars.Read
   Notes.Read
   Files.ReadWrite.AppFolder
   offline_access
   ```

## C. Werte ins Repository

Neue Variable anlegen: <https://github.com/hannespix/pixinotes/settings/variables/actions/new>

| Name | Wert |
|---|---|
| `VITE_GOOGLE_CLIENT_ID` | Client-ID aus A3 (endet auf `.apps.googleusercontent.com`) |
| `VITE_MS_CLIENT_ID` | Anwendungs-ID aus B1 |
| `VITE_MS_TENANT` | `common` |

(Das Client Secret von Google gehört **nur** nach Supabase, nie ins Repository.)

## D. Neu veröffentlichen

<https://github.com/hannespix/pixinotes/actions/workflows/pages.yml> → „Run workflow" →
Branch `claude/notes-whiteboard-design-bnwvxj` → „Run workflow". Nach ~2 Minuten ist
<https://hannespix.github.io/pixinotes/> mit den neuen Werten online (Seite einmal neu laden).

## E. KI-Programme von außen (ChatGPT, Claude) — MCP über das Konto (M565)

Damit Nutzer in ChatGPT oder Claude „@pixinotes erstelle eine Notiz" sagen können, braucht es zweierlei im
Supabase-Projekt: den **OAuth-Server** (Anmeldung der KI-Programme) und die **Edge Function** `pixinotes-mcp` (der
MCP-Server). Beides ist bewusst nicht automatisch geschehen — der Code liegt im Repository, eingeschaltet wird hier.
Hintergrund: [MCP.md](MCP.md) → „Von außen".

### E1. OAuth-Server einschalten

Supabase-Dashboard → Projekt `dckzqvbrffmemdzamtqr` → **Authentication → OAuth Server**:

| Einstellung | Wert |
|---|---|
| OAuth 2.1 Server einschalten | **an** (Beta, in allen Tarifen kostenlos) |
| Authorization Path | `/oauth/consent` |
| Dynamische Registrierung (Dynamic Client Registration) | **an** — Claude und ChatGPT registrieren sich selbst; ohne sie müsste jedes Programm von Hand unter „OAuth Apps" angelegt werden |

Die **Site URL** (Authentication → URL Configuration,
<https://supabase.com/dashboard/project/dckzqvbrffmemdzamtqr/auth/url-configuration>) **muss**
`https://hannespix.github.io/pixinotes` sein. Supabase hängt den Pfad daran (ein Schrägstrich am Ende wird
abgeschnitten): Nutzer landen zur Zustimmung auf
`https://hannespix.github.io/pixinotes/oauth/consent?authorization_id=…` — diese Datei liefert GitHub Pages aus
(`public/oauth/consent.html`), sie springt in die App.

**Unbedingt nachsehen:** Steht dort noch der Standardwert `http://localhost:3000`, scheitert jede Verbindung — so beim
ersten echten Versuch mit Claude (11.12.2026). Im Protokoll sieht das so aus: Das KI-Programm registriert sich
(`POST /auth/v1/oauth/clients/register` → 201), der Anmelde-Start antwortet 302, danach kommt nichts mehr; der Browser
steht auf `http://localhost:3000/oauth/consent?…`. Prüfen ohne Dashboard: Die Zeile `location:` der Antwort auf
`GET /auth/v1/oauth/authorize?…` zeigt das Ziel. Die Zustimmungs-Abfrage der App prüft Supabase zusätzlich gegen die
Herkunft: Sie muss von der Site URL (oder einer Adresse der „Redirect URLs") kommen.

Prüfen: <https://dckzqvbrffmemdzamtqr.supabase.co/.well-known/oauth-authorization-server/auth/v1> zeigt danach JSON
mit `registration_endpoint`.

### E2. Edge Function bereitstellen

Auf einem Rechner mit dem Repository (Node 18+; Supabase-CLI kommt über `npx`):

```bash
npm ci
npm run build:mcp-remote          # baut supabase/functions/pixinotes-mcp/kern.js (~1,5 MB)
npx supabase login
npx supabase functions deploy pixinotes-mcp --no-verify-jwt --project-ref dckzqvbrffmemdzamtqr
```

- `--no-verify-jwt` ist nötig: Das KI-Programm fragt zuerst **ohne** Token an und muss dafür die Antwort
  `401` mit dem Verweis auf die Anmeldung bekommen; mit eingeschalteter JWT-Prüfung weist schon das Gateway ab, und die
  Anmeldung kommt nie in Gang. Die Function prüft jedes Token selbst (Aussteller, Rolle, Ablauf, und beim
  Anmelde-Server nachgefragt).
- Ohne Docker auf dem Rechner: `--use-api` anhängen (gebündelt wird dann bei Supabase).
- Umgebungswerte braucht es **keine**: `SUPABASE_URL` und `SUPABASE_ANON_KEY` stellt Supabase jeder Function von
  selbst. Den Verwaltungs-Schlüssel liest die Function nie. Nur bei einer eigenen Domain für die Function:
  `npx supabase secrets set PIXINOTES_MCP_URL=https://…` (die öffentliche Adresse des Endpunkts).
- Alternative ohne CLI (ein Agent mit dem Supabase-Connector): `kern.js` ist zu groß, um als Text mitgegeben zu
  werden. Der Workflow „Single-File nachbauen" legt den gebauten Kern deshalb als `release/pixinotes-mcp-kern.js` ins
  Repository; bereitgestellt wird nur `supabase/functions/pixinotes-mcp/einstieg-aus-dem-netz.ts` als `index.ts` der
  Function `pixinotes-mcp`, mit „Verify JWT: aus" — darin `COMMIT` durch die Kennung des gewünschten Commits ersetzen.
  Supabase holt die Datei einmal beim Bereitstellen von `raw.githubusercontent.com` und bündelt sie ein; die Function
  läuft danach mit genau diesem Stand. Vorher vergleichen: `sha256sum supabase/functions/pixinotes-mcp/kern.js` (eigener
  Bau desselben Commits) gegen den Abruf der Adresse. (Von GitHub Pages lädt der Bündler nichts.)
- Nach jeder Änderung an `mcp/` oder an der Modul-Logik in `src/lib/`: neu bauen und neu bereitstellen.

Prüfen:

```bash
curl -i -X POST https://dckzqvbrffmemdzamtqr.supabase.co/functions/v1/pixinotes-mcp
#   → HTTP 401, Kopf: www-authenticate: Bearer resource_metadata="…/pixinotes-mcp/oauth-protected-resource"
curl https://dckzqvbrffmemdzamtqr.supabase.co/functions/v1/pixinotes-mcp/oauth-protected-resource
#   → {"resource":"https://dckzqvbrffmemdzamtqr.supabase.co/functions/v1/pixinotes-mcp","authorization_servers":[…]}
```

Sobald die zweite Adresse antwortet, zeigt die App unter **Einstellungen → KI → KI-Programme von außen (MCP)** von
selbst den Abschnitt „Über dein PixiNotes-Konto" mit der Adresse — ein neuer Build der App ist dafür nicht nötig.

### E3. Verbinden (jeder Nutzer selbst)

Adresse: `https://dckzqvbrffmemdzamtqr.supabase.co/functions/v1/pixinotes-mcp`

- **Claude:** Einstellungen → Connectors → „Benutzerdefinierten Connector hinzufügen" → Adresse einfügen → Verbinden.
- **ChatGPT:** Einstellungen → Apps und Connectors → Erweitert → Entwicklermodus einschalten → „Erstellen" → Adresse
  einfügen, Anmeldung „OAuth".

Beide öffnen danach PixiNotes zur Anmeldung und Zustimmung. Trennen: in PixiNotes an derselben Stelle der Einstellungen.

### E4. Wieder abschalten

OAuth Server im Dashboard ausschalten (keine neuen Anmeldungen) und die Function löschen:
`npx supabase functions delete pixinotes-mcp --project-ref dckzqvbrffmemdzamtqr`. Die App zeigt den Abschnitt dann nicht
mehr. An Datenbank und Regeln (RLS) ändert M565 nichts — es gibt keine Migration.
