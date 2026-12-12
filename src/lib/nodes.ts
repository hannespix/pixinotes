// Karten-Fabriken: eine Quelle für Default-Größen, Farb-Rotation und
// Node-Erzeugung (Audit M5/N5 — vorher vierfach dupliziert).
import { tagLokal } from './tag';
import { useBoard } from '../store';
import { leereBubbles } from './bubbles';
import { FLUESSIG_START } from './fluessigDaten';
import { MERMAID_TEMPLATES } from './mermaidTemplates';
import { t } from './sprache';
import {
  STICKY_COLORS,
  uid,
  type AppNode,
  type EmailData,
  type KontaktData,
  type ShapeKind,
  type StickyColor,
} from '../types';

/**
 * Schutz vor stillem Datenverlust (Audit HOCH): Wenn der persistierte Zustand
 * plus das neue Asset ein sicheres Budget überschreiten würde, wird das Asset
 * NICHT eingebettet — sonst scheitern ab da alle localStorage-Writes und der
 * gesamte Board-Stand ginge beim Reload verloren. ~4 MB lässt Luft zum ~5-MB-Limit.
 *
 * M576: Seit M532 liegen große data-URLs (Bilder) nicht mehr im localStorage, sondern in der Geräte-Ablage
 * (IndexedDB); dort steht nur ein Verweis. Die alte Rechnung maß trotzdem alle Bilder im Arbeitsspeicher mit — wer
 * viele Bilder hatte, bekam bei JEDER Visitenkarte „Speicher fast voll", obwohl der localStorage fast leer war. Läuft
 * die Ablage nachweislich (store/ablageIdb.ts → einbettenBereit), setzt sie hier ihre Rechnung ein: was wirklich in
 * den localStorage geht — und getrennt davon, ob das Board noch durch den Abgleich passt. Ohne Ablage (keine
 * IndexedDB) gilt die alte, strenge Rechnung.
 */
const EMBED_BUDGET = 4_000_000;
/** 'ok' · 'voll' (der gespeicherte Stand wäre zu groß) · 'board' (das Board wäre zu groß für den Abgleich, M576) */
export type EinbettenGrund = 'ok' | 'voll' | 'board';
export function einbettenPruefen(dataUrlLength: number, boardId?: string): EinbettenGrund {
  try {
    const f = einbettenMass.f;
    if (f) return f(dataUrlLength, boardId);
    return JSON.stringify(useBoard.getState().boards).length + dataUrlLength < EMBED_BUDGET ? 'ok' : 'voll';
  } catch {
    return 'ok';
  }
}
export const canEmbed = (dataUrlLength: number, boardId?: string): boolean => einbettenPruefen(dataUrlLength, boardId) === 'ok';
/** M576: Die Rechnung der Ablage (store/ablageIdb.ts setzt sie, sobald sie nachweislich schreibt). Bewusst ohne Import der
 *  Ablage: lib/nodes.ts steckt auch im MCP-Server (mcp/motor.ts), der keinen Browser-Speicher kennt. Abwarten:
 *  lib/einbetten.ts → einbettenBereit. */
export const einbettenMass: { f?: (neu: number, boardId?: string) => EinbettenGrund } = {};

export const CARD_WIDTHS = {
  note: 270,
  email: 320,
  image: 260,
  file: 240,
  kanban: 430,
  portal: 200,
  shape: 150,
  mermaid: 380,
  minutes: 380,
  gantt: 560,
  calendar: 430,
} as const;

type Pos = { x: number; y: number };

/** Rotierende Haftnotiz-Farben (ohne Weiß — das ist die „Karten"-Optik) */
let colorIdx = 0;
export function nextStickyColor(): StickyColor {
  return STICKY_COLORS[colorIdx++ % (STICKY_COLORS.length - 1)];
}

/**
 * M388: Notizen, die der Mensch EBEN angelegt hat — nur sie bekommen von selbst den Cursor. Vorher zog jede leere
 * Notiz bei jedem Öffnen ihres Boards den Cursor an sich: Am Telefon sprang die Tastatur auf, Kürzel landeten als
 * Text in der Notiz, und im Team hielt die Karte dadurch eine Schreib-Sperre.
 */
const ebenAngelegt = new Map<string, number>();
export function warEbenAngelegt(id: string): boolean {
  const t = ebenAngelegt.get(id);
  ebenAngelegt.delete(id);
  return t !== undefined && Date.now() - t < 8000;
}

/** M435: Auch eine eben aus der Palette gelegte Form bekommt den Cursor — man tippt gleich los */
export function alsEbenAngelegt(id: string): void {
  if (ebenAngelegt.size > 50) ebenAngelegt.clear();
  ebenAngelegt.set(id, Date.now());
}

