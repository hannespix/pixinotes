# M599 — Maskottchen melden sich spürbar
PR: siehe Merge · Prüfreihe: `pruefungen/m599-maskottchen-spuerbar.mjs` (Port 5599) · Datum: 2026-12-14

## Warum
M590 (Pixi, Mops und Boxer kommentieren Karten daneben) funktionierte, wirkte aber wie kaputt: Auf der veröffentlichten
Seite kam der erste Kommentar nach 53 s (Standard) bzw. 23 s („öfter"). Wer eine Figur aufs Board setzt und kurz schaut,
merkt nichts; der Schalter mit der Sprechblase änderte nur einen Titel. Freigegebener Vorschlag des Eigentümers: erster
Satz kurz nach dem Platzieren, sofortige Antwort auf den Schalter, lebhafterer Takt.

## Was
- **Kurz nach dem Platzieren:** Wird eine Figur neu aufs Board gesetzt (Palette, Duplizieren …) oder losgelassen,
  nachdem sie verschoben wurde (> 24 Board-Einheiten), sagt sie nach **5 s Ruhe** etwas: zur Karte daneben, sonst — nur
  als neue Figur — einen Gruß („Hallo! Schön hier.", Mops „Hm. Neuer Platz. Geht so.", Boxer „Neuer Platz! Was gibt es
  hier?"). Nach einem Zug ohne Karte daneben sagt sie nichts.
- **Board öffnen:** der erste Takt kommt nach **8–15 s** (vorher der volle Takt).
- **Takt:** Standard **30–75 s** (vorher 45–120 s), „öfter" unverändert 20–50 s.
- **Mindestabstand:** zwei Sätze derselben Figur liegen mindestens **12 s** auseinander (Takt, Änderung, Platzieren;
  die Schalter-Antwort ist ausgenommen, zählt aber mit).
- **Schalter antwortet sofort:** Ein Klick auf die Sprechblase unter der markierten Figur lässt genau diese Figur gleich
  etwas sagen — bei „ab und zu" und „öfter" einen Kommentar zur Karte daneben, sonst einen Satz zur Stufe
  („Ich sag jetzt öfter was.", „Ich sag ab und zu was."); bei „aus" einen Abschied („Bin still.", Mops „Bin still.
  Endlich Ruhe.", Boxer „Bin still. Ganz still!"), danach nichts mehr. Ist die Figur gerade beschäftigt (Zeiger war
  eben über ihr, eine Bewegung läuft), kommt nur die Sprechblase.
- Sperren aus M590 gelten weiter für alles außer der Schalter-Antwort (die gibt es aber nicht in der Präsentation und
  nicht im verdeckten Tab): Präsentation, Fokus, Fenster, Tippen, Zug, Zeiger über der Figur, schläft, „aus",
  außerhalb des Bildes, weiter Zoom, verdeckter Tab.

## Wie
- `lib/maskottchenNachbarn.ts`:
  - `warten(stufe, erst)`; `ersterTakt` wird gesetzt, wenn sich das erste Maskottchen anmeldet (Board geöffnet), und
    nach dem ersten Takt oder Satz gelöscht.
  - `zuletzt` (Map Figur → Zeit) und `nochStill(a)`: `versuchen` nimmt nur Figuren, die 12 s geschwiegen haben
    (`figurAbstandMs`, 0 bei festem Prüftakt `__pnKommentarMs`, damit m590 unverändert auslösen kann).
  - **Platzieren ohne Store-Abo:** beim Anmelden liest der Takt den Stempel `angelegt` der EINEN Karte (jünger als 20 s
    = neu); `gegruesst` verhindert einen zweiten Gruß beim Neu-Einhängen. Den Zug erfährt er über `zugBeobachten`
    (lib/zugAnzeige.ts, ein Abo, solange ein Maskottchen angemeldet ist): beim Start die Lage der angemeldeten
    Maskottchen aus dem Stand, nach dem Ende (80 ms später, wenn der Stand die neue Lage hat) noch einmal — nur diese
    paar Karten, keine Schleife über alle.
  - `platzWuensche` + EIN Zeitgeber `platzTimer`: fällig, wenn 5 s seit Setzen/Loslassen, seit dem Ende des letzten
    Zugs und seit dem letzten Tippen vergangen sind und die Figur nicht mehr schweigen muss; dann
    `versuchen(null, id, 'neu' | 'gezogen', gruss)`. Gesperrt oder beschäftigt: bis zu zehnmal im Abstand von 1,5 s.
    Ein gelungener Satz stellt den Takt neu. „aus" leert die Wünsche.
  - `schalterAntwort(id, stufe)`: lädt die Regeln (kleines Paket), misst die Nachbarn der einen Figur, `reagieren`
    (frei) oder `sagen` (nur Blase), stellt den Takt neu.
  - Zähler für die Prüfreihe: `schalter`, `platziert`, `grund`, `verlauf` (letzte 20 Sätze mit Zeit und Anlass
    `takt` | `aenderung`… | `neu` | `gezogen` | `schalter`).
- `lib/maskottchenRegeln.ts`: `gruss(art)` und `schalterSatz(art, stufe)` mit Charakter je Figur.
- `MaskottchenAbo.sagen` (nur die Blase); `reagieren` setzt `data-schaut-zu` und den Blick nur, wenn der Satz einer
  Karte gilt.
- `KommentarSchalter` bekommt die Kennung der Karte und ruft nach dem Umschalten `schalterAntwort`.
- Englisch: alle neuen Sätze in `src/sprache/en.json`.

## Prüfung
`m599` mit echten Zeiten (A–G): A neu aus der Palette ⇒ erster Satz nach 4–8 s; B gleich danach neben eine andere Notiz
gezogen ⇒ Kommentar zu ihr, ≥ 4,5 s nach dem Loslassen und ≥ 12 s nach dem ersten Satz; D Schalter öfter ⇒ Blase
≤ 1 s, aus ⇒ „Bin still." ≤ 1 s, danach 8 s nichts (auch nach einem Zug), kein Zeitgeber; C Board öffnen ⇒ Kommentar
nach 6–16 s; E 20 s Tippen ⇒ kein Kommentar; F 18 s Präsentation ⇒ kein Kommentar; G Mindestabstand über alle Läufe.
`m590` E5 lässt den Abschied des Schalters zu. Alte Reihen m589, m587, m594, m381, m299, m397, m502, m535.

## Grenzen
- Verschiebt man eine andere Karte neben eine ruhende Figur, löst das kein Platzieren aus (nur der normale Takt).
- Der Gruß kommt nur einmal je Figur und Sitzung (`gegruesst`), auch wenn sie mehrmals ein- und ausgehängt wird.
