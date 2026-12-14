// M603: Aufbau-Schritte („Seminar-Modus", Stufe 1) — die reine Rechnung, ohne DOM.
//
// Wunsch: „Flowcharts, Cards, Module etc. in einer Art Reveal-Reihenfolge nach und nach sichtbar werden lassen … auch
// Bilder, Zeichnungen und Verbindungspfeile animiert eingeblendet." Gezeigt wird das live in der Rahmen-Reise (M514):
// Jeder Rahmen trägt in `data.aufbau` eine Liste von Schritten. Weiter zeigt zuerst den nächsten Schritt, erst danach
// fährt die Kamera zum nächsten Rahmen. Ohne Liste ist alles zu sehen wie bisher.
//
// Datenmodell (types.ts `AufbauSchritt`): Ziel (Karte, Verbindung, Strich; `teil` frei für M605), Effekt, Auslösung
// (`klick` | `mit` | `nach`), Dauer. Die Liste liegt am Rahmen — so reist sie mit Abgleich, Teilen, Export und
// Rückgängig, ohne dass einer dieser Wege etwas davon wissen muss.
//
// Stufe eines Rahmens: −1 = noch nichts (Rahmen liegt in der Reise vorn), 0 = die automatische Gruppe ist gelaufen
// (Einträge vor dem ersten `klick`), k = k Klick-Gruppen sind gezeigt, n = alles (Rahmen liegt hinter uns).
import type { Edge } from '@xyflow/react';
import type { AppNode, AufbauEffekt, AufbauSchritt, AufbauStart, AufbauZiel } from '../types';
import type { Stroke } from '../store/typen';

/** Effekte, mit denen ein Ziel erscheint — vorher ist es versteckt */
export const EINTRITT: readonly string[] = ['einblenden', 'wachsen', 'von-links', 'von-rechts', 'von-oben', 'von-unten', 'zeichnen'];
export const AUSTRITT = 'ausblenden';
export const START: readonly AufbauStart[] = ['klick', 'mit', 'nach'];

/** Schlüssel eines Ziels über alle Arten: k:Karte, e:Verbindung, s:Strich (Teile ab M605: k:Karte#Teil) */
export const zielSchluessel = (z: AufbauZiel): string => `${z.art === 'kante' ? 'e' : z.art === 'strich' ? 's' : 'k'}:${z.id}${z.teil ? `#${z.teil}` : ''}`;

/** Vorgabe-Effekt je Art: Verbindungen und Striche zeichnen sich, alles andere blendet ein */
export const effektVorgabe = (art: AufbauZiel['art']): AufbauEffekt => (art === 'karte' ? 'einblenden' : 'zeichnen');

/** Welche Effekte für eine Art angeboten werden (die Seitenliste) */
export function effekteFuer(art: AufbauZiel['art']): AufbauEffekt[] {
  if (art === 'karte') return ['einblenden', 'wachsen', 'von-links', 'von-rechts', 'von-oben', 'von-unten', 'ausblenden'];
  return ['zeichnen', 'einblenden', 'ausblenden'];
}

/** Die Liste eines Rahmens (nur Einträge mit Ziel) — leer, wenn keine da ist */
export function aufbauVon(f: AppNode | undefined): AufbauSchritt[] {
  const l = f?.type === 'frame' ? (f.data as { aufbau?: unknown }).aufbau : undefined;
  return Array.isArray(l) ? (l as AufbauSchritt[]).filter((s) => !!s && typeof s === 'object' && !!s.ziel && typeof s.ziel.id === 'string') : [];
}

