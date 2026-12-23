// M443: Der Motor des MCP-Servers — Boards lesen, anlegen und mit der Operations-Sprache der eingebauten KI
// bearbeiten. Dieselbe Logik wie in der App (lib/kiPlan.ts, lib/kiModule.ts), ausgeführt auf einem Stand im Speicher.
import { GRUND_OPS, planAusfuehren, type AiOp } from '../src/lib/kiPlan';
import * as km from '../src/lib/kiModule';
import { textZuBloecken } from '../src/lib/notiz';
import { CARD_WIDTHS, makeFile, makeFluessig, makeHtmlApp, makeHund, makeImage, makePixi } from '../src/lib/nodes';
import { FLUESSIG_MAX, fluessigDaten, fluessigText } from '../src/lib/fluessigDaten';
import { PIXI_FARBEN, pixiFarbe } from '../src/lib/pixiBild';
import { wordVon } from '../src/lib/wordBezug';
import { computeArrangement, type ArrangeMode } from '../src/lib/anordnen';
import { uid, type AppNode } from '../src/types';
import { standHolen, standSetzen, useBoard, type BoardDoc, type Space } from './storeShim';
import { stempel, type Anhang } from './ablage';
import { BILD_EINBETTEN_MAX, BOARD_EINBETTEN_MAX, BASE64_MAX, DATEI_EINBETTEN_MAX, TEXT_MAX, bytesZuB64, groesseText, quelleLesen, titelSaeubern, type Geprueft, type Hilfen } from './hochladen';

/** `geschrieben` (M565): wann jedes Board zuletzt in der Ablage geschrieben wurde (ms) — kennt nur das Konto */
export interface Stand { boards: BoardDoc[]; spaces: Space[]; activeId: string; geschrieben?: Record<string, number> }

const ALLE_MODULE = new Set(['note', 'sheet', 'kanban', 'gantt', 'week', 'minutes', 'time', 'bubbles', 'mermaid', 'kontakt']);

/** M565: Wann wurde an einem Board zuletzt inhaltlich gearbeitet? (Stempel der Karten, M453; 0 = unbekannt) */
const zuletztGeaendert = (b: BoardDoc): number => (b.nodes as Array<{ geaendert?: number; angelegt?: number }>)
  .reduce((m, n) => Math.max(m, typeof n.geaendert === 'number' ? n.geaendert : 0, typeof n.angelegt === 'number' ? n.angelegt : 0), 0);

/**
 * M565: „Das aktuelle Board". Der Server sieht nicht, was im Browser offen ist — er schließt es aus der Ablage:
 *   1. das Board, das zuletzt geschrieben wurde (Zeit der Zeile im Konto: jede Änderung der App, auch ein Verschieben)
 *      bzw. an dem zuletzt inhaltlich gearbeitet wurde (Stempel der Karten, M453) — dort ist der Mensch gerade;
 *   2. kennt die Ablage keine Zeiten, das Board, das in der App offen war, als sie ihre Umgebung zuletzt ablegte.
 * `activeId` allein taugt nicht: Die App schreibt die Umgebung nur bei Änderungen am Aufbau neu; wer das Board
 * wechselt und dort weiterarbeitet, schreibt nur dieses Board (Prüfreihe m565 C9). Liegen mehrere Boards zeitlich
 * gleichauf (in einem Zug abgelegt), entscheidet `activeId`. `grund` sagt, welche Angabe es war — die Werkzeuge
 * nennen immer das Board, auf dem sie gearbeitet haben, damit sich ein Irrtum sofort zeigt.
 *
 * Kennt die Ablage die Zeit der Zeilen (Konto), zählt NUR sie: eine Uhr (die des Servers), und „in einem Zug" heißt
 * dort genau gleich — die Datenbank stempelt alle Zeilen eines Schreibens mit derselben Zeit. Ein Zeitfenster
 * stattdessen hielt einen schnellen Wechsel (auf Board A geschrieben, zwei Sekunden später auf B) für einen Zug.
 * Ohne Zeilen-Zeiten (Ordner) bleiben die Stempel der Karten; sie kommen von den Uhren der Geräte, darum dort
 * ein Fenster von zwei Sekunden.
 */
export function aktuellesBoard(stand: Stand): { board: BoardDoc; grund: 'offen' | 'geaendert' } | undefined {
  const sichtbar = stand.boards.filter((b) => !b.archived);
  const zeile = (b: BoardDoc): number => stand.geschrieben?.[b.id] ?? 0;
  const mitZeilen = sichtbar.some((b) => zeile(b) > 0);
  const zeit = mitZeilen ? zeile : zuletztGeaendert;
  const offen = sichtbar.find((b) => b.id === stand.activeId);
  const nachZeit = [...sichtbar].sort((a, b) => zeit(b) - zeit(a) || zuletztGeaendert(b) - zuletztGeaendert(a));
  const juengstes = nachZeit[0];
  if (!juengstes) return undefined;
  if (zeit(juengstes) === 0) return offen ? { board: offen, grund: 'offen' } : { board: juengstes, grund: 'geaendert' };
  // in einem Zug abgelegt (erstes Hochladen, Sicherung eingespielt): Die Reihenfolge der Zeilen sagt nichts
  if (offen && zeit(juengstes) - zeit(offen) < (mitZeilen ? 1 : 2000)) return { board: offen, grund: 'offen' };
  return { board: juengstes, grund: 'geaendert' };
}
const MEINT_AKTUELL = /^(aktuell|aktuelles|das aktuelle|aktuelles board|das aktuelle board|current|active|current board|dieses|dieses board)$/i;

/** Ein Board über Kennung oder Namen finden (Groß-/Kleinschreibung egal); „aktuell" meint das Board, an dem zuletzt gearbeitet wurde */
export function boardFinden(stand: Stand, wer: string): BoardDoc | undefined {
  const w = wer.trim();
  if (MEINT_AKTUELL.test(w) && !stand.boards.some((b) => b.id === w || b.name.trim().toLowerCase() === w.toLowerCase())) return aktuellesBoard(stand)?.board;
  return stand.boards.find((b) => b.id === w)
    ?? stand.boards.find((b) => b.name.trim().toLowerCase() === w.toLowerCase())
    ?? stand.boards.find((b) => b.name.trim().toLowerCase().includes(w.toLowerCase()));
}

/* ─────────────────────────── Markdown → Blöcke (ohne Browser) ─────────────────────────── */

