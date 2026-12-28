// M364: Gruppenarbeit per Link — auch ohne Konto.
//
// Wer einen Einladungslink (M360) öffnet, dessen Besitzer „auch ohne Konto" erlaubt hat, arbeitet direkt im
// ORIGINAL mit: kein Konto, kein Kopieren. Der Zugang läuft über drei Server-Funktionen, die nur das Token
// prüfen (gast_lesen, gast_stand, gast_schreiben). Abgeglichen wird wie bei geteilten Boards zwischen Konten:
// kartenweise, dreiwegig (lib/syncMerge.ts) — zwei Leute an verschiedenen Karten stören sich nicht, an derselben
// Karte gewinnt die hiesige Fassung und der Abgleich meldet es.
//
// Tempo: Nach einer Änderung geht der Stand nach einer knappen Sekunde Tipp-Pause hinaus; die anderen erfahren
// es sofort über den Live-Kanal (lib/liveKanal.ts) und sonst beim Blick alle paar Sekunden. Der Kanal zeigt
// auch, wer gerade dabei ist.
//
// Maße der Karten (`measured`) misst jedes Gerät selbst — ein Telefon anders als ein Laptop. Sie reisen darum
// nicht als Änderung: Verglichen und geschrieben wird mit den Maßen des letzten gemeinsamen Stands, sonst
// schickten sich zwei verschiedene Geräte endlos „Änderungen" zu.
import { flushPersist, inDerived, isImportedState, leeresStartboard, NOTIZ_EXTERN, ohneLeseschutz, ohneStartboard, runDerived, persistHaken, setzeGruppe, setzeKartenSperren, useBoard, verlaufAbgrenzen, type BoardDoc, type GastRecht, type Space } from '../store';
import { loadFile, saveFile } from './fileStore';
import { supabaseKonfig } from './kontoSupabase';
import { type Geschrieben, checkKontoRemote, kontoAnfrage, loadKonto, mitGeteiltBereich, stempel } from './kontoSync';
// M459: Kanäle, Anwesende, Sperren und „wer bin ich" liegen in lib/liveStand.ts (fürs Starten ohne den Abgleich) —
// hier gefüllt und weitergereicht
import {
  anwesend, eigeneLinks, eigeneLinksSetzen, EINLADUNG_EREIGNIS, einladungVon, farbenVerteilen, GAST_NAME, ich, ichIn, kanaele, LIVE_NACHRICHT,
  liveAuf, liveSenden, liveVerbunden, meineKennung, nameGeaendert, sperren, SPERREN_EREIGNIS, sperrenVon, TEILNEHMER_EREIGNIS, teilnehmerVon,
} from './liveStand';
export {
  EINLADUNG_EREIGNIS, einladungVon, farbenVerteilen, GAST_NAME, ich, ichIn, LIVE_NACHRICHT, liveAuf, liveSenden, liveVerbunden, meineKennung,
  nameGeaendert, SPERREN_EREIGNIS, sperrenVon, TEILNEHMER_EREIGNIS, teilnehmerVon,
};
import { liveKanal, type Teilnehmer } from './liveKanal';
// M477: Gemeinsam tippen in Notizen — horcht auf den Kanal (Weckruf, Stand-Fragen); lädt mit dem Abgleich, nie im Start
import './notizGemeinsam';
// M502: Vorführen, Live-Mauszeiger und Gruppenraum hören auf den Live-Kanal — sie kommen mit diesem Teil statt mit dem Start
import { initVorfuehren } from './vorfuehren';
import { initMauszeiger } from './mauszeiger';
import { initGruppenraum } from './gruppenraum';
import { notizSchutz } from '../store/schutz';
import { istPatch, patchAnwenden, patchAus, patchSaeubern, type Patch } from './gastPatch';
import { boardVonAussen, karteEntschaerfen, karteGueltig } from './sicher';
import './sicherGestalt';   // M522: hängt die Gestalt-Prüfung in lib/sicher.ts ein
import { anhangKarte, idbDel, idbGet, idbSet, liveHaken } from './syncFolder';
import { anhangGroesse, anhangLokal, loadHtml, saveHtml } from './htmlStore';
import { berichtAlsSatz, dreiWegeMerge, ohneAuswahl, tabellenMischen } from './syncMerge';
import type { AppNode } from '../types';

const KEY = 'pixinotes-gast';
const BLICK_MS = 3500;
/** M366: Mit stehendem Live-Kanal kommen Änderungen von selbst — der Blick ist dann nur noch die Kontrolle */
const BLICK_MIT_KANAL_MS = 20_000;
/** Größer wird eine Änderung nicht über den Kanal geschickt (dann holen die anderen den Stand) */
const DELTA_MAX_ZEICHEN = 60_000;

type Rolle = 'bearbeiten' | 'lesen';
interface Eintrag { token: string; rolle: Rolle; version: number; kanal?: string; recht?: GastRecht }
interface Optionen { gastRecht?: string }
/** M365: Was Gäste dürfen (Option des Besitzers am Einladungslink) — unbekannte Werte gelten als „alles" */
export const rechtAus = (o: Optionen | null | undefined): GastRecht => (o?.gastRecht === 'eigenes' || o?.gastRecht === 'eigenes-loeschen' ? o.gastRecht : 'alles');
interface GastDatei { id: string; name: string; mime?: string; groesse?: number; url: string; /** M388: bis wann die Adresse gilt (ms) */ bis?: number }
interface Gelesen { board_id: string; rolle: Rolle; besitzer: string; inhalt: string; version: number; dateien?: GastDatei[]; kanal?: string; optionen?: Optionen }

const lesen = (): Record<string, Eintrag> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Eintrag>; } catch { return {}; } };
const schreiben = (m: Record<string, Eintrag>): void => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* voll */ } };
const basisKey = (boardId: string): string => `gast:basis:${boardId}`;

// ---------- M611: Große Inhalte liegen im Dateispeicher des Besitzers, in seiner Zeile steht ein Verweis ----------
// (lib/kontoInhalte.ts, nachgeladen). Ein Gast holt die Inhalte über signierte Adressen, die das Gerät des Besitzers
// an den Link bzw. die Freigabe schreibt (wie die Anhänge, M384) — in der Liste `dateien` als `inhalt-<Kennung>`.
type InhalteModul = typeof import('./kontoInhalte');
let inhalteModul: InhalteModul | null = null;
const inhalteLaden = async (): Promise<InhalteModul | null> => (inhalteModul ??= await import('./kontoInhalte').catch(() => null));
const offenTimer = new Map<string, ReturnType<typeof setTimeout>>();
/** Die Zeile des Besitzers (als Objekt) in die Form des Stores bringen: Verweise durch ihre Inhalte ersetzen */
async function gastEinsetzen(roh: unknown, boardId: string, dateien: GastDatei[] | undefined): Promise<unknown> {
  const ki = await inhalteLaden();
  if (!ki) return roh;
  const server = supabaseKonfig().url;
  const adressen = new Map<string, string>();
  for (const d of dateien ?? []) if (typeof d?.id === 'string' && d.id.startsWith('inhalt-') && typeof d.url === 'string') adressen.set(d.id.slice('inhalt-'.length), d.url);
  const e = await ki.einsetzen(roh, {
    wurzeln: () => useBoard.getState().boards,
    boardId,
    holen: async (kennung) => {
      const url = adressen.get(kennung);
      // nur signierte Adressen des eigenen Servers
      if (!url || !server || !url.startsWith(`${server}/storage/v1/object/sign/pixinotes/`)) return null;
      const r = await fetch(url);
      return r.ok ? r.text() : null;
    },
  });
  ki.offenMerken(boardId, e.offen);
  // Ein Inhalt war (noch) nicht zu bekommen — meist steht seine Adresse einen Augenblick nach der Zeile am Link.
  // Der Verweis bleibt stehen (Platzhalter), später noch einmal lesen.
  clearTimeout(offenTimer.get(boardId));
  const warten = ki.offenIn(boardId);
  if (warten !== null) offenTimer.set(boardId, setTimeout(() => { if (lesen()[boardId]) void abgleichen(boardId); }, warten + 50));
  return e.wert;
}
/** Für den Weg zum Server: Was der Besitzer als Verweis hält, geht als Verweis zurück. Neues reist im Board — in den
 *  Dateispeicher des Besitzers schreibt nur dessen Gerät (es macht die Karte mit seinem nächsten Schreiben schlank). */
const gastSchlank = <T,>(x: T, boardId: string): T => {
  const ki = inhalteModul;
  return ki ? ki.schlank(x, (k) => ki.istBekannt(boardId, k)) : x;
};

