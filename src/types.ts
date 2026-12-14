// Gemeinsame Datentypen der Karten ("alles ist eine Karte")
import type { Node } from '@xyflow/react';

export const STICKY_COLORS = ['yellow', 'pink', 'mint', 'sky', 'white'] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];

export interface NoteData {
  color: StickyColor;
  /** M155: freie Notiz-Farbe (Hex) — gesetzt gewinnt sie gegen die Palette */
  hex?: string;
  /** BlockNote-Dokument (Block[] als JSON) */
  blocks?: unknown[];
  /** M569: Diese Notiz ist ein Word-Dokument (lib/wordBezug.ts) */
  word?: WordBezug;
  [key: string]: unknown;
}

/**
 * M569: Notiz mit Word-Anbindung. Die Notiz ist die Wahrheit über den Text; die Word-Datei, aus der sie entstand,
 * bleibt unverändert als Anhang der Karte liegen (Geräte-Ablage `file:<Karten-id>`, reist wie der Inhalt einer
 * Datei-Karte). Die AKTUELLE Word-Datei wird aus den Blöcken errechnet (lib/wordSchreiben.ts) — auf jedem Gerät
 * dieselben Bytes, deshalb wird sie nirgends gespeichert und nie abgeglichen.
 */
export interface WordBezug {
  /** Dateiname des Originals — unter ihm wird auch die aktuelle Fassung heruntergeladen */
  name: string;
  /** Größe des Originals in Bytes (Anhang-Verwaltung: Obergrenzen, „ersetzt?") */
  size: number;
  mime?: string;
  /** Was das Original enthält und die Notiz nicht tragen kann — Kürzel wie „kopf", „fussnoten:3" (lib/wordVerlust.ts) */
  verluste?: string[];
  /** Seitenmaße, Ränder und Grundschrift des Originals — damit die aktuelle Fassung auf dasselbe Papier passt */
  layout?: { seite?: [number, number]; rand?: [number, number, number, number]; schrift?: string; groesse?: number };
  /** Kopie des Originals im Team-Ordner (wie FileData.ref) */
  ref?: string;
  /** Eigener Titel der Datei-Karte (FileData.titel) — kommt mit „Original wiederherstellen" zurück */
  titel?: string;
}

export interface ParsedAttachment {
  name: string;
  mime?: string;
  size: number;
  /** Nur für kleine Anhänge eingebettet (data:-URL), sonst undefined */
  dataUrl?: string;
}

export interface EmailData {
  subject: string;
  fromName: string;
  fromAddress?: string;
  date?: string;
  text: string;
  attachments: ParsedAttachment[];
  [key: string]: unknown;
}

export interface ImageData {
  src: string;
  name?: string;
  /** M263: eigener Titel der Karte — Dateinamen sagen selten, was drin ist */
  titel?: string;
  /** M374: Bilder sind rahmenlos — true holt die Karte mit Rand, Fläche und Schatten zurück */
  rahmen?: boolean;
  /** M452: Text, den die Erkennung im Bild gefunden hat (leer = nichts gefunden) — macht Screenshots durchsuchbar */
  ocrText?: string;
  /** M452: wann erkannt (ms) */
  ocrAm?: number;
  /** M452: Fingerabdruck des Bildes, zu dem ocrText gehört — ändert sich das Bild (zuschneiden), wird neu erkannt */
  ocrFuer?: string;
  [key: string]: unknown;
}

export interface FileData {
  name: string;
  /**
   * M263: Eigener Titel der Karte. Der Dateiname bleibt unangetastet — er ist
   * der Schlüssel zur Datei (Download, Team-Ordner, lokale Ablage) und darf
   * sich nicht ändern, nur weil jemand die Karte lesbar beschriftet.
   * Leer/fehlt ⇒ es gilt der Dateiname.
   */
  titel?: string;
  size: number;
  mime?: string;
  dataUrl?: string;
  /** M159: relativer Pfad der Kopie im Team-Ordner (pixinotes-anlagen/…) —
   *  darüber holen Teammitglieder Dateien, die zu groß fürs Einbetten sind */
  ref?: string;
  /** M259: Der vollständige Inhalt liegt auf DIESEM Gerät (IndexedDB, s.
   *  fileStore.ts). Reist bewusst nicht mit: Ein Teilen-Link trägt den
   *  Board-Stand, nicht die Festplatte. */
  lokal?: boolean;
  /** M392: Ein Bild, das als Datei abgelegt ist, liegt rahmenlos auf dem Board — true holt die Karte mit Kopfzeile und Rand zurück */
  rahmen?: boolean;
  /** M452: erkannter Text eines Bildes, das als Datei abgelegt ist (wie ImageData) */
  ocrText?: string;
  ocrAm?: number;
  ocrFuer?: string;
  [key: string]: unknown;
}

