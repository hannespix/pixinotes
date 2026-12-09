// M565: PixiNotes als MCP-Server VON AUSSEN — Claude, ChatGPT und andere KI-Programme im Netz sprechen das Konto
// eines Nutzers direkt an („@pixinotes erstelle eine Notiz", „räume das aktuelle Board auf").
//
// Der lokale Server (mcp/server.ts) spricht stdio; Programme im Netz können nur einen entfernten Server erreichen:
// Streamable HTTP über HTTPS, Anmeldung per OAuth 2.1. Dieser Kern ist laufzeitneutral — Web-Standard
// `Request` → `Response`, ohne Node-Module — und läuft so in einer Supabase Edge Function (Deno), in Node ≥ 18
// (Prüfreihe m565) oder auf jeder anderen Laufzeit mit fetch-Handler.
//
// Aufbau einer Anfrage:
//   1. Vorab-Anfrage (OPTIONS) und die Metadaten der geschützten Ressource (RFC 9728) — ohne Anmeldung.
//   2. Alles andere braucht ein Zugriffs-Token. Fehlt es oder taugt es nicht: 401 mit
//      `WWW-Authenticate: Bearer resource_metadata="…"` — daran findet das KI-Programm den Anmelde-Server
//      (Supabase Auth, OAuth 2.1), meldet sich dort selbst an (dynamische Registrierung) und schickt den Nutzer zur
//      Zustimmungs-Seite der App.
//   3. Mit gültigem Token: ein frischer MCP-Server je Anfrage (zustandslos), Ablage = das Konto DIESES Nutzers.
//      Jeder Zugriff auf die Daten läuft mit dem Token des Nutzers, also unter Row Level Security. Der Server selbst
//      hat keine Rechte: kein Verwaltungs-Schlüssel, nirgends.
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { kontoSpeicher } from './kontoSpeicher';
import { serverBauen } from './werkzeuge';

export interface FernKonfig {
  /** Adresse des Supabase-Projekts, z. B. https://<ref>.supabase.co */
  supabaseUrl: string;
  /** Der öffentliche Schlüssel (anon/publishable). Ein Verwaltungs-Schlüssel wird abgewiesen. */
  anonKey: string;
  /** Die öffentliche Adresse dieses Endpunkts — genau die, die Nutzer im KI-Programm eintragen */
  resource: string;
  /** für Prüfreihen */
  fetch?: typeof fetch;
  jetzt?: () => number;
  grenzen?: Partial<Grenzen>;
}

interface Grenzen {
  /** Anfragen je Nutzer und Minute */
  jeNutzer: number;
  /** abgewiesene Tokens je Minute (alle zusammen) — danach antwortet der Server eine Weile nur noch mit 429 */
  fehlversuche: number;
  /** Anfragen je Minute insgesamt */
  gesamt: number;
  /** größter Anfrage-Körper in Bytes */
  koerper: number;
}
const VORGABE: Grenzen = { jeNutzer: 180, fehlversuche: 300, gesamt: 3000, koerper: 2 * 1024 * 1024 };

// RFC 6750 §3: `error_description` im Kopf darf nur ASCII enthalten — darum hier englisch, der deutsche Satz steht im Körper
const ABGELAUFEN = 'The access token is invalid or expired.';

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Den Inhalt eines JWT lesen — OHNE die Unterschrift zu prüfen (das tut der Anmelde-Server, siehe `nutzerPruefen`) */
export function ansprueche(token: string): Record<string, unknown> | null {
  const teile = token.split('.');
  if (teile.length !== 3) return null;
  try {
    const b64 = teile[1].replace(/-/g, '+').replace(/_/g, '/');
    const roh = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(roh, (c) => c.charCodeAt(0)))) as unknown;
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch { return null; }
}

/**
 * Passt das Token zu diesem Server? Aussteller = der Anmelde-Server dieses Projekts, Zielgruppe und Rolle
 * „authenticated", eine Nutzer-Kennung, nicht abgelaufen, kein anonymer Nutzer. Liefert die Nutzer-Kennung oder null.
 */
export function anspruechePruefen(c: Record<string, unknown> | null, supabaseUrl: string, jetztMs: number): string | null {
  if (!c) return null;
  const zielgruppen = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (c.iss !== `${supabaseUrl}/auth/v1`) return null;
  if (!zielgruppen.includes('authenticated') || c.role !== 'authenticated') return null;
  if (typeof c.sub !== 'string' || !UUID.test(c.sub)) return null;
  if (typeof c.exp !== 'number' || c.exp * 1000 <= jetztMs) return null;
  if (c.is_anonymous === true) return null;
  return c.sub;
}

