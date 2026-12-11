# M566 — KI-Programme von außen legen HTML-App-Karten an und ändern sie
PR: #269 · Prüfreihe: `pruefungen/m566-mcp-html-apps.mjs` · Datum: 2026-12-11

## Warum
Ein verbundenes KI-Programm (Claude, ChatGPT über die Schnittstelle aus M443/M565) sollte eine animierte Karte auf ein
Board bringen – Canvas, CSS-Animation, ein kleines Werkzeug. Die Schnittstelle kannte die Kartenart `htmlapp` nicht;
das Modell wich auf Notizen und Diagramme aus. Der Besitzer hat zugestimmt, dass ein Programm, das er selbst verbunden
hat, eigenen HTML- und Skript-Code auf seine Boards legen darf.

Nebenbei: Der Server für draußen beantwortet die allererste Anfrage jeder Claude-Verbindung mit 400, und im Protokoll
der Funktion stand nicht, warum.

## Was
- `{"op":"htmlapp","name":"…","html":"<vollständiges HTML-Dokument>","from":"<optional>"}` legt eine HTML-App-Karte an
  (560×440; `resize` und `move` wie bei jeder Karte).
- `{"op":"edit_htmlapp","id":"<Kennung>","html":"…","name":"…"}` ersetzt Quelltext und/oder Namen.
- `pixinotes_board_lesen` zeigt HTML-Apps mit Name, Länge in Zeichen und Quelltext; lange Apps gekürzt bzw. mit
  Hinweis, vollständig über den neuen Parameter `karte`.
- Grenze 400 000 Zeichen je Karte; Abgelehntes steht mit deutschem Grund in `abgelehnt`.
- In der App erscheint die Karte wie eine hochgeladene HTML-Datei: derselbe abgeschottete Rahmen, Start-Knopf. Eine
  geänderte Fassung läuft nach Anhalten und Starten.
- Gilt für beide Server: lokal (stdio, Sync-Ordner/Datei/Konto) und von außen (Edge Function).
- Abgelehnte Anfragen (400, 405, 413) stehen mit Status und Grund im Protokoll des Servers für draußen.

## Wie (Architektur)
**Wo der Quelltext liegt.** Die Karte (`HtmlAppData` in `src/types.ts`) trägt ihn nicht – nur `name`, `size` und neu
`fassung`. Die App hält ihn in der IndexedDB (`happ:<Kennung>`, `src/lib/htmlStore.ts`) und reicht ihn als Anhang
weiter: im Konto als Datei im Dateispeicher (Supabase Storage, Bucket `pixinotes`, `<Nutzer>/datei-<Kennung>`, M329),
die erst gilt, wenn `umgebung.json` sie in `dateien[<Kennung>]` nennt (M371); im Sync-Ordner als Beipack `dateien` der
Daten-Datei (M269). Die Schnittstelle schreibt auf genau diesen Wegen – **keine Migration, keine neue Regel**: Die
Storage-Regeln für den eigenen Ordner gibt es seit `20261106120000`.

- `mcp/ablage.ts`: `Anhang`, `Speicher.sichern(stand, geaendert, anhaenge)`, `Speicher.anhangLesen(id)`,
  `quelltextBytes(text, vorher)`.
- `mcp/kontoSpeicher.ts`: `sichern` lädt Anhänge zuerst in den Dateispeicher (`POST /storage/v1/object/pixinotes/…`,
  `x-upsert`, Token des Nutzers), danach nennt die Umgebung sie (`dateien`, über `konto_schreiben` wie bisher).
  `anhangLesen` holt eine Datei (`/object/authenticated/…`).
- `mcp/speicher.ts`: dasselbe über das Beipack `dateien[id] = { name, mime, b64 }`.
- `mcp/motor.ts`: `HTML_MAX`, `quelltextPruefen`, Operationen `htmlapp` / `edit_htmlapp` in `zusatz`, `ausfuehren`
  gibt `anhaenge` zurück (ohne Karten, die im selben Zug wieder gelöscht wurden), `quelltextWunsch` + `htmlAppLesen`
  für das Lesen (12 000 Zeichen je Karte, 40 000 je Board; mit `karte` ungekürzt), `appKennung` (dieselbe
  Karten-Kennung, wenn der Zug nach einem Schreib-Konflikt wiederholt wird – sonst blieben Waisen im Dateispeicher).