/** **fett**, *kursiv*, `code`, ~~durch~~ und [Text](Adresse) als BlockNote-Inhalt */
function inline(text: string): unknown {
  const teile: unknown[] = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`|~~([^~]+)~~|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\))/g;
  let rest = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > rest) teile.push({ type: 'text', text: text.slice(rest, m.index), styles: {} });
    if (m[2] ?? m[3]) teile.push({ type: 'text', text: m[2] ?? m[3], styles: { bold: true } });
    else if (m[4] ?? m[5]) teile.push({ type: 'text', text: m[4] ?? m[5], styles: { italic: true } });
    else if (m[6]) teile.push({ type: 'text', text: m[6], styles: { code: true } });
    else if (m[7]) teile.push({ type: 'text', text: m[7], styles: { strike: true } });
    else if (m[8]) teile.push({ type: 'link', href: m[9], content: [{ type: 'text', text: m[8], styles: {} }] });
    rest = m.index + m[0].length;
  }
  if (rest < text.length) teile.push({ type: 'text', text: text.slice(rest), styles: {} });
  return teile.length ? teile : '';
}

export function markdownZuBloecken(md: string): unknown[] {
  return (textZuBloecken(md) as Array<{ content?: unknown }>).map((b) => (typeof b.content === 'string' ? { ...b, content: inline(b.content) } : b));
}
const mdAsync = async (titel: string, md: string) => markdownZuBloecken(titel ? `### ${titel}\n\n${md}` : md);

/* ─────────────────────────── Lesen ─────────────────────────── */

export function uebersicht(stand: Stand): string {
  const zeilen: string[] = [];
  const zugeordnet = new Set<string>();
  const beschreibe = (b: BoardDoc) => {
    const arten = new Map<string, number>();
    for (const n of b.nodes) arten.set(n.type ?? '?', (arten.get(n.type ?? '?') ?? 0) + 1);
    return `[${b.id}] ${b.name} · ${b.nodes.length} Karten${arten.size ? ` (${[...arten].map(([t, z]) => `${z}× ${t}`).join(', ')})` : ''}${b.archived ? ' · archiviert' : ''}`;
  };
  for (const sp of stand.spaces) {
    zeilen.push(`Bereich „${sp.name}" [${sp.id}]`);
    for (const p of sp.projects) {
      zeilen.push(`  Projekt „${p.name}" [${p.id}]`);
      for (const id of p.boardIds) {
        const b = stand.boards.find((x) => x.id === id);
        if (!b) continue;
        zugeordnet.add(b.id);
        zeilen.push(`    Board ${beschreibe(b)}`);
      }
    }
  }
  const lose = stand.boards.filter((b) => !zugeordnet.has(b.id) && !b.geteiltVon);
  if (lose.length) { zeilen.push('Ohne Projekt'); for (const b of lose) zeilen.push(`    Board ${beschreibe(b)}`); }
  // M565: Welches Board „aktuell" meint — als eigene Zeile, damit ein Modell ohne Vorwissen es findet
  const akt = aktuellesBoard(stand);
  if (akt && zeilen.length) {
    zeilen.unshift(`Aktuelles Board (${akt.grund === 'offen' ? 'in der App offen' : 'zuletzt bearbeitet'}): [${akt.board.id}] ${akt.board.name} – als Board-Angabe genügt „aktuell".`, '');
  }
  return zeilen.length ? zeilen.join('\n') : '(noch keine Boards)';
}

/* ─────────────────────────── HTML-App-Karten (M566) ─────────────────────────── */

/** So lang darf der Quelltext einer HTML-App sein, die über die Schnittstelle angelegt oder ersetzt wird (Zeichen) */
export const HTML_MAX = 400_000;
/** Beim Lesen eines ganzen Boards: so viel Quelltext je Karte und insgesamt — mehr liefert das Lesen EINER Karte */
const HTML_LESEN_KARTE = 12_000;
const HTML_LESEN_BOARD = 40_000;

interface HtmlDaten { name?: string; size?: number; live?: boolean; url?: string; vorlage?: string; fassung?: string }
const htmlDaten = (n: AppNode): HtmlDaten => (n.data ?? {}) as HtmlDaten;
const zahl = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * Von welchen HTML-App-Karten soll der Quelltext mitgelesen werden? Er liegt nicht im Board (Anhang, mcp/ablage.ts)
 * und kann mehrere Megabyte haben (eigene Tools des Nutzers). Beim Lesen eines ganzen Boards darum nur die kurzen,
 * bis eine Gesamtmenge erreicht ist; gezielt nach EINER Karte gefragt, immer. Live eingebettete Adressen haben keinen.
 */
export function quelltextWunsch(b: BoardDoc, karte?: string): string[] {
  const apps = (b.nodes as AppNode[]).filter((n) => n.type === 'htmlapp' && !htmlDaten(n).live);
  if (karte) return apps.filter((n) => n.id === karte).map((n) => n.id);
  const ids: string[] = []; let summe = 0;
  for (const n of apps) {
    const g = htmlDaten(n).size ?? 0;
    if (g > HTML_LESEN_KARTE || summe + g > HTML_LESEN_BOARD) continue;
    ids.push(n.id); summe += g;
  }
  return ids;
}

/** Eine HTML-App-Karte für das Modell: Name, Länge und — soweit mitgelesen — der Quelltext */
function htmlAppLesen(n: AppNode, quelltexte: Map<string, string | null> | undefined, ganz: boolean): string {
  const d = htmlDaten(n);
  const kopf = `HTML-App „${d.name ?? ''}"`;
  if (d.live) return `${kopf} · live eingebettet von ${d.url ?? '?'} (kein Quelltext in PixiNotes)`;
  if (!quelltexte?.has(n.id)) return `${kopf} · ${zahl(d.size ?? 0)} Zeichen\nQuelltext hier nicht mitgelesen (zu lang für die Übersicht des Boards) – vollständig: pixinotes_board_lesen mit karte "${n.id}".`;
  const roh = quelltexte.get(n.id);
  if (roh == null) return `${kopf} · ${zahl(d.size ?? 0)} Zeichen\nDer Quelltext liegt in dieser Ablage nicht vor (er wurde auf einem Gerät angelegt und noch nicht hochgeladen).`;
  const text = roh.replace(/\s+$/, '');
  const grenze = ganz ? HTML_MAX : HTML_LESEN_KARTE;
  const art = d.vorlage ? ' · Präsentation (Vibe Studio), nur in der App zu bearbeiten' : '';
  if (text.length <= grenze) return `${kopf} · ${zahl(text.length)} Zeichen${art}\nQuelltext:\n${text}`;
  return `${kopf} · ${zahl(text.length)} Zeichen${art}\nQuelltext (gekürzt: die ersten ${zahl(grenze)} von ${zahl(text.length)} Zeichen${ganz ? ' – länger, als sich über die Schnittstelle ersetzen lässt' : ` – vollständig: pixinotes_board_lesen mit karte "${n.id}"`}):\n${text.slice(0, grenze)}`;
}

/* ─────────────────────────── Bild- und Datei-Karten lesen (M568) ─────────────────────────── */

/**
 * Eine Bild- oder Datei-Karte für das Modell: Name, Typ, Größe — und der Text, den die Erkennung der App im Bild
 * gefunden hat (M452). Der Inhalt selbst (data-Adresse, Bytes) geht NIE hinaus: Er wäre für das Modell nur Rauschen
 * und füllte seinen Kontext.
 */
function bildOderDateiLesen(n: AppNode): string {
  const d = (n.data ?? {}) as { src?: unknown; name?: unknown; titel?: unknown; size?: unknown; mime?: unknown; dataUrl?: unknown; ocrText?: unknown };
  const name = typeof d.name === 'string' && d.name ? d.name : n.type === 'image' ? 'Bild' : 'Datei';
  const titel = typeof d.titel === 'string' && d.titel.trim() && d.titel.trim() !== name ? ` · Titel „${d.titel.trim()}"` : '';
  const ocr = typeof d.ocrText === 'string' && d.ocrText.trim() ? `\nText im Bild (automatisch erkannt):\n${d.ocrText.trim().slice(0, 4000)}` : '';
  if (n.type === 'image') {
    const src = typeof d.src === 'string' ? d.src : '';
    const kopf = /^data:([^;,]+)[^,]*,/i.exec(src.slice(0, 200));
    const wo = kopf ? `${kopf[1]} · etwa ${groesseText(Math.round((src.length - kopf[0].length) * (/;base64/i.test(kopf[0]) ? 0.75 : 1)))} (im Board eingebettet)`
      : /^https?:/i.test(src) ? 'von einer Internet-Adresse eingebunden' : 'ohne Inhalt';
    return `Bild „${name}"${titel} · ${wo}${ocr}`;
  }
  const groesse = typeof d.size === 'number' && Number.isFinite(d.size) ? ` · ${groesseText(d.size)}` : '';
  return `Datei „${name}"${titel}${typeof d.mime === 'string' && d.mime ? ` · ${d.mime}` : ''}${groesse}${ocr}`;
}

/* ─────────────────────────── „Gute Laune": Pixi, Mops, Boxer, Flüssige Schrift (M573) ─────────────────────────── */

/** Name unter einer Figur: eine Zeile, höchstens so lang, dass er unter die Karte passt */
export const SCHMUCK_NAME_MAX = 40;
const schmuckName = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SCHMUCK_NAME_MAX) : '');
const wortKern = (v: string): string => v.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9#]/g, '');
/** Die Körperfarben von Pixi, wie die Karte sie anbietet (lib/pixiBild.ts) — angesprochen über ein Wort: „rosa", „blau", „gelb" … */
const PIXI_FARB_WORTE = PIXI_FARBEN.map((f) => f.name.split(/[- ]/).pop()!.replace(/^(Sonnen|Himmel)/, '').toLowerCase()).join(', ');
/** Farbwunsch → Hex aus der Palette; null = Standardfarbe; undefined = unbekannt */
function pixiFarbWahl(v: unknown): string | null | undefined {
  if (typeof v !== 'string') return undefined;
  const w = wortKern(v);
  if (!w || w === 'standard' || w === 'keine' || w === 'default') return null;
  return PIXI_FARBEN.find((f) => f.hex === pixiFarbe(v) || wortKern(f.name) === w || wortKern(f.name).endsWith(w))?.hex;
}
const ZAEH = ['fluessig', 'mittel', 'zaeh'] as const;
const istJaNein = (v: unknown): v is boolean => typeof v === 'boolean';

