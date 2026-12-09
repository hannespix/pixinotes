// M565: Baut den MCP-Server für draußen als EINE Datei für die Supabase Edge Function `pixinotes-mcp`:
//   supabase/functions/pixinotes-mcp/kern.js   (laufzeitneutral: Web-Standard Request → Response, kein Node-Modul)
// Der Einstieg daneben (index.ts, eingecheckt) ruft nur `Deno.serve`. Die gebaute Datei wird NICHT eingecheckt
// (.gitignore) — gebaut wird vor dem Bereitstellen: `npm run build:mcp-remote`, dann
// `supabase functions deploy pixinotes-mcp --no-verify-jwt` (docs/EINRICHTUNG.md).
//
// Dieselbe Quelle wie der lokale Server: mcp/werkzeuge.ts (Werkzeuge), mcp/motor.ts (Logik der App aus src/).
// `--ziel <datei>` baut an einen anderen Ort (Prüfreihe).
import { build } from 'esbuild';
import path from 'node:path';
import { statSync } from 'node:fs';
import { browserErsatz, importMetaEnv, umlenken, wurzel } from './mcp-gemeinsam.mjs';

const i = process.argv.indexOf('--ziel');
const ziel = i >= 0 ? path.resolve(process.argv[i + 1]) : path.join(wurzel, 'supabase', 'functions', 'pixinotes-mcp', 'kern.js');

const ergebnis = await build({
  entryPoints: [path.join(wurzel, 'mcp', 'http.ts')],
  outfile: ziel,
  bundle: true,
  // „neutral": weder Node noch Browser vorausgesetzt — ein Node-Modul im Bündel wäre ein Fehler, kein stiller Ersatz
  platform: 'neutral',
  mainFields: ['module', 'main'],
  conditions: ['import', 'module', 'default'],
  format: 'esm',
  target: 'es2022',
  plugins: [umlenken],
  banner: { js: `// PixiNotes-MCP für draußen (M565) — gebaut aus mcp/http.ts, nicht von Hand ändern.${browserErsatz}` },
  define: { 'import.meta.env': importMetaEnv, 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
  legalComments: 'none',
  metafile: true,
});
const fremd = Object.keys(ergebnis.metafile.inputs).filter((d) => /^node:|^(fs|path|os|child_process|http|https|net|tls|stream|crypto|module)$/.test(d));
if (fremd.length) { console.error(`Node-Module im Bündel: ${fremd.join(', ')}`); process.exit(1); }
console.log(`${path.relative(wurzel, ziel)} gebaut (${(statSync(ziel).size / 1024 / 1024).toFixed(2)} MB)`);
