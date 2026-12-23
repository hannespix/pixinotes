/**
 * M251: Eine einzige Quelle für alle Tastenkürzel.
 *
 * Vorher standen die Kürzel an drei Stellen: im Tastatur-Handler, als
 * „(Strg+Z)" im Titel-Text einzelner Knöpfe und in der Hilfe-Tabelle. Drei
 * Orte heißt: früher oder später widersprechen sie sich. Jetzt steht jedes
 * Kürzel genau HIER, und alle drei Stellen lesen es von hier ab:
 *
 *   · Tastatur.tsx  führt es aus
 *   · TooltipLayer  hängt es beim Überfahren in Klammern an die Sprechblase
 *   · HelpOverlay   baut daraus die Tabelle „Tastenkürzel"
 *
 * Schreibweise für den Mac: Strg → ⌘, Alt → ⌥, Entf → ⌫. Wir fragen dafür die
 * Plattform ab, denn ein Mac-Nutzer findet „Strg+K" nicht auf seiner Tastatur.
 */

export type Bereich = 'überall' | 'board' | 'lesen';

export interface Kuerzel {
  /** Kennung, mit der Knöpfe und Hilfe darauf zeigen */
  id: string;
  /** Anzeige unter Windows/Linux, z. B. 'Alt+A' */
  taste: string;
  /** Abweichende Anzeige auf dem Mac (sonst wird automatisch übersetzt) */
  mac?: string;
  /** Was es tut — Text für die Hilfe-Tabelle */
  was: string;
  /** Gruppe in der Hilfe */
  gruppe: 'Überall' | 'Board' | 'Karten' | 'Ansichten' | 'Text & Zeichnen';
  /**
   * Nur Dokumentation: Diese Kürzel kommen von React Flow, vom Editor oder vom
   * Browser — wir führen sie nicht selbst aus, sollen sie aber erklären.
   */
  fremd?: boolean;
}

