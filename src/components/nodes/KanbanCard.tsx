import { nachLazy } from '../../lib/nachLazy';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { NodeProps } from '@xyflow/react';
import { mutedHistory, runDerived, useBoard, useKarteFest } from '../../store';
import { makeTicketDrag, type DropTarget } from '../../lib/dragTickets';
import {
  kanbanCols, mitSpalte, openSubs, ticketBlockers, uid, wipFull, wipLimitOf,
  type GanttData, type KanbanData, type KanbanItem, type KanbanNode, type TimeData,
} from '../../types';
import { annotateCheckBlock, collectListTasks, collectTasks, formatDueShort, stripStatusMark, urgencyFor } from '../../lib/tasks';
import { linkedNeighborIds } from '../../lib/links';
import { fmtHM, linkedOfType, timeSums } from '../../lib/moduleFeeds';
import { nodeToText } from '../../lib/serialize';
import { AUTO_ARCHIV_STANDARD_TAGE, archiviere, autoArchivLauf, holeZurueck } from '../../lib/ticketArchiv';
import { IArchive, IArchiveRestore, ICalendar, IChevronL, IChevronR, ICompact, IDownload, IFolder, IMore, IPlus, IRedo, ISearch, ISettings, IX, ILock, ILink, ITimer, ITrash, IPerson, IGriff } from '../Icons';
import { arbeitMelden } from '../../lib/arbeitsEreignis';
import { CardShell } from './CardShell';
import { insBild } from '../EbenenMenu';
import { DragTitle } from './DragTitle';

import { KartenSymbol } from '../KartenSymbol';
import { t, zahlWort } from '../../lib/sprache';
import { tageSeit, zeitLang } from '../../lib/kartenZeit';
import { useNutzerBoards } from '../../lib/eingang';
import { textSprache, trennbar } from '../../lib/silben';
import { liveVerbunden } from '../../lib/liveStand';
import { ticketsSetzen, useKanbanLive } from '../../lib/kanbanLive';

/** M487: Titel und Beschreibung eines Tickets gemeinsam tippen — nachgeladen, nur im Live-Board (./KanbanGemeinsam.tsx) */
const KanbanFeld = nachLazy(() => import('./KanbanGemeinsam'));
/** M498: hält im Live-Board die gemeinsame Sitzung der Karte (Felder, Checkliste, Reihenfolge) — ebenfalls nachgeladen */
const KanbanHalter = nachLazy(() => import('./KanbanGemeinsam').then((m) => ({ default: m.KanbanHalter })));

const TAG_RE = /#([\p{L}\d_-]{2,20})/gu;
const TAG_MS = 86_400_000;

/** M470: „seit 3 Tagen in „In Arbeit"" – nur für Tickets mit eigenem Stempel (ältere ohne zeigen nichts Erfundenes) */
function spaltenZeitText(it: KanbanItem, spalte: string): string | null {
  if (typeof it.spalteSeit !== 'number') return null;
  const tage = Math.max(0, tageSeit(it.spalteSeit));
  return tage === 0
    ? t('seit heute in „{0}“').replace('{0}', spalte)
    : t('seit {0} in „{1}“').replace('{0}', zahlWort(tage, 'Tag', 'Tagen')).replace('{1}', spalte);
}

/** #Tags aus einem Ticket-Text ziehen (Trello-Labels light: einfach #tag tippen) */
const tagsOf = (text: string): string[] => [...text.matchAll(TAG_RE)].map((m) => m[1].toLowerCase());

/** M295: Zeitgruppen der Erledigt-Spalte */
type DoneGruppe = 'heute' | 'woche' | 'aelter';

/** Alle Tags eines Tickets — Titel UND Beschreibung zählen (M121) */
const ticketTags = (it: KanbanItem): string[] =>
  [...new Set(tagsOf(`${it.text} ${it.note ?? ''}`))];

/** Deterministische Label-Farbe je Tag (M121): gleicher Tag = gleiche Farbe */
const tagHue = (tag: string): number => {
  let h = 0;
  for (let i = 0; i < tag.length; i += 1) h = (h * 31 + tag.charCodeAt(i)) % 360;
  return h;
};

/** Kurzdatum für Archiv-Zeilen und Ticket-Fenster (M293): „03.09.26" */
const kurzDatum = (iso?: string): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
};

/** Tage-Eingabe der Automatik bereinigen (M293): 1–365, Unsinn wird zur Voreinstellung */
const saubereTage = (v: number): number => Math.max(1, Math.min(365, Math.round(v) || AUTO_ARCHIV_STANDARD_TAGE));

/**
 * Der eigentliche Kanban-Inhalt — geteilt zwischen Board-Karte und
 * Präsentations-Folie. Spalten sind frei benennbar und in der Anzahl
 * variabel (➕/✕); die letzte Spalte ist immer „Erledigt" (🎉 + Durchstreichen).
 */
