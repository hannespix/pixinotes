// M611: Große eingebettete Inhalte liegen im Dateispeicher des Kontos — nicht mehr im Board-Stand auf dem Server.
//
// Befund: Ein Board mit 19 eingebetteten Bildern, PDFs und Tabellen wog im Konto 4,9 MB, davon 91–99 % data-URLs.
// Jede kleine Änderung (eine Karte verschoben) ließ den Server die ganze Zeile lesen, zerlegen und neu schreiben —
// rund 5 MB Schreibprotokoll und 20 MB Zwischenspeicher je Aufruf, dazu dieselbe Menge noch einmal für jedes Gerät,
// das live mithört. Bei 430 Änderungen am Tag verbrauchte ein einziges Konto das Platten-Budget des Betreibers.
//
// Jetzt steht für jede data-URL ab 10 000 Zeichen (dieselbe Schwelle wie die Ablage des Geräts, M532) im Board auf dem
// Server ein VERWEIS, der Inhalt liegt einmal als Objekt `inhalt-<Kennung>` im Dateispeicher (Kennung = Prüfsumme des
// Inhalts: derselbe Inhalt wird nur einmal hochgeladen, egal auf wie vielen Karten und Boards). Diese Datei ist die
// Übersetzung an der Grenze zum Server — der Store, die Zusammenführung, ihre Vorfahren, Export, Teilen-Link und die
// anderen Abgleich-Wege (Ordner, WebDAV, Google Drive, OneDrive) sehen weiter die data-URL selbst:
//   · hinaus: `schlank` ersetzt, was im Dateispeicher sicher liegt, durch seinen Verweis;
//   · herein: `einsetzen` setzt für jeden Verweis den Inhalt wieder ein — vom Gerät selbst, wenn es ihn hat, sonst aus
//     dem Dateispeicher (mit geprüfter Prüfsumme).
//
// Der Verweis ist selbst ein gültiges kleines Bild (lib/kontoPlatzhalter.ts) mit der Kennung als Anhang. Das ist die
// Antwort auf ältere App-Fassungen: Sie kennen Verweise nicht, halten sie für ein (kleines) Bild, speichern es und
// schreiben es unverändert zurück — der Verweis übersteht jede Runde über ein altes Gerät, und der Inhalt im
// Dateispeicher bleibt unberührt. Ein altes Gerät zeigt an der Stelle den Hinweis „PixiNotes neu laden"; nach dem
// Aktualisieren setzt es die Inhalte wieder ein. (Eine reine Zeichenkette als Verweis hätten die Prüfungen alter
// Fassungen verworfen — das Bild wäre dort leer geworden und leer zurückgeschrieben.)
//
// Regeln, die Datenverlust ausschließen sollen:
//   1. Ein Verweis geht nur hinaus, wenn das Objekt im Dateispeicher steht (Verzeichnis gelesen oder eben selbst
//      hochgeladen). Lässt sich das nicht klären (kein Netz, Speicher nicht eingerichtet), reist der Inhalt wie bisher.
//   2. Ein Verweis, der sich nicht auflösen lässt, bleibt als Verweis stehen (Platzhalter-Bild) und wird als Verweis
//      zurückgeschrieben — er überschreibt nie etwas. Das Gerät versucht es später wieder.
//   3. Hat das Gerät den Inhalt selbst (im Store oder in seiner Ablage), braucht es das Netz nicht.
//   4. Was aus dem Dateispeicher kommt, zählt nur mit passender Prüfsumme.
import { PLATZHALTER_FRUEHER, PLATZHALTER_PNG } from './kontoPlatzhalter';

/** Ab dieser Länge wird eine data-URL ausgelagert — wie AUSLAGERN_AB (store/speicher.ts, M532) */
export const INHALT_AB = 10_000;
/** Objektname im Dateispeicher: `inhalt-<Kennung>`. Ältere Fassungen von „Speicher aufräumen" kennen den Anfang nicht
 *  und lassen solche Objekte in Ruhe (lib/kontoAufraeumen.ts) */