class GastFehler extends Error { constructor(public art: 'vorbedingung' | 'keine-freigabe' | 'netz' | 'fehlt' | 'abgelehnt' | 'nicht-erlaubt', text: string) { super(text); } }
/** Server-Funktion mit dem öffentlichen Schlüssel aufrufen — kein Konto nötig */
async function rpc<T>(name: string, body: unknown): Promise<T> {
  const k = supabaseKonfig();
  if (!k.url || !k.key) throw new GastFehler('fehlt', 'Kein Server hinterlegt.');
  let res: Response;
  try {
    res = await fetch(`${k.url}/rest/v1/rpc/${name}`, {
      method: 'POST', cache: 'no-store',
      headers: { apikey: k.key, Authorization: `Bearer ${k.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch { throw new GastFehler('netz', 'Keine Verbindung.'); }
  if (res.status === 404) throw new GastFehler('fehlt', 'Gäste ohne Konto sind auf dem Server noch nicht eingerichtet.');
  // Der Server lässt Unangemeldete an diese Funktion nicht heran (ältere Einrichtung): wie „gibt es nicht"
  if (res.status === 401 || res.status === 403) throw new GastFehler('abgelehnt', `HTTP ${res.status}`);
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    if (/vorbedingung/i.test(t)) throw new GastFehler('vorbedingung', 'vorbedingung');
    if (/keine freigabe/i.test(t)) throw new GastFehler('keine-freigabe', 'keine freigabe');
    if (/nicht erlaubt/i.test(t)) throw new GastFehler('nicht-erlaubt', 'nicht erlaubt');
    throw new GastFehler('netz', `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

/** Board ohne die Angaben, die nur dieses Gerät betreffen (Besitzer-Kennung, Rolle, Token) */
function rein(b: BoardDoc): BoardDoc {
  const { geteiltVon: _g, geteiltVonName: _n, geteiltRolle: _r, gastLink: _l, gastWar: _w, ...rest } = b;
  return rest as BoardDoc;
}
/** Nach dem Ende der Einwahl: eigene Kopie, als solche gemerkt */
const alsKopie = (b: BoardDoc): BoardDoc => ({ ...rein(b), gastWar: true });
/** Server-Stand als hiesiges Board: mit Besitzer, Rolle und Token */
function gezeichnet(roh: BoardDoc, g: { besitzer: string; rolle: Rolle }, token: string): BoardDoc {
  const b: BoardDoc = { ...roh, geteiltVon: g.besitzer, geteiltVonName: GAST_NAME, gastLink: token };
  if (g.rolle === 'lesen') b.geteiltRolle = 'lesen'; else delete b.geteiltRolle;
  return b;
}
type Mass = AppNode & { measured?: unknown };
/** Karten des einen Stands mit den Maßen des anderen (nach Kennung); wo der andere die Karte nicht kennt, bleiben die eigenen */
function mitMassenVon(b: BoardDoc, quelle: BoardDoc | undefined): BoardDoc {
  if (!quelle) return b;
  const q = new Map(quelle.nodes.map((n) => [n.id, n as Mass]));
  let anders = false;
  const nodes = b.nodes.map((n) => {
    const m = q.get(n.id);
    if (!m || (n as Mass).measured === m.measured) return n;
    if (JSON.stringify((n as Mass).measured) === JSON.stringify(m.measured)) return n;
    anders = true;
    const kopie = { ...n } as Mass;
    if (m.measured === undefined) delete kopie.measured; else kopie.measured = m.measured;
    return kopie as AppNode;
  });
  return anders ? { ...b, nodes } : b;
}
const kern = (b: BoardDoc): string => JSON.stringify(ohneAuswahl(rein(b)));

// ---------- Der letzte gemeinsame Stand („Basis") je Board ----------
// Liegt in IndexedDB; gelesen und geschrieben wird über einen Zwischenspeicher — bei vielen Teilnehmern ändert
// sich die Basis mehrmals je Sekunde, und jedes Mal ein ganzes Board in die Datenbank zu legen, bremste.
const basisCache = new Map<string, BoardDoc>();
const basisTimer = new Map<string, ReturnType<typeof setTimeout>>();
async function basisLesen(boardId: string): Promise<BoardDoc | undefined> {
  const c = basisCache.get(boardId);
  if (c) return c;
  const b = await idbGet<BoardDoc>(basisKey(boardId)).catch(() => undefined);
  if (b && !basisCache.has(boardId)) basisCache.set(boardId, b);
  return basisCache.get(boardId) ?? b;
}
function basisSichern(boardId: string): void {
  clearTimeout(basisTimer.get(boardId));
  basisTimer.delete(boardId);
  const b = basisCache.get(boardId);
  if (b) void idbSet(basisKey(boardId), b).catch(() => {});
}
function basisSetzen(boardId: string, b: BoardDoc): void {
  basisCache.set(boardId, b);
  if (!basisTimer.has(boardId)) basisTimer.set(boardId, setTimeout(() => basisSichern(boardId), 1200));
}
function basisWeg(boardId: string): void {
  clearTimeout(basisTimer.get(boardId));
  basisTimer.delete(boardId);
  basisCache.delete(boardId);
  void idbDel(basisKey(boardId)).catch(() => {});
}
/** Den Speicher des Browsers schreiben — gebündelt: bei vielen Änderungen je Sekunde nicht jedes Mal */
let flushTimer: ReturnType<typeof setTimeout> | undefined;
function flushBald(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = undefined; flushPersist(); }, 1500);
}
/** Wie viele sind gerade in diesem Board? (für Takt und Streuung) */
const groesse = (boardId: string): number => Math.max(1, anwesend.get(boardId)?.length ?? 1);
/** Zufällige Streuung, damit viele Geräte nicht im selben Augenblick dasselbe tun */
const streuung = (boardId: string, jeKopfMs: number): number => Math.random() * (300 + groesse(boardId) * jeKopfMs);

// ---------- Laufender Abgleich ----------
const laeuft = new Map<string, Promise<unknown>>();           // boardId → Kette (nie zwei Abgleiche zugleich)
const schreibTimer = new Map<string, ReturnType<typeof setTimeout>>();
let letzteAenderung = 0;
let gestartet = false;


function exklusiv<T>(boardId: string, fn: () => Promise<T>): Promise<T> {
  const p = (laeuft.get(boardId) ?? Promise.resolve()).then(fn, fn);
  laeuft.set(boardId, p.catch(() => {}));
  return p;
}

const optionenAm = new Map<string, number>();
function kanalOeffnen(boardId: string, kanalName: string, beiStand: () => void): void {
  if (kanaele.has(boardId)) return;
  // M502: vor der ersten Nachricht lauschen (früher startete App.tsx sie beim Start; jedes init läuft nur einmal)
  initVorfuehren(); initMauszeiger(); initGruppenraum();
  const k = supabaseKonfig();
  kanaele.set(boardId, liveKanal(k, kanalName, { ...ich(), ...meineKarte(boardId) }, {
    nachricht: (ereignis, inhalt) => {
      if (ereignis === 'stand') beiStand();
      else if (ereignis === 'delta') deltaEmpfangen(boardId, inhalt, beiStand);
      else if (ereignis === 'karte') karteVonAussen(boardId, inhalt);
      else if (ereignis === 'optionen') {
        // Nur ein Anstoß — die Rechte selbst kommen vom Server
        // M388: höchstens alle zwei Sekunden — sonst ließe sich über den Kanal bei jedem Gast eine Serverabfrage je Meldung auslösen
        const jetzt = Date.now();
        if (jetzt - (optionenAm.get(boardId) ?? 0) < 2000) return;
        optionenAm.set(boardId, jetzt);
        if (lesen()[boardId]) void blick(boardId); else if (kontoKanal.has(boardId)) { rechteNeu.add(boardId); kontoKanaeleBald(); }
      }
      else window.dispatchEvent(new CustomEvent(LIVE_NACHRICHT, { detail: { boardId, ereignis, inhalt } }));
    },
    teilnehmer: (liste) => { anwesend.set(boardId, farbenVerteilen(liste)); sperrenRechnen(boardId); if (liste.some((t) => t.id !== ich().id)) void sichern(boardId); teilnehmerMelden(boardId); },
  }));
  window.dispatchEvent(new CustomEvent(TEILNEHMER_EREIGNIS, { detail: boardId }));
}
/** Die Anzeige „wer ist dabei" höchstens viermal je Sekunde auffrischen — bei 50 Leuten kommt sonst Meldung auf Meldung */
const meldeTimer = new Map<string, ReturnType<typeof setTimeout>>();
function teilnehmerMelden(boardId: string): void {
  if (meldeTimer.has(boardId)) return;
  meldeTimer.set(boardId, setTimeout(() => { meldeTimer.delete(boardId); window.dispatchEvent(new CustomEvent(TEILNEHMER_EREIGNIS, { detail: boardId })); }, 250));
}
function kanalSchliessen(boardId: string): void {
  if (!kanaele.has(boardId)) return;
  kanaele.get(boardId)?.stop();
  kanaele.delete(boardId);
  meine.delete(boardId);
  anwesend.delete(boardId);
  sperrenRechnen(boardId);   // löst alle Sperren dieses Boards (und beendet das Mitlesen)
  window.dispatchEvent(new CustomEvent(TEILNEHMER_EREIGNIS, { detail: boardId }));
}

// ---------- M365: Sicherung für den Besitzer — der Stand von vor der Gruppenarbeit ----------
// Kommt der erste andere ins Board, legt das Gerät des Besitzers den Stand beiseite (höchstens alle 30 Minuten
// neu). Geht in der Gruppe etwas gründlich schief, holt „Wiederherstellen" im Freigabe-Dialog ihn zurück.
const sicherungKey = (boardId: string): string => `gruppe:sicherung:${boardId}`;
interface Sicherung { zeit: number; nodes: BoardDoc['nodes']; edges: BoardDoc['edges']; drawings?: BoardDoc['drawings']; comments?: BoardDoc['comments'] }
async function sichern(boardId: string): Promise<void> {
  const b = useBoard.getState().boards.find((x) => x.id === boardId);
  if (!b || b.geteiltVon) return;   // nur der Besitzer
  const alt = await idbGet<Sicherung>(sicherungKey(boardId)).catch(() => undefined);
  if (alt && Date.now() - alt.zeit < 30 * 60_000) return;
  const o = originale.get(boardId);   // mitgelesene Karten mit ihrem gesicherten Stand
  const nodes = o?.size ? b.nodes.map((n) => o.get(n.id) ?? n) : b.nodes;
  await idbSet(sicherungKey(boardId), { zeit: Date.now(), nodes, edges: b.edges, drawings: b.drawings, comments: b.comments } satisfies Sicherung).catch(() => {});
}
/** Zeitpunkt der Sicherung eines eigenen Boards — oder null */
export async function sicherungVon(boardId: string): Promise<number | null> {
  const z = await idbGet<Sicherung>(sicherungKey(boardId)).catch(() => undefined);
  return z?.zeit ?? null;
}
/** Den Stand von vor der Gruppenarbeit zurückholen (ein Rückgängig-Schritt) */
export async function sicherungZurueck(boardId: string): Promise<boolean> {
  const z = await idbGet<Sicherung>(sicherungKey(boardId)).catch(() => undefined);
  const st = useBoard.getState();
  if (!z || !st.boards.some((b) => b.id === boardId && !b.geteiltVon)) return false;
  if (st.activeId !== boardId) st.openBoard(boardId);
  useBoard.getState().pushHistory();
  useBoard.setState((s) => ({
    boards: s.boards.map((b) => (b.id === boardId ? { ...b, nodes: z.nodes, edges: z.edges, drawings: z.drawings, comments: z.comments } : b)),
    importEpoch: s.importEpoch + 1,
  }));
  return true;
}

// ---------- Karten-Sperre: Wer zuerst anfasst, hat die Karte ----------
// „Anfassen" heißt: in der Karte steht der Schreib-Cursor (Text, Eingabefeld) oder sie wird gerade gezogen.
// Auswählen, Lesen, Blättern und Zeichnen auf einer PDF-Seite sperren nicht — Striche sind eigene Objekte und
// stören einander nicht. Die Sperre steckt in den Presence-Angaben („ich bearbeite Karte X seit …"): Sie fällt
// von selbst, wenn jemand die Karte verlässt oder die Verbindung verliert. Greifen zwei im selben Augenblick
// zu, gewinnt der frühere Zeitpunkt (bei Gleichstand die kleinere Kennung) — auf allen Geräten gleich.
const meine = new Map<string, { karte: string; seit: number }>();   // boardId → Karte, die ich halte
/** M533: Karten, die zuletzt ein ANDERER in der Hand hatte — „boardId\nKarte" → Zeitpunkt des Loslassens */
const fremdLos = new Map<string, number>();
const FREMD_FRISCH_MS = 30_000;
/** Hält gerade ein anderer die Karte, liest man sie mit, oder hat er sie eben erst losgelassen? */
function fremdFrisch(boardId: string, nodeId: string): boolean {
  if (sperren.get(boardId)?.has(nodeId) || originale.get(boardId)?.has(nodeId)) return true;
  const t = fremdLos.get(`${boardId}\n${nodeId}`);
  return t !== undefined && Date.now() - t < FREMD_FRISCH_MS;
}
const meineKarte = (boardId: string): { karte?: string; seit?: number } => meine.get(boardId) ?? {};
function sperrenRechnen(boardId: string): void {
  const selbst = ich().id;
  const halter = new Map<string, Teilnehmer>();
  for (const t of anwesend.get(boardId) ?? []) {
    if (!t.karte) continue;
    const alt = halter.get(t.karte);
    if (!alt || (t.seit ?? 0) < (alt.seit ?? 0) || ((t.seit ?? 0) === (alt.seit ?? 0) && t.id < alt.id)) halter.set(t.karte, t);
  }
  // Habe ich eine Karte, die ein anderer früher hatte? Dann lasse ich sie los.
  const m = meine.get(boardId);
  if (m) {
    const h = halter.get(m.karte);
    if (h && h.id !== selbst && ((h.seit ?? 0) < m.seit || ((h.seit ?? 0) === m.seit && h.id < selbst))) {
      meine.delete(boardId);
      kanaele.get(boardId)?.ich({ ...ich() });
      (document.activeElement as HTMLElement | null)?.blur?.();
    }
  }
  const fremd = new Map<string, Teilnehmer>();
  for (const [karte, t] of halter) if (t.id !== selbst) fremd.set(karte, t);
  const vorher = sperren.get(boardId);
  const gleich = !!vorher && vorher.size === fremd.size && [...fremd].every(([k, t]) => vorher.get(k)?.id === t.id);
  // Losgelassen: Der Schreiber sichert seinen Text selbst — kommt der gesicherte Stand nicht bald, endet das Mitlesen
  for (const karte of vorher?.keys() ?? []) {
    if (fremd.has(karte)) continue;
    const key = `${boardId}\n${karte}`;
    fremdLos.set(key, Date.now());   // M533: vor dem nächsten eigenen Schreiben dieser Karte erst nachsehen
    if (fremdLos.size > 500) fremdLos.delete(fremdLos.keys().next().value!);
    clearTimeout(endeTimer.get(key));
    endeTimer.set(key, setTimeout(() => { endeTimer.delete(key); if (!sperren.get(boardId)?.has(karte)) mitschriftBeenden(boardId, karte); }, MITLESEN_ENDE_MS));
  }
  sperren.set(boardId, fremd);
  setzeKartenSperren(boardId, new Map([...fremd].map(([k, t]) => [k, t.name])));
  if (!gleich) window.dispatchEvent(new CustomEvent(SPERREN_EREIGNIS, { detail: boardId }));
}
/** Welche Karte fasse ich gerade an? (Schreib-Cursor in der Karte oder Karte im Zug) */
function angefassteKarte(boardId: string): string | null {
  const st = useBoard.getState();
  if (st.activeId !== boardId || st.view !== 'board') return null;
  const el = document.activeElement as HTMLElement | null;
  if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) && !el.closest('.pdf-seite-bar, .comment-panel, [data-ohne-sperre]')) {   // M373: an Bubbles arbeiten alle zugleich
    const k = el.closest('.react-flow__node') as HTMLElement | null;
    // Nur, wenn der Mensch an diesem Gerät gerade etwas getan hat (Klick, Taste) — ein Cursor, den das Programm
    // gesetzt hat, nimmt keine Karte. Wer sie schon hält, behält sie, solange der Cursor drin bleibt.
    if (k?.dataset.id && (performance.now() - eingabeAm < 1500 || meine.get(boardId)?.karte === k.dataset.id)) return k.dataset.id;
  }
  const gezogen = st.boards.find((b) => b.id === boardId)?.nodes.find((n) => (n as { dragging?: boolean }).dragging);
  return gezogen?.id ?? null;
}
let eingabeAm = 0;
let anfassTimer: ReturnType<typeof setTimeout> | undefined;
function anfassenPruefen(): void {
  clearTimeout(anfassTimer);
  anfassTimer = setTimeout(() => {
    for (const [boardId, kanal] of kanaele) {
      // Wer nur lesen darf, hält nie eine Karte
      const nurLesen = useBoard.getState().boards.find((b) => b.id === boardId)?.geteiltRolle === 'lesen';
      const karte = nurLesen ? null : angefassteKarte(boardId);
      const alt = meine.get(boardId);
      if ((alt?.karte ?? null) === karte) continue;
      if (karte && sperren.get(boardId)?.has(karte)) {
        // Die Karte hält schon jemand: nicht hineinschreiben lassen
        (document.activeElement as HTMLElement | null)?.blur?.();
        continue;
      }
      // M487: In der Karte tippt gerade jemand gemeinsam (Protokolltext): Ihre übrigen Felder (Datum, Teilnehmende,
      // Beschlüsse) bleiben so lange frei von einer Sperre — sonst hielte man die Karte, und der gemeinsame Text käme
      // erst nach dem Loslassen in den Speicher. Ändern ließen sie sich ohnehin nicht (store/schutz.ts, nur der Text).
      const tippt = karte ? notizSchutz.get(boardId)?.get(karte) : undefined;
      if (karte && tippt) {
        (document.activeElement as HTMLElement | null)?.blur?.();
        useBoard.getState().showToast(`${tippt} tippt gerade in dieser Karte – gleich wieder frei.`, false, 4000);
        continue;
      }
      if (karte) meine.set(boardId, { karte, seit: Date.now() }); else meine.delete(boardId);
      kanal.ich({ ...ich(), ...meineKarte(boardId) });
    }
  }, 60);
}
/** Meine gehaltene Karte hat sich geändert → allen sofort zeigen (nicht erst nach dem Speichern) */
const kartenTimer = new Map<string, ReturnType<typeof setTimeout>>();
function karteSenden(boardId: string): void {
  if (kartenTimer.has(boardId)) return;
  kartenTimer.set(boardId, setTimeout(() => {
    kartenTimer.delete(boardId);
    const m = meine.get(boardId);
    const node = m && useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((n) => n.id === m.karte);
    if (!m || !node) return;
    const { selected: _s, dragging: _d, measured: _m, ...rest } = node as AppNode & { selected?: boolean; dragging?: boolean; measured?: unknown };
    kanaele.get(boardId)?.senden('karte', { von: ich().id, node: rest });
  }, groesse(boardId) <= 8 ? 220 : groesse(boardId) <= 20 ? 400 : 700));
}
/** Live-Stand einer Karte, die ein anderer gerade bearbeitet — nur vom Halter der Karte angenommen */
function karteVonAussen(boardId: string, inhalt: unknown): void {
  const d = inhalt as { von?: string; node?: AppNode } | undefined;
  if (!d?.node?.id || typeof d.von !== 'string') return;
  if (sperren.get(boardId)?.get(d.node.id)?.id !== d.von) return;
  // M388: Der Kanal ist eine fremde Eingabe. Nur eine gültige Karte derselben Art kommt hier an (eine Karte ohne
  // Lage brächte die Fläche zum Absturz), und Adressen darin werden entschärft (lib/sicher.ts).
  if (!karteGueltig(d.node)) return;
  d.node = karteEntschaerfen(d.node);
  const st = useBoard.getState();
  const board = st.boards.find((b) => b.id === boardId);
  const alt = board?.nodes.find((n) => n.id === d.node!.id);
  if (!board || !alt || alt.type !== d.node.type) return;
  // Den Stand VOR dem Mitschreiben merken: Er ist der letzte gesicherte — der Live-Stand gehört dem Schreiber
  const o = originale.get(boardId) ?? new Map<string, AppNode>();
  if (!o.has(alt.id)) { o.set(alt.id, alt); originale.set(boardId, o); }
  // M388: Mitgelesen werden Inhalt, Lage und Größe — mehr ändert Schreiben und Ziehen nicht. Alles andere bleibt,
  // wie es hier gesichert ist: Ein untergeschobenes „archiviert" oder „versteckt" bliebe sonst nach dem Loslassen
  // stehen (verglichen wird nur Inhalt und Lage) und ginge mit dem nächsten eigenen Speichern zum Server.
  const mass = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 20000;
  const gelesenes = { ...alt, data: d.node.data, position: { x: d.node.position.x, y: d.node.position.y }, ...(mass(d.node.width) ? { width: d.node.width } : {}), ...(mass(d.node.height) ? { height: d.node.height } : {}) } as AppNode;
  const neu = mitAnsichtVon(gelesenes, alt);
  einspielen(boardId, neu, alt);
  const l = liveStaende.get(boardId) ?? new Map<string, AppNode>();
  l.set(neu.id, neu); liveStaende.set(boardId, l);
}
/** Auswahl und Maße gehören dem Gerät: die hiesigen bleiben */
function mitAnsichtVon(node: AppNode, hier: AppNode): AppNode {
  const a = hier as AppNode & { selected?: boolean; measured?: unknown };
  const { selected: _s, dragging: _d, measured: _m, ...rest } = node as AppNode & { selected?: boolean; dragging?: boolean; measured?: unknown };
  return { ...rest, ...(a.selected !== undefined ? { selected: a.selected } : {}), ...(a.measured !== undefined ? { measured: a.measured } : {}) } as AppNode;
}
/** Eine Karte von außen in den Speicher legen — als „abgeleitet": Das ist nicht meine Änderung, sie löst hier kein Speichern aus */
function einspielen(boardId: string, neu: AppNode, alt: AppNode): void {
  const bl = (n: AppNode): unknown => (n.data as { blocks?: unknown }).blocks;
  const notiz = neu.type === 'note' && bl(neu) !== bl(alt) && JSON.stringify(bl(neu)) !== JSON.stringify(bl(alt));
  verlaufAbgrenzen(boardId, [neu.id]);   // M365: Rückgängig nimmt danach nur noch Eigenes zurück
  liveEinspielung = true;
  try {
    runDerived(() => ohneLeseschutz(() => useBoard.setState((s) => ({
      boards: s.boards.map((b) => (b.id === boardId ? { ...b, nodes: b.nodes.map((n) => (n.id === neu.id ? neu : n)) } : b)),
    }))));
  } finally { liveEinspielung = false; }
  if (notiz && useBoard.getState().activeId === boardId) window.dispatchEvent(new CustomEvent(NOTIZ_EXTERN, { detail: [neu.id] }));
}
let liveEinspielung = false;
/**
 * Mitgelesene Karten: `originale` = ihr letzter GESICHERTER Stand, `liveStaende` = was hier gerade zu sehen ist.
 * Das Mitlesen ist nur Anzeige: Geschrieben und verglichen wird hier weiter mit dem gesicherten Stand
 * (liveHaken) — der Schreiber sichert seinen Text selbst, über den Server und mit dessen Rechteprüfung. So kann
 * über den Kanal niemand etwas in ein Board schreiben, der es nicht auch über den Server dürfte. Das Mitlesen
 * endet, sobald der gesicherte Stand der Karte ankommt oder man sie selbst bearbeitet; bleibt der gesicherte
 * Stand nach dem Loslassen aus (Verbindung des Schreibers weg), zeigt die Karte wieder den letzten gesicherten —
 * sein Text liegt bei ihm und kommt mit seinem nächsten Abgleich.
 */
const MITLESEN_ENDE_MS = 20_000;
const endeTimer = new Map<string, ReturnType<typeof setTimeout>>();
const originale = new Map<string, Map<string, AppNode>>();
const liveStaende = new Map<string, Map<string, AppNode>>();
function mitschriftVergessen(boardId: string, nodeId: string): void {
  originale.get(boardId)?.delete(nodeId);
  liveStaende.get(boardId)?.delete(nodeId);
}
/**
 * M533: Die eigene Änderung `live → jetzt` auf den gesicherten Stand `orig` übertragen: Was sich hier geändert hat
 * (Felder der Karte, eine Ebene tiefer die Felder ihres Inhalts), kommt aus `jetzt`, alles andere aus `orig` — vor allem
 * der Text, den hier nur das Mitlesen zeigte. Auswahl und Maße gehören dem Gerät.
 */
function aufGesichertem(orig: AppNode, live: AppNode, jetzt: AppNode): AppNode {
  type Satz = Record<string, unknown>;
  const gleich = (x: unknown, y: unknown): boolean => x === y || JSON.stringify(x) === JSON.stringify(y);
  const uebertragen = (O: Satz, L: Satz, J: Satz, ohne: ReadonlySet<string>): Satz => {
    const aus: Satz = { ...O };
    for (const k of new Set([...Object.keys(L), ...Object.keys(J)])) {
      if (ohne.has(k) || gleich(J[k], L[k])) continue;
      if (J[k] === undefined) delete aus[k]; else aus[k] = J[k];
    }
    return aus;
  };
  const karte = uebertragen(orig as unknown as Satz, live as unknown as Satz, jetzt as unknown as Satz, new Set(['data', 'selected', 'dragging', 'measured']));
  karte.data = uebertragen((orig.data ?? {}) as Satz, (live.data ?? {}) as Satz, (jetzt.data ?? {}) as Satz, new Set());
  return mitAnsichtVon(karte as unknown as AppNode, jetzt);
}
const gleicherInhalt = (a: AppNode, b: AppNode): boolean => a === b
  || ((a.data === b.data || JSON.stringify(a.data) === JSON.stringify(b.data)) && a.position.x === b.position.x && a.position.y === b.position.y);
/** Mitlesen ohne gesicherten Stand beenden: zurück zum letzten gesicherten */
function mitschriftBeenden(boardId: string, nodeId: string): void {
  const orig = originale.get(boardId)?.get(nodeId);
  const live = liveStaende.get(boardId)?.get(nodeId);
  mitschriftVergessen(boardId, nodeId);
  if (!orig || !live) return;
  const n = useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((x) => x.id === nodeId);
  if (!n || !gleicherInhalt(n, live) || gleicherInhalt(n, orig)) return;
  einspielen(boardId, mitAnsichtVon(orig, n), n);
}
liveHaken.vor = (b) => {
  const o = originale.get(b.id); const l = liveStaende.get(b.id);
  if (!o?.size || !l) return b;
  let anders = false;
  const nodes = b.nodes.map((n) => { const live = l.get(n.id); const orig = o.get(n.id); if (live && orig && gleicherInhalt(n, live)) { anders = true; return orig; } return n; });
  return anders ? { ...b, nodes } : b;
};
persistHaken.board = (b) => liveHaken.vor(b);   // M388: gespeichert wird der gesicherte Stand, nie das Mitgelesene
liveHaken.nach = (b) => {
  const o = originale.get(b.id); const l = liveStaende.get(b.id);
  if (!o?.size || !l) return b;
  let anders = false;
  const nodes = b.nodes.map((n) => {
    const live = l.get(n.id); const orig = o.get(n.id);
    if (!live || !orig) return n;
    // Der Abgleich hat die Karte nicht angerührt → der Live-Stand bleibt zu sehen
    if (gleicherInhalt(n, orig)) { anders = true; return live; }
    // Neuer gesicherter Stand, der Schreiber ist aber noch dran → das ist der neue gesicherte, zu sehen bleibt live
    if (sperren.get(b.id)?.has(n.id)) { o.set(n.id, n); anders = true; return live; }
    mitschriftVergessen(b.id, n.id);
    return n;
  });
  return anders ? { ...b, nodes } : b;
};

/** Anhänge des Besitzers nachladen, die hier noch fehlen (die Karten zeigen sie, sobald sie liegen) */
async function dateienHolen(board: BoardDoc, dateien: GastDatei[] | undefined): Promise<void> {
  if (!dateien?.length) return;
  // M371: neben den Datei-Karten auch eigene HTML-Tools — ohne ihren Quelltext stünde hier nur eine leere Hülle
  const gebraucht = new Map<string, boolean>();
  for (const k of board.nodes) {
    const a = anhangKarte(k);
    if (a && !(k.data as { dataUrl?: string }).dataUrl) gebraucht.set(k.id, !!a.tool);
  }
  let n = 0;
  for (const d of dateien) {
    const tool = gebraucht.get(d.id);
    if (tool === undefined || !/^https:\/\//.test(d.url)) continue;
    try {
      if (tool) {
        // liegt der Quelltext schon hier und ist es noch derselbe (gleiche Größe), bleibt er
        if (await loadHtml(d.id) && (!d.groesse || (await anhangGroesse(d.id)) === d.groesse)) continue;
      } else if (await loadFile(d.id)) continue;
      const r = await fetch(d.url);
      if (!r.ok) continue;
      const blob = await r.blob();
      if (tool) await saveHtml(d.id, await blob.text());
      else await saveFile(d.id, d.mime && blob.type !== d.mime ? new Blob([blob], { type: d.mime }) : blob);
      n += 1;
    } catch { /* eine klemmende Datei hält die anderen nicht auf */ }
  }
  if (n > 0) window.dispatchEvent(new CustomEvent('pixinotes:dateien-da'));
}

/** Der Link gilt nicht mehr (widerrufen oder „ohne Konto" aus): Das Board bleibt als eigene Kopie */
function beendet(boardId: string): void {
  const m = lesen();
  if (!m[boardId]) return;
  delete m[boardId];
  schreiben(m);
  setzeGruppe(boardId, null);
  kanalSchliessen(boardId);
  basisWeg(boardId);
  ohneLeseschutz(() => useBoard.setState((s) => ({ boards: s.boards.map((b) => (b.id === boardId ? alsKopie(b) : b)) })));
  flushPersist();
  useBoard.getState().showToast('Der Link zu diesem Board wurde beendet – es bleibt als eigene Kopie bei dir.', false, 8000);
}

/**
 * Einen fremden Stand in das hiesige Board einarbeiten (dreiwegig, kartenweise). Liefert das Ergebnis mit den
 * Maßen des fremden Stands — zum Vergleich „ist hier etwas, das der Server noch nicht hat?" — oder null, wenn
 * es das Board hier nicht (mehr) als gemeinsames gibt.
 */
function mischen(boardId: string, basis: BoardDoc | undefined, fremd: BoardDoc): BoardDoc | null {
  const st = useBoard.getState();
  const lokal = st.boards.find((b) => b.id === boardId);
  if (!lokal || !lokal.gastLink) return null;
  // Verglichen wird mit den Maßen des letzten gemeinsamen Stands (siehe Kopf der Datei)
  const lokalV = mitMassenVon(liveHaken.vor(lokal), basis);
  const erg = dreiWegeMerge(basis ? { boards: [basis], spaces: [] } : null, { boards: [lokalV], spaces: [] }, { boards: [fremd], spaces: [] });
  const neu = erg.boards.find((b) => b.id === boardId) ?? fremd;
  // In den Speicher mit den HIESIGEN Maßen — sonst blitzte jede Karte kurz weg, bis sie neu gemessen ist;
  // Karten, die gerade ein anderer schreibt, behalten dessen Live-Stand (liveHaken.nach)
  const fuerHier = liveHaken.nach(mitMassenVon(neu, lokal));
  if (kern(fuerHier) !== kern(lokal) || fuerHier.geteiltRolle !== lokal.geteiltRolle) {
    ohneLeseschutz(() => st.importSync(st.boards.map((b) => (b.id === boardId ? fuerHier : b)), st.spaces, st.activeId, { geaendert: [boardId] }));
    flushBald();   // der neue Stand soll einen Absturz oder ein schnelles Schließen überstehen
    if (erg.bericht.konflikte) st.showToast(`Abgeglichen: ${berichtAlsSatz(erg.bericht)}.`, false, 6000);
  }
  return mitMassenVon(neu, fremd);
}

/** Server-Stand holen und einarbeiten; schreibt danach, wenn hier Eigenes dazukam */
async function holen(boardId: string, vorSchreiben = false): Promise<void> {
  const e = lesen()[boardId];
  if (!e) return;
  const st0 = useBoard.getState();
  if (!st0.boards.some((b) => b.id === boardId)) { beendetStill(boardId); return; }
  // Mitten im Tippen auf genau diesem Board: gleich noch einmal (der Editor liest seinen Text nur beim Aufbau).
  // M533: Nicht vor dem eigenen Schreiben — die Tipp-Pause ist dann schon vorbei, und warten hieße, den älteren Stand
  // zu schreiben. Eine Notiz unter dem Cursor übernimmt den Text an Ort und Stelle (NOTIZ_EXTERN, M364).
  if (!vorSchreiben && st0.activeId === boardId && Date.now() - letzteAenderung < 1500) { setTimeout(() => void abgleichen(boardId), 1600); return; }
  let g: Gelesen | null;
  const angefragt = performance.now();
  try { g = await rpc<Gelesen | null>('gast_lesen', { p_token: e.token }); } catch { return; }
  if (!g) { beendet(boardId); return; }
  let fremd: BoardDoc;
  // M388: Der Stand vom Server wird geprüft; seine Kennung ist die des Boards, das hier abgeglichen wird
  try {
    let roh: unknown = JSON.parse(g.inhalt);
    // M538: Verweise einer älteren App-Fassung erst durch die Bilder dieses Geräts ersetzen (sonst würde das Bild leer)
    if (g.inhalt.includes('"pixinotes-ablage:')) roh = (await import('../store/ablageIdb').then((a) => a.verweiseReparieren({ boards: [roh as BoardDoc] }), () => ({ boards: [roh as BoardDoc] }))).boards[0];
    roh = await gastEinsetzen(roh, boardId, g.dateien);   // M611
    const b = boardVonAussen(roh, boardId); if (!b) return; fremd = gezeichnet(b, g, e.token);
  } catch { return; }
  if (!tabellenMischen.f) await import('./tabellenUmbau').catch(() => null);   // M528: Tabellen nach Umbau-Protokoll mischen
  const basis = await basisLesen(boardId);
  const st = useBoard.getState();
  const lokal = st.boards.find((b) => b.id === boardId);
  // Kein Board oder eines, das hier nicht (mehr) als gemeinsames liegt: nichts abgleichen — eine eigene Kopie
  // darf nie von selbst auf den Server des Besitzers wandern. Der Link lässt sich jederzeit neu öffnen.
  if (!lokal || !lokal.gastLink) { beendetStill(boardId); return; }
  const neu = mischen(boardId, basis, fremd) ?? fremd;
  {
    const k = kette(boardId);
    // M617: Was während des Lesens über den Kanal kam, steckt vielleicht noch nicht im gelesenen Stand — es bleibt und wird
    // gleich angehängt. Vorher ging es hier verloren, bis zum nächsten Kontrollblick (~20 s).
    for (const v of [...k.wartend.keys()]) if (v <= g.version) k.wartend.delete(v);
    k.ohneVersion = k.ohneVersion.filter((x) => x.am >= angefragt);
    k.hinterherSeit = 0; k.spruenge = 0; k.abgleichAm = Date.now();
    if (k.wartend.size || k.ohneVersion.length) laufBald(boardId);
  }
  basisSetzen(boardId, fremd);
  const m = lesen();
  if (m[boardId]) { m[boardId] = { ...m[boardId], version: g.version, rolle: g.rolle, recht: rechtAus(g.optionen), ...(g.kanal ? { kanal: g.kanal } : {}) }; schreiben(m); }
  setzeGruppe(boardId, { ich: meineKennung(true), recht: rechtAus(g.optionen), gast: true });
  void dateienHolen(fremd, g.dateien);
  // Hier ist etwas dazugekommen, das der Server noch nicht hat → hinaus (vor dem Schreiben schreibt das Schreiben selbst)
  if (!vorSchreiben && g.rolle === 'bearbeiten' && kern(neu) !== kern(fremd)) await hinaus(boardId);
}
/** Bis zu welcher Version kennt dieses Gerät den Stand (eingearbeitet oder selbst geschrieben)? */
const bekannteVersion = (boardId: string): number => {
  let v = lesen()[boardId]?.version ?? -1;
  for (const g of kette(boardId).wartend.values()) if (g.eigen && g.v > v) v = g.v;
  return v;
};
/**
 * M533: Vor dem Schreiben einer Karte, die eben noch ein anderer in der Hand hatte, nachsehen, ob er inzwischen
 * gespeichert hat — und das erst einarbeiten. Geschrieben wird je Karte als Ganzes (gast_aendern ersetzt sie): Ohne
 * diesen Blick ersetzte ein Punkt, den man gleich nach dem Loslassen vergab, den eben gespeicherten Text des anderen
 * durch den, den dieses Gerät noch kannte — sein Speichern war schon auf dem Server, aber hier noch unterwegs.
 * Wie M524 beim Konto (Mini-Abruf vor board_aendern): Es bleibt das Fenster einer Anfrage.
 *   'gleich' — nichts Neues; 'neu' — eingearbeitet, der Schritt ist neu zu berechnen
 */
async function vorSchreibenNachsehen(boardId: string, token: string): Promise<{ art: 'gleich' | 'neu'; version?: number }> {
  let s: { version: number } | null;
  try { s = await rpc<{ version: number } | null>('gast_stand', { p_token: token }); } catch { return { art: 'gleich' }; }
  if (!s) return { art: 'gleich' };
  const sv = Number(s.version);
  if (!Number.isFinite(sv)) return { art: 'gleich' };
  if (!(sv > bekannteVersion(boardId))) return { art: 'gleich', version: sv };
  await kettenLauf(boardId);                  // kam es schon über den Kanal?
  if (sv <= bekannteVersion(boardId)) return { art: 'neu', version: sv };
  await holen(boardId, true);                // sonst den ganzen Stand (einmal — kein Warten auf Ruhe)
  return { art: 'neu', version: sv };
}
/** Wie oft hintereinander ein Schreiben an der Vorbedingung scheiterte (je Board) */
const vorbedingungVersuche = new Map<string, number>();
/** Board lokal nicht mehr da (gelöscht): Eintrag still entfernen */
function beendetStill(boardId: string): void {
  setzeGruppe(boardId, null);
  const m = lesen();
  if (m[boardId]) { delete m[boardId]; schreiben(m); }
  kanalSchliessen(boardId);
}

/** Eigene Änderungen zum Server; bei einem fremden Stand dazwischen erst einarbeiten */
// ---------- M366: Änderungen kartenweise, Versionen als Kette ----------
// Jede Änderung auf dem Server hat eine Nummer und nennt ihre Vorgängerin (`v`, `vor`). Das Gerät hält fest, bis
// zu welcher Nummer sein letzter gemeinsamer Stand (die Basis) reicht, und hängt an, was lückenlos anschließt —
// die eigenen Änderungen (aus der Antwort des Servers) wie die der anderen (aus dem Live-Kanal). Kommt etwas
// außer der Reihe, wartet es kurz auf das fehlende Glied; bleibt die Lücke, holt ein voller Abgleich den Stand.
interface Glied { v: number; vor: number; p?: Patch; eigen?: boolean }
interface Kette {
  wartend: Map<number, Glied>; ohneVersion: { p: Patch; am: number }[]; hinterherSeit: number; blickAm: number;
  /** Änderungen ohne Nummer, die seit dem letzten vollen Abgleich gezeigt wurden (Geräte mit Konto schreiben das
   *  ganze Board und kennen die Nummer nicht). So viele Nummern darf die Kette überspringen. */
  spruenge: number;
  /** wann zuletzt voll abgeglichen wurde — die Kontrolle „stimmt noch alles?" läuft bei vielen Teilnehmern seltener */
  abgleichAm: number;
  laufTimer?: ReturnType<typeof setTimeout>; holTimer?: ReturnType<typeof setTimeout> }
const ketten = new Map<string, Kette>();
function kette(boardId: string): Kette {
  let k = ketten.get(boardId);
  if (!k) { k = { wartend: new Map(), ohneVersion: [], hinterherSeit: 0, blickAm: 0, spruenge: 0, abgleichAm: 0 }; ketten.set(boardId, k); }
  return k;
}
/** Der Server kennt gast_aendern nicht (ältere Einrichtung) → wie bisher das ganze Board schreiben */
let ohnePatch = false;
/** Voller Abgleich, bald — gestreut (viele Geräte) und zusammengefasst (mehrere Anlässe) */
function abgleichBald(boardId: string, mindestensMs = 200): void {
  const k = kette(boardId);
  if (k.holTimer) return;
  k.holTimer = setTimeout(() => { k.holTimer = undefined; void abgleichen(boardId); }, mindestensMs + streuung(boardId, 40));
}
/** Was aus dem Kanal oder vom eigenen Schreiben ansteht, an die Basis hängen und Fremdes ins Board einarbeiten */
async function kettenLauf(boardId: string): Promise<void> {
  const k = kette(boardId);
  const e = lesen()[boardId];
  if (!e) { k.wartend.clear(); k.ohneVersion.length = 0; return; }
  const basisAlt = await basisLesen(boardId);
  if (!basisAlt) { abgleichBald(boardId); return; }
  let basis = basisAlt; let version = e.version; let fremdes = false; let zuGross = false;
  // Änderungen ohne Nummer (von Geräten mit Konto): gleich zeigen; die Kette darf entsprechend viele Nummern überspringen
  for (const { p } of k.ohneVersion.splice(0)) { basis = patchAnwenden(basis, p); fremdes = true; k.spruenge += 1; }
  for (;;) {
    let g: Glied | undefined;
    for (const x of k.wartend.values()) if (x.vor === version) { g = x; break; }
    if (!g && k.spruenge > 0) {
      // das nächste Glied schließt nicht an — liegen genau die gezeigten nummernlosen Änderungen dazwischen?
      for (const x of k.wartend.values()) if (x.vor > version && x.vor - version <= k.spruenge && (!g || x.vor < g.vor)) g = x;
      if (g) { k.spruenge -= g.vor - version; version = g.vor; }
    }
    if (!g) break;
    if (!g.p) { zuGross = true; break; }   // die Änderung war zu groß für den Kanal → der Abgleich holt sie
    k.wartend.delete(g.v);
    basis = patchAnwenden(basis, g.p); version = g.v;
    if (!g.eigen) fremdes = true;
  }
  for (const v of [...k.wartend.keys()]) if (v <= version) k.wartend.delete(v);
  if (basis !== basisAlt) {
    const neu = fremdes ? mischen(boardId, basisAlt, basis) : null;
    basisSetzen(boardId, basis);
    if (version !== e.version) { const m = lesen(); if (m[boardId]) { m[boardId] = { ...m[boardId], version }; schreiben(m); } }
    // Beim Einarbeiten kann Eigenes übrig bleiben (zwei haben dasselbe Gespräch ergänzt) → nachreichen
    if (neu && e.rolle === 'bearbeiten' && kern(neu) !== kern(basis)) schreibenBald(boardId);
  }
  if (zuGross || k.wartend.size) abgleichBald(boardId, zuGross ? 200 : 1500);
}
function laufBald(boardId: string): void {
  const k = kette(boardId);
  if (k.laufTimer) return;
  // kurz sammeln: Kommen zehn Änderungen in einem Augenblick, wird das Board einmal aufgefrischt, nicht zehnmal
  k.laufTimer = setTimeout(() => { k.laufTimer = undefined; void exklusiv(boardId, () => kettenLauf(boardId)); }, 90);
}
/** Eine Änderung eines anderen aus dem Live-Kanal */
function deltaEmpfangen(boardId: string, inhalt: unknown, sonst: () => void): void {
  const d = inhalt as { v?: unknown; vor?: unknown; p?: unknown } | undefined;
  const p = istPatch(d?.p) ? patchSaeubern(d.p) : undefined;
  const e = lesen()[boardId];
  if (!e) { deltaFuerKonto(boardId, sonst); return; }
  const k = kette(boardId);
  if (typeof d?.v === 'number' && typeof d.vor === 'number') {
    if (d.v > e.version) k.wartend.set(d.v, { v: d.v, vor: d.vor, ...(p ? { p } : {}) });
  } else if (p) k.ohneVersion.push({ p, am: performance.now() });
  else { abgleichBald(boardId); return; }
  laufBald(boardId);
}

/**
 * M388: Ein Schreiben, das am Netz scheiterte (oder an einem vorübergehenden Fehler des Servers), wird wiederholt
 * — erst nach 2 s, dann seltener, höchstens jede Minute. Vorher blieb die letzte Änderung eines Gasts einfach
 * liegen, bis er noch etwas änderte: Die anderen sahen sie nie, und er erfuhr es nicht.
 */
const netzVersuche = new Map<string, number>();
function nochmalBald(boardId: string): void {
  const n = (netzVersuche.get(boardId) ?? 0) + 1;
  netzVersuche.set(boardId, n);
  setTimeout(() => { if (lesen()[boardId]) schreibenBald(boardId); }, Math.min(60_000, 2000 * 2 ** Math.min(n - 1, 5)));
}

/** Eigene Änderungen zum Server: nur, was sich geändert hat (M366) */
async function hinaus(boardId: string, nachgesehen?: { version?: number }): Promise<void> {
  if (ohnePatch) { await hinausGanz(boardId); return; }
  const e = lesen()[boardId];
  if (!e || e.rolle !== 'bearbeiten') return;
  const lokal = useBoard.getState().boards.find((b) => b.id === boardId);
  if (!lokal) return;
  const basis = await basisLesen(boardId);
  if (!basis) { await holen(boardId); return; }
  // Was schon unterwegs oder bestätigt, aber noch nicht in der Basis ist, zählt als geschrieben
  const k = kette(boardId);
  let stand = basis;
  for (const g of [...k.wartend.values()].sort((a, b) => a.v - b.v)) if (g.eigen && g.p) stand = patchAnwenden(stand, g.p);
  const zuSchreiben = ohneAuswahl(rein(mitMassenVon(liveHaken.vor(lokal), basis)));
  const p = patchAus(ohneAuswahl(rein(stand)), zuSchreiben);
  if (!p) return;
  // M533: Eine Karte, die eben noch ein anderer in der Hand hatte → erst nachsehen, ob er inzwischen gespeichert hat
  const riskant = (p.nodes?.set ?? []).some((n) => fremdFrisch(boardId, n.id));
  let wenn = nachgesehen?.version;
  if (riskant && !nachgesehen) {
    const r = await vorSchreibenNachsehen(boardId, e.token);
    // eingearbeitet ist mindestens bis zur gesehenen Version (holen kann schon Neueres gebracht haben)
    if (r.art === 'neu') { await hinaus(boardId, { version: r.version === undefined ? undefined : Math.max(r.version, bekannteVersion(boardId)) }); return; }
    wenn = r.version;
  }
  // M538: … und der Server schreibt nur, wenn das Board noch auf diesem Stand ist (Vorbedingung). Speichert der andere
  // genau zwischen Blick und Schreiben, ersetzte die ganze Karte sonst seinen neuen Text. Nur bei solchen Karten: In
  // großen Gruppen scheiterten sonst die meisten Schritte an Änderungen anderer an anderen Karten (M366).
  // Die Vorbedingung steht im Patch (`wenn: { version }`, Migration 20261125120000_gast_aendern_vorbedingung.sql),
  // nicht in einem eigenen Parameter: Ein Server ohne die Migration lässt den Schlüssel liegen und schreibt wie bisher
  // (derselbe Aufruf, kein 404) — dann bleibt es beim Blick davor (M533, das Fenster einer Anfrage).
  const mitWenn = riskant && wenn !== undefined;
  try {
    // `wenn` reist nur zum Server, nicht in den Kanal (`p` bleibt der reine Patch)
    // M611: zum Server mit Verweisen (`sende`); Kanal und Kette behalten den Patch in Store-Form (`p`)
    const sende = gastSchlank(p, boardId);
    const r = await rpc<{ version: number; vor: number; geprueft?: boolean }>('gast_aendern', { p_token: e.token, p_patch: mitWenn ? { ...sende, wenn: { version: wenn } } : sende });
    vorbedingungVersuche.delete(boardId);
    const v = Number(r.version); const vor = Number(r.vor);
    kanaele.get(boardId)?.senden('delta', JSON.stringify(p).length <= DELTA_MAX_ZEICHEN ? { v, vor, p } : { v, vor });
    k.wartend.set(v, { v, vor, p, eigen: true });
    netzVersuche.delete(boardId);
    await kettenLauf(boardId);
  } catch (f) {
    const art = f instanceof GastFehler ? f.art : 'netz';
    // Der Server kennt die Funktion nicht (oder lässt Unangemeldete nicht heran): der bisherige Weg
    if (art === 'fehlt' || art === 'abgelehnt') { ohnePatch = true; await hinausGanz(boardId); return; }
    // M538: Der andere hat zwischen Blick und Schreiben gespeichert → neu nachsehen, je Feld einarbeiten (M524), neu
    // berechnen und noch einmal. Nie ohne Vorbedingung über seinen Stand hinweg: nach drei Versuchen später wieder.
    if (art === 'vorbedingung') {
      const n = (vorbedingungVersuche.get(boardId) ?? 0) + 1;
      vorbedingungVersuche.set(boardId, n);
      if (n <= 3) { await hinaus(boardId); return; }
      vorbedingungVersuche.delete(boardId);
      nochmalBald(boardId);
      return;
    }
    if (art === 'keine-freigabe') { await holen(boardId); return; }   // Rolle geändert oder Link beendet — der Blick klärt es
    if (art === 'nicht-erlaubt') { await serverGilt(boardId); return; }
    nochmalBald(boardId);
  }
}

/** Das ganze Board schreiben, mit Vorbedingung (M364) — für Server ohne gast_aendern */
async function hinausGanz(boardId: string, versuch = 0): Promise<void> {
  const e = lesen()[boardId];
  if (!e || e.rolle !== 'bearbeiten') return;
  const lokal = useBoard.getState().boards.find((b) => b.id === boardId);
  if (!lokal) return;
  const basis = await basisLesen(boardId);
  const zuSchreiben = mitMassenVon(liveHaken.vor(lokal), basis);
  const text = kern(zuSchreiben);
  if (basis && text === kern(basis)) return;
  try {
    // M611: der Inhalt mit Verweisen; der Stempel gilt weiter der Store-Form
    const sende = inhalteModul?.hatGrosses(zuSchreiben) ? JSON.stringify(gastSchlank(JSON.parse(text) as unknown, boardId)) : text;
    const v = await rpc<number | string>('gast_schreiben', { p_token: e.token, p_inhalt: sende, p_stempel: stempel(text), p_wenn_version: e.version });
    const m = lesen();
    if (m[boardId]) { m[boardId] = { ...m[boardId], version: Number(v) }; schreiben(m); }
    basisSetzen(boardId, ohneAuswahl(zuSchreiben));
    netzVersuche.delete(boardId);
    kanaele.get(boardId)?.senden('stand', { v: Number(v) });
  } catch (f) {
    const art = f instanceof GastFehler ? f.art : 'netz';
    if (art === 'vorbedingung' && versuch < 3) { await holen(boardId); return; }
    if (art === 'keine-freigabe') { await holen(boardId); return; }   // Rolle geändert oder Link beendet — der Blick klärt es
    if (art === 'nicht-erlaubt') { await serverGilt(boardId); return; }
    nochmalBald(boardId);
  }
}

/**
 * M365: Der Server hat das Schreiben abgelehnt, weil es gegen die Rechte der Gäste verstößt (das Gerät hält sie
 * sonst selbst ein — etwa wenn der Besitzer sie gerade enger gestellt hat). Dann gilt der Stand des Servers;
 * eigene, erlaubte Änderungen aus diesem Augenblick muss man noch einmal machen.
 */
async function serverGilt(boardId: string): Promise<void> {
  const e = lesen()[boardId];
  if (!e) return;
  let g: Gelesen | null;
  try { g = await rpc<Gelesen | null>('gast_lesen', { p_token: e.token }); } catch { return; }
  if (!g) { beendet(boardId); return; }
  let fremd: BoardDoc;
  try { const b = boardVonAussen(await gastEinsetzen(JSON.parse(g.inhalt), boardId, g.dateien), boardId); if (!b) return; fremd = gezeichnet(b, g, e.token); } catch { return; }
  const st = useBoard.getState();
  const lokal = st.boards.find((b) => b.id === boardId);
  if (!lokal) return;
  ohneLeseschutz(() => st.importSync(st.boards.map((b) => (b.id === boardId ? mitMassenVon(fremd, lokal) : b)), st.spaces, st.activeId, { geaendert: [boardId] }));
  flushPersist();
  basisSetzen(boardId, fremd);
  const m = lesen();
  if (m[boardId]) { m[boardId] = { ...m[boardId], version: g.version, rolle: g.rolle, recht: rechtAus(g.optionen) }; schreiben(m); }
  setzeGruppe(boardId, { ich: meineKennung(true), recht: rechtAus(g.optionen), gast: true });
  st.showToast('Der Besitzer hat festgelegt, was Gäste ändern dürfen – deine letzte Änderung wurde nicht übernommen.', false, 8000);
}
const abgleichen = (boardId: string): Promise<void> => exklusiv(boardId, () => holen(boardId));
/**
 * Bald schreiben. Wer gerade tippt, schreibt nach einer Tipp-Pause (die anderen lesen ohnehin live mit); alles
 * andere — Karte angelegt, verschoben, gelöscht — geht fast sofort hinaus. Je mehr Leute im Board sind, desto
 * länger die Pausen: So bleibt die Zahl der Schreibvorgänge je Sekunde überschaubar.
 */
const schreibenBald = (boardId: string): void => {
  clearTimeout(schreibTimer.get(boardId));
  const n = groesse(boardId);
  const el = document.activeElement as HTMLElement | null;
  const tippt = !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName)) && !!el.closest('.react-flow__node');
  const pause = tippt ? (n <= 8 ? 800 : n <= 25 ? 1200 : 1600) : (n <= 25 ? 250 : 450);
  schreibTimer.set(boardId, setTimeout(() => void exklusiv(boardId, () => hinaus(boardId)), pause));
};

