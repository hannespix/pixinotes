// M578: Vorschau einer Pfeil-Übernahme — „Aus der Notiz: 3 Aufgaben gefunden – übernehmen?"
//
// Regel des Eigentümers: erst zeigen, dann ändern. Ein Pfeil Notiz → Kanban legt nicht still Tickets an, sondern zeigt
// am Pfeilende (unter der Ziel-Karte) eine kleine Liste mit Häkchen; geändert wird erst mit „… übernehmen" — als EIN
// Rückgängig-Schritt. „Verwerfen" (oder Esc) lässt alles, wie es ist; der Pfeil bleibt.
//
// Eigene kleine React-Wurzel am Ende von <body> (wie ThemenDialog): nachgeladen mit der Übernahme, nichts im Start-Paket,
// kein Eingriff in App.tsx. Die Lage wird einmal beim Öffnen gemessen (kein Mitlaufen beim Verschieben der Fläche —
// M535: nichts rechnet dauernd). Die Vorschau schließt sich von selbst, wenn sie nicht mehr gilt: Pfeil per Strg+Z
// weg, Ziel gelöscht, anderes Board.
//
// M579: „Mit KI genauer lesen" — nur wenn eine KI eingerichtet ist und die Quelle Text hat. Erst eine Rückfrage in
// derselben Vorschau (Dienst, welcher Text, wie lang), erst „Senden" schickt; währenddessen „Die KI liest …" mit
// Abbrechen. Was die KI findet, kommt mit der Marke „KI" DAZU (unsichere nicht vorgewählt); scheitert sie, sagt ein
// Hinweis, was die Regeln gefunden haben. Ohne Funde der Regeln (oder über den Menüpunkt) ist die Vorschau eine kleine
// Box nur mit dem Hinweis und dem KI-Knopf. Für den Kontakt (kein Listen-Ziel) endet das Lesen mit 'fertig'.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useBoard } from '../store';
import type { PfeilKandidat } from '../lib/pfeilUebernahme';
import { kiAbbrechen } from '../lib/ai';

/** M579: Lesen mit der KI — Rückfrage, Senden, Ergebnis */
export interface KiAngebot {
  /** „OpenAI (Modell …)", „Ollama auf diesem Rechner" — steht in der Rückfrage */
  dienst: string;
  /** Gleich mit der Rückfrage beginnen (Menüpunkt „Mit KI genauer lesen …") */
  sofort?: boolean;
  /** Text vorbereiten (auf dem Gerät): je Quelle eine Zeile für die Rückfrage — oder warum es nichts zu lesen gibt */
  vorbereiten: () => Promise<{ was: string[] } | { leer: string }>;
  /** Erst nach „Senden": liefert die neuen Funde (Kontakt: 'fertig' — dort übernimmt der Ablauf selbst) */
  senden: () => Promise<{ kandidaten: PfeilKandidat[]; hinweise: string[]; titel?: string } | 'fertig'>;
  /** „die Regeln haben 2 Aufgaben gefunden" — für die Meldung, wenn die KI nicht antwortet */
  regeln: () => string;
}

export interface VorschauAngebot {
  zielId: string;
  /** „Aus der Notiz: 3 Aufgaben gefunden – übernehmen?" */
  titel: string;
  hinweise: string[];
  kandidaten: PfeilKandidat[];
  /** „übernehmen" bzw. „eintragen" (Kontakt → Person) */
  aktion: 'uebernehmen' | 'eintragen';
  annehmen: (gewaehlt: PfeilKandidat[]) => void;
  /** Gilt die Vorschau noch? (Pfeil da, Ziel da, Board offen) */
  gilt: () => boolean;
  /** M579: mit der KI genauer lesen (nur wenn eingerichtet) */
  ki?: KiAngebot;
  /** M580: eigener Text des Hauptknopfs („Mit 2 ersetzen", „Fokus-Runde starten (25 min)") */
  knopf?: (n: number) => string;
  /** M580: genau ein Eintrag wählbar (Fokus-Runde auf EIN Ticket) — ein Häkchen nimmt die anderen weg */
  nurEins?: boolean;
}

let ort: HTMLDivElement | null = null;
let wurzel: Root | null = null;
let offenFuer: string | null = null;

/** Die offene Vorschau schließen (ohne etwas zu ändern) */
export function vorschauSchliessen(): void {
  offenFuer = null;
  const w = wurzel; const o = ort;
  wurzel = null; ort = null;
  if (w) setTimeout(() => { w.unmount(); o?.remove(); }, 0);
}

/** Für welche Karte ist gerade eine Vorschau offen? */
export const vorschauOffen = (): string | null => offenFuer;

/** Vorschau zeigen — eine zur Zeit; eine neue ersetzt die alte */
export function vorschauZeigen(a: VorschauAngebot): void {
  vorschauSchliessen();
  ort = document.createElement('div');
  document.body.appendChild(ort);
  wurzel = createRoot(ort);
  offenFuer = a.zielId;
  wurzel.render(<Vorschau a={a} />);
}

