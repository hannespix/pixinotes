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

/* ---------- M615: Weg abspielen ---------- */
/** Eine Stufe beim Abspielen: erst zeichnen sich die `linien`, dann kommen die `karten`, zuletzt `rueck` (Pfeile zu Karten, die längst da sind) */
export interface AbspielStufe { linien: string[]; karten: string[]; rueck: string[] }
export interface AbspielFolge {
  stufen: AbspielStufe[];
  /** Verbindungen, die gegen ihre Zeichenrichtung laufen */
  um: Set<string>;
  ziele: Set<string>;
}

/**
 * In welcher Reihenfolge baut sich der Weg ab `start` auf? Von der Karte nach vorn; steht sie am Ende (es geht nicht
 * weiter), der Weg, der zu ihr führt, von seinen Anfängen her. `null`: Die Karte hat keinen Weg.
 *
 * Eine Karte kommt erst, wenn alle da sind, die zu ihr führen (längster Weg, nicht kürzester): So steht das Ziel zuletzt,
 * auch wenn ein direkter Pfeil hinführt. Pfeile zurück (Kreise) halten nichts auf, sie kommen mit ihrer späteren Karte.
 */
export function abspielFolge(kanten: readonly Kante[], start: string): AbspielFolge | null {
  const vor = stufen(kanten, start, true);
  const her = vor.tiefe.size > 1 ? vor.tiefe : stufen(kanten, start, false).tiefe;
  if (her.size < 2) return null;
  const nachVorn = her === vor.tiefe;
  // Jede Verbindung zwischen Karten des Wegs einmal; ohne klare Richtung läuft sie von der früheren zur späteren
  const pfeile: Schritt[] = [];
  for (const e of kanten) {
    const a = her.get(e.source); const b = her.get(e.target);
    if (a === undefined || b === undefined || e.source === e.target) continue;
    const r = richtung(e);
    const um = r.hin && r.her ? (nachVorn ? a > b : a < b) : r.her;
    pfeile.push(um ? { id: e.id, von: e.target, nach: e.source, um } : { id: e.id, von: e.source, nach: e.target, um });
  }
  const ab = new Map<string, Schritt[]>(); const rein = new Map<string, number>();
  for (const p of pfeile) { const l = ab.get(p.von); if (l) l.push(p); else ab.set(p.von, [p]); rein.set(p.nach, (rein.get(p.nach) ?? 0) + 1); }
  // Tiefensuche ohne Rekursion: Was auf eine Karte zeigt, die gerade offen ist, führt zurück (Kreis)
  const zurueck = new Set<Schritt>(); const stand = new Map<string, 1 | 2>(); const fertig: string[] = [];
  const anfaenge = nachVorn ? [start] : [...her.keys()].filter((k) => !rein.get(k));
  for (const a of [...anfaenge, ...[...her].sort((x, y) => y[1] - x[1]).map(([k]) => k)]) {
    if (stand.has(a)) continue;
    const stapel: { k: string; i: number }[] = [{ k: a, i: 0 }]; stand.set(a, 1);
    while (stapel.length) {
      const o = stapel[stapel.length - 1]; const p = ab.get(o.k)?.[o.i];
      if (!p) { stand.set(o.k, 2); fertig.push(o.k); stapel.pop(); continue; }
      o.i += 1;
      const s = stand.get(p.nach);
      if (s === 1) zurueck.add(p); else if (!s) { stand.set(p.nach, 1); stapel.push({ k: p.nach, i: 0 }); }
    }
  }
  const lage = new Map([...her.keys()].map((k) => [k, 0]));
  for (const k of fertig.reverse()) for (const p of ab.get(k) ?? []) if (!zurueck.has(p)) lage.set(p.nach, Math.max(lage.get(p.nach)!, lage.get(k)! + 1));
  const aus: AbspielStufe[] = Array.from({ length: Math.max(...lage.values()) + 1 }, () => ({ linien: [], karten: [], rueck: [] }));
  for (const [k, l] of lage) aus[l].karten.push(k);
  for (const p of pfeile) { const l = lage.get(p.nach)!; if (zurueck.has(p)) aus[Math.max(l, lage.get(p.von)!)].rueck.push(p.id); else aus[l].linien.push(p.id); }
  return { stufen: aus, um: new Set(pfeile.filter((p) => p.um).map((p) => p.id)), ziele: new Set([...her.keys()].filter((k) => !ab.has(k))) };
}
