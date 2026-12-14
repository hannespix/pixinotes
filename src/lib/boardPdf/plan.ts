// M607: Die Gliederung des Board-PDFs — welche Rahmen zu Kapiteln werden, welche Karte in welches Kapitel gehört und
// in welcher Reihenfolge. Ohne Oberfläche und ohne pdf-lib (rein rechnend).
//
//   · Kapitel = Rahmen, in der Reihenfolge der Rahmen-Reise (Rahmenpfeile, sonst Kartenfolge — M514/M530).
//   · Eine Karte gehört zum kleinsten Rahmen, der ihre Mitte enthält (wie in lib/kartenFolge.ts).
//   · Im Kapitel: die Kartenfolge (Pfeile, sonst Lesefolge — lib/kartenFolge.ts).
//   · Karten außerhalb von Rahmen: Kapitel „Weitere Karten" am Ende.
//   · Pixi, Hunde, Flüssige Schrift und Portale sind Schmuck bzw. Bedienung: nur im Bild, kein eigener Abschnitt.
import type { Edge } from '@xyflow/react';
import type { AppNode } from '../../types';
import { kartenFolge } from '../kartenFolge';
import { rahmenReise } from '../rahmenReise';

export const OHNE_ABSCHNITT: ReadonlySet<string> = new Set(['frame', 'pixi', 'hund', 'fluessig', 'portal']);

export interface Kapitel {
  /** Kennung des Rahmens — fehlt beim Kapitel „Weitere Karten" */
  rahmen: AppNode | null;
  titel: string;
  /** Was im Bild des Kapitels zu sehen ist (der Rahmen samt allem darin) */
  bild: AppNode[];
  /** Karten mit eigenem Abschnitt, in Reihenfolge */
  karten: AppNode[];
}

const mass = (n: AppNode) => ({ w: n.measured?.width ?? n.width ?? 260, h: n.measured?.height ?? n.height ?? 120 });

/** Lage auf der Fläche (eine Karte mit Elternknoten liegt relativ zu ihm) */
function absolut(nodes: AppNode[]): Map<string, { x: number; y: number }> {
  const nachId = new Map(nodes.map((n) => [n.id, n]));
  const aus = new Map<string, { x: number; y: number }>();
  const lage = (n: AppNode, tiefe = 0): { x: number; y: number } => {
    const da = aus.get(n.id);
    if (da) return da;
    const p = n.parentId ? nachId.get(n.parentId) : undefined;
    const basis = p && tiefe < 20 ? lage(p, tiefe + 1) : { x: 0, y: 0 };
    const l = { x: basis.x + n.position.x, y: basis.y + n.position.y };
    aus.set(n.id, l);
    return l;
  };
  for (const n of nodes) lage(n);
  return aus;
}

/** Zu welchem Rahmen gehört jede Karte? (der kleinste, der ihre Mitte enthält) */
export function rahmenZuordnung(nodes: AppNode[]): Map<string, string> {
  const lage = absolut(nodes);
  const rahmen = nodes.filter((n) => n.type === 'frame');
  const aus = new Map<string, string>();
  for (const n of nodes) {
    if (n.type === 'frame' && rahmen.length < 2) continue;
    const l = lage.get(n.id)!; const m = mass(n);
    const mx = l.x + m.w / 2; const my = l.y + m.h / 2;
    const drin = rahmen.filter((f) => {
      if (f.id === n.id) return false;
      const fl = lage.get(f.id)!; const fm = mass(f);
      // ein Rahmen gehört nur zu einem größeren
      if (n.type === 'frame' && fm.w * fm.h <= m.w * m.h) return false;
      return mx >= fl.x && mx <= fl.x + fm.w && my >= fl.y && my <= fl.y + fm.h;
    }).sort((a, b) => mass(a).w * mass(a).h - mass(b).w * mass(b).h)[0];
    if (drin) aus.set(n.id, drin.id);
  }
  return aus;
}

export interface GliederungOptionen {
  /** archivierte Karten mitnehmen */
  archiv?: boolean;
  /** nur diese Karten (Auswahl) — ein gewählter Rahmen bringt alles mit, was in ihm liegt */
  auswahl?: Set<string> | null;
  weitereTitel: string;
  ohneRahmenTitel: string;
}

