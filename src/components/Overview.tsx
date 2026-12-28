import { tropfenMalen, hexRgb, tonDrehen, type TropfenKreis, type TropfenBruecke } from '../lib/netzTropfen';
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  ViewportPortal,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import { hullPath, topAnchor, type Pt } from '../lib/hull';
import { useBoard, type BoardDoc, type Project, type Space } from '../store';
import { boardMetaLabel } from '../lib/boardStats';
import { boardGraph, type GraphLink } from '../lib/links';
import { gliederungAus, netzStartlage, netzSchritt, netzGrenzen, HUELLE_PROJEKT, HUELLE_BEREICH } from '../lib/netzLayout';
import { suggestBoardLinks, type LinkSuggestion } from '../lib/brain';
import { nodeToText } from '../lib/serialize';
import type { AppNode } from '../types';
import { InlineName } from './InlineName';
import { wurzelZoom } from '../lib/anzeige';
import { BereichMenu, BoardMenu, ProjektMenu, insBild } from './EbenenMenu';
import { IFit, IGriff, IZoomIn, IZoomOut } from './Icons';
import { kartenName, zahlWort } from '../lib/sprache';
import { SVG_INHALT } from '../lib/uebersetzung';
import { ohneEingang } from '../lib/eingangId';
import { neigungsFeder, tempoMesser, type Neigung } from '../lib/ziehGefuehl';

interface SpaceZoneData { space: Space; accent: string; [key: string]: unknown }
interface ProjectZoneData { project: Project; spaceId: string; leer?: boolean; [key: string]: unknown }
interface BoardTileData { board: BoardDoc; projectId: string; accent: string; [key: string]: unknown }

/** M602: Kachel am Finger: so lange halten, bis sie sich hebt; so weit darf der Finger dabei wandern (sonst Schwenken);
 *  so nah am Rand der Fläche rollt die Ansicht mit */
const FINGER_HALTEN_MS = 260, FINGER_SPIELRAUM = 9, FINGER_RAND = 44;

const SPACE_ACCENTS = ['#4f7cff', '#e07a3f', '#3fa564', '#a05fd4', '#d44f6e'];

// Kachel- und Layout-Maße (Canvas-Koordinaten)
const BW = 200, BW_MIN = 152, BH = 150, GAP = 16, PROJ_HEAD = 44, SPACE_HEAD = 56, SPACE_GAP = 32;
/**
 * M619: So groß stehen die Kacheln beim Öffnen mindestens (Anteil der gezeichneten Größe): 13 px Name × 0,9 ≈ 12 px auf
 * dem Schirm. Vorher zählte nur „alles muss ins Bild" — bei vier Bereichen blieben 6 bis 8 px, und rechts war Platz leer.
 */
const LESBAR = 0.9, GROESSTE = 0.95, RAND = 24;
/** M619: Kacheln je Zeile eines Projekts — bis sechs Boards ein kompakter Block, darüber breiter statt endlos hoch */
const spaltenFuer = (n: number, schmal: boolean) => Math.max(1, schmal ? Math.min(2, n) : n <= 6 ? Math.min(3, n) : Math.min(5, Math.ceil(n / 2)));

interface ZonenRechteck { id: string; x: number; y: number; w: number; h: number }
interface ProjectRect extends ZonenRechteck { spaceId: string }
type EbenenZiel = { spaceId?: string; davor?: string; marke: CSSProperties; innen?: boolean };
type EbenenZug = {
  id: string;
  art: 'ovSpace' | 'ovProject';
  start: Pt;
  versatz: Pt;
  mit: ReadonlyMap<string, Node>;
};

function liegtIn(p: Pt, r: ZonenRechteck): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

function einfuegeMarke(r: ZonenRechteck, quer: boolean, danach: boolean): CSSProperties {
  return quer
    ? { left: r.x + (danach ? r.w + GAP / 2 : -GAP / 2) - 3, top: r.y, width: 6, height: r.h }
    : { left: r.x, top: r.y + (danach ? r.h + GAP / 2 : -GAP / 2) - 3, width: r.w, height: 6 };
}

function ebeneMitziehen(node: Node, zug: EbenenZug | null): Node {
  const grund = zug?.mit.get(node.id);
  if (!zug || !grund) return node;
  return {
    ...node,
    position: { x: grund.position.x + zug.versatz.x, y: grund.position.y + zug.versatz.y },
    zIndex: (grund.zIndex ?? 0) + 10,
    className: 'ovc-ebene-im-zug',
  };
}

/**
 * M232: Archivierte Karten aus den Boards nehmen — es sei denn, das Archiv
 * ist eingeblendet.
 *
 * Boards ohne archivierte Karte werden UNVERÄNDERT durchgereicht (dieselbe
 * Objekt-Identität). Das ist kein Geiz, sondern Absicht: Die Netz-Ansicht
 * hängt teure Berechnungen (Graph, Layout, Satelliten-Titel) an der Board-
 * Referenz. Würde hier jedes Mal ein frisches Objekt entstehen, liefen
 * Kräfte-Layout und Titel-Arbeit bei jedem Render neu — genau das Ruckeln,
 * das M223 beseitigt hat.
 */
function ohneArchiv<T extends { id: string; system?: string; archived?: boolean; nodes: Array<{ archived?: boolean }> }>(
  boards: T[], zeigen: boolean,
): T[] {
  // M478: Der Eingang ist ein System-Board — keine Kachel, keine Netz-Kugel
  boards = ohneEingang(boards as Array<T & { id: string; system?: string }>);
  if (zeigen) return boards;
  // M288: Ein archiviertes BOARD verschwindet ganz — Kachel wie Netz-Kugel.
  // Gefiltert wird an derselben Quelle wie die archivierten Karten, damit
  // Hierarchie, Netz und Zähler nicht auseinanderlaufen.
  const sichtbar = boards.filter((b) => !b.archived);
  let geaendert = sichtbar.length !== boards.length;
  const raus = sichtbar.map((b) => {
    const nodes = b.nodes.filter((n) => !n.archived);
    if (nodes.length === b.nodes.length) return b;
    geaendert = true;
    return { ...b, nodes };
  });
  return geaendert ? raus : boards;
}

/**
 * Übersicht als Canvas-Navigation: dieselben Gesten wie auf den Boards
 * (pannen, zoomen), Bereiche und Projekte als Zonen, Boards als Kacheln.
 * Kachel anklicken = ins Board springen · Kachel in andere Projekt-Zone
 * ziehen = verschieben · Portal-Verknüpfungen erscheinen als Linien.
 */
export function Overview() {
  // M193: Der Modus liegt im Store — so kann der Navigator aus JEDER Ansicht
  // direkt ins Netz springen, und die Wahl überlebt den Ansichtswechsel
  const mode = useBoard((s) => s.overviewMode);
  const setMode = useBoard((s) => s.setOverviewMode);
  /**
   * M252: Wie breit der Umschalter oben rechts wirklich ist.
   *
   * Die Filterleiste links darf nicht bis unter ihn laufen — bei 150 %
   * Textgröße tat sie das und verschwand mit ihrer rechten Hälfte unter dem
   * Umschalter. Eine feste Zahl wäre wieder nur geraten; die Breite wächst mit
   * Schriftgröße und Sprache mit.
   */
  const umschalter = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = umschalter.current;
    if (!el) return;
    const messen = () => document.documentElement.style.setProperty(
      '--ov-mode-breite', `${Math.round(el.offsetWidth)}px`);
    messen();
    const beobachter = new ResizeObserver(messen);
    beobachter.observe(el);
    return () => {
      beobachter.disconnect();
      document.documentElement.style.setProperty('--ov-mode-breite', '0px');
    };
  }, []);
  return (
    <ReactFlowProvider>
      <div className="ov-mode nodrag" ref={umschalter}>
        <button className={mode === 'hierarchie' ? 'on' : ''} onClick={() => setMode('hierarchie')}>Hierarchie</button>
        <button className={mode === 'netz' ? 'on' : ''} onClick={() => setMode('netz')} title="Board-Netz: Portale & [[Wikilinks]] als Graph">Netz</button>
      </div>
      {mode === 'netz' ? <GraphView /> : <OverviewCanvas />}
    </ReactFlowProvider>
  );
}

const nodeTypes: NodeTypes = {
  ovSpace: SpaceZone,
  ovProject: ProjectZone,
  ovBoard: BoardTile,
};

const inLayout = (v: number) => v / wurzelZoom();

