// M350: Eigenes Rechtsklick-Menü (siehe lib/kontextmenue.ts).
import { Suspense, useEffect, useSyncExternalStore } from 'react';
import { selectActiveBoard, useBoard } from '../store';
import { kartenMenueWuenschen, kontextAbo, kontextSetzen, kontextZiel, MENUE_HIER, type KontextOrt } from '../lib/kontextmenue';
import { nachLazy } from '../lib/nachLazy';

/** M588: Das Menü selbst lädt mit dem ersten Rechtsklick (bzw. still im Leerlauf, App.tsx) — nicht mit dem Start */
export const kontextmenueLaden = () => import('./KontextmenueBoard');
const BoardKontextmenueInhalt = nachLazy(() => kontextmenueLaden().then((m) => ({ default: m.BoardKontextmenueInhalt })));

/** Wo das Menü erscheint: am Zeiger — per Tastatur (Kontextmenü-Taste, Umschalt+F10) an der fokussierten Stelle */
function ortVon(e: MouseEvent, el: Element): KontextOrt {
  if (e.clientX !== 0 || e.clientY !== 0) return { x: e.clientX, y: e.clientY };
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 40), y: r.top + Math.min(r.height / 2, 24) };
}

/**
 * Die Sperre gilt überall in der App: Browser-Menü weg, eigenes Menü auf.
 * Ausnahmen: Textfelder und Text im Bearbeiten (dort hilft das Browser-Menü: Rechtschreibung,
 * Einfügen) und Umschalt+Rechtsklick (der Ausweg, wenn man es doch braucht).
 */
export function useKontextSperre(): void {
  useEffect(() => {
    // Wurde mit gedrückter rechter Taste gezogen (Schwenken, Auswahl), ist das kein Rechtsklick
    let ab: { x: number; y: number } | null = null;
    const runter = (e: PointerEvent) => { if (e.button === 2) ab = { x: e.clientX, y: e.clientY }; };
    const kontext = (e: MouseEvent) => {
      if (e.shiftKey) return;
      const gezogen = !!ab && Math.hypot(e.clientX - ab.x, e.clientY - ab.y) > 6;
      ab = null;
      const t = e.target as Element | null;
      if (!t || typeof t.closest !== 'function') return;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      if (gezogen) return;
      // M528: Bereiche mit eigenem Menü (Rechen-Tabelle: Zeilen und Spalten einfügen/löschen) öffnen es selbst
      if (t.closest('[data-eigenes-menue]')) return;
      // Langer Finger-Druck (Android): nur das Browser-Menü verhindern — eigene Gesten haben dort Vorrang
      if ((e as PointerEvent).pointerType === 'touch') return;
      const st = useBoard.getState();
      if (st.presenting) return;
      // Netz: hat sein eigenes Menü am Board-Knoten (Overview.tsx)
      if (t.closest('.ov-graph-svg')) return;
      const o = ortVon(e, t);
      // Zeilen im Baum und Kacheln der Übersicht: ihr ⋯-Menü am Zeiger
      const zeile = t.closest('.side-board, .side-proj-head, .side-space-head, .ov-board, .ovc-project-head, .ovc-space-head');
      const knopf = zeile?.querySelector('.ebenen-menu-knopf');
      if (knopf) { knopf.dispatchEvent(new CustomEvent(MENUE_HIER, { detail: o })); return; }
      // Board
      if (st.view !== 'board' || !t.closest('.react-flow') || t.closest('.ov-canvas')) return;
      const knoten = t.closest('.react-flow__node') as HTMLElement | null;
      if (knoten?.dataset.id) {
        const id = knoten.dataset.id;
        const board = selectActiveBoard(st);
        const n = board.nodes.find((k) => k.id === id);
        if (!n) return;
        // Rechtsklick auf eine nicht gewählte Karte wählt genau diese — wie in jedem Programm
        if (!n.selected) st.onNodesChange(board.nodes.map((k) => ({ id: k.id, type: 'select' as const, selected: k.id === id })));
        kontextSetzen(null);
        kartenMenueWuenschen(o);
        return;
      }
      const kante = t.closest('.react-flow__edge, .edge-label') as HTMLElement | null;
      const kid = kante?.dataset.id ?? kante?.closest('[data-edge-id]')?.getAttribute('data-edge-id') ?? undefined;
      if (kante && kid) {
        const board = selectActiveBoard(st);
        st.onEdgesChange(board.edges.map((k) => ({ id: k.id, type: 'select' as const, selected: k.id === kid })));
        kontextSetzen({ art: 'kante', id: kid, ...o });
        return;
      }
      if (t.closest('.react-flow__pane, .react-flow__renderer, .drawing-layer')) {
        kontextSetzen({ art: 'flaeche', ...o });
      }
    };
    window.addEventListener('pointerdown', runter, true);
    window.addEventListener('contextmenu', kontext, true);
    return () => { window.removeEventListener('pointerdown', runter, true); window.removeEventListener('contextmenu', kontext, true); };
  }, []);
}

/** Das Menü für Fläche und Verbindung — lebt im Board, weil es dessen Kamera braucht (Inhalt: KontextmenueBoard.tsx) */
export function BoardKontextmenue() {
  const ziel = useSyncExternalStore(kontextAbo, kontextZiel);
  return ziel ? <Suspense fallback={null}><BoardKontextmenueInhalt /></Suspense> : null;
}
