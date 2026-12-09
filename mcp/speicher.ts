// M443: Wo der MCP-Server die Boards liest und schreibt.
//
//   · Ordner/Datei — die Datei `pixinotes-daten.json`, die PixiNotes im Sync-Ordner führt (Einstellungen → Synchronisation →
//     Verbinden → Ordner). Die App beobachtet den Ordner und führt fremde Änderungen per Drei-Wege-Abgleich
//     zusammen; über Nextcloud, Dropbox oder OneDrive erreicht ein Stand so auch die anderen Geräte.
//   · PixiNotes-Konto — dieselbe Ablage wie die App (Tabelle konto_dateien: umgebung.json + board-<id>.json),
//     angemeldet mit E-Mail und Passwort. Geöffnete Apps bekommen die Änderung sofort (Realtime).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { BoardDoc, Space } from './storeShim';

export const SYNC_DATEI = 'pixinotes-daten.json';

// M565: Typen, Stempel und die Konto-Ablage liegen in eigenen Dateien ohne Node-Module (ablage.ts, kontoSpeicher.ts) —
// der Server für draußen läuft in Deno und darf das Dateisystem nicht mitziehen.
export { Konflikt, stempel, type Speicher } from './ablage';
export { kontoSpeicher } from './kontoSpeicher';
import { Konflikt, type Speicher } from './ablage';

/* ─────────────────────────── Ordner / Datei ─────────────────────────── */

export function dateiSpeicher(ort: string): Speicher {
  let pfad = ort;
  let rest: Record<string, unknown> = {};
  let gelesen = 0;
  const finden = async () => {
    try { if ((await fs.stat(ort)).isDirectory()) pfad = path.join(ort, SYNC_DATEI); } catch { /* neu */ }
  };
  return {
    name: `Datei ${ort}`,
    async laden() {
      await finden();
      try {
        const st = await fs.stat(pfad);
        gelesen = st.mtimeMs;
        const p = JSON.parse(await fs.readFile(pfad, 'utf8')) as Record<string, unknown>;
        if (p.app !== 'pixinotes' || !Array.isArray(p.boards)) throw new Error(`${pfad} ist kein PixiNotes-Stand.`);
        const { boards, spaces, activeId, ...uebrig } = p;
        rest = uebrig;
        return { boards: boards as BoardDoc[], spaces: (spaces as Space[]) ?? [], activeId: (activeId as string) ?? '' };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') { gelesen = 0; rest = { app: 'pixinotes', version: 2 }; return { boards: [], spaces: [], activeId: '' }; }
        throw e;
      }
    },
    async sichern(stand) {
      // Hat die App (oder der Cloud-Client) die Datei inzwischen geschrieben? Dann zuerst deren Stand einarbeiten
      try { if ((await fs.stat(pfad)).mtimeMs !== gelesen && gelesen !== 0) throw new Konflikt('Die Datei wurde inzwischen geändert.'); } catch (e) { if (e instanceof Konflikt) throw e; }
      const payload = { app: 'pixinotes', version: 2, ...rest, savedAt: new Date().toISOString(), boards: stand.boards, spaces: stand.spaces, activeId: stand.activeId };
      const tmp = `${pfad}.mcp-${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(payload), 'utf8');
      await fs.rename(tmp, pfad);
      gelesen = (await fs.stat(pfad)).mtimeMs;
    },
  };
}
