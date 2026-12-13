# M584 — Seitenleiste ruhiger: Karten nicht mehr automatisch aufgeklappt
PR: #288 · Prüfreihe: `pruefungen/m584-seitenleiste-ruhig.mjs` · Datum: 2026-12-13

## Warum
Rückmeldung des Besitzers (mit Bildschirmfoto): Sobald ein Board aktiv wurde, listete die linke Seitenleiste alle
seine Karten auf — unter einem Board 19, unter einem anderen 45, fast alle „Datei: …" und „Bild: …". Weil
`NavTree` jedes aktivierte Board in `offeneBoards` aufnahm und dort ließ, waren nach ein paar Wechseln mehrere
lange Listen offen. „Das macht PixiNotes bisweilen sehr überfordernd und unübersichtlich." Leitbild
„Weniger ist mehr".

## Was
- **Karten sind zu**, auch beim aktiven Board. Ein Boardwechsel klappt nichts mehr auf. Das Projekt des aktiven
  Boards geht weiter auf (es zeigt nur Boardnamen); die Zahl an der Board-Zeile bleibt der Hinweis auf Karten.
- **Wer aufklappt, behält es:** Pfeil an der Board-Zeile (oder → / ← im Baum) auf und zu, gemerkt je Board und
  Gerät, auch nach dem Neuladen.
- **Lange Listen gekürzt:** Ab elf Karten zeigt ein aufgeklapptes Board die ersten acht, darunter die leise Zeile
  „Alle 45 Karten zeigen" bzw. „Weniger zeigen" (gilt je Board für die Sitzung). Reihenfolge wie bisher. Eine
  gewählte Karte jenseits der acht bleibt sichtbar (als neunte Zeile).
- **Symbol statt Präfix:** Vor jeder Karte steht ein kleines Symbol der Kartenart (Büroklammer, Bild, Notiz,
  Brief, Kanban …), die Wörter „Datei:", „Bild:", „E-Mail:", „Eigene App:" entfallen. Dateien und Bilder zeigen
  ihren eigenen Titel oder den Dateinamen ohne Größe.
- Gilt gleich in der Spalte (ab Tablet) und in der Ausstülpung hinter der Brotkrume (Telefon).

## Wie (Architektur)
- `src/lib/baumOffen.ts`: `baumOffenLesen()` / `baumOffenSchreiben(offen, gibtEs)` unter
  `localStorage['pixinotes-baum-offen']` (JSON-Liste der Board-IDs, höchstens 200, Boards, die es nicht mehr gibt,
  fallen beim nächsten Schreiben heraus). Bewusst **nicht** im Board-Stand und nicht im Abgleich – es ist eine
  Einstellung des Geräts. `baumAlleKarten` (Modul-Set) hält „Alle zeigen" für die Sitzung, auch wenn der Baum
  neu eingehängt wird (Ausstülpung am Telefon). `KARTEN_KURZ = 8`, `KARTEN_GRENZE = 10` (eine Zeile „Alle 9 Karten
  zeigen" für eine einzige weitere Karte lohnt nicht).
- `Navigation.tsx` (`NavTree`): Der `useEffect`, der `activeId` in `offeneBoards` legte, ist weg; der Zustand
  startet aus `baumOffenLesen` und wird nur beim Klick auf den Pfeil geschrieben (keine Arbeit je Store-Änderung,
  M525). Karten werden nur für aufgeklappte Boards gefiltert. `kartenTitel(n)` liest bei file/image/email/htmlapp
  Titel bzw. Name direkt aus den Daten, sonst bleibt `kartenName(cardLabel(n))` (englische Standardnamen, M381).
  `KARTEN_ART` ordnet jeder Kartenart Symbol und Beschriftung zu; das Symbol ist `role="img"` mit
  `aria-label` (Bildschirmleser hören „Datei Protokoll.pdf"), der Name steht in `.side-card-name` mit
  `translate="no"` – der Knopf selbst nicht mehr, damit Titel und Beschriftung übersetzt werden.
  `serialize.ts` und damit Suche, Export und KI bleiben unverändert.
- `pfeilTasten.ts`: `.side-card-mehr` gehört zu `BAUM_ZIEL`; ← von dort springt wie von einer Karte zum Board.
  → auf einem zugeklappten Board klappt auf (wie bisher über `.side-board-arrow`), `aria-expanded` am Pfeil und
  an „Alle … zeigen".
- CSS in `42-netz-seitenleiste.css` (`.side-card` als Flex mit `.side-card-art` und `.side-card-name`,
  `.side-card-mehr` leise mit feiner Unterstreichung, nur vorhandene Tokens); Fokusring in
  `62-greifen-tastatur-teilen.css`. Die Seitenleiste ist keine Karte – die Listen „Bedienung nur im Fokus"
  bleiben unberührt.
- Wörterbuch: „Alle {0} zeigen" (mit `zahlWort` → „Show all 45 cards"), „Weniger zeigen", fehlende Artnamen.

## Prüfungen
- Neu `pruefungen/m584-seitenleiste-ruhig.mjs` (Port 5584): A zu bis aufgeklappt, acht + „Alle 45 Karten
  zeigen", alle / weniger, Boardwechsel, gewählte Karte, Neuladen, Symbole statt Präfix; B Tastatur (→, ↓ bis
  „Alle … zeigen", Enter, ←); C Ausstülpung am Telefon.
- Angepasst (klappen jetzt erst auf bzw. merken ein aufgeklapptes Board vor, ohne ihr Prüfziel zu ändern):
  m285 und m523 (klicken vorher den Pfeil des Boards), m297 (A6 klappt das aktive Board per Pfeil auf), m309, m345,
  m381, m561 (`pixinotes-baum-offen` vorbelegt).

## Grenzen / offen
- Ob ein Board aufgeklappt ist, gleicht nicht zwischen Geräten ab (gewollt).
- „Alle zeigen" gilt nur für die Sitzung, nicht über das Neuladen hinaus.
