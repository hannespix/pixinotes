import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBoard } from '../store';
import { useImZugFest } from '../lib/imZugFest';
import { useRandZiehen } from '../lib/randZiehen';
import { useOutsideClose } from '../lib/useOutsideClose';
import { useEscSchliesst } from '../lib/useEscSchliesst';
import { fensterDarueber } from '../lib/overlay';
import { collectTasks } from '../lib/tasks';
import { useFristenStand } from '../lib/dates';
import { InlineName } from './InlineName';
import { NavTree } from './Navigation';
import { Rechtliches } from './TopActions';
import { IChevronL, IChevronR, IEingang, IHelp, IHome, IPanelLeft, IPlus, ITasks, IVorlage, IX } from './Icons';
import { eingangOeffnen, eingangZahl } from '../lib/eingang';
import { zahlWort } from '../lib/sprache';

/**
 * Die Navigation der App.
 *
 * Ab Tablet-Breite (861 Punkte) und mit „Navigation links" (Voreinstellung
 * seit M263) ist sie die linke SPALTE: Suche, 🏠 Übersicht, ✓ Aufgaben,
 * darunter der ganze Baum (Bereich › Projekt › Board › Karte, Navigation.tsx),
 * am Fuß ＋ Neu und ‹. Die Fläche beginnt rechts davon.
 *
 * M312: „Aufgaben" ist hier zu Hause (es ist keine Board-Aktion, also nicht
 * im Dock); ＋ ist ein Menü (Board · Projekt · Bereich · Beispiele) statt nur
 * „Board im aktuellen Projekt"; „Teilen" am Fuß und das ✕ an Reitern sind weg —
 * beides steht im ⋯ des Boards.
 *
 * Am Telefon (und ohne die Spalte) bleibt die Kopfleiste: 🏠, Brotkrume
 * „Bereich › Projekt", die Boards des Projekts als Reiter oder — wenn kein
 * Reiter mehr ganz hineinpasst — als Board-Wähler. Die Brotkrume öffnet
 * denselben Baum als Ausstülpung von links.
 *
 * M297: Vorher gab es die Hierarchie dreimal (Spalte, Navigator-Popup, rechte
 * Seitenleiste) und das Netz zweimal. Jetzt: ein Baum, zwei Orte; das Netz
 * nur noch in der Übersicht.
 */