/** Eine Schmuck-Karte für das Modell: was sie ist und wie sie eingestellt ist (Zustand wie Blick oder Schlaf wird nie gespeichert) */
function schmuckLesen(n: AppNode): string {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const name = schmuckName(d.name);
  if (n.type === 'fluessig') {
    const f = fluessigDaten(d as never);
    return `Flüssige Schrift (Schmuck-Überschrift): „${f.text}" · Zähigkeit ${f.zaeh} · Farbe ${f.farbe} · ${f.lebendig ? 'lebendig (Tropfen fallen)' : 'ruhig'}`;
  }
  const schlaf = d.schlafen === false ? 'bleibt immer wach' : 'darf nach langer Ruhe einschlafen';
  if (n.type === 'pixi') {
    const farbe = PIXI_FARBEN.find((f) => f.hex === pixiFarbe(d.farbe))?.name;
    return `Maskottchen Pixi${name ? ` „${name}"` : ' (ohne Namen)'} · Farbe ${farbe ?? 'Standard'} · ${schlaf} – Schmuck ohne Inhalt`;
  }
  return `Hund (${d.rasse === 'boxer' ? 'Boxer' : 'Mops'})${name ? ` „${name}"` : ' (ohne Namen)'} · ${schlaf} – Schmuck ohne Inhalt`;
}

/**
 * Die Schmuck-Karten anlegen und einstellen. Jede Karte kommt aus derselben Fabrik wie in der App (lib/nodes.ts:
 * makePixi, makeHund, makeFluessig) — Größe, Art und Felder sind genau die, die das ＋-Menü anlegt; gesetzt werden nur
 * Werte, die auch die Karte selbst setzt (Name, Palette-Farbe, Schlafen aus; Text, Zähigkeit, Farbe, lebendig).
 * Rückgabe wie `zusatz`.
 */
