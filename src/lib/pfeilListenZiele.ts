// M578: Kanban, Kalender, Wochenplan und Zeitplan als Ziel einer Pfeil-Übernahme (lib/pfeilUebernahme.ts).
//
// Anders als der Kontakt (M577: EINE Person, Felder füllen) nehmen diese Ziele LISTEN an: mehrere Aufgaben, Termine,
// Vorgänge. Gemeinsame Regeln, hier je Ziel umgesetzt:
//   · Nichts überschreiben — es kommen nur Einträge DAZU (bzw. eine Person in ein leeres Feld).
//   · Keine Doppel — jeder übernommene Eintrag trägt seine Herkunft („<Quell-Karte>|<Schlüssel>", Feld `herkunft`).
//     Ein zweites Übernehmen (zweiter Pfeil, Menüpunkt „Aus verbundener … übernehmen") holt nur, was weder an der
//     Herkunft noch am Inhalt (gleicher Text, gleicher Tag) schon da ist. Die Herkunft ist Inhalt, kein Zeitstempel:
//     jedes Gerät liest denselben Wert, im Abgleich gibt es keinen Schein-Konflikt (M472).
//   · `anwenden` läuft innerhalb EINES Rückgängig-Schritts (den legt der Ablauf an) — hier nur schreiben.
//   · `zaehlen` liefert die Zahl für die Beschriftung des Pfeils („3 Aufgaben").
import { useBoard } from '../store';
import { uid, type AppNode, type GanttData, type GanttRow, type KanbanData, type KanbanItem, type KontaktData, type WeekData, type WeekEntry } from '../types';
import type { MyEvent } from '../components/nodes/CalendarCard';
import { minuten, normText, type AufgabeFelder, type ListenFelder, type PersonFelder, type TerminFelder, type VorgangFelder } from './pfeilLeser';
import type { PfeilKandidat } from './pfeilUebernahme';
import { isoLocal } from './tasks';
import { zahlWort } from './sprache';

/** Ein Ziel, das eine Liste von Einträgen annimmt */
export interface ListenZiel {
  art: string;
  liste: true;
  /** „Aufgabe"/„Aufgaben" — Beschriftung des Pfeils und Hinweise */
  einzahl: string;
  mehrzahl: string;
  /** „Ins Kanban" — Anfang des Hinweises nach dem Übernehmen */
  wohin: string;
  /** „im Kanban" */
  imZiel: string;
  /** Doppel aussortieren; Einträge, die dieses Ziel nicht annehmen kann, mit Grund */
  sichten: (ziel: AppNode, kandidaten: PfeilKandidat[]) => { neu: PfeilKandidat[]; schon: number; hinweise: string[] };
  /** Schreiben (innerhalb eines Rückgängig-Schritts) */
  anwenden: (boardId: string, zielId: string, kandidaten: PfeilKandidat[]) => void;
  /** Einträge im Ziel, die aus dieser Quelle stammen (Beschriftung des Pfeils) */
  zaehlen: (ziel: AppNode, quelle: AppNode) => number;
  /** M580: Wort der Beschriftung, wenn es nicht `einzahl`/`mehrzahl` ist („1 Bericht" statt „3 Abschnitte") */
  etikett?: [string, string];
  /** M580: eigener Titel der Vorschau („Statusbericht aus dem Kanban: 3 Abschnitte – übernehmen?") */
  titel?: (aus: string, n: number) => string;
  /** M580: eigener Text des Hauptknopfs („Mit 2 ersetzen", „Fokus-Runde starten") */
  knopf?: (ziel: AppNode, n: number) => string;
  /** M580: genau ein Eintrag wählbar (Fokus-Runde auf EIN Ticket) */
  nurEins?: boolean;
  /** M580: eigener Hinweis nach dem Übernehmen */
  meldung?: (wahl: PfeilKandidat[], aus: string) => string;
}

const feld = <T extends ListenFelder>(k: PfeilKandidat) => k.felder as T;
const herkunftVon = (x: unknown): string | undefined => (x && typeof x === 'object' && typeof (x as { herkunft?: unknown }).herkunft === 'string' ? (x as { herkunft: string }).herkunft : undefined);
const liste = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === 'object') : []);
const schreibe = (boardId: string, zielId: string, patch: Record<string, unknown>) => useBoard.getState().updateNodeDataOnBoard(boardId, zielId, patch);
const nodeAuf = (boardId: string, zielId: string) => useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((n) => n.id === zielId);
const kontaktName = (q: AppNode) => (q.type === 'kontakt' && typeof (q.data as Partial<KontaktData>).name === 'string' ? (q.data as KontaktData).name.trim() : '');

