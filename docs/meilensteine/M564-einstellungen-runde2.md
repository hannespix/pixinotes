# M564 — Einstellungen, zweite Runde: fünf Optionen weniger, Betreiber-Felder nur wo nötig, 175 % am Telefon
PR: #263 · Prüfreihe: `pruefungen/m564-einstellungen-runde2.mjs` · Datum: 2026-12-08

## Warum
Entscheidungen des Besitzers nach M563 (dort als Vorschläge für die nächste Runde notiert): Was niemand umstellen
muss, soll kein Schalter sein; Felder, die nur der Betreiber einmal ausfüllt, sollen Nutzer nicht sehen; und die größte
Anzeigegröße am Telefon sah gequetscht aus (Kopf dreizeilig, Segmente im Umbruch, Farbpunkte in zwei Zeilen, der Stand
der Kopfzeilen abgeschnitten).

## Was
1. **Pfeilschatten ist fest an.** Der Schalter (M434) ist weg; ein früher gespeichertes „aus" bewirkt nichts mehr.
   Unverändert: „Besser lesbar" (hoher Kontrast) zeigt weiter keinen Schatten.
2. **„Bewegung beim Ziehen" folgt dem System.** Kein Schalter mehr: an – außer das System meldet „weniger Bewegung"
   (`prefers-reduced-motion: reduce`). Ein Wechsel wirkt ab dem nächsten Griff, ohne Neuladen. Die alte Vorliebe
   `ziehBewegung` zählt nicht mehr (weder „aus" noch „an"). Das Kürzel Alt+O dafür ist entfallen.
   **Was „weniger Bewegung" genau heißt:** Nichts hebt, neigt oder federt sich, keine Kettenreaktion. Was eine
   Funktion ist, bleibt: Die Karte unter der gezogenen macht weiter Platz (kurzes, ruhiges Gleiten, 0,12 s) und
   Stillhalten legt die Karte auf die andere (M504). So stand es schon vorher für „Schalter an + System weniger
   Bewegung" und so verlangen es die Prüfreihen m481 F, m485 W und m504 G – ein „ganz aus" wie der alte Schalter
   (kein Platzmachen, kein Stapeln) gibt es nicht mehr.
3. **Ein Schalter „Bilder und Dokumente durchsuchen"** (Bereich „Suche") ersetzt „Text in Bildern" und „Inhalte von
   Dokumenten". **Übernahme:** an, wenn mindestens einer der beiden an war; aus nur, wenn beide aus waren. Die Kopfzeile
   „Suche" sagt „Gehirn · Bilder und Dokumente", „Bilder und Dokumente", „Gehirn" oder „Nur Text".
4. **Handschrift.**
   - „Handschrift online erkennen" (Google) steht nur da, wenn der Browser Schrift **nicht** selbst erkennt
     (`navigator.createHandwritingRecognizer` fehlt). Kann er es, gibt es die Zeile nicht, und es geht nichts an Google –
     auch nicht mit früher eingeschaltetem Opt-in (so war es schon; jetzt sieht man die Option dort gar nicht mehr).
     Ohne Browser-Erkennung ist alles wie bisher (Opt-in, Vorgabe aus).
   - „KI verbessert Handschrift" ist kein Schalter mehr: Die KI prüft den erkannten Text, **sobald eine KI eingerichtet
     ist** – genau: sobald `aiReady(ai)` gilt (Anbieter gewählt und, wo nötig, Schlüssel bzw. Server-Adresse da). Ohne
     KI bleibt der Rohtext. Die alte Vorliebe `handschriftKi` zählt nicht mehr.
5. **Betreiber-Felder nur, wenn der Build die Werte nicht mitbringt.** Was genau gilt:
   - *Synchronisation → Konto:* Der Aufklapper „Für Betreiber: Konto-Backend und Client-IDs" erscheint wie bisher nur,
     solange etwas unbekannt ist (kein Konto-Backend, keine Google- oder keine Microsoft-ID – aus dem Build **oder**
     früher eingetragen). Neu: Darin steht nur noch, was der Build nicht mitbringt – Supabase-URL und Anon-Key ohne
     `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` (und ohne früher hinterlegtes Backend), „Google Client-ID" ohne
     `VITE_GOOGLE_CLIENT_ID`, „Microsoft App-ID" und „Tenant" ohne `VITE_MS_CLIENT_ID`. Der Hinweis nennt nur die
     fehlenden Variablen.
   - *Konten & Kalender:* „Für Betreiber: Google-Anmeldung einrichten" nur ohne `VITE_GOOGLE_CLIENT_ID`; neu „Für
     Betreiber: Microsoft-Anmeldung einrichten" (App-ID, Tenant) nur ohne `VITE_MS_CLIENT_ID`. Microsoft folgt damit dem
     Muster von Google: Nutzer sehen „Nicht verbunden" + „Verbinden" (im Formular nur „Auch OneNote lesen"); ist keine
     App-ID bekannt, steht dort „Auf dieser Installation noch nicht eingerichtet" ohne Knopf. (Vorher standen App-ID und
     Tenant im Formular jedes Nutzers.)
   - Bringt der Build alle Werte mit, gibt es in beiden Bereichen keinen Aufklapper und kein Betreiber-Feld.
   - **Früher von Hand eingetragene Werte gelten weiter; die Reihenfolge der Auflösung ist unverändert:** Konto-Backend
     = Build, sonst das hinterlegte (`localStorage['pixinotes-supabase']`); Konto-Sync (Drive/OneDrive) = Build, sonst die
     ID der Kalender-Konten; Kalender-Konten = die dort gespeicherte ID samt Tenant, sonst der Build. Folge: Hat jemand
     früher eine eigene Microsoft-App-ID eingetragen und der Build bringt inzwischen eine mit, meldet „Konten &
     Kalender" weiter mit der eingetragenen an – ändern lässt sie sich dort nicht mehr (kein Feld), nur durch Trennen
     bzw. Löschen der Website-Daten. Das ist der Preis für „nur die Anzeige ändern".
