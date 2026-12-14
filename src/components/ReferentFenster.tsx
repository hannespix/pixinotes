// M606: Das Referentenfenster — dieselbe App mit `?referent=<sitzung>` (main.tsx rendert dann nur dies statt des Boards).
// Es liest und schreibt keinen Stand (store/speicher.ts: Mitleser ohne Nachfolge) und tritt keinem Live-Kanal bei: Alles,
// was es zeigt, schickt das Hauptfenster über lib/referentKanal.ts; alles, was hier gedrückt wird, geht als Befehl zurück.
// Uhr und Stoppuhr laufen nur hier.
import { useCallback, useEffect, useRef, useState } from 'react';
import { kanalOeffnen, REFERENT_PARAM, type Kanal, type ReferentBefehl, type ReferentStand } from '../lib/referentKanal';
import ReferentAnsicht from './ReferentAnsicht';

export default function ReferentFenster() {
  const [stand, setStand] = useState<ReferentStand | null>(null);
  const [verbunden, setVerbunden] = useState(false);
  const kanal = useRef<Kanal | null>(null);
  useEffect(() => {
    const sid = new URLSearchParams(location.search).get(REFERENT_PARAM) ?? '';
    document.title = 'Referentenansicht · PixiNotes';
    document.documentElement.setAttribute('data-referent', '');
    const k = kanalOeffnen(sid, (typ, inhalt) => {
      if (typ === 'stand') { setStand((inhalt as ReferentStand | null) ?? null); setVerbunden(true); }
      else if (typ === 'wer') k.senden('hallo');
    });
    kanal.current = k;
    k.gegenueber(window.opener as Window | null);
    k.senden('hallo');
    const weg = () => k.senden('tschuess');
    window.addEventListener('pagehide', weg);
    return () => { window.removeEventListener('pagehide', weg); weg(); k.zu(); };
  }, []);
  const befehl = useCallback((b: ReferentBefehl) => kanal.current?.senden('befehl', b), []);
  return (
    <>
      <ReferentAnsicht stand={stand} befehl={befehl} onZu={() => window.close()} />
      {!verbunden && <p className="ref-warte" role="status" data-taste="referent-warte">Warte auf das Hauptfenster …</p>}
    </>
  );
}
