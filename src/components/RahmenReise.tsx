// M514: Rahmen für Rahmen präsentieren — direkt auf dem Board.
//
// Die Kamera fährt auf der echten Fläche zum Rahmen und passt ihn bildschirmfüllend ein; die Oberfläche tritt zurück
// („Oberfläche ausblenden", M510 `lib/nurBoard.tsx`; dazu `html[data-rahmen-reise]`, 35-rahmen-reise.css), unten steht eine leise Leiste „‹ 3 / 8 Titel ›", die verblasst.
// Weiter geht es mit →, Leertaste, Bild↓ (Präsentations-Klicker), Wischen nach links (Finger, Trackpad) oder dem Knopf;
// zurück mit ←, Umschalt+Leertaste, Bild↑, Wischen nach rechts. Pos1/Ende springen zum ersten/letzten Rahmen, Esc
// beendet und stellt die Ansicht von vorher wieder her. Die Reihenfolge folgt den Rahmenpfeilen (lib/rahmenReise.ts).
//
// Die Karten bleiben echte Karten: Wer in eine Notiz tippt, eine Idee abstimmt oder einen Timer startet, bedient sie
// wie immer — Tasten in Feldern und im Text gehören dem Feld, nicht der Reise.
//
// Live (M367/M387): Wer vorführt, nimmt den Rahmen mit (lib/vorfuehren.ts `rahmenMelden`); wer folgt, reist mit
// (Vorfuehren.tsx). Beginnt die Reise auf dem eigenen Board, während andere dabei sind, führt sie von selbst vor —
// wie die Präsentation — und endet die Vorführung mit ihr.
//
// M603: Aufbau-Schritte — trägt der Rahmen eine Schrittliste (lib/aufbau.ts), zeigt Weiter zuerst den nächsten Schritt
// (Karten blenden ein, Pfeile zeichnen sich, Striche ziehen sich nach; lib/aufbauAnzeige.ts), erst danach fährt die
// Kamera weiter. Zurück nimmt Schritte zurück; wer rückwärts in einen Rahmen kommt, findet ihn fertig aufgebaut.
// Rahmen vor uns stehen noch leer, Rahmen hinter uns fertig. Endet die Reise, ist wieder alles zu sehen.
//
// M606: Referentenansicht — Taste R oder Knopf in der Leiste öffnet ein zweites Fenster für den Vortragenden (Notizen,
// nächster Schritt, Schema, Uhr, Steuerung; lib/referent.ts, ReferentFenster.tsx); lässt der Browser keines zu, klappt
// sie als Leiste hier auf. „Bearbeiten" (dort oder hier) zeigt kurz die Oberfläche, ohne die Reise zu verlieren. Wer
// zuschaut (Folgende, und das Hauptfenster, solange ein Referentenfenster steuert), sieht keine Leiste — Esc holt sie.
//
// Leistung (M491): Die Leiste steht von Anfang an; während des Flugs ändert sich im DOM nichts außer der Kamera. Der
// Flug ist React Flows zeitbasierte Kamerafahrt (d3, ein Ziel je Schritt) — bei reduzierter Bewegung springt sie.
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useReactFlow, useStore as useRfStore, type Viewport } from '@xyflow/react';
import { selectActiveBoard, useBoard } from '../store';
import { rahmenReise, rahmenReiseBeenden, reiseAbo, reiseFlugSetzen, reiseLoesen, reiseRahmenSetzen, reiseStand, wegGezeigt, wegHaken, wegStand } from '../lib/rahmenReise';
import { abspielFolge } from '../lib/wegStufen';
import { escZuerst, overlayOffen } from '../lib/overlay';
import { useEscImVollbild } from '../lib/escImVollbild';
import { folgeIch, folgenSetzen, rahmenMelden, vorfuehrenMitVortrag, vortragZuEnde, werFuehrtVor } from '../lib/vorfuehren';
import { ich, liveVerbunden, teilnehmerVon } from '../lib/liveStand';
import { istNurBoard, nurBoardSetzen } from '../lib/nurBoard';
import type { AppNode } from '../types';
import { IAppWindow, IChevronL, IChevronR, IMaximize, IPen, IX } from './Icons';
import { nachLazy } from '../lib/nachLazy';
import { referentAbo, referentAnmelden, referentEingebettetSetzen, referentOeffnen, referentReiseEnde, referentStandMelden, referentZustand } from '../lib/referent';
import type { ReferentBefehl } from '../lib/referentKanal';
import { referentStandBauen } from '../lib/referentStand';

const ReferentAnsichtSpaet = nachLazy(() => import('./ReferentAnsicht'));
import { ansichtVormerken } from './Board';
import {
  BEWEGEN, BOARD_RAHMEN, KAMERA, aufbauDunkel, boardRahmen, boardUmriss, aufbauGruppen, aufbauVon, aufbauWirksam, aufbauZeitplan, kameraBei, reiseDunkel,
  reiseLage, reiseVersteckt, stufenZahl, ursprung, vorhandenAus, zielSchluessel,
} from '../lib/aufbau';
import { anhalten, aufbauAnzeigeEnde, dauerVon, dunkelSetzen, flaechenZoom, gruppeAbspielen, lageWechseln, versteckenSetzen, type Gleiten } from '../lib/aufbauAnzeige';
import { frameMembers } from '../lib/arrange';
import type { Stroke } from '../store';

