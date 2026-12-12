/**
 * M576: Vor dem Einbetten eines Bilds abwarten, bis die Geräte-Ablage (M532) bereit ist — dann rechnet canEmbed
 * (lib/nodes.ts) mit dem, was wirklich im localStorage liegt (Verweise statt Bilder), statt mit allen Bildern im
 * Arbeitsspeicher. Lädt store/ablageIdb.ts nach und wartet auf deren Schreibprobe; ohne IndexedDB bleibt die strenge
 * Rechnung. Eigene Datei, damit lib/nodes.ts (auch im MCP-Server) die Ablage nicht mitzieht.
 */
import { ablageModul } from '../store/speicher';

export const einbettenBereit = (): Promise<boolean> => ablageModul().then((m) => m.einbettenBereit()).catch(() => false);