export function gliederung(alleNodes: AppNode[], edges: Edge[], o: GliederungOptionen): { kapitel: Kapitel[]; nodes: AppNode[] } {
  const nodes = alleNodes.filter((n) => o.archiv || !n.archived);
  const zu = rahmenZuordnung(nodes);
  // Alle Rahmen, in denen eine Karte (auch über mehrere Ebenen) liegt
  const vorfahren = (id: string): string[] => { const aus: string[] = []; let r = zu.get(id); while (r && !aus.includes(r)) { aus.push(r); r = zu.get(r); } return aus; };
  let drin: Set<string>;
  if (o.auswahl && o.auswahl.size) {
    drin = new Set<string>();
    for (const n of nodes) if (o.auswahl.has(n.id) || vorfahren(n.id).some((r) => o.auswahl!.has(r))) drin.add(n.id);
  } else drin = new Set(nodes.map((n) => n.id));
  const gewaehlt = nodes.filter((n) => drin.has(n.id));
  const folge = kartenFolge(nodes, edges).filter((n) => drin.has(n.id));
  // Karten, die nicht in der Folge stehen (Portale u. a.), hinten anhängen
  const inFolge = new Set(folge.map((n) => n.id));
  for (const n of gewaehlt) if (!inFolge.has(n.id)) folge.push(n);

  // Rahmen-Kapitel: gewählte Rahmen und Rahmen, in denen gewählte Karten liegen
  const kapitelRahmen = new Set<string>();
  for (const n of gewaehlt) {
    if (n.type === 'frame') kapitelRahmen.add(n.id);
    const r = zu.get(n.id);
    if (r && !OHNE_ABSCHNITT.has(n.type ?? '')) kapitelRahmen.add(r);
  }
  const reise = rahmenReise(nodes, edges).filter((f) => kapitelRahmen.has(f.id));
  for (const f of nodes) if (f.type === 'frame' && kapitelRahmen.has(f.id) && !reise.includes(f)) reise.push(f);

  const kapitel: Kapitel[] = [];
  const vergeben = new Set<string>();
  for (const f of reise) {
    const imRahmen = (n: AppNode) => vorfahren(n.id).includes(f.id);
    const karten = folge.filter((n) => zu.get(n.id) === f.id && !OHNE_ABSCHNITT.has(n.type ?? ''));
    karten.forEach((n) => vergeben.add(n.id));
    // Bild: ist der Rahmen gewählt, der ganze Rahmen; sonst nur die gewählten Karten darin
    const bild = drin.has(f.id) ? [f, ...nodes.filter((n) => imRahmen(n))] : gewaehlt.filter((n) => imRahmen(n));
    const name = typeof (f.data as { name?: unknown }).name === 'string' ? ((f.data as { name: string }).name.trim()) : '';
    kapitel.push({ rahmen: f, titel: name || o.ohneRahmenTitel, bild, karten });
  }
  const weitere = folge.filter((n) => !vergeben.has(n.id) && !OHNE_ABSCHNITT.has(n.type ?? ''));
  if (weitere.length) kapitel.push({ rahmen: null, titel: o.weitereTitel, bild: [], karten: weitere });
  return { kapitel, nodes: gewaehlt };
}

/** Dateiname: Nummer, Titel, bereinigt, eindeutig (`vergeben` merkt sich die Namen einer ZIP) */
export function dateiName(nr: number, titel: string, endung: string, vergeben: Set<string>, stellen = 2): string {
  // „anlage.pdf" als Titel einer Datei-Karte: die Endung nicht doppeln
  const ohneEndung = titel.replace(new RegExp(`\\.${endung}$`, 'i'), '');
  const sauber = ohneEndung.normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 60).trim() || 'Karte';
  const basis = `${String(nr).padStart(stellen, '0')} ${sauber}`;
  let name = `${basis}.${endung}`;
  for (let i = 2; vergeben.has(name.toLowerCase()); i += 1) name = `${basis} (${i}).${endung}`;
  vergeben.add(name.toLowerCase());
  return name;
}
