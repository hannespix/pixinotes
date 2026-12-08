// M564: Was bringt der Build mit? — danach richtet sich, welche Betreiber-Felder die Einstellungen zeigen.
//
// Supabase-URL und Anon-Key, Google-Client-ID, Microsoft-App-ID (samt Tenant) richtet der Betreiber einmal ein, am
// besten als Repository-Variablen (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_CLIENT_ID`,
// `VITE_MS_CLIENT_ID`, `VITE_MS_TENANT`). Bringt der Build einen Wert mit, wird sein Feld nicht angeboten; fehlt er,
// steht das Feld im Aufklapper „Für Betreiber".
//
// Das hier entscheidet NUR über die Anzeige. Welcher Wert gilt, bestimmen wie bisher `supabaseKonfig()`
// (kontoSupabase.ts: Build, sonst der hinterlegte), `bekannteClientId()` (kontoSync.ts: Build, sonst der der
// Kalender-Konten) und die Kalender-Konten selbst (calAccounts.ts: der dort gespeicherte, sonst `bekannteClientId`).
// Ein früher von Hand eingetragener Wert gilt also weiter — auch in einer selbst gebauten Fassung ohne Variablen.
import { vorgabeClientId } from './kontoSync';
import { vorgabeSupabase } from './kontoSupabase';

export type BetreiberWert = 'supabase' | 'google' | 'ms';

/** Bringt der Build diesen Wert mit? (Supabase: URL und Schlüssel zusammen) */
export function imBau(w: BetreiberWert): boolean {
  if (w === 'supabase') { const v = vorgabeSupabase(); return !!(v.url && v.key); }
  return !!vorgabeClientId(w).trim();
}

/** Die Build-Variablen, die noch fehlen — für den Hinweis im Aufklapper „Für Betreiber" */
export const fehltImBau = (): string[] => [
  ...(imBau('supabase') ? [] : ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']),
  ...(imBau('google') ? [] : ['VITE_GOOGLE_CLIENT_ID']),
  ...(imBau('ms') ? [] : ['VITE_MS_CLIENT_ID']),
];
