# M581 — Ein zu großes Board hält den Konto-Abgleich der anderen nicht mehr auf
PR: siehe Merge-Titel „… (M581)" · Prüfreihe: `pruefungen/m581-boardgroesse.mjs` (Port 5581) · Datum: 2026-12-13

## Warum
Offene Grenze aus M576: Die Speicherbremse hält Bilder **beim Einbetten** unter 5 Mio. Zeichen je Board. Über andere
Wege – Abgleich (Ordner, WebDAV, Live-Kanal), Einspielen einer Sicherung, Import, ältere Fassungen vor M576 – kommt ein
Board trotzdem darüber. Das PixiNotes-Konto nimmt je Board-Zeile höchstens 6 MiB Zeichen
(`konto_dateien_groesse`, `supabase/migrations/20261106120000_konto_dateien.sql`), und `konto_schreiben` schreibt alle
geänderten Boards eines Zugs in **einer** Transaktion (`20261117100000_team_haertung.sql`).

Belegt mit der Prüfreihe gegen den Hauptzweig vor M581 (nachgebautes Konto mit derselben Grenze, Teile A und C):
siehe Abschnitt „Prüfreihe". Kurz: Der ganze Zug wurde abgewiesen (HTTP 400, Check-Verletzung), **kein** Board kam ins
Konto – auch die kleinen nicht –, der Nutzer sah einmal „PixiNotes-Konto: Schreiben fehlgeschlagen (HTTP 400)." und die
Wolke wurde gelb. Jeder weitere Versuch scheiterte genauso; ein zweites Gerät bekam nichts mehr von diesem Gerät.

## Was der Nutzer merkt
- Nur das zu große Board bleibt beim Hochladen draußen. Es bleibt auf dem Gerät **vollständig**; im Konto bleibt seine
  letzte Fassung (oder es fehlt dort, wenn es neu ist). Alle anderen Boards gleichen weiter ab.
- Einmal je Sitzung ein Hinweis: „Board „Fotoalbum" ist zu groß für den Abgleich (7,2 MB, Grenze 6 MB) – es bleibt nur
  auf diesem Gerät. Die anderen Boards gleichen weiter ab." (bzw. „Änderungen daran bleiben auf diesem Gerät").