export function makeNote(position: Pos, opts?: { color?: StickyColor; blocks?: unknown[] }): AppNode {
  const id = uid();
  if (!opts?.blocks?.length) {
    if (ebenAngelegt.size > 50) ebenAngelegt.clear();
    ebenAngelegt.set(id, Date.now());
  }
  return {
    id,
    type: 'note',
    width: CARD_WIDTHS.note,
    position,
    data: { color: opts?.color ?? nextStickyColor(), blocks: opts?.blocks ?? [] },
  };
}

export function makeEmail(position: Pos, data: EmailData): AppNode {
  return { id: uid(), type: 'email', width: CARD_WIDTHS.email, position, data };
}

/**
 * M374: Bilder liegen rahmenlos auf dem Board — die Karte IST das Bild. Sind die Maße bekannt, wird ein
 * kleines Bild (Symbol, Logo) nicht auf die Standardbreite aufgeblasen.
 */
export function makeImage(position: Pos, src: string, name?: string, masse?: { w: number; h: number } | null): AppNode {
  const breite = masse ? Math.max(24, Math.min(CARD_WIDTHS.image, Math.round(masse.w))) : CARD_WIDTHS.image;
  return { id: uid(), type: 'image', width: breite, position, data: { src, name } };
}

export function makeFile(
  position: Pos,
  file: { name: string; size: number; mime?: string; dataUrl?: string; lokal?: boolean },
): AppNode {
  return { id: uid(), type: 'file', width: CARD_WIDTHS.file, position, data: file };
}

export function makeKanban(position: Pos, title = t('Neues Board')): AppNode {
  return { id: uid(), type: 'kanban', width: CARD_WIDTHS.kanban, position, data: { title, items: [] } };
}

export function makePortal(position: Pos): AppNode {
  return { id: uid(), type: 'portal', width: CARD_WIDTHS.portal, position, data: {} };
}

/** Wochenplan (M153): Stundenraster Mo–Fr, 8–17 Uhr — Zeitbereich und
 *  Tage-Anzahl sind in der Karte umschaltbar */
/** M373: Entscheidungs-Bubbles — startet leer; die Frage trägt man in der Karte ein */
export function makeBubbles(position: Pos): AppNode {
  return {
    id: uid(), type: 'bubbles', width: 560, height: 440, position,
    data: { title: t('Ideen'), frage: '', ...leereBubbles() },
  } as AppNode;
}

/** M186: Protokoll-Reihe — startet leer, die erste Sitzung legt der Nutzer an */
export function makeMinutes(position: Pos): AppNode {
  return {
    id: uid(),
    type: 'minutes',
    width: CARD_WIDTHS.minutes,
    height: 420,
    position,
    data: { title: t('Besprechungsreihe'), color: 'white', entries: [], agenda: [], rhythm: '', carryOpen: true },
  } as AppNode;
}

/**
 * M256: Rechen-Tabelle. Startet mit einem leeren Raster — bewusst ohne
 * Beispielzahlen: Wer eine Tabelle anlegt, hat eigene Daten im Kopf, und
 * fremde Zahlen müsste er erst wegräumen.
 */
export function makeSheet(position: Pos, daten: Record<string, unknown> = {}): AppNode {
  return {
    id: uid(),
    type: 'sheet',
    width: 460,
    height: 300,
    position,
    data: { title: t('Rechen-Tabelle'), cells: {}, cols: 5, rows: 8, ...daten },
  } as AppNode;
}

export function makeWeek(position: Pos): AppNode {
  return {
    id: uid(),
    type: 'week',
    width: 620,
    height: 440,
    position,
    data: { title: t('Wochenplan'), days: 5, from: 8 * 60, to: 17 * 60, entries: [] },
  };
}

/** Zeiterfassung (M157): Start/Stop-Karte für Arbeitszeit, Pausen und
 *  Dienstreisen — bewusst schmal, sie soll nebenher laufen */
export function makeTime(position: Pos): AppNode {
  return {
    id: uid(),
    type: 'time',
    width: 460,
    height: 380,
    position,
    data: { title: t('Zeiterfassung'), segs: [] },
  };
}

/** M450: Kontakt-Karte — leer angelegt öffnet sie gleich die Felder; aus einer vCard kommt sie gefüllt */
export function makeKontakt(position: Pos, daten?: Partial<KontaktData>): AppNode {
  return {
    id: uid(),
    type: 'kontakt',
    width: 300,
    position,
    data: { name: '', telefone: [], emails: [], ...daten },
  };
}

