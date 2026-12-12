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
// M578: Listen-Ziele — Kanban, Kalender, Wochenplan, Zeitplan (lib/pfeilListenZiele.ts) mit Lesern für Aufgaben,
// Termine, Vorgänge und Personen (lib/pfeilLeser.ts), beide nachgeladen. Dafür gilt zusätzlich:
//   · Erst zeigen, dann ändern: Was die Leser finden, steht in einer kleinen Vorschau am Pfeilende
//     (components/PfeilVorschau.tsx, „3 Aufgaben gefunden – übernehmen?"); geändert wird erst mit „übernehmen".
//     Nur Eindeutiges geht sofort: eine .ics-Einladung im Anhang einer Mail. (Checklisten einer Notiz holt wie bisher
//     das Aufgaben-Abo der Verbindung, M169 — auch sofort.)
//   · Keine Doppel: Übernommenes trägt seine Herkunft; ein zweiter Pfeil oder der Menüpunkt holt nur Neues.
//   · Der Pfeil bekommt eine Beschriftung („3 Aufgaben") — im selben Rückgängig-Schritt wie die Übernahme, und nur,
//     wenn er leer ist oder eine solche Zahl trägt (eine eigene Beschriftung bleibt).
//
// KI (noch nicht gebaut, Schnittstelle steht): Ein Eintrag kann neben dem Leser auf dem Gerät einen `ki`-Leser tragen.
// Er läuft nie von selbst, sondern nur über einen eigenen Menüpunkt NACH einer Rückfrage, die `dienst()` nennt
// („… gehen an OpenAI") — wie M575 „Mit KI genauer lesen". Seine Kandidaten laufen durch dieselbe Wahl und Übernahme.
import { mutedHistory, useBoard, type BoardDoc } from '../store';
import type { AppNode, EmailData } from '../types';
import { blocksToText } from './serialize';
import { kontakteInText } from './kontaktAusText';
import { pfeilUebernahmePaar, verbundeneQuellArten, QUELLE_NAME } from './pfeilUebernahmeArten';
import { kontaktZiel } from './kontaktUebernahme';
import { zahlWort } from './sprache';
import type { ListenZiel } from './pfeilListenZiele';

/** Ein möglicher Datensatz aus der Quelle (z. B. eine Person aus der Notiz) */
export interface PfeilKandidat {
  /** Kurz für die Auswahl („Anna Berg") */
  label: string;
  /** Zusatz für die Auswahl („Leiterin Einkauf · Beispiel Bau GmbH") */
  unter?: string;
  /** Die gelesenen Felder — ihre Form kennt das Ziel (Kontakt: Partial<KontaktData>) */
  felder: unknown;
  /** M578: Herkunft im Ziel („<Quell-Karte>|…") — Doppel-Schutz */
  schluessel?: string;
  /** M578: von welcher Karte (setzt der Ablauf) */
  quelleId?: string;
  /** M578: eindeutig (z. B. .ics-Einladung) — geht ohne Vorschau */
  eindeutig?: boolean;
  /** M578: in der Vorschau angehakt? (Vorgabe ja; Personen für Tickets: nein — die wählt man) */
  vorgewaehlt?: boolean;
}

