# M616 — Zwei Fenster, ein Stand: Das zweite überschreibt nichts mehr
PR: siehe Merge-Titel „… (M616)" · Prüfreihe: `pruefungen/m616-schreibrecht.mjs` (Port 5616) · Datum: 2026-12-23

## Warum
m525 S10 war nachts immer wieder rot: Das zweite Fenster, das nur mitlesen soll, schrieb einmal in den gespeicherten
Stand. Kein Messfehler – die App konnte so Änderungen des ersten Fensters überschreiben. Dazu die übrigen Wackler des
Nachtlaufs (M612, „Grenzen").

## Ursache (nachgestellt)
Seit M81 hält ein Fenster die Schreibrechte (Web Lock `pixinotes-writer`). Der Browser antwortet auf die Frage danach aber
nicht sofort, und **bis zur Antwort galt jedes frische Fenster als Schreiber** (`writerRole = 'writer'`). Kam sie später als
der gedrosselte Schreiber (400 ms: langsames Gerät, viele Boards), schrieb das zweite Fenster den beim Laden gelesenen
Stand – älter als das, was das erste inzwischen gesichert hatte. Drei verwandte Lücken:
- **Erstes Fenster schließt, während das zweite noch lädt:** Das zweite wurde Schreiber mit dem gelesenen Stand; die letzte
  Änderung des ersten war weg.
- **Nachfolge** (das erste schließt später): Das zweite durfte sofort schreiben, der letzte Stand des ersten kam erst mit
  einem nachgeladenen Teil. Dazwischen ging der ältere Stand hinaus.
- **„Hier weiterarbeiten":** Das verzögerte Mitlesen (800 ms) lief nach der Übernahme noch einmal und baute das Board neu
  auf – mitten in der ersten eigenen Änderung.

Mit künstlich später Antwort waren vor der Änderung 8 von 19 Punkten der neuen Reihe rot.

## Wie (Architektur)
`src/store/speicher.ts`:
- `wartet`: Bis zur Antwort schreibt `flushPersist` nichts (der Puffer bleibt, `antwort()` holt es nach). `gelesen` hält
  den beim Start gelesenen Text; steht bei der Antwort etwas anderes im Speicher, gilt das (`adoptPersistedState`), der
  eigene Puffer verfällt.
- `standBereit()` wartet auch auf `entschieden`: Gezeichnet wird erst mit geklärter Rolle, damit kein Abgleich in der
  offenen Zeit startet und das Mitlese-Band nicht aufblitzt. Üblich sind das wenige Millisekunden.
- Bleibt die Antwort ganz aus, wird nach 5 s gespeichert wie ohne Web Locks. Lehnt der Browser die Frage ab, ebenso –
  vorher blieb das Fenster dann für immer Mitleser.
- `queueSuccession` und `takeOverWriter`: erst übernehmen, dann schreiben dürfen. `adoptPersistedState` ist dafür `async`.
- `App.tsx`: Das verzögerte Mitlesen prüft, ob das Fenster dann noch Mitleser ist.

## Ideen-Bubbles auf sehr langsamen Geräten
Braucht ein Bild länger als 100 ms, läuft die Physik in Zeitlupe (M496), die Kräfte klangen aber nach der Uhr ab: Die
Blasen blieben unterwegs stehen (m496 B2: 21–25 Punkte neben ihrer Ruhelage, auch örtlich bei 133 ms je Bild gemessen).
`BubblesCard.tsx` zählt das Abklingen (`alter`) jetzt in gerechneter Zeit, `SCHRITT_MS` je Schritt. Bis 100 ms je Bild ändert
sich nichts. M429 hatte die Uhr mit Absicht genommen, damit langsame Geräte nicht ewig rechnen; deshalb zählt mindestens die
halbe Uhr mit: Nach zehn Sekunden sind die Kräfte überall aus.

## Wackler: Ursache und Lösung
| Reihe | Ursache | Lösung |
|---|---|---|
| m525 S10 | App, siehe oben | behoben; die Reihe ist unverändert |
| m496 B2, m596 A3 | App, siehe „Ideen-Bubbles" (bei A3 hing die gehaltene Blase statt an ihrer Partnerin an einer Nachbarin – Ursache erschlossen: seit der Behebung auf dem GitHub-Rechner nicht mehr aufgetreten) | behoben; Grenzen unverändert, A3 nennt bei Rot die Lagen. **Geänderte Erwartung:** m496 B4 und C2 messen die Ruhe in App-Zeit (≤ 6 s bzw. ≤ 8 s, wie B1 es für den Weg schon tat) und dazu auf der Uhr ≤ 12 s bzw. ≤ 14 s. Vorher galten 6 s auf der Uhr – die waren nur zu halten, weil die Blasen unterwegs stehen blieben |
| m496 B3 | Zeichnet der Rechner schon im Vergleichslauf (1×) nur alle 33–50 ms, mittelt er dessen Spitze weg (20 statt 28,5 Punkte je 16,7 ms) | als Vergleich gilt mindestens die an feinen Bildern gemessene Spitze (28) – sie ist fest, weil die Physik in festen Schritten rechnet |
| m378 C8 | App: Der Wurf einer Blase wurde nach der Uhr beim **Verarbeiten** gewertet. Hängt das Gerät zwischen letzter Bewegung und Loslassen kurz, wurde daraus ein Ablegen | Zeitstempel der Ereignisse; neuer Punkt C8b stellt es nach (vorher rot). C8 misst ab dem wirklichen Ort des Loslassens |
| m547 „Hinweis" | App: Das Rechtsklick-Menü der Fläche kommt nachgeladen und hörte erst nach dem ersten Zeichnen auf Tasten – ein sofort gedrücktes Esc ging ins Leere, das Menü blieb und schluckte den Doppelklick | hört beim Einhängen (`KontextmenueBoard.tsx`); neuer Punkt m523 E5a (vorher rot) |
| m523 H (3 von 12 Durchgängen auf GitHub) | App, dieselbe Lücke: Die Hilfe stand schon da, hörte aber noch nicht auf Esc (örtlich gemessen: 1 ms, bei langem Zeichnen mehr) | Hilfe, Einstellungen, Suche, Aufgaben und `useEscSchliesst` hören beim Einhängen; Punkte E5b–E5e. Danach 6 von 6 grün |
| m510 F4 | Der Umschalter erscheint ein paar Bilder nach dem Einschalten. „Nicht zu sehen" war davor schon erfüllt, der Tipp traf den sichtbaren Knopf und schaltete zu Recht um | erst warten, bis er da war |
| m537 B3 | Die unsichtbare Hand kommt auf dem GitHub-Rechner in 1,6 s kaum vom Fleck | bis zu 12 s zusehen, Grenze unverändert |
| m590 H3 | Neben der geänderten Karte steht nur der Boxer; spielt er gerade etwas Eigenes, gibt die App nach rund 5 s auf (Absicht, M599) | nur bei Grund „besetzt" bis zu dreimal noch einmal tippen |
| m591 C3 | Fünf Aufnahmen nacheinander, während sich der Tropfen noch bewegte (vermutet; einmal gesehen) | warten, bis Hals und Form stehen, alle Punkte aus einem Bild |
| m591 N8 | Nach festen 700 ms war der Druck mitunter gerade erst verarbeitet | halten, bis die Idee sich hebt |
| m596 | Lief ins Zeitlimit von 600 s: Der Zoom in kleinen Schritten malte die Leinwand bei DPR 3 bis zu zwanzig Mal | Zoom geht nach dem ersten Schritt in einem Zug ans Ziel, C1 nimmt je DPR eine Seite, bei DPR 3 halb so viele Zugschritte; alle 34 Punkte bleiben (örtlich 400 → 285 s) |
| m350 B1 | Mit „Weg hervorheben" (M614) ist das Karten-Menü höher als der Platz unter der Karte und sitzt richtig am unteren Rand an | **geänderte Erwartung:** am Zeiger oder, wenn darunter kein Platz ist, bündig am unteren Rand über den Zeiger hinweg |
| m371 G5 (Nachlauf) | Das F zum Einpassen nach der Präsentation ging mitunter verloren; die Webseiten-Karte lag dann außerhalb des Bildes, ihr Knopf war nicht zu treffen | einpassen, bis beide Karten im Bild sind. GitHub: vorher 3 von 6 rot, danach 8 von 8 grün |
| m440 B2 (Nachlauf) | Die Neigung stand nach festen 650 ms noch bei 0,69° | bis zu 3 s zusehen, Grenze unverändert |

## Grenzen / offen
- Im vollen Lauf mit diesem Stand noch rot bzw. erst beim zweiten Mal grün, danach nicht wieder aufgetreten und nicht geklärt:
  m419 C1b (30 bzw. 35 statt 40 Bilder beim Ziehen im Netz; danach 14 von 14 grün), m485 K2 und m527 D2 (beide Kanten).
- Drückt jemand „Hier weiterarbeiten", während das andere Fenster gerade eine Änderung noch nicht gesichert hat (höchstens
  400 ms), fehlt diese eine. Wie bisher.
- Antwortet der Browser 5 s lang nicht auf die Frage nach den Schreibrechten, speichert das Fenster trotzdem: Lieber das als
  gar nicht speichern.
- Andere, seltener gebrauchte nachgeladene Dialoge (Vorlagen, Versionen, Freigabe …) hören weiter erst nach dem Zeichnen auf Esc.