type KiStand = 'aus' | 'bereit' | 'vorbereiten' | 'frage' | 'laedt' | 'fertig';

function Vorschau({ a }: { a: VorschauAngebot }) {
  const [kandidaten, setKandidaten] = useState<PfeilKandidat[]>(a.kandidaten);
  const [an, setAn] = useState<boolean[]>(() => a.kandidaten.map((k) => k.vorgewaehlt !== false));
  const [hinweise, setHinweise] = useState<string[]>(a.hinweise);
  const [titel, setTitel] = useState(a.titel);
  const [ki, setKi] = useState<KiStand>(a.ki ? (a.ki.sofort ? 'vorbereiten' : 'bereit') : 'aus');
  const [was, setWas] = useState<string[]>([]);
  const [lage, setLage] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const senden = useRef<HTMLButtonElement>(null);
  /** Zählt Läufe der KI — ein abgebrochener Lauf, der später doch antwortet, zählt nicht mehr */
  const lauf = useRef(0);
  const kiRef = useRef(ki);
  kiRef.current = ki;
  const gewaehlt = an.filter(Boolean).length;
  const leer = kandidaten.length === 0;

  // Lage einmal messen: unter der Ziel-Karte, sonst darüber, sonst am unteren Rand
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const b = el.offsetWidth; const h = el.offsetHeight;
    const karte = document.querySelector(`.react-flow__node[data-id="${CSS.escape(a.zielId)}"]`)?.getBoundingClientRect();
    const rand = 12; const unten = 96;   // Platz für Dock und Hinweise
    if (!karte) { setLage({ left: Math.max(rand, (vw - b) / 2), top: Math.max(rand, vh - h - unten) }); return; }
    const left = Math.min(Math.max(rand, karte.left), Math.max(rand, vw - b - rand));
    let top = karte.bottom + 10;
    if (top + h > vh - unten) top = karte.top - h - 10;
    if (top < rand) top = Math.max(rand, Math.min(karte.top + 40, vh - h - unten));
    setLage({ left, top });
  }, [a.zielId]);

  // M580: Wächst die Box später (leere Box → Rückfrage der KI → Funde), rückt sie nach oben, statt unten aus dem Bild zu laufen
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setLage((l) => {
        if (!l) return l;
        const max = Math.max(12, window.innerHeight - el.offsetHeight - 12);
        return l.top > max ? { left: l.left, top: max } : l;
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Schließen, sobald die Vorschau nicht mehr gilt (Strg+Z nimmt den Pfeil, Karte gelöscht, Board gewechselt)
  useEffect(() => {
    let vorher = useBoard.getState().boards;
    let aktiv = useBoard.getState().activeId;
    return useBoard.subscribe((s) => {
      if (s.boards === vorher && s.activeId === aktiv) return;
      vorher = s.boards; aktiv = s.activeId;
      if (!a.gilt()) vorschauSchliessen();
    });
  }, [a]);

  // M579: Wer die Vorschau schließt, während die KI liest, bricht das Lesen ab
  useEffect(() => () => { if (kiRef.current === 'laedt') { lauf.current += 1; kiAbbrechen(); } }, []);

  // M579: Text vorbereiten (auf dem Gerät), dann die Rückfrage zeigen
  useEffect(() => {
    if (ki !== 'vorbereiten' || !a.ki) return;
    let aus = false;
    a.ki.vorbereiten().then((r) => {
      if (aus) return;
      if ('leer' in r) { setHinweise((h) => [...h, r.leer]); setKi('fertig'); return; }
      setWas(r.was); setKi('frage');
    }).catch(() => { if (!aus) { setHinweise((h) => [...h, 'Der Text ließ sich nicht vorbereiten – nichts geschickt.']); setKi('bereit'); } });
    return () => { aus = true; };
  }, [ki, a.ki]);
  useEffect(() => { if (ki === 'frage') senden.current?.focus(); }, [ki]);

  const kiSenden = () => {
    if (!a.ki) return;
    const nr = ++lauf.current;
    setKi('laedt');
    a.ki.senden().then((r) => {
      if (nr !== lauf.current) return;
      if (r === 'fertig') { kiRef.current = 'fertig'; vorschauSchliessen(); return; }
      setKandidaten((alt) => [...alt, ...r.kandidaten]);
      setAn((alt) => [...alt, ...r.kandidaten.map((k) => k.vorgewaehlt !== false)]);
      setHinweise((h) => [...h, ...r.hinweise]);
      if (r.titel) setTitel(r.titel);
      setKi('fertig');
    }).catch((e) => {
      if (nr !== lauf.current) return;
      const grund = String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 80);
      setHinweise((h) => [...h, `KI nicht erreichbar (${grund}) – ${a.ki?.regeln() ?? ''}.`]);
      setKi('bereit');
    });
  };
  const kiAbbrechenKlick = () => {
    lauf.current += 1;
    kiAbbrechen();
    setHinweise((h) => [...h, `KI-Lesen abgebrochen – ${a.ki?.regeln() ?? ''}.`]);
    setKi('bereit');
  };
  const frageZurueck = () => {
    // Nur die Rückfrage war zu sehen (Menüpunkt ohne Funde der Regeln): dann ganz schließen
    if (leer && !hinweise.length && a.ki?.sofort) { vorschauSchliessen(); return; }
    setKi('bereit');
  };

  const annehmen = () => {
    const wahl = kandidaten.filter((_, i) => an[i]);
    vorschauSchliessen();
    if (wahl.length) a.annehmen(wahl);
  };

  return (
    <div
      ref={ref}
      className="pfeil-vorschau"
      role="dialog"
      aria-label={titel}
      data-ziel={a.zielId}
      data-ki={ki}
      style={lage ? { left: lage.left, top: lage.top } : { visibility: 'hidden', left: 0, top: 0 }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        if (ki === 'frage') frageZurueck(); else vorschauSchliessen();
      }}
    >
      <p className="pv-titel">{titel}</p>
      {!leer && (
        <ul className="pv-liste">
          {kandidaten.map((k, i) => (
            <li key={`${k.schluessel ?? ''}${i}`} data-ki={k.ki ? (k.unsicher ? 'unsicher' : 'ja') : undefined}>
              <label>
                <input
                  type="checkbox"
                  checked={an[i]}
                  data-taste="pfeil-vorschau-haken"
                  onChange={(e) => setAn((alt) => alt.map((x, j) => (j === i ? e.target.checked : a.nurEins && e.target.checked ? false : x)))}
                />
                <span className="pv-zeile">
                  <span className="pv-text" translate="no">{k.label}</span>
                  {k.ki && (
                    <span className="pv-ki" title={k.unsicher ? 'Von der KI gefunden – steht so nicht im Text, bitte prüfen' : 'Von der KI gefunden'}>
                      {k.unsicher ? 'KI · prüfen' : 'KI'}
                    </span>
                  )}
                </span>
                {k.unter && <span className="pv-unter">{k.unter}</span>}
              </label>
            </li>
          ))}
        </ul>
      )}
      {hinweise.map((h, i) => <p key={`${i}${h}`} className="pv-hinweis">{h}</p>)}
      {ki === 'vorbereiten' && <p className="pv-ki-stand" role="status">Text wird vorbereitet …</p>}
      {ki === 'frage' && a.ki && (
        <div className="pv-ki-frage" role="group" aria-label="Mit KI genauer lesen?">
          <p>Mit KI genauer lesen? Dieser Text geht an <b>{a.ki.dienst}</b>:</p>
          <ul>{was.map((w) => <li key={w}>{w}</li>)}</ul>
          <p>Sonst bleibt alles auf diesem Gerät. Was die KI findet, erscheint hier zum Auswählen – geändert wird erst danach.</p>
          <div className="pv-knoepfe">
            <button ref={senden} className="primaer" data-taste="pfeil-ki-senden" onClick={kiSenden}>Senden und lesen</button>
            <button data-taste="pfeil-ki-zurueck" onClick={frageZurueck}>Abbrechen</button>
          </div>
        </div>
      )}
      {ki === 'laedt' && a.ki && (
        <div className="pv-ki-frage" role="status">
          <p>Die KI liest … ({a.ki.dienst})</p>
          <div className="pv-knoepfe">
            <button data-taste="pfeil-ki-abbrechen" onClick={kiAbbrechenKlick}>Abbrechen</button>
          </div>
        </div>
      )}
      {ki !== 'frage' && ki !== 'laedt' && (
        <div className="pv-knoepfe">
          {!leer && (
            <button className="primaer" data-taste="pfeil-vorschau-ja" disabled={!gewaehlt} onClick={annehmen}>
              {a.knopf ? a.knopf(gewaehlt) : `${gewaehlt} ${a.aktion === 'eintragen' ? 'eintragen' : 'übernehmen'}`}
            </button>
          )}
          {kandidaten.length > 1 && !a.nurEins && (
            <button data-taste="pfeil-vorschau-alle" onClick={() => setAn(kandidaten.map(() => gewaehlt < kandidaten.length))}>
              {gewaehlt < kandidaten.length ? 'Alle' : 'Keine'}
            </button>
          )}
          {ki === 'bereit' && (
            <button data-taste="pfeil-ki" onClick={() => setKi('vorbereiten')} title="Den Text an die eingerichtete KI schicken und genauer lesen lassen – erst nach einer Rückfrage">
              Mit KI genauer lesen …
            </button>
          )}
          <button data-taste="pfeil-vorschau-nein" onClick={vorschauSchliessen}>{leer ? 'Schließen' : 'Verwerfen'}</button>
        </div>
      )}
    </div>
  );
}
