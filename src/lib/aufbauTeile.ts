// M605: Aufbau-Schritte in Karten hinein — welche Teile eine Karte hat (ohne DOM, nachgeladen mit lib/aufbau.ts).
//
// Ein Schritt kann auf einen Teil einer Karte zeigen (`ziel.teil`, Schlüssel `k:<karte>#<teil>`). Die Kennung eines
// Teils kommt aus den Daten der Karte, nie aus ihrem gezeichneten Bild — so rechnet jedes Gerät dasselbe (Vorführen
// sendet nur die Schrittnummer, M387), und ein geänderter Text zerstört den Aufbau nicht:
//   Diagramm (Flowchart)  Knoten-ID der Quelle (`A`), Kante `A->B`            lib/mermaidTeile.ts
//   Notiz                 Block-ID eines Blocks der obersten Ebene (Absatz, Punkt, Überschrift)
//   Kanban                Ticket-ID, Spalte `spalte:<Nummer ab 0>`
//   Tabelle               Zeile `z<Nummer ab 1>` (die Zeile der Daten — Sortieren und Filtern ändern sie nicht)
//   Ideen-Bubbles         Kennung der Blase (älteste Idee mit diesem Text), Gruppe `gruppe:<Kennung>`
//   Wochenplan            Kennung des Termins (M606), in der Reihenfolge Tag, Beginn
// Im DOM tragen die Teile `data-teil` (Notizen: BlockNotes eigenes `data-id` am Block der obersten Ebene), Ideen in
// einer Gruppe zusätzlich `data-teil-gruppe` — so versteckt eine Gruppe auch ihre Ideen (lib/aufbauAnzeige.ts).
import type { AppNode, AufbauEffekt, AufbauStart, KanbanData, SheetData, WeekData } from '../types';
import { kanbanCols } from '../types';
import { blasenVon, bubblesDaten } from './bubbles';
import { flowTeile } from './mermaidTeile';

export type TeilArt = 'knoten' | 'kante' | 'block' | 'ticket' | 'spalte' | 'zeile' | 'idee' | 'gruppe' | 'termin';
export interface Teil {
  id: string;
  art: TeilArt;
  /** kurzer Inhalt für die Liste (Inhalt des Nutzers — nicht übersetzen) */
  text: string;
  /** zu welcher Spalte bzw. Gruppe er gehört (`spalte:1`, `gruppe:g7`) */
  in?: string;
  /** Kante: ihre beiden Knoten */
  von?: string; nach?: string;
}
/** Wie „Automatisch" vorgeht: einzeln (jeder Teil ein Schritt) oder nach Spalte bzw. Gruppe */
export type TeilWeise = 'einzeln' | 'gruppe';

/** Kartenarten mit Teilen */
export const TEIL_ARTEN: readonly string[] = ['mermaid', 'note', 'kanban', 'sheet', 'bubbles', 'week'];
export const TEIL_ART_NAME: Record<TeilArt, string> = {
  knoten: 'Form', kante: 'Pfeil', block: 'Absatz', ticket: 'Ticket', spalte: 'Spalte', zeile: 'Zeile', idee: 'Idee', gruppe: 'Gruppe', termin: 'Termin',
};

const textAus = (c: unknown): string => (typeof c === 'string' ? c
  : Array.isArray(c) ? c.map((x) => (typeof (x as { text?: unknown })?.text === 'string' ? (x as { text: string }).text
    : Array.isArray((x as { content?: unknown })?.content) ? textAus((x as { content: unknown }).content) : '')).join('') : '');
const kurz = (t: string, max = 60) => { const s = t.replace(/\s+/g, ' ').trim(); return s.length > max ? `${s.slice(0, max - 1)}…` : s; };
const ZELLE = /^([A-Z]+)(\d+)$/;

const cache = new WeakMap<object, Teil[] | null>();
/** Die Teile einer Karte in der Reihenfolge ihrer Daten (null: diese Kartenart hat keine Teile) */
export function teileVon(n: AppNode | undefined): Teil[] | null {
  if (!n || !TEIL_ARTEN.includes(n.type ?? '')) return null;
  const d = n.data as object;
  const c = cache.get(d);
  if (c !== undefined) return c;
  const t = rechnen(n);
  cache.set(d, t);
  return t;
}

