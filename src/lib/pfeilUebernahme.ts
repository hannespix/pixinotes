// M577: Daten über einen Pfeil übernehmen — ein kleiner allgemeiner Mechanismus, erster Fall Notiz → Kontakt.
//
// Wunsch: „Wenn in einer Notiz Kontaktdaten zu finden sind, soll man diese mit einem Pfeil zu einer Kontaktkarte
// verbinden und daraus sollen dann die Kontaktdaten in die Contact Card extrahiert werden." Langfristig sollen alle
// sinnvollen Pfeile zwischen Modulen Daten tragen — darum eine Tabelle statt eines Sonderfalls:
//
//   EINTRAEGE: Quelle-Art × Ziel-Art → Leser (liest Kandidaten aus der Quelle) — ZIELE: Ziel-Art → Übernahme
//
// Gemeinsam für alle Einträge (hier, nicht im Eintrag):
//   · Nur eigene Handlung: ausgelöst allein von store/kanten.ts `onConnect` (der Nutzer zieht einen Pfeil) und vom
//     Menüpunkt „Aus verbundener … übernehmen". Pfeile aus Abgleich, Live-Team, Rückgängig/Wiederholen, Import,
//     MCP und KI-Plänen laufen nie über `onConnect` — sie lösen nichts aus. Ein nur lesbares Board ebenfalls nicht.
//   · Mehrere Kandidaten (zwei Personen in einer Notiz): das Ziel wählt den passenden; ist das nicht eindeutig,
//     bietet es die Wahl an — nie mischen.
//   · Nichts überschreiben: das Ziel füllt Leeres und macht aus Abweichendem Vorschläge.
//   · Rückgängig: Der Pfeil ist ein Schritt, die Übernahme ein zweiter. Ein Strg+Z (oder „Rückgängig" im Hinweis)
//     nimmt nur die Übernahme, der Pfeil bleibt — wie bei der Visitenkarte (M575: Bild bleibt, Felder gehen).
//     Wer den Pfeil wollte, aber nicht die Daten (falsche Person), hat so beides in der Hand.
//   · Nichts gefunden: ein ruhiger Hinweis, kein Fehler; der Pfeil bleibt.
//
// KI (noch nicht gebaut, Schnittstelle steht): Ein Eintrag kann neben dem Leser auf dem Gerät einen `ki`-Leser tragen.
// Er läuft nie von selbst, sondern nur über einen eigenen Menüpunkt NACH einer Rückfrage, die `dienst()` nennt
// („… gehen an OpenAI") — wie M575 „Mit KI genauer lesen". Seine Kandidaten laufen durch dieselbe Wahl und Übernahme.
import { useBoard, type BoardDoc } from '../store';
import type { AppNode, EmailData } from '../types';
import { blocksToText } from './serialize';
import { kontakteInText } from './kontaktAusText';
import { pfeilUebernahmePaar, verbundeneQuellArten, QUELLE_NAME } from './pfeilUebernahmeArten';
import { kontaktZiel } from './kontaktUebernahme';
import { zahlWort } from './sprache';

/** Ein möglicher Datensatz aus der Quelle (z. B. eine Person aus der Notiz) */
export interface PfeilKandidat {
  /** Kurz für die Auswahl („Anna Berg") */
  label: string;
  /** Zusatz für die Auswahl („Leiterin Einkauf · Beispiel Bau GmbH") */
  unter?: string;
  /** Die gelesenen Felder — ihre Form kennt das Ziel (Kontakt: Partial<KontaktData>) */
  felder: unknown;
}

/** Liest Kandidaten aus einer Quelle. `art: 'geraet'` läuft auf dem Gerät, ohne Netz und ohne Rückfrage */
export interface PfeilLeser {
  art: 'geraet' | 'ki';
  /** Nur bei `art: 'ki'`: wem die Daten geschickt werden — steht in der Rückfrage vor dem Senden */
  dienst?: () => string;
  lesen: (quelle: AppNode, ziel: AppNode, boardId: string) => Promise<PfeilKandidat[]>;
  /** Hinweis, wenn nichts gefunden wurde (Vorgabe: „In der Notiz stehen keine Kontaktdaten") */
  leer?: (quelle: AppNode) => string;
}

/** Ein Eintrag der Tabelle: aus welcher Kartenart in welche, womit gelesen wird */
export interface PfeilEintrag {
  quelle: string;
  ziel: string;
  leser: PfeilLeser;
  /** Später: Leser über die eingerichtete KI — nie automatisch, nur nach Rückfrage (siehe oben) */
  ki?: PfeilLeser;
}

