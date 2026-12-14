// M249/M602: Der zuletzt gesehene Ausschnitt je Board (nur in dieser Sitzung, nicht im Store – siehe Board.tsx).
//
// M602: Aus Board.tsx herausgelöst, damit auch der Store ihn lesen kann. Wer Karten auf ein ANDERES Board legt
// (Auswahl → „In Board verschieben"), legt sie dorthin, wo man beim Aufschlagen des Ziel-Boards hinsieht. Vorher
// landeten sie neben ihrer alten Lage – in Koordinaten des Quell-Boards, auf dem Ziel-Board oft weit außerhalb des
// gemerkten Ausschnitts: die Karte war da, aber unsichtbar.

export interface Ansicht { x: number; y: number; zoom: number }

export const gemerkteAnsicht = new Map<string, Ansicht>();

export interface Ausschnitt { x: number; y: number; w: number; h: number }

/**
 * Welcher Teil der Fläche ist beim Aufschlagen von `boardId` zu sehen? (Flächen-Koordinaten.) `null`, solange das
 * Board in dieser Sitzung noch nicht offen war – dann passt es sich beim Aufschlagen ein und zeigt alles.
 */
export function sichtbarerAusschnitt(boardId: string): Ausschnitt | null {
  const v = gemerkteAnsicht.get(boardId);
  if (!v || !(v.zoom > 0)) return null;
  // Gerechnet wird in Bildpunkten wie die Leinwand selbst (der Renderer gleicht den Anzeige-Zoom aus, M268)
  const kasten = typeof document !== 'undefined' ? document.querySelector('.react-flow')?.getBoundingClientRect() : undefined;
  const w = kasten?.width || (typeof window !== 'undefined' ? window.innerWidth : 1200);
  const h = kasten?.height || (typeof window !== 'undefined' ? window.innerHeight : 800);
  return { x: -v.x / v.zoom, y: -v.y / v.zoom, w: w / v.zoom, h: h / v.zoom };
}