function schmuck(o: AiOp, b: () => BoardDoc, place: (h: number) => { x: number; y: number }): true | string | undefined {
  const st = useBoard.getState();
  const r = o as Record<string, unknown>;
  const von = () => (typeof o.from === 'string' && b().nodes.some((k) => k.id === o.from) ? o.from : '');
  const anlegen = (node: AppNode) => {
    // dieselbe Kennung bei einer Wiederholung des Zugs (siehe appKennung)
    node.id = appKennung.get(o) ?? node.id;
    appKennung.set(o, node.id);
    const quelle = von();
    st.addNode(node);
    if (quelle) st.addLabeledEdge(quelle, node.id, '');
    return true as const;
  };
  if (o.op === 'pixi' || o.op === 'hund') {
    const data: Record<string, unknown> = {};
    const name = schmuckName(r.name ?? r.title);
    if (name) data.name = name;
    if (r.schlafen !== undefined) { if (!istJaNein(r.schlafen)) return '"schlafen" ist true oder false'; if (!r.schlafen) data.schlafen = false; }
    if (o.op === 'pixi') {
      if (r.farbe !== undefined) {
        const f = pixiFarbWahl(r.farbe);
        if (f === undefined) return `diese Farbe gibt es für Pixi nicht – möglich sind: standard, ${PIXI_FARB_WORTE}`;
        if (f) data.farbe = f;
      }
      const node = makePixi(place(192));
      node.data = { ...node.data, ...data };
      return anlegen(node);
    }
    if (r.rasse !== 'mops' && r.rasse !== 'boxer') return '"rasse" ist "mops" oder "boxer"';
    const node = makeHund(place(r.rasse === 'boxer' ? 318 : 222), r.rasse);
    node.data = { ...node.data, ...data };
    return anlegen(node);
  }
  if (o.op === 'fluessig') {
    const text = fluessigText(typeof r.text === 'string' ? r.text.trim() : '');
    if (!text.trim()) return `der Text fehlt ("text": ein kurzes Wort oder zwei, höchstens ${FLUESSIG_MAX} Zeichen)`;
    if (typeof r.text === 'string' && Array.from(r.text.trim()).length > FLUESSIG_MAX) return `der Text ist zu lang (höchstens ${FLUESSIG_MAX} Zeichen – es ist eine Schmuck-Überschrift, kein Absatz)`;
    const data: Record<string, unknown> = {};
    if (r.zaeh !== undefined) { if (!ZAEH.includes(r.zaeh as never)) return '"zaeh" ist "fluessig", "mittel" oder "zaeh"'; if (r.zaeh !== 'mittel') data.zaeh = r.zaeh; }
    if (r.farbe !== undefined) { if (r.farbe !== 'schrift' && r.farbe !== 'akzent') return '"farbe" ist "schrift" oder "akzent"'; if (r.farbe === 'akzent') data.farbe = 'akzent'; }
    if (r.lebendig !== undefined) { if (!istJaNein(r.lebendig)) return '"lebendig" ist true oder false'; if (r.lebendig) data.lebendig = true; }
    const node = makeFluessig(place(220), text);
    node.data = { ...node.data, ...data };
    return anlegen(node);
  }
  if (o.op === 'edit_schmuck' || o.op === 'edit_title') {
    const n = (b().nodes as AppNode[]).find((k) => k.id === o.id);
    const art = n?.type;
    if (!n || (art !== 'pixi' && art !== 'hund' && art !== 'fluessig')) return o.op === 'edit_title' ? undefined : 'keine Pixi-, Hunde- oder Flüssige-Schrift-Karte mit dieser Kennung';
    // „undefined" nimmt ein Feld wieder heraus — so setzt auch die Karte selbst ihre Vorgaben (PixiCard, HundCard, FluessigCard)
    const patch: Record<string, unknown> = {};
    // edit_title: der „Titel" einer Figur ist ihr Name, der einer flüssigen Schrift ihr Text
    const titel = o.op === 'edit_title' ? r.title : undefined;
    if (art === 'fluessig') {
      const roh = r.text ?? titel;
      if (roh !== undefined) {
        if (typeof roh !== 'string' || !roh.trim()) return 'der Text darf nicht leer sein';
        if (Array.from(roh.trim()).length > FLUESSIG_MAX) return `der Text ist zu lang (höchstens ${FLUESSIG_MAX} Zeichen)`;
        patch.text = fluessigText(roh.trim());
      }
      if (r.zaeh !== undefined) { if (!ZAEH.includes(r.zaeh as never)) return '"zaeh" ist "fluessig", "mittel" oder "zaeh"'; patch.zaeh = r.zaeh === 'mittel' ? undefined : r.zaeh; }
      if (r.farbe !== undefined) { if (r.farbe !== 'schrift' && r.farbe !== 'akzent') return '"farbe" ist "schrift" oder "akzent"'; patch.farbe = r.farbe === 'akzent' ? 'akzent' : undefined; }
      if (r.lebendig !== undefined) { if (!istJaNein(r.lebendig)) return '"lebendig" ist true oder false'; patch.lebendig = r.lebendig ? true : undefined; }
    } else {
      const roh = r.name ?? titel;
      if (roh !== undefined) { if (typeof roh !== 'string') return '"name" ist ein Text ("" nimmt den Namen weg)'; patch.name = schmuckName(roh) || undefined; }
      if (r.schlafen !== undefined) { if (!istJaNein(r.schlafen)) return '"schlafen" ist true oder false'; patch.schlafen = r.schlafen ? undefined : false; }
      if (r.farbe !== undefined) {
        if (art !== 'pixi') return 'eine Farbe hat nur Pixi';
        const f = pixiFarbWahl(r.farbe);
        if (f === undefined) return `diese Farbe gibt es für Pixi nicht – möglich sind: standard, ${PIXI_FARB_WORTE}`;
        patch.farbe = f ?? undefined;
      }
      if (r.rasse !== undefined && r.rasse !== (n.data as { rasse?: unknown }).rasse) return 'die Rasse lässt sich nicht ändern (die Karte hat die Größe ihres Hundes) – dafür einen neuen Hund anlegen';
    }
    if (!Object.keys(patch).length) return art === 'fluessig' ? 'nichts zu ändern ("text", "zaeh", "farbe" oder "lebendig" angeben)' : 'nichts zu ändern ("name", "schlafen" oder bei Pixi "farbe" angeben)';
    st.updateNodeData(n.id, patch);
    return true;
  }
  return undefined;
}

/**
 * `quelltexte` (M566): Karten-Kennung → Quelltext der HTML-App (null = liegt in der Ablage nicht vor); `karte` = nur
 * diese eine Karte, dann ungekürzt.
 */
