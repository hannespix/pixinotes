# M585 — Entwicklung schneller: Bauen parallel, eigene Ports je Worktree, weniger feste Pausen
PR: #… (Bauen + Ports), #… (Wartezeiten) · Werkzeuge: `werkzeug/bauen.mjs`, `werkzeug/wartezeiten.mjs`,
`werkzeug/wartezeiten-haken.mjs`, `pruefungen/warten.mjs` · Datum: 2026-12-13

## Warum
Der Besitzer wollte alles auf den Prüfstand stellen, was die Entwicklungsdauer bremst. Gemessen (4 Kerne, 15 GB,
daneben arbeiteten andere Agenten, Last 2–5):
- `npm run build` = `tsc -b && vite build` lief nacheinander, gut 45–50 s; jeder Agent baut mehrmals.
- `tsc -b` war **nie** schneller beim zweiten Mal: mit `noEmit` fehlt ihm seine Ausgabe (`src/App.js`), es hielt den
  Stand deshalb immer für veraltet (`tsc -b --verbose`: „out of date because output file 'src/App.js' does not exist").
- Alle Reihen hatten feste Ports. Zwei Agenten mit derselben Reihe warteten über die Port-Sperren aufeinander
  (früher: EADDRINUSE, je 20 s, bis zu sechsmal).
- 4 953 feste Wartestellen (`waitForTimeout(n)`) in 298 Reihen, zusammen ≈ 57 min.

## Was
- `npm run build` lässt Typprüfung und Web-Build **gleichzeitig** laufen; die Typprüfung ist inkrementell.
- `npm run build:dist` baut nur `dist/` (schnelle Prüfrunden); `npm run check` nur die Typen. Die CI (`pruefen.yml`)
  behält den vollen Typcheck über `npm run build`.
- Jeder Worktree bekommt beim Prüfen einen eigenen Port-Bereich.

## Wie (Architektur)
### Bauen (`werkzeug/bauen.mjs`)
- Startet `tsc -p . --incremental --tsBuildInfoFile node_modules/.cache/pixinotes/tsc.tsbuildinfo` und `vite build`
  nebeneinander, sammelt die Ausgabe je Werkzeug und gibt sie als Block aus (vite-Dateiliste gekürzt, `--voll` zeigt
  alles). Scheitert einer, wird der andere abgebrochen, Rückgabe 1. Keine neue Abhängigkeit.
- Gleich streng: dieselbe `tsconfig.json` (strict, noUnused…, `skipLibCheck` war schon gesetzt). `-b` brauchte das
  Projekt nicht (keine Projekt-Referenzen). Die Info-Datei liegt in `node_modules/.cache` – ein frischer Worktree
  (frisches `npm ci`) prüft beim ersten Mal alles, danach nur, was sich geändert hat (und was davon abhängt).
- Bekannt: Wo die Typprüfung scheitert, liegt in `dist/` trotzdem ein frischer Web-Build (vorher brach `&&` vorher
  ab). Das Bauen meldet „fehlgeschlagen" – wer dann Reihen startet, prüft wissentlich einen Stand mit Typfehlern.
- Woran die Typprüfung hängt (`--generateTrace`): Prüfzeit ~24 s, verteilt über viele Dateien (größte: die beiden
  Hilfe-Overlays mit 2,0 und 1,5 s). Kein einzelner Engpass – deshalb inkrementell statt umbauen.
- `reportCompressedSize: false` (gzip-Größen der 225 Dateien) brachte im Messrauschen nichts und bleibt aus.
- Workflows: `pruefen.yml`, `pages.yml`, `nachtlauf.yml` rufen `npm run build` und laufen damit parallel. Ein Cache
  der Info-Datei in der CI lohnt nicht (vite dauert ohnehin so lang wie die kalte Typprüfung).

### Ports je Worktree (`PN_PORT_VERSATZ`)
- Jede Reihe (außer m285, m297, m309, m345, m381, m438 und m561 – daran arbeitet M584 gerade) liest jeden
  ihrer Ports als `Basis + Number(process.env.PN_PORT_VERSATZ || 0)`: `PORT`, zweite Server (`ALLEIN`, `DAV`,
  `PORT_SEITE`), nachgebaute Datenbank (`SB_PORT`), `DENO_PORT`; die Umgebungs-Schalter `M533_PORT` & Co. bleiben
  vorrangig. `geteiltes-timer-board.mjs` verschiebt den übergebenen Port selbst. m513 prüfte die Adresse mit
  ausgeschriebenem Port – jetzt `${PORT}`.
- `werkzeug/alle-pruefungen.mjs` wählt den Bereich: Hauptstand 0, Worktrees +8000/+16000/+24000 (Wunsch aus dem Pfad,
  sonst ein freier; Sperre `bereich:<n>` im gemeinsamen Sperr-Ordner). Basis 4431–7573 → 12431–31573: die Bereiche
  überlappen nicht, liegen über allen Ports, die fetch/Chromium sperren (höchster 10080; deshalb nicht +1000) und
  unter den Absender-Ports von Linux (32768–60999). Sind alle belegt, teilen sich Läufe einen Bereich; die
  Port-Sperren (jetzt mit dem verschobenen Port) halten sie auseinander. Die EADDRINUSE-Wartelogik bleibt als Netz.
- Port-Sperren erkennen jetzt auch `SB_PORT`, `DAV`, `ALLEIN`, `Number(process.env.X_PORT ?? …)` und
  `mitTimerTeam(5558, …)` (vorher ohne Sperre).
