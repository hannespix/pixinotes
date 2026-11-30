// M549: Dokumente im Leerlauf auslesen und den Text auf diesem Gerät ablegen — nachgeladen (App.tsx, nach dem Start).
//
// Leitlinien wie beim Text in Bildern (M452):
//   · Nie den Start bremsen: Diese Datei kommt erst nach dem Start, das Auslesen (pdf.js, Word-Leser) erst, wenn
//     wirklich ein Dokument ohne Text wartet — und dann nur im Leerlauf, nicht im Zug, nicht im verdeckten Tab,
//     ein Dokument nach dem anderen.
//   · Gelesen wird nur, was auf diesem Gerät liegt (lokale Ablage oder eingebetteter Inhalt). Große Anhänge, die erst
//     beim Öffnen aus dem Konto kommen (M329), werden nicht dafür heruntergeladen — kein Verkehr ohne Anlass.
//   · Der Text landet in einer eigenen IndexedDB (je Gerät, Schlüssel = Karten-Kennung, mit Fingerabdruck der Datei),
//     nicht im Board-Stand. Nach dem Neuladen ist er sofort da, ohne erneutes Auslesen.
import { useBoard } from '../store';
import type { AppNode } from '../types';
import { loadFile } from './fileStore';
import { zugLaeuft } from './zugAnzeige';
import { DOK, dokumentArt, dokumentFingerabdruck, dokumentSucheAn, dokumentTexteGeaendert, type DokumentText } from './dokumentSucheStand';

/* ───────────── Ablage (IndexedDB) ───────────── */

const DB_NAME = 'pixinotes-dokumenttext';
const STORE = 'texte';
let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((ok, fehler) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fehler(req.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

async function tx<T>(modus: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((ok, fehler) => {
    const t = d.transaction(STORE, modus);
    const req = f(t.objectStore(STORE));
    t.oncomplete = () => ok(req ? req.result : undefined);
    t.onerror = () => fehler(t.error);
    t.onabort = () => fehler(t.error);
  });
}

let ladenPromise: Promise<void> | null = null;

/** Abgelegte Texte in den Arbeitsspeicher holen — einmal je Sitzung (die Suche ruft es beim ersten Öffnen) */
export function dokumentTexteLaden(): Promise<void> {
  if (DOK.geladen) return Promise.resolve();
  if (!ladenPromise) {
    ladenPromise = (async () => {
      if (!dokumentSucheAn()) return;
      try {
        const d = await db();
        const [schluessel, werte] = await new Promise<[IDBValidKey[], DokumentText[]]>((ok, fehler) => {
          const t = d.transaction(STORE, 'readonly');
          const s = t.objectStore(STORE);
          const k = s.getAllKeys();
          const w = s.getAll();
          t.oncomplete = () => ok([k.result, w.result as DokumentText[]]);
          t.onerror = () => fehler(t.error);
        });
        schluessel.forEach((k, i) => {
          const v = werte[i];
          // Nur, was die Gestalt hat, die hier geschrieben wird — die Suche arbeitet mit jedem Eintrag als Text
          if (typeof k === 'string' && v && typeof v.fp === 'string' && Array.isArray(v.seiten) && v.seiten.every((s) => typeof s === 'string')) DOK.texte.set(k, v);
        });
      } catch { /* ohne Ablage (privates Fenster): es wird eben neu ausgelesen */ }
      DOK.geladen = true;
      dokumentTexteGeaendert();
    })().finally(() => { ladenPromise = null; });
  }
  return ladenPromise;
}

/** Einstellung aus: alles Ausgelesene löschen — auf dem Gerät bleibt nichts zurück */
export async function dokumentTexteLoeschen(): Promise<void> {
  DOK.texte.clear();
  DOK.falt.clear();
  dokumentTexteGeaendert();
  try { await tx('readwrite', (s) => s.clear()); } catch { /* nichts abgelegt */ }
}

async function ablegen(id: string, t: DokumentText): Promise<void> {
  DOK.texte.set(id, t);
  DOK.falt.delete(id);
  dokumentTexteGeaendert();
  try { await tx('readwrite', (s) => s.put(t, id)); } catch { /* nur für diese Sitzung */ }
}

/** Texte gelöschter Karten entsorgen — einmal je Start, nach einer Weile (Rückgängig kann eine Karte zurückholen) */
async function aufraeumen(): Promise<void> {
  try {
    const da = new Set(useBoard.getState().boards.flatMap((b) => b.nodes.filter((n) => n.type === 'file').map((n) => n.id)));
    const schluessel = (await tx('readonly', (s) => s.getAllKeys())) ?? [];
    const weg = schluessel.filter((k): k is string => typeof k === 'string' && !da.has(k));
    if (!weg.length) return;
    await tx('readwrite', (s) => { for (const k of weg) s.delete(k); });
    for (const k of weg) { DOK.texte.delete(k); DOK.falt.delete(k); }
  } catch { /* Aufräumen ist Kür */ }
}

/* ───────────── Auslesen ───────────── */

/** In dieser Sitzung nicht lesbar: Datei liegt nicht auf dem Gerät (bis neue Dateien eintreffen) */
const fehlt = new Set<string>();
let laeuft = false;
let geplant: ReturnType<typeof setTimeout> | null = null;
/** Für Prüfreihen und Fehlersuche: wie viele Dokumente in dieser Sitzung ausgelesen wurden */
let ausgelesen = 0;

function naechstes(): { boardId: string; node: AppNode } | null {
  const s = useBoard.getState();
  const boards = [...s.boards].sort((a, b) => Number(b.id === s.activeId) - Number(a.id === s.activeId));
  for (const b of boards) {
    for (const n of b.nodes) {
      if (!dokumentArt(n)) continue;
      const fp = dokumentFingerabdruck(n);
      if (DOK.texte.get(n.id)?.fp === fp || fehlt.has(`${n.id}:${fp}`)) continue;
      return { boardId: b.id, node: n };
    }
  }
  return null;
}

const imLeerlauf = (f: () => void): void => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 15_000 });
  else setTimeout(f, 1500);
};