export const KUERZEL: Kuerzel[] = [
  // ── Überall erreichbar ──────────────────────────────────────────────────
  { id: 'suche', taste: 'Strg+K', was: 'Suche über alles – und Befehle', gruppe: 'Überall' },
  { id: 'hilfe', taste: 'Alt+H', was: 'Hilfe öffnen und schließen', gruppe: 'Überall' },
  { id: 'einstellungen', taste: 'Alt+E', was: 'Einstellungen öffnen und schließen', gruppe: 'Überall' },
  { id: 'aufgaben', taste: 'Alt+T', was: 'Aufgaben-Zentrale öffnen und schließen', gruppe: 'Überall' },
  // M345 — ausgeführt in components/pfeilTasten.ts (liest die Ziele aus dem, was gerade zu sehen ist)
  { id: 'bereich', taste: 'F6', was: 'zum nächsten Bereich: Navigation, Kopfleiste, Fläche, Leiste unten (Umschalt+F6 zurück)', gruppe: 'Überall', fremd: true },
  { id: 'pfeileGruppe', taste: 'Pfeiltasten', was: 'in Menüs, Leisten und Listen weitergehen; ↓ führt vom Knopf ins offene Menü', gruppe: 'Überall', fremd: true },
  { id: 'kontextmenue', taste: 'Rechtsklick', was: 'Menü für Karte, Fläche, Verbindung oder Board; Umschalt+Rechtsklick: Menü des Browsers', gruppe: 'Überall', fremd: true },
  { id: 'schliessen', taste: 'Esc', was: 'Menü, Fenster oder Zeichenmodus schließen', gruppe: 'Überall', fremd: true },

  // ── Ansichten ───────────────────────────────────────────────────────────
  { id: 'ueberblick', taste: 'Alt+U', was: 'Navigation links ein- und ausblenden', gruppe: 'Ansichten' },
  // M510 — ausgeführt in components/Tastatur.tsx; Esc beendet (lib/nurBoard.tsx)
  { id: 'nurBoard', taste: 'Alt+B', was: 'Oberfläche ausblenden – nur das Board; Esc holt sie zurück', gruppe: 'Ansichten' },
  { id: 'netz', taste: 'Alt+G', was: 'Netz-Ansicht – und zurück zum Board', gruppe: 'Ansichten' },
  { id: 'navigator', taste: 'Alt+W', was: 'Navigation: im Baum suchen (am Telefon: Baum öffnen)', gruppe: 'Ansichten' },
  { id: 'praesentation', taste: 'Alt+P', was: 'Präsentation starten', gruppe: 'Ansichten' },
  // M514 — ausgeführt in Tastatur.tsx (Start) und components/RahmenReise.tsx (Blättern)
  { id: 'rahmenReise', taste: 'Alt+Umschalt+P', was: 'Rahmen für Rahmen präsentieren, ab dem gewählten Rahmen (wie Doppelklick auf einen Rahmentitel) – und beenden', gruppe: 'Ansichten' },
  { id: 'rahmenBlaettern', taste: '→ / Leertaste / Bild↓', was: 'Rahmen-Reise: nächster Aufbau-Schritt, dann nächster Rahmen (← / Umschalt+Leertaste / Bild↑: zurück, Pos1 / Ende: erster / letzter Rahmen, Esc beendet)', gruppe: 'Ansichten', fremd: true },
  { id: 'referentAnsicht', taste: 'R', was: 'Rahmen-Reise: Referentenansicht im zweiten Fenster – Notizen, nächster Schritt, Uhr', gruppe: 'Ansichten', fremd: true },
  { id: 'baumPfeile', taste: '↑ ↓ → ←', was: 'im Navigationsbaum: weitergehen, aufklappen, zuklappen bzw. zum Übergeordneten', gruppe: 'Ansichten', fremd: true },
  { id: 'uebersichtPfeile', taste: 'Pfeiltasten, Enter', was: 'in Übersicht und Netz: zum Board in dieser Richtung, Enter öffnet es', gruppe: 'Ansichten', fremd: true },
  { id: 'aufgabenTasten', taste: 'Leertaste / Enter / Strg+Enter', was: 'Aufgaben-Zentrale: erledigen / Werkzeuge aufklappen / zur Karte springen', gruppe: 'Ansichten', fremd: true },
  { id: 'boardVor', taste: 'Alt+→', was: 'nächstes Board im Projekt', gruppe: 'Ansichten' },
  { id: 'boardZurueck', taste: 'Alt+←', was: 'vorheriges Board im Projekt', gruppe: 'Ansichten' },
  { id: 'boardNummer', taste: 'Alt+1 … Alt+9', was: 'direkt zum 1. bis 9. Board des Projekts', gruppe: 'Ansichten' },

  // ── Karten ──────────────────────────────────────────────────────────────
  { id: 'neueNotiz', taste: 'N', was: 'neue Notiz in der Bildmitte', gruppe: 'Karten' },
  { id: 'archivieren', taste: 'Alt+A', was: 'ausgewählte Karten archivieren (Strg+Z holt sie zurück)', gruppe: 'Karten' },
  { id: 'archivZeigen', taste: 'Alt+Umschalt+A', was: 'Archiv ein- und ausblenden', gruppe: 'Karten' },
  { id: 'fokus', taste: 'Alt+F', was: 'ausgewählte Karte im Fokus öffnen und schließen', gruppe: 'Karten' },
  { id: 'alleWaehlen', taste: 'Strg+A', was: 'alle Karten des Boards auswählen', gruppe: 'Karten' },
  // M344 — ausgeführt in components/boardTasten.ts (brauchen die Kamera) bzw. FocusSheet
  { id: 'karteWeiter', taste: 'Tab', was: 'nächste Karte auswählen (Umschalt+Tab: vorige)', gruppe: 'Karten', fremd: true },
  { id: 'karteAlt', taste: 'Alt+↓ / Alt+↑', was: 'nächste / vorige Karte – auch beim Schreiben und im Fokus', gruppe: 'Karten', fremd: true },
  { id: 'karteRichtung', taste: 'Strg+Pfeiltaste', was: 'zur Karte in dieser Richtung springen', gruppe: 'Karten', fremd: true },
  { id: 'karteRand', taste: 'Pos1 / Ende', was: 'erste / letzte Karte des Boards auswählen', gruppe: 'Karten', fremd: true },
  { id: 'rahmenUmbenennen', taste: 'F2', was: 'gewählten Rahmen umbenennen', gruppe: 'Karten', fremd: true },
  { id: 'wegAbspielen', taste: 'W', was: 'den Weg ab der gewählten Karte abspielen (→ / ←: Stufe weiter / zurück, P: anhalten, Esc: beenden)', gruppe: 'Karten', fremd: true },
  { id: 'auswahlDazu', taste: 'Strg+Umschalt+Pfeiltaste', was: 'Auswahl um die Karte in dieser Richtung erweitern', gruppe: 'Karten', fremd: true },
  { id: 'karteOeffnen', taste: 'Enter', was: 'in die gewählte Karte: Notiz schreiben, Modul im Fokus öffnen', gruppe: 'Karten', fremd: true },
  { id: 'karteVerlassen', taste: 'Esc', was: 'aus dem Notiz-Text zurück zur Karte (sie bleibt gewählt)', gruppe: 'Karten', fremd: true },
  { id: 'karteSchieben', taste: 'Pfeiltasten', was: 'gewählte Karte verschieben (Umschalt: größere Schritte)', gruppe: 'Karten', fremd: true },
  { id: 'duplizieren', taste: 'Strg+D', was: 'Auswahl duplizieren', gruppe: 'Karten', fremd: true },
  { id: 'freiAblegen', taste: 'Strg beim Ziehen', was: 'ohne Fanglinien und Abstände frei ablegen', gruppe: 'Karten', fremd: true },
  { id: 'pdf-vor', taste: 'Bild↓', mac: 'fn+↓', was: 'PDF/Word: nächste Seite der gewählten Karte – im Fokus oder nach Klick auf die Seite auch → und Leertaste', gruppe: 'Karten', fremd: true },
  { id: 'pdf-zurueck', taste: 'Bild↑', mac: 'fn+↑', was: 'PDF/Word: vorige Seite – im Fokus oder nach Klick auf die Seite auch ← und Umschalt+Leertaste', gruppe: 'Karten', fremd: true },
  { id: 'pdfRand', taste: 'Pos1 / Ende', mac: 'fn+← / fn+→', was: 'PDF/Word im Fokus: erste bzw. letzte Seite', gruppe: 'Karten', fremd: true },
  { id: 'loeschen', taste: 'Entf', was: 'Auswahl oder Verbindung löschen', gruppe: 'Karten', fremd: true },
  { id: 'einfuegen', taste: 'Strg+V', was: 'Screenshot, Bild oder Text einfügen', gruppe: 'Karten', fremd: true },

  // ── Board ───────────────────────────────────────────────────────────────
  { id: 'rueckgaengig', taste: 'Strg+Z', was: 'rückgängig', gruppe: 'Board' },
  { id: 'wiederholen', taste: 'Strg+Y', was: 'wiederholen', gruppe: 'Board' },
  { id: 'einpassen', taste: 'F', was: 'Auswahl einpassen – ohne Auswahl das ganze Board', gruppe: 'Board' },
  { id: 'zoomTasten', taste: '+ / − / 0', was: 'hinein- und herauszoomen, 0 = 100 %', gruppe: 'Board', fremd: true },
  { id: 'raster', taste: 'Alt+R', was: 'Raster-Fang ein- und ausschalten', gruppe: 'Board' },
  { id: 'schwenken', taste: 'Leertaste halten', was: 'Ansicht verschieben, auch über Karten', gruppe: 'Board', fremd: true },

  // ── Text & Zeichnen ─────────────────────────────────────────────────────
  { id: 'zeichnen', taste: 'Alt+Z', was: 'Zeichnen (Stift) ein- und ausschalten', gruppe: 'Text & Zeichnen' },
  { id: 'werkzeuge', taste: 'V / P / M / E', was: 'Werkzeug: Auswahl, Stift, Textmarker, Radierer', gruppe: 'Text & Zeichnen', fremd: true },
  { id: 'blockMenue', taste: '/', was: 'Block-Menü im Notiz-Editor', gruppe: 'Text & Zeichnen', fremd: true },
  { id: 'blaettern', taste: '← → / Leertaste', was: 'in der Präsentation blättern (Pos1 / Ende: erste / letzte Folie)', gruppe: 'Text & Zeichnen', fremd: true },
];

