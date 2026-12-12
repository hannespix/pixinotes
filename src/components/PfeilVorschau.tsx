// M578: Vorschau einer Pfeil-Übernahme — „Aus der Notiz: 3 Aufgaben gefunden – übernehmen?"
//
// Regel des Eigentümers: erst zeigen, dann ändern. Ein Pfeil Notiz → Kanban legt nicht still Tickets an, sondern zeigt
// am Pfeilende (unter der Ziel-Karte) eine kleine Liste mit Häkchen; geändert wird erst mit „… übernehmen" — als EIN
// Rückgängig-Schritt. „Verwerfen" (oder Esc) lässt alles, wie es ist; der Pfeil bleibt.
//
// Eigene kleine React-Wurzel am Ende von <body> (wie ThemenDialog): nachgeladen mit der Übernahme, nichts im Start-Paket,
// kein Eingriff in App.tsx. Die Lage wird einmal beim Öffnen gemessen (kein Mitlaufen beim Verschieben der Fläche —
// M535: nichts rechnet dauernd). Die Vorschau schließt sich von selbst, wenn sie nicht mehr gilt: Pfeil per Strg+Z
// weg, Ziel gelöscht, anderes Board.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useBoard } from '../store';
import type { PfeilKandidat } from '../lib/pfeilUebernahme';

export interface VorschauAngebot {
  zielId: string;
  /** „Aus der Notiz: 3 Aufgaben gefunden – übernehmen?" */
  titel: string;
  hinweise: string[];
  kandidaten: PfeilKandidat[];
  /** „übernehmen" bzw. „eintragen" (Kontakt → Person) */
  aktion: 'uebernehmen' | 'eintragen';
  annehmen: (gewaehlt: PfeilKandidat[]) => void;
  /** Gilt die Vorschau noch? (Pfeil da, Ziel da, Board offen) */
  gilt: () => boolean;
}

let ort: HTMLDivElement | null = null;
let wurzel: Root | null = null;
let offenFuer: string | null = null;

/** Die offene Vorschau schließen (ohne etwas zu ändern) */
export function vorschauSchliessen(): void {
  offenFuer = null;
  const w = wurzel; const o = ort;
  wurzel = null; ort = null;
  if (w) setTimeout(() => { w.unmount(); o?.remove(); }, 0);
}

/** Für welche Karte ist gerade eine Vorschau offen? */
export const vorschauOffen = (): string | null => offenFuer;

/** Vorschau zeigen — eine zur Zeit; eine neue ersetzt die alte */
export function vorschauZeigen(a: VorschauAngebot): void {
  vorschauSchliessen();
  ort = document.createElement('div');
  document.body.appendChild(ort);
  wurzel = createRoot(ort);
  offenFuer = a.zielId;
  wurzel.render(<Vorschau a={a} />);
}

function Vorschau({ a }: { a: VorschauAngebot }) {
  const [an, setAn] = useState<boolean[]>(() => a.kandidaten.map((k) => k.vorgewaehlt !== false));
  const [lage, setLage] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const gewaehlt = an.filter(Boolean).length;

  // Lage einmal messen: unter der Ziel-Karte, sonst darüber, sonst am unteren Rand
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const b = el.offsetWidth; const h = el.offsetHeight;
    const karte = document.querySelector(`.react-flow__node[data-id="${CSS.escape(a.zielId)}"]`)?.getBoundingClientRect();
    const rand = 12; const unten = 96;   // Platz für Dock und Hinweise
    if (!karte) { setLage({ left: Math.max(rand, (vw - b) / 2), top: Math.max(rand, vh - h - unten) }); return; }
    const left = Math.min(Math.max(rand, karte.left), Math.max(rand, vw - b - rand));
    let top = karte.bottom + 10;
    if (top + h > vh - unten) top = karte.top - h - 10;
    if (top < rand) top = Math.max(rand, Math.min(karte.top + 40, vh - h - unten));
    setLage({ left, top });
  }, [a.zielId]);

  // Schließen, sobald die Vorschau nicht mehr gilt (Strg+Z nimmt den Pfeil, Karte gelöscht, Board gewechselt)
  useEffect(() => {
    let vorher = useBoard.getState().boards;
    let aktiv = useBoard.getState().activeId;
    return useBoard.subscribe((s) => {
      if (s.boards === vorher && s.activeId === aktiv) return;
      vorher = s.boards; aktiv = s.activeId;
      if (!a.gilt()) vorschauSchliessen();
    });
  }, [a]);

  const annehmen = () => {
    const wahl = a.kandidaten.filter((_, i) => an[i]);
    vorschauSchliessen();
    if (wahl.length) a.annehmen(wahl);
  };

  return (
    <div
      ref={ref}
      className="pfeil-vorschau"
      role="dialog"
      aria-label={a.titel}
      data-ziel={a.zielId}
      style={lage ? { left: lage.left, top: lage.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); vorschauSchliessen(); } }}
    >
      <p className="pv-titel">{a.titel}</p>
      <ul className="pv-liste">
        {a.kandidaten.map((k, i) => (
          <li key={`${k.schluessel ?? ''}${i}`}>
            <label>
              <input
                type="checkbox"
                checked={an[i]}
                data-taste="pfeil-vorschau-haken"
                onChange={(e) => setAn((alt) => alt.map((x, j) => (j === i ? e.target.checked : x)))}
              />
              <span className="pv-text" translate="no">{k.label}</span>
              {k.unter && <span className="pv-unter">{k.unter}</span>}
            </label>
          </li>
        ))}
      </ul>
      {a.hinweise.map((h) => <p key={h} className="pv-hinweis">{h}</p>)}
      <div className="pv-knoepfe">
        <button className="primaer" data-taste="pfeil-vorschau-ja" disabled={!gewaehlt} onClick={annehmen}>
          {gewaehlt} {a.aktion === 'eintragen' ? 'eintragen' : 'übernehmen'}
        </button>
        {a.kandidaten.length > 1 && (
          <button data-taste="pfeil-vorschau-alle" onClick={() => setAn(a.kandidaten.map(() => gewaehlt < a.kandidaten.length))}>
            {gewaehlt < a.kandidaten.length ? 'Alle' : 'Keine'}
          </button>
        )}
        <button data-taste="pfeil-vorschau-nein" onClick={vorschauSchliessen}>Verwerfen</button>
      </div>
    </div>
  );
}