export const INHALT_PREFIX = 'inhalt-';
/** Größer wird nichts ausgelagert (der Dateispeicher nimmt 50 MB je Objekt) */
const INHALT_MAX = 45_000_000;
const MARKE = 'pixinotes-inhalt:1:';
const KENNUNG = /^[0-9a-z]{1,12}-[0-9a-z]{1,12}-(\d{1,10})$/;
const KOPF = 'data:image/png;base64,';
const ANFANG = KOPF + PLATZHALTER_PNG;
const ANFAENGE = [ANFANG, ...PLATZHALTER_FRUEHER.map((p) => KOPF + p)];
/** Länger ist kein Verweis (Bild + Marke + Kennung) */
const VERWEIS_MAX = ANFAENGE.reduce((m, a) => Math.max(m, a.length), 0) + 200;

// ---------- Kennung und Verweis ----------
/** cyrb53 — dieselbe Rechnung wie die Ablage des Geräts (store/ablage.ts): Die Kennung eines Inhalts ist dort und hier
 *  dieselbe, das Gerät findet einen Inhalt des Kontos darum auch in seiner eigenen Ablage. Zusätzlich: Enthält der
 *  Text Zeichen außerhalb von ASCII, gibt es keine Kennung (`null`) — der Dateispeicher hält Text als UTF-8, ein
 *  einzelnes halbes Zeichenpaar käme verändert zurück und der Inhalt wäre nie wieder prüfbar. Solche data-URLs
 *  (praktisch nur von Hand gebaute) bleiben im Board. */
function streu(s: string, seed: number): number | null {
  let h1 = 0xdeadbeef ^ seed; let h2 = 0x41c6ce57 ^ seed;
  let hoch = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    hoch |= c;
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  if (hoch > 127) return null;
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
/** Kennung eines Inhalts — `null`: wird nicht ausgelagert */
export function kennungVon(daten: string): string | null {
  if (daten.length > INHALT_MAX) return null;
  const a = streu(daten, 1);
  if (a === null) return null;
  const b = streu(daten, 7) as number;
  return `${a.toString(36)}-${b.toString(36)}-${daten.length}`;
}
const laengeAus = (kennung: string): number => Number(KENNUNG.exec(kennung)?.[1] ?? -1);
const verweisMerk = new Map<string, string>();
/** Der Verweis auf einen Inhalt: das Platzhalter-Bild, dahinter Marke und Kennung */
export function verweisVon(kennung: string): string {
  let v = verweisMerk.get(kennung);
  if (!v) {
    v = ANFANG + btoa(MARKE + kennung);
    if (verweisMerk.size > 5000) verweisMerk.clear();
    verweisMerk.set(kennung, v);
  }
  return v;
}
/** Ist das ein Verweis? Dann seine Kennung */
export function verweisKennung(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > VERWEIS_MAX || !v.startsWith(KOPF)) return null;
  const anfang = ANFAENGE.find((a) => v.startsWith(a));
  if (!anfang) return null;
  let rest: string;
  try { rest = atob(v.slice(anfang.length)); } catch { return null; }
  if (!rest.startsWith(MARKE)) return null;
  const k = rest.slice(MARKE.length);
  return KENNUNG.test(k) ? k : null;
}
const istGross = (v: string): boolean => v.length >= INHALT_AB && v.startsWith('data:');

