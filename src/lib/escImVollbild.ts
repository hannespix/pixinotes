// M608: Esc gehört im Vollbild zuerst der App — nicht dem Browser.
//
// Im echten Vollbild (Fullscreen-API) fängt der Browser einen Esc-Druck ab, bevor die Seite ihn sieht: Er beendet das
// Vollbild, die Seite bekommt kein keydown. Wer in der Präsentation einen Kommentar schrieb und mit Esc das Feld
// verlassen wollte, fiel so aus dem Vollbild — das Feld blieb offen (nachgestellt mit echter Taste unter Xvfb, M608).
// Die Keyboard-Lock-Schnittstelle (Chromium) reicht Esc an die Seite weiter; die App räumt dann ihren Esc-Stapel ab
// (Feld → Kommentare → Hervorhebung → Präsentation), und wer Esc GEDRÜCKT HÄLT, verlässt das Vollbild wie gewohnt.
// Gesperrt wird nur, solange eine Präsentation läuft (Vortrag, „Nur Inhalt", Rahmen-Reise) — sonst bleibt Esc beim
// Browser (Vollbild per Vier-Finger-Tipp, Web-Tool im Vollbild).
import { useEffect } from 'react';

/** die Taste, die der Seite gehören soll (als Name, nicht als Liste von Texten — die Sprach-Ernte hielte ihn sonst für Oberflächentext) */
const ESC_TASTE = 'Escape';
const gruende = new Set<string>();
let gesperrt = false;
let lauscht = false;

interface Tastatur { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void }
const tastatur = (): Tastatur | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { keyboard?: Tastatur }).keyboard);

function anwenden(): void {
  const kb = tastatur();
  if (!kb?.lock) return;
  const soll = gruende.size > 0 && !!document.fullscreenElement;
  if (soll && !gesperrt) {
    gesperrt = true;
    kb.lock([ESC_TASTE]).catch(() => { gesperrt = false; });
  } else if (!soll && gesperrt) {
    gesperrt = false;
    try { kb.unlock?.(); } catch { /* ohne Sperre nichts zu lösen */ }
  }
}

/** Den Grund `wer` an- oder abmelden (mehrere Präsentations-Wege können zugleich laufen: Vortrag und „Nur Inhalt") */
export function escHalten(wer: string, an: boolean): void {
  if (an) gruende.add(wer); else gruende.delete(wer);
  if (!lauscht && typeof document !== 'undefined') {
    lauscht = true;
    // Vollbild kommt oft erst nach dem Öffnen (Versprechen von requestFullscreen) — dann sperren; endet es, lösen
    document.addEventListener('fullscreenchange', anwenden);
  }
  anwenden();
}

/** Solange `aktiv`: Esc im Vollbild an die App (siehe oben) */
export function useEscImVollbild(wer: string, aktiv: boolean): void {
  useEffect(() => {
    if (!aktiv) return;
    escHalten(wer, true);
    return () => escHalten(wer, false);
  }, [wer, aktiv]);
}