- Am Board ein ruhiges Band (Stil wie „Nur lesen"): **„Zu groß für den Abgleich · 7,2 MB, Grenze 6 MB · bleibt nur auf
  diesem Gerät"**, am Telefon nach ein paar Sekunden auf das Kurzwort geklappt.
- **„Größte Karten zeigen"** wählt die Karten, die am meisten Platz brauchen – so viele, bis zusammen der Überhang
  erreicht ist –, holt sie ins Bild und sagt, wie viel sie zusammen brauchen. Löschen oder auf ein anderes Board legen,
  und das Board gleicht beim nächsten Abgleich von selbst wieder ab; das Band verschwindet. Nichts wird von selbst
  gelöscht, verkleinert oder umgewandelt.
- MCP-Server: Ein Board, das beim Speichern über 6 MiB käme, wird nicht geschrieben; das KI-Programm bekommt eine klare
  Meldung (Name, Größe, Grenze, Ausweg) statt „HTTP 400".

## Wie (Architektur)
- **`src/lib/abgleichGroesse.ts`** (neu, klein, ohne den Abgleich – das Band zieht so `kontoSync` nicht in den Start,
  M459): `KONTO_ZEILE_MAX` (6 MiB), `ZuGross { zeichen, imKonto }`, `zuGrossSetzen`/`zuGrossStand`, Ereignis
  `pixinotes:board-zu-gross`, `mbText` (MiB mit einer Nachkommastelle, de-DE).
- **`src/lib/kontoSync.ts` → `kontoWriteRoh`** (nur PixiNotes-Konto, `mitGrenze`):
  - Eigene Boards, die geschrieben würden (`stempelNeu ≠ kenn.boards`) und über `KONTO_ZEILE_MAX` liegen, kommen in
    `zuGross`. Für den Zug gelten sie als unverändert: alter Stempel, wenn das Konto sie kennt (`imKonto`), sonst kein
    Stempel. Damit überspringen sie die kartenweise Änderung (M383, `board_aendern` würde an der Grenze ebenso
    scheitern), den Schreibplan und das Löschen.
  - Geteilte Boards anderer Konten (`fremdPlan`, `freigabe_schreiben`) ebenso: draußen, `kenn.fremd` bleibt.
  - Boards, die das Konto noch nicht kennt (`nieImKonto`), fehlen auch in `reihe` und in den Projekten der Umgebung
    (`ohneBoardsInSpaces`) – sonst nennte die Umgebung ein Board ohne Zeile.
  - **Vorfahren** (`kontoFassung`): Ring (`basenMerken`) und Vorfahre der Zusammenführung (`basisMerken('konto', …)`)
    bekommen den Stand, **wie er im Konto liegt** – ausgelassene Boards in ihrer Konto-Fassung (Ring des vorigen
    Stands, sonst Vorfahre, sonst zuletzt gelesen) oder gar nicht. Stünde dort die hiesige, nie hochgeladene Fassung,
    hielte der nächste Abgleich die ältere im Konto für eine fremde Änderung und schriebe sie über die hiesige
    (Datenverlust). Prüfreihe C4/C5 sichert genau das ab.
  - Das Merkzeichen `KONTO_DIRTY_KEY` bleibt stehen, solange etwas ausgelassen wurde: Hier liegt etwas, das das Konto
    nicht hat (ohne Vorfahren übernähme ein Abgleich sonst ungefragt den Stand des Kontos), und beim nächsten Start
    läuft das Hochladen an und meldet das Band wieder.
  - `zuGrossMelden` setzt den Stand für das Band und zeigt den Hinweis einmal je Board und Sitzung; Abmelden und Konto
    löschen leeren ihn.
- **Band**: `ZuGrossBand` in `src/components/Dauerbaender.tsx`, eingehängt im Stapel `.dauerbaender` in `App.tsx`
  (nicht über einem nur lesend geteilten Board, nicht in Präsentation und Fokus). Klassen `lese-band zu-gross-band`
  (dieselbe Gestalt, Kurzform am Telefon, ausgeblendet mit `data-nur-board`), `data-taste="zu-gross-band"`,
  `data-zeichen`. „Größte Karten zeigen": Karten nach `JSON.stringify(n).length` absteigend, Auswahl über
  `onNodesChange` (`select`), `fitView` auf die Auswahl.
- **Sicherung einspielen** (`src/lib/sicherung.ts` → `sicherungEinspielen`): legt vor dem Übernehmen die großen Bilder
  über `ablageVorab` in die Geräte-Ablage (Regel aus M532). Vorher schlug das Speichern danach am vollen localStorage
  fehl („Speicher voll", der Stand lag nur im Ersatzspeicher), sobald die Sicherung ein Board mit vielen Bildern trug.
- **MCP** (`mcp/kontoSpeicher.ts` → `sichern`): vor allem anderen (auch vor dem Hochladen von Anhängen) wirft ein
  geändertes Board über `KONTO_ZEILE_MAX` einen Fehler mit klarer Meldung; geschrieben wird nichts. `mcp/hochladen.ts`:
  nur der Kommentar zu `BOARD_EINBETTEN_MAX` (3 Mio.) ist nachgezogen – das Hochladen bettete schon vorher nur unter
  dieser Grenze ein und legte sonst eine Datei-Karte im Dateispeicher an (wie die App, strenger als deren 5 Mio.,
  weil der Server bei jeder Änderung das ganze Board schreibt). **Die Edge Function muss neu bereitgestellt werden.**
- Keine Migration: Das Auslassen geht ganz im Gerät; `konto_schreiben` bleibt unverändert.

## Prüfreihe
`pruefungen/m581-boardgroesse.mjs` (Port 5581). Der nachgebaute Server prüft die Grenze wie die Tabelle: eine Zeile
über 6 MiB → der ganze Zug scheitert (HTTP 400, Code 23514), auch bei `board_aendern`; gezählt in `sb.abgewiesen`.
- **A** Board mit 7,2 MB Bildern, das das Konto nicht kennt (Bilder in der Geräte-Ablage, wie beim Besitzer): A1 die
  anderen Boards im Konto, das große nicht, kein abgewiesener Zug; A2 Umgebung ohne das Board (Stempel, Reihe,
  Projekt); A3 Hinweis; A4/A5 Band nur am großen Board; A6 spätere Änderung an einem anderen Board kommt an; A7 nach
  dem Neuladen alles da, Band wieder da; A8 Gerät B bekommt die anderen Boards; A9 Änderung von B kommt bei A an, das
  große Board bleibt vollständig im Projekt; A10 „Größte Karten zeigen" wählt die fünf nötigen Karten; A11 löschen →
  Board im Konto, Band weg; A12 Gerät B bekommt es; A13 nie abgewiesen.
- **C** Board im Konto wird über eine Sicherung („ersetzen") zu groß: C1 Konto behält die alte Fassung, Hinweis;
  C1b das Einspielen meldet nicht „Speicher voll", im localStorage nur Verweise; C2 anderes Board gleicht ab; C3 Band; C4/C5 Gerät B ändert die alte Fassung im Konto, A führt zusammen und behält alle
  30 Bilder (auch nach dem Neuladen); C6 nie abgewiesen.
- **M** MCP (`kontoSpeicher` gebündelt, `fetch` nachgebaut): M1 klare Meldung, kein `konto_schreiben`; M2 darunter wird
  geschrieben; M3 `BOARD_EINBETTEN_MAX` + ein eingebettetes Bild bleibt unter 6 MiB.
- Gegen den Hauptzweig vor M581: **A** 6 von 8 Punkten rot, dann Abbruch (A1: weder `b1` noch `b3` im Konto, der Zug
  abgewiesen; A3 einziger Hinweis „Abgebrochen: PixiNotes-Konto: Schreiben fehlgeschlagen (HTTP 400)."; A6 auch die
  spätere Änderung an `b1` abgewiesen, drei Züge abgewiesen; A8 Gerät B fand ein leeres Konto und legte seinen eigenen
  Stand als Konto-Stand ab). **C** 4 von 7 rot (C1–C3, C6: acht abgewiesene Züge; beim Einspielen „Speicher voll").

Nebenbei: **m558** war seit M563 rot. Die Reihe klickte in der Anzeigegröße auf den Segment-Knopf „175 %"; seit M563
(„Einstellungen als ein Blatt …", Commit f60549b) ist die Anzeigegröße ein Auswahlfeld (`select[data-taste="anzeige"]`,
so prüft es auch m563 C4). Die App ist richtig, die Reihe war veraltet: Sie wählt jetzt „175 %" im Auswahlfeld und
prüft danach wie bisher `zoom === 1.75` und den Timer im Fenster.

## Grenzen / offen
- Gilt nur für das PixiNotes-Konto. Google Drive/OneDrive (ganzes Board in einem Stück) und Ordner/WebDAV kennen keine
  Grenze in der App; ob Drive/OneDrive große Boards annehmen, ist weiter ungeprüft (M576).
- Gäste per Link (`lib/gastSync.ts`, `gast_schreiben`/`gast_aendern`) schreiben je Board; ein zu großes Board scheitert
  dort nur für sich (kein Band). Der Besitzer sieht das Band, sobald er selbst abgleicht.
- „Große Bilder als Datei-Karten auslagern" als Knopf gibt es bewusst nicht: Eine Bild-Karte wechselte dabei ihre Art
  (Zuschnitt, erkannter Text, Beschriftung), und Bilder in Notizen, Visitenkarten und Protokollen erreichte das nicht.
  Das Band zeigt stattdessen die Karten, die den Platz brauchen.
- Gemessen wird das Board als JSON-Text (UTF-16-Länge, ≥ Zeichen in Postgres) – eher zu streng als zu lasch.