function OverviewCanvas() {
  const anzeige = useBoard((s) => s.anzeige ?? 1);
  const spaces = useBoard((s) => s.spaces);
  const alleBoards = useBoard((s) => s.boards);
  const showArchived = useBoard((s) => s.showArchived);
  // M232: Dieselbe Regel wie im Netz — Kachel-Zähler („12 Karten") und die
  // Mini-Vorschau zeigen sonst Karten, die auf dem Board gar nicht zu sehen
  // sind, und die beiden Übersichten widersprächen sich gegenseitig.
  const boards = useMemo(() => ohneArchiv(alleBoards, showArchived), [alleBoards, showArchived]);
  const moveBoard = useBoard((s) => s.moveBoard);
  const moveProject = useBoard((s) => s.moveProject);
  const moveSpace = useBoard((s) => s.moveSpace);
  const setProjektSortierung = useBoard((s) => s.setProjektSortierung);
  const openBoard = useBoard((s) => s.openBoard);
  const flaeche = useRef<HTMLDivElement>(null);
  const { getViewport, setViewport } = useReactFlow();
  // tick erzwingt Neu-Layout nach einem Drag (Kacheln rasten in die Zonen zurück)
  const [tick, setTick] = useState(0);

  // M389: Am Telefon stand die ganze Umgebung als Briefmarke im Bild (vier Projekte nebeneinander, eingepasst auf
  // 390 Punkte — Kacheln 30 Punkte breit, nichts lesbar, nichts treffbar). Schmal stehen die Projekte eines Bereichs
  // UNTEREINANDER, zwei Kacheln je Zeile, und die Ansicht passt sich der BREITE an; nach unten wird gewischt.
  const [schmal, setSchmal] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const on = () => setSchmal(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  /** M619: Breite für das Layout (in Kachel-Maß, in 40er-Schritten) — Projekte brechen darin um wie Wörter in einer Zeile */
  const [raum, setRaum] = useState(0);
  useLayoutEffect(() => {
    const el = flaeche.current;
    if (!el) return;
    const messen = () => setRaum(Math.max(1, Math.floor((el.clientWidth - 2 * RAND) / (LESBAR * anzeige) / 40)) * 40);
    messen();
    let uhr = 0;
    // Erst wenn die Breite steht (die Spalte klappt mit einer kurzen Bewegung ein) — sonst flackert die Ansicht mit
    const ro = new ResizeObserver(() => { window.clearTimeout(uhr); uhr = window.setTimeout(messen, 200); });
    ro.observe(el);
    return () => { ro.disconnect(); window.clearTimeout(uhr); };
  }, [anzeige]);
  /**
   * M440: Ziehen mit Gefühl. Während eine Kachel gezogen wird, steht eine VORSCHAU der neuen Ordnung: Das Board
   * ist (nur für die Anzeige) schon an der Stelle unter der Maus eingereiht — die anderen Kacheln weichen dorthin
   * aus, das Ziel-Projekt wächst mit. Weil die Kacheln per CSS-Übergang gleiten, sieht man das als weiches
   * Verdrängen. Die gezogene Kachel haftet an der Maus (gehoben, neigt sich mit dem Tempo); beim Loslassen wird
   * genau die Vorschau übernommen, und die Kachel gleitet federnd in ihren Platz.
   */
  const [vorschau, setVorschau] = useState<{ boardId: string; projectId: string; index: number } | null>(null);
  const vorschauRef = useRef(vorschau);
  vorschauRef.current = vorschau;
  const anzeigeSpaces = useMemo(() => {
    if (!vorschau) return spaces;
    const sichtbar = new Set(boards.map((b) => b.id));
    return spaces.map((sp) => ({
      ...sp,
      projects: sp.projects.map((p) => {
        const ohne = p.boardIds.filter((id) => id !== vorschau.boardId);
        if (p.id !== vorschau.projectId) return ohne.length === p.boardIds.length ? p : { ...p, boardIds: ohne };
        const vis = ohne.filter((id) => sichtbar.has(id)); const rest = ohne.filter((id) => !sichtbar.has(id));
        vis.splice(Math.max(0, Math.min(vis.length, vorschau.index)), 0, vorschau.boardId);
        return { ...p, boardIds: [...vis, ...rest] };
      }),
    }));
  }, [spaces, boards, vorschau]);
  // M526: gezählt werden nur die SICHTBAREN Boards — archivierte belegen keinen Platz im Raster
  const mindestens = useMemo(() => {
    if (!vorschau) return undefined;
    const da = new Set(boards.map((b) => b.id));
    return new Map(spaces.flatMap((sp) => sp.projects.map((p) => [p.id, p.boardIds.filter((id) => da.has(id)).length] as const)));
  }, [vorschau, spaces, boards]);
  // M619: Während eines Zugs bleibt jedes Projekt in seiner Zeile — wüchse das Ziel über den Rand und bräche um, spränge
  // es unter der Kachel weg
  // Nur bei ECHTER Strukturänderung remounten (fitView); nach einem reinen
  // Drag reicht die neue nodes-Referenz zum Zurückschnappen — Zoom bleibt (N2)
  const structureKey = `${spaces.length}|${spaces.reduce((a, s) => a + s.projects.length, 0)}|${boards.length}|${schmal ? 's' : raum}`;
  // M621: Die Kachelbreite wählt die Übersicht beim Einrasten; Umsortieren ändert sie nicht — sonst spränge nach dem Ablegen
  // alles in neue Maße, während der Ausschnitt stehen bleibt (rechts lief es aus dem Bild)
  const kachel = useRef<{ key: string; bw: number } | null>(null);
  const zeilen = useRef<ReadonlyMap<string, number>>(new Map());
  const { nodes: layoutNodes, edges, spaceRects, projectRects, breite, hoehe, bw, bh } = useMemo(() => {
    const l = layoutHierarchy(anzeigeSpaces, boards, schmal, mindestens, raum, vorschau ? zeilen.current : undefined, kachel.current?.key === structureKey ? kachel.current.bw : undefined);
    kachel.current = { key: structureKey, bw: l.bw };
    if (!vorschau) zeilen.current = l.zeilen;
    return l;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anzeigeSpaces, boards, tick, schmal, mindestens, raum]);
  // Gesteuerte Knoten: Die gezogene Kachel behält ihre Lage unter der Maus, alle anderen folgen dem (Vorschau-)Layout
  const ziehe = useRef<{ id: string; x: number; y: number } | null>(null);
  const ebenenZug = useRef<EbenenZug | null>(null);
  const [ebenenZiel, setEbenenZiel] = useState<EbenenZiel | null>(null);
  const [rfNodes, setRfNodes] = useState<Node[]>(layoutNodes);
  useEffect(() => {
    const z = ziehe.current;
    setRfNodes(layoutNodes.map((n) => {
      // M602: Den Finger-Zug führt nicht React Flow — die Klasse `dragging` (heben, neigen) setzen wir dann selbst
      if (z && n.id === z.id) return { ...n, position: { x: z.x, y: z.y }, dragging: true, ...(fingerZug.current?.aktiv ? { className: 'dragging' } : {}) };
      if (vorschau && n.id === `p-${vorschau.projectId}`) return { ...n, className: 'ovc-ziel' };
      return ebeneMitziehen(n, ebenenZug.current);
    }));
  }, [layoutNodes, vorschau]);
  // Erst nach dem ersten Einpassen gleiten die Kacheln — sonst flögen sie beim Öffnen von links oben herein
  const [weich, setWeich] = useState(false);
  useEffect(() => { setWeich(false); const t = window.setTimeout(() => setWeich(true), 450); return () => window.clearTimeout(t); }, [schmal, spaces.length, boards.length]);
  // Neigung der gezogenen Kachel: folgt dem Tempo wie eine Feder und schwingt aus, wenn die Hand stillsteht.
  // M481: Feder und Tempo kommen aus lib/ziehGefuehl.ts — dieselben wie beim Ziehen auf dem Board.
  const neigung = useRef<Neigung | null>(null);
  const tempo = useRef<ReturnType<typeof tempoMesser> | null>(null);
  useEffect(() => () => neigung.current?.stop(), []);
  /** Wohin käme die Kachel, ließe man sie hier los? (Projekt unter ihrer Mitte, Platz im Raster) */
  const platzFuer = (node: Node): { projectId: string; index: number } | null => {
    const cx = node.position.x + bw / 2;
    const cy = node.position.y + bh / 2;
    const hit = projectRects.find((r) => liegtIn({ x: cx, y: cy }, r));
    if (!hit) return null;
    const projekt = anzeigeSpaces.flatMap((sp) => sp.projects).find((p) => p.id === hit.id);
    if (!projekt) return null;
    const boardId = (node.data as { board: BoardDoc }).board.id;
    const sichtbar = projekt.boardIds.filter((id) => boards.some((b) => b.id === id));
    const andere = sichtbar.filter((id) => id !== boardId);
    const cols = spaltenFuer(andere.length + 1, schmal);
    const col = Math.max(0, Math.min(cols - 1, Math.round((node.position.x - (hit.x + GAP)) / (bw + GAP))));
    const row = Math.max(0, Math.round((node.position.y - (hit.y + PROJ_HEAD)) / (bh + GAP)));
    return { projectId: hit.id, index: Math.min(andere.length, row * cols + col) };
  };

  /**
   * M602: Ein Zug einer Kachel — dieselben drei Schritte für die Maus (React Flow zieht) und den Finger (eigener Zug
   * nach kurzem Halten, siehe unten). Vorher stand die Rechnung direkt in den React-Flow-Ereignissen; der Finger
   * braucht sie ohne React Flow.
   */
  const kachelZugBeginnt = (node: Node, zeit: number) => {
    ziehe.current = { id: node.id, x: node.position.x, y: node.position.y };
    neigung.current?.stop();
    neigung.current = neigungsFeder(document.querySelector(`.ov-canvas .react-flow__node[data-id="${node.id}"]`), '--zieh-neigung');
    tempo.current = tempoMesser(node.position.x, zeit);
  };
  const kachelZugSchritt = (node: Node, zeit: number) => {
    const z = ziehe.current;
    if (node.type !== 'ovBoard' || !z) return;
    z.x = node.position.x; z.y = node.position.y;
    // Neigung wie ein angehobenes Blatt: in Zugrichtung, gedeckelt (lib/ziehGefuehl.ts)
    if (tempo.current) neigung.current?.tempo(tempo.current.messen(node.position.x, zeit));
    const p = platzFuer(node);
    const boardId = (node.data as { board: BoardDoc }).board.id;
    const alt = vorschauRef.current;
    if (!p) { if (alt) setVorschau(null); return; }
    if (!alt || alt.projectId !== p.projectId || alt.index !== p.index) setVorschau({ boardId, ...p });
  };
  const kachelZugEndet = (node: Node) => {
    ziehe.current = null;
    neigung.current?.loslassen();
    if (node.type !== 'ovBoard') return;
    const data = node.data as { board: BoardDoc; projectId: string };
    const v = vorschauRef.current ?? (() => { const p = platzFuer(node); return p ? { boardId: data.board.id, ...p } : null; })();
    setVorschau(null);
    if (v) {
      // Genau die Vorschau übernehmen: Platz im Ziel-Projekt (vor welchem Board?)
      const ziel = anzeigeSpaces.flatMap((sp) => sp.projects).find((p) => p.id === v.projectId);
      const vorher = spaces.flatMap((sp) => sp.projects).find((p) => p.id === v.projectId);
      if (ziel && vorher) {
        const sichtbar = ziel.boardIds.filter((id) => boards.some((b) => b.id === id));
        const liste = sichtbar.includes(data.board.id) ? sichtbar : (() => { const l = sichtbar.filter((id) => id !== data.board.id); l.splice(Math.min(l.length, v.index), 0, data.board.id); return l; })();
        const vor = liste[liste.indexOf(data.board.id) + 1];
        const alteListe = vorher.boardIds.filter((id) => boards.some((b) => b.id === id));
        const geaendert = v.projectId !== data.projectId || liste.some((id, k) => id !== alteListe[k]);
        if (geaendert) {
          /* M310: Innerhalb des Projekts umsortiert — ein automatisch sortiertes Projekt wird manuell */
          if (v.projectId === data.projectId && vorher.sortierung && vorher.sortierung !== 'manuell') setProjektSortierung(v.projectId, 'manuell');
          moveBoard(data.board.id, v.projectId, vor);
        }
      }
    }
    setTick((t) => t + 1);
  };
  /** M602: Zug ohne Ablegen beenden (zweiter Finger, Abbruch des Systems) — die Kachel rastet an ihren alten Platz */
  const kachelZugAbbrechen = () => {
    if (!ziehe.current) return;
    ziehe.current = null;
    neigung.current?.loslassen();
    setVorschau(null);
    setTick((t) => t + 1);
  };
  // Die Finger-Ereignisse hängen am Fenster und leben länger als ein Render — sie rufen immer die neuesten Fassungen
  const kachelZug = useRef({ schritt: kachelZugSchritt, ende: kachelZugEndet, abbrechen: kachelZugAbbrechen });
  kachelZug.current = { schritt: kachelZugSchritt, ende: kachelZugEndet, abbrechen: kachelZugAbbrechen };
  const rfNodesRef = useRef(rfNodes);
  rfNodesRef.current = rfNodes;

  /**
   * M602: Kacheln am Finger ziehen — nach kurzem HALTEN.
   *
   * Die Übersicht wird am Finger geschwenkt (am Telefon stehen die Projekte untereinander, die Kacheln füllen fast
   * die ganze Breite). Zöge jede Berührung einer Kachel sofort, ließe sich die Übersicht nur noch auf den schmalen
   * Fugen zwischen den Kacheln bewegen. Darum wie auf dem Startbildschirm eines Telefons: Wischen schwenkt, Halten
   * (FINGER_HALTEN_MS) hebt die Kachel an, danach folgt sie dem Finger. Ein kurzer Tipp öffnet das Board wie bisher.
   *
   * Umsetzung: Beim Aufsetzen bekommt die Kachel `nodrag`, und ihr Knoten verliert für diese Berührung das `nopan`,
   * das React Flow jedem ziehbaren Knoten gibt — d3-drag und d3-zoom prüfen beides genau in diesem Moment, die
   * Berührung geht also ans Schwenken. Nach dem Halten übernimmt dieser Zug: Fingerbewegungen gehen nicht mehr an
   * die Fläche (kein Schwenken), die Kachel folgt dem Finger, am Rand der Fläche rollt die Ansicht mit. Die Maus
   * zieht weiter über React Flow (sofort, ab 6 Punkten).
   */
  const fingerZug = useRef<{
    finger: number; nodeId: string; start: Pt; jetzt: Pt; griff: Pt | null; aktiv: boolean;
    uhr: number; rand: number; kachel: Element | null; knoten: Element; weg: () => void;
  } | null>(null);
  const fingerFlaeche = (p: Pt): Pt | null => {
    const kasten = flaeche.current?.getBoundingClientRect();
    if (!kasten) return null;
    const { x, y, zoom } = getViewport();
    return { x: (inLayout(p.x - kasten.left) - x) / zoom, y: (inLayout(p.y - kasten.top) - y) / zoom };
  };
  const fingerLage = (z: NonNullable<typeof fingerZug.current>): Node | null => {
    const node = rfNodesRef.current.find((n) => n.id === z.nodeId);
    const p = fingerFlaeche(z.jetzt);
    if (!node || !p || !z.griff) return null;
    return { ...node, position: { x: p.x - z.griff.x, y: p.y - z.griff.y } };
  };
  const fingerSchieben = (z: NonNullable<typeof fingerZug.current>, zeit: number) => {
    const node = fingerLage(z);
    if (!node) return;
    setRfNodes((nds) => nds.map((n) => (n.id === node.id ? { ...n, position: node.position, dragging: true, className: 'dragging' } : n)));
    kachelZug.current.schritt(node, zeit);
  };
  const fingerZugEnde = (ablegen: boolean) => {
    const z = fingerZug.current;
    if (!z) return;
    fingerZug.current = null;
    window.clearTimeout(z.uhr);
    window.clearInterval(z.rand);
    z.weg();
    // `nodrag` erst nach den Ersatz-Mausereignissen des Tipps wieder weg (sie kommen nach touchend)
    const { kachel, knoten } = z;
    window.setTimeout(() => {
      if (fingerZug.current?.knoten === knoten) return;
      kachel?.classList.remove('nodrag');
      if (knoten.classList.contains('draggable')) knoten.classList.add('nopan');
    }, 450);
    if (!z.aktiv) return;
    // Nach einem Zug kein Klick hinterher (er öffnete sonst das Board)
    const schlucken = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', schlucken, true);
    window.setTimeout(() => window.removeEventListener('click', schlucken, true), 450);
    const node = fingerLage(z);
    if (ablegen && node) kachelZug.current.ende(node); else kachelZug.current.abbrechen();
  };
  const fingerAufsetzen = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) { if (fingerZug.current) fingerZugEnde(false); return; }
    const ziel = e.target as Element;
    const knoten = ziel.closest?.('.react-flow__node-ovBoard');
    // Menü-Knopf und das Namensfeld im Bearbeiten behalten ihren Tipp
    if (!knoten || ziel.closest('.nodrag, input, button, textarea')) return;
    const nodeId = knoten.getAttribute('data-id');
    const t = e.changedTouches[0];
    if (!nodeId || !t) return;
    if (fingerZug.current) fingerZugEnde(false);
    const kachel = knoten.querySelector('.ovc-tile');
    kachel?.classList.add('nodrag');
    knoten.classList.remove('nopan');
    const bewegt = (ev: TouchEvent) => {
      const z = fingerZug.current;
      const f = z && [...ev.changedTouches].find((x) => x.identifier === z.finger);
      if (!z || !f) return;
      if (ev.touches.length > 1) { fingerZugEnde(false); return; }
      z.jetzt = { x: f.clientX, y: f.clientY };
      if (!z.aktiv) {
        // Gewischt, bevor die Zeit um war: das ist Schwenken — die Fläche hat die Berührung schon
        if (Math.hypot(z.jetzt.x - z.start.x, z.jetzt.y - z.start.y) > FINGER_SPIELRAUM) fingerZugEnde(false);
        return;
      }
      ev.preventDefault();
      ev.stopPropagation();
      fingerSchieben(z, ev.timeStamp);
    };
    const los = (ev: TouchEvent) => {
      const z = fingerZug.current;
      if (!z || ![...ev.changedTouches].some((x) => x.identifier === z.finger)) return;
      if (z.aktiv && ev.cancelable) ev.preventDefault();
      fingerZugEnde(ev.type === 'touchend');
    };
    const opt = { capture: true, passive: false } as const;
    window.addEventListener('touchmove', bewegt, opt);
    window.addEventListener('touchend', los, opt);
    window.addEventListener('touchcancel', los, opt);
    const weg = () => {
      window.removeEventListener('touchmove', bewegt, opt);
      window.removeEventListener('touchend', los, opt);
      window.removeEventListener('touchcancel', los, opt);
    };
    const start = { x: t.clientX, y: t.clientY };
    fingerZug.current = { finger: t.identifier, nodeId, start, jetzt: start, griff: null, aktiv: false, uhr: 0, rand: 0, kachel, knoten, weg };
    fingerZug.current.uhr = window.setTimeout(() => {
      const z = fingerZug.current;
      const node = z && rfNodesRef.current.find((n) => n.id === z.nodeId);
      const p = z && fingerFlaeche(z.start);
      if (!z || !node || !p) return;
      z.aktiv = true;
      z.griff = { x: p.x - node.position.x, y: p.y - node.position.y };
      kachelZugBeginnt(node, performance.now());
      setRfNodes((nds) => nds.map((n) => (n.id === node.id ? { ...n, dragging: true, className: 'dragging' } : n)));
      try { navigator.vibrate?.(8); } catch { /* nicht überall erlaubt */ }
      // Am Rand der Fläche rollt die Ansicht mit, solange der Finger dort steht
      z.rand = window.setInterval(() => {
        const zz = fingerZug.current;
        const kasten = flaeche.current?.getBoundingClientRect();
        if (!zz?.aktiv || !kasten) return;
        const schritt = (a: number, lo: number, hi: number) => (a < lo + FINGER_RAND ? 1 : a > hi - FINGER_RAND ? -1 : 0) * 10;
        const sx = schritt(zz.jetzt.x, kasten.left, kasten.right);
        const sy = schritt(zz.jetzt.y, kasten.top, kasten.bottom);
        if (!sx && !sy) return;
        const v = getViewport();
        void setViewport({ x: v.x + sx, y: v.y + sy, zoom: v.zoom });
        fingerSchieben(zz, performance.now());
      }, 30);
    }, FINGER_HALTEN_MS);
  };

  const ebenenZeiger = (e: MouseEvent | TouchEvent) => {
    const zeiger = 'changedTouches' in e ? e.changedTouches[0] : e;
    const kasten = flaeche.current?.getBoundingClientRect();
    if (!zeiger || !kasten || e.type === 'touchcancel') return null;
    const { clientX, clientY } = zeiger;
    const { x, y, zoom } = getViewport();
    return {
      punkt: { x: (inLayout(clientX - kasten.left) - x) / zoom, y: (inLayout(clientY - kasten.top) - y) / zoom },
      innen: clientX >= kasten.left && clientX <= kasten.right && clientY >= kasten.top && clientY <= kasten.bottom,
    };
  };

  /** M561: Einfügeziele bleiben am Layout verankert, während der gezogene Block mit seinem Inhalt folgt. */
  const zielFuerEbene = (p: Pt, zug: EbenenZug): EbenenZiel | null => {

    if (zug.art === 'ovSpace') {
      const rest = spaceRects.filter((r) => `s-${r.id}` !== zug.id);
      const letztes = rest.at(-1);
      if (!letztes || p.x < -GAP || p.x > breite + GAP) return null;
      const naechstes = rest.find((r) => p.y < r.y + r.h / 2);
      return { davor: naechstes?.id, marke: einfuegeMarke(naechstes ?? letztes, false, !naechstes) };
    }

    const bereich = spaceRects.find((r) => liegtIn(p, r));
    if (!bereich) return null;
    const projekte = projectRects.filter((r) => r.spaceId === bereich.id);
    const getroffen = projekte.find((r) => liegtIn(p, r));
    if (getroffen && `p-${getroffen.id}` === zug.id) return null;
    const andereProjekte = projekte.filter((r) => `p-${r.id}` !== zug.id);
    if (getroffen) {
      const danach = schmal ? p.y > getroffen.y + getroffen.h / 2 : p.x > getroffen.x + getroffen.w / 2;
      return {
        spaceId: bereich.id,
        davor: danach ? andereProjekte[andereProjekte.indexOf(getroffen) + 1]?.id : getroffen.id,
        marke: einfuegeMarke(getroffen, !schmal, danach),
      };
    }
    const spaeter = p.y >= bereich.y + SPACE_HEAD && andereProjekte.find((r) => schmal
      ? p.y >= r.y - GAP && p.y < r.y
      : p.x >= r.x - GAP && p.x < r.x && p.y >= r.y && p.y <= r.y + r.h);
    if (spaeter) return { spaceId: bereich.id, davor: spaeter.id, marke: einfuegeMarke(spaeter, !schmal, false) };
    return { spaceId: bereich.id, marke: { left: bereich.x, top: bereich.y, width: bereich.w, height: bereich.h }, innen: true };
  };


  return (
    <div
      ref={flaeche}
      className={`board-wrap ov-canvas${schmal ? ' schmal' : ''}${weich ? ' ov-weich' : ''}${vorschau ? ' ov-zieht' : ''}`}
      onTouchStartCapture={(e) => {
        fingerAufsetzen(e);   // M602: Kachel halten und ziehen
        // Zweiter Finger dreht den Zug in die Pinch-Geste. React Flow bricht dann ohne onNodeDragStop ab.
        if (e.touches.length < 2) return;
        // M602: … auch bei einer Kachel, die React Flow zog — sie blieb sonst als `ziehe` hängen und schwebte
        // beim nächsten Neu-Layout weiter an der alten Fingerstelle (gehoben, mitten über einem Projekt).
        kachelZugAbbrechen();
        if (!ebenenZug.current) return;
        ebenenZug.current = null;
        setEbenenZiel(null);
        setTick((t) => t + 1);
      }}
    >
      {raum > 0 && <ReactFlow
        key={structureKey /* nach Drag/Strukturänderung sauber neu einrasten + fitView */}
        nodes={rfNodes}
        onNodesChange={(ch) => setRfNodes((nds) => applyNodeChanges(ch, nds))}
        edges={edges}
        nodeTypes={nodeTypes}
        /* M619: Nicht mehr „alles ins Bild" (fitView), sondern lesbar: Die Breite gibt die Größe vor. Passt alles auch in
           die Höhe, steht es mittig wie bisher; sonst beginnt es oben, und Mausrad oder Finger rollen nach unten. */
        onInit={(rf) => {
          const el = flaeche.current;
          if (!el || !breite) return;
          const kasten = el.getBoundingClientRect();
          const kopf = Math.max(8, inLayout((document.querySelector('.ov-mode')?.getBoundingClientRect().bottom ?? kasten.top + 150) - kasten.top) + 10);
          const b = inLayout(kasten.width), h = inLayout(kasten.height);
          const zoom = Math.min(GROESSTE * anzeige, (b - (schmal ? 16 : 2 * RAND)) / breite);
          void rf.setViewport({ x: (b - breite * zoom) / 2, y: schmal ? kopf : Math.max(kopf, (h - hoehe * zoom) / 2), zoom });
        }}
        /* M268: Auch die Netz-Übersicht rechnet den Anzeige-Zoom aus der
           Leinwand heraus — ihre Grenzen laufen deshalb mit dem Faktor. */
        minZoom={0.08 * anzeige}
        maxZoom={1.8 * anzeige}
        panOnScroll
        zoomOnDoubleClick={false}
        nodesConnectable={false}
        deleteKeyCode={null}
        nodeDragThreshold={6}
        /* M602: Ein Klick, bei dem die Hand ein, zwei Punkte zuckt, bleibt ein Klick. Ohne das schluckte d3-drag
           jeden Klick nach der kleinsten Bewegung (Abstand 0) — die Kachel öffnete dann nicht, gezogen wurde aber
           auch nicht (erst ab 6 Punkten). */
        nodeClickDistance={6}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_, node) => {
          if (node.type === 'ovBoard') openBoard((node.data as { board: BoardDoc }).board.id);
        }}
        onNodeDragStart={(e, node) => {
          if (node.type === 'ovSpace' || node.type === 'ovProject') {
            const zeiger = ebenenZeiger(e);
            if (!zeiger) return;
            const projekte = node.type === 'ovSpace' ? (node.data as SpaceZoneData).space.projects : [(node.data as ProjectZoneData).project];
            const ids = new Set([node.id, ...projekte.flatMap((p) => [`p-${p.id}`, ...p.boardIds.map((id) => `b-${id}`)])]);
            const mit = new Map(layoutNodes.filter((n) => ids.has(n.id)).map((n) => [n.id, n]));
            ebenenZug.current = { id: node.id, art: node.type, start: zeiger.punkt, versatz: { x: 0, y: 0 }, mit };
            return;
          }
          if (node.type !== 'ovBoard') return;
          kachelZugBeginnt(node, e.timeStamp);
        }}
        onNodeDrag={(e, node) => {
          const ebene = ebenenZug.current;
          if (ebene?.id === node.id) {
            const zeiger = ebenenZeiger(e);
            if (!zeiger) return;
            const p = zeiger.punkt;
            ebene.versatz = { x: p.x - ebene.start.x, y: p.y - ebene.start.y };
            setRfNodes((nds) => nds.map((n) => ebeneMitziehen(n, ebene)));
            setEbenenZiel(zeiger.innen ? zielFuerEbene(p, ebene) : null);
            return;
          }
          kachelZugSchritt(node, e.timeStamp);
        }}
        onNodeDragStop={(e, node) => {
          const ebene = ebenenZug.current;
          if (ebene?.id === node.id) {
            const zeiger = ebenenZeiger(e);
            const ziel = zeiger?.innen ? zielFuerEbene(zeiger.punkt, ebene) : null;
            ebenenZug.current = null;
            setEbenenZiel(null);
            if (ziel) {
              if (ebene.art === 'ovSpace') moveSpace((node.data as SpaceZoneData).space.id, ziel.davor);
              else if (ziel.spaceId) moveProject((node.data as ProjectZoneData).project.id, ziel.spaceId, ziel.davor);
            }
            setTick((t) => t + 1);
            return;
          }
          kachelZugEndet(node);
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} />
        {ebenenZiel && <ViewportPortal>
          <div className={`ovc-ebenen-ablage${ebenenZiel.innen ? ' innen' : ''}`} style={ebenenZiel.marke} aria-hidden="true" />
        </ViewportPortal>}
      </ReactFlow>}
      {/* M312: „+ Neuer Bereich" schwebte hier als eigener Knopf — Anlegen geht
          jetzt überall gleich über ＋ Neu am Fuß der Navigation. */}
    </div>
  );
}

