// M615: Den Weg einer Karte als Aufbau übernehmen — aus den Stufen des Abspielens werden gewöhnliche Aufbau-Schritte
// (M603), wie von Hand gesetzt: rückgängig zu machen und danach frei zu bearbeiten. Reine Rechnung bis auf `uebernehmen`.
import type { AppNode, AufbauAusschnitt, AufbauEffekt, AufbauSchritt } from '../types';
import { mutedHistory, selectActiveBoard, useBoard, type BoardDoc } from '../store';
import { tippBuendelEnde } from '../store/verlauf';
import { frameMembers, sizeOf } from './arrange';
import { BOARD_RAHMEN, KAMERA, aufbauVon, boardUmriss, istAuftritt, schrittNeu, zielSchluessel } from './aufbau';
import type { AbspielFolge } from './wegStufen';

/** Kasten um diese Karten */
export function kastenUm(nodes: readonly AppNode[], ids: ReadonlySet<string>): AufbauAusschnitt | null {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const n of nodes) {
    if (!ids.has(n.id)) continue;
    const m = sizeOf(n); x0 = Math.min(x0, n.position.x); y0 = Math.min(y0, n.position.y); x1 = Math.max(x1, n.position.x + m.w); y1 = Math.max(y1, n.position.y + m.h);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

export interface Uebernahme {
  /** Rahmen, der den Aufbau bekommt (oder BOARD_RAHMEN) und sein Name */
  ziel: string; name: string;
  schritte: AufbauSchritt[];
  /** Schritte, die dort schon stehen */
  vorhanden: AufbauSchritt[];
  /** Andere Aufbauten, in denen Karten oder Pfeile des Wegs schon stehen — bereinigt (ein Ziel gehört genau einem Aufbau) */
  andere: Map<string, AufbauSchritt[]>;
}

/**
 * Wohin und was: Liegt der ganze Weg in einem Rahmen, gehört der Aufbau diesem Rahmen (dem kleinsten), sonst dem ganzen
 * Board. Eine Stufe = ein Klick: Pfeile zeichnen sich zugleich, dann erscheinen die Karten zugleich, das Ziel wächst.
 */
export function uebernahmeVorschlag(b: BoardDoc, folge: AbspielFolge): Uebernahme {
  const ids = new Set(folge.stufen.flatMap((s) => s.karten));
  const rahmen = b.nodes.filter((n) => n.type === 'frame' && !n.archived && !ids.has(n.id))
    .map((f) => ({ f, mit: new Set(frameMembers(f, b.nodes, true).map((n) => n.id)), m: sizeOf(f) }))
    .filter((r) => [...ids].every((id) => r.mit.has(id))).sort((x, y) => x.m.w * x.m.h - y.m.w * y.m.h)[0]?.f;
  const je = new Map(b.nodes.map((n) => [n.id, n]));
  const schritte: AufbauSchritt[] = [];
  for (const st of folge.stufen) {
    let erster = true;
    const dazu = (art: 'karte' | 'kante', liste: string[], effekt: (id: string) => AufbauEffekt) => liste.forEach((id, i) => {
      schritte.push(schrittNeu({ art, id }, erster ? 'klick' : i ? 'mit' : 'nach', effekt(id))); erster = false;
    });
    // Gegen ihre Zeichenrichtung kann der Aufbau eine Linie nicht zeichnen — sie blendet ein
    const linie = (id: string) => (folge.um.has(id) ? 'einblenden' as const : 'zeichnen' as const);
    dazu('kante', st.linien, linie);
    // Ein Rahmen im Weg bringt seinen Inhalt mit
    const karten = st.karten.flatMap((id) => { const n = je.get(id); return n?.type === 'frame' ? [id, ...frameMembers(n, b.nodes).map((m) => m.id).filter((m) => !ids.has(m))] : [id]; });
    dazu('karte', [...new Set(karten)], (id) => (folge.ziele.has(id) ? 'wachsen' : 'einblenden'));
    dazu('kante', st.rueck, linie);
  }
  if (!rahmen) {
    // Beim Aufbau des ganzen Boards zeigt die Kamera alles. Ist der Weg nur ein Teil davon, fährt sie mit dem ersten Schritt heran.
    const k = kastenUm(b.nodes, ids); const alles = boardUmriss(b.nodes);
    if (k && alles && Math.max(k.w / alles.w, k.h / alles.h) < 0.8) schritte.splice(1, 0, { ...schrittNeu({ art: 'karte', id: BOARD_RAHMEN }, 'mit', KAMERA), ansicht: { x: k.x - 40, y: k.y - 40, w: k.w + 80, h: k.h + 80 } });
  }
  const ziel = rahmen?.id ?? BOARD_RAHMEN; const keys = new Set(schritte.map((s) => zielSchluessel(s.ziel)));
  const andere = new Map<string, AufbauSchritt[]>();
  const quellen: Array<[string, AufbauSchritt[]]> = b.nodes.filter((f) => f.type === 'frame').map((f) => [f.id, aufbauVon(f)]);
  quellen.push([BOARD_RAHMEN, b.aufbau ?? []]);
  for (const [id, l] of quellen) {
    if (id === ziel) continue;
    const trifft = (s: AufbauSchritt) => istAuftritt(s) && keys.has(zielSchluessel(s.ziel));
    if (l.some(trifft)) andere.set(id, vornKlick(l.filter((s) => !trifft(s))));
  }
  return { ziel, name: (rahmen?.data as { name?: string } | undefined)?.name || (rahmen ? 'Rahmen' : b.name), schritte, vorhanden: quellen.find(([id]) => id === ziel)?.[1] ?? [], andere };
}
/** Der erste Eintrag beginnt auf Klick — sonst liefe er unbemerkt von selbst */
const vornKlick = (l: AufbauSchritt[]): AufbauSchritt[] => (l.length && l[0].start !== 'klick' ? [{ ...l[0], start: 'klick' }, ...l.slice(1)] : l);

/** Übernehmen (ein Rückgängig-Schritt). `anhaengen`: hinter das Vorhandene; was dort schon steht, bleibt an seinem Platz */
export function uebernehmen(u: Uebernahme, anhaengen: boolean): number {
  const st = useBoard.getState(); const boardId = selectActiveBoard(st).id;
  const da = new Set(anhaengen ? u.vorhanden.filter(istAuftritt).map((s) => zielSchluessel(s.ziel)) : []);
  // Fällt der Beginn einer Stufe weg (steht schon da), beginnt der nächste Eintrag dieser Stufe auf Klick
  let klick = false; const neu: AufbauSchritt[] = [];
  for (const s of u.schritte) {
    if (s.start === 'klick') klick = true;
    if (da.has(zielSchluessel(s.ziel))) continue;
    neu.push(klick && s.start !== 'klick' ? { ...s, start: 'klick' } : s); klick = false;
  }
  const setzen = (id: string, l: AufbauSchritt[]) => (id === BOARD_RAHMEN ? st.setBoardAufbau(boardId, l) : st.updateNodeData(id, { aufbau: l.length ? l : undefined }));
  st.pushHistory(); tippBuendelEnde();
  mutedHistory(() => { setzen(u.ziel, anhaengen ? [...u.vorhanden, ...neu] : neu); for (const [id, l] of u.andere) setzen(id, l); });
  tippBuendelEnde();
  return neu.length;
}
