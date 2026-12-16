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
// M568: Auf demselben Weg liegt der Inhalt einer Datei-Karte (Bilder, PDFs, Tabellen …). Für Dateien, die ein
// KI-Programm nicht als Argument schreiben kann, stellt der Dateispeicher eine „signed upload URL" aus: eine Adresse
// für GENAU EIN Objekt im Ordner des Nutzers, zwei Stunden gültig (fest, der Dienst kennt keine kürzere Frist), ohne
// weitere Anmeldung zu benutzen. Ausgestellt wird sie mit dem Token des Nutzers — der Dienst prüft dabei, ob dieser
// Nutzer dort anlegen darf (die Regel „eigene Dateien anlegen" aus 20261106120000, keine neue).
//
// M573: Dateien wieder HERAUS — ein KI-Programm holt den Inhalt einer Karte ab (Datei, Bild, die aktuelle Word-Fassung
// einer Notiz). Binäres geht nicht durch den Kontext des Modells, sondern über eine „signed URL" des Dateispeichers:
// eine Adresse zum LESEN genau eines Objekts, für kurze Zeit (ABRUF_GILT_S in mcp/abruf.ts). Ausgestellt mit dem Token
// des Nutzers — der Dienst stellt sie nur aus, wenn dieser Nutzer das Objekt lesen darf (die Regel „eigene Dateien
// lesen" aus 20261106120000, keine neue; die App nutzt denselben Weg für Teilen-Links, lib/linkTeilen.ts).
// Was es nur errechnet gibt (die aktuelle .docx), legt der Server dafür an einen eigenen Platz: `abruf-<Kennung>`.
// Der gehört zu keiner Karte — die Umgebung nennt ihn nicht, also lädt ihn kein Gerät und kein Abgleich fasst ihn an.
//
// Ohne Node-Module (läuft auch in Deno).
import { Konflikt, quelltextBytes, stempel, type Speicher } from './ablage';
import type { Stand } from './motor';
import type { BoardDoc, Space } from './storeShim';
import { KONTO_ZEILE_MAX, mbText } from '../src/lib/abgleichGroesse';

interface Umgebung {
  app: 'pixinotes'; version: 1; savedAt: string; activeId: string; spaces: Space[]; reihe: string[];
  boards: Record<string, string>; dateien: Record<string, unknown>; basisEtag?: string | null;
}
/** Der Dateispeicher des Kontos (wie in der App, lib/kontoSync.ts) */
const BUCKET = 'pixinotes';
/** M568: So groß darf eine Datei im Dateispeicher sein — die Grenze des Buckets (Migration 20261106120000) und der App (DATEI_MAX_BYTES_KONTO) */
export const KONTO_DATEI_MAX = 50 * 1024 * 1024;
/** M573: Vorsilbe der Dateien, die der Server zum Abholen bereitlegt (errechnet, gehören zu keiner Karte) — die App kennt sie in lib/kontoAufraeumen.ts */
export const ABRUF_PREFIX = 'abruf-';