// ---------- Fundstellen (hinaus) ----------
// Store-Objekte werden nie an Ort und Stelle geändert (M525) — darum darf sich jedes Objekt merken, welche großen
// data-URLs in ihm stecken. Eine Karte, die sich nicht geändert hat, wird nicht noch einmal durchsucht, und ihr Bild
// nicht noch einmal durchgerechnet (5 MB zu prüfen kostet sonst bei jedem Schreiben spürbar Zeit).
interface Fund { halter: object; key: string | number; laenge: number; kennung?: string | null }
const LEER: Fund[] = [];
const fundMerk = new WeakMap<object, Fund[]>();
function funde(x: unknown): Fund[] {
  if (!x || typeof x !== 'object') return LEER;
  const gemerkt = fundMerk.get(x);
  if (gemerkt) return gemerkt;
  let aus: Fund[] = LEER;
  const sehen = (key: string | number, v: unknown): void => {
    if (typeof v === 'string') {
      if (istGross(v)) (aus === LEER ? (aus = []) : aus).push({ halter: x, key, laenge: v.length });
    } else if (v && typeof v === 'object') {
      const f = funde(v);
      if (f.length) { if (aus === LEER) aus = []; for (const e of f) aus.push(e); }
    }
  };
  if (Array.isArray(x)) for (let i = 0; i < x.length; i += 1) sehen(i, x[i]);
  else for (const k of Object.keys(x)) sehen(k, (x as Record<string, unknown>)[k]);
  fundMerk.set(x, aus);
  return aus;
}
const fundText = (f: Fund): string | null => {
  const v = (f.halter as Record<string | number, unknown>)[f.key];
  return typeof v === 'string' && v.length === f.laenge ? v : null;
};
function fundKennung(f: Fund): string | null {
  if (f.kennung !== undefined) return f.kennung;
  const t = fundText(f);
  f.kennung = t === null ? null : kennungVon(t);
  return f.kennung;
}
/** Kennungen aller großen data-URLs in diesem Teil (Board, Karte, Patch) mit einem Griff auf ihren Inhalt */
export function inhalteIn(x: unknown): Map<string, () => string | null> {
  const aus = new Map<string, () => string | null>();
  for (const f of funde(x)) {
    const k = fundKennung(f);
    if (k && !aus.has(k)) aus.set(k, () => fundText(f));
  }
  return aus;
}
/** Stecken in diesem Teil große data-URLs? (schnell — rechnet keine Kennung) */
export const hatGrosses = (x: unknown): boolean => funde(x).length > 0;
/**
 * Den Teil für den Server: jede große data-URL, deren Kennung `darf` zulässt, durch ihren Verweis ersetzt. Was nichts
 * Großes enthält, bleibt dasselbe Objekt; die Reihenfolge der Schlüssel bleibt.
 */
export function schlank<T>(x: T, darf: (kennung: string) => boolean): T {
  if (!x || typeof x !== 'object') return x;
  const alle = funde(x);
  if (!alle.length) return x;
  const wert = (key: string | number, v: unknown): unknown => {
    if (typeof v === 'string') {
      if (!istGross(v)) return v;
      const f = alle.find((e) => e.halter === x && e.key === key);
      const k = f ? fundKennung(f) : null;
      return k && darf(k) ? verweisVon(k) : v;
    }
    return v && typeof v === 'object' ? schlank(v, darf) : v;
  };
  if (Array.isArray(x)) return x.map((v, i) => wert(i, v)) as unknown as T;
  const aus: Record<string, unknown> = {};
  for (const k of Object.keys(x)) aus[k] = wert(k, (x as Record<string, unknown>)[k]);
  return aus as T;
}
/** Den Inhalt zu einer Kennung in diesen Teilen suchen (Store-Boards, zuletzt Gelesenes). Erst die Länge, dann die Prüfsumme */
export function lokalFinden(kennung: string, wurzeln: Iterable<unknown>): string | null {
  const laenge = laengeAus(kennung);
  if (laenge < 0) return null;
  for (const w of wurzeln) {
    for (const f of funde(w)) {
      if (f.laenge !== laenge || fundKennung(f) !== kennung) continue;
      const t = fundText(f);
      if (t !== null) return t;
    }
  }
  return null;
}

