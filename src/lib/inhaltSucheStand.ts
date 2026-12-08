// M564: Bilder und Dokumente durchsuchen — EIN Schalter für beides (Einstellungen → Suche).
//
// Bis M563 gab es zwei: „Text in Bildern" (M452, `pixinotes-bildtext`) und „Inhalte von Dokumenten" (M549,
// `pixinotes-dokumentsuche`). Wer das eine will, will fast immer auch das andere; beide lesen lokal im Leerlauf.
// Der Stand bleibt in den zwei bisherigen Schlüsseln (je Gerät, kein Board-Inhalt) — so gilt, was vorher gewählt war:
//   an,  wenn mindestens einer der beiden an war (fehlend = an, die Vorgabe);
//   aus  nur, wenn beide aus waren.
// Der Schalter schreibt beide Schlüssel gleich. Diese Datei ist klein und hängt am Start (Suche, Bild-Menü).
import { useSyncExternalStore } from 'react';

const SCHLUESSEL = ['pixinotes-bildtext', 'pixinotes-dokumentsuche'] as const;
const hoerer = new Set<() => void>();

export function inhaltSucheAn(): boolean {
  try { return !SCHLUESSEL.every((s) => localStorage.getItem(s) === 'aus'); } catch { return true; }
}

/** Nur merken und die Anzeigen benachrichtigen — was daraufhin zu tun ist, steht in lib/inhaltSuche.ts */
export function inhaltSucheMerken(an: boolean): void {
  try { for (const s of SCHLUESSEL) localStorage.setItem(s, an ? 'an' : 'aus'); } catch { /* privates Fenster */ }
  hoerer.forEach((f) => f());
}

const hoeren = (f: () => void) => { hoerer.add(f); return () => { hoerer.delete(f); }; };
export function useInhaltSucheAn(): boolean {
  return useSyncExternalStore(hoeren, inhaltSucheAn, () => true);
}
