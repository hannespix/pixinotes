// M569: Notiz mit Word-Anbindung — der kleine Teil, den der Start braucht.
//
// Eine Word-Notiz ist eine gewöhnliche Notiz mit `data.word`. Dieses Modul sagt nur, OB eine Karte eine ist; lesen,
// schreiben und umwandeln liegen in nachgeladenen Teilen (wordLesen, wordSchreiben, wordNotiz).
import type { WordBezug } from '../types';

export const WORD_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Der Word-Bezug einer Karte — oder null. Prüft die Gestalt: `word` kommt auch von außen (Abgleich, Import). */
export function wordVon(n: { type?: string; data: unknown } | null | undefined): WordBezug | null {
  if (!n || n.type !== 'note') return null;
  const w = (n.data as { word?: unknown } | null)?.word;
  if (!w || typeof w !== 'object') return null;
  const b = w as WordBezug;
  return typeof b.name === 'string' && b.name ? b : null;
}

/** Ereignis: Die Prüfung einer Word-Datei hat etwas zu sagen (Frage auf der Karte) oder ist erledigt */
export const WORD_FRAGE = 'pixinotes:word-frage';
