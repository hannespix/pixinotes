/**
 * M574: Fokus-Runde der Zeiterfassung — 25 oder 50 Minuten an einer Sache, danach ein ruhiger Pausenhinweis.
 *
 * Leitgedanken:
 *  - Die Runde ist gewöhnliche Arbeitszeit. Gebucht wird über die Abschnitte der Zeiterfassung (`segs`), wie beim
 *    Start-/Stop-Knopf: Die Runde startet (oder übernimmt) einen Arbeits-Abschnitt, die Pause danach ist ein
 *    Pausen-Abschnitt. Die Aufgabe steht als Bemerkung am Abschnitt.
 *  - Gespeichert wird das ENDE der Runde (`fokus.bis`), nichts zählt herunter: Die Runde übersteht Neuladen und
 *    Abgleich, ein zweites Gerät zeigt dieselbe Restzeit.
 *  - Keine Uhr schreibt von selbst (M524: was von selbst entsteht, löst kein Hochladen aus): Am Ende der Runde ändert
 *    sich nur die Anzeige; geschrieben wird erst, wenn jemand „5 Minuten Pause" oder „Weiter arbeiten" drückt.
 *  - EIN Wecker für alle Runden (ein setTimeout bis zum nächsten Ende), nur solange eine Runde läuft. Er meldet das
 *    Ende als Hinweis in der App und als Fenster-Ereignis (lib/arbeitsEreignis.ts) — darauf hören Mops und Boxer.
 */
import { tagLokal } from './tag';
import { uid, type TimeData, type TimeFokus, type TimeSeg } from '../types';
import { useBoard, hinweisMitKnopf } from '../store';
import { arbeitMelden, phaseMelden } from './arbeitsEreignis';
import { notifyBrowser } from './tasks';
import { t } from './sprache';

/** Längen einer Runde in Minuten */
export const FOKUS_LAENGEN = [25, 50] as const;
/** vorgeschlagene Pause nach einer Runde */
export const PAUSE_MIN = 5;
/** So lange nach dem Ende zeigt die Karte den Vorschlag noch; danach gilt die Runde als vergessen */
export const VORSCHLAG_MS = 60 * 60_000;
/** Wer das Ende um mehr als das verpasst hat (Rechner schlief, Seite neu geladen), bekommt keinen Hinweis mehr — die Karte zeigt es */
const SPAET_MS = 3 * 60_000;
const MERK_KEY = 'pixinotes-fokus';

const minDesTages = (d: Date): number => d.getHours() * 60 + d.getMinutes();
const tagDavor = (d: Date): string => { const g = new Date(d); g.setDate(g.getDate() - 1); return tagLokal(g); };

/** Die Runde einer Karte — nur, wenn sie die erwartete Gestalt hat (Daten von außen, M522) */
export function fokusVon(data: { fokus?: unknown } | null | undefined): TimeFokus | null {
  const f = data?.fokus as Partial<TimeFokus> | undefined;
  if (!f || typeof f !== 'object') return null;
  if ((f.art !== 'fokus' && f.art !== 'pause') || typeof f.bis !== 'number' || !Number.isFinite(f.bis)) return null;
  const min = typeof f.min === 'number' && f.min > 0 && f.min <= 600 ? f.min : f.art === 'pause' ? PAUSE_MIN : FOKUS_LAENGEN[0];
  return {
    art: f.art, bis: f.bis, min,
    ...(typeof f.aufgabe === 'string' && f.aufgabe.trim() ? { aufgabe: f.aufgabe.trim().slice(0, 200) } : {}),
    ...(typeof f.runde === 'number' && f.runde > 0 && f.runde <= 600 ? { runde: f.runde } : {}),
  };
}

export interface FokusStand { fokus: TimeFokus; laeuft: boolean; restMs: number }
/** Was die Karte gerade zeigt: läuft die Runde, oder steht der Vorschlag danach (höchstens eine Stunde lang)? */
export function fokusStand(data: { fokus?: unknown } | null | undefined, jetzt = Date.now()): FokusStand | null {
  const fokus = fokusVon(data);
  if (!fokus) return null;
  const restMs = fokus.bis - jetzt;
  if (restMs <= -VORSCHLAG_MS) return null;
  return { fokus, laeuft: restMs > 0, restMs: Math.max(0, restMs) };
}