export function boardLesen(stand: Stand, b: BoardDoc, opt: { quelltexte?: Map<string, string | null>; karte?: string } = {}): string {
  const umfeld = { alle: b.nodes as AppNode[], boards: stand.boards.map((x) => ({ id: x.id, name: x.name })) };
  const eine = (n: AppNode) => {
    const w = Math.round((n.width as number | undefined) ?? (n.measured?.width ?? 0));
    const h = Math.round((n.height as number | undefined) ?? (n.measured?.height ?? 0));
    // M573: Eine Notiz, die aus einer Word-Datei entstand (M569) — der Text unten ist ihr aktueller Stand
    const word = wordVon(n);
    const inhalt = n.type === 'htmlapp' ? htmlAppLesen(n, opt.quelltexte, !!opt.karte)
      : n.type === 'image' || n.type === 'file' ? bildOderDateiLesen(n)   // M568
      : n.type === 'pixi' || n.type === 'hund' || n.type === 'fluessig' ? schmuckLesen(n)   // M573
      : `${word ? `Word-Notiz – entstand aus der Datei „${word.name}" und wird als Notiz bearbeitet (die aktuelle Fassung als .docx und das Original: pixinotes_datei_abrufen)\n` : ''}${km.kiLesen(n, umfeld)}`;
    return `── Karte [${n.id}] · ${n.type} · pos ${Math.round(n.position.x)},${Math.round(n.position.y)}${w ? ` · ${w}×${h}` : ''}\n${inhalt}`;
  };
  if (opt.karte) {
    const n = (b.nodes as AppNode[]).find((k) => k.id === opt.karte);
    return n ? `Board „${b.name}" [${b.id}]\n\n${eine(n)}` : '';
  }
  const karten = (b.nodes as AppNode[]).map(eine);
  const titel = new Map((b.nodes as AppNode[]).map((n) => [n.id, km.kiKurz(n, umfeld, 60).split('\n')[0]]));
  const pfeile = b.edges.map((e) => `[${e.source}] ${titel.get(e.source) ?? ''} → [${e.target}] ${titel.get(e.target) ?? ''}${(e.data as { label?: string } | undefined)?.label ? ` („${(e.data as { label: string }).label}")` : ''}`);
  return `Board „${b.name}" [${b.id}] · ${b.nodes.length} Karten · ${b.edges.length} Pfeile\n\n${karten.join('\n\n') || '(leer)'}${pfeile.length ? `\n\nPfeile:\n${pfeile.join('\n')}` : ''}`;
}

/* ─────────────────────────── Anlegen ─────────────────────────── */

export function boardAnlegen(stand: Stand, name: string, bereich?: string, projekt?: string): { stand: Stand; board: BoardDoc } {
  const board: BoardDoc = { id: uid(), name: name.trim().slice(0, 80) || 'Neues Board', nodes: [], edges: [], drawings: [] };
  const spaces = stand.spaces.map((sp) => ({ ...sp, projects: sp.projects.map((p) => ({ ...p, boardIds: [...p.boardIds] })) }));
  const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  let sp = bereich ? spaces.find((s) => gleich(s.name, bereich) || s.id === bereich) : spaces[0];
  if (!sp) { sp = { id: uid(), name: (bereich ?? 'Bereich').trim().slice(0, 60) || 'Bereich', projects: [] }; spaces.push(sp); }
  let p = projekt ? sp.projects.find((x) => gleich(x.name, projekt) || x.id === projekt) : sp.projects[0];
  if (!p) { p = { id: uid(), name: (projekt ?? 'Projekt').trim().slice(0, 60) || 'Projekt', boardIds: [] }; sp.projects.push(p); }
  p.boardIds.push(board.id);
  return { stand: { ...stand, boards: [...stand.boards, board], spaces, activeId: stand.activeId || board.id }, board };
}

/* ─────────────────────────── Bearbeiten ─────────────────────────── */

/** Neue Karten legen sich unter den vorhandenen Inhalt, in Reihen zu drei — nichts überdeckt etwas */
function platzierer(b: BoardDoc) {
  const knoten = b.nodes as AppNode[];
  const hoehe = (n: AppNode) => (n.height as number | undefined) ?? n.measured?.height ?? 200;
  const x0 = knoten.length ? Math.min(...knoten.map((n) => n.position.x)) : 0;
  let y = knoten.length ? Math.max(...knoten.map((n) => n.position.y + hoehe(n))) + 80 : 0;
  let x = x0; let spalte = 0; let reiheHoehe = 0;
  const SPALTE = Math.max(CARD_WIDTHS.gantt, 460) + 60;
  return (h: number) => {
    if (spalte === 3) { spalte = 0; x = x0; y += reiheHoehe + 60; reiheHoehe = 0; }
    const pos = { x, y };
    x += SPALTE; spalte += 1; reiheHoehe = Math.max(reiheHoehe, h);
    return pos;
  };
}

export interface AusfuehrErgebnis { erledigt: number; neu: Array<{ id: string; type: string }>; antworten: string[]; abgelehnt: string[] }

/** M566: Den Quelltext prüfen, der von außen kommt — wie die Datei, die ein Nutzer als App auf das Board zieht */
function quelltextPruefen(html: unknown): { html: string } | { grund: string } {
  if (typeof html !== 'string' || !html.trim()) return { grund: 'der Quelltext fehlt ("html": ein vollständiges HTML-Dokument)' };
  if (html.length > HTML_MAX) return { grund: `der Quelltext ist zu lang (${zahl(html.length)} Zeichen, erlaubt sind ${zahl(HTML_MAX)})` };
  if (!/<[a-z!]/i.test(html)) return { grund: 'das ist kein HTML (erwartet wird ein vollständiges HTML-Dokument)' };
  return { html };
}
const appName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 80) : '');
/** Der Name des Anhangs — wie ihn die App aus der Karte bildet (lib/syncFolder.ts anhangKarte) */
const dateiName = (name: string): string => (/\.html?$/i.test(name) ? name : `${name}.html`);
/**
 * Die Kennung einer neuen HTML-App-Karte je Operation. Schreibt inzwischen jemand anderes, führt der Server dieselben
 * Operationen noch einmal auf dem frischen Stand aus (werkzeuge.ts `aendern`) — die Karte behält dann ihre Kennung,
 * und der schon abgelegte Quelltext liegt weiter an ihrem Platz, statt als Waise im Dateispeicher zu bleiben.
 */
const appKennung = new WeakMap<object, string>();

/* ─────────────────────────── Bilder und Dateien (M568) ─────────────────────────── */

/**
 * Je Operation „hochladen": der gelesene und geprüfte Inhalt (oder der Grund der Ablehnung). Gelesen wird VOR dem
 * synchronen Teil von `ausfuehren` (eine Adresse zu holen, dauert) und nur einmal — wiederholt der Server den Zug nach
 * einem gleichzeitigen Schreiben (werkzeuge.ts `aendern`), holt er die Datei kein zweites Mal.
 */
const geprueft = new WeakMap<object, Geprueft>();

/**
 * Aus einem geprüften Inhalt wird eine Karte — genau die, die die App anlegt, wenn ein Mensch die Datei aufs Board
 * zieht (lib/importFiles.ts):
 *   · ein Bild (png, jpeg, gif, webp, svg) bis 400 KB → Bild-Karte, das Bild als data-Adresse im Board (`src`);
 *   · alles andere → Datei-Karte (Name, Größe, Typ), der Inhalt als Anhang (Konto: Dateispeicher `datei-<Kennung>` +
 *     Eintrag in der Umgebung; Sync-Ordner: Beipack) — kleine Dateien zusätzlich im Board (`dataUrl`), damit sie auch
 *     über Teilen-Link und Export mitreisen. Ein großes Bild wird so eine Datei-Karte, die das Bild zeigt (M392).
 */
