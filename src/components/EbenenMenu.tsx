import { nachLazy } from '../lib/nachLazy';
import { Suspense, useEffect, useRef, useState, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useBoard } from '../store';
import { useEscSchliesst } from '../lib/useEscSchliesst';
import { downloadBoardFile } from '../lib/share';
import { FreigabeDialogSpaet } from './FreigabeHost';
// M459: „Per Link teilen" (mit Konto-Anfragen) kommt erst beim Öffnen
const LinkDialog = nachLazy(() => import('./LinkDialog').then((m) => ({ default: m.LinkDialog })));
import { IMore } from './Icons';
import { MENUE_HIER } from '../lib/kontextmenue';
// M604: Der Inhalt der Menüs kommt nach (Start-Paket, m588) — beim ersten Zeigen auf ⋯ bzw. im Leerlauf (App.tsx)
export const ebenenMenuLaden = () => import('./EbenenMenuInhalt');
const BoardMenuInhalt = nachLazy(() => ebenenMenuLaden().then((m) => ({ default: m.BoardMenuInhalt })));
const BereichMenuInhalt = nachLazy(() => ebenenMenuLaden().then((m) => ({ default: m.BereichMenuInhalt })));
const ProjektMenuInhalt = nachLazy(() => ebenenMenuLaden().then((m) => ({ default: m.ProjektMenuInhalt })));

/**
 * M288: Ein Menü für die Ebenen ÜBER der Karte.
 *
 * Karten konnten längst alles — kopieren, duplizieren, verschieben,
 * archivieren, teilen, löschen. Boards und Projekte konnten je nach Ansicht
 * etwas anderes: in der Tab-Leiste umbenennen und schließen, auf der Kachel
 * umbenennen, präsentieren und löschen, im Navigator gar nichts. Wer die
 * Ansicht wechselte, musste umdenken.
 *
 * Deshalb steht dieses Menü hinter EINEM Knopf (⋯) und wird überall
 * eingehängt, wo ein Board oder ein Projekt sichtbar ist. Die Reihenfolge ist
 * fest: erst die harmlosen Handgriffe, dann das Weggeben, ganz unten das
 * Löschen — dieselbe Dramaturgie wie im ⋯-Menü der Auswahl-Leiste.
 */

/** Gemeinsame Hülle: Knopf + schwebendes Menü (Portal, damit es aus jeder
 *  Leiste, Kachel und Baumzeile herausragen darf) */

/** M347: Ein aufgeklapptes Menü ganz ins Bild holen — mit 8 Punkten Rand, nach seiner wirklichen Größe */
export function insBild(el: HTMLElement | null): void {
  if (!el) return;
  const r = el.getBoundingClientRect();
  const rand = 8;
  const vw = window.innerWidth, vh = window.innerHeight;
  // Am Rand VERANKERN statt hinschieben: wächst das Menü danach noch (Schrift lädt), bleibt es im Bild
  if (r.right > vw - rand) { el.style.left = 'auto'; el.style.right = `${rand}px`; }
  else if (r.left < rand) el.style.left = `${rand}px`;
  if (r.bottom > vh - rand) { el.style.top = 'auto'; el.style.bottom = `${rand}px`; }
  else if (r.top < rand) { el.style.top = `${rand}px`; el.style.bottom = 'auto'; }
  el.style.maxHeight = `${vh - 2 * rand}px`;
  el.style.overflowY = 'auto';
}

export function MenuHuelle({ titel, klasse, kinder }: {
  titel: string;
  klasse: string;
  kinder: (schliessen: () => void) => React.ReactNode;
}) {
  const [pos, setPos] = useState<{ x: number; y: number; hoch: boolean } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  /**
   * Schließen bei einem Zeiger AUSSERHALB — und zwar außerhalb von BEIDEM.
   *
   * Der übliche Helfer (useOutsideClose) prüft nur einen Container; das Menü
   * hängt aber als Portal am <body> und liegt damit außerhalb des Knopfes.
   * Gemessen: Jeder Klick im Menü galt so als „draußen", das Menü schloss
   * schon beim Aufsetzen des Zeigers, und der Klick erreichte den Eintrag nie.
   */
  useLayoutEffect(() => {
    if (!pos) return;
    const el = menu.current;
    insBild(el);
    // M604: Der Inhalt kann nachgeladen erst einen Augenblick später erscheinen — dann noch einmal ins Bild holen
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => insBild(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pos]);
  // M350: Rechtsklick auf die Zeile (Kontextmenue.tsx) öffnet dieses Menü am Zeiger
  const knopfRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const k = knopfRef.current;
    if (!k) return;
    const hier = (e: Event) => {
      const o = (e as CustomEvent<{ x: number; y: number }>).detail;
      if (!o) return;
      setPos({ x: o.x, y: o.y, hoch: false });
    };
    k.addEventListener(MENUE_HIER, hier);
    return () => k.removeEventListener(MENUE_HIER, hier);
  }, []);
  useEffect(() => {
    if (!pos) return;
    const zu = (e: PointerEvent) => {
      const z = e.target;
      if (!(z instanceof Node)) return;
      if (box.current?.contains(z) || menu.current?.contains(z)) return;
      setPos(null);
    };
    window.addEventListener('pointerdown', zu, true);
    return () => window.removeEventListener('pointerdown', zu, true);
  }, [pos]);
  useEscSchliesst(!!pos, () => setPos(null), knopfRef);   // M523: Esc schließt das Menü, der Fokus kehrt auf ⋯ zurück
  return (
    <span className="ebenen-menu-wrap" ref={box}>
      <button
        ref={knopfRef}
        className={`ebenen-menu-knopf ${klasse}${pos ? ' auf' : ''}`}
        title={titel}
        aria-label={titel}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          if (pos) { setPos(null); return; }
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          // Nach unten aufklappen, außer es ist kein Platz mehr — dann nach oben
          const hoch = r.bottom + 280 > window.innerHeight;
          setPos({ x: Math.min(r.left, window.innerWidth - 240), y: hoch ? r.top : r.bottom + 4, hoch });
        }}
        onDoubleClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
        onPointerEnter={() => void ebenenMenuLaden().catch(() => null)}
        onFocus={() => void ebenenMenuLaden().catch(() => null)}
      ><IMore size={13} /></button>
      {pos && createPortal(
        <div
          ref={menu}
          className="ebenen-menu"
          role="menu"
          style={pos.hoch
            ? { left: pos.x, bottom: window.innerHeight - pos.y + 4, top: 'auto' }
            : { left: pos.x, top: pos.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <Suspense fallback={null}>{kinder(() => setPos(null))}</Suspense>
        </div>,
        document.body,
      )}
    </span>
  );
}