/* ---------- Graph-Ansicht (Obsidian-Netz): Boards als Knoten, Portale & Wikilinks als Kanten ---------- */

const GRAPH_W = 1100, GRAPH_H = 640;

/**
 * M223: Gelände-Geometrie aus den AKTUELLEN Positionen.
 *
 * Bewusst als freie Funktion, nicht im Render: Die Hüllen müssen zweimal
 * gerechnet werden — einmal beim Rendern (Topologie ändert sich) und einmal
 * pro Frame in der Physik-Schleife. Vorher hing die Fläche in der Luft, während
 * die Knoten schon weitergezogen waren; das Gelände „hinkte" sichtbar nach.
 */
function regionGeo(ids: string[], pad: number, at: (id: string) => Pt | undefined, fuss: (id: string) => number) {
  const pts: Pt[] = [];
  for (const id of ids) {
    const p = at(id);
    if (!p) continue;
    // M304: Nicht der Mittelpunkt zählt, sondern der Fußabdruck (Kugel,
    // Satelliten, Beschriftung): acht Punkte drumherum, so umschließt die
    // Hülle auch die Karten-Punkte, statt sie zu schneiden.
    const f = fuss(id);
    for (let k = 0; k < 8; k += 1) {
      const w = (k / 8) * Math.PI * 2;
      pts.push({ x: p.x + Math.cos(w) * f, y: p.y + Math.sin(w) * f });
    }
  }
  if (pts.length === 0) return null;
  return { d: hullPath(pts, pad), label: topAnchor(pts, pad) };
}

/** M439: RGB-Tripel als CSS-Farbe */
const rgbText = (c: [number, number, number]) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0})`;
/** M423: Kennung des Farbverlaufs eines Boards (nur Zeichen, die in einer url(#…) sicher sind) */
const verlaufId = (boardId: string) => `nt-${boardId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
/**
 * M423: Der Verlauf eines Board-Tropfens — vom eigenen Ton zu einem verwandten zweiten (um 40° gedreht), beide als
 * Pastell mit der Fläche gemischt: flach, aber farbig wie die Ideabubbles.
 */
function BoardVerlauf({ id, farbe }: { id: string; farbe: [number, number, number] }) {
  const zwei = tonDrehen(farbe, 40);
  const rgb = (c: [number, number, number]) => `rgb(${c[0] | 0} ${c[1] | 0} ${c[2] | 0})`;
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        {/* M439: kräftiger — die Blase steht jetzt mit harter Kante ohne Rand auf der leisen Farbfläche */}
        <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${rgb(farbe)} 58%, var(--surface))` }} />
        <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${rgb(zwei)} 86%, var(--surface))` }} />
      </linearGradient>
    </defs>
  );
}

/**
 * M419: Minimaler Spannbaum (Prim) über die Startlage einer Insel — die kürzesten Brücken, die alle Boards
 * verbinden. Auf der Startlage gerechnet, damit sich die Gestalt beim Ausschwingen nicht umbaut.
 */
function spannbaum(ids: string[], lage: Map<string, Pt>): [string, string][] {
  const da = ids.filter((id) => lage.has(id));
  if (da.length < 2) return [];
  const drin = new Set([da[0]]);
  const out: [string, string][] = [];
  while (drin.size < da.length) {
    let best: [string, string] | null = null; let bd = Infinity;
    for (const a of drin) {
      const A = lage.get(a)!;
      for (const b of da) {
        if (drin.has(b)) continue;
        const B = lage.get(b)!;
        const d = (A.x - B.x) ** 2 + (A.y - B.y) ** 2;
        if (d < bd) { bd = d; best = [a, b]; }
      }
    }
    if (!best) break;
    drin.add(best[1]); out.push(best);
  }
  return out;
}

/**
 * M419: Farbverläufe der Tropfen — je Bereichsfarbe ein flacher, diagonaler Pastell-Verlauf (wie die Ideabubbles).
 * Die Pastelltöne mischen sich aus der Bereichsfarbe und der Fläche (var(--surface)), passen sich also
 * hellem und dunklem Modus an.
 */
function NetzDefs() {
  return (
    <defs>
      {SPACE_ACCENTS.map((c, i) => (
        <linearGradient key={c} id={`netz-tropfen-${i}`} x1="0" y1="0" x2="1" y2="1" style={{ color: c }}>
          <stop offset="0" className="ov-tropfen-hell" />
          <stop offset="0.62" className="ov-tropfen-mitte" />
          <stop offset="1" className="ov-tropfen-rand" />
        </linearGradient>
      ))}
    </defs>
  );
}

/** Detailgrad aus dem Maßstab (M43) — an einer Stelle, damit Render und
 *  Zoom-Logik nicht auseinanderlaufen */
const lodOf = (scale: number): 0 | 1 | 2 => (scale < 0.42 ? 0 : scale <= 1.35 ? 1 : 2);
/** Gliederungs-Ebene aus der Zoomstufe (M222) */
const geoOf = (zoom: number): 'space' | 'project' | 'board' =>
  (zoom < 0.5 ? 'space' : zoom < 0.8 ? 'project' : 'board');
/**
 * M223: Bildschirmfeste Größen werden GESTUFT nachgezogen, nicht stufenlos.
 *
 * Schriftgrößen und Strichstärken sind in SVG-Einheiten angegeben und müssen
 * beim Zoomen gegengerechnet werden, damit sie auf dem Schirm gleich groß
 * bleiben. Jede Änderung eines font-size vermisst der Browser den Text neu —
 * bei 78 Beschriftungen und einem Render pro Frame ging fast die Hälfte der
 * Rechenzeit ins Layout (gemessen: 1,36 s Layout in 3 s Zoomen).
 * In Stufen von 20 % gerechnet fällt das fast vollständig weg; dazwischen
 * skaliert die Schrift höchstens um ein Fünftel mit — das sieht niemand.
 */
const sizeStep = (w: number) => Math.round(Math.log(w) / Math.log(1.2));

/** Eine Gelände-Fläche: nur die ZUGEHÖRIGKEIT, nie fertige Koordinaten */
interface RegionShape {
  key: string; kind: 'space' | 'project'; name: string; accent: string;
  ids: string[]; pad: number; spaceId: string; schlaeft: boolean;
}
/** Ein Band zwischen zwei Bereichen (M222) */
interface BundleShape { key: string; aIds: string[]; bIds: string[]; n: number; label: string }

/** Schwerpunkt einer Board-Gruppe — Ankerpunkt der Bereichs-Bänder (M222) */
function groupMid(ids: string[], at: (id: string) => Pt | undefined): Pt | null {
  let x = 0, y = 0, n = 0;
  for (const id of ids) { const p = at(id); if (p) { x += p.x; y += p.y; n += 1; } }
  return n === 0 ? null : { x: x / n, y: y / n };
}
/** Höchstens so viele Karten-Punkte je Board (M193) — darüber wird der Ring
 *  zum Knäuel und die Board-Ebene unlesbar */
const MAX_SATELLITES = 14;
/** Radius der Board-Kugel aus der Kartenzahl (SVG-Einheiten) */
const kugelRadius = (cards: number) => 14 + Math.min(26, Math.sqrt(cards) * 5);
/** Mitte der Startfläche: dort hält die Physik das Netz */
const MITTE = { x: GRAPH_W / 2, y: GRAPH_H / 2 };

/**
 * Board-Netz. Zwei Einsatzorte (M194): als Vollbild-Ansicht in der Übersicht
 * und eingebettet in die Seitenleiste. `embedded` schaltet nur die Hülle um —
 * Logik, Gesten und Ebenen sind identisch, damit beide nicht auseinanderlaufen.
 */
