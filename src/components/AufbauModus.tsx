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
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { Edge } from '@xyflow/react';
import { useReactFlow, useStore as useRfStore } from '@xyflow/react';
import { mutedHistory, selectActiveBoard, useBoard, type Stroke } from '../store';
import { tippBuendelEnde } from '../store/verlauf';
import { aufbauModusSetzen, aufbauModusStand, reiseAbo } from '../lib/rahmenReise';
import {
  aufbauAutomatisch, aufbauGruppen, aufbauNummern, aufbauVon, aufbauWirksam, effekteFuer, imRahmen, reiseVersteckt,
  schrittNeu, strichMitte, verschieben, vorhandenAus, zielDa, zielSchluessel,
} from '../lib/aufbau';
import { anhalten, aufbauAnzeigeEnde, bewegungRuhig, dauerVon, flaechenZoom, gruppeAbspielen, versteckenSetzen } from '../lib/aufbauAnzeige';
import { frameMembers } from '../lib/arrange';
import { kartenFolge, leseFolge } from '../lib/kartenFolge';
import { AnsichtPortal } from './AnsichtPortal';
import { IGriff, IPlay, IWand, IX } from './Icons';
import type { AppNode, AufbauSchritt, AufbauStart, AufbauZiel } from '../types';

const EFFEKTE = [
  { wert: 'einblenden', label: 'Einblenden' }, { wert: 'wachsen', label: 'Wachsen' },
  { wert: 'von-links', label: 'Von links' }, { wert: 'von-rechts', label: 'Von rechts' },
  { wert: 'von-oben', label: 'Von oben' }, { wert: 'von-unten', label: 'Von unten' },
  { wert: 'zeichnen', label: 'Zeichnen' }, { wert: 'ausblenden', label: 'Ausblenden' },
];
const STARTS: Array<{ wert: AufbauStart; label: string }> = [
  { wert: 'klick', label: 'Bei Klick' }, { wert: 'mit', label: 'Mit vorigem' }, { wert: 'nach', label: 'Nach vorigem' },
];
const ARTEN: Record<string, string> = {
  note: 'Notiz', image: 'Bild', file: 'Datei', kanban: 'Kanban', mermaid: 'Diagramm', shape: 'Form', gantt: 'Zeitplan',
  calendar: 'Kalender', frame: 'Rahmen', week: 'Woche', time: 'Zeiterfassung', htmlapp: 'HTML-App', minutes: 'Protokoll',
  sheet: 'Tabelle', bubbles: 'Ideen', kontakt: 'Kontakt', email: 'E-Mail', portal: 'Portal', fluessig: 'Flüssige Schrift',
  pixi: 'Pixi', hund: 'Hund',
};
/** Breite der Liste rechts (bzw. Höhe unten am Telefon) — die Kamera lässt ihr Platz */
const LISTE_BREIT = 320;
const schmal = () => window.innerWidth < 640;

/** Kurzer Text einer Karte für die Liste (Inhalt des Nutzers — nicht übersetzen) */
function kartenText(n: AppNode): string {
  const d = n.data as Record<string, unknown>;
  for (const k of ['title', 'titel', 'name', 'subject', 'text', 'frage']) {
    const v = d[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  const bloecke = Array.isArray(d.blocks) ? d.blocks as Array<{ content?: unknown }> : [];
  for (const b of bloecke) {
    const c = b?.content;
    const t = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof (x as { text?: unknown }).text === 'string' ? (x as { text: string }).text : '')).join('') : '';
    if (t.trim()) return t.trim();
  }
  if (typeof d.code === 'string') return d.code.split('\n').find((z) => z.trim())?.trim() ?? '';
  return '';
}
const kuerzen = (t: string, max = 34) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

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

