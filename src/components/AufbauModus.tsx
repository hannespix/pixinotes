// M603: Aufbau festlegen — in welcher Reihenfolge sich ein Rahmen in der Rahmen-Reise aufbaut (lib/aufbau.ts).
//
// Rahmen-Menü → „Aufbau festlegen …". Dann klickt man die Elemente im Rahmen in der gewünschten Reihenfolge an: Karten,
// Bilder, Module, Verbindungspfeile und Zeichnungen (Striche). Jedes bekommt eine Nummernmarke. Ein zweiter Klick auf
// das zuletzt gesetzte macht es zu „mit vorigem" (gleiche Nummer), ein Klick auf ein nummeriertes Element nimmt es
// heraus. Rechts steht eine schlanke Liste: Umsortieren (Griff ziehen oder Pfeiltasten am Griff), Effekt, Auslösung,
// „Automatisch" (Vorschlag aus der Kartenfolge), „Vorschau" (spielt den Aufbau einmal ab). Fertig bzw. Esc schließt.
// Jede Änderung ist ein Rückgängig-Schritt (Strg+Z).
//
// Leitbild „Weniger ist mehr": Der Modus erscheint nur auf Wunsch, er legt keine Dauer-Knöpfe aufs Board. Die Marken
// haben in jeder Zoomstufe dieselbe Bildschirmgröße (M527, `--pn-inv`). Nachgeladen über RahmenReiseHost.
//
// M604: Bewegen, Hervorheben, Kamera. Ein Eintrag der Liste ist „gewählt" (Klick auf die Zeile; ein neuer Eintrag ist es
// von selbst) — darunter stehen Dauer, Pause und was sein Effekt braucht. „Bewegen" legt für die Karte des gewählten
// Eintrags einen Schritt an: Eine gestrichelte Geisterkarte zeigt das Ziel, ein gestrichelter Pfad verbindet Start und
// Ziel; man zieht die Geisterkarte an die Stelle. „Hervorheben" lässt sie pulsieren (wahlweise „Rest abdunkeln").
// „Kamera hier" nimmt den sichtbaren Ausschnitt; „Rechteck" zieht einen auf. Der Modus gilt auch für das ganze Board
// (`#board`, Rechtsklick auf die Fläche → „Aufbau des Boards festlegen …").
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { Edge } from '@xyflow/react';
import { useReactFlow, useStore as useRfStore } from '@xyflow/react';
import { mutedHistory, selectActiveBoard, useBoard, type Stroke } from '../store';
import { tippBuendelEnde } from '../store/verlauf';
import { aufbauModusSetzen, aufbauModusStand, reiseAbo } from '../lib/rahmenReise';
import {
  BEWEGEN, BOARD_RAHMEN, HERVORHEBEN, KAMERA, aufbauAutomatisch, aufbauGruppen, aufbauLage, aufbauNummern, aufbauVon, aufbauWirksam,
  aufbauZeitplan, boardRahmen, boardUmriss, effekteFuer, imRahmen, istAuftritt, kameraBei, lageAufFlaeche, reiseDunkel, reiseLage,
  reiseVersteckt, schrittNeu, strichMitte, ursprung, verschieben, vorhandenAus, zielDa, zielSchluessel,
} from '../lib/aufbau';
import { anhalten, aufbauAnzeigeEnde, bewegungRuhig, dauerVon, dunkelSetzen, flaechenZoom, gruppeAbspielen, lageWechseln, teilElemente, versteckenSetzen, type Gleiten } from '../lib/aufbauAnzeige';
import { ARTEN, kartenText, kuerzen, zielName as zielNameVon } from '../lib/aufbauNamen';
import { TEIL_ART_NAME, teilDa, teilEffekt, teileAutomatisch, teileVon, teilWeisen, type Teil, type TeilWeise } from '../lib/aufbauTeile';
import { lageSetzen } from '../lib/aufbauLage';
import { frameMembers } from '../lib/arrange';
import { kartenFolge, leseFolge } from '../lib/kartenFolge';
import { AnsichtPortal } from './AnsichtPortal';
import { ICrop, IGriff, IStack, IMoveTo, IPlay, ITarget, IWand, IX, IZoomIn } from './Icons';
import type { AppNode, AufbauAusschnitt, AufbauPunkt, AufbauSchritt, AufbauStart, AufbauZiel } from '../types';

const EFFEKTE = [
  { wert: 'einblenden', label: 'Einblenden' }, { wert: 'wachsen', label: 'Wachsen' },
  { wert: 'von-links', label: 'Von links' }, { wert: 'von-rechts', label: 'Von rechts' },
  { wert: 'von-oben', label: 'Von oben' }, { wert: 'von-unten', label: 'Von unten' },
  { wert: 'zeichnen', label: 'Zeichnen' }, { wert: 'ausblenden', label: 'Ausblenden' },
  { wert: 'bewegen', label: 'Bewegen' }, { wert: 'hervorheben', label: 'Hervorheben' }, { wert: 'kamera', label: 'Kamera' },
];
/** M604: Dauer-Vorgaben (ms) — „Normal" = die Vorgabe des Effekts */
const DAUERN = [{ wert: 300, label: 'Schnell' }, { wert: 1500, label: 'Langsam' }, { wert: 3000, label: 'Sehr langsam' }];
/** M604: Wie weit eine neue Bewegung die Karte zunächst trägt (Board-Punkte) — dann zieht man das Ziel zurecht */
const BEWEGEN_WEG = 180;
const ms = (v: string): number | undefined => { const n = Math.round(Number(v)); return v.trim() !== '' && Number.isFinite(n) ? Math.max(0, Math.min(20000, n)) : undefined; };
const STARTS: Array<{ wert: AufbauStart; label: string }> = [
  { wert: 'klick', label: 'Bei Klick' }, { wert: 'mit', label: 'Mit vorigem' }, { wert: 'nach', label: 'Nach vorigem' },
];
/** Breite der Liste rechts (bzw. Höhe unten am Telefon) — die Kamera lässt ihr Platz */
const LISTE_BREIT = 320;
const schmal = () => window.innerWidth < 640;


/** Einen Eintrag herausnehmen. Rückt dadurch ein „mit/nach vorigem" an den Anfang, wird er ein eigener Schritt — sonst
 *  liefe er unbemerkt von selbst beim Betreten des Rahmens (automatische Gruppe) */
function ohne(liste: AufbauSchritt[], i: number): AufbauSchritt[] {
  const aus = liste.filter((_, j) => j !== i);
  if (i === 0 && aus[0] && aus[0].start !== 'klick') aus[0] = { ...aus[0], start: 'klick' };
  return aus;
}

/** Abstand eines Punkts zu einem Linienzug (Board-Punkte) */
function abstand(px: number, py: number, pts: [number, number][], dx: number, dy: number): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const ax = pts[i][0] + dx; const ay = pts[i][1] + dy;
    const b = pts[i + 1] ?? pts[i]; const bx = b[0] + dx; const by = b[1] + dy;
    const vx = bx - ax; const vy = by - ay; const l2 = vx * vx + vy * vy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    best = Math.min(best, Math.hypot(px - (ax + t * vx), py - (ay + t * vy)));
  }
  return best;
}

const masse = (n: AppNode) => ({ w: n.measured?.width ?? n.width ?? 260, h: n.measured?.height ?? n.height ?? 120 });
type Kasten = { x: number; y: number; w: number; h: number };

/** M604: Karten, die in keinem Rahmen liegen (Mitte außerhalb aller Rahmen) — sie baut der Board-Aufbau auf */
function ohneRahmen(nodes: AppNode[]): AppNode[] {
  const rahmenListe = nodes.filter((n) => n.type === 'frame' && !n.archived);
  const ids = new Set(rahmenListe.map((r) => r.id));
  return nodes.filter((n) => !n.archived && n.type !== 'frame' && !(n.parentId && ids.has(n.parentId))
    && !rahmenListe.some((r) => { const g = masse(n); return imRahmen(r, n.position.x + g.w / 2, n.position.y + g.h / 2); }));
}

