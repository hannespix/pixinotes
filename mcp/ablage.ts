// M443/M565: Was jede Ablage des MCP-Servers kann — gleich, ob sie eine Datei im Sync-Ordner ist oder das
// PixiNotes-Konto. Ohne Node-Module: Diese Datei gehört auch zum Server für draußen (Edge Function, Deno).
import type { Stand } from './motor';

/**
 * M566: Was neben dem Board reist — der Quelltext einer HTML-App-Karte. Er steht nicht in der Karte (dort nur Name
 * und Größe), sondern als Anhang unter der Kennung der Karte: im Konto im Dateispeicher (`datei-<Kennung>`, genannt
 * in der Umgebung), im Sync-Ordner im Beipack der Datei (`dateien`). Auf demselben Weg legt ihn die App ab (M371).
 *
 * M568: Auf demselben Weg reist der Inhalt einer Datei-Karte (lib/syncFolder.ts anhangKarte). Genau eines der drei:
 *   · `text`  — Quelltext einer HTML-App (wie bisher; die Ablage hängt Zeilenenden an, siehe quelltextBytes)
 *   · `bytes` — Inhalt einer Datei, Byte für Byte
 *   · `liegt` — die Datei liegt schon im Dateispeicher (Upload in zwei Schritten); hier steht nur ihre Größe in Bytes,
 *               die Ablage muss sie nur noch nennen
 */
export interface Anhang { name: string; mime: string; text?: string; bytes?: Uint8Array; liegt?: number }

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
  /** M611: Einen großen eingebetteten Inhalt lesen, für den im Board des Kontos nur ein Verweis steht
   *  (Objekt `inhalt-<Kennung>` im Dateispeicher) — `null`, wenn er dort nicht liegt. Nur das PixiNotes-Konto. */
  inhaltLesen?(kennung: string): Promise<string | null>;
  /** M568: größter Anhang, den diese Ablage nimmt (Bytes) */
  anhangMax: number;
  /**
   * M568, nur Konto — Upload in zwei Schritten für Dateien, die ein KI-Programm nicht als Argument schreiben kann:
   * eine Adresse, an die GENAU DIESE eine Datei (Platz `datei-<id>` im Ordner des Nutzers) ohne weitere Anmeldung
   * geschickt werden kann. Erzeugt mit dem Token des Nutzers; die Regeln des Dateispeichers entscheiden.
   */
  uploadAdresse?(id: string): Promise<string>;
  /** M568: Was liegt nach dem Upload unter dieser Kennung? Größe, Typ und die ersten `bis` Bytes. `null` = nichts;
   *  'vergeben' = die Umgebung nennt die Datei schon (sie gehört zu einer Karte) */
  uploadPruefen?(id: string, bis: number): Promise<{ groesse: number; mime: string; kopf: Uint8Array } | null | 'vergeben'>;
  /** M568: Eine hochgeladene Datei entfernen, die zu keiner Karte gehört (nie eine, die die Umgebung nennt) */
  anhangLoeschen?(id: string): Promise<void>;
  /**
   * M573: Den Anhang einer Karte Byte für Byte lesen (Inhalt einer Datei-Karte, Original einer Word-Notiz) — `null`,
   * wenn er hier nicht liegt; 'gross', wenn er mehr als `max` Bytes hat (dann wird er nicht geholt).
   */
  anhangBytes(id: string, max: number): Promise<Uint8Array | null | 'gross'>;
  /** M573, nur Konto: Größe und Typ eines Anhangs, ohne ihn zu holen — `null`, wenn er dort nicht liegt */
  anhangAuskunft?(id: string): Promise<{ groesse: number; mime: string } | null>;
  /**
   * M573, nur Konto — eine Adresse, unter der GENAU DIESES eine Objekt für kurze Zeit (`giltS` Sekunden) ohne weitere
   * Anmeldung gelesen werden kann. `platz` 'datei' = der Anhang der Karte (`datei-<kennung>`), 'abruf' = eine für den
   * Abruf errechnete Datei (`abruf-<kennung>`, siehe abrufAblegen). Ausgestellt mit dem Token des Nutzers; die Regeln
   * des Dateispeichers entscheiden (nur der eigene Ordner). `name`: unter diesem Namen lädt der Browser die Datei.
   */
  abrufAdresse?(platz: 'datei' | 'abruf', kennung: string, name: string, giltS: number): Promise<string>;
  /**
   * M573, nur Konto — eine ERRECHNETE Datei (die aktuelle Word-Fassung einer Notiz, ein im Board eingebettetes Bild)
   * zum Abholen ablegen: `abruf-<kennung>` im Ordner des Nutzers. Dieser Platz gehört zu keiner Karte: Die Umgebung
   * nennt ihn nicht, kein Gerät liest ihn, der Abgleich der App fasst ihn nicht an (er kennt nur `datei-`, M524).
   * Geschrieben wird jedes Mal (auch derselbe Inhalt): So zählt das Alter ab dem letzten Abruf, und das Aufräumen
   * nimmt keiner noch gültigen Adresse die Datei weg. Die Kennung trägt den Stempel des Inhalts — eine neue Fassung
   * liegt an einem neuen Platz.
   */
  abrufAblegen?(kennung: string, bytes: Uint8Array, mime: string): Promise<void>;
  /** M573, nur Konto: abgelegte Abruf-Dateien entfernen, die älter sind als `aelterMs` — ihre Adressen sind längst abgelaufen */
  abrufAufraeumen?(aelterMs: number, ausser?: string): Promise<number>;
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
