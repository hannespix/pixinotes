import { useEffect, useMemo, useRef, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useBoard } from '../../store';
import { useKartenAnsicht } from '../../lib/kartenAnsicht';
import type { CalendarData, CalendarNode, GanttData } from '../../types';
import { collectTasks } from '../../lib/tasks';
import { linkedNeighborIds } from '../../lib/links';
import { nodeToText } from '../../lib/serialize';
import { downloadIcsEvents, fetchIcsUrl, mergeEvents, parseIcs, type IcsEvent } from '../../lib/ics';
import { icsImFenster } from '../../lib/icsSerie';
import { notizTermine } from '../../lib/notizTermine';
import { anyAccountConnected, fetchAccountEvents, invalidateAccountEvents, type CalAccountEvent } from '../../lib/calAccounts';
import { IChevronL, IChevronR, IMore, IOrt, ILink, ITrash } from '../Icons';
import { CardShell } from './CardShell';
import { zahlWort } from '../../lib/sprache';
import { ausKonto, kontoKennung, terminSchluessel, terminZeit, type ZentralTermin } from '../../lib/termineZentrale';
import { setTerminMarke, terminMarke, TERMIN_MARKE_EREIGNIS, type TerminMarke } from '../../lib/terminMarke';
import { fremdeWebAdresse } from '../../lib/sicher';
import { farbeAlsSchrift, lesbareSchrift, tokenFarbe, useThema } from '../../lib/lesbareSchrift';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
/**
 * M455: Anfangsbuchstaben der Wochentage (Jahresansicht) über Intl in der Sprache der Oberfläche. „Mo"[0] blieb
 * auf Englisch „M D M D F S S" — ein einzelner Buchstabe ist für das Wörterbuch kein Text. Erst beim Zeichnen
 * gebildet: Die englische Oberfläche stellt die Datumsformate beim Start um (lib/sprache.ts).
 */
const wochentagBuchstaben = (): string[] =>
  Array.from({ length: 7 }, (_, i) => new Date(2026, 0, 5 + i, 12).toLocaleDateString('de-DE', { weekday: 'narrow' }));
const DAY = 864e5;

interface CalEntry {
  icon: string;
  text: string;
  boardId?: string;
  nodeId?: string;
  color?: string;
  urgent?: boolean;
  ext?: boolean;
  /** M176: eigener, direkt im Kalender eingetragener Termin (Datum = Sprung in den Tages-Editor) */
  own?: boolean;
  /** M177: ausführlicher Tooltip (Zeitraum, Ort, Notiz) */
  tip?: string;
  /** M471: Schlüssel wie in der Aufgaben-Zentrale (Markierung) */
  key?: string;
  /** M471: externer Termin (Konto, ICS) — Klick öffnet seine Angaben */
  termin?: ZentralTermin;
}

/** M176/M177: Eigener Termin — direkt in der Kalender-Karte eingetragen */
export interface MyEvent {
  id: string;
  /** ISO yyyy-mm-dd (Beginn) */
  date: string;
  title: string;
  /** optional HH:MM (Beginn) */
  time?: string;
  /** M177: optional HH:MM (Ende) */
  end?: string;
  /** M177: ISO-Enddatum → mehrtägiger Termin (farbiger Streifen) */
  endDate?: string;
  /** M177: Ort */
  place?: string;
  /** M177: Notiz/Beschreibung */
  note?: string;
  /** M177: eigene Farbe (Hex) */
  color?: string;
  /** M177: verknüpfte Karte bzw. verknüpftes Board (↗ Sprung) */
  link?: { boardId: string; nodeId?: string };
  /** M578: per Pfeil übernommen — „<Quell-Karte>|<Schlüssel>" (Doppel-Schutz; der Termin der Notiz steht dann nur
   *  noch einmal im Kalender) */
  herkunft?: string;
}

/** M177: Farb-Palette für eigene Termine */
const EV_COLORS = ['#4f7cff', '#3fa564', '#e07a3f', '#a05fd4', '#d44f6e'];
interface CalStrip {
  text: string;
  color: string;
  boardId?: string;
  nodeId?: string;
  startsHere: boolean;
  ext?: boolean;
  /** M177: eigener mehrtägiger Termin — Klick öffnet den Tages-Editor am Beginn */
  ownDate?: string;
  /** M471: Schlüssel und externer Termin (siehe CalEntry) */
  key?: string;
  termin?: ZentralTermin;
}

interface ShowFlags { tasks: boolean; gantt: boolean; miles: boolean; ics: boolean; konto: boolean; notiz: boolean }
const SHOW_DEFAULT: ShowFlags = { tasks: true, gantt: true, miles: true, ics: true, konto: true, notiz: true };
const SHOW_LABEL: Record<keyof ShowFlags, string> = {
  tasks: 'Kanban-Fristen',
  gantt: 'Zeitplan-Balken',
  miles: 'Meilensteine',
  ics: 'Externe Termine (ICS)',
  konto: 'Konto-Termine (Google/M365)',
  notiz: 'Termine aus Notizen',
};
/** Anzeigefarben der verbundenen Konten (Google-Blau, Microsoft-Blau) */
const PROVIDER_COLOR: Record<CalAccountEvent['provider'], string> = { google: '#4285f4', ms: '#0f6cbd' };

const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (iso: string) => Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);

/**
 * Kalender-Karte: Monat/Woche mit wählbaren Quellen — Kanban-Fristen,
 * Zeitplan-Balken/Meilensteine und EXTERNE Termine (.ics-Import & URL-Abos:
 * Outlook, Google, Apple, Nextcloud). Export des Sichtbaren als .ics.
 */
const KEINE_ICS: IcsEvent[] = [];
/** M520: Felder, die nur die Ansicht sind — in einem Board, das man nicht ändern darf, gelten sie lokal (lib/kartenAnsicht.ts) */
const KAL_ANSICHT = ['month', 'anchor', 'view', 'scope', 'show'] as const;
const KEINE_EIGENEN: MyEvent[] = [];