export function GraphView({ embedded = false }: { embedded?: boolean }) {
  const alleBoards = useBoard((s) => s.boards);
  const showArchived = useBoard((s) => s.showArchived);
  // M232: Archivierte Karten gehören auch im Netz ins Archiv (User-Report).
  // Sie blähten die Board-Kugeln auf, hingen als Satelliten daneben und
  // zogen über ihre Portale sogar Verbindungslinien — obwohl sie auf dem
  // Board selbst ausgeblendet sind. Der Archiv-Schalter im Dock gilt jetzt
  // hier genauso. Gefiltert wird EINMAL an der Quelle: So stimmen Kugelgröße,
  // Satelliten, Bänder und Suche automatisch überein.
  const boards = useMemo(() => ohneArchiv(alleBoards, showArchived), [alleBoards, showArchived]);
  /** Hover-Vorschau je Board — MEMOISIERT (M197): lief vorher pro Knoten und
   *  Physik-Frame über alle Karten (nodeToText) und ruckelte am iPhone */
  const previews = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of boards) {
      const titles = b.nodes
        .map((n) => (nodeToText(n).split('\n').find((l) => l.trim()) ?? '').slice(0, 44))
        .filter(Boolean)
        .slice(0, 4);
      const more = b.nodes.length - titles.length;
      m.set(b.id, `${b.name} · ${zahlWort(b.nodes.length, 'Karte', 'Karten')}\n${titles.map((t) => `• ${t}`).join('\n')}${more > 0 ? `\n… und ${more} weitere` : ''}`);
    }
    return m;
  }, [boards]);
  const previewOf = (boardId: string): string => previews.get(boardId) ?? '';
  const openBoard = useBoard((s) => s.openBoard);
  const focusNode = useBoard((s) => s.focusNode);
  /* M285: Auch aus dem Netz heraus wird eine Karte im selben Blatt geöffnet */
  // M193: Ebenen liegen im Store und bleiben erhalten — vorher fiel „Karten"
  // bei jedem Öffnen wieder auf „aus" zurück
  const layers = useBoard((s) => s.graphLayers);
  const setLayer = useBoard((s) => s.setGraphLayer);
  const { cards: showCards, portals: showPortals, wikis: showWikis, projectOnly } = layers;
  // M221: Gelände-Ebene — standardmäßig AN, weil sie Struktur zeigt statt sie zu verstecken
  const showRegions = layers.regionen !== false;
  const brainOffSpaces = useBoard((s) => s.brainOffSpaces);
  const toggleBrainSpace = useBoard((s) => s.toggleBrainSpace);
  const activeId = useBoard((s) => s.activeId);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;
  const spaces = useBoard((s) => s.spaces);
  const [q, setQ] = useState('');

  // M193: „Nur dieses Projekt" — bei vielen Boards ist der Gesamtgraph ein
  // Knäuel; das Projekt des aktiven Boards ist meist die gesuchte Umgebung
  const projectName = useMemo(() => {
    for (const sp of spaces) for (const p of sp.projects) if (p.boardIds.includes(activeId)) return `${sp.name} › ${p.name}`;
    return null;
  }, [spaces, activeId]);
  const scoped = useMemo(() => {
    if (!projectOnly) return boards;
    for (const sp of spaces) {
      for (const p of sp.projects) {
        if (p.boardIds.includes(activeId)) return boards.filter((b) => p.boardIds.includes(b.id));
      }
    }
    return boards;
  }, [projectOnly, boards, spaces, activeId]);

  /**
   * M304: Die Startlage kennt die Gliederung. Vorher lagen die Boards auf
   * einem Kreis in Speicher-Reihenfolge, und Wikilinks quer über Bereiche
   * zogen ein Urlaubs-Board mitten in die Arbeit; die Bereichs-Hüllen lagen
   * als lange Sicheln übereinander. Jetzt baut netzStartlage Inseln (Boards
   * im Ring ums Projekt, Projekte im Ring um den Bereich) und lässt dieselbe
   * Physik wie die Live-Schleife ausschwingen. Der Fußabdruck eines Boards
   * (Kugel, Satelliten, Beschriftung) bestimmt den Abstand: nichts liegt
   * übereinander, mit oder ohne Karten-Ebene.
   */
  const gliederung = useMemo(() => gliederungAus(spaces, scoped.map((b) => b.id)), [spaces, scoped]);
  /** M419: Welcher Bereich färbt den Tropfen eines Boards (Index in SPACE_ACCENTS) */
  const farbIndex = useMemo(() => {
    const m = new Map<string, number>();
    spaces.forEach((sp, si) => { for (const p of sp.projects) for (const id of p.boardIds) m.set(id, si % SPACE_ACCENTS.length); });
    return m;
  }, [spaces]);
  const { nodes, links: realLinks, pos: seedPos, fuss } = useMemo(() => {
    const g = boardGraph(scoped);
    const fussVon = new Map(g.nodes.map((n) => [n.id, kugelRadius(n.cards) + (showCards ? 44 : 30)]));
    const fuss = (id: string) => fussVon.get(id) ?? 40;
    return { ...g, fuss, pos: netzStartlage(g.nodes.map((n) => n.id), g.links, gliederung, { fuss, mitte: MITTE }) };
  }, [scoped, gliederung, showCards]);

  // ---------- M205: Synapsen — was das Gehirn zu verknüpfen vorschlägt ----------
  const brainOn = useBoard((s) => s.brain.on);
  const rejectedLinks = useBoard((s) => s.rejectedLinks);
  const rejectLink = useBoard((s) => s.rejectLink);
  const showSuggest = (layers.vorschlaege ?? true) && brainOn;
  const [suggestions, setSuggestions] = useState<LinkSuggestion[]>([]);
  useEffect(() => {
    if (!showSuggest) { setSuggestions([]); return; }
    let gone = false;
    const load = () => {
      const inScope = new Set(scoped.map((b) => b.id));
      const existing = new Set(realLinks.map((l) => [l.a, l.b].sort().join('|')));
      suggestBoardLinks(existing, new Set(rejectedLinks), 8)
        .then((s) => { if (!gone) setSuggestions(s.filter((x) => inScope.has(x.a) && inScope.has(x.b))); })
        .catch(() => { if (!gone) setSuggestions([]); });
    };
    const t = setTimeout(load, 900);
    window.addEventListener('pixinotes:brain', load);
    return () => { gone = true; clearTimeout(t); window.removeEventListener('pixinotes:brain', load); };
  }, [showSuggest, scoped, realLinks, rejectedLinks]);

  // Vorschläge sind Kanten wie andere auch — nur gestrichelt und annehmbar
  const links = useMemo<GraphLink[]>(
    () => [...realLinks, ...suggestions.map((s) => ({ a: s.a, b: s.b, kind: 'vorschlag' as const, score: s.score }))],
    [realLinks, suggestions],
  );

  // ---------- M195: Lebendige Physik (Obsidian-Gefühl) ----------
  // Kräfte: Abstoßung zwischen allen Boards, Federn entlang der Verbindungen,
  // sanfte Mitte-Gravitation — und CLUSTERUNG: Boards desselben Projekts
  // ziehen sich zu ihrem Schwerpunkt, so sortiert sich die Struktur von
  // selbst in Themen-Inseln. Läuft mit abklingender Energie (kein Dauerlauf,
  // schont den Akku) und heizt bei Drag/Datenänderung wieder auf.
  // M304 hatte sie abgeschaltet (Leitplanke „ruhige Fläche"); M307 schaltet
  // sie auf Wunsch wieder an: Ohne Physik lässt sich kein Board ziehen, und
  // das Ziehen ist der halbe Reiz des Netzes. Ruhig bleibt es trotzdem —
  // die Startlage ist ausgeschwungen, die Schleife federt nur nach.
  const physicsOn = layers.physik ?? true;
  const simPos = useRef(new Map<string, { x: number; y: number; vx: number; vy: number; fx?: number; fy?: number }>());
  const alpha = useRef(1);
  // M203: Positionen laufen IMPERATIV in den DOM (transform-/Linien-Attribute)
  // statt über einen setState-Puls pro Frame. Der React-Reconcile über das
  // komplette SVG (alle Knoten, Satelliten, Kanten — jede Sekunde 60–120×)
  // war der Haupt-Ruckler beim Drag, auch auf starken Rechnern. React rendert
  // jetzt nur noch die TOPOLOGIE (Datenänderung, Ebenen, Zoomstufe).
  const nodeEls = useRef(new Map<string, SVGGElement>());
  const satEls = useRef(new Map<string, SVGGElement>());
  const linkEls = useRef(new Map<number, SVGLineElement>());
  /** M439: die Farbverläufe der Verbindungen (vom Ton des einen Boards zum Ton des anderen) ziehen mit */
  const linkVerlaufEls = useRef(new Map<number, SVGLinearGradientElement>());
  // M223: Auch Gelände und Bänder werden pro Frame imperativ nachgezogen
  const regionEls = useRef(new Map<string, SVGPathElement>());
  /** M423: die Tropfen-Flächen (Bereiche und Projekte) — Canvas auf der Netz-Ebene, gemalt von lib/netzTropfen */
  const raumFlaeche = useRef<HTMLCanvasElement | null>(null);
  const projektFlaeche = useRef<HTMLCanvasElement | null>(null);
  /** Neu malen mit den Lagen, die `at` liefert — die Frame-Schleife und der Render rufen es auf */
  const tropfenNeu = useRef<(at: (id: string) => Pt | undefined, wie?: { bewegt?: boolean; ohneRaum?: boolean }) => void>(() => {});
  const regionTextEls = useRef(new Map<string, SVGTextElement>());
  const bundleEls = useRef(new Map<string, SVGLineElement>());
  const bundleTextEls = useRef(new Map<string, SVGTextElement>());
  /** Breite des Netzes samt Hüllen (M304): Bezug für Zoomstufe und -grenze */
  const netzBreiteRef = useRef(GRAPH_W);

  // Seed/Sync: neue Boards bekommen ihren Layout-Platz, verschwundene fliegen raus
  useEffect(() => {
    const m = simPos.current;
    for (const [id, p] of seedPos) {
      if (!m.has(id)) m.set(id, { x: p.x, y: p.y, vx: 0, vy: 0 });
    }
    for (const id of [...m.keys()]) if (!seedPos.has(id)) m.delete(id);
    alpha.current = 0.3; // M304: schon ausgeschwungen — nur nachfedern, nicht neu aufheizen
    wake();              // M223: Schleife anwerfen, falls sie gerade ruht
  }, [seedPos]);

  /**
   * M223: Die Schleife LÄUFT NICHT MEHR EWIG.
   *
   * Vorher stand am Ende jedes Frames ein unbedingtes requestAnimationFrame —
   * auch wenn längst nichts mehr schwang. Der Hauptthread wurde damit 60-mal
   * pro Sekunde geweckt, ohne etwas zu tun: auf dem Handy spürbar als Wärme
   * und leerer Akku. Jetzt hält die Schleife an, sobald das Netz ruht, und
   * `wake()` startet sie wieder — beim Ziehen, bei Datenänderungen, beim
   * „neu ausschwingen".
   */
  const wakeRef = useRef<() => void>(() => {});
  /** Aktueller Maßstab (Bildschirm-px je SVG-Einheit) für die Frame-Schleife */
  const scaleRef = useRef(1);
  const wake = () => wakeRef.current();
  const regionsRef = useRef<RegionShape[]>([]);
  const bundlesRef = useRef<BundleShape[]>([]);

  useEffect(() => {
    if (!physicsOn) return;
    let raf = 0;
    let frame = 0;
    const step = () => {
      raf = 0;
      const m = simPos.current;
      const a = alpha.current;
      frame += 1;
      if (a > 0.005) {
        // M304: EIN Schritt für Startlage und Live-Schleife — Abstoßung,
        // Federn nach Verwandtschaft, Schwerkraft zu Projekt und Bereich,
        // Kollision der Fußabdrücke, Abstand der Inseln (src/lib/netzLayout.ts)
        netzSchritt(m, links, gliederung, { fuss, mitte: MITTE }, a);
        alpha.current = a * 0.985;   // Energie klingt ab → Ruhe statt Dauerzappeln
        if (followActive.current) {
          const ap = m.get(activeIdRef.current);
          // M223: NICHT über setVb — das war ein voller React-Durchlauf PRO
          // FRAME (gemessen: 60 Renders/s im Leerlauf) und hat den ganzen
          // imperativen Frame-Pfad von M203 wieder zunichtegemacht.
          if (ap) {
            const v = vbRef.current;
            applyVb({ ...v, x: ap.x - v.w / 2, y: ap.y - v.h / 2 });
          }
        }
        // Frame direkt in den DOM schreiben — kein React-Render (M203)
        for (const [id, el] of nodeEls.current) {
          const p = m.get(id);
          if (p) el.setAttribute('transform', `translate(${p.x} ${p.y})`);
        }
        for (const [id, el] of satEls.current) {
          const p = m.get(id);
          if (p) el.setAttribute('transform', `translate(${p.x} ${p.y})`);
        }
        // M423: die Tropfen-Flächen ziehen mit — jedes dritte Bild in halber Auflösung (weiche Formen), der helle
        // Kontinent der Bereiche nur jedes sechste; in Ruhe einmal scharf (unten)
        if (frame % 3 === 0) tropfenNeu.current((id) => m.get(id), { bewegt: true, ohneRaum: frame % 6 !== 0 });
        for (const [i, el] of linkEls.current) {
          const l = links[i];
          if (!l) continue;
          const A = m.get(l.a), B = m.get(l.b);
          if (!A || !B) continue;
          el.setAttribute('x1', String(A.x)); el.setAttribute('y1', String(A.y));
          el.setAttribute('x2', String(B.x)); el.setAttribute('y2', String(B.y));
          const v = linkVerlaufEls.current.get(i);
          if (v) { v.setAttribute('x1', String(A.x)); v.setAttribute('y1', String(A.y)); v.setAttribute('x2', String(B.x)); v.setAttribute('y2', String(B.y)); }
        }
        // M223: Gelände und Bänder ziehen mit. Die Hüllen kosten mehr als ein
        // transform (konvexe Hülle + Kurve + Zeichenkette), darum nur jeden
        // zweiten Frame — bei 60 Hz sieht das kein Mensch, halbiert aber die
        // Rechenlast auf schwachen Geräten.
        if (frame % 2 === 0) {
          const at = (id: string) => m.get(id);
          for (const rg of regionsRef.current) {
            const path = regionEls.current.get(rg.key);
            const label = regionTextEls.current.get(rg.key);
            if (!path && !label) continue;
            const geo = regionGeo(rg.ids, rg.pad, at, fuss);
            if (!geo) continue;
            path?.setAttribute('d', geo.d);
            if (label) { label.setAttribute('x', String(geo.label.x)); label.setAttribute('y', String(geo.label.y)); }
          }
          for (const bd of bundlesRef.current) {
            const line = bundleEls.current.get(bd.key);
            const label = bundleTextEls.current.get(bd.key);
            if (!line && !label) continue;
            const A = groupMid(bd.aIds, at);
            const B = groupMid(bd.bIds, at);
            if (!A || !B) continue;
            if (line) {
              line.setAttribute('x1', String(A.x)); line.setAttribute('y1', String(A.y));
              line.setAttribute('x2', String(B.x)); line.setAttribute('y2', String(B.y));
            }
            if (label) {
              label.setAttribute('x', String((A.x + B.x) / 2));
              label.setAttribute('y', String((A.y + B.y) / 2 - 9 / scaleRef.current));
            }
          }
        }
        // M203: Solange sich das Netz bewegt, pausiert das Glas der Seiten-
        // leiste — backdrop-filter erzwingt sonst pro Frame einen teuren
        // Repaint der verwischten Fläche (ruckelte selbst auf Gaming-GPUs)
        svgRef.current?.closest('.sidepanel')?.classList.add('graph-motion');
        raf = requestAnimationFrame(step);
      } else {
        // Ruhe: Schleife anhalten statt weiterzulaufen (M223)
        tropfenNeu.current((id) => m.get(id));   // M423: die letzte Lage genau
        svgRef.current?.closest('.sidepanel')?.classList.remove('graph-motion');
      }
    };
    wakeRef.current = () => { if (!raf) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => {
      wakeRef.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      svgRef.current?.closest('.sidepanel')?.classList.remove('graph-motion');
    };
  }, [physicsOn, links, gliederung, fuss]);

  /**
   * Effektive Positionen: mit Physik die Simulation, ohne das statische Layout.
   *
   * M223: BEWUSST ohne useMemo. Die Simulation läuft außerhalb von React; eine
   * Memo hätte nach dem Ausschwingen alte Koordinaten festgehalten, und der
   * nächste beliebige Render (Ebene umschalten, tippen) hätte alle Knoten an
   * ihre Startplätze zurückspringen lassen. Die Kopie kostet bei Board-Zahlen
   * dieser Größenordnung nichts — Renders sind jetzt selten.
   */
  const pos = (() => {
    if (!physicsOn) return seedPos;
    const out = new Map<string, { x: number; y: number }>();
    for (const [id, p] of simPos.current) out.set(id, { x: p.x, y: p.y });
    // Fallback fürs allererste Rendern (Sim noch nicht geseedet)
    for (const [id, p] of seedPos) if (!out.has(id)) out.set(id, p);
    return out;
  })();
  /** M304: Umriss des Netzes selbst. Die Inseln brauchen mehr Platz als die
   *  Startfläche, und „Alles einpassen" soll alles zeigen, nicht 1100 × 640. */
  const ganzesNetz = () => netzGrenzen(physicsOn ? simPos.current : seedPos, fuss) ?? { x: 0, y: 0, w: GRAPH_W, h: GRAPH_H };
  netzBreiteRef.current = Math.max(GRAPH_W, ganzesNetz().w);

  /**
   * M221: Die Gliederung als Gelände.
   *
   * Bereiche und Projekte werden nicht zu weiteren Knoten, sondern zu weichen
   * Flächen UNTER den Board-Knoten. Struktur gehört in den Hintergrund, sonst
   * kämpfen drei Knotenarten um dieselbe Aufmerksamkeit.
   *
   * Ein abgeschaltetes Sub-Brain (M220) wird dabei zur ausgegrauten Region —
   * der Zustand wird räumlich begreifbar, statt in einer Einstellungsliste zu
   * verschwinden, und lässt sich hier direkt umschalten.
   */
  // M223: Die Memo hält nur noch WELCHE Boards zu welcher Fläche gehören —
  // die Geometrie entsteht daraus beim Rendern UND in der Frame-Schleife.
  // Vorher hing sie an `pos` und wurde damit bei jedem Render neu gerechnet,
  // obwohl sich die Gliederung nur bei Strukturänderungen ändert.
  const regions = useMemo<RegionShape[]>(() => {
    if (!showRegions) return [];
    const out: RegionShape[] = [];
    spaces.forEach((sp, si) => {
      const accent = SPACE_ACCENTS[si % SPACE_ACCENTS.length];
      const schlaeft = brainOn && brainOffSpaces.includes(sp.id);
      const alle: string[] = [];
      for (const proj of sp.projects) {
        const ids = proj.boardIds.filter((id) => seedPos.has(id));
        if (ids.length === 0) continue;
        alle.push(...ids);
        // Projekt-Hüllen nur, wenn der Bereich mehr als eines hat — sonst
        // läge dieselbe Fläche doppelt übereinander
        if (sp.projects.length > 1) {
          out.push({ key: `p-${proj.id}`, kind: 'project', name: proj.name, accent, ids, pad: HUELLE_PROJEKT, spaceId: sp.id, schlaeft });
        }
      }
      if (alle.length === 0) return;
      out.push({ key: `s-${sp.id}`, kind: 'space', name: sp.name, accent, ids: alle, pad: HUELLE_BEREICH, spaceId: sp.id, schlaeft });
    });
    // Bereichs-Flächen zuerst zeichnen, Projekte darüber
    return out.sort((a, b) => (a.kind === 'space' ? -1 : 1) - (b.kind === 'space' ? -1 : 1));
  }, [spaces, seedPos, showRegions, brainOn, brainOffSpaces]);

  /**
   * M222: Verbindungen zwischen Bereichen als BAND statt als fünfzig Fäden.
   *
   * Zwischen zwei gut verzahnten Bereichen laufen schnell Dutzende Portale und
   * Wikilinks. Einzeln gezeichnet ergeben sie Rauschen; gebündelt ergeben sie
   * eine Aussage: „Zwischen Bauleitplanung und Rechtsamt läuft viel." Die
   * Stärke des Bands zeigt, wie viel — die Beschriftung sagt es genau.
   */
  const bundles = useMemo<BundleShape[]>(() => {
    if (!showRegions) return [];
    const spaceOf = new Map<string, string>();
    for (const sp of spaces) for (const p of sp.projects) for (const id of p.boardIds) spaceOf.set(id, sp.id);
    const zaehler = new Map<string, number>();
    for (const l of links) {
      if (l.kind === 'vorschlag') continue; // Vorschläge sind keine echten Wege
      const a = spaceOf.get(l.a);
      const b = spaceOf.get(l.b);
      if (!a || !b || a === b) continue;    // innerhalb eines Bereichs: kein Band
      const key = [a, b].sort().join('|');
      zaehler.set(key, (zaehler.get(key) ?? 0) + 1);
    }
    // Wie bei den Hüllen: nur die ZUGEHÖRIGKEIT merken, die Mittelpunkte
    // rechnet die Frame-Schleife — sonst klebten die Bänder an alten Orten
    const boardsOf = new Map<string, string[]>();
    for (const sp of spaces) {
      const ids = sp.projects.flatMap((p) => p.boardIds).filter((id) => seedPos.has(id));
      if (ids.length > 0) boardsOf.set(sp.id, ids);
    }
    const namen = new Map(spaces.map((sp) => [sp.id, sp.name]));
    return [...zaehler.entries()].flatMap(([key, n]) => {
      const [a, b] = key.split('|');
      const ia = boardsOf.get(a);
      const ib = boardsOf.get(b);
      if (!ia || !ib) return [];
      return [{ key, aIds: ia, bIds: ib, n, label: `${namen.get(a)} ↔ ${namen.get(b)}: ${n}` }];
    });
  }, [links, spaces, seedPos, showRegions]);

  // Die Frame-Schleife liest beides über Refs — so bleibt sie unabhängig
  // davon, wann React zuletzt gerendert hat (M223)
  regionsRef.current = regions;
  bundlesRef.current = bundles;
  /**
   * M423: Gliederung der Tropfen-Flächen — je Bereich ein heller Kontinent, je Projekt ein dichterer Tropfen. Farben:
   * Jedes Projekt bekommt einen eigenen Ton innerhalb der Bereichsfarbe, jedes Board eine leichte Abweichung davon;
   * wo Boards zusammenfließen, laufen die Töne ineinander (wie bei den Ideabubbles). Brücken (Spannbaum über die
   * Startlage) geben Boards, die weiter auseinander liegen, einen organischen Hals.
   */
  const tropfenPlan = useMemo(() => {
    const raeume: { ids: string[]; farbe: [number, number, number]; bruecken: [string, string][] }[] = [];
    const projekte: { ids: string[]; bruecken: [string, string][] }[] = [];
    const boardFarbe = new Map<string, [number, number, number]>();
    if (!showRegions) return { raeume, projekte, boardFarbe };
    const DREH = [0, 34, -30, 62, -58, 90];
    spaces.forEach((sp, si) => {
      const schlaeft = brainOn && brainOffSpaces.includes(sp.id);
      const grund = schlaeft ? ([150, 152, 160] as [number, number, number]) : hexRgb(SPACE_ACCENTS[si % SPACE_ACCENTS.length]);
      const alle: string[] = [];
      sp.projects.forEach((proj, pi) => {
        const ids = proj.boardIds.filter((id) => seedPos.has(id));
        if (!ids.length) return;
        alle.push(...ids);
        const pf = schlaeft ? grund : tonDrehen(grund, DREH[pi % DREH.length]);
        for (const id of ids) {
          // je Board eine leichte, feste Abweichung (aus der Kennung) — Verläufe statt einer Fläche in einem Ton
          let hsh = 0; for (let i = 0; i < id.length; i++) hsh = (hsh * 31 + id.charCodeAt(i)) | 0;
          boardFarbe.set(id, schlaeft ? grund : tonDrehen(pf, ((hsh % 53) + 53) % 53 - 26, (((hsh >> 5) % 11) - 5) / 100));
        }
        projekte.push({ ids, bruecken: spannbaum(ids, seedPos) });
      });
      if (alle.length) raeume.push({ ids: alle, farbe: grund, bruecken: spannbaum(alle, seedPos) });
    });
    return { raeume, projekte, boardFarbe };
  }, [spaces, seedPos, showRegions, brainOn, brainOffSpaces]);
  /** M439: der Ton eines Boards (aus dem Tropfen-Plan, sonst die Farbe seines Bereichs) */
  const boardRgb = (id: string): [number, number, number] => tropfenPlan.boardFarbe.get(id) ?? hexRgb(SPACE_ACCENTS[(farbIndex.get(id) ?? 0) % SPACE_ACCENTS.length]);
  tropfenNeu.current = (at, wie = {}) => {
    const plan = tropfenPlan;
    // M439: in Ruhe feiner gerechnet — die Kante der Farbfläche soll klar sein, nicht neblig
    const maxSeite = wie.bewegt ? 720 : 1400;
    const lege = (cv: HTMLCanvasElement | null, kreise: TropfenKreis[], br: TropfenBruecke[], weich: number, kontur: number) => {
      if (!cv) return;
      // M439: Der Weichzeichner formt nur die Farbfläche (runde Hälse) — geschnitten wird steil, die Kante ist
      // anderthalb Punkte breit statt eines Nebelsaums
      const b = tropfenMalen(cv, kreise, br, { weich, kontur, maxSeite, steil: wie.bewegt ? 12 : 16 });
      if (!b) { cv.style.display = 'none'; return; }
      cv.style.display = '';
      cv.style.transform = `translate(${b.x}px, ${b.y}px)`;
      cv.style.width = `${b.w}px`; cv.style.height = `${b.h}px`;
      cv.dataset.gemalt = String(Number(cv.dataset.gemalt ?? 0) + 1);
    };
    const kr: TropfenKreis[] = []; const br: TropfenBruecke[] = [];
    if (!wie.ohneRaum) for (const r of plan.raeume) {
      for (const id of r.ids) { const p = at(id); if (p) kr.push({ x: p.x, y: p.y, r: fuss(id) + HUELLE_BEREICH * 0.55, farbe: r.farbe }); }
      for (const [a, b] of r.bruecken) { const A = at(a), B = at(b); if (A && B) br.push({ x1: A.x, y1: A.y, x2: B.x, y2: B.y, breite: 2 * (Math.min(fuss(a), fuss(b)) + HUELLE_BEREICH * 0.55) * 0.55, farbe: r.farbe }); }
    }
    if (!wie.ohneRaum) lege(raumFlaeche.current, kr, br, 22, 0);
    const kp: TropfenKreis[] = []; const bp: TropfenBruecke[] = [];
    for (const pr of plan.projekte) {
      for (const id of pr.ids) { const p = at(id); const f = plan.boardFarbe.get(id); if (p && f) kp.push({ x: p.x, y: p.y, r: fuss(id) + HUELLE_PROJEKT * 0.2, farbe: f }); }
      for (const [a, b] of pr.bruecken) {
        const A = at(a), B = at(b); const fa = plan.boardFarbe.get(a), fb = plan.boardFarbe.get(b);
        if (A && B && fa && fb) bp.push({ x1: A.x, y1: A.y, x2: B.x, y2: B.y, breite: 2 * Math.min(fuss(a), fuss(b)) * 0.5, farbe: [(fa[0] + fb[0]) / 2, (fa[1] + fb[1]) / 2, (fa[2] + fb[2]) / 2] });
      }
    }
    lege(projektFlaeche.current, kp, bp, 13, 0);
  };
  // Erstes Bild und jede Änderung der Gliederung (Boards, Projekte, Ebenen) — nicht beim reinen Zoomen
  useEffect(() => {
    tropfenNeu.current((id) => (physicsOn ? simPos.current.get(id) ?? seedPos.get(id) : seedPos.get(id)));
  }, [tropfenPlan, physicsOn, seedPos, fuss]);

  // ---------- M195: Knoten ziehen (stupst die Nachbarn physikalisch an) ----------
  const dragNode = useRef<string | null>(null);
  const dragMoved = useRef(false);
  /**
   * M223: Die Maße des SVG werden HÖCHSTENS EINMAL PRO FRAME gemessen.
   *
   * getBoundingClientRect ist ein erzwungenes Layout. Bei jedem Zeiger- oder
   * Rad-Ereignis gemessen — und dazwischen die viewBox geschrieben — entsteht
   * das klassische Layout-Thrashing: Lesen erzwingt, was das Schreiben gerade
   * ungültig gemacht hat. Bei 250 Ereignissen pro Sekunde war das der teuerste
   * Posten der ganzen Ansicht.
   */
  const rectCache = useRef<DOMRect | null>(null);
  const rectStale = useRef(true);
  const svgRect = (): DOMRect | null => {
    const el = svgRef.current;
    if (!el) return null;
    if (rectStale.current || !rectCache.current) {
      rectCache.current = el.getBoundingClientRect();
      rectStale.current = false;
    }
    return rectCache.current;
  };
  /** Neu vermessen, wenn sich die Lage GEÄNDERT haben kann — nicht pro Frame:
   *  Größenwechsel, Scrollen und der Beginn einer neuen Geste. */
  const rectVeraltet = () => { rectStale.current = true; };
  useEffect(() => {
    window.addEventListener('scroll', rectVeraltet, true);
    window.addEventListener('resize', rectVeraltet);
    return () => {
      window.removeEventListener('scroll', rectVeraltet, true);
      window.removeEventListener('resize', rectVeraltet);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Bildschirm → Graph-Koordinaten (berücksichtigt viewBox + meet-Zentrierung) */
  const toGraph = (cx: number, cy: number) => {
    const rect = svgRect();
    if (!rect) return { x: 0, y: 0 };
    const v = vbRef.current;
    const scale = Math.min(rect.width / v.w, rect.height / v.h);
    const ox = (rect.width - v.w * scale) / 2;
    const oy = (rect.height - v.h * scale) / 2;
    return { x: v.x + (cx - rect.left - ox) / scale, y: v.y + (cy - rect.top - oy) / scale };
  };
  // M197: Der Drag läuft über die SVG-WURZEL, nicht übers winzige g-Element.
  // setPointerCapture auf SVG-Kindern ist in iOS-Safari unzuverlässig — sobald
  // der Finger die Bubble verließ, kamen keine pointermove mehr an: Der Knoten
  // blieb stehen und sprang erst beim Loslassen ans Ziel (User-Report iPhone).
  const dragStart = useRef({ x: 0, y: 0 });
  const onNodeDown = (id: string) => (e: React.PointerEvent) => {
    // M234: Gedrückt halten öffnet das Knoten-Menü — mit Finger UND mit Maus.
    // Vorher gab es dafür nur den Rechtsklick bzw. das vom Browser aus einem
    // langen Tipp erzeugte contextmenu-Ereignis. Das ist keine verlässliche
    // Grundlage: Ob und wann ein Browser aus einem Langdruck ein contextmenu
    // macht, ist Geschmackssache des Herstellers, und am Notebook-Trackpad
    // ist der Rechtsklick für viele gar keine geläufige Geste (User-Report:
    // „funktioniert nur am Touchscreen"). Der Langdruck gehört ohnehin
    // niemandem: Ziehen beginnt erst ab 7 px, ein Tipp zählt erst beim
    // Loslassen — halten ohne Bewegung war bis hierher tote Zeit.
    langdruckStart(id, e);
    if (!physicsOn) return;
    rectVeraltet();   // neue Geste → einmal frisch vermessen (M223)
    // Nur Haupttaste/Finger: Der Rechtsklick gehört dem Kontextmenü — sonst
    // würde sein pointerup als „Tipp" gewertet und öffnete das Board (M197)
    if (e.button !== 0) return;
    e.stopPropagation();
    dragNode.current = id;
    dragMoved.current = false;
    dragStart.current = { x: e.clientX, y: e.clientY };
    try { svgRef.current?.setPointerCapture(e.pointerId); } catch { /* synthetische Pointer */ }
  };
  /** Wird vom SVG-Move-Handler gerufen, solange ein Knoten am Finger hängt */
  const moveDraggedNode = (e: React.PointerEvent) => {
    const id = dragNode.current;
    if (!id) return;
    const p = simPos.current.get(id);
    if (!p) return;
    // Finger zittern: Erst ab ~7px ist es ein Drag, davor bleibt es ein Tipp —
    // sonst würde auf Touch NIE ein Klick durchkommen (jeder Tipp wackelt)
    if (!dragMoved.current
      && Math.abs(e.clientX - dragStart.current.x) + Math.abs(e.clientY - dragStart.current.y) < 7) return;
    const g = toGraph(e.clientX, e.clientY);
    p.fx = g.x; p.fy = g.y;
    dragMoved.current = true;
    alpha.current = Math.max(alpha.current, 0.5);   // Nachbarn wach machen
    wake();                                         // ruhende Schleife starten
    // KEIN Render hier: Die rAF-Schleife schreibt die Frames selbst — ein zweiter
    // Render je pointermove (bis 120 Hz am iPhone) machte es nur ruckeliger
  };
  /** Nach Capture an der SVG-Wurzel feuert der Browser-„click" nicht mehr am
   *  g-Element — Tipp-ohne-Zerren wird deshalb HIER beim Loslassen behandelt */
  const clickHandledAt = useRef(0);
  const releaseDraggedNode = () => {
    const id = dragNode.current;
    if (!id) return;
    const p = simPos.current.get(id);
    if (p) { p.fx = undefined; p.fy = undefined; }   // loslassen → weiterschwingen
    dragNode.current = null;
    if (!dragMoved.current) {
      clickHandledAt.current = Date.now();
      if (linkFrom) completeLink(id);
      else openBoard(id);
    }
  };

  // ---------- M195: Kontextmenü — manuell verknüpfen per Rechtsklick/Langdruck ----------
  const portalAnlegen = useBoard((s) => s.portalAnlegen);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; boardId: string } | null>(null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  // M205: Menü an einer angeklickten Vorschlags-Kante (annehmen/ablehnen)
  const [sugMenu, setSugMenu] = useState<{ x: number; y: number; a: string; b: string; score: number } | null>(null);
  const onNodeContext = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    langdruckEnde();
    setCtxMenu({ x: e.clientX, y: e.clientY, boardId: id });
  };

  /**
   * M234: Langdruck als zweiter, geräteunabhängiger Weg zum Knoten-Menü.
   *
   * Maus, Stift und Finger laufen durch dieselbe Zeitmessung — es gibt keinen
   * Zweig „nur Touch" und keinen „nur Desktop", also auch nichts, was auf
   * einem der beiden ausfallen kann. 480 ms sind lang genug, dass ein
   * gewöhnlicher Klick nicht versehentlich auslöst, und kurz genug, dass man
   * nicht wartend dasteht.
   */
  const druckUhr = useRef(0);
  const druckAb = useRef({ x: 0, y: 0 });
  const langdruckEnde = () => {
    if (druckUhr.current) { window.clearTimeout(druckUhr.current); druckUhr.current = 0; }
  };
  const langdruckStart = (id: string, e: React.PointerEvent) => {
    langdruckEnde();
    if (e.button !== 0 && e.pointerType === 'mouse') return;   // Rechtsklick hat seinen eigenen Weg
    const x = e.clientX, y = e.clientY;
    druckAb.current = { x, y };
    druckUhr.current = window.setTimeout(() => {
      druckUhr.current = 0;
      // Aus dem Ziehen aussteigen und das folgende Loslassen entwerten —
      // sonst öffnete der Finger beim Abheben zusätzlich das Board.
      dragNode.current = null;
      dragMoved.current = true;
      setCtxMenu({ x, y, boardId: id });
    }, 480);
  };
  /** Wer den Zeiger bewegt, will ziehen oder schieben — kein Menü. */
  const langdruckPruefen = (e: React.PointerEvent) => {
    if (!druckUhr.current) return;
    if (Math.abs(e.clientX - druckAb.current.x) + Math.abs(e.clientY - druckAb.current.y) > 8) langdruckEnde();
  };
  const boardName = (id: string) => scoped.find((b) => b.id === id)?.name ?? '?';
  // Esc bricht Verknüpfen/Menü ab; Klick irgendwo schließt das Menü
  useEffect(() => {
    if (!ctxMenu && !linkFrom && !sugMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setCtxMenu(null); setLinkFrom(null); setSugMenu(null);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t.closest?.('.ov-graph-ctx') || t.closest?.('.ov-graph-suggest-hit')) return;
      setCtxMenu(null); setSugMenu(null);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onDown, true); };
  }, [ctxMenu, linkFrom, sugMenu]);

  /** Vorschlag annehmen: Portal vom aktuell offenen (oder erstgenannten) Board
   *  aus — seit M262 legt der Store drüben den Rückverweis gleich mit an. */
  const acceptSuggestion = (a: string, b: string) => {
    const from = a === activeId ? a : (b === activeId ? b : a);
    const to = from === a ? b : a;
    portalAnlegen(from, to, { x: 80, y: 80 });
    setSugMenu(null);
  };
  /** Ziel angeklickt: Portal-Karten auf BEIDEN Boards anlegen — eine ECHTE
   *  Verbindung im Datenmodell (undo-fähig), nicht nur ein Strich im Bild */
  const completeLink = (targetId: string) => {
    if (!linkFrom || linkFrom === targetId) { setLinkFrom(null); return; }
    portalAnlegen(linkFrom, targetId, { x: 80, y: 80 });
    setLinkFrom(null);
  };

  /** Suche im Netz: hebt HERVOR statt zu filtern — man soll sehen, wo etwas
   *  sitzt, nicht nur was übrig bleibt. Trifft Board-Namen und Karten-Text. */
  const needle = q.trim().toLowerCase();
  const hits = useMemo(() => {
    const boardsHit = new Set<string>();
    const cardsHit = new Set<string>();
    if (!needle) return { boards: boardsHit, cards: cardsHit };
    for (const b of scoped) {
      if (b.name.toLowerCase().includes(needle)) boardsHit.add(b.id);
      for (const n of b.nodes) {
        if (nodeToText(n).toLowerCase().includes(needle)) {
          cardsHit.add(`${b.id}:${n.id}`);
          boardsHit.add(b.id);
        }
      }
    }
    return { boards: boardsHit, cards: cardsHit };
  }, [needle, scoped]);
  /** Nur hervorheben, wenn es auch etwas hervorzuheben GIBT — sonst läge das
   *  ganze Netz blass da und sähe kaputt aus statt „nichts gefunden" */
  const marking = needle !== '' && hits.boards.size > 0;

  // ---------- Pan & Zoom wie auf dem Whiteboard (viewBox-Steuerung) ----------
  const svgRef = useRef<HTMLDivElement | null>(null);
  /**
   * M223: Die viewBox ist KEIN React-Zustand mehr im engeren Sinn.
   *
   * Pannen und Zoomen liefen vorher über setVb — ein voller Reconcile des
   * kompletten SVG (Gelände, Bänder, alle Kanten, Satelliten, Knoten) pro
   * Zeigerbewegung bzw. pro Rad-Rastung. Bei 250 Ereignissen/s bricht das
   * jedes Gerät (gemessen: 21 fps beim Rad-Zoom auf Handy-Leistung).
   *
   * Jetzt: `vbRef` ist die Wahrheit und wird sofort ins DOM geschrieben —
   * das ist ein Attribut, kein Layout. React erfährt nur dann davon, wenn
   * sich etwas SICHTBAR ändert: eine Größenstufe, der Detailgrad oder die
   * Gliederungs-Ebene — und selbst dann höchstens einmal pro Frame.
   * Reines Verschieben rendert gar nicht mehr.
   */
  const [vb, setVb] = useState({ x: 0, y: 0, w: GRAPH_W, h: GRAPH_H });
  const vbRef = useRef(vb);
  const rectWRef = useRef(0);
  /**
   * M223: Der Ausschnitt bewegt sich als TRANSFORM einer Gruppe, nicht mehr
   * über die viewBox des SVG.
   *
   * Das ist der Unterschied zwischen ruckelig und flüssig: Eine geänderte
   * viewBox zwingt den Browser, das gesamte SVG NEU ZU VERMESSEN — inklusive
   * aller Textmetriken. Gemessen waren das beim Zoomen 1,3 von 3 Sekunden
   * reine Layout-Zeit. Ein transform dagegen ist reines Zeichnen; die Maße
   * bleiben gültig. (React Flow auf den Boards macht es genauso — deshalb
   * fühlt sich das Board flüssiger an als das Netz.)
   */
  const vpRef = useRef<HTMLDivElement | null>(null);
  /** M419: Merker, ob sich der Ausschnitt gerade bewegt (dann trägt die Ebene will-change) */
  const ruheUhr = useRef(0);
  const letzterVb = useRef('');
  /** Fingerabdruck der Zoomstufe: nur wenn er sich ändert, muss React ran */
  const stufe = (w: number) =>
    `${sizeStep(w)}|${lodOf((rectWRef.current || GRAPH_W) / w)}|${geoOf(netzBreiteRef.current / w)}`;
  const committedStufe = useRef(stufe(vb.w));
  const commitRaf = useRef(0);
  /** Maßstab wie bei preserveAspectRatio="meet": einheitlich, zentriert */
  const fitScale = (v: { w: number; h: number }, rect: { width: number; height: number }) =>
    Math.min(rect.width / v.w, rect.height / v.h);
  const paintVb = (v: { x: number; y: number; w: number; h: number }) => {
    const g = vpRef.current;
    const rect = svgRect();
    if (!g || !rect) return;
    const k = fitScale(v, rect);
    const ox = (rect.width - v.w * k) / 2;
    const oy = (rect.height - v.h * k) / 2;
    // CSS-transform statt transform-Attribut: Blink kann die Gruppe damit auf
    // eine eigene Ebene heben (will-change) und schiebt sie beim Zoomen, statt
    // das SVG neu zu vermessen.
    const t = `translate(${ox - v.x * k}px, ${oy - v.y * k}px) scale(${k})`;
    if (t === letzterVb.current) return;
    // M419: Während Verschieben und Zoomen trägt die Ebene will-change — der Compositor bewegt dann
    // ein fertiges Bild, statt das Netz bei jedem Schritt neu zu zeichnen. In Ruhe fällt es wieder weg,
    // dann zeichnet der Browser einmal gestochen scharf in der neuen Größe.
    if (letzterVb.current) {
      g.classList.add('bewegt');
      window.clearTimeout(ruheUhr.current);
      ruheUhr.current = window.setTimeout(() => g.classList.remove('bewegt'), 220);
    }
    letzterVb.current = t;
    g.style.transform = t;
    // Für Tests und Fehlersuche einsehbar — data-Attribute lösen kein Layout aus
    svgRef.current?.setAttribute('data-view', `${v.x} ${v.y} ${v.w} ${v.h}`);
  };
  /**
   * Der React-Durchlauf, der die bildschirmfesten Größen nachzieht, kommt
   * höchstens alle 150 ms — mit garantiertem Abschluss-Durchlauf.
   *
   * Warum nicht pro Frame: Jeder dieser Durchläufe vermisst 200+ Elemente neu
   * (auf Handy-Leistung rund 12 ms). Beim Zoomen mit dem Rad oder zwei Fingern
   * kamen sie 60-mal pro Sekunde und fraßen das Frame-Budget. Dazwischen
   * skaliert die Schrift kurz mit — am Ende der Geste sitzt wieder alles exakt.
   */
  const letzterCommit = useRef(0);
  const commitTimer = useRef(0);
  const planeCommit = () => {
    if (commitTimer.current) return;
    const seit = performance.now() - letzterCommit.current;
    commitTimer.current = window.setTimeout(() => {
      commitTimer.current = 0;
      letzterCommit.current = performance.now();
      committedStufe.current = stufe(vbRef.current.w);
      setVb(vbRef.current);
    }, Math.max(0, 150 - seit));
  };
  const applyVb = (next: { x: number; y: number; w: number; h: number }) => {
    vbRef.current = next;
    paintVb(next);
    if (stufe(next.w) !== committedStufe.current) planeCommit();
  };
  useEffect(() => () => {
    window.clearTimeout(ruheUhr.current);
    if (commitRaf.current) cancelAnimationFrame(commitRaf.current);
    if (commitTimer.current) clearTimeout(commitTimer.current);
  }, []);
  // Nach JEDEM Render den echten Ausschnitt wiederherstellen: React kennt beim
  // Commit nur den (nach reinem Pannen veralteten) Zustandswert.
  useLayoutEffect(() => { paintVb(vbRef.current); });
  // Ref statt Closure: der Wheel-Listener wird nur einmal registriert und
  // soll trotzdem immer die aktuellen Knoten-Positionen sehen
  const posRef = useRef(pos);
  posRef.current = pos;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const pinchDist = useRef<number | null>(null);

  /** Um einen Bildschirmpunkt herum zoomen — der Punkt unterm Cursor bleibt stehen */
  /** M195: Solange der Nutzer die Ansicht nicht selbst bewegt hat, folgt sie
   *  dem aktiven Board — die Physik schiebt es sonst aus der Startmitte. */
  const followActive = useRef(true);
  const zoomAt = (cx: number, cy: number, f: number) => {
    followActive.current = false;
    {
      const v = vbRef.current;
      const rect = svgRect();
      if (!rect) return;
      // Zoomstufe begrenzen: 10× rein bis 2,5× raus
      const w = Math.min(netzBreiteRef.current * 2.5, Math.max(GRAPH_W / 10, v.w * f));
      const realF = w / v.w;
      if (realF === 1) return;
      // preserveAspectRatio "meet": einheitlicher Maßstab + zentrierter Versatz
      const scale = Math.min(rect.width / v.w, rect.height / v.h);
      const ox = (rect.width - v.w * scale) / 2;
      const oy = (rect.height - v.h * scale) / 2;
      const px = v.x + (cx - rect.left - ox) / scale;
      const py = v.y + (cy - rect.top - oy) / scale;
      const next = { x: px - (px - v.x) * realF, y: py - (py - v.y) * realF, w: v.w * realF, h: v.h * realF };
      // Leerlauf-Sicherung: Wer per Button/Pinch am Inhalt vorbeizoomt, sähe
      // sonst nur noch Beige — dann auf den nächstgelegenen Knoten zentrieren
      const pts = [...posRef.current.values()];
      const visible = pts.some(
        (p) => p.x >= next.x && p.x <= next.x + next.w && p.y >= next.y && p.y <= next.y + next.h,
      );
      if (pts.length > 0 && !visible) {
        const cx0 = next.x + next.w / 2;
        const cy0 = next.y + next.h / 2;
        let best = pts[0];
        let bd = Infinity;
        for (const p of pts) {
          const d = (p.x - cx0) ** 2 + (p.y - cy0) ** 2;
          if (d < bd) { bd = d; best = p; }
        }
        next.x = best.x - next.w / 2;
        next.y = best.y - next.h / 2;
      }
      applyVb(next);
    }
  };

  const zoomButton = (f: number) => {
    const el = svgRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, f);
  };

  /**
   * M193: Beim Öffnen dorthin schauen, wo man herkommt. Vorher startete das
   * Netz immer links oben — bei vielen Boards wusste man nicht, wo man ist.
   * Nur EINMAL beim Mount, danach gehört die Ansicht dem Nutzer.
   *
   * M305: …aber als Karte, nicht als Nahaufnahme. Der feste Ausschnitt von
   * 1100/1,9 Einheiten war auf einem großen Schirm eine Lupe: drei Bildpunkte
   * je Einheit, Detailstufe 2 mit jedem Kartentitel — das Gewimmel, das beim
   * Laden „chaotisch" wirkte (User-Screenshot). Jetzt ist der MASSSTAB die
   * Konstante (ein Bildpunkt je Einheit, höchstens 1,3: Detailstufe 1 mit
   * Kugeln und Punkten, ohne Titel), und der Ausschnitt folgt dem Schirm:
   * Ein großer zeigt das ganze Netz, ein Telefon die Umgebung des aktiven
   * Boards. Passt das Netz hinein, liegt es als Ganzes in der Mitte, sonst
   * das aktive Board.
   */
  const centeredOnce = useRef(false);
  useEffect(() => {
    if (centeredOnce.current) return;
    const p = pos.get(activeId);
    if (!p) return;
    const rect = svgRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;   // noch nicht vermessen — nächster Render
    centeredOnce.current = true;
    const g = ganzesNetz();
    const rand = 40;
    // Ein Bildpunkt je Einheit — aber nie weiter draußen als „Alles einpassen"
    // und nie näher heran als Detailstufe 1 erlaubt
    const passend = Math.max(g.w + rand, (g.h + rand) * (rect.width / rect.height));
    const w = Math.max(Math.min(rect.width, passend), rect.width / 1.3);
    const h = w * (rect.height / rect.width);
    const ganz = g.w + rand <= w && g.h + rand <= h;
    const cx = ganz ? g.x + g.w / 2 : p.x;
    const cy = ganz ? g.y + g.h / 2 : p.y;
    // M307: Der Physik-Schleife folgen (M195) nur, wenn das aktive Board die
    // Mitte ist — liegt das ganze Netz im Bild, bleibt es dort, statt beim
    // ersten Nachfedern auf das Board zu springen.
    followActive.current = !ganz;
    applyVb({ x: cx - w / 2, y: cy - h / 2, w, h });
  }, [pos, activeId]);

  // Rad-Zoom braucht preventDefault → nativer non-passive Listener
  // (Reacts onWheel ist am Root passiv registriert)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    let letztesRad = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Nur zu Beginn eines Rad-Schubs neu vermessen — dazwischen bleibt die
      // Lage gleich, und jede Messung wäre ein erzwungenes Layout (M223)
      const jetzt = e.timeStamp;
      if (jetzt - letztesRad > 300) rectVeraltet();
      letztesRad = jetzt;
      zoomAt(e.clientX, e.clientY, e.deltaY > 0 ? 1.12 : 1 / 1.12);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // zoomAt nutzt nur Refs + funktionales setState — Closure bleibt gültig
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    rectVeraltet();   // neue Geste → einmal frisch vermessen (M223)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      downAt.current = { x: e.clientX, y: e.clientY };
      moved.current = false;
    }
    pinchDist.current = null;
    // KEIN setPointerCapture hier: Capture würde auch den Klick aufs SVG
    // umleiten und Knoten-Klicks schlucken — erst beim echten Pannen (s. unten)
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    langdruckPruefen(e);   // M234: bewegt = ziehen/schieben, kein Menü
    // M197: Hängt ein Knoten am Finger, gehört die Bewegung ihm — die Events
    // kommen dank Capture an der SVG-Wurzel zuverlässig hier an (iOS-Safari
    // verliert sie auf den kleinen g-Elementen)
    if (dragNode.current) { moveDraggedNode(e); return; }
    const pts = pointers.current;
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pts.size === 1) {
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (!moved.current && downAt.current
        && Math.abs(e.clientX - downAt.current.x) + Math.abs(e.clientY - downAt.current.y) > 4) {
        moved.current = true;
        followActive.current = false;
        // Ab jetzt ist es ein Pan — Capture hält die Geste auch außerhalb des SVG
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetische Pointer */ }
      }
      if (!moved.current) return;
      // M223: Reines Verschieben ändert den Maßstab nicht — es geht direkt
      // ins Attribut, ganz ohne React-Durchlauf.
      const rect = svgRect();
      if (!rect) return;
      const v = vbRef.current;
      const sc = Math.min(rect.width / v.w, rect.height / v.h);
      applyVb({ ...v, x: v.x - dx / sc, y: v.y - dy / sc });
    } else if (pts.size === 2) {
      const [p1, p2] = [...pts.values()];
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      if (pinchDist.current && dist > 0) {
        zoomAt(mid.x, mid.y, pinchDist.current / dist);
        moved.current = true;
      }
      pinchDist.current = dist;
    }
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    langdruckEnde();   // M234: losgelassen, bevor die Zeit um war
    releaseDraggedNode();
    pointers.current.delete(e.pointerId);
    pinchDist.current = null;
  };

  /** Nach einem Pan/Pinch darf der abschließende Klick keine Knoten öffnen */
  const onClickCapture = (e: React.MouseEvent) => {
    if (moved.current) {
      e.stopPropagation();
      e.preventDefault();
      moved.current = false;
    }
  };

  // Karten-Ebene, Stufe 1 (M197): Auswahl + TITEL nur bei Datenänderung —
  // die String-Arbeit (nodeToText) hat in der Frame-Schleife nichts verloren
  const satelliteMeta = useMemo(() => {
    if (!showCards) return [];
    return scoped.map((b) => {
      // M193: Vorher zählten NUR Karten mit Pfeilen — auf Boards ohne
      // Verbindungen blieb die eingeschaltete Ebene komplett leer und wirkte
      // kaputt. Jetzt: verbundene Karten zuerst (sie tragen die Struktur),
      // danach mit den übrigen auffüllen. Deckel gegen den Knäuel-Effekt.
      const connected = new Set(b.edges.flatMap((e) => [e.source, e.target]));
      const linked = b.nodes.filter((n) => connected.has(n.id));
      const rest = b.nodes.filter((n) => !connected.has(n.id));
      const cards = [...linked, ...rest].slice(0, Math.max(linked.length, MAX_SATELLITES)).map((n) => ({
        nodeId: n.id,
        // M455: allgemeine Bezeichnungen („Kalender (Monatsansicht)“) in der Sprache der Oberfläche, eigene Titel bleiben
        title: kartenName(nodeToText(n).split('\n').find((l) => l.trim()) ?? n.type ?? 'Karte').slice(0, 40),
      }));
      return { boardId: b.id, total: b.nodes.length, cards, edges: b.edges.map((e) => ({ s: e.source, t: e.target })) };
    });
  }, [showCards, scoped]);

  // M203: Satelliten leben RELATIV in einer Gruppe pro Board — die Gruppe wird
  // pro Frame nur noch verschoben (ein transform), Punkte/Titel/Binnen-Linien
  // sind statische Kinder. Vorher wurden alle Absolut-Koordinaten je Frame
  // neu gerechnet und gerendert.
  const satellites = useMemo(() => satelliteMeta.map((b) => {
    const ring = kugelRadius(b.total) + 34;
    const dotPos = new Map<string, { x: number; y: number }>();
    const dots = b.cards.map((c, i) => {
      const angle = (i / Math.max(1, b.cards.length)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * ring;
      const y = Math.sin(angle) * ring;
      dotPos.set(c.nodeId, { x, y });
      return { key: `${b.boardId}:${c.nodeId}`, x, y, title: c.title, nodeId: c.nodeId };
    });
    const lines = b.edges.flatMap((e) => {
      const a = dotPos.get(e.s), c2 = dotPos.get(e.t);
      return a && c2 ? [{ x1: a.x, y1: a.y, x2: c2.x, y2: c2.y }] : [];
    });
    return { boardId: b.boardId, dots, lines };
  }), [satelliteMeta]);

  // ---------- Semantischer Zoom: Detailgrad folgt der Zoomstufe ----------
  // Maßstab = ECHTE Bildschirm-Pixel pro SVG-Einheit (gemessen, nicht relativ
  // zur Graph-Breite — sonst ist auf dem Handy alles ⅓ so groß wie gedacht).
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      rectStale.current = true;              // gecachte Maße sind hinfällig
      setBox((b) => (b.w === r.width && b.h === r.height ? b : { w: r.width, h: r.height }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rectW = box.w;
  rectWRef.current = rectW;
  // Maßstab EXAKT wie im Transform (meet: der kleinere der beiden Faktoren) —
  // sonst passen bildschirmfeste Größen nicht zur tatsächlichen Darstellung
  const scale = box.w > 0 && box.h > 0 ? fitScale(vb, { width: box.w, height: box.h }) : GRAPH_W / vb.w;
  // Stufe 0 (zu klein für Details): nur Boards + Namen. Stufe 1: Karten-Punkte.
  // Stufe 2 (nah): Karten-Titel an den Punkten.
  const lod = lodOf(scale);
  /**
   * M222: Der Zoom wechselt die GLIEDERUNGS-Ebene.
   *
   * Weit draußen interessiert niemanden, wie ein einzelnes Board heißt — dort
   * zählt, welche Bereiche es überhaupt gibt und wie stark sie zusammenhängen.
   * Näher heran treten die Projekte hervor, ganz nah die Boards selbst.
   *
   * Der Wechsel läuft über eine Klasse am SVG, nicht über bedingtes Rendern:
   * So blenden CSS-Übergänge die Ebenen ineinander, statt dass Elemente
   * schlagartig verschwinden — genau das Flackern, das solche Ansichten
   * unruhig macht.
   *
   * Maßstab ist die Zoomstufe (wie viel vom Netz im Bild liegt), NICHT die
   * Bildschirmgröße: Sonst stünde ein Handy dauerhaft auf Bereichs-Ebene und
   * ein großer Monitor nie. `zoom` ist 1, wenn alles eingepasst ist, und läuft
   * von 0,4 (ganz heraus) bis 10 (ganz heran) — die Grenzen aus `zoomAt`.
   */
  const geoLevel = geoOf(netzBreiteRef.current / vb.w);
  /** Wunschgröße in Bildschirm-Pixeln → SVG-Einheiten (konstant auf dem Schirm) */
  const ui = (px: number) => px / scale;
  scaleRef.current = scale;

  return (
    <div className={`ov-graph ${embedded ? "embedded" : ""}`}>
      <div className="ov-graph-toggles nodrag">
        {([
          ['Karten', 'cards', showCards],
          ['Portale', 'portals', showPortals],
          ['Wikilinks', 'wikis', showWikis],
          ['Gliederung', 'regionen', showRegions],
          ['Physik', 'physik', physicsOn],
          ...(brainOn ? [['Vorschläge', 'vorschlaege', showSuggest] as const] : []),
        ] as const).map(([label, key, on]) => (
          <label key={key} className="ov-graph-toggle">
            <input type="checkbox" checked={on} onChange={(e) => setLayer(key, e.target.checked)} /> {label}
          </label>
        ))}
        {projectName && (
          <label className="ov-graph-toggle" title={`Nur die Boards aus „${projectName}" zeigen`}>
            <input type="checkbox" checked={projectOnly} onChange={(e) => setLayer('projectOnly', e.target.checked)} /> Nur dieses Projekt
          </label>
        )}
        <span className="ov-graph-find">
          <input
            type="search"
            placeholder="Im Netz suchen …"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Im Netz suchen"
          />
          {needle && (
            <b className={`ov-graph-hits ${marking ? '' : 'none'}`}>
              {marking
                ? `${hits.boards.size} Board${hits.boards.size === 1 ? '' : 's'}${showCards ? ` · ${zahlWort(hits.cards.size, 'Karte', 'Karten')}` : ''}`
                : 'keine Treffer'}
            </b>
          )}
        </span>
      </div>
      {/* M419: Das Netz liegt auf einer HTML-Ebene, die verschoben und skaliert wird (wie die Boards mit
          React Flow) — so kann der Compositor sie bewegen, ohne neu zu zeichnen. */}
      <div
        ref={svgRef}
        data-view={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        className={`ov-graph-svg geo-${geoLevel}`}
        role="img"
        aria-label="Board-Netz"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}
      >
        {/* M223: EINE Gruppe trägt Verschiebung und Zoom — Pan/Zoom sind damit
            reines Zeichnen statt einer Neuvermessung des ganzen SVG */}
        <div className="ov-graph-ebene" ref={vpRef}>
        {/* M423: die Tropfen-Flächen — organisch verschmolzen, Farben laufen ineinander (lib/netzTropfen) */}
        <canvas className="ov-flaeche ov-flaeche-raum" ref={raumFlaeche} aria-hidden="true" />
        <canvas className="ov-flaeche ov-flaeche-projekt" ref={projektFlaeche} aria-hidden="true" />
        <svg className="ov-graph-leinwand" width="1" height="1" aria-hidden="false">
        <NetzDefs />
        <g className="ov-graph-vp">
        {/* M221: Gelände zuerst — alles Weitere liegt darauf */}
        {regions.map((rg) => {
          const geo = regionGeo(rg.ids, rg.pad, (id) => pos.get(id), fuss);
          if (!geo) return null;
          return (
            <g
              key={rg.key}
              className={`ov-region ov-region-${rg.kind} ${rg.schlaeft ? 'schlaeft' : ''}`}
              data-region={rg.key}
              onClick={() => { if (brainOn) toggleBrainSpace(rg.spaceId); }}
            >
              <title>
                {rg.schlaeft
                  ? `„${rg.name}" ist nicht Teil des Gehirns – klicken zum Einschalten`
                  : `${rg.kind === 'space' ? 'Bereich' : 'Projekt'} „${rg.name}"${brainOn ? ' – klicken, um ihn aus dem Gehirn zu nehmen' : ''}`}
              </title>
              <path
                ref={(el) => { if (el) regionEls.current.set(rg.key, el); else regionEls.current.delete(rg.key); }}
                d={geo.d}
                style={{ color: rg.accent }}
              />
              {rg.kind === 'space' && (
                <text
                  ref={(el) => { if (el) regionTextEls.current.set(rg.key, el); else regionTextEls.current.delete(rg.key); }}
                  x={geo.label.x} y={geo.label.y} style={{ color: rg.accent }} fontSize={ui(15)}
                >
                  {/* M455: der Name ist Inhalt, „schläft“ Oberfläche — getrennt, damit nur das Wort übersetzt wird */}
                  <tspan {...SVG_INHALT}>{rg.name}</tspan>{rg.schlaeft ? ' · schläft' : ''}
                </text>
              )}
            </g>
          );
        })}
        {/* M222: Bänder zwischen Bereichen — nur weit draußen, dort ersetzen
            sie die Einzellinien und machen die Verzahnung erst lesbar */}
        {bundles.map((bd) => {
          const a = groupMid(bd.aIds, (id) => pos.get(id));
          const b = groupMid(bd.bIds, (id) => pos.get(id));
          if (!a || !b) return null;
          return (
            <g key={`bd-${bd.key}`} className="ov-bundle">
              <title>{bd.label}</title>
              <line
                ref={(el) => { if (el) bundleEls.current.set(bd.key, el); else bundleEls.current.delete(bd.key); }}
                x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                strokeWidth={ui(Math.min(22, 4 + bd.n * 2.4))}
              />
              <text
                ref={(el) => { if (el) bundleTextEls.current.set(bd.key, el); else bundleTextEls.current.delete(bd.key); }}
                x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - ui(9)} fontSize={ui(13)}
              >
                {bd.n}
              </text>
            </g>
          );
        })}
        {/* M439: die Farbverläufe der Verbindungen — einer je Link, die Bild-Schleife zieht ihre Enden mit */}
        <defs>
          {links.map((l, i) => {
            if (l.kind === 'vorschlag' || (l.kind === 'portal' && !showPortals) || (l.kind === 'wikilink' && !showWikis)) return null;
            const a = pos.get(l.a), b = pos.get(l.b);
            if (!a || !b) return null;
            return (
              <linearGradient
                key={i} id={`nk-${i}`} gradientUnits="userSpaceOnUse" x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                ref={(el) => { if (el) linkVerlaufEls.current.set(i, el); else linkVerlaufEls.current.delete(i); }}
              >
                <stop offset="0" style={{ stopColor: rgbText(boardRgb(l.a)) }} />
                <stop offset="1" style={{ stopColor: rgbText(boardRgb(l.b)) }} />
              </linearGradient>
            );
          })}
        </defs>
        {links.map((l, i) => {
          if (l.kind === 'portal' && !showPortals) return null;
          if (l.kind === 'wikilink' && !showWikis) return null;
          const a = pos.get(l.a), b = pos.get(l.b);
          if (!a || !b) return null;
          // M205: Vorschlag — gestrichelt in Akzentfarbe, anklickbar (breite
          // unsichtbare Trefferlinie darunter, sonst trifft man 1,5px nie)
          if (l.kind === 'vorschlag') {
            return (
              <g key={`sug-${l.a}-${l.b}`} className="ov-graph-suggest">
                <line
                  ref={(el) => { if (el) linkEls.current.set(i, el); else linkEls.current.delete(i); }}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  strokeWidth={ui(2)} strokeDasharray={`${ui(7)} ${ui(6)}`}
                />
                <line
                  className="ov-graph-suggest-hit"
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  strokeWidth={ui(16)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSugMenu({ x: e.clientX, y: e.clientY, a: l.a, b: l.b, score: l.score ?? 0 });
                  }}
                >
                  <title>{`Vorschlag: „${boardName(l.a)}" ↔ „${boardName(l.b)}" (${Math.round((l.score ?? 0) * 100)} % inhaltliche Nähe) – anklicken`}</title>
                </line>
              </g>
            );
          }
          // M439: harte Linie ohne Rand, im Farbverlauf vom Ton des einen Boards zum Ton des anderen (Verlauf oben in
          // den gemeinsamen <defs> der Verbindungen)
          return (
            <line
              key={i}
              ref={(el) => { if (el) linkEls.current.set(i, el); else linkEls.current.delete(i); }}
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              className={l.kind === 'portal' ? 'ov-kante-portal' : 'ov-kante-wiki'}
              style={{ stroke: `url(#nk-${i})` }}
              strokeWidth={l.kind === 'portal' ? ui(2.4) : ui(3)}
              // M419: Wikilinks als Perlenschnur (runde Punkte) statt Strichel
              strokeDasharray={l.kind === 'wikilink' ? `0 ${ui(7)}` : undefined}
            />
          );
        })}
        {lod >= 1 && satellites.map((sb) => {
          const center = pos.get(sb.boardId);
          if (!center) return null;
          return (
            <g
              key={`sat-${sb.boardId}`}
              ref={(el) => { if (el) satEls.current.set(sb.boardId, el); else satEls.current.delete(sb.boardId); }}
              transform={`translate(${center.x} ${center.y})`}
            >
              {sb.lines.map((l, i) => (
                <line key={`c${i}`} className="ov-sat-linie" x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} strokeWidth={ui(1.2)} style={{ stroke: rgbText(boardRgb(sb.boardId)) }} />
              ))}
              {sb.dots.map((d) => (
                <g
                  key={d.key}
                  className={`ov-graph-dot ${marking ? (hits.cards.has(d.key) ? 'hit' : 'dim') : ''}`}
                  onClick={() => focusNode(sb.boardId, d.nodeId, { einpassen: true })}
                >
                  <title {...SVG_INHALT}>{d.title}</title>
                  <circle cx={d.x} cy={d.y} r={ui(5)} strokeWidth={0} fill={tropfenPlan.boardFarbe.has(sb.boardId) ? `url(#${verlaufId(sb.boardId)})` : `url(#netz-tropfen-${farbIndex.get(sb.boardId) ?? 0})`} />
                  {lod === 2 && (
                    <text
                      {...SVG_INHALT}
                      className="ov-graph-dot-label"
                      x={d.x + ui(9)} y={d.y + ui(4)} fontSize={ui(11.5)}
                      stroke="var(--bg)" strokeWidth={ui(3)} paintOrder="stroke"
                    >
                      {d.title.slice(0, 28)}
                    </text>
                  )}
                </g>
              ))}
            </g>
          );
        })}
        {nodes.map((n) => {
          const p = pos.get(n.id)!;
          const rad = kugelRadius(n.cards);
          return (
            <g
              key={n.id}
              // M203: Kinder sitzen im Ursprung, die GRUPPE wird verschoben —
              // pro Frame ändert sich nur noch dieses eine transform-Attribut
              ref={(el) => { if (el) nodeEls.current.set(n.id, el); else nodeEls.current.delete(n.id); }}
              transform={`translate(${p.x} ${p.y})`}
              data-board={n.id}
              tabIndex={0}
              role="button"
              aria-label={`Board „${n.label}“ öffnen`}
              className={`ov-graph-node ${n.id === activeId ? 'here' : ''} ${marking ? (hits.boards.has(n.id) ? 'hit' : 'dim') : ''} ${linkFrom === n.id ? 'linking' : ''}`}
              data-tip={linkFrom
                ? `Klicken: Portal „${boardName(linkFrom)}" → „${n.label}" anlegen`
                // M234: Der zweite Weg gehört in die Sprechblase — ein Menü,
                // von dem niemand weiß, gibt es für den Benutzer nicht.
                : `${previewOf(n.id)}\n— Gedrückt halten oder Rechtsklick: Menü`}
              onClick={() => {
                // Nach einem echten Zerren nicht auch noch öffnen (M195);
                // und nicht doppelt, wenn das Loslassen den Tipp schon
                // behandelt hat (M197 — Capture-Pfad, Physik an)
                if (dragMoved.current) { dragMoved.current = false; return; }
                if (Date.now() - clickHandledAt.current < 400) return;
                if (linkFrom) { completeLink(n.id); return; }
                openBoard(n.id);
              }}
              onPointerDown={onNodeDown(n.id)}
              onContextMenu={onNodeContext(n.id)}
            >
              {/* M193: „Du bist hier" — ohne diesen Ring verliert man im
                  Gesamtnetz sofort den Bezug zum eigenen Standort */}
              {n.id === activeId && <circle className="ov-graph-here" r={rad + ui(6)} strokeWidth={ui(2)} />}
              {/* M419: ein flacher Tropfen — sanfter Pastell-Verlauf aus der Farbe des Bereichs, feine Kontur.
                  Bewusst ohne Schatten und Glanz (flat), und ohne Filter: kostet beim Zeichnen fast nichts. */}
              {tropfenPlan.boardFarbe.has(n.id) && <BoardVerlauf id={verlaufId(n.id)} farbe={tropfenPlan.boardFarbe.get(n.id)!} />}
              <circle className="ov-tropfen" r={rad} strokeWidth={0} fill={tropfenPlan.boardFarbe.has(n.id) ? `url(#${verlaufId(n.id)})` : `url(#netz-tropfen-${farbIndex.get(n.id) ?? 0})`} />
              {/* M455: Board-Namen sind Inhalt — kein Übersetzer fasst sie an (auch nicht „Planung“ → „Planning“) */}
              <text
                {...SVG_INHALT}
                x={0} y={rad + ui(17)} textAnchor="middle"
                // Deckel in SVG-Einheiten: weit rausgezoomt schrumpfen Namen,
                // statt sich gegenseitig zu überlagern
                fontSize={Math.min(ui(13.5), 30)}
                stroke="var(--bg)" strokeWidth={Math.min(ui(3.5), 7)} paintOrder="stroke"
              >
                {n.label.slice(0, 24)}
              </text>
              {lod >= 1 && (
                <text x={0} y={ui(4)} textAnchor="middle" className="ov-graph-count" fontSize={Math.min(ui(10), 20)}>
                  {n.cards}
                </text>
              )}
            </g>
          );
        })}
        </g>
        </svg>
        </div>
      </div>
      <div className="ov-graph-zoom nodrag">
        <button onClick={() => zoomButton(1 / 1.35)} title="Vergrößern" aria-label="Vergrößern"><IZoomIn size={16} /></button>
        <button onClick={() => zoomButton(1.35)} title="Verkleinern" aria-label="Verkleinern"><IZoomOut size={16} /></button>
        <button
          onClick={() => { followActive.current = false; applyVb(ganzesNetz()); }}
          title="Alles einpassen"
          aria-label="Alles einpassen"
        >
          <IFit size={16} />
        </button>
      </div>
      {linkFrom && (
        <div className="ov-graph-linkhint nodrag">
          Verknüpfen: Ziel-Board anklicken – Portal entsteht auf „{boardName(linkFrom)}"
          <button onClick={() => setLinkFrom(null)}>Abbrechen (Esc)</button>
        </div>
      )}
      {sugMenu && (
        <div className="ov-graph-ctx nodrag" ref={insBild} style={{ left: sugMenu.x, top: sugMenu.y }}>
          <div className="ov-graph-ctx-title">
            Vorschlag · {Math.round(sugMenu.score * 100)} % Nähe
          </div>
          <div className="ov-graph-ctx-sub" translate="no">
            „{boardName(sugMenu.a)}" ↔ „{boardName(sugMenu.b)}"
          </div>
          <button onClick={() => acceptSuggestion(sugMenu.a, sugMenu.b)}>Verknüpfen (Portal anlegen)</button>
          <button onClick={() => { openBoard(sugMenu.a); setSugMenu(null); }}>„<span translate="no">{boardName(sugMenu.a)}</span>" öffnen</button>
          <button onClick={() => { openBoard(sugMenu.b); setSugMenu(null); }}>„<span translate="no">{boardName(sugMenu.b)}</span>" öffnen</button>
          <button onClick={() => { rejectLink(sugMenu.a, sugMenu.b); setSugMenu(null); }}>Passt nicht – nicht mehr vorschlagen</button>
        </div>
      )}
      {ctxMenu && (
        <div className="ov-graph-ctx nodrag" ref={insBild} style={{ left: ctxMenu.x, top: ctxMenu.y }}>
          <div className="ov-graph-ctx-title" translate="no">{boardName(ctxMenu.boardId)}</div>
          <button onClick={() => { openBoard(ctxMenu.boardId); setCtxMenu(null); }}>Board öffnen</button>
          {/* M561: Die Karten-Ziele führen zu ihrem Modul auf dem Board. */}
          {(() => {
            const brd = useBoard.getState().boards.find((b) => b.id === ctxMenu.boardId);
            const karten = (brd?.nodes ?? []).filter((n) => !n.archived).slice(0, 8);
            if (!karten.length) return null;
            return (
              <>
                <div className="ov-graph-ctx-title klein">Karten &amp; Bereiche</div>
                {karten.map((n) => (
                  <button
                    key={n.id}
                    className="ov-graph-ctx-karte"
                    translate="no"
                    title="Zur Karte springen"
                    onClick={() => { focusNode(ctxMenu.boardId, n.id, { einpassen: true }); setCtxMenu(null); }}
                  >{kartenTitel(n)}</button>
                ))}
                {(brd?.nodes.length ?? 0) > karten.length && (
                  <div className="ov-graph-ctx-mehr">… weitere im Navigator</div>
                )}
              </>
            );
          })()}
          <button onClick={() => { setLinkFrom(ctxMenu.boardId); setCtxMenu(null); }}>Verknüpfen mit … (Portal)</button>
          <button onClick={() => {
            const p = pos.get(ctxMenu.boardId);
            if (p) { followActive.current = false; applyVb({ x: p.x - GRAPH_W / 3.8, y: p.y - GRAPH_H / 3.8, w: GRAPH_W / 1.9, h: GRAPH_H / 1.9 }); }
            setCtxMenu(null);
          }}>Hierher zoomen</button>
          {physicsOn && (
            <button onClick={() => { alpha.current = 1; wake(); setCtxMenu(null); }}>Netz neu ausschwingen</button>
          )}
        </div>
      )}
      {!embedded && (
        <div className="ov-graph-legend">
          ── Portal · ┄┄ [[Wikilink]] · Kreisgröße = Kartenzahl · <b>Ring = aktuelles Board</b> · Klick öffnet · Rad/Pinch = Zoom · Ziehen = Verschieben · Detailgrad folgt dem Zoom (nah heranzoomen zeigt Kartentitel)
        </div>
      )}
    </div>
  );
}