const NACH_ID = new Map(KUERZEL.map((k) => [k.id, k]));

/** Läuft die App auf einem Mac oder iPad? Dort heißen die Tasten anders. */
function istApple(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/** Anzeigetext eines Kürzels — auf dem Mac mit ⌘/⌥ statt Strg/Alt */
export function taste(id: string): string {
  const k = NACH_ID.get(id);
  if (!k) return '';
  if (!istApple()) return k.taste;
  if (k.mac) return k.mac;
  return k.taste
    .replace(/Strg\+/g, '⌘')
    .replace(/Alt\+/g, '⌥')
    .replace(/Umschalt\+/g, '⇧')
    .replace(/Entf/g, '⌫');
}


/**
 * Passt das Tastatur-Ereignis zu diesem Kürzel?
 *
 * Wichtig für deutsche Tastaturen: AltGr meldet sich als Strg+Alt. Ein reines
 * Alt-Kürzel darf deshalb NIE zünden, wenn zusätzlich Strg gedrückt ist —
 * sonst würde AltGr+Q (@) die Anwendung fernsteuern.
 */
export function passt(e: KeyboardEvent, id: string): boolean {
  const k = NACH_ID.get(id);
  if (!k || k.fremd) return false;
  const teile = k.taste.split('+');
  const brauchtAlt = teile.includes('Alt');
  const brauchtStrg = teile.includes('Strg');
  const brauchtShift = teile.includes('Umschalt');
  const taste_ = teile[teile.length - 1];

  if (brauchtAlt !== e.altKey) return false;
  if (brauchtStrg !== (e.ctrlKey || e.metaKey)) return false;
  if (brauchtAlt && (e.ctrlKey || e.metaKey)) return false; // AltGr-Falle
  if (brauchtShift !== e.shiftKey) return false;

  if (taste_ === '→') return e.key === 'ArrowRight';
  if (taste_ === '←') return e.key === 'ArrowLeft';
  // e.key liefert unter Alt je nach Layout Sonderzeichen (Alt+A → 'å' auf dem
  // Mac). e.code ist layoutunabhängig und damit die verlässliche Quelle.
  // M388: Liefert die Taste einen Buchstaben, zählt DER (deutsche Tastatur: Z und Y sind gegenüber e.code vertauscht —
  // Alt+Z lag auf der Taste „Y"). Nur wenn Alt daraus ein Sonderzeichen gemacht hat, entscheidet die Lage der Taste.
  if (/^[A-Za-z]$/.test(taste_)) return /^[A-Za-z]$/.test(e.key) ? e.key.toLowerCase() === taste_.toLowerCase() : e.code === `Key${taste_.toUpperCase()}`;
  return e.key.toLowerCase() === taste_.toLowerCase();
}