// ---------- Was im Dateispeicher liegt (eigenes Konto) ----------
/** Der Weg zum Dateispeicher — lib/kontoSync.ts stellt ihn (angemeldete Anfragen), die Prüfreihe misst ihn */
export interface Zugang {
  /** Kennungen aller `inhalt-`-Objekte im eigenen Ordner — `null`: nicht lesbar */
  liste(): Promise<Set<string> | null>;
  /** 'aus': Der Dateispeicher ist nicht eingerichtet oder nimmt nichts an — für diese Sitzung nichts mehr auslagern */
  hochladen(kennung: string, text: string): Promise<'ok' | 'fehler' | 'aus'>;
}
const LISTE_GILT_MS = 10 * 60_000;
const lager = {
  /** Kennungen, die sicher im eigenen Ordner stehen: im Verzeichnis gesehen oder in dieser Sitzung hochgeladen */
  gesichert: new Set<string>(),
  listeAm: 0,
  aus: false,
  /** Messwerte für die Prüfreihe */
  zaehler: { hochgeladen: 0, hochgeladenZeichen: 0, listen: 0, geholt: 0, lokal: 0, ablage: 0, offen: 0 },
};
if (typeof window !== 'undefined') (window as unknown as { pixinotesKontoInhalte?: typeof lager.zaehler }).pixinotesKontoInhalte = lager.zaehler;
/** Steht dieser Inhalt sicher im eigenen Dateispeicher? */
export const istGesichert = (kennung: string): boolean => lager.gesichert.has(kennung);
/** Abmelden, anderes Konto: nichts gilt mehr als gesichert */
export function lagerVergessen(): void {
  lager.gesichert.clear(); lager.listeAm = 0; lager.aus = false;
  bekannt.clear(); offen.clear();
}
let lagerLauf: Promise<unknown> = Promise.resolve();
/**
 * Dafür sorgen, dass diese Inhalte im Dateispeicher stehen: Was das Verzeichnis nicht nennt, wird hochgeladen. Danach
 * sagt `istGesichert`, wofür ein Verweis hinaus darf. Schlägt etwas fehl, bleibt der Inhalt ungesichert — er reist
 * dann wie bisher im Board (Regel 1). Liefert, wie viele Objekte neu hochgeladen wurden.
 */
export function sicherstellen(inhalte: Map<string, () => string | null>, zugang: Zugang): Promise<number> {
  const lauf = lagerLauf.then(async (): Promise<number> => {
    if (lager.aus) return 0;
    const fehlend = [...inhalte.keys()].filter((k) => !lager.gesichert.has(k));
    if (!fehlend.length) return 0;
    if (Date.now() - lager.listeAm > LISTE_GILT_MS) {
      const liste = await zugang.liste().catch(() => null);
      lager.zaehler.listen += 1;
      if (!liste) return 0;
      // Das Verzeichnis ist die Wahrheit: Was dort nicht (mehr) steht, gilt nicht als gesichert — es sei denn, es ging
      // erst nach dem Lesen des Verzeichnisses hinauf (unten)
      lager.gesichert.clear();
      for (const k of liste) lager.gesichert.add(k);
      lager.listeAm = Date.now();
    }
    let n = 0;
    for (const k of fehlend) {
      if (lager.gesichert.has(k)) continue;
      const text = inhalte.get(k)?.() ?? null;
      // noch einmal gerechnet: Der Inhalt unter dieser Kennung muss genau dieser sein
      if (text === null || kennungVon(text) !== k) continue;
      const r = await zugang.hochladen(k, text).catch(() => 'fehler' as const);
      if (r === 'aus') { lager.aus = true; break; }
      if (r !== 'ok') continue;
      lager.gesichert.add(k);
      lager.zaehler.hochgeladen += 1; lager.zaehler.hochgeladenZeichen += text.length;
      n += 1;
    }
    return n;
  });
  lagerLauf = lauf.catch(() => 0);
  return lauf;
}

// ---------- Herein: Verweise auflösen ----------
/** Verweise, die in den Zeilen eines Boards gesehen wurden — ein Gast schickt genau diese als Verweis zurück
 *  (ihr Objekt liegt beim Besitzer); alles andere reist bei ihm wie bisher im Board */
const bekannt = new Map<string, Set<string>>();
export const istBekannt = (boardId: string, kennung: string): boolean => !!bekannt.get(boardId)?.has(kennung);