/** M500: Flüssige Schrift — startet mit „Hallo“; die Größe ist fest (die Flüssigkeit füllt die Karte, Auto-Größe aus) */
export function makeFluessig(position: Pos, text = FLUESSIG_START): AppNode {
  return {
    id: uid(),
    type: 'fluessig',
    width: 440,
    height: 220,
    position,
    autoFit: false,
    data: { text: t(text) },
  };
}

/** M501: Pixi, das Maskottchen — quadratisch, Kantenlänge ein Vielfaches von 48 (Pixelraster der Figur) */
export function makePixi(position: Pos): AppNode {
  return { id: uid(), type: 'pixi', width: 192, height: 192, autoFit: false, position, data: {} };
}

/** M570: Mops oder Boxer — dreifache Originalgröße (Mops 56×74, Boxer 72×106 Pixel samt Luft oben, lib/hundeMotor.ts) */
export const HUND_GROESSE = { mops: { w: 168, h: 222 }, boxer: { w: 216, h: 318 } } as const;
export function makeHund(position: Pos, rasse: 'mops' | 'boxer'): AppNode {
  const g = HUND_GROESSE[rasse];
  return { id: uid(), type: 'hund', width: g.w, height: g.h, autoFit: false, position, data: { rasse } };
}

/** Eigene App (M158): eingebettetes HTML-Tool. KEIN dragHandle (M160): das
 *  machte die Karte praktisch unverschiebbar (Kopfzeile war vom nodrag-Titel
 *  bedeckt, der Universal-Griff lag außerhalb des Handles). Die laufende App
 *  schluckt ihre Eingaben ohnehin selbst (iframe) — der Rest zieht normal.
 *  Auto-Größe ist aus: die App füllt die Karte, es gibt keinen messbaren Inhalt. */
export function makeHtmlApp(position: Pos, file: { name: string; size: number }): AppNode {
  return {
    id: uid(),
    type: 'htmlapp',
    width: 560,
    height: 440,
    position,
    autoFit: false,
    data: { name: file.name, size: file.size },
  };
}

/** Frame (M149): startet großzügig, liegt IMMER hinter den Karten und wird
 *  nur an der Titel-Leiste gezogen (dragHandle) — Klicks auf der Fläche
 *  innerhalb des Rahmens erreichen weiter das Board */
/* M287: „Neuer Rahmen“ statt „Neuer Bereich“ — „Bereich“ ist in dieser
   Anwendung die OBERSTE Hierarchie-Ebene (Bereich › Projekt › Board).
   Beide Dinge so zu nennen, führte prompt zur Verwechslung. */
export function makeFrame(position: Pos, name = t('Neuer Rahmen')): AppNode {
  return {
    id: uid(),
    type: 'frame',
    width: 640,
    height: 420,
    position,
    dragHandle: '.frame-head',
    data: { name },
  };
}

export function makeShape(position: Pos, shape: ShapeKind = 'process'): AppNode {
  return {
    id: uid(),
    type: 'shape',
    width: CARD_WIDTHS.shape,
    height: 70,
    position,
    data: { shape, text: '', color: '#eef2ff' },
  };
}

export function makeGantt(position: Pos): AppNode {
  const day = 864e5;
  const iso = (t: number) => tagLokal(new Date(t));
  const now = Date.now();
  return {
    id: uid(),
    type: 'gantt',
    width: CARD_WIDTHS.gantt,
    height: 240,
    position,
    data: {
      title: t('Zeitplan'),
      dayWidth: 24,
      rows: [
        { id: uid(), name: t('Phase 1'), start: iso(now), end: iso(now + 6 * day), color: '#4f7cff', progress: 30 },
        { id: uid(), name: t('Phase 2'), start: iso(now + 7 * day), end: iso(now + 13 * day), color: '#3fa564' },
        { id: uid(), name: t('Meilenstein'), start: iso(now + 14 * day), end: iso(now + 14 * day), color: '#e07a3f' },
      ],
    },
  };
}

export function makeCalendar(position: Pos): AppNode {
  return {
    id: uid(),
    type: 'calendar',
    width: CARD_WIDTHS.calendar,
    height: 340,
    position,
    data: {},
  };
}

export function makeMermaid(position: Pos): AppNode {
  return {
    id: uid(),
    type: 'mermaid',
    // Passgenau für die Flow-Vorlage (natürliche Größe ~343×372 + Innenabstand):
    // seit M95 gibt es keine dauernde Auto-Größe mehr, also muss der Start-
    // zustand von sich aus ohne Scrollen/Stauchen passen
    width: 356,
    height: 384,
    position,
    // Exakt die Flow-Vorlage: neue Karten gelten als „unberührt" — ein
    // Vorlagen-Wechsel direkt nach dem Anlegen fragt dann nicht nach (M92)
    data: { code: MERMAID_TEMPLATES.Flow },
  };
}
