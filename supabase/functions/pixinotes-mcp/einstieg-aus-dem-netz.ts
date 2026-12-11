// M565: Zweiter Einstieg der Edge Function `pixinotes-mcp` — für das Bereitstellen OHNE Rechner mit dem Repository.
//
// Der Kern (kern.js, ~1,5 MB) lässt sich über die Verwaltungs-Schnittstelle von Supabase nicht als Text mitgeben,
// wenn ein Agent ihn Zeichen für Zeichen schreiben müsste. Der Workflow „Single-File nachbauen" legt denselben
// gebauten Kern deshalb als release/pixinotes-mcp-kern.js ins Repository (wie pixinotes-mcp.mjs seit M443); dieser
// Einstieg lädt ihn von dort. Bereitgestellt wird nur diese eine kleine Datei, als `index.ts`, mit „Verify JWT: aus"
// (Begründung in index.ts).
//
// COMMIT unten durch die Kennung des Commits ersetzen, dessen Kern laufen soll (40 Zeichen, z. B. die Spitze des
// Hauptzweigs nach „Single-File nachgebaut"). Supabase holt die Datei EINMAL beim Bereitstellen und bündelt sie ein —
// die Function läuft danach mit genau diesem Stand, bis sie neu bereitgestellt wird. Von GitHub Pages lädt der
// Bündler von Supabase nichts („Cannot import from hannespix.github.io"), raw.githubusercontent.com nimmt er an.
//
// Geheimnisse stehen im Kern keine: Er ist aus dem öffentlichen Quelltext gebaut und liest nur SUPABASE_URL und
// SUPABASE_ANON_KEY aus der Umgebung der Function. Vor dem Bereitstellen die Datei des Commits mit dem eigenen Bau
// vergleichen (sha256) — siehe docs/EINRICHTUNG.md, Teil E2.
// @ts-ignore — Adresse wird erst von Deno aufgelöst
import { httpKern } from 'https://raw.githubusercontent.com/hannespix/pixinotes/COMMIT/release/pixinotes-mcp-kern.js';

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response> | Response): unknown };

const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const kern = httpKern({
  supabaseUrl,
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  resource: Deno.env.get('PIXINOTES_MCP_URL') ?? `${supabaseUrl}/functions/v1/pixinotes-mcp`,
});

Deno.serve((req: Request) => kern(req));
