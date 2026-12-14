import { useBoard } from '../store';
import { useDesign } from '../lib/designAttr';
import { AppZeichen } from './AppZeichen';

/**
 * M412: Das Logo führt zur Übersicht.
 *
 * Seit M312 öffnete es die Hilfe. Gewünscht war das Naheliegende: Ein Klick auf den Namen der App bringt nach
 * Hause – zur Übersicht aller Bereiche, Projekte und Boards. Das braucht man täglich, die Hilfe selten. Sie hat
 * jetzt ihren eigenen Knopf (das Fragezeichen in der Aktionsleiste bzw. am Fuß der Spalte), und das Haus-Symbol in
 * der Reiter-Leiste entfällt: zwei Wege zum selben Ziel nebeneinander waren einer zu viel.
 *
 * M561: Agency zeigte „pixi · notes“ als ruhenden Schriftzug mit violettem Trennpunkt (bis M601).
 *
 * M598: Links steht das App-Zeichen (wie Android die App zeigt), daneben der Name – in Klassisch in der serifenlosen
 * Schrift (Geist), in pix·el in der Pixelschrift. Das Zeichen ist in allen Looks dasselbe Motiv (daran erkennt man die
 * App); pix·el bekommt nur harte Kanten.
 *
 * M601: Agency zeigt genau das Logo von Klassisch – Zeichen mit derselben Rundung und „PixiNotes“ in Geist (Token
 * `--font-marke`, unabhängig von der Readex-Schrift des Looks), ohne Strich darunter. Die eigene Wortmarke
 * „pixi·notes“ (M561) ist entfallen; Fläche und Hover-Farbe des Knopfs bleiben Agency.
 */
export function AboutMenu() {
  const view = useBoard((s) => s.view);
  const setView = useBoard((s) => s.setView);
  const setOverviewMode = useBoard((s) => s.setOverviewMode);
  const setTasksOpen = useBoard((s) => s.setTasksOpen);
  const design = useDesign();
  const aktiv = view === 'overview';
  return (
    <div className="logo-wrap">
      <button
        className={`logo logo--zeichen ${aktiv ? 'active' : ''}`}
        onClick={() => { setOverviewMode('hierarchie'); setTasksOpen(false); setView('overview'); }}
        data-taste="uebersicht"
        title="Übersicht – alle Bereiche, Projekte und Boards"
        aria-label="PixiNotes – zur Übersicht"
        aria-current={aktiv ? 'page' : undefined}
      >
        <AppZeichen eckig={design === 'pixel'} />
        <span className="logo-name" translate="no">PixiNotes</span>
      </button>
    </div>
  );
}