export interface KanbanItem {
  id: string;
  text: string;
  /** Spaltenindex: 0 = To Do, 1 = Doing, 2 = Done */
  col: number;
  /** Fälligkeitsdatum (ISO yyyy-mm-dd) — Basis für Erinnerungen & Aufgaben-Zentrale */
  due?: string;
  /** Priorität (M114): 1 = hoch (!!!), 2 = mittel (!!), 3 = niedrig (!) */
  prio?: 1 | 2 | 3;
  /** Beschreibung/Details (Ticket-Detailansicht) */
  note?: string;
  /** Verantwortliche Person */
  who?: string;
  /** Verknüpfung zu einem Board bzw. einer Karte (Sprung-Chip am Ticket);
   *  itemId = Quell-Ticket/-Block/-Vorgang — Basis für den Auto-Abgleich */
  link?: { boardId: string; nodeId?: string; itemId?: string };
  /** Checkliste im Ticket (Trello-Stil, M118) — Fortschritt x/y am Ticket */
  subs?: Array<{ id: string; text: string; done?: boolean }>;
  /** Abhängigkeiten (M118): Diese Ticket-IDs (gleiches Kanban) müssen erledigt
   *  sein, bevor dieses Ticket eine Spalte weiter darf ("erst Step 1, dann 2") */
  deps?: string[];
  /** Verknüpfte Karten/Module (mehrere, M118) — `link` bleibt für Auto-Abgleich */
  links?: Array<{ boardId: string; nodeId: string }>;
  /** M293: Wann das Ticket in die Erledigt-Spalte kam (ISO-Zeitstempel) —
   *  die Uhr der Auto-Archivierung. Fehlt bei älteren Ständen; der Archiv-
   *  Lauf trägt es beim ersten Sehen nach. Die Frist zählt also ab da, nicht
   *  rückwirkend: Niemand will nach einem Update eine leergefegte Spalte. */
  erledigtAm?: string;
  /** M293: Wann das Ticket ins Archiv kam — nur im `archiv`-Bestand gesetzt */
  archiviertAm?: string;
  /** M390: Wann es aus dem Archiv zurückkam — von da an zählt die Frist der Auto-Archivierung neu */
  zurueckAm?: string;
  /** M470: Seit wann das Ticket in seiner jetzigen Spalte steht (ms wie Date.now()) — gestempelt beim Anlegen und
   *  bei jedem Spaltenwechsel von Hand (lib/kartenZeit.ts → nachPatch), nicht beim Bearbeiten; fehlt bei älteren
   *  Ständen (dann zählt die Änderungszeit der Kanban-Karte, M463) */
  spalteSeit?: number;
  /** M578: Herkunft eines per Pfeil übernommenen Tickets — „<Quell-Karte>|<Schlüssel>" (lib/pfeilListenZiele.ts).
   *  Doppel-Schutz: ein zweites Übernehmen erkennt das Ticket daran, auch wenn sein Text inzwischen anders lautet.
   *  Inhalt, kein Zeitstempel: jedes Gerät liest denselben Wert (kein Eintrag in lib/abgleichZeiten.ts). */
  herkunft?: string;
}

/** Offene Blocker eines Tickets: Titel der unerledigten Abhängigkeiten (M118) */
export function ticketBlockers(it: KanbanItem, data: KanbanData): string[] {
  const dc = doneCol(data);
  return (it.deps ?? [])
    .map((d) => data.items.find((x) => x.id === d))
    .filter((x): x is KanbanItem => !!x && x.col < dc)
    .map((x) => x.text.slice(0, 40));
}

/** Offene Checklisten-Punkte eines Tickets (M118) */
export function openSubs(it: KanbanItem): number {
  return (it.subs ?? []).filter((s) => !s.done).length;
}

