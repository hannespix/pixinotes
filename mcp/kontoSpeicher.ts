// M443/M565: Das PixiNotes-Konto als Ablage — dieselbe Tabelle wie die App (konto_dateien: umgebung.json +
// board-<id>.json). Geöffnete Apps bekommen die Änderung sofort (Realtime) und führen sie mit dem zusammen, was der
// Mensch inzwischen getippt hat.
//
// Zwei Wege hinein:
//   · E-Mail und Passwort (der lokale Server, `--konto`)
//   · ein gegebenes Zugriffs-Token (M565, der Server für draußen): Jede Anfrage läuft mit dem Token des Nutzers,
//     also unter Row Level Security — der Server hat keine eigenen Rechte und keinen Verwaltungs-Schlüssel.
//
// M565: Geschrieben wird in EINEM Zug über `konto_schreiben` (wie die App): Boards und Umgebung in einer Transaktion,
// nur wenn die Umgebung noch den gelesenen Stand hat. Vorher wurden die Boards einzeln und ohne Vorbedingung
// abgelegt — schrieb die App dazwischen dasselbe Board, war ihre Änderung überschrieben, bevor der Konflikt auffiel.
//
// M566: Der Quelltext einer HTML-App-Karte liegt nicht im Board, sondern als Anhang im DATEISPEICHER des Kontos
// (Bucket „pixinotes", Pfad <Nutzer>/datei-<Karten-Kennung>, M329) — und gilt erst, wenn die Umgebung ihn nennt
// (`dateien`: Name, Typ, Größe). Genau so legt ihn die App ab (lib/kontoSync.ts, M371); ihre Geräte holen, was die
// Umgebung nennt und was ihnen fehlt, und holen ein Tool neu, wenn sich dessen Größe geändert hat (M524).
// Auch das läuft mit dem Token des Nutzers: Die Regeln des Dateispeichers lassen jeden nur in seinen eigenen Ordner.
//
// Ohne Node-Module (läuft auch in Deno).
import { Konflikt, quelltextBytes, stempel, type Speicher } from './ablage';
import type { Stand } from './motor';
import type { BoardDoc, Space } from './storeShim';

interface Umgebung {
  app: 'pixinotes'; version: 1; savedAt: string; activeId: string; spaces: Space[]; reihe: string[];
  boards: Record<string, string>; dateien: Record<string, unknown>; basisEtag?: string | null;
}
/** Der Dateispeicher des Kontos (wie in der App, lib/kontoSync.ts) */
const BUCKET = 'pixinotes';

export interface KontoZugang {
  url: string;
  /** Der öffentliche Schlüssel des Projekts (anon/publishable) — nie ein Verwaltungs-Schlüssel */
  key: string;
  anmeldung: { email: string; passwort: string } | { token: string; userId: string };
  /** für Prüfreihen und Laufzeiten ohne globales fetch */
  fetch?: typeof fetch;
}

