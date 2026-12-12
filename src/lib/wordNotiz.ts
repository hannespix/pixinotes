// M569: Notiz mit Word-Anbindung — prüfen, umwandeln, herunterladen, zurückholen (nachgeladen).
//
// Anlass: „Lassen sich Word-Dateien so einbinden, dass man sie bearbeiten kann, statt sie nur anzusehen?" PixiNotes
// hat einen eigenen Editor — die Notiz. Eine Word-Datei wird deshalb zur Notiz, und aus der Notiz entsteht jederzeit
// wieder eine Word-Datei. Drei Festlegungen, jede aus einem Risiko heraus:
//
//  1. DAS ORIGINAL BLEIBT. Die Karte behält ihre Kennung, und die Datei bleibt unter dieser Kennung in der Geräte-Ablage
//     liegen (dort, wo auch die Datei-Karte sie hält) — mit ihr reist sie über Konto, Ordner, Sicherung und Link.
//     „Original wiederherstellen" macht aus der Notiz wieder die Datei-Karte; nichts ist überschrieben.
//  2. ERST PRÜFEN, DANN ÄNDERN. Vor dem ersten Bearbeiten liest PixiNotes die Datei und sagt, was eine Notiz nicht
//     tragen kann (Kopfzeilen, Fußnoten, Kommentare …). Ist da nichts, geht es ohne Frage los; sonst steht die Liste
//     auf der Karte, und erst „Trotzdem bearbeiten" wandelt um.
//  3. DIE AKTUELLE DATEI WIRD ERRECHNET, NICHT GESPEICHERT. Aus denselben Blöcken entstehen auf jedem Gerät dieselben
//     Bytes (wordSchreiben.ts). Was sich errechnen lässt, muss nicht reisen — also gibt es nichts Abgeleitetes, das
//     ein Gerät hochlädt und ein anderes für eine Änderung hält (der Kreisel, vor dem M524 warnt).
import { loadFile, saveFile } from './fileStore';
import { dataUrlZuBlob, triggerDownload } from './download';
import { kontoDateiHolen } from './syncStart';
import { canEmbed } from './nodes';
import { einbettenBereit } from './einbetten';
import { noteTitle } from './notiz';
import { notizEditoren } from './notizEditoren';
import { wordVon, WORD_FRAGE, WORD_MIME } from './wordBezug';
import { selectActiveBoard, useBoard } from '../store';
import type { AppNode, FileData, WordBezug } from '../types';

export interface WordPruefung { blocks: unknown[]; verluste: string[]; layout: NonNullable<WordBezug['layout']> }

const karte = (id: string): AppNode | undefined => selectActiveBoard(useBoard.getState())?.nodes.find((n) => n.id === id);
const showToast = (text: string, ms = 6000): void => useBoard.getState().showToast(text, false, ms);

/** Das Original einer Karte: Geräte-Ablage → eingebettet (Datei-Karte) → PixiNotes-Konto */
async function originalHolen(id: string, dataUrl?: unknown): Promise<Blob | null> {
  const lokal = await loadFile(id).catch(() => undefined);
  if (lokal) return lokal;
  if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) { const b = dataUrlZuBlob(dataUrl); if (b) return b; }
  try {
    const b = await kontoDateiHolen(id);
    if (b) await saveFile(id, b).catch(() => {});
    return b;
  } catch { return null; }
}

const ohneBilder = (bloecke: unknown[]): { bloecke: unknown[]; zahl: number } => {
  let zahl = 0;
  const lauf = (l: unknown[]): unknown[] => l.filter((b) => { if ((b as { type?: string })?.type === 'image') { zahl += 1; return false; } return true; })
    .map((b) => { const k = (b as { children?: unknown[] }).children; return Array.isArray(k) && k.length ? { ...(b as object), children: lauf(k) } : b; });
  return { bloecke: lauf(bloecke), zahl };
};

