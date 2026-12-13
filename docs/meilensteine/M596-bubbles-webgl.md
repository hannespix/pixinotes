# M596 — Ideen-Bubbles: die Tropfen mit WebGL, auf jedem Gerät gleich schön
PR: siehe Merge-Titel „… (M596)" · Prüfreihe: `pruefungen/m596-bubbles-webgl.mjs` (Port 5596) · Datum: 2026-12-13

## Warum
Der Flüssig-Look der Ideen-Bubbles (Tropfen, Hälse zwischen Blasen, Farbverlauf an der Naht, M415/M591) entstand mit
einem SVG-Filter auf der HTML-Ebene `.bub-formen` (Deckkraft weichzeichnen → harte Schwelle, Farbe weichzeichnen →
Verlauf, Kontur per feMorphology). Auf Android/Chromium sieht das sehr schön aus, auf dem iPhone laut Besitzer „nicht so
schön": WebKit (jeder Browser auf iOS) rastert SVG-Filter auf HTML-Inhalt grob — vor dem Zoom der Fläche, danach
hochgezogen —, zeichnet bei Bewegung oft nicht neu, kappt die Filterregion und rechnet auf der CPU. Ziel: **dasselbe
Bild wie heute in Chromium**, nur eben auch auf dem iPhone.

## Was
- Die Tropfen zeichnet jetzt standardmäßig eine WebGL-Leinwand (`canvas.bub-gl`) an der Stelle der Formen-Schicht —
  scharf in Bildschirm-Punkten × devicePixelRatio, in jeder Zoomstufe. Form, Hälse, Verlauf, Kontur, Pastelltöne, hell
  und dunkel sehen aus wie mit dem Filter (gemessen: siehe unten).
- Physik und Verhalten (Hervorheben, Treppchen, Platzen, Stimmen-Wachsen, Leiste unten, KI-Wirbel) sind unverändert;
  die Blasen mit Text und Bedienung bleiben DOM.
- Rückfall: ohne WebGL, wenn kein Kontext mehr frei ist (mehr als acht Bubbles-Karten) oder der Kontext verloren geht,
  zeichnet wie bisher der Filter. Schalter zum Testen: `localStorage['pixinotes-bub-render']` = `filter` | `gl`
  (Standard `gl`); das Ereignis `pixinotes:bub-render` liest ihn neu (Prüfreihen).
- Export (html-to-image, `data-alles-zeigen`) und Drucken zeichnen mit dem Filter: html-to-image nimmt keine
  WebGL-Leinwand auf, und ein Bild der Karte soll die Tropfen haben.

## Wie (Architektur)
- `src/lib/bubblesGl.ts` (neu, nachgeladen per `import()` aus BubblesCard — nicht im Start-Paket): `tropfenGl(canvas,
  { buehne, formen, bub, lage, ruhig, modus })` → `{ zeichnen, ansicht, thema, freigeben, stand }` oder `null`.
  Der Filter Schritt für Schritt auf der Grafikkarte:
  1. **Scheiben ins Feld** (Shader `FS_FORM`): je Scheibe ein Viereck um die verformte Scheibe, Deckkraft je Texel
     analytisch (Kreis/Ellipse bzw. Kuppe = Rechteck mit Halbkreisen), vormultipliziert „über" gestapelt in
     DOM-Reihenfolge — wie `SourceGraphic`/`SourceAlpha`. Zwei Felder: Form mit 2 Bühnen-Punkten je Texel (`FELD_H`),
     Farbe mit 4 (`FARB_H`, nur Verlauf). Nur in der Filterregion (−4 %…108 %, Schere).
  2. **Weichzeichnen** trennbar (Gauß, Radius 3σ, je zwei Texel in einem bilinearen Zugriff): Form σ 7, Farbe σ 10 —
     dieselben Werte wie im Filter.
  3. **Bild** (Shader `FS_BILD`) je Bildpunkt der Leinwand: Form = clamp(26·a − 12) aus dem bilinear gelesenen Feld
     (nach σ 7 glatt — die Kante entsteht je Bildpunkt, kein Hochziehen eines kleinen Bildes); Kontur = Form geweitet
     minus Form (Weitung über den Gradienten: max im Quadrat ≈ a + r·(|∂x|+|∂y|), r = 1,3 Bühnen-Punkte auf ganze
     Bildpunkte gerundet, mindestens einer — so breit wie Chromium sie bei 100 % zeichnet: 1 Bildpunkt bei DPR 1, 4 bei
     DPR 3) in `--bub-kontur`; Farbe = entmultipliziertes Mittel, Deckkraft ×60 (feColorMatrix), in die Form geschnitten.
  Texturen in halben Gleitkommazahlen, wo der Browser sie malen kann (sonst 8 Bit).
- **Geometrie aus derselben Quelle:** `BubblesCard` schreibt weiter Lage und Größe jeder Scheibe ins DOM (Rückfall,
  Prüfreihen) und merkt dieselben Zahlen über `formSetzen` in `FORM_LAGE` (WeakMap: x, y, Breite, Höhe, Verformung als
  CSS). Farben stehen als `data-f` an den Formen (= `style.background`), der Hals trägt zusätzlich `data-fa`, `data-fb`,
  `data-p` und wird im Zeichner gemischt (kein `getComputedStyle` mitten im Ziehen). Andere Farbwerte löst der Zeichner
  einmal je Wert und Thema über `color` der Leinwand auf (`var(--bub-grund)` & Co.). Der Farbübergang der Formen
  (background-color 1,2 s ease) läuft im Zeichner nach der Uhr (bei reduzierter Bewegung nicht); der Hals hat keinen.