/** Liest Kandidaten aus einer Quelle. `art: 'geraet'` läuft auf dem Gerät, ohne Netz und ohne Rückfrage */
export interface PfeilLeser {
  art: 'geraet' | 'ki';
  /** Nur bei `art: 'ki'`: wem die Daten geschickt werden — steht in der Rückfrage vor dem Senden */
  dienst?: () => string;
  lesen: (quelle: AppNode, ziel: AppNode, boardId: string) => Promise<PfeilKandidat[]>;
  /** Hinweis, wenn nichts gefunden wurde (Vorgabe: „In der Notiz stehen keine Kontaktdaten") */
  leer?: (quelle: AppNode) => string;
  /** M578: Was die Verbindung von selbst bringt (Aufgaben-Abo M169) und noch nicht im Ziel steht — nur für Hinweis und Beschriftung */
  selbst?: (quelle: AppNode, ziel: AppNode) => number;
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

/* M578: Leser für Listen-Ziele — die Arbeit liegt in lib/pfeilLeser.ts (nachgeladen) */
const leser = () => import('./pfeilLeser');
/** Gemerkte Zahlen des letzten Lesens (erledigte Kästchen, vergangene Termine) — für Hinweise in der Vorschau */
const leseInfo = { erledigt: 0, vergangen: 0 };
const aufgabenLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => (await leser()).aufgabenAus(q, leseInfo).then((k) => k ?? []),
  selbst: (q, z) => selbstZahl.get(`${q.id}>${z.id}`) ?? 0,
};
const terminLeser: PfeilLeser = { art: 'geraet', lesen: async (q) => (await leser()).termineAus(q, leseInfo).then((k) => k ?? []) };
const vorgangLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q, z) => (await leser()).vorgaengeAus(q, z),
  leer: () => 'Im Kanban stehen keine offenen Tickets mit Frist – der Pfeil bleibt.',
};
const personLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q, z) => (await leser()).personAus(q, z),
  leer: (q) => (typeof q.data.name === 'string' && q.data.name.trim()
    ? 'Alle offenen Einträge haben schon eine Person – der Pfeil bleibt.' : 'Im Kontakt steht noch kein Name – der Pfeil bleibt.'),
};
/** Vom Abo erwartete Punkte je Quelle>Ziel (vor dem Lesen gezählt, lib/pfeilLeser.ts `vomAboNoch`) */
const selbstZahl = new Map<string, number>();

/** Die Tabelle. Neue Paare auch in lib/pfeilUebernahmeArten.ts eintragen (der Store lädt nur für diese nach). */
export const EINTRAEGE: PfeilEintrag[] = [
  { quelle: 'note', ziel: 'kontakt', leser: notizLeser },
  { quelle: 'email', ziel: 'kontakt', leser: mailLeser },
  { quelle: 'image', ziel: 'kontakt', leser: bildLeser },
  // M578: Aufgaben und Termine
  { quelle: 'note', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'email', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'minutes', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'file', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'bubbles', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'note', ziel: 'calendar', leser: terminLeser },
  { quelle: 'email', ziel: 'calendar', leser: terminLeser },
  { quelle: 'minutes', ziel: 'calendar', leser: terminLeser },
  { quelle: 'note', ziel: 'week', leser: terminLeser },
  { quelle: 'email', ziel: 'week', leser: terminLeser },
  { quelle: 'minutes', ziel: 'week', leser: terminLeser },
  { quelle: 'kanban', ziel: 'gantt', leser: vorgangLeser },
  { quelle: 'kontakt', ziel: 'kanban', leser: personLeser },
  { quelle: 'kontakt', ziel: 'gantt', leser: personLeser },
];
export const ZIELE: Record<string, PfeilZiel> = { kontakt: kontaktZiel };
/** M578: Ziele, die Listen annehmen — nachgeladen (lib/pfeilListenZiele.ts) */
const LISTEN_ARTEN = new Set(['kanban', 'calendar', 'week', 'gantt']);
const listenZiel = async (art: string): Promise<ListenZiel | undefined> => (LISTEN_ARTEN.has(art) ? (await import('./pfeilListenZiele')).LISTEN_ZIELE[art] : undefined);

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
  const lz = await listenZiel(z.type ?? '');
  if (lz) { await listenUebernahme(boardId, z, quellIds, anlass, lz); return; }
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

/* ───────────── M578: Listen-Ziele (Kanban, Kalender, Wochenplan, Zeitplan) ───────────── */

/** Beschriftung, die dieser Ablauf selbst setzt („3 Aufgaben") — nur die darf er später überschreiben */
const ZAHL_ETIKETT = /^\d+(?:[.,]\d+)? (?:Aufgaben?|Termine?|Vorgang|Vorgänge|Tasks?|Appointments?|Events?|Activit(?:y|ies))$/i;