/** Hat sich drüben etwas getan? (billiger Blick — nur Version und Rolle) */
async function blick(boardId: string): Promise<void> {
  const e = lesen()[boardId];
  if (!e) return;
  let s: { version: number; rolle: Rolle; optionen?: Optionen } | null;
  try { s = await rpc<{ version: number; rolle: Rolle; optionen?: Optionen } | null>('gast_stand', { p_token: e.token }); } catch { return; }
  if (!s) { beendet(boardId); return; }
  if (rechtAus(s.optionen) !== (e.recht ?? 'alles')) {
    // Der Besitzer hat die Rechte umgestellt — gilt sofort
    const m = lesen();
    if (m[boardId]) { m[boardId] = { ...m[boardId], recht: rechtAus(s.optionen) }; schreiben(m); }
    setzeGruppe(boardId, { ich: meineKennung(true), recht: rechtAus(s.optionen), gast: true });
    window.dispatchEvent(new CustomEvent(TEILNEHMER_EREIGNIS, { detail: boardId }));
  }
  if (s.rolle !== e.rolle) { await abgleichen(boardId); return; }
  const k = kette(boardId);
  const sv = Number(s.version);
  const hier = lesen()[boardId]?.version ?? e.version;
  if (sv === hier) { k.hinterherSeit = 0; return; }
  // Der Server ist weiter. Mit Live-Kanal sind die Änderungen meist schon unterwegs — geholt wird erst, wenn der
  // Rückstand anhält (eine Nachricht ging verloren, oder jemand hat ohne Kanal geschrieben).
  if (liveVerbunden(boardId) && sv > hier) {
    // Der Rückstand ist genau das, was als nummernlose Änderung schon gezeigt wurde → nur noch die Kontrolle,
    // und die bei vielen Teilnehmern selten (sonst lüden nach jeder Änderung des Besitzers alle das ganze Board)
    const n = groesse(boardId);
    if (sv - hier <= k.spruenge && Date.now() - k.abgleichAm < (n <= 8 ? 8_000 : n <= 25 ? 20_000 : 45_000)) return;
    if (!k.hinterherSeit) { k.hinterherSeit = Date.now(); setTimeout(() => void blick(boardId), 2600); return; }
    if (Date.now() - k.hinterherSeit < 2000) return;
  }
  k.hinterherSeit = 0;
  abgleichBald(boardId, 0);
}