/** Restzeit als mm:ss (aufgerundet: „25:00" beim Start, „00:01" in der letzten Sekunde) */
export function restText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** Uhrzeit eines Zeitpunkts als hh:mm */
export const uhrzeit = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/* ---------- Abschnitte ---------- */

/** Laufenden Abschnitt beenden (falls über Mitternacht vergessen: am Ende des Tages) */
export function laufendenSchliessen(liste: readonly TimeSeg[], jetzt = new Date()): TimeSeg[] {
  const heute = tagLokal(jetzt); const m = minDesTages(jetzt);
  return liste.flatMap((s) => {
    if (s.end !== undefined) return [s];
    if (s.date === heute) return [{ ...s, end: Math.max(s.start, m) }];
    // M390: Über Mitternacht gearbeitet — der Abschnitt endet um Mitternacht, und die Zeit seither steht als
    // eigener Abschnitt am heutigen Tag. Vorher fiel alles nach 0 Uhr weg (22:00–01:00 ergab 1:59 statt 3:00).
    // Älter als gestern heißt „vergessen": Dann bleibt es beim Ende des Tages.
    if (s.date === tagDavor(jetzt)) {
      return [{ ...s, end: 1440 }, ...(m > 0 ? [{ id: uid(), date: heute, start: 0, end: m, kind: s.kind, ...(s.note ? { note: s.note } : {}) }] : [])];
    }
    return [{ ...s, end: 1439 }];
  });
}

const segsVon = (data: Pick<TimeData, 'segs'>): TimeSeg[] => (Array.isArray(data.segs) ? data.segs : []);

/**
 * Fokus-Runde starten. Läuft schon Arbeit, übernimmt die Runde den Abschnitt — außer es ist eine Aufgabe genannt, die
 * dort nicht steht: Dann beginnt ein eigener Abschnitt mit der Aufgabe als Bemerkung (was davor lief, gehört nicht
 * zu ihr). Läuft eine Pause oder nichts, beginnt Arbeit.
 */
export function fokusStarten(data: Pick<TimeData, 'segs'>, min: number, aufgabe = '', jetzt = new Date()): Pick<TimeData, 'segs' | 'fokus'> {
  const segs = segsVon(data);
  const heute = tagLokal(jetzt); const m = minDesTages(jetzt);
  const note = aufgabe.trim().slice(0, 200);
  const lauf = segs.find((s) => s.end === undefined);
  const neu = (): TimeSeg => ({ id: uid(), date: heute, start: m, kind: 'arbeit', ...(note ? { note } : {}) });
  let next = segs;
  if (lauf && lauf.kind === 'arbeit' && lauf.date === heute) {
    if (note && (lauf.note ?? '').trim() !== note) {
      next = lauf.start === m && !(lauf.note ?? '').trim()
        ? segs.map((s) => (s === lauf ? { ...s, note } : s))            // eben erst gestartet: derselbe Abschnitt
        : [...laufendenSchliessen(segs, jetzt), neu()];
    }
  } else {
    next = [...laufendenSchliessen(segs, jetzt), neu()];
  }
  return { segs: next, fokus: { art: 'fokus', bis: jetzt.getTime() + min * 60_000, min, ...(note ? { aufgabe: note } : {}) } };
}

/** Die vorgeschlagene Pause: Arbeit endet jetzt (damit ist die Runde gebucht), ein Pausen-Abschnitt läuft */
export function pauseStarten(data: Pick<TimeData, 'segs' | 'fokus'>, jetzt = new Date(), min = PAUSE_MIN): Pick<TimeData, 'segs' | 'fokus'> {
  const davor = fokusVon(data);
  const aufgabe = davor?.aufgabe;
  const runde = davor?.art === 'fokus' ? davor.min : davor?.runde;
  return {
    segs: [...laufendenSchliessen(segsVon(data), jetzt), { id: uid(), date: tagLokal(jetzt), start: minDesTages(jetzt), kind: 'pause' }],
    fokus: { art: 'pause', bis: jetzt.getTime() + min * 60_000, min, ...(aufgabe ? { aufgabe } : {}), ...(runde ? { runde } : {}) },
  };
}

/**
 * Nach der Pause (oder statt ihr) weiterarbeiten. Läuft schon Arbeit, bleibt der Abschnitt; sonst beginnt einer — mit
 * der Aufgabe der Runde als Bemerkung. `runde`: gleich die nächste Runde dieser Länge anhängen.
 */