/** Ein Schritt im Verlauf — auch wenn die Karte auf einem anderen als dem offenen Board liegt */
function schritt(boardId: string, f: () => void): void {
  const st = useBoard.getState();
  if (st.activeId === boardId) st.pushHistory(); else st.pushHistoryBoards([boardId]);
  mutedHistory(f);
}

/** Pfeile zwischen Quelle und Ziel beschriften (nur das offene Board; eine eigene Beschriftung bleibt) */
function beschriften(boardId: string, zielId: string, quelle: AppNode, ziel: ListenZiel, dazu = 0): void {
  const st = useBoard.getState();
  if (st.activeId !== boardId) return;
  const bd = board(boardId);
  const z = bd?.nodes.find((n) => n.id === zielId);
  if (!bd || !z) return;
  const n = ziel.zaehlen(z, quelle) + dazu;
  if (n <= 0) return;
  const text = zahlWort(n, ziel.einzahl, ziel.mehrzahl);
  for (const e of bd.edges) {
    if (!((e.source === quelle.id && e.target === zielId) || (e.target === quelle.id && e.source === zielId))) continue;
    const alt = typeof e.data?.label === 'string' ? e.data.label.trim() : '';
    if (alt === text || (alt && !ZAHL_ETIKETT.test(alt))) continue;
    st.updateEdgeLabel(e.id, text);
  }
}

/** „Ins Kanban übernommen: 3 Aufgaben" — als EIN Schritt, mit Beschriftung des Pfeils */
function listeAnwenden(boardId: string, zielId: string, quellen: AppNode[], ziel: ListenZiel, wahl: PfeilKandidat[], aus: string): void {
  const z = board(boardId)?.nodes.find((n) => n.id === zielId);
  if (!z || !wahl.length) return;
  const person = wahl.every((k) => (k.felder as { art?: string }).art === 'person');
  schritt(boardId, () => {
    ziel.anwenden(boardId, zielId, wahl);
    for (const q of quellen) beschriften(boardId, zielId, q, ziel);
  });
  const was = zahlWort(wahl.length, person ? (ziel.art === 'gantt' ? 'Vorgang' : 'Ticket') : ziel.einzahl, person ? (ziel.art === 'gantt' ? 'Vorgänge' : 'Tickets') : ziel.mehrzahl);
  const name = person ? String((wahl[0].felder as { person?: string }).person ?? '') : '';
  toast(person ? `${name} eingetragen: ${was}` : `${ziel.wohin} übernommen: ${was} (aus ${aus})`, 'schritt', 6000);
}