function hochladen(o: AiOp, b: () => BoardDoc, place: (h: number) => { x: number; y: number }, anhaenge: Map<string, Anhang>, melde: (zeile: string) => void): true | string {
  const st = useBoard.getState();
  const g = geprueft.get(o);
  if (!g) return 'die Quelle fehlt ("text" oder "base64")';
  if ('grund' in g) return g.grund;
  const i = g.inhalt;
  // Upload in zwei Schritten: Die Karte heißt wie der Platz im Dateispeicher — den darf es noch auf keinem Board geben
  if (i.kennung && standHolen().boards.some((x) => x.nodes.some((k) => k.id === i.kennung))) return 'diese Upload-Kennung gehört schon zu einer Karte';
  const breiteWunsch = typeof o.breite === 'number' && Number.isFinite(o.breite) ? Math.max(24, Math.min(2400, Math.round(o.breite))) : undefined;
  const hoeheZu = (w: number) => (i.masse ? Math.max(8, Math.round(w * i.masse.h / i.masse.w)) : undefined);
  const platz = (h: number) => (typeof o.x === 'number' && typeof o.y === 'number' && Number.isFinite(o.x) && Number.isFinite(o.y) ? { x: o.x, y: o.y } : place(h));
  const boardZeichen = JSON.stringify(b()).length;
  const dataUrl = () => `data:${i.mime};base64,${bytesZuB64(i.bytes!)}`;
  const titel = titelSaeubern(o.titel);
  let node: AppNode; let was: string;
  if (i.bild && i.bytes && i.bytes.byteLength <= BILD_EINBETTEN_MAX && boardZeichen + i.bytes.byteLength * 1.34 <= BOARD_EINBETTEN_MAX) {
    const w = breiteWunsch ?? (i.masse ? Math.max(24, Math.min(CARD_WIDTHS.image, i.masse.w)) : CARD_WIDTHS.image);
    const h = hoeheZu(w);
    node = makeImage(platz(h ?? 200), dataUrl(), i.name, null);
    node.width = w;
    // Die Höhe folgt dem Seitenverhältnis des Bildes (die App legt sie beim Laden an, M374) — so stimmt die Lage
    // der nächsten Karten auch, bevor ein Gerät das Bild gezeichnet hat
    if (h) node.height = h;
    was = 'Bild-Karte';
  } else {
    const w = breiteWunsch ?? CARD_WIDTHS.file;
    const h = i.bild ? hoeheZu(w) : undefined;
    const klein = !!i.bytes && i.bytes.byteLength <= DATEI_EINBETTEN_MAX && boardZeichen + i.bytes.byteLength * 1.34 <= BOARD_EINBETTEN_MAX;
    node = makeFile(platz(h ?? 160), { name: i.name, size: i.groesse, mime: i.mime, ...(klein ? { dataUrl: dataUrl() } : {}) });
    node.width = w;
    if (h) node.height = h;
    was = i.bild ? 'Datei-Karte, die das Bild zeigt' : 'Datei-Karte';
  }
  if (titel && titel !== i.name) (node.data as { titel?: string }).titel = titel;
  // dieselbe Kennung bei einer Wiederholung des Zugs (siehe appKennung) — der Anhang liegt dann weiter an seinem Platz
  node.id = i.kennung ?? appKennung.get(o) ?? node.id;
  appKennung.set(o, node.id);
  const von = typeof o.from === 'string' && b().nodes.some((k) => k.id === o.from) ? o.from : '';
  st.addNode(node);
  if (von) st.addLabeledEdge(von, node.id, '');
  if (node.type === 'file') anhaenge.set(node.id, i.liegt !== undefined ? { name: i.name, mime: i.mime, liegt: i.liegt } : { name: i.name, mime: i.mime, bytes: i.bytes! });
  melde(`„${i.name}" (${i.mime}, ${groesseText(i.groesse)}${i.masse ? `, ${i.masse.w}×${i.masse.h}` : ''}) liegt als ${was} [${node.id}] auf dem Board.`);
  return true;
}

/**
 * Zusätzliche Operationen, die es nur hier gibt: Karte verschieben, Größe — und (M566) HTML-App-Karten anlegen und
 * ändern. Die eingebaute KI der App kennt sie nicht (lib/kiPlan.ts): Fremden Code auf ein Board zu legen, hat der
 * Besitzer nur für Programme erlaubt, die er selbst über die Schnittstelle verbunden hat.
 * Rückgabe: true = ausgeführt, Text = abgelehnt mit Grund, undefined = keine dieser Operationen.
 */
function zusatz(o: AiOp, b: () => BoardDoc, place: (h: number) => { x: number; y: number }, anhaenge: Map<string, Anhang>, melde: (zeile: string) => void): true | string | undefined {
  const st = useBoard.getState();
  if (o.op === 'hochladen') return hochladen(o, b, place, anhaenge, melde);   // M568
  // M573: Pixi, Mops/Boxer, Flüssige Schrift — und edit_title für diese drei (lib/kiPlan.ts kennt sie dort nicht)
  if (o.op === 'pixi' || o.op === 'hund' || o.op === 'fluessig' || o.op === 'edit_schmuck' || o.op === 'edit_title') {
    const z = schmuck(o, b, place);
    if (z !== undefined) return z;
  }
  if (o.op === 'htmlapp') {
    const p = quelltextPruefen(o.html);
    if ('grund' in p) return p.grund;
    const name = appName(o.name) || appName(o.title) || 'HTML-App';
    const node = makeHtmlApp(place(440), { name, size: p.html.length });
    // `fassung`: Kennzeichen des Quelltexts an der Karte. Der Quelltext selbst steht nicht in der Karte — ohne dieses
    // Feld sähe der Abgleich der App nach einer gleich langen Änderung eine unveränderte Karte (Zeitstempel zählen
    // dort nicht, lib/abgleichZeiten.ts) und nähme den mitgereisten neuen Quelltext nicht in seine Ablage.
    (node.data as HtmlDaten).fassung = stempel(p.html);
    node.id = appKennung.get(o) ?? node.id;
    appKennung.set(o, node.id);
    const von = typeof o.from === 'string' && b().nodes.some((k) => k.id === o.from) ? o.from : '';
    st.addNode(node);
    if (von) st.addLabeledEdge(von, node.id, '');
    anhaenge.set(node.id, { name: dateiName(name), mime: 'text/html', text: p.html });
    return true;
  }
  if (o.op === 'edit_htmlapp') {
    const n = (b().nodes as AppNode[]).find((k) => k.id === o.id);
    if (!n || n.type !== 'htmlapp') return 'keine HTML-App-Karte mit dieser Kennung';
    const d = htmlDaten(n);
    if (d.live) return 'diese Karte bettet eine Internet-Adresse live ein – ihr Quelltext liegt nicht in PixiNotes';
    const name = appName(o.name);
    if (o.html === undefined && !name) return '"html" (neuer Quelltext) oder "name" angeben';
    const patch: Record<string, unknown> = {};
    if (name) patch.name = name;
    if (o.html !== undefined) {
      // Der Entwurf einer Präsentation liegt im Speicherstand der Karte, nicht im Quelltext — ihn zu ersetzen, änderte nichts
      if (d.vorlage) return 'Präsentationen (Vibe Studio) lassen sich nur in der App bearbeiten';
      const p = quelltextPruefen(o.html);
      if ('grund' in p) return p.grund;
      patch.size = p.html.length;
      patch.fassung = stempel(p.html);
      anhaenge.set(n.id, { name: dateiName(name || d.name || 'HTML-App'), mime: 'text/html', text: p.html });
    }
    st.updateNodeData(n.id, patch);
    return true;
  }
  if (o.op === 'move') {
    const n = (b().nodes as AppNode[]).find((k) => k.id === o.id);
    if (!n || typeof o.x !== 'number' || typeof o.y !== 'number') return 'ungültig (id/x/y prüfen)';
    useBoard.setState({ boards: st.boards.map((x) => (x.id === st.activeId ? { ...x, nodes: x.nodes.map((k) => (k.id === n.id ? { ...k, position: { x: o.x as number, y: o.y as number } } : k)) } : x)) });
    return true;
  }
  if (o.op === 'resize') {
    const n = (b().nodes as AppNode[]).find((k) => k.id === o.id);
    if (!n || typeof o.width !== 'number' || typeof o.height !== 'number') return 'ungültig (id/width/height prüfen)';
    st.resizeNode(n.id, Math.max(80, Math.min(2400, o.width as number)), Math.max(60, Math.min(2400, o.height as number)));
    return true;
  }
  return undefined;
}

/**
 * `anhaenge` (M566): Quelltexte neuer oder geänderter HTML-App-Karten — die Ablage legt sie mit dem Stand ab.
 * `hilfen` (M568): womit eine Operation „hochladen" ihre Quelle liest (Adresse holen, Pfad, Upload prüfen) — ohne
 * sie gehen nur die Quellen, die das Modell selbst schreibt (Text, Base64).
 */
