import { useState } from 'react';
import { loadCalAccounts, msHasNotes, oauthAvailable } from '../lib/calAccounts';
import { fetchNotebooks, runOneNoteImport, type OnNotebook } from '../lib/onenote';
import { useBoard } from '../store';

import { IBuch } from './Icons';
import { FeldZeile, Formular, Knoepfe, Knopf, SchalterZeile, Zeile } from './einstellungen/bausteine';
import { zahlWort } from '../lib/sprache';
/**
 * M184: OneNote-Import — Notizbuch wird Bereich, Abschnitt wird Board,
 * jede Seite eine Notiz-Karte. Bewusst als eigene Komponente: Der Ablauf hat
 * mehrere Stufen (verbinden → Notizbücher laden → auswählen → holen) und
 * würde die ohnehin große Einstellungs-Datei sonst unübersichtlich machen.
 */
/** M300/M563: Das Microsoft-Konto wird unter ⚙ → Konten & Kalender verbunden — hier gibt es
 *  kein zweites Formular dafür, nur den Sprung dorthin. */
export function OneNoteImport({ onClose, onKonten }: { onClose: () => void; onKonten: () => void }) {
  const showToast = useBoard((s) => s.showToast);
  const canUndoImport = useBoard((s) => s.canUndoImport);
  const [acc] = useState(() => loadCalAccounts().ms);
  const [books, setBooks] = useState<OnNotebook[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [withImages, setWithImages] = useState(true);
  const [maxPages, setMaxPages] = useState(60);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<{ msg: string; done: number; total: number } | null>(null);
  const [error, setError] = useState('');

  const hasNotes = msHasNotes(acc);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
      setProgress(null);
    }
  };

  const load = () => run('load', async () => {
    const list = await fetchNotebooks();
    setBooks(list);
    const total = list.reduce((n, b) => n + b.sections.length, 0);
    if (total === 0) setError('Es wurden keine Abschnitte gefunden – hat dieses Konto OneNote-Notizbücher?');
  });

  const toggle = (id: string) => setPicked((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  const toggleBook = (b: OnNotebook) => setPicked((s) => {
    const n = new Set(s);
    const all = b.sections.every((x) => n.has(x.id));
    for (const x of b.sections) { if (all) n.delete(x.id); else n.add(x.id); }
    return n;
  });

  const doImport = () => run('import', async () => {
    const choices = (books ?? [])
      .map((notebook) => ({ notebook, sections: notebook.sections.filter((s) => picked.has(s.id)) }))
      .filter((c) => c.sections.length > 0);
    if (choices.length === 0) { setError('Bitte mindestens einen Abschnitt auswählen.'); return; }
    const res = await runOneNoteImport(choices, { withImages, maxPages }, (msg, done, total) => setProgress({ msg, done, total }));
    showToast(
      `OneNote übernommen: ${zahlWort(res.boards, 'Board', 'Boards')} mit ${zahlWort(res.pages, 'Seite', 'Seiten')}`
      + (res.skipped.length ? ` – ${res.skipped.length} übersprungen` : '')
      + '. Rückgängig über Einstellungen → Sichern & Export.',
      false, 9000,
    );
    onClose();
  });

  const pickedCount = picked.size;

  return (
    <>
      <Zeile
        name="OneNote-Import" taste="onenote-stand" status
        hinweis={!oauthAvailable() ? 'Braucht die gehostete App. Ohne Anmeldung: in OneNote als Word exportieren und die Datei aufs Board ziehen.'
          : hasNotes ? `Notizbuch wird Bereich, Abschnitt wird Board, Seite wird Notiz${acc?.connectedAs ? ` (${acc.connectedAs})` : ''}.`
            : acc ? 'Das Microsoft-Konto ist verbunden, aber ohne OneNote-Zugriff.' : 'Braucht ein Microsoft-Konto.'}
      >
        {hasNotes
          ? <Knopf disabled={!!busy} onClick={load} taste="onenote-laden">{busy === 'load' ? 'Lade…' : books ? 'Neu laden' : 'Notizbücher laden'}</Knopf>
          : <Knopf onClick={onKonten} taste="onenote-konto">Konto verbinden</Knopf>}
      </Zeile>

      {books && books.length > 0 && (
        <Formular taste="onenote-formular">
          <div className="on-tree">
            {books.map((b) => (
              <div key={b.id} className="on-book">
                <button type="button" className="on-book-name" onClick={() => toggleBook(b)}>
                  <IBuch size={14} /> <span translate="no">{b.name}</span> <span className="on-count">{zahlWort(b.sections.length, 'Abschnitt', 'Abschnitte')}</span>
                </button>
                {b.sections.map((s) => (
                  <label key={s.id} className="on-sec">
                    <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                    <span translate="no">{s.group ? `${s.group} › ` : ''}{s.name}</span>
                  </label>
                ))}
                {b.sections.length === 0 && <div className="on-empty">keine Abschnitte</div>}
              </div>
            ))}
          </div>
          <SchalterZeile name="Bilder mitladen" an={withImages} onAn={setWithImages} />
          <FeldZeile name="Höchstens Seiten je Abschnitt" typ="number" wert={String(maxPages)} onWert={(v) => setMaxPages(Math.min(100, Math.max(1, Number(v) || 60)))} />
          <Knoepfe>
            <Knopf art="haupt" disabled={pickedCount === 0 || !!busy} onClick={doImport} taste="onenote-holen">
              {busy === 'import' ? 'Hole Inhalte…' : `${zahlWort(pickedCount, 'Abschnitt', 'Abschnitte')} übernehmen`}
            </Knopf>
          </Knoepfe>
        </Formular>
      )}

      {progress && (
        <div className="on-progress">
          <div className="on-bar"><i style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} /></div>
          <span>{progress.msg} ({progress.done}/{progress.total})</span>
        </div>
      )}

      {error && <div className="modal-error" role="alert">{error}</div>}

      {canUndoImport && (
        <Zeile name="Letzter Import" hinweis="Stellt den Stand von davor wieder her.">
          <Knopf onClick={() => { if (useBoard.getState().undoImport()) showToast('Import zurückgenommen – der Stand von davor ist wiederhergestellt.'); }} taste="import-zurueck">Zurücknehmen</Knopf>
        </Zeile>
      )}
    </>
  );
}
