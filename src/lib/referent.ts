// M606: Referentenansicht — die Seite des Hauptfensters (nachgeladen mit der Rahmen-Reise).
//
// Das Hauptfenster zeigt dem Publikum die Reise (Vollbild, ohne Oberfläche). Die Referentenansicht öffnet ein zweites
// Fenster derselben App mit `?referent=<sitzung>` (für den zweiten Bildschirm); beide sprechen über lib/referentKanal.ts.
// Lässt der Browser kein Fenster zu (Popup gesperrt, Telefon), klappt dieselbe Ansicht als Leiste im Hauptfenster auf.
//
// Was läuft wo: Reise, Stand, Notizen-Speichern und alles Rechnen im Hauptfenster; Uhr, Stoppuhr und Eingabe der
// Notizen im Referentenfenster. Gesendet wird nur, wenn sich der Stand ändert (Vergleich als Text) — keine Dauerlast.
import { kanalOeffnen, REFERENT_PARAM, type Kanal, type ReferentBefehl, type ReferentStand } from './referentKanal';

const SID_KEY = 'pixinotes-referent';
let sid = '';
try { sid = sessionStorage.getItem(SID_KEY) ?? ''; } catch { /* privates Fenster */ }

let kanal: Kanal | null = null;
let fenster: Window | null = null;
let zustand = { verbunden: false, eingebettet: false };
const hoerer = new Set<() => void>();
const melden = () => hoerer.forEach((h) => h());
const setzen = (z: Partial<typeof zustand>) => {
  const neu = { ...zustand, ...z };
  if (neu.verbunden === zustand.verbunden && neu.eingebettet === zustand.eingebettet) return;
  zustand = neu;
  melden();
};
export const referentZustand = (): { verbunden: boolean; eingebettet: boolean } => zustand;
export function referentAbo(cb: () => void): () => void { hoerer.add(cb); return () => { hoerer.delete(cb); }; }

let befehlHoerer: ((b: ReferentBefehl) => void) | null = null;
let letzter = '';
let stand: ReferentStand | null = null;

function kanalAuf(): Kanal {
  if (kanal) return kanal;
  if (!sid) { sid = Math.random().toString(36).slice(2, 12); try { sessionStorage.setItem(SID_KEY, sid); } catch { /* egal */ } }
  kanal = kanalOeffnen(sid, (typ, inhalt) => {
    if (typ === 'hallo') {
      setzen({ verbunden: true, eingebettet: false }); letzter = '';
      // Läuft eine Reise, rechnet sie ihren Stand gleich (sie hört auf „verbunden") — vorher kein leerer Stand, sonst
      // blitzt im Referentenfenster kurz „Die Präsentation ist beendet" auf
      if (stand || !befehlHoerer) senden();
    }
    else if (typ === 'tschuess') { setzen({ verbunden: false }); fenster = null; }
    else if (typ === 'befehl' && inhalt && typeof inhalt === 'object') befehlHoerer?.(inhalt as ReferentBefehl);
  });
  return kanal;
}
function senden(): void {
  if (!zustand.verbunden || !kanal) return;
  const t = JSON.stringify(stand);
  if (t === letzter) return;
  letzter = t;
  kanal.senden('stand', stand);
}

/**
 * Die Reise meldet sich an: Befehle des Referentenfensters gehen an sie. Gab es in dieser Sitzung schon ein
 * Referentenfenster (das Hauptfenster wurde neu geladen, eine neue Reise beginnt), fragt sie nach ihm — es antwortet.
 */
export function referentAnmelden(beiBefehl: (b: ReferentBefehl) => void): () => void {
  befehlHoerer = beiBefehl;
  if (sid) kanalAuf().senden('wer');
  return () => {
    if (befehlHoerer === beiBefehl) befehlHoerer = null;
  };
}

/** Referentenansicht öffnen: zweites Fenster — gesperrt (Popup-Blocker, Telefon) → als Leiste im Hauptfenster */
export function referentOeffnen(): 'fenster' | 'eingebettet' {
  const k = kanalAuf();
  if (fenster && !fenster.closed) { try { fenster.focus(); } catch { /* egal */ } return 'fenster'; }
  const url = new URL(location.href);
  url.hash = '';
  url.searchParams.set(REFERENT_PARAM, sid);
  let w: Window | null = null;
  // Telefon: kein zweiter Bildschirm — gleich als Leiste
  const schmal = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches;
  if (!schmal) { try { w = window.open(url.toString(), `pixinotes-referent-${sid}`, 'popup=yes,width=1100,height=720'); } catch { w = null; } }
  if (!w) { setzen({ eingebettet: true }); return 'eingebettet'; }
  fenster = w;
  k.gegenueber(w);
  return 'fenster';
}
export function referentEingebettetSetzen(an: boolean): void { setzen({ eingebettet: an }); }

/** Neuer Stand (RahmenReise.tsx bei jeder Änderung) — geht nur hinaus, wenn er sich vom letzten unterscheidet */
export function referentStandMelden(s: ReferentStand | null): void {
  stand = s;
  senden();
}
/** Die Reise ist zu Ende: das Referentenfenster bleibt offen und sagt es (eine neue Reise verbindet wieder) */
export function referentReiseEnde(): void {
  stand = null;
  setzen({ eingebettet: false });
  senden();
}