/** Doppel nach Herkunft oder Inhalt aussortieren */
function ohneDoppel(kandidaten: PfeilKandidat[], herkuenfte: Set<string>, inhalt: (k: PfeilKandidat) => boolean): { neu: PfeilKandidat[]; schon: number } {
  const neu: PfeilKandidat[] = [];
  let schon = 0;
  const gesehen = new Set<string>();
  for (const k of kandidaten) {
    const s = k.schluessel ?? '';
    if ((s && herkuenfte.has(s)) || inhalt(k) || (s && gesehen.has(s))) { schon += 1; continue; }
    if (s) gesehen.add(s);
    neu.push(k);
  }
  return { neu, schon };
}

/** Personen-Kandidaten (Kontakt → Kanban/Zeitplan): nur Einträge, die noch keine Person haben */
function personSichten(ids: Map<string, { who?: string }>, kandidaten: PfeilKandidat[]) {
  const neu = kandidaten.filter((k) => { const e = ids.get(feld<PersonFelder>(k).itemId); return !!e && !e.who?.trim(); });
  return { neu, schon: kandidaten.length - neu.length, hinweise: [] as string[] };
}

/* ───────────── Kanban ───────────── */

export const kanbanZiel: ListenZiel = {
  art: 'kanban', liste: true, einzahl: 'Aufgabe', mehrzahl: 'Aufgaben', wohin: 'Ins Kanban', imZiel: 'im Kanban',

  sichten(ziel, kandidaten) {
    const k = ziel.data as KanbanData;
    const alle = [...liste<KanbanItem>(k.items), ...liste<KanbanItem>(k.archiv)];
    if (kandidaten.every((x) => (x.felder as ListenFelder).art === 'person')) {
      return personSichten(new Map(liste<KanbanItem>(k.items).map((it) => [it.id, it])), kandidaten);
    }
    const herkuenfte = new Set(alle.map(herkunftVon).filter((h): h is string => !!h));
    const texte = new Set(alle.map((it) => normText(String(it.text ?? ''))));
    return { ...ohneDoppel(kandidaten, herkuenfte, (x) => texte.has(normText(feld<AufgabeFelder>(x).text))), hinweise: [] };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const k = n.data as KanbanData;
    const items = liste<KanbanItem>(k.items);
    const personen = new Map(kandidaten.filter((x) => (x.felder as ListenFelder).art === 'person').map((x) => [feld<PersonFelder>(x).itemId, feld<PersonFelder>(x).person]));
    const neu: KanbanItem[] = kandidaten.filter((x) => (x.felder as ListenFelder).art === 'aufgabe').map((x) => {
      const f = feld<AufgabeFelder>(x);
      const quelle = x.quelleId ?? '';
      return {
        id: uid(), text: f.text, col: 0,
        ...(f.due ? { due: f.due } : {}), ...(f.who ? { who: f.who } : {}), ...(f.prio ? { prio: f.prio } : {}),
        // Rückverweis zur Quelle (Sprung-Chip am Ticket) — OHNE itemId: der Auto-Abgleich (M169) verfolgt nur
        // eingesammelte Punkte; dieses Ticket gehört ab jetzt dem Kanban und wird nicht „erledigt", wenn sich die Zeile ändert
        ...(quelle ? { link: { boardId, nodeId: quelle } } : {}),
        ...(x.schluessel ? { herkunft: x.schluessel } : {}),
      };
    });
    const geaendert = personen.size ? items.map((it) => (personen.has(it.id) && !it.who?.trim() ? { ...it, who: personen.get(it.id) } : it)) : items;
    schreibe(boardId, zielId, { items: [...geaendert, ...neu] });
  },

  zaehlen(ziel, quelle) {
    const k = ziel.data as KanbanData;
    const name = kontaktName(quelle);
    if (name) return liste<KanbanItem>(k.items).filter((it) => it.who?.trim() === name).length;
    return [...liste<KanbanItem>(k.items), ...liste<KanbanItem>(k.archiv)]
      .filter((it) => herkunftVon(it)?.startsWith(`${quelle.id}|`) || it.link?.nodeId === quelle.id).length;
  },
};

/* ───────────── Kalender ───────────── */

