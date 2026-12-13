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
// M579 KI: Jeder Eintrag mit Text-Quelle (Notiz, Mail, Protokoll, Datei, Bild mit erkanntem Text) trägt neben dem Leser
// auf dem Gerät einen `ki`-Leser (Arbeit in lib/pfeilKi.ts, nachgeladen). Er läuft nie von selbst — nur über „Mit KI
// genauer lesen" in der Vorschau, in der Box „nichts gefunden" und im Menü am Ziel, jedes Mal NACH einer Rückfrage, die
// `dienst()` und den Text nennt (wie M575). Seine Funde laufen durch dieselbe Prüfung (`sichten`), dieselbe Vorschau,
// dieselbe Übernahme (ein Schritt, Herkunft) — beim Kontakt durch dieselbe Wahl und Übernahme wie die Regeln.
import { mutedHistory, useBoard, type BoardDoc } from '../store';
import type { AppNode, EmailData } from '../types';
import { blocksToText } from './serialize';
import { kontakteInText } from './kontaktAusText';
import { pfeilUebernahmePaar, verbundeneQuellArten, QUELLE_NAME, ZAHL_ETIKETT } from './pfeilUebernahmeArten';
import { neuSetzen, pfeilBenutzt } from './pfeilNeuStand';
import { kontaktZiel } from './kontaktUebernahme';
import { zahlWort } from './sprache';
import type { ListenZiel } from './pfeilListenZiele';
import { aiReady, kiAbbruchZuruecksetzen } from './ai';
import { gleichePerson } from './kontaktAusText';
import { personSchluessel } from './kontaktAusMail';
import type { KiAngebot } from '../components/PfeilVorschau';
import type { KiVorlage } from './pfeilKi';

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
  /** M579: von der KI gefunden (Marke „KI" in der Vorschau) */
  ki?: boolean;
  /** M579: Fund der KI, der so nicht im Text steht — nicht vorgewählt, Marke „KI · prüfen" */
  unsicher?: boolean;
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
/* M580: Statusbericht, Diagramm, Tabelle, Sitzung, Fokus-Runde — Leser und Ziele in lib/pfeilWeitere.ts (nachgeladen) */
const weitere = () => import('./pfeilWeitere');
const berichtLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => (await weitere()).berichtAus(q),
  leer: (q) => (q.type === 'kanban' ? 'Im Kanban stehen noch keine Tickets – der Pfeil bleibt.' : 'In der neuesten Sitzung stehen weder Punkte noch Beschlüsse – der Pfeil bleibt.'),
};
const diagrammLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => (await weitere()).diagrammAus(q),
  leer: () => 'In der Tabelle steht keine Zahlenspalte, aus der sich ein Diagramm bauen ließe – der Pfeil bleibt.',
};
const zeilenLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => ((await weitere()).zeilenAus(q)).then((k) => k ?? []),
  leer: (q) => (/\.pdf$/i.test(String((q.data as { name?: unknown }).name ?? ''))
    ? 'Tabellen in PDF-Dateien liest PixiNotes nicht selbst – mit eingerichteter KI: „Mit KI genauer lesen". Der Pfeil bleibt.'
    : 'Aus dieser Datei lassen sich keine Zeilen lesen (CSV oder Excel) – der Pfeil bleibt.'),
};
const sitzungLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => (await weitere()).sitzungAus(q),
  leer: () => 'Keine Marken für ein Protokoll gefunden („Teilnehmer:", „Beschluss:", „TODO:") – der Pfeil bleibt.',
};
const fokusLeser: PfeilLeser = {
  art: 'geraet',
  lesen: async (q) => (await weitere()).ticketsAus(q),
  leer: () => 'Im Kanban steht kein offenes Ticket – der Pfeil bleibt.',
};

/** Vom Abo erwartete Punkte je Quelle>Ziel (vor dem Lesen gezählt, lib/pfeilLeser.ts `vomAboNoch`) */
const selbstZahl = new Map<string, number>();

