import { useState } from 'react';
import { useBoard, type BoardSortierung } from '../store';
import { boardToShareUrl, downloadBoardFile, hatAblageInhalt, SHARE_URL_LIMIT } from '../lib/share';
import {
  IArchive, IArchiveRestore, IArrowUp, IArrowDown, ICopy, IDownload, IDuplicate, IMoveTo,
  IPen, IPerson, IPlay, IPlus, IShare, ITrash, IReihenfolge, ICheck, IUsers, IX, IUhr,
} from './Icons';
import { versionenOeffnen } from '../lib/boardVersionen';
import { ebeneLoeschenFragen } from './EbeneLoeschenDialog';
import { zahlWort } from '../lib/sprache';
import type { BoardDoc } from '../store';

/**
 * M604: Der Inhalt der ⋯-Menüs an Board, Projekt und Bereich (M288/M312) — nachgeladen.
 *
 * Die Hülle (Knopf, Portal, Schließen, `insBild`) steht weiter in EbenenMenu.tsx und damit im Start-Paket; was im
 * aufgeklappten Menü steht, kommt erst mit dem ersten Zeigen auf ⋯ (bzw. still im Leerlauf, App.tsx). So bleibt Platz
 * im Start-Paket für die Anzeige-Lage des Aufbaus (M604, Prüfreihe m588).
 */

