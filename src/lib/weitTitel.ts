/**
 * M620: Wie heißt eine Karte aus der Ferne? Im weiten Zoom (unter ~45 %, M343) ist ihr Inhalt nicht zu lesen — dort zeigt
 * sie ihren Titel in Bildschirm-Größe (components/nodes/WeitTitel.tsx, lädt nach). Hier steht, was auf dem Schild steht
 * und wie viel davon hineinpasst.
 */
import type { AppNode } from '../types';
import { kachelInfo } from './kachel';
import { noteTitle } from './notiz';
import { sprache, t } from './sprache';
import { tagLokal } from './tag';

/** `blatt`: Textkarte, der Titel vertritt ihren Inhalt · `kopf`: Modul, der Titel liegt über der Kopfzeile, die Gestalt darunter spricht mit */
export type WeitArt = 'blatt' | 'kopf';
export interface WeitSchild { text: string; art: WeitArt }

const ART: Record<string, string> = {
  kanban: 'Kanban', gantt: 'Zeitplan', sheet: 'Tabelle', minutes: 'Protokoll', week: 'Wochenplan',
  bubbles: 'Ideen', htmlapp: 'Eigene App',
};
const str = (v: unknown): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const schild = (text: string, ersatz: string, art: WeitArt): WeitSchild => (text ? { text: text.slice(0, 80), art } : { text: t(ersatz), art });
const hatBild = (bloecke: unknown): boolean => Array.isArray(bloecke)
  && bloecke.some((b) => (b as { type?: string })?.type === 'image' || hatBild((b as { children?: unknown })?.children));

/**
 * `null`: Hier spricht die Karte selbst — Bilder, Diagramme, Pixi und Hunde, flüssige Schrift; Formen tragen ihren Text schon,
 * Rahmen haben ihren eigenen Titel (M527).
 */
export function weitSchild(n: AppNode, portalName?: string): WeitSchild | null {
  const d = (n.data ?? {}) as Record<string, unknown>;
  if (n.kachel) { const k = kachelInfo(n); if (k) return schild(str(k.titel), k.typ, 'blatt'); }
  switch (n.type) {
    case 'note': {
      const text = noteTitle(d.blocks as unknown[] | undefined, '');
      return !text && hatBild(d.blocks) ? null : schild(text, 'Notiz', 'blatt');
    }
    case 'email': return schild(str(d.subject), 'E-Mail', 'blatt');
    case 'kontakt': return schild(str(d.name) || str(d.firma), 'Kontakt', 'blatt');
    case 'portal': return schild(str(portalName), 'Projekt-Portal', 'blatt');
    // Eine laufende Fokus-Runde zeigt ihre Restzeit (M574) — das ist aus der Ferne wichtiger als der Name
    case 'time': return d.fokus ? null : schild(str(d.title), 'Zeiterfassung', 'kopf');
    case 'calendar': {
      const [j, mo] = (str(d.month) || tagLokal().slice(0, 7)).split('-').map(Number);
      if (d.view === 'jahr') return { text: String(j), art: 'kopf' };
      if (d.view === 'week' || !mo) return schild('', 'Kalender', 'kopf');
      return { text: new Date(j, mo - 1, 1).toLocaleDateString(sprache() === 'en' ? 'en-GB' : 'de-DE', { month: 'long', year: 'numeric' }), art: 'kopf' };
    }
    // Ein Foto oder Film als Datei zeigt sich selbst; ein Dokument trägt seinen Namen (seine Seite bleibt darunter zu sehen)
    case 'file': return /^(image|video)\//.test(str(d.mime)) ? null : schild(str(d.titel) || str(d.name), 'Datei', 'kopf');
    default: return n.type && ART[n.type] ? schild(str(d.title) || str(d.name), ART[n.type], 'kopf') : null;
  }
}

/** Zeilenhöhe des Schilds (auch in 62-greifen-tastatur-teilen.css) */
const ZEILE = 1.18;
/**
 * Schriftgröße und Zeilenzahl für eine Karte, die am Schirm `b` × `h` Bildpunkte groß ist. `null`: zu klein für ein Wort —
 * dann bleibt sie, wie sie ist (Farbe und Umriss).
 */
export function weitMass(b: number, h: number, art: WeitArt, gross = 0): { px: number; zeilen: number } | null {
  if (b < 34 || h < 19) return null;
  const px = (b < 72 ? 11 : b < 150 ? 12 : 13) + gross;
  // Ein Modul behält unter seinem Titel etwas Gestalt: höchstens zwei Zeilen und höchstens die halbe Karte
  const platz = art === 'kopf' ? Math.min(h, Math.max(19, h * 0.5)) : h;
  const zeilen = Math.min(art === 'kopf' ? 2 : 4, Math.floor((platz - 6) / (px * ZEILE)));
  return { px, zeilen: Math.max(1, zeilen) };
}
