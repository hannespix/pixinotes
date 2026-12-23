// M615: Weg abspielen — der Weg einer Karte baut sich Stufe für Stufe auf: erst zeichnen sich die Pfeile, dann erscheinen
// ihre Karten, das goldene Ziel zuletzt. Reihenfolge: lib/wegStufen.ts `abspielFolge`; gezeichnet wird mit derselben
// Hervorhebung wie beim Antippen (lib/wegLicht.ts). Reine Ansicht: nichts davon steht im Board, im Abgleich oder im
// Export — nur „Als Aufbau übernehmen" schreibt (lib/wegAufbau.ts), und das ist ein Rückgängig-Schritt.
//
// Es läuft überall, wo das Board zu sehen ist: mit Oberfläche, ohne (Alt+B) und mitten in der Rahmen-Reise. Die Tasten
// sind die der Reise (→ Leertaste Bild↓ / ← Bild↑ / Pos1 Ende / Esc); solange ein Weg läuft, gehören sie ihm
// (RahmenReise.tsx fragt `wegStand`). Mit Oberfläche läuft er von selbst los, beim Vorführen wartet er auf die Hand.
//
// Bearbeiten geht weiter: Ein Klick auf eine Karte gehört der Karte (dann hält der Lauf an), ein Klick auf die freie
// Fläche heißt „weiter". Ändert sich der Weg dabei, wird die Folge neu gerechnet; die Stufe bleibt.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useReactFlow, useStore as useRfStore, type Viewport } from '@xyflow/react';
import { selectActiveBoard, selectNurLesen, useBoard } from '../store';
import { aufbauModusSetzen, aufbauModusStand, reiseAbo, reiseFlugSetzen, reiseStand, wegHaken, wegIstDa, wegSetzen, wegStand } from '../lib/rahmenReise';
import { overlayOffen } from '../lib/overlay';
import { istNurBoard } from '../lib/nurBoard';
import { zahlWort } from '../lib/sprache';
import { zugBeobachten, zugLaeuft } from '../lib/zugAnzeige';
import { abspielFolge, type AbspielFolge } from '../lib/wegStufen';
import { ERSCHEINEN, ZEICHNEN, spielSetzen, zeige, zugZeigen } from '../lib/wegLicht';
import { kastenUm, uebernahmeVorschlag, uebernehmen, type Uebernahme } from '../lib/wegAufbau';
import { BOARD_RAHMEN } from '../lib/aufbau';
import { kartenText, kuerzen } from '../lib/aufbauNamen';
import { IChevronL, IChevronR, IPlay, IReihenfolge, IX } from './Icons';

/** Von selbst: eine Stufe alle 1,5 s (eine Kamerafahrt kommt dazu) */
const TAKT = 1500;
const FAHRT = 700;
/** Darunter ist Text auf Karten nicht mehr zu lesen — dann fährt die Kamera mit, statt alles zu zeigen */
const LESBAR = 0.55;
const BLASS_NACH = 2500;
const ruhig = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const imFeld = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');