/** Link mit dem ganzen Board in die Zwischenablage — sonst als Datei (der Weg ohne Konto) */
export async function teilen(board: BoardDoc): Promise<void> {
  const showToast = useBoard.getState().showToast;
  try {
    const url = await boardToShareUrl(board);
    if (url.length > SHARE_URL_LIMIT) {
      downloadBoardFile(board);
      showToast('Board zu groß für einen Link, als Datei gesichert.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      // M390: ehrlich bleiben — was in der Geräte-Ablage liegt, passt in keinen Link
      showToast(hatAblageInhalt(board)
        ? 'Teilen-Link kopiert. Große Dateien und eigene Tools passen nicht in den Link – dafür „Sicherung herunterladen".'
        : 'Teilen-Link kopiert, er enthält das komplette Board.', false, hatAblageInhalt(board) ? 8000 : undefined);
    } catch {
      window.prompt('Link zum Kopieren (Strg+C):', url); // M340: Zwischenablage gesperrt — der Link ist trotzdem da
    }
  } catch {
    downloadBoardFile(board);
    showToast('Link nicht kopierbar, Board als Datei gesichert.');
  }
}

/** Alle Handgriffe an EINEM Board — überall dieselbe Reihenfolge */
export function BoardMenuInhalt({ boardId, onRename, zu, freigeben, linkOeffnen }: {
  boardId: string;
  onRename?: () => void;
  zu: () => void;
  /** Freigabe- und Link-Dialog leben in der Hülle, damit sie offen bleiben, wenn das Menü zugeht */
  freigeben: () => void;
  linkOeffnen: () => void;
}) {
  const board = useBoard((s) => s.boards.find((b) => b.id === boardId));
  const fremd = !!board && (!!board.geteiltVon || !!board.gastLink);   // M391: als Gast in diesem Board
  const spaces = useBoard((s) => s.spaces);
  const renameBoard = useBoard((s) => s.renameBoard);
  const duplicateBoard = useBoard((s) => s.duplicateBoard);
  const archiveBoard = useBoard((s) => s.archiveBoard);
  const moveBoard = useBoard((s) => s.moveBoard);
  const removeBoard = useBoard((s) => s.removeBoard);
  const openBoard = useBoard((s) => s.openBoard);
  const setView = useBoard((s) => s.setView);
  const setPresenting = useBoard((s) => s.setPresenting);
  const showToast = useBoard((s) => s.showToast);
  const [verschieben, setVerschieben] = useState(false);
  if (!board) return null;

  const eigenesProjekt = spaces
    .flatMap((sp) => sp.projects.map((p) => ({ sp, p })))
    .find(({ p }) => p.boardIds.includes(boardId));

  return (
      verschieben ? (
        <>
          <div className="ebenen-menu-titel">In welches Projekt?</div>
          {spaces.flatMap((sp) => sp.projects.map((p) => (
            <button
              key={p.id}
              role="menuitem"
              disabled={p.id === eigenesProjekt?.p.id}
              onClick={() => { moveBoard(boardId, p.id); showToast(`„${board.name}" liegt jetzt in „${p.name}".`); zu(); }}
            >
              <IMoveTo size={14} />
              <span><span translate="no">{sp.name} › {p.name}</span>{p.id === eigenesProjekt?.p.id ? ' (hier)' : ''}</span>
            </button>
          )))}
          <button role="menuitem" className="ebenen-menu-zurueck" onClick={() => setVerschieben(false)}>← Zurück</button>
        </>
      ) : (
        <>
          {/* M391: Das Board eines anderen benennt, archiviert und löscht man nicht — man verlässt es (im Dialog „Gemeinsames Board") */}
          {!fremd && <button role="menuitem" onClick={() => { zu(); if (onRename) onRename(); else {
            const n = window.prompt('Board umbenennen:', board.name);
            if (n?.trim()) renameBoard(boardId, n.trim());
          } }}><IPen size={14} /> Umbenennen</button>}
          <button role="menuitem" onClick={() => { duplicateBoard(boardId); zu(); }}>
            <IDuplicate size={14} /> Duplizieren
          </button>
          <button role="menuitem" onClick={() => setVerschieben(true)}>
            <IMoveTo size={14} /> In Projekt verschieben …
          </button>
          {/* M449: frühere Stände dieses Boards (automatisch gesichert) */}
          <button role="menuitem" onClick={() => { versionenOeffnen(boardId); zu(); }} data-taste="board-versionen">
            <IUhr size={14} /> Versionen …
          </button>
          <div className="ebenen-menu-titel">Weitergeben</div>
          {/* M391: immer da — ohne Konto sagt der Dialog, was fehlt (vorher fehlte der Punkt und niemand fand die Funktion) */}
          <button role="menuitem" onClick={() => { freigeben(); zu(); }} data-taste="board-freigeben">
            <IUsers size={14} /> {board.gastLink ? 'Gemeinsames Board …' : board.geteiltVon ? 'Geteilt mit mir …' : 'Gemeinsam bearbeiten …'}
          </button>
          <button role="menuitem" onClick={() => { linkOeffnen(); zu(); }} data-taste="board-link">
            <IShare size={14} /> Kopie per Link teilen …
          </button>
          {/* M476: EINE Datei mit allem (Anhänge, Bilder, PDFs, Kommentare, Striche, Vorlagen) — einspielen per Ablegen */}
          <button role="menuitem" data-taste="board-sicherung" onClick={() => { downloadBoardFile(board, false); zu(); }}>
            <IDownload size={14} /> Sicherung herunterladen
          </button>
          {/* M454: alle Kontakt-Karten des Boards als EINE .vcf – nur, wenn es welche gibt (M483: der vCard-Schreiber lädt mit dem Klick) */}
          {board.nodes.some((n) => n.type === 'kontakt') && (
            <button role="menuitem" data-taste="board-kontakte" onClick={() => { const { nodes, name } = board; void import('../lib/kontaktExport').then((m) => m.kontakteHerunterladen(nodes, name)); zu(); }}>
              <IPerson size={14} /> {`Kontakte als vCard (${board.nodes.filter((n) => n.type === 'kontakt').length})`}
            </button>
          )}
          {/* M503: Das Board, auf dem ich bin, startet bei der markierten Karte (bzw. von vorn ohne Auswahl); ein anderes Board von vorn */}
          <button role="menuitem" onClick={() => { const hier = useBoard.getState().activeId === boardId; setView('board'); openBoard(boardId); setPresenting(true, hier ? undefined : null); zu(); }}>
            <IPlay size={14} /> Präsentieren
          </button>
          {!fremd && <div className="ebenen-menu-titel">Aufräumen</div>}
          {!fremd && <button role="menuitem" onClick={() => { archiveBoard(boardId, !board.archived); zu(); }}>
            {board.archived ? <><IArchiveRestore size={14} /> Zurückholen</> : <><IArchive size={14} /> Archivieren</>}
          </button>}
          {fremd && <div className="ebenen-menu-titel">Aufräumen</div>}
          {fremd && <button role="menuitem" data-taste="board-verlassen" onClick={() => { freigeben(); zu(); }}><IX size={14} /> Verlassen …</button>}
          {!fremd && <button
            role="menuitem"
            className="ebenen-menu-gefahr"
            onClick={() => {
              // M530: ohne Browser-Rückfrage — die Meldung bietet „Rückgängig" (wie bei Bereich und Projekt); das letzte
              // sichtbare Board bleibt (der Hinweis kommt aus removeBoard, M523)
              removeBoard(boardId);
              zu();
            }}
          ><ITrash size={14} /> Löschen</button>}
        </>
      )
  );
}

/** Gleiche Ziele wie beim Ziehen, auch per Tastatur und auf Touch-Geräten. */
function Platzwahl({ liste, id, setzen, andereBereiche, zu, children }: {
  liste: ReadonlyArray<{ id: string }>;
  id: string;
  setzen: (vor?: string) => void;
  andereBereiche?: ReadonlyArray<{ id: string; name: string }>;
  zu: () => void;
  children: (knopf: React.ReactNode) => React.ReactNode;
}) {
  const [offen, setOffen] = useState(false);
  if (!offen) return children(
    <button role="menuitem" onClick={() => setOffen(true)}><IMoveTo size={14} /> Verschieben …</button>
  );
  const index = liste.findIndex((eintrag) => eintrag.id === id);
  return <>
    <button role="menuitem" disabled={index <= 0} onClick={() => { setzen(liste[index - 1].id); zu(); }}>
      <IArrowUp size={14} /> Eine Position nach vorn
    </button>
    <button role="menuitem" disabled={index < 0 || index >= liste.length - 1} onClick={() => { setzen(liste[index + 2]?.id); zu(); }}>
      <IArrowDown size={14} /> Eine Position nach hinten
    </button>
    {!!andereBereiche?.length && <>
      <div className="ebenen-menu-titel">In anderen Bereich verschieben</div>
      {andereBereiche.map((sp) => <button key={sp.id} role="menuitem" onClick={() => { useBoard.getState().moveProject(id, sp.id); zu(); }}>
        <IMoveTo size={14} /> <span translate="no">{sp.name}</span>
      </button>)}
    </>}
    <button role="menuitem" className="ebenen-menu-zurueck" onClick={() => setOffen(false)}>← Zurück</button>
  </>;
}

/**
 * M312: Und noch eine Ebene höher: am Bereich. Vorher gab es dafür nur
 * „+ Projekt" und „✕" als offene Knöpfe in der Übersicht — und im Baum gar
 * nichts. Jetzt dasselbe ⋯ wie bei Board und Projekt, an beiden Orten.
 */
export function BereichMenuInhalt({ spaceId, onRename, zu }: {
  spaceId: string;
  onRename?: () => void;
  zu: () => void;
}) {
  const spaces = useBoard((s) => s.spaces);
  const space = spaces.find((sp) => sp.id === spaceId);
  const renameSpace = useBoard((s) => s.renameSpace);
  const addProject = useBoard((s) => s.addProject);
  const einziger = spaces.length <= 1;
  if (!space) return null;
  const boardZahl = space.projects.reduce((n, p) => n + p.boardIds.length, 0);
  return (
      <Platzwahl liste={spaces} id={spaceId} setzen={(vor) => useBoard.getState().moveSpace(spaceId, vor)} zu={zu}>{(verschieben) => <>
        <button role="menuitem" onClick={() => { zu(); if (onRename) onRename(); else {
          const n = window.prompt('Bereich umbenennen:', space.name);
          if (n?.trim()) renameSpace(spaceId, n.trim());
        } }}><IPen size={14} /> Umbenennen</button>
        <button role="menuitem" onClick={() => { addProject(spaceId); zu(); }}>
          <IPlus size={14} /> Neues Projekt
        </button>
        {!einziger && verschieben}
        <div className="ebenen-menu-titel">Aufräumen</div>
        {/* M398: auch mit Inhalt – der Dialog fragt, was mit den Boards geschieht; nur der letzte Bereich bleibt */}
        <button
          role="menuitem"
          className="ebenen-menu-gefahr"
          disabled={einziger}
          title={einziger ? 'Der letzte Bereich bleibt bestehen' : undefined}
          data-taste="bereich-loeschen"
          onClick={() => { zu(); ebeneLoeschenFragen('bereich', spaceId); }}
        ><ITrash size={14} /> Löschen{boardZahl > 0 ? ' …' : ''}</button>
      </>}</Platzwahl>
  );
}

/** Dieselben Handgriffe eine Ebene höher: am Projekt */
export function ProjektMenuInhalt({ projectId, onRename, zu }: {
  projectId: string;
  onRename?: () => void;
  zu: () => void;
}) {
  const spaces = useBoard((s) => s.spaces);
  const boards = useBoard((s) => s.boards);
  const renameProject = useBoard((s) => s.renameProject);
  const duplicateProject = useBoard((s) => s.duplicateProject);
  const addBoard = useBoard((s) => s.addBoard);
  const archiveBoard = useBoard((s) => s.archiveBoard);
  const showToast = useBoard((s) => s.showToast);
  const setProjektSortierung = useBoard((s) => s.setProjektSortierung);
  // M310: Unteransicht „Reihenfolge" — wie „In Projekt verschieben" beim Board
  const [ordnen, setOrdnen] = useState(false);
  const bereich = spaces.find((sp) => sp.projects.some((p) => p.id === projectId));
  const projekt = bereich?.projects.find((p) => p.id === projectId);
  if (!bereich || !projekt) return null;
  const offen = projekt.boardIds.filter((id) => boards.some((b) => b.id === id && !b.archived));
  const sortierung = projekt.sortierung ?? 'manuell';
  const SORTIERUNGEN: ReadonlyArray<readonly [BoardSortierung, string, string]> = [
    ['manuell', 'Manuell', 'Boards im Baum oder in der Übersicht ziehen'],
    ['alphabetisch', 'Alphabetisch', 'A bis Z nach Name'],
    ['erstellt', 'Nach Erstellung', 'das älteste Board zuerst'],
  ];
  const sortName = SORTIERUNGEN.find(([k]) => k === sortierung)?.[1] ?? 'Manuell';

  return (
      ordnen ? (
        <>
          <div className="ebenen-menu-titel">Reihenfolge der Boards</div>
          {SORTIERUNGEN.map(([art, label, hinweis]) => (
            <button
              key={art}
              role="menuitemradio"
              aria-checked={art === sortierung}
              className={art === sortierung ? 'aktiv' : ''}
              title={hinweis}
              onClick={() => { setProjektSortierung(projectId, art); setOrdnen(false); zu(); }}
            >{art === sortierung ? <ICheck size={14} /> : <span className="ebenen-menu-leer" />} {label}</button>
          ))}
          <button role="menuitem" className="ebenen-menu-zurueck" onClick={() => setOrdnen(false)}>← Zurück</button>
        </>
      ) : (
      <Platzwahl liste={bereich.projects} id={projectId} zu={zu}
        setzen={(vor) => useBoard.getState().moveProject(projectId, bereich.id, vor)}
        andereBereiche={spaces.filter((sp) => sp !== bereich)}>{(verschieben) => <>
        <button role="menuitem" onClick={() => { zu(); if (onRename) onRename(); else {
          const n = window.prompt('Projekt umbenennen:', projekt.name);
          if (n?.trim()) renameProject(projectId, n.trim());
        } }}><IPen size={14} /> Umbenennen</button>
        <button role="menuitem" onClick={() => { addBoard(undefined, projectId); zu(); }}>
          <IPlus size={14} /> Neues Board
        </button>
        <button role="menuitem" onClick={() => { duplicateProject(projectId); zu(); }}>
          <ICopy size={14} /> Duplizieren (mit allen Boards)
        </button>
        <button role="menuitem" className="ebenen-menu-reihenfolge" onClick={() => setOrdnen(true)}>
          <IReihenfolge size={14} /> Reihenfolge: {sortName} …
        </button>
        {(bereich.projects.length > 1 || spaces.length > 1) && verschieben}
        <div className="ebenen-menu-titel">Aufräumen</div>
        <button
          role="menuitem"
          disabled={offen.length === 0}
          onClick={() => {
            /* Ein Projekt gilt als abgeschlossen, wenn seine Boards ruhen —
               einzeln wäre das bei zehn Boards zehnmal dieselbe Geste. */
            if (!window.confirm(`Alle ${offen.length} Boards in „${projekt.name}" archivieren? Sie bleiben erhalten und lassen sich einzeln zurückholen.`)) return;
            offen.forEach((id) => archiveBoard(id, true));
            // M390: gezählt wird, was wirklich archiviert wurde — das letzte sichtbare Board der Umgebung bleibt offen
            const geschafft = offen.filter((id) => useBoard.getState().boards.find((x) => x.id === id)?.archived).length;
            showToast(geschafft === offen.length
              ? `„${projekt.name}": ${zahlWort(geschafft, 'Board', 'Boards')} archiviert.`
              : `„${projekt.name}": ${geschafft} von ${zahlWort(offen.length, 'Board', 'Boards')} archiviert – das letzte sichtbare Board bleibt offen.`);
            zu();
          }}
        ><IArchive size={14} /> Alle Boards archivieren ({offen.length})</button>
        <button
          role="menuitem"
          className="ebenen-menu-gefahr"
          data-taste="projekt-loeschen"
          onClick={() => { zu(); ebeneLoeschenFragen('projekt', projectId); }}
        ><ITrash size={14} /> Löschen{projekt.boardIds.length > 0 ? ' …' : ''}</button>
      </>}</Platzwahl>
      )
  );
}
