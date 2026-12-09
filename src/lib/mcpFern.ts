// M565: KI-Programme von außen (Claude, ChatGPT …) mit dem PixiNotes-Konto verbinden — der Teil der App.
//
// Der Server dazu ist eine Edge Function beim Konto-Backend (mcp/http.ts, Adresse `mcpAdresse()`); die Anmeldung
// übernimmt Supabase Auth als OAuth-2.1-Server. Die App liefert zwei Dinge:
//   · die Zustimmungs-Seite: Supabase schickt den Nutzer mit `?authorization_id=…` her, er sieht, welches Programm
//     Zugriff will, und erlaubt oder lehnt ab (components/McpZustimmung.tsx);
//   · die Liste der verbundenen Programme mit „Trennen" (Einstellungen → KI).
// Die Aufrufe sind dieselben wie in supabase-js (`auth.oauth.getAuthorizationDetails`, `approveAuthorization`,
// `denyAuthorization`, `listGrants`, `revokeGrant`) — hier direkt über REST, wie die App das Konto überall anspricht
// (kontoSupabase.ts: ohne SDK, damit Start-Paket und Einzeldatei klein bleiben).
//
// Nicht im Start-Paket: Diese Datei laden nur die Zustimmungs-Seite und die Einstellungen (beide nachgeladen).
import { kontoAnfrage } from './kontoSync';
import { loadKonto } from './kontoSitzung';
import { supabaseKonfig } from './kontoSupabase';

const env = import.meta.env as Record<string, string | undefined>;

/** Adresse des MCP-Endpunkts: die des Betreibers (VITE_MCP_URL), sonst die Edge Function beim Konto-Backend */
export function mcpAdresse(): string {
  const fest = (env.VITE_MCP_URL ?? '').trim().replace(/\/+$/, '');
  if (fest) return fest;
  const url = supabaseKonfig().url;
  return url ? url + '/functions/v1/pixinotes-mcp' : '';
}

/** Antwortet unter der Adresse wirklich der PixiNotes-Server? (Der Betreiber stellt die Funktion eigens bereit —
 *  bis dahin zeigen die Einstellungen den Weg von außen nicht an.) */
export async function mcpBereit(): Promise<boolean> {
  const adresse = mcpAdresse();
  if (!adresse) return false;
  try {
    const res = await fetch(`${adresse}/oauth-protected-resource`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const j = (await res.json()) as { resource?: unknown; authorization_servers?: unknown };
    return typeof j.resource === 'string' && Array.isArray(j.authorization_servers);
  } catch { return false; }
}

/** Ist ein PixiNotes-Konto angemeldet? (Nur dessen Boards liegen dort, wo der Server sie erreicht.) */
export const pixiKontoAngemeldet = (): boolean => loadKonto()?.anbieter === 'supabase';
/** Mit einem ANDEREN Konto verbunden (Google Drive, OneDrive)? */
export const anderesKonto = (): boolean => { const s = loadKonto(); return !!s && s.anbieter !== 'supabase'; };

/* ─────────────────────────── Zustimmung: die offene Anfrage merken ─────────────────────────── */

const MERK_KEY = 'pixinotes-mcp-zustimmung';
/** Supabase hält eine Anfrage nur kurz offen — danach lohnt es nicht, sie noch einmal zu zeigen */
const MERK_MS = 15 * 60_000;
const KENNUNG = /^[A-Za-z0-9_-]{8,128}$/;

/** Kennung aus der Adresse holen (`?mcp-zustimmung=…` bzw. `?authorization_id=…`) und die Adresse aufräumen */
export function zustimmungAusAdresse(): string | null {
  try {
    const p = new URLSearchParams(location.search);
    const id = p.get('mcp-zustimmung') ?? p.get('authorization_id');
    if (id === null) return null;
    p.delete('mcp-zustimmung'); p.delete('authorization_id');
    const rest = p.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
    return KENNUNG.test(id) ? id : null;
  } catch { return null; }
}
/** Die Anfrage überlebt die Anmeldung (auch per E-Mail-Link, also ein Neuladen in einem anderen Reiter) */
export function zustimmungMerken(id: string | null): void {
  try { if (id) localStorage.setItem(MERK_KEY, JSON.stringify({ id, t: Date.now() })); else localStorage.removeItem(MERK_KEY); } catch { /* privat */ }
}
export function zustimmungOffen(): string | null {
  try {
    const j = JSON.parse(localStorage.getItem(MERK_KEY) ?? 'null') as { id?: unknown; t?: unknown } | null;
    if (!j || typeof j.id !== 'string' || !KENNUNG.test(j.id) || typeof j.t !== 'number' || Date.now() - j.t > MERK_MS) { if (j) localStorage.removeItem(MERK_KEY); return null; }
    return j.id;
  } catch { return null; }
}

/* ─────────────────────────── Zustimmung: Anfrage lesen, entscheiden ─────────────────────────── */

export interface McpProgramm { id: string; name: string; seite: string | null }
export interface McpAnfrage { id: string; programm: McpProgramm; zurueck: string | null; konto: string }

/** Ein Name von außen (das Programm nennt ihn selbst): einzeilig, ohne Steuerzeichen, gekürzt */
const nameVonAussen = (roh: unknown): string => (typeof roh === 'string' ? roh.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '');
/** Nur der Rechnername einer Web-Adresse — zum Zeigen, wohin es zurückgeht */
function rechner(roh: unknown): string | null {
  if (typeof roh !== 'string') return null;
  try { const u = new URL(roh); return u.protocol === 'https:' || u.protocol === 'http:' ? u.host : `${u.protocol}//…`; } catch { return null; }
}
const programmAus = (roh: unknown): McpProgramm => {
  const c = (roh && typeof roh === 'object' ? roh : {}) as { id?: unknown; client_id?: unknown; name?: unknown; client_name?: unknown; uri?: unknown; client_uri?: unknown };
  return { id: String(c.id ?? c.client_id ?? ''), name: nameVonAussen(c.name ?? c.client_name), seite: rechner(c.uri ?? c.client_uri) };
};

/**
 * Wohin es nach der Entscheidung geht, bestimmt der Anmelde-Server (die beim Programm hinterlegte Rückkehr-Adresse).
 * Angenommen wird nur, was ein Browser als Ziel öffnen darf: https, http zum eigenen Rechner (Programme auf dem
 * Computer lauschen dort) und App-eigene Schemata (cursor://, vscode://) — nie Skript- oder Daten-Adressen.
 */
export function sichereRueckkehr(roh: unknown): string | null {
  if (typeof roh !== 'string' || roh.length > 4000) return null;
  let u: URL;
  try { u = new URL(roh); } catch { return null; }
  if (u.protocol === 'https:') return u.href;
  if (u.protocol === 'http:') return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) ? u.href : null;
  if (/^(javascript|data|blob|file|vbscript|about|view-source|filesystem|chrome|ws|wss|ftp):$/i.test(u.protocol)) return null;
  return /^[a-z][a-z0-9+.-]{1,40}:$/.test(u.protocol) ? u.href : null;
}

