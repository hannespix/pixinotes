// M588: Das Rechtsklick-Menü für Fläche und Verbindung (M350) — nachgeladen.
// Es erscheint erst beim ersten Rechtsklick; im Start-Paket steht nur die Hülle in Kontextmenue.tsx, die das Ziel
// abonniert und diesen Teil einhängt, sobald es eines gibt. Im Leerlauf nach dem Start holt App.tsx ihn still nach.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useReactFlow } from '@xyflow/react';
import { selectActiveBoard, useBoard } from '../store';
import { makeNote } from '../lib/nodes';
import { ablageSetzen, kontextAbo, kontextSetzen, kontextZiel } from '../lib/kontextmenue';
import { insBild } from './EbenenMenu';
import { einpassRand } from '../lib/boardZoom';
import { taste } from '../lib/tasten';
import { IFit, IGridLayout, IPen, IPlus, ITag, ITrash, INote, IStopSq, IReihenfolge, IPlay } from './Icons';
import { aufbauModusSetzen, BOARD_RAHMEN, rahmenReiseStarten } from '../lib/rahmenReise';
import { alleToolsAnhalten, laufendeTools } from '../lib/toolsLaufen';

/** Das Menü für Fläche und Verbindung — lebt im Board, weil es dessen Kamera braucht */
export function BoardKontextmenueInhalt() {
  const ziel = useSyncExternalStore(kontextAbo, kontextZiel);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => { if (ziel) insBild(ref.current); }, [ziel]);
  // M616: Schon beim Einhängen hören, nicht erst nach dem Zeichnen — kommt der Inhalt nachgeladen (erster Rechtsklick),
  // ging ein sofort gedrücktes Esc sonst ins Leere, und das Menü blieb stehen (GitHub-Rechner, m547)
  useLayoutEffect(() => {
    if (!ziel) return;
    const zu = (e: Event) => {
      if (e instanceof KeyboardEvent) { if (e.key === 'Escape') { e.stopPropagation(); kontextSetzen(null); } return; }
      if (ref.current?.contains(e.target as Node)) return;
      kontextSetzen(null);
    };
    // erster Fokus aufs Menü: Pfeiltasten (M345) gehen dann sofort
    requestAnimationFrame(() => (ref.current?.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true }));
    window.addEventListener('pointerdown', zu, true);
    window.addEventListener('keydown', zu, true);
    window.addEventListener('wheel', zu, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', zu, true);
      window.removeEventListener('keydown', zu, true);
      window.removeEventListener('wheel', zu, true);
    };
  }, [ziel]);
  if (!ziel) return null;
  const st = useBoard.getState();
  const tun = (fn: () => void) => () => { kontextSetzen(null); fn(); };
  const tk = (id: string) => { const k = taste(id); return k ? <kbd className="kontext-taste">{k}</kbd> : null; };

  let inhalt: React.ReactNode;
  if (ziel.art === 'flaeche') {
    const { x, y } = ziel;
    inhalt = (
      <>
        <button role="menuitem" onClick={tun(() => st.addNode(makeNote(screenToFlowPosition({ x: x - 20, y: y - 16 }))))}>
          <INote size={14} /><span>Notiz hier</span>{tk('neueNotiz')}
        </button>
        <button role="menuitem" onClick={tun(() => { ablageSetzen({ x, y }); window.dispatchEvent(new Event('pixinotes:palette')); })}>
          <IPlus size={14} /><span>Modul hier einfügen …</span>
        </button>
        <div className="ebenen-menu-titel">Ansicht</div>
        <button role="menuitem" onClick={tun(() => { void fitView({ padding: einpassRand(0.15), duration: 400 }); })}>
          <IFit size={14} /><span>Alles einpassen</span>{tk('einpassen')}
        </button>
        <button role="menuitem" onClick={tun(() => {
          const b = selectActiveBoard(useBoard.getState());
          useBoard.getState().onNodesChange(b.nodes.filter((n) => !n.archived || useBoard.getState().showArchived).map((n) => ({ id: n.id, type: 'select' as const, selected: true })));
        })}
        >
          <IGridLayout size={14} /><span>Alles auswählen</span>{tk('alleWaehlen')}
        </button>
        {/* M604: Aufbau für das ganze Board („Rahmen 0" der Reise, auch ohne Rahmen) */}
        <button role="menuitem" data-taste="board-aufbau-festlegen" onClick={tun(() => aufbauModusSetzen(st.activeId, BOARD_RAHMEN))}>
          <IReihenfolge size={14} /><span>Aufbau des Boards festlegen …</span>{selectActiveBoard(st).aufbau?.length ? <span className="aufbau-zahl">{selectActiveBoard(st).aufbau!.length}</span> : null}
        </button>
        {!!selectActiveBoard(st).aufbau?.length && (
          <button role="menuitem" data-taste="board-aufbau-praesentieren" onClick={tun(() => rahmenReiseStarten(st.activeId, BOARD_RAHMEN))}>
            <IPlay size={14} /><span>Schritt für Schritt präsentieren</span>{tk('rahmenReise')}
          </button>
        )}
        <div className="ebenen-menu-titel">Werkzeuge</div>
        <button role="menuitem" onClick={tun(() => st.setTool('pen'))}>
          <IPen size={14} /><span>Zeichnen</span>{tk('zeichnen')}
        </button>
        <button role="menuitemcheckbox" aria-checked={st.gridSnap} onClick={tun(() => st.setGridSnap(!st.gridSnap))}>
          <IGridLayout size={14} /><span>Raster-Fang {st.gridSnap ? 'aus' : 'an'}</span>{tk('raster')}
        </button>
        {/* M535: laufende Tools rechnen weiter, auch wenn niemand hinsieht — alle auf einmal anhalten */}
        {laufendeTools() > 0 && (
          <button role="menuitem" data-taste="tools-anhalten" onClick={tun(alleToolsAnhalten)}>
            <IStopSq size={14} /><span>Alle Tools anhalten</span>
          </button>
        )}
      </>
    );
  } else {
    const id = ziel.id;
    inhalt = (
      <>
        <button role="menuitem" onClick={tun(() => {
          // die Beschriftung der Verbindung sitzt in LabeledEdge — ein Klick darauf öffnet das Feld
          const el = document.querySelector(`.edge-label[data-edge-id="${id}"] .edge-label-text`) as HTMLElement | null;
          el?.click();
        })}
        >
          <ITag size={14} /><span>Beziehung benennen</span>
        </button>
        <button role="menuitem" className="ebenen-menu-gefahr" onClick={tun(() => st.removeEdge(id))}>
          <ITrash size={14} /><span>Verbindung löschen</span>{tk('loeschen')}
        </button>
      </>
    );
  }
  return createPortal(
    <div
      ref={ref}
      className="ebenen-menu kontext-menue"
      role="menu"
      aria-label={ziel.art === 'flaeche' ? 'Board' : 'Verbindung'}
      style={{ left: ziel.x, top: ziel.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {inhalt}
    </div>,
    document.body,
  );
}
