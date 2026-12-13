# M587 — Mops und Boxer werden schwindelig und kotzen einen Regenbogen
PR: siehe Merge · Prüfreihe: `pruefungen/m587-hunde-schwindel.mjs` (Port 5587) · Datum: 2026-12-13

## Warum
Wunsch des Eigentümers: „Idee für lustige Animation … wenn Mops und Boxer mit der Maus die Augen im Kreis drehen lassen
… bitte analog zur Pixi-Animation eine Schwindelanimation laufen lassen. Den Hunden soll schlecht werden und sie sollen
die Regenbogen-Kotz-Animation benutzen, die schon fertig gebaut im Originaltool unter Eskalation-Animationen vorliegt."

## Was
- **Schwindelig:** Kreist der Zeiger schnell um einen Hund (fast zwei Runden binnen 2,5 s, dieselbe Erkennung wie bei
  Pixi), drehen sich seine Pupillen gegenläufig („Spiralaugen"), drei Sterne kreisen um den Kopf, er torkelt (Kopf,
  Brust und beim Boxer der Po schwingen gegeneinander, die Zunge hängt schief), die Sprechblase sagt „Mir ist
  schwindelig …", „Alles dreht sich …" oder „Huiii …". Dauer 3,2 s.
- **Schlecht:** Kreist man weiter oder binnen 10 s noch einmal, kotzt er einen Regenbogen — Ablauf aus dem Original:
  8 Bilder würgen (Kopf wackelt, Lefzen gebläht, „Urgh …"/„Mir ist übel …"/„Oh oh."), dann die Regenbogen-Fontäne aus
  dem Maul bis zum Boden mit wachsender Pfütze, ab Bild 36 erleichtert („Puh."/„Besser.", Sternchen). Neu: Das Gesicht
  wird grünlich, solange ihm übel ist.
- **Pfütze** bleibt nach dem Kotzen liegen und trocknet nach 15 s von selbst (die letzten 1,4 s schrumpft sie).
- **Abklingzeit:** Eine Minute nach dem Kotzen wird ihm beim Kreisen nur schwindelig („Nicht schon wieder …").
- **Zuschauer:** Steht ein zweiter Hund nah daneben (dieselbe Nähe wie beim Duett, M574), reagiert er, sobald der
  Strahl kommt: Der Mops glotzt oder ekelt sich, der Boxer horcht auf oder ekelt sich (`ekeln` aus der
  Eskalations-Edition, „Igitt!"/„Bäh!"/„Iiih!"). Eine laufende Kleinigkeit bricht er dafür ab; schlafend oder selbst
  schwindelig schaut er nicht hin.
- **„Bewegung reduzieren"**: keine Aktion, nur die Sprechblase — erst „Mir ist schwindelig …", dann „Mir ist übel …".
- Gilt für Mops und Boxer, einzeln und im Duett; reiner Spaß ohne Store: nichts wird gespeichert oder abgeglichen.
- Sprechblasen englisch in `src/sprache/en.json`; Hilfe in beiden Sprachen.

## Herkunft der Kotz-Animation
- Original: „Rückläufer-Liste" aus der Sitzung „Zentraler Email-Verwaltungs-Workflow"
  (`session_01UaAc6QgQGPehPhQiQyh5bR`), Datei **`wild.js`** („7b Eskalations-Edition: Mops und Boxer benehmen sich
  daneben (nur in der Spaß-Version)"), Aktion **`regenbogen`**, Zeichnung in `hooks.front` („Regenbogen-Fontäne") und
  `hooks.back`/`puddle` (Pfütze `kind: 'r'`), Farben `[HT, OR, Y, G, BL, PU]` = `#ee4266 #ff9a3c #ffe14d #9bd84f
  #8fd0f7 #a56bf0`. Die Datei lag nur im Scratchpad der anderen Sitzung, kein Repository.
- **Nachbau aus dem Transkript** (nur gelesen, über `list_events`): Write von `wild.js` am 10.12.2026 um 17:45:06 UTC,
  danach die sieben Python-Patches, die `wild.js` schreiben (17:46:53, 17:47:24, 17:48:26, 17:49:14, 17:50:30, 17:52:16
  und 18:09:34 UTC), der Reihe nach wörtlich wiederholt, mit dem Werkzeug des M570-Nachbaus (`replay.py`).
  Spätere Aufrufe ändern `wild.js` nicht mehr; `regie.js` (finale Fassung) übernimmt `regenbogen` unverändert in die
  Stufe „Eskalation".
- **Gegenprobe:** Die Sitzung hat um 18:06:39 UTC die ersten 25 Zeilen, die `hooks.step`-Stelle, das Dateiende und
  `wc -l` von `wild.js` ausgegeben; der Nachbau auf demselben Stand stimmt damit Zeichen für Zeichen überein.
- **Übernommen:** Ablauf und Takt (Bild 0–7 würgen, 8–35 Fontäne mit `rainbow = min(12, f − 7)`, 36–47 erleichtert,
  Ende nach 48 Bildern), Haltung je Phase, Strahl (6 Pixel breit, je Bild 5 Pixel länger bis zum Boden, wellt sich mit
  `sin((y + t) · 0,6)`, drei weiße Spritzer je Bild), Pfütze (zwei Zeilen in sechs Farbbändern, Start 4 Pixel, ab Bild
  12 je zweitem Bild 2 Pixel breiter bis 36 beim Mops und 44 beim Boxer, weißer Glanz, schrumpft zum Schluss), der
  Zuschauer bei Bild 12 (`andere(d, pick(['glotzen', 'achtung', 'ekeln']))`) und `ekeln`.
- **Anders (mit Grund):**
  - dunkle Kontur um Strahl und Pfütze (`#2a1c1a`, wie die Kontur der Hunde) — Gelb und Hellblau stünden auf dem hellen
    Board-Grund sonst unter 3:1; die Pfütze liegt dafür eine Zeile höher und vor den Pfoten (im Original dahinter; dort
    ragte sie seitlich in den Raum, hier stünde die Mitte samt Gelb und Grün ganz unter dem Hund);
  - die Sternchen danach in der Effektfarbe (`--hund-effekt`) statt Weiß, damit sie auf hellem Grund zu sehen sind;
  - Pfütze 15 s statt 45 s; das Gesicht wird grünlich (neu);
  - Sprüche in der Büro-Fassung: „Mir ist übel …" statt „Mir is übel …", „Puh."/„Besser." statt „Das crazy."/„Slay.",
    `ekeln` ohne „Digga"/„Aura";
  - ausgelöst nicht aus dem Zufall (im Original Teil des Eskalations-Repertoires), sondern nur durch Kreisen.
- Der Schwindel selbst (Spiralaugen, Sterne, Torkeln) ist neu im Stil der Hunde; im Original gab es ihn nicht.

## Wie (Architektur)
- `lib/kreisGeste.ts` (neu, klein): `istKreisen` aus `pixiVerhalten.ts` hierher verschoben, dort weiter exportiert —
  die Hunde nutzen die Erkennung, ohne Pixis Hirn mitzuladen.
- `lib/hundeMotor.ts`: Palette um 9 Indizes erweitert (sechs feste Regenbogenfarben — Rot und Blau eigene, weil 11/12
  je Erscheinungsbild wechseln — und drei grünliche Fellfarben, aus dem Fell der Rasse gemischt); `Layer.blit` kann
  umfärben (Kopf grünlich); Aktionen `schwindelig`, `kotzen`, `ekeln` (nur als Reaktion); `eyeMode 'spirale'` für beide
  Rassen; je Bild `sterne`, `uebel`, `regen` (setzt die Aktion, `pose` leert sie); `regenPfuetze` altert in `schritt`;
  `gekreist(d, jetzt)` führt die Stufen (Fenster 10 s, Abklingzeit `kotzSperreMs()` = 60 s, Prüfreihe über
  `__pnHundKotzSperreMs`); `getroffen` zählt Regenbogen-Pixel nicht als Hund.
- `lib/hundeTakt.ts`: `nachbarnReagieren(von, was)` — eine Messung je Kotz-Ereignis (nie je Bild, nie im Zug), nahe
  Hunde mit `kannZusehen()` reagieren.
- `HundCard.tsx`: Die Erkennung läuft im Rahmen des gemeinsamen Zeiger-Beobachters (`zeigerAbonnieren`, M501), also nur
  nach einer Zeigerbewegung, nur im Sichtfeld, nicht im Zug, nicht im verdeckten Tab — kein eigener Takt, kein
  Zeitgeber. Danach zählen erst neue Zeigerpunkte (`gestenAb`, 0,6 s). Zähler `window.__pnHundSchwindel`
  (`schwindelig`, `kotzen`, `zuschauer`) für die Prüfreihe. `data-aktion` zeigt `schwindelig`/`kotzen`.
- Gezeichnet wird alles im vorhandenen 10-Bilder-Takt der Hunde; Strahl, Sterne und Pfütze bleiben in der Zeichenfläche
  (Sterne in der `OBEN`-Luft, Strahl über Brust und Boden, Pfütze am Boden zwischen den Rändern).

## Prüfung
`m587` (A–H, 35 Punkte): Kreisen → schwindelig (Aktion, Sprechblase, Sterne in der Effektfarbe, Pupillen in mehreren
Lagen); weiter kreisen → kotzen (Würgen, grünliches Gesicht, alle sechs Farben, Kontur am Strahl, Boxer daneben sieht
zu, „Puh."/„Besser.", endet); Pfütze bleibt mit Kontur, Strahl weg, trocknet nach etwa 15 s; Abklingzeit (nur
schwindelig, „Nicht schon wieder …", kein zweites Kotzen) und nach kurzer Abklingzeit wieder; Boxer allein (Regenbogen,
grünlich, kein Zuschauer); „Bewegung reduzieren" (nur Sprechblasen, kein Regenbogen, keine Aktion); Leerlauf
(Bewegung ohne Kreisen löst nichts aus, außerhalb des Bildes kein Schritt und kein Malen auch mitten im Kotzen, kein
Kreisen ausgewertet; im Zug kein Schwindel); Bilder und Videos hell und dunkel (`PN_IDEEN=<ordner>`). Port
`5587 + PN_PORT_VERSATZ` (M585). Alte Reihen m570, m574, m501, m397: grün bis auf Punkte, die auf dem Hauptzweig
ebenso rot sind — Start-JS 2 066 325 B über der Grenze aus M502 (m570 O2, m574 L2; M587 ändert das Start-Paket nicht,
gleich groß wie der Hauptzweig) und ein wackliger Punkt im Block G von m574 (Hauptzweig: G3, hier einmal G2).

## Grenzen
- Die Erkennung braucht fast zwei schnelle Runden wie bei Pixi; langsames Kreisen zählt nicht.
- Der Takt der Hunde läuft wie seit M570 mit 10 Bildern je Sekunde, solange ein Hund im Bild ist — M587 fügt keinen
  hinzu.
- Andere Eskalationen des Originals (kacken, pinkeln, dab, twerken …) sind bewusst nicht übernommen.
