// M443: PixiNotes als MCP-Server — KI-Modelle von außen (Claude Desktop, Claude Code, Cursor, …) legen Boards an,
// lesen und füllen sie, mit allen Modulen der App: Notiz, Kanban, Zeitplan, Rechen-Tabelle, Wochenplaner,
// Protokoll, Zeiterfassung, Ideen-Bubbles, Diagramm, Kontakt (M454), Formen, Rahmen, Pfeile.
//
// Start:  node pixinotes-mcp.mjs --ordner "<Sync-Ordner von PixiNotes>"
//    oder PIXINOTES_EMAIL=… PIXINOTES_PASSWORT=… node pixinotes-mcp.mjs --konto
//
// M565: Die Werkzeuge selbst stehen in mcp/werkzeuge.ts — dieselben bedient der Server für draußen (mcp/http.ts).
// Hier bleibt, was nur der lokale Server braucht: Aufruf-Argumente, Ablage wählen, stdio.
//
// M568: Bilder und Dateien — zusätzlich darf der lokale Server Dateien vom Rechner lesen, aber nur aus Ordnern, die
// der Nutzer beim Start ausdrücklich freigibt:  --dateien-aus "<Ordner>"  (mehrfach möglich; oder PIXINOTES_DATEIEN_AUS,
// mehrere getrennt wie PATH). Ohne die Angabe gibt es den Weg nicht: Ein Modell, dem ein fremder Text etwas einredet,
// soll nicht beliebige Dateien des Rechners (Schlüssel, Passwörter) auf ein Board legen können.
//
// M573: Dateien wieder heraus (pixinotes_datei_abrufen) — der lokale Server legt sie als Datei in EINEN Ordner, den
// der Nutzer beim Start freigibt:  --dateien-nach "<Ordner>"  (oder PIXINOTES_DATEIEN_NACH). Ohne die Angabe schreibt
// der Server keine Datei auf den Rechner (am Konto gibt es stattdessen die Download-Adresse). Geschrieben wird nur
// direkt in diesen Ordner, nie in einen Pfad, den das Modell nennt, und nie über eine vorhandene Datei.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { promises as fs } from 'node:fs';
import { lookup } from 'node:dns/promises';
import os from 'node:os';
import path from 'node:path';
import { dateiSpeicher, kontoSpeicher, type Speicher } from './speicher';
import { VERSION, serverBauen, type ServerOptionen } from './werkzeuge';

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

/** M568: die freigegebenen Ordner — als echte Pfade (Verknüpfungen aufgelöst); was es nicht gibt, fällt weg */
async function freigegebeneOrdner(argv: string[], env: NodeJS.ProcessEnv): Promise<string[]> {
  const roh: string[] = [];
  argv.forEach((a, i) => { if (a === '--dateien-aus' && argv[i + 1]) roh.push(argv[i + 1]); });
  if (env.PIXINOTES_DATEIEN_AUS) roh.push(...env.PIXINOTES_DATEIEN_AUS.split(path.delimiter).filter(Boolean));
  const echt: string[] = [];
  for (const r of roh) {
    try {
      const p = await fs.realpath(path.resolve(r.replace(/^~(?=$|[\\/])/, os.homedir())));
      if ((await fs.stat(p)).isDirectory() && !echt.includes(p)) echt.push(p);
    } catch { process.stderr.write(`PixiNotes-MCP: --dateien-aus „${r}" gibt es nicht – übergangen\n`); }
  }
  return echt;
}

/**
 * M568: Eine Datei vom Rechner lesen — nur, wenn ihr ECHTER Pfad (Verknüpfungen aufgelöst) in einem freigegebenen
 * Ordner liegt. Die Meldung verrät nicht, ob es eine Datei außerhalb gibt.
 */
