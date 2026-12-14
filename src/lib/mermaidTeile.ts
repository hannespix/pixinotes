// M605: Teile eines Flowcharts (Knoten und Kanten) — für den Aufbau Schritt für Schritt (lib/aufbauTeile.ts).
//
// Zwei Seiten derselben Sache:
//   - `flowTeile(code)` liest Knoten und Kanten aus dem Quelltext, in der Reihenfolge der Quelle. Das ist die Grundlage
//     für die Liste im Aufbau-Modus, „Automatisch" und die Frage, ob es einen Teil noch gibt. Es rechnet nur mit dem
//     Text — jedes Gerät kommt beim selben Code zum selben Ergebnis (Vorführen sendet nur die Schrittnummer).
//   - `flowTeileMarkieren(root)` schreibt `data-teil` an das gezeichnete Diagramm (aus MermaidCard, im selben Bild wie
//     das neue SVG): Knoten `A`, Kante `A->B` (Pfad und Beschriftung). Die Kennung kommt aus der Knoten-ID der Quelle,
//     nicht aus dem Text: Wer eine Beschriftung ändert, behält seinen Aufbau.
// Nur Flowcharts (`flowchart`/`graph`). Andere Diagrammarten liefern null (kein Aufbau in Teilen, siehe M605-Doku).

export interface FlowTeile {
  /** Knoten in der Reihenfolge ihres ersten Auftretens, mit Beschriftung (sonst die ID) */
  knoten: Array<{ id: string; text: string }>;
  /** Kanten `von->nach` (doppelte nur einmal), in der Reihenfolge der Quelle */
  kanten: Array<{ id: string; von: string; nach: string }>;
}

const ID = '[\\p{L}\\p{N}_]+(?:-[\\p{L}\\p{N}_]+)*';
const ID_AM_ANFANG = new RegExp(`^(${ID})`, 'u');
/** Knoten mit Form und Beschriftung: A[..], A(..), A((..)), A{..}, A>..], A@{ label: ".." } */
const MIT_FORM = new RegExp(`(${ID})\\s*(\\(\\(\\(|\\(\\(|\\[\\[|\\[\\(|\\(\\[|\\{\\{|\\[\\/|\\[\\\\|\\[|\\(|\\{|>)\\s*("[^"]*"|[^\\]\\)\\}]*)`, 'gu');
const VERBINDUNG = /\s*(?:[\p{L}\p{N}_]+@)?<?(?:-{2,}|={2,}|-\.+-|~{3,})[>ox]?\s*/u;
const SCHLUESSEL = /^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr|end)\b/;

const cache = new Map<string, FlowTeile | null>();

/** Knoten und Kanten eines Flowcharts (null: kein Flowchart) */
export function flowTeile(code: string): FlowTeile | null {
  const c = cache.get(code);
  if (c !== undefined) return c;
  const t = lesen(code);
  if (cache.size > 200) cache.clear();
  cache.set(code, t);
  return t;
}