function gastBoardStarten(boardId: string, kanalName: string): void {
  kanalOeffnen(boardId, kanalName, () => abgleichBald(boardId));
}

// ---------- Mit Konto: Kanäle der geteilten Boards (Besitzer und Gäste mit Konto) ----------
interface EigenerLink { token: string; board_id: string; ohne_konto?: boolean; dateien?: GastDatei[]; optionen?: Optionen }
const kontoKanal = new Map<string, string>();   // boardId → Besitzer (Kanäle, die über das Konto laufen)
let kontoLauf = 0;
/**
 * Für jedes geteilte Board des angemeldeten Kontos den Live-Kanal öffnen: eigene Boards mit Einladungslink oder
 * Freigabe, und Boards anderer, die für dieses Konto freigegeben sind. Den Kanalnamen gibt der Server nur dem,
 * der das Board lesen darf (board_kanal). Abgeglichen wird weiter über das Konto — der Kanal stößt nur früher an.
 */
export async function kontoKanaele(): Promise<void> {
  const s = loadKonto();
  if (s?.anbieter !== 'supabase' || !s.userId) {
    for (const id of kontoKanal.keys()) kanalSchliessen(id);
    kontoKanal.clear(); eigeneLinksSetzen([]);
    return;
  }
  kontoLauf += 1;
  const lauf = kontoLauf;
  const basisUrl = `${s.url ?? ''}/rest/v1`;
  const uid = encodeURIComponent(s.userId);
  try {
    const [rl, rf] = await Promise.all([
      kontoAnfrage(`${basisUrl}/board_einladungen?select=*&besitzer=eq.${uid}`, { cache: 'no-store' }),
      kontoAnfrage(`${basisUrl}/board_freigaben?select=board_id&besitzer=eq.${uid}`, { cache: 'no-store' }),
    ]);
    if (lauf !== kontoLauf) return;
    if (rl.ok) {
      const vorher = JSON.stringify(eigeneLinks().map((l) => [l.token, l.board_id, !!l.ohne_konto]));
      eigeneLinksSetzen((await rl.json()) as EigenerLink[]);
      if (vorher !== JSON.stringify(eigeneLinks().map((l) => [l.token, l.board_id, !!l.ohne_konto]))) window.dispatchEvent(new CustomEvent(EINLADUNG_EREIGNIS));
    }
    const st = useBoard.getState();
    const eigen = (id: string): boolean => st.boards.some((b) => b.id === id && !b.geteiltVon);
    const ziel = new Map<string, string>();
    for (const l of eigeneLinks() as EigenerLink[]) if (eigen(l.board_id)) ziel.set(l.board_id, s.userId);
    if (rf.ok) for (const f of (await rf.json()) as Array<{ board_id: string }>) if (eigen(f.board_id)) ziel.set(f.board_id, s.userId);
    for (const b of st.boards) if (b.geteiltVon && !b.gastLink) ziel.set(b.id, b.geteiltVon);
    for (const id of [...kontoKanal.keys()]) if (ziel.get(id) !== kontoKanal.get(id)) { kanalSchliessen(id); kontoKanal.delete(id); letzterStand.delete(id); setzeGruppe(id, null); }
    for (const [id, besitzer] of ziel) {
      // M365: Der Besitzer darf immer alles; Gäste mit Konto erfahren die Rechte unten mit dem Kanal
      if (besitzer === s.userId) setzeGruppe(id, { ich: meineKennung(false), recht: 'alles', gast: false });
      if ((kontoKanal.has(id) || kanaele.has(id)) && (besitzer === s.userId || !rechteNeu.has(id))) continue;
      const res = await kontoAnfrage(`${basisUrl}/rpc/board_kanal`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_besitzer: besitzer, p_board_id: id }) });
      if (lauf !== kontoLauf) return;
      if (!res.ok) continue;   // 404: Der Server kennt Live-Kanäle noch nicht — dann bleibt es beim Abgleich
      const antwort = (await res.json()) as { kanal?: unknown; optionen?: Optionen } | null;
      const name = antwort?.kanal;
      rechteNeu.delete(id);
      if (besitzer !== s.userId) setzeGruppe(id, { ich: meineKennung(false), recht: rechtAus(antwort?.optionen), gast: true });
      if (typeof name !== 'string' || !name || kanaele.has(id)) continue;
      kontoKanal.set(id, besitzer);
      const jetzt = kontoStand(id);
      if (jetzt) letzterStand.set(id, jetzt);
      kanalOeffnen(id, name, () => kontoPruefenBald(id));
    }
    freigabenDateien.am = 0;      // Freigaben können sich geändert haben: neu fragen
    void anhaengeFreigeben();
    fremdAnhaengeBald(true, 400);
  } catch { /* ohne Netz: beim nächsten Mal */ }
}
// ---------- M366: Änderungen sofort zeigen und weitergeben — für Geräte mit Konto ----------
// Der Abgleich dieser Geräte läuft über das Konto (lib/kontoSync.ts) und bleibt die Wahrheit. Damit bei vielen
// Teilnehmern trotzdem alles sofort sichtbar ist: (1) Was über den Kanal hereinkommt, wird gleich ins Board
// gelegt — der Konto-Abgleich folgt gebündelt und findet dann nichts Neues mehr. (2) Nach jedem eigenen Schreiben
// geht die Änderung (nicht nur ein „hat sich geändert") in den Kanal; die Gäste zeigen sie, ohne das Board neu
// zu laden.
const letzterStand = new Map<string, BoardDoc>();   // boardId → zuletzt geschriebener bzw. gezeigter Stand
/** Ohne Auswahl und ohne Maße: Die misst jedes Gerät selbst — neu gemessene Karten sind keine Änderung */
const ohneMass = new WeakMap<object, AppNode>();
const kontoStand = (boardId: string): BoardDoc | undefined => kontoStandVon(useBoard.getState().boards.find((x) => x.id === boardId));
const kontoStandVon = (b: BoardDoc | undefined): BoardDoc | undefined => {
  if (!b) return undefined;
  const c = ohneAuswahl(rein(liveHaken.vor(b)));
  return {
    ...c,
    nodes: c.nodes.map((n) => {
      if ((n as Mass).measured === undefined) return n;
      let o = ohneMass.get(n);
      if (!o) { const { measured: _m, ...rest } = n as Mass; o = rest as AppNode; ohneMass.set(n, o); }
      return o;
    }),
  };
};
/**
 * Der Konto-Abgleich hat etwas von außen gebracht: Das gilt als „den anderen bekannt" — aber NUR das. Was hier
 * gerade selbst geändert und noch nicht geschrieben wurde, steckt im selben Stand; nähme man ihn als Ganzes als
 * bekannt, ginge die eigene Änderung nach dem Schreiben nie in den Kanal (die Gäste sähen sie erst beim nächsten
 * Kontrollblick, eine Viertelminute später).
 *
 * Was „selbst geändert" heißt, wird mitgeschrieben (eigenOffen): jede Änderung eines Menschen an diesem Gerät
 * seit dem letzten Schreiben — NICHT, was das Programm von selbst nachzieht (Kartenhöhen der Auto-Größe) oder
 * was von außen kam. Ein bloßer Vergleich „Stand vorher ≠ zuletzt bekannter" reicht nicht: Er hielte auch das
 * Nachgezogene für Eigenes und gäbe es als Änderung ohne Nummer in den Kanal — und die bringt bei den Gästen die
 * Erkennung verlorener Nachrichten durcheinander (m366 E).
 *   alt = zuletzt bekannter Stand · neu = Stand nach dem Abgleich · offen = Kennungen mit eigener, offener Änderung
 */
