// M569: „Bearbeiten" an einer Word-Datei-Karte — und die Frage, die davor steht (nachgeladen, sobald eine Word-Karte da ist).
//
// Ohne Verluste wird die Karte beim Klick sofort zur Notiz. Enthält die Datei etwas, das eine Notiz nicht tragen kann,
// steht die Liste HIER auf der Karte — kein Dialog über dem Board, nichts ist bis dahin verändert —, und erst
// „Trotzdem bearbeiten" wandelt um. Das Lesen der Datei (wordLesen) lädt erst beim Klick.
import { useEffect, useReducer } from 'react';
import { IPen } from '../Icons';
import { WORD_FRAGE } from '../../lib/wordBezug';
import { wordBearbeitenStarten, wordFrage, wordFrageSchliessen, wordTrotzdem } from '../../lib/wordNotiz';
import { verlustTeile } from '../../lib/wordVerlust';

export default function WordFrage({ id }: { id: string }) {
  const [, takt] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const auf = (e: Event) => { if ((e as CustomEvent<{ id?: string }>).detail?.id === id) takt(); };
    window.addEventListener(WORD_FRAGE, auf);
    return () => window.removeEventListener(WORD_FRAGE, auf);
  }, [id]);
  const f = wordFrage(id);
  const fragt = !!f && f !== 'laeuft';
  return (
    <>
      {!fragt && (
        <button className="word-bearbeiten nodrag" data-taste="word-bearbeiten" disabled={f === 'laeuft'}
          onClick={(e) => { e.stopPropagation(); void wordBearbeitenStarten(id); }}
          title="Als Notiz bearbeiten – das Original bleibt erhalten und lässt sich jederzeit wiederherstellen">
          <IPen size={13} /> {f === 'laeuft' ? 'Wird geprüft …' : 'Bearbeiten'}
        </button>
      )}
      {fragt && (
        <div className="word-frage nodrag nowheel" role="group" aria-label="Vor dem Bearbeiten" data-word-frage onPointerDown={(e) => e.stopPropagation()}>
          <p className="word-frage-kopf">Zum Bearbeiten wird aus der Datei eine Notiz. Das hier kann eine Notiz nicht tragen – in der bearbeiteten Fassung fehlt es:</p>
          <ul>
            {f.verluste.map((v) => { const t = verlustTeile(v); return <li key={v}>{t.text}{t.zahl > 0 ? ` (${t.zahl})` : ''}</li>; })}
          </ul>
          <p className="word-frage-fuss">Das Original bleibt unverändert an der Karte: wiederherstellen oder herunterladen geht jederzeit.</p>
          <div className="word-knoepfe">
            <button className="word-knopf haupt" data-taste="word-trotzdem" onClick={(e) => { e.stopPropagation(); void wordTrotzdem(id); }}>Trotzdem bearbeiten</button>
            <button className="word-knopf" data-taste="word-abbrechen" onClick={(e) => { e.stopPropagation(); wordFrageSchliessen(id); }}>Abbrechen</button>
          </div>
        </div>
      )}
    </>
  );
}