/** Wie ein Ziel Kandidaten annimmt — einmal je Ziel-Art, gilt für alle Quellen */
export interface PfeilZiel {
  art: string;
  /** Zu welchem Kandidaten gehört das Ziel? Index, oder 'frage' (Wahl anbieten) */
  waehlen: (ziel: AppNode, kandidaten: PfeilKandidat[]) => number | 'frage';
  /** Übernehmen: Leeres füllen (ein Schritt im Verlauf), Abweichendes als Vorschlag. `aus` = „der Notiz" */
  uebernehmen: (boardId: string, zielId: string, k: PfeilKandidat, aus: string) => { text: string; geaendert: boolean };
  /** Mehrere Kandidaten zur Wahl stellen (die Antwort kommt über `wahlTreffen`) */
  wahlAnbieten: (zielId: string, titel: string, kandidaten: PfeilKandidat[]) => void;
  /** Ein laufender Vorgang (die Quelle wird gelesen) — Anzeige am Ziel */
  liest: (zielId: string, an: boolean) => void;
  /** Was das Ziel „Kontaktdaten" nennt — für den Hinweis, wenn nichts gefunden wurde */
  datenWort: string;
}

/* ───────────── Leser ───────────── */

const textLeser = (text: (n: AppNode) => string | Promise<string>): PfeilLeser['lesen'] => async (q) => kontakteInText(await text(q));

const notizLeser: PfeilLeser = { art: 'geraet', lesen: textLeser((n) => blocksToText(n.data.blocks as unknown[] | undefined)) };

/** Mail: Kopf und Signatur (M457) — ein Absender, also ein Kandidat */
const mailLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => {
    const { signaturLesen } = await import('./kontaktAusMail');
    const { signatur: _s, ...felder } = signaturLesen(q.data as unknown as EmailData);
    const hat = !!(felder.name || felder.emails?.length || felder.telefone?.length);
    return hat ? [{ label: felder.name || felder.emails?.[0] || 'Absender', unter: [felder.funktion, felder.firma].filter(Boolean).join(' · ') || undefined, felder }] : [];
  },
  leer: () => 'In der E-Mail stehen keine Absender-Angaben, die sich übernehmen ließen – der Pfeil bleibt.',
};

/** Bild: der erkannte Text (M452); fehlt er, wird er jetzt auf dem Gerät erkannt */
const bildLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q, _z, boardId) => {
    let text = typeof q.data.ocrText === 'string' ? q.data.ocrText : '';
    if (!text) {
      const { bildTextJetzt } = await import('./textInBildern');
      text = (await bildTextJetzt(boardId, q.id)) ?? '';
    }
    return kontakteInText(text);
  },
  leer: () => 'Im Bild steht kein Text, aus dem sich Kontaktdaten lesen ließen – der Pfeil bleibt. Für Visitenkarten: das Bild auf die Kontakt-Karte ziehen.',
};

/** Die Tabelle. Neue Paare auch in lib/pfeilUebernahmeArten.ts eintragen (der Store lädt nur für diese nach). */
export const EINTRAEGE: PfeilEintrag[] = [
  { quelle: 'note', ziel: 'kontakt', leser: notizLeser },
  { quelle: 'email', ziel: 'kontakt', leser: mailLeser },
  { quelle: 'image', ziel: 'kontakt', leser: bildLeser },
];
export const ZIELE: Record<string, PfeilZiel> = { kontakt: kontaktZiel };

/* ───────────── Ablauf ───────────── */

const toast = (t: string, undo?: 'schritt', ms?: number) => useBoard.getState().showToast(t, undo, ms);
const board = (boardId: string): BoardDoc | undefined => useBoard.getState().boards.find((b) => b.id === boardId);
const eintrag = (q?: string, z?: string) => EINTRAEGE.find((e) => e.quelle === q && e.ziel === z);
const dativ = (art: string) => QUELLE_NAME[art]?.dativ ?? 'der Karte';

/** Offene Wahl je Ziel (nur auf diesem Gerät, bis gewählt oder verworfen) */
const offeneWahl = new Map<string, { boardId: string; kandidaten: Array<PfeilKandidat & { aus: string }> }>();