function lesen(code: string): FlowTeile | null {
  const zeilen = code.replace(/\r/g, '').split('\n');
  // Front-Matter (---…---) und Direktiven überspringen; die erste echte Zeile muss das Flowchart ankündigen
  let i = 0;
  if (zeilen[0]?.trim() === '---') { i = 1; while (i < zeilen.length && zeilen[i].trim() !== '---') i += 1; i += 1; }
  while (i < zeilen.length && (!zeilen[i].trim() || zeilen[i].trim().startsWith('%%'))) i += 1;
  const kopf = zeilen[i]?.trim() ?? '';
  if (!/^(flowchart|graph)\b/.test(kopf)) return null;
  // Was in der Kopfzeile nach der Richtung steht, ist schon die erste Anweisung („graph TD; A-->B")
  const rest = kopf.replace(/^(flowchart|graph)(\s+(TB|TD|BT|RL|LR))?\s*;?/, '');
  const anweisungen = [rest, ...zeilen.slice(i + 1)].flatMap((z) => z.split(';')).map((z) => z.trim()).filter((z) => z && !z.startsWith('%%'));
  const knoten = new Map<string, string>();
  const gruppen = new Set<string>();
  const kanten = new Map<string, { id: string; von: string; nach: string }>();
  const knotenDa = (id: string, text?: string) => {
    if (gruppen.has(id)) return;
    if (!knoten.has(id)) knoten.set(id, text ?? id);
    else if (text && knoten.get(id) === id) knoten.set(id, text);
  };
  for (const roh of anweisungen) {
    if (SCHLUESSEL.test(roh)) continue;
    const sg = /^subgraph\s+([^\s[]+)/.exec(roh);
    if (sg) { gruppen.add(sg[1]); knoten.delete(sg[1]); continue; }
    if (/^subgraph\b/.test(roh)) continue;
    // Beschriftungen merken, bevor sie weggeräumt werden
    const texte = new Map<string, string>();
    for (const m of roh.matchAll(MIT_FORM)) {
      const t = m[3].trim().replace(/^"|"$/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t && !texte.has(m[1])) texte.set(m[1], t);
    }
    let s = roh.replace(/"[^"]*"/g, '""').replace(/\|[^|]*\|/g, ' ');
    // Formen (auch verschachtelt: ((…)), [(…)], @{…}) durch einen Platzhalter ersetzen
    for (let n = 0; n < 6; n += 1) {
      const v = s.replace(/\[[^[\]]*\]|\([^()]*\)|\{[^{}]*\}/g, '▢');
      if (v === s) break;
      s = v;
    }
    s = s.replace(/(?<=[\p{L}\p{N}_])>[^\]]*\]/gu, '▢').replace(/@▢/g, '▢');
    // Text auf der Verbindung („A -- ja --> B", „A -. vielleicht .-> B", „A == sicher ==> B")
    s = s.replace(/(^|[^-=.])(--|==|-\.)\s+(?![->=.\s]).*?\s+(-{2,}[>ox-]|={2,}[>=]|\.-+>?)/gu, '$1-->');
    const teile = s.split(VERBINDUNG);
    let vorige: string[] = [];
    for (const teil of teile) {
      const ids = teil.split('&').map((x) => ID_AM_ANFANG.exec(x.trim().replace(/:::\S+/, ''))?.[1]).filter((x): x is string => !!x && !gruppen.has(x));
      for (const id of ids) knotenDa(id, texte.get(id));
      for (const a of vorige) for (const b of ids) {
        const k = `${a}->${b}`;
        if (!kanten.has(k)) kanten.set(k, { id: k, von: a, nach: b });
      }
      vorige = ids;
    }
  }
  // Ein Knoten, der später als Gruppe auftaucht, ist keiner
  for (const g of gruppen) knoten.delete(g);
  return {
    knoten: [...knoten].map(([id, text]) => ({ id, text })),
    kanten: [...kanten.values()].filter((k) => knoten.has(k.von) && knoten.has(k.nach)),
  };
}

/**
 * `data-teil` an das gezeichnete Flowchart schreiben: Knoten (`g.node`, im Handschrift-Look `g.rough-node`) tragen ihre
 * ID, Kanten (`path.flowchart-link`) und ihre Beschriftungen (`g.edgeLabel`) `von->nach`. Mermaid nennt Kanten
 * `L_von_nach_n` — welche Unterstriche trennen, sagen die bekannten Knoten.
 */
export function flowTeileMarkieren(root: Element | null): void {
  if (!root) return;
  const bekannt = new Set<string>();
  for (const g of root.querySelectorAll<SVGGElement>('g.node, g.rough-node')) {
    const m = /flowchart-(.+)-\d+$/.exec(g.id ?? '');
    if (!m) continue;
    bekannt.add(m[1]);
    if (g.getAttribute('data-teil') !== m[1]) g.setAttribute('data-teil', m[1]);
  }
  const kante = (roh: string | null): string | null => {
    const m = /^L_(.+)_\d+$/.exec(roh ?? '');
    if (!m) return null;
    for (const a of bekannt) if (m[1].startsWith(`${a}_`) && bekannt.has(m[1].slice(a.length + 1))) return `${a}->${m[1].slice(a.length + 1)}`;
    return null;
  };
  for (const p of root.querySelectorAll<SVGPathElement>('path.flowchart-link')) {
    const k = kante(p.getAttribute('data-id') ?? /-(L_.+)$/.exec(p.id ?? '')?.[1] ?? null);
    if (k && p.getAttribute('data-teil') !== k) p.setAttribute('data-teil', k);
  }
  for (const l of root.querySelectorAll<SVGGElement>('g.edgeLabel')) {
    const k = kante(l.querySelector('[data-id]')?.getAttribute('data-id') ?? null);
    if (k && l.getAttribute('data-teil') !== k) l.setAttribute('data-teil', k);
  }
}
