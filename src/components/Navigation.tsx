import { Suspense, useEffect, useMemo, useState } from 'react';
import { useBoard } from '../store';
import { IArchive, IChevronR, IFolder, ILock, ISearch, IUsers } from './Icons';
import { useBaumZiehen } from './baumZiehen';
import { InlineName } from './InlineName';
import { BereichMenu, BoardMenu, ProjektMenu } from './EbenenMenu';
import { baumOffenLesen, baumOffenSchreiben } from '../lib/baumOffen';
import { nachLazy } from '../lib/nachLazy';

/**
 * M588: Die Kartenliste unter einem aufgeklappten Board (Symbol je Kartenart, Namen, Kürzen, M584) lädt nach —
 * seit M584 sind die Karten zu, bis man den Pfeil drückt; im Start steht nur der Baum aus Bereichen, Projekten und
 * Boards. Im Leerlauf holt App.tsx den Teil still nach, ein gemerkt aufgeklapptes Board holt ihn sofort.
 */
export const navKartenLaden = () => import('./NavKarten');
const NavKarten = nachLazy(() => navKartenLaden().then((m) => ({ default: m.NavKarten })));

import { useNutzerBoards } from '../lib/eingang';

/**
 * M297: DER Baum der App — Bereich › Projekt › Board › Karte.
 *
 * Bis M296 gab es ihn dreimal: als Navigator-Ausstülpung aus der Brotkrume
 * (M183), als rechte Seitenleiste (M194) und, verkürzt auf das aktive
 * Projekt, als linke Spalte (M238/M263). Jede Fassung hatte eigene Regeln,
 * eigene Suche und eigene Knöpfe. Jetzt gibt es einen Baum und zwei Orte,
 * an denen er hängt: ab Tablet-Breite fest in der linken Spalte (Tabs.tsx),
 * am Telefon als Ausstülpung hinter der Brotkrume.
 *
 * Was zu sehen ist, folgt OneNotes Seitenliste: alle Bereiche und Projekte,
 * die Boards nur des aufgeklappten Projekts (das aktive ist es immer), die
 * Karten nur des aufgeklappten Boards (das aktive ist es immer).
 *
 * M312: Das Feld oben ist DIE Suche der App (Strg+K) — vorher filterte es nur
 * den Baum, und die Kopfleiste hatte daneben eine zweite Suche mit anderem
 * Vorrat. Jede Zeile trägt nur Name und Zahl; das ⋯ erscheint beim Zeigen,
 * der Stift zum Umbenennen ist weg (Doppelklick oder ⋯ → Umbenennen).
 */