async function uebernahme(boardId: string, zielId: string, quellIds: string[], anlass: 'pfeil' | 'menue'): Promise<void> {
  const b = board(boardId);
  const z = b?.nodes.find((n) => n.id === zielId);
  if (!b || !z || b.geteiltRolle === 'lesen') return;
  const ziel = ZIELE[z.type ?? ''];
  if (!ziel) return;
  const quellen = quellIds.map((id) => b.nodes.find((n) => n.id === id)).filter((n): n is AppNode => !!n && !!eintrag(n.type, z.type));
  if (!quellen.length) return;
  const kandidaten: Array<PfeilKandidat & { aus: string }> = [];
  let leerText = '';
  ziel.liest(zielId, true);
  try {
    for (const q of quellen) {
      const e = eintrag(q.type, z.type)!;
      let gelesen: PfeilKandidat[] = [];
      try { gelesen = await e.leser.lesen(q, z, boardId); } catch { gelesen = []; }
      if (!gelesen.length && !leerText) leerText = e.leser.leer?.(q) ?? '';
      const mehrereQuellen = quellen.length > 1;
      for (const k of gelesen) kandidaten.push({ ...k, aus: dativ(q.type ?? ''), ...(mehrereQuellen ? { unter: [k.unter, `aus ${dativ(q.type ?? '')}`].filter(Boolean).join(' · ') } : {}) });
    }
  } finally { ziel.liest(zielId, false); }
  // Das Ziel kann inzwischen weg sein (gelöscht, Board gewechselt und zurück — dann gilt es weiter)
  const zJetzt = board(boardId)?.nodes.find((n) => n.id === zielId);
  if (!zJetzt) return;
  if (!kandidaten.length) {
    const was = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
    toast(leerText && quellen.length === 1 ? leerText
      : anlass === 'pfeil' ? `In ${was} stehen keine ${ziel.datenWort} – der Pfeil bleibt.` : `In ${was} stehen keine ${ziel.datenWort}.`, undefined, 4500);
    return;
  }
  const w = ziel.waehlen(zJetzt, kandidaten);
  if (w === 'frage') {
    offeneWahl.set(zielId, { boardId, kandidaten });
    const aus = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
    const wer = kandidaten.length > 1 ? zahlWort(kandidaten.length, 'Person', 'Personen') : 'Angaben zu einer anderen Person';
    ziel.wahlAnbieten(zielId, `In ${aus} stehen ${wer} – welche gehört hierher?`, kandidaten);
    return;
  }
  const k = kandidaten[w];
  const m = ziel.uebernehmen(boardId, zielId, k, k.aus);
  toast(m.text, m.geaendert ? 'schritt' : undefined, 6000);
}

/** Vom Store nach einem eigenen Pfeil (store/kanten.ts `onConnect`) — sucht Quelle und Ziel und übernimmt */
export async function nachEigenemPfeil(boardId: string, a: string, b: string): Promise<void> {
  const bd = board(boardId);
  const na = bd?.nodes.find((n) => n.id === a);
  const nb = bd?.nodes.find((n) => n.id === b);
  const paar = pfeilUebernahmePaar(na?.type, nb?.type);
  if (!paar || !na || !nb) return;
  const [quelle, ziel] = na.type === paar[0] && nb.type === paar[1] ? [na, nb] : [nb, na];
  await uebernahme(boardId, ziel.id, [quelle.id], 'pfeil');
}

/** Verbundene Quellen eines Ziels (Pfeil in beide Richtungen), nur Arten aus der Tabelle */
export function verbundeneQuellen(bd: BoardDoc, zielId: string): AppNode[] {
  const z = bd.nodes.find((n) => n.id === zielId);
  const arten = new Set(verbundeneQuellArten(bd.nodes, bd.edges, zielId, z?.type));
  const ids = new Set(bd.edges.flatMap((e) => (e.source === zielId ? [e.target] : e.target === zielId ? [e.source] : [])));
  return bd.nodes.filter((n) => ids.has(n.id) && arten.has(n.type ?? '') && !n.archived);
}

/** Menüpunkt „Aus verbundener … übernehmen" am Ziel — liest alle verbundenen Quellen noch einmal */
export async function ausVerbundener(boardId: string, zielId: string): Promise<void> {
  const bd = board(boardId);
  if (!bd) return;
  const quellen = verbundeneQuellen(bd, zielId);
  if (!quellen.length) { toast('Mit dieser Karte ist nichts verbunden, aus dem sich Daten übernehmen ließen.'); return; }
  await uebernahme(boardId, zielId, quellen.map((q) => q.id), 'menue');
}

/** Antwort auf die Wahl: Index des Kandidaten oder null (keiner) */
export function wahlTreffen(zielId: string, i: number | null): void {
  const w = offeneWahl.get(zielId);
  offeneWahl.delete(zielId);
  const z = w && board(w.boardId)?.nodes.find((n) => n.id === zielId);
  const ziel = z && ZIELE[z.type ?? ''];
  if (!w || !z || !ziel) return;
  ziel.wahlAnbieten(zielId, '', []);
  if (i === null || !w.kandidaten[i]) return;
  const k = w.kandidaten[i];
  const m = ziel.uebernehmen(w.boardId, zielId, k, k.aus);
  toast(m.text, m.geaendert ? 'schritt' : undefined, 6000);
}
