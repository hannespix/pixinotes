# M563 — Einstellungen neu: ein Blatt aus aufklappbaren Bereichen, vier Schalter weniger
PR: #262 · Prüfreihe: `pruefungen/m563-einstellungen-neu.mjs` (Port 5563) · Datum: 2026-12-07

## Warum
Wunsch des Besitzers: „die Optionen nochmal richtig stark überarbeiten und auch viel einfacher machen … welche
Optionen überhaupt noch sinnvoll sind … richtig schick und sauber" und als Nachtrag: „ein bisschen mehr Akkordeons
und thematisch sauberer … clean und übersichtlich, die Optionen sauber und vor allem einheitlich gelöst".
Vorher: drei Reiter (Darstellung · Daten · Dienste), `Settings.tsx` mit 1 781 Zeilen, 706 Wörter auf den drei
Reitern (821 mit den Aufklappern), Häkchen neben Umschaltern, sechs Arten von Erklärtext.

## Was
- **Ein Blatt, neun aufklappbare Bereiche** statt Reitern: Aussehen · Board · Schreiben & Stift · Suche · KI ·
  Synchronisation · Konten & Kalender · Sichern & Export · Zurücksetzen. Jede Kopfzeile zeigt rechts ihren Stand
  („System · Klassisch", „Nicht verbunden", „Gesichert heute"). Beim Öffnen ist nur „Aussehen" aufgeklappt – oder
  genau der Bereich, auf den ein Verweis zeigt (dorthin wird gerollt). Was offen war, merkt sich die Sitzung.
- **Jede Option an einem Ort**, bei dem, wozu sie gehört: Rechtschreibung und Handschrift bei „Schreiben & Stift";
  Gehirn, Text in Bildern und Inhalte von Dokumenten bei „Suche"; Hintergrund, Einrasten, Bewegung und Pfeilschatten
  bei „Board".
- **Ein Zeilenmuster**: Name links, höchstens ein kurzer Satz darunter, Bedienelement rechts. **Drei Bedienelemente**:
  Schalter (an/aus), Segment (zwei bis vier Alternativen), Auswahlfeld (mehr – die Anzeigegröße ist jetzt eines).
  Ausnahme mit Absicht: die fünf Akzentfarben bleiben Farbpunkte (ein Auswahlfeld zeigte die Farbe nicht).
- **Status zuerst, Formular danach** (Synchronisation, KI, Konten, OneNote): eine Statuszeile mit einem Knopf
  („Nicht verbunden · Verbinden", „Aus · Einrichten"); Weg und Felder erscheinen erst nach dem Klick. Verbunden steht
  oben, womit (Konto/Ordner/WebDAV, Name, letzter Abgleich) samt „Abmelden"/„Trennen"; ein weiterer Weg über
  „Weiterer Weg · Verbinden".
- **Seltenes im kleinen Aufklapper** (zweite Ebene, tiefer wird nicht geschachtelt): Betreiber-Felder (Supabase-URL,
  Anon-Key, Client-IDs, Tenant), CORS-Hilfe für WebDAV, Passwort-Anmeldung, Konto verwalten (Speicher aufräumen, Konto
  löschen), Team-Ordner je Projekt, Gehirn (Bereiche, Anbieter, Einbettungs-Modell, Index), Modell-Vorschläge, MCP.
- **Suche** oben im Fenster: zeigt nur passende Bereiche, aufgeklappt, der Treffer ist markiert.
- **Gefährliches getrennt**: „Alles leeren" steht für sich im abgesetzten Bereich „Zurücksetzen" (doppelte Rückfrage
  wie bisher).
- **Vier Schalter entfallen**, das Verhalten ist fest (Entscheidung des Besitzers):
  1. *Konfetti beim Erledigen* – gibt es nicht mehr (Schalter, Vorliebe, `lib/konfetti.ts`, Abhängigkeit
     `canvas-confetti` entfernt).
  2. *Finger-Gesten (wie Procreate)* – immer an.
  3. *Mausrad zoomt* – fest: das Rad verschiebt, Zoom mit Strg+Rad oder Pinch (das war die Vorgabe).
  4. *Eingehendes im Eingang sammeln* – immer im Eingang (das war die Vorgabe).
  Alte gespeicherte Werte stören nicht; sie werden beim nächsten Schreiben der Vorlieben nicht mehr mitgeschrieben.

### Zahlen
| | vorher | nachher |
|---|---|---|
| Optionen (Schalter, Umschalter, Auswahl auf oberster Ebene) | 24 | 20 (−4) |
| Wörter beim Öffnen | 219 (Reiter Darstellung) | 68 |
| Wörter, alles aufgeklappt (ohne Formulare/Aufklapper) | 706 | 240 |
| je Bereich aufgeklappt | Darstellung 219 · Daten 226 · Dienste 261 | Aussehen 34 · Board 29 · Schreiben & Stift 36 · Suche 32 · KI 7 · Synchronisation 14 · Konten & Kalender 21 · Sichern & Export 52 · Zurücksetzen 15 |
| `Settings.tsx` | 1 781 Zeilen | Hülle 215 Zeilen + `einstellungen/` (Bausteine und je Bereich eine Datei) |

### Option für Option (nichts Beibehaltenes ging verloren)
| vorher (Reiter → Zeile) | nachher |
|---|---|
| Darstellung → Erscheinungsbild, Design, Akzentfarbe, Sprache | Aussehen (unverändert; Hinweis zum Look geteilter Boards bleibt) |
| Darstellung → Anzeigegröße (fünf Knöpfe) | Aussehen → Anzeigegröße (Auswahlfeld, dieselben fünf Stufen) |
| Darstellung → Besser lesbar | Aussehen → Besser lesbar (Schalter) |
| Darstellung → Board-Hintergrund, Pfeilschatten | Board → Hintergrund, Pfeilschatten |
| Darstellung → Bewegung beim Ziehen, Einrasten | Board → Bewegung beim Ziehen, Einrasten |
| Darstellung → Rechtschreibung prüfen | Schreiben & Stift → Rechtschreibung prüfen |
| Darstellung → Mausrad zoomt, Konfetti, Finger-Gesten, Eingehendes sammeln | **entfallen** (festes Verhalten, siehe oben) |
| Daten → Alles sichern, Sicherung einspielen, Automatisch sichern, „Letzte Sicherung" | Sichern & Export (vier Zeilen; die letzte Sicherung steht in der Zeile und im Kopf) |
| Daten → Synchronisation: Weg Konto / Ordner / WebDAV / Datei | Synchronisation → „Verbinden" → Weg (alle vier) |
| … Konto: E-Mail-Link, Google/Microsoft am PixiNotes-Konto, Passwort/Konto erstellen, Google Drive/OneDrive, Betreiber-Felder | unverändert im Formular; Passwort und Betreiber im Aufklapper |
| … Konto angemeldet: hochladen, laden, abmelden, Konto löschen, Speicher aufräumen | Statuszeile + Knöpfe; „Konto verwalten" (Aufräumen, Löschen) im Aufklapper |
| … Ordner: verbinden, Zugriff erlauben, speichern, laden, trennen | Statuszeile + Knöpfe |
| … WebDAV: URL, Benutzer, App-Passwort, verbinden & testen, hochladen, laden, trennen, CORS-Text | unverändert; CORS im Aufklapper |
| … Datei/Dateien-App: sichern, laden, Hinweis für Safari | unverändert |
| Daten → Team-Sync: Projekt verbinden, beitreten, speichern, laden, einladen, trennen | Synchronisation → Aufklapper „Projekte im Team teilen" |
| Daten → Als Markdown exportieren | Sichern & Export → Markdown-Export |
| Daten → OneNote-Notizbücher übernehmen, „Letzten Import zurücknehmen" | Sichern & Export → OneNote-Import, „Letzter Import · Zurücknehmen" |
| Daten → Rettungskopie (nur wenn vorhanden) | Sichern & Export → Rettungskopie |
| Daten → Alles leeren & neu starten | Zurücksetzen → Alles leeren |
| Dienste → KI-Assistent: Anbieter, Modell, Server-URL, Schlüssel, Modelle laden, Vorschläge, Lage-Hinweise, MCP | KI → „Einrichten"/„Ändern" (alles unverändert); Vorschläge und MCP im Aufklapper |
| Dienste → Gehirn: an/aus, Index-Stand, Bereiche, Anbieter, Einbettungs-Modell, Index neu | Suche → Gehirn; Rest im Aufklapper |
| Dienste → Handschrift: Online-Erkennung, Vorschlag nach dem Schreiben, KI verbessert | Schreiben & Stift → drei Schalter |
| Dienste → Text in Bildern, Inhalte von Dokumenten | Suche → zwei Schalter |
| Dienste → Konten: Google (E-Mail, verbinden, Kalender wählen, trennen, Betreiber), Microsoft (App-ID, Tenant, OneNote lesen/freischalten, trennen) | Konten & Kalender → Statuszeile + „Verbinden"; Kalender als Schalter |

## Wie (Architektur)
- **Hülle** `src/components/Settings.tsx`: Liste `BEREICHE` (id, Titel, Suchwörter, Komponente), Tabelle `ZIEL`
  (Verweis → Bereich; auch die früheren Reiter: `design` → aussehen, `daten`/`export` → daten, `dienste`/`ki` → ki,
  `kalender` → konten, `sync`/`konto` → sync), Zustand „was ist offen" in `sessionStorage['pixinotes-einst-offen']`,
  der Stand je Kopfzeile, die Suche (`SuchKontext`). Ein Bereich wird nur gerendert, solange er offen ist.
  Kopf = `<h3><button aria-expanded aria-controls>`, Inhalt = `role="region"`.
- **Bausteine** `src/components/einstellungen/bausteine.tsx`: `Zeile`, `SchalterZeile` (echtes Kästchen mit
  `role="switch"`), `SegmentZeile`, `AuswahlZeile`, `FeldZeile`, `Knopf`, `Knoepfe`, `Notiz`, `Fehler`, `Formular`,
  `Mehr` (kleiner Aufklapper, `<details>`), `Gruppe`, `teile()` (Angaben mit „ · " als einzelne Textknoten – so
  bleiben sie einzeln übersetzbar), `Eigen` (Namen von außen, `translate="no"`), `useLauf()` (Aktionen nacheinander,
  Fehler als langer Toast). **Neue Optionen nehmen diese Bausteine – keine eigenen Kästen.**
- **Bereiche** `src/components/einstellungen/{Aussehen,BoardBereich,Schreiben,Suche,Ki,Sync,Konten,Daten,Leeren}.tsx`,
  dazu `lokaleModelle.ts` (Modelle beim lokalen Server erfragen; KI und Gehirn teilen sich das). Die Logik der Wege
  (Konto, Ordner, WebDAV, Datei, Team-Ordner) ist unverändert aus der alten Datei übernommen.
  `OneNoteImport`, `KontoAufraeumen`, `RettungsKopie` liefern jetzt Zeilen statt eigener Abschnitte.
- **Stil** `src/styles/47-einstellungen.css` (Maße als Variablen `--einst-rand`, `--einst-zeile`; feste Fensterhöhe,
  damit beim Auf- und Zuklappen nichts springt). Entfernt: Regeln für `.modal-tabs`, `.modal-danger`, `.psync-*`,
  `.brain-scope*`, `.look-hinweis`, `.modell-kopf/-fuss/-tipps`, `.btn-mini`.
  Der Schalter „an" nimmt als Rand `--accent-strong` (die Füllung allein blieb in den dunklen Designs unter 3:1).
- **Ereignis** `pixinotes:einstellungen` (`detail: { bereich? }`, `App.tsx`): öffnet die Einstellungen an einem Bereich –
  für Stellen ohne Zugriff auf den Store (wie `pixinotes:eingang`).
- **Verweise** nachgezogen: Kalender-Karte → `kalender`, Dock/Tool-Karte/Themen ordnen ohne KI → `ki`, Link-Dialog →
  `konto`; Texte „Einstellungen → Daten/Dienste/Darstellung …" in Toasts, Fehlermeldungen, Hilfe (DE/EN), `docs/MCP.md`.
- **Entfernte Schalter**: Store-Felder `konfetti`, `fingerGesten`, `wheelZoom` (samt Settern, `store/typen.ts`,
  `store/ansicht.ts`, `store/speicher.ts`, `lib/einstellungen.ts`), `eingangSammeln()`/`setEingangSammeln()`
  (`lib/eingang.ts`); `Board.tsx` (Rad zoomt nur mit Strg/⌘, `panOnScroll` fest), `FingerGesten.tsx`, `Presenter.tsx`,
  `GeteiltHost.tsx` (Geteiltes immer in den Eingang; „ohne Rückfrage" der Erweiterung bleibt direkt), `NoteCard`,
  `KanbanCard`, `TaskHub` (kein Konfetti).
- **Sprache**: `werkzeug/sprache-ernten.mjs` erntet jetzt auch die Angaben in `teile(…)` und überspringt
  `aria-controls`/`aria-labelledby`; 133 neue Einträge in `src/sprache/en.json`, 212 verwaiste entfernt („KI" → „AI"
  steht im Nachtrag, weil Versalien nicht geerntet werden).
- **Prüfreihen**: `werkzeug/einstellungen-bedienen.mjs` (`einstBereich`, `einstOeffnen`, `syncWeg`, `kiFormular`,
  `zeilenNamen`) – rund achtzig Reihen brauchen die Einstellungen nur als Weg (anmelden, sichern) und nehmen jetzt
  diese Hilfe; `einstBereich(P, 'Daten')` klappt alles auf, was im früheren Reiter stand. Inhaltlich angepasst:
  m268, m269, m290, m294, m299, m300, m301, m311, m314, m317, m320, m323, m326, m328, m340, m347, m381, m388–m390,
  m396, m404, m416, m432, m442, m443, m447, m452, m458 (Eingang statt Empfangs-Dialog), m460, m470, m472, m476,
  m478, m479, m481, m482, m490, m494, m509, m523, m547, m549, m552, m557.

## Grenzen / offen
- Der **Empfangs-Dialog** (`GeteiltDialog`, M290) fragt beim Teilen nicht mehr; er erscheint nur noch, wenn die
  Erweiterung „ohne Rückfrage" sendet und gar kein Board offen ist. m290 prüft jetzt den Eingang statt des Dialogs.
  Vorschlag: den Dialog in einer nächsten Runde ganz entfernen (auch dieser Fall → Eingang).
- Die Akzentfarbe ist bewusst kein Auswahlfeld (siehe oben). Kalender eines Google-Kontos sind Schalter je Kalender.
- Die Fenstergröße ist fest (84 % der Höhe) – so springt beim Aufklappen nichts; bei wenig Inhalt bleibt unten Weißraum.
- Vorschläge für eine nächste Runde (nicht umgesetzt): siehe Bericht zum PR (u. a. Pfeilschatten, „Bewegung beim
  Ziehen" an `prefers-reduced-motion` hängen, Text in Bildern + Inhalte von Dokumenten zusammenlegen, Betreiber-Felder
  nur noch über den Build, Markdown-Export/OneNote-Import als Aktionen aus den Einstellungen herausnehmen).
