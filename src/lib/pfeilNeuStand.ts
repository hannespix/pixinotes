// M580: „Neues in der Quelle" — der kleine Teil im Start-Paket.
//
// Wunsch: Hat die Quelle eines Pfeils, der schon einmal Daten getragen hat, seit der letzten Übernahme neue
// übernehmbare Einträge, zeigt das Ziel einen ruhigen Hinweis (kleiner Punkt, mit dem Zeiger bzw. im Fokus „2 neu ·
// Übernehmen"). Regeln für die Leistung (M525/M535), darum so gebaut:
//   · Kein Store-Abo, nichts je Bild. Der Store meldet nur EIGENE Änderungen an einer Karte (`updateNodeData`,
//     `updateNodeDataOnBoard` außerhalb von `runDerived`) — Abgleich, Live-Team, Rückgängig, Import und MCP setzen den
//     Stand anders und kommen hier nicht vorbei: Was ein anderes Gerät ändert, meldet hier nichts.
//   · Gebündelt: die geänderten Karten sammeln sich, gerechnet wird `NEUES_VERZUG_MS` nach der letzten Änderung —
//     nie während eines Zugs (dann später). Tippen in einer Notiz kostet je Taste ein Set.add.
//   · Dann erst ein Blick auf die Pfeile der geänderten Karte (Schleife über die Pfeile des Boards, nicht über die
//     Karten); nur Pfeile, die schon Daten getragen haben (Beschriftung „3 Aufgaben" oder in dieser Sitzung benutzt),
//     und nur Ziele mit Doppel-Schutz (`NEUES_ZIELE`). Nur dann lädt die Arbeit nach (lib/pfeilUebernahme.ts
//     `neuesZaehlen`: die Regel-Leser, nie KI).
//   · Angezeigt wird über einen eigenen kleinen Zustand (`neuVon`/`neuAbo`) — jede Karte fragt nur ihre Kennung ab.
import { NEUES_ZIELE, ZAHL_ETIKETT, pfeilUebernahmePaar } from './pfeilUebernahmeArten';
import { zugLaeuft } from './zugAnzeige';

export interface NeuStand { boardId: string; quelleId: string; anzahl: number; text: string }

const stand = new Map<string, NeuStand>();
const hoerer = new Set<() => void>();

/** Für Karten (useSyncExternalStore): Hinweis „Neues" für dieses Ziel */
export const neuAbo = (f: () => void): (() => void) => { hoerer.add(f); return () => { hoerer.delete(f); }; };
export const neuVon = (zielId: string): NeuStand | undefined => stand.get(zielId);
export function neuSetzen(zielId: string, s: NeuStand | undefined): void {
  const alt = stand.get(zielId);
  if (!s && !alt) return;
  if (s && alt && alt.anzahl === s.anzahl && alt.text === s.text && alt.quelleId === s.quelleId) return;
  if (s) stand.set(zielId, s); else stand.delete(zielId);
  hoerer.forEach((f) => f());
}

/** Pfeile, die in dieser Sitzung Daten getragen haben („Quelle>Ziel") — auch wenn die Beschriftung eine eigene ist */
const benutzt = new Set<string>();
export const pfeilBenutzt = (quelleId: string, zielId: string): void => { benutzt.add(`${quelleId}>${zielId}`); };

/** So lange nach der letzten eigenen Änderung wird nachgesehen */
export const NEUES_VERZUG_MS = 1500;

interface Kante { source: string; target: string; data?: { label?: unknown } }
interface Karte { id: string; type?: string; archived?: boolean }
type Holen = () => { boards: ReadonlyArray<{ id: string; nodes: ReadonlyArray<Karte>; edges: ReadonlyArray<Kante>; geteiltRolle?: string }> };

let holen: Holen | null = null;
const offen = new Map<string, Set<string>>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** Messwerte für die Prüfreihe (m580): wie oft nachgesehen und wie lange es dauerte */
export const neuesMessung = { pruefungen: 0, ms: 0 };

/** Vom Store: eine eigene Änderung an einer Karte (kostet ein Set.add und das Neustellen eines Zeitgebers) */
export function quelleGeaendert(boardId: string, nodeId: string, h: Holen): void {
  holen = h;
  let s = offen.get(boardId);
  if (!s) { s = new Set(); offen.set(boardId, s); }
  s.add(nodeId);
  // Erst nachsehen, wenn die Quelle 1,5 s ruht — während man tippt, rechnet nichts mit
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(pruefen, NEUES_VERZUG_MS);
}

function pruefen(): void {
  timer = undefined;
  if (zugLaeuft()) { timer = setTimeout(pruefen, NEUES_VERZUG_MS); return; }
  const st = holen?.();
  const auftraege = [...offen];
  offen.clear();
  if (!st) return;
  for (const [boardId, ids] of auftraege) {
    const b = st.boards.find((x) => x.id === boardId);
    if (!b || b.geteiltRolle === 'lesen' || !b.edges.length) continue;
    const beruehrt = b.edges.filter((e) => ids.has(e.source) || ids.has(e.target));
    if (!beruehrt.length) continue;
    const arten = new Map<string, Karte>();
    const nach = new Set(beruehrt.flatMap((e) => [e.source, e.target]));
    for (const n of b.nodes) if (nach.has(n.id)) arten.set(n.id, n);
    const paare: Array<[string, string]> = [];
    for (const e of beruehrt) {
      const s = arten.get(e.source); const t = arten.get(e.target);
      if (!s || !t || s.archived || t.archived) continue;
      const p = pfeilUebernahmePaar(s.type, t.type);
      if (!p || !NEUES_ZIELE.has(p[1])) continue;
      const [q, z] = s.type === p[0] && t.type === p[1] ? [s, t] : [t, s];
      if (!ids.has(q.id)) continue;
      const etikett = typeof e.data?.label === 'string' ? e.data.label.trim() : '';
      if (!ZAHL_ETIKETT.test(etikett) && !benutzt.has(`${q.id}>${z.id}`)) continue;
      if (!paare.some(([a, c]) => a === q.id && c === z.id)) paare.push([q.id, z.id]);
    }
    if (paare.length) void nachsehen(boardId, paare);
  }
}

async function nachsehen(boardId: string, paare: Array<[string, string]>): Promise<void> {
  const t0 = performance.now();
  const m = await import('./pfeilUebernahme');
  const { vorschauOffen } = await import('../components/PfeilVorschau');
  for (const [q, z] of paare) {
    if (vorschauOffen() === z) continue;   // die Vorschau zeigt es gerade ohnehin
    const r = await m.neuesZaehlen(boardId, z, q).catch(() => null);
    if (!r) continue;
    const alt = stand.get(z);
    if (r.anzahl > 0) neuSetzen(z, { boardId, quelleId: q, anzahl: r.anzahl, text: r.text });
    else if (alt?.quelleId === q) neuSetzen(z, undefined);
  }
  neuesMessung.pruefungen += 1;
  neuesMessung.ms += performance.now() - t0;
}

// Prüfreihe m580: Messwerte lesen (nur Zahlen, keine Inhalte)
if (typeof window !== 'undefined') (window as unknown as { __pnNeues?: typeof neuesMessung }).__pnNeues = neuesMessung;
