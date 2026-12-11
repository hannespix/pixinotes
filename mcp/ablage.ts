// M443/M565: Was jede Ablage des MCP-Servers kann — gleich, ob sie eine Datei im Sync-Ordner ist oder das
// PixiNotes-Konto. Ohne Node-Module: Diese Datei gehört auch zum Server für draußen (Edge Function, Deno).
import type { Stand } from './motor';

/**
 * M566: Was neben dem Board reist — der Quelltext einer HTML-App-Karte. Er steht nicht in der Karte (dort nur Name
 * und Größe), sondern als Anhang unter der Kennung der Karte: im Konto im Dateispeicher (`datei-<Kennung>`, genannt
 * in der Umgebung), im Sync-Ordner im Beipack der Datei (`dateien`). Auf demselben Weg legt ihn die App ab (M371).
 */
export interface Anhang { name: string; mime: string; text: string }

export interface Speicher {
  /** Kurz, für Meldungen: wohin geschrieben wird */
  name: string;
  laden(): Promise<Stand>;
  /** Schreibt den Stand. `geaendert` = Boards, deren Inhalt sich geändert hat. Wirft `Konflikt`, wenn inzwischen ein
   *  anderer geschrieben hat — dann lädt der Aufrufer neu und wiederholt.
   *  M566 `anhaenge`: Karten-Kennung → Inhalt, der zusammen mit diesem Stand abgelegt wird. */
  sichern(stand: Stand, geaendert: Set<string>, anhaenge?: Map<string, Anhang>): Promise<void>;
  /** M566: Den Anhang einer Karte als Text lesen (Quelltext einer HTML-App) — `null`, wenn er hier nicht liegt */
  anhangLesen(id: string): Promise<string | null>;
}

export class Konflikt extends Error {}

/** Derselbe Stempel wie in der App (lib/kontoSync.ts) — ändert er sich, lädt die App das Board neu */
export function stempel(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `${h.toString(16)}:${text.length}`;
}

/**
 * M566: Den Quelltext einer HTML-App so in Bytes fassen, dass die Geräte des Nutzers eine neue Fassung bemerken.
 *
 * Die App erkennt einen ersetzten Quelltext an der GRÖSSE der Datei im Konto (M524: verglichen wird die zuletzt dort
 * gesehene Größe, nicht der Inhalt — der Inhalt jedes Tools bei jedem Abgleich zu laden, kostete Sekunden). Eine
 * Änderung, die gleich lang ist (eine Farbe, eine Zahl), bliebe so unbemerkt: Das Gerät zeigte für immer die alte
 * Fassung. Darum hängt der Server ein paar Zeilenenden an — ihre Zahl folgt aus dem Inhalt (0 … 60), und sie ist nie
 * so, dass die neue Datei genauso groß wäre wie die vorige. Wer die vorige Fassung gesehen hat, bemerkt die neue
 * damit immer; wer mehrere verpasst hat, mit 60 zu 1 (und spätestens mit der nächsten Änderung). Zeilenenden nach dem
 * Dokument ändern nichts an der Seite; beim Lesen fallen sie wieder weg.
 */
export function quelltextBytes(text: string, vorher?: number): Uint8Array {
  const kern = new TextEncoder().encode(text.replace(/\s+$/, ''));
  let h = 0x811c9dc5;
  for (let i = 0; i < kern.length; i += 1) { h ^= kern[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  let mehr = h % 61;
  if (kern.length + mehr === vorher) mehr += 1;
  const aus = new Uint8Array(kern.length + mehr);
  aus.set(kern);
  aus.fill(0x0a, kern.length);
  return aus;
}