/* ---------- Layout: Hierarchie → Canvas-Positionen ---------- */

function layoutHierarchy(spaces: Space[], boards: BoardDoc[], schmal = false, mindestens?: Map<string, number>, raum = Infinity, fest?: ReadonlyMap<string, number>, bwFest?: number) {
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const spaceRects: ZonenRechteck[] = [];
  const projectRects: ProjectRect[] = [];
  const tilePos = new Map<string, { x: number; y: number }>();

  const zeilen = new Map<string, number>();
  // M526: Archivierte (oder sonst ausgeblendete) Boards stehen weiter in boardIds — sie dürfen weder das Raster
  // vergrößern noch einen Platz frei halten. Raster und Größe rechnen nur mit den Kacheln, die wirklich erscheinen.
  // M440: Während eines Zugs schrumpft kein Projekt (`mindestens`) — sonst rutschte das Ziel unter der Maus weg
  const spalten = spaces.map((s) => s.projects.map((p) => spaltenFuer(Math.max(p.boardIds.filter((id) => boardById.has(id)).length, mindestens?.get(p.id) ?? 0), schmal)));
  /** M619: Die Projekte eines Bereichs brechen in Zeilen um, sobald die Breite voll ist: je Projekt seine Zeile */
  const umbruch = (si: number, bw: number): number[] => {
    let zeile = 0, voll = GAP;
    return spalten[si].map((cols, pi) => {
      const w = cols * (bw + GAP) + GAP;
      const alt = fest?.get(spaces[si].projects[pi].id);
      if (schmal) return pi;
      if (alt !== undefined) zeile = Math.max(zeile, alt);
      else if (!fest && voll > GAP && voll + w + GAP > raum) { zeile += 1; voll = GAP; }
      voll += w + GAP;
      return zeile;
    });
  };
  /* M621: So breit wie bisher, solange kein Projekt wegen ein paar Punkten allein in die nächste Zeile rutscht — sonst so
     viel schmaler (bis 152), dass möglichst wenig Zeilen nötig sind. Die Schrift wird davon nie kleiner: Was dafür in die
     Zeile rückt, muss bei der Größe hineinpassen, die es vorher gab (`eng`, die Breite bestimmt die Größe). */
  let bw = bwFest ?? BW;
  if (!bwFest && !schmal) {
    const mass = (b: number) => {
      let zahl = 0, weit = 340;
      spaces.forEach((_, si) => {
        const z = umbruch(si, b); const w = new Map<number, number>();
        z.forEach((n, pi) => w.set(n, (w.get(n) ?? GAP) + spalten[si][pi] * (b + GAP) + 2 * GAP));
        zahl += z.at(-1) ?? 0; weit = Math.max(weit, ...w.values());
      });
      return { zahl, weit };
    };
    let bisher = mass(BW); const eng = Math.max(bisher.weit, raum * (LESBAR / GROESSTE));
    for (let b = BW - 4; b >= BW_MIN; b -= 4) { const m = mass(b); if (m.zahl < bisher.zahl && m.weit <= eng) { bisher = m; bw = b; } }
  }
  // Schmale Kacheln brechen Namen eher um: etwas höher, damit die Vorschau darunter gleich viel Platz behält
  const bh = BH + Math.round((BW - bw) / 3);

  let y = 0;
  let breite = 0;
  spaces.forEach((space, si) => {
    const accent = SPACE_ACCENTS[si % SPACE_ACCENTS.length];

    const sichtbareIds = space.projects.map((p) => p.boardIds.filter((id) => boardById.has(id)));
    const sizes = spalten[si].map((cols, pi) => {
      const n = Math.max(sichtbareIds[pi].length, mindestens?.get(space.projects[pi].id) ?? 0, 1);
      return {
        cols,
        // schmal: alle Projekte gleich breit (zwei Kacheln) — untereinander wirkt ein Flatterrand unruhig
        w: (schmal ? 2 : cols) * (bw + GAP) + GAP,
        h: PROJ_HEAD + Math.ceil(n / cols) * (bh + GAP),   // M619: unten eine Fuge wie an den Seiten (vorher zwei)
      };
    });
    const zeileVon = umbruch(si, bw);
    if (!schmal) zeileVon.forEach((z, pi) => zeilen.set(space.projects[pi].id, z));
    const zeilenHoehe: number[] = [], zeilenBreite: number[] = [];
    sizes.forEach((g, pi) => {
      const z = zeileVon[pi];
      zeilenHoehe[z] = Math.max(zeilenHoehe[z] ?? 0, g.h);
      zeilenBreite[z] = (zeilenBreite[z] ?? GAP) + g.w + GAP;
    });
    const spaceW = schmal ? 2 * (bw + GAP) + GAP + 2 * GAP : Math.max(340, ...zeilenBreite);
    const spaceH = SPACE_HEAD + (sizes.length ? zeilenHoehe.reduce((a, h) => a + h + GAP, 0) : 90 + GAP);
    breite = Math.max(breite, spaceW);
    spaceRects.push({ id: space.id, x: 0, y, w: spaceW, h: spaceH });

    nodes.push({
      id: `s-${space.id}`,
      type: 'ovSpace',
      position: { x: 0, y },
      data: { space, accent },
      dragHandle: '.ovc-space-head',
      selectable: false,
      focusable: false,
      zIndex: 0,
      style: { width: spaceW, height: spaceH },
    });

    let px = GAP;
    let py = y + SPACE_HEAD;
    space.projects.forEach((project, pi) => {
      if (pi && zeileVon[pi] !== zeileVon[pi - 1]) { px = GAP; py += zeilenHoehe[zeileVon[pi - 1]] + GAP; }
      const { cols, w, h } = sizes[pi];
      const projX = px;
      const projY = py;
      projectRects.push({ id: project.id, spaceId: space.id, x: projX, y: projY, w, h });
      nodes.push({
        id: `p-${project.id}`,
        type: 'ovProject',
        position: { x: projX, y: projY },
        data: { project, spaceId: space.id, leer: sichtbareIds[pi].length === 0 },
        dragHandle: '.ovc-project-head',
        selectable: false,
        focusable: false,
        zIndex: 1,
        style: { width: w, height: h },
      });

      sichtbareIds[pi].forEach((bid, bi) => {
        const board = boardById.get(bid)!;
        const bx = projX + GAP + (bi % cols) * (bw + GAP);
        const by = projY + PROJ_HEAD + Math.floor(bi / cols) * (bh + GAP);
        tilePos.set(bid, { x: bx, y: by });
        nodes.push({
          id: `b-${bid}`,
          type: 'ovBoard',
          position: { x: bx, y: by },
          data: { board, projectId: project.id, accent },
          zIndex: 2,
          style: { width: bw, height: bh },
        });
      });
      px += w + GAP;
    });
    y += spaceH + (schmal ? 28 : SPACE_GAP);
  });

  // M619: Alle Bereiche gleich breit — ein ruhiger rechter Rand statt einer Treppe
  for (const n of nodes) if (n.type === 'ovSpace') n.style = { ...n.style, width: breite };
  for (const z of spaceRects) z.w = breite;

  // Portal-Karten → sichtbare Verknüpfungslinien zwischen Board-Kacheln
  for (const b of boards) {
    for (const n of b.nodes) {
      const targetId = (n.data as { boardId?: string }).boardId;
      if (n.type === 'portal' && targetId && tilePos.has(targetId) && tilePos.has(b.id) && targetId !== b.id) {
        edges.push({
          id: `pe-${b.id}-${targetId}-${n.id}`,
          source: `b-${b.id}`,
          target: `b-${targetId}`,
          style: { stroke: 'var(--accent)', strokeOpacity: 0.55, strokeWidth: 2, strokeDasharray: '7 5' },
        });
      }
    }
  }

  return { nodes, edges, spaceRects, projectRects, breite, hoehe: spaceRects.length ? spaceRects.at(-1)!.y + spaceRects.at(-1)!.h : 0, zeilen, bw, bh };
}