export default function AufbauModus() {
  const modus = useSyncExternalStore(reiseAbo, aufbauModusStand);
  const boardId = useBoard((s) => s.activeId);
  const nodes = useBoard((s) => selectActiveBoard(s).nodes);
  const edges = useBoard((s) => selectActiveBoard(s).edges);
  const drawings = useBoard((s) => selectActiveBoard(s).drawings);
  // M604: Aufbau des ganzen Boards („Rahmen 0", lib/aufbau.ts BOARD_RAHMEN)
  const boardAufbau = useBoard((s) => selectActiveBoard(s).aufbau);
  const boardName = useBoard((s) => selectActiveBoard(s).name);
  const istBoard = modus?.rahmen === BOARD_RAHMEN;
  const rahmen = useMemo(() => (istBoard ? boardRahmen(boardName, boardAufbau ?? [])
    : nodes.find((n) => n.id === modus?.rahmen && n.type === 'frame' && !n.archived)), [istBoard, boardName, boardAufbau, nodes, modus?.rahmen]);
  const { setViewport, getInternalNode, screenToFlowPosition } = useReactFlow();
  const breite = useRfStore((s) => s.width);
  const hoehe = useRfStore((s) => s.height);
  const minZoom = useRfStore((s) => s.minZoom);
  const maxZoom = useRfStore((s) => s.maxZoom);

  const liste = useMemo(() => aufbauVon(rahmen), [rahmen]);
  const vorhanden = useMemo(() => vorhandenAus(nodes, edges, drawings), [nodes, edges, drawings]);
  const nummern = useMemo(() => aufbauNummern(liste), [liste]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  /** M604: Ursprung der Punkte (Rahmen-Ecke, beim Board 0/0) und die Fläche, die eingepasst wird */
  const o: AufbauPunkt = rahmen ? ursprung(rahmen) : { x: 0, y: 0 };
  const flaeche = useCallback((): (Kasten & { kopf: number }) | null => {
    if (!rahmen) return null;
    if (rahmen.id === BOARD_RAHMEN) { const u = boardUmriss(selectActiveBoard(useBoard.getState()).nodes); return u ? { ...u, kopf: 0 } : null; }
    const f = getInternalNode(rahmen.id);
    const w = f?.measured?.width ?? f?.width ?? 0; const h = f?.measured?.height ?? f?.height ?? 0;
    return f && w > 0 && h > 0 ? { x: f.internals.positionAbsolute.x, y: f.internals.positionAbsolute.y, w, h, kopf: 34 } : null;
  }, [rahmen, getInternalNode]);

  /* ---------- Schließen: anderes Board, Rahmen weg ---------- */
  const schliessen = useCallback(() => aufbauModusSetzen(null), []);
  useEffect(() => { if (modus && (modus.boardId !== boardId || !rahmen)) schliessen(); }, [modus, boardId, rahmen, schliessen]);

  /* ---------- Beginn: Auswahl weg, Rahmen einpassen (mit Platz für die Liste) ---------- */
  useEffect(() => {
    const st = useBoard.getState();
    if (st.focusCard) st.setFocusCard(null);
    const gewaehlt = selectActiveBoard(st).nodes.filter((n) => n.selected);
    if (gewaehlt.length) st.onNodesChange(gewaehlt.map((n) => ({ id: n.id, type: 'select' as const, selected: false })));
    document.documentElement.setAttribute('data-aufbau-modus', '');
    return () => { document.documentElement.removeAttribute('data-aufbau-modus'); document.documentElement.removeAttribute('data-aufbau-vorschau'); aufbauAnzeigeEnde(); };
  }, []);
  // Der eigene Rahmen ist im Modus Hintergrund: Ein Klick auf seine Fläche schwenkt, statt ihn zu wählen oder zu ziehen.
  // M604: Beim Aufbau des Boards gilt das für alle Rahmen (sie haben ihren eigenen Aufbau).
  useEffect(() => {
    if (!modus) return;
    const el = document.createElement('style');
    const id = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(modus.rahmen) : modus.rahmen;
    const sel = modus.rahmen === BOARD_RAHMEN ? '.react-flow__node-frame' : `.react-flow__node[data-id="${id}"]`;
    el.textContent = `${sel}, ${sel} * { pointer-events: none !important; }`;
    document.head.appendChild(el);
    return () => el.remove();
  }, [modus]);
  /** Einen Kasten (Board-Punkte) so einpassen, dass rechts (am Telefon unten) die Liste Platz hat */
  const einpassen = useCallback((k: Kasten, kopf = 0, dauer?: number) => {
    if (!(breite > 0) || !(k.w > 0) || !(k.h > 0)) return;
    const unten = schmal() ? Math.round(hoehe * 0.42) : 0; const rechts = schmal() ? 0 : LISTE_BREIT;
    const bw = breite - rechts; const bh = hoehe - unten; const rand = 40;
    const z = Math.max(minZoom, Math.min(maxZoom, Math.min((bw - 2 * rand) / k.w, (bh - 2 * rand) / (k.h + kopf))));
    void setViewport({ x: (bw - k.w * z) / 2 - k.x * z, y: (bh - (k.h + kopf) * z) / 2 - (k.y - kopf) * z, zoom: z }, { duration: bewegungRuhig() ? 0 : dauer ?? 420 });
  }, [breite, hoehe, minZoom, maxZoom, setViewport]);
  const eingepasst = useRef('');
  useEffect(() => {
    if (!modus || !(breite > 0) || eingepasst.current === modus.rahmen) return;
    const f = flaeche();
    if (!f) return;
    eingepasst.current = modus.rahmen;
    einpassen(f, f.kopf);
  }, [modus, breite, flaeche, einpassen]);
  /** M604: Kamera auf einen Ausschnitt (bezogen auf den Rahmen) bzw. zurück auf den ganzen Rahmen */
  const kameraZu = useCallback((a: AufbauAusschnitt | null, dauer?: number) => {
    if (a) { einpassen({ x: o.x + a.x, y: o.y + a.y, w: a.w, h: a.h }, 0, dauer); return; }
    const f = flaeche();
    if (f) einpassen(f, f.kopf, dauer);
  }, [einpassen, flaeche, o.x, o.y]);

  /* ---------- Schreiben: ein Rückgängig-Schritt je Änderung ---------- */
  const schreiben = useCallback((neu: AufbauSchritt[], auchAndere?: Map<string, AufbauSchritt[]>) => {
    if (!modus) return;
    const st = useBoard.getState();
    // M604: „Rahmen 0" liegt am Board, jeder andere Aufbau in den Daten seines Rahmens
    const setzen = (id: string, l: AufbauSchritt[]) => (id === BOARD_RAHMEN ? st.setBoardAufbau(modus.boardId, l) : st.updateNodeData(id, { aufbau: l.length ? l : undefined }));
    st.pushHistory();
    tippBuendelEnde();
    mutedHistory(() => {
      setzen(modus.rahmen, neu);
      for (const [id, l] of auchAndere ?? []) setzen(id, l);
    });
    tippBuendelEnde();
  }, [modus]);

  /* ---------- Was gehört zum Rahmen? ---------- */
  // M604: Zum Board-Aufbau gehört, was in keinem Rahmen liegt — Rahmen haben ihren eigenen Aufbau
  const mitglieder = useMemo(() => (!rahmen ? [] : rahmen.id === BOARD_RAHMEN ? ohneRahmen(nodes) : frameMembers(rahmen, nodes, true)), [rahmen, nodes]);
  const imRahmenIds = useMemo(() => new Set(mitglieder.map((n) => n.id)), [mitglieder]);
  const zielGehoert = useCallback((z: AufbauZiel): boolean => {
    if (!rahmen) return false;
    if (z.art === 'karte') return imRahmenIds.has(z.id);
    if (z.art === 'kante') {
      const e = edges.find((x) => x.id === z.id);
      return !!e && (imRahmenIds.has(e.source) || imRahmenIds.has(e.target)) && !(nodeMap.get(e.source)?.type === 'frame' && nodeMap.get(e.target)?.type === 'frame');
    }
    const s = (drawings ?? []).find((x) => x.id === z.id);
    if (!s) return false;
    if (rahmen.id === BOARD_RAHMEN) return s.seite == null;
    if (s.anchor && imRahmenIds.has(s.anchor)) return true;
    const m = strichMitte(s, nodeMap);
    return !!m && imRahmen(rahmen, m.x, m.y);
  }, [rahmen, imRahmenIds, edges, drawings, nodeMap]);
  /** Andere Aufbauten (Rahmen und Board) — ein Ziel gehört genau einem; ihre Auftritte dieses Ziels fallen dort weg */
  const andereOhne = useCallback((keys: Set<string>): Map<string, AufbauSchritt[]> => {
    const aus = new Map<string, AufbauSchritt[]>();
    if (!rahmen) return aus;
    const quellen: Array<[string, AufbauSchritt[]]> = nodes.filter((f) => f.type === 'frame' && f.id !== rahmen.id).map((f) => [f.id, aufbauVon(f)]);
    if (rahmen.id !== BOARD_RAHMEN) quellen.push([BOARD_RAHMEN, boardAufbau ?? []]);
    for (const [id, l] of quellen) {
      const trifft = (s: AufbauSchritt) => istAuftritt(s) && keys.has(zielSchluessel(s.ziel));
      if (l.some(trifft)) aus.set(id, l.filter((s) => !trifft(s)));
    }
    return aus;
  }, [rahmen, nodes, boardAufbau]);

  /* ---------- Gewählter Eintrag (M604): darunter seine Einstellungen; Bewegen/Hervorheben gelten seiner Karte ---------- */
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const gewaehltSchritt = liste.find((s) => s.id === gewaehlt);
  const gewaehltKarte = gewaehltSchritt && gewaehltSchritt.ziel.art === 'karte' && gewaehltSchritt.effekt !== KAMERA && nodeMap.has(gewaehltSchritt.ziel.id) ? gewaehltSchritt.ziel.id : null;
  // M605: Bewegen und Hervorheben gelten ganzen Karten — nicht ihren Teilen
  const karteGewaehlt = gewaehltKarte && !gewaehltSchritt?.ziel.teil ? gewaehltKarte : null;

  /* ---------- M605: Teile einer Karte (Diagramm, Notiz, Kanban, Tabelle, Bubbles; lib/aufbauTeile.ts) ----------
     „Teile einzeln aufbauen …" klappt in der Liste die Teile der gewählten Karte auf (Häkchen = eigener Schritt);
     ebenso wählt dann ein Klick auf einen Teil in der Karte. Teil-Schritte sind gewöhnliche Einträge der Liste
     (Ziel mit `teil`): Reihenfolge, Effekt, Auslösung, Dauer und Rückgängig wie bei allen anderen. */
  const [teilKarte, setTeilKarte] = useState<string | null>(null);
  const teilKarteRef = useRef(teilKarte); teilKarteRef.current = teilKarte;
  const teilNode = teilKarte ? nodeMap.get(teilKarte) : undefined;
  const karteTeile = useMemo(() => teileVon(teilNode) ?? [], [teilNode]);
  useEffect(() => { if (teilKarte && !teilNode) setTeilKarte(null); }, [teilKarte, teilNode]);
  const teilbar = gewaehltKarte && (teileVon(nodeMap.get(gewaehltKarte))?.length ?? 0) > 0 ? gewaehltKarte : null;
  const istTeilVon = (id: string, s: AufbauSchritt) => s.ziel.art === 'karte' && s.ziel.id === id && !!s.ziel.teil && istAuftritt(s);
  /** Ein neuer Teil-Schritt kommt hinter den letzten Eintrag seiner Karte (die Karte selbst oder ihre Teile), sonst ans Ende */
  const teilEinfuegen = (l: AufbauSchritt[], s: AufbauSchritt): AufbauSchritt[] => {
    let i = -1;
    l.forEach((x, j) => { if (x.ziel.art === 'karte' && x.ziel.id === s.ziel.id && x.effekt !== KAMERA) i = j; });
    const at = i < 0 ? l.length : i + 1;
    return [...l.slice(0, at), s, ...l.slice(at)];
  };
  const teilSchritt = (id: string, t: Pick<Teil, 'id' | 'art'>, start: AufbauStart = 'klick') => schrittNeu({ art: 'karte', id, teil: t.id }, start, teilEffekt(t));
  const teilArt = (id: string, teil: string): Teil['art'] => teileVon(nodeMap.get(id))?.find((t) => t.id === teil)?.art ?? (nodeMap.get(id)?.type === 'sheet' ? 'zeile' : 'block');
  /** Rückt ein „mit/nach vorigem" an den Anfang, wird es ein eigener Schritt (wie beim Herausnehmen, `ohne`) */
  const anfangKlick = (l: AufbauSchritt[]): AufbauSchritt[] => (l[0] && l[0].start !== 'klick' && liste[0]?.start === 'klick' ? [{ ...l[0], start: 'klick' }, ...l.slice(1)] : l);
  const teilUmschalten = (id: string, t: Teil) => {
    const i = liste.findIndex((s) => istTeilVon(id, s) && s.ziel.teil === t.id);
    if (i >= 0) { schreiben(ohne(liste, i)); return; }
    const neu = teilSchritt(id, t);
    zuletzt.current = neu.id;
    schreiben(teilEinfuegen(liste, neu), andereOhne(new Set([zielSchluessel(neu.ziel)])));
  };
  /** Vorschlag für die Teile einer Karte — ersetzt ihre bisherigen Teil-Schritte (an deren Stelle bzw. hinter die Karte) */
  const teileAuto = (id: string, weise: TeilWeise = 'einzeln') => {
    const n = nodeMap.get(id);
    const vorschlag = n ? teileAutomatisch(n, weise).map((x) => schrittNeu({ art: 'karte', id, teil: x.teil }, x.start, x.effekt)) : [];
    if (!vorschlag.length) { useBoard.getState().showToast('Diese Karte hat noch keine Teile, die sich aufbauen ließen.'); return; }
    const erster = liste.findIndex((s) => istTeilVon(id, s));
    const rest = anfangKlick(liste.filter((s) => !istTeilVon(id, s)));
    let neu: AufbauSchritt[];
    if (erster >= 0) neu = [...rest.slice(0, erster), ...vorschlag, ...rest.slice(erster)];
    else { neu = rest; for (const s of vorschlag) neu = teilEinfuegen(neu, s); }
    zuletzt.current = null;
    schreiben(neu, andereOhne(new Set(vorschlag.map((s) => zielSchluessel(s.ziel)))));
  };
  const teileLeeren = (id: string) => { if (liste.some((s) => istTeilVon(id, s))) schreiben(anfangKlick(liste.filter((s) => !istTeilVon(id, s)))); };
  /** Aufklappen; hat die Karte noch keine Teil-Schritte, steht gleich der Vorschlag da (abwählen geht mit einem Haken) */
  const teileOeffnen = (id: string) => {
    setTeilKarte(id);
    if (!liste.some((s) => istTeilVon(id, s))) teileAuto(id);
  };

  /* ---------- Klick auf ein Element ---------- */
  const zuletzt = useRef<string | null>(null);
  const [vorschau, setVorschau] = useState(false);
  const vorschauStopp = useRef<(() => void) | null>(null);
  const klick = useCallback((z: AufbauZiel) => {
    if (!rahmen) return;
    if (!zielGehoert(z)) {
      useBoard.getState().showToast(rahmen.id === BOARD_RAHMEN ? 'Das lässt sich hier nicht aufbauen – Rahmen haben ihren eigenen Aufbau.' : 'Das liegt nicht in diesem Rahmen – nur Elemente im Rahmen bauen ihn auf.');
      return;
    }
    const k = zielSchluessel(z);
    // Nur Auftritte zählen: Bewegen und Hervorheben derselben Karte sind eigene Einträge (M604)
    const i = liste.findIndex((s) => istAuftritt(s) && zielSchluessel(s.ziel) === k);
    if (i >= 0) {
      const s = liste[i];
      // Zweiter Klick auf das zuletzt gesetzte: „mit vorigem"; sonst (und beim dritten Klick) heraus
      if (zuletzt.current === s.id && s.start === 'klick' && i > 0) { schreiben(liste.map((x, j) => (j === i ? { ...x, start: 'mit' } : x))); return; }
      if (zuletzt.current === s.id) zuletzt.current = null;
      if (gewaehlt === s.id) setGewaehlt(null);
      schreiben(ohne(liste, i));
      return;
    }
    // Stand es im Aufbau eines anderen Rahmens, wandert es hierher (ein Ziel gehört genau einem Aufbau)
    // M605: Ein Teil kommt hinter die übrigen Einträge seiner Karte, mit dem Effekt seiner Art
    const neu = z.teil ? teilSchritt(z.id, { id: z.teil, art: teilArt(z.id, z.teil) }) : schrittNeu(z);
    zuletzt.current = neu.id;
    setGewaehlt(neu.id);
    schreiben(z.teil ? teilEinfuegen(liste, neu) : [...liste, neu], andereOhne(new Set([k])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rahmen, liste, schreiben, zielGehoert, andereOhne, gewaehlt]);

  // Klicks im Modus gehören dem Aufbau: Karten, Pfeile und Striche wählen statt bearbeiten. Die Fläche selbst
  // (schwenken, zoomen), die Liste, die Marken, Geisterkarten und Kamera-Ausschnitte bleiben, was sie sind.
  const klickRef = useRef(klick); klickRef.current = klick;
  useEffect(() => {
    const treffer = (e: PointerEvent | MouseEvent): AufbauZiel | null | 'durch' | 'nichts' => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('.react-flow') || t.closest('.aufbau-marke, .aufbau-liste, .aufbau-geist, .aufbau-kamera')) return 'durch';
      const st = useBoard.getState();
      const b = selectActiveBoard(st);
      // M605: Sind die Teile einer Karte aufgeklappt, wählt ein Klick in diese Karte ihre Teile (daneben: nichts)
      const tk = teilKarteRef.current;
      const knoten = tk ? t.closest<HTMLElement>('.react-flow__node[data-id]') : null;
      if (tk && knoten?.dataset.id === tk) {
        let teil = t.closest('[data-teil]')?.getAttribute('data-teil') ?? null;
        if (!teil) {
          // Notiz: der Block der obersten Ebene (BlockNote verschachtelt Blöcke in Blöcke)
          let bl = t.closest<HTMLElement>('.bn-block-outer'); let oben: HTMLElement | null = null;
          while (bl && knoten.contains(bl)) { oben = bl; bl = bl.parentElement?.closest<HTMLElement>('.bn-block-outer') ?? null; }
          teil = oben?.dataset.id ?? null;
        }
        return teil && teilDa(b.nodes.find((n) => n.id === tk), teil) ? { art: 'karte', id: tk, teil } : 'nichts';
      }
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const z = flaechenZoom();
      // Striche liegen über den Karten — zuerst sie (Abstand zur Linie, mindestens 8 Bildschirmpunkte)
      const karten = new Map(b.nodes.map((n) => [n.id, n]));
      let bester: { id: string; d: number } | null = null;
      for (const s of b.drawings ?? []) {
        if (s.seite != null || s.points.length === 0) continue;
        const a = s.anchor ? karten.get(s.anchor) : undefined;
        if (s.anchor && !a) continue;
        const d = abstand(p.x, p.y, s.points, a?.position.x ?? 0, a?.position.y ?? 0);
        if (d <= Math.max(8 / z, s.width) && (!bester || d < bester.d)) bester = { id: s.id, d };
      }
      if (bester) return { art: 'strich', id: bester.id };
      const kanteEl = t.closest<HTMLElement>('.react-flow__edge[data-id], .edge-label[data-edge-id]');
      if (kanteEl) return { art: 'kante', id: kanteEl.dataset.id ?? kanteEl.dataset.edgeId ?? '' };
      const karte = t.closest<HTMLElement>('.react-flow__node[data-id]');
      const m = aufbauModusStand();
      if (karte && karte.dataset.id && karte.dataset.id !== m?.rahmen && !(m?.rahmen === BOARD_RAHMEN && karte.classList.contains('react-flow__node-frame'))) return { art: 'karte', id: karte.dataset.id };
      return null;
    };
    const runter = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const z = treffer(e);
      if (z === 'durch') return;
      if (vorschauStopp.current) { vorschauStopp.current(); e.preventDefault(); e.stopPropagation(); return; }
      if (z === 'nichts') { e.preventDefault(); e.stopPropagation(); return; }
      if (!z) return;     // leere Fläche (auch der eigene Rahmen): schwenken wie immer
      e.preventDefault(); e.stopPropagation();
      klickRef.current(z);
    };
    // Der Klick danach (Knöpfe in Karten, Doppelklick = Fokus) darf nichts mehr auslösen
    const schlucken = (e: MouseEvent) => { const z = treffer(e); if (z && z !== 'durch') { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener('pointerdown', runter, true);
    window.addEventListener('click', schlucken, true);
    window.addEventListener('dblclick', schlucken, true);
    window.addEventListener('mousedown', schlucken, true);
    return () => {
      window.removeEventListener('pointerdown', runter, true);
      window.removeEventListener('click', schlucken, true);
      window.removeEventListener('dblclick', schlucken, true);
      window.removeEventListener('mousedown', schlucken, true);
    };
  }, [screenToFlowPosition]);

  /* ---------- M604: Kamera-Ausschnitt aufziehen ---------- */
  const [rechteckModus, setRechteckModus] = useState(false);
  const [rechteck, setRechteck] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  // Esc: erst Rechteck bzw. Vorschau, dann der Modus
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault(); e.stopImmediatePropagation();
      // M606: aus den Sprechernotizen erst nur heraus
      if ((e.target as HTMLElement | null)?.closest?.('.al-notizen textarea')) { (e.target as HTMLElement).blur(); return; }
      if (rechteckModus) { setRechteckModus(false); setRechteck(null); } else if (vorschauStopp.current) vorschauStopp.current();
      else if (teilKarteRef.current) setTeilKarte(null);    // M605: erst die aufgeklappten Teile
      else schliessen();
    };
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  }, [schliessen, rechteckModus]);

  /* ---------- Vorschau: den Aufbau einmal abspielen (M604: mit Bewegen, Abdunkeln und Kamera) ---------- */
  const vorschauStarten = useCallback(() => {
    if (!rahmen || vorschauStopp.current) return;
    const b = selectActiveBoard(useBoard.getState());
    const v = vorhandenAus(b.nodes, b.edges, b.drawings);
    const l = aufbauWirksam(aufbauVon(rahmen), v);
    if (!l.length) return;
    const { auto, klicks } = aufbauGruppen(l);
    const striche = new Map((b.drawings ?? []).map((s: Stroke) => [s.id, s]));
    const karten = new Map(b.nodes.map((n) => [n.id, n]));
    const mit = rahmen.id === BOARD_RAHMEN ? b.nodes.filter((n) => !n.archived) : frameMembers(rahmen, b.nodes, true);
    const kantenVon = new Map<string, string[]>();
    for (const e of b.edges) for (const id of [e.source, e.target]) { const x = kantenVon.get(id); if (x) x.push(e.id); else kantenVon.set(id, [e.id]); }
    const timer: number[] = [];
    let kameraBewegt = false;
    const ende = () => {
      timer.forEach((t) => clearTimeout(t));
      anhalten(); versteckenSetzen(new Set()); dunkelSetzen(new Set(), false); lageSetzen(null);
      if (kameraBewegt) kameraZu(null);
      vorschauStopp.current = null; setVorschau(false);
      document.documentElement.removeAttribute('data-aufbau-vorschau');
    };
    vorschauStopp.current = ende;
    setVorschau(true);
    document.documentElement.setAttribute('data-aufbau-vorschau', '');
    let vor = reiseVersteckt([rahmen], 0, -1, b.edges, b.drawings, v, karten);
    versteckenSetzen(vor);
    const gruppen = auto.length ? [auto, ...klicks] : klicks;
    let ab = 250;
    gruppen.forEach((g, i) => {
      const stufe = auto.length ? i : i + 1;
      const plan = aufbauZeitplan(g, (s) => dauerVon(s, striche));
      const lang = plan.reduce((m, p) => Math.max(m, p.bis), 0);
      timer.push(window.setTimeout(() => {
        const jetzt = reiseVersteckt([rahmen], 0, stufe, b.edges, b.drawings, v, karten);
        const eigene = new Set(g.map((s) => zielSchluessel(s.ziel)));
        const folgen = [...vor].filter((k) => !jetzt.has(k) && !eigene.has(k));
        vor = jetzt;
        versteckenSetzen(jetzt);
        const gleiten = new Map<string, Gleiten>();
        for (const p of plan) if (p.s.effekt === BEWEGEN && p.s.ziel.art === 'karte') gleiten.set(p.s.ziel.id, { ab: p.ab, ms: p.bis - p.ab });
        lageWechseln(reiseLage([rahmen], 0, stufe, karten, v), gleiten, kantenVon);
        dunkelSetzen(reiseDunkel(rahmen, l, stufe, mit, b.edges, b.drawings, karten, jetzt), true);
        const k = plan.find((p) => p.s.effekt === KAMERA);
        if (k) { kameraBewegt = true; const a = kameraBei(l, stufe); timer.push(window.setTimeout(() => kameraZu(a, bewegungRuhig() ? 0 : k.bis - k.ab), k.ab)); }
        gruppeAbspielen(g, { striche, zoom: flaechenZoom(), folgen });
      }, ab));
      ab += lang + (bewegungRuhig() ? 350 : 650);
    });
    // Steht die Kamera am Ende noch auf einem Ausschnitt, fährt das Ende des Rahmens zurück (wie in der Reise)
    if (kameraBei(l, klicks.length)) { timer.push(window.setTimeout(() => { kameraZu(null); kameraBewegt = false; }, ab)); ab += 900; }
    timer.push(window.setTimeout(ende, ab + 600));
  }, [rahmen, kameraZu]);
  useEffect(() => () => vorschauStopp.current?.(), []);

  /* ---------- Liste: umsortieren, Effekt, Auslösung ---------- */
  const griffe = useRef(new Map<string, HTMLButtonElement>());
  const fokusNach = useRef<string | null>(null);
  useEffect(() => {
    if (!fokusNach.current) return;
    griffe.current.get(fokusNach.current)?.focus();
    fokusNach.current = null;
  });
  const umsortieren = (von: number, nach: number) => {
    if (nach < 0 || nach >= liste.length || von === nach) return;
    fokusNach.current = liste[von].id;
    schreiben(verschieben(liste, von, nach));
  };
  const griffTaste = (e: ReactKeyboardEvent, i: number) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); umsortieren(i, i + (e.key === 'ArrowUp' ? -1 : 1)); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); umsortieren(i, e.key === 'Home' ? 0 : liste.length - 1); }
  };
  const [zug, setZug] = useState<{ von: number; nach: number } | null>(null);
  const zugRef = useRef(zug); zugRef.current = zug;
  const listeRef = useRef<HTMLOListElement>(null);
  const griffRunter = (e: ReactPointerEvent, i: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setZug({ von: i, nach: i });
  };
  const griffZiehen = (e: ReactPointerEvent) => {
    const z = zugRef.current;
    if (!z || !listeRef.current) return;
    const zeilen = [...listeRef.current.querySelectorAll<HTMLElement>(':scope > li')];
    // Die Zeile unter dem Zeiger ist der neue Platz
    let nach = zeilen.length - 1;
    for (let j = 0; j < zeilen.length; j += 1) if (e.clientY < zeilen[j].getBoundingClientRect().bottom) { nach = j; break; }
    if (nach !== z.nach) setZug({ ...z, nach });
  };
  const griffHoch = () => { const z = zugRef.current; setZug(null); if (z && z.nach !== z.von) umsortieren(z.von, z.nach); };
  /** Einen Eintrag ändern (ein Rückgängig-Schritt) */
  const aendern = (id: string, teil: Partial<AufbauSchritt>, ohneFeld?: Array<keyof AufbauSchritt>) => schreiben(liste.map((x) => {
    if (x.id !== id) return x;
    const neu = { ...x, ...teil } as AufbauSchritt;
    for (const f of ohneFeld ?? []) delete neu[f];
    return neu;
  }));

  /* ---------- M604: Lage einer Karte am Ende der Liste (Start einer neuen Bewegung) und Wege der Bewegungen ---------- */
  const lageAmEnde = (id: string, bis = liste.length): AufbauPunkt | null => {
    const n = nodeMap.get(id);
    if (!n) return null;
    const l = aufbauLage(liste.slice(0, bis), Number.MAX_SAFE_INTEGER);
    const p = l.get(id);
    if (p) return p;
    const a = lageAufFlaeche(n, nodeMap);
    return { x: a.x - o.x, y: a.y - o.y };
  };
  const neuBewegen = (id: string) => {
    const da = lageAmEnde(id);
    if (!da) return;
    const s = { ...schrittNeu({ art: 'karte', id }, 'klick', 'bewegen'), nach: { x: Math.round(da.x + BEWEGEN_WEG), y: Math.round(da.y) } };
    setGewaehlt(s.id); zuletzt.current = null;
    schreiben([...liste, s]);
  };
  const neuHervorheben = (id: string) => {
    const s = { ...schrittNeu({ art: 'karte', id }, 'klick', 'hervorheben'), abdunkeln: true };
    setGewaehlt(s.id); zuletzt.current = null;
    schreiben([...liste, s]);
  };
  /** Der sichtbare Teil der Fläche (ohne die Liste), in Punkten bezogen auf den Rahmen */
  const sichtbar = (): AufbauAusschnitt | null => {
    const r = document.querySelector('.react-flow')?.getBoundingClientRect();
    if (!r) return null;
    const re = schmal() ? r.right : r.right - LISTE_BREIT;
    const un = schmal() ? r.bottom - Math.round(r.height * 0.42) : r.bottom;
    const a = screenToFlowPosition({ x: r.left, y: r.top }); const b = screenToFlowPosition({ x: re, y: un });
    return { x: Math.round(a.x - o.x), y: Math.round(a.y - o.y), w: Math.max(1, Math.round(b.x - a.x)), h: Math.max(1, Math.round(b.y - a.y)) };
  };
  const kameraSetzen = (a: AufbauAusschnitt) => {
    if (gewaehltSchritt?.effekt === KAMERA) { aendern(gewaehltSchritt.id, { ansicht: a }); return; }
    const s = { ...schrittNeu({ art: 'karte', id: rahmen?.id ?? BOARD_RAHMEN }, 'klick', 'kamera'), ansicht: a };
    setGewaehlt(s.id); zuletzt.current = null;
    schreiben([...liste, s]);
  };
  const rechteckRunter = (e: ReactPointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setRechteck({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
  };
  const rechteckZiehen = (e: ReactPointerEvent) => { if (rechteck) setRechteck({ ...rechteck, x1: e.clientX, y1: e.clientY }); };
  const rechteckHoch = () => {
    const r = rechteck; setRechteck(null); setRechteckModus(false);
    if (!r || Math.abs(r.x1 - r.x0) < 12 || Math.abs(r.y1 - r.y0) < 12) return;
    const a = screenToFlowPosition({ x: Math.min(r.x0, r.x1), y: Math.min(r.y0, r.y1) });
    const b = screenToFlowPosition({ x: Math.max(r.x0, r.x1), y: Math.max(r.y0, r.y1) });
    kameraSetzen({ x: Math.round(a.x - o.x), y: Math.round(a.y - o.y), w: Math.round(b.x - a.x), h: Math.round(b.y - a.y) });
  };

  /* ---------- M604: Geisterkarte ziehen (Ziel einer Bewegung) ---------- */
  const [geistZug, setGeistZug] = useState<{ id: string; dx: number; dy: number; sx: number; sy: number } | null>(null);
  const geistRunter = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setGewaehlt(id);
    setGeistZug({ id, dx: 0, dy: 0, sx: e.clientX, sy: e.clientY });
  };
  const geistZiehen = (e: ReactPointerEvent) => {
    if (!geistZug) return;
    const z = flaechenZoom();
    setGeistZug({ ...geistZug, dx: (e.clientX - geistZug.sx) / z, dy: (e.clientY - geistZug.sy) / z });
  };
  const geistHoch = () => {
    const g = geistZug; setGeistZug(null);
    const s = g && liste.find((x) => x.id === g.id);
    if (!g || !s?.nach || (Math.abs(g.dx) < 1 && Math.abs(g.dy) < 1)) return;
    aendern(s.id, { nach: { x: Math.round(s.nach.x + g.dx), y: Math.round(s.nach.y + g.dy) } });
  };

  const zielName = (s: AufbauSchritt): { art: string; text: string } => zielNameVon(s, nodeMap, edges);

  /* ---------- Marken: an der Karte oben links, in der Mitte des Pfeils, am Anfang des Strichs ----------
     M606: Ein Eintrag „mit/nach vorigem" trägt keine eigene Nummer mehr, sondern einen Ring — er gehört zur Gruppe der
     Nummer davor (vorher stand dieselbe Nummer zweimal nebeneinander, z. B. an Pfeil und Form). Zeigt der Zeiger auf
     eine Marke, heben sich alle Marken ihrer Gruppe hervor. */
  const [gruppeZeigt, setGruppeZeigt] = useState<number | null>(null);
  const folger = (s: AufbauSchritt, i: number) => s.start !== 'klick' && (nummern[i] ?? 0) > 0;
  const gruppeProps = (i: number) => ({
    'data-gruppe': nummern[i] || 0,
    onPointerEnter: () => setGruppeZeigt(nummern[i] || 0), onPointerLeave: () => setGruppeZeigt(null),
    onFocus: () => setGruppeZeigt(nummern[i] || 0), onBlur: () => setGruppeZeigt(null),
  });
  const gruppeKlasse = (i: number) => (gruppeZeigt !== null && (nummern[i] || 0) === gruppeZeigt ? ' gruppe-an' : '');
  const zusatzJe = new Map<string, number>();
  const marken = liste.map((s, i) => {
    if (s.effekt === KAMERA || s.effekt === BEWEGEN || s.ziel.teil || !zielDa(s.ziel, vorhanden)) return null;     // M604: an Ausschnitt bzw. Geisterkarte; M605: Teile unten
    let x = 0; let y = 0;
    if (s.ziel.art === 'karte') { const n = nodeMap.get(s.ziel.id)!; const a = lageAufFlaeche(n, nodeMap); x = a.x; y = a.y; }
    else if (s.ziel.art === 'kante') {
      const e = edges.find((q) => q.id === s.ziel.id) as Edge;
      const a = nodeMap.get(e.source); const b = nodeMap.get(e.target);
      if (!a || !b) return null;
      const m = (n: AppNode) => ({ x: n.position.x + masse(n).w / 2, y: n.position.y + masse(n).h / 2 });
      x = (m(a).x + m(b).x) / 2; y = (m(a).y + m(b).y) / 2;
    } else {
      const st = (drawings ?? []).find((q) => q.id === s.ziel.id);
      const an = st?.anchor ? nodeMap.get(st.anchor) : undefined;
      if (!st?.points.length) return null;
      x = st.points[0][0] + (an?.position.x ?? 0); y = st.points[0][1] + (an?.position.y ?? 0);
    }
    const name = zielName(s);
    // Mehrere Marken an derselben Karte (Hervorheben): nebeneinander
    const k = zielSchluessel(s.ziel);
    const nr = s.effekt === HERVORHEBEN ? (zusatzJe.get(k) ?? 0) + 1 : 0;
    if (nr) zusatzJe.set(k, nr);
    const ring = !nr && folger(s, i);
    return (
      <button key={s.id} type="button" className={`aufbau-marke nodrag nopan${s.ziel.art === 'karte' ? ' an-karte' : ' an-linie'}${s.start !== 'klick' ? ' mit' : ''}${ring ? ' ring' : ''}${nr ? ' zusatz' : ''}${gewaehlt === s.id ? ' gewaehlt' : ''}${gruppeKlasse(i)}`} data-taste="aufbau-marke" data-ziel={k} data-effekt={s.effekt}
        style={{ left: x, top: y, ...(nr ? { ['--k' as string]: nr } : {}) }} onClick={() => (nr ? setGewaehlt(s.id) : klick(s.ziel))} {...gruppeProps(i)}
        aria-label={nr ? `Schritt ${nummern[i]}: Hervorheben – wählen` : ring ? `Schritt ${nummern[i]} (${s.start === 'mit' ? 'mit vorigem' : 'nach vorigem'}): ${name.art} – herausnehmen` : `Schritt ${nummern[i]}: ${name.art} – herausnehmen`}
        title={nr ? 'Hervorheben' : s.start === 'mit' ? `Mit vorigem (Schritt ${nummern[i]})` : s.start === 'nach' ? `Nach vorigem (Schritt ${nummern[i]})` : undefined}>
        {nr ? <><ITarget size={12} />{nummern[i] || 'A'}</> : ring ? null : nummern[i] || 'A'}
      </button>
    );
  });
  /* M605: Marken an den Teilen — gemessen im gezeichneten Bild der Karte (Lage auf der Fläche), neu, sobald sich die
     Karte ändert (ein Diagramm zeichnet sich nachgeladen, ein Ticket kommt dazu). Oben links am Teil, an einer Kante mittig. */
  const MARKE_PX = 24;      // Höhe einer Teil-Marke (22 px, styles/35-rahmen-reise.css) samt Luft
  const teilSchluessel = liste.filter((s) => s.ziel.teil && istAuftritt(s)).map((s) => `${s.id}|${s.ziel.id}|${s.ziel.teil}`).join(',');
  const [teilLagen, setTeilLagen] = useState<Record<string, { x: number; y: number; kante: boolean; form: boolean }>>({});
  const listeJetzt = useRef(liste); listeJetzt.current = liste;
  // M606: Die Marke hat feste Bildschirm-Größe, die Beschriftung zoomt mit — ob die Marke auf der Linie Platz hat, hängt
  // am Zoom. Neu messen in groben Stufen (≈ 9 %), nicht bei jedem Bild der Zoom-Geste.
  const zoomStufe = useRfStore((st) => Math.round(Math.log2(st.transform[2] || 1) * 8));
  useEffect(() => {
    if (!teilSchluessel) { setTeilLagen((a) => (Object.keys(a).length ? {} : a)); return; }
    let bild = 0;
    const messen = () => {
      bild = 0;
      const aus: Record<string, { x: number; y: number; kante: boolean; form: boolean }> = {};
      const punkte: Array<{ id: string; karte: string; pt: { x: number; y: number }; kante: boolean; form: boolean }> = [];
      for (const s of listeJetzt.current) {
        if (!s.ziel.teil || !istAuftritt(s)) continue;
        const els = teilElemente(s.ziel.id, s.ziel.teil).filter((e) => e.getClientRects().length > 0);
        const kante = s.ziel.teil.includes('->');
        // M606: Marken liegen neben dem Inhalt, nie darüber — am Pfeil auf der Linie, aber vor der Beschriftung (die
        // sitzt in der Mitte), an einer Form außen vor ihrer oberen linken Ecke, sonst links vor dem Teil
        const pfad = kante ? els.find((e) => typeof (e as unknown as SVGGeometryElement).getTotalLength === 'function') as unknown as SVGGeometryElement | undefined : undefined;
        const el = els[0];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const form = !kante && el instanceof SVGElement;
        let pt = { x: r.left, y: r.top + Math.min(r.height / 2, 13) };
        if (pfad) {
          // Auf der Linie, wo keine Beschriftung steht (die Marke hat feste Bildschirm-Größe, M527: im weiten Zoom ist
          // der Pfeil kürzer als Beschriftung plus Marke) — sonst außen vor die obere linke Ecke der Beschriftung
          const l = pfad.getTotalLength(); const m = pfad.getScreenCTM();
          const schilder = [...(el.closest('.react-flow__node')?.querySelectorAll('.edgeLabel, .nodeLabel') ?? [])]
            .map((x) => x.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
          const frei = (p: { x: number; y: number }) => !schilder.some((b) => p.x > b.left - 12 && p.x < b.right + 12 && p.y > b.top - 12 && p.y < b.bottom + 12);
          let gefunden = false;
          if (m) for (const f of [0.3, 0.22, 0.15, 0.4, 0.7, 0.8, 0.1]) {
            const q = pfad.getPointAtLength(l * f);
            pt = { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f };
            if (frei(pt)) { gefunden = true; break; }
          }
          if (!gefunden && m) {
            const q = pfad.getPointAtLength(l * 0.5); const mitte = { x: m.a * q.x + m.c * q.y + m.e, y: m.b * q.x + m.d * q.y + m.f };
            const b = schilder.sort((a, c) => Math.hypot(a.left + a.width / 2 - mitte.x, a.top + a.height / 2 - mitte.y) - Math.hypot(c.left + c.width / 2 - mitte.x, c.top + c.height / 2 - mitte.y))[0];
            if (b) pt = { x: b.left - 12, y: b.top - 12 };
          }
        } else if (kante) pt = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        else if (form) pt = { x: r.left, y: r.top };
        punkte.push({ id: s.id, karte: s.ziel.id, pt, kante, form });
      }
      // Kurze Zeilen im weiten Zoom (Absätze, Tickets): die Marken links davor lägen übereinander — dann rückt die
      // spätere eine Markenbreite weiter nach links (Bildschirm-Punkte: die Marken haben feste Größe, M527)
      const belegt: Array<{ x: number; y: number }> = [];
      for (const q of punkte) {
        if (!q.kante && !q.form) {
          let x = q.pt.x;
          while (belegt.some((b) => Math.abs(b.x - x) < MARKE_PX && Math.abs(b.y - q.pt.y) < MARKE_PX)) x -= MARKE_PX;
          q.pt = { x, y: q.pt.y };
        }
        belegt.push(q.pt);
        const p = screenToFlowPosition(q.pt);
        aus[q.id] = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, kante: q.kante, form: q.form };
      }
      setTeilLagen((a) => (JSON.stringify(a) === JSON.stringify(aus) ? a : aus));
    };
    const bald = () => { if (!bild) bild = requestAnimationFrame(messen); };
    bald();
    const ids = [...new Set(teilSchluessel.split(',').map((x) => x.split('|')[1]))];
    const mo = new MutationObserver(bald);
    const ro = new ResizeObserver(bald);
    for (const id of ids) {
      const k = document.querySelector(`.react-flow__node[data-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(id) : id}"]`);
      if (k) { mo.observe(k, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-teil', 'transform'] }); ro.observe(k); }
    }
    window.addEventListener('resize', bald);
    return () => { cancelAnimationFrame(bild); mo.disconnect(); ro.disconnect(); window.removeEventListener('resize', bald); };
  }, [teilSchluessel, nodes, screenToFlowPosition, zoomStufe]);
  const teilMarken = liste.map((s, i) => {
    const l = s.ziel.teil && istAuftritt(s) ? teilLagen[s.id] : undefined;
    if (!l) return null;
    const name = zielName(s);
    const ring = folger(s, i);
    return (
      <button key={s.id} type="button" className={`aufbau-marke an-teil nodrag nopan${l.kante ? ' an-kante' : l.form ? ' an-form' : ''}${s.start !== 'klick' ? ' mit' : ''}${ring ? ' ring' : ''}${gewaehlt === s.id ? ' gewaehlt' : ''}${gruppeKlasse(i)}`}
        data-taste="aufbau-teil-marke" data-ziel={zielSchluessel(s.ziel)} style={{ left: l.x, top: l.y }} onClick={() => klick(s.ziel)} {...gruppeProps(i)}
        aria-label={ring ? `Schritt ${nummern[i]} (${s.start === 'mit' ? 'mit vorigem' : 'nach vorigem'}): ${name.art} ${name.text} – herausnehmen` : `Schritt ${nummern[i]}: ${name.art} ${name.text} – herausnehmen`}
        title={s.start === 'mit' ? `Mit vorigem (Schritt ${nummern[i]})` : s.start === 'nach' ? `Nach vorigem (Schritt ${nummern[i]})` : undefined}>
        {ring ? null : nummern[i] || 'A'}
      </button>
    );
  });
  /* M604: Geisterkarten (Ziel jeder Bewegung) samt gestricheltem Weg, und die Kamera-Ausschnitte */
  const wege: Array<{ id: string; x0: number; y0: number; x1: number; y1: number }> = [];
  const geister = liste.map((s, i) => {
    if (s.effekt !== BEWEGEN || s.ziel.art !== 'karte' || !s.nach) return null;
    const n = nodeMap.get(s.ziel.id);
    const von = lageAmEnde(s.ziel.id, i);
    if (!n || !von) return null;
    const g = masse(n);
    const zg = geistZug?.id === s.id ? geistZug : null;
    const x = o.x + s.nach.x + (zg?.dx ?? 0); const y = o.y + s.nach.y + (zg?.dy ?? 0);
    wege.push({ id: s.id, x0: o.x + von.x + g.w / 2, y0: o.y + von.y + g.h / 2, x1: x + g.w / 2, y1: y + g.h / 2 });
    return (
      <div key={s.id} className={`aufbau-geist nodrag nopan${gewaehlt === s.id ? ' gewaehlt' : ''}${zg ? ' zieht' : ''}`} data-taste="aufbau-geist" data-schritt={s.id}
        role="button" tabIndex={0} aria-label={`Ziel der Bewegung (Schritt ${nummern[i]}) – ziehen`}
        style={{ left: x, top: y, width: g.w, height: g.h }}
        onPointerDown={(e) => geistRunter(e, s.id)} onPointerMove={geistZiehen} onPointerUp={geistHoch} onPointerCancel={() => setGeistZug(null)}
        onKeyDown={(e) => {
          const d = ({ ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] } as Record<string, number[]>)[e.key];
          if (!d || !s.nach) return;
          e.preventDefault(); e.stopPropagation();
          const f = e.shiftKey ? 5 : 1;
          aendern(s.id, { nach: { x: s.nach.x + d[0] * f, y: s.nach.y + d[1] * f } });
        }}>
        <span className="ag-marke"><IMoveTo size={12} />{nummern[i] || 'A'}</span>
        <span className="ag-text" translate="no">{kuerzen(kartenText(n), 24)}</span>
      </div>
    );
  });
  const kameras = liste.map((s, i) => {
    if (s.effekt !== KAMERA || !s.ansicht) return null;
    const a = s.ansicht;
    return (
      <button key={s.id} type="button" className={`aufbau-kamera nodrag nopan${gewaehlt === s.id ? ' gewaehlt' : ''}`} data-taste="aufbau-kamera" data-schritt={s.id}
        style={{ left: o.x + a.x, top: o.y + a.y, width: a.w, height: a.h }} onClick={() => setGewaehlt(s.id)}
        aria-label={`Kamera-Ausschnitt (Schritt ${nummern[i]}) – wählen`}>
        <span className="ak-marke"><IZoomIn size={12} />{nummern[i] || 'A'}</span>
      </button>
    );
  });

  if (!modus || !rahmen) return null;
  const titel = rahmen.id === BOARD_RAHMEN ? `Ganzes Board: ${(rahmen.data as { name?: string }).name || 'Board'}` : (rahmen.data as { name?: string }).name || 'Rahmen';
  const leer = liste.length === 0;
  const rq = rechteck ? { left: Math.min(rechteck.x0, rechteck.x1), top: Math.min(rechteck.y0, rechteck.y1), width: Math.abs(rechteck.x1 - rechteck.x0), height: Math.abs(rechteck.y1 - rechteck.y0) } : null;
  return (
    <>
      <AnsichtPortal>
        <div className="aufbau-marken">
          <svg className="aufbau-wege" aria-hidden="true">
            <defs><marker id="aufbau-weg-spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker></defs>
            {wege.map((w) => <line key={w.id} x1={w.x0} y1={w.y0} x2={w.x1} y2={w.y1} markerEnd="url(#aufbau-weg-spitze)" className={gewaehlt === w.id ? 'gewaehlt' : undefined} data-weg={w.id} />)}
          </svg>
          {kameras}{geister}{marken}{teilMarken}
        </div>
      </AnsichtPortal>
      {rechteckModus && (
        <div className="aufbau-rechteck-flaeche" data-taste="aufbau-rechteck-flaeche" onPointerDown={rechteckRunter} onPointerMove={rechteckZiehen} onPointerUp={rechteckHoch}
          onPointerCancel={() => setRechteck(null)} aria-label="Ausschnitt aufziehen" role="application">
          {rq && <div className="aufbau-rechteck" style={rq} />}
        </div>
      )}
      <aside className="aufbau-liste" role="region" aria-label="Aufbau festlegen" data-taste="aufbau-liste" data-vorschau={vorschau ? '' : undefined}>
        <header className="al-kopf">
          <div>
            <h2>Aufbau</h2>
            <p className="al-rahmen" translate="no">{titel}</p>
          </div>
          <button type="button" className="al-zu" onClick={schliessen} aria-label="Aufbau schließen" title="Fertig (Esc)"><IX size={16} /></button>
        </header>
        <p className="al-hinweis">{rechteckModus ? 'Ziehe auf der Fläche ein Rechteck auf – dorthin fährt die Kamera. Esc bricht ab.' : leer
          ? 'Klicke Karten, Pfeile und Zeichnungen in der Reihenfolge an, in der sie erscheinen sollen – oder lass dir einen Vorschlag machen.'
          : 'Klick auf ein weiteres Element: nächster Schritt. Noch einmal aufs zuletzt gesetzte: mit vorigem. Klick auf eine Nummer: herausnehmen.'}</p>
        {/* M604: Bewegen und Hervorheben für die Karte des gewählten Eintrags, Kamera für den Rahmen */}
        <div className="al-werkzeuge" role="group" aria-label="Weitere Schritte">
          <button type="button" className="al-knopf" data-taste="aufbau-bewegen" disabled={!karteGewaehlt} onClick={() => karteGewaehlt && neuBewegen(karteGewaehlt)}
            title={karteGewaehlt ? 'Die gewählte Karte gleitet an eine andere Stelle' : 'Erst eine Karte in der Liste wählen'}><IMoveTo size={14} /> Bewegen</button>
          <button type="button" className="al-knopf" data-taste="aufbau-hervorheben" disabled={!karteGewaehlt} onClick={() => karteGewaehlt && neuHervorheben(karteGewaehlt)}
            title={karteGewaehlt ? 'Die gewählte Karte pulsiert, der Rest tritt zurück' : 'Erst eine Karte in der Liste wählen'}><ITarget size={14} /> Hervorheben</button>
          <button type="button" className="al-knopf" data-taste="aufbau-kamera-hier" onClick={() => { const a = sichtbar(); if (a) kameraSetzen(a); }}
            title="Der jetzt sichtbare Ausschnitt wird ein Kamera-Schritt (vorher hinzoomen)"><IZoomIn size={14} /> Kamera hier</button>
          <button type="button" className="al-knopf" data-taste="aufbau-kamera-rechteck" aria-pressed={rechteckModus} onClick={() => { setRechteckModus(!rechteckModus); setRechteck(null); }}
            title="Einen Ausschnitt auf der Fläche aufziehen"><ICrop size={14} /> Ausschnitt</button>
          {/* M605: Teile der gewählten Karte (Knoten, Absätze, Tickets, Zeilen, Ideen) einzeln */}
          <button type="button" className="al-knopf" data-taste="aufbau-teile" disabled={!teilbar} aria-expanded={!!teilbar && teilKarte === teilbar}
            onClick={() => { if (teilbar) { if (teilKarte === teilbar) setTeilKarte(null); else teileOeffnen(teilbar); } }}
            title={teilbar ? 'Formen, Absätze, Tickets, Zeilen oder Ideen der Karte nacheinander erscheinen lassen' : 'Erst ein Diagramm, eine Notiz, ein Kanban, eine Tabelle oder Ideen in der Liste wählen'}>
            <IStack size={14} /> Teile einzeln aufbauen …
          </button>
        </div>
        {teilKarte && teilNode && (
          <section className="al-teile" data-taste="aufbau-teile-liste" aria-label="Teile der Karte">
            <header className="alt-kopf">
              <span className="al-art">{ARTEN[teilNode.type ?? ''] ?? 'Karte'}</span>
              <span className="al-text" translate="no">{kuerzen(kartenText(teilNode), 26)}</span>
              <button type="button" className="al-zu klein" data-taste="aufbau-teile-zu" onClick={() => setTeilKarte(null)} aria-label="Teile zuklappen" title="Zuklappen (Esc)"><IX size={14} /></button>
            </header>
            <p className="al-tipp">Haken: der Teil erscheint als eigener Schritt. Du kannst Teile auch direkt in der Karte anklicken.</p>
            {karteTeile.length ? (
              <ul className="alt-liste" aria-label="Teile">
                {karteTeile.map((t) => {
                  const i = liste.findIndex((x) => istTeilVon(teilKarte, x) && x.ziel.teil === t.id);
                  return (
                    <li key={t.id} className={`alt-teil${t.in ? ' innen' : ''}${i >= 0 ? ' an' : ''}`} data-teil-zeile={t.id}>
                      <label>
                        <input type="checkbox" checked={i >= 0} data-taste="aufbau-teil-haken" onChange={() => teilUmschalten(teilKarte, t)} />
                        <span className="alt-nr" aria-hidden="true">{i >= 0 ? nummern[i] || 'A' : ''}</span>
                        <span className="alt-art">{TEIL_ART_NAME[t.art]}</span>
                        <span className="al-text" translate="no">{t.text}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="al-tipp">Diese Karte hat noch keine Teile.</p>}
            <div className="al-reihe">
              {teilWeisen(teilNode).map((w) => (
                <button key={w} type="button" className="al-knopf klein" data-taste={`aufbau-teile-auto-${w}`} onClick={() => teileAuto(teilKarte, w)}
                  title={w === 'gruppe' ? 'Ein Schritt je Spalte bzw. Gruppe' : 'Reihenfolge der Karte, Pfeile nach ihren Formen'}>
                  <IWand size={13} /> {w === 'gruppe' ? (teilNode.type === 'kanban' ? 'Je Spalte' : 'Nach Gruppe') : 'Automatisch'}
                </button>
              ))}
              <button type="button" className="al-knopf klein leise" data-taste="aufbau-teile-leeren" onClick={() => teileLeeren(teilKarte)}>Keine Teile</button>
            </div>
          </section>
        )}
        {!leer && (
          <ol className="al-schritte" ref={listeRef} aria-label="Schritte">
            {liste.map((s, i) => {
              const da = s.effekt === KAMERA || zielDa(s.ziel, vorhanden);
              const name = zielName(s);
              const effekte = s.effekt === KAMERA ? [KAMERA] : effekteFuer(s.ziel.art === 'kante' || s.ziel.art === 'strich' ? s.ziel.art : 'karte', s.ziel.teil);
              const wirdZiel = zug && zug.nach === i && zug.von !== i;
              const offen = gewaehlt === s.id;
              const vorgabe = dauerVon({ ...s, dauer: undefined });
              return (
                <li key={s.id} className={`al-schritt${s.ziel.teil ? ' teil' : ''}${s.start !== 'klick' ? ' mit' : ''}${!da ? ' fehlt' : ''}${zug?.von === i ? ' zieht' : ''}${wirdZiel ? ' ziel' : ''}${offen ? ' gewaehlt' : ''}`} data-ziel={zielSchluessel(s.ziel)} data-effekt={s.effekt} data-taste="aufbau-schritt">
                  <button type="button" className="al-griff" ref={(el) => { if (el) griffe.current.set(s.id, el); else griffe.current.delete(s.id); }}
                    aria-label={`Schritt ${i + 1} verschieben (Pfeiltasten)`} title="Ziehen oder Pfeiltasten: umsortieren"
                    onKeyDown={(e) => griffTaste(e, i)} onPointerDown={(e) => griffRunter(e, i)} onPointerMove={griffZiehen} onPointerUp={griffHoch} onPointerCancel={() => setZug(null)}>
                    <IGriff size={14} />
                  </button>
                  <span className="al-nr" aria-hidden="true">{nummern[i] || 'A'}</span>
                  <button type="button" className="al-name" aria-expanded={offen} data-taste="aufbau-wahl" onClick={() => setGewaehlt(offen ? null : s.id)} title={offen ? 'Einstellungen zuklappen' : 'Wählen: Dauer, Pause und mehr'}>
                    <span className="al-art">{name.art}</span>
                    {name.text && <span className="al-text" translate="no">{name.text}</span>}
                    {!da && <span className="al-text">(gelöscht)</span>}
                  </button>
                  <select className="al-effekt" value={s.effekt} aria-label={`Effekt für Schritt ${i + 1}`} disabled={s.effekt === KAMERA}
                    onChange={(e) => {
                      const effekt = e.target.value;
                      const da2 = effekt === BEWEGEN && !s.nach ? lageAmEnde(s.ziel.id, i) : null;
                      aendern(s.id, { effekt, ...(da2 ? { nach: { x: Math.round(da2.x + BEWEGEN_WEG), y: Math.round(da2.y) } } : {}) });
                    }}>
                    {!effekte.includes(s.effekt as never) && <option value={s.effekt}>{s.effekt}</option>}
                    {EFFEKTE.filter((x) => effekte.includes(x.wert as never)).map((x) => <option key={x.wert} value={x.wert}>{x.label}</option>)}
                  </select>
                  <select className="al-start" value={s.start} aria-label={`Auslösung für Schritt ${i + 1}`}
                    onChange={(e) => aendern(s.id, { start: e.target.value as AufbauStart })}>
                    {STARTS.map((x) => <option key={x.wert} value={x.wert}>{x.label}</option>)}
                  </select>
                  <button type="button" className="al-weg" onClick={() => { if (offen) setGewaehlt(null); schreiben(ohne(liste, i)); }} aria-label={`Schritt ${i + 1} entfernen`} title="Entfernen"><IX size={13} /></button>
                  {offen && (
                    <div className="al-mehr" data-taste="aufbau-mehr">
                      <label className="al-feld">
                        <span>Dauer</span>
                        <select className="al-dauer" data-taste="aufbau-dauer" value={s.dauer === undefined ? '' : DAUERN.some((d) => d.wert === s.dauer) ? String(s.dauer) : 'eigen'}
                          onChange={(e) => (e.target.value === '' ? aendern(s.id, {}, ['dauer']) : e.target.value === 'eigen' ? undefined : aendern(s.id, { dauer: Number(e.target.value) }))}>
                          <option value="">Normal ({(vorgabe / 1000).toLocaleString('de-DE')} s)</option>
                          {DAUERN.map((d) => <option key={d.wert} value={String(d.wert)}>{d.label} ({(d.wert / 1000).toLocaleString('de-DE')} s)</option>)}
                          {s.dauer !== undefined && !DAUERN.some((d) => d.wert === s.dauer) && <option value="eigen">Eigene</option>}
                        </select>
                        <input className="al-ms" type="number" min={0} max={20000} step={50} inputMode="numeric" data-taste="aufbau-dauer-ms" aria-label={`Dauer in Millisekunden für Schritt ${i + 1}`}
                          placeholder={String(vorgabe)} defaultValue={s.dauer ?? ''} key={`d${s.dauer ?? ''}`}
                          onBlur={(e) => { const v = ms(e.target.value); if (v !== s.dauer) { if (v === undefined) aendern(s.id, {}, ['dauer']); else aendern(s.id, { dauer: v }); } }}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                        <span className="al-einheit">ms</span>
                      </label>
                      {s.start !== 'klick' && (
                        <label className="al-feld">
                          <span>{s.start === 'nach' ? 'Pause vorher' : 'Verzögert um'}</span>
                          <input className="al-ms" type="number" min={0} max={20000} step={100} inputMode="numeric" data-taste="aufbau-verzoegerung" aria-label={`Verzögerung in Millisekunden für Schritt ${i + 1}`}
                            placeholder="0" defaultValue={s.verzoegerung ?? ''} key={`v${s.verzoegerung ?? ''}`}
                            onBlur={(e) => { const v = ms(e.target.value); if ((v || undefined) !== s.verzoegerung) { if (!v) aendern(s.id, {}, ['verzoegerung']); else aendern(s.id, { verzoegerung: v }); } }}
                            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                          <span className="al-einheit">ms</span>
                        </label>
                      )}
                      {s.effekt === HERVORHEBEN && (
                        <label className="al-haken">
                          <input type="checkbox" checked={!!s.abdunkeln} data-taste="aufbau-abdunkeln" onChange={(e) => (e.target.checked ? aendern(s.id, { abdunkeln: true }) : aendern(s.id, {}, ['abdunkeln']))} />
                          Rest abdunkeln (bis zum nächsten Schritt)
                        </label>
                      )}
                      {s.effekt === BEWEGEN && (
                        <p className="al-tipp">Ziehe die gestrichelte Karte auf der Fläche an die Ziel-Stelle (Pfeiltasten: fein).</p>
                      )}
                      {s.effekt === KAMERA && (
                        <div className="al-reihe">
                          <button type="button" className="al-knopf klein" data-taste="aufbau-kamera-uebernehmen" onClick={() => { const a = sichtbar(); if (a) aendern(s.id, { ansicht: a }); }}>Sichtbaren Ausschnitt nehmen</button>
                          <button type="button" className="al-knopf klein" onClick={() => kameraZu(s.ansicht ?? null)}>Ansehen</button>
                          {s.ansicht && <button type="button" className="al-knopf klein leise" data-taste="aufbau-kamera-ganz" onClick={() => aendern(s.id, {}, ['ansicht'])}>Zurück auf den ganzen Rahmen</button>}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {!leer && kameraBei(aufbauWirksam(liste, vorhanden), aufbauGruppen(liste).klicks.length) && (
          <p className="al-tipp" data-taste="aufbau-kamera-ende">Am Ende fährt die Kamera mit einem Schritt mehr zurück auf den ganzen Rahmen.</p>
        )}
        {/* M606: Sprechernotizen — nur in der Referentenansicht zu sehen, nie auf der Fläche (je Rahmen; das Board hat keine) */}
        {!istBoard && rahmen && (
          <details className="al-notizen" data-taste="aufbau-notizen-auf" open={!!(rahmen.data as { notizen?: string }).notizen || undefined}>
            <summary>Sprechernotizen</summary>
            <textarea data-taste="aufbau-notizen" aria-label="Sprechernotizen zu diesem Rahmen" translate="no" placeholder="Nur in der Referentenansicht zu sehen"
              value={String((rahmen.data as { notizen?: string }).notizen ?? '')}
              onChange={(e) => modus && useBoard.getState().updateNodeDataOnBoard(modus.boardId, rahmen.id, { notizen: e.target.value.slice(0, 20000) || undefined })} />
          </details>
        )}
        <footer className="al-fuss">
          <button type="button" className="al-knopf" data-taste="aufbau-automatisch" title="Reihenfolge vorschlagen: Lesefolge, Pfeile nach ihren Karten, Zeichnungen nach Lage"
            onClick={() => {
              const b = selectActiveBoard(useBoard.getState());
              // M604: Beim Board alles, was in keinem Rahmen liegt (Rahmen haben ihren eigenen Aufbau)
              let f = rahmen; let mit = frameMembers(rahmen, b.nodes, true);
              if (rahmen.id === BOARD_RAHMEN) {
                const u = boardUmriss(b.nodes);
                if (u) f = { ...rahmen, position: { x: u.x, y: u.y }, width: u.w, height: u.h } as AppNode;
                mit = ohneRahmen(b.nodes);
              }
              const vorschlag = aufbauAutomatisch(f, mit, b.edges, b.drawings, kartenFolge, leseFolge);
              if (!vorschlag.length) { useBoard.getState().showToast('Hier liegt noch nichts, was sich aufbauen ließe.'); return; }
              // Ziele aus anderen Aufbauten wandern hierher
              zuletzt.current = null; setGewaehlt(null);
              schreiben(vorschlag, andereOhne(new Set(vorschlag.map((s) => zielSchluessel(s.ziel)))));
            }}>
            <IWand size={14} /> Automatisch
          </button>
          <button type="button" className="al-knopf" data-taste="aufbau-vorschau" disabled={leer} aria-pressed={vorschau}
            onClick={() => (vorschauStopp.current ? vorschauStopp.current() : vorschauStarten())}>
            <IPlay size={14} /> {vorschau ? 'Vorschau anhalten' : 'Vorschau'}
          </button>
          {!leer && <button type="button" className="al-knopf leise" data-taste="aufbau-leeren" onClick={() => { zuletzt.current = null; setGewaehlt(null); schreiben([]); }}>Alle entfernen</button>}
          <button type="button" className="al-knopf haupt" data-taste="aufbau-fertig" onClick={schliessen}>Fertig</button>
        </footer>
      </aside>
    </>
  );
}