- `mcp/werkzeuge.ts`: `VERSION` 1.2.0, `instructions` und Beschreibung ergänzt, `pixinotes_board_lesen` mit `karte`.
- `src/lib/sicherGestalt.ts`: `htmlapp.fassung` in `GESTALT` (M522).

**Warum `fassung` und die Zeilenenden.** Zwei Eigenheiten des Abgleichs der App, beide durch Gegenproben belegt
(Prüfreihe B9/B10 schlagen ohne sie fehl):
1. `kontoLesen` hält ein Tool nur für veraltet, wenn sich die **Größe** der Datei in der Umgebung ändert (M524). Eine
   gleich lange Änderung („rot" → „blau") bliebe unbemerkt. `quelltextBytes` hängt darum 0–60 Zeilenenden an, bestimmt
   aus dem Inhalt (FNV-Summe), und nie so viele, dass die Größe der Vorgängerin herauskommt.
2. `uebernimmDateien` läuft nur, wenn die Zusammenführung am Board etwas ändert – Zeitfelder zählen nicht
   (`lib/abgleichZeiten.ts`). `fassung` (Kennzeichen des Quelltexts, `stempel`) macht die neue Fassung zu einer
   Änderung der Karte.

**Sicherheit.** `SANDBOX` in `HtmlAppCard.tsx` ist unverändert; der Quelltext nimmt in der App denselben Weg wie eine
hochgeladene Datei (Anhang → `uebernimmDateien` → `htmlUebernehmen`), die Karte läuft durch `GESTALT`. Die eingebaute
KI der App bekommt die Operationen nicht (`lib/kiPlan.ts` unverändert).

**400 im Protokoll.** `mcp/http.ts`: `ablehnungZeile` baut aus Status, HTTP-Methode, Grund (Antwort des Kerns bzw. des
Transports), JSON-RPC-Methode und `MCP-Protocol-Version` eine Zeile; `FernKonfig.melden` (Vorgabe `console.warn`).
Ein leerer Körper heißt jetzt „Die Anfrage hat keinen Inhalt." statt „kein gültiges JSON".

## Grenzen / offen
- **Ursache der 400-Antwort nicht behoben** – aus dem Code nicht eindeutig. Kandidaten: eine erste Anfrage, die keine
  `initialize` ist und eine `MCP-Protocol-Version` trägt, die das SDK (1.32.2) nicht kennt; ein POST ohne Inhalt; ein
  Stapel. Die neue Protokollzeile unterscheidet sie.
- Nicht gegen das echte Supabase geprüft: ob der Dateispeicher das OAuth-Token eines KI-Programms annimmt und
  `x-upsert` unter den Regeln greift (die App schreibt dort mit der Anmeldung des Nutzers, dieselbe Rolle).
- Die Karte startet nicht von selbst; eine laufende Karte lädt eine neue Fassung erst nach Anhalten und Starten.
- Ein Gerät, das mehrere Fassungen verpasst hat, erkennt die neueste nur an der Größe – mit etwa 1:60 fällt sie mit
  der zuletzt gesehenen zusammen; die nächste Änderung heilt es.
- Löscht die Schnittstelle eine HTML-App, bleibt ihre Datei im Dateispeicher, bis die App das nächste Mal selbst
  schreibt und aufräumt (wie bei jeder von außen gelöschten Karte).
- Wird nur der Name geändert, trägt die Datei in der Umgebung den alten Namen, bis die App schreibt (ohne Wirkung auf
  die Karte).
- Präsentationen aus dem Vibe Studio und live eingebettete Adressen lassen sich nicht über die Schnittstelle ändern.
- Der Rahmen sperrt das Netz nicht (keine CSP, wie bei hochgeladenen Dateien); das Modell wird nur angewiesen, ohne
  Netz auszukommen. An Board, Konto und Speicher der App kommt der Code nicht.
- Die Edge Function muss nach dem Merge neu bereitgestellt werden (`npm run build:mcp-remote`, EINRICHTUNG.md Teil E).