const eigenOffen = new Map<string, Map<string, number>>();     // boardId → „n:<Karte>", „e:<Kante>", „d:<Strich>", „c:<Kommentar>" → wann (M617)
const ohneAnsicht = (x: unknown): string => {
  const { selected: _s, dragging: _d, measured: _m, ...rest } = x as Record<string, unknown>;
  return JSON.stringify(rest);
};
/** Ein Mensch hat hier etwas geändert: merken, was */
function eigenesMerken(boardId: string, vor: BoardDoc, neu: BoardDoc): void {
  let offen = eigenOffen.get(boardId);
  const wann = performance.now();
  const liste = <T extends { id: string }>(a: T[] | undefined, n: T[] | undefined, art: string): void => {
    if (a === n) return;
    const mA = new Map((a ?? []).map((x) => [x.id, x]));
    for (const x of n ?? []) {
      const y = mA.get(x.id); mA.delete(x.id);
      if (y === x || (y && ohneAnsicht(x) === ohneAnsicht(y))) continue;     // nur ausgewählt, gemessen, gezogen: keine Änderung
      if (!offen) { offen = new Map(); eigenOffen.set(boardId, offen); }
      offen.set(art + x.id, wann);
    }
    for (const id of mA.keys()) { if (!offen) { offen = new Map(); eigenOffen.set(boardId, offen); } offen.set(art + id, wann); }   // gelöscht
  };
  liste(vor.nodes, neu.nodes, 'n:'); liste(vor.edges, neu.edges, 'e:'); liste(vor.drawings, neu.drawings, 'd:'); liste(vor.comments, neu.comments, 'c:');
}
function fremdesAlsBekannt(alt: BoardDoc, neu: BoardDoc, offen: ReadonlyMap<string, number> | undefined): BoardDoc {
  if (!offen?.size) return neu;
  const liste = <T extends { id: string }>(a: T[] | undefined, n: T[] | undefined, art: string): T[] => {
    const mA = new Map((a ?? []).map((x) => [x.id, x]));
    const aus: T[] = []; const gesehen = new Set<string>();
    for (const x of n ?? []) {
      gesehen.add(x.id);
      if (!offen.has(art + x.id)) { aus.push(x); continue; }     // nichts Eigenes offen → der neue Stand ist bekannt
      const xa = mA.get(x.id);
      if (xa) aus.push(xa);                                        // Eigenes offen → der zuletzt bekannte bleibt
      // (hier neu angelegt und noch nicht geschrieben: fehlt weiter)
    }
    // hier gelöscht, aber noch nicht geschrieben: bleibt als bekannt stehen, bis das Löschen hinausgeht
    for (const [id, xa] of mA) if (!gesehen.has(id) && offen.has(art + id)) aus.push(xa);
    return aus;
  };
  return { ...neu, nodes: liste(alt.nodes, neu.nodes, 'n:'), edges: liste(alt.edges, neu.edges, 'e:'),
    ...(neu.drawings || alt.drawings ? { drawings: liste(alt.drawings, neu.drawings, 'd:') } : {}),
    ...(neu.comments || alt.comments ? { comments: liste(alt.comments, neu.comments, 'c:') } : {}) };
}
let kontoPruefTimer: ReturnType<typeof setTimeout> | undefined;
/** Das Konto prüfen — gebündelt und gestreut (nicht je Nachricht) */
function kontoPruefenBald(boardId: string): void {
  if (kontoPruefTimer) return;
  kontoPruefTimer = setTimeout(() => { kontoPruefTimer = undefined; void checkKontoRemote(true).catch(() => null); }, 500 + streuung(boardId, 20));
}
/**
 * Eine Änderung aus dem Kanal auf einem Gerät MIT Konto: Der Konto-Abgleich holt sie — gebündelt, kurz darauf.
 * (Nicht direkt ins Board legen: Der Abgleich dieses Geräts rechnet mit dem, was es zuletzt vom Konto gelesen
 * hat; ein Vorgriff ließe es das ganze Board zurückschreiben wollen.)
 */
