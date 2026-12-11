// M565: Zweiter Einstieg der Edge Function `pixinotes-mcp` — für das Bereitstellen OHNE Rechner mit dem Repository.
//
// Der Kern (kern.js, ~1,5 MB) lässt sich über die Verwaltungs-Schnittstelle von Supabase nicht als Text mitgeben,
// wenn ein Agent ihn Zeichen für Zeichen schreiben müsste. Der Pages-Workflow legt dieselbe gebaute Datei deshalb
// neben die App (wie pixinotes-mcp.mjs seit M443); dieser Einstieg lädt sie von dort. Bereitgestellt wird dann nur
// diese eine kleine Datei, als `index.ts`, mit „Verify JWT: aus" (Begründung in index.ts).
//
// Geheimnisse stehen im Kern keine: Er ist aus dem öffentlichen Quelltext gebaut und liest nur SUPABASE_URL und
// SUPABASE_ANON_KEY aus der Umgebung der Function. Vor dem Bereitstellen die veröffentlichte Datei mit dem eigenen
// Bau vergleichen (sha256) — siehe docs/EINRICHTUNG.md, Teil E2.
// @ts-ignore — Adresse wird erst von Deno aufgelöst
import { httpKern } from 'https://hannespix.github.io/pixinotes/pixinotes-mcp-kern.js';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response> | Response): unknown };

const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const kern = httpKern({
  supabaseUrl,
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  resource: Deno.env.get('PIXINOTES_MCP_URL') ?? `${supabaseUrl}/functions/v1/pixinotes-mcp`,
});

Deno.serve((req: Request) => kern(req));
