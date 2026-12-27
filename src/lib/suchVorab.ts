// M617: Strg+K und gleich lostippen. Bis das Feld der Suche den Fokus hat (beim ersten Mal lädt erst ihre Datei, danach dauert
// es ein paar Bilder), gingen Tasten verloren oder an die Stelle, an der man war: „n" legte eine Notiz an, eine Tabellen-Zelle
// bekam den Rest des Worts. Jetzt werden sie gesammelt und kommen ins Suchfeld.
export const suchVorab = { /** Das Feld hat den Fokus sicher */ da: false, text: '' };

/** Ab dem Öffnen: Tasten sammeln, bis die Suche sie selbst nimmt; gibt den Aufräumer zurück */
export function vorabSammeln(schliessen: () => void): () => void {
  suchVorab.da = false; suchVorab.text = '';
  const auf = (e: KeyboardEvent) => {
    if (suchVorab.da || e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1 && !/^(Backspace|Escape|Enter|Arrow)/.test(e.key)) return;
    if (document.activeElement?.closest('.search-box')) return;
    if (e.key.length === 1) suchVorab.text += e.key;
    else if (e.key === 'Backspace') suchVorab.text = suchVorab.text.slice(0, -1);
    else if (e.key === 'Escape') schliessen();
    e.preventDefault(); e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', auf, true);
  return () => { window.removeEventListener('keydown', auf, true); suchVorab.da = false; suchVorab.text = ''; };
}