function deltaFuerKonto(boardId: string, sonst: () => void): void {
  if (!kontoKanal.has(boardId)) { sonst(); return; }
  kontoPruefenBald(boardId);
}
/** Nach dem eigenen Schreiben ins Konto: Was sich an den geteilten Boards geändert hat, in den Kanal geben.
 *  M617: Was während des Schreibens dazukam, reist schon mit (die anderen sehen es eher), gilt aber noch nicht als bekannt:
 *  Der Server hat es noch nicht, und wer ihn gerade jetzt liest, nimmt es wieder zurück. Mit dem Schreiben, das es sichert,
 *  geht es darum noch einmal hinaus — vorher meldete das nichts mehr, und die Änderung fehlte bis zum Kontrollblick. */
function kontoAenderungenSenden(g: Geschrieben | null): void {
  for (const id of kontoKanal.keys()) {
    const jetzt = kontoStand(id);
    if (!jetzt) continue;
    const von = (l: BoardDoc[] | undefined) => kontoStandVon(l?.find((b) => b.id === id));
    const vorher = von(g?.gegen) ?? letzterStand.get(id);
    letzterStand.set(id, von(g?.boards) ?? jetzt);
    if (!vorher) { kanaele.get(id)?.senden('stand', {}); continue; }
    const p = patchAus(vorher, jetzt);
    // M509: Look und Hintergrund sind Felder des Boards — ein Patch kennt sie nicht; dann holen die anderen den Stand
    // M604: ebenso der Aufbau des ganzen Boards
    if (!p) { if (JSON.stringify(vorher.look) !== JSON.stringify(jetzt.look) || vorher.bg !== jetzt.bg || JSON.stringify(vorher.aufbau) !== JSON.stringify(jetzt.aufbau)) kanaele.get(id)?.senden('stand', {}); continue; }
    kanaele.get(id)?.senden(JSON.stringify(p).length <= DELTA_MAX_ZEICHEN ? 'delta' : 'stand', JSON.stringify(p).length <= DELTA_MAX_ZEICHEN ? { p } : {});
  }
}

