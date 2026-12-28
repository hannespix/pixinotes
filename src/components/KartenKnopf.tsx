import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { NodeToolbar, Position, useStore } from '@xyflow/react';
import { wurzelZoom } from '../lib/anzeige';
import { zugLaeuft } from '../lib/zugAnzeige';
import { werkzeuge } from '../lib/werkzeuge';
import { ICheck, IMore } from './Icons';

/** Unterkante des Kopf-Chromes bzw. Oberkante des Fuß-Chromes — gemessen */
export const grenzen = () => {
  const unterkante = (sel: string) => {
    const e = document.querySelector(sel) as HTMLElement | null;
    if (!e || e.offsetHeight === 0) return null;
    return e.getBoundingClientRect().bottom;
  };
  const oberkante = (sel: string) => {
    const e = document.querySelector(sel) as HTMLElement | null;
    if (!e || e.offsetHeight === 0) return null;
    return e.getBoundingClientRect().top;
  };
  // M318: Die linke Spalte (.tabs.spalte) ist KEINE Kopfleiste — sie reicht bis
  // unten; mit ihr als „Kopf" war nie Platz an der Karte, und die Leiste
  // dockte am PC immer unten an (zweite Leiste über dem Dock).
  const kopf = ['.focus-head', '.tabs:not(.spalte)', '.topbar']
    .map(unterkante).filter((v): v is number => v !== null);
  const fuss = ['.focus-nav', '.pn-format-dock', '.dock']
    .map(oberkante).filter((v): v is number => v !== null);
  return {
    kopf: kopf.length ? Math.max(...kopf) : 0,
    fuss: fuss.length ? Math.min(...fuss) : window.innerHeight,
  };
};

/**
 * M622: ⋮ an der gewählten Karte — holt die Werkzeuge (Leiste, Griffe) und nimmt sie wieder weg.
 *
 * Er steht NEBEN der Karte, oben rechts: nie auf ihrem Text oder ihren eigenen Knöpfen (Kanban, Zeitplan … haben dort
 * selbst welche), nie auf einem Griff. Fehlt rechts der Platz, steht er darüber, sonst links; nur wenn die Karte den ganzen
 * Schirm füllt, liegt er in ihrer sichtbaren Ecke. Bildschirmgroß in jeder Zoomstufe: NodeToolbar hängt außerhalb der
 * gezoomten Fläche; verschoben wird hier nur der innere Kasten (wie die Leiste, M521).
 */
export const KartenKnopf = forwardRef<HTMLButtonElement, { id: string; rahmen: boolean; offen: boolean; nurLesen: boolean; onUeber: (px: number) => void }>(
  function KartenKnopf({ id, rahmen, offen, nurLesen, onUeber }, aussen) {
    const ref = useRef<HTMLButtonElement | null>(null);
    useImperativeHandle(aussen, () => ref.current as HTMLButtonElement);
    useStore((z) => z.transform);
    useLayoutEffect(() => {
      const el = ref.current;
      const n = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
      if (!el || !n || zugLaeuft()) return;   // im Zug wandert er mit, gemessen wird nach dem Ablegen (M525)
      const k = wurzelZoom() || 1;
      const [ax = 0, ay = 0] = (el.style.translate || '0 0').split(' ').map((v) => (parseFloat(v) || 0) * k);
      // M622: Rollt der Browser die Fläche für ein Bild (Tab-Taste zu einem Knopf am Rand), gilt die Lage ohne diesen Versatz
      const flaeche = el.closest('.react-flow');
      const kasten = (e: Element) => { const q = e.getBoundingClientRect(); return new DOMRect(q.x + (flaeche?.scrollLeft ?? 0), q.y + (flaeche?.scrollTop ?? 0), q.width, q.height); };
      const b = kasten(el); const g = b.width;
      const r = kasten(n.querySelector(':scope > .card-shell[data-winkel]') ?? n);
      const kopfzeile = rahmen && n.querySelector('.frame-head');
      const titel = kopfzeile ? Math.max(0, r.top - kasten(kopfzeile).top) : 0;
      const chrom = grenzen();
      const spalte = document.querySelector('.app.nav-links .tabs.spalte')?.getBoundingClientRect().right ?? 0;
      const l = spalte + 4; const o = chrom.kopf + 4; const re = window.innerWidth - 4; const u = chrom.fuss - 4;
      const fern = !!document.querySelector('.board-wrap[data-weit]');   // dort stehen die Griffe vor der Kante (M527)
      const luft = g > 40 ? (fern ? 8 : 4) : fern ? 13 : 8;
      const klemme = (v: number, von: number, bis: number) => Math.max(von, Math.min(v, bis));
      // Bei einer niedrigen Karte rückt er über die Mitte: dort sitzt der Verbindungspunkt
      const hoehe = r.top + Math.min(0, r.height / 2 - 15 - g);
      let x = r.right + luft; let y = klemme(hoehe, o, u - g);
      if (x + g > re) {
        const drueber = r.top - titel - 6 - g;
        if (drueber >= o) { x = klemme(r.right - g, l, re - g); y = drueber; }
        else if (r.left - luft - g >= l) x = r.left - luft - g;
        else x = re - g;
      }
      const da = r.right > l && r.left < re && r.bottom > o && r.top < u;
      el.style.translate = `${Math.round((x - (b.left - ax)) / k)}px ${Math.round((y - (b.top - ay)) / k)}px`;
      el.style.visibility = da ? '' : 'hidden';
      onUeber(da ? Math.max(0, Math.round((r.top - titel - y) / k)) : 0);
    });
    const name = nurLesen ? 'Mehr' : 'Bearbeiten';
    return (
      <NodeToolbar nodeId={id} isVisible position={Position.Right} align="start" offset={0} className="sel-toolbar-anker karten-knopf-anker">
        <button ref={ref} type="button" className="karten-knopf nodrag nopan" data-taste="karte-bearbeiten" aria-expanded={offen} aria-label={name}
          title={offen ? 'Fertig (Esc)' : nurLesen ? 'Mehr' : 'Bearbeiten – Farbe, Größe, Verbinden, Löschen'}
          onMouseDown={(e) => e.preventDefault()}   // markierter Text und Cursor bleiben, wo sie sind
          onClick={(e) => { e.stopPropagation(); werkzeuge(!offen); }}>
          <span>{offen ? <ICheck size={15} /> : <IMore size={16} />}</span>
        </button>
      </NodeToolbar>
    );
  });