export function weiterArbeiten(data: Pick<TimeData, 'segs' | 'fokus'>, jetzt = new Date(), runde?: number): Pick<TimeData, 'segs' | 'fokus'> {
  const segs = segsVon(data);
  const aufgabe = fokusVon(data)?.aufgabe;
  const lauf = segs.find((s) => s.end === undefined);
  const next = lauf && lauf.kind === 'arbeit' && lauf.date === tagLokal(jetzt)
    ? segs
    : [...laufendenSchliessen(segs, jetzt), { id: uid(), date: tagLokal(jetzt), start: minDesTages(jetzt), kind: 'arbeit' as const, ...(aufgabe ? { note: aufgabe } : {}) }];
  return { segs: next, fokus: runde ? { art: 'fokus', bis: jetzt.getTime() + runde * 60_000, min: runde, ...(aufgabe ? { aufgabe } : {}) } : undefined };
}

/**
 * Seit wann wird ohne Pause gearbeitet (ms)? Der laufende Arbeits-Abschnitt samt allen, die lückenlos davor liegen
 * (eine Fokus-Runde mit Aufgabe teilt den Abschnitt, die Arbeit läuft durch). null: es läuft keine Arbeit.
 */
export function phaseSeit(liste: readonly TimeSeg[], jetzt = new Date()): number | null {
  const lauf = liste.find((s) => s.end === undefined);
  if (!lauf || lauf.kind !== 'arbeit' || lauf.date !== tagLokal(jetzt)) return null;
  let start = lauf.start;
  for (let i = 0; i < 50; i++) {
    const davor = liste.find((s) => s !== lauf && s.kind === 'arbeit' && s.date === lauf.date && s.end === start && s.start < start);
    if (!davor) break;
    start = davor.start;
  }
  const d = new Date(jetzt); d.setHours(0, 0, 0, 0);
  return d.getTime() + start * 60_000;
}

/* ---------- Die Karte im Stand: ein gezielter Blick, kein Abo ---------- */

function karteFinden(id: string): { boardId: string; data: TimeData } | null {
  for (const b of useBoard.getState().boards) {
    const n = b.nodes.find((k) => k.id === id);
    if (n) return n.type === 'time' ? { boardId: b.id, data: n.data as TimeData } : null;
  }
  return null;
}
/** Gibt es die Karte noch (die Karte fragt beim Aushängen: gelöscht oder nur das Board gewechselt?) */
export const karteGibtEs = (id: string): boolean => !!karteFinden(id);

function schreiben(id: string, patch: (d: TimeData) => Partial<TimeData>): void {
  const k = karteFinden(id);
  if (!k) return;
  const neu = patch(k.data);
  useBoard.getState().updateNodeDataOnBoard(k.boardId, id, neu);
  // Die Karte ist vielleicht gar nicht im Bild (anderes Board): der Wecker erfährt es hier
  fokusMerken(id, fokusVon(karteFinden(id)?.data));
}
/** „5 Minuten Pause" — aus dem Hinweis oder von der Karte */
export const pauseJetzt = (id: string): void => schreiben(id, (d) => pauseStarten(d));
/** „Weiter arbeiten" — aus dem Hinweis oder von der Karte */
export const weiterJetzt = (id: string, runde?: number): void => schreiben(id, (d) => weiterArbeiten(d, new Date(), runde));

/* ---------- Wecker ---------- */

const runden = new Map<string, TimeFokus>();
const gemeldet = new Set<string>();
let timer = 0;
/** Prüfreihe: wie viele Zeitgeber der Wecker gestellt hat und ob gerade einer läuft */
export const weckerZaehler = { gestellt: 0, laeuft: false, gemeldet: 0 };
(globalThis as { __pnFokus?: typeof weckerZaehler }).__pnFokus = weckerZaehler;

const marke = (id: string, f: TimeFokus) => `${id}|${f.art}|${f.bis}`;

function merken(): void {
  try {
    if (runden.size) localStorage.setItem(MERK_KEY, JSON.stringify([...runden.keys()]));
    else localStorage.removeItem(MERK_KEY);
  } catch { /* privates Fenster: dann eben kein Hinweis nach dem Neuladen auf einem anderen Board */ }
}

