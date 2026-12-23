// M614: Was gehört zum Weg einer Karte? Reine Rechnung ohne DOM und ohne Store (auch für „Weg abspielen", M615).
//
// Eine Verbindung führt dorthin, wo ihre Spitze ist. Hat sie keine oder zwei, gilt sie in beide Richtungen. Jede Karte
// wird höchstens einmal besucht — Kreise im Board halten also nicht auf.

export interface Kante { id: string; source: string; target: string; data?: Record<string, unknown> | undefined }

/** Zeigt die Verbindung vom Start zum Ziel (`hin`) bzw. zurück (`her`)? Wie LabeledEdge: Spitze ist die Vorgabe (M146) */
export function richtung(e: Kante): { hin: boolean; her: boolean } {
  const spitze = typeof e.data?.head === 'boolean' ? e.data.head : e.data?.kind !== 'line';
  const vorn = e.data?.headStart === true;
  return spitze === vorn ? { hin: true, her: true } : { hin: spitze, her: vorn };
}

/** Ein Schritt über eine Verbindung: von welcher Karte zu welcher, `um` = gegen ihre gezeichnete Laufrichtung */
export interface Schritt { id: string; von: string; nach: string; um: boolean }

/**
 * Tiefe jeder Karte ab `start` (0 = sie selbst), den Pfeilen nach (`vor`) oder ihnen entgegen, dazu alle Verbindungen,
 * über die es weitergeht (immer in Pfeilrichtung angegeben).
 */
export function stufen(kanten: readonly Kante[], start: string, vor: boolean): { tiefe: Map<string, number>; schritte: Schritt[] } {
  const ab = new Map<string, Schritt[]>();
  const dazu = (k: string, s: Schritt) => { const l = ab.get(k); if (l) l.push(s); else ab.set(k, [s]); };
  for (const e of kanten) {
    if (e.source === e.target) continue;
    const r = richtung(e);
    const alle: Schritt[] = [];
    if (r.hin) alle.push({ id: e.id, von: e.source, nach: e.target, um: false });
    if (r.her) alle.push({ id: e.id, von: e.target, nach: e.source, um: true });
    for (const s of alle) dazu(vor ? s.von : s.nach, s);
  }
  const tiefe = new Map([[start, 0]]); const reihe = [start]; const schritte: Schritt[] = [];
  for (let i = 0; i < reihe.length; i += 1) {
    for (const s of ab.get(reihe[i]) ?? []) {
      const weiter = vor ? s.nach : s.von;
      schritte.push(s);
      if (!tiefe.has(weiter)) { tiefe.set(weiter, tiefe.get(reihe[i])! + 1); reihe.push(weiter); }
    }
  }
  return { tiefe, schritte };
}

export interface Weg {
  /** alle Karten des Wegs samt der Startkarte */
  karten: Set<string>;
  /** Verbindung → wann sie an der Reihe ist (0 = ganz am Anfang des Wegs) und ob das Licht gegen ihre Zeichenrichtung läuft */
  linien: Map<string, { stufe: number; um: boolean }>;
  /** Karten, von denen es nicht weitergeht */
  ziele: Set<string>;
}

/** Alles, was zu `start` hinführt und von dort wegführt — über alle Stufen, jede Richtung für sich */
export function wegUm(kanten: readonly Kante[], start: string): Weg {
  const vor = stufen(kanten, start, true); const zurueck = stufen(kanten, start, false);
  const anlauf = Math.max(0, ...zurueck.tiefe.values());
  const linien: Weg['linien'] = new Map();
  // Erst die Richtung nach vorn: Was in beide führt (ohne Spitze), läuft von der angetippten Karte weg
  for (const s of vor.schritte) if (!linien.has(s.id)) linien.set(s.id, { stufe: anlauf + vor.tiefe.get(s.von)!, um: s.um });
  for (const s of zurueck.schritte) if (!linien.has(s.id)) linien.set(s.id, { stufe: anlauf - 1 - zurueck.tiefe.get(s.nach)!, um: s.um });
  const karten = new Set([...vor.tiefe.keys(), ...zurueck.tiefe.keys()]);
  const weiter = new Set<string>();
  for (const e of kanten) { if (e.source === e.target) continue; const r = richtung(e); if (r.hin) weiter.add(e.source); if (r.her) weiter.add(e.target); }
  return { karten, linien, ziele: new Set([...vor.tiefe.keys()].filter((k) => !weiter.has(k) && (k !== start || zurueck.tiefe.size > 1))) };
}