/** Die Datei lesen und sagen, was aus ihr wird — ändert nichts */
export async function wordPruefen(id: string): Promise<WordPruefung | null> {
  const n = karte(id);
  if (!n || n.type !== 'file') return null;
  const blob = await originalHolen(id, (n.data as FileData).dataUrl);
  if (!blob) return null;
  const { wordLesen } = await import('./wordLesen');
  const g = await wordLesen(await blob.arrayBuffer());
  let blocks: unknown[] = g.blocks;
  const verluste = g.verluste.map((v) => (v.zahl ? `${v.art}:${v.zahl}` : v.art));
  // Bilder stehen als Daten im Text der Notiz. Passen sie nicht mehr in den Stand, bleiben sie weg — und das steht in der Liste
  if (g.bildZeichen > 0) await einbettenBereit();   // M576
  if (g.bildZeichen > 0 && !canEmbed(JSON.stringify(blocks).length)) {
    const o = ohneBilder(blocks);
    blocks = o.bloecke;
    if (o.zahl) verluste.push(`bildergross:${o.zahl}`);
  }
  // Stift-Striche auf den Seiten der Datei-Karte: In der Notiz gibt es keine Seiten — sie bleiben am Original
  const striche = (selectActiveBoard(useBoard.getState())?.drawings ?? []).filter((d) => d.anchor === id && d.seite != null).length;
  if (striche) verluste.push(`anmerkungen:${striche}`);
  return { blocks, verluste, layout: g.layout };
}

/* ---------- Die Frage auf der Karte ---------- */
const fragen = new Map<string, WordPruefung | 'laeuft'>();
const melde = (id: string): void => { window.dispatchEvent(new CustomEvent(WORD_FRAGE, { detail: { id } })); };
export const wordFrage = (id: string): WordPruefung | 'laeuft' | undefined => fragen.get(id);
export function wordFrageSchliessen(id: string): void { if (fragen.delete(id)) melde(id); }

/** Datei-Karte → Notiz, an Ort und Stelle. EIN Rückgängig-Schritt; das Original bleibt in der Ablage. */
export async function wordUmwandeln(id: string, p: WordPruefung): Promise<boolean> {
  const n = karte(id);
  if (!n || n.type !== 'file') return false;
  const d = n.data as FileData;
  // Das Original muss in der Ablage liegen, BEVOR die Karte aufhört, es eingebettet zu tragen
  if (!(await loadFile(id).catch(() => undefined))) {
    const blob = await originalHolen(id, d.dataUrl);
    if (!blob) return false;
    await saveFile(id, blob);
  }
  const ok = useBoard.getState().karteErsetzen(id, (alt) => {
    if (alt.type !== 'file') return null;
    const a = alt.data as FileData;
    const { height: _h, measured: _m, ...rest } = alt as AppNode & { measured?: unknown };
    const word: WordBezug = { name: a.name, size: a.size, ...(a.mime ? { mime: a.mime } : {}), ...(p.verluste.length ? { verluste: p.verluste } : {}), layout: p.layout, ...(a.ref ? { ref: a.ref } : {}), ...(a.titel ? { titel: a.titel } : {}) };
    return {
      ...rest, type: 'note', width: Math.max(420, Math.min(640, (alt.width as number | undefined) ?? 420)),
      data: { color: 'white', blocks: p.blocks, word, ...(a.von !== undefined ? { von: a.von } : {}) },
    } as AppNode;
  });
  fragen.delete(id);
  melde(id);
  return ok;
}

/**
 * „Bearbeiten" an einer Word-Datei: prüfen; ohne Verluste gleich umwandeln, sonst die Frage auf der Karte zeigen.
 * `fertig` = ist jetzt eine Notiz, `frage` = die Karte fragt, `fehler` = ging nicht (Hinweis ist gezeigt).
 */
export async function wordBearbeitenStarten(id: string): Promise<'fertig' | 'frage' | 'fehler'> {
  if (fragen.get(id) === 'laeuft') return 'frage';
  fragen.set(id, 'laeuft');
  melde(id);
  let p: WordPruefung | null = null;
  try { p = await wordPruefen(id); } catch (e) { console.warn('[word] Datei nicht lesbar:', e); p = null; }
  if (!p) {
    fragen.delete(id); melde(id);
    showToast('Die Word-Datei ließ sich nicht lesen – liegt ihr Inhalt auf diesem Gerät?');
    return 'fehler';
  }
  if (p.verluste.length) { fragen.set(id, p); melde(id); return 'frage'; }
  const ok = await wordUmwandeln(id, p);
  if (!ok) { showToast('Die Karte ließ sich nicht umwandeln.'); return 'fehler'; }
  return 'fertig';
}

