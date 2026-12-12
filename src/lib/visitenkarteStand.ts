// M575: Was eine Kontakt-Karte gerade mit ihrer Visitenkarte tut — nur auf diesem Gerät, nie im Board-Stand:
// liest sie gerade, welche Felder hat sie eben gefüllt, welche Vorschläge warten auf Ja oder Nein.
// Klein und im Start-Paket, damit die Karte davon hört; die Arbeit selbst (lib/visitenkarte.ts) lädt nach.
import { useSyncExternalStore } from 'react';
import type { VkVorschlag } from './visitenkarteText';

const FELD_LABEL: Record<VkVorschlag['feld'], string> = { name: 'Name', funktion: 'Funktion', firma: 'Firma', adresse: 'Anschrift', web: 'Webseite', notiz: 'Notiz', telefone: 'Rufnummer', emails: 'E-Mail' };
export const vkFeldName = (f: VkVorschlag['feld']): string => FELD_LABEL[f];

export interface VkStand {
  /** liest gerade (Seite oder KI) — die Karte zeigt „wird gelesen" */
  liest?: 'vorne' | 'hinten' | 'ki' | 'bild' | 'pfeil';
  /** eben aus der Visitenkarte gefüllte Felder (leise markiert, bis man sie ansieht) */
  neu?: string[];
  /** Felder, in denen schon etwas stand: Vorschlag statt Überschreiben */
  vorschlaege?: VkVorschlag[];
  /** M577: Woher die Vorschläge kommen („der Notiz"); ohne: von der Visitenkarte */
  quelle?: string;
  /** M577: Mehrere Personen in der verbundenen Karte — welche gehört hierher? (lib/pfeilUebernahme.ts `wahlTreffen`) */
  wahl?: { titel: string; kandidaten: Array<{ label: string; unter?: string }> };
  /** letzter Hinweis (z. B. „nichts erkannt") */
  hinweis?: string;
}

const staende = new Map<string, VkStand>();
const hoerer = new Set<() => void>();
const LEER: VkStand = {};

export function vkStand(id: string): VkStand { return staende.get(id) ?? LEER; }
export function vkSetzen(id: string, s: VkStand | null): void {
  if (s && Object.keys(s).some((k) => (s as Record<string, unknown>)[k] !== undefined)) staende.set(id, s);
  else staende.delete(id);
  for (const h of hoerer) h();
}
export function vkAendern(id: string, f: (s: VkStand) => VkStand): void { vkSetzen(id, f(vkStand(id))); }
export function useVkStand(id: string): VkStand {
  return useSyncExternalStore((h) => { hoerer.add(h); return () => { hoerer.delete(h); }; }, () => vkStand(id));
}

/** Vorschlag verwerfen (nichts ändert sich am Kontakt) */
export function vorschlagVerwerfen(id: string, i: number | 'alle'): void {
  vkAendern(id, (s) => ({ ...s, vorschlaege: i === 'alle' ? [] : (s.vorschlaege ?? []).filter((_, j) => j !== i) }));
}