/** Gibt es das Ziel (noch)? Fehlende Ziele (gelöscht, archiviert) zählen nicht — Rückgängig bringt sie samt Schritt zurück */
export interface Vorhanden { karten: Set<string>; kanten: Set<string>; striche: Set<string> }
export function vorhandenAus(nodes: AppNode[], edges: Edge[], drawings: Stroke[] | undefined): Vorhanden {
  return {
    karten: new Set(nodes.filter((n) => !n.archived).map((n) => n.id)),
    kanten: new Set(edges.map((e) => e.id)),
    striche: new Set((drawings ?? []).filter((s) => s.seite == null).map((s) => s.id)),
  };
}
export function zielDa(z: AufbauZiel, v: Vorhanden): boolean {
  return z.art === 'kante' ? v.kanten.has(z.id) : z.art === 'strich' ? v.striche.has(z.id) : z.art === 'karte' ? v.karten.has(z.id) : false;
}
/** Die wirksame Liste: nur Einträge, deren Ziel es gibt; der erste wirksame Eintrag ist nie „mit/nach" einem fehlenden */
export const aufbauWirksam = (liste: AufbauSchritt[], v: Vorhanden): AufbauSchritt[] => liste.filter((s) => zielDa(s.ziel, v));

/**
 * Gruppen: `auto` = Einträge vor dem ersten `klick` (laufen beim Betreten des Rahmens von selbst), `klicks[i]` = was
 * das i+1-te Weiter zeigt (ein `klick` und die `mit`/`nach` danach).
 */
export function aufbauGruppen(liste: AufbauSchritt[]): { auto: AufbauSchritt[]; klicks: AufbauSchritt[][] } {
  const auto: AufbauSchritt[] = []; const klicks: AufbauSchritt[][] = [];
  for (const s of liste) {
    if (s.start === 'klick' || (s.start !== 'mit' && s.start !== 'nach')) klicks.push([s]);
    else if (klicks.length) klicks[klicks.length - 1].push(s);
    else auto.push(s);
  }
  return { auto, klicks };
}
export const klickZahl = (liste: AufbauSchritt[]): number => aufbauGruppen(liste).klicks.length;

/** Nummer je Eintrag für Marken und Liste: Nummer der Klick-Gruppe (0 = automatisch beim Betreten) */
export function aufbauNummern(liste: AufbauSchritt[]): number[] {
  let n = 0;
  return liste.map((s) => { if (s.start === 'klick' || (s.start !== 'mit' && s.start !== 'nach')) n += 1; return n; });
}

/**
 * Was bei Stufe `stufe` versteckt ist (Schlüssel wie zielSchluessel). Je Ziel gilt: vor seinem ersten Eintrag ist es
 * versteckt, wenn dieser es erscheinen lässt, und zu sehen, wenn er es ausblendet; jeder gelaufene Eintrag setzt den
 * Stand. Effekte, die diese Fassung nicht kennt, ändern nichts.
 */
export function aufbauVersteckt(liste: AufbauSchritt[], stufe: number, aus = new Set<string>()): Set<string> {
  if (!liste.length) return aus;
  const { auto, klicks } = aufbauGruppen(liste);
  const gelaufen = new Set<AufbauSchritt>();
  if (stufe >= 0) for (const s of auto) gelaufen.add(s);
  for (let i = 0; i < Math.min(stufe, klicks.length); i += 1) for (const s of klicks[i]) gelaufen.add(s);
  const sichtbar = new Map<string, boolean>();
  for (const s of liste) {
    const k = zielSchluessel(s.ziel);
    const rein = EINTRITT.includes(s.effekt); const raus = s.effekt === AUSTRITT;
    if (!sichtbar.has(k) && (rein || raus)) sichtbar.set(k, raus);
    if (gelaufen.has(s) && (rein || raus)) sichtbar.set(k, rein);
  }
  for (const [k, an] of sichtbar) if (!an) aus.add(k);
  return aus;
}

/**
 * Versteckt in der ganzen Reise: Rahmen hinter dem aktuellen stehen fertig da, Rahmen davor noch leer (Stufe −1), der
 * aktuelle auf seiner Stufe. Dazu, was einer versteckten Karte folgt und in keiner Liste steht: Verbindungen zu ihr
 * und Striche, die an ihr hängen — sonst hinge ein Pfeil ins Leere.
 */