/* ---------- Zonen & Kacheln ---------- */

function SpaceZone({ data }: NodeProps<Node<SpaceZoneData, 'ovSpace'>>) {
  const { space, accent } = data;
  const renameSpace = useBoard((s) => s.renameSpace);
  const [editing, setEditing] = useState(false);
  return (
    <div className="ovc-space" style={{ borderColor: accent }}>
      <div className="ovc-space-head">
        <div className="ovc-ebenen-titel">
          <span className="ovc-ebenen-griff" data-taste="uebersicht-bereich-griff" title="Bereich verschieben" aria-hidden="true"><IGriff size={16} /></span>
          <InlineName value={space.name} className="ovc-space-name" style={{ '--bereich-farbe': accent } as CSSProperties} editing={editing} onEditingChange={setEditing} onRename={(n) => renameSpace(space.id, n)} />
        </div>
        {/* M312: „+ Projekt" und „✕" standen hier offen in jeder Zeile — jetzt
            dasselbe ⋯ wie an Projekt und Board, sichtbar beim Zeigen. */}
        <div className="ov-head-actions nodrag">
          <BereichMenu spaceId={space.id} onRename={() => setEditing(true)} />
        </div>
      </div>
      {space.projects.length === 0 && <div className="ov-empty small nodrag">Projekte hierher ziehen</div>}
    </div>
  );
}