export interface KanbanData {
  title: string;
  items: KanbanItem[];
  /** Spaltennamen — frei benennbar und in der Anzahl variabel; fehlt bei alten Boards (dann Default) */
  cols?: string[];
  /** Auto-Einsammeln: hält sich selbst mit offenen Aufgaben aller Boards aktuell */
  autoCollect?: boolean;
  /** Tickets innerhalb der Spalten nach Quell-Board gruppieren (Swimlanes) */
  groupBy?: 'board' | 'none';
  /** Nur aus diesen Boards einsammeln (undefined = aus allen) */
  collectFrom?: string[];
  /** M166: EINZELNE Quell-Module (Karten-Ids), die beim Einsammeln übersprungen
   *  werden — feiner als die Board-Auswahl (z. B. eine private Checkliste) */
  collectExcludeNodes?: string[];
  /** „nodeId|itemId"-Schlüssel entfernter Tickets — werden NICHT erneut eingesammelt */
  ignoreKeys?: string[];
  /** WIP-Limits je Spaltenindex (M119): 0/undefined = kein Limit; für die
   *  Erledigt-Spalte wirkungslos. Läuft bei ＋/✕-Spalten parallel zu `cols`. */
  wip?: Array<number | null>;
  /** M293: Archivierte Tickets — aus den Spalten heraus, aber nicht weg.
   *  Bewusst ein EIGENER Bestand statt eines Flags an jedem Ticket: So lassen
   *  WIP-Zähler, Abhängigkeiten, Aufgaben-Zentrale, Einsammeln und Export das
   *  Archiv von selbst in Ruhe, ohne dass jede Stelle daran denken müsste. */
  archiv?: KanbanItem[];
  /** M293: Auto-Archivierung an — erledigte Tickets wandern nach
   *  `autoArchivTage` Tagen von selbst ins Archiv */
  autoArchiv?: boolean;
  /** M293: nach wie vielen Tagen in „Erledigt" (Standard 7, siehe ticketArchiv.ts) */
  autoArchivTage?: number;
  /** M295: Kompakte Tickets — nur Text, Priorität und Frist; Chips erst beim Zeigen */
  kompakt?: boolean;
  [key: string]: unknown;
}

/** WIP-Limit einer Spalte (M119) — die Erledigt-Spalte hat nie eines */
export function wipLimitOf(data: KanbanData, col: number): number | undefined {
  const w = data.wip?.[col];
  return typeof w === 'number' && w > 0 && col < doneCol(data) ? w : undefined;
}

/** Ist die Spalte voll? (WIP-Limit erreicht, M119) */
export function wipFull(data: KanbanData, col: number): boolean {
  const lim = wipLimitOf(data, col);
  if (!lim) return false;
  const dc = doneCol(data);
  return data.items.filter((i) => Math.max(0, Math.min(dc, i.col)) === col).length >= lim;
}

export interface PortalData {
  /** Ziel-Board der Portal-Karte */
  boardId?: string;
  /** M262: automatisch als Rückverweis angelegt (Gegenstück eines Portals) */
  rueck?: boolean;
  [key: string]: unknown;
}

export type ShapeKind = 'process' | 'decision' | 'terminator' | 'note';
export interface ShapeData {
  shape: ShapeKind;
  text: string;
  color: string;
  [key: string]: unknown;
}

export interface MermaidData {
  code: string;
  [key: string]: unknown;
}

/** Typisierte Karten-Nodes — macht `node.data` überall typsicher (Audit H1). */
export type NoteNode = Node<NoteData, 'note'>;
export type EmailNode = Node<EmailData, 'email'>;
export type ImageNode = Node<ImageData, 'image'>;
export type FileNode = Node<FileData, 'file'>;
export type KanbanNode = Node<KanbanData, 'kanban'>;
export type PortalNode = Node<PortalData, 'portal'>;
export type ShapeNode = Node<ShapeData, 'shape'>;
export type MermaidNode = Node<MermaidData, 'mermaid'>;

/** Ein Vorgang im Zeitplan. start === end ⇒ Meilenstein (Raute). */
export interface GanttRow {
  id: string;
  name: string;
  /** ISO yyyy-mm-dd, inklusiv */
  start: string;
  end: string;
  color?: string;
  /** 0–100 */
  progress?: number;
  /** Vorgänger-Vorgang (Finish-to-Start-Abhängigkeit) */
  dep?: string;
  /** Ressource/Person (z. B. „Anna") */
  who?: string;
  /** M578: per Pfeil aus einem Kanban übernommen — „<Kanban>|<Ticket>" (Doppel-Schutz, kein Abo-Meilenstein mehr) */
  herkunft?: string;
}
export interface GanttData {
  title: string;
  rows: GanttRow[];
  /** Pixel pro Tag (Zoom) */
  dayWidth?: number;
  [key: string]: unknown;
}
export type GanttNode = Node<GanttData, 'gantt'>;

/** Kalender-Karte: zeigt Fristen & Zeitplan-Einträge aller Boards im Monatsraster */
export interface CalendarData {
  /** angezeigter Monat als yyyy-mm; fehlt ⇒ aktueller Monat */
  month?: string;
  [key: string]: unknown;
}
export type CalendarNode = Node<CalendarData, 'calendar'>;

/** Wochenplan (M153): klassisches Stundenraster — Tage als Spalten, Uhrzeiten
 *  als Zeilen, Blöcke als Einträge. Deckt Stundenplan, Arbeitswoche,
 *  Dienstplan & Co. ab. */
