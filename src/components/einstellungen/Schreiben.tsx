// M563: Bereich „Schreiben & Stift" — Rechtschreibung beim Tippen, Handschrift mit dem Stift.
import { useState } from 'react';
import { useBoard } from '../../store';
import { aiReady } from '../../lib/ai';
import { browserErkenntHandschrift } from '../../lib/handschrift';
import { rechtschreibungAn, setRechtschreibung } from '../../lib/rechtschreibung';
import { SchalterZeile, type BereichProps } from './bausteine';

export default function Schreiben({ onStand }: BereichProps) {
  const ai = useBoard((s) => s.ai);
  const [rsAn, setRsAn] = useState(rechtschreibungAn);
  const handschriftOnline = useBoard((s) => s.handschriftOnline);
  const setHandschriftOnline = useBoard((s) => s.setHandschriftOnline);
  const handschriftAuto = useBoard((s) => s.handschriftAuto);
  const setHandschriftAuto = useBoard((s) => s.setHandschriftAuto);
  const handschriftKi = useBoard((s) => s.handschriftKi);
  const setHandschriftKi = useBoard((s) => s.setHandschriftKi);

  return (
    <>
      {/* M482: Rechtschreibprüfung des Browsers in Feldern für freien Text, je Gerät */}
      <SchalterZeile
        name="Rechtschreibung prüfen" hinweis="Unterstreicht Tippfehler in Notizen, Tickets und Zellen." taste="rechtschreibung"
        an={rsAn} onAn={(an) => { setRechtschreibung(an); setRsAn(an); onStand(); }}
      />
      {/* M324: „Text" in der Zeichen-Palette wandelt Geschriebenes in eine Notiz; der Vorschlag kommt nach der Schreibpause */}
      <SchalterZeile
        name="Handschrift vorschlagen" hinweis="Zeigt nach dem Absetzen den erkannten Text zum Übernehmen." taste="handschrift-auto"
        an={handschriftAuto} onAn={setHandschriftAuto}
      />
      {/* M320: Opt-in — die Striche verlassen dann das Gerät */}
      <SchalterZeile
        name="Handschrift online erkennen" taste="handschrift-online"
        hinweis={browserErkenntHandschrift() ? 'Dein Browser erkennt Schrift selbst. Als Ersatz gehen die Striche an Google.' : 'Dein Browser erkennt Schrift nicht selbst – die Striche gehen dann an Google.'}
        an={handschriftOnline} onAn={setHandschriftOnline}
      />
      {aiReady(ai) && (
        <SchalterZeile
          name="KI verbessert Handschrift" hinweis="Korrigiert Lesefehler mit Namen aus Notiz und Board." taste="handschrift-ki"
          an={handschriftKi} onAn={setHandschriftKi}
        />
      )}
    </>
  );
}