/** Platz über dem Rahmen für seinen Titel (die Titel-Leiste sitzt 30 Punkte über der Fläche, 30-zeichnen…css) */
const KOPF = 34;
/** Nach so langer Ruhe verblasst die Leiste */
const BLASS_NACH = 2500;
const ruhig = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const imFeld = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]');

/**
 * M521: Ansicht und „Oberfläche ausblenden" von VOR der Reise — am Modul, nicht am Bauteil. Aufgaben-Zentrale,
 * Präsentation, Übersicht und ein Rückgängig im Notiztext hängen das Board aus (und dieses Bauteil mit ihm); die Reise
 * läuft danach weiter. Das neu eingehängte Bauteil merkte sich aber die Ansicht des gerade erst aufgebauten Boards
 * (0/0 bei 100 %) — Esc führte dorthin statt zum Ausschnitt von vorher.
 */
let vorReise: { boardId: string; ansicht: Viewport; nur: boolean } | null = null;
let eingehaengt = false;
// Endet die Reise, während das Board nicht zu sehen ist (Kürzel in der Aufgaben-Zentrale), kommt es beim Wiederkommen
// in der Ansicht von VOR der Reise zurück — M530; vorher im Ausschnitt des letzten Rahmens (der gemerkte je Board)
reiseAbo(() => {
  if (reiseStand() || eingehaengt || !vorReise) return;
  const vor = vorReise;
  vorReise = null;
  ansichtVormerken(vor.boardId, vor.ansicht);
  if (!vor.nur) nurBoardSetzen(false);
});