export const kalenderZiel: ListenZiel = {
  art: 'calendar', liste: true, einzahl: 'Termin', mehrzahl: 'Termine', wohin: 'In den Kalender', imZiel: 'im Kalender',

  sichten(ziel, kandidaten) {
    const evs = liste<MyEvent>((ziel.data as { myEvents?: unknown }).myEvents);
    const herkuenfte = new Set(evs.map(herkunftVon).filter((h): h is string => !!h));
    const inhalt = new Set(evs.map((e) => `${e.date}|${normText(String(e.title ?? ''))}`));
    return { ...ohneDoppel(kandidaten, herkuenfte, (x) => inhalt.has(`${feld<TerminFelder>(x).iso}|${normText(feld<TerminFelder>(x).titel)}`)), hinweise: [] };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const evs = liste<MyEvent>((n.data as { myEvents?: unknown }).myEvents);
    const neu: MyEvent[] = kandidaten.map((x) => {
      const f = feld<TerminFelder>(x);
      return {
        id: uid(), date: f.iso, title: f.titel,
        ...(f.zeit ? { time: f.zeit } : {}), ...(f.ende ? { end: f.ende } : {}), ...(f.endIso ? { endDate: f.endIso } : {}),
        ...(f.ort ? { place: f.ort } : {}),
        ...(x.quelleId ? { link: { boardId, nodeId: x.quelleId } } : {}),
        ...(x.schluessel ? { herkunft: x.schluessel } : {}),
      };
    });
    schreibe(boardId, zielId, { myEvents: [...evs, ...neu] });
  },

  zaehlen(ziel, quelle) {
    return liste<MyEvent>((ziel.data as { myEvents?: unknown }).myEvents).filter((e) => herkunftVon(e)?.startsWith(`${quelle.id}|`)).length;
  },
};

/* ───────────── Wochenplan ───────────── */

/** Montag der laufenden Woche (ISO) */
function wocheVon(heute = new Date()): [string, string] {
  const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate(), 12);
  const mo = new Date(d); mo.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const so = new Date(mo); so.setDate(mo.getDate() + 6);
  return [isoLocal(mo), isoLocal(so)];
}
const uhr = (min: number) => `${Math.floor(min / 60)}${min % 60 ? `:${String(min % 60).padStart(2, '0')}` : ''} Uhr`;

/** Wo im Raster stünde der Termin? Grund, wenn nirgends */
function platzImPlan(w: WeekData, f: TerminFelder): { day: number; start: number; dur: number } | { grund: 'zeit' | 'woche' | 'tag' | 'raster' | 'spalten' } {
  if ((Array.isArray(w.cols) && w.cols.length) || w.axis === 'slots') return { grund: 'spalten' };
  if (!f.zeit) return { grund: 'zeit' };
  if (!f.nurWochentag) {
    const [mo, so] = wocheVon();
    if (f.iso < mo || f.iso > so) return { grund: 'woche' };
  }
  const day = (new Date(`${f.iso}T12:00:00`).getDay() + 6) % 7;
  const tage = w.days === 7 ? 7 : 5;
  if (day >= tage) return { grund: 'tag' };
  const start = minuten(f.zeit);
  const dur = f.ende ? Math.max(15, minuten(f.ende) - start) : 60;
  const von = typeof w.from === 'number' ? w.from : 480;
  const bis = typeof w.to === 'number' ? w.to : 1080;
  if (start < von || start + dur > bis) return { grund: 'raster' };
  return { day, start, dur };
}