/* M579: KI — wem die Daten geschickt werden (steht in der Rückfrage) */
const host = (u: string): string => { try { return new URL(u).host; } catch { return String(u ?? '').replace(/^https?:\/\//, '').split('/')[0]; } };
const lokal = (u: string): boolean => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)(:\d+)?$/i.test(host(u));

/** „OpenAI (Modell …)", „Ollama auf diesem Rechner (Modell …)" — nennt Anbieter, Ort und Modell, nie einen Schlüssel */
export function kiDienst(): string {
  const ai = useBoard.getState().ai;
  const m = String(ai.model ?? '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const modell = m ? ` (Modell ${m})` : '';
  switch (ai.provider) {
    case 'openai': return `OpenAI${modell}`;
    case 'anthropic': return `Anthropic${modell}`;
    case 'openrouter': return `OpenRouter${modell}`;
    case 'free': return 'den Gratis-KI-Dienst Pollinations.ai';
    case 'ollama': return lokal(ai.baseUrl) ? `Ollama auf diesem Rechner${modell}` : `Ollama auf ${host(ai.baseUrl)}${modell}`;
    case 'custom': return `den KI-Server ${host(ai.baseUrl)}${modell}`;
    default: return 'den eingerichteten KI-Dienst';
  }
}

/** M579: Leser über die eingerichtete KI — nur nach der Rückfrage (der Ablauf unten ruft lib/pfeilKi.ts selbst) */
const kiLeser: PfeilLeser = {
  art: 'ki',
  dienst: kiDienst,
  lesen: async (q, z, boardId) => {
    const m = await import('./pfeilKi');
    const art = m.kiZielVon(z.type);
    const v = art ? await m.kiVorlage(q, art, boardId) : null;
    return v ? (await m.kiLesen(v)).kandidaten.map((k) => ({ ...k, quelleId: q.id })) : [];
  },
};

/** Die Tabelle. Neue Paare auch in lib/pfeilUebernahmeArten.ts eintragen (der Store lädt nur für diese nach). */
export const EINTRAEGE: PfeilEintrag[] = [
  { quelle: 'note', ziel: 'kontakt', leser: notizLeser, ki: kiLeser },
  { quelle: 'email', ziel: 'kontakt', leser: mailLeser, ki: kiLeser },
  { quelle: 'image', ziel: 'kontakt', leser: bildLeser, ki: kiLeser },
  // M578: Aufgaben und Termine (M579: mit KI-Leser, wo die Quelle Text hat — Ideen, Kanban und Kontakt sind schon Listen)
  { quelle: 'note', ziel: 'kanban', leser: aufgabenLeser, ki: kiLeser },
  { quelle: 'email', ziel: 'kanban', leser: aufgabenLeser, ki: kiLeser },
  { quelle: 'minutes', ziel: 'kanban', leser: aufgabenLeser, ki: kiLeser },
  { quelle: 'file', ziel: 'kanban', leser: aufgabenLeser, ki: kiLeser },
  { quelle: 'bubbles', ziel: 'kanban', leser: aufgabenLeser },
  { quelle: 'note', ziel: 'calendar', leser: terminLeser, ki: kiLeser },
  { quelle: 'email', ziel: 'calendar', leser: terminLeser, ki: kiLeser },
  { quelle: 'minutes', ziel: 'calendar', leser: terminLeser, ki: kiLeser },
  { quelle: 'note', ziel: 'week', leser: terminLeser, ki: kiLeser },
  { quelle: 'email', ziel: 'week', leser: terminLeser, ki: kiLeser },
  { quelle: 'minutes', ziel: 'week', leser: terminLeser, ki: kiLeser },
  { quelle: 'kanban', ziel: 'gantt', leser: vorgangLeser },
  { quelle: 'kontakt', ziel: 'kanban', leser: personLeser },
  { quelle: 'kontakt', ziel: 'gantt', leser: personLeser },
  // M580: Statusbericht, Diagramm, Tabelle, Sitzung, Fokus-Runde
  { quelle: 'kanban', ziel: 'note', leser: berichtLeser, ki: kiLeser },
  { quelle: 'minutes', ziel: 'note', leser: berichtLeser, ki: kiLeser },
  { quelle: 'sheet', ziel: 'mermaid', leser: diagrammLeser },
  { quelle: 'file', ziel: 'sheet', leser: zeilenLeser, ki: kiLeser },
  { quelle: 'note', ziel: 'minutes', leser: sitzungLeser, ki: kiLeser },
  { quelle: 'email', ziel: 'minutes', leser: sitzungLeser, ki: kiLeser },
  { quelle: 'kanban', ziel: 'time', leser: fokusLeser },
];
export const ZIELE: Record<string, PfeilZiel> = { kontakt: kontaktZiel };
/** M578: Ziele, die Listen annehmen — nachgeladen (lib/pfeilListenZiele.ts) */
const LISTEN_ARTEN = new Set(['kanban', 'calendar', 'week', 'gantt']);
/** M580: weitere Listen-Ziele (lib/pfeilWeitere.ts) */
const WEITERE_ARTEN = new Set(['note', 'mermaid', 'sheet', 'minutes', 'time']);
const listenZiel = async (art: string): Promise<ListenZiel | undefined> => (LISTEN_ARTEN.has(art) ? (await import('./pfeilListenZiele')).LISTEN_ZIELE[art]
  : WEITERE_ARTEN.has(art) ? (await weitere()).WEITERE_ZIELE[art] : undefined);

/* ───────────── Ablauf ───────────── */

const toast = (t: string, undo?: 'schritt', ms?: number) => useBoard.getState().showToast(t, undo, ms);
const board = (boardId: string): BoardDoc | undefined => useBoard.getState().boards.find((b) => b.id === boardId);
const eintrag = (q?: string, z?: string) => EINTRAEGE.find((e) => e.quelle === q && e.ziel === z);
const dativ = (art: string) => QUELLE_NAME[art]?.dativ ?? 'der Karte';

/** Offene Wahl je Ziel (nur auf diesem Gerät, bis gewählt oder verworfen) */
const offeneWahl = new Map<string, { boardId: string; kandidaten: Array<PfeilKandidat & { aus: string }> }>();

async function uebernahme(boardId: string, zielId: string, quellIds: string[], anlass: 'pfeil' | 'menue', mitKi = false): Promise<void> {
  const b = board(boardId);
  const z = b?.nodes.find((n) => n.id === zielId);
  if (!b || !z || b.geteiltRolle === 'lesen') return;
  const lz = await listenZiel(z.type ?? '');
  if (lz) { await listenUebernahme(boardId, z, quellIds, anlass, lz, mitKi); return; }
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
  const kiQ = kiQuellen(z.type, quellen);
  // M579: Menüpunkt „Mit KI genauer lesen …" — erst die Rückfrage, dann Regeln + KI zusammen als EIN Schritt
  if (mitKi && kiQ.length) { kontaktKiZeigen(boardId, zielId, quellen, kiQ, kandidaten, ziel, anlass, 'Kontaktdaten mit KI genauer lesen', true); return; }
  if (!kandidaten.length) {
    const was = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
    const text = leerText && quellen.length === 1 ? leerText
      : anlass === 'pfeil' ? `In ${was} stehen keine ${ziel.datenWort} – der Pfeil bleibt.` : `In ${was} stehen keine ${ziel.datenWort}.`;
    // M579: Mit eingerichteter KI kein flüchtiger Hinweis, sondern eine kleine Box mit „Mit KI genauer lesen …"
    if (kiQ.length) kontaktKiZeigen(boardId, zielId, quellen, kiQ, [], ziel, anlass, text, false);
    else toast(text, undefined, 4500);
    return;
  }
  kontaktAnwenden(boardId, zielId, quellen, kandidaten, ziel, zJetzt);
}

/** Kontakt: passenden Kandidaten wählen (oder fragen) und übernehmen — gemeinsam für Regeln und KI */
function kontaktAnwenden(boardId: string, zielId: string, quellen: AppNode[], kandidaten: Array<PfeilKandidat & { aus: string }>, ziel: PfeilZiel, zJetzt: AppNode): void {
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

/* ───────────── M579: KI ───────────── */

/** Quellen, die mit der KI gelesen werden können — nur bei eingerichteter KI */
function kiQuellen(zielArt: string | undefined, quellen: AppNode[]): AppNode[] {
  if (!aiReady(useBoard.getState().ai)) return [];
  return quellen.filter((q) => !!eintrag(q.type, zielArt)?.ki);
}

/** Gilt eine Vorschau noch? Ziel da, Board offen; nach einem eigenen Pfeil: solange der Pfeil steht */
function giltFuer(boardId: string, zielId: string, quellIds: string[], anlass: 'pfeil' | 'menue'): () => boolean {
  return () => {
    const b2 = board(boardId);
    if (!b2 || useBoard.getState().activeId !== boardId || !b2.nodes.some((n) => n.id === zielId)) return false;
    return anlass === 'menue' || b2.edges.some((e) => (quellIds.includes(e.source) && e.target === zielId) || (quellIds.includes(e.target) && e.source === zielId));
  };
}

/** Texte der Quellen vorbereiten (auf dem Gerät) — eine Zeile je Quelle für die Rückfrage */
async function kiVorbereiten(boardId: string, kiQ: AppNode[], zielArt: string | undefined, aus: string): Promise<{ vorlagen: KiVorlage[]; was: string[] } | { leer: string }> {
  const m = await import('./pfeilKi');
  const art = m.kiZielVon(zielArt);
  if (!art) return { leer: 'Für diese Karte gibt es kein Lesen mit KI.' };
  const vorlagen = (await Promise.all(kiQ.map((q) => m.kiVorlage(q, art, boardId).catch(() => null)))).filter((v): v is KiVorlage => !!v);
  if (!vorlagen.length) return { leer: `In ${aus} steht kein Text, den die KI lesen könnte.` };
  return { vorlagen, was: vorlagen.map(m.vorlageText) };
}

/** Alle Quellen mit der KI lesen (eine Anfrage je Quelle) */
async function kiAlleLesen(vorlagen: KiVorlage[]): Promise<{ funde: PfeilKandidat[]; verworfen: number; vergangen: number }> {
  kiAbbruchZuruecksetzen();
  const m = await import('./pfeilKi');
  const funde: PfeilKandidat[] = [];
  let verworfen = 0; let vergangen = 0;
  for (const v of vorlagen) {
    const r = await m.kiLesen(v);
    funde.push(...r.kandidaten.map((k) => ({ ...k, quelleId: v.quelleId })));
    verworfen += r.verworfen; vergangen += r.vergangen;
  }
  return { funde, verworfen, vergangen };
}

/** Kontakt: kleine Box mit Rückfrage; nach „Senden" Regeln + KI zusammenführen und wie immer übernehmen (ein Schritt) */
function kontaktKiZeigen(boardId: string, zielId: string, quellen: AppNode[], kiQ: AppNode[], regeln: Array<PfeilKandidat & { aus: string }>, ziel: PfeilZiel, anlass: 'pfeil' | 'menue', titel: string, sofort: boolean): void {
  const aus = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
  let vorlagen: KiVorlage[] = [];
  const ki: KiAngebot = {
    dienst: kiDienst(), sofort,
    vorbereiten: () => kiVorbereiten(boardId, kiQ, 'kontakt', aus).then((r) => { if ('vorlagen' in r) vorlagen = r.vorlagen; return r; }),
    senden: async () => {
      const { funde, verworfen } = await kiAlleLesen(vorlagen);
      const m = await import('./pfeilKi');
      const kiAus = `${aus} (KI)`;
      const alle = m.kontakteZusammen(regeln, funde.map((k) => ({ ...k, aus: kiAus })), (a, b) => gleichePerson(a, b, personSchluessel))
        .map((k) => ({ ...k, aus: k.ki ? kiAus : (k as { aus?: string }).aus ?? aus }));
      const z = board(boardId)?.nodes.find((n) => n.id === zielId);
      if (!z) throw new Error('Der Kontakt ist nicht mehr da');
      if (!alle.length) {
        return { kandidaten: [], hinweise: [`Auch die KI hat in ${aus} keine Kontaktdaten gefunden.${verworfen ? ` ${zahlWort(verworfen, 'Eintrag', 'Einträge')} der Antwort verworfen (nicht im Text belegt oder ungültig).` : ''}`] };
      }
      kontaktAnwenden(boardId, zielId, quellen, alle, ziel, z);
      return 'fertig';
    },
    regeln: () => (regeln.length
      ? `die Regeln haben ${zahlWort(regeln.length, 'Person', 'Personen')} gefunden – „Aus verbundener … übernehmen" nimmt sie ohne KI`
      : 'die Regeln haben keine Kontaktdaten gefunden'),
  };
  void import('../components/PfeilVorschau').then(({ vorschauZeigen }) => vorschauZeigen({
    zielId, titel, hinweise: [], kandidaten: [], aktion: 'uebernehmen', annehmen: () => {},
    gilt: giltFuer(boardId, zielId, quellen.map((q) => q.id), anlass), ki,
  }));
}

/** Listen-Ziel: KI-Angebot für die Vorschau. `basis` = Funde der Regeln, die schon in der Vorschau stehen */
function listenKi(boardId: string, zielId: string, kiQ: AppNode[], ziel: ListenZiel, basis: PfeilKandidat[], aus: string, sofort: boolean): KiAngebot {
  let vorlagen: KiVorlage[] = [];
  const zielArt = board(boardId)?.nodes.find((n) => n.id === zielId)?.type;
  return {
    dienst: kiDienst(), sofort,
    vorbereiten: () => kiVorbereiten(boardId, kiQ, zielArt, aus).then((r) => { if ('vorlagen' in r) vorlagen = r.vorlagen; return r; }),
    senden: async () => {
      const { funde, verworfen, vergangen } = await kiAlleLesen(vorlagen);
      const z = board(boardId)?.nodes.find((n) => n.id === zielId);
      if (!z) throw new Error('Das Ziel ist nicht mehr da');
      const m = await import('./pfeilKi');
      // Dieselbe Prüfung wie die Regeln (Herkunft, gleicher Inhalt, Platz im Wochenplan), dazu fast gleiche Texte
      const { neu, schon, hinweise } = ziel.sichten(z, funde);
      const { neu: dazu, doppelt } = m.ohneAehnliche(neu, basis, z);
      const h: string[] = [dazu.length
        ? `KI: ${zahlWort(dazu.length, 'weiterer Fund', 'weitere Funde')} – mit „KI" markiert${dazu.some((k) => k.unsicher) ? '; was so nicht im Text steht, ist nicht vorgewählt' : ''}.`
        : 'Die KI hat nichts Neues gefunden.'];
      if (schon + doppelt) h.push(`KI: ${zahlWort(schon + doppelt, ziel.einzahl, ziel.mehrzahl)} schon da (in dieser Liste oder ${ziel.imZiel}).`);
      if (vergangen) h.push(`KI: ${zahlWort(vergangen, 'Termin', 'Termine')} in der Vergangenheit nicht übernommen.`);
      if (verworfen) h.push(`KI: ${zahlWort(verworfen, 'Eintrag', 'Einträge')} der Antwort verworfen (unvollständig oder ungültig).`);
      for (const x of hinweise) h.push(`KI: ${x}`);
      const gesamt = basis.length + dazu.length;
      return { kandidaten: dazu, hinweise: h, ...(gesamt && dazu.length ? { titel: `Aus ${aus}: ${zahlWort(gesamt, ziel.einzahl, ziel.mehrzahl)} gefunden – übernehmen?` } : {}) };
    },
    regeln: () => (basis.length ? `die Regeln haben ${zahlWort(basis.length, ziel.einzahl, ziel.mehrzahl)} gefunden` : 'die Regeln haben nichts Neues gefunden'),
  };
}

/** Menüpunkt „Mit KI genauer lesen …" am Ziel — Regeln wie immer, dazu gleich die Rückfrage für die KI */
export async function kiAusVerbundener(boardId: string, zielId: string): Promise<void> {
  const bd = board(boardId);
  if (!bd) return;
  if (!aiReady(useBoard.getState().ai)) { toast('Keine KI eingerichtet – unter Einstellungen → KI einen Dienst wählen.'); return; }
  const quellen = verbundeneQuellen(bd, zielId);
  const z = bd.nodes.find((n) => n.id === zielId);
  if (!quellen.length || !kiQuellen(z?.type, quellen).length) { toast('Mit dieser Karte ist nichts verbunden, das sich mit KI lesen ließe.'); return; }
  await uebernahme(boardId, zielId, quellen.map((q) => q.id), 'menue', true);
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
  const [ein, mehr] = ziel.etikett ?? [ziel.einzahl, ziel.mehrzahl];
  const text = zahlWort(n, ein, mehr);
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
  const perKi = wahl.filter((k) => k.ki).length;
  for (const q of quellen) { pfeilBenutzt(q.id, zielId); gesehenMerken(q.id, zielId, wahl); }
  neuSetzen(zielId, undefined);
  toast(ziel.meldung ? ziel.meldung(wahl, aus)
    : person ? `${name} eingetragen: ${was}` : `${ziel.wohin} übernommen: ${was} (aus ${aus}${perKi ? `, ${perKi} per KI` : ''})`, 'schritt', 6000);
}

/** M580: Was manche Ziele vor dem (synchronen) Sichten asynchron wissen müssen — Tabelle: belegte Zeilen; Diagramm: Vorlage? */
async function zielVorab(z: AppNode): Promise<void> {
  if (z.type === 'sheet') await (await weitere()).tabelleVorab(z);
  else if (z.type === 'mermaid') await (await weitere()).diagrammVorab(z);
}

/** Quellen lesen und sichten — gemeinsam für die Übernahme und „Neues in der Quelle" (M580) */
async function listenLesen(boardId: string, z: AppNode, quellen: AppNode[], ziel: ListenZiel) {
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
  if (!zJetzt) return null;
  await zielVorab(zJetzt);
  const zFrisch = board(boardId)?.nodes.find((n) => n.id === z.id) ?? zJetzt;
  return { kandidaten, leerText, selbst, zJetzt: zFrisch, ...ziel.sichten(zFrisch, kandidaten) };
}

/* ───────────── M580: „Neues in der Quelle" ───────────── */

/** Gesehene Einträge je Quelle>Ziel (auf diesem Gerät) — was man schon in einer Vorschau hatte, ist nicht „neu" */
const GESEHEN_KEY = 'pixinotes-pfeil-gesehen';
let gesehenStand: Record<string, string[]> | null = null;
function gesehen(): Record<string, string[]> {
  if (!gesehenStand) {
    try { const roh = JSON.parse(localStorage.getItem(GESEHEN_KEY) ?? '{}') as unknown; gesehenStand = roh && typeof roh === 'object' && !Array.isArray(roh) ? roh as Record<string, string[]> : {}; } catch { gesehenStand = {}; }
  }
  return gesehenStand;
}
/** Einträge als gesehen merken (höchstens 300 je Paar, 200 Paare) */
function gesehenMerken(quelleId: string, zielId: string, ks: PfeilKandidat[]): void {
  const g = gesehen();
  const k = `${quelleId}>${zielId}`;
  const s = new Set(g[k] ?? []);
  for (const x of ks) if (x.schluessel && (x.quelleId ?? quelleId) === quelleId) s.add(x.schluessel);
  g[k] = [...s].slice(-300);
  const schluessel = Object.keys(g);
  if (schluessel.length > 200) for (const alt of schluessel.slice(0, schluessel.length - 200)) delete g[alt];
  try { localStorage.setItem(GESEHEN_KEY, JSON.stringify(g)); } catch { /* voll — dann nur im Speicher */ }
}

/**
 * Wie viel ist in der Quelle neu, seit zuletzt übernommen bzw. eine Vorschau gezeigt wurde? Nur die Regeln (nie KI),
 * aufgerufen von lib/pfeilNeuStand.ts — gebündelt nach eigenen Änderungen an der Quelle, nie im Zug.
 */
export async function neuesZaehlen(boardId: string, zielId: string, quelleId: string): Promise<{ anzahl: number; text: string } | null> {
  const bd = board(boardId);
  const z = bd?.nodes.find((n) => n.id === zielId);
  const q = bd?.nodes.find((n) => n.id === quelleId);
  if (!bd || !z || !q || q.archived || !eintrag(q.type, z.type) || bd.geteiltRolle === 'lesen') return null;
  const ziel = await listenZiel(z.type ?? '');
  if (!ziel) return null;
  const r = await listenLesen(boardId, z, [q], ziel);
  if (!r) return null;
  const g = new Set(gesehen()[`${quelleId}>${zielId}`] ?? []);
  const neu = r.neu.filter((k) => !k.eindeutig && !(k.schluessel && g.has(k.schluessel)));
  return { anzahl: neu.length, text: `Neu ${dativ(q.type ?? '').replace(/^(der|dem) /, (m) => (m === 'der ' ? 'in der ' : 'im '))}: ${zahlWort(neu.length, ziel.einzahl, ziel.mehrzahl)}` };
}

/** „Übernehmen" am Hinweis „Neues in der Quelle" — die Vorschau für genau diese Quelle */
export async function ausQuelle(boardId: string, zielId: string, quelleId: string): Promise<void> {
  neuSetzen(zielId, undefined);
  await uebernahme(boardId, zielId, [quelleId], 'menue');
}

async function listenUebernahme(boardId: string, z: AppNode, quellIds: string[], anlass: 'pfeil' | 'menue', ziel: ListenZiel, mitKi = false): Promise<void> {
  const bd = board(boardId)!;
  const quellen = quellIds.map((id) => bd.nodes.find((n) => n.id === id)).filter((n): n is AppNode => !!n && !!eintrag(n.type, z.type));
  if (!quellen.length) return;
  const r = await listenLesen(boardId, z, quellen, ziel);
  if (!r) return;
  const { leerText, selbst, neu, schon, hinweise } = r;
  // M580: Alles, was diese Vorschau zeigt oder schon im Ziel steht, gilt als gesehen — „Neues" meldet erst wieder Neues
  for (const q of quellen) { pfeilBenutzt(q.id, z.id); gesehenMerken(q.id, z.id, r.kandidaten); }
  neuSetzen(z.id, undefined);
  const aus = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
  if (leseInfo.erledigt) hinweise.push(`${zahlWort(leseInfo.erledigt, 'abgehakter Punkt', 'abgehakte Punkte')} nicht übernommen – schon erledigt.`);
  if (leseInfo.vergangen) hinweise.push(`${zahlWort(leseInfo.vergangen, 'Termin', 'Termine')} in der Vergangenheit nicht übernommen.`);
  if (selbst) hinweise.unshift(`Von selbst über die Verbindung: ${zahlWort(selbst, 'Checklisten-Punkt', 'Checklisten-Punkte')}.`);
  // Nur Eindeutiges sofort (die .ics-Einladung) — alles andere erst nach dem Zeigen
  const sofort = neu.filter((k) => k.eindeutig);
  const zeigen = neu.filter((k) => !k.eindeutig);
  if (sofort.length) listeAnwenden(boardId, z.id, quellen, ziel, sofort, aus);
  // M579: KI nur auf Wunsch — der Knopf steht in der Vorschau bzw. der Box „nichts gefunden"; der Menüpunkt beginnt mit der Rückfrage
  const kiQ = kiQuellen(z.type, quellen);
  const quellIdsJetzt = quellen.map((q) => q.id);
  const gilt = giltFuer(boardId, z.id, quellIdsJetzt, anlass);
  const annehmen = (wahl: PfeilKandidat[]) => listeAnwenden(boardId, z.id, quellen, ziel, wahl, aus);
  const zJ = r.zJetzt;
  const knopf = ziel.knopf ? (n: number) => ziel.knopf!(zJ, n) : undefined;
  if (zeigen.length || (mitKi && kiQ.length)) {
    const { vorschauZeigen } = await import('../components/PfeilVorschau');
    const person = zeigen.length > 0 && zeigen.every((k) => (k.felder as { art?: string }).art === 'person');
    const name = person ? String((zeigen[0].felder as { person?: string }).person ?? '') : '';
    const titel = person
      ? `${name} als Person eintragen – bei welchen ${ziel.art === 'gantt' ? 'Vorgängen' : 'Tickets'}?`
      : zeigen.length ? (ziel.titel ? ziel.titel(aus, zeigen.length) : `Aus ${aus}: ${zahlWort(zeigen.length, ziel.einzahl, ziel.mehrzahl)} gefunden – übernehmen?`)
        : `Mit KI genauer lesen: ${ziel.mehrzahl} aus ${aus}`;
    if (schon) hinweise.push(`Schon ${ziel.imZiel}: ${zahlWort(schon, ziel.einzahl, ziel.mehrzahl)}.`);
    if (!zeigen.length) hinweise.unshift(selbst ? `Die Regeln finden nichts Neues; die Verbindung holt ${zahlWort(selbst, 'Checklisten-Punkt', 'Checklisten-Punkte')} von selbst.` : 'Die Regeln finden nichts Neues.');
    vorschauZeigen({
      zielId: z.id, titel, hinweise, kandidaten: zeigen, aktion: person ? 'eintragen' : 'uebernehmen', annehmen,
      // Nach einem eigenen Pfeil gilt die Vorschau, solange der Pfeil steht (Strg+Z nimmt ihn — dann ist sie weg)
      gilt,
      ...(knopf ? { knopf } : {}), ...(ziel.nurEins ? { nurEins: true } : {}),
      ...(kiQ.length && !person ? { ki: listenKi(boardId, z.id, kiQ, ziel, zeigen, aus, mitKi) } : {}),
    });
    return;
  }
  if (sofort.length) return;
  /** Ohne KI ein ruhiger Hinweis; mit eingerichteter KI eine kleine Box mit „Mit KI genauer lesen …" (M579) */
  const melden = async (titel: string, ms: number, extra: string[] = []) => {
    if (!kiQ.length) { toast([titel, ...extra].join(' '), undefined, ms); return; }
    const { vorschauZeigen } = await import('../components/PfeilVorschau');
    vorschauZeigen({ zielId: z.id, titel, hinweise: extra, kandidaten: [], aktion: 'uebernehmen', annehmen, gilt, ...(knopf ? { knopf } : {}), ki: listenKi(boardId, z.id, kiQ, ziel, [], aus, false) });
  };
  if (selbst) {
    // Nur die Checklisten (das Abo holt sie gleich): die Beschriftung gehört zum Pfeil, kein eigener Schritt
    if (anlass === 'pfeil') mutedHistory(() => { for (const q of quellen) beschriften(boardId, z.id, q, ziel, selbst); });
    await melden(`Verbunden: Das Kanban holt ${zahlWort(selbst, 'offenen Punkt', 'offene Punkte')} aus ${aus} von selbst.`, 5000);
    return;
  }
  if (schon) {
    await melden(`Nichts Neues aus ${aus}: ${zahlWort(schon, ziel.einzahl, ziel.mehrzahl)} schon ${ziel.imZiel}.`, 5000);
    return;
  }
  if (hinweise.length) {
    if (kiQ.length) await melden(`Aus ${aus}: nichts zu übernehmen.`, 7000, hinweise);
    else toast(hinweise.join(' '), undefined, 7000);
    return;
  }
  const was = quellen.length === 1 ? dativ(quellen[0].type ?? '') : 'den verbundenen Karten';
  await melden(leerText && quellen.length === 1 ? leerText
    : anlass === 'pfeil' ? `In ${was} stehen keine ${ziel.mehrzahl} – der Pfeil bleibt.` : `In ${was} stehen keine ${ziel.mehrzahl}.`, 4500);
}
