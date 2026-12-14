// M606: Wie ein Aufbau-Schritt heißt — für die Liste im Aufbau-Modus (AufbauModus.tsx) und für die Referentenansicht
// („Diagramm · Form Prüfen wächst", lib/referentStand.ts). Vorher stand das nur im Aufbau-Modus; die Referentenansicht
// braucht dieselben Wörter, damit Liste und Vorschau dasselbe sagen. Ohne DOM, nachgeladen mit dem Aufbau.
import type { Edge } from '@xyflow/react';
import type { AppNode, AufbauSchritt } from '../types';
import { KAMERA } from './aufbau';
import { TEIL_ART_NAME, teileVon } from './aufbauTeile';

export const ARTEN: Record<string, string> = {
  note: 'Notiz', image: 'Bild', file: 'Datei', kanban: 'Kanban', mermaid: 'Diagramm', shape: 'Form', gantt: 'Zeitplan',
  calendar: 'Kalender', frame: 'Rahmen', week: 'Woche', time: 'Zeiterfassung', htmlapp: 'HTML-App', minutes: 'Protokoll',
  sheet: 'Tabelle', bubbles: 'Ideen', kontakt: 'Kontakt', email: 'E-Mail', portal: 'Portal', fluessig: 'Flüssige Schrift',
  pixi: 'Pixi', hund: 'Hund',
};

/** Kurzer Text einer Karte für Listen (Inhalt des Nutzers — nicht übersetzen) */
export function kartenText(n: AppNode): string {
  const d = n.data as Record<string, unknown>;
  for (const k of ['title', 'titel', 'name', 'subject', 'text', 'frage']) {
    const v = d[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  const bloecke = Array.isArray(d.blocks) ? d.blocks as Array<{ content?: unknown }> : [];
  for (const b of bloecke) {
    const c = b?.content;
    const t = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof (x as { text?: unknown }).text === 'string' ? (x as { text: string }).text : '')).join('') : '';
    if (t.trim()) return t.trim();
  }
  // Diagramm: die erste Beschriftung einer Form („Start"), nicht die Kopfzeile („flowchart LR")
  if (typeof d.code === 'string') return /\[\s*"?([^\]"]+)"?\s*\]|\(\s*"?([^)"]+)"?\s*\)|\{\s*"?([^}"]+)"?\s*\}/.exec(d.code)?.slice(1).find(Boolean)?.trim() ?? '';
  return '';
}
export const kuerzen = (t: string, max = 34): string => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** Name eines Schritts: Art („Diagramm · Form", „Pfeil", „Kamera") und Inhalt („Start") */
export function zielName(s: AufbauSchritt, nodeMap: ReadonlyMap<string, AppNode>, edges: readonly Edge[]): { art: string; text: string } {
  const z = s.ziel;
  if (s.effekt === KAMERA) return { art: 'Kamera', text: s.ansicht ? `${Math.round(s.ansicht.w)} × ${Math.round(s.ansicht.h)}` : 'ganzer Rahmen' };
  if (z.art === 'karte' && z.teil) {     // M605: „Diagramm · Knoten  Start"
    const n = nodeMap.get(z.id); const t = teileVon(n)?.find((x) => x.id === z.teil);
    const zeile = /^z(\d+)$/.exec(z.teil);
    return { art: `${ARTEN[n?.type ?? ''] ?? 'Karte'} · ${t ? TEIL_ART_NAME[t.art] : zeile ? TEIL_ART_NAME.zeile : 'Teil'}`, text: t?.text ?? (zeile ? `${zeile[1]} (leer)` : '') };
  }
  if (z.art === 'karte') { const n = nodeMap.get(z.id); return { art: ARTEN[n?.type ?? ''] ?? 'Karte', text: n ? kuerzen(kartenText(n)) : '' }; }
  if (z.art === 'kante') {
    const e = edges.find((x) => x.id === z.id);
    const a = e ? kuerzen(kartenText(nodeMap.get(e.source) ?? ({ data: {} } as AppNode)), 14) : '';
    const b = e ? kuerzen(kartenText(nodeMap.get(e.target) ?? ({ data: {} } as AppNode)), 14) : '';
    return { art: 'Pfeil', text: a || b ? `${a} → ${b}` : '' };
  }
  return { art: 'Zeichnung', text: '' };
}

/** Was der Schritt tut, als Verb („wächst", „zeichnet sich") — für die Vorschau des nächsten Schritts */
export const EFFEKT_VERB: Record<string, string> = {
  einblenden: 'erscheint', wachsen: 'wächst', 'von-links': 'gleitet von links herein', 'von-rechts': 'gleitet von rechts herein',
  'von-oben': 'gleitet von oben herein', 'von-unten': 'gleitet von unten herein', zeichnen: 'zeichnet sich', ausblenden: 'verschwindet',
  bewegen: 'bewegt sich', hervorheben: 'tritt hervor', kamera: 'fährt auf einen Ausschnitt',
};
