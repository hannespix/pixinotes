// M563: Bereich „Board" — die Fläche selbst: Hintergrund, Einrasten und (M614) Wege.
// M564: „Bewegung beim Ziehen" ist immer an und folgt dem System (prefers-reduced-motion), Pfeile tragen immer ihren Schatten.
import { useBoard } from '../../store';
import { sichtbaresBoardMuster } from '../../lib/boardMuster';
import { SchalterZeile, SegmentZeile } from './bausteine';

export const MUSTER = [['clean', 'Glatt'], ['dots', 'Punktiert'], ['linien', 'Linien'], ['kreuze', 'Kreuze']] as const;
export const EINRASTEN = [['aus', 'Aus'], ['fang', 'Fanglinien'], ['raster', 'Raster']] as const;

export default function BoardBereich() {
  // M490: Einrasten (Aus · Fanglinien · Raster) — Raster ist gridSnap, „Aus" schaltet auch die Fanglinien ab
  const gridSnap = useBoard((s) => s.gridSnap);
  const setGridSnap = useBoard((s) => s.setGridSnap);
  const fangLinien = useBoard((s) => s.fangLinien);
  const setFangLinien = useBoard((s) => s.setFangLinien);
  const boardMuster = useBoard((s) => sichtbaresBoardMuster(s.boardMuster, s.gridSnap));
  const setBoardMuster = useBoard((s) => s.setBoardMuster);
  const wegLicht = useBoard((s) => s.wegLicht);
  const einrasten = gridSnap ? 'raster' : fangLinien ? 'fang' : 'aus';

  return (
    <>
      <SegmentZeile name="Hintergrund" wert={boardMuster} wahl={MUSTER} onWahl={setBoardMuster} taste="board-muster" attr="data-board-muster" />
      <SegmentZeile
        name="Einrasten" hinweis="Strg beim Ziehen legt frei ab, Alt+R schaltet das Raster." taste="einrasten" attr="data-einrasten"
        wert={einrasten} wahl={EINRASTEN}
        onWahl={(v) => { if (v === 'raster') setGridSnap(true); else { setGridSnap(false); setFangLinien(v === 'fang'); } }}
      />
      <SchalterZeile
        name="Weg hervorheben" hinweis="Eine Karte antippen: Alles, was mit ihr verbunden ist, leuchtet." taste="weg-licht"
        an={wegLicht} onAn={(an) => useBoard.setState({ wegLicht: an })}
      />
    </>
  );
}
