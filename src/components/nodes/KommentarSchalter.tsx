import { useEffect, useState } from 'react';
import { STUFE_EREIGNIS, STUFEN, kommentarStufe, kommentarStufeSetzen, schalterAntwort, type KommentarStufe } from '../../lib/maskottchenNachbarn';
import { IComment } from '../Icons';

/** M590: Wie oft die Maskottchen Karten daneben kommentieren — gilt für alle auf diesem Gerät (nicht im Board) */
const TITEL: Record<KommentarStufe, string> = {
  aus: 'Kommentiert keine Karten – klicken: ab und zu',
  selten: 'Kommentiert ab und zu Karten daneben – klicken: öfter',
  oefter: 'Kommentiert öfter Karten daneben – klicken: aus',
};
const NAME: Record<KommentarStufe, string> = { aus: 'Karten kommentieren: aus', selten: 'Karten kommentieren: selten', oefter: 'Karten kommentieren: öfter' };

export function KommentarSchalter({ klasse, id }: { klasse: string; id?: string }) {
  const [stufe, setStufe] = useState<KommentarStufe>(kommentarStufe);
  useEffect(() => {
    const neu = () => setStufe(kommentarStufe());
    window.addEventListener(STUFE_EREIGNIS, neu);
    return () => window.removeEventListener(STUFE_EREIGNIS, neu);
  }, []);
  return (
    <button
      className={`${klasse} maskottchen-kommentar${stufe !== 'aus' ? ' gewaehlt' : ''}`}
      data-stufe={stufe}
      aria-label={NAME[stufe]}
      title={TITEL[stufe]}
      onClick={(e) => {
        e.stopPropagation();
        const neu = STUFEN[(STUFEN.indexOf(stufe) + 1) % STUFEN.length];
        kommentarStufeSetzen(neu);
        // M599: Die markierte Figur antwortet sofort — so merkt man, dass der Schalter etwas tut
        void schalterAntwort(id, neu);
      }}
    ><IComment size={14} /></button>
  );
}
