// M606: Was die Referentenansicht zeigt — gerechnet im Hauptfenster aus demselben Stand wie die Reise (lib/aufbau.ts),
// damit „nächster Schritt" und Vorschau genau das sagen, was beim nächsten Weiter geschieht. Ohne DOM, nachgeladen.
//
// Die Vorschau ist ein Schema (Kästen und Linien), kein Bild der Fläche: Ein zweites, lebendes Board im
// Referentenfenster hieße die ganze App dort noch einmal (Abgleich, Live-Kanal, Speicher) — ein Schema mit den Namen der
// Karten zeigt, was erscheint, und kostet fast nichts. Es geht nur hinaus, wenn es sich ändert (lib/referent.ts).
import type { Edge } from '@xyflow/react';
import type { AppNode, AufbauSchritt } from '../types';
import type { Stroke } from '../store';
import {
  BOARD_RAHMEN, HERVORHEBEN, aufbauGruppen, aufbauVon, aufbauWirksam, boardUmriss, kameraBei, lageAufFlaeche, reiseLage,
  reiseVersteckt, stufenZahl, zielSchluessel, type Vorhanden,
} from './aufbau';
import { frameMembers } from './arrange';
import { EFFEKT_VERB, kartenText, kuerzen, zielName } from './aufbauNamen';
import type { ReferentBild, ReferentKasten, ReferentStand } from './referentKanal';

const MAX_KAESTEN = 160;
const masse = (n: AppNode) => ({ w: n.measured?.width ?? n.width ?? 260, h: n.measured?.height ?? n.height ?? 120 });
const titelVon = (f: AppNode): string => String((f.data as { name?: unknown }).name ?? '') || (f.id === BOARD_RAHMEN ? 'Board' : 'Rahmen');
const r1 = (x: number) => Math.round(x);

interface Eingabe {
  boardId: string; reise: AppNode[]; idx: number; stufe: number;
  nodes: AppNode[]; nodeMap: Map<string, AppNode>; edges: Edge[]; drawings: Stroke[] | undefined; vorhanden: Vorhanden;
  bearbeiten: boolean; gefolgt: boolean;
}

/** Ein Rahmen als Schema bei Stufe `st` — mit `vorher` (Versteckte der jetzigen Stufe) markiert es, was sich ändert */
function bild(o: Eingabe, i: number, st: number, vorher?: { versteckt: Set<string>; hell: Set<string> }): { bild: ReferentBild; versteckt: Set<string> } | null {
  const f = o.reise[i];
  if (!f) return null;
  const istBoard = f.id === BOARD_RAHMEN;
  const umriss = istBoard ? boardUmriss(o.nodes) : null;
  const ecke = istBoard ? (umriss ? { x: umriss.x, y: umriss.y } : { x: 0, y: 0 }) : lageAufFlaeche(f, o.nodeMap);
  const gr = istBoard ? (umriss ? { w: umriss.w, h: umriss.h } : { w: 1, h: 1 }) : masse(f);
  const versteckt = reiseVersteckt(o.reise, i, st, o.edges, o.drawings, o.vorhanden, o.nodeMap);
  const lage = reiseLage(o.reise, i, st, o.nodeMap, o.vorhanden);
  const mitglieder = istBoard ? o.nodes.filter((n) => !n.archived && !n.hidden) : frameMembers(f, o.nodes, true);
  const kaesten: ReferentKasten[] = [];
  const mitte = new Map<string, [number, number]>();
  for (const n of mitglieder) {
    if (kaesten.length >= MAX_KAESTEN) break;
    const k = `k:${n.id}`;
    const weg = versteckt.has(k);
    const warWeg = vorher?.versteckt.has(k);
    let m: ReferentKasten['m'];
    if (vorher) {
      if (weg && !warWeg) m = 2;
      else if (!weg && warWeg) m = 1;
      // Ein Teil der Karte erscheint (Form, Absatz, Ticket …)
      else if (!weg) for (const x of vorher.versteckt) if (x.startsWith(`${k}#`) && !versteckt.has(x)) { m = 1; break; }
      if (!m && !weg && vorher.hell.has(k)) m = 3;
      if (weg && m !== 2) continue;
    } else if (weg) continue;
    const p = lageAufFlaeche(n, o.nodeMap); const v = lage.get(n.id); const g = masse(n);
    const x = p.x + (v?.dx ?? 0) - ecke.x; const y = p.y + (v?.dy ?? 0) - ecke.y;
    kaesten.push({ id: n.id, x: r1(x), y: r1(y), w: r1(g.w), h: r1(g.h), text: kuerzen(n.type === 'frame' ? titelVon(n) : kartenText(n), 28), ...(m ? { m } : {}) });
    if (m !== 2) mitte.set(n.id, [r1(x + g.w / 2), r1(y + g.h / 2)]);
  }
  const linien: ReferentBild['linien'] = [];
  for (const e of o.edges) {
    const a = mitte.get(e.source); const b = mitte.get(e.target);
    if (a && b && !versteckt.has(`e:${e.id}`)) linien.push([a[0], a[1], b[0], b[1]]);
  }
  const liste = aufbauWirksam(aufbauVon(f), o.vorhanden);
  const kam = kameraBei(liste, st);
  const kamera = kam ? { x: r1(kam.x + (istBoard ? -ecke.x : 0)), y: r1(kam.y + (istBoard ? -ecke.y : 0)), w: r1(kam.w), h: r1(kam.h) } : undefined;
  return { bild: { w: r1(gr.w), h: r1(gr.h), kaesten, linien, ...(kamera ? { kamera } : {}), titel: titelVon(f) }, versteckt };
}