/** Ein Schlüssel, der kein öffentlicher ist, hat hier nichts verloren */
function schluesselPruefen(key: string): void {
  if (!key) throw new Error('PixiNotes-MCP: Der öffentliche Schlüssel des Projekts fehlt (SUPABASE_ANON_KEY).');
  if (key.startsWith('sb_secret_')) throw new Error('PixiNotes-MCP: Nur der öffentliche Schlüssel ist erlaubt, nie ein Verwaltungs-Schlüssel.');
  const c = ansprueche(key);
  if (c && c.role !== 'anon') throw new Error('PixiNotes-MCP: Nur der öffentliche Schlüssel ist erlaubt, nie ein Verwaltungs-Schlüssel.');
}

class Zaehler {
  private m = new Map<string, { seit: number; zahl: number }>();
  /** true = noch im Rahmen */
  nimm(schluessel: string, hoechstens: number, jetzt: number): boolean {
    if (this.m.size > 5000) for (const [k, v] of this.m) if (jetzt - v.seit >= 60_000) this.m.delete(k);
    let e = this.m.get(schluessel);
    if (!e || jetzt - e.seit >= 60_000) { e = { seit: jetzt, zahl: 0 }; this.m.set(schluessel, e); }
    e.zahl += 1;
    return e.zahl <= hoechstens;
  }
}

async function koerperLesen(req: Request, hoechstens: number): Promise<string> {
  const leser = req.body?.getReader();
  if (!leser) return '';
  let groesse = 0; const teile: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await leser.read();
      if (done) break;
      groesse += value.byteLength;
      if (groesse > hoechstens) { await leser.cancel(); throw new Error('zu_gross'); }
      teile.push(value);
    }
  } finally { leser.releaseLock(); }
  const bytes = new Uint8Array(groesse); let ab = 0;
  for (const t of teile) { bytes.set(t, ab); ab += t.length; }
  return new TextDecoder().decode(bytes);
}

