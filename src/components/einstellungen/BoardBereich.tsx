// M563: Bereich „Board" — die Fläche selbst: Hintergrund, Pfeile, Einrasten, Bewegung.
import { useBoard } from '../../store';
import { sichtbaresBoardMuster } from '../../lib/boardMuster';
import { SchalterZeile, SegmentZeile } from './bausteine';

export const MUSTER = [['clean', 'Clean'], ['dots', 'Dots'], ['linien', 'Linien'], ['kreuze', 'Kreuze']] as const;
export const EINRASTEN = [['aus', 'Aus'], ['fang', 'Fanglinien'], ['raster', 'Raster']] as const;

export default function BoardBereich() {
  // M490: Einrasten (Aus · Fanglinien · Raster) — Raster ist gridSnap, „Aus" schaltet auch die Fanglinien ab
  const gridSnap = useBoard((s) => s.gridSnap);
  const setGridSnap = useBoard((s) => s.setGridSnap);
  const fangLinien = useBoard((s) => s.fangLinien);
  const setFangLinien = useBoard((s) => s.setFangLinien);
  const boardMuster = useBoard((s) => sichtbaresBoardMuster(s.boardMuster, s.gridSnap));
  const setBoardMuster = useBoard((s) => s.setBoardMuster);
  const pfeilSchatten = useBoard((s) => s.pfeilSchatten);
  const setPfeilSchatten = useBoard((s) => s.setPfeilSchatten);
  const ziehBewegung = useBoard((s) => s.ziehBewegung);
  const setZiehBewegung = useBoard((s) => s.setZiehBewegung);
  const einrasten = gridSnap ? 'raster' : fangLinien ? 'fang' : 'aus';

  return (
    <>
      <SegmentZeile name="Hintergrund" wert={boardMuster} wahl={MUSTER} onWahl={setBoardMuster} taste="board-muster" attr="data-board-muster" />
      <SegmentZeile
        name="Einrasten" hinweis="Strg beim Ziehen legt frei ab, Alt+R schaltet das Raster." taste="einrasten" attr="data-einrasten"
        wert={einrasten} wahl={EINRASTEN}
        onWahl={(v) => { if (v === 'raster') setGridSnap(true); else { setGridSnap(false); setFangLinien(v === 'fang'); } }}
      />
      {/* M481: EIN Schalter für das Gefühl beim Ziehen */}
      <SchalterZeile name="Bewegung beim Ziehen" hinweis="Karten heben sich, Nachbarn weichen aus." an={ziehBewegung} onAn={setZiehBewegung} taste="zieh-bewegung" />
      {/* M434: Der weiche Schatten unter Pfeilen lässt sich abschalten */}
      <SchalterZeile name="Pfeilschatten" an={pfeilSchatten} onAn={setPfeilSchatten} taste="pfeil-schatten" />
    </>
  );
}
