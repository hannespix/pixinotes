import { useEffect, useState } from 'react';
import { useBoard } from '../store';
import { isFirstRun } from '../lib/firstRun';

/**
 * M217: Kurze Begrüßung beim allerersten Start.
 *
 * PixiNotes öffnet sonst eine leere Fläche ohne jeden Hinweis — wer das Tool
 * zum ersten Mal sieht, weiß weder, dass ein Doppelklick eine Notiz anlegt,
 * noch wo die Daten landen. Gerade Letzteres ist bei einem Werkzeug für
 * dienstliche Notizen die erste Frage.
 *
 * Bewusst knapp: drei Sätze, drei Gesten, zwei Knöpfe. Wer sofort loslegen
 * will, ist mit einem Tipp durch. Der Merker liegt in einem EIGENEN
 * localStorage-Schlüssel — nicht im Board-Zustand, damit ein Sync oder
 * Import ihn nicht wieder auslöst.
 */
const SEEN_KEY = 'pixinotes-onboarded';

export function Onboarding() {
  const [open, setOpen] = useState(false);
  const addStarter = useBoard((s) => s.addStarter);

  useEffect(() => {
    try {
      // „Hat schon Karten?" taugt NICHT als Maßstab — ein frischer Start legt
      // bereits ein Beispiel-Board an. Maßgeblich ist, ob VOR dem Start etwas
      // gespeichert war (siehe lib/firstRun).
      if (!isFirstRun || localStorage.getItem(SEEN_KEY)) return;
      setOpen(true);
    } catch { /* privates Fenster ohne Speicher */ }
  }, []);

  const close = () => {
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* egal */ }
    setOpen(false);
  };

  if (!open) return null;
  // M619: Am Finger gibt es weder Mausrad noch Strg — jede Eingabeart liest nur ihre eigenen Gesten
  const finger = window.matchMedia('(pointer: coarse)').matches;

  return (
    <div className="onb-backdrop" onClick={close}>
      <div className="onb" role="dialog" aria-modal="true" aria-label="Willkommen bei PixiNotes" onClick={(e) => e.stopPropagation()}>
        <h2>Willkommen bei PixiNotes</h2>
        <p className="onb-lead">
          Eine unendliche Fläche für Notizen, Aufgaben und Pläne. <b>Alles bleibt in
          diesem Browser</b> – kein Konto, kein Server, keine Anmeldung.
        </p>
        <ul className="onb-steps">
          {finger ? <>
            <li><b>Doppeltipp</b> auf die Fläche legt eine Notiz an – <b>＋</b> unten alle anderen Module.</li>
            <li><b>Ein Finger</b> schiebt die Fläche, <b>zwei Finger</b> zoomen.</li>
            <li><b>Die Lupe</b> oben durchsucht alles und führt Befehle aus.</li>
          </> : <>
            <li><b>Doppelklick</b> auf die Fläche legt eine Notiz an – <b>＋</b> unten alle anderen Module.</li>
            <li><b>Mausrad</b> schiebt die Fläche, mit <b>Strg</b> zoomt es.</li>
            <li><b>Strg+K</b> durchsucht alles und führt Befehle aus.</li>
          </>}
        </ul>
        <div className="onb-acts">
          <button className="onb-primary" onClick={close}>Loslegen</button>
          {/* M370: Der Start ist leer; die Beispiel-Umgebung kommt erst mit diesem
              Knopf. (M312–M369 lag sie beim ersten Start schon da, der Knopf führte nur in die Übersicht.) */}
          <button onClick={() => { close(); addStarter(); }} data-taste="onb-beispiele">
            Beispiele laden
          </button>
        </div>
        {/* M312: zwei Knöpfe statt drei. M523: Die Hilfe hängt seit M412 am Fragezeichen, das Logo führt zur Übersicht */}
        <p className="onb-foot">
          {finger
            ? 'Du startest mit einem leeren Board. Alles Weitere steht in der Hilfe: das Fragezeichen oben.'
            : 'Du startest mit einem leeren Board. Alles Weitere steht in der Hilfe: das Fragezeichen am Fuß der Navigation oder oben in der Leiste (Alt+H).'}
        </p>
      </div>
    </div>
  );
}