export const wochenZiel: ListenZiel = {
  art: 'week', liste: true, einzahl: 'Termin', mehrzahl: 'Termine', wohin: 'In den Wochenplan', imZiel: 'im Wochenplan',

  sichten(ziel, kandidaten) {
    const w = ziel.data as WeekData;
    const es = liste<WeekEntry>(w.entries);
    const herkuenfte = new Set(es.map(herkunftVon).filter((h): h is string => !!h));
    const inhalt = new Set(es.map((e) => `${e.day}|${e.start}|${normText(String(e.text ?? ''))}`));
    const gruende = { zeit: 0, woche: 0, tag: 0, raster: 0, spalten: 0 };
    const passend = kandidaten.filter((x) => {
      const p = platzImPlan(w, feld<TerminFelder>(x));
      if ('grund' in p) { gruende[p.grund] += 1; return false; }
      return true;
    });
    const { neu, schon } = ohneDoppel(passend, herkuenfte, (x) => {
      const p = platzImPlan(w, feld<TerminFelder>(x)) as { day: number; start: number };
      return inhalt.has(`${p.day}|${p.start}|${normText(feld<TerminFelder>(x).titel)}`);
    });
    const h: string[] = [];
    const t = (n: number) => zahlWort(n, 'Termin', 'Termine');
    if (gruende.spalten) h.push('Dieser Wochenplan hat eigene Spalten oder Zeilen – Termine kommen nur in einen Plan mit Wochentagen und Uhrzeiten.');
    if (gruende.zeit) h.push(`${t(gruende.zeit)} ohne Uhrzeit – im Wochenplan nur mit Uhrzeit, im Kalender auch ganztägig.`);
    if (gruende.woche) h.push(`${t(gruende.woche)} nicht in dieser Woche – der Wochenplan zeigt die laufende Woche; dafür den Kalender verbinden.`);
    if (gruende.tag) h.push(`${t(gruende.tag)} am Wochenende – der Plan zeigt Montag bis Freitag.`);
    if (gruende.raster) h.push(`${t(gruende.raster)} außerhalb der Zeiten des Plans (${uhr(typeof w.from === 'number' ? w.from : 480)} bis ${uhr(typeof w.to === 'number' ? w.to : 1080)}).`);
    return { neu, schon, hinweise: h };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const w = n.data as WeekData;
    const neu: WeekEntry[] = [];
    for (const x of kandidaten) {
      const f = feld<TerminFelder>(x);
      const p = platzImPlan(w, f);
      if ('grund' in p) continue;
      neu.push({ id: uid(), day: p.day, start: p.start, dur: p.dur, text: f.titel, ...(f.ort ? { who: f.ort } : {}), ...(x.schluessel ? { herkunft: x.schluessel } : {}) });
    }
    schreibe(boardId, zielId, { entries: [...liste<WeekEntry>(w.entries), ...neu] });
  },

  zaehlen(ziel, quelle) {
    return liste<WeekEntry>((ziel.data as WeekData).entries).filter((e) => herkunftVon(e)?.startsWith(`${quelle.id}|`)).length;
  },
};

/* ───────────── Zeitplan (Gantt) ───────────── */

export const ganttZiel: ListenZiel = {
  art: 'gantt', liste: true, einzahl: 'Vorgang', mehrzahl: 'Vorgänge', wohin: 'In den Zeitplan', imZiel: 'im Zeitplan',

  sichten(ziel, kandidaten) {
    const rows = liste<GanttRow>((ziel.data as GanttData).rows);
    if (kandidaten.every((x) => (x.felder as ListenFelder).art === 'person')) return personSichten(new Map(rows.map((r) => [r.id, r])), kandidaten);
    const herkuenfte = new Set(rows.map(herkunftVon).filter((h): h is string => !!h));
    const inhalt = new Set(rows.map((r) => `${normText(String(r.name ?? ''))}|${r.end}`));
    return { ...ohneDoppel(kandidaten, herkuenfte, (x) => inhalt.has(`${normText(feld<VorgangFelder>(x).name)}|${feld<VorgangFelder>(x).end}`)), hinweise: [] };
  },

  anwenden(boardId, zielId, kandidaten) {
    const n = nodeAuf(boardId, zielId);
    if (!n) return;
    const rows = liste<GanttRow>((n.data as GanttData).rows);
    const personen = new Map(kandidaten.filter((x) => (x.felder as ListenFelder).art === 'person').map((x) => [feld<PersonFelder>(x).itemId, feld<PersonFelder>(x).person]));
    const neu: GanttRow[] = kandidaten.filter((x) => (x.felder as ListenFelder).art === 'vorgang').map((x) => {
      const f = feld<VorgangFelder>(x);
      return { id: uid(), name: f.name, start: f.start, end: f.end, ...(f.who ? { who: f.who } : {}), ...(x.schluessel ? { herkunft: x.schluessel } : {}) };
    });
    const geaendert = personen.size ? rows.map((r) => (personen.has(r.id) && !r.who?.trim() ? { ...r, who: personen.get(r.id) } : r)) : rows;
    schreibe(boardId, zielId, { rows: [...geaendert, ...neu] });
  },

  zaehlen(ziel, quelle) {
    const rows = liste<GanttRow>((ziel.data as GanttData).rows);
    const name = kontaktName(quelle);
    if (name) return rows.filter((r) => r.who?.trim() === name).length;
    return rows.filter((r) => herkunftVon(r)?.startsWith(`${quelle.id}|`)).length;
  },
};

export const LISTEN_ZIELE: Record<string, ListenZiel> = { kanban: kanbanZiel, calendar: kalenderZiel, week: wochenZiel, gantt: ganttZiel };