export function KanbanBody({ id, data }: { id: string; data: KanbanData }) {
  // M498: Steht im Live-Board die gemeinsame Sitzung der Karte, zeigt das Kanban den gemeinsamen Stand (Felder,
  // Checklisten, Reihenfolge aus dem Y-Dokument) — sofort bei allen, nicht erst, wenn der Schreiber gesichert hat
  const boardIdHier = useBoard((s) => s.activeId);
  const { live: kanbanGemeinsam, version: gemeinsamStand } = useKanbanLive(boardIdHier, id);
  const kanban = useMemo<KanbanData>(() => {
    if (!kanbanGemeinsam) return data;
    const items = kanbanGemeinsam.anwenden(data.items);
    return items === data.items ? data : { ...data, items };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, kanbanGemeinsam, gemeinsamStand]);
  const updateNodeData = useBoard((s) => s.updateNodeData);
  const showToast = useBoard((s) => s.showToast);
  const boards = useNutzerBoards();   // M478: ohne den Eingang
  const openBoard = useBoard((s) => s.openBoard);
  const focusNode = useBoard((s) => s.focusNode);
  const setPresenting = useBoard((s) => s.setPresenting);
  const [newText, setNewText] = useState('');
  const [editingDue, setEditingDue] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  // M487: Im Live-Board tippen mehrere zugleich im Ticket-Fenster (Yjs). Einmal live, bleibt es dabei; lädt der
  // Yjs-Teil nicht, gelten wieder die gewohnten Felder (`feldAllein`). Gefragt wird beim Zeichnen — also spätestens,
  // wenn das Ticket-Fenster aufgeht (kein Takt je Kanban-Karte für jede Änderung der Runde).
  const jeLive = useRef(false);
  if (liveVerbunden(boardIdHier)) jeLive.current = true;
  const [feldAllein, setFeldAllein] = useState(false);
  const feldFest = useKarteFest((data as { von?: string }).von);
  const gemeinsameFelder = jeLive.current && !feldAllein;
  // Filterleiste (Trello-Stil): Textsuche, Schnellfilter, #Tag, Quell-Board.
  // Bewusst NICHT persistiert — Filter sind eine Ansicht, kein Zustand.
  const [filterOpen, setFilterOpen] = useState(false);
  // M295: Das ⋯-Menü der Kopfzeile (Portal, wie das Ebenen-Menü) — sechs
  // Symbolknöpfe waren zu viele, jetzt sind es Filter und ⋯.
  const [menuPos, setMenuPos] = useState<{ x: number; y: number; hoch: boolean } | null>(null);
  // M347: ganz ins Bild — die geschätzte Breite (260) passte am Finger nicht
  useLayoutEffect(() => { if (menuPos) insBild(menuRef.current); }, [menuPos]);
  const menuKnopf = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!menuPos) return;
    const zu = (e: PointerEvent) => {
      const z = e.target;
      if (!(z instanceof Node)) return;
      if (menuKnopf.current?.contains(z) || menuRef.current?.contains(z)) return;
      setMenuPos(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuPos(null); };
    window.addEventListener('pointerdown', zu, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', zu, true); window.removeEventListener('keydown', esc, true); };
  }, [menuPos]);
  // M295: Welche Zeitgruppen der Erledigt-Spalte sind zugeklappt? „Älter"
  // von Anfang an — das ist der Teil, der die Spalte lang macht. Ansicht,
  // kein Zustand: nicht persistiert.
  const [doneZu, setDoneZu] = useState<Set<DoneGruppe>>(() => new Set<DoneGruppe>(['aelter']));
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState<'alle' | 'faellig' | 'ueberfaellig'>('alle');
  const [tagFilter, setTagFilter] = useState('');
  const [boardFilter, setBoardFilter] = useState('');
  // Fokus EINMAL beim Öffnen aufs Panel — sonst wirkt Esc erst nach Feld-Klick.
  // (Kein Callback-Ref: der würde bei jedem Tipp-Rerender den Fokus klauen.)
  const detailRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (detailId) detailRef.current?.focus();
  }, [detailId]);

  // Ticket-Ziehen (M119, ab M215 auf Pointer-Events): funktioniert an Maus UND
  // Finger, zwischen Spalten und innerhalb einer Spalte. Die Pfeile bleiben
  // als barrierefreier Weg ohne Ziehen erhalten.
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<DropTarget | null>(null);
  const gezogen = useRef(false);
  const dragOverCol = dropAt?.col ?? null;
  // WIP-Limit-Inline-Editor (M119): Spaltenindex mit offenem Zahlenfeld
  const [wipEdit, setWipEdit] = useState<number | null>(null);

  // Abhängigkeits-Pfeile (M119): SVG-Overlay über den Spalten — von jedem
  // Vorgänger-Ticket zum abhängigen Ticket (rot = blockiert noch, grün = frei)
  const colsRef = useRef<HTMLDivElement | null>(null);
  const [depPaths, setDepPaths] = useState<Array<{ d: string; open: boolean }>>([]);
  const doneIdx = kanbanCols(kanban).length - 1;
  useEffect(() => {
    const host = colsRef.current;
    if (!host) return;
    const calc = () => {
      const rect = host.getBoundingClientRect();
      // React Flow skaliert per CSS-Transform — Bildschirm-Px zurückrechnen
      const scale = host.offsetWidth > 0 ? rect.width / host.offsetWidth : 1;
      const paths: Array<{ d: string; open: boolean }> = [];
      for (const it of kanban.items) {
        for (const depId of it.deps ?? []) {
          const from = host.querySelector(`[data-kid="${depId}"]`);
          const to = host.querySelector(`[data-kid="${it.id}"]`);
          if (!from || !to) continue;
          const f = from.getBoundingClientRect();
          const t = to.getBoundingClientRect();
          const x1 = (f.right - rect.left) / scale + host.scrollLeft;   // M618: am Telefon rollen die Spalten waagerecht
          const y1 = (f.top + f.height / 2 - rect.top) / scale;
          const x2 = (t.left - rect.left) / scale + host.scrollLeft;
          const y2 = (t.top + t.height / 2 - rect.top) / scale;
          const dep = kanban.items.find((x) => x.id === depId);
          const open = !!dep && dep.col < doneIdx;
          const bend = Math.max(22, Math.abs(x2 - x1) / 2);
          paths.push({ d: `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`, open });
        }
      }
      setDepPaths(paths);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(host);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kanban.items, doneIdx, query, quick, tagFilter, boardFilter, kanban.groupBy, doneZu, kanban.kompakt]);

  const cols = kanbanCols(kanban);
  const done = cols.length - 1;

  // M498: Änderungen an bestehenden Tickets im Live-Board über das Y-Dokument (lib/kanbanLive.ts), sonst wie bisher
  const setItems = (items: KanbanItem[]) => ticketsSetzen(boardIdHier, id, kanban.items, items, () => updateNodeData(id, { items }));
  const patchItem = (itemId: string, patch: Partial<KanbanItem>) =>
    setItems(kanban.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
  // M498: Checklisten-Punkt an eine andere Stelle (Griff ziehen, Alt+↑/↓)
  const [ziehPunkt, setZiehPunkt] = useState<string | null>(null);
  const punktVerschieben = (it: KanbanItem, sid: string, ziel: number) => {
    const subs = it.subs ?? [];
    const von = subs.findIndex((x) => x.id === sid);
    const nach = Math.max(0, Math.min(subs.length - 1, ziel));
    if (von < 0 || von === nach) return;
    const neu = [...subs];
    const [p] = neu.splice(von, 1);
    neu.splice(nach, 0, p);
    patchItem(it.id, { subs: neu });
  };

  /**
   * M390: Ein eingesammeltes Ticket gehört seiner QUELLE. Titel und Frist dort zu ändern, wo man sie sieht, war
   * möglich — der Abgleich setzte beides nach einer Sekunde auf den Stand der Quelle zurück. Jetzt schreibt die
   * Änderung in die Quelle (Original-Ticket, Vorgang im Zeitplan). Bei einem Checklisten-Punkt steckt beides im
   * Text der Notiz: Dort sind die Felder gesperrt und sagen, wo man ändert.
   */
  const quelleVon = (it: KanbanItem) => {
    const l = it.link;
    if (!l?.nodeId || !l.itemId) return null;
    return useBoard.getState().boards.find((b) => b.id === l.boardId)?.nodes.find((n) => n.id === l.nodeId) ?? null;
  };
  const ausNotiz = (it: KanbanItem): boolean => quelleVon(it)?.type === 'note';
  const patchTicket = (it: KanbanItem, patch: { text?: string; due?: string | undefined }) => {
    patchItem(it.id, patch);
    const src = quelleVon(it);
    const l = it.link;
    if (!src || !l?.itemId) return;
    mutedHistory(() => {
      if (src.type === 'kanban') {
        // M498: Die Quelle kann selbst gerade gemeinsam offen sein — dann über ihr Y-Dokument, nie daran vorbei
        const k = src.data as KanbanData;
        const neu = k.items.map((i) => (i.id === l.itemId ? { ...i, ...patch } : i));
        ticketsSetzen(l.boardId, src.id, k.items, neu, () => useBoard.getState().updateNodeDataOnBoard(l.boardId, src.id, { items: neu }));
      } else if (src.type === 'gantt') {
        const g = src.data as GanttData;
        useBoard.getState().updateNodeDataOnBoard(l.boardId, src.id, {
          rows: g.rows.map((r) => (r.id !== l.itemId ? r : {
            ...r,
            ...(patch.text !== undefined ? { name: patch.text } : {}),
            ...('due' in patch && patch.due ? { end: patch.due, start: r.start > patch.due ? patch.due : r.start } : {}),
          })),
        });
      }
    });
  };

  /** Sprung-Chip: verknüpftes Board (bzw. Karte) öffnen */
  const followLink = (link: NonNullable<KanbanItem['link']>) => {
    setPresenting(false);
    openBoard(link.boardId);
    if (link.nodeId) focusNode(link.boardId, link.nodeId);
  };

  /** M167: Lebt das Sprung-Ziel noch? Tote Links werden ausgegraut statt
   *  ins Leere zu führen (gelöschtes Board bzw. gelöschte Karte). */
  const linkState = (link: { boardId: string; nodeId?: string }): 'ok' | 'no-node' | 'no-board' => {
    const b = boards.find((x) => x.id === link.boardId);
    if (!b) return 'no-board';
    if (link.nodeId && !b.nodes.some((n) => n.id === link.nodeId)) return 'no-node';
    return 'ok';
  };
  const DEAD_TITLE: Record<'no-board' | 'no-node', string> = {
    'no-board': 'Nicht mehr verfügbar – das verknüpfte Board wurde gelöscht',
    'no-node': 'Nicht mehr verfügbar – die verknüpfte Karte wurde gelöscht',
  };

  /**
   * Offene Aufgaben aus ALLEN Boards einsammeln (mit Quell-Verknüpfung) und
   * bereits eingesammelte Tickets abgleichen: ist die Quelle erledigt oder
   * verschwunden, wandert das Ticket automatisch in die Erledigt-Spalte.
   */
  const syncFromBoards = (announce: boolean, onlyLinked = false) => {
    const norm = (t: string) => t.trim().toLowerCase();
    // M169: Per Pfeil an dieses Kanban angeschlossene Quell-Karten — die
    // Verbindung abonniert deren Aufgaben, unabhängig von der Board-Auswahl.
    // `onlyLinked` sammelt AUSSCHLIESSLICH aus den Verbindungen (Auto-Lauf
    // ohne ⟳-Schalter); Abwahl per Checkbox (collectExcludeNodes) gewinnt.
    const linked = linkedNeighborIds(boards, id);
    const have = new Set(kanban.items.map((it) => norm(it.text)));
    // Dedupe zusätzlich über die Link-Identität: ändert sich der Quelltext,
    // entsteht sonst ein Duplikat neben dem alten Ticket (Audit R6-F3)
    const haveKeys = new Set(
      kanban.items.filter((it) => it.link?.nodeId && it.link.itemId).map((it) => `${it.link!.nodeId}|${it.link!.itemId}`),
    );
    const openKeys = new Set<string>();
    const fresh: KanbanItem[] = [];
    // Feingranular: nur aus gewählten Boards NEU einsammeln; entfernte Tickets
    // (ignoreKeys) bleiben draußen. WICHTIG: openKeys sieht weiterhin ALLE
    // Boards — sonst würden Tickets aus abgewählten Boards fälschlich als
    // „Quelle erledigt" abgehakt.
    const allowed = (boardId: string) => !kanban.collectFrom || kanban.collectFrom.includes(boardId);
    const ignored = new Set(kanban.ignoreKeys ?? []);
    // M166: abgewählte EINZEL-Module (feiner als die Board-Auswahl).
    // WICHTIG: openKeys sieht sie weiterhin — sonst würden vorhandene Tickets
    // aus einer gerade abgewählten Quelle fälschlich als „erledigt" abgehakt.
    const excludedNodes = new Set(kanban.collectExcludeNodes ?? []);
    // M182: Notizen liefern zusätzlich ihre LISTEN-Punkte (Aufzählung/
    // Nummerierung) — NEU eingesammelt wird davon nur aus per Pfeil
    // verbundenen Notizen (die Verbindung erklärt die ganze Notiz zum
    // Aufgaben-Lieferanten); für den Erledigt-/Wieder-offen-Abgleich zählen
    // aber ALLE (sonst würde das Kappen der Verbindung die schon
    // eingesammelten Listen-Tickets fälschlich „erledigen").
    const listKeys = new Set<string>();
    const allTasks = [...collectTasks(boards)];
    for (const b of boards) {
      for (const n of b.nodes) {
        if (n.type !== 'note' || n.archived) continue;
        for (const t of collectListTasks(b, n)) {
          allTasks.push(t);
          listKeys.add(`${t.nodeId}|${t.itemId}`);
        }
      }
    }
    // Quell-Aufgaben je Link-Schlüssel — Basis für Text-/Frist-Folgen (M182)
    const srcByKey = new Map<string, (typeof allTasks)[number]>();
    // Kanban-Tickets + Checklisten (Aufgaben-Zentrale-Logik) — ohne dieses Kanban selbst
    for (const t of allTasks) {
      if (t.nodeId === id) continue;
      const key = `${t.nodeId}|${t.itemId}`;
      openKeys.add(key);
      srcByKey.set(key, t);
      if (ignored.has(key) || excludedNodes.has(t.nodeId)) continue;
      // Listen-Punkte NUR über die Verbindung einsammeln (nie global)
      if (listKeys.has(key) && !linked.has(t.nodeId)) continue;
      // Verbundene Quellen sammeln IMMER mit (auch aus abgewählten Boards);
      // im Nur-Verbindungen-Lauf zählt ausschließlich die Verbindung
      if (onlyLinked ? !linked.has(t.nodeId) : !(allowed(t.boardId) || linked.has(t.nodeId))) continue;
      // M179 Echo-Schutz Kanban↔Kanban: Tickets, die das ANDERE Kanban aus
      // DIESEM eingesammelt hat (Spiegel eigener Tickets), nicht zurückholen —
      // sonst entsteht bei gegenseitigen Abos ein Duplikat, sobald Texte
      // auseinanderlaufen (der Text-Dedupe griff dann nicht mehr)
      if (t.kind === 'kanban') {
        const srcIt = (boards.find((b) => b.id === t.boardId)?.nodes.find((n) => n.id === t.nodeId)
          ?.data as KanbanData | undefined)?.items?.find((i) => i.id === t.itemId);
        if (srcIt?.link?.nodeId === id) continue;
      }
      // M578: Vorgänge, die per Pfeil aus DIESEM Kanban in den Zeitplan übernommen wurden (Herkunft „<Kanban>|…"),
      // kommen nicht als zweites Ticket zurück — sonst entstünde ein Doppel, sobald der Ticket-Text sich ändert
      if (t.kind === 'gantt') {
        const row = (boards.find((b) => b.id === t.boardId)?.nodes.find((n) => n.id === t.nodeId)
          ?.data as GanttData | undefined)?.rows?.find((r) => r.id === t.itemId);
        if (typeof row?.herkunft === 'string' && row.herkunft.startsWith(`${id}|`)) continue;
      }
      // M182: Spalten-Vermerk des eigenen Rück-Syncs nicht mit einsammeln
      const text = t.kind === 'check' ? stripStatusMark(t.text) : t.text;
      if (haveKeys.has(key) || have.has(norm(text))) continue;
      have.add(norm(text));
      // M182: Person & Priorität wandern mit (gingen vorher verloren)
      fresh.push({ id: uid(), text, col: 0, due: t.due, who: t.who, prio: t.prio, link: { boardId: t.boardId, nodeId: t.nodeId, itemId: t.itemId } });
    }
    // M166-Aufräumen: Zeitplan-Vorgänge liefert collectTasks seit M113 SELBST
    // mit (inkl. Person/Frist) — die frühere Extra-Schleife hier erzeugte beim
    // ERSTEN Einsammeln ein Duplikat je Vorgang („… (Zeitplan)" neben dem
    // Original, gleicher Link-Schlüssel) und ist deshalb entfernt.
    // Abgleich in BEIDE Richtungen (M182): Quelle nicht mehr offen → Ticket
    // erledigen; Quelle WIEDER offen (Punkt aufgehakt, Vorgang < 100 %,
    // Quell-Ticket zurückgeschoben) → Ticket zurück in die erste Spalte.
    // Außerdem folgen Abo-Kopien ihrer Quelle: Text (ohne Spalten-Vermerk),
    // Frist, Person und Priorität — vorher froren sie beim Einsammeln ein.
    // pos:-Adressen (Checklisten-Blöcke ohne echte ID) ausgenommen: BlockNote
    // vergibt beim ersten Edit echte IDs, der pos:-Schlüssel würde dann
    // fälschlich als „erledigt" gelten (Audit R6-S6)
    let moved = 0;
    let reopened = 0;
    let updated = 0;
    const items = kanban.items.map((it) => {
      if (!it.link?.nodeId || !it.link.itemId) return it;
      const key = `${it.link.nodeId}|${it.link.itemId}`;
      let next = it;
      const src = srcByKey.get(key);
      if (src) {
        const text = src.kind === 'check' ? stripStatusMark(src.text) : src.text;
        if (text && text !== next.text) {
          // Frist folgt beim Text-Wechsel mit (bei Checklisten steckt sie IM Text)
          next = { ...next, text, due: src.due };
        } else if (src.kind !== 'check' && (src.due ?? '') !== (next.due ?? '')) {
          // Kanban/Gantt-Quellen tragen die Frist als eigenes Feld — immer folgen
          next = { ...next, due: src.due };
        }
        if (src.kind === 'kanban' && ((src.who ?? '') !== (next.who ?? '') || src.prio !== next.prio)) {
          next = { ...next, who: src.who, prio: src.prio };
        }
        if (next !== it) updated++;
      }
      if (!it.link.itemId.startsWith('pos:')) {
        // mitSpalte pflegt den Erledigt-Stempel — die Uhr der Auto-Archivierung (M293)
        if (next.col < done && !openKeys.has(key)) {
          moved++;
          next = mitSpalte(next, done, kanban);
        } else if (next.col >= done && openKeys.has(key)) {
          reopened++;
          next = mitSpalte(next, 0, kanban);
        }
      }
      return next;
    });
    if (fresh.length === 0 && moved === 0 && reopened === 0 && updated === 0) {
      if (announce) showToast('Nichts Neues, alle offenen Aufgaben sind schon hier.');
      return;
    }
    setItems([...items, ...fresh]);
    const parts = [
      moved ? `${moved} erledigt` : '',
      reopened ? `${reopened} wieder geöffnet` : '',
      updated ? `${updated} aktualisiert` : '',
    ].filter(Boolean).join(', ');
    if (announce) {
      showToast(`${zahlWort(fresh.length, 'Aufgabe', 'Aufgaben')} eingesammelt${parts ? ` (${parts})` : ''}.`);
    } else if (!stillAbgleich.current) {
      showToast(fresh.length
        ? `${zahlWort(fresh.length, 'Aufgabe', 'Aufgaben')} ins Kanban übernommen${parts ? ` (${parts})` : ''}.`
        : `Kanban abgeglichen: ${parts}.`);
    }
  };
  /**
   * M618: Der erste Abgleich nach dem Öffnen läuft still. Die Meldung (M68) sagte „⟳ Auto-Abgleich: 4 neu", sobald man
   * ein Board nur aufschlug — Technikdeutsch über dem Inhalt, ohne dass jemand etwas getan hätte. Ändert sich danach
   * etwas an den Quellen, während das Kanban offen ist, sagt sie es in einem Satz.
   */
  const stillAbgleich = useRef(true);

  // Auto-Einsammeln: solange der ⟳-Schalter aktiv ist, hält sich das Kanban
  // selbst aktuell. Debounced; loop-sicher, weil ein Lauf ohne Änderungen
  // den State nicht anfasst.
  // WICHTIG: `kanban` (die eigenen Node-Daten) gehört in die Deps. Der
  // Store-Render (neue boards) kommt einen Tick VOR dem React-Flow-Prop-Render
  // (neue data) — ohne die Dep feuerte der Timer mit veralteter Closure und
  // ignorierte frisch geänderte ignoreKeys/collectFrom (M68-Debugging).
  useEffect(() => {
    // M169: Verbindungen (Pfeile) an dieses Kanban sind Aufgaben-Abos — sie
    // sammeln auch OHNE den ⟳-Schalter automatisch, aber dann nur aus den
    // verbundenen Karten (nicht plötzlich aus allen Boards)
    const hasLinks = linkedNeighborIds(boards, id).size > 0;
    if (!kanban.autoCollect && !hasLinks) return;
    // runDerived: Auto-Einsammeln ist aus den Boards rekonstruierbar und darf
    // deshalb nicht als „eigene Bearbeitung" zählen — sonst würde es direkt
    // beim Start das automatische Übernehmen eines neueren Sync-Stands blocken
    const t = setTimeout(() => runDerived(() => { syncFromBoards(false, !kanban.autoCollect); stillAbgleich.current = false; }), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards, kanban]);

  /**
   * Zentrale Spaltenwechsel-Logik (M119) — gilt für Pfeile, Drag & Drop und
   * die Spalten-Auswahl im Modal gleichermaßen:
   * vorwärts nur ohne offene Abhängigkeiten (M118), in „Erledigt" nur mit
   * kompletter Checkliste, und nie in eine volle WIP-Spalte.
   */
  /** Ticket in Spalte `target` legen — optional an Position `at` innerhalb der
   *  Spalte (M215: Ziehen sortiert jetzt auch INNERHALB einer Spalte um) */
  const tryMoveTo = (item: KanbanItem, target: number, position?: number): boolean => {
    const col = Math.max(0, Math.min(done, target));
    // M295: Die Erledigt-Spalte ordnet nach Zeit — eine Zielposition gibt es dort nicht
    const at = col === done ? undefined : position;
    if (col === item.col && at === undefined) return false;
    if (col === item.col && at !== undefined) { reorderInCol(item, col, at); return true; }
    if (col > item.col) {
      const blockers = ticketBlockers(item, kanban);
      if (blockers.length > 0) {
        showToast(`Erst erledigen: ${blockers.join(' · ')}`);
        return false;
      }
      if (col === done && openSubs(item) > 0) {
        showToast(`☑ Noch ${zahlWort(openSubs(item), 'Checklisten-Punkt', 'Checklisten-Punkte')} offen.`);
        return false;
      }
    }
    if (wipFull(kanban, col)) {
      showToast(`WIP-Limit: „${cols[col]}" fasst höchstens ${zahlWort(wipLimitOf(kanban, col) ?? 0, 'Ticket', 'Tickets')}.`);
      return false;
    }
    // Beim Spaltenwechsel zusätzlich an die gewünschte Stelle einsortieren —
    // mitSpalte pflegt dabei den Erledigt-Stempel (Uhr der Auto-Archivierung, M293)
    const moved = kanban.items.map((it) => (it.id === item.id ? mitSpalte(it, col, kanban) : it));
    // M390: EIN Handgriff, EIN Rückgängig-Schritt. Das Ticket und seine Quelle (Haken in der Notiz, Vorgang im
    // Zeitplan, Original-Ticket) ändern sich zusammen — vorher waren es zwei Schritte, und ein Strg+Z nahm nur die
    // Quelle zurück: Der Abgleich legte das Ticket daraufhin in eine Spalte, in der es nie gewesen war.
    const st0 = useBoard.getState();
    const quellBoard = item.link?.itemId ? item.link.boardId : undefined;
    if (quellBoard && quellBoard !== st0.activeId) st0.pushHistoryBoards([st0.activeId, quellBoard]);
    else st0.pushHistory();
    mutedHistory(() => {
      setItems(at === undefined ? moved : spliceIntoCol(moved, item.id, col, at));
      writeBackToSource(item, col);
    });
    // M574: Geschafft — Mops, Boxer und Pixi freuen sich mit. Nur hier, wo der Nutzer das Ticket selbst nach „Erledigt"
    // bringt (Ziehen, Pfeil, Auswahl im Ticket); Abgleich, Live-Team und Rückgängig kommen hier nicht vorbei.
    if (col === done && item.col < done) arbeitMelden('erledigt');
    return true;
  };

  /** Reihenfolge innerhalb EINER Spalte ändern (kein Spaltenwechsel, keine
   *  WIP-/Abhängigkeits-Prüfung nötig — das Ticket bleibt, wo es ist) */
  const reorderInCol = (item: KanbanItem, col: number, at: number) => {
    setItems(spliceIntoCol(kanban.items, item.id, col, at));
  };

  /** Ticket aus der Liste ziehen und an Position `at` seiner Spalte wieder
   *  einsetzen. Die Spalten-Reihenfolge ergibt sich aus der Array-Reihenfolge,
   *  darum wird über die Positionen der Spalten-Geschwister gerechnet. */
  const spliceIntoCol = (list: KanbanItem[], id: string, col: number, at: number): KanbanItem[] => {
    const item = list.find((x) => x.id === id);
    if (!item) return list;
    const rest = list.filter((x) => x.id !== id);
    const siblings = rest.filter((x) => colOf(x) === col);
    const before = siblings.slice(0, Math.max(0, Math.min(siblings.length, at)));
    // Einfügemarke ist die Stelle NACH dem letzten Ticket, das oben bleibt
    const anchor = before.length === 0
      ? rest.findIndex((x) => colOf(x) === col)
      : rest.indexOf(before[before.length - 1]) + 1;
    const pos = anchor < 0 ? rest.length : anchor;
    return [...rest.slice(0, pos), item, ...rest.slice(pos)];
  };

  /**
   * M170 Rück-Sync: Ein eingesammeltes Ticket meldet Spaltenwechsel an seine
   * Quelle zurück — Erledigt hakt den Checklisten-Punkt in der Notiz ab
   * (bzw. setzt den Gantt-Vorgang auf 100 %), Zwischenspalten hinterlassen
   * einen Klammer-Vermerk „(→ Spalte)" am Punkt, Rück-Bewegung räumt ihn.
   */
  const writeBackToSource = (item: KanbanItem, col: number) => {
    const link = item.link;
    if (!link?.nodeId || !link.itemId) return;
    const st = useBoard.getState();
    const srcNode = st.boards.find((b) => b.id === link.boardId)?.nodes.find((n) => n.id === link.nodeId);
    if (!srcNode) return;
    if (srcNode.type === 'note') {
      const isDone = col === done;
      const note = isDone || col === 0 ? null : (cols[col] ?? '').trim() || null;
      const blocks = annotateCheckBlock(srcNode.data.blocks as unknown[] | undefined, link.itemId, { checked: isDone, note });
      if (!blocks) return;
      const ueberSpeicher = () => useBoard.getState().updateNodeDataOnBoard(link.boardId, link.nodeId!, {
        blocks,
        // extEpoch: geöffnete Notiz-Editoren übernehmen den externen Stand (NoteCard)
        extEpoch: ((srcNode.data.extEpoch as number | undefined) ?? 0) + 1,
      });
      // M498: Im Live-Board über das Y-Dokument der Notiz — tippt dort gerade jemand, heilte sein Gerät den Haken über
      // den Speicher wieder weg (und das Ersetzen im Editor drehte seine letzten Zeichen zurück). Der Spalten-Vermerk
      // „(→ Spalte)" bleibt dann aus: Er änderte den Text, den gerade andere schreiben.
      if (link.boardId === st.activeId && liveVerbunden(link.boardId) && (isDone || col === 0)) {
        const nodeId = link.nodeId; const itemId = link.itemId;
        void Promise.all([import('../../lib/notizGemeinsamKern'), import('../NoteTypo'), import('../../lib/htmlBlocks')])
          .then(([k, nt, hb]) => k.notizHaken(link.boardId, nodeId, hb.repairBlocks((srcNode.data.blocks ?? []) as never), nt.noteSchema, itemId, isDone))
          .then((gut) => { if (!gut) ueberSpeicher(); })
          .catch(ueberSpeicher);
      } else ueberSpeicher();
      if (isDone) showToast('☑ Auch in der Quell-Notiz abgehakt.');
    } else if (srcNode.type === 'gantt' && col === done) {
      const g = srcNode.data as GanttData;
      if (!g.rows.some((r) => r.id === link.itemId)) return;
      st.updateNodeDataOnBoard(link.boardId, link.nodeId, {
        rows: g.rows.map((r) => (r.id === link.itemId ? { ...r, progress: 100 } : r)),
      });
      showToast('☑ Zeitplan-Vorgang auf 100 % gesetzt.');
    } else if (srcNode.type === 'gantt' && item.col >= done && col < done) {
      // M390: „Zurück" aus Erledigt öffnet auch den Vorgang wieder. Vorher blieb er bei 100 % — der Abgleich hielt
      // das Ticket darum für erledigt und schob es nach einer Sekunde zurück.
      const g = srcNode.data as GanttData;
      const r0 = g.rows.find((r) => r.id === link.itemId);
      if (!r0 || (r0.progress ?? 0) < 100) return;
      st.updateNodeDataOnBoard(link.boardId, link.nodeId, {
        rows: g.rows.map((r) => (r.id === link.itemId ? { ...r, progress: 90 } : r)),
      });
      showToast('↩ Zeitplan-Vorgang wieder offen (90 %).');
    } else if (srcNode.type === 'kanban' && item.col >= done && col < done) {
      const k = srcNode.data as KanbanData;
      const srcIt = k.items.find((i) => i.id === link.itemId);
      const srcDone = kanbanCols(k).length - 1;
      if (!srcIt || srcIt.col < srcDone) return;
      const neu = k.items.map((i) => (i.id === link.itemId ? mitSpalte(i, Math.max(0, srcDone - 1), k) : i));
      ticketsSetzen(link.boardId, link.nodeId, k.items, neu, () => st.updateNodeDataOnBoard(link.boardId, link.nodeId!, { items: neu }));
      showToast('↩ Auch im Quell-Kanban wieder offen.');
    } else if (srcNode.type === 'kanban' && col === done) {
      // M179: Kanban-Quelle — das ORIGINAL-Ticket wandert mit in dessen
      // Erledigt-Spalte (vorher blieb es offen und der Abgleich lief nur
      // in eine Richtung)
      const k = srcNode.data as KanbanData;
      const srcIt = k.items.find((i) => i.id === link.itemId);
      const srcDone = kanbanCols(k).length - 1;
      if (!srcIt || srcIt.col === srcDone) return;
      // M498: auch hier über das Y-Dokument der Quelle, wenn sie gerade gemeinsam offen ist
      const neu = k.items.map((i) => (i.id === link.itemId ? mitSpalte(i, srcDone, k) : i));
      ticketsSetzen(link.boardId, link.nodeId, k.items, neu, () => st.updateNodeDataOnBoard(link.boardId, link.nodeId!, { items: neu }));
      showToast('☑ Auch im Quell-Kanban erledigt.');
    }
  };

  const move = (item: KanbanItem, dir: -1 | 1) => tryMoveTo(item, item.col + dir);

  /**
   * Zyklen-Wächter (M120-Audit): Würde „item hängt an candidate" einen Kreis
   * schließen (A→B→…→A), wären BEIDE Tickets für immer gesperrt. DFS über
   * die bestehenden Abhängigkeiten des Kandidaten.
   */
  const wouldCycle = (itemId: string, candidateId: string): boolean => {
    const byId = new Map(kanban.items.map((x) => [x.id, x]));
    const seen = new Set<string>();
    const stack = [candidateId];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (cur === itemId) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const d of byId.get(cur)?.deps ?? []) stack.push(d);
    }
    return false;
  };

  const remove = (item: KanbanItem) => {
    const items = kanban.items
      .filter((it) => it.id !== item.id)
      // Hängende Abhängigkeiten aufräumen (M120-Audit): andere Tickets dürfen
      // nicht auf ein gelöschtes Ticket zeigen
      .map((it) => (it.deps?.includes(item.id)
        ? { ...it, deps: it.deps.filter((d) => d !== item.id) }
        : it));
    // Eingesammelte Tickets: Entfernen merken — sonst legt der Auto-Abgleich
    // das Ticket beim nächsten Lauf sofort wieder an (User-Report)
    if (item.link?.nodeId && item.link.itemId) {
      const key = `${item.link.nodeId}|${item.link.itemId}`;
      updateNodeData(id, { items, ignoreKeys: [...new Set([...(kanban.ignoreKeys ?? []), key])] });
      if (kanban.autoCollect) showToast('Ticket entfernt und vom Einsammeln ausgenommen.');
    } else {
      setItems(items);
    }
  };

  const addItem = () => {
    const text = newText.trim();
    if (!text) return;
    setItems([...kanban.items, { id: uid(), text, col: 0 }]);
    setNewText('');
    // WIP-Hinweis (M120-Audit): Anlegen bleibt immer möglich, aber ehrlich
    // gesagt, wenn die erste Spalte damit über ihrem Limit liegt
    const lim = wipLimitOf(kanban, 0);
    if (lim && kanban.items.filter((it) => colOf(it) === 0).length + 1 > lim) {
      showToast(`Hinweis: „${cols[0]}" liegt jetzt über dem WIP-Limit (${lim}).`);
    }
  };

  const setTitle = (title: string) => updateNodeData(id, { title });

  const renameCol = (idx: number, name: string) => {
    const next = [...cols];
    next[idx] = name;
    updateNodeData(id, { cols: next });
  };

  const addCol = () => {
    // Neue Spalte vor der Erledigt-Spalte einfügen — „Done" bleibt so immer die letzte
    const next = [...cols];
    next.splice(done, 0, `Spalte ${cols.length}`);
    const items = kanban.items.map((it) => (it.col >= done ? { ...it, col: it.col + 1 } : it));
    // WIP-Limits laufen parallel zu den Spalten mit (M119)
    const wip = [...(kanban.wip ?? [])];
    if (wip.length > done) wip.splice(done, 0, null);
    updateNodeData(id, { cols: next, items, wip });
  };

  const removeCol = (idx: number) => {
    if (cols.length <= 2) {
      showToast('Mindestens zwei Spalten müssen bleiben.');
      return;
    }
    // M390: Die letzte Spalte IST „erledigt". Fiele sie weg, rückte die Spalte davor nach — und alles, was dort
    // gerade in Arbeit ist, gälte als erledigt (durchgestrichen, aus der Aufgaben-Zentrale verschwunden).
    if (idx === cols.length - 1 && kanban.items.some((it) => it.col === idx - 1)) {
      showToast(`Die letzte Spalte ist „erledigt" – erst „${cols[idx - 1]}" leeren, sonst gälten die Tickets dort als erledigt.`, false, 8000);
      return;
    }
    const next = cols.filter((_, i) => i !== idx);
    // Tickets der gelöschten Spalte rücken eine Spalte nach links
    const items = kanban.items.map((it) => {
      if (it.col === idx) return { ...it, col: Math.max(0, idx - 1) };
      if (it.col > idx) return { ...it, col: it.col - 1 };
      return it;
    });
    const wip = (kanban.wip ?? []).filter((_, i) => i !== idx);
    // M520: Das Löschen ist ein eigener Schritt und sagt, was geschah — mit „Rückgängig" im Hinweis. Vorher verschwand
    // die Spalte wortlos, ihre Tickets lagen in der Nachbarspalte; am Telefon genügte dafür der zweite Tipp eines
    // Doppeltipps auf die verkleinerte Karte (er traf das ✕ der Spalte, die sich gerade erst öffnete).
    useBoard.getState().pushHistory();
    mutedHistory(() => updateNodeData(id, { cols: next, items, wip }));
    const verschoben = kanban.items.filter((it) => it.col === idx).length;
    const ziel = next[Math.max(0, idx - 1)];
    showToast(verschoben
      ? `Spalte „${cols[idx]}" gelöscht – ${zahlWort(verschoben, 'Ticket', 'Tickets')} nach „${ziel}" verschoben.`
      : `Spalte „${cols[idx]}" gelöscht.`, 'schritt');
  };

  /** WIP-Limit einer Spalte setzen (M119) — 0/leer = kein Limit */
  const setWip = (idx: number, value: number) => {
    const wip: Array<number | null> = [...(kanban.wip ?? [])];
    while (wip.length < cols.length) wip.push(null);
    wip[idx] = value > 0 ? Math.min(99, value) : null;
    updateNodeData(id, { wip });
  };

  // Defensive: Tickets mit Spaltenindex außerhalb des Bereichs landen in der letzten Spalte
  const colOf = (it: KanbanItem) => Math.max(0, Math.min(done, it.col));

  // ---------- Filter & Gruppierung ----------
  const allTags = useMemo(() => {
    const t = new Set<string>();
    for (const it of kanban.items) for (const tag of ticketTags(it)) t.add(tag);
    return [...t].sort();
  }, [kanban.items]);
  const linkedBoards = useMemo(() => {
    const ids = new Set(kanban.items.map((it) => it.link?.boardId).filter(Boolean) as string[]);
    return boards.filter((b) => ids.has(b.id));
  }, [kanban.items, boards]);

  const matches = (it: KanbanItem): boolean => {
    if (query) {
      const q = query.toLowerCase();
      // M179: auch die Ticket-Checkliste durchsuchen — Treffer in einem
      // Unterpunkt ließen das Ticket vorher fälschlich verschwinden
      const subsText = (it.subs ?? []).map((s) => s.text).join(' ');
      if (
        !it.text.toLowerCase().includes(q)
        && !(it.who ?? '').toLowerCase().includes(q)
        && !(it.note ?? '').toLowerCase().includes(q)
        && !subsText.toLowerCase().includes(q)
      ) return false;
    }
    if (quick === 'faellig' && !it.due) return false;
    // M179: Erledigtes ist nicht mehr „überfällig" — vorher tauchten längst
    // abgeschlossene Tickets mit alter Frist im Überfällig-Filter auf
    if (quick === 'ueberfaellig' && (urgencyFor(it.due) !== 'overdue' || colOf(it) === done)) return false;
    if (tagFilter && !ticketTags(it).includes(tagFilter)) return false;
    // M179: 'local' = nur hier erstellte Tickets (ohne Quell-Verknüpfung)
    if (boardFilter === 'local' && it.link) return false;
    if (boardFilter && boardFilter !== 'local' && it.link?.boardId !== boardFilter) return false;
    return true;
  };
  const filtering = !!(query || quick !== 'alle' || tagFilter || boardFilter);
  const visibleItems = kanban.items.filter(matches);
  const grouped = kanban.groupBy === 'board';
  const boardName = (bid?: string) => (bid ? boards.find((b) => b.id === bid)?.name ?? 'Board' : 'hier erstellt');
  const resetFilters = () => { setQuery(''); setQuick('alle'); setTagFilter(''); setBoardFilter(''); };

  // ---------- Einsammeln konfigurieren (Quell-Boards, board-weise räumen) ----------
  const [collectOpen, setCollectOpen] = useState(false);
  // M295: Als Fenster über der App (Portal) — Fokus aufs Fenster, damit Esc greift
  const collectRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (collectOpen) collectRef.current?.focus();
  }, [collectOpen]);
  // M169: per Pfeil verbundene Quell-Karten — im Panel als Abo markiert; ihre
  // Checkbox bleibt auch bei abgewähltem Board bedienbar (Abwahl gewinnt)
  const linkedSrc = collectOpen ? linkedNeighborIds(boards, id) : new Set<string>();
  const toggleCollectBoard = (bid: string) => {
    const current = kanban.collectFrom ?? boards.map((b) => b.id);
    const next = current.includes(bid) ? current.filter((x) => x !== bid) : [...current, bid];
    // Wieder alle gewählt → Whitelist auflösen, damit auch KÜNFTIGE Boards mitsammeln
    const all = boards.every((b) => next.includes(b.id));
    updateNodeData(id, { collectFrom: all ? undefined : next });
  };
  // M166: einzelne Quell-Module je Board an-/abwählen (feiner als Boards)
  const [openSrcBoard, setOpenSrcBoard] = useState('');
  const toggleCollectNode = (nid: string) => {
    const cur = kanban.collectExcludeNodes ?? [];
    const next = cur.includes(nid) ? cur.filter((x) => x !== nid) : [...cur, nid];
    updateNodeData(id, { collectExcludeNodes: next.length ? next : undefined });
  };
  /** Task-Quellen je Board: Karten, die offene Aufgaben liefern (Notiz-
   *  Checklisten, Kanbans, Zeitpläne — collectTasks kennt sie ALLE, M113)
   *  + Zahl der offenen Punkte */
  const taskSourcesOf = (bid: string): Array<{ nodeId: string; label: string; count: number }> => {
    const counts = new Map<string, number>();
    for (const t of collectTasks(boards)) {
      if (t.boardId !== bid || t.nodeId === id) continue;
      counts.set(t.nodeId, (counts.get(t.nodeId) ?? 0) + 1);
    }
    const b = boards.find((x) => x.id === bid);
    return [...counts.entries()].map(([nodeId, count]) => {
      const n = b?.nodes.find((x) => x.id === nodeId);
      const first = n ? (nodeToText(n).split('\n').find((l) => l.trim())?.trim() ?? '') : '';
      return { nodeId, count, label: (first || 'Karte').slice(0, 46) };
    });
  };

  const clearBoardTickets = (bid: string) => {
    const gone = kanban.items.filter((it) => it.link?.boardId === bid);
    if (gone.length === 0) return;
    const keys = gone
      .filter((it) => it.link?.nodeId && it.link.itemId)
      .map((it) => `${it.link!.nodeId}|${it.link!.itemId}`);
    updateNodeData(id, {
      items: kanban.items.filter((it) => it.link?.boardId !== bid),
      ignoreKeys: [...new Set([...(kanban.ignoreKeys ?? []), ...keys])],
    });
    showToast(`${zahlWort(gone.length, 'Ticket', 'Tickets')} aus „${boardName(bid)}" entfernt und vom Einsammeln ausgenommen.`);
  };

  // ---------- Archiv (M293): Erledigtes aus den Spalten nehmen, ohne es zu löschen ----------
  const [archivOpen, setArchivOpen] = useState(false);
  const archiv = kanban.archiv ?? [];
  // Fokus aufs Panel — beim Öffnen und nach jedem Handgriff. Sonst landet der
  // Fokus auf dem Body, sobald der geklickte Knopf mit seiner Zeile
  // verschwindet (Zurückholen, Löschen), und Esc erreicht das Panel nicht mehr.
  const archivRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (archivOpen) archivRef.current?.focus();
  }, [archivOpen]);
  const archivFokus = () => setTimeout(() => archivRef.current?.focus(), 0);
  /** Tage-Wert fürs Eingabefeld — unabhängig davon, ob die Automatik gerade an ist */
  const anzeigeTage = kanban.autoArchivTage && kanban.autoArchivTage > 0 ? saubereTage(kanban.autoArchivTage) : AUTO_ARCHIV_STANDARD_TAGE;
  const archiviereTickets = (ids: string[]) => {
    if (ids.length === 0) return;
    updateNodeData(id, archiviere(kanban, ids));
    if (detailId && ids.includes(detailId)) setDetailId(null);
    showToast(ids.length === 1 ? 'Ticket archiviert. Strg+Z holt es zurück.' : `${ids.length} Tickets archiviert. Strg+Z holt sie zurück.`);
  };
  /** Die ganze Erledigt-Spalte — bei aktivem Filter nur, was gerade zu sehen ist */
  const erledigteZumArchivieren = (filtering ? visibleItems : kanban.items).filter((it) => colOf(it) === done);
  const holeZurueckTickets = (ids: string[]) => {
    if (ids.length === 0) return;
    updateNodeData(id, holeZurueck(kanban, ids));
    archivFokus();
    showToast(ids.length === 1 ? `↩ Ticket zurück in „${cols[done]}".` : `↩ ${ids.length} Tickets zurück in „${cols[done]}".`);
  };
  const loescheArchivierte = (ids: string[]) => {
    if (ids.length === 0) return;
    updateNodeData(id, { archiv: archiv.filter((it) => !ids.includes(it.id)) });
    archivFokus();
    showToast(`${ids.length === 1 ? 'Archiviertes Ticket' : `${ids.length} archivierte Tickets`} endgültig gelöscht – Strg+Z macht das rückgängig.`);
  };
  /** Automatik umstellen — und sofort anwenden, damit die Wirkung zu sehen ist.
   *  Einstellung und Lauf gehen in EINEM Store-Schritt, Strg+Z nimmt also beides
   *  zusammen zurück. Der regelmäßige Lauf (App.tsx) übernimmt danach. */
  const setzeAutoArchiv = (an: boolean, tageNeu: number) => {
    const tage = saubereTage(tageNeu);
    const next: KanbanData = { ...kanban, autoArchiv: an || undefined, autoArchivTage: tage };
    const erg = an ? autoArchivLauf(next) : null;
    updateNodeData(id, { autoArchiv: next.autoArchiv, autoArchivTage: tage, ...(erg?.patch ?? {}) });
    if (erg?.archiviert) {
      showToast(`${erg.archiviert} Ticket${erg.archiviert === 1 ? '' : 's'} älter als ${tage} Tag${tage === 1 ? '' : 'e'} archiviert.`);
    } else if (an) {
      showToast(`Automatik an: Erledigtes wandert nach ${tage} Tag${tage === 1 ? '' : 'en'} ins Archiv.`);
    }
  };

  const renderItem = (it: KanbanItem, colIdx: number) => {
    const tags = ticketTags(it);
    // M295: Der Tag steht als Chip unter dem Text — im Text selbst stünde er
    // doppelt. Bleibt nach dem Entfernen nichts übrig, zeigt der Text den Tag.
    const anzeige = tags.length > 0 ? (it.text.replace(TAG_RE, '').replace(/\s{2,}/g, ' ').trim() || it.text) : it.text;
    return (
    /* M618: Das ganze Ticket öffnet sein Fenster, nicht nur der Text — am Finger ist das der eine Weg zur Bedienung.
       Auf dem Board gehört der Finger-Tipp der Karte (sie geht auf), erst in der offenen Karte dem Ticket. */
    <div
      onClick={(e) => {
        const el = e.target as HTMLElement;
        if (gezogen.current || el.closest('button, input, a')) return;
        if (el.closest('.react-flow__node:not(.pn-focused)') && window.matchMedia('(pointer: coarse)').matches) return;
        setDetailId(it.id);
      }}
      className={`kanban-item nodrag ${colIdx === done ? 'col-done' : colIdx === 0 ? 'col-first' : 'col-mid'} ${dragId === it.id ? 'dragging' : ''}`}
      key={it.id}
      data-kid={it.id}
      data-teil={it.id}
      onPointerDown={makeTicketDrag(() => colsRef.current, {
        onStart: () => { gezogen.current = true; setDragId(it.id); },
        onMove: (target) => setDropAt(target),
        onDrop: (target) => {
          setTimeout(() => { gezogen.current = false; }, 0);   // der Klick nach dem Loslassen öffnet nichts
          setDragId(null);
          setDropAt(null);
          if (target) tryMoveTo(it, target.col, target.index);
        },
      })}
    >
      <span
        className={`kanban-item-text ${colIdx === done ? 'done-text' : ''}`}
        translate="no"
        title="Ticket öffnen (Details, Person, Verknüpfung)"
        role="button"
        lang={textSprache(anzeige)}
        tabIndex={0}
        onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); setDetailId(it.id); } }}
      >
        {it.prio && colIdx < done && (
          <b className={`k-prio prio-${it.prio}`} title={`Priorität ${it.prio === 1 ? 'hoch' : it.prio === 2 ? 'mittel' : 'niedrig'}`}>
            {'!'.repeat(4 - it.prio)}{' '}
          </b>
        )}
        {trennbar(anzeige)}
      </span>
      <span className="kanban-item-actions">
        {colIdx > 0 && (
          <button onClick={() => move(it, -1)} title="Zurück"><IChevronL size={11} /></button>
        )}
        {colIdx < done && (
          <button onClick={() => move(it, 1)} title="Weiter"><IChevronR size={11} /></button>
        )}
        {colIdx === done && (
          /* M293: erledigt → ins Archiv (aus der Spalte, nicht aus der Welt) */
          <button className="k-archiv-btn" onClick={() => archiviereTickets([it.id])} title="Archivieren"><IArchive size={11} /></button>
        )}
        <button onClick={() => setEditingDue(editingDue === it.id ? null : it.id)} title="Frist"><ICalendar size={11} /></button>
        <button onClick={() => remove(it)} title="Entfernen"><IX size={11} /></button>
      </span>
      {tags.length > 0 && (
        <span className="k-labels">
          {tags.map((tag) => (
            <button
              key={tag}
              className="k-label nodrag"
              translate="no"
              style={{ background: `hsl(${tagHue(tag)} 70% 85%)`, color: `hsl(${tagHue(tag)} 65% 24%)` }}
              title={tagFilter === tag ? `Filter #${tag} aufheben` : `Nur Tickets mit #${tag} zeigen`}
              onClick={() => { setTagFilter(tagFilter === tag ? '' : tag); setFilterOpen(true); }}
            >{tag}</button>
          ))}
        </span>
      )}
      {(it.who || it.note || it.link || it.subs?.length || it.deps?.length || it.links?.length) && (
        <span className="kanban-chips">
          {(it.subs?.length ?? 0) > 0 && (
            <em
              className={`k-subs ${openSubs(it) === 0 ? 'done' : ''}`}
              title={`Checkliste: ${it.subs!.filter((s) => s.done).length}/${it.subs!.length} erledigt – Ticket öffnen`}
            >☑ {it.subs!.filter((s) => s.done).length}/{it.subs!.length}</em>
          )}
          {colIdx < done && ticketBlockers(it, kanban).length > 0 && (
            <em
              className="k-blocked"
              title={`Blockiert durch: ${ticketBlockers(it, kanban).join(' · ')}`}
            ><ILock size={11} /></em>
          )}
          {(it.links?.length ?? 0) > 0 && (
            <em className="k-links" title={`${zahlWort(it.links!.length, 'verknüpfte Karte', 'verknüpfte Karten')} – Ticket öffnen`}><ILink size={11} />{it.links!.length}</em>
          )}
          {it.who && <em className="k-who" translate="no" title={it.who}>{it.who.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</em>}
          {it.note && <em className="k-note" title="Hat Beschreibung – Ticket öffnen">≡</em>}
          {it.link && (() => {
            const state = linkState(it.link!);
            return state === 'ok' ? (
              <button
                className="k-link"
                title={`Zur Quelle springen: ${boards.find((b) => b.id === it.link!.boardId)?.name ?? 'Board'}`}
                onClick={() => followLink(it.link!)}
              >
                ↗
              </button>
            ) : (
              /* M167: totes Ziel → ausgegraut statt Sprung ins Leere */
              <em className="k-link link-dead" title={DEAD_TITLE[state]}>↗</em>
            );
          })()}
        </span>
      )}
      {editingDue === it.id ? (
        <input
          type="date"
          className="kanban-due-input nodrag"
          // M498: Die Frist läuft im Live-Board über das gemeinsame Dokument — dafür keine Sperre der ganzen Karte
          data-ohne-sperre={kanbanGemeinsam ? '' : undefined}
          autoFocus
          value={it.due ?? ''}
          disabled={ausNotiz(it)}
          onChange={(e) => patchTicket(it, { due: e.target.value || undefined })}
          onBlur={() => setEditingDue(null)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setEditingDue(null); }}
        />
      ) : it.due && colIdx < done ? (
        <button
          className={`kanban-due urgency-${urgencyFor(it.due)} nodrag${formatDueShort(it.due).length > 22 ? ' lang' : ''}`}
          title="Fälligkeit ändern"
          onClick={() => setEditingDue(it.id)}
        >
          {/* M621: immer eine Zeile — ist die Spalte schmal, entfällt der Wochentag, bei „überfällig!" zuletzt auch das Datum (CSS) */}
          {/^(\S+,\s)?(.* · (?=überfällig!))?(.*)$/.exec(formatDueShort(it.due))!.slice(1).map((t, i) => (i > 1 ? t : t && <span key={i} className={i ? 'kanban-due-datum' : 'kanban-due-tag'}>{t}</span>))}
        </button>
      ) : null}
    </div>
    );
  };

  /**
   * M295: Die Erledigt-Spalte nach Zeit — Heute · Diese Woche · Älter.
   *
   * Das Archiv räumt nach Tagen; bis dahin stand alles Erledigte gleich groß
   * da, ob von heute oder von vor sechs Tagen. Jetzt ordnet die Spalte nach
   * dem Erledigt-Stempel, neueste oben, und „Älter" ist zugeklappt: Man sieht
   * die Zahl, nicht die Zeilen. Jede Gruppe lässt sich mit einem Griff
   * archivieren. Ohne Stempel (der Auto-Lauf trägt ihn beim Start nach)
   * gilt ein Ticket als von heute.
   */
  const renderDoneGroups = (items: KanbanItem[]) => {
    const now = new Date();
    const heute0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const woche0 = heute0 - ((now.getDay() + 6) % 7) * TAG_MS; // Montag 0 Uhr
    const gruppen: Array<{ key: DoneGruppe; name: string; items: KanbanItem[] }> = [
      { key: 'heute', name: 'Heute', items: [] },
      { key: 'woche', name: 'Diese Woche', items: [] },
      { key: 'aelter', name: 'Älter', items: [] },
    ];
    for (const it of items) {
      const t = it.erledigtAm ? Date.parse(it.erledigtAm) : Number.NaN;
      gruppen[Number.isNaN(t) || t >= heute0 ? 0 : t >= woche0 ? 1 : 2].items.push(it);
    }
    for (const g of gruppen) g.items.sort((a, b) => (Date.parse(b.erledigtAm ?? '') || 0) - (Date.parse(a.erledigtAm ?? '') || 0));
    const voll = gruppen.filter((g) => g.items.length > 0);
    // Eine einzige Gruppe von heute oder dieser Woche braucht keine Überschrift
    if (voll.length === 1 && voll[0].key !== 'aelter') return voll[0].items.map((it) => renderItem(it, done));
    return voll.flatMap((g) => {
      const zu = doneZu.has(g.key);
      return [
        <div className="k-group-head k-done-head" key={`dg-${g.key}`} data-done-gruppe={g.key}>
          <button
            className="k-done-toggle nodrag"
            aria-expanded={!zu}
            title={zu ? 'Aufklappen' : 'Zuklappen'}
            onClick={() => setDoneZu((s) => { const n = new Set(s); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })}
          >
            <IChevronR size={10} className={zu ? '' : 'auf'} /> {g.name} <em>{g.items.length}</em>
          </button>
          <button
            className="k-done-archiv nodrag"
            title={`${g.items.length === 1 ? 'Dieses Ticket' : `Diese ${g.items.length} Tickets`} archivieren`}
            onClick={() => archiviereTickets(g.items.map((it) => it.id))}
          ><IArchive size={10} /></button>
        </div>,
        ...(zu ? [] : g.items.map((it) => renderItem(it, done))),
      ];
    });
  };

  // M170: ⏱-Chip aus verbundenen Zeiterfassungs-Karten — heutige und
  // Wochen-Arbeitszeit (ohne Pausen) direkt am Kanban-Kopf
  const timeChip = (() => {
    const linkedTimes = linkedOfType(boards, id, 'time');
    if (linkedTimes.length === 0) return null;
    const sums = linkedTimes.map((n) => timeSums(n.data as TimeData));
    return {
      day: sums.reduce((a, s) => a + s.day, 0),
      week: sums.reduce((a, s) => a + s.week, 0),
    };
  })();

  // M295: Statuszeile — nur, wenn eine Automatik läuft oder das Archiv gefüllt
  // ist. Vorher zeigten eingefärbte Knöpfe den Zustand, ohne zu sagen welchen.
  const statusChips: React.ReactNode[] = [];
  if (kanban.autoCollect) {
    statusChips.push(
      <button key="auto" className="k-status-chip nodrag" title="Auto-Einsammeln ist an" onClick={() => setCollectOpen(true)}>
        <IRedo size={10} /> Auto-Einsammeln
      </button>,
    );
  }
  if (kanban.autoArchiv || archiv.length > 0) {
    statusChips.push(
      <button key="archiv" className="k-status-chip k-archiv-head nodrag" title="Archiv öffnen" onClick={() => setArchivOpen(true)}>
        <IArchive size={10} />
        {archiv.length > 0 && <em className="k-head-count">{archiv.length}</em>}
        {' '}{kanban.autoArchiv ? `Archiv nach ${anzeigeTage} Tag${anzeigeTage === 1 ? '' : 'en'}` : 'im Archiv'}
      </button>,
    );
  }

  return (
    <div className={`kanban-body${kanban.kompakt ? ' k-kompakt' : ''}`}>
      {gemeinsameFelder && (
        <Suspense fallback={null}>
          <KanbanHalter boardId={boardIdHier} nodeId={id} darf={!feldFest} offen={detailId !== null} />
        </Suspense>
      )}
      <div className="kanban-head">
        <DragTitle className="kanban-title" value={kanban.title} onChange={setTitle} placeholder="Kanban" />
        {timeChip && (
          <span
            className="abo-time-chip nodrag"
            title="Arbeitszeit heute · diese Woche aus der verbundenen Zeiterfassung"
          ><ITimer size={11} /> {fmtHM(timeChip.day)} · W {fmtHM(timeChip.week)}</span>
        )}
        <button
          className={`kanban-addcol nodrag ${filterOpen || filtering ? 'k-auto-on' : ''}`}
          title="Filtern"
          aria-label="Filtern"
          onClick={() => { setFilterOpen((o) => !o); if (filterOpen) resetFilters(); }}
        >
          <ISearch size={12} />
        </button>
        {/* M295: Ein ⋯ statt fünf Symbolknöpfen — Einsammeln, Automatiken,
            Archiv, Spalten und Ansicht liegen dahinter, wie überall in der App */}
        <button
          ref={menuKnopf}
          className={`kanban-addcol k-mehr nodrag ${menuPos ? 'k-auto-on' : ''}`}
          title="Mehr"
          aria-label="Mehr"
          aria-haspopup="menu"
          aria-expanded={!!menuPos}
          onClick={(e) => {
            if (menuPos) { setMenuPos(null); return; }
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const hoch = r.bottom + 340 > window.innerHeight;
            setMenuPos({ x: Math.min(r.left, window.innerWidth - 260), y: hoch ? r.top : r.bottom + 4, hoch });
          }}
        >
          <IMore size={12} />
        </button>
      </div>
      {statusChips.length > 0 && <div className="kanban-status nodrag">{statusChips}</div>}
      {menuPos && createPortal(
        <div
          ref={menuRef}
          className="ebenen-menu k-menu"
          role="menu"
          style={menuPos.hoch
            ? { left: menuPos.x, bottom: window.innerHeight - menuPos.y + 4, top: 'auto' }
            : { left: menuPos.x, top: menuPos.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ebenen-menu-titel">Aufgaben</div>
          <button onClick={() => { setMenuPos(null); syncFromBoards(true); }}><IDownload size={14} /><span>Aus allen Boards einsammeln</span></button>
          <button className={kanban.autoCollect ? 'on' : ''} onClick={() => { setMenuPos(null); updateNodeData(id, { autoCollect: !kanban.autoCollect || undefined }); }}>
            <IRedo size={14} /><span>Auto-Einsammeln {kanban.autoCollect ? 'ausschalten' : 'einschalten'}</span>
          </button>
          <button onClick={() => { setMenuPos(null); setCollectOpen(true); }}><ISettings size={14} /><span>Einsammeln konfigurieren …</span></button>
          <div className="ebenen-menu-titel">Archiv</div>
          <button className="k-menu-archiv" onClick={() => { setMenuPos(null); setArchivOpen(true); }}>
            <IArchive size={14} /><span>Archiv{archiv.length > 0 ? ` (${archiv.length})` : ''} und Automatik …</span>
          </button>
          {erledigteZumArchivieren.length > 0 && (
            <button onClick={() => { setMenuPos(null); archiviereTickets(erledigteZumArchivieren.map((it) => it.id)); }}>
              <IArchive size={14} /><span>Erledigte archivieren ({erledigteZumArchivieren.length})</span>
            </button>
          )}
          <div className="ebenen-menu-titel">Ansicht</div>
          <button className={kanban.kompakt ? 'on' : ''} onClick={() => { setMenuPos(null); updateNodeData(id, { kompakt: !kanban.kompakt || undefined }); }}>
            <ICompact size={14} /><span>Kompakte Tickets {kanban.kompakt ? 'aus' : 'an'}</span>
          </button>
          <button onClick={() => { setMenuPos(null); addCol(); }}><IPlus size={14} /><span>Spalte hinzufügen</span></button>
          <button className="k-menu-kachel" onClick={() => { setMenuPos(null); useBoard.getState().setKachel([id], true); }}>
            <ICompact size={14} /><span>Als Kachel zeigen</span>
          </button>
        </div>,
        document.body,
      )}
      {filterOpen && (
        <div className="kanban-filter nodrag">
          <input
            className="k-filter-q"
            placeholder="Suchen (Text, Person) …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className={`k-chip ${quick === 'faellig' ? 'on' : ''}`} title="Nur Tickets mit Frist" onClick={() => setQuick(quick === 'faellig' ? 'alle' : 'faellig')}>Frist</button>
          <button className={`k-chip ${quick === 'ueberfaellig' ? 'on' : ''}`} title="Nur überfällige Tickets" onClick={() => setQuick(quick === 'ueberfaellig' ? 'alle' : 'ueberfaellig')}>Überfällig</button>
          {allTags.map((tag) => (
            <button key={tag} className={`k-chip k-tag ${tagFilter === tag ? 'on' : ''}`} translate="no" title={`Nur Tickets mit #${tag} – Tags einfach im Ticket-Text tippen`} onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}>#{tag}</button>
          ))}
          {(linkedBoards.length > 0 || boardFilter) && (
            /* M179: schon ab EINEM Quell-Board sichtbar (plus „hier erstellt")
               — und solange ein Board-Filter aktiv ist IMMER, sonst klemmte
               er unsichtbar fest und die Tickets verschwanden „grundlos" */
            <select className="k-filter-board" value={boardFilter} title="Nur Tickets aus einem Quell-Board (bzw. nur hier erstellte)" onChange={(e) => setBoardFilter(e.target.value)}>
              <option value="">alle Quell-Boards</option>
              <option value="local">– hier erstellt –</option>
              {linkedBoards.map((b) => <option key={b.id} value={b.id} translate="no">{b.name}</option>)}
            </select>
          )}
          {linkedBoards.length > 0 && (
            <button
              className={`k-chip ${grouped ? 'on' : ''}`}
              title="Tickets in den Spalten nach ihrem Quell-Board gruppieren"
              onClick={() => updateNodeData(id, { groupBy: grouped ? 'none' : 'board' })}
            >
              ⊟ nach Board
            </button>
          )}
          {filtering && <span className="k-filter-count">{visibleItems.length}/{kanban.items.length}</span>}
          {filtering && <button className="k-chip" title="Alle Filter zurücksetzen" onClick={resetFilters}>✕</button>}
        </div>
      )}
      <div className="kanban-cols" ref={colsRef}>
        {depPaths.length > 0 && (
          <svg className="k-dep-svg" aria-hidden="true">
            <defs>
              <marker id={`kdep-open-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="#d84b3d" />
              </marker>
              <marker id={`kdep-done-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 0 L 8 4 L 0 8 z" fill="#2e9e63" />
              </marker>
            </defs>
            {depPaths.map((p, i) => (
              <path
                key={i}
                d={p.d}
                className={`k-dep-path ${p.open ? 'open' : 'done'}`}
                markerEnd={`url(#kdep-${p.open ? 'open' : 'done'}-${id})`}
              />
            ))}
          </svg>
        )}
        {cols.map((colName, colIdx) => {
          const colItems = visibleItems.filter((it) => colOf(it) === colIdx);
          const realCount = kanban.items.filter((it) => colOf(it) === colIdx).length;
          const lim = wipLimitOf(kanban, colIdx);
          return (
            <div
              className={`kanban-col ${dragOverCol === colIdx && dragId ? 'drop-target' : ''}`}
              key={colIdx}
              data-teil={`spalte:${colIdx}`}
            >
              <div className="kanban-col-head">
                <input
                  className="kanban-col-name nodrag"
                  value={colName}
                  title={`„${colName}“ – Spalte umbenennen`}
                  onChange={(e) => renameCol(colIdx, e.target.value)}
                />
                {wipEdit === colIdx ? (
                  <input
                    className="kanban-wip-input nodrag"
                    type="number"
                    min={0}
                    max={99}
                    autoFocus
                    defaultValue={lim ?? ''}
                    placeholder="∞"
                    title="WIP-Limit (leer/0 = keins)"
                    onBlur={(e) => { setWip(colIdx, Number(e.target.value) || 0); setWipEdit(null); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      if (e.key === 'Escape') setWipEdit(null);
                    }}
                  />
                ) : (
                  <button
                    className={`kanban-count nodrag ${lim && realCount >= lim ? 'wip-full' : ''}`}
                    title={colIdx < done
                      ? `${zahlWort(realCount, 'Ticket', 'Tickets')}${lim ? ` · WIP-Limit ${lim}` : ''} – Klick setzt das WIP-Limit (max. Tickets in dieser Spalte)`
                      : 'Tickets in der Spalte'}
                    onClick={() => colIdx < done && setWipEdit(colIdx)}
                  >
                    {filtering ? colItems.length : realCount}{lim ? `/${lim}` : ''}
                  </button>
                )}
                {/* M618: Archivieren und Löschen der Spalte erst, wenn der Zeiger auf dem Kopf steht oder der Name bearbeitet
                    wird — als Pille über dem Namen, ohne ihm in Ruhe Platz zu nehmen. preventDefault: Der Tipp auf den
                    Knopf nimmt dem Namensfeld nicht den Fokus, sonst verschwände er unter dem Finger. */}
                <span className="kanban-col-tun nodrag" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
                {colIdx === done && erledigteZumArchivieren.length > 0 && (
                  /* M293: die ganze Erledigt-Spalte auf einmal ins Archiv */
                  <button
                    className="kanban-col-x kanban-col-archiv nodrag"
                    title={`Alle ${erledigteZumArchivieren.length} erledigten Tickets archivieren${filtering ? ' (nur die gefilterten)' : ''}`}
                    onClick={() => archiviereTickets(erledigteZumArchivieren.map((it) => it.id))}
                  >
                    <IArchive size={10} />
                  </button>
                )}
                {cols.length > 2 && (
                  <button
                    className="kanban-col-x nodrag"
                    title="Spalte löschen (Tickets rücken nach links)"
                    onClick={() => removeCol(colIdx)}
                  >
                    <IX size={10} />
                  </button>
                )}
                </span>
              </div>
              {colIdx === done && !grouped
                ? renderDoneGroups(colItems)
                : !grouped
                ? colItems.flatMap((it, i) => [
                    // M215: Einfügemarke zeigt, WO das Ticket landet
                    ...(dropAt?.col === colIdx && dropAt.index === i && dragId !== it.id
                      ? [<div className="k-drop-mark" key={`m-${i}`} />] : []),
                    renderItem(it, colIdx),
                  ]).concat(
                    dropAt?.col === colIdx && dropAt.index >= colItems.filter((x) => x.id !== dragId).length
                      ? [<div className="k-drop-mark" key="m-end" />] : [],
                  )
                : (() => {
                    const groups = new Map<string, KanbanItem[]>();
                    for (const it of colItems) {
                      const k = it.link?.boardId ?? '';
                      if (!groups.has(k)) groups.set(k, []);
                      groups.get(k)!.push(it);
                    }
                    return [...groups.entries()]
                      .sort((a, b) => boardName(a[0] || undefined).localeCompare(boardName(b[0] || undefined), 'de'))
                      .flatMap(([bid, items]) => [
                        <div className="k-group-head" key={`g-${bid}`} translate={bid ? 'no' : undefined}>{boardName(bid || undefined)} <em>{items.length}</em></div>,
                        ...items.map((it) => renderItem(it, colIdx)),
                      ]);
                  })()}
              {/* M618: Die Eingabe steht am Fuß der Spalte, in die sie einträgt — die Spalten reichen bis zum Kartenboden */}
              {colIdx === 0 && (
                <div className="kanban-add nodrag">
                  <input
                    placeholder="+ Neues Ticket…"
                    value={newText}
                    onChange={(e) => setNewText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addItem()}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {collectOpen && createPortal(
        /* M295: als Fenster über der App, wie das Ticket-Fenster — das Panel
           klappte in der Karte auf und verdeckte die Spalten */
        <div className="modal-backdrop ticket-modal-backdrop" onClick={() => setCollectOpen(false)}>
        <div
          className="ticket-modal k-panel-modal collect-panel nodrag"
          tabIndex={-1}
          ref={collectRef}
          role="dialog"
          aria-modal="true"
          aria-label="Einsammeln konfigurieren"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.key === 'Escape' && setCollectOpen(false)}
        >
          <div className="ticket-detail-head">
            <span>Einsammeln konfigurieren</span>
            <button title="Schließen" onClick={() => setCollectOpen(false)}><IX size={12} /></button>
          </div>
          <div className="collect-hint">Haken = aus diesem Board sammeln · ▸ zeigt die einzelnen Quellen-Karten · ✕ räumt Tickets aus dem Kanban · ⇢ Abo = per Pfeil verbunden, sammelt automatisch</div>
          {boards.map((b) => {
            const checked = !kanban.collectFrom || kanban.collectFrom.includes(b.id);
            const cnt = kanban.items.filter((it) => it.link?.boardId === b.id).length;
            const srcOpen = openSrcBoard === b.id;
            const sources = srcOpen ? taskSourcesOf(b.id) : [];
            return (
              <div key={b.id}>
                <div className="collect-row">
                  <button
                    className={`collect-expand ${srcOpen ? 'open' : ''}`}
                    title={srcOpen ? 'Quellen-Karten einklappen' : 'Einzelne Quellen-Karten dieses Boards an-/abwählen'}
                    onClick={() => setOpenSrcBoard(srcOpen ? '' : b.id)}
                  >
                    <IChevronR size={11} />
                  </button>
                  <label title={checked ? 'Wird eingesammelt – Klick schließt dieses Board aus' : 'Ausgeschlossen – Klick sammelt wieder ein'}>
                    <input type="checkbox" checked={checked} onChange={() => toggleCollectBoard(b.id)} />
                    <span className="collect-name" translate="no">{b.name}</span>
                  </label>
                  {cnt > 0 && <span className="kanban-count">{cnt}</span>}
                  {cnt > 0 && (
                    <button
                      className="collect-clear"
                      title={`Alle ${cnt} Tickets aus „${b.name}" aus diesem Kanban entfernen (kommen nicht automatisch wieder)`}
                      onClick={() => clearBoardTickets(b.id)}
                    >
                      <IX size={10} />
                    </button>
                  )}
                </div>
                {srcOpen && (
                  /* M166: die einzelnen Quellen-Karten (Checklisten-Notizen,
                     Kanbans, Zeitpläne) — abwählen überspringt NUR diese Karte */
                  <div className="collect-subs">
                    {sources.length === 0 && <div className="collect-sub-empty">Keine offenen Aufgaben-Quellen auf diesem Board.</div>}
                    {sources.map((s) => {
                      const on = !(kanban.collectExcludeNodes ?? []).includes(s.nodeId);
                      const abo = linkedSrc.has(s.nodeId);
                      return (
                        <label
                          className="collect-sub"
                          key={s.nodeId}
                          title={on ? 'Wird eingesammelt – Klick überspringt künftig genau diese Karte' : 'Abgewählt – Klick sammelt diese Karte wieder ein'}
                        >
                          <input type="checkbox" checked={on} disabled={!checked && !abo} onChange={() => toggleCollectNode(s.nodeId)} />
                          <span className="collect-name" translate="no">{s.label}</span>
                          {abo && (
                            <span
                              className="collect-abo"
                              title="Per Pfeil verbunden, wird automatisch eingesammelt"
                            >⇢ Abo</span>
                          )}
                          <span className="collect-sub-count">{s.count}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {(kanban.ignoreKeys?.length ?? 0) > 0 && (
            <button
              className="collect-reset"
              title="Ignorier-Liste leeren – beim nächsten Einsammeln kommen sie zurück"
              onClick={() => { updateNodeData(id, { ignoreKeys: undefined }); showToast('Entfernte Tickets werden wieder eingesammelt.'); }}
            >
              {`${zahlWort(kanban.ignoreKeys!.length, 'dauerhaft entferntes Ticket', 'dauerhaft entfernte Tickets')} wieder zulassen`}
            </button>
          )}
          <div className="ticket-detail-foot">Gilt für Einsammeln und Auto-Abgleich · Esc schließt</div>
        </div>
        </div>,
        document.body,
      )}
      {archivOpen && createPortal(
        /* M293: Archiv-Panel — Automatik einstellen, Archiviertes zurückholen
           oder endgültig löschen. Neueste zuerst, wie ein Protokoll.
           M295: als Fenster über der App statt in der Karte. */
        <div className="modal-backdrop ticket-modal-backdrop" onClick={() => setArchivOpen(false)}>
        <div
          className="ticket-modal k-panel-modal collect-panel k-archiv-panel nodrag"
          tabIndex={-1}
          ref={archivRef}
          role="dialog"
          aria-modal="true"
          aria-label="Archiv"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.key === 'Escape' && setArchivOpen(false)}
        >
          <div className="ticket-detail-head">
            <span>Archiv · {archiv.length} Ticket{archiv.length === 1 ? '' : 's'}</span>
            <button title="Schließen" onClick={() => setArchivOpen(false)}><IX size={12} /></button>
          </div>
          <div className="k-archiv-auto">
            <label title="Erledigte Tickets nach der eingestellten Zeit automatisch archivieren">
              <input type="checkbox" checked={!!kanban.autoArchiv} onChange={(e) => setzeAutoArchiv(e.target.checked, anzeigeTage)} />
              <span>Erledigte automatisch archivieren nach</span>
            </label>
            <input
              type="number"
              min={1}
              max={365}
              key={anzeigeTage}
              defaultValue={anzeigeTage}
              disabled={!kanban.autoArchiv}
              title="Tage in der Erledigt-Spalte – Enter oder Feld verlassen übernimmt"
              onBlur={(e) => {
                const v = saubereTage(Number(e.target.value));
                e.target.value = String(v);
                if (v !== anzeigeTage) setzeAutoArchiv(!!kanban.autoArchiv, v);
              }}
              onKeyDown={(e) => {
                const el = e.target as HTMLInputElement;
                if (e.key === 'Enter') el.blur();
                if (e.key === 'Escape') { e.stopPropagation(); el.value = String(anzeigeTage); el.blur(); }
              }}
            />
            <span>Tag{anzeigeTage === 1 ? '' : 'en'}</span>
          </div>
          <div className="collect-hint">Archivierte Tickets verlassen die Spalten und zählen nirgends mehr mit. ↩ holt ein Ticket zurück nach „<span translate="no">{cols[done]}</span>", ✕ löscht es endgültig.</div>
          {archiv.length === 0 && (
            <div className="collect-sub-empty">Noch nichts archiviert.</div>
          )}
          {[...archiv].reverse().map((it) => (
            <div className="collect-row k-archiv-row" key={it.id} data-archiv-id={it.id}>
              <span className="collect-name" translate="no" title={`${it.text}${it.who ? ` · ${it.who}` : ''}${it.note ? `\n${it.note}` : ''}`}>{it.text}</span>
              <em className="k-archiv-meta" title={`Erledigt am ${kurzDatum(it.erledigtAm)} · archiviert am ${kurzDatum(it.archiviertAm)}`}>
                ✓ {kurzDatum(it.erledigtAm)} · <IArchive size={11} /> {kurzDatum(it.archiviertAm)}
              </em>
              <button className="collect-clear k-archiv-back" title={`Zurückholen nach „${cols[done]}"`} onClick={() => holeZurueckTickets([it.id])}><IArchiveRestore size={12} /></button>
              <button className="collect-clear" title="Endgültig löschen" onClick={() => loescheArchivierte([it.id])}><IX size={10} /></button>
            </div>
          ))}
          {archiv.length > 1 && (
            <div className="k-archiv-foot">
              <button className="collect-reset" title={`Alle ${archiv.length} zurück nach „${cols[done]}"`} onClick={() => holeZurueckTickets(archiv.map((it) => it.id))}>Alle zurückholen</button>
              <button className="collect-reset" title="Alle archivierten Tickets endgültig löschen (Strg+Z macht das rückgängig)" onClick={() => loescheArchivierte(archiv.map((it) => it.id))}>Archiv leeren</button>
            </div>
          )}
          <div className="ticket-detail-foot">Esc schließt · Strg+Z nimmt jeden Archiv-Schritt zurück</div>
        </div>
        </div>,
        document.body,
      )}
      {(() => {
        const it = kanban.items.find((x) => x.id === detailId);
        if (!it) return null;
        const subs = it.subs ?? [];
        const subsDone = subs.filter((s) => s.done).length;
        const blockers = ticketBlockers(it, kanban);
        const others = kanban.items.filter((x) => x.id !== it.id);
        // Ticket-Modal (M118, Trello-Vorbild) — als Portal über der ganzen App,
        // damit es unabhängig von Kartengröße und Zoom immer gut lesbar ist
        return createPortal(
          <div className="modal-backdrop ticket-modal-backdrop" onClick={() => setDetailId(null)}>
            <div
              className="ticket-modal nodrag"
              tabIndex={-1}
              ref={detailRef}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.key === 'Escape' && setDetailId(null)}
              role="dialog"
              aria-modal="true"
              aria-label="Ticket bearbeiten"
            >
              <div className="ticket-modal-head">
                {/* M487: gemeinsam nur, wo das Ticket sich selbst gehört — ein eingesammeltes schreibt in seine Quelle (M390) */}
                {gemeinsameFelder && !quelleVon(it) ? (
                  <Suspense fallback={<input className="ticket-title" value={it.text} readOnly />}>
                    <KanbanFeld boardId={boardIdHier} nodeId={id} itemId={it.id} feld="text" wert={it.text} darf={!feldFest} className="ticket-title" onAllein={() => setFeldAllein(true)} />
                  </Suspense>
                ) : (
                  <input
                    className="ticket-title"
                    value={it.text}
                    readOnly={ausNotiz(it)}
                    title={ausNotiz(it) ? 'Der Text kommt aus der Notiz – dort ändern (↗ am Ticket springt hin)' : undefined}
                    onChange={(e) => patchTicket(it, { text: e.target.value })}
                  />
                )}
                <button className="taskhub-x" title="Schließen (Esc)" onClick={() => setDetailId(null)}><IX size={14} /></button>
              </div>
              <div className="ticket-meta-row">
                <select
                  className="ticket-colsel"
                  value={Math.min(it.col, done)}
                  title="Spalte"
                  onChange={(e) => tryMoveTo(it, Number(e.target.value))}
                >
                  {cols.map((c, i) => <option key={i} value={i} translate="no">{c}</option>)}
                </select>
                <label title={ausNotiz(it) ? 'Die Frist steht im Text der Notiz („bis Freitag", „am 3.12.") – dort ändern' : undefined}><ICalendar size={13} /><input type="date" value={it.due ?? ''} disabled={ausNotiz(it)} onChange={(e) => patchTicket(it, { due: e.target.value || undefined })} /></label>
                <label><IPerson size={13} /><input type="text" placeholder="Person" value={it.who ?? ''} onChange={(e) => patchItem(it.id, { who: e.target.value || undefined })} /></label>
                <span className="ticket-prio-row" role="group" aria-label="Priorität">
                  {([[1, '!!!'], [2, '!!'], [3, '!']] as const).map(([p, label]) => (
                    <button
                      key={p}
                      className={`prio-btn prio-${p} ${it.prio === p ? 'on' : ''}`}
                      title={p === 1 ? 'hoch' : p === 2 ? 'mittel' : 'niedrig'}
                      onClick={() => patchItem(it.id, { prio: it.prio === p ? undefined : p })}
                    >{label}</button>
                  ))}
                </span>
                {Math.min(it.col, done) < done && spaltenZeitText(it, cols[Math.min(it.col, done)] ?? '') && (
                  /* M470: Seit wann das Ticket in seiner Spalte steht – leise, genaue Zeit im Tooltip */
                  <span className="ticket-spaltenzeit" data-taste="ticket-spaltenzeit" title={zeitLang(it.spalteSeit as number)}>
                    {spaltenZeitText(it, cols[Math.min(it.col, done)] ?? '')}
                  </span>
                )}
                {Math.min(it.col, done) === done && (
                  /* M293: Erledigt-Datum zeigen und von hier aus archivieren */
                  <span className="ticket-erledigt">
                    ✓ erledigt{it.erledigtAm ? ` am ${kurzDatum(it.erledigtAm)}` : ''}
                    <button className="ticket-jump" title="Ins Archiv legen – verlässt die Spalte, bleibt in der Karte" onClick={() => archiviereTickets([it.id])}><IArchive size={11} /> Archivieren</button>
                  </span>
                )}
              </div>

              {gemeinsameFelder ? (
                <Suspense fallback={<textarea className="ticket-note" rows={4} value={it.note ?? ''} readOnly />}>
                  <KanbanFeld boardId={boardIdHier} nodeId={id} itemId={it.id} feld="note" wert={it.note ?? ''} darf={!feldFest} className="ticket-note" rows={4} placeholder="Beschreibung / Details / Kontext … (#tags werden zu Labels)" onAllein={() => setFeldAllein(true)} />
                </Suspense>
              ) : (
                <textarea
                  className="ticket-note"
                  rows={4}
                  placeholder="Beschreibung / Details / Kontext … (#tags werden zu Labels)"
                  value={it.note ?? ''}
                  onChange={(e) => patchItem(it.id, { note: e.target.value || undefined })}
                />
              )}

              {/* Checkliste (Trello-Stil) mit Fortschrittsbalken */}
              <div className="ticket-section">
                <div className="ticket-section-head">
                  ☑ Checkliste
                  {subs.length > 0 && <span className="ticket-progress-label">{subsDone}/{subs.length}</span>}
                </div>
                {subs.length > 0 && (
                  <div className="ticket-progress"><i style={{ width: `${Math.round((subsDone / subs.length) * 100)}%` }} /></div>
                )}
                {subs.map((s, i) => (
                  /* M498: Punkte lassen sich umbenennen (direkt im Text) und umsortieren (Griff ziehen oder Alt+↑/↓) —
                     im Live-Board gemeinsam, jeder Punkt für sich (lib/notizGemeinsamKern.ts) */
                  <div
                    key={s.id}
                    className={`ticket-sub${ziehPunkt === s.id ? ' zieht' : ''}`}
                    data-taste="ticket-sub"
                    data-punkt={s.id}
                    onDragOver={(e) => { if (ziehPunkt) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; } }}
                    onDrop={(e) => {
                      if (!ziehPunkt) return;
                      // Der gezogene Punkt gehört hierher — nicht als Text aufs Board (das legte sonst eine Notiz an)
                      e.preventDefault(); e.stopPropagation();
                      if (ziehPunkt !== s.id) punktVerschieben(it, ziehPunkt, i);
                      setZiehPunkt(null);
                    }}
                  >
                    <i
                      className="ticket-sub-griff"
                      draggable
                      title="Ziehen sortiert um (oder Alt+↑ / Alt+↓ im Text)"
                      onDragStart={(e) => { e.stopPropagation(); setZiehPunkt(s.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-pixinotes-ticket', s.id); }}
                      onDragEnd={() => setZiehPunkt(null)}
                    ><IGriff size={12} /></i>
                    <input
                      type="checkbox"
                      checked={!!s.done}
                      aria-label={`Erledigt: ${s.text}`}
                      onChange={() => { patchItem(it.id, { subs: subs.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) }); if (!s.done) arbeitMelden('erledigt', true); }}
                    />
                    <input
                      className={`ticket-sub-text${s.done ? ' done' : ''}`}
                      value={s.text}
                      aria-label="Checklisten-Punkt"
                      translate="no"
                      maxLength={140}
                      onChange={(e) => patchItem(it.id, { subs: subs.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)) })}
                      onKeyDown={(e) => {
                        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                        e.preventDefault(); e.stopPropagation();
                        punktVerschieben(it, s.id, i + (e.key === 'ArrowUp' ? -1 : 1));
                        // Beim Umhängen kann das Feld den Fokus verlieren — er bleibt am Punkt
                        const sel = e.currentTarget.selectionStart;
                        requestAnimationFrame(() => {
                          const f = detailRef.current?.querySelector<HTMLInputElement>(`[data-punkt="${CSS.escape(s.id)}"] .ticket-sub-text`);
                          if (f && document.activeElement !== f) { f.focus(); if (sel !== null) f.setSelectionRange(sel, sel); }
                        });
                      }}
                    />
                    <button title="Punkt entfernen" onClick={() => patchItem(it.id, { subs: subs.filter((x) => x.id !== s.id) })}><IX size={10} /></button>
                  </div>
                ))}
                <input
                  className="ticket-sub-add"
                  placeholder="＋ Punkt hinzufügen und Enter …"
                  onKeyDown={(e) => {
                    const v = (e.target as HTMLInputElement).value.trim();
                    if (e.key === 'Enter' && v) {
                      patchItem(it.id, { subs: [...subs, { id: uid(), text: v.slice(0, 140) }] });
                      (e.target as HTMLInputElement).value = '';
                    }
                  }}
                />
              </div>

              {/* Abhängigkeiten: erst wenn alle erledigt sind, darf das Ticket weiter */}
              <div className="ticket-section">
                <div className="ticket-section-head">
                  Abhängig von
                  {blockers.length > 0 && <span className="ticket-blocked-label">blockiert</span>}
                </div>
                {(it.deps ?? []).map((d) => {
                  // M293: ein archivierter Vorgänger ist erledigt — nicht verschwunden
                  const dep = kanban.items.find((x) => x.id === d) ?? archiv.find((x) => x.id === d);
                  if (!dep) return null;
                  const depDone = dep.col >= done || !!dep.archiviertAm;
                  return (
                    <div key={d} className="ticket-dep">
                      <span className={`ticket-dep-state ${depDone ? 'done' : ''}`}>{depDone ? '✓' : '○'}</span>
                      <span className={depDone ? 'done' : ''} translate="no">{dep.text}</span>
                      <button title="Abhängigkeit lösen" onClick={() => patchItem(it.id, { deps: (it.deps ?? []).filter((x) => x !== d) })}><IX size={10} /></button>
                    </div>
                  );
                })}
                {others.length > 0 && (
                  <select
                    className="ticket-dep-add"
                    value=""
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v || (it.deps ?? []).includes(v)) return;
                      if (wouldCycle(it.id, v)) { showToast('Das würde einen Abhängigkeits-Kreis schließen.'); return; }
                      patchItem(it.id, { deps: [...(it.deps ?? []), v] });
                    }}
                  >
                    <option value="">＋ Ticket wählen, das vorher erledigt sein muss …</option>
                    {others
                      .filter((o) => !(it.deps ?? []).includes(o.id) && !wouldCycle(it.id, o.id))
                      .map((o) => (
                        <option key={o.id} value={o.id} translate="no">{o.col >= done ? '✓ ' : ''}{o.text.slice(0, 60)}</option>
                      ))}
                  </select>
                )}
                <div className="ticket-hint">Vorwärts geht es erst, wenn alle Abhängigkeiten erledigt sind.</div>
              </div>

              {/* Verknüpfte Karten/Module aus allen Boards */}
              <div className="ticket-section">
                <div className="ticket-section-head">Verknüpfte Karten</div>
                {(it.links ?? []).map((l, i) => {
                  const b = boards.find((x) => x.id === l.boardId);
                  const n = b?.nodes.find((x) => x.id === l.nodeId);
                  const label = n ? (nodeToText(n).split('\n')[0] || n.type || 'Karte').slice(0, 44) : 'Ziel gelöscht';
                  const dead = !b || !n; // M167: totes Ziel → ausgrauen, ✕ bleibt
                  return (
                    <div key={`${l.nodeId}-${i}`} className="ticket-linkrow">
                      <button
                        className={`ticket-linkjump ${dead ? 'link-dead' : ''}`}
                        translate={dead ? undefined : 'no'}
                        disabled={dead}
                        title={dead ? `${DEAD_TITLE[!b ? 'no-board' : 'no-node']} – ✕ entfernt die Verknüpfung` : `Öffnen (${b!.name})`}
                        onClick={() => followLink({ boardId: l.boardId, nodeId: l.nodeId })}
                      >
                        {label} <em>· {b?.name ?? 'gelöschtes Board'}</em>
                      </button>
                      <button title="Verknüpfung entfernen" onClick={() => patchItem(it.id, { links: (it.links ?? []).filter((_, xi) => xi !== i) })}><IX size={10} /></button>
                    </div>
                  );
                })}
                <select
                  className="ticket-link-add"
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    const [boardId, nodeId] = v.split('::');
                    if ((it.links ?? []).some((l) => l.nodeId === nodeId)) return;
                    patchItem(it.id, { links: [...(it.links ?? []), { boardId, nodeId }] });
                  }}
                >
                  <option value="">＋ Vorhandene Karte/Modul verknüpfen …</option>
                  {boards.map((b) => (
                    <optgroup key={b.id} label={b.name} translate="no">
                      {b.nodes.filter((n) => n.id !== id && !n.archived).slice(0, 60).map((n) => (
                        <option key={n.id} value={`${b.id}::${n.id}`}>
                          <KartenSymbol art={n.type} size={13} /> {(nodeToText(n).split('\n')[0] || n.type || 'Karte').slice(0, 60)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {/* Quell-Verknüpfung (Auto-Abgleich) — bestehendes Verhalten */}
              <div className="ticket-section">
                <div className="ticket-section-head"><IFolder size={12} /> Quelle / Board-Verknüpfung</div>
                <div className="ticket-row">
                  <select
                    value={it.link?.boardId ?? ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return patchItem(it.id, { link: undefined });
                      // gleiches Board erneut gewählt → nodeId/itemId (Auto-Abgleich!) behalten
                      if (v === it.link?.boardId) return;
                      patchItem(it.id, { link: { boardId: v } });
                    }}
                  >
                    <option value="">– kein Board –</option>
                    {boards.map((b) => <option key={b.id} value={b.id} translate="no">{b.name}</option>)}
                  </select>
                  {it.link && (linkState(it.link) === 'ok' ? (
                    <button className="ticket-jump" title="Verknüpftes Board öffnen" onClick={() => followLink(it.link!)}>↗ öffnen</button>
                  ) : (
                    <em className="ticket-jump link-dead" title={DEAD_TITLE[linkState(it.link) as 'no-board' | 'no-node']}>↗ nicht verfügbar</em>
                  ))}
                </div>
              </div>

              {/* M618: Was die Knöpfe am Ticket tun, steht auch hier — am Finger ist es der einzige Ort dafür */}
              <div className="ticket-tun">
                {it.col > 0 && <button onClick={() => { if (tryMoveTo(it, Math.min(it.col, done) - 1)) setDetailId(null); }}><IChevronL size={14} /> <span>{`Nach „${cols[Math.min(it.col, done) - 1]}“`}</span></button>}
                {it.col < done && <button onClick={() => { if (tryMoveTo(it, it.col + 1)) setDetailId(null); }}><span>{`Nach „${cols[it.col + 1]}“`}</span> <IChevronR size={14} /></button>}
                <button className="ticket-weg" onClick={() => { remove(it); setDetailId(null); }}><ITrash size={14} /> Löschen</button>
              </div>
              <div className="ticket-detail-foot">
                Änderungen werden sofort gespeichert · Esc schließt
              </div>
            </div>
          </div>,
          document.body,
        );
      })()}
    </div>
  );
}

/** Kanban-Board als Karte auf dem Whiteboard. */
export function KanbanCard({ id, data, selected }: NodeProps<KanbanNode>) {
  return (
    <CardShell id={id} selected={selected} minWidth={330} minHeight={200} className="kanban-card">
      <KanbanBody id={id} data={data} />
    </CardShell>
  );
}