/** Der Kern: eine Funktion `Request → Response` */
export function httpKern(k: FernKonfig): (req: Request) => Promise<Response> {
  const supabaseUrl = k.supabaseUrl.replace(/\/+$/, '');
  const resource = k.resource.replace(/\/+$/, '');
  if (!/^https?:\/\//.test(supabaseUrl) || !/^https?:\/\//.test(resource)) throw new Error('PixiNotes-MCP: Adresse des Projekts oder des Endpunkts fehlt.');
  schluesselPruefen(k.anonKey);
  const hole: typeof fetch = k.fetch ?? ((...a) => fetch(...a));
  const jetzt = k.jetzt ?? (() => Date.now());
  const g: Grenzen = { ...VORGABE, ...(k.grenzen ?? {}) };
  const metadatenAdresse = `${resource}/oauth-protected-resource`;
  const metadaten = {
    resource,
    authorization_servers: [`${supabaseUrl}/auth/v1`],
    bearer_methods_supported: ['header'],
    resource_name: 'PixiNotes',
    resource_documentation: 'https://github.com/hannespix/pixinotes/blob/claude/notes-whiteboard-design-bnwvxj/docs/MCP.md',
  };

  // Vorab-Anfragen: Das Token reist im Kopf, nie als Cookie — darum darf jede Herkunft fragen (ohne Token gibt es nichts)
  const cors: Record<string, string> = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
    'access-control-expose-headers': 'www-authenticate, mcp-session-id',
  };
  const sicher: Record<string, string> = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
  const json = (daten: unknown, status = 200, mehr: Record<string, string> = {}) =>
    new Response(JSON.stringify(daten), { status, headers: { ...cors, ...sicher, 'content-type': 'application/json; charset=utf-8', ...mehr } });
  const anmelden = (grund?: string) => json({ error: 'anmeldung_noetig', message: 'Bitte mit dem PixiNotes-Konto anmelden.' }, 401, {
    'www-authenticate': `Bearer resource_metadata="${metadatenAdresse}"${grund ? `, error="invalid_token", error_description="${grund}"` : ''}`,
  });
  const gebremst = () => json({ error: 'zu_viele_anfragen', message: 'Zu viele Anfragen – bitte in einer Minute noch einmal.' }, 429, { 'retry-after': '60' });

  // Die Bremse zählt im Speicher DIESES Prozesses. Eine Edge Function läuft in mehreren kurzlebigen Prozessen —
  // die Grenze gilt also je Prozess und ist eine Bremse gegen Schleifen und Überlast, keine genaue Abrechnung.
  const jeNutzer = new Zaehler(); const allgemein = new Zaehler();

  /** Kennt der Anmelde-Server dieses Token (Unterschrift, Ablauf, Sitzung) — und gehört es dem genannten Nutzer? */
  async function nutzerPruefen(token: string, sub: string): Promise<'ja' | 'nein' | 'stoerung'> {
    let res: Response;
    try { res = await hole(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: k.anonKey, Authorization: `Bearer ${token}` } }); } catch { return 'stoerung'; }
    if (res.status === 401 || res.status === 403 || res.status === 404) return 'nein';
    if (!res.ok) return 'stoerung';
    const j = (await res.json().catch(() => null)) as { id?: unknown; is_anonymous?: unknown } | null;
    return j && j.id === sub && j.is_anonymous !== true ? 'ja' : 'nein';
  }

  return async (req: Request): Promise<Response> => {
    const pfad = new URL(req.url).pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-max-age': '86400' } });

    // Metadaten der geschützten Ressource (RFC 9728). Eine Edge Function kann nichts unter /.well-known der Domain
    // ausliefern — die Adresse steht deshalb im WWW-Authenticate-Kopf und liegt unter dem Pfad der Funktion.
    // Der .well-known-Pfad wird zusätzlich beantwortet, falls der Kern auf einer eigenen Domain läuft.
    if (/\/oauth-protected-resource(\/.*)?$/.test(pfad)) {
      if (req.method !== 'GET') return json({ error: 'methode' }, 405, { allow: 'GET, OPTIONS' });
      return json(metadaten, 200, { 'cache-control': 'public, max-age=300' });
    }

    // Zustandslos: Es gibt keinen offenen Strom vom Server zum Programm (GET) und keine Sitzung zu beenden (DELETE)
    if (req.method !== 'POST') return json({ error: 'methode', message: 'Dieser Endpunkt nimmt nur POST.' }, 405, { allow: 'POST, OPTIONS' });

    const t = jetzt();
    if (!allgemein.nimm('gesamt', g.gesamt, t)) return gebremst();

    const m = /^Bearer ([A-Za-z0-9._~+/=-]{1,8192})$/i.exec(req.headers.get('authorization') ?? '');
    if (!m) return anmelden();
    const token = m[1];
    // Erst, was sich ohne Netz prüfen lässt — ein offensichtlich falsches Token kostet den Anmelde-Server nichts
    const sub = anspruechePruefen(ansprueche(token), supabaseUrl, t);
    if (!sub) { if (!allgemein.nimm('abgewiesen', g.fehlversuche, t)) return gebremst(); return anmelden(ABGELAUFEN); }
    const kennt = await nutzerPruefen(token, sub);
    if (kennt === 'stoerung') return json({ error: 'anmeldung_nicht_pruefbar', message: 'Die Anmeldung lässt sich gerade nicht prüfen – bitte gleich noch einmal.' }, 503, { 'retry-after': '5' });
    if (kennt === 'nein') { if (!allgemein.nimm('abgewiesen', g.fehlversuche, t)) return gebremst(); return anmelden(ABGELAUFEN); }
    if (!jeNutzer.nimm(sub, g.jeNutzer, t)) return gebremst();

    if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return json({ error: 'inhaltstyp', message: 'Erwartet wird application/json.' }, 415);
    let koerper: unknown;
    try { koerper = JSON.parse(await koerperLesen(req, g.koerper)); } catch (e) {
      const zuGross = e instanceof Error && e.message === 'zu_gross';
      return json({ error: zuGross ? 'zu_gross' : 'kein_json', message: zuGross ? 'Die Anfrage ist zu groß.' : 'Die Anfrage ist kein gültiges JSON.' }, zuGross ? 413 : 400);
    }
    if (Array.isArray(koerper)) return json({ error: 'stapel', message: 'Bitte eine Nachricht je Anfrage.' }, 400);

    const server = serverBauen(kontoSpeicher({ url: supabaseUrl, key: k.anonKey, anmeldung: { token, userId: sub }, fetch: hole }));
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      const antwort = await transport.handleRequest(req, { parsedBody: koerper });
      for (const [name, wert] of Object.entries({ ...cors, ...sicher })) antwort.headers.set(name, wert);
      return antwort;
    } catch {
      return json({ error: 'fehlgeschlagen', message: 'Die Anfrage ist fehlgeschlagen.' }, 500);
    } finally {
      await server.close().catch(() => {});
    }
  };
}
