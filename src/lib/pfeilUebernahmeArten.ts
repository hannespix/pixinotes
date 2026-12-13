// M577: Welche Pfeile Daten übernehmen — nur die Paare der Kartenarten, klein und im Start-Paket.
//
// Der Store (store/kanten.ts `onConnect`) fragt hier, ob ein eben gezogener Pfeil zwei Karten verbindet, zwischen
// denen Daten fließen können. Nur dann lädt er die eigentliche Arbeit nach (lib/pfeilUebernahme.ts). Die Tabelle
// dort ist die Wahrheit über Leser und Übernahme; diese Liste muss ihre Paare nennen (Prüfreihe m577 vergleicht).

/** [Quelle, Ziel] — die Richtung des Pfeils ist egal, die Daten fließen immer von der Quelle zum Ziel */
export const PFEIL_UEBERNAHME_PAARE: ReadonlyArray<readonly [string, string]> = [
  ['note', 'kontakt'],
  ['email', 'kontakt'],
  ['image', 'kontakt'],
  // M578: Aufgaben und Termine
  ['note', 'kanban'],
  ['email', 'kanban'],
  ['minutes', 'kanban'],
  ['file', 'kanban'],
  ['bubbles', 'kanban'],
  ['note', 'calendar'],
  ['email', 'calendar'],
  ['minutes', 'calendar'],
  ['note', 'week'],
  ['email', 'week'],
  ['minutes', 'week'],
  ['kanban', 'gantt'],
  ['kontakt', 'kanban'],
  ['kontakt', 'gantt'],
  // M580: Statusbericht, Diagramm, Tabelle, Sitzung, Fokus-Runde auf ein Ticket
  ['kanban', 'note'],
  ['minutes', 'note'],
  ['sheet', 'mermaid'],
  ['file', 'sheet'],
  ['note', 'minutes'],
  ['email', 'minutes'],
  ['kanban', 'time'],
];

/**
 * Fließen zwischen diesen beiden Kartenarten Daten? Liefert [Quelle, Ziel] oder null. `a` = Anfang, `b` = Spitze des
 * Pfeils. M580: Gibt es beide Richtungen (Notiz → Kanban: Aufgaben, Kanban → Notiz: Statusbericht), entscheidet die
 * Richtung des Pfeils — die Spitze zeigt aufs Ziel. Gibt es nur eine, ist die Richtung egal (wie seit M577).
 */
export function pfeilUebernahmePaar(a?: string, b?: string): readonly [string, string] | null {
  if (!a || !b) return null;
  return PFEIL_UEBERNAHME_PAARE.find(([q, z]) => q === a && z === b)
    ?? PFEIL_UEBERNAHME_PAARE.find(([q, z]) => q === b && z === a) ?? null;
}

/** Kartenarten, aus denen ein Ziel dieser Art Daten übernehmen kann (für den Menüpunkt am Ziel) */
export function quellArtenFuer(ziel?: string): string[] {
  return PFEIL_UEBERNAHME_PAARE.filter(([, z]) => z === ziel).map(([q]) => q);
}

/** Name der Quelle im Menü („Aus verbundener Notiz übernehmen") */
export const QUELLE_NAME: Record<string, { menue: string; dativ: string }> = {
  note: { menue: 'Aus verbundener Notiz übernehmen', dativ: 'der Notiz' },
  email: { menue: 'Aus verbundener E-Mail übernehmen', dativ: 'der E-Mail' },
  image: { menue: 'Aus verbundenem Bild übernehmen', dativ: 'dem Bild' },
  minutes: { menue: 'Aus verbundenem Protokoll übernehmen', dativ: 'dem Protokoll' },
  file: { menue: 'Aus verbundener Datei übernehmen', dativ: 'der Datei' },
  bubbles: { menue: 'Aus verbundener Ideen-Sammlung übernehmen', dativ: 'der Ideen-Sammlung' },
  kanban: { menue: 'Aus verbundenem Kanban übernehmen', dativ: 'dem Kanban' },
  kontakt: { menue: 'Person aus verbundenem Kontakt eintragen', dativ: 'dem Kontakt' },
  sheet: { menue: 'Aus verbundener Tabelle übernehmen', dativ: 'der Tabelle' },
};

/** Arten der verbundenen Karten, aus denen dieses Ziel übernehmen kann (Pfeil in beide Richtungen) */
export function verbundeneQuellArten(nodes: ReadonlyArray<{ id: string; type?: string; archived?: boolean }>, edges: ReadonlyArray<{ source: string; target: string }>, zielId: string, zielArt?: string): string[] {
  const arten = new Set(quellArtenFuer(zielArt));
  if (!arten.size) return [];
  const ids = new Set(edges.flatMap((e) => (e.source === zielId ? [e.target] : e.target === zielId ? [e.source] : [])));
  return [...new Set(nodes.filter((n) => ids.has(n.id) && arten.has(n.type ?? '') && !n.archived).map((n) => n.type as string))];
}

/**
 * M579/M580: Paare „Quelle>Ziel", bei denen die eingerichtete KI genauer lesen kann (in der Tabelle: die Einträge mit
 * `ki`; Prüfreihe m579 J1 vergleicht). M579 hatte hier die Quell-Arten — seit M580 liest die KI auch aus dem Kanban
 * (Statusbericht), aber nicht für jedes Ziel; darum die Paare.
 */
export const PFEIL_KI_PAARE: ReadonlySet<string> = new Set([
  'note>kontakt', 'email>kontakt', 'image>kontakt',
  'note>kanban', 'email>kanban', 'minutes>kanban', 'file>kanban',
  'note>calendar', 'email>calendar', 'minutes>calendar',
  'note>week', 'email>week', 'minutes>week',
  'kanban>note', 'minutes>note', 'note>minutes', 'email>minutes', 'file>sheet',
]);

/**
 * M578/M580: Beschriftung, die die Übernahme selbst setzt („3 Aufgaben", „1 Bericht") — nur die darf sie später
 * überschreiben. M580: Ein Pfeil mit so einer Beschriftung hat schon einmal Daten getragen; ändert sich seine Quelle,
 * meldet das Ziel „Neues" (lib/pfeilNeuStand.ts).
 */
export const ZAHL_ETIKETT = /^\d+(?:[.,]\d+)? (?:Aufgaben?|Termine?|Vorgang|Vorgänge|Berichte?|Diagramme?|Zeilen?|Sitzungen?|Fokus-Runden?|Tasks?|Appointments?|Events?|Activit(?:y|ies)|Reports?|Charts?|Rows?|Meetings?|Focus sessions?)$/i;

/** M580: Ziele, die „Neues in der Quelle" melden (Listen mit Doppel-Schutz; nicht Kontakt und Zeiterfassung) */
export const NEUES_ZIELE: ReadonlySet<string> = new Set(['kanban', 'calendar', 'week', 'gantt', 'note', 'mermaid', 'sheet', 'minutes']);