export async function ausfuehren(stand: Stand, boardId: string, ops: AiOp[], hilfen: Hilfen = {}): Promise<{ stand: Stand; ergebnis: AusfuehrErgebnis; anhaenge: Map<string, Anhang> }> {
  // M565: Erst alles, was warten muss — DANN der Stand in den gemeinsamen Speicher (storeShim) und ohne Pause bis
  // zum Ende. Der Server für draußen bedient mehrere Nutzer im selben Prozess; läge zwischen Setzen und Lesen ein
  // `await`, könnte die Anfrage eines anderen Nutzers den Stand dazwischen austauschen.
  const bloecke = await km.kiVorbereiten(ops as km.KiOp[], mdAsync);
  // M568: Quellen lesen und prüfen (kann dauern: eine Adresse holen) — auch das VOR dem gemeinsamen Speicher
  for (const o of ops) if (o && o.op === 'hochladen' && !geprueft.has(o)) geprueft.set(o, await quelleLesen(o, hilfen));
  standSetzen({ ...stand, activeId: boardId });
  const board = () => standHolen().boards.find((x) => x.id === boardId)!;
  const vorher = new Set(board().nodes.map((n) => n.id));
  const place = platzierer(board());
  const ergebnis: AusfuehrErgebnis = { erledigt: 0, neu: [], antworten: [], abgelehnt: [] };
  const anhaenge = new Map<string, Anhang>();
  // Einzeln ausführen: So kennt jede Operation die Karten, die die vorigen angelegt haben, und eine abgelehnte
  // Operation lässt sich genau benennen
  for (const o of ops) {
    if (!o || typeof o.op !== 'string') { ergebnis.abgelehnt.push(JSON.stringify(o).slice(0, 120)); continue; }
    const z = zusatz(o, board, place, anhaenge, (zeile) => ergebnis.antworten.push(zeile));
    if (z !== undefined) { if (z === true) ergebnis.erledigt += 1; else ergebnis.abgelehnt.push(`${o.op}${typeof o.id === 'string' ? ` (${o.id})` : ''}: ${z}`); continue; }
    const known = new Map((board().nodes as AppNode[]).map((n) => [n.id, n]));
    const preBlocks = new Map<AiOp, unknown[]>();
    if (o.op === 'note') {
      const md = [typeof o.title === 'string' && o.title.trim() ? `### ${o.title.trim()}` : '', typeof o.text === 'string' ? o.text : ''].filter(Boolean).join('\n\n');
      if (md) preBlocks.set(o, markdownZuBloecken(md));
    } else if (o.op === 'edit_note' && typeof o.text === 'string' && o.text.trim()) {
      preBlocks.set(o, markdownZuBloecken(o.text));
    }
    const r = planAusfuehren([o], preBlocks, known, useBoard.getState() as never, place, { km, bloecke });
    ergebnis.erledigt += r.done;
    ergebnis.antworten.push(...r.antworten);
    if (!r.done && o.op !== 'answer') ergebnis.abgelehnt.push(`${o.op}${o.id ? ` (${o.id})` : ''}: nicht ausgeführt – Kennungen und Pflichtfelder prüfen`);
  }
  for (const n of board().nodes as AppNode[]) if (!vorher.has(n.id)) ergebnis.neu.push({ id: n.id, type: n.type ?? '?' });
  // M566: Eine Karte, die im selben Zug wieder gelöscht wurde, braucht keinen Quelltext
  const noch = new Set(board().nodes.map((n) => n.id));
  for (const id of [...anhaenge.keys()]) if (!noch.has(id)) anhaenge.delete(id);
  const z = standHolen();
  // M565: nichts von diesem Nutzer im gemeinsamen Speicher liegen lassen
  standSetzen({ boards: [], spaces: [], activeId: '' });
  return { stand: { boards: z.boards, spaces: z.spaces, activeId: stand.activeId || boardId }, ergebnis, anhaenge };
}

/* ─────────────────────────── Aufräumen (M565) ─────────────────────────── */

/**
 * Die Arten des Aufräumens — dieselben wie im Menü „Anordnen" der App (lib/anordnen.ts rechnet, hier wird nur gewählt).
 * Bewusst nicht dabei: Stapeln (überdeckt mit Absicht), Kreis-Bündel und Quadrant (legt Rahmen an).
 */
export const AUFRAEUM_ARTEN = {
  fluss: { mode: 'flow', text: 'Fluss von links nach rechts' },
  fluss_senkrecht: { mode: 'flowV', text: 'Fluss von oben nach unten' },
  raster: { mode: 'grid', text: 'Raster nach Modulart' },
  kompakt: { mode: 'compact', text: 'kompakt gepackt' },
  bahnen: { mode: 'lanes', text: 'Bahnen je Person' },
  zeitstrahl: { mode: 'timeline', text: 'Zeitstrahl nach Fristen' },
} as const satisfies Record<string, { mode: ArrangeMode; text: string }>;
export type AufraeumArt = keyof typeof AUFRAEUM_ARTEN;

const zeichen = (x: unknown): number => (typeof x === 'string' ? x.length : Array.isArray(x) ? x.reduce((s: number, y) => s + zeichen((y as { text?: unknown })?.text ?? y), 0) : 0);

/**
 * Wie groß eine Karte ist. Der Server zeichnet nichts: Die gemessene Größe (`measured`) kennt nur die App, und im
 * Konto liegt sie nicht. Fehlt eine feste Höhe, wird sie aus dem Inhalt geschätzt — eher zu groß als zu klein, damit
 * nach dem Aufräumen in der App nichts übereinander liegt.
 */
export function kartenGroesse(n: AppNode): { w: number; h: number } {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const w = (typeof n.width === 'number' ? n.width : undefined) ?? n.measured?.width ?? (CARD_WIDTHS as Record<string, number>)[n.type ?? ''] ?? 300;
  const fest = (typeof n.height === 'number' ? n.height : undefined) ?? n.measured?.height;
  if (fest) return { w, h: fest };
  const liste = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  let h: number;
  switch (n.type) {
    case 'note': {
      const jeZeile = Math.max(14, Math.floor((w - 36) / 7.2));
      h = 44;
      for (const b of liste(d.blocks) as Array<{ type?: string; content?: unknown; children?: unknown[] }>) {
        const zeilen = Math.max(1, Math.ceil(zeichen(b.content) / jeZeile));
        h += zeilen * (b.type === 'heading' ? 34 : 25) + 6 + liste(b.children).length * 28;
      }
      h = Math.max(120, h);
      break;
    }
    case 'kanban': {
      const proSpalte = new Map<string, number>();
      for (const it of liste(d.items) as Array<{ column?: string; col?: string; status?: string }>) { const k = String(it.column ?? it.col ?? it.status ?? ''); proSpalte.set(k, (proSpalte.get(k) ?? 0) + 1); }
      h = 150 + Math.max(1, ...proSpalte.values()) * 92;
      break;
    }
    case 'sheet': {
      const zeilenNr = Object.keys((d.cells as Record<string, string>) ?? {}).map((a) => Number(a.replace(/\D+/g, '')) || 0);
      h = 130 + Math.max(4, typeof d.rows === 'number' ? d.rows : 0, ...zeilenNr) * 30;
      break;
    }
    case 'gantt': h = 170 + liste(d.rows).length * 38; break;
    case 'minutes': h = 300 + liste(d.entries).length * 260; break;
    case 'bubbles': h = 320 + Math.ceil(Object.keys((d.ideen as object) ?? {}).length / 3) * 70; break;
    case 'week': h = 560; break;
    case 'time': h = 440; break;
    case 'mermaid': h = 340; break;
    case 'kontakt': h = 320; break;
    case 'shape': h = 100; break;
    case 'calendar': h = 420; break;
    default: h = 300;
  }
  return { w, h: Math.min(2400, Math.round(h)) };
}

