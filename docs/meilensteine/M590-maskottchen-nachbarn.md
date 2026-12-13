# M590 — Pixi, Mops und Boxer reagieren auf benachbarte Karten
PR: siehe Merge · Prüfreihe: `pruefungen/m590-maskottchen-nachbarn.mjs` (Port 5590) · Datum: 2026-12-13

## Warum
Wunsch des Eigentümers: „Eine coole Sidequest wäre, wenn die Hunde und die kleinen Männchen, Pixi und alle, auch auf die
Inhalte der benachbarten Module reagieren würden. Irgendwie ab und zu mal hingucken, was vorlesen, sich wundern, am Kopf
kratzen, Sachen kommentieren, die da stehen … Braucht man dazu KI?" — Nein: Regeln je Kartenart reichen, rein lokal.
Eine KI-Stufe kann später als Option dazukommen (unten).

## Was
- **Ab und zu** (Standard: alle 45–120 s, „öfter": 20–50 s) schaut ein Maskottchen zu einer Karte neben sich — Blick und
  Kopf drehen sich zur Karte — und sagt etwas dazu, mit einer Geste: lesen (Pixi beugt sich vor, der Hund schnuppert
  hin), wundern und am Kopf kratzen (Pixi kratzt sich mit dem Arm, der Hund legt ratlos den Kopf schief mit „?"),
  nicken, staunen, sich freuen, nervös werden, schwitzen (der Hund hechelt), begrüßen, Hunger.
- **Nach einer Änderung** an einer Karte daneben schaut eher jemand hin — nach einer Ruhepause von 5 s, nie während
  getippt wird (und nur jedes zweite Mal, sonst wirkt es wie Überwachung).
- **Charakter:** Pixi neugierig, der Mops grummelig-gemütlich, der Boxer aufgedreht — je Regel eigene Sätze.
- **Wann nicht:** in der Präsentation (und der Rahmen-Reise), wenn ein Fenster oder eine Karte im Fokus offen ist, in
  der Übersicht, im Zug, während getippt wird, außerhalb des Bildausschnitts, bei verdecktem Tab, im weiten Zoom, wenn
  jemand gerade mit dem Maskottchen spielt (Zeiger über ihm in den letzten 4 s, Kitzeln, Kreisen, eine Reaktion
  läuft), wenn es schläft, und wenn die Einstellung „aus" sagt. Auf einer Folie (`slide-pixi`/`slide-hund`) nie.
- **„Bewegung reduzieren":** nur die Sprechblase.
- **Einstellung:** Schalter mit Sprechblase unter der markierten Figur (Pixi und Hunde, neben dem Mond):
  ab und zu (Standard) → öfter → aus. Gilt für alle Maskottchen dieses Geräts, gemerkt in `localStorage`
  (`pixinotes-maskottchen-kommentar`), nicht im Board.
- **Rein lokal:** nichts in den Store, kein Abgleich, kein Netz, keine KI. Jedes Gerät würfelt selbst; auf einem
  geteilten Board sieht nur das eigene Gerät die Reaktion.

## Regeln (`lib/maskottchenRegeln.ts`)
| Karte | Regel | Beispiel |
|---|---|---|
| Notiz | Anfang vorlesen (2–4 Wörter, ≤ 30 Zeichen) | „„Messestand planen" … klingt nach Arbeit." (Mops) |
| Notiz | leer | „Hier fehlt noch was." |
| Notiz | sehr lang (> 600 Zeichen) | „Puh, das ist lang." (schwitzen) |
| Notiz | Fragezeichen in der ersten Zeile | Kopf kratzen: „„…" … keine Ahnung." |
| Notiz | Ausrufezeichen | staunen: „„…"! Wow." |
| Notiz | Stichworte Urlaub, Kaffee, dringend, Geburtstag, Meeting (auch englisch) | „Urlaub? Nimmst du mich mit?" |
| Kanban | überfällig (gestern / früher) | nervös: „Das war gestern fällig!", „„Standfläche …" ist überfällig!" |
| Kanban | heute fällig | „„…" ist heute dran!" |
| Kanban | alles erledigt | jubeln: „Alles erledigt. Feierabend?" |
| Kanban | ≥ 8 offen | schwitzen: „So viel zu tun …" |
| Kanban | leer / sonst | „Noch keine Aufgaben?" / „Offen: 2, erledigt: 1." |
| Zeitplan | Vorgang heute / morgen, Verzug, alles fertig | „Morgen ist „Messeaufbau" dran!", „„…" hinkt hinterher." |
| Wochenplan | nächster Eintrag heute / morgen, volle Woche | „Gleich: „Teamrunde" um 10:00." |
| Tabelle | Zahlenreihe steigt / fällt | „Läuft!" / „Oh oh." |
| Ideen-Bubbles | zählt Ideen, nennt die führende | „Ideen: 3. Vorne liegt „Kekse mit Logo"." |
| Kontakt | Name (nie Nummer oder Adresse) | „Ruf doch mal Erika Muster an." |
| E-Mail | Betreff | „Betreff: „Angebot Messe" … aha." |
| Protokoll | Titel | „„Jour Fixe" – wer schreibt mit?" |
| Bild, Datei/PDF, Diagramm, Kalender, Zeit, HTML-App, Flüssige Schrift | ein Satz je Art | „Was steht da wohl drin?" |
| Pixi, Mops, Boxer | begrüßen (Name, sonst Art) | „Hallo, Boxer! Spielen?" |
| jede Karte, 11:45–13:15 | ab und zu ein Uhrzeit-Gag | „Mittag! Leckerli?" |
| Rahmen, Form, Portal | nichts | — |

**Vorlesen:** nur kurze Ausschnitte (erste Zeile, höchstens 30 Zeichen, an einer Wortgrenze gekürzt mit „…").
E-Mail-Adressen, Links und Rufnummern (≥ 6 Ziffern) werden vorher durch „…" ersetzt (`bereinigen`), und der fertige
Satz läuft noch einmal durch. Namen bei Kontakten sind erlaubt.

**Englisch:** Alle Sätze stehen als Muster in `src/sprache/en.json` („„{0}" … klingt nach Arbeit." →
„“{0}” … sounds like work."); eingesetzte Inhalte bleiben, wie sie sind. Muster brauchen mindestens drei feste
Buchstaben (sonst übergeht der Übersetzer sie) — deshalb „hmmm?" statt „hm?" und „Na, {0}. Auch wach?".

## Wie (Architektur)
- `lib/maskottchenNachbarn.ts` (nur nachgeladen mit Pixi- oder Hund-Karte, Chunk `KommentarSchalter-…`): EIN
  Zeitgeber für alle Maskottchen eines Boards (`planen`), nur solange eines im Bild ist, der Tab sichtbar ist und die
  Einstellung nicht „aus" ist — sonst gibt es keinen. `versuchen(karte?, von?)` prüft die Sperren (`gesperrt`: Store
  `presenting`/`view`/`focusCard` einmal gelesen, `reiseStand`, `overlayOffen`, `zugLaeuft`, letzte Taste), wählt ein
  freies Maskottchen und misst erst JETZT seine Nachbarn: die `.react-flow__node`-Elemente desselben Boards, Lücke ≤
  1,5 × 260 Board-Einheiten (Zoom aus Bildschirm- zu Layout-Breite), die nächste im Bild zuerst. Erst für die eine
  gewählte Karte liest die Regel ihren Inhalt aus dem Store (`nodeToText` nur für Notizen).
- Änderungen erfährt der Takt aus `input`/`change`/`keydown` am Fenster (capture, passiv): je Ereignis nur eine Zeit und
  die Kennung der Karte (`closest`), ein Ruhe-Zeitgeber wird neu gestellt. Kein Store-Abo, keine Schleife über Karten
  je Änderung.
- `lib/maskottchenRegeln.ts` (eigener Chunk, geladen beim ersten Kommentar): `kommentieren(art, node, umfeld)` →
  `{ geste, text, regel }`, `auszug`, `bereinigen`. Uhr und Zufall von außen.
- `PixiCard.tsx`: Sprechblase `.pixi-blase` (fester Knoten, nur Text und Sichtbarkeit wechseln, M491; Maßstab
  `--pixi-k`), Blick zur Karte über `blickZu` bis zum Ende der Geste, neue Animationen `lesen`, `kratzen`, `nervoes`
  (nur als Kommentar, `PixiHirn.kommentar`, `frei`). `data-schaut-zu` = Kennung der Karte.
- `HundCard.tsx`: Geste je Rasse (`HUND_GESTE`), `starten(…, { richtung, wort })`, Blick zur Karte (`data-blick`),
  `sagen(text, ms)` mit längerer Zeit für Kommentare (eine Aktion, die denselben Satz noch einmal sagt, kürzt sie nicht).
  Nur `HundFigur aufBoard` meldet sich an — auf der Folie nicht.
- `KommentarSchalter.tsx`: der Knopf in `.pixi-tools`/`.hund-tools` (beide stehen schon in allen fünf M421-Listen).
- CSS: `.pixi-blase`, `.maskottchen-kommentar` in `79-maskottchen.css`; lange Sätze brechen um (`data-lang`), auch bei
  `.hund-blase` (`80-hunde.css`).
- Ist beim Nachschauen nach einer Änderung niemand daneben frei (eine Aktion läuft), wird es noch zweimal im Abstand von
  2 s versucht; findet der Takt keine Karte daneben, wartet er die normale Pause (kein Messen alle paar Sekunden).
- `vite.config.ts`: `pixiZeiger.ts` und `kreisGeste.ts` bekommen ein eigenes Paket `pixiZeiger` — sonst legte Rollup sie
  mit dem Kommentar-Takt zusammen, den ebenfalls beide Karten laden (m501 erkennt den Zeiger am Paketnamen). Beide
  Dateien haben keine Laufzeit-Abhängigkeiten, die Regel zieht nichts aus dem Start.
- Ausschnitte enden nicht auf „und", „der", „mit" …; vor einem Satz, der selbst mit „…" weitergeht, ohne eigenes „…".
- Prüfhaken: `__pnKommentarMs` (fester Takt), `__pnKommentarRuheMs`, `__pnKommentarZeit` (festes „Jetzt"),
  `__pnKommentarJetzt(karte?, maskottchen?)`, Zähler `__pnKommentar`.

## Prüfung
`m590` (A–J): A Notiz neben Pixi (Sprechblase mit Notizanfang, ≤ 30 Zeichen, Blick nach rechts, `data-schaut-zu`,
Geste); B Kanban mit überfälliger Aufgabe neben dem Mops (nervöser Satz, Aktion, Blick nach links); C keine E-Mail-Adresse,
Rufnummer, kein Link (Notiz mit allem davon, Kontakt nur mit Namen); D Termin morgen, gleich im Wochenplan, Ideen,
alles erledigt, Begrüßung; E Einstellung (selten → öfter → aus, im Gerät, nicht im Board, gilt für Pixi und Hund,
„aus": kein Zeitgeber, kein Kommentar); F Präsentation (kein Kommentar); G Takt von selbst, außerhalb des Bildes kein
Zeitgeber; H nichts in den gespeicherten Stand, Tippen misst keine Karten, nach der Ruhe schaut einer hin; I „Bewegung
reduzieren" nur Sprechblase; J Bilder und Videos hell und dunkel (`PN_IDEEN=<ordner>`). Alte Reihen m501, m570, m574,
m587, m589, m502 (Start-Paket), m381 (Wörterbuch), m397 (keine Emojis).

## Später: KI-Stufe
Optional, standardmäßig aus; nur mit eigenem Schlüssel oder Ollama (wie die übrigen KI-Aktionen). Im Schalter würde
der Anbieter genannt, an den der Karteninhalt geht. Selten, und nur auf Klick: ein „Was meinst du?" im Menü unter dem
Maskottchen (Muster wie M579: erst Hinweis, was geschickt wird, dann Anfrage), Antwort in der Sprechblase, gekürzt und
durch dieselbe Bereinigung (`bereinigen`). Kein automatisches Senden von Karteninhalten im Hintergrund. Nicht gebaut.

## Grenzen
- Die Regeln lesen nur die eine Karte; Inhalte anderer Boards (Kalender-Karte) kennen sie nicht.
- Stichworte und Sätze sind deutsch; auf Englisch übersetzt der Beobachter die Sätze, eingesetzte Inhalte bleiben.
- Termine im Wochenplan nur bei Wochentags-Spalten mit Uhrzeit (nicht bei freien Spalten oder Einheiten).
