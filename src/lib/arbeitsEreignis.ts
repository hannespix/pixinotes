/**
 * M574: Was bei der Arbeit passiert — als Fenster-Ereignis, genau dort gemeldet, wo es geschieht.
 *
 * Mops, Boxer und Pixi sollen auf Arbeit reagieren (Pause fällig, Ticket erledigt), ohne dass irgendetwas den Stand
 * beobachtet (M525: kein Store-Abo über alles). Darum melden die Stellen selbst, an denen der Nutzer handelt:
 *   · `erledigt`  ein Ticket landet in der Erledigt-Spalte, eine Aufgabe wird in der Zentrale abgehakt
 *                 (`klein`: nur ein Punkt der Checkliste im Ticket)
 *   · `pause`     eine Fokus-Runde ist zu Ende
 *   · `weiter`    die Pause danach ist vorbei
 *   · `phase`     die laufende Arbeitsphase hat sich geändert (Start, Stop, Pause) — siehe `phasen()`
 *   · `gewonnen`  eine Ideen-Runde ist ausgewertet (M591) — `x`/`y`: wo die Siegerblase auf dem Bildschirm steht
 * Was vom Abgleich, vom Live-Team oder aus „Rückgängig" kommt, läuft nicht über diese Stellen und meldet nichts.
 *
 * Bewusst winzig und ohne Zeitgeber: Hört niemand zu (kein Hund, kein Pixi auf dem Board), kostet eine Meldung nichts.
 */
export const ARBEIT_EREIGNIS = 'pixinotes:arbeit';
export type ArbeitAnlass = 'erledigt' | 'pause' | 'weiter' | 'phase' | 'gewonnen';
export interface ArbeitDetail { anlass: ArbeitAnlass; klein?: boolean; x?: number; y?: number }

export function arbeitMelden(anlass: ArbeitAnlass, klein = false): void {
  if (typeof window === 'undefined') return;
  try { window.dispatchEvent(new CustomEvent<ArbeitDetail>(ARBEIT_EREIGNIS, { detail: klein ? { anlass, klein } : { anlass } })); } catch { /* sehr alter Browser */ }
}

/** M591: Die Abstimmung einer Ideen-Runde ist ausgewertet — Pixi schaut zur Siegerblase (Bildschirm-Punkt) und freut sich */
export function gewonnenMelden(x: number, y: number): void {
  if (typeof window === 'undefined') return;
  try { window.dispatchEvent(new CustomEvent<ArbeitDetail>(ARBEIT_EREIGNIS, { detail: { anlass: 'gewonnen', x, y } })); } catch { /* sehr alter Browser */ }
}

/**
 * Laufende Arbeitsphasen: je Zeiterfassungs-Karte der Zeitpunkt (ms), seit dem ohne Pause gearbeitet wird. Die Karte
 * trägt es ein, sobald sie es weiß (lib/fokusRunde.ts → `phaseSeit`); wer es braucht (lib/hundeTakt.ts: „nach 50
 * Minuten bettelt der Mops"), liest es bei `phase` und stellt seinen eigenen Zeitgeber — hier läuft keiner.
 */
const laufend = new Map<string, number>();
export function phaseMelden(id: string, seit: number | null): void {
  if (seit === null ? !laufend.has(id) : laufend.get(id) === seit) return;
  if (seit === null) laufend.delete(id); else laufend.set(id, seit);
  arbeitMelden('phase');
}
export const phasen = (): ReadonlyMap<string, number> => laufend;