export interface WeekEntry {
  id: string;
  /** Spalten-Index (bei Wochentagen: 0 = Montag … 6 = Sonntag) */
  day: number;
  /** Beginn in Minuten seit Mitternacht (bei eigenen Zeilen: Zeilen-Index × 60) */
  start: number;
  /** Dauer in Minuten (bei eigenen Zeilen: Zeilen-Anzahl × 60) */
  dur: number;
  text: string;
  /** Index in die Farb-Palette der Karte */
  color?: number;
  /** M155: freie Block-Farbe (Hex) — gesetzt gewinnt sie gegen die Palette */
  colorHex?: string;
  /** Optionales Label je Block (Person, Raum, Gruppe …) — als Badge (M154) */
  who?: string;
  /** M578: per Pfeil übernommen — „<Quell-Karte>|<Schlüssel>" (Doppel-Schutz) */
  herkunft?: string;
}
export interface WeekData {
  title: string;
  /** 5 = Mo–Fr, 7 = Mo–So (nur ohne freie Spalten relevant) */
  days: number;
  /** Raster-Beginn/-Ende in Minuten (z. B. 480 = 8:00) */
  from: number;
  to: number;
  entries: WeekEntry[];
  /** M154: FREIE Spalten-Labels (Personen, Räume, Phasen …) — überschreibt days */
  cols?: string[];
  /** M154: Zeilen-Achse — 'time' = Uhrzeit, 'slots' = eigene Einheiten */
  axis?: 'time' | 'slots';
  /** M154: eigene Zeilen-Labels (Schulstunden, Schichten, Sprints …) */
  slots?: string[];
  [key: string]: unknown;
}
export type WeekNode = Node<WeekData, 'week'>;

/**
 * Rechen-Tabelle (M256): das Tabellenblatt als Karte.
 *
 * Die Zellen liegen als flache Zuordnung „A1" → Rohtext vor, nicht als
 * verschachteltes Zeilen-Array. Das hat zwei Gründe: Eine Tabelle ist meist
 * dünn besetzt (fünf gefüllte Zellen in einem 10×20-Raster), und beim
 * Bearbeiten einer einzelnen Zelle muss so kein ganzes Gitter neu gebaut
 * werden. Der Rohtext ist das, was man eintippt — inklusive „=SUMME(A1:A5)";
 * gerechnet wird beim Anzeigen (lib/formel.ts).
 */
/**
 * M409: Aussehen einer Tabellenzelle – knapp gehalten, weil es je Karte viele davon gibt.
 * f fett · k kursiv · u unterstrichen · d durchgestrichen · g Schriftgröße (pt) · fa Schriftfarbe · bg Hintergrund ·
 * a Ausrichtung (l links, m mittig, r rechts) · v senkrecht (o oben, m mittig) · um Zeilenumbruch ·
 * ro/rr/ru/rl Linie oben/rechts/unten/links (CSS, z. B. „2px solid #1f4e79") · z Zahlenformat (Excel-Code)
 */
export interface ZellStil {
  f?: 1; k?: 1; u?: 1; d?: 1; g?: number; fa?: string; bg?: string;
  a?: 'l' | 'm' | 'r'; v?: 'o' | 'm'; um?: 1;
  ro?: string; rr?: string; ru?: string; rl?: string;
  z?: string;
}
export interface SheetData {
  title?: string;
  /** „A1" → Rohtext, z. B. „12,5" oder „=SUMME(A1:A5)" */
  cells?: Record<string, string>;
  cols?: number;
  rows?: number;
  /** Breite je Spalte in Punkten — nur abweichende Spalten stehen drin */
  colW?: Record<string, number>;
  /** Herkunft, wenn die Tabelle aus einer Excel-Datei kam */
  quelle?: string;
  /**
   * M406: Die eingefügte Excel-Datei selbst – die Tabelle rechnet weiter, das Original bleibt herunterladbar.
   * `datei` ist ihr Name; der Inhalt liegt wie bei einer Datei-Karte in der Geräte-Ablage unter der Kennung der
   * Karte (`lokal`) und, wenn er klein genug ist, zusätzlich als `dataUrl` im Board (dann reist er überall mit).
   */
  datei?: string;
  mime?: string;
  size?: number;
  dataUrl?: string;
  lokal?: boolean;
  /** M407: Zelle → Adresse eines Links (Web, Mail, Telefon) */
  links?: Record<string, string>;
  /** M407: Datentabelle – Kopfzeile (1 = erste Zeile) und, wenn sie feststeht, die letzte Datenzeile */
  kopf?: number;
  bis?: number;
  /** M407: Filterknöpfe in der Kopfzeile; die Auswahl je Spalte (zugelassene Anzeigewerte) und die Sortierung –
   *  beides eine Ansicht, die Zellen bleiben an ihrem Platz */
  filterAn?: boolean;
  filter?: Record<string, string[]>;
  sort?: { spalte: string; ab?: boolean };
  /** M409: Aussehen – `stilListe` hält jeden vorkommenden Stil einmal, `stile` nennt je Zelle seine Nummer darin */
  stilListe?: ZellStil[];
  stile?: Record<string, number>;
  /** M409: verbundene Zellen als Bereiche („A8:C8") */
  verbunden?: string[];
  /** M528: die letzten Zeilen-/Spaltenumbauten (einfügen n > 0, löschen n < 0, `bei` ab 0) — damit der Abgleich eine
   *  gleichzeitige Zellenänderung eines anderen Geräts an die richtige Stelle setzt (lib/tabellenUmbau.ts) */
  umbau?: Array<{ id: string; a: 'z' | 's'; bei: number; n: number }>;
  [key: string]: unknown;
}
export type SheetNode = Node<SheetData, 'sheet'>;

