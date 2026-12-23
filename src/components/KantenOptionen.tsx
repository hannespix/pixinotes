// M146/M147: feingliedrige Optionen der gewählten Verbindung (Spitzen, Form, Stärke, Farbe). M613: eigenes Paket —
// es lädt mit der ersten gewählten Verbindung bzw. still im Leerlauf (App.tsx) statt im Start.
import { useBoard } from '../store';
import { EDGE_COLORS, SHAPE_CYCLE, type HeadShape } from './LabeledEdge';

const SHAPE_NAME: Record<HeadShape, string> = {
  arrow: 'geschlossener Pfeil', open: 'offener Pfeil', circle: 'Kreis', diamond: 'Raute',
};

/** Linienstärken (M147): fein / normal / kräftig */
const WIDTHS = [1.4, 2, 3.2];

export default function KantenOptionen({ id, x, y, head, headStart, shape, width, custom }: {
  id: string; x: number; y: number; head: boolean; headStart: boolean; shape: HeadShape; width: number; custom: string;
}) {
  const updateEdgeStyle = useBoard((s) => s.updateEdgeStyle);
  const eigen = !!custom && !EDGE_COLORS.includes(custom);
  return (
    <div
      className="edge-opts nodrag nopan"
      style={{ transform: `translate(-50%, 0) translate(${x}px, ${y}px)` }}
    >
      <div className="edge-opts-row">
        <button
          className={`edge-opt-btn ${headStart ? 'on' : ''}`}
          title={headStart ? 'Spitze am ANFANG entfernen' : 'Spitze auch am ANFANG (beidseitiger Pfeil)'}
          onClick={() => updateEdgeStyle(id, { headStart: !headStart })}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 12h13" />
            {headStart && <path d="m9 6-6 6 6 6" />}
          </svg>
        </button>
        <button
          className={`edge-opt-btn edge-opt-head ${head ? 'on' : ''}`}
          title={head ? 'Spitze am ENDE entfernen (schlichte Linie)' : 'Spitze am ENDE (gerichteter Pfeil)'}
          onClick={() => updateEdgeStyle(id, { head: !head })}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12h13" />
            {head && <path d="m12 6 6 6-6 6" />}
          </svg>
        </button>
        <button
          className="edge-opt-btn edge-opt-shape"
          title={`Spitzenform: ${SHAPE_NAME[shape]} (klicken zum Wechseln)`}
          onClick={() => updateEdgeStyle(id, { shape: SHAPE_CYCLE[(SHAPE_CYCLE.indexOf(shape) + 1) % SHAPE_CYCLE.length] })}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {shape === 'arrow' && <path d="M6 5l12 7-12 7Z" fill="currentColor" />}
            {shape === 'open' && <path d="m8 5 9 7-9 7" />}
            {shape === 'circle' && <circle cx="12" cy="12" r="6" fill="currentColor" />}
            {shape === 'diamond' && <path d="M12 4l7 8-7 8-7-8Z" fill="currentColor" />}
          </svg>
        </button>
        <span className="edge-opt-sep" />
        {WIDTHS.map((w, i) => (
          <button
            key={w}
            className={`edge-opt-btn edge-opt-width ${width === w ? 'on' : ''}`}
            title={['Fein', 'Normal', 'Kräftig'][i]}
            onClick={() => updateEdgeStyle(id, { width: w })}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round">
              <path d="M3 12h18" strokeWidth={1 + i * 1.6} />
            </svg>
          </button>
        ))}
      </div>
      <div className="edge-opts-row">
        <button
          className={`edge-color-dot default ${custom === '' ? 'on' : ''}`}
          title="Standardfarbe (folgt Hell/Dunkel)"
          onClick={() => updateEdgeStyle(id, { color: null })}
        />
        {EDGE_COLORS.map((c) => (
          <button
            key={c}
            className={`edge-color-dot ${custom === c ? 'on' : ''}`}
            style={{ background: c }}
            title="Verbindungsfarbe"
            onClick={() => updateEdgeStyle(id, { color: c })}
          />
        ))}
        <input
          type="color"
          className={`pn-colorpick ${eigen ? 'on' : ''}`}
          title="Eigene Verbindungsfarbe"
          value={eigen ? custom : '#5b6470'}
          onChange={(e) => updateEdgeStyle(id, { color: e.target.value })}
        />
      </div>
    </div>
  );
}