- **Takt (M535):** kein eigener Dauerlauf. `zeichnen()` am Ende von `zeichnen` der Karte (im selben Bild wie die Blasen)
  und nach jedem Render; gezeichnet wird nur, wenn sich die Zahlen der Scheiben, die Ansicht oder das Thema geändert
  haben. Ruhend 0 Bilder. Ein Farbübergang plant sich selbst Bilder, bis er fertig ist. Außerhalb des Bildes
  (IntersectionObserver, 160 px Rand) wird nicht gezeichnet.
- **Ansicht:** gemessen (getBoundingClientRect der Bühne) nur bei Anlass: Zoom ruht (`BOARD_ZOOM`, M392), Größe
  (ResizeObserver, `resize`), Sichtbarkeit; Bildpunkte je Bühnen-Punkt = Zoom × devicePixelRatio (× Pinch-Zoom).
  Die Leinwand deckt die ganze Bühne, solange sie unter `BUDGET` (16 Mio. Bildpunkte, unter Safaris Grenze für
  Leinwände) bleibt — dann wandert sie beim Verschieben einfach mit. Tief hineingezoomt nur der sichtbare Teil mit Saum;
  dann meldet das Board jede Bewegung der Ansicht (`ansichtMelden` in `lib/boardZoom.ts`, aus `onViewportChange`; ohne
  Hörer kostenlos) und der Zeichner malt den neuen Ausschnitt. Während einer Zoom-Geste zeigt die Leinwand bis zur Ruhe
  ihr letztes Bild (wie PDF-Seiten, M392).
- **Kontexte:** höchstens `KONTEXTE_MAX` = 8 Karten gleichzeitig (Browser erlauben ~16); jede weitere Karte zeichnet mit
  dem Filter. Freigeben gibt den Kontext sofort zurück (`WEBGL_lose_context`); ein neuer Anlauf bekommt eine neue
  Leinwand (`glSitzung` als `key`). Kontext verloren → `modus(false)` (Filter), wieder da → Programme neu, `modus(true)`.
- **CSS** (`66-entscheidungs-bubbles.css`): Der Filter steht als Variable `--bub-filter` an `.bub-formen`
  (`filter: var(--bub-filter)`); `.bub.gl` macht die Formen-Schicht unsichtbar, schaltet den Filter, `will-change` und
  die Übergänge ihrer Elemente ab (keine versteckten Animationen) und zeigt die Leinwand. `:root[data-alles-zeigen]` und
  `@media print` drehen das um.

## Messwerte (Kopflos-Chromium, SwiftShader)
Bildgleichheit (Prüfreihe A; mittlere Abweichung im stärksten Kanal 0…255, Anteil Bildpunkte mit Abweichung > 24 — nur an
Kanten, Kantenglättung):

| Zustand | Mittel | > 24 |
|---|---|---|
| hell, DPR 1, Zoom 1 | 0,20 | 0,17 % |
| dunkel, DPR 1, Zoom 1 | 0,16 | 0,09 % |
| hell, DPR 1, Zoom 2 | 0,30 | 0,28 % |
| hell, DPR 1, Zoom 0,5 | 0,81 | 1,23 % |
| hell, DPR 3, Zoom 1 | 0,21 | 0,17 % |
| hell, DPR 3, Zoom 2 | 0,33 | 0,42 % |

Bei Zoom 0,5 zeichnet Chromiums Filter die Kante etwas treppiger (der Filter läuft dort mit halber Auflösung), bei tiefem
Zoom rechnet Chromium den Filter erkennbar gröber und zieht ihn hoch (weichere, dünnere Kontur) — WebGL bleibt dort scharf
und hält die Kontur bei 1,3 Bühnen-Punkten.

Leistung (50 Ideen, eine Idee 3 s ziehen, 4-fache CPU-Drosselung, abwechselnd je drei Läufe): siehe PR-Text; die
Rechenzeit der Karte je Bild (rAF) liegt mit WebGL gleichauf mit dem Filter (die Stilrechnung wird kleiner, weil die
Formen-Schicht unsichtbar ist und keine Ebenen/Übergänge mehr hat; dafür kommen ein paar Dutzend WebGL-Aufrufe dazu).
Die Gesamt-Aufgabenzeit je Bild ist im Kopflos-Chromium mit WebGL höher: Ohne Grafikkarte liest der Software-Compositor
jede WebGL-Leinwand je Bild zurück (`GLES2::ReadPixels` im Commit) — das gibt es auf echten Geräten nicht.

## Grenzen / offen
- **Echte iOS-Prüfung steht aus.** Hier gibt es nur Chromium (WebGL über SwiftShader). WebGL selbst rendert auf WebKit
  wie auf Chromium (dieselben Shader, Texturen in Bildpunkten); zu prüfen auf einem iPhone: Aussehen hell/dunkel, Ziehen
  (Hals, Riss), Zoom, Leistung.
- Bei 9+ Bubbles-Karten gleichzeitig behalten die übrigen den Filter (auf dem iPhone also den gröberen Look).
- Während einer Zoom-Geste ist die Leinwand bis zur Ruhe hochgezogen bzw. verkleinert (90 ms nach dem letzten Schritt
  wieder scharf).
- Export und Druck bleiben beim Filter (html-to-image kann keine WebGL-Leinwand aufnehmen) — auf dem iPhone sieht ein
  exportiertes Bild der Karte also aus wie bisher.
