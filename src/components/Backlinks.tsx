import { Suspense, useMemo, useState } from 'react';
import { useBoard } from '../store';
import { collectBacklinks } from '../lib/links';
import { nachLazy } from '../lib/nachLazy';

/**
 * M588: Hülle der Backlinks-Leiste (M204). Sie zählt, was auf das aktive Board verweist; die Leiste selbst
 * (BacklinksPanel.tsx) lädt erst, wenn es Verweise gibt oder das Gehirn verwandte Karten sucht — vorher stand sie
 * samt Texten im Start-Paket, obwohl die meisten Boards keine Verweise haben. Einmal eingehängt, bleibt sie es
 * (ihr Auf/Zu-Zustand überlebt so, dass die Verweise kurz verschwinden). Im Leerlauf holt App.tsx sie still nach.
 */
export const backlinksLaden = () => import('./BacklinksPanel');
const BacklinksPanel = nachLazy(() => backlinksLaden().then((m) => ({ default: m.BacklinksPanel })));

export function Backlinks() {
  const boards = useBoard((s) => s.boards);
  const activeId = useBoard((s) => s.activeId);
  const brainOn = useBoard((s) => s.brain.on);
  const backlinks = useMemo(() => collectBacklinks(boards, activeId), [boards, activeId]);
  const [geladen, setGeladen] = useState(false);
  const noetig = backlinks.length > 0 || brainOn;
  if (noetig && !geladen) setGeladen(true);
  return noetig || geladen ? <Suspense fallback={null}><BacklinksPanel backlinks={backlinks} /></Suspense> : null;
}
