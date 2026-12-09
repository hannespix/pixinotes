// M565: PixiNotes-MCP für draußen — Einstieg der Supabase Edge Function `pixinotes-mcp`.
//
// Die ganze Arbeit steckt in kern.js (gebaut aus mcp/http.ts mit `npm run build:mcp-remote`, nicht eingecheckt).
// Bereitstellen (docs/EINRICHTUNG.md): `supabase functions deploy pixinotes-mcp --no-verify-jwt`.
// „--no-verify-jwt" ist nötig: Die Funktion prüft das Token selbst und muss OHNE Token antworten können
// (401 mit dem Verweis auf den Anmelde-Server, Metadaten, Vorab-Anfragen) — die Prüfung am Eingang von Supabase
// wiese solche Anfragen ab, bevor die Funktion sie sieht.
//
// Umgebung: SUPABASE_URL und SUPABASE_ANON_KEY stellt Supabase jeder Edge Function von selbst bereit.
// PIXINOTES_MCP_URL nur setzen, wenn der Endpunkt unter einer anderen Adresse erreichbar ist als
// <SUPABASE_URL>/functions/v1/pixinotes-mcp (eigene Domain). Den Verwaltungs-Schlüssel (service role) liest
// diese Funktion nicht.
// @ts-ignore — kern.js entsteht beim Bauen
import { httpKern } from './kern.js';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response> | Response): unknown };

const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const kern = httpKern({
  supabaseUrl,
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  resource: Deno.env.get('PIXINOTES_MCP_URL') ?? `${supabaseUrl}/functions/v1/pixinotes-mcp`,
});

Deno.serve((req: Request) => kern(req));
