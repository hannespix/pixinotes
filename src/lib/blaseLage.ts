/**
 * M594: Sprechblase von Pixi, Mops und Boxer im Bild halten.
 *
 * Die Blase steht mittig über der Figur und bricht auf höchstens drei Zeilen um (CSS). Steht die Figur am Rand des
 * Bildausschnitts, liefe die Blase hinaus: dann rückt sie waagrecht nach innen (`--blase-dx`, in Karten-Pixeln, die
 * Spitze bleibt über der Figur) bzw. klappt unter die Figur (`data-unten`), wenn oben kein Platz ist.
 *
 * Gemessen wird EINMAL je Satz, im nächsten Bild (requestAnimationFrame) — dann hat der Übersetzer (Englisch) den Text
 * schon ersetzt, und die Blase wird gleich an der richtigen Stelle gezeichnet. Nur ein Inline-Stil und ein data-Attribut
 * wechseln, nichts wird ein- oder ausgehängt (M491).
 */
const RAND = 8;
/** Bedienleisten, die oben über dem Board schweben (Logo, Aktionen, Reiter) — darunter sähe man die Blase nicht.
 *  Liegt sie dort, klappt sie unter die Figur. */
const UEBER_DEM_BOARD = '.logo-wrap, .top-actions, .tabs';

function grenzen(blase: HTMLElement): { left: number; top: number; right: number; bottom: number } {
  const flaeche = blase.closest('.react-flow');
  if (flaeche) return flaeche.getBoundingClientRect();
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

/** Lage der Blase neu bestimmen (sichtbar oder nicht — gemessen wird die Box, nicht das Gezeichnete) */
export function blaseEinpassen(blase: HTMLElement): void {
  blase.style.removeProperty('--blase-dx');
  if ('unten' in blase.dataset) delete blase.dataset.unten;
  const breite = blase.offsetWidth;
  if (!breite) return;
  const r = blase.getBoundingClientRect();
  const g = grenzen(blase);
  const s = r.width / breite;   // Zoom der Fläche: Bildschirm- zu Karten-Pixeln
  let dx = 0;
  if (r.width <= g.right - g.left - 2 * RAND) {
    if (r.left < g.left + RAND) dx = g.left + RAND - r.left;
    else if (r.right > g.right - RAND) dx = g.right - RAND - r.right;
  }
  if (dx && s > 0) blase.style.setProperty('--blase-dx', `${(dx / s).toFixed(2)}px`);
  const l = r.left + dx, rr = r.right + dx;
  let verdeckt = r.top < g.top + RAND;
  if (!verdeckt && blase.closest('.react-flow')) {
    for (const o of document.querySelectorAll(UEBER_DEM_BOARD)) {
      const q = o.getBoundingClientRect();
      if (q.width && q.bottom + RAND > r.top && q.top < r.bottom && q.right > l && q.left < rr) { verdeckt = true; break; }
    }
  }
  if (verdeckt) blase.dataset.unten = '';
}

/** Für `sagen`: einpassen im nächsten Bild; ein neuer Satz davor ersetzt den Auftrag */
export function blaseEinpasser(blase: HTMLElement): { planen: () => void; weg: () => void } {
  let raf = 0;
  return {
    planen: () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = 0; if ('an' in blase.dataset) blaseEinpassen(blase); });
    },
    weg: () => { cancelAnimationFrame(raf); raf = 0; },
  };
}