export function Tabs() {
  const boards = useImZugFest((s) => s.boards);   // M525: im Zug festgehalten (die Reiter zeigen keine Karten-Lage)
  const spaces = useBoard((s) => s.spaces);
  const activeId = useBoard((s) => s.activeId);
  const view = useBoard((s) => s.view);
  const setView = useBoard((s) => s.setView);
  const setOverviewMode = useBoard((s) => s.setOverviewMode);
  const openBoard = useBoard((s) => s.openBoard);
  const addBoard = useBoard((s) => s.addBoard);
  const addProject = useBoard((s) => s.addProject);
  const addSpace = useBoard((s) => s.addSpace);
  const addStarter = useBoard((s) => s.addStarter);
  const renameBoard = useBoard((s) => s.renameBoard);
  const showToast = useBoard((s) => s.showToast);
  const showArchived = useBoard((s) => s.showArchived);
  const tasksOpen = useBoard((s) => s.tasksOpen);
  const setTasksOpen = useBoard((s) => s.setTasksOpen);
  const navLinks = useBoard((s) => s.navLinks);
  const [navOpen, setNavOpen] = useState(false);
  // M312: ＋ Neu als kleines Menü am Fuß (Board · Projekt · Bereich · Beispiele)
  const [neuMenu, setNeuMenu] = useState(false);
  const neuRef = useRef<HTMLDivElement | null>(null);
  useOutsideClose(neuMenu, neuRef, () => setNeuMenu(false));
  const neuKnopf = useRef<HTMLButtonElement | null>(null);
  useEscSchliesst(neuMenu, () => setNeuMenu(false), neuKnopf);   // M523
  // Offene Aufgaben über alle Boards — die Zahl am Eintrag „Aufgaben"
  // M459: die Fristen-Erkennung lädt bei Bedarf — danach neu zählen (überfällig hängt an ihr)
  const fristenStand = useFristenStand();
  const taskStats = useMemo(() => {
    const ts = collectTasks(boards);
    return { open: ts.length, overdue: ts.filter((t) => t.urgency === 'overdue').length };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards, fristenStand]);
  // M478: wartende Einträge im Eingang — ohne Eintrag kein Knopf (die Spalte bleibt so ruhig wie vorher)
  const eingangWartet = useMemo(() => eingangZahl(boards), [boards]);
  // M245: Die Ausstülpung ist in der Breite ziehbar, die Breite wird gemerkt
  const navBreite = useBoard((s) => s.navBreite);
  const setNavBreite = useBoard((s) => s.setNavBreite);
  const navGriff = useRandZiehen('links', setNavBreite, 380);
  /**
   * M308: Die Spalte ist in der Breite ziehbar und per Knopf ausblendbar.
   * Vorher gab es dafür nur Alt+U und den Schalter in den Einstellungen —
   * beides findet niemand, der es nicht schon kennt. Der Griff sitzt am
   * rechten Rand der Spalte; sie beginnt 18 Punkte vom Fensterrand, darum
   * zieht der Zeiger die Breite „minus 18" (Doppelklick: Ausgangsbreite).
   */
  const spalteBreite = useBoard((s) => s.spalteBreite);
  const setSpalteBreite = useBoard((s) => s.setSpalteBreite);
  const setNavLinks = useBoard((s) => s.setNavLinks);
  const spalteGriff = useRandZiehen('links', (px) => setSpalteBreite(px - 18), 268 + 18);
  /**
   * M297: Spalte oder Kopfleiste? Dieselbe Grenze wie im Stylesheet (861
   * Punkte) — gemessen per Media-Query, damit JS und CSS nie auseinanderlaufen.
   */
  const [breit, setBreit] = useState(() => window.matchMedia('(min-width: 861px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 861px)');
    const on = () => setBreit(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const spalte = navLinks && breit;
  /* M412: Ragen Reiter links oder rechts über die Reihe hinaus? Statt eines Rollbalkens zeigt ein weicher Rand,
     dass es dort weitergeht (Stylesheet: .gerollt, .mehr-rechts). */
  const [rollt, setRollt] = useState({ links: false, rechts: false });
  const reiheSchluessel = boards.map((b) => b.id + b.name).join('\n');
  const rollMessen = () => {
    const el = reiheRef.current;
    if (!el) return;
    const neu = { links: el.scrollLeft > 2, rechts: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 };
    setRollt((alt) => (alt.links === neu.links && alt.rechts === neu.rechts ? alt : neu));
  };
  /**
   * M236: Beim Board-Wechsel den aktiven Tab ins Bild holen.
   *
   * Das Kleben (CSS `position: sticky`) sorgt dafür, dass er nie ganz
   * verschwindet — aber wer über die Suche auf ein Board springt, das weit
   * rechts in der Reihe liegt, soll auch die NACHBARN sehen.
   */
  const reiheRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = reiheRef.current?.querySelector('.tab.active') as HTMLElement | null;
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [activeId, view]);
  // M412: Ränder der Reihe nachführen – beim Aufbau, wenn sich ihre Breite oder die Zahl der Boards ändert
  useEffect(() => {
    const el = reiheRef.current;
    rollMessen();
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(rollMessen);
    ro.observe(el);
    const spaeter = window.setTimeout(rollMessen, 400);   // nach dem weichen Hinrollen zum aktiven Reiter
    return () => { ro.disconnect(); window.clearTimeout(spaeter); };
    // M486: nicht nach JEDEM Render — die Reihe rendert bei jedem Zug-Ereignis mit (sie hört auf `boards`), und das
    // Messen von scrollWidth erzwang dann ein Layout der ganzen Seite (über 40 ms je Mausbewegung mit 200 Karten)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reiheSchluessel, activeId, view, spalte]);

  /**
   * M261: Reihe oder Wähler? Das entscheidet der PLATZ, nicht die Fenstergröße.
   *
   * Eine Media-Query wäre hier falsch: Sie kennt weder die Anzeigegröße
   * (A− / A+ skaliert per CSS-Zoom, M236) noch die linke Navigation, die der
   * Reihe Platz wegnimmt. Gemessen wird deshalb, was wirklich übrig bleibt.
   * Unter der Schwelle passt kein einziger Reiter vollständig hinein — dort
   * ist eine Scrollreihe keine Bedienung, sondern ein Rätsel.
   */
  const SCHWELLE = 300;
  const leisteRef = useRef<HTMLDivElement | null>(null);
  const [kompakt, setKompakt] = useState(false);
  /**
   * M261: Auf schmalen Leisten weicht der Bereichsname aus der Brotkrume.
   * Bewusst NICHT an `kompakt` gekoppelt: Das Einklappen schafft Platz, und
   * Platz entscheidet über `kompakt` — die beiden würden sich gegenseitig
   * aufschaukeln. Beide hängen deshalb an derselben Obergrenze der Leiste.
   */
  const [krumeKurz, setKrumeKurz] = useState(false);
  useEffect(() => {
    const el = leisteRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const messen = () => {
      const stil = getComputedStyle(el);
      /* In der linken Spalte stehen die Boards untereinander — dort ist Höhe
         da und Breite egal, der Wähler wäre ein Rückschritt. */
      if (stil.flexDirection === 'column') { setKompakt(false); setKrumeKurz(false); return; }
      /**
       * Gemessen wird der ERLAUBTE Platz, nicht der belegte: `.tabs` ist
       * fixiert positioniert und damit inhaltsbreit. Nach dem Umschalten auf
       * den Wähler schrumpfte sie mit, die Messung blieb unter der Schwelle
       * hängen. Die Obergrenze (--kopf-rest bzw. --kopf-voll) kennt den Modus
       * dagegen nicht.
       */
      const grenze = parseFloat(stil.maxWidth);
      const voll = Number.isFinite(grenze) ? grenze : el.clientWidth;
      setKrumeKurz(voll < 560);
      const fest = [...el.children]
        .filter((c) => !c.classList.contains('tabs-scroll') && !c.classList.contains('tab-picker-wrap'))
        .reduce((n, c) => n + (c as HTMLElement).offsetWidth + 4, 0);
      const frei = voll - fest - 10; // Innenabstand der Leiste
      /* Hysterese gegen Flattern genau an der Kante */
      setKompakt((war) => (war ? frei < SCHWELLE + 40 : frei < SCHWELLE));
    };
    // Nach dem Layout messen: --kopf-rest schreibt lib/kopfmass.ts in seinem
    // eigenen Beobachter, und dessen Reihenfolge ist nicht zugesichert.
    let warten = 0;
    const spaeter = () => { cancelAnimationFrame(warten); warten = requestAnimationFrame(messen); };
    spaeter();
    const ro = new ResizeObserver(spaeter);
    ro.observe(el);
    ro.observe(document.body);
    window.addEventListener('resize', spaeter);
    return () => {
      cancelAnimationFrame(warten);
      ro.disconnect();
      window.removeEventListener('resize', spaeter);
    };
  }, []);

  /**
   * M252: Wie viel Platz die linke Navigation gerade belegt — als `--nav-offen`
   * an der Wurzel. Dock, Toast, Zeichen-Palette und die Filterleiste der
   * Netz-Ansicht rücken damit in die Mitte der FREIEN Fläche.
   * GEMESSEN, nicht geraten: In der Spalte hängt die Breite an Schrift und
   * Text-Zoom, die Ausstülpung ist frei ziehbar.
   */
  useEffect(() => {
    const wurzel = document.documentElement;
    const messen = () => {
      const el = !breit ? null
        : navOpen ? document.querySelector('.nav-panel')
          : navLinks ? document.querySelector('.tabs') : null;
      /* offsetLeft/offsetWidth statt getBoundingClientRect: Das Panel fährt
         mit einer Transformation ein, der Layout-Wert steht sofort richtig
         und ist schon in Layoutpunkten, wie das Stylesheet sie erwartet. */
      const box = el as HTMLElement | null;
      wurzel.style.setProperty('--nav-offen',
        box ? `${Math.round(box.offsetLeft + box.offsetWidth)}px` : '0px');
    };
    const id = requestAnimationFrame(messen);
    window.addEventListener('resize', messen);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', messen);
      wurzel.style.setProperty('--nav-offen', '0px');
    };
  }, [navOpen, navLinks, navBreite, spalteBreite, view, breit]);

  // M251/M297: Alt+W — in der Spalte öffnet es die Suche (M312: das Feld im
  // Baum IST die Suche), sonst klappt es die Ausstülpung auf und zu.
  useEffect(() => {
    const um = () => {
      if (navLinks && window.matchMedia('(min-width: 861px)').matches) {
        useBoard.getState().setSearchOpen(true);
        return;
      }
      setNavOpen((o) => !o);
    };
    window.addEventListener('pixinotes:navigator', um);
    return () => window.removeEventListener('pixinotes:navigator', um);
  }, [navLinks]);
  // Esc schließt die Ausstülpung (der Backdrop fängt Klicks ohnehin ab)
  useEffect(() => {
    if (!navOpen) return;
    // M523: nicht, solange ein anderes Fenster über der Ausstülpung liegt
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !fensterDarueber(document.querySelector('.nav-backdrop'), e)) setNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);
  /**
   * M456: Solange die Ausstülpung offen ist, ist alles dahinter `inert` — Tab, Vorlese-Programm und Finger erreichen
   * die Kopfleiste und das Board nicht mehr (die Fokus-Führung selbst übernimmt lib/fensterFokus.ts, dort steht
   * .nav-backdrop in der Fenster-Liste). Gesetzt wird ein Bild später: Die Fenster-Führung merkt sich vorher noch,
   * wo der Fokus stand (der Auslöser liegt im Hintergrund). Aufgehoben wird SOFORT beim Schließen (Layout-Effekt,
   * noch im selben Commit) — sonst gäbe die Fenster-Führung den Fokus an einen Knopf zurück, der noch inert ist.
   */
  useLayoutEffect(() => {
    if (!navOpen) return;
    const gesetzt: HTMLElement[] = [];
    const id = requestAnimationFrame(() => {
      for (const el of document.body.children) {
        if (!(el instanceof HTMLElement) || el.classList.contains('nav-backdrop') || el.inert) continue;
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
        el.inert = true;
        gesetzt.push(el);
      }
    });
    return () => { cancelAnimationFrame(id); for (const el of gesetzt) el.inert = false; };
  }, [navOpen]);
  // In der Spalte gibt es keine Ausstülpung — wer das Fenster verbreitert, hat sie nicht mehr offen
  useEffect(() => { if (spalte) setNavOpen(false); }, [spalte]);

  const byId = useMemo(() => new Map(boards.map((b) => [b.id, b])), [boards]);

  // Aktiven Kontext (Bereich + Projekt) zum aktiven Board ermitteln
  const context = useMemo(() => {
    for (const sp of spaces) {
      for (const proj of sp.projects) {
        if (proj.boardIds.includes(activeId)) return { space: sp, project: proj };
      }
    }
    const first = spaces[0]?.projects[0];
    return first ? { space: spaces[0], project: first } : null;
  }, [spaces, activeId]);

  // Boards des aktiven Projekts (in Projekt-Reihenfolge) — nur DIE als Tabs
  const projectBoards = useMemo(() => {
    const ids = context?.project.boardIds ?? [];
    const list = ids.map((id) => byId.get(id))
      .filter((b): b is NonNullable<typeof b> => !!b)
      // M288: Archivierte Boards belegen keinen Reiter mehr — genau dafür
      // archiviert man sie. Sichtbar bleiben sie mit „Archiv einblenden"
      // (Dock → ⋯ „Mehr") und natürlich, solange man auf einem steht.
      .filter((b) => showArchived || !b.archived || b.id === activeId);
    // Waisen-Board aktiv? Dann wenigstens dieses zeigen.
    if (!list.some((b) => b.id === activeId) && byId.has(activeId)) list.push(byId.get(activeId)!);
    return list;
  }, [context, byId, activeId, showArchived]);

  /** Board-Wähler auf schmalen Schirmen (M261) */
  const aktivesBoard = useMemo(
    () => projectBoards.find((b) => b.id === activeId) ?? projectBoards[0],
    [projectBoards, activeId],
  );

  /** Eintrag „Aufgaben" — in der Spalte unter Übersicht, am Handy im Kopf der Ausstülpung */
  const aufgabenKnopf = (klasse: string, danach?: () => void) => (
    <button
      className={`${klasse} tab-tasks ${tasksOpen && view !== 'overview' ? 'active' : ''}`}
      data-taste="aufgaben"
      title={taskStats.open > 0
        ? `Aufgaben & Erinnerungen: ${taskStats.open} offen über alle Boards${taskStats.overdue > 0 ? `, ${taskStats.overdue} überfällig` : ''}`
        : 'Aufgaben & Erinnerungen aller Boards'}
      aria-label="Aufgaben"
      onClick={() => { setView('board'); setTasksOpen(true); danach?.(); }}
    >
      <ITasks size={15} />
      <span className="tab-home-label">Aufgaben</span>
      {taskStats.open > 0 && <span className={`tab-badge ${taskStats.overdue > 0 ? 'red' : ''}`}>{taskStats.open}</span>}
    </button>
  );

  /** M478: Eintrag „Eingang" — direkt unter „Aufgaben", nur solange etwas darin wartet */
  const eingangKnopf = (klasse: string, danach?: () => void) => (eingangWartet > 0 ? (
    <button
      className={`${klasse} tab-eingang`}
      data-taste="eingang"
      title={`Eingang: ${zahlWort(eingangWartet, 'Eintrag wartet', 'Einträge warten')} aufs Einsortieren`}
      aria-label={`Eingang, ${zahlWort(eingangWartet, 'Eintrag', 'Einträge')}`}
      onClick={() => { eingangOeffnen(); danach?.(); }}
    >
      <IEingang size={15} />
      <span className="tab-home-label">Eingang</span>
      <span className="tab-badge">{eingangWartet}</span>
    </button>
  ) : null);

  return (
    <div className={`tabs ${kompakt ? 'kompakt' : ''} ${krumeKurz ? 'krume-kurz' : ''} ${spalte ? 'spalte' : ''}`} ref={leisteRef}>
      {spalte && <div className="spalte-griff" {...spalteGriff}><span /></div>}
      {/* M412: In der Reihe führt das Logo zur Übersicht – das Haus daneben war derselbe Weg ein zweites Mal.
          In der Spalte bleibt „Übersicht" die erste Zeile der Liste. */}
      {spalte && (
      <button
        className={`tab-home ${view === 'overview' ? 'active' : ''}`}
        aria-current={view === 'overview' ? 'page' : undefined}
        title="Übersicht"
        aria-label="Übersicht"
        onClick={() => { setOverviewMode('hierarchie'); setTasksOpen(false); setView('overview'); }}
      >
        <IHome size={15} />
        <span className="tab-home-label">Übersicht</span>
      </button>
      )}
      {spalte && aufgabenKnopf('tab-tasks')}
      {spalte && eingangKnopf('tab-tasks')}
      {!spalte && !kompakt && (
        /* Brotkrume „Bereich › Projekt" öffnet den Baum als Ausstülpung von links */
        <button
          className={`tab-nav ${navOpen ? 'active' : ''}`}
          data-taste="navigator"
          title={`${context?.space.name ?? '—'} › ${context?.project.name ?? '—'} – Navigation öffnen`}
          aria-haspopup="dialog"
          aria-expanded={navOpen}
          aria-controls="nav-panel"
          onClick={() => setNavOpen((o) => !o)}
        >
          <span className="tab-nav-space" translate="no">{context?.space.name ?? '—'}</span>
          <IChevronR size={11} />
          <span className="tab-nav-proj" translate="no">{context?.project.name ?? '—'}</span>
        </button>
      )}
      {navOpen && createPortal(
        <div className="nav-backdrop" onClick={() => setNavOpen(false)}>
          {/* M245: Ausstülpung am linken Rand — angedockt, in der Breite ziehbar, deckend. */}
          <div className="nav-panel slideout nodrag" id="nav-panel" style={{ width: navBreite }} role="dialog" aria-modal="true" aria-label="Navigation" onClick={(e) => e.stopPropagation()}>
            <div className="nav-grip" {...navGriff}><span /></div>
            <div className="nav-head">
              <b>Navigation</b>
              <button
                className="nav-overview"
                title="Übersicht"
                onClick={() => { setOverviewMode('hierarchie'); setTasksOpen(false); setView('overview'); setNavOpen(false); }}
              ><IHome size={13} /> Übersicht</button>
              {aufgabenKnopf('nav-overview', () => setNavOpen(false))}
              {eingangKnopf('nav-overview', () => setNavOpen(false))}
              {breit && (
                /* M308: Der Weg zurück zur Spalte — ab Tablet-Breite, am Telefon gibt es keine */
                <button
                  className="nav-overview nav-anheften"
                  title="Als Spalte links anheften (Alt+U)"
                  onClick={() => { setNavLinks(true); setNavOpen(false); }}
                ><IPanelLeft size={13} /> Anheften</button>
              )}
              <button className="nav-x" title="Schließen (Esc)" aria-label="Schließen" onClick={() => setNavOpen(false)}><IX size={13} /></button>
            </div>
            <NavTree onNavigate={() => setNavOpen(false)} />
          </div>
        </div>,
        document.body,
      )}
      {spalte ? (
        /* M297: Der Baum sitzt fest in der Spalte */
        <NavTree />
      ) : kompakt ? (
        /* M261: Unterhalb einer gemessenen Breite trägt der Streifen keinen
           einzigen Reiter mehr. M301: Dort steht EIN Knopf mit dem Weg
           „Projekt › Board", und der öffnet denselben Baum wie die Brotkrume —
           vorher standen Brotkrume und Board-Wähler nebeneinander, zwei Wege
           zum selben Ziel auf der schmalsten Leiste. */
        <button
          className={`tab-nav tab-pfad ${navOpen ? 'active' : ''}`}
          data-taste="navigator"
          title={`${context?.space.name ?? '—'} › ${context?.project.name ?? '—'} › ${aktivesBoard?.name ?? '—'} – Navigation öffnen`}
          aria-haspopup="dialog"
          aria-expanded={navOpen}
          aria-controls="nav-panel"
          onClick={() => setNavOpen((o) => !o)}
        >
          <span className="tab-nav-proj tab-pfad-proj" translate="no">{context?.project.name ?? '—'}</span>
          <span className="tab-pfad-trenner">›</span>
          <span className="tab-pfad-board" translate="no">{aktivesBoard?.name ?? '—'}</span>
          <IChevronR size={11} className="tab-picker-pfeil" />
        </button>
      ) : (
      /* Nur die Board-Tabs des AKTIVEN Projekts — scrollen bei Bedarf */
      <div className={`tabs-scroll ${rollt.links ? 'gerollt' : ''} ${rollt.rechts ? 'mehr-rechts' : ''}`} ref={reiheRef} role="tablist" aria-label="Boards des Projekts"
        onScroll={rollMessen}
        onWheel={(e) => {
          // M412: Das Mausrad rollt die Reiter seitwärts (ein Rollbalken ist nicht mehr zu sehen)
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
          el.scrollLeft += e.deltaY;
        }}>
        {projectBoards.map((b) => (
          <div
            key={b.id}
            className={`tab ${b.id === activeId && view === 'board' ? 'active' : ''}`}
            onClick={() => openBoard(b.id)}
            title="Klick = wechseln · Doppelklick auf den Namen = umbenennen"
            role="tab"
            aria-selected={b.id === activeId && view === 'board'}
            tabIndex={b.id === activeId || (view !== 'board' && b.id === projectBoards[0]?.id) ? 0 : -1}
            onKeyDown={(e) => {
              // M412: mit der Tastatur – Eingabe/Leertaste öffnet; ← → zum Nachbarn übernimmt die eine Regel
              // für alle Leisten (pfeilTasten.ts)
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openBoard(b.id); }
            }}
          >
            <InlineName value={b.name} className="tab-name" onRename={(name) => renameBoard(b.id, name)} />
            <span className="tab-count">{b.nodes.filter((n) => showArchived || !n.archived).length}</span>
          </div>
        ))}
      </div>
      )}
      {/* M238/M312: ＋ Neu und ‹ als eigene Gruppe — in der Reihe eine Flex-Zeile
          in der Flex-Zeile, in der Spalte der Fuß der Liste. */}
      <div className="tabs-foot">
      <div className="neu-wrap" ref={neuRef}>
        {neuMenu && (
          <div className="ebenen-menu neu-menu" role="menu" aria-label="Neu anlegen">
            <button role="menuitem" onClick={() => {
              setNeuMenu(false);
              addBoard(undefined, context?.project.id);
              showToast(`Neues Board in „${context?.project.name ?? 'Allgemein'}".`);
            }}><IPlus size={14} /> Board <small>in „{context?.project.name ?? 'Allgemein'}"</small></button>
            {/* M379: dasselbe mit Karten für einen bekannten Anlass — Besprechung, Rückblick, Projektplan … */}
            <button role="menuitem" data-taste="neu-vorlage" onClick={() => {
              setNeuMenu(false);
              window.dispatchEvent(new CustomEvent('pixinotes:vorlagen', { detail: { projectId: context?.project.id } }));
            }}><IVorlage size={14} /> Board aus Vorlage …</button>
            <button role="menuitem" onClick={() => {
              setNeuMenu(false);
              if (context) addProject(context.space.id); else addSpace();
            }}><IPlus size={14} /> Projekt <small>in „{context?.space.name ?? 'Allgemein'}"</small></button>
            <button role="menuitem" onClick={() => { setNeuMenu(false); addSpace(); }}>
              <IPlus size={14} /> Bereich
            </button>
            <div className="ebenen-menu-titel">Zum Ausprobieren</div>
            <button role="menuitem" onClick={() => { setNeuMenu(false); addStarter(); }}>
              Beispiel-Umgebung hinzufügen
            </button>
          </div>
        )}
        <button
          ref={neuKnopf}
          className={`tab-add ${neuMenu ? 'active' : ''}`}
          title="Neu: Board, Projekt, Bereich"
          aria-label="Neu"
          aria-haspopup="menu"
          aria-expanded={neuMenu}
          onClick={() => setNeuMenu((o) => !o)}
        >
          <IPlus size={14} />
        </button>
      </div>
      {spalte && (
        /* M412: Die Hilfe sitzt in der Spalte am Fuß (in der Reihe: in der Aktionsleiste) */
        <button className="tab-hilfe" data-taste="hilfe" title="Hilfe · Was ist neu · Impressum" aria-label="Hilfe" onClick={() => useBoard.getState().setHelpOpen(true)}>
          <IHelp size={15} />
        </button>
      )}
      {/* M619: Impressum und Datenschutz (§ 5 DDG: ein Klick, immer sichtbar) stehen in der Spalte an ihrem Fuß —
          ohne Spalte unten rechts in der Ecke (App.tsx), am Telefon in der Hilfe (M296) */}
      {spalte && <Rechtliches />}
      {spalte && (
        <button
          className="tab-spalte-zu"
          title="Spalte ausblenden (Alt+U)"
          aria-label="Spalte ausblenden"
          onClick={() => setNavLinks(false)}
        >
          <IChevronL size={14} />
        </button>
      )}
      </div>
    </div>
  );
}