export function CalendarBody({ id, data: daten }: { id: string; data: CalendarData }) {
  const [data, updateNodeData] = useKartenAnsicht(id, daten, KAL_ANSICHT);
  const boards = useBoard((s) => s.boards);
  const activeId = useBoard((s) => s.activeId);
  const openBoard = useBoard((s) => s.openBoard);
  const focusNode = useBoard((s) => s.focusNode);
  const presenting = useBoard((s) => s.presenting);
  const setPresenting = useBoard((s) => s.setPresenting);
  const showToast = useBoard((s) => s.showToast);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // Termine aus verbundenen Konten (Google/Microsoft) — live gefetcht,
  // NICHT persistiert (die Tokens liegen ohnehin nur lokal)
  const [accEvents, setAccEvents] = useState<CalAccountEvent[]>([]);
  const [accError, setAccError] = useState('');
  const [accTick, setAccTick] = useState(0);
  useEffect(() => {
    const onAcc = () => setAccTick((t) => t + 1);
    window.addEventListener('pixinotes-cal-accounts', onAcc);
    return () => window.removeEventListener('pixinotes-cal-accounts', onAcc);
  }, []);

  /**
   * M270: Drei Ansichten statt zwei.
   *
   * Gewünscht war der Jahresüberblick — „wann ist eigentlich was los?". Der
   * Monat beantwortet das nicht, und zwölfmal weiterblättern ist keine
   * Antwort. Die Jahresansicht zeigt alle zwölf Monate nebeneinander und
   * markiert die Tage, an denen etwas liegt; ein Klick führt in den Monat.
   */
  const view = (data.view as 'month' | 'week' | 'jahr') ?? 'month';
  // M169: Verbindungen (Pfeile) an den Kalender fokussieren ihn automatisch
  // auf genau diese Quell-Karten (Bereich „Verbunden") — ohne gespeicherte
  // Wahl gilt: Verbindungen da → verbunden, sonst alle Boards. Der Schalter
  // in der Kopfzeile übersteuert das jederzeit (Wahl wird gespeichert);
  // fallen alle Verbindungen weg, greift wieder „Alle Boards".
  const linkedIds = useMemo(() => linkedNeighborIds(boards, id), [boards, id]);
  const scopeChoice = (data.scope as 'all' | 'board' | 'linked') ?? (linkedIds.size ? 'linked' : 'all');
  const scope = scopeChoice === 'linked' && linkedIds.size === 0 ? 'all' : scopeChoice;
  const show = { ...SHOW_DEFAULT, ...(data.show as Partial<ShowFlags> | undefined) };
  // M388: feste leere Liste — ein frisches [] je Durchlauf ließ die Terminberechnung (useMemo) bei jedem Rendern neu laufen
  const icsEvents = (data.icsEvents as IcsEvent[] | undefined) ?? KEINE_ICS;
  const icsUrls = (data.icsUrls as string[] | undefined) ?? [];
  // M176: eigene Termine — direkt im Kalender eintragbar (Klick auf den Tag)
  const myEvents = (data.myEvents as MyEvent[] | undefined) ?? KEINE_EIGENEN;
  // M531: Ein Tag zeigt seine Termine nach der Uhrzeit, ganztägige zuerst (vorher in der Reihenfolge des Eintragens).
  // Gespeichert bleibt die Reihenfolge, wie sie ist — sortiert wird nur fürs Zeigen (stabil: gleiche Zeit bleibt in Folge).
  const meineSortiert = useMemo(() => [...myEvents].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? '')), [myEvents]);
  const [dayEdit, setDayEdit] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evTime, setEvTime] = useState('');
  // M177: Termin-Editor (Details) + Karten-Picker
  const [evEdit, setEvEdit] = useState<MyEvent | null>(null);
  const [evIsNew, setEvIsNew] = useState(false);
  const [linkQuery, setLinkQuery] = useState('');
  /**
   * M471: Ein einzelner Termin aus der Aufgaben-Zentrale (lib/terminMarke.ts) oder per Klick auf einen externen
   * Eintrag: `markiert` hebt ihn im Raster hervor, `detail` zeigt Zeit, Ort, Quelle und den Link zu Google/Outlook.
   * Eigene Termine öffnen stattdessen ihren Editor.
   */
  const [markiert, setMarkiert] = useState<string | null>(null);
  // M494: Streifen der Wochenansicht tragen den Namen auf der frei gewählten Farbe — Schrift nach der Helligkeit
  // der gezeichneten Fläche (vorher fest Weiß: Blau 3,7:1, Grün 3,1:1); farbige Termin-Titel im Tagesdialog
  // behalten ihren Farbton, werden aber so weit abgedunkelt bzw. aufgehellt, dass sie lesbar sind
  const thema = useThema();
  const zellGrund = useMemo(() => tokenFarbe('--surface', thema === 'dark' ? '#1d2024' : '#ffffff'), [thema]);
  // Der Tagesdialog liegt je nach Ansicht auf --surface-3 oder --surface: der Titel muss auf beiden lesbar sein
  const menuGrund = useMemo(() => [tokenFarbe('--surface-3', thema === 'dark' ? '#181b1f' : '#f6f7f9'), zellGrund], [thema, zellGrund]);
  const streifenStil = (farbe: string | undefined, ext?: boolean) => {
    if (view !== 'week' || !farbe) return { background: farbe };
    // Die Deckkraft steckt in der Fläche (color-mix), nicht im Element: sonst würde die Schrift mit verblassen
    const anteil = ext ? 0.65 : 0.85;
    return {
      background: `color-mix(in srgb, ${farbe} ${anteil * 100}%, var(--surface))`,
      color: lesbareSchrift(farbe, { grund: zellGrund, deckkraft: anteil }),
    };
  };
  const [detail, setDetail] = useState<ZentralTermin | null>(null);
  const eigeneRef = useRef(myEvents);
  eigeneRef.current = myEvents;
  useEffect(() => {
    const anwenden = (m: TerminMarke | null) => {
      if (!m || m.kartenId !== id) return;
      setMarkiert(m.termin.key);
      const eigen = m.termin.quelle === 'eigen' ? eigeneRef.current.find((e) => e.id === m.termin.eigenId) : undefined;
      if (eigen) {
        setDetail(null);
        setDayEdit(eigen.date);
        setEvEdit({ ...eigen });
        setEvIsNew(false);
        setLinkQuery('');
      } else {
        setDayEdit(null);
        setEvEdit(null);
        setDetail(m.termin);
      }
      // Die Marke gilt einmal: eine später wieder gezeichnete Karte öffnet den Termin nicht erneut
      window.setTimeout(() => { if (terminMarke() === m) setTerminMarke(null); }, 3000);
    };
    anwenden(terminMarke());
    const auf = () => anwenden(terminMarke());
    window.addEventListener(TERMIN_MARKE_EREIGNIS, auf);
    return () => window.removeEventListener(TERMIN_MARKE_EREIGNIS, auf);
  }, [id]);

  /** M177: Zeile für den Detail-Tooltip eines eigenen Termins */
  const ownTip = (ev: MyEvent): string => {
    const parts = [ev.title];
    if (ev.time) parts.push(`${ev.time}${ev.end ? `–${ev.end}` : ''}`);
    if (ev.endDate) parts.push(`bis ${new Date(`${ev.endDate}T12:00:00`).toLocaleDateString('de-DE')}`);
    if (ev.place) parts.push(`${ev.place}`);
    if (ev.note) parts.push(ev.note.slice(0, 140));
    return `${parts.join(' · ')} – Klick öffnet den Termin`;
  };
  const sourceBoards = scope === 'board' ? boards.filter((b) => b.id === activeId) : boards;

  const todayIso = isoOf(new Date());
  const ym = (data.month as string) ?? ymOf(new Date());
  const [year, month] = ym.split('-').map(Number);
  const anchorIso = (data.anchor as string) ?? todayIso;
  // Sichtbarer Bereich plus Puffer (Monat: ±2 Wochen, Woche: −1/+2 Wochen)
  const fenster = (): [Date, Date] => [
    view === 'jahr' ? new Date(year, 0, 1)
      : view === 'week' ? new Date(new Date(`${anchorIso}T12:00:00`).getTime() - 7 * DAY)
        : new Date(year, month - 1, -7),
    view === 'jahr' ? new Date(year, 11, 31)
      : view === 'week' ? new Date(new Date(`${anchorIso}T12:00:00`).getTime() + 14 * DAY)
        : new Date(year, month, 14),
  ];
  const [fensterVon, fensterBis] = fenster().map(isoOf);
  // M473: Serientermine aus ICS-Abos nur für dieses Fenster auflösen (sonst stand eine Serie nur am ersten Tag)
  const icsSichtbar = useMemo(() => icsImFenster(icsEvents, fensterVon, fensterBis), [icsEvents, fensterVon, fensterBis]);

  useEffect(() => {
    const showKonto = (data.show as Partial<ShowFlags> | undefined)?.konto ?? true;
    if (!showKonto || !anyAccountConnected()) { setAccEvents([]); setAccError(''); return; }
    let cancelled = false;
    const [from, to] = fenster();
    fetchAccountEvents(from, to)
      .then(({ events, errors }) => {
        if (cancelled) return;
        setAccEvents(events);
        setAccError(errors.join(' · '));
      })
      .catch((e) => { if (!cancelled) setAccError((e as Error).message); });
    return () => { cancelled = true; };
  }, [data.show, view, ym, anchorIso, year, month, accTick]);

  const { byDay, stripsByDay } = useMemo(() => {
    const byDay = new Map<string, CalEntry[]>();
    const stripsByDay = new Map<string, CalStrip[]>();
    const push = <T,>(m: Map<string, T[]>, k: string, v: T) => {
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(v);
    };
    if (show.tasks) {
      for (const t of collectTasks(sourceBoards)) {
        if (scope === 'linked' && !linkedIds.has(t.nodeId)) continue; // M169: nur verbundene Quellen
        // M390: Vorgänge des Zeitplans zeigt der Kalender selbst (◆ Meilenstein, Balken) — als Aufgabe standen sie
        // ein zweites Mal da, und die Schalter „Meilensteine"/„Zeitplan-Balken" blendeten diese Kopie nicht aus
        if (t.kind === 'gantt') continue;
        if (t.due) push(byDay, t.due, { icon: '☐', text: t.text, boardId: t.boardId, nodeId: t.nodeId, urgent: t.urgency === 'overdue' });
      }
    }
    /**
     * M272: Termine aus NORMALEN Notizen — „Sitzung am 11.11." im Fließtext
     * erscheint jetzt im Kalender, wie gewünscht besonders bei per Pfeil
     * VERBUNDENEN Notizen (Bereich „Verbunden"). Checklisten-Punkte sind
     * bewusst außen vor: Die laufen als Aufgaben (Schalter oben) und stünden
     * sonst doppelt da. Klick auf den Eintrag springt zur Notiz.
     */
    if (show.notiz) {
      for (const b of sourceBoards) {
        for (const n of b.nodes) {
          if (n.type !== 'note' || n.archived) continue;
          if (scope === 'linked' && !linkedIds.has(n.id)) continue;
          // M578: per Pfeil als eigener Termin übernommen — dann steht er nur noch einmal da (als eigener Termin)
          const uebernommen = new Set(meineSortiert.filter((e) => typeof e.herkunft === 'string' && e.link?.nodeId === n.id).map((e) => e.date));
          for (const t of notizTermine((n.data as { blocks?: unknown[] }).blocks, (n.data as { fristAnker?: Record<string, [string, string]> }).fristAnker)) {
            if (uebernommen.has(t.iso)) continue;
            push(byDay, t.iso, {
              icon: '✎',
              text: t.zeit ? `${t.zeit} ${t.text}` : t.text,
              boardId: b.id,
              nodeId: n.id,
            });
          }
        }
      }
    }
    for (const b of sourceBoards) {
      for (const n of b.nodes) {
        if (n.type !== 'gantt') continue;
        if (scope === 'linked' && !linkedIds.has(n.id)) continue; // M169
        for (const r of (n.data as GanttData).rows) {
          if (r.start === r.end) {
            if (show.miles) push(byDay, r.start, { icon: '◆', text: r.name, boardId: b.id, nodeId: n.id, color: r.color });
          } else if (show.gantt) {
            const s = dayOf(r.start);
            const e = dayOf(r.end);
            for (let d = s; d <= e && d - s < LAENGSTER_BALKEN; d++) {
              push(stripsByDay, new Date(d * DAY).toISOString().slice(0, 10), {
                text: r.name, color: r.color ?? '#4f7cff', boardId: b.id, nodeId: n.id, startsHere: d === s,
              });
            }
          }
        }
      }
    }
    if (show.ics) {
      for (const ev of icsSichtbar) {
        // M471: derselbe Schlüssel wie in der Aufgaben-Zentrale — dort angeklickt, hier markiert
        const key = terminSchluessel('ics', { id: ev.uid, beginn: ev.start, time: ev.startTime, title: ev.title });
        const termin: ZentralTermin = {
          key, quelle: 'ics', date: ev.start, beginn: ev.start, title: ev.title, time: ev.startTime,
          end: ev.endTime, endDate: ev.end, place: ev.place,
        };
        if (!ev.end) {
          push(byDay, ev.start, { icon: '■', text: ev.title, ext: true, key, termin });
        } else {
          const s = dayOf(ev.start);
          const e = dayOf(ev.end);
          for (let d = s; d <= e && d - s < LAENGSTER_BALKEN; d++) {
            push(stripsByDay, new Date(d * DAY).toISOString().slice(0, 10), {
              text: ev.title, color: '#8a8375', startsHere: d === s, ext: true, key, termin,
            });
          }
        }
      }
    }
    if (show.konto) {
      for (const ev of accEvents) {
        const termin = ausKonto(ev);
        push(byDay, ev.date, {
          icon: '●',
          text: ev.time ? `${ev.time} ${ev.title}` : ev.title,
          color: PROVIDER_COLOR[ev.provider],
          ext: true,
          key: termin.key,
          termin,
          tip: [ev.title, terminZeit(termin), ev.place, kontoKennung(ev.provider)].filter(Boolean).join(' · '),
        });
      }
    }
    // M176/M177: eigene Termine — eintägig als ★-Chip, mehrtägig als farbiger
    // Streifen; Klick öffnet jeweils den Tages-Editor
    for (const ev of meineSortiert) {
      if (ev.endDate && ev.endDate > ev.date) {
        const s = dayOf(ev.date);
        const e2 = dayOf(ev.endDate);
        for (let d = s; d <= e2 && d - s < LAENGSTER_BALKEN; d++) {
          push(stripsByDay, new Date(d * DAY).toISOString().slice(0, 10), {
            text: ev.title, color: ev.color ?? '#4f7cff', startsHere: d === s, ownDate: ev.date,
            key: terminSchluessel('eigen', { id: ev.id, beginn: ev.date, time: ev.time, title: ev.title }),
          });
        }
      } else {
        push(byDay, ev.date, {
          icon: '★',
          text: ev.time ? `${ev.time} ${ev.title}` : ev.title,
          own: true,
          color: ev.color,
          tip: ownTip(ev),
          key: terminSchluessel('eigen', { id: ev.id, beginn: ev.date, time: ev.time, title: ev.title }),
        });
      }
    }
    return { byDay, stripsByDay };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceBoards, scope, linkedIds, show.tasks, show.gantt, show.miles, show.ics, show.konto, show.notiz, icsSichtbar, accEvents, meineSortiert]);

  const nav = (delta: number) => {
    if (view === 'jahr') {
      updateNodeData(id, { month: `${year + delta}-${String(month).padStart(2, '0')}` });
      return;
    }
    if (view === 'week') {
      const a = new Date(`${anchorIso}T12:00:00`);
      updateNodeData(id, { anchor: isoOf(new Date(a.getTime() + delta * 7 * DAY)) });
    } else {
      const d = new Date(year, month - 1 + delta, 1);
      updateNodeData(id, { month: ymOf(d) });
    }
  };

  const jump = (e: { boardId?: string; nodeId?: string }) => {
    if (!e.boardId || !e.nodeId) return;
    if (presenting) setPresenting(false);
    openBoard(e.boardId);
    focusNode(e.boardId, e.nodeId);
  };

  // ---------- M176/M177: eigene Termine (Klick auf einen Tag) ----------
  const addMyEvent = () => {
    if (!dayEdit || !evTitle.trim()) return;
    const ev: MyEvent = {
      id: Math.random().toString(36).slice(2, 10),
      date: dayEdit,
      title: evTitle.trim().slice(0, 80),
      time: /^\d{2}:\d{2}$/.test(evTime) ? evTime : undefined,
    };
    updateNodeData(id, { myEvents: [...myEvents, ev] });
    setEvTitle('');
    setEvTime('');
  };
  const removeMyEvent = (evId: string) =>
    updateNodeData(id, { myEvents: myEvents.filter((e) => e.id !== evId) });

  /** M177: Termin (neu oder geändert) speichern — bereinigt leere Felder */
  /** M531: „Bis" vor „Von" am selben Tag ist kein Termin — vorher wurde er so gespeichert (Ende vor dem Anfang) */
  const zeitFalsch = !!evEdit?.time && !!evEdit.end && evEdit.end < evEdit.time && !(evEdit.endDate && evEdit.endDate > evEdit.date);
  const saveEvent = () => {
    if (!evEdit || !evEdit.title.trim() || zeitFalsch) return;
    const clean: MyEvent = {
      ...evEdit,
      title: evEdit.title.trim().slice(0, 80),
      time: evEdit.time || undefined,
      end: evEdit.end || undefined,
      endDate: evEdit.endDate && evEdit.endDate > evEdit.date ? evEdit.endDate : undefined,
      place: evEdit.place?.trim() || undefined,
      note: evEdit.note?.trim() || undefined,
    };
    updateNodeData(id, {
      myEvents: evIsNew ? [...myEvents, clean] : myEvents.map((e) => (e.id === clean.id ? clean : e)),
    });
    setDayEdit(clean.date);
    setEvEdit(null);
    setLinkQuery('');
  };

  /** M177: Verknüpfungs-Ziel auflösen (Karte/Board) — null = gelöscht */
  const linkLabel = (link: NonNullable<MyEvent['link']>): string | null => {
    const b = boards.find((x) => x.id === link.boardId);
    if (!b) return null;
    if (!link.nodeId) return `Board: ${b.name}`;
    const n = b.nodes.find((x) => x.id === link.nodeId);
    if (!n) return null;
    return nodeToText(n).split('\n').find((l) => l.trim())?.trim().slice(0, 40) || 'Karte';
  };
  const jumpLink = (link: NonNullable<MyEvent['link']>) => {
    if (presenting) setPresenting(false);
    openBoard(link.boardId);
    if (link.nodeId) focusNode(link.boardId, link.nodeId);
  };
  /** M177: Karten-/Board-Suche für den Picker (ab 2 Zeichen, max. 8 Treffer) */
  const linkResults = (() => {
    const q = linkQuery.trim().toLowerCase();
    if (!evEdit || q.length < 2) return [];
    const out: Array<{ boardId: string; nodeId?: string; label: string; first?: string }> = [];
    for (const b of boards) {
      if (b.name.toLowerCase().includes(q)) out.push({ boardId: b.id, label: `Board: ${b.name}` });
      for (const n of b.nodes) {
        if (n.id === id || n.type === 'frame') continue;
        const first = nodeToText(n).split('\n').find((l) => l.trim())?.trim() ?? '';
        if (first.toLowerCase().includes(q)) {
          out.push({ boardId: b.id, nodeId: n.id, label: `${b.name} › ${first.slice(0, 40)}`, first });
        }
        if (out.length >= 8) return out;
      }
      if (out.length >= 8) break;
    }
    return out;
  })();

  /** Termin an Google Kalender ÜBERGEBEN: vorbefüllte Vorlage-URL — der
   *  Nutzer bestätigt in Google mit einem Klick (kein Schreib-Zugriff nötig).
   *  M177: mit Ende, Ort und Notiz. */
  const toGoogle = (ev: MyEvent) => {
    let dates: string;
    if (ev.time) {
      const f = (x: Date) =>
        `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}T${String(x.getHours()).padStart(2, '0')}${String(x.getMinutes()).padStart(2, '0')}00`;
      const start = new Date(`${ev.date}T${ev.time}:00`);
      const end = ev.end
        ? new Date(`${ev.endDate ?? ev.date}T${ev.end}:00`)
        : new Date(start.getTime() + 36e5);
      dates = `${f(start)}/${f(end <= start ? new Date(start.getTime() + 36e5) : end)}`;
    } else {
      const next = new Date(`${ev.endDate ?? ev.date}T12:00:00`);
      next.setDate(next.getDate() + 1);
      dates = `${ev.date.replace(/-/g, '')}/${isoOf(next).replace(/-/g, '')}`;
    }
    const extra = `${ev.note ? `&details=${encodeURIComponent(ev.note.slice(0, 500))}` : ''}${ev.place ? `&location=${encodeURIComponent(ev.place)}` : ''}`;
    window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.title)}&dates=${dates}${extra}`, '_blank');
  };
  const evIcs = (ev: MyEvent) => {
    downloadIcsEvents([{ title: ev.time ? `${ev.time} ${ev.title}` : ev.title, start: ev.date, end: ev.endDate }]);
    showToast('.ics erstellt – in Outlook/Apple Kalender öffnen und bestätigen.');
  };

  // ---------- ICS: Import, Abo, Export ----------
  const importIcsFile = async (file: File) => {
    const events = parseIcs(await file.text());
    if (events.length === 0) { showToast('Keine Termine in der Datei gefunden.'); return; }
    updateNodeData(id, { icsEvents: mergeEvents(icsEvents, events) });
    showToast(`${zahlWort(events.length, 'Termin', 'Termine')} importiert – als „Externe Termine" eingeblendet`);
  };

  const subscribeUrl = () => {
    const url = window.prompt('ICS-/webcal-URL abonnieren (z. B. veröffentlichter Outlook-/Google-Kalender):');
    if (!url?.trim()) return;
    updateNodeData(id, { icsUrls: [...icsUrls, url.trim()] });
    void refreshSubscriptions([...icsUrls, url.trim()]);
  };

  const refreshSubscriptions = async (urls = icsUrls) => {
    if (urls.length === 0) { showToast('Keine ICS-Abos vorhanden – erst eine URL abonnieren.'); return; }
    setBusy(true);
    let ok = 0, fail = 0, added = 0;
    let merged = icsEvents;
    for (const url of urls) {
      try {
        const events = await fetchIcsUrl(url);
        // „neu" über die Dedupe-Schlüssel zählen — die Längendifferenz lügt,
        // sobald mergeEvents auf 800 kappt (Audit R6-F8)
        const seen = new Set(merged.map((e) => `${e.title}|${e.start}`));
        added += events.filter((e) => !seen.has(`${e.title}|${e.start}`)).length;
        merged = mergeEvents(merged, events);
        ok++;
      } catch {
        fail++;
      }
    }
    updateNodeData(id, { icsEvents: merged });
    setBusy(false);
    showToast(fail === 0
      ? `Abos aktualisiert: ${zahlWort(added, 'neuer Termin', 'neue Termine')} aus ${zahlWort(ok, 'Kalender', 'Kalendern')}`
      : `${zahlWort(ok, 'Abo', 'Abos')} aktualisiert, ${fail} fehlgeschlagen – viele Server erlauben Browser-Zugriff (CORS) nicht; dann die .ics-Datei importieren.`);
  };

  /**
   * M270: Exportieren, was WIRKLICH gefragt ist — nicht nur das Sichtbare.
   *
   * Bisher ging ausschließlich der angezeigte Ausschnitt in die Datei. Wer
   * alle Termine eines Jahres nach Outlook bringen wollte, musste Monat für
   * Monat exportieren und zwölf Dateien zusammenführen. Jetzt entscheidet ein
   * Zeitraum, und „alles" ist ausdrücklich erlaubt.
   *
   * Wichtig ist der Unterschied zwischen den Quellen: Aufgaben, Zeitpläne,
   * importierte ICS-Termine und eigene Termine liegen VOLLSTÄNDIG vor — sie
   * lassen sich einfach filtern. Die Termine verbundener Konten (Google,
   * Microsoft 365) werden dagegen immer nur für den gerade sichtbaren
   * Zeitraum geholt. Für einen größeren Export müssen sie deshalb eigens
   * nachgeladen werden, sonst fehlten sie stillschweigend — und genau das
   * wäre der Fehler, den man erst in Outlook bemerkt.
   */
  const [exportOffen, setExportOffen] = useState(false);
  const [exVon, setExVon] = useState(`${new Date().getFullYear()}-01-01`);
  const [exBis, setExBis] = useState(`${new Date().getFullYear()}-12-31`);

  /** Eigener Termin → ICS-Eintrag (mit Uhrzeit, Ort und Notiz) */
  const alsIcs = (ev: MyEvent): IcsEvent => ({
    title: ev.title,
    start: ev.date,
    end: ev.endDate,
    startTime: ev.time,
    endTime: ev.end,
    place: ev.place,
    note: ev.note,
  });

  /**
   * Termine für einen Zeitraum einsammeln. `von`/`bis` leer = ohne Grenze.
   * Gibt zusätzlich zurück, ob Konto-Termine nachgeladen wurden — das gehört
   * in die Rückmeldung, damit niemand rätselt, was in der Datei steht.
   */
  const sammle = async (von?: string, bis?: string): Promise<{ events: IcsEvent[]; konto: number }> => {
    const drin = (iso: string) => (!von || iso >= von) && (!bis || iso <= bis);
    const events: IcsEvent[] = [];
    const eigeneIds = new Set(myEvents.map((e) => e.id));

    // Eigene Termine zuerst — nur sie tragen Uhrzeit, Ort und Notiz
    for (const ev of meineSortiert) {
      if (!drin(ev.date) && !(ev.endDate && drin(ev.endDate))) continue;
      events.push(alsIcs(ev));
    }
    // Aufgaben, Meilensteine, importierte Termine: aus dem Tagesraster,
    // aber OHNE die eigenen (die stehen schon vollständig oben)
    for (const [day, entries] of byDay) {
      if (!drin(day)) continue;
      for (const e of entries) {
        if (e.own) continue;
        events.push({ title: e.text, start: day });
      }
    }
    // Mehrtägiges (Zeitpläne, externe Termine) als EIN Termin mit Zeitspanne
    const spans = new Map<string, { start: string; end: string }>();
    for (const [day, strips] of stripsByDay) {
      if (!drin(day)) continue;
      for (const st of strips) {
        if (st.ownDate) continue;   // eigener mehrtägiger Termin — schon dabei
        const cur = spans.get(st.text);
        if (!cur) spans.set(st.text, { start: day, end: day });
        else {
          if (day < cur.start) cur.start = day;
          if (day > cur.end) cur.end = day;
        }
      }
    }
    for (const [t, span] of spans) events.push({ title: t, start: span.start, end: span.end });

    // Konto-Termine für GENAU diesen Zeitraum nachladen
    let konto = 0;
    if (show.konto && anyAccountConnected() && von && bis) {
      try {
        const { events: acc } = await fetchAccountEvents(new Date(`${von}T00:00:00`), new Date(`${bis}T23:59:59`));
        for (const ev of acc) {
          if (!drin(ev.date)) continue;
          events.push({ title: ev.title, start: ev.date, startTime: ev.time });
          konto += 1;
        }
      } catch { /* ohne Konto-Termine exportieren ist besser als gar nicht */ }
    }
    void eigeneIds;
    return { events, konto };
  };

  const exportVisible = () => {
    // Wirklich nur die SICHTBARE Ansicht exportieren — und mehrtägige
    // Streifen (Zeitpläne, externe Termine) als EINEN Termin mit Zeitspanne
    // statt sie ganz zu verlieren (Audit R6-F1)
    const visible = new Set(cells.map((c) => c.iso));
    const events: IcsEvent[] = [];
    for (const [day, entries] of byDay) {
      if (!visible.has(day)) continue;
      for (const e of entries) {
        const eigen = e.own ? myEvents.find((m) => m.date === day && e.text.includes(m.title)) : undefined;
        events.push(eigen ? alsIcs(eigen) : { title: e.text, start: day });
      }
    }
    const spans = new Map<string, { start: string; end: string }>();
    for (const [day, strips] of stripsByDay) {
      if (!visible.has(day)) continue;
      for (const s of strips) {
        const cur = spans.get(s.text);
        if (!cur) spans.set(s.text, { start: day, end: day });
        else {
          if (day < cur.start) cur.start = day;
          if (day > cur.end) cur.end = day;
        }
      }
    }
    for (const [title, span] of spans) events.push({ title, start: span.start, end: span.end });
    const n = downloadIcsEvents(events, 'pixinotes-kalender-sichtbar.ics');
    showToast(n ? `${n} sichtbare Einträge als .ics exportiert – in Outlook importierbar.` : 'Nichts zu exportieren.');
  };

  /** Export über einen Zeitraum (oder ohne Grenzen: alles) */
  const exportZeitraum = async (von?: string, bis?: string) => {
    setBusy(true);
    try {
      const { events, konto } = await sammle(von, bis);
      const name = von && bis
        ? `pixinotes-kalender-${von}-bis-${bis}.ics`
        : 'pixinotes-kalender-alle-termine.ics';
      const n = downloadIcsEvents(events, name);
      setExportOffen(false);
      if (!n) { showToast('In diesem Zeitraum liegt kein Termin.'); return; }
      const spanne = von && bis
        ? `${new Date(`${von}T12:00:00`).toLocaleDateString('de-DE')} – ${new Date(`${bis}T12:00:00`).toLocaleDateString('de-DE')}`
        : 'alle Zeiträume';
      showToast(`${zahlWort(n, 'Termin', 'Termine')} exportiert (${spanne})${konto ? `, davon ${konto} aus verbundenen Konten` : ''} – in Outlook über „Datei → Öffnen & Exportieren → Importieren" einlesen.`, false, 9000);
    } finally {
      setBusy(false);
    }
  };

  const clearIcs = () => {
    updateNodeData(id, { icsEvents: [], icsUrls: [] });
    showToast('Externe Termine & Abos entfernt.');
  };

  // ---------- Raster ----------
  let cells: Array<{ iso: string; day: number; inMonth: boolean }>;
  let title: string;
  if (view === 'jahr') {
    // Das Jahresraster baut sich unten selbst auf (zwölf Mini-Monate) —
    // `cells` bleibt leer und dient nur noch dem Export „Sichtbares".
    cells = [];
    for (let m = 0; m < 12; m++) {
      const tage = new Date(year, m + 1, 0).getDate();
      for (let t = 1; t <= tage; t++) {
        cells.push({ iso: `${year}-${String(m + 1).padStart(2, '0')}-${String(t).padStart(2, '0')}`, day: t, inMonth: true });
      }
    }
    title = String(year);
  } else if (view === 'week') {
    const a = new Date(`${anchorIso}T12:00:00`);
    const mondayT = a.getTime() - ((a.getDay() + 6) % 7) * DAY;
    cells = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mondayT + i * DAY);
      return { iso: isoOf(d), day: d.getDate(), inMonth: true };
    });
    const mo = new Date(mondayT);
    const so = new Date(mondayT + 6 * DAY);
    title = `${mo.getDate()}.${mo.getMonth() + 1}. – ${so.getDate()}.${so.getMonth() + 1}.${so.getFullYear()}`;
  } else {
    const first = new Date(year, month - 1, 1);
    const startOffset = (first.getDay() + 6) % 7;
    cells = Array.from({ length: 42 }, (_, i) => {
      const d = new Date(year, month - 1, i - startOffset + 1);
      return { iso: isoOf(d), day: d.getDate(), inMonth: d.getMonth() === month - 1 };
    });
    title = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  }

  const maxEntries = view === 'week' ? 8 : 3;
  /** M471: Die ersten Einträge eines Tages — ein markierter Termin rückt dabei immer in die Sichtbaren */
  const sichtbar = (liste: CalEntry[]): CalEntry[] => {
    const i = markiert ? liste.findIndex((e) => e.key === markiert) : -1;
    if (i < maxEntries) return liste.slice(0, maxEntries);
    return [...liste.slice(0, maxEntries - 1), liste[i]];
  };

  return (
    <div className="cal-body">
      {/* M160: Kopfzeile ziehbar — nur die Knopfleiste rechts ist Bedienfläche */}
      <div className="cal-head">
        <span className="cal-title">{title}</span>
        <span className="cal-nav nodrag">
          {/* M313: Ein Umschalter für die Ansicht, die Navigation, ein ⋯ — die
              Quelle (alle Boards · dieses Board · Verbunden) liegt im ⋯ */}
          <button
            onClick={() => {
              /* M520: Der Wechsel der Ansicht bleibt, wo man gerade ist. Vorher sprang Monat → Woche immer auf die
                 heutige Woche (wer im März 2027 blätterte, stand wieder im November 2026), und Woche → Jahr zeigte
                 das Jahr des zuletzt gezeigten MONATS statt das der Woche. „Heute" bleibt beweglich: Liegt heute im
                 gezeigten Zeitraum, wird nichts festgeschrieben (sonst stünde die Woche in vierzehn Tagen noch hier). */
              const heuteYm = todayIso.slice(0, 7);
              if (view === 'month') updateNodeData(id, { view: 'week', anchor: ym === heuteYm ? undefined : `${ym}-01` });
              else if (view === 'week') {
                const wocheYm = anchorIso.slice(0, 7);
                updateNodeData(id, { view: 'jahr', month: wocheYm === heuteYm ? undefined : wocheYm });
              } else updateNodeData(id, { view: 'month' });
            }}
            title="Ansicht umschalten: Monat → Woche → Jahr"
          >
            {view === 'month' ? 'Woche' : view === 'week' ? 'Jahr' : 'Monat'}
          </button>
          <button onClick={() => nav(-1)} title="Zurück" aria-label="Zurück"><IChevronL size={13} /></button>
          <button onClick={() => updateNodeData(id, { month: undefined, anchor: undefined })} title="Zu heute">heute</button>
          <button onClick={() => nav(1)} title="Weiter" aria-label="Weiter"><IChevronR size={13} /></button>
          <button
            className={menu ? 'on' : ''}
            onClick={() => setMenu((o) => !o)}
            title="Mehr: Quelle, Anzeige, ICS-Import/-Abo/-Export, Konto"
            aria-label="Mehr"
            aria-haspopup="menu"
            aria-expanded={menu}
          >
            <IMore size={13} />
          </button>
        </span>
      </div>
      {menu && (
        <div className="cal-menu nodrag">
          <div className="cal-menu-col">
            <div className="cal-menu-label">Quelle</div>
            {/* M169/M313: Mit Verbindungen gibt es drei Quellen (… → Verbunden),
                ohne zwei — die Wahl wird an der Karte gespeichert */}
            {([['all', 'Alle Boards'], ['board', 'Nur dieses Board'], ...(linkedIds.size ? [['linked', `Nur verbundene Karten (${linkedIds.size})`]] : [])] as Array<['all' | 'board' | 'linked', string]>).map(([k, label]) => (
              <label key={k} className="cal-menu-check">
                <input type="radio" name={`cal-scope-${id}`} checked={scope === k} onChange={() => updateNodeData(id, { scope: k })} />
                {label}
              </label>
            ))}
            <div className="cal-menu-label">Anzeigen</div>
            {(Object.keys(SHOW_LABEL) as Array<keyof ShowFlags>).map((k) => (
              <label key={k} className="cal-menu-check">
                <input
                  type="checkbox"
                  checked={show[k]}
                  onChange={(e) => updateNodeData(id, { show: { ...show, [k]: e.target.checked } })}
                />
                {SHOW_LABEL[k]}
              </label>
            ))}
          </div>
          <div className="cal-menu-col">
            <div className="cal-menu-label">Termine (ICS – Outlook/Google/Apple)</div>
            <button disabled={busy} onClick={() => fileRef.current?.click()}>.ics-Datei importieren…</button>
            <button disabled={busy} onClick={subscribeUrl}>ICS-URL abonnieren…</button>
            <button disabled={busy} onClick={() => void refreshSubscriptions()}>
              {busy ? 'aktualisiere…' : `Abos aktualisieren (${icsUrls.length})`}
            </button>
            <button disabled={busy} onClick={exportVisible}>Sichtbares als .ics exportieren</button>
            <button disabled={busy} onClick={() => setExportOffen((o) => !o)}>
              Alle Termine / Zeitraum exportieren…
            </button>
            {exportOffen && (
              <div className="cal-export">
                <div className="cal-export-schnell">
                  <button disabled={busy} onClick={() => void exportZeitraum()}>Alle Termine</button>
                  <button
                    disabled={busy}
                    onClick={() => void exportZeitraum(`${year}-01-01`, `${year}-12-31`)}
                  >
                    Jahr {year}
                  </button>
                  <button
                    disabled={busy}
                    onClick={() => {
                      const heute = new Date();
                      const bis = new Date(heute.getFullYear(), heute.getMonth() + 12, heute.getDate());
                      void exportZeitraum(isoOf(heute), isoOf(bis));
                    }}
                  >
                    Nächste 12 Monate
                  </button>
                </div>
                <div className="cal-export-spanne">
                  <label>Von <input type="date" value={exVon} onChange={(e) => setExVon(e.target.value)} /></label>
                  <label>bis <input type="date" value={exBis} onChange={(e) => setExBis(e.target.value)} /></label>
                  <button
                    disabled={busy || !exVon || !exBis || exBis < exVon}
                    onClick={() => void exportZeitraum(exVon, exBis)}
                  >
                    Zeitraum exportieren
                  </button>
                </div>
                <div className="cal-export-hinweis">
                  Nimmt <b>alle</b> Termine des Zeitraums mit, nicht nur die angezeigten – mit
                  Uhrzeit, Ort und Notiz. Termine verbundener Konten werden für den Zeitraum
                  eigens nachgeladen (bei „Alle Termine" nicht, dort fehlt die Zeitgrenze).
                </div>
              </div>
            )}
            {(icsEvents.length > 0 || icsUrls.length > 0) && (
              <button disabled={busy} onClick={clearIcs}>Externe Termine entfernen ({icsEvents.length})</button>
            )}
            <input
              ref={fileRef} type="file" accept=".ics,text/calendar" style={{ display: 'none' }}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importIcsFile(f); e.target.value = ''; }}
            />
            <div className="cal-menu-label">Konten (Google/Microsoft 365)</div>
            {anyAccountConnected() ? (
              <>
                <button
                  disabled={busy}
                  title="Termine der verbundenen Konten neu laden"
                  onClick={() => { invalidateAccountEvents(); setAccTick((t) => t + 1); showToast('⟳ Konto-Termine werden aktualisiert …'); }}
                >
                  Konto-Termine aktualisieren ({accEvents.length})
                </button>
                {accError && <div className="cal-menu-err">{accError}</div>}
              </>
            ) : (
              <button
                title="Google oder Microsoft 365 verbinden (Einstellungen → Konten & Kalender)"
                onClick={() => useBoard.getState().setSettingsOpen(true, 'kalender')}
              >
                Konto verbinden… (Einstellungen)
              </button>
            )}
          </div>
        </div>
      )}
      {/* M270: Jahresansicht — zwölf Mini-Monate. Gezeigt wird nicht der
          Inhalt jedes Tages (dafür ist kein Platz), sondern WO etwas liegt:
          Ein Tag mit Einträgen ist gefüllt, je mehr desto kräftiger. Klick auf
          einen Tag führt in den Monat, Klick auf den Monatsnamen ebenfalls. */}
      {view === 'jahr' ? (
        <div className="cal-jahr nodrag nowheel">
          {Array.from({ length: 12 }, (_, m) => {
            const erster = new Date(year, m, 1);
            const versatz = (erster.getDay() + 6) % 7;
            const tage = new Date(year, m + 1, 0).getDate();
            const felder = Array.from({ length: versatz + tage }, (_, i) => (i < versatz
              ? null
              : `${year}-${String(m + 1).padStart(2, '0')}-${String(i - versatz + 1).padStart(2, '0')}`));
            return (
              <div className="cal-jahr-monat" key={m}>
                <button
                  className="cal-jahr-kopf"
                  title={`${erster.toLocaleDateString('de-DE', { month: 'long' })} ${year} öffnen`}
                  onClick={() => updateNodeData(id, { view: 'month', month: `${year}-${String(m + 1).padStart(2, '0')}` })}
                >
                  {erster.toLocaleDateString('de-DE', { month: 'short' })}
                </button>
                <div className="cal-jahr-raster">
                  {wochentagBuchstaben().map((b, i) => <span key={WEEKDAYS[i]} className="cal-jahr-dow">{b}</span>)}
                  {felder.map((iso, i) => {
                    if (!iso) return <span key={`l${i}`} />;
                    const anzahl = (byDay.get(iso)?.length ?? 0) + (stripsByDay.get(iso)?.length ?? 0);
                    const namen = [
                      ...(byDay.get(iso) ?? []).map((e) => e.text),
                      ...(stripsByDay.get(iso) ?? []).map((x) => x.text),
                    ].slice(0, 6);
                    return (
                      <button
                        key={iso}
                        className={`cal-jahr-tag ${anzahl ? `voll v${Math.min(anzahl, 3)}` : ''} ${iso === todayIso ? 'heute' : ''}`}
                        title={anzahl
                          ? `${new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE')} – ${zahlWort(anzahl, 'Eintrag', 'Einträge')}:\n${namen.join('\n')}`
                          : `${new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE')} – Klick öffnet den Monat`}
                        onClick={() => updateNodeData(id, { view: 'month', month: `${year}-${String(m + 1).padStart(2, '0')}` })}
                      >
                        {i - versatz + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
      <div className={`cal-grid nodrag nowheel ${view === 'week' ? 'week' : ''}`} data-tipp-oeffnet="">
        {WEEKDAYS.map((w) => <div key={w} className="cal-dow">{w}</div>)}
        {cells.map((c) => (
          <div
            key={c.iso}
            className={`cal-cell ${c.inMonth ? '' : 'out'} ${c.iso === todayIso ? 'today' : ''}`}
            title="Klick: eigenen Termin an diesem Tag eintragen"
            onClick={() => { setDayEdit(c.iso); setEvEdit(null); setEvTitle(''); setEvTime(''); setDetail(null); }}
          >
            <span className="cal-daynum">{c.day}</span>
            {(stripsByDay.get(c.iso) ?? []).slice(0, 3).map((s, i) => (
              <button
                key={`s${i}`}
                className={`cal-strip ${s.ext ? 'ext' : ''} ${s.key && s.key === markiert ? 'markiert' : ''}`}
                translate="no"
                style={streifenStil(s.color, s.ext)}
                title={s.ownDate ? `${s.text} (eigener Termin – Klick öffnet ihn)` : `${s.text}${s.ext ? ' (extern)' : ' – zur Karte springen'}`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (s.ownDate) { setDayEdit(s.ownDate); setEvEdit(null); }
                  else if (s.termin) { setDayEdit(null); setDetail(s.termin); setMarkiert(s.termin.key); }
                  else jump(s);
                }}
              >
                {s.startsHere || cells[0].iso === c.iso ? s.text : ' '}
              </button>
            ))}
            {sichtbar(byDay.get(c.iso) ?? []).map((e, i) => (
              <button
                key={i}
                className={`cal-chip ${e.urgent ? 'urgent' : ''} ${e.ext ? 'ext' : ''} ${e.own ? 'own' : ''} ${e.key && e.key === markiert ? 'markiert' : ''}`}
                translate="no"
                style={e.color ? { borderLeftColor: e.color } : undefined}
                title={e.own ? (e.tip ?? e.text) : e.termin ? `${e.tip ?? e.text} – Klick zeigt den Termin` : `${e.text}${e.ext ? ' (externer Termin)' : ' – zur Karte springen'}`}
                aria-current={e.key && e.key === markiert ? 'true' : undefined}
                onClick={(ev) => {
                  ev.stopPropagation();
                  if (e.own) { setDayEdit(c.iso); setEvEdit(null); setEvTitle(''); setEvTime(''); }
                  else if (e.termin) { setDayEdit(null); setDetail(e.termin); setMarkiert(e.termin.key); }
                  else jump(e);
                }}
              >
                {e.icon} {e.text}
              </button>
            ))}
            {(byDay.get(c.iso)?.length ?? 0) > maxEntries && (
              <span className="cal-more">+{byDay.get(c.iso)!.length - maxEntries}</span>
            )}
          </div>
        ))}
      </div>
      )}
      {dayEdit && !evEdit && (
        /* M176: Tages-Editor — Schnell-Eingabe + Terminliste; Klick auf einen
           Termin öffnet den Detail-Editor (M177) */
        <div className="cal-menu cal-dayedit nodrag">
          <div className="cal-dayedit-head">
            <b>{new Date(`${dayEdit}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}</b>
            <button title="Schließen" onClick={() => setDayEdit(null)}>✕</button>
          </div>
          <div className="cal-dayedit-add">
            <input
              autoFocus
              placeholder="Neuer Termin …"
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addMyEvent(); if (e.key === 'Escape') setDayEdit(null); }}
            />
            <input
              type="time"
              value={evTime}
              title="Uhrzeit (optional)"
              onChange={(e) => setEvTime(e.target.value)}
            />
            <button disabled={!evTitle.trim()} title="Termin eintragen" onClick={addMyEvent}>＋</button>
          </div>
          {meineSortiert.filter((e) => e.date === dayEdit || (e.endDate && e.date <= dayEdit && e.endDate >= dayEdit)).map((ev) => (
            <div key={ev.id} className="cal-dayedit-row">
              <button
                className="cal-dayedit-title"
                translate="no"
                style={ev.color ? { color: farbeAlsSchrift(ev.color, menuGrund) } : undefined}
                title={`${ownTip(ev)} – Klick: bearbeiten`}
                onClick={() => { setEvEdit({ ...ev }); setEvIsNew(false); setLinkQuery(''); }}
              >
                ★ {ev.time ? `${ev.time} · ` : ''}{ev.title}
                {ev.place ? <span className="cal-dayedit-sub"> <IOrt size={11} /> {ev.place}</span> : null}
                {ev.link ? <span className="cal-dayedit-sub"> <ILink size={11} /></span> : null}
              </button>
              <button title="An Google Kalender übergeben – öffnet Google mit vorausgefülltem Termin, dort mit einem Klick speichern" onClick={() => toGoogle(ev)}>→G</button>
              <button title="Als .ics-Datei – in Outlook/Apple Kalender öffnen" onClick={() => evIcs(ev)}>.ics</button>
              <button title="Termin löschen" onClick={() => removeMyEvent(ev.id)}>✕</button>
            </div>
          ))}
          <div className="cal-dayedit-more">
            <button
              onClick={() => {
                setEvEdit({ id: Math.random().toString(36).slice(2, 10), date: dayEdit, title: evTitle.trim() });
                setEvIsNew(true);
                setLinkQuery('');
              }}
            >＋ Termin mit Details</button>
            <button
              title="Eine vorhandene Karte als Termin eintragen: Karte suchen – Titel und Verknüpfung werden übernommen"
              onClick={() => {
                setEvEdit({ id: Math.random().toString(36).slice(2, 10), date: dayEdit, title: '' });
                setEvIsNew(true);
                setLinkQuery('');
              }}
            >Karte als Termin…</button>
          </div>
          <div className="cal-dayedit-foot">
            Klick auf einen Termin = bearbeiten · „→G"/.ics übergibt an deinen echten Kalender · Rückrichtung: Konto/ICS-Abo (Einstellungen)
          </div>
        </div>
      )}
      {detail && !dayEdit && (() => {
        /* M471: ein einzelner externer Termin (Konto oder ICS) — Zeit, Ort, Quelle und der Weg zum Original */
        const link = fremdeWebAdresse(detail.link);
        const zu = () => { setDetail(null); setMarkiert(null); setTerminMarke(null); };
        return (
          <div className="cal-menu cal-dayedit cal-termin nodrag" role="dialog" aria-label="Termin">
            <div className="cal-dayedit-head">
              <b translate="no">{detail.title}</b>
              <button title="Schließen" aria-label="Schließen" onClick={zu}>✕</button>
            </div>
            <div className="cal-termin-zeile">
              {new Date(`${detail.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}
              {' · '}{terminZeit(detail)}
            </div>
            {detail.place && <div className="cal-termin-zeile" translate="no"><IOrt size={11} /> {detail.place}</div>}
            <div className="cal-termin-zeile cal-termin-quelle">{kontoKennung(detail.quelle)}</div>
            {link && (
              <a className="cal-termin-link" href={link} target="_blank" rel="noopener noreferrer">
                {detail.quelle === 'google' ? 'In Google Kalender öffnen' : 'In Outlook öffnen'}
              </a>
            )}
          </div>
        );
      })()}
      {dayEdit && evEdit && (
        /* M177: Detail-Editor — alle Termin-Felder + Karten-/Board-Verknüpfung */
        <div className="cal-menu cal-dayedit cal-evform nodrag">
          <div className="cal-dayedit-head">
            <b>{evIsNew ? 'Neuer Termin' : 'Termin bearbeiten'}</b>
            <button title="Zurück zur Tagesliste (ohne Speichern)" onClick={() => { setEvEdit(null); setLinkQuery(''); }}>✕</button>
          </div>
          <input
            className="cal-evform-title"
            autoFocus
            placeholder="Titel …"
            value={evEdit.title}
            onChange={(e) => setEvEdit({ ...evEdit, title: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') saveEvent(); }}
          />
          <div className="cal-evform-grid">
            <label>Datum
              <input type="date" value={evEdit.date} onChange={(e) => e.target.value && setEvEdit({ ...evEdit, date: e.target.value })} />
            </label>
            <label>Von
              <input type="time" value={evEdit.time ?? ''} onChange={(e) => setEvEdit({ ...evEdit, time: e.target.value || undefined })} />
            </label>
            <label>Bis
              <input type="time" value={evEdit.end ?? ''} aria-invalid={zeitFalsch || undefined} onChange={(e) => setEvEdit({ ...evEdit, end: e.target.value || undefined })} />
            </label>
            <label title="Enddatum für mehrtägige Termine – erscheint als farbiger Streifen">Bis-Datum
              <input type="date" value={evEdit.endDate ?? ''} onChange={(e) => setEvEdit({ ...evEdit, endDate: e.target.value || undefined })} />
            </label>
          </div>
          {zeitFalsch && (
            <div className="cal-evform-fehler" role="alert" data-taste="cal-zeit-fehler">
              „Bis" liegt vor „Von". Zeiten tauschen oder für mehrere Tage ein Bis-Datum setzen.
              <button onClick={() => setEvEdit({ ...evEdit, time: evEdit.end, end: evEdit.time })}>Tauschen</button>
            </div>
          )}
          <input
            placeholder="Ort (optional)"
            value={evEdit.place ?? ''}
            onChange={(e) => setEvEdit({ ...evEdit, place: e.target.value })}
          />
          <textarea
            className="cal-evform-note"
            placeholder="Notiz (optional)"
            rows={2}
            value={evEdit.note ?? ''}
            onChange={(e) => setEvEdit({ ...evEdit, note: e.target.value })}
          />
          <div className="cal-evform-colors">
            {EV_COLORS.map((c) => (
              <button
                key={c}
                className={`cal-evform-dot ${evEdit.color === c ? 'on' : ''}`}
                style={{ background: c }}
                title="Termin-Farbe"
                onClick={() => setEvEdit({ ...evEdit, color: evEdit.color === c ? undefined : c })}
              />
            ))}
          </div>
          {evEdit.link ? (
            <div className="cal-evform-link">
              <ILink size={12} />
              <button
                className="cal-dayedit-title"
                translate={linkLabel(evEdit.link) ? 'no' : undefined}
                title={linkLabel(evEdit.link) ? 'Zur verknüpften Karte springen' : 'Ziel wurde gelöscht'}
                onClick={() => linkLabel(evEdit.link!) && jumpLink(evEdit.link!)}
              >
                {linkLabel(evEdit.link) ?? 'Ziel gelöscht'}
              </button>
              <button title="Verknüpfung entfernen" onClick={() => setEvEdit({ ...evEdit, link: undefined })}>✕</button>
            </div>
          ) : (
            <div className="cal-evform-pick">
              <input
                placeholder="Karte/Board verknüpfen – suchen …"
                value={linkQuery}
                onChange={(e) => setLinkQuery(e.target.value)}
              />
              {linkResults.map((r) => (
                <button
                  key={`${r.boardId}|${r.nodeId ?? ''}`}
                  className="cal-evform-hit"
                  translate="no"
                  onClick={() => {
                    setEvEdit({
                      ...evEdit,
                      link: { boardId: r.boardId, nodeId: r.nodeId },
                      // „Karte als Termin": leerer Titel übernimmt die Kartenzeile
                      title: evEdit.title.trim() ? evEdit.title : (r.first ?? evEdit.title),
                    });
                    setLinkQuery('');
                  }}
                >{r.label}</button>
              ))}
            </div>
          )}
          <div className="cal-evform-actions">
            <button className="cal-evform-save" disabled={!evEdit.title.trim() || zeitFalsch} onClick={saveEvent}>Speichern</button>
            {!evIsNew && (
              <>
                <button title="An Google Kalender übergeben" onClick={() => toGoogle(evEdit)}>→G</button>
                <button title="Als .ics-Datei" onClick={() => evIcs(evEdit)}>.ics</button>
                <button
                  title="Termin löschen"
                  onClick={() => { removeMyEvent(evEdit.id); setEvEdit(null); }}
                ><ITrash size={14} /></button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Kalender als Karte auf dem Whiteboard. */
/** M390: Balken und mehrtägige Termine bis zwei Jahre — bei 120 Tagen rissen lange Vorgänge mitten im Lauf ab */
const LAENGSTER_BALKEN = 732;

export function CalendarCard({ id, data, selected }: NodeProps<CalendarNode>) {
  return (
    <CardShell id={id} selected={selected} minWidth={340} minHeight={280} className="cal-card">
      <CalendarBody id={id} data={data} />
    </CardShell>
  );
}
