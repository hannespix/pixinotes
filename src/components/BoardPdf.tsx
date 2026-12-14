import { useEffect, useRef, useState } from 'react';
import { fensterDarueber } from '../lib/overlay';
import { boardPdfSchliessen, useBoardPdfOffen } from '../lib/boardPdfOffen';
import { selectActiveBoard, useBoard } from '../store';
import { t } from '../lib/sprache';
import type { Aufteilung, Fortschritt } from '../lib/boardPdf/export';

/**
 * M607: Board als PDF — ein Dialog aus dem Dock (⋯ → „Board als PDF …"). Drei Aufteilungen: ein Dokument
 * (empfohlen: Deckblatt, Inhaltsverzeichnis, je Rahmen ein Kapitel mit Bild und vollem Text der Karten), je Rahmen
 * eine PDF oder je Karte eine Datei (beides als ZIP). Erstellt wird im Browser, ohne Netz; pdf-lib lädt erst mit dem
 * Klick auf „Erstellen" (lib/boardPdf/export.ts).
 */
export function BoardPdf() {
  const offen = useBoardPdfOffen();
  const board = useBoard(selectActiveBoard);
  const showToast = useBoard((s) => s.showToast);
  const [aufteilung, setAufteilung] = useState<Aufteilung>('eins');
  const [quer, setQuer] = useState(false);
  const [kommentare, setKommentare] = useState(true);
  const [archiv, setArchiv] = useState(false);
  const [original, setOriginal] = useState(true);
  const [word, setWord] = useState(false);
  const [sprechernotizen, setSprechernotizen] = useState(false);
  const [nurAuswahl, setNurAuswahl] = useState(true);
  const [laeuft, setLaeuft] = useState<Fortschritt | null>(null);
  const abbruch = useRef(false);
  const huelle = useRef<HTMLDivElement>(null);
  const erstes = useRef<HTMLInputElement>(null);

  // M606: Rahmen mit Sprechernotizen — nur dann steht die Wahl im Dialog
  const notizZahl = board.nodes.filter((n) => n.type === 'frame' && String((n.data as { notizen?: unknown }).notizen ?? '').trim()).length;
  const ausgewaehlt = board.nodes.filter((n) => n.selected && (archiv || !n.archived)).length;
  const auswahlAn = nurAuswahl && ausgewaehlt > 0;
  const kommentarZahl = (board.comments ?? []).length;
  // M607: leeres Board – gleich im Dialog sagen statt erst nach dem Klick
  const leer = !board.nodes.some((n) => archiv || !n.archived);

  const schliessen = () => { if (laeuft) abbruch.current = true; else boardPdfSchliessen(); };

  useEffect(() => {
    if (!offen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !fensterDarueber(huelle.current, e)) schliessen(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, laeuft]);
  // Fokus in den Dialog (Tastatur): auf die gewählte Aufteilung — einmal beim Öffnen
  useEffect(() => { if (offen) requestAnimationFrame(() => erstes.current?.focus()); }, [offen]);

  if (!offen) return null;

  const los = async () => {
    abbruch.current = false;
    setLaeuft({ fertig: 0, von: 1, was: t('Vorbereiten …') });
    try {
      const { boardPdfErstellen, Abgebrochen } = await import('../lib/boardPdf/export');
      const aktuell = selectActiveBoard(useBoard.getState());
      const auswahl = auswahlAn ? new Set(aktuell.nodes.filter((n) => n.selected).map((n) => n.id)) : null;
      try {
        const e = await boardPdfErstellen(aktuell, { aufteilung, quer, kommentare, archiv, auswahl, original, word, sprechernotizen }, setLaeuft, () => abbruch.current);
        showToast(aufteilung === 'eins' ? `PDF erstellt: ${e.datei}` : `ZIP erstellt: ${e.datei}`);
        boardPdfSchliessen();
      } catch (err) {
        if (err instanceof Abgebrochen) showToast('PDF-Export abgebrochen.');
        else showToast(`Abgebrochen: ${String((err as Error).message)}`, false, 8000);
      }
    } catch (err) {
      showToast(`Abgebrochen: ${String((err as Error).message)}`, false, 8000);
    }
    setLaeuft(null);
  };

  const wahl = (wert: Aufteilung, titel: string, hinweis: string, ref?: typeof erstes) => (
    <label className={`board-pdf-wahl${aufteilung === wert ? ' an' : ''}`}>
      <input ref={ref} type="radio" name="board-pdf-aufteilung" value={wert} checked={aufteilung === wert} disabled={!!laeuft} onChange={() => setAufteilung(wert)} />
      <span>
        <b>{titel}</b>
        <small>{hinweis}</small>
      </span>
    </label>
  );

  const prozent = laeuft ? Math.round((100 * laeuft.fertig) / Math.max(1, laeuft.von)) : 0;

  return (
    <div className="modal-backdrop" ref={huelle} onClick={schliessen}>
      <div className="modal board-pdf" role="dialog" aria-modal="true" aria-labelledby="board-pdf-titel" onClick={(e) => e.stopPropagation()} data-taste="board-pdf">
        <div className="modal-head">
          <h2 id="board-pdf-titel">Board als PDF</h2>
          <button className="modal-x" onClick={schliessen} aria-label="Schließen">✕</button>
        </div>
        <div className="modal-body">
          <section className="modal-section">
            <p className="modal-hint">Das Board „<span translate="no">{board.name}</span>" mit allen Inhalten – Text bleibt Text, Links bleiben Links.</p>
            {leer && <p className="modal-hint" role="status">Auf diesem Board liegen noch keine Karten.</p>}
            <fieldset className="board-pdf-wahlen" disabled={!!laeuft}>
              <legend>Aufteilung</legend>
              {wahl('eins', 'Ein Dokument (empfohlen)', 'Deckblatt, Inhaltsverzeichnis, je Rahmen ein Kapitel mit Bild und allen Karten', erstes)}
              {wahl('rahmen', 'Je Rahmen eine PDF', 'Als ZIP – Karten außerhalb von Rahmen in einer eigenen PDF')}
              {wahl('karten', 'Je Karte eine Datei', 'Als ZIP – nummeriert in der Reihenfolge des Boards')}
            </fieldset>
            {aufteilung === 'karten' && (
              <>
                <label className="modal-row modal-row-check">
                  <span>Originalformate, wo sinnvoll (Bild, Datei, Tabelle als CSV, Kontakt als vCard)</span>
                  <input type="checkbox" checked={original} disabled={!!laeuft} onChange={(e) => setOriginal(e.target.checked)} />
                </label>
                {original && (
                  <label className="modal-row modal-row-check">
                    <span>Notizen zusätzlich als Word</span>
                    <input type="checkbox" checked={word} disabled={!!laeuft} onChange={(e) => setWord(e.target.checked)} />
                  </label>
                )}
              </>
            )}
            <label className="modal-row">
              <span>Format</span>
              <select value={quer ? 'quer' : 'hoch'} disabled={!!laeuft} onChange={(e) => setQuer(e.target.value === 'quer')}>
                <option value="hoch">A4 hoch</option>
                <option value="quer">A4 quer</option>
              </select>
            </label>
            <label className="modal-row modal-row-check">
              <span>Kommentare mitnehmen{kommentarZahl > 0 ? ` (${kommentarZahl})` : ''}</span>
              <input type="checkbox" checked={kommentare} disabled={!!laeuft} onChange={(e) => setKommentare(e.target.checked)} />
            </label>
            {notizZahl > 0 && aufteilung !== 'karten' && (
              <label className="modal-row modal-row-check">
                <span>Sprechernotizen mitnehmen{` (${notizZahl})`}</span>
                <input type="checkbox" checked={sprechernotizen} disabled={!!laeuft} onChange={(e) => setSprechernotizen(e.target.checked)} data-taste="board-pdf-sprechernotizen" />
              </label>
            )}
            <label className="modal-row modal-row-check">
              <span>Archivierte Karten mitnehmen</span>
              <input type="checkbox" checked={archiv} disabled={!!laeuft} onChange={(e) => setArchiv(e.target.checked)} />
            </label>
            <label className="modal-row modal-row-check">
              <span>Nur Auswahl{ausgewaehlt > 0 ? ` (${ausgewaehlt})` : ''}</span>
              <input type="checkbox" checked={auswahlAn} disabled={ausgewaehlt === 0 || !!laeuft} onChange={(e) => setNurAuswahl(e.target.checked)} />
            </label>
            {laeuft && (
              <div className="board-pdf-fortschritt" role="status" aria-live="polite">
                <progress max={Math.max(1, laeuft.von)} value={laeuft.fertig} aria-label="Fortschritt" />
                <span><b>{`Schritt ${Math.min(laeuft.von, laeuft.fertig + 1)} von ${laeuft.von}`}</b>{` · ${prozent} %`}</span>
                <small translate="no">{laeuft.was}</small>
              </div>
            )}
            <div className="modal-buttons">
              {laeuft
                ? <button onClick={() => { abbruch.current = true; }} data-taste="board-pdf-abbrechen">Abbrechen</button>
                : <button className="primaer" onClick={() => void los()} disabled={leer} data-taste="board-pdf-los">{aufteilung === 'eins' ? 'PDF erstellen' : 'ZIP erstellen'}</button>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
