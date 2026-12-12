// M569: Kopfzeile einer Notiz, die ein Word-Dokument ist (nachgeladen, sobald es eine solche Notiz gibt).
//
// Sie sagt, WAS die Karte ist (Word-Symbol, Dateiname) — das bleibt immer stehen. Die Bedienung daneben erscheint
// erst im Fokus (M421): die aktuelle Fassung als Word-Datei herunterladen, und „Original" mit dem, was das Original
// mehr enthält, samt Herunterladen und Wiederherstellen.
import { useState } from 'react';
import { DateiSymbol } from '../KartenSymbol';
import { IDownload } from '../Icons';
import { originalHerunterladen, originalWiederherstellen, wordHerunterladen } from '../../lib/wordNotiz';
import { verlustTeile } from '../../lib/wordVerlust';
import type { WordBezug } from '../../types';

export default function WordKopf({ id, word }: { id: string; word: WordBezug }) {
  const [offen, setOffen] = useState(false);
  const verluste = Array.isArray(word.verluste) ? word.verluste.filter((v) => typeof v === 'string') : [];
  return (
    <>
      <div className="word-kopf nodrag" data-word-kopf>
        <span className="word-kopf-name" title="Diese Notiz ist ein Word-Dokument – beim Herunterladen entsteht aus ihrem Text die aktuelle Word-Datei">
          <DateiSymbol name={word.name} size={15} />
          <span translate="no">{word.name}</span>
        </span>
        <span className="word-kopf-knoepfe">
          <button data-taste="word-herunterladen" title="Aktuelle Fassung als Word-Datei herunterladen" aria-label="Aktuelle Fassung als Word-Datei herunterladen"
            onClick={(e) => { e.stopPropagation(); void wordHerunterladen(id); }}><IDownload size={14} /></button>
          <button data-taste="word-original" aria-expanded={offen} title="Das Original: was es mehr enthält, herunterladen, wiederherstellen"
            onClick={(e) => { e.stopPropagation(); setOffen((o) => !o); }}>Original</button>
        </span>
      </div>
      {offen && (
        <div className="word-frage word-original nodrag nowheel" role="group" aria-label="Original der Word-Datei" onPointerDown={(e) => e.stopPropagation()}>
          {verluste.length > 0 ? (
            <>
              <p className="word-frage-kopf">Das Original liegt unverändert an dieser Karte. Es enthält, was die Notiz nicht trägt:</p>
              <ul>
                {verluste.map((v) => { const t = verlustTeile(v); return <li key={v}>{t.text}{t.zahl > 0 ? ` (${t.zahl})` : ''}</li>; })}
              </ul>
            </>
          ) : (
            <p className="word-frage-kopf">Das Original liegt unverändert an dieser Karte.</p>
          )}
          <div className="word-knoepfe">
            <button className="word-knopf" data-taste="word-original-laden" onClick={(e) => { e.stopPropagation(); void originalHerunterladen(id); }}>Original herunterladen</button>
            <button className="word-knopf" data-taste="word-original-zurueck" title="Macht aus der Notiz wieder die Datei-Karte mit dem Original – Rückgängig holt die bearbeitete Fassung zurück"
              onClick={(e) => { e.stopPropagation(); void originalWiederherstellen(id); }}>Original wiederherstellen</button>
          </div>
        </div>
      )}
    </>
  );
}
