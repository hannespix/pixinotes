// M622: „Erst lesen, dann bearbeiten" — eine Auswahl hat zwei Stufen. RUHIG: nur der dünne Rand. WERKZEUGE: Leiste, Griffe,
// Verbindungspunkte, Drehknopf, Karten-Leisten. Hier steht die einzige Quelle dafür. Flüchtig: nichts davon wird gespeichert,
// abgeglichen oder rückgängig gemacht. Offen sind die Werkzeuge immer nur für GENAU die Auswahl (und die offene Karte), für
// die sie geholt wurden; ändert sich eine davon, fällt die Stufe von selbst zurück. Mehrere Karten zeigen sie immer
// (SelectionToolbar rechnet das dazu und trägt den Stand als `data-werkzeuge` an die Fläche — das Stylesheet macht den Rest,
// ohne dass eine Karte neu zeichnet, M525).
import { useSyncExternalStore } from 'react';
import { selectActiveBoard, useBoard } from '../store';

let fuer = '';
let ende: (() => void) | undefined;
const hoerer = new Set<() => void>();
const auswahl = (): string => {
  const s = useBoard.getState();
  let k = `${s.activeId}|${s.focusCard}|${s.view}|${s.presenting}`;
  for (const n of selectActiveBoard(s).nodes) if (n.selected) k += `,${n.id}`;
  return k;
};

export const werkzeugeOffen = (): boolean => !!fuer;
export function werkzeuge(an: boolean): void {
  const neu = an ? auswahl() : '';
  if (neu === fuer) return;
  fuer = neu;
  ende?.();
  // nur solange sie offen sind: ein Blick auf die Auswahl je Änderung
  ende = an ? useBoard.subscribe(() => { if (auswahl() !== fuer) werkzeuge(false); }) : undefined;
  hoerer.forEach((f) => f());
}
const abo = (f: () => void) => { hoerer.add(f); return () => { hoerer.delete(f); }; };
export const useWerkzeuge = (): boolean => useSyncExternalStore(abo, werkzeugeOffen);
