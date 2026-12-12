import { useBoard } from '../store';

/**
 * M224: Anzeige-Einstellungen für Augen, die nicht mehr die besten sind.
 *
 * Der Anlass ist ein Praxisbefund: Wer ohne Brille oder mit Sehbehinderung vor
 * der App sitzt, kann sie kaum bedienen. Die Antwort ist bewusst NICHT „nur die
 * Schrift größer": Wer Text schlecht liest, trifft auch kleine Knöpfe schlecht.
 * Deshalb skaliert `zoom` am Wurzelelement die gesamte Oberfläche — Schrift,
 * Knöpfe, Abstände und die Karteninhalte gleichermaßen, genau wie der
 * Browser-Zoom, nur auffindbar und dauerhaft gemerkt.
 *
 * Warum `zoom` und nicht `transform: scale`: `zoom` verkleinert den Auslauf
 * (Viewport) mit, also bleiben `position: fixed`, `100dvh` und die
 * Tastatur-Erkennung (M211) korrekt. Ein `scale` würde die Leisten aus dem
 * Bild schieben.
 *
 * Die beiden Schalter daneben helfen unabhängig davon:
 * - lesbare Schrift = Atkinson Hyperlegible, für Sehschwäche entworfen
 *   (Buchstaben, die sich sonst ähneln, sind bewusst unterscheidbar gebaut)
 * - hoher Kontrast = kräftigere Schrift und Ränder, kein Milchglas, keine
 *   Papiertextur. Genau die Effekte, die eine Oberfläche schick machen,
 *   kosten Kontrast — hier lassen sie sich abschalten.
 * - Milchglas (M246) = nur der Glaseffekt, getrennt vom Kontrast. Bisher
 *   steckte er im Kontrast-Schalter; wer bloß die Transparenz loswerden
 *   wollte, bekam zwangsweise auch fettere Ränder und keine Textur mit.
 *   Zwei verschiedene Fragen, jetzt zwei Schalter.
 */
/**
 * Der aktuell eingestellte Wurzel-Zoom als Zahl (1 = aus).
 *
 * Gelesen wird der Inline-Stil, den `apply()` unten setzt — nicht
 * `getComputedStyle`. Grund: `zoom` ist erst seit kurzem überall eine echte
 * CSS-Eigenschaft; ältere Browser kennen sie zwar beim Rendern, geben sie im
 * berechneten Stil aber nicht zurück. Der Inline-Wert steht dagegen immer da,
 * weil wir ihn selbst geschrieben haben.
 *
 * Gebraucht wird die Zahl überall dort, wo Bildpunkte gezählt werden müssen:
 * Beim PDF-Rendern (M242) entscheidet sie über die Auflösung des Bitmaps, beim
 * Vermessen der Kopfleiste (M236) über die Umrechnung Schirm ↔ Layout.
 */
export function wurzelZoom(): number {
  const z = parseFloat(document.documentElement.style.zoom || '1');
  return Number.isFinite(z) && z > 0 ? z : 1;
}

/**
 * M571: Attribut am Wurzelelement nur schreiben, wenn sich der Wert ändert (`null` = entfernen).
 *
 * Ein `dataset.x = wert` meldet jedem MutationObserver eine Änderung, AUCH wenn der Wert derselbe ist. Wer am
 * <html> auf `data-theme`, `data-design`, `data-lesbar` hört (Flüssige Schrift, Hunde, Diagramme, Wortmarke),
 * arbeitet dann umsonst. (Den Stil macht ein gleicher Wert in Chromium nicht ungültig — gemessen, siehe
 * docs/meilensteine/M571: es geht um die Beobachter, nicht um den Stil.)
 */
export function wurzelAttr(name: string, wert: string | null): void {
  const root = document.documentElement;
  if (wert === null) { if (root.hasAttribute(name)) root.removeAttribute(name); return; }
  if (root.getAttribute(name) !== wert) root.setAttribute(name, wert);
}

/** M571: dasselbe für eine Stil-Eigenschaft am Wurzelelement (jede Zuweisung meldet `style`, auch mit gleichem Wert) */
export function wurzelStil(name: string, wert: string | null): void {
  const st = document.documentElement.style;
  if (wert === null) { if (st.getPropertyValue(name)) st.removeProperty(name); return; }
  if (st.getPropertyValue(name) !== wert) st.setProperty(name, wert);
}