function rechnen(n: AppNode): Teil[] | null {
  const d = n.data as Record<string, unknown>;
  if (n.type === 'mermaid') {
    const f = flowTeile(typeof d.code === 'string' ? d.code : '');
    if (!f) return null;
    return [...f.knoten.map((k): Teil => ({ id: k.id, art: 'knoten', text: kurz(k.text) })),
      ...f.kanten.map((k): Teil => ({ id: k.id, art: 'kante', text: `${kurz(f.knoten.find((x) => x.id === k.von)?.text ?? k.von, 24)} → ${kurz(f.knoten.find((x) => x.id === k.nach)?.text ?? k.nach, 24)}`, von: k.von, nach: k.nach }))];
  }
  if (n.type === 'note') {
    const bloecke = Array.isArray(d.blocks) ? d.blocks as Array<{ id?: unknown; type?: unknown; content?: unknown }> : [];
    return bloecke.filter((b) => b && typeof b.id === 'string').map((b) => ({ id: b.id as string, art: 'block', text: kurz(textAus(b.content)) || (b.type === 'image' ? 'Bild' : '…') }));
  }
  if (n.type === 'kanban') {
    const k = d as unknown as KanbanData;
    const cols = kanbanCols(k);
    const items = Array.isArray(k.items) ? k.items : [];
    const aus: Teil[] = [];
    cols.forEach((name, i) => {
      aus.push({ id: `spalte:${i}`, art: 'spalte', text: kurz(String(name ?? '')) || `Spalte ${i + 1}` });
      for (const it of items) if (it && typeof it.id === 'string' && Math.min(cols.length - 1, Math.max(0, it.col | 0)) === i) aus.push({ id: it.id, art: 'ticket', text: kurz(String(it.text ?? '')), in: `spalte:${i}` });
    });
    return aus;
  }
  if (n.type === 'sheet') {
    const s = d as SheetData;
    const zeilen = Math.max(1, s.rows ?? 8);
    const je = new Map<number, string[]>();
    for (const [adr, roh] of Object.entries(s.cells ?? {})) {
      const m = ZELLE.exec(adr);
      if (!m || typeof roh !== 'string' || !roh.trim()) continue;
      const z = Number(m[2]);
      if (z < 1 || z > zeilen) continue;
      const l = je.get(z); if (l) l.push(roh.trim()); else je.set(z, [roh.trim()]);
    }
    return [...je.keys()].sort((a, b) => a - b).map((z) => ({ id: `z${z}`, art: 'zeile', text: kurz(je.get(z)!.join(' · ')) }));
  }
  if (n.type === 'week') {     // M606: Termine eines Wochenplans, Tag für Tag
    const e = Array.isArray((d as WeekData).entries) ? (d as WeekData).entries : [];
    return e.filter((x) => x && typeof x.id === 'string').slice().sort((a, b) => (a.day - b.day) || (a.start - b.start))
      .map((x) => ({ id: x.id, art: 'termin', text: kurz(String(x.text ?? '')) || '…' }));
  }
  if (n.type === 'bubbles') {
    const b = bubblesDaten(d);
    const aus: Teil[] = [];
    for (const [gid, g] of Object.entries(b.gruppen)) if (g && !g.weg) aus.push({ id: `gruppe:${gid}`, art: 'gruppe', text: kurz(String(g.name ?? '')) || 'Gruppe' });
    for (const x of blasenVon(b, '')) aus.push({ id: x.id, art: 'idee', text: kurz(x.text), ...(x.gruppe ? { in: `gruppe:${x.gruppe}` } : {}) });
    return aus;
  }
  return null;
}

/**
 * Gibt es den Teil (noch)? Was nicht mehr da ist (gelöscht), übergeht die Reise still. Eine Tabellenzeile gibt es,
 * solange die Tabelle so viele Zeilen hat — auch leer (sie steht ja da).
 */
