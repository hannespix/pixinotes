import { useEffect, useState } from 'react';
import { taste } from '../lib/tasten';

/**
 * Globales Tooltip-System: fängt jedes [title]-Attribut der App ab und zeigt
 * statt des winzigen Browser-Tooltips eine gestylte, gut lesbare Sprechblase
 * (450 ms Verzögerung, Viewport-geklemmt). Der native Tooltip wird unterdrückt,
 * indem title beim ersten Hover nach data-tip verschoben wird — so bleiben
 * ALLE bestehenden Beschreibungen ohne Umbau erhalten.
 * M175: Auf Touch-Geräten zeigt LANGES DRÜCKEN (500 ms, ohne Wegbewegen) die
 * Sprechblase — wie bei Android-Symbolleisten. Der nach dem Loslassen fällige
 * Klick wird unterdrückt: Nachschlagen löst die Aktion NICHT aus.
 */
interface Tip { text: string; x: number; y: number; below: boolean; taste?: string }

/**
 * M251: Trägt das Element ein `data-taste="<Kürzel-Kennung>"`, hängt die
 * Sprechblase das passende Tastenkürzel an — die Schreibweise kommt aus
 * tasten.ts, damit sie sich nie von der tatsächlichen Belegung löst.
 */
const kuerzelVon = (el: HTMLElement) => (el.dataset.taste ? taste(el.dataset.taste) : undefined);

/**
 * M389: Der title ist bei Knöpfen, die nur ein Zeichen zeigen, zugleich ihr NAME (für Vorlese-Programme und
 * Sprachsteuerung). Wandert er nach data-tip, wäre der Knopf danach namenlos — also bleibt er als aria-label.
 */
