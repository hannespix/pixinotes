import { useEffect, useMemo, useState } from 'react';
import { useBoard } from '../store';
import { nodeToText } from '../lib/serialize';
import {
  IAppWindow, IArchive, IBubbles, ICalendar, IChevronR, IDiagram, IFluessig, IFolder, IGantt, IHome, IHund, IImage, IKanban,
  ILock, IMail, IMinutes, INote, IPaperclip, IPerson, IPixi, ISearch, ISquare, ITabelle, ITimer, IUsers, IWeek,
} from './Icons';
import { useBaumZiehen } from './baumZiehen';
import { InlineName } from './InlineName';
import { BereichMenu, BoardMenu, ProjektMenu } from './EbenenMenu';
import { kartenName, zahlWort } from '../lib/sprache';
import { baumAlleKarten, baumOffenLesen, baumOffenSchreiben, KARTEN_GRENZE, KARTEN_KURZ } from '../lib/baumOffen';

/**
 * M584: Ein Symbol je Kartenart statt des Worts davor. Vorher stand vor jeder Datei „Datei: …", vor jedem Bild
 * „Bild: …" — in einer Ablage mit 45 Karten las man links nur noch Präfixe. Das Symbol trägt die Art (für
 * Bildschirmleser als Beschriftung), der Name bleibt der Name.
 */