/** Alle Handgriffe an EINEM Board — überall dieselbe Reihenfolge (Inhalt: EbenenMenuInhalt.tsx) */
export function BoardMenu({ boardId, onRename, klasse = '' }: {
  boardId: string;
  /** Wie das Umbenennen an dieser Stelle aussieht (Inline-Feld). Fehlt es,
   *  fragt das Menü selbst nach — besser als gar kein Umbenennen. */
  onRename?: () => void;
  klasse?: string;
}) {
  const board = useBoard((s) => s.boards.find((b) => b.id === boardId));
  // M330: Freigabe-Dialog (Konto) — lebt neben dem Menü, damit er offen bleibt, wenn das Menü zugeht
  const [freigabe, setFreigabe] = useState(false);
  // M357: Link-Dialog — kurzer Link mit Konto, sonst der bisherige Weg (Board im Link)
  const [linkOffen, setLinkOffen] = useState(false);
  if (!board) return null;
  return (
    <>
    {freigabe && createPortal(<FreigabeDialogSpaet boardId={boardId} onClose={() => setFreigabe(false)} />, document.body)}
    {linkOffen && createPortal(<Suspense fallback={null}><LinkDialog boardId={boardId} onClose={() => setLinkOffen(false)}
      ohneKonto={() => void ebenenMenuLaden().then((m) => m.teilen(board))} alsDatei={() => downloadBoardFile(board, false)} /></Suspense>, document.body)}
    <MenuHuelle titel={`Board „${board.name}": umbenennen, duplizieren, verschieben, archivieren, teilen, löschen`} klasse={klasse} kinder={(zu) => (
      <BoardMenuInhalt boardId={boardId} onRename={onRename} zu={zu} freigeben={() => setFreigabe(true)} linkOeffnen={() => setLinkOffen(true)} />
    )} />
    </>
  );
}

/**
 * M312: Und noch eine Ebene höher: am Bereich. Vorher gab es dafür nur
 * „+ Projekt" und „✕" als offene Knöpfe in der Übersicht — und im Baum gar
 * nichts. Jetzt dasselbe ⋯ wie bei Board und Projekt, an beiden Orten.
 */
export function BereichMenu({ spaceId, onRename, klasse = '' }: {
  spaceId: string;
  onRename?: () => void;
  klasse?: string;
}) {
  const name = useBoard((s) => s.spaces.find((sp) => sp.id === spaceId)?.name);
  if (name === undefined) return null;
  return (
    <MenuHuelle titel={`Bereich „${name}": umbenennen, Projekt anlegen, löschen`} klasse={klasse} kinder={(zu) => (
      <BereichMenuInhalt spaceId={spaceId} onRename={onRename} zu={zu} />
    )} />
  );
}

/** Dieselben Handgriffe eine Ebene höher: am Projekt */
export function ProjektMenu({ projectId, onRename, klasse = '' }: {
  projectId: string;
  onRename?: () => void;
  klasse?: string;
}) {
  const name = useBoard((s) => s.spaces.flatMap((sp) => sp.projects).find((p) => p.id === projectId)?.name);
  if (name === undefined) return null;
  return (
    <MenuHuelle titel={`Projekt „${name}": umbenennen, Board anlegen, sortieren, duplizieren, archivieren, löschen`} klasse={klasse} kinder={(zu) => (
      <ProjektMenuInhalt projectId={projectId} onRename={onRename} zu={zu} />
    )} />
  );
}
