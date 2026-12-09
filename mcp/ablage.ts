// M443/M565: Was jede Ablage des MCP-Servers kann — gleich, ob sie eine Datei im Sync-Ordner ist oder das
// PixiNotes-Konto. Ohne Node-Module: Diese Datei gehört auch zum Server für draußen (Edge Function, Deno).
import type { Stand } from './motor';

export interface Speicher {
  /** Kurz, für Meldungen: wohin geschrieben wird */
  name: string;
  laden(): Promise<Stand>;
  /** Schreibt den Stand. `geaendert` = Boards, deren Inhalt sich geändert hat. Wirft `Konflikt`, wenn inzwischen ein
   *  anderer geschrieben hat — dann lädt der Aufrufer neu und wiederholt. */
  sichern(stand: Stand, geaendert: Set<string>): Promise<void>;
}

export class Konflikt extends Error {}

/** Derselbe Stempel wie in der App (lib/kontoSync.ts) — ändert er sich, lädt die App das Board neu */
export function stempel(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(16)}:${text.length}`;
}