function ProjectZone({ data }: NodeProps<Node<ProjectZoneData, 'ovProject'>>) {
  const { project, leer } = data;
  const renameProject = useBoard((s) => s.renameProject);
  const [editing, setEditing] = useState(false);
  return (
    <div className="ovc-project">
      <div className="ovc-project-head">
        <div className="ovc-ebenen-titel">
          <span className="ovc-ebenen-griff" data-taste="uebersicht-projekt-griff" title="Projekt verschieben" aria-hidden="true"><IGriff size={16} /></span>
          <InlineName value={project.name} className="ov-project-name" editing={editing} onEditingChange={setEditing} onRename={(n) => renameProject(project.id, n)} />
        </div>
        <div className="ov-head-actions nodrag">
          {/* M288/M312: Neues Board, Duplizieren, Reihenfolge, Archivieren und
              Löschen stehen hinter demselben ⋯ wie im Baum — ein Menü, überall. */}
          <ProjektMenu projectId={project.id} onRename={() => setEditing(true)} />
        </div>
      </div>
      {/* M526: auch ein Projekt, dessen Boards alle archiviert sind, wirkt leer — dann derselbe Hinweis */}
      {leer && <div className="ov-empty small nodrag">Boards hierher ziehen</div>}
    </div>
  );
}