/**
 * Protokoll-Reihe (M186): EINE Karte für eine ganze Besprechungsserie.
 *
 * Wiederkehrende Meetings sind das klassische Dokumentations-Dilemma: eine
 * endlose Notiz wird unlesbar, hundert Einzelnotizen zerfasern das Board.
 * Hier liegen alle Sitzungen IN der Karte, angezeigt wird immer genau eine.
 *
 * Der eigentliche Gewinn ist die WIEDERVORLAGE: Beim Anlegen einer neuen
 * Sitzung wandern die offenen Punkte der letzten automatisch mit — genau der
 * Handgriff, bei dem sonst per Copy-Paste Punkte verloren gehen.
 */
export interface MinutesEntry {
  id: string;
  /** ISO yyyy-mm-dd — die Sitzung IST ihr Datum */
  date: string;
  /** Abweichender Titel („Sondersitzung"); sonst zählt das Datum */
  title?: string;
  /** Teilnehmende als Freitext — ergibt nebenbei eine Anwesenheitsübersicht */
  attendees?: string;
  /** Protokolltext als BlockNote-Blöcke (wie die Notiz-Karte) */
  blocks?: unknown[];
  /** Beschlüsse: bewusst KEINE Aufgaben, sondern Festlegungen. In der
   *  Verwaltung ist die Beschlusslage oft wichtiger als das Protokoll. */
  decisions?: Array<{
    id: string; text: string;
    /** M497: Zu welchem TOP gehört der Beschluss — Kennung der Überschrift (fehlt sie, zählt `topText`); '' = bewusst
     *  ohne TOP. Fehlt das Feld ganz (ältere Beschlüsse), entscheidet die Wortregel (lib/protokollSchliff.ts). */
    top?: string;
    /** M497: Text der Überschrift bei der Zuordnung — Rückfall, wenn die Kennung nicht (mehr) passt */
    topText?: string;
  }>;
  /** M497: TOPs, die nur der Information dienen (ohne Beschluss, nie übergeben): Kennung der Überschrift oder
   *  `text:<normalisierter Text>` */
  infoTops?: string[];
  /** Externer Schreiber hat blocks geändert (Rück-Sync) — erzwingt Editor-Refresh */
  extEpoch?: number;
}

export interface MinutesData {
  /** Name der Reihe, z. B. „Jour Fixe Referat 21" */
  title: string;
  /** M187: Kartenfarbe wie bei Notizen — Paletten-Schlüssel … */
  color?: StickyColor;
  /** … bzw. freie Farbe (Hex); gesetzt gewinnt sie gegen die Palette */
  hex?: string;
  /** Neueste zuerst — die Reihenfolge hält sortEntries() */
  entries: MinutesEntry[];
  /** Gerade angezeigte Sitzung (id); fehlt ⇒ die neueste */
  current?: string;
  /** Feste Tagesordnung: erscheint in jeder neuen Sitzung vorstrukturiert */
  agenda?: string[];
  /** Rhythmus für den Datumsvorschlag der nächsten Sitzung */
  rhythm?: 'woche' | 'zweiwochen' | 'monat' | 'quartal' | '';
  /** Offene Punkte beim Anlegen automatisch übernehmen (Standard: an) */
  carryOpen?: boolean;
  /** M497: abgelehnte Personen-Vorschläge („Mia zur Runde hinzufügen?" → ×), klein geschrieben — wer später doch in
   *  die Runde kommt, fällt heraus */
  personenAbgelehnt?: string[];
  [key: string]: unknown;
}
export type MinutesNode = Node<MinutesData, 'minutes'>;

/** Zeiterfassung (M157): Arbeitszeit so unkompliziert wie möglich — ein
 *  laufender Abschnitt (end fehlt), Umschalten der Art beendet den alten und
 *  startet nahtlos den nächsten. Nacherfassen = Zeilen direkt editieren. */
