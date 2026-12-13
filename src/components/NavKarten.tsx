import { useState } from 'react';
import { useBoard, type BoardDoc } from '../store';
import { nodeToText } from '../lib/serialize';
import {
  IAppWindow, IBubbles, ICalendar, IDiagram, IFluessig, IGantt, IHome, IHund, IImage, IKanban,
  IMail, IMinutes, INote, IPaperclip, IPerson, IPixi, ISquare, ITabelle, ITimer, IWeek,
} from './Icons';
import { kartenName, zahlWort } from '../lib/sprache';
import { baumAlleKarten, KARTEN_GRENZE, KARTEN_KURZ } from '../lib/baumOffen';

/**
 * M588: Die Karten unter einem aufgeklappten Board im Navigationsbaum — nachgeladen (Navigation.tsx hängt sie ein,
 * sobald ein Board aufgeklappt ist). Inhalt unverändert aus M584.
 */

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

type Karte = BoardDoc['nodes'][number];
const cardLabel = (n: { type?: string }) =>
  (nodeToText(n as Parameters<typeof nodeToText>[0]).split('\n').find((l) => l.trim()) ?? n.type ?? 'Karte')
    .replace(/^[#\-*\d.\s☐☑]+/, '').slice(0, 60);
/** M584: Name ohne „Datei: "/„Bild: " davor — die Art zeigt das Symbol */
const kartenTitel = (n: Karte): string => {
  const d = n.data as { titel?: string; name?: string; subject?: string };
  const eigen = (x?: string) => (typeof x === 'string' && x.trim() ? x.trim() : '');
  if (n.type === 'file') return (eigen(d.titel) || eigen(d.name) || 'Datei').slice(0, 60);
  if (n.type === 'image') return (eigen(d.titel) || eigen(d.name) || 'Screenshot').slice(0, 60);
  if (n.type === 'email') return (eigen(d.subject) || 'E-Mail').slice(0, 60);
  if (n.type === 'htmlapp') return (eigen(d.name) || 'Eigene App').slice(0, 60);
  return kartenName(cardLabel(n));
};

export function NavKarten({ board: b, archivZeigen, onNavigate }: { board: BoardDoc; archivZeigen: boolean; onNavigate?: () => void }) {
  const focusNode = useBoard((s) => s.focusNode);
  const [alle, setAlle] = useState(() => baumAlleKarten.has(b.id));
  const karten = b.nodes.filter((n) => n.type !== 'frame' && (archivZeigen || !n.archived));
  // M584: Lange Listen gekürzt — die ersten acht, dazu eine gewählte Karte, die weiter hinten steht
  const kurz = karten.length > KARTEN_GRENZE && !alle;
  const gezeigt = kurz ? karten.filter((n, i) => i < KARTEN_KURZ || n.selected) : karten;
  const alleUmschalten = () => {
    if (baumAlleKarten.has(b.id)) baumAlleKarten.delete(b.id); else baumAlleKarten.add(b.id);
    setAlle(baumAlleKarten.has(b.id));
  };
  return (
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
          onClick={alleUmschalten}
        >{kurz ? `Alle ${zahlWort(karten.length, 'Karte', 'Karten')} zeigen` : 'Weniger zeigen'}</button>
      )}
    </div>
  );
}