/** M568: Höchstens `bis` Bytes vom Anfang einer Antwort lesen, den Rest nicht abholen */
async function anfangLesen(res: Response, bis: number): Promise<Uint8Array> {
  const leser = res.body?.getReader();
  if (!leser) return new Uint8Array(0);
  const teile: Uint8Array[] = []; let groesse = 0;
  try {
    while (groesse < bis) {
      const { value, done } = await leser.read();
      if (done) break;
      teile.push(value); groesse += value.byteLength;
    }
  } finally { await leser.cancel().catch(() => {}); }
  const alles = new Uint8Array(groesse); let ab = 0;
  for (const t of teile) { alles.set(t, ab); ab += t.byteLength; }
  return alles.subarray(0, Math.min(groesse, bis));
}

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
  const platz = (name: string, lesen = false) => `${url}/storage/v1/object/${lesen ? 'authenticated/' : ''}${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(name)}`;
  const objekt = (id: string, lesen = false) => platz(`datei-${id}`, lesen);
  /** M573: Größe und Typ eines Objekts im eigenen Ordner — `null`, wenn es dort nicht liegt (der Dienst meldet das als 400 oder 404) */
  const auskunft = async (name: string): Promise<{ groesse: number; mime: string } | null> => {
    const res = await hole(`${url}/storage/v1/object/info/authenticated/${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(name)}`, { headers: { apikey: o.key, Authorization: `Bearer ${token}` } });
    if (res.status === 400 || res.status === 404) return null;
    if (!res.ok) throw new Error(`PixiNotes-Konto: HTTP ${res.status}`);
    const j = ((await res.json().catch(() => null)) ?? {}) as { size?: unknown; content_type?: unknown; contentType?: unknown; metadata?: { size?: unknown; mimetype?: unknown; contentLength?: unknown } | null };
    const zahl = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN);
    const groesse = [j.size, j.metadata?.size, j.metadata?.contentLength].map(zahl).find((z) => !Number.isNaN(z)) ?? NaN;
    const mime = [j.content_type, j.contentType, j.metadata?.mimetype].find((v): v is string => typeof v === 'string' && !!v) ?? '';
    return { groesse, mime };
  };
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
    async inhaltLesen(kennung) {
      await anmelden();
      const res = await hole(platz(`inhalt-${kennung}`, true), { headers: { apikey: o.key, Authorization: `Bearer ${token}` } });
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new Error(`PixiNotes-Konto: HTTP ${res.status}`);
      return res.text();
    },
    anhangMax: KONTO_DATEI_MAX,
    // M573: der Anhang Byte für Byte — gelesen wird höchstens bis zur Grenze, eine angekündigte Übergröße gar nicht
    async anhangBytes(id, max) {
      await anmelden();
      const res = await hole(objekt(id, true), { headers: { apikey: o.key, Authorization: `Bearer ${token}` } });
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new Error(`PixiNotes-Konto: HTTP ${res.status}`);
      if (Number(res.headers.get('content-length') ?? 0) > max) { await res.body?.cancel().catch(() => {}); return 'gross'; }
      const b = await anfangLesen(res, max + 1);
      return b.byteLength > max ? 'gross' : b;
    },
    async anhangAuskunft(id) {
      await anmelden();
      const a = await auskunft(`datei-${id}`);
      return a && !Number.isNaN(a.groesse) ? a : a ? { ...a, groesse: 0 } : null;
    },
    // M573: Lese-Adresse auf Zeit für GENAU EIN Objekt im Ordner des Nutzers. Weitergereicht wird nur, was der Dienst
    // für genau diesen Platz ausgestellt hat (Pfad geprüft) — nie eine Adresse, die woandershin zeigt.
    async abrufAdresse(art, kennung, name, giltS) {
      await anmelden();
      const objektName = `${art}-${kennung}`;
      const res = await hole(`${url}/storage/v1/object/sign/${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(objektName)}`, {
        method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: giltS }),
      });
      if (res.status === 400 || res.status === 404) throw new Error('PixiNotes-Konto: Diese Datei liegt nicht im Dateispeicher des Kontos.');
      if (!res.ok) throw new Error(`PixiNotes-Konto: Der Dateispeicher stellt keine Download-Adresse aus (HTTP ${res.status}).`);
      const j = (await res.json().catch(() => null)) as { signedURL?: unknown; signedUrl?: unknown } | null;
      // Der Dienst antwortet mit einem Pfad samt Token („/object/sign/<bucket>/<pfad>?token=…")
      const rel = typeof j?.signedURL === 'string' ? j.signedURL : typeof j?.signedUrl === 'string' ? j.signedUrl : '';
      // (je nach Fassung des Dienstes mit kodiertem oder rohem Pfad). Geprüft wird der Pfad; die Adresse baut der
      // Server selbst aus dem eigenen, kodierten Pfad und dem Token — nichts anderes aus der Antwort geht weiter.
      const i = rel.lastIndexOf('?token=');
      const pfad = i > 0 ? rel.slice(0, i) : '';
      const marke = i > 0 ? /^[A-Za-z0-9._~-]+$/.exec(rel.slice(i + 7))?.[0] ?? '' : '';
      let ziel = ''; try { ziel = decodeURIComponent(pfad); } catch { /* kein Pfad */ }
      if (ziel !== `/object/sign/${BUCKET}/${userId}/${objektName}` || !marke) throw new Error('PixiNotes-Konto: Der Dateispeicher hat keine brauchbare Download-Adresse geliefert.');
      // „download": Der Browser speichert unter diesem Namen, statt die Datei anzuzeigen (ein SVG oder HTML liefe sonst als Dokument)
      return `${url}/storage/v1/object/sign/${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(objektName)}?token=${marke}&download=${encodeURIComponent(name)}`;
    },
    // M573: Immer neu geschrieben (auch bei gleichem Inhalt): So gilt das Alter der Datei ab dem letzten Abruf, und
    // das Aufräumen unten nimmt keiner noch gültigen Adresse die Datei weg.
    async abrufAblegen(kennung, bytes, mime) {
      await anmelden();
      const res = await hole(platz(`${ABRUF_PREFIX}${kennung}`), { method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': mime, 'cache-control': 'max-age=0', 'x-upsert': 'true' }, body: bytes });
      if (!res.ok) throw new Error(`PixiNotes-Konto: Die Datei ließ sich nicht zum Abholen bereitlegen (HTTP ${res.status}).`);
    },
    // M573: Der Server räumt hinter sich auf — bei jedem Abruf fallen die bereitgelegten Dateien weg, deren Adressen
    // längst abgelaufen sind. Nur Namen mit `abruf-`: nie ein Anhang, nie ein Speicherstand. Scheitert es, bleibt die
    // Datei bis zum nächsten Mal (oder bis „Speicher aufräumen" in der App sie nach einem Tag findet).
    async abrufAufraeumen(aelterMs, ausser) {
      await anmelden();
      const res = await hole(`${url}/storage/v1/object/list/${BUCKET}`, {
        method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: userId, search: ABRUF_PREFIX, limit: 200, offset: 0, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!res.ok) return 0;
      const z = (await res.json().catch(() => null)) as Array<{ name?: unknown; updated_at?: unknown; created_at?: unknown }> | null;
      if (!Array.isArray(z)) return 0;
      const jetzt = Date.now(); let weg = 0;
      for (const e of z) {
        if (typeof e.name !== 'string' || !e.name.startsWith(ABRUF_PREFIX) || e.name === `${ABRUF_PREFIX}${ausser ?? ''}`) continue;
        const am = Date.parse(String(e.updated_at ?? e.created_at ?? ''));
        if (!Number.isFinite(am) || jetzt - am < aelterMs) continue;
        const r = await hole(platz(e.name), { method: 'DELETE', headers: { apikey: o.key, Authorization: `Bearer ${token}` } }).catch(() => null);
        if (r?.ok) weg += 1;
        if (weg >= 25) break;
      }
      return weg;
    },
    // M568: Upload in zwei Schritten. Ohne „x-upsert": Liegt unter der Kennung schon etwas, weist der Dienst einen
    // zweiten Upload an dieselbe Adresse ab — die Adresse taugt damit für genau eine Datei, genau einmal.
    async uploadAdresse(id) {
      await anmelden();
      const res = await hole(`${url}/storage/v1/object/upload/sign/${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(`datei-${id}`)}`, {
        method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!res.ok) throw new Error(`PixiNotes-Konto: Der Dateispeicher stellt keine Upload-Adresse aus (HTTP ${res.status}).`);
      const j = (await res.json().catch(() => null)) as { url?: unknown } | null;
      // Der Dienst antwortet mit einem Pfad samt Token („/object/upload/sign/<bucket>/<pfad>?token=…")
      const pfad = typeof j?.url === 'string' ? j.url : '';
      if (!pfad.startsWith(`/object/upload/sign/${BUCKET}/`) || !/[?&]token=[^&]+/.test(pfad)) throw new Error('PixiNotes-Konto: Der Dateispeicher hat keine brauchbare Upload-Adresse geliefert.');
      return `${url}/storage/v1${pfad}`;
    },
    async uploadPruefen(id, bis) {
      await anmelden();
      if (umgebung?.dateien?.[id]) return 'vergeben';
      const kopfzeilen = { apikey: o.key, Authorization: `Bearer ${token}` };
      // Größe und Typ nennt die Auskunft des Dateispeichers (dieselbe Anfrage stellt die App, lib/kontoSync.ts objektDa)
      const auskunft = await hole(`${url}/storage/v1/object/info/authenticated/${BUCKET}/${encodeURIComponent(userId)}/${encodeURIComponent(`datei-${id}`)}`, { headers: kopfzeilen });
      if (auskunft.status === 400 || auskunft.status === 404) return null;
      if (!auskunft.ok) throw new Error(`HTTP ${auskunft.status}`);
      const j = ((await auskunft.json().catch(() => null)) ?? {}) as { size?: unknown; content_type?: unknown; contentType?: unknown; metadata?: { size?: unknown; mimetype?: unknown; contentLength?: unknown } | null };
      const zahl = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN);
      let groesse = [j.size, j.metadata?.size, j.metadata?.contentLength].map(zahl).find((z) => !Number.isNaN(z)) ?? NaN;
      let mime = [j.content_type, j.contentType, j.metadata?.mimetype].find((v): v is string => typeof v === 'string' && !!v) ?? '';
      // … und der Anfang der Datei (ein Teil-Abruf; liefert der Dienst trotzdem alles, wird nur der Anfang gelesen)
      const res = await hole(objekt(id, true), { headers: { ...kopfzeilen, Range: `bytes=0-${Math.max(0, bis - 1)}` } });
      if (res.status === 400 || res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (Number.isNaN(groesse)) groesse = zahl(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? (res.status === 200 ? res.headers.get('content-length') : null));
      if (!mime) mime = res.headers.get('content-type') ?? '';
      const kopf = await anfangLesen(res, bis);
      if (Number.isNaN(groesse)) throw new Error('die Größe der Datei ist nicht feststellbar');
      return { groesse, mime, kopf };
    },
    async anhangLoeschen(id) {
      await anmelden();
      // nie eine Datei, die zu einer Karte gehört
      if (umgebung?.dateien?.[id]) return;
      await hole(objekt(id), { method: 'DELETE', headers: { apikey: o.key, Authorization: `Bearer ${token}` } });
    },
    async sichern(stand, geaendert, anhaenge) {
      await anmelden();
      const dateien: Array<{ name: string; inhalt: string; mime: string; groesse: number }> = [];
      const neueStempel: Record<string, string> = {};
      for (const b of stand.boards) {
        if (!geaendert.has(b.id)) continue;
        const text = JSON.stringify(b);
        // M581: Die Tabelle nimmt höchstens 6 MiB Zeichen je Board — darüber schlüge konto_schreiben als Ganzes fehl
        // („HTTP 400"). Vorher sagen, woran es liegt; geschrieben wird nichts (auch keine Anhänge)
        if (text.length > KONTO_ZEILE_MAX) {
          throw new Error(`Das Board „${b.name}" wäre zu groß für das PixiNotes-Konto (${mbText(text.length)}, Grenze 6 MB) – nichts gespeichert. Große Bilder als Datei-Karte ablegen (sie liegen dann im Dateispeicher statt im Board) oder Karten auf ein anderes Board legen.`);
        }
        neueStempel[b.id] = stempel(text);
        dateien.push({ name: `board-${b.id}.json`, inhalt: text, mime: 'application/json', groesse: text.length });
      }
      const alt = umgebung;
      // M566: Erst die Anhänge in den Dateispeicher — sie gelten erst, wenn die Umgebung sie nennt (wie in der App).
      // Scheitert danach das Schreiben der Umgebung (Konflikt), wird wiederholt: dieselbe Kennung, derselbe Platz.
      const neueDateien: Record<string, { name: string; mime: string; groesse: number; am: number }> = {};
      for (const [id, a] of anhaenge ?? []) {
        // M568: Die Datei liegt schon dort (Upload in zwei Schritten) — nur noch nennen
        if (a.liegt !== undefined) { neueDateien[id] = { name: a.name, mime: a.mime, groesse: a.liegt, am: Date.now() }; continue; }
        // M568: Inhalt einer Datei-Karte Byte für Byte; der Quelltext einer HTML-App wie bisher (M566)
        const bytes = a.bytes ?? quelltextBytes(a.text ?? '', (alt?.dateien?.[id] as { groesse?: number } | undefined)?.groesse);
        // Der Typ, mit dem die Datei abgelegt wird, ist der, mit dem die App sie zurückbekommt (ein SVG zeigt ein <img> nur als image/svg+xml)
        const typ = a.bytes && /^text\//.test(a.mime) ? `${a.mime}; charset=utf-8` : a.mime;
        const res = await hole(objekt(id), { method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${token}`, 'Content-Type': typ, 'x-upsert': 'true' }, body: bytes });
        if (!res.ok) throw new Error(`PixiNotes-Konto: ${a.bytes ? 'Die Datei' : 'Der Quelltext'} ließ sich nicht im Dateispeicher ablegen (HTTP ${res.status}).`);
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