export function initAnzeige(): () => void {
  /** M314: Milchglas ist keine Option mehr — an, außer das System wünscht
   *  weniger Transparenz (der Kontrast-Modus schaltet es ohnehin ab). */
  const wenigerGlas = window.matchMedia?.('(prefers-reduced-transparency: reduce)');
  const glasAuto = () => !(wenigerGlas?.matches ?? false);
  const apply = (z: number, lesbar: boolean, kontrast: boolean, glas: boolean) => {
    // 1 = aus. Die Eigenschaft ganz zu entfernen ist sauberer, als "1" zu
    // setzen: Manche Browser legen sonst grundlos eine eigene Ebene an.
    wurzelStil('zoom', z > 1.001 ? String(z) : null);
    /**
     * M268: Der Faktor UND sein Kehrwert stehen als CSS-Variablen bereit.
     *
     * Grund ist ein handfester Fehler: `zoom` vergrößert zwar alles, aber die
     * Zahlen, mit denen JavaScript rechnet, laufen dabei auseinander. Ein
     * `getBoundingClientRect()` und ein `event.clientX` kommen in
     * BILDSCHIRM-Punkten (also mit dem Zoom multipliziert), ein `offsetWidth`
     * und die Verschiebung der Leinwand dagegen in LAYOUT-Punkten (ohne).
     * React Flow mischt beides — und rechnet deshalb bei 130 % um genau den
     * Faktor 1,3 daneben. Gemessen: Ein Doppelklick legte die Notiz 373 Punkte
     * neben den Zeiger, gezogene Karten liefen der Maus davon, und Anfasser
     * lagen so weit neben ihrer Karte, dass sich gar nichts mehr verbinden
     * ließ (User-Befund).
     *
     * Die Leinwand nimmt den Zoom deshalb mit `--pn-gegen` wieder heraus; in
     * ihrem Inneren sind Layout- und Bildschirm-Punkte dann wieder dasselbe.
     * Was innerhalb der Leinwand trotzdem groß sein soll (Zoom-Knöpfe,
     * Übersichtskarte …), holt sich `--pn-anz` zurück.
     */
    wurzelStil('--pn-anz', String(z));
    wurzelStil('--pn-gegen', String(1 / z));
    wurzelAttr('data-lesbar', lesbar ? 'an' : 'aus');
    wurzelAttr('data-kontrast', kontrast ? 'hoch' : 'normal');
    // M246: Milchglas als eigener Schalter. „Mehr Kontrast" schaltet es
    // weiterhin mit ab — wer Kontrast braucht, braucht kein durchscheinendes
    // Menü —, aber nicht mehr umgekehrt.
    wurzelAttr('data-glas', glas && !kontrast ? 'an' : 'aus');
  };
  // M571: Der Store meldet JEDE Änderung — beim Ziehen einer Karte eine je Mausbewegung. Bis hierher schrieb das
  // Abo dabei jedes Mal alle drei Attribute mit demselben Wert neu: drei Meldungen je Bewegung an jeden Beobachter
  // des <html> (die Flüssige Schrift las davon je Bewegung Farbe und Schriftform neu, die Hunde malten neu, bis
  // M570 es dort abfing). Jetzt läuft `apply` nur, wenn sich eine der drei Store-Angaben ändert, und schreibt auch
  // dann nur, was abweicht; die System-Einstellung „weniger Transparenz" meldet sich selbst (vorher erst mit der
  // nächsten Store-Änderung).
  const anwenden = () => {
    const s = useBoard.getState();
    apply(s.anzeige ?? 1, !!s.lesbareSchrift, !!s.hoherKontrast, glasAuto());
  };
  anwenden();
  const ab = useBoard.subscribe((s, vor) => {
    if (s.anzeige === vor.anzeige && s.lesbareSchrift === vor.lesbareSchrift && s.hoherKontrast === vor.hoherKontrast) return;
    anwenden();
  });
  wenigerGlas?.addEventListener?.('change', anwenden);
  return () => { ab(); wenigerGlas?.removeEventListener?.('change', anwenden); };
}