function planen(verzug = 2500): void {
  if (geplant || laeuft || !dokumentSucheAn()) return;
  geplant = setTimeout(() => {
    geplant = null;
    imLeerlauf(() => { void arbeiten(); });
  }, verzug);
}

function finde(boardId: string, nodeId: string): AppNode | undefined {
  return useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((n) => n.id === nodeId);
}

async function arbeiten(): Promise<void> {
  if (laeuft || !dokumentSucheAn()) return;
  // Verdeckter Tab: warten, bis wieder jemand hinschaut. Im Zug: nicht dazwischenfunken (M491/M525).
  if (document.visibilityState === 'hidden') { planen(10_000); return; }
  if (zugLaeuft()) { planen(1500); return; }
  await dokumentTexteLaden();
  const auftrag = naechstes();
  if (!auftrag) return;
  laeuft = true;
  const { boardId, node } = auftrag;
  const fp = dokumentFingerabdruck(node);
  const art = dokumentArt(node)!;
  try {
    let blob: Blob | undefined = await loadFile(node.id);
    if (!blob && node.type === 'file' && node.data.dataUrl) blob = await (await fetch(node.data.dataUrl)).blob();
    if (!blob) { fehlt.add(`${node.id}:${fp}`); return; }
    const { dokumentLesen } = await import('./dokumentTextLesen');
    let ergebnis: Omit<DokumentText, 'fp' | 'am'>;
    try {
      ergebnis = await dokumentLesen(blob, art);
    } catch {
      ergebnis = { seiten: [], nummern: art === 'pdf' || art === 'docx', fehler: true };
    }
    // Inzwischen gelöscht, ersetzt oder abgeschaltet? Dann gehört der Text zu nichts mehr.
    const jetzt = finde(boardId, node.id);
    if (!jetzt || dokumentFingerabdruck(jetzt) !== fp || !dokumentSucheAn()) return;
    ausgelesen += 1;
    await ablegen(node.id, { ...ergebnis, fp, am: Date.now() });
  } catch {
    fehlt.add(`${node.id}:${fp}`);
  } finally {
    laeuft = false;
    planen(600);
  }
}

let gestartet = false;
let stopp: (() => void) | null = null;

/** Einmal nach dem Start (App.tsx) und beim Einschalten: Dokumente ohne Text im Leerlauf auslesen */
export function dokumentSucheStarten(verzugMs = 4000): () => void {
  if (!dokumentSucheAn()) return () => {};
  if (gestartet) { planen(verzugMs); return stopp ?? (() => {}); }
  gestartet = true;
  let letzteBoards = useBoard.getState().boards;
  const ab = useBoard.subscribe((s) => {
    if (s.boards === letzteBoards) return;
    letzteBoards = s.boards;
    planen();
  });
  // M269: Nach einem Abgleich trudeln Dateiinhalte nach — dann ist eine eben noch fehlende Datei da
  const dateienDa = () => { fehlt.clear(); planen(1500); };
  window.addEventListener('pixinotes:dateien-da', dateienDa);
  const sichtbar = () => { if (document.visibilityState === 'visible') planen(); };
  document.addEventListener('visibilitychange', sichtbar);
  const raeumen = setTimeout(() => { void dokumentTexteLaden().then(aufraeumen); }, 30_000);
  planen(verzugMs);
  stopp = () => {
    gestartet = false;
    ab();
    window.removeEventListener('pixinotes:dateien-da', dateienDa);
    document.removeEventListener('visibilitychange', sichtbar);
    clearTimeout(raeumen);
    if (geplant) { clearTimeout(geplant); geplant = null; }
    stopp = null;
  };
  return stopp;
}

/** Für Prüfreihen und Fehlersuche: Stand der Warteschlange */
export function dokumentSucheZustand(): { abgelegt: number; ausgelesen: number; laeuft: boolean; an: boolean } {
  return { abgelegt: DOK.texte.size, ausgelesen, laeuft, an: dokumentSucheAn() };
}
