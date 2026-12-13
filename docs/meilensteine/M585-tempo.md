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
- Jede Reihe liest jeden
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

### Wartezeiten (`pruefungen/warten.mjs`, `werkzeug/wartezeiten.mjs`)
- `werkzeug/wartezeiten.mjs` zählt je Reihe die festen Pausen (`waitForTimeout(<Zahl>)`, `setTimeout(r, <Zahl>)`),
  mit Zeilen (`… m371`), Häufigkeit der Werte (`--werte`) und `--json`. Eine Pause mit Kommentar auf derselben Zeile
  gilt als begründet (`ohneGrund`). Gezählt wird je Stelle, nicht je Schleifendurchlauf – deshalb misst
  `werkzeug/alle-pruefungen.mjs m371 --wartezeiten` zusätzlich die echte Pausenzeit beim Lauf
  (`werkzeug/wartezeiten-haken.mjs` hängt sich per `--import` an `page.waitForTimeout`, Ausgabe je Zeile).
- `pruefungen/warten.mjs`: `warteBis(fn)` (Bedingung, Fehler zählen als „noch nicht"), `bild(P)` (zwei gezeichnete
  Bilder), `stabil(fn, { ruhe })`, `gespeichert(P, bedingung)`, `ansichtRuhig(P)` (Transform der Fläche steht),
  `escapeZu(P)` (Escape, bis ein modaler Dialog/Menü weniger offen ist), `geladen(P)` (Fläche oder Dialog da).
- Umgestellt: 20 Reihen mit den größten Wartesummen außerhalb von M584 (m285, m297, m309, m345, m381, m561 und die
  Seitenleiste blieben unberührt). Die Live-Reihen M364–M391/M510/M512 teilen sich Helfer (Gerät laden, Gruppe
  auf/zu, Einstellungen, Vorführen starten, Escape) – die sind einmal umgestellt, eigene `warteBis`-Schleifen fragen
  alle 50 statt 200 ms und werten einen Fehler mitten im Umbau als „noch nicht" (`Promise.resolve().then(fn).catch`).
  Dazu je Reihe die langen Folgen: Folienwechsel per Folienzähler, Einpassen per `ansichtRuhig`, Neuladen per
  `gespeichert`, Dialoge per `waitFor`. Pausen, deren Länge geprüft wird („hält elf Sekunden", „startet NICHT von
  allein", „was in 1,5 s reist", Abgleich-Takt 12 s), stehen mit `// M585 bewusst fest: …`.
- Gefunden beim Umstellen: Wer früher fragt, trifft öfter auf einen Rahmen, der gerade ausgetauscht wird
  (`Frame has been detached` in m371 C4) – solche Abfragen fangen den Fehler jetzt als „noch nicht" ab.
- Prüfreihe m585 C1: Reihen ab M588 dürfen höchstens 8 s feste Pausen ohne Begründung haben.

### Bahnen
Gemessen an 20 Reihen (m266 m271 m283 m291 m295 m300 m312 m315 m332 m353 m378 m415 m428 m441 m477 m504 m519 m527
m563 m575), je einmal, daneben fremde Last 5–8 auf 4 Kernen:

| Bahnen | Wanduhr | Summe der Reihen | rot im ersten Lauf |
|---|---|---|---|
| 2 | 10,3 min | 1 116 s | 2 (m295 D3, m315 A4) |
| 3 | 7,0 min | 1 076 s | 2 (m295 D3, m315 A4) |
| 4 | 5,7 min | 1 188 s | 1 (m315 A4) |

- Mehr Bahnen machten keine Reihe zusätzlich rot. m519 blieb überall grün. m315 A4 ist immer rot, auch allein
  (`html[data-design="agency"] .modal-backdrop` hat ein `backdrop-filter`); m295 D3 („Zustand gespeichert" nach 500 ms
  Pause) ist auch allein und ohne Port-Versatz wackelig – beides vorbestehend, als Folgeaufgabe gemeldet.
- Ab 4 Bahnen wird jede einzelne Reihe ~10 % langsamer (die vier Kerne sind voll). **Empfehlung: `--bahnen 3`** als
  Standard für Agenten (`--geaendert --bahnen 3`), 4 nur ohne fremde Last (docs/AGENTEN.md, Regel 8).

### `--geaendert`
- Die Namensregel war zu großzügig: Ein Reihen-Wort, das nur der Anfang eines langen Datei-Worts ist, zog ganze
  Familien mit (`seite` aus `42-netz-seitenleiste.css` → m335-pdf-seiten, m358-letzte-seite …). Jetzt zählt es erst
  ab drei Vierteln der Wortlänge. Beispiel M584: 51 → 47 Reihen; M582 (30) und M583 (9) unverändert.
- Weiter grob bleibt die Regel „nennt die Datei" (bis 30 nennende Reihen): Änderungen an Hilfe, Navigation oder
  `Board.tsx` wählen viele Reihen. Das ist gewollt (sicher statt schnell); wer weiß, was er tut, nennt die Reihen.

### Weitere Bremsen (nicht umgebaut)
- Lange Live-Reihen warten fachlich: „tippt gerade" (2,7 s), Abgleich-Takt (12,5 s), Bubbles-Simulation (~4 s Ruhe).
  Das sind Eigenschaften der App, keine Prüf-Pausen – schneller nur mit steuerbarer Uhr in der App.
- Chromium- und Serverstart je Reihe kosten 1–2 s – bei 300 Reihen wenige Minuten, nicht der Engpass.
- `npm ci` 11 s. Die CI (~1 min) bleibt, wie sie ist.