async function listenUebernahme(boardId: string, z: AppNode, quellIds: string[], anlass: 'pfeil' | 'menue', ziel: ListenZiel): Promise<void> {
  const bd = board(boardId)!;
  const quellen = quellIds.map((id) => bd.nodes.find((n) => n.id === id)).filter((n): n is AppNode => !!n && !!eintrag(n.type, z.type));
  if (!quellen.length) return;
  leseInfo.erledigt = 0; leseInfo.vergangen = 0;
  const kandidaten: PfeilKandidat[] = [];
  let leerText = '';
  let selbst = 0;
  const { vomAboNoch } = await leser();
  for (const q of quellen) {
    const e = eintrag(q.type, z.type)!;
    if (z.type === 'kanban') selbstZahl.set(`${q.id}>${z.id}`, vomAboNoch(q, z));
    selbst += e.leser.selbst?.(q, z) ?? 0;
    let gelesen: PfeilKandidat[] = [];
    try { gelesen = await e.leser.lesen(q, z, boardId); } catch { gelesen = []; }
    if (!gelesen.length && !leerText) leerText = e.leser.leer?.(q) ?? '';
    for (const k of gelesen) kandidaten.push({ ...k, quelleId: q.id });
  }
  const zJetzt = board(boardId)?.nodes.find((n) => n.id === z.id);
  if (!zJetzt) return;
  const aus = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
  const { neu, schon, hinweise } = ziel.sichten(zJetzt, kandidaten);
  if (leseInfo.erledigt) hinweise.push(`${zahlWort(leseInfo.erledigt, 'abgehakter Punkt', 'abgehakte Punkte')} nicht übernommen – schon erledigt.`);
  if (leseInfo.vergangen) hinweise.push(`${zahlWort(leseInfo.vergangen, 'Termin', 'Termine')} in der Vergangenheit nicht übernommen.`);
  if (selbst) hinweise.unshift(`Von selbst über die Verbindung: ${zahlWort(selbst, 'Checklisten-Punkt', 'Checklisten-Punkte')}.`);
  // Nur Eindeutiges sofort (die .ics-Einladung) — alles andere erst nach dem Zeigen
  const sofort = neu.filter((k) => k.eindeutig);
  const zeigen = neu.filter((k) => !k.eindeutig);
  if (sofort.length) listeAnwenden(boardId, z.id, quellen, ziel, sofort, aus);
  if (zeigen.length) {
    const { vorschauZeigen } = await import('../components/PfeilVorschau');
    const person = zeigen.every((k) => (k.felder as { art?: string }).art === 'person');
    const name = person ? String((zeigen[0].felder as { person?: string }).person ?? '') : '';
    const titel = person
      ? `${name} als Person eintragen – bei welchen ${ziel.art === 'gantt' ? 'Vorgängen' : 'Tickets'}?`
      : `Aus ${aus}: ${zahlWort(zeigen.length, ziel.einzahl, ziel.mehrzahl)} gefunden – übernehmen?`;
    if (schon) hinweise.push(`Schon ${ziel.imZiel}: ${zahlWort(schon, ziel.einzahl, ziel.mehrzahl)}.`);
    const quellIdsJetzt = quellen.map((q) => q.id);
    vorschauZeigen({
      zielId: z.id, titel, hinweise, kandidaten: zeigen, aktion: person ? 'eintragen' : 'uebernehmen',
      annehmen: (wahl) => listeAnwenden(boardId, z.id, quellen, ziel, wahl, aus),
      gilt: () => {
        const b2 = board(boardId);
        if (!b2 || useBoard.getState().activeId !== boardId || !b2.nodes.some((n) => n.id === z.id)) return false;
        // Nach einem eigenen Pfeil gilt die Vorschau, solange der Pfeil steht (Strg+Z nimmt ihn — dann ist sie weg)
        return anlass === 'menue' || b2.edges.some((e) => (quellIdsJetzt.includes(e.source) && e.target === z.id) || (quellIdsJetzt.includes(e.target) && e.source === z.id));
      },
    });
    return;
  }
  if (sofort.length) return;
  if (selbst) {
    // Nur die Checklisten (das Abo holt sie gleich): die Beschriftung gehört zum Pfeil, kein eigener Schritt
    if (anlass === 'pfeil') mutedHistory(() => { for (const q of quellen) beschriften(boardId, z.id, q, ziel, selbst); });
    toast(`Verbunden: Das Kanban holt ${zahlWort(selbst, 'offenen Punkt', 'offene Punkte')} aus ${aus} von selbst.`, undefined, 5000);
    return;
  }
  if (schon) {
    toast(`Nichts Neues aus ${aus}: ${zahlWort(schon, ziel.einzahl, ziel.mehrzahl)} schon ${ziel.imZiel}.`, undefined, 5000);
    return;
  }
  if (hinweise.length) { toast(hinweise.join(' '), undefined, 7000); return; }
  const was = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
  toast(leerText && quellen.length === 1 ? leerText
    : anlass === 'pfeil' ? `In ${was} stehen keine ${ziel.mehrzahl} – der Pfeil bleibt.` : `In ${was} stehen keine ${ziel.mehrzahl}.`, undefined, 4500);
}