export default function RahmenReise() {
  // M608: Im Vollbild gehört Esc der Reise (und dem, was in ihr offen ist), nicht dem Browser
  useEscImVollbild('reise', true);
  const stand = useSyncExternalStore(reiseAbo, reiseStand);
  const boardId = useBoard((s) => s.activeId);
  const nodes = useBoard((s) => selectActiveBoard(s).nodes);
  const edges = useBoard((s) => selectActiveBoard(s).edges);
  // Die Reihenfolge hängt nur an den Rahmen und den Verbindungen — nicht an jeder Karte, die sich bewegt
  const rahmenSchluessel = useMemo(() => nodes.filter((n) => n.type === 'frame' && !n.archived)
    .map((n) => `${n.id}:${Math.round(n.position.x)},${Math.round(n.position.y)},${n.width ?? n.measured?.width},${n.height ?? n.measured?.height}`).join('|'), [nodes]);
  const nodesRef = useRef(nodes); nodesRef.current = nodes;
  // M604: Aufbau des ganzen Boards — „Rahmen 0" vor allen Rahmen
  const boardAufbau = useBoard((s) => selectActiveBoard(s).aufbau);
  const boardName = useBoard((s) => selectActiveBoard(s).name);
  const reise = useMemo(() => {
    const r = rahmenReise(nodesRef.current, edges);
    return boardAufbau?.length ? [boardRahmen(boardName, boardAufbau), ...r] : r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rahmenSchluessel, edges, boardAufbau, boardName]);
  const rahmenId = stand?.rahmen ?? '';
  const idx = reise.findIndex((f) => f.id === rahmenId);
  const aktuell: AppNode | undefined = reise[idx];

  /* ---------- M603: Aufbau-Schritte ---------- */
  const drawings = useBoard((s) => selectActiveBoard(s).drawings);
  const vorhanden = useMemo(() => vorhandenAus(nodes, edges, drawings), [nodes, edges, drawings]);
  const liste = useMemo(() => aufbauWirksam(aufbauVon(aktuell), vorhanden), [aktuell, vorhanden]);
  const gruppen = useMemo(() => aufbauGruppen(liste), [liste]);
  // M604: eine Stufe mehr, wenn die Kamera am Ende noch auf einem Ausschnitt steht (das Ende fährt zurück auf den Rahmen)
  const n = useMemo(() => stufenZahl(liste), [liste]);
  const stufe = Math.max(0, Math.min(n, stand?.schritt ?? 0));
  // Die automatische Gruppe (Einträge vor dem ersten Klick) läuft, wenn die Kamera beim Rahmen angekommen ist
  const autoGelaufen = useRef<string | null>(null);
  const [, neuZeichnen] = useState(0);
  const autoWartet = stufe === 0 && gruppen.auto.length > 0 && autoGelaufen.current !== rahmenId;
  const landung = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!autoWartet) return;
    const fertig = () => { if (autoGelaufen.current === rahmenId) return; autoGelaufen.current = rahmenId; landung.current = null; neuZeichnen((x) => x + 1); };
    landung.current = fertig;
    // Fliegt nichts (Rahmen schon eingepasst) oder bricht der Flug ab, läuft sie trotzdem
    const t = window.setTimeout(fertig, 1600);
    return () => { clearTimeout(t); if (landung.current === fertig) landung.current = null; };
  }, [autoWartet, rahmenId]);
  // Per Auswahl, Suche oder Fokus angesprochene versteckte Ziele werden aufgedeckt — nichts wird unsichtbar bearbeitet
  const [freigelegt, setFreigelegt] = useState<ReadonlySet<string>>(new Set());
  const fokusKarte = useBoard((s) => s.focusCard);
  const nodeMap = useMemo(() => new Map(nodes.map((x) => [x.id, x])), [nodes]);
  // M605: mit den Karten — eine Kante im Diagramm folgt ihren Knoten (lib/aufbauTeile.ts teilFolgen)
  const roh = useMemo(() => (stand && idx >= 0 ? reiseVersteckt(reise, idx, autoWartet ? -1 : stufe, edges, drawings, vorhanden, nodeMap) : new Set<string>()),
    [stand, idx, reise, autoWartet, stufe, edges, drawings, vorhanden, nodeMap]);
  useEffect(() => {
    if (!roh.size) return;
    const an = [...nodes.filter((x) => x.selected || x.id === fokusKarte).map((x) => `k:${x.id}`), ...edges.filter((e) => e.selected).map((e) => `e:${e.id}`)]
      .filter((k) => roh.has(k) && !freigelegt.has(k));
    if (an.length) setFreigelegt((f) => new Set([...f, ...an]));
  }, [nodes, edges, fokusKarte, roh, freigelegt]);
  // M615: Läuft hier gerade ein Weg (WegSpiel.tsx), bestimmt er über seine Karten und Pfeile — danach gilt wieder die Stufe
  const weg = useSyncExternalStore(reiseAbo, wegGezeigt);
  const imWeg = useMemo(() => {
    const f = weg && abspielFolge(edges, weg.karte);
    return new Set(f ? f.stufen.flatMap((s) => [...s.karten.map((k) => `k:${k}`), ...[...s.linien, ...s.rueck].map((k) => `e:${k}`)]) : []);
  }, [weg, edges]);
  const verstecktSchluessel = [...roh].filter((k) => !freigelegt.has(k) && !imWeg.has(k)).sort().join('|');
  /* ---------- M604: Bewegen (Anzeige-Lage), Abdunkeln, Kamera — je Stufe gerechnet, gleich auf jedem Gerät ---------- */
  const eff = autoWartet ? -1 : stufe;
  const lage = useMemo(() => (stand && idx >= 0 ? reiseLage(reise, idx, eff, nodeMap, vorhanden) : new Map()), [stand, idx, reise, eff, nodeMap, vorhanden]);
  const lageSchluessel = [...lage].map(([k, v]) => `${k}:${Math.round(v.dx)},${Math.round(v.dy)}`).sort().join('|');
  const lageRef = useRef(lage); lageRef.current = lage;
  const dunkel = useMemo(() => {
    if (!aktuell || !aufbauDunkel(liste, eff)) return new Set<string>();
    const mitglieder = aktuell.id === BOARD_RAHMEN ? nodes.filter((x) => !x.archived) : frameMembers(aktuell, nodes, true);
    return reiseDunkel(aktuell, liste, eff, mitglieder, edges, drawings, nodeMap, roh);
  }, [aktuell, liste, eff, nodes, edges, drawings, nodeMap, roh]);
  const dunkelSchluessel = [...dunkel].filter((k) => !imWeg.has(k)).sort().join('|');
  const kamera = useMemo(() => {
    const a = aktuell ? kameraBei(liste, eff) : null;
    if (!a || !aktuell) return null;
    const o = ursprung(aktuell);
    return { x: o.x + a.x, y: o.y + a.y, w: a.w, h: a.h };
  }, [aktuell, liste, eff]);
  const kameraRef = useRef(kamera); kameraRef.current = kamera;
  const kameraSchluessel = kamera ? `${Math.round(kamera.x)},${Math.round(kamera.y)},${Math.round(kamera.w)},${Math.round(kamera.h)}` : '';
  const kameraUhr = useRef(0);
  const vorher = useRef<{ rahmen: string; eff: number; versteckt: Set<string>; kamera: string }>({ rahmen: '', eff: -2, versteckt: new Set(), kamera: '' });
  useLayoutEffect(() => {
    const jetzt = new Set(verstecktSchluessel ? verstecktSchluessel.split('|') : []);
    const v = vorher.current;
    vorher.current = { rahmen: rahmenId, eff, versteckt: jetzt, kamera: kameraSchluessel };
    const hier = v.rahmen === rahmenId;
    const weiter = hier && eff === v.eff + 1;
    const zurueck1 = hier && eff === v.eff - 1;
    if (!weiter && (!hier || eff < v.eff)) { anhalten(); clearTimeout(kameraUhr.current); }
    versteckenSetzen(jetzt);
    const striche = new Map((drawings ?? []).map((st: Stroke) => [st.id, st]));
    // Die Gruppe, die gerade läuft (weiter) bzw. zurückgenommen wird (ein Schritt zurück) — mit ihrem Zeitplan
    const gruppeVon = (e: number) => (e === 0 ? gruppen.auto : gruppen.klicks[e - 1] ?? []);
    const plan = weiter ? aufbauZeitplan(gruppeVon(eff), (s) => dauerVon(s, striche)) : zurueck1 ? aufbauZeitplan(gruppeVon(v.eff), (s) => dauerVon(s, striche)).map((p) => ({ ...p, ab: 0, bis: p.bis - p.ab })) : [];
    // Bewegen: gleiten nur bei einem Schritt vor oder zurück, sonst springen
    const gleiten = new Map<string, Gleiten>();
    for (const p of plan) if (p.s.effekt === BEWEGEN && p.s.ziel.art === 'karte') gleiten.set(p.s.ziel.id, { ab: p.ab, ms: p.bis - p.ab });
    const kanten = new Map<string, string[]>();
    if (gleiten.size) for (const e of edges) for (const id of [e.source, e.target]) if (gleiten.has(id)) { const l = kanten.get(id); if (l) l.push(e.id); else kanten.set(id, [e.id]); }
    lageWechseln(lageRef.current, gleiten, kanten);
    dunkelSetzen(new Set(dunkelSchluessel ? dunkelSchluessel.split('|') : []), weiter || zurueck1);
    // Kamera: ein Schritt vor fährt mit dem Kamera-Schritt der Gruppe (zu seiner Zeit), zurück sofort; ein neuer Rahmen
    // fliegt ohnehin an (Effekt unten)
    if (hier && kameraSchluessel !== v.kamera) {
      const k = weiter ? plan.find((p) => p.s.effekt === KAMERA) : undefined;
      clearTimeout(kameraUhr.current);
      if (k && k.ab > 0) kameraUhr.current = window.setTimeout(() => fliegenRef.current(k.bis - k.ab), k.ab);
      else fliegenRef.current(k ? k.bis - k.ab : undefined);
    }
    if (!weiter) return;
    // Ein Schritt weiter: dieselbe Stilrechnung, im selben Bild beginnt die Bewegung
    const gruppe = gruppeVon(eff);
    const eigene = new Set(gruppe.map((s) => zielSchluessel(s.ziel)));
    const folgen = [...v.versteckt].filter((k) => !jetzt.has(k) && !eigene.has(k));
    gruppeAbspielen(gruppe, { striche, zoom: flaechenZoom(), folgen, ohne: freigelegt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verstecktSchluessel, rahmenId, stufe, autoWartet, lageSchluessel, dunkelSchluessel, kameraSchluessel]);
  useEffect(() => () => { clearTimeout(kameraUhr.current); aufbauAnzeigeEnde(); }, []);
  const { setViewport, getViewport, getInternalNode, getNodes } = useReactFlow();
  const breite = useRfStore((s) => s.width);
  const hoehe = useRfStore((s) => s.height);
  const minZoom = useRfStore((s) => s.minZoom);
  const maxZoom = useRfStore((s) => s.maxZoom);

  /* ---------- Beginn und Ende: Oberfläche zurücktreten lassen, Ansicht von vorher merken ---------- */
  const zurueck = useRef(true);
  useEffect(() => {
    eingehaengt = true;
    const reiseBoard = reiseStand()?.boardId ?? '';
    // M521: nur beim Beginn merken — nicht, wenn das Board mitten in der Reise neu eingehängt wird
    if (!vorReise || vorReise.boardId !== reiseBoard) vorReise = { boardId: reiseBoard, ansicht: getViewport(), nur: istNurBoard() };
    const st = useBoard.getState();
    // Eine offene Karte (Fokus) schließt; Auswahl weg — sonst stünden Griffe und Auswahl-Leiste im Bild
    if (st.focusCard) st.setFocusCard(null);
    const gewaehlt = selectActiveBoard(st).nodes.filter((n) => n.selected);
    if (gewaehlt.length) st.onNodesChange(gewaehlt.map((n) => ({ id: n.id, type: 'select' as const, selected: false })));
    (document.activeElement as HTMLElement | null)?.blur?.();
    document.documentElement.setAttribute('data-rahmen-reise', '');
    // Die Oberfläche tritt zurück wie bei „Oberfläche ausblenden" (M510) — war die schon an, bleibt sie es danach
    nurBoardSetzen(true);
    return () => {
      eingehaengt = false;
      document.documentElement.removeAttribute('data-rahmen-reise');
      reiseFlugSetzen(false);
      // M521: Nur das Board ist weg (Aufgaben, Präsentation, Übersicht) — die Reise geht weiter, sobald es wieder da ist
      if (reiseStand()) return;
      referentReiseEnde();      // M606: das Referentenfenster sagt „beendet" (und verbindet sich mit der nächsten Reise)
      const vor = vorReise;
      vorReise = null;
      if (!vor?.nur) nurBoardSetzen(false);
      // Erst wenn die Oberfläche wieder steht (die linke Spalte nimmt Platz, nurBoard gleicht die Kamera aus), zurück
      // zur Ansicht von vorher — sonst überschriebe der Ausgleich die Rückfahrt
      const v = vor?.ansicht;
      if (zurueck.current && v) requestAnimationFrame(() => requestAnimationFrame(() => { void setViewport(v, { duration: ruhig() ? 0 : 420 }); }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Eine Karte im Fokus beendet „Oberfläche ausblenden" (M510) — danach steht wieder der Rahmen da, ohne Oberfläche
  const fokus = useBoard((s) => s.focusCard);
  // M606: … außer im Bearbeiten-Modus — dann bleibt die Oberfläche, bis „Weiter präsentieren"
  const [bearbeiten, setBearbeiten] = useState(false);
  const bearbeitenRef = useRef(bearbeiten); bearbeitenRef.current = bearbeiten;
  useEffect(() => { if (!fokus && !bearbeitenRef.current) nurBoardSetzen(true); }, [fokus]);
  // Anderes Board: Die Reise gehört zum Board, auf dem sie begann
  useEffect(() => {
    if (stand && stand.boardId !== boardId) { zurueck.current = false; rahmenReiseBeenden(); }
  }, [stand, boardId]);
  // Der Rahmen ist weg (gelöscht, archiviert): beim ersten weitermachen — ohne Rahmen endet die Reise
  useEffect(() => {
    if (!stand || idx >= 0) return;
    if (reise.length) reiseRahmenSetzen(reise[0].id); else rahmenReiseBeenden();
  }, [stand, idx, reise]);

  /* ---------- Kamera ---------- */
  const flug = useRef(0);
  /** Wann der laufende Flug landet — ein neues Einpassen mitten im Flug (die Fläche wurde breiter) übernimmt seinen Rest */
  const flugBis = useRef(0);
  const fliegen = useCallback((dauer?: number) => {
    const id = reiseStand()?.rahmen;
    // M604: Ziel ist der Ausschnitt des Kamera-Schritts (ohne Titel-Platz), sonst der Rahmen bzw. beim Board alles
    const k = kameraRef.current;
    let box: { x: number; y: number; w: number; h: number; kopf: number } | null = k ? { ...k, kopf: 0 } : null;
    if (!box && id === BOARD_RAHMEN) { const u = boardUmriss(getNodes() as AppNode[]); box = u ? { ...u, kopf: 0 } : null; }
    if (!box) {
      const f = id ? getInternalNode(id) : undefined;
      const fw = f?.measured?.width ?? f?.width ?? 0; const fh = f?.measured?.height ?? f?.height ?? 0;
      if (f) box = { x: f.internals.positionAbsolute.x, y: f.internals.positionAbsolute.y, w: fw, h: fh, kopf: KOPF };
    }
    if (!box || !(breite > 0) || !(hoehe > 0)) return;
    const { w, h, kopf } = box;
    if (!(w > 0) || !(h > 0)) return;
    const pos = { x: box.x, y: box.y };
    const rand = Math.round(Math.max(12, Math.min(40, Math.min(breite, hoehe) * 0.03)));
    let zoom = Math.min((breite - 2 * rand) / w, (hoehe - 2 * rand) / (h + kopf));
    zoom = Math.max(minZoom, Math.min(maxZoom, zoom));
    const x = (breite - w * zoom) / 2 - pos.x * zoom;
    const y = (hoehe - (h + kopf) * zoom) / 2 - (pos.y - kopf) * zoom;
    const v = getViewport();
    const ms = ruhig() ? 0 : dauer ?? Math.round(Math.min(900, 420 + 90 * Math.log2(1 + Math.hypot(x - v.x, y - v.y) / Math.max(breite, hoehe)) + 120 * Math.abs(Math.log2(zoom / v.zoom))));
    const nr = ++flug.current;
    flugBis.current = performance.now() + ms;
    // Solange die Kamera fliegt: Marke an der Leiste (nicht am Wurzelelement — das wäre eine Stilrechnung über alles)
    const leiste = () => document.querySelector('.rahmen-reise-leiste');
    if (ms > 0) { reiseFlugSetzen(true); leiste()?.setAttribute('data-reise-flug', ''); }
    const gelandet = () => {
      if (nr !== flug.current) return;
      flug.current += 1;
      leiste()?.removeAttribute('data-reise-flug');
      reiseFlugSetzen(false);
      landung.current?.();      // M603: jetzt läuft die automatische Gruppe des Rahmens
    };
    void Promise.resolve(setViewport({ x, y, zoom }, { duration: ms })).then(gelandet);
    // Bricht etwas anderes die Fahrt ab (Mausrad, eine fremde Kamerafahrt), meldet React Flow nie ihr Ende — dann gilt
    // sie kurz nach der geplanten Landung als vorbei
    if (ms > 0) window.setTimeout(gelandet, ms + 400);
  }, [getInternalNode, getNodes, getViewport, setViewport, breite, hoehe, minZoom, maxZoom]);
  const fliegenRef = useRef(fliegen); fliegenRef.current = fliegen;
  // Zum Rahmen fliegen, sobald er wechselt (der erste Flug wartet, bis die Oberfläche weg ist und die Fläche steht)
  const erster = useRef(true);
  useEffect(() => {
    if (!aktuell) return;
    if (!erster.current) { fliegen(); return; }
    erster.current = false;
    const offen = !!useBoard.getState().focusCard;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => fliegen()); });
    // Kam die Reise aus dem Fokus einer Karte, fährt dessen Rückweg erst noch zurück
    const t = offen ? window.setTimeout(() => fliegen(), 480) : undefined;
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktuell?.id]);
  // Fenster anders groß, Telefon gedreht, Rahmen größer gezogen: neu einpassen. Nicht beim Wechsel zum nächsten Rahmen —
  // den fliegt schon der Effekt oben an (ein zweiter Flug 120 ms später brach den ersten ab: ruckelig)
  const massRahmen = aktuell ? `${aktuell.width ?? aktuell.measured?.width}x${aktuell.height ?? aktuell.measured?.height}` : '';
  const massVorher = useRef({ id: aktuell?.id, schluessel: `${breite}|${hoehe}|${massRahmen}` });
  useEffect(() => {
    const schluessel = `${breite}|${hoehe}|${massRahmen}`;
    const v = massVorher.current;
    massVorher.current = { id: aktuell?.id, schluessel };
    if (v.id !== aktuell?.id || v.schluessel === schluessel) return;
    const t = window.setTimeout(() => fliegen(ruhig() ? 0 : Math.max(200, flugBis.current - performance.now())), 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breite, hoehe, massRahmen, aktuell?.id]);

  /* ---------- Blättern ---------- */
  const klicksVon = useCallback((f: AppNode) => stufenZahl(aufbauWirksam(aufbauVon(f), vorhanden)), [vorhanden]);
  const schritt = useCallback((ziel: number | 'erster' | 'letzter') => {
    const r = reiseStand();
    if (!r || !reise.length) return;
    const i = reise.findIndex((f) => f.id === r.rahmen);
    // Wer folgt und selbst blättert, löst sich und reist ab hier allein weiter
    if (r.gefolgt) { folgenSetzen(r.boardId, false); reiseLoesen(); }
    // M603: Weiter zeigt zuerst den nächsten Aufbau-Schritt, Zurück nimmt ihn zurück — erst dann wechselt der Rahmen
    if (i >= 0 && typeof ziel === 'number') {
      const nHier = klicksVon(reise[i]);
      const st = Math.max(0, Math.min(nHier, r.schritt));
      if (ziel > 0 && landung.current) { landung.current(); return; }      // die automatische Gruppe sofort
      if (ziel > 0 && st < nHier) { reiseRahmenSetzen(r.rahmen, st + 1); return; }
      if (ziel < 0 && st > 0) { reiseRahmenSetzen(r.rahmen, st - 1); return; }
    }
    const j = ziel === 'erster' ? 0 : ziel === 'letzter' ? reise.length - 1 : Math.max(0, Math.min(reise.length - 1, i + ziel));
    if (j === i) {
      // Schon beim ersten/letzten Rahmen: Pos1 baut ihn von vorn auf, Ende zeigt ihn fertig; am Rand nur zurechtrücken
      if (ziel === 'erster') reiseRahmenSetzen(r.rahmen, 0);
      else if (ziel === 'letzter' && i >= 0) reiseRahmenSetzen(r.rahmen, klicksVon(reise[i]));
      fliegen(); return;
    }
    // Rückwärts betreten: fertig aufgebaut (wie in einer Folienpräsentation); vorwärts und per Sprung: von vorn
    reiseRahmenSetzen(reise[j].id, ziel === -1 ? klicksVon(reise[j]) : 0);
  }, [reise, fliegen, klicksVon]);
  const beenden = useCallback(() => { if (reiseStand()?.gefolgt) folgenSetzen(reiseStand()!.boardId, false); rahmenReiseBeenden(); }, []);

  // Tasten: in der Erfassungsphase, damit Board (Pfeile verschieben Karten, Pos1/Ende wählen) und Leertaste (Schwenken)
  // nicht mitreden — außer jemand tippt gerade, ein Fenster liegt darüber oder eine Karte ist im Fokus.
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing || wegStand()) return;      // M615: solange ein Weg läuft, gehören ihm die Tasten
      // M606: Bearbeiten — die Tasten gehören dem Board; nur Esc kehrt zur Präsentation zurück (nicht aus einem Feld)
      if (bearbeitenRef.current) {
        if (e.key !== 'Escape' || imFeld(e.target) || overlayOffen() || useBoard.getState().focusCard) return;
        e.preventDefault(); e.stopImmediatePropagation();
        setBearbeiten(false);
        return;
      }
      const st = useBoard.getState();
      if (st.focusCard || st.presenting || overlayOffen() || imFeld(e.target)) return;
      // M608: Ein offenes Gespräch oder eine hervorgehobene Idee schließt Esc zuerst — erst der nächste Druck beendet die Reise
      if (e.key === 'Escape' && (document.querySelector('.comment-panel') || escZuerst(document.querySelector('.react-flow')))) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('[role="menu"], [role="dialog"], .dock-menu, .sel-more-menu, .kontext-menue, .modal')) return;
      const knopf = !!t?.closest?.('button, a, [role="button"], summary');
      const k = e.key;
      let tun: (() => void) | null = null;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey && !knopf)) tun = () => schritt(1);
      else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey && !knopf)) tun = () => schritt(-1);
      else if (k === 'Home') tun = () => schritt('erster');
      else if (k === 'End') tun = () => schritt('letzter');
      // M606: Wer zuschaut (die Leiste ist unsichtbar), holt mit dem ersten Esc die Leiste — das zweite beendet
      else if (k === 'Escape') tun = publikumRef.current && !zeigenRef.current ? () => setZeigen(true) : beenden;
      else if ((k === 'r' || k === 'R') && !e.shiftKey) tun = () => referentStarten();
      // M530: F passt in der Reise den Rahmen ein (wie die Landung) — vorher das ganze Board, der Rahmen war weg
      else if (k === 'f' || k === 'F') tun = () => fliegen(ruhig() ? 0 : 300);
      if (!tun) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat || k !== 'Escape') tun();
    };
    // Leertaste loslassen: React Flow hat das Schwenken (panActivationKeyCode) gar nicht erst begonnen — nichts zu tun
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schritt, beenden, fliegen]);

  // Wischen: Trackpad (waagerechtes Rad, zwei Finger) und Finger auf der Fläche
  useEffect(() => {
    let summe = 0; let zuletzt = 0; let sperre = 0;
    const rad = (e: WheelEvent) => {
      if (bearbeitenRef.current || wegStand()) return;      // M606: im Bearbeiten-Modus schwenkt das Rad wie immer
      if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2) return;
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('.react-flow') || imFeld(t)) return;
      // In einer Karte, die selbst waagerecht rollt (Kanban, Tabelle), gehört die Geste der Karte
      const karte = t.closest('.react-flow__node:not(.react-flow__node-frame)');
      if (karte && [...karte.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowX))) return;
      e.preventDefault(); e.stopPropagation();
      const jetzt = performance.now();
      if (jetzt - zuletzt > 220) summe = 0;
      zuletzt = jetzt;
      if (jetzt < sperre) return;            // der Rest derselben Geste (Nachlauf des Trackpads)
      summe += e.deltaX;
      if (Math.abs(summe) > 70) { schritt(summe > 0 ? 1 : -1); summe = 0; sperre = jetzt + 650; }
    };
    let ab: { x: number; y: number; t: number; id: number } | null = null;
    const runter = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !e.isPrimary || bearbeitenRef.current || wegStand()) { ab = null; return; }
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('.react-flow') || imFeld(t) || t.closest('button, a, input')) { ab = null; return; }
      ab = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    };
    const hoch = (e: PointerEvent) => {
      const a = ab; ab = null;
      if (!a || a.id !== e.pointerId) return;
      const dx = e.clientX - a.x; const dy = e.clientY - a.y;
      if (performance.now() - a.t > 700 || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      schritt(dx < 0 ? 1 : -1);
    };
    const weg = () => { ab = null; };
    window.addEventListener('wheel', rad, { capture: true, passive: false });
    window.addEventListener('pointerdown', runter, true);
    window.addEventListener('pointerup', hoch, true);
    window.addEventListener('pointercancel', weg, true);
    return () => {
      window.removeEventListener('wheel', rad, true);
      window.removeEventListener('pointerdown', runter, true);
      window.removeEventListener('pointerup', hoch, true);
      window.removeEventListener('pointercancel', weg, true);
    };
  }, [schritt]);

  /* ---------- Live: den Rahmen mitnehmen ---------- */
  const gefolgt = !!stand?.gefolgt;
  useEffect(() => {
    if (gefolgt) return;
    const b = selectActiveBoard(useBoard.getState());
    const teamDa = liveVerbunden(b.id) && teilnehmerVon(b.id).some((t) => t.id !== ich().id);
    // Wie die Präsentation (M387): auf dem eigenen Board, mit anderen dabei, führt die Reise von selbst vor
    if (teamDa && !b.geteiltVon && !werFuehrtVor(b.id) && !folgeIch(b.id)) vorfuehrenMitVortrag(b.id);
    return () => { rahmenMelden(b.id, null); vortragZuEnde(b.id); };
  }, [gefolgt]);
  useEffect(() => {
    if (!gefolgt && rahmenId) rahmenMelden(boardId, rahmenId, stufe);
  }, [gefolgt, rahmenId, boardId, stufe]);

  /* ---------- M606: Referentenansicht ---------- */
  const referent = useSyncExternalStore(referentAbo, referentZustand);
  const referentAn = referent.verbunden || referent.eingebettet;
  // Nur gerechnet, wenn jemand hinsieht (ein Referentenfenster ist verbunden oder die Leiste offen) — sonst nichts
  const refStand = useMemo(() => (referentAn && stand && idx >= 0
    ? referentStandBauen({ boardId, reise, idx, stufe, nodes, nodeMap, edges, drawings, vorhanden, bearbeiten, gefolgt: !!stand.gefolgt })
    : null), [referentAn, stand, idx, boardId, reise, stufe, nodes, nodeMap, edges, drawings, vorhanden, bearbeiten]);
  useEffect(() => { if (referentAn) referentStandMelden(refStand); }, [referentAn, refStand]);
  const referentStarten = useCallback(() => {
    if (referentOeffnen() === 'eingebettet') useBoard.getState().showToast('Kein zweites Fenster möglich – die Referentenansicht steht als Leiste hier.');
  }, []);
  const befehl = (b: ReferentBefehl) => {
    if (!reiseStand()) return;
    if (wegHaken.schritt && (b.was === 'weiter' || b.was === 'zurueck')) wegHaken.schritt(b.was === 'weiter' ? 1 : -1);      // M615
    else if (b.was === 'weiter') schritt(1);
    else if (b.was === 'zurueck') schritt(-1);
    else if (b.was === 'erster' || b.was === 'letzter') schritt(b.was);
    else if (b.was === 'ende') beenden();
    else if (b.was === 'bearbeiten') setBearbeiten((x) => !x);
    else if (b.was === 'oeffnen') { const st = useBoard.getState(); if (selectActiveBoard(st).nodes.some((x) => x.id === b.id)) st.setFocusCard(b.id); }
    else if (b.was === 'notiz' && typeof b.text === 'string') {
      const st = useBoard.getState();
      const r = st.boards.find((x) => x.id === b.boardId)?.nodes.find((x) => x.id === b.rahmen && x.type === 'frame');
      if (r && (r.data as { notizen?: unknown }).notizen !== b.text) st.updateNodeDataOnBoard(b.boardId, b.rahmen, { notizen: b.text.slice(0, 20000) || undefined });
    }
  };
  const befehlRef = useRef(befehl); befehlRef.current = befehl;
  const befehlStabil = useCallback((b: ReferentBefehl) => befehlRef.current(b), []);
  useEffect(() => referentAnmelden(befehlStabil), [befehlStabil]);
  // Bearbeiten: die Oberfläche kommt (die Reise bleibt, wo sie ist); zurück: Auswahl weg, Oberfläche weg, Rahmen einpassen
  useEffect(() => {
    if (!bearbeiten) return;
    nurBoardSetzen(false);
    document.documentElement.setAttribute('data-reise-bearbeiten', '');
    return () => {
      document.documentElement.removeAttribute('data-reise-bearbeiten');
      if (!reiseStand()) return;
      const st = useBoard.getState();
      if (st.focusCard) st.setFocusCard(null);
      const gewaehlt = selectActiveBoard(st).nodes.filter((x) => x.selected);
      if (gewaehlt.length) st.onNodesChange(gewaehlt.map((x) => ({ id: x.id, type: 'select' as const, selected: false })));
      (document.activeElement as HTMLElement | null)?.blur?.();
      nurBoardSetzen(true);
      requestAnimationFrame(() => requestAnimationFrame(() => fliegenRef.current()));
    };
  }, [bearbeiten]);

  /* ---------- M606: Publikum — wer zuschaut, sieht keine Leiste (außer auf eigenen Wunsch: Esc, Tipp, Zeiger darauf) ---------- */
  const publikum = gefolgt || referent.verbunden;
  const publikumRef = useRef(publikum); publikumRef.current = publikum;
  const [zeigen, setZeigen] = useState(false);
  const zeigenRef = useRef(zeigen); zeigenRef.current = zeigen;
  useEffect(() => { if (!publikum) setZeigen(false); }, [publikum]);
  const tippZeigt = useRef(false);
  const vollbildGeht = typeof document !== 'undefined' && !!document.fullscreenEnabled;

  /* ---------- Leiste: steht, verblasst in Ruhe ---------- */
  const [blass, setBlass] = useState(false);
  useEffect(() => {
    let t = window.setTimeout(() => setBlass(true), BLASS_NACH);
    const wach = () => { setBlass(false); clearTimeout(t); t = window.setTimeout(() => setBlass(true), BLASS_NACH); };
    window.addEventListener('pointermove', wach, { passive: true });
    window.addEventListener('keydown', wach, true);
    return () => { clearTimeout(t); window.removeEventListener('pointermove', wach); window.removeEventListener('keydown', wach, true); };
  }, []);

  if (!stand || !aktuell) return null;
  const name = (aktuell.data as { name?: string }).name || 'Rahmen';
  const versteckt = publikum && !zeigen && !bearbeiten;
  return (
    <>
    <div className="rahmen-reise-leiste" role="toolbar" aria-label="Rahmen-Reise" data-blass={blass ? '' : undefined} data-taste="rahmen-reise"
      data-publikum={versteckt ? '' : undefined} data-bearbeiten={bearbeiten ? '' : undefined}
      // Am Finger: Der erste Tipp auf die unsichtbare Leiste zeigt sie nur (er löst keinen Knopf aus)
      onPointerDownCapture={(e) => { tippZeigt.current = versteckt && e.pointerType !== 'mouse'; }}
      onClickCapture={(e) => { if (tippZeigt.current) { tippZeigt.current = false; e.preventDefault(); e.stopPropagation(); setZeigen(true); } }}
      onFocus={() => { if (versteckt) setZeigen(true); }}>
      {bearbeiten ? <>
        {/* Wo die Reise wartet — damit niemand beim Bearbeiten die Stelle vergisst */}
        <span className="rr-zahl" data-taste="reise-zahl">{idx + 1} / {reise.length}</span>
        {n > 0 && <span className="rr-schritt" data-taste="reise-schritt" data-schritt={stufe} data-schritte={n}>Schritt {stufe}/{n}</span>}
        <button className="rr-praesentieren" onClick={() => setBearbeiten(false)} data-taste="reise-weiter-praesentieren" title="Zurück zur Präsentation (Esc)"><IChevronR size={16} /> Weiter präsentieren</button>
      </> : <>
      <button onClick={() => schritt(-1)} disabled={idx <= 0 && stufe <= 0} aria-label={stufe > 0 ? 'Schritt zurück' : 'Vorheriger Rahmen'} title={stufe > 0 ? 'Schritt zurück (←)' : 'Vorheriger Rahmen (←)'} data-taste="reise-zurueck"><IChevronL size={18} /></button>
      <span className="rr-zahl" aria-live="polite" data-taste="reise-zahl">{idx + 1} / {reise.length}</span>
      <span className="rr-titel" translate="no">{name}</span>
      {n > 0 && <span className="rr-schritt" aria-live="polite" data-taste="reise-schritt" data-schritt={stufe} data-schritte={n}>Schritt {stufe}/{n}</span>}
      <button onClick={() => schritt(1)} disabled={idx >= reise.length - 1 && stufe >= n} aria-label={stufe < n ? 'Nächster Schritt' : 'Nächster Rahmen'} title={stufe < n ? 'Nächster Schritt (→)' : 'Nächster Rahmen (→)'} data-taste="reise-weiter"><IChevronR size={18} /></button>
      <button onClick={referentStarten} aria-label="Referentenansicht" title="Referentenansicht: Notizen, nächster Schritt, Uhr (R)" data-taste="reise-referent"
        aria-pressed={referentAn}><IAppWindow size={17} /></button>
      <button onClick={() => setBearbeiten(true)} aria-label="Bearbeiten" title="Kurz bearbeiten – die Reise bleibt, wo sie ist" data-taste="reise-bearbeiten"><IPen size={16} /></button>
      {vollbildGeht && <button onClick={() => { if (document.fullscreenElement) void document.exitFullscreen?.(); else void document.documentElement.requestFullscreen?.().catch(() => { /* nicht erlaubt */ }); }}
        aria-label="Vollbild" title="Vollbild ein/aus" data-taste="reise-vollbild"><IMaximize size={16} /></button>}
      </>}
      <button className="rr-ende" onClick={beenden} aria-label="Rahmen-Reise beenden" title="Beenden (Esc)" data-taste="reise-ende"><IX size={15} /></button>
    </div>
    {referent.eingebettet && (
      <Suspense fallback={null}>
        <ReferentAnsichtSpaet stand={refStand} befehl={befehlStabil} eingebettet onZu={() => referentEingebettetSetzen(false)} />
      </Suspense>
    )}
    </>
  );
}