const basis = (): string => `${loadKonto()?.url ?? supabaseKonfig().url}/auth/v1`;
const JSON_KOPF = { 'Content-Type': 'application/json' };

async function fehlerText(res: Response): Promise<string> {
  const j = (await res.json().catch(() => ({}))) as { msg?: string; message?: string; error_description?: string; error_code?: string; code?: string | number };
  const roh = `${j.error_code ?? ''} ${j.msg ?? j.message ?? j.error_description ?? ''}`;
  if (res.status === 404 || /not.?found|expired/i.test(roh)) return 'Diese Anfrage ist abgelaufen oder schon beantwortet – starte die Verbindung im KI-Programm noch einmal.';
  if (/disabled|not enabled/i.test(roh)) return 'Der Betreiber hat die Verbindung von außen noch nicht eingeschaltet.';
  return `PixiNotes-Konto: ${(j.msg ?? j.message ?? j.error_description ?? `HTTP ${res.status}`).slice(0, 160)}`;
}

/** Die Anfrage beim Anmelde-Server lesen. `weiter` = der Nutzer hat diesem Programm schon zugestimmt. */
export async function anfrageLesen(id: string): Promise<{ art: 'anfrage'; anfrage: McpAnfrage } | { art: 'weiter'; ziel: string }> {
  const res = await kontoAnfrage(`${basis()}/oauth/authorizations/${encodeURIComponent(id)}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(await fehlerText(res));
  const j = (await res.json()) as { authorization_id?: unknown; redirect_url?: unknown; redirect_uri?: unknown; client?: unknown; user?: { email?: unknown } };
  if (typeof j.authorization_id !== 'string') {
    const ziel = sichereRueckkehr(j.redirect_url);
    if (!ziel) throw new Error('Das KI-Programm hat keine gültige Rückkehr-Adresse genannt.');
    return { art: 'weiter', ziel };
  }
  return { art: 'anfrage', anfrage: { id, programm: programmAus(j.client), zurueck: rechner(j.redirect_uri), konto: nameVonAussen(j.user?.email) || (loadKonto()?.name ?? '') } };
}

/** Erlauben oder ablehnen — liefert die Adresse, zu der es zurück ins KI-Programm geht */
export async function entscheiden(id: string, erlauben: boolean): Promise<string> {
  const res = await kontoAnfrage(`${basis()}/oauth/authorizations/${encodeURIComponent(id)}/consent`, { method: 'POST', headers: JSON_KOPF, body: JSON.stringify({ action: erlauben ? 'approve' : 'deny' }) });
  if (!res.ok) throw new Error(await fehlerText(res));
  const ziel = sichereRueckkehr(((await res.json()) as { redirect_url?: unknown }).redirect_url);
  if (!ziel) throw new Error('Das KI-Programm hat keine gültige Rückkehr-Adresse genannt.');
  return ziel;
}

/* ─────────────────────────── Verbundene Programme ─────────────────────────── */

export interface McpVerbindung { programm: McpProgramm; seit: string | null }

/** Programme, denen dieses Konto Zugriff gegeben hat */
export async function verbindungen(): Promise<McpVerbindung[]> {
  const res = await kontoAnfrage(`${basis()}/user/oauth/grants`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(await fehlerText(res));
  const j = (await res.json()) as unknown;
  return (Array.isArray(j) ? j : []).map((g: { client?: unknown; granted_at?: unknown }) => ({
    programm: programmAus(g?.client), seit: typeof g?.granted_at === 'string' && !Number.isNaN(Date.parse(g.granted_at)) ? g.granted_at : null,
  })).filter((v) => v.programm.id);
}

/** Einem Programm den Zugriff nehmen. Ein schon ausgestelltes Zugriffs-Token gilt bis zu seinem Ablauf weiter
 *  (in der Regel eine Stunde); erneuern kann das Programm es danach nicht mehr. */
export async function trennen(programmId: string): Promise<void> {
  const res = await kontoAnfrage(`${basis()}/user/oauth/grants?client_id=${encodeURIComponent(programmId)}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error(await fehlerText(res));
}
