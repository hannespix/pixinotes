// M443: PixiNotes als MCP-Server — KI-Modelle von außen (Claude Desktop, Claude Code, Cursor, …) legen Boards an,
// lesen und füllen sie, mit allen Modulen der App: Notiz, Kanban, Zeitplan, Rechen-Tabelle, Wochenplaner,
// Protokoll, Zeiterfassung, Ideen-Bubbles, Diagramm, Kontakt (M454), Formen, Rahmen, Pfeile.
//
// Start:  node pixinotes-mcp.mjs --ordner "<Sync-Ordner von PixiNotes>"
//    oder PIXINOTES_EMAIL=… PIXINOTES_PASSWORT=… node pixinotes-mcp.mjs --konto
//
// M565: Die Werkzeuge selbst stehen in mcp/werkzeuge.ts — dieselben bedient der Server für draußen (mcp/http.ts).
// Hier bleibt, was nur der lokale Server braucht: Aufruf-Argumente, Ablage wählen, stdio.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { dateiSpeicher, kontoSpeicher, type Speicher } from './speicher';
import { VERSION, serverBauen } from './werkzeuge';

/** Öffentliche Kennung des gehosteten PixiNotes-Kontos (wie in der App; der Schlüssel ist öffentlich, die Daten schützt RLS) */
const KONTO_URL = 'https://dckzqvbrffmemdzamtqr.supabase.co';
const KONTO_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRja3pxdmJyZmZtZW1kemFtdHFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM5ODc2NDIsImV4cCI6MjEwOTU2MzY0Mn0.KWHKi9w2CSrszq3xtQlMOCnyFlwO26QTXwnLWwUKBHs';

function speicherAusArgumenten(argv: string[], env: NodeJS.ProcessEnv): Speicher {
  const wert = (name: string) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const ort = wert('--ordner') ?? wert('--datei') ?? env.PIXINOTES_ORDNER ?? env.PIXINOTES_DATEI;
  if (ort) return dateiSpeicher(ort);
  if (argv.includes('--konto') || env.PIXINOTES_EMAIL) {
    const email = env.PIXINOTES_EMAIL ?? ''; const passwort = env.PIXINOTES_PASSWORT ?? '';
    if (!email || !passwort) throw new Error('Für das PixiNotes-Konto PIXINOTES_EMAIL und PIXINOTES_PASSWORT setzen.');
    return kontoSpeicher({ url: env.PIXINOTES_KONTO_URL ?? KONTO_URL, key: env.PIXINOTES_KONTO_KEY ?? KONTO_KEY, anmeldung: { email, passwort } });
  }
  throw new Error('Wohin schreiben? --ordner "<Sync-Ordner>" (Datei pixinotes-daten.json) oder --konto mit PIXINOTES_EMAIL/PIXINOTES_PASSWORT.');
}

async function start() {
  const sp = speicherAusArgumenten(process.argv.slice(2), process.env);
  const server = serverBauen(sp);
  await server.connect(new StdioServerTransport());
  process.stderr.write(`PixiNotes-MCP ${VERSION} bereit – ${sp.name}\n`);
}

start().catch((e) => { process.stderr.write(`PixiNotes-MCP: ${(e as Error).message}\n`); process.exit(1); });