function BoardTile({ data }: NodeProps<Node<BoardTileData, 'ovBoard'>>) {
  const { board, accent } = data;
  const renameBoard = useBoard((s) => s.renameBoard);
  const hier = useBoard((s) => s.activeId === board.id);
  const [editing, setEditing] = useState(false);

  return (
    <div
      className={`ov-board ovc-tile${board.archived ? ' archiviert' : ''}${hier ? ' hier' : ''}`}
      style={{ borderTopColor: accent }}
      title="Klick öffnet das Board · Ziehen verschiebt es"
    >
      <span className="ovc-tile-actions nodrag">
        {/* M288/M312: Umbenennen, Duplizieren, Verschieben, Teilen, Präsentieren,
            Archivieren und Löschen liegen in EINEM Menü — dasselbe wie im Baum.
            Der ▶-Knopf daneben war Präsentieren zum zweiten Mal. */}
        <BoardMenu boardId={board.id} onRename={() => setEditing(true)} />
      </span>
      {board.archived && <span className="archiv-marke ov-board-archiv">Archiv</span>}
      <InlineName
        value={board.name}
        className="ov-board-name"
        ziehbar
        editing={editing}
        onEditingChange={setEditing}
        onRename={(name) => renameBoard(board.id, name)}
      />
      <div className="ov-board-meta">{boardMetaLabel(board)}</div>
      <BoardMiniMap board={board} accent={accent} />
    </div>
  );
}

/**
 * Mini-Vorschau: Kartenpositionen als Rechtecke — Wiedererkennung auf einen Blick.
 *
 * M285: … und ANFASSBAR. Bis hierher war das ein Bild: Man sah, wo Karten
 * liegen, konnte aber keine davon öffnen — „aus der netzansicht und so weiter
 * geht es noch gar nicht". Jetzt ist jedes Rechteck ein Ziel: Der Zeiger nennt
 * die erste Zeile. M561: Ein Klick zeigt die Karte auf dem Board.
 * Die Vorschau bleibt dabei, was sie war — es kommt kein neues
 * Bedienelement hinzu, das vorhandene fängt nur endlich Klicks.
 */
function BoardMiniMap({ board, accent }: { board: BoardDoc; accent: string }) {
  const focusNode = useBoard((s) => s.focusNode);
  if (board.nodes.length === 0) return <div className="ov-minimap empty">leer</div>;
  /* M285: Jede Karte mit ihrem EIGENEN Maß.
     Vorher bekam jedes Rechteck dieselbe Größe (250 × 150). Solange die
     Vorschau nur ein Bild war, fiel das nicht auf — sobald man sie anklicken
     kann, schon: Ein großer Bereich und eine kleine Notiz lagen deckungsgleich
     übereinander, und der Klick traf die falsche (gemessen: Klick auf
     „Bereich Planung" wählte „Antrag prüfen"). Mit echten Maßen liegt der
     Bereich groß im Hintergrund und die Karten darin — wie auf dem Board. */
  const maß = (n: AppNode) => ({
    w: Math.max(60, Number(n.width) || 250),
    h: Math.max(40, Number(n.height) || 150),
  });
  const xs = board.nodes.map((n) => n.position.x);
  const ys = board.nodes.map((n) => n.position.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const inhaltB = Math.max(...board.nodes.map((n) => n.position.x + maß(n).w)) - x0;
  const inhaltH = Math.max(...board.nodes.map((n) => n.position.y + maß(n).h)) - y0;
  /* M619: Die Vorschau füllt die Kachel (vorher ein 52 Punkte hoher Streifen mit Rändern). Breite und Höhe strecken sich
     dafür getrennt — man erkennt ein Board an der Anordnung, nicht am Seitenverhältnis. Untergrenze ist etwa ein
     Bildschirm: Eine einzelne Notiz bleibt klein und in der Mitte, statt die ganze Vorschau zu füllen. */
  const w = Math.max(900, inhaltB), h = Math.max(420, inhaltH);
  const minX = x0 - (w - inhaltB) / 2, minY = y0 - (h - inhaltH) / 2;
  return (
    /* M602: kein `nodrag` mehr — die Vorschau ist der größte Teil der Kachel. Mit `nodrag` ließ sich die Kachel
       dort weder ziehen noch (am Finger) schwenken, und am Finger zog Chrome den Tipp sogar von der Beschriftung
       auf die Mini-Karten (Touch-Anpassung an das nächste klickbare Element): Ziehen ging nur noch am oberen Rand.
       Ein Klick auf eine Mini-Karte bleibt ein Klick (React Flow: `nodeClickDistance`), ein Zug zieht die Kachel. */
    <svg className="ov-minimap" viewBox="0 0 176 80" preserveAspectRatio="none">
      {board.nodes.slice(0, 40).map((n) => {
        const m = maß(n);
        return (
          <rect
            key={n.id}
            className="ov-mini-karte"
            x={((n.position.x - minX) / w) * 164 + 6}
            y={((n.position.y - minY) / h) * 68 + 6}
            width={Math.max(4, (m.w / w) * 164 - 1)}
            height={Math.max(3, (m.h / h) * 68 - 1)}
            rx={2}
            fill={accent}
            opacity={n.type === 'frame' ? 0.2 : 0.45}
            onClick={(e) => {
              e.stopPropagation();
              // M389: Mit dem Finger öffnet die Kachel das BOARD. Die Mini-Karten sind dort wenige Punkte groß und
              // zeigen ohne Maus nicht, was sie sind — wer die Kachel antippte, landete blind im Fokus irgendeiner Karte.
              if ((e.nativeEvent as PointerEvent).pointerType === 'touch') { useBoard.getState().openBoard(board.id); return; }
              focusNode(board.id, n.id, { einpassen: true });
            }}
          >
            <title>{kartenTitel(n)}</title>
          </rect>
        );
      })}
    </svg>
  );
}

/** Erste Zeile einer Karte als Name — für Zeiger und Listen (M285) */
export function kartenTitel(n: AppNode): string {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const direkt = ['title', 'name', 'text', 'label']
    .map((k) => (typeof d[k] === 'string' ? (d[k] as string) : ''))
    .find((v) => v.trim());
  if (direkt) return direkt.trim().slice(0, 60);
  const text = nodeToText(n).split('\n').find((z) => z.trim());
  return (text ?? TYP_NAME[n.type ?? ''] ?? 'Karte').trim().slice(0, 60);
}

/** Menschliche Namen der Modultypen — für Karten ohne eigene Beschriftung */
const TYP_NAME: Record<string, string> = {
  note: 'Notiz', kanban: 'Kanban', gantt: 'Zeitplan', calendar: 'Kalender',
  sheet: 'Rechen-Tabelle', file: 'Datei', image: 'Bild', frame: 'Rahmen',
  minutes: 'Protokoll', week: 'Wochenplan', time: 'Zeiterfassung',
  diagram: 'Diagramm', portal: 'Portal', shape: 'Form', htmlapp: 'App', bubbles: 'Bubbles', kontakt: 'Kontakt', fluessig: 'Flüssige Schrift', pixi: 'Pixi', hund: 'Hund',
};

