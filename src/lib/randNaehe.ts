// M622: Am PC erscheinen Größe, Verbinden, Drehen und Farbpunkt dort, wo man nach ihnen greift — am Rand der Karte. Vorher
// standen sie, sobald die Maus irgendwo auf der Karte lag, also auch beim Lesen. Der Knoten unter (oder dicht an) der Maus
// bekommt `data-rand`; zeigen tut es das Stylesheet (63-ruhige-auswahl.css), keine Karte zeichnet neu. Greifbar sind die
// Griffe schon vorher (nur durchsichtig): Wer schnell zupackt, wartet auf nichts. Nur Maus und Stift, nicht im Zug.
const NAH = 16;        // Bildpunkte vor und hinter der Kante
const HALTEN = 44;     // außen länger halten: der Drehknopf steht 30 Punkte neben der Ecke
const GRIFFE = '.pn-handle, .react-flow__resize-control, .card-grip, .dreh-knopf, .karte-eck-griff, .color-dot, .note-farben, .frame-head';

/** `erste`: die Bewegung, mit der diese Datei nachgeladen wurde — wer schon am Rand steht, soll nicht erst rucken müssen */
export function randNaeheAn(wrap: HTMLElement, erste: PointerEvent): () => void {
  let hat: HTMLElement | null = null;
  let letztes: PointerEvent | null = null;
  let bild = 0;
  const setzen = (n: HTMLElement | null) => {
    if (n === hat) return;
    hat?.removeAttribute('data-rand');
    hat = n;
    n?.setAttribute('data-rand', '');
  };
  /** Abstand zur Kante: innen negativ */
  const abstand = (n: HTMLElement, px: number, py: number) => {
    const r = n.getBoundingClientRect();
    // Eine schräge Karte ist im Knoten gedreht, der Knoten selbst nicht: die Maus um die Mitte zurückdrehen
    const w = (Number(n.querySelector<HTMLElement>(':scope > .card-shell[data-winkel]')?.dataset.winkel) || 0) * -Math.PI / 180;
    const mx = r.left + r.width / 2; const my = r.top + r.height / 2;
    const x = mx + (px - mx) * Math.cos(w) - (py - my) * Math.sin(w); const y = my + (px - mx) * Math.sin(w) + (py - my) * Math.cos(w);
    const dx = Math.max(r.left - x, x - r.right); const dy = Math.max(r.top - y, y - r.bottom);
    const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
    return { d, innen: Math.min(NAH, Math.min(r.width, r.height) / 4) };
  };
  const pruefen = () => {
    bild = 0;
    const e = letztes;
    if (!e) return;
    // Der Klick kann das Element unter der Maus eben ersetzt haben (ruhende Notiz → Editor)
    const t = (e.target as Element).isConnected ? e.target as Element : document.elementFromPoint(e.clientX, e.clientY);
    const n = t?.closest?.<HTMLElement>('.react-flow__node') ?? null;
    if (n) {
      const { d, innen } = abstand(n, e.clientX, e.clientY);
      setzen(d > -innen - (n === hat ? 6 : 0) || t?.closest(GRIFFE) ? n : null);
      return;
    }
    // Neben der Karte: die eben berührte hält noch, die gewählte zeigt sich ab `NAH`
    if (hat?.isConnected && abstand(hat, e.clientX, e.clientY).d < HALTEN) return;
    const g = wrap.querySelector<HTMLElement>('.react-flow__node.selected');
    const a = g && abstand(g, e.clientX, e.clientY);
    setzen(a && a.d < NAH && a.d > -a.innen ? g : null);
  };
  const zieht = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.buttons) return;
    letztes = e;
    if (!bild) bild = requestAnimationFrame(pruefen);
  };
  const weg = () => { letztes = null; setzen(null); };
  wrap.addEventListener('pointermove', zieht, { passive: true });
  wrap.addEventListener('pointerleave', weg);
  if (wrap.matches(':hover')) zieht(erste);
  return () => { cancelAnimationFrame(bild); wrap.removeEventListener('pointermove', zieht); wrap.removeEventListener('pointerleave', weg); };
}