export function teilDa(n: AppNode | undefined, teil: string): boolean {
  if (!n) return false;
  if (n.type === 'sheet') {
    const z = /^z(\d+)$/.exec(teil);
    return !!z && Number(z[1]) >= 1 && Number(z[1]) <= Math.max(1, (n.data as SheetData).rows ?? 8);
  }
  return !!teileVon(n)?.some((t) => t.id === teil);
}

/** Vorgabe-Effekt eines Teils: Kanten zeichnen sich, Knoten wachsen, alles andere blendet ein */
export function teilEffekt(t: Pick<Teil, 'art'>): AufbauEffekt {
  return t.art === 'kante' ? 'zeichnen' : t.art === 'knoten' ? 'wachsen' : 'einblenden';
}
/** Welche Arten „Automatisch" bietet (Kanban je Spalte, Bubbles nach Gruppe) */
export function teilWeisen(n: AppNode | undefined): TeilWeise[] {
  const t = teileVon(n);
  if (!t?.length) return [];
  if (n?.type === 'kanban' || (n?.type === 'bubbles' && t.some((x) => x.art === 'gruppe'))) return ['einzeln', 'gruppe'];
  return ['einzeln'];
}

/**
 * Vorschlag für die Teile einer Karte:
 *   Diagramm   Knoten in der Reihenfolge der Quelle, jede Kante gleich nach der späteren ihrer beiden Knoten („nach").
 *   Notiz      Block für Block.
 *   Kanban     Ticket für Ticket, Spalte für Spalte — oder je Spalte ein Schritt.
 *   Tabelle    Zeile für Zeile; die erste Zeile mit Inhalt (Kopf) steht von Anfang an da.
 *   Bubbles    Idee für Idee — oder je Gruppe ein Schritt, freie Ideen danach einzeln.
 */
export function teileAutomatisch(n: AppNode, weise: TeilWeise = 'einzeln'): Array<{ teil: string; effekt: AufbauEffekt; start: AufbauStart }> {
  const t = teileVon(n) ?? [];
  const schritt = (x: Teil, start: AufbauStart = 'klick') => ({ teil: x.id, effekt: teilEffekt(x), start });
  if (n.type === 'mermaid') {
    const knoten = t.filter((x) => x.art === 'knoten');
    const platz = new Map(knoten.map((x, i) => [x.id, i]));
    const aus: Array<{ teil: string; effekt: AufbauEffekt; start: AufbauStart }> = [];
    for (const k of knoten) {
      aus.push(schritt(k));
      for (const e of t) if (e.art === 'kante' && Math.max(platz.get(e.von!) ?? 0, platz.get(e.nach!) ?? 0) === platz.get(k.id)) aus.push(schritt(e, 'nach'));
    }
    return aus;
  }
  if (n.type === 'kanban') return t.filter((x) => (weise === 'gruppe' ? x.art === 'spalte' : x.art === 'ticket')).map((x) => schritt(x));
  if (n.type === 'sheet') return t.slice(1).map((x) => schritt(x));
  if (n.type === 'bubbles') {
    if (weise !== 'gruppe') return t.filter((x) => x.art === 'idee').map((x) => schritt(x));
    return [...t.filter((x) => x.art === 'gruppe'), ...t.filter((x) => x.art === 'idee' && !x.in)].map((x) => schritt(x));
  }
  return t.map((x) => schritt(x));
}

/**
 * Was einem versteckten Teil folgt, ohne selbst in der Liste zu stehen: eine Kante, deren Knoten noch nicht da ist
 * (sonst hinge ein Pfeil ins Leere — wie bei Verbindungen auf dem Board, lib/aufbau.ts reiseVersteckt).
 */
export function teilFolgen(n: AppNode | undefined, versteckt: ReadonlySet<string>, gelistet: ReadonlySet<string>): string[] {
  if (n?.type !== 'mermaid') return [];
  const aus: string[] = [];
  for (const e of teileVon(n) ?? []) if (e.art === 'kante' && !gelistet.has(e.id) && (versteckt.has(e.von!) || versteckt.has(e.nach!))) aus.push(e.id);
  return aus;
}
