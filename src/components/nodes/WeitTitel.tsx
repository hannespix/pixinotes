import { useMemo, type CSSProperties } from 'react';
import { useStore } from '@xyflow/react';
import { useBoard } from '../../store';
import type { AppNode } from '../../types';
import { trennbar } from '../../lib/silben';
import { weitMass, weitSchild } from '../../lib/weitTitel';

/** Farbklassen der Notiz; eine Notiz ohne (oder mit unbekannter) Farbe liegt auf der Kartenfläche des Themas */
const PAPIER = /\b(sticky-(yellow|pink|mint|sky|white|eigen)|schrift-eigen)\b/g;

/**
 * M620: Der Titel einer Karte im weiten Zoom, in Bildschirm-Größe (11 bis 13 Punkte, `--pn-inv`). Vorher standen dort
 * Zeilen von zwei, drei Bildpunkten: Ein am Telefon eingepasstes Board (20–35 %) bestand aus Kästchen, die alle gleich
 * aussahen. Das Schild liegt über dem Kartenkörper (Stylesheet: `.weit-halt + .card-body` tritt zurück) und nimmt keine
 * Zeiger an — die Karte bleibt der Griff. Vorleseprogramme lesen weiter die Karte selbst (aria-hidden).
 *
 * `inv` (Kehrwert des Zooms) kommt, sobald der Zoom ruht (Board.tsx → weitMelden): Beim Zoomen selbst rechnet nichts.
 */
export default function WeitTitel({ id, inv, klasse, stil }: { id: string; inv: number; klasse?: string; stil?: CSSProperties }) {
  // Aus dem Verzeichnis von React Flow (ein Griff je Karte statt einer Suche) und ohne die Lage: Beim Ziehen zeichnet nichts neu
  const typ = useStore((s) => s.nodeLookup.get(id)?.type);
  const data = useStore((s) => s.nodeLookup.get(id)?.data);
  const kachel = useStore((s) => (s.nodeLookup.get(id) as AppNode | undefined)?.kachel);
  const gross = useStore((s) => (s.nodeLookup.get(id) as AppNode | undefined)?.fontSize);
  const portal = typ === 'portal' ? (data as { boardId?: string } | undefined)?.boardId : undefined;
  const ziel = useBoard((s) => (portal ? s.boards.find((b) => b.id === portal)?.name : undefined));
  const b = useStore((s) => s.nodeLookup.get(id)?.measured.width ?? 0);
  const h = useStore((s) => s.nodeLookup.get(id)?.measured.height ?? 0);
  const s = useMemo(() => (data ? weitSchild({ type: typ, data, kachel } as AppNode, ziel) : null), [typ, data, kachel, ziel]);
  const m = s && b ? weitMass(b / inv, h / inv, s.art, gross === 'xl' ? 3 : gross === 'l' ? 1.5 : 0) : null;
  if (!s || !m) return null;
  return (
    <div className={`weit-halt ${s.art}`} aria-hidden="true">
      <div className={`weit-titel ${klasse?.match(PAPIER)?.join(' ') ?? ''}`} style={{ ...stil, '--weit-px': m.px, '--weit-zeilen': m.zeilen } as CSSProperties}>
        <span translate="no">{trennbar(s.text)}</span>
      </div>
    </div>
  );
}