/** Boards, deren Rechte der Besitzer gerade geändert hat (Nachricht „optionen" im Kanal) — beim nächsten Lauf neu fragen */
const rechteNeu = new Set<string>();
/** Der Besitzer hat die Rechte am Link geändert: allen im Kanal Bescheid geben (sie fragen den Server neu) */
export function optionenGeaendert(boardId: string): void { kanaele.get(boardId)?.senden('optionen', {}); }
let kontoKanalTimer: ReturnType<typeof setTimeout> | undefined;
const kontoKanaeleBald = (): void => { clearTimeout(kontoKanalTimer); kontoKanalTimer = setTimeout(() => void kontoKanaele(), 600); };
/** Welche Boards sind (von mir aus gesehen) mit einem Konto geteilt? — ändert sich das, die Kanäle neu ordnen */
const geteiltKennung = (boards: BoardDoc[]): string => boards.filter((b) => b.geteiltVon && !b.gastLink).map((b) => `${b.id}:${b.geteiltVon}`).join('|');
/**
 * Anhänge (Dateien, die nicht im Board selbst stecken) für Gäste erreichbar machen: signierte Adressen der
 * schon im Konto liegenden Dateien, gemerkt am Link — und seit M384 auch an der Freigabe für ein Konto.
 * Läuft nach jedem eigenen Schreiben — neue Dateien kommen so nach.
 */
const ANHANG_GILT_MS = 30 * 24 * 3600_000;
const anhangKenn = (liste: Array<{ id: string; groesse?: number }>): string => JSON.stringify(liste.map((d) => [d.id, d.groesse ?? 0]));
/** Die Liste für ein Board — `null`: Sie stimmt schon (dieselben Dateien, dieselben Größen) */
async function anhangListe(s: { url?: string; userId: string }, board: BoardDoc, alt: GastDatei[]): Promise<GastDatei[] | null> {
  // M371: Datei-Karten und eigene HTML-Tools (deren Quelltext liegt wie ein Anhang im Konto)
  const karten = board.nodes.filter((n) => !!anhangKarte(n) && !n.archived && !(n.data as { dataUrl?: string }).dataUrl);
  // M611: dazu die großen eingebetteten Inhalte, die im Dateispeicher liegen (im Board des Kontos steht nur ihr Verweis).
  // Was die Liste schon nennt, bleibt, solange das Board den Inhalt noch enthält — ob er „gesichert" ist, weiß dieses
  // Gerät erst wieder nach dem ersten Blick in den Dateispeicher (sonst fiele nach jedem Neustart alles aus der Liste).
  const ki = await inhalteLaden();
  const inhalte = ki ? [...ki.inhalteIn(board).keys()].filter((k) => ki.istGesichert(k) || alt.some((d) => d.id === `inhalt-${k}`)) : [];
  const inhaltGroesse = (k: string): number => Number(k.slice(k.lastIndexOf('-') + 1)) || 0;
  const soll = anhangKenn([...karten.map((n) => ({ id: n.id, groesse: anhangKarte(n)!.size })), ...inhalte.map((k) => ({ id: `inhalt-${k}`, groesse: inhaltGroesse(k) }))]);
  /* M388: Die Adressen gelten 30 Tage statt zehn Jahre und werden erneuert, sobald weniger als die Hälfte übrig
     ist (oder sie noch aus der Zeit ohne Ablauf stammen). Eine signierte Adresse lässt sich nicht einzeln
     zurückziehen — wer sie einmal hatte, kam auch nach „Link widerrufen" weiter an die Datei. */
  const jetzt = Date.now();
  const frisch = (d: GastDatei): boolean => typeof d.bis === 'number' && d.bis - jetzt > ANHANG_GILT_MS / 2;
  const erneuern = alt.some((d) => !frisch(d));
  if (soll === anhangKenn(alt) && !erneuern) return null;
  const dateien: GastDatei[] = [];
  for (const n of karten) {
    const vorher = alt.find((d) => d.id === n.id);
    // dieselbe Adresse, aber ein ersetzter Quelltext hat eine andere Größe — die Gäste holen ihn daran neu
    if (vorher && frisch(vorher)) { dateien.push({ ...vorher, groesse: anhangKarte(n)!.size }); continue; }
    try {
      const pfad = `${encodeURIComponent(s.userId)}/${encodeURIComponent(`datei-${n.id}`)}`;
      const sig = await kontoAnfrage(`${s.url ?? ''}/storage/v1/object/sign/pixinotes/${pfad}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: Math.round(ANHANG_GILT_MS / 1000) }) });
      if (!sig.ok) { if (vorher) dateien.push({ ...vorher, groesse: anhangKarte(n)!.size }); continue; }   // liegt (noch) nicht im Konto — beim nächsten Schreiben wieder
      const j = (await sig.json()) as { signedURL?: string; signedUrl?: string };
      const relativ = j.signedURL ?? j.signedUrl ?? '';
      if (!relativ) continue;
      const d = anhangKarte(n)!;
      dateien.push({ id: n.id, name: d.name, mime: d.mime, groesse: d.size, url: /^https?:/.test(relativ) ? relativ : `${s.url ?? ''}/storage/v1${relativ.startsWith('/') ? '' : '/'}${relativ}`, bis: jetzt + ANHANG_GILT_MS });
    } catch { if (vorher) dateien.push({ ...vorher, groesse: anhangKarte(n)!.size }); /* diese Datei beim nächsten Mal */ }
  }
  for (const k of inhalte) {
    const id = `inhalt-${k}`;
    const vorher = alt.find((d) => d.id === id);
    if (vorher && frisch(vorher)) { dateien.push(vorher); continue; }
    try {
      const sig = await kontoAnfrage(`${s.url ?? ''}/storage/v1/object/sign/pixinotes/${encodeURIComponent(s.userId)}/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: Math.round(ANHANG_GILT_MS / 1000) }) });
      if (!sig.ok) { if (vorher) dateien.push(vorher); continue; }
      const j = (await sig.json()) as { signedURL?: string; signedUrl?: string };
      const relativ = j.signedURL ?? j.signedUrl ?? '';
      if (!relativ) { if (vorher) dateien.push(vorher); continue; }
      dateien.push({ id, name: 'inhalt', mime: 'text/plain', groesse: inhaltGroesse(k), url: /^https?:/.test(relativ) ? relativ : `${s.url ?? ''}/storage/v1${relativ.startsWith('/') ? '' : '/'}${relativ}`, bis: jetzt + ANHANG_GILT_MS });
    } catch { if (vorher) dateien.push(vorher); }
  }
  return anhangKenn(dateien) === anhangKenn(alt) && JSON.stringify(dateien.map((d) => d.url)) === JSON.stringify(alt.map((d) => d.url)) ? null : dateien;
}
/** M384: Der Server kennt die Spalte board_freigaben.dateien nicht (Migration fehlt) — bis zum nächsten Laden nicht mehr fragen */
let ohneFreigabeDateien = false;
/** Was an den eigenen Freigaben schon steht (je Board die Listen aller Gäste) — und von wann die Auskunft ist */
let freigabenDateien: { am: number; jeBoard: Map<string, GastDatei[][]> } = { am: 0, jeBoard: new Map() };
let anhangLauf: Promise<void> = Promise.resolve();
function anhaengeFreigeben(): Promise<void> {
  // nacheinander: Zwei Läufe zugleich würden dieselbe Datei doppelt signieren
  anhangLauf = anhangLauf.then(anhaengeFreigebenRoh, anhaengeFreigebenRoh);
  return anhangLauf;
}
async function anhaengeFreigebenRoh(): Promise<void> {
  const s = loadKonto();
  if (s?.anbieter !== 'supabase' || !s.userId) return;
  const sitz = { url: s.url, userId: s.userId };
  const eigenes = (id: string): BoardDoc | undefined => useBoard.getState().boards.find((b) => b.id === id && !b.geteiltVon);
  for (const l of eigeneLinks() as EigenerLink[]) {
    if (!l.ohne_konto) continue;   // Gäste mit Konto holen Anhänge über ihre Freigabe (unten)
    const board = eigenes(l.board_id);
    if (!board) continue;
    const dateien = await anhangListe(sitz, board, l.dateien ?? []);
    if (!dateien) continue;
    try {
      const res = await kontoAnfrage(`${s.url ?? ''}/rest/v1/board_einladungen?token=eq.${encodeURIComponent(l.token)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ dateien }) });
      if (res.ok) l.dateien = dateien;
    } catch { /* beim nächsten Mal */ }
  }
  // M384: Gäste mit Konto — dieselbe Liste an der Freigabe; der Gast liest sie mit seiner Freigabe
  if (ohneFreigabeDateien) return;
  try {
    const uid = encodeURIComponent(s.userId);
    // Die Freigaben selbst ändern sich selten: nicht bei jedem Schreiben neu fragen
    if (Date.now() - freigabenDateien.am > 60_000) {
      const r = await kontoAnfrage(`${s.url ?? ''}/rest/v1/board_freigaben?select=board_id,dateien&besitzer=eq.${uid}`, { cache: 'no-store' });
      if (!r.ok) { if (r.status === 400 || r.status === 404) ohneFreigabeDateien = true; return; }
      const zeilen = (await r.json()) as Array<{ board_id: string; dateien?: GastDatei[] | null }>;
      const jeBoard = new Map<string, GastDatei[][]>();
      for (const z of zeilen) jeBoard.set(z.board_id, [...(jeBoard.get(z.board_id) ?? []), Array.isArray(z.dateien) ? z.dateien : []]);
      freigabenDateien = { am: Date.now(), jeBoard };
    }
    for (const [boardId, listen] of freigabenDateien.jeBoard) {
      const board = eigenes(boardId);
      if (!board) continue;
      // mehrere Gäste, ein Board: Die längste Liste ist der Stand; eine neu dazugekommene Freigabe ist noch leer
      const alt = listen.reduce((a, b) => (b.length > a.length ? b : a), [] as GastDatei[]);
      const einheitlich = listen.every((l) => anhangKenn(l) === anhangKenn(alt));
      const dateien = (await anhangListe(sitz, board, alt)) ?? (einheitlich ? null : alt);
      if (!dateien) continue;
      const res = await kontoAnfrage(`${s.url ?? ''}/rest/v1/board_freigaben?besitzer=eq.${uid}&board_id=eq.${encodeURIComponent(boardId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ dateien }) });
      if (res.ok) freigabenDateien.jeBoard.set(boardId, listen.map(() => dateien));
      else if (res.status === 400 || res.status === 404) { ohneFreigabeDateien = true; return; }
    }
  } catch { /* beim nächsten Mal */ }
}

/**
 * M384: Als Gast mit Konto die Anhänge der geteilten Boards holen. Bisher kamen bei ihm nur die Karten an — ein
 * eigenes Tool blieb eine leere Hülle, eine PDF ein Platzhalter (der Dateispeicher gibt nur den eigenen Ordner
 * heraus). Die Adressen stehen an der Freigabe; gefragt wird nur, wenn hier wirklich etwas fehlt.
 */
let fremdAnhangAm = 0;
let fremdAnhangLauf = false;
async function fremdAnhaengeHolen(erzwingen = false): Promise<void> {
  const s = loadKonto();
  if (s?.anbieter !== 'supabase' || !s.userId || ohneFreigabeDateien || fremdAnhangLauf) return;
  const boards = useBoard.getState().boards.filter((b) => b.geteiltVon && !b.gastLink);
  if (!boards.length) return;
  fremdAnhangLauf = true;
  try {
    let fehlt = false;
    for (const b of boards) {
      for (const n of b.nodes) {
        const a = anhangKarte(n);
        if (!a || n.archived || (n.data as { dataUrl?: string }).dataUrl) continue;
        // fehlt ganz — oder (Tool) der Quelltext hier ist nicht mehr der der Karte
        if (!(await anhangLokal(n.id)) || (a.tool && !!a.size && (await anhangGroesse(n.id)) !== a.size)) { fehlt = true; break; }
      }
      if (fehlt) break;
    }
    if (!fehlt) return;
    if (!erzwingen && Date.now() - fremdAnhangAm < 15_000) return;
    fremdAnhangAm = Date.now();
    const r = await kontoAnfrage(`${s.url ?? ''}/rest/v1/board_freigaben?select=board_id,besitzer,dateien&gast_id=eq.${encodeURIComponent(s.userId)}`, { cache: 'no-store' });
    if (!r.ok) { if (r.status === 400 || r.status === 404) ohneFreigabeDateien = true; return; }
    for (const z of (await r.json()) as Array<{ board_id: string; besitzer: string; dateien?: GastDatei[] | null }>) {
      const b = boards.find((x) => x.id === z.board_id && x.geteiltVon === z.besitzer);
      if (b && Array.isArray(z.dateien) && z.dateien.length) await dateienHolen(b, z.dateien);
    }
  } catch { /* ohne Netz: beim nächsten Mal */ } finally { fremdAnhangLauf = false; }
}
let fremdAnhangTimer: ReturnType<typeof setTimeout> | undefined;
const fremdAnhaengeBald = (erzwingen = false, ms = 1500): void => { clearTimeout(fremdAnhangTimer); fremdAnhangTimer = setTimeout(() => void fremdAnhaengeHolen(erzwingen), ms); };

// ---------- Einwählen ----------
export type GastErgebnis = { art: 'beigetreten' | 'vorhanden'; boardId: string; rolle: Rolle } | null;
/**
 * Mit einem Einladungslink ohne Konto einwählen. `null`: Dieser Link lässt keine Gäste ohne Konto zu (oder der
 * Server kennt das noch nicht) — dann bleibt der Weg über die Anmeldung.
 */
