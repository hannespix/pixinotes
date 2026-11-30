// M549: Inhalte von Dokumenten in der Suche (Strg+K) — der kleine Teil, den die Suche im Start-Paket braucht.
//
// PDFs (Textebene), Word-Dokumente, Excel-Mappen und Text-Dateien auf Datei-Karten werden im Leerlauf ausgelesen
// (dokumentSuche.ts, nachgeladen; das Auslesen selbst in dokumentTextLesen.ts). Der Text liegt je Gerät in einer
// eigenen IndexedDB, nicht im Board-Stand: Er wäre oft hunderttausende Zeichen groß, ließe den localStorage-Stand
// platzen (M532) und kostete bei jedem Abgleich mit dem Konto Verkehr (M524/M529). Er ist jederzeit aus der Datei
// neu zu gewinnen — darum reist er nicht mit; jedes Gerät, das die Datei hat, liest sie selbst.
//
// Hier liegen nur: die Einstellung, der Text im Arbeitsspeicher (nach dem ersten Öffnen der Suche aus der Ablage
// geladen) und der Fingerabdruck, an dem ein geänderter Inhalt erkannt wird.
import { useSyncExternalStore } from 'react';
import type { AppNode } from '../types';
import { vorschauArt } from './fileStore';

export interface DokumentText {
  /** Fingerabdruck der Datei, aus der der Text stammt */
  fp: string;
  /** Text je Seite (PDF, Word); bei Text-Dateien und Tabellen genau ein Eintrag ohne Seitennummer */
  seiten: string[];
  /** Die Einträge in `seiten` sind echte Seiten (Seite 1, 2, …) */
  nummern: boolean;
  /** PDF ohne Textebene (vermutlich gescannt) — nichts zu finden, das soll die Suche sagen */
  gescannt?: boolean;
  /** Ließ sich nicht lesen (beschädigt, verschlüsselt) */
  fehler?: boolean;
  /** Mehr Seiten oder Zeichen, als ausgelesen wurden */
  gekuerzt?: boolean;
  am: number;
}

/* ───────────── Einstellung ───────────── */

const SCHLUESSEL = 'pixinotes-dokumentsuche';
const hoerer = new Set<() => void>();
const melde = () => hoerer.forEach((f) => f());
const hoeren = (f: () => void) => { hoerer.add(f); return () => { hoerer.delete(f); }; };

/** Vorgabe: an — wer Strg+K benutzt, erwartet, dass ein Wort aus der eingefügten PDF gefunden wird */
export function dokumentSucheAn(): boolean {
  try { return localStorage.getItem(SCHLUESSEL) !== 'aus'; } catch { return true; }
}

/** Aus: nichts mehr auslesen, gespeicherte Texte löschen. An: im Leerlauf (wieder) auslesen. */
export function setDokumentSucheAn(an: boolean): void {
  try { localStorage.setItem(SCHLUESSEL, an ? 'an' : 'aus'); } catch { /* privates Fenster */ }
  if (!an) { DOK.texte.clear(); DOK.falt.clear(); }
  DOK.version += 1;
  melde();
  void import('./dokumentSuche').then((m) => { if (an) m.dokumentSucheStarten(800); else void m.dokumentTexteLoeschen(); }).catch(() => {});
}

export function useDokumentSucheAn(): boolean {
  return useSyncExternalStore(hoeren, dokumentSucheAn, () => true);
}

/* ───────────── Arbeitsspeicher ───────────── */

/** Gemeinsamer Zustand mit dokumentSuche.ts */
export const DOK = {
  /** Karten-Kennung → ausgelesener Text */
  texte: new Map<string, DokumentText>(),
  /** Karten-Kennung → gefalteter Gesamttext (M534), einmal je Text gebildet */
  falt: new Map<string, string>(),
  /** Ist die Ablage in den Arbeitsspeicher geladen? */
  geladen: false,
  version: 0,
};

/** Neuer Text da (oder weg): die offene Suche baut ihren Index neu */
export function dokumentTexteGeaendert(): void {
  DOK.version += 1;
  melde();
}

/** Ändert sich mit jedem neuen Text — für die Suche, damit sie nachzieht, ohne neu geöffnet zu werden */
export function useDokumentTexteStand(): number {
  return useSyncExternalStore(hoeren, () => DOK.version, () => 0);
}

/* ───────────── Welche Karten ───────────── */

export type DokumentArt = 'pdf' | 'docx' | 'xlsx' | 'text';

export function dokumentArt(n: AppNode): DokumentArt | null {
  if (n.type !== 'file') return null;
  const d = n.data;
  const name = String(d.name ?? '').toLowerCase();
  const v = vorschauArt(name, d.mime);
  if (v === 'pdf') return 'pdf';
  if (name.endsWith('.docx')) return 'docx';
  if (name.endsWith('.xlsx')) return 'xlsx';
  if (v === 'text') return 'text';
  return null;
}

/** Kurzer Fingerabdruck (Länge + Stichproben) — wie beim Text in Bildern (M452) */
function streuwert(s: string): string {
  let h = 5381;
  const schritt = Math.max(1, Math.floor(s.length / 4096));
  for (let i = 0; i < s.length; i += schritt) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}-${h.toString(36)}`;
}

export function dokumentFingerabdruck(n: AppNode): string {
  if (n.type !== 'file') return '';
  const d = n.data;
  return d.dataUrl ? streuwert(d.dataUrl) : `datei-${d.size}-${streuwert(String(d.name ?? ''))}`;
}

/** Der ausgelesene Text dieser Karte — nur, wenn er zur aktuellen Datei gehört und die Suche ihn nutzen darf */
export function dokumentText(n: AppNode): DokumentText | undefined {
  if (n.type !== 'file' || !dokumentSucheAn()) return undefined;
  const t = DOK.texte.get(n.id);
  return t && t.fp === dokumentFingerabdruck(n) ? t : undefined;
}