function pfadLeser(ordner: string[]): NonNullable<ServerOptionen['pfadLesen']> {
  const nein = { grund: 'diese Datei gibt es nicht, oder sie liegt nicht in einem freigegebenen Ordner (--dateien-aus)' };
  return async (roh, max) => {
    try {
      const wunsch = roh.trim().replace(/^~(?=$|[\\/])/, os.homedir());
      if (!wunsch || wunsch.includes('\0')) return nein;
      // ein Pfad ohne Wurzel meint den ersten freigegebenen Ordner
      const echt = await fs.realpath(path.isAbsolute(wunsch) ? wunsch : path.join(ordner[0], wunsch));
      if (!ordner.some((o) => echt.startsWith(o.endsWith(path.sep) ? o : o + path.sep))) return nein;
      const st = await fs.stat(echt);
      if (!st.isFile()) return nein;
      if (st.size > max) return { grund: `die Datei ist zu groß (${Math.round(st.size / 1024 / 1024)} MB, erlaubt sind ${Math.round(max / 1024 / 1024)} MB)` };
      return { bytes: new Uint8Array(await fs.readFile(echt)), name: path.basename(echt) };
    } catch { return nein; }
  };
}

/** M573: der Ordner für abgerufene Dateien — als echter Pfad; gibt es ihn nicht, gibt es den Weg nicht */
async function zielOrdner(argv: string[], env: NodeJS.ProcessEnv): Promise<string | null> {
  const i = argv.indexOf('--dateien-nach');
  const roh = (i >= 0 ? argv[i + 1] : undefined) ?? env.PIXINOTES_DATEIEN_NACH;
  if (!roh) return null;
  try {
    const p = await fs.realpath(path.resolve(roh.replace(/^~(?=$|[\\/])/, os.homedir())));
    if ((await fs.stat(p)).isDirectory()) return p;
  } catch { /* unten gemeldet */ }
  process.stderr.write(`PixiNotes-MCP: --dateien-nach „${roh}" gibt es nicht – abgerufene Dateien werden nicht auf den Rechner geschrieben\n`);
  return null;
}

/**
 * M573: Eine abgerufene Datei in den freigegebenen Ordner schreiben. Der Name ist nur ein Name (kein Pfad, kein
 * führender Punkt); geschrieben wird mit „nur anlegen" (wx) — eine vorhandene Datei wird nie überschrieben und einer
 * Verknüpfung nie gefolgt. Liegt dort schon genau diese Datei, bleibt sie; sonst bekommt der Name eine Nummer.
 */
function dateiSchreiber(ordner: string): NonNullable<ServerOptionen['dateiSchreiben']> {
  return async (roh, bytes) => {
    const name = (roh.split(/[\\/]/).pop() ?? '').replace(/^\.+/, '').trim();
    if (!name || name.includes('\0')) return { grund: 'der Name der Datei ist nicht brauchbar' };
    const e = path.extname(name); const stamm = name.slice(0, name.length - e.length);
    for (let i = 1; i <= 99; i += 1) {
      const ziel = path.join(ordner, i === 1 ? name : `${stamm} (${i})${e}`);
      try {
        const st = await fs.lstat(ziel);
        // dieselbe Datei liegt schon dort (ein zweiter Abruf ohne Änderung): nichts schreiben
        if (st.isFile() && st.size === bytes.byteLength && Buffer.from(bytes).equals(await fs.readFile(ziel))) return { pfad: ziel };
        continue;
      } catch { /* frei */ }
      try { await fs.writeFile(ziel, bytes, { flag: 'wx' }); return { pfad: ziel }; } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'EEXIST') continue;
        return { grund: `die Datei ließ sich nicht in den freigegebenen Ordner schreiben (${(err as NodeJS.ErrnoException).code ?? 'Fehler'})` };
      }
    }
    return { grund: 'im freigegebenen Ordner liegen schon zu viele Dateien mit diesem Namen' };
  };
}

async function start() {
  const argv = process.argv.slice(2);
  const sp = speicherAusArgumenten(argv, process.env);
  const ordner = await freigegebeneOrdner(argv, process.env);
  const ziel = await zielOrdner(argv, process.env);
  const server = serverBauen(sp, {
    // Namen auflösen, bevor eine Adresse geholt wird: zeigt einer ins eigene Netz, bleibt sie ungeholt
    aufloesen: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
    ...(ordner.length ? { pfadLesen: pfadLeser(ordner) } : {}),
    ...(ziel ? { dateiSchreiben: dateiSchreiber(ziel) } : {}),
  });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`PixiNotes-MCP ${VERSION} bereit – ${sp.name}${ordner.length ? ` – Dateien aus: ${ordner.join(', ')}` : ''}${ziel ? ` – Dateien nach: ${ziel}` : ''}\n`);
}

start().catch((e) => { process.stderr.write(`PixiNotes-MCP: ${(e as Error).message}\n`); process.exit(1); });