/** Wie viele Paare sichtbarer Karten liegen übereinander? Rahmen zählen nicht (sie umschließen ihre Karten mit Absicht). */
export function ueberlappungen(nodes: AppNode[]): number {
  const k = nodes.filter((n) => !n.archived && n.type !== 'frame').map((n) => ({ x: n.position.x, y: n.position.y, ...kartenGroesse(n) }));
  let zahl = 0;
  for (let i = 0; i < k.length; i += 1) for (let j = i + 1; j < k.length; j += 1) {
    const a = k[i]; const b = k[j];
    if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) zahl += 1;
  }
  return zahl;
}

export interface AufraeumErgebnis { bewegt: number; karten: number; vorher: number; nachher: number; art: AufraeumArt; text: string }

/**
 * Ein Board aufräumen: Karten ohne Überdeckung neu legen — Verbundenes als Ablauf, der Rest nach Art in Rastern,
 * Rahmen samt Inhalt als ein Stück (dieselbe Rechnung wie „Anordnen" in der App). Inhalt, Größe und Pfeile bleiben,
 * archivierte Karten bleiben liegen. Rührt den gemeinsamen Speicher nicht an (rein rechnend).
 */
export function aufraeumen(stand: Stand, boardId: string, art: AufraeumArt = 'fluss'): { stand: Stand; ergebnis: AufraeumErgebnis } {
  const b = stand.boards.find((x) => x.id === boardId)!;
  const wahl = AUFRAEUM_ARTEN[art] ?? AUFRAEUM_ARTEN.fluss;
  const alle = b.nodes as AppNode[];
  const sichtbar = alle.filter((n) => !n.archived);
  // Die Rechnung liest die gemessene Größe — hier steht an ihrer Stelle die geschätzte
  const mitGroesse = sichtbar.map((n) => { const g = kartenGroesse(n); return { ...n, measured: { width: g.w, height: g.h } } as AppNode; });
  const ziele = new Map(computeArrangement(mitGroesse, b.edges as never, wahl.mode).map(([id, x, y]) => [id, { x: Math.round(x), y: Math.round(y) }]));
  let bewegt = 0;
  const nodes = alle.map((n) => {
    const z = ziele.get(n.id);
    if (!z || (Math.round(n.position.x) === z.x && Math.round(n.position.y) === z.y)) return n;
    bewegt += 1;
    return { ...n, position: z } as AppNode;
  });
  const neu: BoardDoc = { ...b, nodes };
  return {
    stand: { ...stand, boards: stand.boards.map((x) => (x.id === boardId ? neu : x)) },
    ergebnis: { bewegt, karten: sichtbar.length, vorher: ueberlappungen(alle), nachher: ueberlappungen(nodes), art, text: wahl.text },
  };
}

/** Die Operations-Sprache — für die Beschreibung des Werkzeugs */
export function opsBeschreibung(): string {
  return `${GRUND_OPS}\n${km.kiOpsText(ALLE_MODULE)}\n{"op":"move","id":"<Karten-id>","x":0,"y":0} (Karte an eine Stelle der Leinwand legen; x nach rechts, y nach unten)\n{"op":"resize","id":"<Karten-id>","width":400,"height":300} (Größe einer Karte)`
    // M566
    + `\n{"op":"htmlapp","name":"...","html":"<!doctype html>… ein VOLLSTÄNDIGES HTML-Dokument in einer Datei, CSS und Skripte eingebettet","from":"<optional>"} (HTML-App-Karte für Animationen, Canvas und kleine interaktive Werkzeuge; läuft abgeschottet in einem Rahmen; höchstens ${HTML_MAX} Zeichen; Karte 560×440, anders mit resize)`
    + '\n{"op":"edit_htmlapp","id":"<HTML-App-id>","html":"KOMPLETTER neuer Quelltext","name":"<optional: neuer Name>"} (Quelltext und/oder Name einer HTML-App ersetzen; den jetzigen Quelltext liefert pixinotes_board_lesen, bei langen Apps mit "karte")'
    // M568
    // M573
    + `\n{"op":"pixi","name":"<optional>","farbe":"<optional: standard, ${PIXI_FARB_WORTE}>","schlafen":true,"from":"<optional>"} (Maskottchen Pixi: eine kleine lebendige Figur, reiner Schmuck – blinzelt, schaut dem Zeiger nach; "schlafen":false = bleibt immer wach)`
    + '\n{"op":"hund","rasse":"mops|boxer","name":"<optional>","schlafen":true,"from":"<optional>"} (ein Hund als Schmuck – Mops oder Boxer; läuft, sitzt, lässt sich streicheln)'
    + `\n{"op":"fluessig","text":"Hallo","zaeh":"fluessig|mittel|zaeh","farbe":"schrift|akzent","lebendig":false,"from":"<optional>"} (Flüssige Schrift: ein kurzer Text bis ${FLUESSIG_MAX} Zeichen als Flüssigkeit, eine Schmuck-Überschrift; "lebendig":true = Tropfen fallen)`
    + '\n{"op":"edit_schmuck","id":"<Pixi-, Hunde- oder Flüssige-Schrift-id>","name":"...","schlafen":true,"farbe":"...","text":"...","zaeh":"...","lebendig":false} (Schmuck-Karte einstellen – nur die genannten Felder ändern sich; "name":"" nimmt den Namen weg; "name"/"schlafen" für Pixi und Hund, "farbe" für Pixi und Flüssige Schrift, "text"/"zaeh"/"lebendig" für Flüssige Schrift. Diese vier Operationen sind Zierde: NUR setzen, wenn der Nutzer es möchte, nie von dir aus)'
    + `\n{"op":"hochladen","name":"skizze.svg","text":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 400 300\\">…</svg>","titel":"<optional>","breite":480,"from":"<optional>"} (Bild oder Datei als Karte: "text" = Inhalt, den du selbst schreibst – ein SVG wird ein Bild, CSV/JSON/Text eine Datei-Karte, bis ${TEXT_MAX} Zeichen; statt "text" auch "base64" für kleine Binärdateien bis ${groesseText(BASE64_MAX)}; die Endung des Namens bestimmt die Art; SVG ohne Skript und ohne Verweise ins Netz. Adressen und große Dateien: Werkzeug pixinotes_hochladen)`;
}
