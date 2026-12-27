// M617: Was man tippt, bevor das Fenster der Suche geladen ist (Strg+K und gleich los), kommt in ihr Feld — vorher ging es
// verloren oder traf das Board („n" legte eine Notiz an). `da`: das Fenster steht und nimmt die Tasten selbst.
export const suchVorab = { da: false, text: '' };

/** Tasten sammeln, bis die Suche da ist; gibt den Aufräumer zurück */
export function vorabSammeln(schliessen: () => void): () => void {
  const auf = (e: KeyboardEvent) => {
    if (suchVorab.da || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.length === 1) suchVorab.text += e.key;
    else if (e.key === 'Backspace') suchVorab.text = suchVorab.text.slice(0, -1);
    else if (e.key === 'Escape') { suchVorab.text = ''; schliessen(); }
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', auf, true);
  return () => window.removeEventListener('keydown', auf, true);
}
