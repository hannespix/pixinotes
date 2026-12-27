/**
 * M215: Ticket-Ziehen für Maus UND Finger.
 *
 * Der bisherige Weg war HTML5-Drag-and-Drop (`draggable` + dragstart/drop).
 * Der feuert auf Touchscreens grundsätzlich nicht — weder iOS noch Android
 * kennen dort Drag-Events. Deshalb ließen sich Tickets nur mit der Maus
 * verschieben, und am Handy blieb nur der Umweg über das Ticket-Menü.
 *
 * Pointer-Events sprechen beide Eingabearten in einer API. Zwei Eigenheiten
 * muss man dabei bedienen:
 *
 * 1. Der Finger scrollt. Würde ein Zug sofort als Drag gelten, könnte man
 *    eine lange Spalte nicht mehr durchblättern. Darum startet der Drag am
 *    Finger erst nach kurzem Halten (wie in Trello), an der Maus dagegen
 *    sofort ab wenigen Pixeln Bewegung.
 * 2. Ohne Pointer-Capture verliert man den Zeiger, sobald er die Karte
 *    verlässt — genau das passiert beim Ziehen in eine andere Spalte.
 */

/** Wie lange der Finger stillhalten muss, bevor gezogen wird (ms) */
const HOLD_MS = 220;
/** Ab wie vielen Pixeln die Maus als „ziehend" gilt */
const MOUSE_SLOP = 6;
/** Wie weit der Finger währenddessen wackeln darf, ohne abzubrechen */
const HOLD_SLOP = 10;

export interface DropTarget {
  /** Spalten-Index unter dem Zeiger */
  col: number;
  /** Einfügeposition innerhalb der Spalte (0 = ganz oben) */
  index: number;
}

interface Options {
  /** Der Zug hat begonnen — ab hier Ticket als „in Bewegung" zeigen */
  onStart: () => void;
  /** Zeiger bewegt sich; Ziel ist null, wenn er über keiner Spalte steht */
  onMove: (target: DropTarget | null, x: number, y: number) => void;
  /** Losgelassen: ablegen (Ziel) oder abbrechen (null) */
  onDrop: (target: DropTarget | null) => void;
}

/** Welche Spalte und welche Einfügeposition liegen unter (x, y)? */
export function targetAt(x: number, y: number, root: HTMLElement | null): DropTarget | null {
  if (!root) return null;
  const cols = [...root.querySelectorAll<HTMLElement>('.kanban-col')];
  const colIdx = cols.findIndex((c) => {
    const r = c.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  if (colIdx < 0) return null;
  // Einfügeposition: vor dem ersten Ticket, dessen Mitte unter dem Zeiger liegt
  const items = [...cols[colIdx].querySelectorAll<HTMLElement>('.kanban-item')]
    .filter((el) => !el.classList.contains('dragging'));
  let index = items.length;
  for (let i = 0; i < items.length; i += 1) {
    const r = items[i].getBoundingClientRect();
    if (y < r.top + r.height / 2) { index = i; break; }
  }
  return { col: colIdx, index };
}

/**
 * Hängt einen Zug an ein Ticket. Rückgabe: der pointerdown-Handler.
 * `rootOf` liefert das Element, in dem die Spalten liegen (die Kanban-Karte).
 */
export function makeTicketDrag(rootOf: () => HTMLElement | null, opts: Options) {
  return (e: React.PointerEvent) => {
    // In Eingabefeldern und auf Knöpfen wird getippt, nicht gezogen
    const el = e.target as HTMLElement;
    if (el.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
    if (e.button !== undefined && e.button > 0) return; // nur linke Maustaste

    const node = e.currentTarget as HTMLElement;
    const startX = e.clientX;
    const startY = e.clientY;
    const touch = e.pointerType !== 'mouse';
    let dragging = false;
    let holdTimer = 0;

    /**
     * M390: Solange ein Ticket am Finger hängt, schwenkt das Board nicht mit.
     *
     * Außerhalb des Karten-Fokus beginnt mit dem Aufsetzen des Fingers auch die Schwenk-Geste des Boards (am Finger
     * darf man überall schwenken, auch über Karten). Griff nach der Haltezeit das Ticket, lief sie weiter: Das Board
     * wanderte unter dem Finger mit, die Zielspalte gleich dazu — das Ticket landete, wo es herkam. Die Schwenk-Geste
     * hört auf touchmove; der Zug selbst arbeitet mit Zeiger-Ereignissen. Ab dem Greifen kommen die touchmove
     * deshalb nicht mehr beim Board an.
     */
    // M618: … und die Spalten rollen nicht weg: Am Telefon lassen sie sich waagerecht rollen, der Finger gehört ab dem
    // Greifen aber dem Ticket. Der Hörer hängt deshalb schon ab dem Aufsetzen (nicht passiv), wirkt aber erst im Zug.
    const keinSchwenk = (ev: TouchEvent) => { if (!dragging) return; ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); };
    /** M618: Am Rand der rollenden Spalten geht es von selbst weiter — so erreicht der Finger auch die Spalte daneben */
    let rand = 0; let lx = startX; let ly = startY;
    const amRand = () => {
      const w = rootOf();
      if (!dragging || !w || w.scrollWidth <= w.clientWidth + 2) { rand = 0; return; }
      const r = w.getBoundingClientRect();
      const v = lx > r.right - 40 ? 1 : lx < r.left + 40 ? -1 : 0;
      const vor = w.scrollLeft;
      if (v) w.scrollLeft += v * 9;
      if (w.scrollLeft !== vor) opts.onMove(targetAt(lx, ly, w), lx, ly);
      rand = requestAnimationFrame(amRand);
    };

    const begin = () => {
      if (dragging) return;
      dragging = true;
      window.clearTimeout(holdTimer);
      try { node.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
      // Kurzes Rütteln als Rückmeldung, dass der Zug greift (nur wo vorhanden)
      navigator.vibrate?.(12);
      opts.onStart();
      rand = requestAnimationFrame(amRand);
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging) {
        const far = Math.hypot(dx, dy);
        // Finger: Bewegung vor Ablauf der Haltezeit heißt „scrollen", nicht ziehen
        if (touch) { if (far > HOLD_SLOP) cleanup(); return; }
        if (far < MOUSE_SLOP) return;
        begin();
      }
      ev.preventDefault(); // kein Textmarkieren/Scrollen während des Zugs
      lx = ev.clientX; ly = ev.clientY;
      opts.onMove(targetAt(ev.clientX, ev.clientY, rootOf()), ev.clientX, ev.clientY);
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const wasDragging = dragging;
      const target = wasDragging ? targetAt(ev.clientX, ev.clientY, rootOf()) : null;
      cleanup();
      if (wasDragging) opts.onDrop(target);
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const wasDragging = dragging;
      cleanup();
      if (wasDragging) opts.onDrop(null);
    };

    function cleanup() {
      dragging = false;
      cancelAnimationFrame(rand);
      window.clearTimeout(holdTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('touchmove', keinSchwenk, { capture: true });
      try { node.releasePointerCapture(e.pointerId); } catch { /* schon frei */ }
    }

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    if (touch) {
      window.addEventListener('touchmove', keinSchwenk, { capture: true, passive: false });
      holdTimer = window.setTimeout(begin, HOLD_MS);
    }
  };
}