const KARTEN_ART: Record<string, { Icon: typeof INote; label: string }> = {
  note: { Icon: INote, label: 'Notiz' },
  file: { Icon: IPaperclip, label: 'Datei' },
  image: { Icon: IImage, label: 'Bild' },
  email: { Icon: IMail, label: 'E-Mail' },
  kanban: { Icon: IKanban, label: 'Kanban' },
  gantt: { Icon: IGantt, label: 'Zeitplan' },
  mermaid: { Icon: IDiagram, label: 'Diagramm' },
  calendar: { Icon: ICalendar, label: 'Kalender' },
  sheet: { Icon: ITabelle, label: 'Tabelle' },
  week: { Icon: IWeek, label: 'Planer' },
  minutes: { Icon: IMinutes, label: 'Protokoll' },
  time: { Icon: ITimer, label: 'Zeiterfassung' },
  bubbles: { Icon: IBubbles, label: 'Ideen' },
  htmlapp: { Icon: IAppWindow, label: 'Eigene App' },
  kontakt: { Icon: IPerson, label: 'Kontakt' },
  fluessig: { Icon: IFluessig, label: 'Flüssige Schrift' },
  pixi: { Icon: IPixi, label: 'Pixi' },
  hund: { Icon: IHund, label: 'Hund' },
  shape: { Icon: ISquare, label: 'Form' },
  portal: { Icon: IHome, label: 'Projekt-Portal' },
};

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
  const openBoard = useBoard((s) => s.openBoard);
  const setView = useBoard((s) => s.setView);
  const focusNode = useBoard((s) => s.focusNode);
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

  // Das Projekt des aktiven Boards ist immer aufgeklappt, das aktive Board auch
  const aktivesProjekt = useMemo(() => {
    for (const sp of spaces) for (const p of sp.projects) if (p.boardIds.includes(activeId)) return p.id;
    return null;
  }, [spaces, activeId]);
  const [offeneProjekte, setOffeneProjekte] = useState<Set<string>>(() => new Set(aktivesProjekt ? [aktivesProjekt] : []));
  /*
   * M584: Die Karten eines Boards sind zu, bis man sie aufklappt — auch beim aktiven Board. Vorher klappte jedes
   * geöffnete Board auf und blieb es; nach ein paar Wechseln war die Seitenleiste eine endlose Liste. Was man
   * selbst aufklappt, bleibt offen (je Gerät gemerkt, lib/baumOffen.ts); die Zahl an der Zeile sagt, dass dort
   * Karten sind. Das Projekt des aktiven Boards geht weiter auf — es zeigt nur Boardnamen.
   */
  const [offeneBoards, setOffeneBoards] = useState<Set<string>>(baumOffenLesen);
  const [alleKarten, setAlleKarten] = useState<Set<string>>(() => new Set(baumAlleKarten));
  useEffect(() => {
    if (aktivesProjekt) setOffeneProjekte((s) => (s.has(aktivesProjekt) ? s : new Set([...s, aktivesProjekt])));
  }, [aktivesProjekt]);

  const umgeschaltet = (s: Set<string>, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  const toggle = (setter: (f: (s: Set<string>) => Set<string>) => void, id: string) => setter((s) => umgeschaltet(s, id));
  const boardKlappen = (id: string) => {
    const neu = umgeschaltet(offeneBoards, id);
    setOffeneBoards(neu);
    baumOffenSchreiben(neu, (x) => byId.has(x));
  };
  const alleUmschalten = (id: string) => {
    if (baumAlleKarten.has(id)) baumAlleKarten.delete(id); else baumAlleKarten.add(id);
    setAlleKarten(new Set(baumAlleKarten));
  };

  const cardLabel = (n: { type?: string }) =>
    (nodeToText(n as Parameters<typeof nodeToText>[0]).split('\n').find((l) => l.trim()) ?? n.type ?? 'Karte')
      .replace(/^[#\-*\d.\s☐☑]+/, '').slice(0, 60);
  /** M584: Name ohne „Datei: "/„Bild: " davor — die Art zeigt das Symbol */
  const kartenTitel = (n: (typeof boards)[number]['nodes'][number]): string => {
    const d = n.data as { titel?: string; name?: string; subject?: string };
    const eigen = (x?: string) => (typeof x === 'string' && x.trim() ? x.trim() : '');
    if (n.type === 'file') return (eigen(d.titel) || eigen(d.name) || 'Datei').slice(0, 60);
    if (n.type === 'image') return (eigen(d.titel) || eigen(d.name) || 'Screenshot').slice(0, 60);
    if (n.type === 'email') return (eigen(d.subject) || 'E-Mail').slice(0, 60);
    if (n.type === 'htmlapp') return (eigen(d.name) || 'Eigene App').slice(0, 60);
    return kartenName(cardLabel(n));
  };
  const geheZu = (id: string) => { setView('board'); openBoard(id); onNavigate?.(); };

  // Boards ohne Projekt (nach Imports o. Ä.) — unten unter „Ohne Projekt"
  const waisen = useMemo(() => {
    const zugeordnet = new Set(spaces.flatMap((sp) => sp.projects.flatMap((p) => p.boardIds)));
    return boards.filter((b) => !zugeordnet.has(b.id));
  }, [spaces, boards]);

  const boardZeile = (b: (typeof boards)[number], projektId: string | null = null) => {
    const auf = offeneBoards.has(b.id);
    const karten = auf ? b.nodes.filter((n) => n.type !== 'frame' && lebt(n)) : [];
    // M584: Lange Listen gekürzt — die ersten acht, dazu eine gewählte Karte, die weiter hinten steht
    const kurz = karten.length > KARTEN_GRENZE && !alleKarten.has(b.id);
    const gezeigt = kurz ? karten.filter((n, i) => i < KARTEN_KURZ || n.selected) : karten;
    return (
      <div key={b.id}>
        <div
          {...ziehZeile({ art: 'board', id: b.id, elternId: projektId ?? undefined },
            `side-board ${b.id === activeId ? 'active' : ''}${b.archived ? ' archiviert' : ''}`,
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
              onClick={() => geheZu(b.id)}
              onDoubleClick={(e) => { e.preventDefault(); setUmbenennen(b.id); }}
            >{b.name}</button>
          )}
          <BoardMenu boardId={b.id} onRename={() => setUmbenennen(b.id)} />
          {b.archived && <span className="archiv-marke">Archiv</span>}
          {b.geteiltVon && <span className="side-board-geteilt" data-rolle={b.geteiltRolle === 'lesen' ? 'lesen' : 'mit'} title={`Geteilt von ${b.geteiltVonName ?? 'einem anderen Konto'}${b.geteiltRolle === 'lesen' ? ' – nur lesen' : ''}`} aria-label={b.geteiltRolle === 'lesen' ? 'geteiltes Board, nur lesen' : 'geteiltes Board'}>{b.geteiltRolle === 'lesen' ? <ILock size={12} /> : <IUsers size={12} />}</span>}
          <span className="side-board-count">{b.nodes.filter(lebt).length}</span>
        </div>
        {auf && (
          <div className="side-cards">
            {karten.length === 0 && <div className="side-empty">keine Karten</div>}
            {gezeigt.map((n) => {
              const art = KARTEN_ART[n.type ?? ''] ?? KARTEN_ART.note;
              return (
                <button
                  key={n.id}
                  className={`side-card${n.archived ? ' archiviert' : ''}`}
                  title="Zur Karte springen"
                  onClick={() => { focusNode(b.id, n.id, { einpassen: true }); onNavigate?.(); }}
                >
                  <art.Icon size={12} className="side-card-art" role="img" aria-hidden={false} aria-label={art.label} />
                  <span className="side-card-name" translate="no">{kartenTitel(n)}</span>
                </button>
              );
            })}
            {karten.length > KARTEN_GRENZE && (
              <button
                className="side-card-mehr"
                aria-expanded={!kurz}
                onClick={() => alleUmschalten(b.id)}
              >{kurz ? `Alle ${zahlWort(karten.length, 'Karte', 'Karten')} zeigen` : 'Weniger zeigen'}</button>
            )}
          </div>
        )}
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
              const auf = offeneProjekte.has(p.id);
              return (
                <div key={p.id} className={`side-proj ${auf ? 'auf' : ''}`}>
                  <div {...ziehZeile({ art: 'projekt', id: p.id, elternId: sp.id }, 'side-proj-head')}>
                    <button
                      className={`side-board-arrow ${auf ? 'open' : ''}`}
                      title={auf ? 'Boards einklappen' : 'Boards zeigen'}
                      aria-label={auf ? 'Boards einklappen' : 'Boards zeigen'}
                      aria-expanded={auf}
                      onClick={() => toggle(setOffeneProjekte, p.id)}
                    ><IChevronR size={11} /></button>
                    <button
                      className="side-proj-name"
                      translate="no"
                      title={liste.length > 0 ? `${p.name} öffnen` : 'Projekt ist leer'}
                      onClick={() => { if (liste.length > 0) geheZu(liste[0].id); else toggle(setOffeneProjekte, p.id); }}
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