export function kontoSpeicher(o: KontoZugang): Speicher {
  const url = o.url.replace(/\/+$/, '');
  const hole: typeof fetch = o.fetch ?? ((...a) => fetch(...a));
  const fest = 'token' in o.anmeldung ? o.anmeldung : null;
  let token = fest?.token ?? ''; let userId = fest?.userId ?? ''; let ablauf = 0;
  let umgebungEtag: string | null = null;
  let umgebung: Umgebung | null = null;
  const anmelden = async () => {
    if (fest) return;
    if (token && Date.now() < ablauf) return;
    const { email, passwort } = o.anmeldung as { email: string; passwort: string };
    const res = await hole(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: o.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: passwort }),
    });
    const j = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; user?: { id?: string }; error_description?: string; msg?: string };
    if (!res.ok || !j.access_token) throw new Error(`Anmeldung beim PixiNotes-Konto fehlgeschlagen: ${j.error_description ?? j.msg ?? res.status}`);
    token = j.access_token; userId = j.user?.id ?? ''; ablauf = Date.now() + ((j.expires_in ?? 3600) - 120) * 1000;
  };
  const kopf = () => ({ apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  const tabelle = `${url}/rest/v1/konto_dateien`;
  const mein = () => `user_id=eq.${encodeURIComponent(userId)}`;
  /** M566: Adresse eines Anhangs im Dateispeicher — immer im Ordner des angemeldeten Nutzers */
  const objekt = (id: string, lesen = false) => `${url}/storage/v1/object/${lesen ? 'authenticated/' : ''}${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(`datei-${id}`)}`;
  const zeilen = async (res: Response) => {
    if (!res.ok) throw new Error(`PixiNotes-Konto: HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
    return res.json() as Promise<Array<{ name: string; inhalt?: string; version?: number; updated_at?: string }>>;
  };
  return {
    name: 'email' in o.anmeldung ? `PixiNotes-Konto ${o.anmeldung.email}` : 'PixiNotes-Konto',
    async laden(): Promise<Stand> {
      await anmelden();
      const u = await zeilen(await hole(`${tabelle}?select=inhalt,version&name=eq.umgebung.json&${mein()}`, { headers: kopf() }));
      if (!u.length) { umgebung = null; umgebungEtag = null; return { boards: [], spaces: [], activeId: '' }; }
      umgebung = JSON.parse(u[0].inhalt ?? '{}') as Umgebung;
      umgebungEtag = String(u[0].version);
      const z = await zeilen(await hole(`${tabelle}?select=name,inhalt,updated_at&name=like.board-*&${mein()}`, { headers: kopf() }));
      const nachId = new Map<string, BoardDoc>(); const geschrieben: Record<string, number> = {};
      for (const r of z) {
        try {
          const b = JSON.parse(r.inhalt ?? '') as BoardDoc;
          if (!b?.id || !Array.isArray(b.nodes)) continue;
          nachId.set(b.id, { ...b, edges: Array.isArray(b.edges) ? b.edges : [] });
          // wann die Zeile zuletzt geschrieben wurde — daran erkennt der Server „das aktuelle Board" (motor.ts)
          const t = Date.parse(r.updated_at ?? ''); if (Number.isFinite(t)) geschrieben[b.id] = t;
        } catch { /* beschädigte Zeile überspringen */ }
      }
      const reihe = umgebung.reihe ?? Object.keys(umgebung.boards ?? {});
      const boards = reihe.map((id) => nachId.get(id)).filter((b): b is BoardDoc => !!b);
      return { boards, spaces: umgebung.spaces ?? [], activeId: umgebung.activeId ?? boards[0]?.id ?? '', geschrieben };
    },
    async anhangLesen(id) {
      await anmelden();
      const res = await hole(objekt(id, true), { headers: { apikey: o.key, Authorization: `Bearer ${token}` } });
      // fehlt im Dateispeicher (der Dienst meldet das als 400 oder 404)
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new Error(`PixiNotes-Konto: HTTP ${res.status}`);
      return res.text();
    },
    async sichern(stand, geaendert, anhaenge) {
      await anmelden();
      const dateien: Array<{ name: string; inhalt: string; mime: string; groesse: number }> = [];
      const neueStempel: Record<string, string> = {};
      for (const b of stand.boards) {
        if (!geaendert.has(b.id)) continue;
        const text = JSON.stringify(b);
        neueStempel[b.id] = stempel(text);
        dateien.push({ name: `board-${b.id}.json`, inhalt: text, mime: 'application/json', groesse: text.length });
      }
      const alt = umgebung;
      // M566: Erst die Anhänge in den Dateispeicher — sie gelten erst, wenn die Umgebung sie nennt (wie in der App).
      // Scheitert danach das Schreiben der Umgebung (Konflikt), wird wiederholt: dieselbe Kennung, derselbe Platz.
      const neueDateien: Record<string, { name: string; mime: string; groesse: number; am: number }> = {};
      for (const [id, a] of anhaenge ?? []) {
        const bytes = quelltextBytes(a.text, (alt?.dateien?.[id] as { groesse?: number } | undefined)?.groesse);
        const res = await hole(objekt(id), { method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': a.mime, 'x-upsert': 'true' }, body: bytes });
        if (!res.ok) throw new Error(`PixiNotes-Konto: Der Quelltext ließ sich nicht im Dateispeicher ablegen (HTTP ${res.status}).`);
        neueDateien[id] = { name: a.name, mime: a.mime, groesse: bytes.byteLength, am: Date.now() };
      }
      // Die Reihe der Umgebung bleibt, wie sie war — neue Boards kommen ans Ende. Ein Board, das sich gerade nicht
      // lesen ließ (beschädigte Zeile), fiele sonst aus der Reihe, und die App hielte es für gelöscht.
      const bekannt = new Set(alt?.reihe ?? []);
      const reihe = [...(alt?.reihe ?? []), ...stand.boards.map((b) => b.id).filter((id) => !bekannt.has(id))];
      const neu: Umgebung = {
        ...(alt ?? {}),
        // Welches Board in der App offen ist, bestimmt die App — der Server fasst die Angabe nicht an
        app: 'pixinotes', version: 1, savedAt: new Date().toISOString(), activeId: alt?.activeId || stand.activeId,
        spaces: stand.spaces, reihe,
        boards: { ...(alt?.boards ?? {}), ...neueStempel },
        dateien: { ...(alt?.dateien ?? {}), ...neueDateien }, basisEtag: umgebungEtag,
      };
      const text = JSON.stringify(neu);
      const res = await hole(`${url}/rest/v1/rpc/konto_schreiben`, {
        method: 'POST', headers: kopf(),
        body: JSON.stringify({ p_dateien: dateien, p_umgebung: text, p_wenn_version: umgebungEtag === null ? null : Number(umgebungEtag) }),
      });
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        if (/vorbedingung/i.test(t) || res.status === 409) throw new Konflikt('Ein anderes Gerät hat inzwischen geschrieben.');
        if (res.status === 404) throw new Error('PixiNotes-Konto: Die Datenbank ist noch nicht eingerichtet (Funktion konto_schreiben fehlt).');
        throw new Error(`PixiNotes-Konto: Schreiben fehlgeschlagen (HTTP ${res.status}).`);
      }
      umgebungEtag = String(await res.json());
      umgebung = neu;
    },
  };
}
