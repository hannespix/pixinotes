// M392: Der Zoom des Boards, für alles, was Bildpunkte zählen muss.
//
// Eine PDF-Seite wird als Bild gemalt. Das Bild war so breit wie die Karte — wer in eine kleine Karte hineinzoomte
// (oder sie im Fokus groß sah), bekam ein kleines Bild groß gezogen: grob, Schrift kaum zu entziffern. Erst das
// Aufziehen der Karte brachte mehr Auflösung. Jetzt meldet das Board seinen Zoom hierher, sobald er ruht, und wer
// malt, fragt nach der STUFE: der nächsthöheren aus einer festen Leiter. So ist das Bild nie gröber als der Schirm,
// und nicht jeder Zoom-Schritt malt neu.

export const BOARD_ZOOM = 'pixinotes:board-zoom';
let zoom = 1;

/** Vom Board gerufen, wenn der Zoom ruht (er trägt die Anzeigegröße schon in sich, M268) */
export function boardZoomMelden(z: number): void {
  if (!Number.isFinite(z) || z <= 0 || Math.abs(z - zoom) < 0.004) return;
  zoom = z;
  window.dispatchEvent(new Event(BOARD_ZOOM));
}
export const boardZoom = (): number => zoom;

/**
 * M596: Die Ansicht des Boards bewegt sich (Verschieben oder Zoomen, jedes Bild). Wer nur einen Ausschnitt einer Karte
 * malt (die Tropfen der Ideen-Bubbles, tief hineingezoomt), malt so den neu sichtbaren Teil nach. Ohne Hörer kostet es
 * nichts.
 */
const ansichtHoerer = new Set<() => void>();
export function ansichtMelden(): void { for (const f of ansichtHoerer) f(); }
export function ansichtAbo(f: () => void): () => void { ansichtHoerer.add(f); return () => { ansichtHoerer.delete(f); }; }

const LEITER = [1, 1.5, 2, 3, 4, 6, 8];
/**
 * Die Stufe, in der ein Bild für diesen Zoom gemalt wird. Nie unter 1: Herausgezoomt bleibt das Bild, wie es bei
 * 100 % wäre — wer wieder hineinzoomt, sieht sofort scharf.
 */
export function zoomStufe(z: number = zoom): number {
  for (const s of LEITER) if (z <= s * 1.02) return s;
  return LEITER[LEITER.length - 1];
}

/** M561: Die angeheftete Navigation liegt schon außerhalb der React-Flow-Fläche. */
export function modulAusschnitt(flaeche: DOMRect, karte: { x: number; y: number; w: number; h: number }, anzeige: number, griffe = false) {
  const links = Math.max(0, flaeche.left);
  const rechts = Math.min(window.innerWidth, flaeche.right);
  const ueberlappt = (r: DOMRect) => r.width > 0 && r.height > 0 && r.right > links && r.left < rechts;
  let oben = Math.max(0, flaeche.top);
  for (const el of document.querySelectorAll('.topbar, .tabs:not(.spalte)')) {
    const r = el.getBoundingClientRect();
    if (ueberlappt(r)) oben = Math.max(oben, r.bottom);
  }
  const dock = document.querySelector('.dock')?.getBoundingClientRect();
  let unten = Math.min(window.innerHeight, flaeche.bottom, dock && ueberlappt(dock) ? dock.top : Infinity);
  const breite = rechts - links;
  // M622: Mit Griffen ringsum: Platz für die Leiste darüber, den Drehknopf darunter, ＋ und ⋮ an den Seiten — und immer ganz im Bild
  if (griffe) { const f = Math.min(1, (unten - oben) / 300); oben += 72 * f; unten -= 40 * f; }
  const hoehe = unten - oben;
  if (breite <= 0 || hoehe <= 0) return null;
  const rand = Math.min(24, breite * 0.08, hoehe * 0.08);
  const seite = griffe ? Math.min(60, breite * 0.16) : rand;
  const platzX = breite - 2 * seite;
  const platzY = hoehe - 2 * rand;
  // Auf schmaler Fläche passen übliche Karten auch unter 90 % noch lesbar hinein.
  const lesbar = griffe ? 0.05 : (breite < 640 ? 0.72 : 0.9) * anzeige;
  const zoom = Math.max(lesbar, Math.min(1.6 * anzeige, platzX / karte.w, platzY / karte.h));
  // Bei Übergröße bleibt der Inhaltsanfang im Bild, statt die Schrift winzig zu machen.
  return { zoom,
    x: links - flaeche.left + seite + Math.max(0, (platzX - karte.w * zoom) / 2) - karte.x * zoom,
    y: oben - flaeche.top + rand + Math.max(0, (platzY - karte.h * zoom) / 2) - karte.y * zoom };
}

/**
 * M620: Ränder beim Einpassen. Ein Viertel der Fläche als Rand ist am Rechner Luft; am Telefon blieben links und rechts je
 * 41 von 412 Punkten leer, und die Karten waren entsprechend kleiner. Auf schmaler Fläche zählt jeder Punkt: fester,
 * knapper Rand, und oben und unten genau der Platz, den Kopfleiste und Dock brauchen (ein hohes Board verschwand sonst
 * darunter). `sonst`: der bisherige Anteil für breite Fenster.
 */
export function einpassRand(sonst: number) {
  const b = window.innerWidth;
  if (b > 900) return sonst;
  const kante = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
  const kopf = Math.max(kante('.topbar')?.bottom ?? 0, kante('.tabs:not(.spalte)')?.bottom ?? 0);
  const px = (n: number) => `${Math.round(n)}px` as const;
  return { x: px(einpassSeite()), top: px(Math.min(kopf, window.innerHeight / 3) + 14), bottom: px(Math.min(window.innerHeight - (kante('.dock')?.top ?? window.innerHeight), window.innerHeight / 3) + 14) };
}
export const einpassSeite = () => (window.innerWidth <= 640 ? 14 : 28);