/** Boards mit Verweisen, die sich (noch) nicht auflösen ließen — wann der nächste Versuch fällig ist */
const OFFEN_STUFEN = [20_000, 2 * 60_000, 10 * 60_000, 3600_000];
const offen = new Map<string, { n: number; ab: number; kennungen: string }>();
/** Nach dem Lesen eines Boards: offene Verweise merken (wachsende Pause) oder vergessen. `true`: Es wurde WENIGER offen
 *  als beim letzten Mal — der neu gelesene Stand gehört eingearbeitet, auch wenn sich sonst nichts geändert hat */
export function offenMerken(boardId: string, kennungen: string[]): boolean {
  const vorher = offen.get(boardId);
  if (!kennungen.length) { offen.delete(boardId); return !!vorher; }
  const text = [...kennungen].sort().join(',');
  const davor = new Set(vorher?.kennungen.split(',') ?? []);
  const weniger = !!vorher && vorher.kennungen !== text && kennungen.every((k) => davor.has(k));
  const n = vorher && !weniger ? vorher.n + 1 : 1;
  offen.set(boardId, { n, ab: Date.now() + OFFEN_STUFEN[Math.min(n, OFFEN_STUFEN.length) - 1], kennungen: text });
  return weniger;
}
/** Ist für dieses Board ein neuer Versuch fällig? */
export const offenFaellig = (boardId: string): boolean => { const e = offen.get(boardId); return !!e && Date.now() >= e.ab; };
export const offenIrgendwoFaellig = (): boolean => { const jetzt = Date.now(); for (const e of offen.values()) if (jetzt >= e.ab) return true; return false; };
/** Es gibt Neues, das helfen könnte (Adressen an der Freigabe erneuert, Netz wieder da): gleich noch einmal versuchen */
export function offenSofort(boardId?: string): void {
  for (const [id, e] of offen) if (!boardId || id === boardId) e.ab = 0;
}
/** In wie vielen Millisekunden der nächste Versuch für dieses Board fällig ist — `null`: nichts offen */
export const offenIn = (boardId: string): number | null => { const e = offen.get(boardId); return e ? Math.max(0, e.ab - Date.now()) : null; };

export interface Quelle {
  /** Wo der Inhalt auf diesem Gerät stecken kann: die Boards im Store, zuletzt Gelesenes */
  wurzeln: () => Iterable<unknown>;
  /** Aus dem Dateispeicher holen (eigener Ordner oder signierte Adresse des Besitzers) — `null`: nicht zu bekommen */
  holen?: (kennung: string) => Promise<string | null>;
  /** Board, zu dem die Zeile gehört (für `istBekannt`) */
  boardId?: string;
}
export interface Eingesetzt<T> {
  wert: T;
  /** alle Verweise der Zeile */
  verweise: string[];
  /** davon nicht auflösbar — sie stehen in `wert` weiter als Verweis (Platzhalter-Bild) */
  offen: string[];
  /** davon hier auf dem Gerät gefunden (nicht aus dem Dateispeicher geholt) */
  lokal: string[];
  /** Karten, die auf dem Server noch große data-URLs tragen (Zeile aus der Zeit davor oder von einem älteren Gerät) */
  fett: string[];
}
function verweiseSammeln(x: unknown, aus: Set<string>): void {
  if (typeof x === 'string') { const k = verweisKennung(x); if (k) aus.add(k); return; }
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) { for (const v of x) verweiseSammeln(v, aus); return; }
  for (const k of Object.keys(x)) verweiseSammeln((x as Record<string, unknown>)[k], aus);
}
function grossesRoh(x: unknown): boolean {
  if (typeof x === 'string') return istGross(x);
  if (!x || typeof x !== 'object') return false;
  if (Array.isArray(x)) return x.some(grossesRoh);
  return Object.keys(x).some((k) => grossesRoh((x as Record<string, unknown>)[k]));
}
function ersetzt<T>(x: T, inhalte: Map<string, string>): T {
  if (typeof x === 'string') { const k = verweisKennung(x); return (k && inhalte.has(k) ? inhalte.get(k) : x) as T; }
  if (!x || typeof x !== 'object') return x;
  if (Array.isArray(x)) {
    let neu: unknown[] | null = null;
    for (let i = 0; i < x.length; i += 1) {
      const v = ersetzt(x[i], inhalte);
      if (v !== x[i]) { neu ??= [...x]; neu[i] = v; }
    }
    return (neu ?? x) as T;
  }
  let neu: Record<string, unknown> | null = null;
  for (const k of Object.keys(x)) {
    const alt = (x as Record<string, unknown>)[k];
    const v = ersetzt(alt, inhalte);
    if (v !== alt) { neu ??= { ...(x as Record<string, unknown>) }; neu[k] = v; }
  }
  return (neu ?? x) as T;
}
/** Die Ablage des Geräts (M532) kennt den Inhalt vielleicht noch — unter derselben Kennung */
async function ausAblage(kennung: string): Promise<string | null> {
  try {
    const a = await import('../store/ablageIdb');
    const schluessel = `pixinotes-ablage:${kennung}`;
    const t = (await a.inhalteLaden([schluessel])).get(schluessel);
    return typeof t === 'string' && kennungVon(t) === kennung ? t : null;
  } catch { return null; }
}
/**
 * Einen frisch gelesenen Stand (Board-Zeile als Objekt, vor jeder weiteren Prüfung) in die Form des Stores bringen:
 * Für jeden Verweis den Inhalt einsetzen. Reihenfolge: dieses Gerät (Store, zuletzt Gelesenes), seine Ablage, der
 * Dateispeicher. Was sich nicht findet, bleibt Verweis.
 */