export default function WegSpiel() {
  const karte = useRef(wegStand()?.karte ?? '').current;
  const boardId = useBoard((s) => s.activeId);
  const nodes = useBoard((s) => selectActiveBoard(s).nodes);
  const edges = useBoard((s) => selectActiveBoard(s).edges);
  const nurLesen = useBoard(selectNurLesen);
  const fokus = useBoard((s) => s.focusCard);
  const andereAnsicht = useBoard((s) => s.view !== 'board' || s.presenting || s.tasksOpen);
  // Nur was die Reihenfolge ändert, rechnet neu — nicht jedes Zeichen in einer Karte
  const schluessel = useMemo(() => edges.map((e) => `${e.id}:${e.source}>${e.target}:${(e.data as { head?: unknown } | undefined)?.head}${(e.data as { headStart?: unknown } | undefined)?.headStart}${(e.data as { kind?: unknown } | undefined)?.kind}`).join('|')
    + nodes.filter((n) => n.archived || n.hidden).map((n) => n.id).join(), [edges, nodes]);
  const folge = useMemo<AbspielFolge | null>(() => {
    // Aus dem Stand, nicht aus den gezeichneten Wegen: Eine eben gezogene Verbindung hat noch keinen
    const b = selectActiveBoard(useBoard.getState());
    const da = new Set(b.nodes.filter((n) => !n.archived && !n.hidden).map((n) => n.id));
    return da.has(karte) ? abspielFolge(b.edges.filter((e) => !e.hidden && da.has(e.source) && da.has(e.target)), karte) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schluessel, karte]);
  const n = folge?.stufen.length ?? 0;
  const [stufe, setStufe] = useState(1);
  const st = Math.min(stufe, Math.max(1, n));
  const [laeuft, setLaeuft] = useState(() => !istNurBoard() && !reiseStand());
  const [frage, setFrage] = useState<Uebernahme | null>(null);
  const beenden = useCallback(() => wegSetzen(null), []);
  useEffect(() => { if (!folge || andereAnsicht) beenden(); }, [folge, andereAnsicht, beenden]);
  const board0 = useRef(boardId).current;
  useEffect(() => { if (boardId !== board0) beenden(); }, [boardId, board0, beenden]);

  /* ---------- Kamera: nur, wenn etwas nicht zu sehen wäre ---------- */
  const { getViewport, setViewport } = useReactFlow();
  const breite = useRfStore((s) => s.width); const hoehe = useRfStore((s) => s.height);
  const vorAnsicht = useRef<Viewport | null>(null);
  const letzte = useRef<Viewport | null>(null);
  const flug = useRef(0);
  const [folgen, setFolgen] = useState(false);
  /** Freie Fläche neben Kopfzeile und Leisten (Bildschirm-Punkte) */
  const frei = useCallback(() => {
    const nur = istNurBoard(); const o = nur ? 24 : 84; const u = nur ? 72 : 160; const s = breite < 640 ? 14 : 32;
    return { l: s, o, w: Math.max(80, breite - 2 * s), h: Math.max(80, hoehe - o - u) };
  }, [breite, hoehe]);
  const zuSehen = useCallback((k: { x: number; y: number; w: number; h: number }) => {
    const v = getViewport(); const f = frei(); const l = k.x * v.zoom + v.x; const o = k.y * v.zoom + v.y;
    return l >= f.l - 6 && o >= f.o - 6 && l + k.w * v.zoom <= f.l + f.w + 6 && o + k.h * v.zoom <= f.o + f.h + 6;
  }, [frei, getViewport]);
  const fahren = useCallback((k: { x: number; y: number; w: number; h: number }, zoom: number): number => {
    const v = getViewport(); const f = frei();
    vorAnsicht.current ??= v;
    const ziel = { x: f.l + f.w / 2 - (k.x + k.w / 2) * zoom, y: f.o + f.h / 2 - (k.y + k.h / 2) * zoom, zoom };
    letzte.current = ziel;
    const ms = ruhig() ? 0 : FAHRT;
    // Wie in der Reise: Im Flug rechnet das Board seine Bedien-Größe nicht nach (jede Stufe kostet bei 200 Karten Bilder)
    const nr = ++flug.current;
    if (ms) reiseFlugSetzen(true);
    const gelandet = () => { if (nr === flug.current) { flug.current += 1; reiseFlugSetzen(false); } };
    void Promise.resolve(setViewport(ziel, { duration: ms })).then(gelandet);
    if (ms) window.setTimeout(gelandet, ms + 300);      // bricht etwas die Fahrt ab, meldet niemand ihr Ende
    return ms;
  }, [frei, getViewport, setViewport]);
  /** Größter Zoom, bei dem der Kasten in die freie Fläche passt */
  const passt = useCallback((k: { w: number; h: number }) => { const f = frei(); return Math.min(f.w / k.w, f.h / k.h); }, [frei]);

  /* ---------- Zeichnen: was bei dieser Stufe leuchtet, was noch fehlt, was dazukommt ---------- */
  // Zuerst die Auslöser aus wegLicht.ts stilllegen: Sonst hielten sie das Abwählen unten für „lösen" und nähmen die erste
  // Stufe gleich wieder weg — das ganze Board stand dann über eine Sekunde da, bevor es losging
  useLayoutEffect(() => { spielSetzen(true); }, []);
  const gezeigt = useRef(0);
  const fahrtBis = useRef(0);
  const zeichnen = useCallback((neu: boolean, ab = 0) => {
    if (!folge || zugLaeuft()) return;
    const an = folge.stufen.slice(0, st); const rest = folge.stufen.slice(st); const hier = folge.stufen[st - 1];
    const linien = (l: typeof an) => l.flatMap((x) => [...x.linien, ...x.rueck]); const karten = (l: typeof an) => l.flatMap((x) => x.karten);
    zeige({
      karten: new Set(karten(an)), linien: new Map(linien(an).map((id) => [id, { stufe: 0, um: folge.um.has(id) }])), ziele: folge.ziele, runden: 0,
      noch: { karten: new Set(karten(rest)), linien: new Set(linien(rest)) },
      neu: neu ? { linien: new Set(hier.linien), karten: new Set(hier.karten), rueck: new Set(hier.rueck), ab } : undefined,
    });
  }, [folge, st]);
  // Vor dem ersten Bild: Leiste („1 von n") und Stufe 1 erscheinen zusammen
  useLayoutEffect(() => {
    if (!folge || !breite) return;
    const erste = gezeigt.current === 0; const weiter = st === gezeigt.current + 1;
    gezeigt.current = st;
    const ns = selectActiveBoard(useBoard.getState()).nodes;
    const alle = kastenUm(ns, new Set(folge.stufen.flatMap((s) => s.karten)));
    let ms = 0; let mit = folgen;
    if (erste && alle) {
      // Passt der ganze Weg lesbar ins Bild, steht die Kamera die ganze Zeit still. Ist er zu klein zum Lesen (Handy,
      // großes Board), geht sie heran und fährt mit
      const z = Math.min(1, passt(alle)); const v = getViewport().zoom;
      mit = false;
      if (v < LESBAR * 0.85 || !zuSehen(alle)) { if (z >= LESBAR) ms = fahren(alle, Math.min(z, Math.max(LESBAR, v))); else mit = true; }
      setFolgen(mit);
    }
    if (mit) {
      const hier = folge.stufen[st - 1]; const k = kastenUm(ns, new Set(hier.karten));
      if (k && (!zuSehen(k) || getViewport().zoom < LESBAR * 0.85)) {
        // Woher es kommt, gehört mit ins Bild — solange es lesbar bleibt
        const q = new Set(hier.karten); for (const e of selectActiveBoard(useBoard.getState()).edges) if (hier.linien.includes(e.id)) { q.add(e.source); q.add(e.target); }
        const beide = kastenUm(ns, q)!; const v = getViewport().zoom; const gut = v < LESBAR * 0.85 ? 0.8 : Math.max(LESBAR, Math.min(1, v));
        let ziel = passt(beide) >= LESBAR ? beide : k; const zoom = Math.min(gut, Math.max(0.2, passt(ziel)));
        // Was danach kommt, gleich mit ins Bild, soweit Platz ist — so fährt sie seltener
        for (const w of folge.stufen.slice(st)) {
          const mehr = kastenUm(ns, new Set(w.karten)); if (!mehr) continue;
          const x = Math.min(ziel.x, mehr.x); const y = Math.min(ziel.y, mehr.y);
          const beides = { x, y, w: Math.max(ziel.x + ziel.w, mehr.x + mehr.w) - x, h: Math.max(ziel.y + ziel.h, mehr.y + mehr.h) - y };
          if (passt(beides) < zoom) break;
          ziel = beides;
        }
        ms = fahren(ziel, zoom);
      }
    }
    fahrtBis.current = performance.now() + ms;
    zeichnen(!erste && weiter, ms * 0.6);      // Stufe 1: Die Karte am Anfang steht schon da, nur der Rest geht weg
    if (erste) wegIstDa();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folge, st, breite > 0]);
  // Wer währenddessen etwas verschiebt oder schreibt: die Wege nachziehen, sobald Ruhe ist (ohne neue Bewegung)
  const zeichnenRef = useRef(zeichnen); zeichnenRef.current = zeichnen;
  const erstesMal = useRef(true);
  useEffect(() => {
    if (erstesMal.current) { erstesMal.current = false; return; }
    let t = 0;
    // Läuft inzwischen die nächste Stufe, wartet es auch die ab (sonst schnitte es ihr Zeichnen ab)
    const wennRuhe = (mind: number) => {
      const rest = fahrtBis.current + ZEICHNEN + ERSCHEINEN + 400 - performance.now();
      if (rest > 0 || mind) t = window.setTimeout(() => wennRuhe(0), Math.max(mind, rest)); else zeichnenRef.current(false);
    };
    wennRuhe(160);
    return () => clearTimeout(t);
  }, [nodes, edges]);

  /* ---------- Beginn und Ende ---------- */
  useEffect(() => {
    const wurzel = document.documentElement;
    wurzel.setAttribute('data-weg-spiel', '');
    const s = useBoard.getState();
    // Auswahl weg — sonst stehen Griffe und Auswahl-Leiste im Bild
    const g = selectActiveBoard(s).nodes.filter((x) => x.selected);
    if (g.length) s.onNodesChange(g.map((x) => ({ id: x.id, type: 'select' as const, selected: false })));
    (document.activeElement as HTMLElement | null)?.blur?.();
    const zug = zugBeobachten(() => { zugZeigen(zugLaeuft()); if (!zugLaeuft()) window.setTimeout(() => zeichnenRef.current(false), 260); });
    // Festlegen und Abspielen schließen sich aus; wechselt die Reise den Rahmen, ist der Weg vorbei
    const r0 = reiseStand()?.rahmen;
    const reise = reiseAbo(() => { if (aufbauModusStand() || reiseStand()?.rahmen !== r0) wegSetzen(null); });
    return () => {
      flug.current += 1; if (reiseStand()?.rahmen === r0) reiseFlugSetzen(false);      // eine laufende Fahrt gilt als vorbei
      zug(); reise(); zugZeigen(false); spielSetzen(false); wurzel.removeAttribute('data-weg-spiel');
      // Zurück zur Ansicht von vorher — außer jemand hat sie inzwischen selbst bewegt oder die Reise fährt schon weiter
      const v = getViewport(); const l = letzte.current; const vor = vorAnsicht.current;
      if (vor && l && reiseStand()?.rahmen === r0 && Math.abs(v.zoom - l.zoom) < 0.01 && Math.hypot(v.x - l.x, v.y - l.y) < 4) void setViewport(vor, { duration: ruhig() ? 0 : 420 });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- Steuern ---------- */
  const schritt = useCallback((ziel: number) => {
    setLaeuft(false); setFrage(null);
    // Mitten in der Bewegung heißt „weiter" wirklich weiter: die nächste Stufe, nicht das Ende dieser
    setStufe((x) => Math.max(1, Math.min(n, Math.min(x, n) + ziel)));
  }, [n]);
  const umschalten = useCallback(() => {
    setFrage(null);
    setLaeuft((x) => !x);
    if (!laeuft && st >= n) { gezeigt.current = 0; setStufe(1); }      // am Ende: noch einmal von vorn
  }, [laeuft, st, n]);
  useEffect(() => {
    if (!laeuft) return;
    if (st >= n || fokus || frage) { setLaeuft(false); return; }
    const t = window.setTimeout(() => setStufe(st + 1), TAKT + (st === 1 ? 300 : 0) + Math.max(0, fahrtBis.current - performance.now()));      // Stufe 1 steht erst, wenn alles andere ausgeblendet ist
    return () => clearTimeout(t);
  }, [laeuft, st, n, fokus, frage]);
  // Das Referentenfenster (M606) und die Reise steuern den Weg, solange er läuft
  useEffect(() => { wegHaken.schritt = schritt; return () => { delete wegHaken.schritt; }; }, [schritt]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (useBoard.getState().focusCard || overlayOffen() || imFeld(e.target)) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('[role="menu"], [role="dialog"], .dock-menu, .sel-more-menu, .kontext-menue')) return;
      const k = e.key; const knopf = !!t?.closest('button, a, [role="button"], summary');
      let tun: (() => void) | null = null;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey && !knopf)) tun = () => schritt(1);
      else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey && !knopf)) tun = () => schritt(-1);
      else if (k === 'Home') tun = () => schritt(-n);
      else if (k === 'End') tun = () => schritt(n);
      else if (k === 'p' || k === 'P') tun = umschalten;
      else if (k === 'Escape') tun = frage ? () => setFrage(null) : beenden;
      if (!tun) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat || (k !== 'Escape' && k !== 'p' && k !== 'P')) tun();
    };
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  }, [schritt, umschalten, beenden, n, frage]);
  // Ein Tipp auf die freie Fläche heißt weiter; einer auf eine Karte gehört der Karte und hält den Lauf an
  useEffect(() => {
    let ab: { x: number; y: number; t: number } | null = null;
    const runter = (e: PointerEvent) => {
      const t = e.target instanceof Element ? e.target : null; ab = null;
      if (!e.isPrimary || e.button || e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (t?.classList.contains('react-flow__pane')) ab = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      else if (t?.closest('.react-flow__node, .edge-label, .react-flow__edge')) setLaeuft(false);
    };
    const hoch = (e: PointerEvent) => {
      const a = ab; ab = null;
      if (a && e.isPrimary && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 6 && e.timeStamp - a.t < 500 && useBoard.getState().tool === 'select' && !document.querySelector('.dock-menu, .kontext-menue')) schritt(1);
    };
    window.addEventListener('pointerdown', runter, true); window.addEventListener('pointerup', hoch, true);
    return () => { window.removeEventListener('pointerdown', runter, true); window.removeEventListener('pointerup', hoch, true); };
  }, [schritt]);

  /* ---------- Leiste: verblasst in Ruhe ---------- */
  const [blass, setBlass] = useState(false);
  const verschluckt = useRef(false);
  useEffect(() => {
    let t = window.setTimeout(() => setBlass(true), BLASS_NACH);
    const wach = () => { setBlass(false); clearTimeout(t); t = window.setTimeout(() => setBlass(true), BLASS_NACH); };
    window.addEventListener('pointermove', wach, { passive: true }); window.addEventListener('pointerdown', wach, { passive: true });
    return () => { clearTimeout(t); window.removeEventListener('pointermove', wach); window.removeEventListener('pointerdown', wach); };
  }, []);

  /* ---------- Als Aufbau übernehmen ---------- */
  const uebernahme = (u: Uebernahme, anhaengen: boolean) => {
    const zahl = uebernehmen(u, anhaengen);
    useBoard.getState().showToast(`Aufbau übernommen: ${zahlWort(zahl, 'Schritt', 'Schritte')} – hier lassen sie sich ändern.`, true, 8000);
    wegSetzen(null);
    aufbauModusSetzen(boardId, u.ziel);      // gleich dort, wo man ihn ansehen und ändern kann
  };
  const alsAufbau = () => {
    if (!folge) return;
    setLaeuft(false);
    const u = uebernahmeVorschlag(selectActiveBoard(useBoard.getState()), folge);
    if (u.vorhanden.length || u.andere.size) setFrage(u); else uebernahme(u, false);
  };

  if (!folge) return null;
  const hier = folge.stufen[st - 1]; const je = new Map(nodes.map((x) => [x.id, x]));
  const namen = hier.karten.map((id) => { const x = je.get(id); return x ? kuerzen(kartenText(x), 40) : ''; }).filter(Boolean).join(', ');
  return (
    <div className="rahmen-reise-leiste weg-leiste" role="toolbar" aria-label="Weg abspielen" data-taste="weg-leiste" data-blass={blass && !frage ? '' : undefined}
      // Am Finger: Der erste Tipp auf die unsichtbare Leiste zeigt sie nur
      onPointerDownCapture={(e) => { verschluckt.current = blass && e.pointerType !== 'mouse' && istNurBoard(); }}
      onClickCapture={(e) => { if (verschluckt.current) { verschluckt.current = false; e.preventDefault(); e.stopPropagation(); } }}>
      {frage ? (
        <div className="weg-frage" role="group" aria-label="Aufbau übernehmen">
          <span>{frage.vorhanden.length
            ? frage.ziel === BOARD_RAHMEN ? `Das Board hat schon einen Aufbau (${zahlWort(frage.vorhanden.length, 'Schritt', 'Schritte')}).`
              : `„${frage.name}“ hat schon einen Aufbau (${zahlWort(frage.vorhanden.length, 'Schritt', 'Schritte')}).`
            : 'Karten dieses Wegs stehen schon in einem anderen Aufbau. Sie wechseln hierher.'}</span>
          {frage.vorhanden.length > 0 && <button onClick={() => uebernahme(frage, true)} data-taste="weg-anhaengen" title="Den Weg hinter die vorhandenen Schritte setzen">Anhängen</button>}
          <button className="haupt" onClick={() => uebernahme(frage, false)} data-taste="weg-ersetzen">{frage.vorhanden.length ? 'Ersetzen' : 'Übernehmen'}</button>
          <button onClick={() => setFrage(null)} data-taste="weg-abbrechen">Abbrechen</button>
        </div>
      ) : <>
        <button onClick={() => schritt(-1)} disabled={st <= 1} aria-label="Stufe zurück" title="Zurück (←)" data-taste="weg-zurueck"><IChevronL size={18} /></button>
        <span className="rr-zahl" data-taste="weg-stand" data-stufe={st} data-stufen={n}>{`${st} von ${n}`}</span>
        <button onClick={() => schritt(1)} disabled={st >= n} aria-label="Nächste Stufe" title="Weiter (→, Leertaste, Klick auf die Fläche)" data-taste="weg-weiter"><IChevronR size={18} /></button>
        <button onClick={umschalten} aria-label={laeuft ? 'Anhalten' : st >= n ? 'Noch einmal abspielen' : 'Von selbst laufen lassen'} title={laeuft ? 'Anhalten (P)' : st >= n ? 'Noch einmal (P)' : 'Von selbst laufen lassen (P)'} data-taste="weg-lauf" aria-pressed={laeuft}>
          {laeuft ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg> : <IPlay size={16} />}
        </button>
        {!nurLesen && <button onClick={alsAufbau} aria-label="Als Aufbau übernehmen" title="Als Aufbau für die Rahmen-Reise übernehmen" data-taste="weg-aufbau"><IReihenfolge size={17} /></button>}
      </>}
      <button className="rr-ende" onClick={beenden} aria-label="Abspielen beenden" title="Beenden (Esc)" data-taste="weg-ende"><IX size={15} /></button>
      <span className="weg-ansage" role="status" aria-live="polite">{`Stufe ${st} von ${n}`}{namen && <span translate="no">{`: ${namen}`}</span>}</span>
    </div>
  );
}
