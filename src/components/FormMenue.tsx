import type { CSSProperties } from 'react';
import type { ShapeKind, ShapeNode } from '../types';
import { formSchrift } from '../lib/lesbareSchrift';

const FORMEN: Array<[ShapeKind, string]> = [
  ['process', 'Schritt'],
  ['decision', 'Entscheidung'],
  ['terminator', 'Start / Ende'],
  ['note', 'Notizfeld'],
];
const FARBEN: Array<[string, string]> = [
  ['#eef2ff', 'Blau'], ['#e6f7ec', 'Grün'], ['#fff4e0', 'Orange'], ['#ffe9ef', 'Rosa'],
  ['#eef7ff', 'Hellblau'], ['#f3eeff', 'Violett'], ['#ffffff', 'Weiß'],
];

/** Umriss einer Form als kleines Zeichen (wie sie auf dem Board aussieht) */
export function FormZeichen({ form, farbe = 'none', size = 16 }: { form: ShapeKind; farbe?: string; size?: number }) {
  const p = { fill: farbe, stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' as const };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {form === 'decision' ? <path d="M12 3.5 22 12l-10 8.5L2 12Z" {...p} />
        : <rect x="2" y="6" width="20" height="12" rx={form === 'terminator' ? 6 : 1.5} strokeDasharray={form === 'note' ? '3 2' : undefined} {...p} />}
    </svg>
  );
}

/**
 * M618: Form und Farbe der gewählten Prozess-Formen — im Menü der Auswahl-Leiste. Vorher schwebten drei namenlose Knöpfe
 * unter jeder Form (schon beim Überfahren), über der Beschriftung des Pfeils und halb auf der nächsten Karte; ein Klick
 * wechselte Form oder Farbe reihum, ohne zu sagen, was kommt. Hier steht jede Wahl da und beim Namen; gewählt wird
 * direkt, das Menü bleibt zum Probieren offen. Nachgeladen — wer keine Form anfasst, braucht es nicht.
 */
export default function FormMenue({ karten, setzen }: { karten: ShapeNode[]; setzen: (daten: { shape?: ShapeKind; color?: string }) => void }) {
  const alle = (f: (n: ShapeNode) => boolean) => karten.every(f);
  const farbe = karten[0]?.data.color ?? '#ffffff';
  const gleich = alle((n) => (n.data.color ?? '#ffffff').toLowerCase() === farbe.toLowerCase());
  const eigen = gleich && !FARBEN.some(([c]) => c === farbe.toLowerCase());
  return (
    <>
      <div className="sel-attr-title">Form</div>
      {FORMEN.map(([k, name]) => (
        <button key={k} data-form={k} className={alle((n) => n.data.shape === k) ? 'on' : ''} aria-pressed={alle((n) => n.data.shape === k)} onClick={() => setzen({ shape: k })}>
          <FormZeichen form={k} /> {name}
        </button>
      ))}
      <div className="sel-attr-title">Farbe</div>
      <div className="sel-farben sel-form-farben" role="group" aria-label="Farbe">
        {FARBEN.map(([c, name]) => (
          <button key={c} className={`sel-farbe ${gleich && farbe.toLowerCase() === c ? 'on' : ''}`} style={{ background: c, '--shape-fill': c, ...formSchrift(c).stil } as CSSProperties} title={name} aria-label={name} aria-pressed={gleich && farbe.toLowerCase() === c} onClick={() => setzen({ color: c })} />
        ))}
      </div>
      <label className={`sel-form-eigen${eigen ? ' on' : ''}`}>
        <input
          type="color"
          className="pn-colorpick nodrag"
          // M519: ohne Farbe oder in anderer Schreibweise verlangt das Farbfeld trotzdem #rrggbb
          value={/^#[0-9a-f]{6}$/i.test(farbe) ? farbe : '#ffffff'}
          onChange={(e) => setzen({ color: e.target.value })}
        />
        Eigene Farbe …
      </label>
    </>
  );
}
