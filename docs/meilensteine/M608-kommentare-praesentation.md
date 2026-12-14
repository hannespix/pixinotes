# M608 — Kommentare im Vollbild und an Ideen-Bubbles
PR: siehe Merge-Titel „… (M608)" · Prüfreihe: `pruefungen/m608-kommentare-praesentation.mjs` (Port 5608) · Datum: 2026-12-14

## Warum
Wunsch des Besitzers: „Kommentar-Bearbeitung soll auch im Vollbild-Präsentationsmodus sauber laufen. Auch Kommentare
sollen bei den Bubbles einblendbar sein im Präsentationsmodus."

Nachgestellt in allen Präsentations-Wegen (Präsentation/Folien, „Nur Inhalt", Rahmen-Reise samt Aufbau, Karten-Fokus) im
echten Vollbild. Gefundene Fehler und ihre Ursachen:

1. **Esc beendete das Vollbild statt das Kommentarfeld.** Im Vollbild der Fullscreen-API fängt der Browser Esc ab, bevor
   die Seite ein keydown sieht. Nachweis mit **echter Taste** (Chromium mit Fenster unter Xvfb, Taste über XTEST — die
   Tasten von Playwright laufen an der Browser-Oberfläche vorbei und zeigen das nicht):

   | echter Druck | vorher | nachher |
   |---|---|---|
   | Esc im Kommentarfeld | Vollbild weg, Feld behält den Fokus, Spalte offen | Feld verlassen, Vollbild bleibt |
   | Esc | (kein Vollbild mehr) | Spalte zu, Vollbild bleibt |
   | Esc bei hervorgehobener Idee | Spalte zu, Hervorhebung bleibt | Hervorhebung zu |
   | Esc | Präsentation zu | Präsentation zu, Vollbild endet |

   „Nur Inhalt" hing am Vollbild und fiel mit dem ersten Esc gleich mit (fullscreenchange).
2. **In der Präsentation ließ sich ein Kommentar weder bearbeiten noch löschen** (Spalte M394: nur antworten, erledigen,
   neu). Auf dem Board fragte Löschen mit `window.confirm` — im Vollbild ein Browser-Dialog über schwarzem Schirm.
3. **Esc in der Präsentation löste eine hervorgehobene Idee nie** — der Bubbles-Zuhörer fragt `overlayOffen()`, und die
   Präsentation selbst zählt dort als Fenster. Esc beendete stattdessen den ganzen Vortrag. Ebenso in der Rahmen-Reise und
   im Karten-Fokus: Deren Zuhörer (Capture) schlossen Reise bzw. Fokus, bevor die Karte den Druck sah.
4. **Das Gespräch an einer Karte (CommentPanel) schloss sich mit Esc gar nicht.** In der Rahmen-Reise beendete derselbe
   Druck die Reise und ließ das Gespräch über dem Board stehen.
5. **Handy mit Bildschirmtastatur:** Die Kommentar-Spalte der Präsentation hängt unten (`bottom: 60px`) und lag mit
   offener Tastatur darunter — das Eingabefeld war nicht zu sehen. Das feste Gespräch des Boards (`.comment-panel.fest`)
   wuchs ebenso unter die Tastatur.

Kein Fehler: Portale an `document.body` sind im Vollbild sichtbar — die App setzt das Vollbild immer auf
`document.documentElement` (Präsentation, „Nur Inhalt", Vier-Finger-Tipp); nur das Web-Tool (HtmlAppCard) nimmt ein
eigenes Element, dort gibt es keine Kommentare. Die Reihe prüft je Weg mit `elementFromPoint`, dass Feld und Knöpfe im
Vollbild-Element liegen und getroffen werden. @-Erwähnungen und Reaktionen gibt es in Kommentaren nicht (nur in
Protokollen); Emojis tippt man über die Systemtastatur wie in jedes Feld.

## Was
- **Esc im Vollbild gehört der App**, solange eine Präsentation läuft (Vortrag, „Nur Inhalt", Rahmen-Reise): erst das
  Feld, dann Gespräch bzw. Spalte, dann die Hervorhebung einer Idee, zuletzt die Präsentation. Esc **gedrückt halten**
  verlässt das Vollbild wie gewohnt. Ohne Präsentation (Vollbild per Vier-Finger-Tipp, Web-Tool) bleibt Esc beim Browser.
- **Kommentar-Spalte der Präsentation** (K): je Beitrag Bearbeiten (Enter speichert, Esc bricht ab, Vermerk
  „bearbeitet") und Löschen mit Rückfrage in der Spalte („Löschen" hat den Fokus, Enter bestätigt). „Antworten" legt den
  Fokus ins Feld. Gespräche an Ideen tragen den Wortlaut ihrer Idee („Idee: Messestand").
- **Gespräch des Boards**: Esc schließt es (vorher blieb es stehen); in der Rahmen-Reise erst das Gespräch, dann die Reise.
- **Kommentare an Ideen-Bubbles** (Board, Fokus, Präsentation, Vollbild):
  - eine kleine Zahl am Rand jeder Idee mit offenen Kommentaren (feste Bildschirm-Größe, M527); ein Tipp hebt die Idee hervor;
  - die **hervorgehobene Idee** (M591) trägt ihr Gespräch darunter: Beiträge, Bearbeiten, Löschen, Erledigt, Feld zum
    Antworten; ohne Kommentar nur ein leiser Knopf „Kommentieren". Die Idee rückt dafür nach oben;
  - **„Kommentare einblenden"** (Knopf mit Sprechblase und Zahl oben in der Karte, nur wenn es Kommentare an Ideen gibt):
    an jeder Idee der letzte Beitrag als Sprechblase, ein Tipp darauf hebt die Idee hervor. Gilt nur auf diesem Gerät;
  - Rechte wie bei allen Gesprächen: Wer nur lesen darf, liest (kein Feld, kein Bearbeiten).
- **Handy**: Spalte und festes Gespräch stehen über der Bildschirmtastatur.

## Wie (Architektur)
- `src/lib/escImVollbild.ts` (neu, klein): `escHalten(wer, an)` / `useEscImVollbild(wer, aktiv)` — Gründe als Menge;
  solange einer gilt und `document.fullscreenElement` steht, `navigator.keyboard.lock(['Escape'])` (Chromium), sonst
  `unlock()`; hört auf `fullscreenchange` (das Vollbild kommt oft erst nach dem Öffnen). Genutzt von `Presenter`
  (`'vortrag'`), `useReinAnsicht` (`'rein-vortrag'`/`'rein-fokus'`) und `RahmenReise` (`'reise'`). Der Name der Taste
  steht als Konstante `ESC_TASTE` (die Sprach-Ernte hielte ein Listen-Literal für Oberflächentext).
- `src/lib/overlay.ts` `escZuerst(wurzel)`: Ein Element mit `data-esc-zuerst` will Esc zuerst. `BubblesCard` setzt es an
  `.bub`, solange eine Idee hervorgehoben ist. `Presenter` (Esc-Kette nach Stift/Menü/Spalte: `return` bei
  `escZuerst('.presenter-slide')`), `RahmenReise` (auch bei offenem `.comment-panel`), `FocusSheet` und `useReinAnsicht`
  lassen den Druck dann durch. Der Bubbles-Zuhörer prüft in der Präsentation `fensterDarueber(null, e)` statt
  `overlayOffen()`.
- `src/components/CommentLayer.tsx`: `CommentPanel` schließt bei Esc (Fenster-Zuhörer, nicht bei einem Fenster darüber,
  nicht bei einem Feld außerhalb des Gesprächs; das Bearbeiten-Feld fängt Esc selbst ab). Pins nur für Gespräche ohne `teil`.
- `src/components/FolienKommentare.tsx`: `bearbeite`/`entwurf`/`frage` je Beitrag (Schlüssel Verfasser + Zeit, wie
  M362), `editCommentMsg`/`removeCommentMsg`, `eingabe`-Ref für den Fokus nach „Antworten", `ideen` der Karte für die
  Überschrift `.fk-idee`.
- Datenmodell: `CommentThread.teil?: string` (`store/typen.ts`) = Kennung der Idee; `addCommentMsg({ nodeId, teil })`
  legt ein Gespräch ohne Seite an (`store/kommentare.ts`). `lib/sicherGestalt.ts` `gespraechVonAussen`: `teil` nur als
  Text bis 200 Zeichen. Abgleich, Teilen, Versionen, Sicherung: unverändert (Gespräche reisen als Ganzes, `teil` ist ein
  Feld daran).
- `src/components/nodes/BubblesKommentare.tsx` (neu, kommt mit der Ideen-Karte, nicht im Start): `useIdeenGespraeche`,
  `BubKommentarSchalter` (Klasse `bub-ansicht` → steht schon in den M421-Listen), `BubKommentare` (memo) mit
  `Sprechblase`, `IdeeGespraech`, `Beitrag`. Die Elemente stehen **neben** der Blase (`.bubk`, ein Begleiter je Idee ohne
  Größe), nicht in ihr: Die Blase ist `role="button"`, deren Inhalt Vorleseprogramme nur als Text kennen.
  `begleiterSetzen(el, x, y, r, w, h)` schreibt `transform` und `--bubk-r/-x/-y/-w/-h` (nur bei Änderung).
- `BubblesCard.tsx` (klein gehalten, M605 arbeitet parallel dort): `begleiter`-Map + `kommAnmelden` (setzt die Lage
  sofort), eine Zeile in `zeichnen` (Begleiter folgt nur, wenn sich die Blase bewegt — keine Messung je Bild, M491/M525),
  `kommPlatz` (gemeldeter Platz unter der hervorgehobenen Idee) in `satzHervor` und im Anker der Hervorhebung,
  `kommEin` (einblenden), `data-esc-zuerst`.
- CSS: `66-entscheidungs-bubbles.css` (`.bubk*`; das Gespräch klemmt sich per `clamp()` in die Bühne und reicht nach unten
  bis zur Leiste, `--bubk-h` = `hoeheFrei`), `64-gruppenarbeit-bild.css` (`.fk-werkzeug`, `.fk-frage`, `.fk-idee`,
  `[data-keyboard='on'] .folien-kommentare`), `30-zeichnen-rahmen-zeit.css` (`[data-keyboard='on'] .comment-panel.fest`),
  `99-bedienung-im-fokus.css` (`.bubk-neu` in allen fünf Listen).

## Nachtrag: Fokus sofort im Feld
Beim Aufnehmen der Belegbilder fehlte einer Antwort der erste Buchstabe („ache ich" statt „Mache ich"), und die
Stift-Leiste stand offen: „Antworten" in der Spalte legte den Fokus erst im nächsten Bild (`requestAnimationFrame`) ins
Feld — wer sofort tippt, schickt den ersten Buchstaben als Kürzel an die Präsentation (`m` = Marker, `p` = Stift).
Jetzt fokussiert der Klick das Feld sofort (`FolienKommentare`), „Kommentieren" an der Idee über `autoFocus` beim
Einhängen (`BubblesKommentare`). Prüfreihe: A5/B11 sehen noch vor dem nächsten Bild nach, A6 tippt ohne Pause.

## Grenzen / offen
- Keyboard Lock gibt es nur in Chromium (Chrome, Edge). Firefox und Safari beenden das Vollbild mit Esc weiter selbst;
  die Präsentation bleibt dann offen.
- „Kommentare einblenden" und die Hervorhebung gelten nur auf diesem Gerät (wie M591); wer folgt, sieht sie nicht mit.
- Die Teilnehmer-Seite `mitmachen.html` zeigt keine Kommentare (wie bisher); kommentiert wird im Board bzw. in der Präsentation.
- Wird eine Idee gelöscht, bleibt ihr Gespräch im Board (wie bei Seiten-Kommentaren); es zeigt sich nirgends mehr an.
