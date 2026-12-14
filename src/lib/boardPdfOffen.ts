// M607: Ist der Dialog „Board als PDF …" offen? Ein kleiner Schalter außerhalb des Stores — der Dialog wird aus dem
// Dock (⋯) geöffnet und lädt erst dann nach (App.tsx, BeiBedarf). Der Store bleibt so unberührt; nichts davon reist
// mit dem Board oder wird gespeichert.
import { useSyncExternalStore } from 'react';

let offen = false;
const hoerer = new Set<() => void>();
const melden = () => { for (const h of hoerer) h(); };

export function boardPdfOeffnen(): void { if (!offen) { offen = true; melden(); } }
export function boardPdfSchliessen(): void { if (offen) { offen = false; melden(); } }
export const boardPdfIstOffen = (): boolean => offen;

/** Für Komponenten: offen ja/nein */
export function useBoardPdfOffen(): boolean {
  return useSyncExternalStore((cb) => { hoerer.add(cb); return () => { hoerer.delete(cb); }; }, () => offen, () => false);
}