export async function gastBeitreten(token: string): Promise<GastErgebnis> {
  let g: Gelesen | null;
  try { g = await rpc<Gelesen | null>('gast_lesen', { p_token: token }); } catch (f) {
    if (f instanceof GastFehler && (f.art === 'fehlt' || f.art === 'abgelehnt')) return null;
    throw new Error('Die Einladung ließ sich nicht laden – Internetverbindung prüfen.');
  }
  if (!g?.inhalt) return null;
  let roh: BoardDoc;
  try { roh = JSON.parse(g.inhalt) as BoardDoc; } catch { throw new Error('Das geteilte Board ist beschädigt.'); }
  if (!roh?.id || typeof roh.id !== 'string' || !Array.isArray(roh.nodes)) throw new Error('Das geteilte Board ist beschädigt.');
  roh = (await gastEinsetzen(roh, roh.id, g.dateien)) as BoardDoc;   // M611: Verweise des Besitzers durch die Inhalte ersetzen
  roh = boardVonAussen(roh, roh.id) ?? roh;   // M388: ungültige Karten fallen weg, Adressen werden entschärft
  const st = useBoard.getState();
  let da = st.boards.find((b) => b.id === roh.id);
  let boardsVor = st.boards; let spacesVor = st.spaces; let aktiv = st.activeId;
  if (da && !da.gastLink) {
    if (!da.gastWar) {
      // Dasselbe Board liegt hier schon als eigenes (z. B. der Besitzer, gerade nicht angemeldet) — nichts überschreiben
      st.setView('board'); st.openBoard(roh.id);
      return { art: 'vorhanden', boardId: roh.id, rolle: g.rolle };
    }
    // Die Kopie aus einer früheren, beendeten Einwahl bleibt als eigenes Board daneben stehen
    const neuId = Math.random().toString(36).slice(2, 10);
    const { gastWar: _w, ...kopie } = da;
    boardsVor = st.boards.map((b) => (b.id === roh.id ? { ...kopie, id: neuId, name: `${da!.name} (Kopie)` } as BoardDoc : b));
    spacesVor = st.spaces.map((sp) => ({ ...sp, projects: sp.projects.map((p) => ({ ...p, boardIds: p.boardIds.map((id) => (id === roh.id ? neuId : id)) })) }));
    if (aktiv === roh.id) aktiv = neuId;
    da = undefined;
  }
  const board = gezeichnet(roh, g, token);
  // M370: Wer nichts Eigenes hat (nur das unberührte Startboard), sieht danach nur das geteilte Board
  const start = leeresStartboard(boardsVor);
  if (start) { ({ boards: boardsVor, spaces: spacesVor } = ohneStartboard({ boards: boardsVor, spaces: spacesVor }, start.id)); aktiv = board.id; }
  const boards = da ? boardsVor.map((b) => (b.id === board.id ? mitMassenVon(board, da!) : b)) : [...boardsVor, board];
  const spaces: Space[] = mitGeteiltBereich(spacesVor, boards.filter((b) => b.geteiltVon));
  // Erst der Eintrag, dann das Board, beides sofort fest — wird die Seite genau jetzt geschlossen, passt es zusammen
  schreiben({ ...lesen(), [board.id]: { token, rolle: g.rolle, version: g.version, recht: rechtAus(g.optionen), ...(g.kanal ? { kanal: g.kanal } : {}) } });
  setzeGruppe(board.id, { ich: meineKennung(true), recht: rechtAus(g.optionen), gast: true });
  ohneLeseschutz(() => st.importSync(boards, spaces, aktiv, { geaendert: [board.id] }));
  flushPersist();
  basisSetzen(board.id, board);
  const s2 = useBoard.getState();
  s2.setView('board'); s2.openBoard(board.id);
  kanalSchliessen(board.id);
  gastBoardStarten(board.id, g.kanal ?? token);
  void dateienHolen(board, g.dateien);
  return { art: da ? 'vorhanden' : 'beigetreten', boardId: board.id, rolle: g.rolle };
}

/** Als Gast ein Board verlassen: Es bleibt als eigene Kopie */
export function gastVerlassen(boardId: string): void {
  const m = lesen();
  if (!m[boardId]) return;
  delete m[boardId];
  schreiben(m);
  setzeGruppe(boardId, null);
  kanalSchliessen(boardId);
  basisWeg(boardId);
  ohneLeseschutz(() => useBoard.setState((s) => ({ boards: s.boards.map((b) => (b.id === boardId ? alsKopie(b) : b)) })));
  flushPersist();
}

/** Einmal beim App-Start: laufende Gast-Boards weiterführen, Besitzer-Kanäle öffnen */
export function initGastSync(): void {
  if (gestartet) return;
  gestartet = true;
  // M611: Lädt das Gerät des Besitzers neue Inhalte in den Dateispeicher, erneuert es die Adressen für seine Gäste,
  // BEVOR es die Zeile mit den Verweisen schreibt (lib/kontoSync.ts ruft den Haken)
  void inhalteLaden().then((ki) => { if (ki) ki.inhalteHaken.freigeben = anhaengeFreigeben; });
  {
    // Selbstheilung: Ein Board, das als „per Link" markiert ist, aber keinen Eintrag (mehr) hat, bekommt ihn wieder —
    // der erste Abgleich holt Version, Rolle und Kanal. (Eintrag ohne solches Board: räumt der Abgleich weg.)
    const m = lesen(); let neu = false;
    for (const b of useBoard.getState().boards) {
      if (b.gastLink && !m[b.id]) { m[b.id] = { token: b.gastLink, rolle: b.geteiltRolle === 'lesen' ? 'lesen' : 'bearbeiten', version: -1 }; neu = true; }
    }
    if (neu) schreiben(m);
  }
  for (const [boardId, e] of Object.entries(lesen())) {
    setzeGruppe(boardId, { ich: meineKennung(true), recht: e.recht ?? 'alles', gast: true });
    if (e.kanal) gastBoardStarten(boardId, e.kanal);
    void abgleichen(boardId).then(() => { const k = lesen()[boardId]; if (k && !kanaele.has(boardId)) gastBoardStarten(boardId, k.kanal ?? k.token); });
  }
  // Änderungen an einem Gast-Board → nach kurzer Tipp-Pause hinaus
  useBoard.subscribe((s, prev) => {
    if (s.boards === prev.boards || liveEinspielung) return;
    const vorher = new Map(prev.boards.map((b) => [b.id, b]));
    // Meine gehaltene Karte hat sich geändert → live an alle im Kanal
    for (const [boardId, m] of meine) {
      const b = s.boards.find((x) => x.id === boardId);
      const a = vorher.get(boardId);
      if (!b || !a || b === a) continue;
      if (b.nodes.find((n) => n.id === m.karte) !== a.nodes.find((n) => n.id === m.karte)) karteSenden(boardId);
    }
    if (kanaele.size) anfassenPruefen();   // Ziehen beginnt/endet
    if (geteiltKennung(s.boards) !== geteiltKennung(prev.boards)) kontoKanaeleBald();
    // M366: Was der Konto-Abgleich gerade von außen gebracht hat, ist nicht meine Änderung — es geht nicht
    // noch einmal in den Kanal (sonst reichte das Gerät des Besitzers jede Änderung der Gäste an alle weiter)
    if (kontoKanal.size && isImportedState(s.boards, s.spaces)) {
      for (const id of kontoKanal.keys()) {
        const jetzt = kontoStand(id);
        if (!jetzt) continue;
        // M377: nur das Fremde gilt als bekannt — Eigenes, das noch nicht geschrieben ist, geht danach noch hinaus
        const alt = letzterStand.get(id);
        letzterStand.set(id, alt ? fremdesAlsBekannt(alt, jetzt, eigenOffen.get(id)) : jetzt);
      }
    } else if (kontoKanal.size && !inDerived() && !liveEinspielung) {
      // Ein Mensch hat hier etwas geändert (nicht die Auto-Größe, nicht das Mitlesen): bis zum Schreiben merken
      for (const id of kontoKanal.keys()) {
        const b = s.boards.find((x) => x.id === id); const a = prev.boards.find((x) => x.id === id);
        if (b && a && b !== a) eigenesMerken(id, a, b);
      }
    }
    // Eine mitgeschriebene Karte wurde hier anders ersetzt: Ein Abgleich brachte den neuen gesicherten Stand → ab jetzt
    // gilt der. M533: Eine EIGENE Änderung (Punkt, Farbe, Lage, auch was von selbst nachgezogen wird) baut dagegen auf
    // dem gesicherten Stand auf — das Mitgelesene bleibt Anzeige. Vorher galt danach der ganze mitgelesene Stand als
    // eigene Änderung: Ihm fehlten die letzten Zeichen des Schreibers (die gingen erst mit dessen Speichern hinaus),
    // im Abgleich gewann er als „hier geändert“ gegen dessen gespeicherten Text, und der ältere Text ging an alle.
    const eigen = !isImportedState(s.boards, s.spaces);
    for (const [boardId, l] of liveStaende) {
      if (l.size === 0) continue;
      const b = s.boards.find((x) => x.id === boardId);
      for (const [nodeId, live] of [...l]) {
        const n = b?.nodes.find((x) => x.id === nodeId);
        if (n && gleicherInhalt(n, live)) continue;
        const orig = originale.get(boardId)?.get(nodeId);
        if (eigen && n && orig) { originale.get(boardId)!.set(nodeId, aufGesichertem(orig, live, n)); l.set(nodeId, n); continue; }
        mitschriftVergessen(boardId, nodeId);
      }
    }
    const m = lesen();
    const ids = Object.keys(m);
    if (ids.length === 0) return;
    for (const id of ids) {
      const b = s.boards.find((x) => x.id === id);
      if (!b || b === vorher.get(id) || m[id].rolle !== 'bearbeiten') continue;
      letzteAenderung = Date.now();
      schreibenBald(id);
    }
  });
  // Schreib-Cursor wandert in eine Karte oder heraus → Sperre nehmen bzw. lösen
  document.addEventListener('focusin', anfassenPruefen, true);
  document.addEventListener('focusout', anfassenPruefen, true);
  const eingabe = () => { eingabeAm = performance.now(); if (kanaele.size) anfassenPruefen(); };
  document.addEventListener('pointerdown', eingabe, true);
  document.addEventListener('keydown', eingabe, true);
  // Regelmäßiger Blick (auch ohne Live-Kanal aktuell) — nur im sichtbaren Fenster
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    for (const id of Object.keys(lesen())) {
      const k = kette(id);
      if (liveVerbunden(id) && Date.now() - k.blickAm < BLICK_MIT_KANAL_MS) continue;
      k.blickAm = Date.now() + streuung(id, 60);
      void blick(id);
    }
    if (kontoKanal.size && !loadKonto()) void kontoKanaele();   // abgemeldet → Kanäle zu
  }, BLICK_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { for (const id of Object.keys(lesen())) void blick(id); return; }
    for (const id of [...basisTimer.keys()]) basisSichern(id);   // verborgen oder zu: den Stand jetzt sichern
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = undefined; flushPersist(); }
  });
  window.addEventListener('pagehide', () => { for (const id of [...basisTimer.keys()]) basisSichern(id); });
  // Mit Konto: Kanäle der geteilten Boards; nach jedem eigenen Schreiben den anderen Bescheid geben
  void kontoKanaele();
  // M388: Das Netz ist wieder da → liegengebliebenes Schreiben der Gast-Boards gleich nachholen
  window.addEventListener('online', () => { for (const id of Object.keys(lesen())) { netzVersuche.delete(id); schreibenBald(id); } });
  window.addEventListener('pixinotes:konto-verbunden', () => void kontoKanaele());
  window.addEventListener('pixinotes:konto-geschrieben', (e) => {
    const g = (e as CustomEvent<Geschrieben | null>).detail;
    kontoAenderungenSenden(g);
    // was bis dahin offen war, ist jetzt geschrieben und im Kanal
    for (const [id, offen] of eigenOffen) {
      for (const [k, wann] of offen) if (!g || wann <= g.am) offen.delete(k);
      if (!offen.size) eigenOffen.delete(id);
    }
    void anhaengeFreigeben();
  });
  // M384: Gast mit Konto — Anhänge der geteilten Boards nachziehen: wenn eine Karte dazukommt, wenn der Besitzer
  // die Liste an der Freigabe ergänzt hat (Realtime), und alle halbe Minute, solange etwas fehlt
  window.addEventListener('pixinotes:freigaben-geaendert', () => {
    fremdAnhaengeBald(true, 600);
    // als Besitzer: eine neue Freigabe (auch von einem anderen eigenen Gerät angelegt) bekommt die Liste
    freigabenDateien.am = 0;
    void anhaengeFreigeben();
  });
  let anhangKarten = '';
  useBoard.subscribe((st) => {
    const jetzt = st.boards.filter((b) => b.geteiltVon && !b.gastLink).map((b) => b.nodes.filter((n) => !!anhangKarte(n)).map((n) => `${n.id}:${anhangKarte(n)!.size}`).join(',')).join('|');
    if (jetzt === anhangKarten) return;
    anhangKarten = jetzt;
    if (jetzt.replace(/\|/g, '')) fremdAnhaengeBald(true);
  });
  setInterval(() => { if (document.visibilityState === 'visible') void fremdAnhaengeHolen(); }, 30_000);
}
