# M589 — Bauchkraulen für Mops und Boxer
PR: siehe Merge · Prüfreihe: `pruefungen/m589-hunde-kitzeln.mjs` (Port 5589) · Datum: 2026-12-13

## Warum
Wunsch des Eigentümers: „Eine lustige Bauchkraulen-Animation, quasi kitzeln, für die Hunde wäre auch noch cool."

## Was
- **Kichern:** Fährt der Zeiger schnell über den Bauch eines Hundes hin und her (unten am Rumpf; am Telefon der Finger),
  wird er gekitzelt: Lachaugen, Maul auf, Zunge seitlich heraus, ein Hinterbein zuckt nach außen hoch (Kratzreflex), die
  Rute wedelt, er ruckelt. Sprechblasen: Mops „Hö-hö-hö!" (er grunzt beim Lachen, die Nase zuckt), „Da! Genau da!",
  „Hihi!"; Boxer „Hihi!", „Da! Genau da!", „Hahaha!" (der Po wackelt, die Lefzen flattern, er hopst).
- **Auf dem Rücken:** Nach 2 s Kitzeln am Stück wirft er sich auf den Rücken — Bauch nach oben (Mops hell, Boxer mit
  weißem Latz), der Kopf kopfüber unten mit den Ohren am Boden, alle vier Pfoten strampeln in der Luft (der Boxer
  wilder, mit weißen Socken), er rollt wohlig hin und her. „Jaaa … da!" / „Waaah, hihi!".
- **Eifersucht:** Steht der andere Hund daneben (Nähe wie beim Duett, M574), will er auch: der Mops macht Männchen, der
  Boxer bellt — beide mit „Ich auch!". Einmal je Mal auf dem Rücken.
- **Aufhören:** Er bleibt gut eine Sekunde wohlig liegen (Pfoten ruhen, Augen halb zu), rollt auf die Seite, rappelt
  sich auf, schüttelt sich und fragt mit schiefem Kopf und großen Augen „Nochmal?". Kitzelt man im Liegen weiter,
  strampelt er gleich wieder.
- **Lachanfall:** Nach 7 s am Stück: er rollt wild hin und her („Hö-hö-hö-hö!" / „HAHAHA!"), dann niest der Mops
  („Ha … ha …", „Hatschi!" mit Tröpfchen, „Hicks!"), der Boxer hat dreimal Schluckauf („Hicks!", der ganze Körper ruckt
  hoch). Danach rappelt er sich auf: „Puh … Pause." — 20 s lang kitzelt nichts, er sagt höchstens alle 4 s „Pause!".
- **„Bewegung reduzieren"**: nur Sprechblasen („Hö-hö-hö!", dann „Da! Genau da!", beim Anfall „Hö-hö-hö! Hatschi!" bzw.
  „Hahaha! Hicks!"), keine Aktion, kein Hinwerfen; dieselbe Abklingzeit.
- Reiner Spaß ohne Store: nichts wird gespeichert oder abgeglichen. Sprechblasen englisch in `src/sprache/en.json`,
  Hilfe in beiden Sprachen.

## Abgrenzung der Gesten
| Geste | Wirkung | Wie getrennt |
|---|---|---|
| Kreisen um den Hund (M587) | schwindelig, dann Regenbogen | wird zuerst geprüft; Kitzeln zählt nur Wege, die **ohne Unterbrechung** über den Bauch gehen (`istKitzeln(…, { lueckenlos: true })`) — sonst zählte beim Kreisen der Sprung von einer Runde zur nächsten über den Bauch als Richtungswechsel |
| Hin und her über den Kopf | nichts (Blick folgt) | Kitzeln nur, wenn der Zeiger gerade auf dem Bauch ist |
| Klick / Tipp (M570) | freuen, wuff, hopsen, wedeln | ein Klick bewegt den Zeiger nicht hin und her |
| Karte ziehen | Ziehen | im Zug wird nichts erkannt (`zugLaeuft`) |
| Finger am Bauch | kitzeln, die Karte bleibt liegen | siehe unten |
| Finger am Kopf | Karte verschieben wie bisher | Bauch-Zone liegt unten am Rumpf |

Läuft das Kitzeln schon, gilt der ganze Hund als Bauch (er liegt ja auf dem Rücken, der Bauch ist dann oben).
Schwindel und Kotzen unterbricht Kitzeln nicht; Kreisen während des Kitzelns macht ihn dagegen schwindelig.

## Wie (Architektur)
- `lib/kreisGeste.ts`: `istKitzeln` aus `pixiVerhalten.ts` hierher verschoben (dort weiter exportiert, Pixi rechnet
  unverändert), neu mit der Option `lueckenlos`.