6. **175 % (und 130 %/150 %) am Telefon.** Kopf: Titel und Schließen in einer Zeile, das Suchfeld in voller Breite
   darunter. Segmente füllen die Zeile mit gleich breiten Teilen, ohne Umbruch (vier Teile stehen eng als 2 × 2). Die
   fünf Farbpunkte teilen sich eine Zeile. Der Stand einer Kopfzeile steht unter dem Titel und ist ganz zu lesen. Zeilen
   mit Knopf: der Knopf rutscht unter den Text. Am Desktop ändert sich nichts.

### Zahlen
| | vor M564 | nach M564 |
|---|---|---|
| Optionen (Schalter, Umschalter, Auswahl auf oberster Ebene; Zählung wie M563) | 20 | 16, wenn der Browser Schrift nicht selbst erkennt (Chrome/Edge/Firefox am PC, Safari) · 15, wenn er es kann |
| davon Schalter (alle Bereiche aufgeklappt, nichts verbunden) | 10 (11 mit eingerichteter KI) | 7 bzw. 6 |
| Zeilen in Board · Schreiben & Stift · Suche | 4 · 3 (4 mit KI) · 3 | 2 · 3 (2) · 2 |
| Betreiber-Felder für Nutzer der gehosteten App (Build mit allen Werten) | 2 (Microsoft: App-ID und Tenant im Formular „Verbinden") | 0 |

## Wie (Architektur)
- **Pfeilschatten:** `LabeledEdge.tsx` zeichnet den Schatten immer (`mitSchatten` entfernt); Store-Feld
  `pfeilSchatten`/`setPfeilSchatten` entfernt (`store/typen.ts`, `store/ansicht.ts`, `store/speicher.ts`).
- **Bewegung:** `Board.tsx` setzt `data-zieh` immer und beginnt bei jedem Griff einen Zug. Den Wunsch des Systems
  beachtete der Zug schon (M481/M485): `bewegungArm()` in `lib/ziehGefuehl.ts` fragt bei jedem Griff
  `matchMedia('(prefers-reduced-motion: reduce)')` (keine Neigung, keine Kette), der gleichnamige Block in
  `34-praesentation.css` nimmt Heben und Feder weg. Daran ist nichts geändert – es ist jetzt die einzige Stelle, die
  entscheidet. Entfernt: Store-Feld `ziehBewegung`, sein Platz in `FELDER` (`lib/einstellungen.ts`), Kürzel `physik`
  (Alt+O) in `lib/tasten.ts`/`Tastatur.tsx`. Der einmalige Hinweis beim Umstieg von der alten Physik (M294) nennt
  keinen Ort in den Einstellungen mehr.
- **Suche:** neu `src/lib/inhaltSucheStand.ts` (klein, im Start-Paket): `inhaltSucheAn()` liest die beiden alten
  Schlüssel `pixinotes-bildtext` und `pixinotes-dokumentsuche` – aus nur, wenn **beide** `'aus'` sind; `inhaltSucheMerken`
  schreibt beide gleich; `useInhaltSucheAn()`. Keine Umschreibung alter Stände nötig. `src/lib/inhaltSuche.ts`:
  `setInhaltSucheAn(an)` merkt und stößt beide Seiten an (`bildTextUmgestellt`, `dokumentSucheUmgestellt`).
  `bildTextAn`/`dokumentSucheAn`/`useDokumentSucheAn` sind jetzt Namen für denselben Stand; `setBildTextAn`,
  `useBildTextAn`, `setDokumentSucheAn` gibt es nicht mehr. **Wer in einer Prüfreihe die Texterkennung abschalten will,
  setzt beide Schlüssel auf `'aus'`.**
- **Handschrift:** `Schreiben.tsx` zeigt `handschrift-online` nur bei `!browserErkenntHandschrift()` (ebenso das Suchwort
  in `Settings.tsx`); `DrawingLayer.tsx` ruft `schriftErkennen(…, aiReady(ai))`. Entfernt: `handschriftKi` (Store,
  `FELDER`). `handschriftOnline` bleibt gespeichert – ein Gerät, dessen Browser es später nicht mehr kann, behält die Wahl.
- **Betreiber:** neu `src/lib/betreiberWerte.ts` – `imBau('supabase' | 'google' | 'ms')` und `fehltImBau()`; sie
  entscheiden **nur über die Anzeige** (`Sync.tsx`, `Konten.tsx`). `supabaseKonfig()`, `bekannteClientId()`,
  `bekannterTenant()` und die gespeicherten Kalender-Konten sind unverändert. `Konten.tsx`: Tenant beim Verbinden =
  eingetragener, sonst (Build bringt die App-ID) `bekannterTenant()`, sonst `common`.
- **Stil** `47-einstellungen.css`: `.einst { container: einst / inline-size }`; Telefon (`max-width: 560px`): Segment als
  Raster (`grid-auto-columns: minmax(max-content, 1fr)`, volle Breite); `@container einst (max-width: 320px)` = eng
  (Kopf zweizeilig, Stand unter dem Titel, vier Teile als 2 × 2, Farbpunkte in einer Zeile, Knopf-Zeilen gestapelt);
  `@container einst (max-width: 240px)` = ganz eng (175 %: Rand 10 px für Liste und Kopf, Segment-Schrift 12 px,
  Agency mit engerer Schale). Ein Behälter kann sich in seiner eigenen Abfrage nicht selbst stellen – `--einst-rand`
  wird dort an `.einst-liste`/`.einst-kopfleiste` gesetzt, nicht an `.einst`. Gemessen wird
  das Fenster, nicht der Bildschirm – die Anzeigegröße ist ein `zoom` am `<html>`, 390 Punkte sind bei 175 % nur 223.
  `bausteine.tsx`: `.seg` trägt `data-teile`.
- **Werkzeug** `werkzeug/kontrast-pruefen.mjs`: Ränder zählen nach gezeichneter Breite (`currentCSSZoom`) – unter einer
  Anzeigegröße meldet der Browser 1 px als 0,571 px, der Rand-Scan übersah dort jeden Rand.
- **Texte:** „Was ist neu" (DE/EN) mit M564; die Einträge zu M324, M434, M452, M481, M549 nennen die Schalter nicht mehr.
  `src/sprache/en.json`: 6 neue, 15 entfallene Einträge.
- **Prüfreihen angepasst** (Aussage geblieben, Weg geändert): m294, m300, m314, m324, m432, m452, m481, m549, m563;
  m525 (beide Schlüssel „aus"); m524, m529, m532 laufen mit `reducedMotion: 'reduce'` im Browser-Kontext, m524 und m529
  ziehen außerdem mit gedrückter Alt-Taste – dort darf keine Karte ausweichen, das leistete vorher die Vorliebe.
  m563 A6 misst das Fenster erst, wenn es steht (unter Last fiel die Messung in den Ausklang des Einblendens).

## Grenzen / offen
- Wer den Schalter „Bewegung beim Ziehen" ausgeschaltet hatte, um Karten frei übereinander zu legen, hat dafür
  keinen Schalter mehr: Auch mit „weniger Bewegung" im System machen Nachbarn Platz. Frei übereinander geht weiter mit
  gedrückter Alt-Taste oder durch Stillhalten (M504). Ein erster Stand dieses Meilensteins schaltete bei „weniger
  Bewegung" alles ab; m485 W10 und m504 G1 verlangen das Gegenteil, deshalb gilt die ruhige Stufe.
- Bilder, deren Text schon erkannt ist, behalten nach dem Abschalten „Text im Bild kopieren" und bleiben auffindbar
  (wie vor M564); neu erkannt wird nichts. Ausgelesene Dokument-Texte löscht das Abschalten wie bisher.
- Unabhängig von M564 rot bzw. wacklig, am unveränderten Hauptzweig nachgemessen (08.12.2026): m545 „calendar:
  Inhalt mittig" (A und B, dy −31/−30) und m529 V1.5 (zwei von vier Läufen: ein zweiter Mini-Abruf fällt zufällig vor
  das Schreiben).
- Drei gleich breite Segment-Teile passen bei 175 % am 390-Punkte-Telefon nur knapp („Fanglinien"); auf einem Gerät mit
  breiterer Schrift bekommt das lange Wort mehr Platz und die Teile sind ungleich breit – ohne Umbruch, ohne Überlauf.
- Betreiber-Werte lassen sich in der gehosteten App nicht mehr von Hand überschreiben, wenn der Build sie mitbringt
  (siehe 5). `VITE_MS_TENANT` hat kein eigenes Feld-Paar: Der Tenant hängt an der Microsoft-App-ID.
- Die Auszeichnung „Für Betreiber" im Fehlerfall der Google-Anmeldung am Konto (`konto-google-betreiber`, M479) bleibt:
  Sie ist ein Hinweis, kein Feld.
