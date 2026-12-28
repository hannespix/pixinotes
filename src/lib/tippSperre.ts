/**
 * Ein Tipp, eine Wirkung. Der Tipp `e` hat gerade eine Karte nach vorn geholt; was danach noch von ihm kommt — oder von
 * einem zweiten Tipp an derselben Stelle —, gehört nicht dem Inhalt, der jetzt unter dem Finger liegt.
 *
 * M521: Doppeltipp — der zweite Tipp kam an, während die Karte schon aufging, und traf, was dann unter dem Finger
 * lag (im Kanban verschob er ein Ticket oder löschte eine Spalte). Eine halbe Sekunde lang gehört kein Tipp dem
 * Inhalt: so lange fährt die Kamera ohnehin noch. Gemessen wird an der Zeit der EREIGNISSE, nicht mit einer Uhr —
 * das Aufgehen der Karte kann den Browser länger beschäftigen, der zweite Tipp wartet dann schon in der Schlange.
 * M617: … und an derselben Stelle. Ein Doppeltipp trifft, wo der erste traf; wer sich vertippt hat und gleich oben auf ✕
 * geht, dessen Tipp wurde eine halbe Sekunde lang verschluckt (Nachtlauf m614 H2: die Karte blieb offen).
 * M622: `klickFolgt` — der Sprung zur Nachbarkarte geschieht schon beim Loslassen; der Klick DESSELBEN Tipps träfe
 * sonst die Karte, die eben erst greifbar wurde.
 */
export function tippSperre(e: { timeStamp: number; clientX: number; clientY: number }, klickFolgt = false): void {
  const arten = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick'];
  let unten = klickFolgt;   // der Druck dieses Tipps wurde geschluckt — dann auch sein Loslassen und sein Klick
  const stopp = (ev: Event) => {
    const p = ev as MouseEvent;
    if (ev.type === 'pointerdown') unten = ev.timeStamp - e.timeStamp < 500 && Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 48;
    if (!unten) { if (ev.type === 'pointerdown') for (const a of arten) window.removeEventListener(a, stopp, true); return; }
    ev.stopPropagation(); ev.preventDefault();
  };
  for (const a of arten) window.addEventListener(a, stopp, true);
}