const zeileVon = (s: AufbauSchritt, i: number, o: Eingabe) => {
  const name = zielName(s, o.nodeMap, o.edges);
  return { art: name.art, text: name.text, verb: EFFEKT_VERB[s.effekt] ?? s.effekt, ...(i > 0 && s.start !== 'klick' ? { wie: s.start === 'mit' ? 'zugleich' : 'danach' } : {}) };
};

export function referentStandBauen(o: Eingabe): ReferentStand | null {
  const f = o.reise[o.idx];
  if (!f) return null;
  const liste = aufbauWirksam(aufbauVon(f), o.vorhanden);
  const gruppen = aufbauGruppen(liste);
  const n = stufenZahl(liste);
  const stufe = Math.max(0, Math.min(n, o.stufe));
  const jetzt = bild(o, o.idx, stufe);
  let danach: ReferentBild | null = null;
  let naechster: ReferentStand['naechster'];
  if (stufe < n) {
    const gruppe = gruppen.klicks[stufe];
    naechster = gruppe
      ? { kopf: `Nächster Schritt ${stufe + 1}/${n}`, zeilen: gruppe.map((s, i) => zeileVon(s, i, o)) }
      : { kopf: `Nächster Schritt ${n}/${n}`, zeilen: [{ art: 'Kamera', text: '', verb: 'fährt zurück auf den ganzen Rahmen' }] };
    const hell = new Set((gruppe ?? []).filter((s) => s.effekt === HERVORHEBEN).map((s) => zielSchluessel(s.ziel)));
    danach = jetzt ? bild(o, o.idx, stufe + 1, { versteckt: jetzt.versteckt, hell })?.bild ?? null : null;
  } else if (o.idx < o.reise.length - 1) {
    const nf = o.reise[o.idx + 1];
    const nl = aufbauWirksam(aufbauVon(nf), o.vorhanden);
    naechster = { kopf: 'Nächster Rahmen', zeilen: [{ art: 'Rahmen', text: titelVon(nf), verb: stufenZahl(nl) ? 'baut sich auf' : 'steht fertig da' }] };
    danach = bild(o, o.idx + 1, 0)?.bild ?? null;
  } else naechster = { kopf: 'Ende der Reise', zeilen: [] };
  const istBoard = f.id === BOARD_RAHMEN;
  return {
    boardId: o.boardId, rahmen: f.id, nr: o.idx + 1, anzahl: o.reise.length, titel: titelVon(f),
    schritt: stufe, schritte: n, naechster,
    notizen: istBoard ? '' : String((f.data as { notizen?: unknown }).notizen ?? ''), notizenGehen: !istBoard,
    jetzt: jetzt?.bild ?? null, danach, bearbeiten: o.bearbeiten, gefolgt: o.gefolgt,
  };
}