export async function einsetzen<T>(roh: T, quelle: Quelle): Promise<Eingesetzt<T>> {
  const fett: string[] = [];
  const karten = (roh as { nodes?: unknown } | null)?.nodes;
  if (Array.isArray(karten)) for (const n of karten) { const id = (n as { id?: unknown } | null)?.id; if (typeof id === 'string' && grossesRoh(n)) fett.push(id); }
  const gefunden = new Set<string>();
  verweiseSammeln(roh, gefunden);
  if (!gefunden.size) return { wert: roh, verweise: [], offen: [], lokal: [], fett };
  if (quelle.boardId) {
    let b = bekannt.get(quelle.boardId);
    if (!b) { b = new Set(); bekannt.set(quelle.boardId, b); }
    for (const k of gefunden) b.add(k);
  }
  const inhalte = new Map<string, string>();
  const nichtDa: string[] = [];
  const lokal: string[] = [];
  let wurzeln: unknown[] | null = null;
  for (const k of gefunden) {
    wurzeln ??= [...quelle.wurzeln()];
    let t = lokalFinden(k, wurzeln);
    if (t !== null) { lager.zaehler.lokal += 1; lokal.push(k); }
    if (t === null) { t = await ausAblage(k); if (t !== null) { lager.zaehler.ablage += 1; lokal.push(k); } }
    if (t === null && quelle.holen) {
      const g = await quelle.holen(k).catch(() => null);
      // Regel 4: nur mit passender Prüfsumme
      if (typeof g === 'string' && g.startsWith('data:') && kennungVon(g) === k) { t = g; lager.zaehler.geholt += 1; }
    }
    if (t === null) { nichtDa.push(k); lager.zaehler.offen += 1; } else inhalte.set(k, t);
  }
  return { wert: inhalte.size ? ersetzt(roh, inhalte) : roh, verweise: [...gefunden], offen: nichtDa, lokal, fett };
}

/** Was andere Teile der App anhängen, ohne dass diese Datei sie kennt (keine Kreis-Abhängigkeit) */
export const inhalteHaken: {
  /** lib/gastSync.ts: die Adressen der Inhalte für Gäste erneuern (nach dem Hochladen, vor dem Schreiben der Zeile) */
  freigeben?: () => Promise<void>;
} = {};
