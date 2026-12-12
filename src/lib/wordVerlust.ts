// M569: Was eine Word-Datei enthält und eine Notiz nicht tragen kann — in Alltagssprache.
//
// Der Leser (wordLesen.ts) meldet Kürzel („kopf", „fussnoten:3"); der Wortlaut entsteht erst hier, beim Anzeigen:
// So steht im Board nur das Kürzel, und die Meldung erscheint in der Sprache des Geräts. Die Zahl steht in Klammern
// dahinter („Fußnoten (3)") — ein fester Text je Zeile, den das Wörterbuch als Ganzes kennt.
const TEXTE: Record<string, { text: string }> = {
  kopf: { text: 'Kopf- und Fußzeilen' },
  fussnoten: { text: 'Fußnoten' },
  kommentare: { text: 'Kommentare am Rand' },
  aenderungen: { text: 'Nachverfolgte Änderungen – in der Notiz gelten sie als angenommen' },
  felder: { text: 'Felder wie Seitenzahl, Datum oder Inhaltsverzeichnis – ihr Text bleibt stehen, rechnet aber nicht mehr mit' },
  textfelder: { text: 'Textfelder und gezeichnete Formen' },
  objekte: { text: 'Eingebettete Objekte und Diagramme' },
  formeln: { text: 'Formeln' },
  bilder: { text: 'Bilder in einem Format, das die Notiz nicht zeigen kann' },
  zellbilder: { text: 'Bilder in Tabellenzellen' },
  bildergross: { text: 'Die Bilder – zusammen sind sie zu groß für eine Notiz' },
  tabellen: { text: 'Tabellen in Tabellen – ihr Text bleibt, das innere Raster nicht' },
  spalten: { text: 'Abschnitte und mehrspaltiger Satz' },
  hochtief: { text: 'Hoch- und tiefgestellte Zeichen' },
  schrift: { text: 'Eigene Schriftarten, Schriftgrößen und Formatvorlagen – es gelten die der Notiz' },
  anmerkungen: { text: 'Stift-Anmerkungen auf den Seiten – sie bleiben am Original' },
};

/** „fussnoten:3" → { text: „Fußnoten", zahl: 3 } */
export function verlustTeile(kuerzel: string): { text: string; zahl: number } {
  const [art, zahl] = kuerzel.split(':');
  return { text: TEXTE[art]?.text ?? art, zahl: Math.max(0, Math.floor(Number(zahl) || 0)) };
}
