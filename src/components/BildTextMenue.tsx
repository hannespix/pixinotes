import { useState } from 'react';
import { useBoard } from '../store';
import type { AppNode } from '../types';
import { bildFingerabdruck, bildText, bildTextJetzt, istBildKarte } from '../lib/textInBildern';
import { useInhaltSucheAn } from '../lib/inhaltSucheStand';
import { ICopy, IFileText, IPerson } from './Icons';

/**
 * M452: Eintrag im ⋯-Menü (und damit im Rechtsklick-Menü) einer einzelnen Bild-Karte — kein Dauer-Knopf auf
 * dem Bild. Ist der Text schon erkannt, kopiert er ihn; sonst stößt er die Erkennung sofort an (statt auf den
 * Leerlauf zu warten). Findet die Erkennung nichts, sagt der Eintrag das, statt leer zu kopieren.
 */
export function BildTextMenue({ node, schliessen }: { node: AppNode; schliessen: () => void }) {
  const an = useInhaltSucheAn();   // M564: ein Schalter für Bilder und Dokumente
  const showToast = useBoard((s) => s.showToast);
  const boardId = useBoard((s) => s.activeId);
  const [laeuft, setLaeuft] = useState(false);
  if (!istBildKarte(node)) return null;
  const text = bildText(node);
  const erkannt = (node.data as { ocrFuer?: string }).ocrFuer === bildFingerabdruck(node);

  const kopieren = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      showToast(`Text aus dem Bild kopiert (${t.length} Zeichen).`);
    } catch {
      // Die Erkennung kann länger dauern, als der Browser das Kopieren nach dem Klick erlaubt
      showToast('Text erkannt – ⋯ → „Text im Bild kopieren" legt ihn in die Zwischenablage.', false, 6000);
    }
  };

  // M575: Foto einer Visitenkarte → Kontakt (noch ungelesen, oder der erkannte Text trägt Rufnummer bzw. E-Mail)
  const kontakt = (!erkannt || /@|\+?\d[\d\s()/.-]{6,}\d/.test(text)) && (
    <button data-taste="bild-als-kontakt" title="Das Bild als Visitenkarte lesen und daraus einen Kontakt anlegen (auf diesem Gerät gelesen)"
      onClick={() => {
        schliessen();
        showToast('Visitenkarte wird gelesen …', false, 60000, true);
        void import('../lib/visitenkarte').then((m) => m.bildAlsKontakt(boardId, node.id)).then((r) => showToast(r.text, r.geaendert, 6000));
      }}>
      <IPerson size={14} /> Als Kontakt (Visitenkarte)
    </button>
  );
  if (erkannt && text) {
    return (
      <>
        <button data-taste="bild-text-kopieren" title="Den im Bild erkannten Text in die Zwischenablage legen"
          onClick={() => { schliessen(); void kopieren(text); }}>
          <ICopy size={14} /> Text im Bild kopieren
        </button>
        {kontakt}
      </>
    );
  }
  if (erkannt) {
    return (
      <button data-taste="bild-text-leer" disabled title="Die Texterkennung hat in diesem Bild nichts Lesbares gefunden">
        <IFileText size={14} /> Kein Text im Bild erkannt
      </button>
    );
  }
  if (!an) return kontakt || null;
  return (
    <>
    <button data-taste="bild-text-erkennen" disabled={laeuft} title="Den Text in diesem Bild jetzt erkennen – sonst geschieht das von selbst, wenn der Rechner ruhig ist"
      onClick={async () => {
        setLaeuft(true);
        showToast('Text im Bild wird erkannt …', false, 60000, true);
        const t = await bildTextJetzt(boardId, node.id);
        setLaeuft(false);
        schliessen();
        if (t === null) showToast('Die Texterkennung ließ sich nicht starten – ohne Netz kann die portable Datei sie nicht laden.', false, 7000);
        else if (!t) showToast('Kein Text im Bild gefunden.');
        else await kopieren(t);
      }}>
      <IFileText size={14} /> {laeuft ? 'Text wird erkannt …' : 'Text im Bild erkennen'}
    </button>
    {kontakt}
    </>
  );
}
