import { useSyncExternalStore, type ComponentType, type CSSProperties } from 'react';

/** M620: Die Stelle für den Titel im weiten Zoom — hier nur die Meldung und ein leerer Platz; das Schild selbst lädt nach. */
interface Schild { id: string; inv: number; klasse?: string; stil?: CSSProperties }
let Teil: ComponentType<Schild> | null = null;
/** Kehrwert des Zooms, solange das Board weit herausgezoomt ruht — sonst 0 (auch solange das Schild noch lädt) */
let stand = 0; let wunsch = 0;
const hoerer = new Set<() => void>();
const sagen = () => { const neu = Teil ? wunsch : 0; if (neu !== stand) { stand = neu; for (const f of hoerer) f(); } };

export const weitTitelLaden = () => import('./WeitTitel').then((m) => { Teil = m.default; sagen(); }).catch(() => null);
/** Vom Board, sobald der Zoom ruht (M343). Ohne Netz bleibt es beim verkleinerten Inhalt — kein Hinweis je Karte. */
export function weitMelden(inv: number): void {
  wunsch = inv;
  if (inv && !Teil) void weitTitelLaden(); else sagen();
}
export function WeitStelle(p: Omit<Schild, 'inv'>) {
  const inv = useSyncExternalStore((f) => { hoerer.add(f); return () => { hoerer.delete(f); }; }, () => stand);
  return inv && Teil ? <Teil {...p} inv={inv} /> : null;
}