- `lib/hundeMotor.ts`:
  - `gekitzelt(d, jetzt, seite)` führt die Stufen über die Zeit von außen (wie `gekreist`): kichern → nach
    `KITZEL_RUECKEN_MS` auf den Rücken → nach `KITZEL_ANFALL_MS` Lachanfall und Pause `kitzelSperreMs()` (Prüfreihe über
    `__pnHundKitzelSperreMs`). Stockt das Kitzeln länger als `KITZEL_LUECKE_MS` (0,9 s), beginnt es von vorn.
    `kitzelFrische` (8 Bilder) hält die laufende Aktion am Leben, jede erkannte Geste setzt sie neu; der Takt zählt sie
    herunter.
  - Aktionen `gekitzelt`, `ruecken`, `lachanfall` (nur als Reaktion), gemeinsames Ende `aufrappeln` (auf die Seite
    rollen, hochkommen, schütteln, fragen).
  - Haltung: `kick`/`kickSeite` (Kratzreflex an den Hinterpfoten im Stehen), `ruecken`, `roll`, `pfote` (Strampeln).
    Auf dem Rücken zeichnen `ruckenPug`/`ruckenBoxer` den Körper neu (Beine als dicke Striche `bein`, Strampeln über
    `strampel`), der Kopf ist derselbe wie im Stehen und wird kopfüber gesetzt (`Layer.blitKopfueber`, Achse `kopf` je
    Rasse: die Ohren liegen dann am Boden). Die Zunge hängt dort nach unten über die Backe — in Bildlage gezeichnet,
    nicht im Kopf. Sabberfaden und Schnarchblase entfallen im Liegen. Rollen: Versatz und leichte Scherung um die Mitte
    am Boden.
  - `bauch(d)`: die Zone in der Zeichenfläche (im Stehen unten am Rumpf, beim Kitzeln der ganze Hund).
  - Platz: Die Figur auf dem Rücken bleibt unter der Sprechblase (Mops unter Zeile g − 45, Boxer unter g − 75) und mit
    Rollen und Strampeln in der Breite der Zeichenfläche — nichts wird abgeschnitten.
- `components/nodes/HundCard.tsx`: Erkennung im Rahmen des gemeinsamen Zeiger-Beobachters (`zeigerAbonnieren`, M501) —
  nur nach einer Zeigerbewegung, im Sichtfeld, nicht im Zug, nicht im verdeckten Tab, und nur, wenn der neueste Punkt
  auf dem Bauch liegt. Kein eigener Takt, kein Zeitgeber. Zähler `window.__pnHundKitzeln` (`kichern`, `ruecken`,
  `lachanfall`, `pause`, `eifersucht`, `geprueft`). `data-aktion` zeigt `gekitzelt`/`ruecken`/`lachanfall`. Der Partner
  reagiert über `nachbarnReagieren` (eine Messung je Mal auf dem Rücken); wer gerade gekitzelt wird, sieht keinem
  anderen zu (`kannZusehen`).
- **Finger:** Setzt ein Finger auf dem Bauch auf, hängt die Karte für diesen Finger einen `touchmove`-Listener ans
  Fenster (capture), der die Ereignisse vor React Flow und dem Board anhält — die Karte bleibt liegen, das Board schwenkt
  nicht; die Zeigerereignisse laufen weiter, die Geste wird wie mit der Maus erkannt. Nach dem Abheben ist der Listener
  wieder weg. Das gilt auch für den gewählten Hund (am Telefon öffnet ein Tipp den Fokus, M334). Im weiten Zoom (M343:
  die Karte ist nur Griff) kitzelt der Finger nicht. Verschoben wird der Hund mit dem Finger am Kopf.

## Prüfung
`m589` (A–J): A Kitzeln am Bauch (Aktion, Sprechblase, Zähler, Kopf bleibt oben; über den Kopf nicht); B auf den
Rücken (Maske rutscht nach unten, Partner „Ich auch!", nichts abgeschnitten und Platz für die Sprechblase über mehrere
Bilder, Sprechblase, liegt, solange gekitzelt wird); C Aufhören (liegt noch, „Nochmal?", steht wieder, kein Anfall);
D Lachanfall (Niesen, „Hicks!", „Puh … Pause.", in der Abklingzeit nur „Pause!" höchstens alle 4 s, danach wieder
kitzelbar); E Boxer (kichern, Rücken, Ränder, Schluckauf, allein keine Eifersucht); F „Bewegung reduzieren" (nur
Sprechblasen, steht); G Kreisen macht schwindelig und kitzelt nicht — auch ein enger Kreis über den Bauch —, Klick freut;
H Leerlauf (Bewegung daneben prüft nichts, außerhalb des Bildes kein Schritt und kein Malen auch auf dem Rücken, im Zug
kein Kitzeln); I Finger (kitzelt, Karte bleibt und wird nicht gewählt; am Kopf verschiebt der Finger; gewählt kitzelt er
weiter); J Bilder und Videos hell und dunkel (`PN_IDEEN=<ordner>`). Port `5589 + PN_PORT_VERSATZ` (M585).
Alte Reihen m570, m574, m587, m501 (Pixi kichert weiter), m397 (keine Emojis).

## Grenzen
- Die Erkennung ist die von Pixi: vier Richtungswechsel binnen einer Sekunde mit genug Weg; langsames Streicheln zählt
  nicht als Kitzeln.
- Am Telefon lässt sich ein Hund nicht mehr am Bauch verschieben — dafür den Kopf nehmen.
- Ein Bauch zum Kraulen auf der Präsentationsfolie (`slide-hund`) funktioniert ebenso; dort gibt es keinen Partner.