export function reiseVersteckt(
  reise: AppNode[], aktuell: number, stufe: number,
  edges: Edge[], drawings: Stroke[] | undefined, v: Vorhanden,
): Set<string> {
  const aus = new Set<string>();
  const gelistet = new Set<string>();
  reise.forEach((f, i) => {
    const liste = aufbauWirksam(aufbauVon(f), v);
    for (const s of liste) gelistet.add(zielSchluessel(s.ziel));
    if (i < aktuell) aufbauVersteckt(liste, klickZahl(liste), aus);
    else if (i > aktuell) aufbauVersteckt(liste, -1, aus);
    else aufbauVersteckt(liste, stufe, aus);
  });
  if (!aus.size) return aus;
  for (const e of edges) {
    const k = `e:${e.id}`;
    if (!gelistet.has(k) && (aus.has(`k:${e.source}`) || aus.has(`k:${e.target}`))) aus.add(k);
  }
  for (const s of drawings ?? []) {
    const k = `s:${s.id}`;
    if (s.anchor && !gelistet.has(k) && aus.has(`k:${s.anchor}`)) aus.add(k);
  }
  return aus;
}

/** Ablauf einer Gruppe: Beginn und Ende je Eintrag in ms (mit = zusammen mit dem vorigen, nach = nach dem vorigen) */
export function aufbauZeitplan(gruppe: AufbauSchritt[], dauerVon: (s: AufbauSchritt) => number): Array<{ s: AufbauSchritt; ab: number; bis: number }> {
  const plan: Array<{ s: AufbauSchritt; ab: number; bis: number }> = [];
  for (const s of gruppe) {
    const vor = plan[plan.length - 1];
    const ab = !vor ? 0 : s.start === 'mit' ? vor.ab : s.start === 'nach' ? vor.bis : vor.bis;
    plan.push({ s, ab, bis: ab + dauerVon(s) });
  }
  return plan;
}

/* ---------- Bearbeiten der Liste (Aufbau-Modus) — immer eine neue Liste, die alte bleibt unberührt ---------- */
let zaehler = 0;
export const schrittId = (): string => `a${Date.now().toString(36)}${(zaehler++).toString(36)}`;
export function schrittNeu(ziel: AufbauZiel, start: AufbauStart = 'klick'): AufbauSchritt {
  return { id: schrittId(), ziel, effekt: effektVorgabe(ziel.art), start };
}
export function verschieben<T>(liste: T[], von: number, nach: number): T[] {
  if (von === nach || von < 0 || von >= liste.length) return liste;
  const aus = [...liste];
  const [x] = aus.splice(von, 1);
  aus.splice(Math.max(0, Math.min(aus.length, nach)), 0, x);
  return aus;
}

/* ---------- Vorschlag „Automatisch" ---------- */
const mass = (n: AppNode) => ({ w: n.measured?.width ?? n.width ?? 260, h: n.measured?.height ?? n.height ?? 120 });
/** Mitte eines Strichs in Board-Punkten (an einer Karte: deren Ecke dazu) */
export function strichMitte(s: Stroke, nodes: Map<string, AppNode>): { x: number; y: number; x0: number; y0: number; x1: number; y1: number } | null {
  if (!s.points?.length || s.seite != null) return null;
  const a = s.anchor ? nodes.get(s.anchor) : undefined;
  if (s.anchor && !a) return null;
  const dx = a?.position.x ?? 0; const dy = a?.position.y ?? 0;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const [x, y] of s.points) { x0 = Math.min(x0, x + dx); y0 = Math.min(y0, y + dy); x1 = Math.max(x1, x + dx); y1 = Math.max(y1, y + dy); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, x0, y0, x1, y1 };
}
/** Liegt der Punkt im Rahmen? */
export function imRahmen(f: AppNode, x: number, y: number): boolean {
  const m = mass(f);
  return x >= f.position.x && x <= f.position.x + m.w && y >= f.position.y && y <= f.position.y + m.h;
}

/**
 * Vorschlag für die Reihenfolge: Karten in der Kartenfolge (lib/kartenFolge.ts — Pfeile, dann Lesefolge, wie im
 * Vortrag), jede auf Klick; ein Pfeil zeichnet sich gleich nach der zweiten seiner beiden Karten; eine Zeichnung
 * (Striche, die nah beieinander liegen) kommt nach der Karte, hinter der sie in der Lesefolge liegt, und zeichnet sich
 * Strich für Strich in der Reihenfolge, in der sie gezogen wurde. Striche an einer Karte gehen mit ihr.
 */