function nameSichern(el: HTMLElement, title: string) {
  if (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby')) return;
  if (!el.matches('button, a, [role="button"], input, select, summary')) return;
  if ((el.textContent ?? '').trim()) return;
  el.setAttribute('aria-label', title.split(' — ')[0].split(' (')[0].trim() || title);
}

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    let timer = 0;
    let currentEl: HTMLElement | null = null;

    const show = (el: HTMLElement) => {
      const text = el.dataset.tip;
      // M296: Ist das Element inzwischen weg (Leiste verschwunden, Fenster
      // aufgegangen), gibt es nichts mehr zu erklären
      if (!text || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      const below = r.top < 70; // oben kein Platz → unter dem Element zeigen
      setTip({ text, x: r.left + r.width / 2, y: below ? r.bottom + 9 : r.top - 9, below, taste: kuerzelVon(el) });
    };

    const hide = () => {
      window.clearTimeout(timer);
      currentEl = null;
      setTip(null);
    };

    const over = (e: MouseEvent) => {
      // M440: Mit gedrückter Taste wird gezogen, nicht gezeigt — sonst schwebte eine Sprechblase über der Kachel
      if (e.buttons !== 0) { if (currentEl) hide(); return; }
      const el = (e.target as HTMLElement | null)?.closest?.('[title], [data-tip]') as HTMLElement | null;
      if (!el) return;
      // nativen Browser-Tooltip abschalten: title einmalig nach data-tip verschieben
      const title = el.getAttribute('title');
      if (title) {
        el.dataset.tip = title;
        nameSichern(el, title);
        el.removeAttribute('title');
      }
      if (el === currentEl) return;
      currentEl = el;
      window.clearTimeout(timer);
      setTip(null);
      timer = window.setTimeout(() => show(el), 450);
    };

    const out = (e: MouseEvent) => {
      if (!currentEl) return;
      const to = e.relatedTarget as Node | null;
      if (to && currentEl.contains(to)) return; // nur Kind-Wechsel — bleiben
      if (currentEl.contains(e.target as Node)) hide();
    };

    /**
     * M248: Ein Klick nimmt die Sprechblase weg.
     *
     * Sonst bleibt sie stehen, während sich unter ihr das Menü öffnet, das
     * sie gerade erklärt hat — und verdeckt genau dessen erste Zeilen
     * (User-Screenshot: „Über PixiNotes …" lag über dem geöffneten Menü).
     * Wer geklickt hat, weiß ohnehin, was der Knopf tut.
     */
    // M622: `currentEl` bleibt gesetzt — erklärt wird der geklickte Knopf erst wieder, wenn die Maus ihn verlassen hat. „Fertig (Esc)“
    // lag sonst auf der Leiste, die der Klick auf ⋮ eben geöffnet hatte.
    const beiKlick = (e: Partial<PointerEvent>) => { if (e.pointerType !== 'touch') { const el = currentEl; hide(); currentEl = el; } };
    document.addEventListener('pointerdown', beiKlick, true);
    // M296: Auch ein Tastendruck nimmt sie weg — Alt+T öffnete die
    // Aufgaben-Zentrale, und die Sprechblase der Auswahl-Leiste blieb stehen,
    // obwohl die Leiste längst weg war (Bildschirmfoto der UI-Durchsicht).
    document.addEventListener('keydown', hide, true);
    document.addEventListener('mouseover', over, true);
    document.addEventListener('mouseout', out, true);
    document.addEventListener('mousedown', beiKlick, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      document.removeEventListener('pointerdown', beiKlick, true);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('mouseover', over, true);
      document.removeEventListener('mouseout', out, true);
      document.removeEventListener('mousedown', beiKlick, true);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
      window.clearTimeout(timer);
    };
  }, []);

  // M175: Long-Press-Tooltips für Touch (auch Hybrid-Geräte: any-pointer)
  useEffect(() => {
    if (!window.matchMedia('(any-pointer: coarse)').matches) return;
    let timer = 0;
    let hideTimer = 0;
    let el: HTMLElement | null = null;
    let sx = 0;
    let sy = 0;
    let shown = false;

    const hide = () => {
      window.clearTimeout(timer);
      window.clearTimeout(hideTimer);
      shown = false;
      el = null;
      setTip(null);
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      hide(); // neuer Finger räumt einen stehenden Tipp weg
      const t = (e.target as HTMLElement | null)?.closest?.('[title], [data-tip]') as HTMLElement | null;
      if (!t) return;
      const title = t.getAttribute('title');
      if (title) {
        t.dataset.tip = title;
        nameSichern(t, title);
        t.removeAttribute('title');
      }
      if (!t.dataset.tip) return;
      el = t;
      sx = e.clientX;
      sy = e.clientY;
      timer = window.setTimeout(() => {
        shown = true;
        const r = t.getBoundingClientRect();
        const below = r.top < 70;
        setTip({ text: t.dataset.tip!, x: r.left + r.width / 2, y: below ? r.bottom + 9 : r.top - 9, below });
      }, 500);
    };

    const move = (e: PointerEvent) => {
      if (!el || e.pointerType !== 'touch') return;
      // Wegbewegen = Pan/Drag, kein Nachschlagen
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 12) {
        if (shown) hide();
        else { window.clearTimeout(timer); el = null; }
      }
    };

    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      window.clearTimeout(timer);
      if (shown) {
        // Tipp zum Lesen kurz stehen lassen — der Klick wird unten abgefangen
        hideTimer = window.setTimeout(hide, 1800);
      } else {
        el = null;
      }
    };

    // Nach einem gezeigten Long-Press-Tipp darf der Knopf NICHT auslösen
    const swallowClick = (e: MouseEvent) => {
      if (shown && el && el.contains(e.target as Node)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Android-Kontextmenü/Textauswahl beim langen Drücken unterdrücken
    const ctxMenu = (e: Event) => {
      if (el) e.preventDefault();
    };

    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('click', swallowClick, true);
    document.addEventListener('contextmenu', ctxMenu, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('click', swallowClick, true);
      document.removeEventListener('contextmenu', ctxMenu, true);
      window.clearTimeout(timer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  if (!tip) return null;
  // horizontal in den Viewport klemmen (Sprechblase ist max. 300px breit)
  const x = Math.min(Math.max(tip.x, 158), window.innerWidth - 158);
  return (
    <div
      className={`tipbox ${tip.below ? 'below' : ''}`}
      style={{ left: x, top: tip.y }}
      role="tooltip"
    >
      {tip.text}
      {/* Am Finger bleibt das Kürzel weg — dort gibt es keine Tastatur */}
      {tip.taste && <kbd className="tip-taste">{tip.taste}</kbd>}
    </div>
  );
}