export function NavTree({ onNavigate }: { onNavigate?: () => void }) {
  const spaces = useBoard((s) => s.spaces);
  const boards = useNutzerBoards();   // M478: Der Eingang steht nicht im Baum (auch nicht unter „Ohne Projekt")
  const activeId = useBoard((s) => s.activeId);
  // M619: Nur EIN Eintrag ist der aktuelle Ort. In der Übersicht und in den Aufgaben ist das offene Board nur gemerkt.
  const hier = useBoard((s) => s.view === 'board' && !s.tasksOpen);
  const openBoard = useBoard((s) => s.openBoard);
  const setView = useBoard((s) => s.setView);
  const renameBoard = useBoard((s) => s.renameBoard);
  const showArchived = useBoard((s) => s.showArchived);
  const setShowArchived = useBoard((s) => s.setShowArchived);
  const setSearchOpen = useBoard((s) => s.setSearchOpen);
  const [umbenennen, setUmbenennen] = useState<string | null>(null);
  const ziehZeile = useBaumZiehen();
  const byId = useMemo(() => new Map(boards.map((b) => [b.id, b])), [boards]);
  // M391: Wer nur als Gast hier ist (per Link gekommen, nichts Eigenes), sieht keine leeren eigenen Bereiche —
  // „Arbeit › Allgemein (0)" neben dem einen Board, um das es geht, ist nur Ballast. Mit dem ersten eigenen Board sind sie da.
  const sichtbareBereiche = useMemo(() => {
    const nurGast = boards.length > 0 && boards.every((b) => b.geteiltVon || b.gastLink);
    return nurGast ? spaces.filter((sp) => sp.projects.some((p) => p.boardIds.length > 0)) : spaces;
  }, [boards, spaces]);
  /**
   * M309: Archivierte Karten sind im Baum verborgen, bis man das Archiv
   * einblendet — wie auf dem Board (Dock) und in Kacheln und Netz (M232).
   * Vorher listete und zählte der Baum sie mit, und in der Übersicht gab es
   * keinen Schalter dagegen. Der Schalter steht am Fuß des Baums, nur wenn
   * es überhaupt Archiviertes gibt; er flippt denselben Stand wie das Dock.
   */
  const lebt = (n: { archived?: boolean }) => showArchived || !n.archived;
  const archivZahl = useMemo(
    () => boards.reduce((n, b) => n + (b.archived ? 1 : 0) + b.nodes.filter((x) => x.archived).length, 0),
    [boards],
  );

  const aktivesProjekt = useMemo(() => {
    for (const sp of spaces) for (const p of sp.projects) if (p.boardIds.includes(activeId)) return p.id;
    return null;
  }, [spaces, activeId]);
  /*
   * M621: Von selbst offen ist nur das Projekt, in dem man gerade ist; beim Wechsel klappt es wieder zu. Vorher blieb jedes
   * besuchte Projekt stehen, nach zehn Boards war der Baum doppelt so lang wie der Schirm. Was man am Pfeil aufklappt
   * (`offeneProjekte`), bleibt offen. `nachlauf`: das vorige Projekt geht einen Augenblick später zu, sonst rutschte dem
   * Doppelklick (Umbenennen) die Zeile unter der Maus weg. `zu`: das eigene Projekt von Hand zugeklappt.
   */
  const [offeneProjekte, setOffeneProjekte] = useState<Set<string>>(() => new Set());
  const [nachlauf, setNachlauf] = useState(aktivesProjekt);
  const [zu, setZu] = useState<string | null>(null);
  const projektAuf = (id: string) => offeneProjekte.has(id) || ((id === aktivesProjekt || id === nachlauf) && zu !== id);
  const projektKlappen = (id: string) => {
    const auf = projektAuf(id);
    if (id === aktivesProjekt || zu === id) setZu(auf ? id : null);
    setOffeneProjekte((s) => { const n = new Set(s); if (auf) n.delete(id); else n.add(id); return n; });
  };
  /*
   * M584: Die Karten eines Boards sind zu, bis man sie aufklappt — auch beim aktiven Board. Vorher klappte jedes
   * geöffnete Board auf und blieb es; nach ein paar Wechseln war die Seitenleiste eine endlose Liste. Was man
   * selbst aufklappt, bleibt offen (je Gerät gemerkt, lib/baumOffen.ts); die Zahl an der Zeile sagt, dass dort
   * Karten sind. Das Projekt des aktiven Boards geht weiter auf — es zeigt nur Boardnamen.
   */
  const [offeneBoards, setOffeneBoards] = useState<Set<string>>(baumOffenLesen);
  useEffect(() => {
    setZu(null);
    const uhr = window.setTimeout(() => setNachlauf(aktivesProjekt), 600);
    return () => window.clearTimeout(uhr);
  }, [aktivesProjekt]);

  const umgeschaltet = (s: Set<string>, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  const boardKlappen = (id: string) => {
    const neu = umgeschaltet(offeneBoards, id);
    setOffeneBoards(neu);
    baumOffenSchreiben(neu, (x) => byId.has(x));
  };

  const geheZu = (id: string) => { setView('board'); openBoard(id); onNavigate?.(); };

  // Boards ohne Projekt (nach Imports o. Ä.) — unten unter „Ohne Projekt"
  const waisen = useMemo(() => {
    const zugeordnet = new Set(spaces.flatMap((sp) => sp.projects.flatMap((p) => p.boardIds)));
    return boards.filter((b) => !zugeordnet.has(b.id));
  }, [spaces, boards]);

  const boardZeile = (b: (typeof boards)[number], projektId: string | null = null) => {
    const auf = offeneBoards.has(b.id);
    return (
      <div key={b.id}>
        <div
          {...ziehZeile({ art: 'board', id: b.id, elternId: projektId ?? undefined },
            `side-board ${b.id === activeId ? `active${hier ? ' hier' : ''}` : ''}${b.archived ? ' archiviert' : ''}`,
            !!projektId && umbenennen !== b.id)}
        >
          <button
            className={`side-board-arrow ${auf ? 'open' : ''}`}
            title={auf ? 'Karten einklappen' : 'Karten zeigen'}
            aria-label={auf ? 'Karten einklappen' : 'Karten zeigen'}
            aria-expanded={auf}
            onClick={() => boardKlappen(b.id)}
          ><IChevronR size={11} /></button>
          {umbenennen === b.id ? (
            <InlineName
              value={b.name}
              className="side-board-name"
              editing
              onEditingChange={(an) => { if (!an) setUmbenennen(null); }}
              onRename={(name) => { renameBoard(b.id, name); setUmbenennen(null); }}
            />
          ) : (
            <button
              className="side-board-name"
              translate="no"
              title={b.name}
              aria-current={hier && b.id === activeId ? 'page' : undefined}
              onClick={() => geheZu(b.id)}
              onDoubleClick={(e) => { e.preventDefault(); setUmbenennen(b.id); }}
            >{b.name}</button>
          )}
          {b.archived && <span className="archiv-marke">Archiv</span>}
          {b.geteiltVon && <span className="side-board-geteilt" data-rolle={b.geteiltRolle === 'lesen' ? 'lesen' : 'mit'} title={`Geteilt von ${b.geteiltVonName ?? 'einem anderen Konto'}${b.geteiltRolle === 'lesen' ? ' – nur lesen' : ''}`} aria-label={b.geteiltRolle === 'lesen' ? 'geteiltes Board, nur lesen' : 'geteiltes Board'}>{b.geteiltRolle === 'lesen' ? <ILock size={12} /> : <IUsers size={12} />}</span>}
          <span className="side-board-count">{b.nodes.filter(lebt).length}</span>
          <BoardMenu boardId={b.id} onRename={() => setUmbenennen(b.id)} />
        </div>
        {auf && <Suspense fallback={null}><NavKarten board={b} archivZeigen={showArchived} onNavigate={onNavigate} /></Suspense>}
      </div>
    );
  };

  return (
    <div className="side-tree nav-tree">
      <button
        className="side-tree-find"
        onClick={() => setSearchOpen(true)}
        data-taste="suche"
        aria-label="Suche öffnen"
      >
        <ISearch size={13} /><span>Suchen …</span><kbd>Strg K</kbd>
      </button>
      {sichtbareBereiche.map((sp) => {
        const projekte = sp.projects.map((p) => ({
          p,
          liste: p.boardIds
            .map((id) => byId.get(id))
            .filter((b): b is NonNullable<typeof b> => !!b)
            .filter((b) => showArchived || !b.archived || b.id === activeId),
        }));
        return (
          <section key={sp.id} className="side-space">
            <div {...ziehZeile({ art: 'bereich', id: sp.id }, 'side-space-head')}>
              <div className="side-space-name" translate="no">{sp.name}</div>
              <BereichMenu spaceId={sp.id} />
            </div>
            {projekte.map(({ p, liste }) => {
              const auf = projektAuf(p.id);
              return (
                <div key={p.id} className={`side-proj ${auf ? 'auf' : ''}`}>
                  <div {...ziehZeile({ art: 'projekt', id: p.id, elternId: sp.id }, 'side-proj-head')}>
                    <button
                      className={`side-board-arrow ${auf ? 'open' : ''}`}
                      title={auf ? 'Boards einklappen' : 'Boards zeigen'}
                      aria-label={auf ? 'Boards einklappen' : 'Boards zeigen'}
                      aria-expanded={auf}
                      onClick={() => projektKlappen(p.id)}
                    ><IChevronR size={11} /></button>
                    <button
                      className="side-proj-name"
                      translate="no"
                      title={liste.length > 0 ? `${p.name} öffnen` : 'Projekt ist leer'}
                      onClick={() => { if (liste.length > 0) geheZu(liste[0].id); else projektKlappen(p.id); }}
                    >
                      {/* M438: Ein Projekt ist ein Ordner — leise markiert, damit es sich von seinen Boards abhebt */}
                      <IFolder size={13} className="side-proj-ordner" aria-hidden="true" />
                      <span className="side-proj-text">{p.name}</span>
                    </button>
                    {!auf && <span className="side-board-count">{liste.length}</span>}
                    <ProjektMenu projectId={p.id} />
                  </div>
                  {auf && (
                    // M438: Die Boards hängen eingerückt an einer feinen Linie unter ihrem Projekt
                    <div className="side-proj-boards">
                      {liste.length === 0 && <div className="side-empty">leer</div>}
                      {liste.map((b) => boardZeile(b, p.id))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      {waisen.length > 0 && (
        <section className="side-space">
          <div className="side-space-head"><div className="side-space-name">Ohne Projekt</div></div>
          <div className="side-proj auf">{waisen.map((b) => boardZeile(b))}</div>
        </section>
      )}
      {archivZahl > 0 && (
        <button
          className={`side-archiv ${showArchived ? 'on' : ''}`}
          data-taste="archivZeigen"
          title={showArchived ? 'Archivierte Karten und Boards ausblenden' : 'Archivierte Karten und Boards einblenden'}
          onClick={() => setShowArchived(!showArchived)}
        >
          <IArchive size={12} /> {showArchived ? 'Archiv ausblenden' : `Archiv einblenden (${archivZahl})`}
        </button>
      )}
    </div>
  );
}