export interface TimeSeg {
  id: string;
  /** ISO yyyy-mm-dd */
  date: string;
  /** Beginn in Minuten seit Mitternacht */
  start: number;
  /** Ende in Minuten — fehlt ⇒ läuft gerade */
  end?: number;
  /** Arbeit / Pause (M171: Fahrzeit & Dienstgeschäft entfernt — Altdaten
   *  werden per Migration v5 zu Arbeit mit Vermerk in der Bemerkung) */
  kind: 'arbeit' | 'pause';
  note?: string;
  /** M580: Fokus-Runde auf ein Ticket (Pfeil Kanban → Zeiterfassung) — Rückverweis auf das Ticket */
  ticket?: { boardId: string; nodeId: string; itemId: string };
}
/**
 * M574: Fokus-Runde der Zeiterfassung (25 oder 50 Minuten an einer Sache) und die kurze Pause danach. Gespeichert wird
 * das ENDE als Zeitpunkt — die Restzeit rechnet jedes Gerät selbst aus, so übersteht die Runde Neuladen und Abgleich.
 * Die Runde ist gewöhnliche Arbeitszeit: gebucht wird wie immer über die Abschnitte (`segs`), nichts davon schreibt
 * eine Uhr von selbst. Kein Zeitfeld im Sinn von lib/abgleichZeiten.ts: Nur wer die Runde startet, setzt sie.
 */
export interface TimeFokus {
  art: 'fokus' | 'pause';
  /** Ende als Zeitpunkt (ms seit 1970) */
  bis: number;
  /** geplante Länge in Minuten */
  min: number;
  /** woran gearbeitet wird — steht auch als Bemerkung am Abschnitt */
  aufgabe?: string;
  /** nur in der Pause: Länge der Runde davor — „Nächste Runde" nimmt sie wieder */
  runde?: number;
}
export interface TimeData {
  title: string;
  segs: TimeSeg[];
  /** Ansicht (M161): Tag = editierbares Protokoll, sonst verdichtete Summen */
  view?: 'tag' | 'woche' | 'monat' | 'jahr';
  /** M574: laufende Fokus-Runde oder Pause (fehlt ⇒ keine) */
  fokus?: TimeFokus;
  [key: string]: unknown;
}
export type TimeNode = Node<TimeData, 'time'>;

/** Eigene App (M158): eine per Drag & Drop eingebettete HTML-Datei, die in
 *  einer sandboxten iframe-Instanz läuft. Der Quelltext liegt wegen seiner
 *  Größe in IndexedDB (htmlStore) — hier stehen nur Name und Größe. */
export interface HtmlAppData {
  name: string;
  size: number;
  /** M159: Pfad der Kopie im Team-Ordner — fehlender Quelltext wird auf
   *  anderen Geräten von dort automatisch nachgeladen */
  ref?: string;
  /** M164: Quell-URL. Mit lokalem Quelltext = „Von der Quelle neu laden";
   *  OHNE lokalen Quelltext = Live-Modus (iframe lädt die URL direkt) */
  url?: string;
  /** M164: true = bewusst live einbetten (Quelle erlaubt kein Kopieren/CORS) */
  live?: boolean;
  /** M566: Kennzeichen des Quelltexts, gesetzt, wenn ein KI-Programm ihn über die MCP-Schnittstelle schreibt
   *  (mcp/motor.ts). Der Quelltext steht nicht in der Karte; erst dieses Feld macht eine neue Fassung zu einer
   *  Änderung der Karte, die der Abgleich bemerkt — mit ihr übernimmt er den mitgereisten Quelltext. */
  fassung?: string;
  [key: string]: unknown;
}
export type HtmlAppNode = Node<HtmlAppData, 'htmlapp'>;

/** Frame (M149): benannter Rahmen-Bereich, der Karten optisch gruppiert und
 *  beim Verschieben (am Titel gefasst) seinen Inhalt mitnimmt */
export interface FrameData {
  name: string;
  /** Pastell-Tönung (Hex) — fehlt ⇒ neutral */
  color?: string;
  /** M603: Aufbau-Schritte für die Rahmen-Reise (lib/aufbau.ts) — fehlt oder leer ⇒ alles ist sofort zu sehen */
  aufbau?: AufbauSchritt[];
  /** M606: Sprechernotizen für die Referentenansicht (nur für den Vortragenden, nie auf der Fläche) */
  notizen?: string;
  [key: string]: unknown;
}

/**
 * M603: Was ein Aufbau-Schritt zeigt (oder nimmt): eine Karte (auch Bild, Modul, kleinerer Rahmen), eine Verbindung oder
 * ein Freihand-Strich des Boards. `teil` ist für M605 frei (ein Teil IN einer Karte: Absatz, Ticket, Zeile) — wer ihn
 * nicht kennt, behandelt das Ziel wie die ganze Karte. Unbekannte `art` (spätere Fassungen) bleiben stehen und wirken nicht.
 */
export interface AufbauZiel { art: 'karte' | 'kante' | 'strich'; id: string; teil?: string }
/**
 * M603: Wie das Ziel erscheint (Eintritt), verschwindet (`ausblenden`) oder sich zeichnet. Eine spätere Fassung darf
 * weitere Werte setzen (M604: Bewegung, Hervorheben, Kamera) — wer sie nicht kennt, ändert an der Sichtbarkeit nichts.
 */