export function aufbauAutomatisch(
  frame: AppNode, members: AppNode[], edges: Edge[], drawings: Stroke[] | undefined,
  kartenFolge: (n: AppNode[], e: Edge[]) => AppNode[], leseFolge: <T extends AppNode>(n: T[]) => T[],
): AufbauSchritt[] {
  const karten = kartenFolge(members, edges).filter((n) => n.id !== frame.id);
  const ids = new Set(karten.map((n) => n.id));
  const platz = new Map(karten.map((n, i) => [n.id, i]));
  // Pfeile: nach der späteren ihrer beiden Karten (Rahmenpfeile gehören der Reise, nicht dem Aufbau)
  const nachKarte = new Map<string, Edge[]>();
  for (const e of edges) {
    if (!ids.has(e.source) || !ids.has(e.target) || e.source === e.target) continue;
    const spaeter = platz.get(e.source)! > platz.get(e.target)! ? e.source : e.target;
    const l = nachKarte.get(spaeter); if (l) l.push(e); else nachKarte.set(spaeter, [e]);
  }
  // Zeichnungen: freie Striche im Rahmen, in Zieh-Reihenfolge zu Gruppen gefasst, die nah beieinander liegen
  const nodeMap = new Map(members.map((n) => [n.id, n]));
  type Gruppe = { striche: Stroke[]; x0: number; y0: number; x1: number; y1: number };
  const gruppen: Gruppe[] = [];
  for (const s of drawings ?? []) {
    if (s.anchor || s.seite != null) continue;
    const m = strichMitte(s, nodeMap);
    if (!m || !imRahmen(frame, m.x, m.y)) continue;
    const g = gruppen[gruppen.length - 1];
    const nah = g && m.x0 <= g.x1 + 60 && m.x1 >= g.x0 - 60 && m.y0 <= g.y1 + 60 && m.y1 >= g.y0 - 60;
    if (nah) { g.striche.push(s); g.x0 = Math.min(g.x0, m.x0); g.y0 = Math.min(g.y0, m.y0); g.x1 = Math.max(g.x1, m.x1); g.y1 = Math.max(g.y1, m.y1); }
    else gruppen.push({ striche: [s], x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 });
  }
  // Wohin eine Zeichnung gehört: hinter die Karte, die in der Lesefolge vor ihr steht
  const zeichnungNach = new Map<string, Gruppe[]>();
  const vorn: Gruppe[] = [];
  if (gruppen.length) {
    const stellv = gruppen.map((g, i) => ({ id: `\u0000z${i}`, type: 'note', position: { x: g.x0, y: g.y0 }, width: g.x1 - g.x0, height: g.y1 - g.y0, data: {} }) as unknown as AppNode);
    const lese = leseFolge([...karten.filter((n) => n.type !== 'frame'), ...stellv]);
    let vorher: string | null = null;
    for (const n of lese) {
      if (!n.id.startsWith('\u0000z')) { vorher = n.id; continue; }
      const g = gruppen[Number(n.id.slice(2))];
      if (vorher) { const l = zeichnungNach.get(vorher); if (l) l.push(g); else zeichnungNach.set(vorher, [g]); } else vorn.push(g);
    }
  }
  const aus: AufbauSchritt[] = [];
  const zeichnung = (g: Gruppe) => g.striche.forEach((s, i) => aus.push(schrittNeu({ art: 'strich', id: s.id }, i ? 'nach' : 'klick')));
  vorn.forEach(zeichnung);
  for (const n of karten) {
    aus.push(schrittNeu({ art: 'karte', id: n.id }));
    for (const e of nachKarte.get(n.id) ?? []) aus.push(schrittNeu({ art: 'kante', id: e.id }, 'nach'));
    for (const g of zeichnungNach.get(n.id) ?? []) zeichnung(g);
  }
  return aus;
}