export default function AufbauModus() {
  const modus = useSyncExternalStore(reiseAbo, aufbauModusStand);
  const boardId = useBoard((s) => s.activeId);
  const nodes = useBoard((s) => selectActiveBoard(s).nodes);
  const edges = useBoard((s) => selectActiveBoard(s).edges);
  const drawings = useBoard((s) => selectActiveBoard(s).drawings);
  const rahmen = nodes.find((n) => n.id === modus?.rahmen && n.type === 'frame' && !n.archived);
  const { setViewport, getInternalNode, screenToFlowPosition } = useReactFlow();
  const breite = useRfStore((s) => s.width);
  const hoehe = useRfStore((s) => s.height);
  const minZoom = useRfStore((s) => s.minZoom);
  const maxZoom = useRfStore((s) => s.maxZoom);

  const liste = useMemo(() => aufbauVon(rahmen), [rahmen]);
  const vorhanden = useMemo(() => vorhandenAus(nodes, edges, drawings), [nodes, edges, drawings]);
  const nummern = useMemo(() => aufbauNummern(liste), [liste]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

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
  // Der eigene Rahmen ist im Modus Hintergrund: Ein Klick auf seine Fläche schwenkt, statt ihn zu wählen oder zu ziehen
  useEffect(() => {
    if (!modus) return;
    const el = document.createElement('style');
    const id = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(modus.rahmen) : modus.rahmen;
    el.textContent = `.react-flow__node[data-id="${id}"], .react-flow__node[data-id="${id}"] * { pointer-events: none !important; }`;
    document.head.appendChild(el);
    return () => el.remove();
  }, [modus]);
  const eingepasst = useRef('');
  useEffect(() => {
    if (!modus || !(breite > 0) || eingepasst.current === modus.rahmen) return;
    const f = getInternalNode(modus.rahmen);
    const w = f?.measured?.width ?? f?.width ?? 0; const h = f?.measured?.height ?? f?.height ?? 0;
    if (!f || !(w > 0) || !(h > 0)) return;
    eingepasst.current = modus.rahmen;
    const unten = schmal() ? Math.round(hoehe * 0.42) : 0; const rechts = schmal() ? 0 : LISTE_BREIT;
    const bw = breite - rechts; const bh = hoehe - unten; const rand = 40;
    const z = Math.max(minZoom, Math.min(maxZoom, Math.min((bw - 2 * rand) / w, (bh - 2 * rand) / (h + 34))));
    const pos = f.internals.positionAbsolute;
    void setViewport({ x: (bw - w * z) / 2 - pos.x * z, y: (bh - (h + 34) * z) / 2 - (pos.y - 34) * z, zoom: z }, { duration: bewegungRuhig() ? 0 : 420 });
  }, [modus, breite, hoehe, minZoom, maxZoom, getInternalNode, setViewport]);

  /* ---------- Schreiben: ein Rückgängig-Schritt je Änderung ---------- */
  const schreiben = useCallback((neu: AufbauSchritt[], auchAndere?: Map<string, AufbauSchritt[]>) => {
    if (!modus) return;
    const st = useBoard.getState();
    st.pushHistory();
    tippBuendelEnde();
    mutedHistory(() => {
      st.updateNodeData(modus.rahmen, { aufbau: neu.length ? neu : undefined });
      for (const [id, l] of auchAndere ?? []) st.updateNodeData(id, { aufbau: l.length ? l : undefined });
    });
    tippBuendelEnde();
  }, [modus]);

  /* ---------- Was gehört zum Rahmen? ---------- */
  const mitglieder = useMemo(() => (rahmen ? frameMembers(rahmen, nodes, true) : []), [rahmen, nodes]);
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
    if (s.anchor && imRahmenIds.has(s.anchor)) return true;
    const m = strichMitte(s, nodeMap);
    return !!m && imRahmen(rahmen, m.x, m.y);
  }, [rahmen, imRahmenIds, edges, drawings, nodeMap]);

  /* ---------- Klick auf ein Element ---------- */
  const zuletzt = useRef<string | null>(null);
  const [vorschau, setVorschau] = useState(false);
  const vorschauStopp = useRef<(() => void) | null>(null);
  const klick = useCallback((z: AufbauZiel) => {
    if (!rahmen) return;
    if (!zielGehoert(z)) { useBoard.getState().showToast('Das liegt nicht in diesem Rahmen – nur Elemente im Rahmen bauen ihn auf.'); return; }
    const k = zielSchluessel(z);
    const i = liste.findIndex((s) => zielSchluessel(s.ziel) === k);
    if (i >= 0) {
      const s = liste[i];
      // Zweiter Klick auf das zuletzt gesetzte: „mit vorigem"; sonst (und beim dritten Klick) heraus
      if (zuletzt.current === s.id && s.start === 'klick' && i > 0) { schreiben(liste.map((x, j) => (j === i ? { ...x, start: 'mit' } : x))); return; }
      if (zuletzt.current === s.id) zuletzt.current = null;
      schreiben(ohne(liste, i));
      return;
    }
    // Stand es im Aufbau eines anderen Rahmens, wandert es hierher (ein Ziel gehört genau einem Aufbau)
    const andere = new Map<string, AufbauSchritt[]>();
    for (const f of nodes) {
      if (f.type !== 'frame' || f.id === rahmen.id) continue;
      const l = aufbauVon(f);
      if (l.some((s) => zielSchluessel(s.ziel) === k)) andere.set(f.id, l.filter((s) => zielSchluessel(s.ziel) !== k));
    }
    const neu = schrittNeu(z);
    zuletzt.current = neu.id;
    schreiben([...liste, neu], andere);
  }, [rahmen, liste, nodes, schreiben, zielGehoert]);

  // Klicks im Modus gehören dem Aufbau: Karten, Pfeile und Striche wählen statt bearbeiten. Die Fläche selbst
  // (schwenken, zoomen), die Liste und die Marken bleiben, was sie sind.
  const klickRef = useRef(klick); klickRef.current = klick;
  useEffect(() => {
    const treffer = (e: PointerEvent | MouseEvent): AufbauZiel | null | 'durch' => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest?.('.react-flow') || t.closest('.aufbau-marke, .aufbau-liste')) return 'durch';
      const st = useBoard.getState();
      const b = selectActiveBoard(st);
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
      if (karte && karte.dataset.id && karte.dataset.id !== aufbauModusStand()?.rahmen) return { art: 'karte', id: karte.dataset.id };
      return null;
    };
    const runter = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const z = treffer(e);
      if (z === 'durch') return;
      if (vorschauStopp.current) { vorschauStopp.current(); e.preventDefault(); e.stopPropagation(); return; }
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

  // Esc: erst die Vorschau, dann der Modus
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (vorschauStopp.current) vorschauStopp.current(); else schliessen();
    };
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  }, [schliessen]);

  /* ---------- Vorschau: den Aufbau einmal abspielen ---------- */
  const vorschauStarten = useCallback(() => {
    if (!rahmen || vorschauStopp.current) return;
    const b = selectActiveBoard(useBoard.getState());
    const v = vorhandenAus(b.nodes, b.edges, b.drawings);
    const l = aufbauWirksam(aufbauVon(rahmen), v);
    if (!l.length) return;
    const { auto, klicks } = aufbauGruppen(l);
    const striche = new Map((b.drawings ?? []).map((s: Stroke) => [s.id, s]));
    const timer: number[] = [];
    const ende = () => {
      timer.forEach((t) => clearTimeout(t));
      anhalten(); versteckenSetzen(new Set());
      vorschauStopp.current = null; setVorschau(false);
      document.documentElement.removeAttribute('data-aufbau-vorschau');
    };
    vorschauStopp.current = ende;
    setVorschau(true);
    document.documentElement.setAttribute('data-aufbau-vorschau', '');
    let vor = reiseVersteckt([rahmen], 0, -1, b.edges, b.drawings, v);
    versteckenSetzen(vor);
    const gruppen = auto.length ? [auto, ...klicks] : klicks;
    let ab = 250;
    gruppen.forEach((g, i) => {
      const stufe = auto.length ? i : i + 1;
      const plan = g.reduce((m, s) => m + dauerVon(s, striche), 0);
      timer.push(window.setTimeout(() => {
        const jetzt = reiseVersteckt([rahmen], 0, stufe, b.edges, b.drawings, v);
        const eigene = new Set(g.map((s) => zielSchluessel(s.ziel)));
        const folgen = [...vor].filter((k) => !jetzt.has(k) && !eigene.has(k));
        vor = jetzt;
        versteckenSetzen(jetzt);
        gruppeAbspielen(g, { striche, zoom: flaechenZoom(), folgen });
      }, ab));
      ab += plan + (bewegungRuhig() ? 350 : 650);
    });
    timer.push(window.setTimeout(ende, ab + 600));
  }, [rahmen]);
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

  const zielName = (z: AufbauZiel): { art: string; text: string } => {
    if (z.art === 'karte') { const n = nodeMap.get(z.id); return { art: ARTEN[n?.type ?? ''] ?? 'Karte', text: n ? kuerzen(kartenText(n)) : '' }; }
    if (z.art === 'kante') {
      const e = edges.find((x) => x.id === z.id);
      const a = e ? kuerzen(kartenText(nodeMap.get(e.source) ?? ({ data: {} } as AppNode)), 14) : '';
      const b = e ? kuerzen(kartenText(nodeMap.get(e.target) ?? ({ data: {} } as AppNode)), 14) : '';
      return { art: 'Pfeil', text: a || b ? `${a} → ${b}` : '' };
    }
    return { art: 'Zeichnung', text: '' };
  };

  /* ---------- Marken: an der Karte oben links, in der Mitte des Pfeils, am Anfang des Strichs ---------- */
  const marken = liste.map((s, i) => {
    if (!zielDa(s.ziel, vorhanden)) return null;
    let x = 0; let y = 0;
    if (s.ziel.art === 'karte') { const n = nodeMap.get(s.ziel.id)!; x = n.position.x; y = n.position.y; }
    else if (s.ziel.art === 'kante') {
      const e = edges.find((q) => q.id === s.ziel.id) as Edge;
      const a = nodeMap.get(e.source); const b = nodeMap.get(e.target);
      if (!a || !b) return null;
      const m = (n: AppNode) => ({ x: n.position.x + (n.measured?.width ?? n.width ?? 260) / 2, y: n.position.y + (n.measured?.height ?? n.height ?? 120) / 2 });
      x = (m(a).x + m(b).x) / 2; y = (m(a).y + m(b).y) / 2;
    } else {
      const st = (drawings ?? []).find((q) => q.id === s.ziel.id);
      const an = st?.anchor ? nodeMap.get(st.anchor) : undefined;
      if (!st?.points.length) return null;
      x = st.points[0][0] + (an?.position.x ?? 0); y = st.points[0][1] + (an?.position.y ?? 0);
    }
    const name = zielName(s.ziel);
    return (
      <button key={s.id} type="button" className={`aufbau-marke nodrag nopan${s.ziel.art === 'karte' ? ' an-karte' : ''}${s.start !== 'klick' ? ' mit' : ''}`} data-taste="aufbau-marke" data-ziel={zielSchluessel(s.ziel)}
        style={{ left: x, top: y }} onClick={() => klick(s.ziel)}
        aria-label={`Schritt ${nummern[i]}: ${name.art} – herausnehmen`} title={s.start === 'mit' ? 'Mit vorigem' : s.start === 'nach' ? 'Nach vorigem' : undefined}>
        {nummern[i] || 'A'}
      </button>
    );
  });

  if (!modus || !rahmen) return null;
  const titel = (rahmen.data as { name?: string }).name || 'Rahmen';
  const leer = liste.length === 0;
  return (
    <>
      <AnsichtPortal><div className="aufbau-marken">{marken}</div></AnsichtPortal>
      <aside className="aufbau-liste" role="region" aria-label="Aufbau festlegen" data-taste="aufbau-liste" data-vorschau={vorschau ? '' : undefined}>
        <header className="al-kopf">
          <div>
            <h2>Aufbau</h2>
            <p className="al-rahmen" translate="no">{titel}</p>
          </div>
          <button type="button" className="al-zu" onClick={schliessen} aria-label="Aufbau schließen" title="Fertig (Esc)"><IX size={16} /></button>
        </header>
        <p className="al-hinweis">{leer
          ? 'Klicke Karten, Pfeile und Zeichnungen im Rahmen in der Reihenfolge an, in der sie erscheinen sollen – oder lass dir einen Vorschlag machen.'
          : 'Klick auf ein weiteres Element: nächster Schritt. Noch einmal aufs zuletzt gesetzte: mit vorigem. Klick auf eine Nummer: herausnehmen.'}</p>
        {!leer && (
          <ol className="al-schritte" ref={listeRef} aria-label="Schritte">
            {liste.map((s, i) => {
              const da = zielDa(s.ziel, vorhanden);
              const name = zielName(s.ziel);
              const effekte = effekteFuer(s.ziel.art === 'kante' || s.ziel.art === 'strich' ? s.ziel.art : 'karte');
              const wirdZiel = zug && zug.nach === i && zug.von !== i;
              return (
                <li key={s.id} className={`al-schritt${s.start !== 'klick' ? ' mit' : ''}${!da ? ' fehlt' : ''}${zug?.von === i ? ' zieht' : ''}${wirdZiel ? ' ziel' : ''}`} data-ziel={zielSchluessel(s.ziel)} data-taste="aufbau-schritt">
                  <button type="button" className="al-griff" ref={(el) => { if (el) griffe.current.set(s.id, el); else griffe.current.delete(s.id); }}
                    aria-label={`Schritt ${i + 1} verschieben (Pfeiltasten)`} title="Ziehen oder Pfeiltasten: umsortieren"
                    onKeyDown={(e) => griffTaste(e, i)} onPointerDown={(e) => griffRunter(e, i)} onPointerMove={griffZiehen} onPointerUp={griffHoch} onPointerCancel={() => setZug(null)}>
                    <IGriff size={14} />
                  </button>
                  <span className="al-nr" aria-hidden="true">{nummern[i] || 'A'}</span>
                  <span className="al-name">
                    <span className="al-art">{name.art}</span>
                    {name.text && <span className="al-text" translate="no">{name.text}</span>}
                    {!da && <span className="al-text">(gelöscht)</span>}
                  </span>
                  <select className="al-effekt" value={s.effekt} aria-label={`Effekt für Schritt ${i + 1}`}
                    onChange={(e) => schreiben(liste.map((x, j) => (j === i ? { ...x, effekt: e.target.value } : x)))}>
                    {!effekte.includes(s.effekt as never) && <option value={s.effekt}>{s.effekt}</option>}
                    {EFFEKTE.filter((x) => effekte.includes(x.wert as never)).map((x) => <option key={x.wert} value={x.wert}>{x.label}</option>)}
                  </select>
                  <select className="al-start" value={s.start} aria-label={`Auslösung für Schritt ${i + 1}`}
                    onChange={(e) => schreiben(liste.map((x, j) => (j === i ? { ...x, start: e.target.value as AufbauStart } : x)))}>
                    {STARTS.map((x) => <option key={x.wert} value={x.wert}>{x.label}</option>)}
                  </select>
                  <button type="button" className="al-weg" onClick={() => schreiben(ohne(liste, i))} aria-label={`Schritt ${i + 1} entfernen`} title="Entfernen"><IX size={13} /></button>
                </li>
              );
            })}
          </ol>
        )}
        <footer className="al-fuss">
          <button type="button" className="al-knopf" data-taste="aufbau-automatisch" title="Reihenfolge vorschlagen: Lesefolge, Pfeile nach ihren Karten, Zeichnungen nach Lage"
            onClick={() => {
              const b = selectActiveBoard(useBoard.getState());
              const vorschlag = aufbauAutomatisch(rahmen, frameMembers(rahmen, b.nodes, true), b.edges, b.drawings, kartenFolge, leseFolge);
              if (!vorschlag.length) { useBoard.getState().showToast('Im Rahmen liegt noch nichts, was sich aufbauen ließe.'); return; }
              // Ziele aus anderen Aufbauten wandern hierher
              const neu = new Set(vorschlag.map((s) => zielSchluessel(s.ziel)));
              const andere = new Map<string, AufbauSchritt[]>();
              for (const f of b.nodes) {
                if (f.type !== 'frame' || f.id === rahmen.id) continue;
                const l = aufbauVon(f);
                if (l.some((s) => neu.has(zielSchluessel(s.ziel)))) andere.set(f.id, l.filter((s) => !neu.has(zielSchluessel(s.ziel))));
              }
              zuletzt.current = null;
              schreiben(vorschlag, andere);
            }}>
            <IWand size={14} /> Automatisch
          </button>
          <button type="button" className="al-knopf" data-taste="aufbau-vorschau" disabled={leer} aria-pressed={vorschau}
            onClick={() => (vorschauStopp.current ? vorschauStopp.current() : vorschauStarten())}>
            <IPlay size={14} /> {vorschau ? 'Vorschau anhalten' : 'Vorschau'}
          </button>
          {!leer && <button type="button" className="al-knopf leise" data-taste="aufbau-leeren" onClick={() => { zuletzt.current = null; schreiben([]); }}>Alle entfernen</button>}
          <button type="button" className="al-knopf haupt" data-taste="aufbau-fertig" onClick={schliessen}>Fertig</button>
        </footer>
      </aside>
    </>
  );
}
