// M580: „Neues in der Quelle" an der Ziel-Karte — ein kleiner Punkt; mit dem Zeiger auf der Karte, im Fokus oder an der
// markierten Karte dazu „2 neu · Übernehmen" (Liste „Bedienung nur im Fokus", M421). Der Zustand kommt aus
// lib/pfeilNeuStand.ts (kein Store-Abo: jede Karte fragt nur ihre eigene Kennung ab, gezeichnet wird nur bei Änderung).
import { useSyncExternalStore } from 'react';
import { neuAbo, neuVon } from '../lib/pfeilNeuStand';

export function PfeilNeuPunkt({ id }: { id: string }) {
  const s = useSyncExternalStore(neuAbo, () => neuVon(id));
  if (!s) return null;
  const titel = `${s.text} – übernehmen (zeigt erst eine Vorschau)`;
  return (
    <button
      type="button"
      className="pfeil-neu nodrag nopan"
      data-taste="pfeil-neu"
      data-quelle={s.quelleId}
      title={titel}
      aria-label={titel}
      onClick={(e) => {
        e.stopPropagation();
        void import('../lib/pfeilUebernahme').then((m) => m.ausQuelle(s.boardId, id, s.quelleId));
      }}
    >
      <span className="pfeil-neu-punkt" aria-hidden="true" />
      <span className="pfeil-neu-text">{s.anzahl} neu · Übernehmen</span>
    </button>
  );
}