export type AufbauEffekt = 'einblenden' | 'wachsen' | 'von-links' | 'von-rechts' | 'von-oben' | 'von-unten' | 'zeichnen' | 'ausblenden'
  /** M604: gleitet zur Lage `nach` (nur Anzeige), pulsiert (wahlweise mit `abdunkeln`), fährt die Kamera auf `ansicht` */
  | 'bewegen' | 'hervorheben' | 'kamera';
/** M604: Punkt bzw. Ausschnitt bezogen auf die linke obere Ecke des Rahmens (beim Aufbau des Boards: Board-Punkte) */
export interface AufbauPunkt { x: number; y: number }
export interface AufbauAusschnitt { x: number; y: number; w: number; h: number }
/** M603: `klick` = eigener Schritt (Weiter), `mit` = zusammen mit dem vorigen Eintrag, `nach` = gleich nach dem vorigen */
export type AufbauStart = 'klick' | 'mit' | 'nach';
export interface AufbauSchritt {
  /** Kennung des Eintrags (Reihenfolge, Verweise späterer Fassungen) — nicht die des Ziels */
  id: string;
  ziel: AufbauZiel;
  effekt: AufbauEffekt | (string & {});
  start: AufbauStart;
  /** Dauer der Bewegung in ms — fehlt ⇒ Vorgabe je Effekt */
  dauer?: number;
  /** M604: Pause vor dem Eintrag in ms (0–20 000) — bei „nach vorigem": so lange nach dessen Ende */
  verzoegerung?: number;
  /** M604, `bewegen`: Ziel-Lage der Karte (linke obere Ecke), bezogen auf den Rahmen. Nur Anzeige — gespeichert bleibt
   *  die Lage der Karte; endet die Reise, steht sie wieder an ihrem Platz. */
  nach?: AufbauPunkt;
  /** M604, `hervorheben`: alles andere im Rahmen tritt bis zum nächsten Schritt zurück */
  abdunkeln?: boolean;
  /** M604, `kamera`: Ausschnitt, auf den die Kamera fährt (bezogen auf den Rahmen); fehlt ⇒ zurück auf den ganzen Rahmen.
   *  Das Ziel eines Kamera-Schritts ist der Rahmen selbst (beim Board: `#board`). */
  ansicht?: AufbauAusschnitt;
}
export type FrameNode = Node<FrameData, 'frame'>;

/** M373: Entscheidungs-Bubbles — Ideen als Blasen, Gruppen, Punkte-Abstimmung (Daten: lib/bubbles.ts) */
export type BubblesNode = Node<import('./lib/bubbles').BubblesData, 'bubbles'>;

/** M450: Eine Rufnummer der Kontakt-Karte — Art frei (Mobil, Dienstlich, Privat, Fax …) */
export interface KontaktTelefon { art?: string; nummer: string }
/** M450: Kontakt-Karte — eine Person mit Rufnummern, E-Mail, Anschrift; rein/raus als vCard (lib/vcard.ts) */
export interface KontaktData {
  name: string;
  funktion?: string;
  firma?: string;
  telefone: KontaktTelefon[];
  emails: string[];
  /** Anschrift, mehrzeilig */
  adresse?: string;
  web?: string;
  notiz?: string;
  /** Foto als eingebettetes Bild (nur data:image/…, lib/sicher.ts) */
  foto?: string;
  /** M575: die Visitenkarte als Bild — Vorder- und Rückseite (nur data:image/…, lib/sicher.ts; nicht das Porträt `foto`) */
  karteVorne?: string;
  karteHinten?: string;
  /** M575: Text, den die Erkennung auf der Visitenkarte fand (abgeleitet), und zu welchem Bild er gehört */
  karteText?: string;
  karteTextFuer?: string;
  [key: string]: unknown;
}
export type KontaktNode = Node<KontaktData, 'kontakt'>;

/** M500: Flüssige Schrift — ein kurzer Text als Flüssigkeit (Liquid Type; Daten: lib/fluessigDaten.ts) */
export type FluessigNode = Node<import('./lib/fluessigDaten').FluessigData, 'fluessig'>;


/** M501: Pixi, das Maskottchen — gespeichert werden nur die Optionen, nie der Zustand (Blick, Animation) */
export interface PixiData {
  /** Name unter der Figur (leer: keiner) */
  name?: string;
  /** Körperfarbe als Hex (lib/pixiBild.ts PIXI_FARBEN); ohne: Token --pixi-koerper */
  farbe?: string;
  /** false: schläft nie ein */
  schlafen?: boolean;
  [key: string]: unknown;
}
export type PixiNode = Node<PixiData, 'pixi'>;

