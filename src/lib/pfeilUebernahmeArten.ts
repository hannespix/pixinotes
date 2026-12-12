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
];

/** Fließen zwischen diesen beiden Kartenarten Daten? Liefert [Quelle, Ziel] oder null */
export function pfeilUebernahmePaar(a?: string, b?: string): readonly [string, string] | null {
  if (!a || !b) return null;
  return PFEIL_UEBERNAHME_PAARE.find(([q, z]) => (q === a && z === b) || (q === b && z === a)) ?? null;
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
};

/** Arten der verbundenen Karten, aus denen dieses Ziel übernehmen kann (Pfeil in beide Richtungen) */
export function verbundeneQuellArten(nodes: ReadonlyArray<{ id: string; type?: string; archived?: boolean }>, edges: ReadonlyArray<{ source: string; target: string }>, zielId: string, zielArt?: string): string[] {
  const arten = new Set(quellArtenFuer(zielArt));
  if (!arten.size) return [];
  const ids = new Set(edges.flatMap((e) => (e.source === zielId ? [e.target] : e.target === zielId ? [e.source] : [])));
  return [...new Set(nodes.filter((n) => ids.has(n.id) && arten.has(n.type ?? '') && !n.archived).map((n) => n.type as string))];
}

/** M579: Quellen mit Text — dort kann die eingerichtete KI genauer lesen (in der Tabelle: die Einträge mit `ki`) */
export const PFEIL_KI_QUELLEN: ReadonlySet<string> = new Set(['note', 'email', 'minutes', 'file', 'image']);
