import { lazy, Suspense, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { BaseEdge, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react';
import { selectActiveBoard, useBoard } from '../store';
import { winkelVon } from '../lib/drehung';
import { nachgeladen, wegHoeren, wegHolen, wegMerken, type Karte, type Merk, type Weg } from '../lib/kantenWeg';
import { hoeren, nachZug, useAnzeige, zugLaeuft } from '../lib/zugAnzeige';
import { rahmenPfeilNr } from '../lib/rahmenReise';

/**
 * M486: Ziel der Beschriftungen — dasselbe wie React Flows `EdgeLabelRenderer`, aber gemerkt: Der suchte es bei
 * JEDER Änderung im React-Flow-Stand (also bei jedem Zug-Ereignis) für jede Kante neu per querySelector im ganzen Board.
 */
const labelZiele = new WeakMap<Element, Element | null>();
function labelZiel(von: Element | null): Element | null {
  const rf = von?.closest('.react-flow');
  if (!rf) return null;
  let z = labelZiele.get(rf);
  if (!z?.isConnected) { z = rf.querySelector('.react-flow__edgelabel-renderer'); labelZiele.set(rf, z); }
  return z;
}
/**
 * M434: EIN gemeinsamer Weichzeichner für alle Pfeilschatten (User-Idee). Jede Verbindung legt ihren Schatten als
 * eine schlichte Linie in eine gemeinsame Ebene ganz unten in React Flows Kanten-Schicht; die Ebene trägt einen
 * einzigen CSS-Weichzeichner. Statt eines Filters je Pfeil (M432: bis 300 ms je Bild) oder fünf Lagen je Pfeil
 * (M433) rechnet der Browser einmal über alles — und der Schatten läuft wirklich weich aus.
 */
const ebenen = new WeakMap<Element, SVGSVGElement>();
function schattenEbene(von: Element | null): SVGSVGElement | null {
  const schicht = von?.closest('.react-flow__edges');
  if (!schicht) return null;
  // M486: gemerkt je Kanten-Schicht — die Suche lief bei jedem Render jeder Kante
  let e = ebenen.get(schicht);
  if (e?.parentNode === schicht) return e;
  e = schicht.querySelector<SVGSVGElement>(':scope > svg.pn-schatten-ebene') ?? undefined;
  if (!e) {
    e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    e.setAttribute('class', 'pn-schatten-ebene');
    e.setAttribute('aria-hidden', 'true');
    schicht.insertBefore(e, schicht.firstChild);
  }
  ebenen.set(schicht, e);
  return e;
}

/**
 * M491: Parallel-Versatz (M132) aller Kanten EINMAL je Kanten-Liste. Vorher filterte jede Kante bei jeder Änderung im
 * Store die ganze Liste (100 Verbindungen: 10 000 Vergleiche plus Sortieren je Zug-Ereignis).
 */
const versatzJe = new WeakMap<readonly { id: string; source: string; target: string }[], Map<string, number>>();
function parallelVersatz(edges: readonly { id: string; source: string; target: string }[]): Map<string, number> {
  let m = versatzJe.get(edges);
  if (m) return m;
  const paare = new Map<string, string[]>();
  for (const e of edges) {
    const k = e.source < e.target ? `${e.source}\u0000${e.target}` : `${e.target}\u0000${e.source}`;
    const l = paare.get(k); if (l) l.push(e.id); else paare.set(k, [e.id]);
  }
  m = new Map();
  for (const ids of paare.values()) {
    if (ids.length < 2) continue;
    ids.sort();
    ids.forEach((id, i) => m!.set(id, (i - (ids.length - 1) / 2) * 26));
  }
  versatzJe.set(edges, m);
  return m;
}
/** M486: Hindernisse hängen am Stand UND an der Zug-Anzeige; M613: dazu das Weiterrechnen der Wege */
const abo = (f: () => void) => { const ab = [useBoard.subscribe(f), hoeren(f), wegHoeren(f)]; return () => ab.forEach((x) => x()); };
/** Eine Karte, wie man sie sieht (M485: im Zug verschoben, um die Mitte vergrößert, geneigt) — gleiche Lage, gleiches Objekt */
function useKarte(n: InternalNode | undefined, id: string): Karte | null {
  const [dx, dy, s, g] = useAnzeige(id) ?? [0, 0, 1, 0];
  const w = n?.measured.width ?? 0; const h = n?.measured.height ?? 0;
  const p = n?.internals.positionAbsolute;
  const x = (p?.x ?? 0) + dx - (w * (s - 1)) / 2; const y = (p?.y ?? 0) + dy - (h * (s - 1)) / 2;
  const winkel = winkelVon(n as { winkel?: number } | undefined) + g;
  const rahmen = n?.type === 'frame';
  return useMemo(() => (w && Number.isFinite(x + y) ? { x, y, w: w * s, h: h * s, g: winkel, rahmen, id } : null), [x, y, w, h, s, winkel, rahmen, id]);
}
const KantenOptionen = lazy(() => import('./KantenOptionen'));
/** M491: halbe Kantenlänge des festen Rahmens einer Kante im Zug (Flächen-Punkte) */
const RAHMEN = 1e6;

/** Verbindungs-Stile für Prozessdiagramme. 'line' ist ein Altbestand
 *  (Kurve ohne Spitze) — die Spitze ist seit M146 ein EIGENER Schalter. */
export type EdgeKind = 'arrow' | 'line' | 'dashed' | 'step';

const KIND_CYCLE: EdgeKind[] = ['arrow', 'step', 'dashed'];
const KIND_LABEL: Record<EdgeKind, string> = {
  arrow: '→ Kurve',
  step: '⌐ Winkel',
  dashed: '⇢ gestrichelt',
  line: '→ Kurve',
};

/** Feste Verbindungs-Farben (M146) — kräftig genug für helle wie dunkle Fläche.
 *  Die Pfeilspitzen-Marker unten sind aus DERSELBEN Liste erzeugt; ein Wert,
 *  der hier fehlt, hätte keine passende Spitze. */
export const EDGE_COLORS = ['#5b6470', '#4a7dbd', '#3f8a52', '#dd9a26', '#d05353', '#7d5bb8'];

/** Spitzenformen (M147) — für jede gibt es Marker in allen Farben */
export type HeadShape = 'arrow' | 'open' | 'circle' | 'diamond';
export const SHAPE_CYCLE: HeadShape[] = ['arrow', 'open', 'circle', 'diamond'];
/** Spitzen-Geometrie je Form — von den statischen Defs UND den dynamischen
 *  Markern für freie Farben (M155) gemeinsam genutzt */
export function shapeMarkerEl(shape: HeadShape, c: string) {
  switch (shape) {
    case 'open': return <path d="M2,1.5 L9.5,6 L2,10.5" fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />;
    case 'circle': return <circle cx="6" cy="6" r="4" fill={c} />;
    case 'diamond': return <path d="M6,1 L11,6 L6,11 L1,6 Z" fill={c} />;
    default: return <path d="M1,1 L10,6 L1,11 Z" fill={c} />;
  }
}

/**
 * Verbindung mit editierbarem Label und Stil-Umschaltung. Mitte anklicken →
 * Beziehung benennen (z. B. „blockiert", „ja/nein" im Flowchart); das Stil-
 * Icon wechselt Pfeil / Winkel-Route / gestrichelt / schlichte Linie.
 */
export function LabeledEdge({
  id, source, target, sourceX, sourceY, targetX, targetY,
  data, selected,
}: EdgeProps) {
  const updateEdgeLabel = useBoard((s) => s.updateEdgeLabel);
  const updateEdgeKind = useBoard((s) => s.updateEdgeKind);
  const removeEdge = useBoard((s) => s.removeEdge);
  const anker = useRef<SVGGElement>(null);
  const [ebene, setEbene] = useState<SVGSVGElement | null>(null);
  const [blass, setBlass] = useState(false);
  const [labels, setLabels] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const l = labelZiel(anker.current);
    if (l !== labels) setLabels(l);
    const e = schattenEbene(anker.current);
    if (e !== ebene) setEbene(e);
    // archivierte Verbindungen stehen blass — ihr Schatten (in der gemeinsamen Ebene) mit
    const b = !!anker.current?.closest('.react-flow__edge')?.classList.contains('archived-edge');
    if (b !== blass) setBlass(b);
  });
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const kind = (data?.kind as EdgeKind) ?? 'arrow';
  const label = (data?.label as string) ?? '';
  // M146: Pfeilspitze unabhängig vom Linienstil — Altbestand 'line' hieß „ohne Spitze"
  const head = typeof data?.head === 'boolean' ? (data.head as boolean) : kind !== 'line';
  const custom = (data?.color as string) ?? '';
  // M147: Start-Spitze, Spitzenform und Linienstärke je Verbindung
  const headStart = data?.headStart === true;
  const shape: HeadShape = SHAPE_CYCLE.includes(data?.shape as HeadShape) ? (data?.shape as HeadShape) : 'arrow';
  const width = typeof data?.width === 'number' ? (data.width as number) : 2;
  // M514: Rahmenpfeil — eine gerichtete Verbindung von Rahmen zu Rahmen legt die Reihenfolge der Rahmen-Reise fest.
  // Er zeichnet sich gestrichelt und etwas kräftiger und trägt die Nummer seines Ziels in der Reise (0 = Abzweig).
  const rahmenpfeil = sourceNode?.type === 'frame' && targetNode?.type === 'frame' && source !== target && head !== headStart;
  const reiseNr = useBoard((s) => {
    if (!rahmenpfeil) return 0;
    const b = selectActiveBoard(s);
    return rahmenPfeilNr(b.nodes, b.edges, id);
  });

  // M132: Laufen mehrere Kanten zwischen denselben Karten, fächern sie mit Versatz auf (stabile Reihenfolge)
  const pShift = useBoard((s) => parallelVersatz(selectActiveBoard(s).edges).get(id) ?? 0);
  // M613: Der Weg (Seiten, Bogen oder Umweg durch die Lücken) kommt aus lib/kantenWeg.ts. M486: Abonniert ist nur das
  // ERGEBNIS — die Prüfung läuft im Abo, bleibt der Weg gleich, rendert die Kante nicht.
  const a = useKarte(sourceNode, source); const b = useKarte(targetNode, target);
  const merk = useRef<Merk | null>(null);
  const breite = rahmenpfeil || label ? Math.min(200, 26 + label.length * 6.2) : 0;
  const weg = useSyncExternalStore(abo, () => (a && b ? wegHolen(merk, a, b, kind === 'step', pShift, breite) : null));
  // Knoten (noch) nicht vermessen: gerade Linie zwischen den Anschlüssen
  const [sx, sy, tx, ty] = weg?.e ?? [sourceX, sourceY, targetX, targetY];
  const edgePath = weg?.d ?? `M ${sx},${sy}L ${tx},${ty}`;
  const labelX = weg?.x ?? (sx + tx) / 2; const labelY = weg?.y ?? (sy + ty) / 2;
  const hoch = !!weg?.hoch && !selected && !editing;
  // M432: gerade und Winkel-Verbindungen: der Schatten liegt etwas tiefer, gleichmäßig
  const schattenPfad = weg?.s;
  // Wechselt der Weg, ohne dass die Enden mitwandern, gleitet die Linie hinüber statt zu springen
  const davor = useRef<Weg | null>(null);
  useLayoutEffect(() => {
    const v = davor.current; davor.current = weg;
    if (!weg) return;
    wegMerken(id, weg);
    if (!v || v === weg || v.wartet) return;
    const pfad = anker.current?.parentElement?.querySelector<SVGPathElement>('.react-flow__edge-path');
    if (pfad) nachgeladen.suche?.gleiten(pfad, v, weg);
  }, [weg, id]);
  useLayoutEffect(() => () => wegMerken(id), [id]);

  // Eigene Farbe gewinnt auch bei Auswahl (Auswahl zeigt sich dann über die
  // dickere Linie) — ohne eigene Farbe bleibt alles theme-sensitiv wie bisher
  const stroke = custom || (selected ? 'var(--accent)' : 'var(--edge)');
  const colorIdx = EDGE_COLORS.indexOf(custom);
  // M155: FREIE Farbe (nicht in der Palette) → eigener Marker je Verbindung,
  // damit die Spitze immer exakt zur Linie passt
  const customMarker = !!custom && colorIdx < 0;
  const colorKey = custom ? (colorIdx >= 0 ? `c${colorIdx}` : 'def') : (selected ? 'sel' : 'def');
  const markerId = customMarker ? `pn-cust-${id}` : `pn-${shape}-${colorKey}`;

  /*
   * M621, Nachlauf: Ein Klick auf den Pfeil wählt ihn aus, geschrieben wird erst im sichtbaren Schild. Das leere Schild („+")
   * liegt unsichtbar genau auf der Mitte und nahm denselben Klick als „beschriften": Entf wirkte dann im leeren Textfeld, der
   * Pfeil blieb stehen, und am Finger ging die Tastatur auf. Maßgeblich ist der Stand beim Drücken — bis zum Klick selbst
   * ist der Pfeil schon gewählt. Ein Schild mit Text ist zu sehen: Mit der Maus schreibt man dort sofort, am Finger beim
   * zweiten Tipp.
   */
  const nurWaehlen = useRef(false);
  const beschriften = () => { if (nurWaehlen.current) return; setDraft(label); setEditing(true); };

  const commit = () => { updateEdgeLabel(id, draft.trim()); setEditing(false); };

  // M491: Bewegt sich die Kante in einem Zug, bleibt ihr Schatten an der alten Stelle stehen und blendet aus — der
  // gemeinsame Weichzeichner (M434) rastert dann während des Zugs nichts neu. Nach dem Ablegen kommt der Schatten an
  // der neuen Stelle weich zurück (CSS-Übergang auf `opacity`, 72-netz…css). Ruhend unverändert.
  const [, wecken] = useReducer((x: number) => x + 1, 0);
  const schattenD = schattenPfad ?? edgePath;
  const schattenT = schattenPfad ? undefined : 'translate(0 4)';
  const ruhe = useRef<{ d: string; t?: string } | null>(null);
  const imZug = useRef(false);
  if (!imZug.current) {
    if (ruhe.current && ruhe.current.d !== schattenD && zugLaeuft()) {
      imZug.current = true;
      nachZug(() => { imZug.current = false; wecken(); });
    } else ruhe.current = { d: schattenD, t: schattenT };
  }
  const schatten = imZug.current && ruhe.current ? ruhe.current : { d: schattenD, t: schattenT };

  return (
    <>
      {customMarker && (head || headStart) && (
        <defs>
          <marker
            id={`pn-cust-${id}`}
            viewBox="0 0 12 12"
            refX={shape === 'circle' ? 7 : 9}
            refY="6"
            markerWidth={shape === 'circle' || shape === 'diamond' ? 7 : 8}
            markerHeight={shape === 'circle' || shape === 'diamond' ? 7 : 8}
            orient="auto-start-reverse"
          >
            {shapeMarkerEl(shape, custom)}
          </marker>
        </defs>
      )}
      {/* M432: Tiefe — ein weicher Schatten unter der Linie, und die Linie gewinnt zum Ziel hin an Kraft. Ohne
          SVG-Filter und ohne Maske: Beides je Verbindung machte das Verschieben eines Boards mit vielen Pfeilen zäh
          (gemessen bis 300 ms je Bild). Der Schatten: übereinander gelegte, nach außen breitere, sehr blasse Linien —
          wo sich viele decken (in der Mitte), ist er dichter, nach außen läuft er in feinen Stufen aus (M433: „weicher").
          Der Verlauf der Linie ist ein Farbverlauf als Strich. */}
      {/* Anker: findet die gemeinsame Schatten-Ebene dieser Leinwand */}
      <g ref={anker} className="pn-kante-anker" aria-hidden="true" />
      {/* M491: Rahmen fester Größe, nur im Zug da (`[data-zug]`, CSS): Chromium ordnet die Bild-Ebenen (Layerize, bei
          200 Karten gut 6 ms) nur dann neu ein, wenn sich die Ausdehnung eines Mal-Abschnitts ändert — und eine Kante,
          die der Karte folgt, ändert ihre Ausdehnung in jedem Bild. Mit dem (durchsichtigen, nie gemalten) Rahmen im
          selben Abschnitt bleibt die Ausdehnung gleich; Karten verschiebt React Flow ohnehin per `transform`. */}
      <rect className="pn-kante-rahmen" x={-RAHMEN} y={-RAHMEN} width={2 * RAHMEN} height={2 * RAHMEN} />
      {ebene && createPortal(
        <path className={imZug.current ? 'pn-kante-schatten im-zug' : 'pn-kante-schatten'} data-kante={id} d={schatten.d} transform={schatten.t}
          style={{ strokeWidth: width + 5, opacity: blass ? 0.35 : undefined }} />,
        ebene,
      )}
      {!selected && (
        <defs>
          <linearGradient id={`pn-verlauf-${id}`} gradientUnits="userSpaceOnUse" x1={sx} y1={sy} x2={tx} y2={ty}>
            <stop offset="0" style={{ stopColor: stroke, stopOpacity: 0.5 }} />
            <stop offset="0.6" style={{ stopColor: stroke, stopOpacity: 1 }} />
          </linearGradient>
        </defs>
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        className={`${rahmenpfeil ? `pn-rahmenpfeil${reiseNr ? '' : ' abzweig'}` : ''}${weg?.verdeckt ? ' verdeckt' : ''}`}
        markerEnd={head ? `url(#${markerId})` : undefined}
        markerStart={headStart ? `url(#${markerId})` : undefined}
        style={{
          // gewählt: in voller Kraft; sonst vom Start blasser zum Ziel kräftig (gerade Linien ohne Ausdehnung: einfarbig)
          stroke: selected || (Math.abs(tx - sx) < 1 && Math.abs(ty - sy) < 1) ? stroke : `url(#pn-verlauf-${id})`,
          strokeWidth: (rahmenpfeil ? Math.max(width, 2.8) : width) + (selected ? 0.5 : 0),
          opacity: weg?.wartet ? 0 : undefined,
          strokeDasharray: rahmenpfeil ? '11 7' : kind === 'dashed' ? '7 5' : undefined,
        }}
      />
      {/* Marker-Defs einmalig (React Flow eigene Marker sind fummelig bei Farbe) */}
      {labels && createPortal(<>
        <div
          className={`edge-label nodrag nopan ${label || rahmenpfeil || editing ? '' : 'empty'} ${selected ? 'selected' : ''}${rahmenpfeil ? ' rahmenpfeil' : ''}`}
          data-edge-id={id}
          onPointerDown={(e) => { nurWaehlen.current = !selected && (!label || e.pointerType !== 'mouse'); }}
          data-reise-nr={rahmenpfeil ? reiseNr : undefined}
          // M621: hochkant nur in Ruhe — gewählt oder beim Tippen liegt sie waagerecht über den Karten
          data-hoch={hoch ? '' : undefined}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)${hoch ? ' rotate(-90deg)' : ''}` }}
        >
          {editing ? (
            <input
              autoFocus className="edge-label-input" value={draft} placeholder="Beziehung…" size={Math.max(8, draft.length)}
              onChange={(e) => setDraft(e.target.value)} onBlur={commit}
              onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
            />
          ) : (
            <>
              {rahmenpfeil && (
                <span
                  className={`rahmenpfeil-nr${reiseNr ? '' : ' abzweig'}`}
                  title={reiseNr ? `Rahmenpfeil: ${reiseNr}. Rahmen der Rahmen-Reise (Doppelklick auf einen Rahmentitel präsentiert)` : 'Rahmenpfeil, Abzweig: Die Rahmen-Reise folgt dem zuerst gezogenen Pfeil'}
                  aria-label={reiseNr ? `Rahmenpfeil zu Rahmen ${reiseNr}` : 'Rahmenpfeil, Abzweig'}
                >{reiseNr || '–'}</span>
              )}
              <span className={`edge-label-text${rahmenpfeil && !label ? ' rp-leer' : ''}`} translate="no" onClick={beschriften} title="Klick: Beziehung benennen">
                {label || '+'}
              </span>
              {/* M618: Stil und Löschen hängen als eigene Pille am Kasten — er ist damit genau so breit wie sein Text, in
                  Ruhe wie beim Zeigen; vorher hielt das unsichtbare ✕ rechts seinen Platz frei */}
              <span className="edge-label-tun">
              <button
                className="edge-kind-btn"
                title={`Stil: ${KIND_LABEL[kind]} (klicken zum Wechseln)`}
                onClick={() => updateEdgeKind(id, KIND_CYCLE[(KIND_CYCLE.indexOf(kind) + 1) % KIND_CYCLE.length])}
              >
                {KIND_LABEL[kind][0]}
              </button>
              <button className="edge-label-x" title="Verbindung löschen" onClick={() => removeEdge(id)}>✕</button>
              </span>
            </>
          )}
        </div>
        {/* M146/M147: feingliedrige Optionen — nur bei ausgewählter Verbindung (M613: eigenes Paket, im Leerlauf vorgeladen) */}
        {selected && !editing && (
          <Suspense fallback={null}>
            <KantenOptionen id={id} x={labelX} y={labelY + 16} head={head} headStart={headStart} shape={shape} width={width} custom={custom} />
          </Suspense>
        )}
      </>, labels)}
    </>
  );
}

/** SVG-Pfeilspitzen-Definitionen — einmal im Board gerendert. Je Spitzenform
 *  (M147) und Farbe (Standard, Auswahl, Palette M146) ein eigener Marker;
 *  orient="auto-start-reverse" lässt denselben Marker auch am ANFANG der
 *  Linie korrekt herum sitzen. */
export function EdgeMarkerDefs() {
  const colors: Array<[string, string]> = [
    ['def', 'var(--edge-head)'],
    ['sel', 'var(--accent)'],
    ...EDGE_COLORS.map((c, i) => [`c${i}`, c] as [string, string]),
  ];
  // Deckende Füllung! Halbtransparent ließe die darunterliegende Linie
  // durchscheinen — die „transparente Spitze" aus dem User-Report (M63)
  const shapeEl = shapeMarkerEl;
  return (
    <svg style={{ position: 'absolute', width: 0, height: 0 }}>
      <defs>
        {(['arrow', 'open', 'circle', 'diamond'] as HeadShape[]).flatMap((shape) =>
          colors.map(([k, fill]) => (
            <marker
              key={`${shape}-${k}`}
              id={`pn-${shape}-${k}`}
              viewBox="0 0 12 12"
              refX={shape === 'circle' ? 7 : 9}
              refY="6"
              markerWidth={shape === 'circle' || shape === 'diamond' ? 7 : 8}
              markerHeight={shape === 'circle' || shape === 'diamond' ? 7 : 8}
              orient="auto-start-reverse"
            >
              {shapeEl(shape, fill)}
            </marker>
          )))}
      </defs>
    </svg>
  );
}