/** M570: Mops oder Boxer (lib/hundeMotor.ts) — gespeichert werden nur die Optionen, nie der Zustand (Blick, Aktion) */
export interface HundData {
  /** welcher Hund (unbekannt: Mops, lib/sicher.ts) */
  rasse: 'mops' | 'boxer';
  /** Name unter der Figur (leer: keiner) */
  name?: string;
  /** false: nickt nie ein */
  schlafen?: boolean;
  [key: string]: unknown;
}
export type HundNode = Node<HundData, 'hund'>;

export type AppNode =
  (| NoteNode | EmailNode | ImageNode | FileNode | KanbanNode | PortalNode | ShapeNode | MermaidNode | GanttNode | CalendarNode | FrameNode | WeekNode | TimeNode | HtmlAppNode | MinutesNode | SheetNode | BubblesNode | KontaktNode | FluessigNode | PixiNode | HundNode)
  // Archiv (M87): Karten jedes Typs lassen sich als Ganzes „erledigt" ablegen —
  // deshalb ein gemeinsames Flag auf Node-Ebene statt in jedem data-Interface.
  // autoFit (M103): Auto-Größe — die Karte wächst mit ihrem Inhalt, bis der
  // Nutzer manuell zieht (das schaltet ab); wieder aktivierbar per Auswahl-Leiste.
  // Seit M111 STANDARD AN: undefined = an, false = manuell gebrochen.
  // font/fontSize (M200): Schrift & Textgröße pro Karte — kuratierte Stapel
  // statt endloser Font-Listen; undefined = Standard/M.
  // kachel (M298): Große Module (Kanban, Zeitplan, Wochenplan, Protokoll)
  // liegen als KACHEL mit Kennzahlen auf dem Board und öffnen sich im Fokus —
  // das Board hört auf, mit jedem Modul zu wachsen. kachelMass merkt sich die
  // Größe vor dem Zusammenklappen fürs Ausklappen.
  // winkel (M400): Die Karte liegt schräg – Grad im Uhrzeigersinn um ihre Mitte; fehlt ⇒ gerade (lib/drehung.ts).
  // angelegt/geaendert (M453): Zeitpunkt der Anlage bzw. der letzten INHALTLICHEN Änderung (ms, lib/kartenZeit.ts) —
  // fehlt bei Karten aus der Zeit davor („unbekannt").
  // ohneOrdnen (M463): „Nicht mit ordnen" – „Nach Themen ordnen" (lib/themenOrdnen.ts) lässt die Karte liegen.
  & { angelegt?: number; geaendert?: number; ohneOrdnen?: boolean; archived?: boolean; autoFit?: boolean; font?: CardFont; fontSize?: CardSize; kachel?: boolean; kachelMass?: { w: number; h: number }; winkel?: number };

/** M298: Modultypen, die sich zur Kachel zusammenklappen lassen */
export const KACHEL_TYPEN: ReadonlySet<string> = new Set(['kanban', 'gantt', 'week', 'minutes']);

/** M200: kuratierte Schrift-Stapel — alle offline (Kalam + Atkinson eingebettet) */
export type CardFont = 'serif' | 'lesbar' | 'hand' | 'mono';
export type CardSize = 's' | 'l' | 'xl';

export const KANBAN_COLS = ['To Do', 'Doing', 'Done'] as const;
/** Effektive Spalten eines Kanban-Boards — Default für alte Boards ohne `cols` */
export function kanbanCols(data: KanbanData): string[] {
  return data.cols && data.cols.length >= 2 ? data.cols : [...KANBAN_COLS];
}
/** Die letzte Spalte ist per Konvention immer die „Erledigt"-Spalte */
export function doneCol(data: KanbanData): number {
  return kanbanCols(data).length - 1;
}
export const isOpenItem = (item: KanbanItem, data: KanbanData): boolean => item.col < doneCol(data);

/**
 * M293: Spalte setzen und dabei das Erledigt-Datum pflegen — hinein in die
 * Erledigt-Spalte stempelt den Zeitpunkt, heraus löscht ihn wieder. Alle
 * Wege, auf denen ein Ticket erledigt wird (Pfeil, Ziehen, Ticket-Fenster,
 * Aufgaben-Zentrale, Auto-Abgleich), laufen hier durch — so hat die
 * Auto-Archivierung eine verlässliche Uhr statt einer geratenen.
 */
export function mitSpalte(it: KanbanItem, col: number, data: KanbanData, now: Date = new Date()): KanbanItem {
  const dc = doneCol(data);
  if (col >= dc) {
    // Schon erledigt und gestempelt (z. B. Umsortieren): Stempel bleibt
    return { ...it, col, erledigtAm: it.col >= dc && it.erledigtAm ? it.erledigtAm : now.toISOString() };
  }
  if (it.erledigtAm === undefined) return { ...it, col };
  const { erledigtAm: _weg, ...rest } = it;
  return { ...rest, col };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