function planen(): void {
  if (timer) { window.clearTimeout(timer); timer = 0; }
  weckerZaehler.laeuft = false;
  let naechst = Infinity;
  for (const [id, f] of runden) if (!gemeldet.has(marke(id, f))) naechst = Math.min(naechst, f.bis);
  if (naechst === Infinity) return;
  timer = window.setTimeout(faellig, Math.min(2_000_000_000, Math.max(0, naechst - Date.now()) + 30));
  weckerZaehler.gestellt += 1;
  weckerZaehler.laeuft = true;
}

function faellig(): void {
  timer = 0;
  const jetzt = Date.now();
  for (const [id, f] of [...runden]) {
    if (f.bis > jetzt || gemeldet.has(marke(id, f))) continue;
    gemeldet.add(marke(id, f));
    // Gilt die Runde noch? (Die Karte kann inzwischen von einem anderen Gerät geändert oder gelöscht worden sein)
    const akt = fokusVon(karteFinden(id)?.data);
    if (!akt || akt.bis !== f.bis || akt.art !== f.art) { runden.delete(id); continue; }
    if (jetzt - f.bis <= SPAET_MS) endeMelden(id, f);
  }
  merken();
  planen();
}

function endeMelden(id: string, f: TimeFokus): void {
  weckerZaehler.gemeldet += 1;
  const zeigen = () => {
    // Inzwischen gehandelt (Pause genommen, Runde beendet)? Dann ist der Hinweis überholt
    const akt = fokusVon(karteFinden(id)?.data);
    if (!akt || akt.bis !== f.bis || akt.art !== f.art) return;
    if (f.art === 'fokus') {
      const text = f.aufgabe
        ? t(`Fokus-Runde geschafft: ${f.min} Minuten an „${f.aufgabe}“. Zeit für eine kurze Pause.`)
        : t(`Fokus-Runde geschafft: ${f.min} Minuten. Zeit für eine kurze Pause.`);
      hinweisMitKnopf(text, t(`${PAUSE_MIN} Minuten Pause`), () => pauseJetzt(id), 20_000);
    } else {
      hinweisMitKnopf(t('Die Pause ist vorbei.'), t('Weiter arbeiten'), () => weiterJetzt(id), 20_000);
    }
  };
  if (typeof document !== 'undefined' && document.hidden) {
    // Niemand sieht hin: Systemmitteilung, falls der Nutzer sie der App schon erlaubt hat (Aufgaben-Zentrale) — hier
    // wird nicht neu gefragt. Der Hinweis in der App wartet, bis das Fenster wieder vorn ist.
    notifyBrowser('PixiNotes', f.art === 'fokus' ? t('Fokus-Runde geschafft. Zeit für eine kurze Pause.') : t('Die Pause ist vorbei.'));
    const wieder = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', wieder); zeigen(); };
    document.addEventListener('visibilitychange', wieder);
  } else zeigen();
  arbeitMelden(f.art === 'fokus' ? 'pause' : 'weiter');
}

/** Die Karte meldet ihre Runde (oder dass keine mehr läuft). Ruft sich gefahrlos mehrfach mit demselben Stand. */
export function fokusMerken(id: string, fokus: TimeFokus | null | undefined): void {
  const alt = runden.get(id);
  // Nur Runden, die noch laufen, brauchen den Wecker (eine abgelaufene zeigt die Karte von selbst)
  const neu = fokus && fokus.bis > Date.now() - SPAET_MS ? fokus : null;
  if (!neu) { if (!alt) return; runden.delete(id); }
  else {
    if (alt && alt.bis === neu.bis && alt.art === neu.art) return;
    runden.set(id, neu);
  }
  merken();
  planen();
}

/** Nach dem Neuladen: Runden, die dieses Gerät kannte, wieder aufnehmen — auch wenn ihr Board gerade nicht offen ist */
export function weckerAusSpeicher(): void {
  let ids: unknown;
  try { ids = JSON.parse(localStorage.getItem(MERK_KEY) ?? '[]'); } catch { ids = []; }
  if (!Array.isArray(ids)) ids = [];
  let fund = false;
  for (const id of ids as unknown[]) {
    if (typeof id !== 'string') continue;
    const k = karteFinden(id);
    const f = fokusVon(k?.data);
    if (f && f.bis > Date.now() - SPAET_MS) { runden.set(id, f); fund = true; }
    if (k) phaseMelden(id, phaseSeit(Array.isArray(k.data.segs) ? k.data.segs : []));
  }
  merken();
  if (fund) planen();
}