/** „Trotzdem bearbeiten" */
export async function wordTrotzdem(id: string): Promise<boolean> {
  const p = fragen.get(id);
  if (!p || p === 'laeuft') return false;
  const ok = await wordUmwandeln(id, p);
  if (!ok) showToast('Die Karte ließ sich nicht umwandeln.');
  return ok;
}

/* ---------- Die aktuelle Fassung ---------- */
const mitEndung = (name: string): string => (/\.docx$/i.test(name) ? name : `${name.replace(/\.[a-z0-9]{1,5}$/i, '')}.docx`);
/** Der Text der Notiz, wie er JETZT ist: aus dem offenen Editor (er ist dem Speicher ein paar Tastendrücke voraus), sonst aus dem Stand */
function bloeckeJetzt(id: string): unknown[] {
  const e = notizEditoren.get(id) as { document?: unknown[] } | undefined;
  if (e && Array.isArray(e.document)) return e.document;
  return ((karte(id)?.data as { blocks?: unknown[] } | undefined)?.blocks) ?? [];
}

/** Die aktuelle Word-Datei einer Notiz (mit oder ohne Word-Bezug) — errechnet, nie gespeichert */
export async function wordAktuell(id: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const n = karte(id);
  if (!n || n.type !== 'note') return null;
  const w = wordVon(n);
  const bloecke = bloeckeJetzt(id);
  const { docxAusBloecken } = await import('./wordSchreiben');
  const bytes = await docxAusBloecken(bloecke, w?.layout ?? {});
  const titel = noteTitle(bloecke, 'Notiz').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'Notiz';
  return { name: mitEndung(w?.name ?? titel), bytes };
}

function hinaus(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  triggerDownload(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Die Notiz als Word-Datei herunterladen — bei einer Word-Notiz unter dem Namen ihrer Datei */
export async function wordHerunterladen(id: string): Promise<boolean> {
  try {
    const a = await wordAktuell(id);
    if (!a) return false;
    hinaus(new Blob([a.bytes], { type: WORD_MIME }), a.name);
    return true;
  } catch {
    showToast('Die Word-Datei ließ sich nicht erzeugen.');
    return false;
  }
}

/* ---------- Das Original ---------- */
/** Die unveränderte Datei, aus der die Notiz entstand */
export async function originalHerunterladen(id: string): Promise<boolean> {
  const w = wordVon(karte(id));
  if (!w) return false;
  const blob = await originalHolen(id);
  if (!blob) { showToast('Das Original liegt nicht auf diesem Gerät – es kommt mit dem Abgleich vom Gerät, das die Datei eingefügt hat.', 9000); return false; }
  const punkt = w.name.lastIndexOf('.');
  hinaus(blob, punkt > 0 ? `${w.name.slice(0, punkt)} (Original)${w.name.slice(punkt)}` : `${w.name} (Original)`);
  return true;
}

/** Notiz → wieder die Datei-Karte mit dem Original. EIN Rückgängig-Schritt holt die bearbeitete Fassung zurück. */
export async function originalWiederherstellen(id: string): Promise<boolean> {
  const w = wordVon(karte(id));
  if (!w) return false;
  const blob = await originalHolen(id);
  if (!blob) { showToast('Das Original liegt nicht auf diesem Gerät – wiederherstellen geht dort, wo die Datei eingefügt wurde.', 9000); return false; }
  const ok = useBoard.getState().karteErsetzen(id, (alt) => {
    const b = wordVon(alt);
    if (!b) return null;
    const a = alt.data as { von?: string };
    const { height: _h, measured: _m, ...rest } = alt as AppNode & { measured?: unknown };
    return {
      ...rest, type: 'file',
      data: { name: b.name, size: blob.size || b.size, ...(b.mime ? { mime: b.mime } : {}), lokal: true, ...(b.ref ? { ref: b.ref } : {}), ...(b.titel ? { titel: b.titel } : {}), ...(a.von !== undefined ? { von: a.von } : {}) },
    } as AppNode;
  });
  if (ok) showToast('Original wiederhergestellt – Rückgängig (Strg+Z) holt die bearbeitete Fassung zurück.', 7000);
  return ok;
}
