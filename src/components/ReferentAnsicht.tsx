// M606: Referentenansicht — was nur der Vortragende sieht: wo er steht („Rahmen 2/6 · Schritt 3/7"), was das nächste
// Weiter zeigt (in Worten und als Schema), seine Sprechernotizen, Uhr und Stoppuhr, Zurück/Weiter/Ende und „Bearbeiten".
//
// Zwei Orte, ein Bauteil: im eigenen Fenster für den zweiten Bildschirm (ReferentFenster.tsx, über lib/referentKanal.ts)
// oder — wenn der Browser kein Fenster öffnen lässt (Popup gesperrt, Telefon) — als ausklappbare Leiste im Hauptfenster
// (RahmenReise.tsx). Der Stand kommt fertig gerechnet aus dem Hauptfenster (lib/referentStand.ts); hier wird nur
// gezeichnet. Die Uhr tickt nur in diesem Bauteil (eigener kleiner Teil, eine Sekunde Takt) — im Hauptfenster läuft sie
// nur, solange die Leiste offen ist.
import { useEffect, useRef, useState } from 'react';
import type { ReferentBefehl, ReferentBild, ReferentStand } from '../lib/referentKanal';
import { IChevronL, IChevronR, IPen, IPlay, IReload, IStopSq, IX } from './Icons';

/** Inhalt der Nutzer (SVG-Typen kennen `translate` nicht) */
const NICHT_UEBERSETZEN = { translate: 'no' } as Record<string, string>;
const zweistellig = (n: number) => String(n).padStart(2, '0');
const dauerText = (ms: number) => {
  const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600);
  return h ? `${h}:${zweistellig(Math.floor(s / 60) % 60)}:${zweistellig(s % 60)}` : `${zweistellig(Math.floor(s / 60))}:${zweistellig(s % 60)}`;
};

/** Uhrzeit und Stoppuhr (seit dem Öffnen; Pause und Zurücksetzen) — tickt für sich allein */
function Uhr() {
  const [, tick] = useState(0);
  const lauf = useRef({ ab: Date.now(), bisher: 0, laeuft: true });
  useEffect(() => {
    const t = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const l = lauf.current;
  const verstrichen = l.bisher + (l.laeuft ? Date.now() - l.ab : 0);
  const jetzt = new Date();
  return (
    <div className="ref-uhr" role="group" aria-label="Uhr">
      <span className="ref-zeit" data-taste="referent-uhrzeit" aria-label="Uhrzeit">{zweistellig(jetzt.getHours())}:{zweistellig(jetzt.getMinutes())}</span>
      <span className={`ref-stopp${l.laeuft ? '' : ' pause'}`} data-taste="referent-stoppuhr" data-ms={verstrichen} aria-label="Seit dem Start">{dauerText(verstrichen)}</span>
      <button type="button" className="ref-knopf klein" data-taste="referent-pause" aria-pressed={!l.laeuft}
        onClick={() => { if (l.laeuft) { l.bisher += Date.now() - l.ab; l.laeuft = false; } else { l.ab = Date.now(); l.laeuft = true; } tick((x) => x + 1); }}
        aria-label={l.laeuft ? 'Stoppuhr anhalten' : 'Stoppuhr weiterlaufen lassen'} title={l.laeuft ? 'Anhalten' : 'Weiter'}>
        {l.laeuft ? <IStopSq size={14} /> : <IPlay size={14} />}
      </button>
      <button type="button" className="ref-knopf klein" data-taste="referent-zuruecksetzen" aria-label="Stoppuhr zurücksetzen" title="Zurücksetzen"
        onClick={() => { l.bisher = 0; l.ab = Date.now(); tick((x) => x + 1); }}><IReload size={14} /></button>
    </div>
  );
}

/** Ein Rahmen als Schema: Kästen mit dem Namen der Karte, Linien für Verbindungen, gestrichelt der Kamera-Ausschnitt */
function Schema({ bild, art, oeffnen }: { bild: ReferentBild | null; art: 'jetzt' | 'danach'; oeffnen?: (id: string) => void }) {
  if (!bild) return <div className="ref-schema leer" data-taste={`referent-schema-${art}`}><span>—</span></div>;
  const rand = Math.max(bild.w, bild.h) * 0.03;
  const fs = Math.max(10, Math.min(bild.w, bild.h) / 14);
  return (
    <svg className="ref-schema" data-taste={`referent-schema-${art}`} data-kaesten={bild.kaesten.length} viewBox={`${-rand} ${-rand} ${bild.w + 2 * rand} ${bild.h + 2 * rand}`}
      preserveAspectRatio="xMidYMid meet" role="img" aria-label={art === 'jetzt' ? 'Schema: jetzt zu sehen' : 'Schema: nach dem nächsten Schritt'}>
      <rect className="ref-flaeche" x={0} y={0} width={bild.w} height={bild.h} />
      {bild.linien.map((l, i) => <line key={i} className="ref-linie" x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} />)}
      {bild.kaesten.map((k) => (
        <g key={k.id} className={`ref-kasten${k.m === 1 ? ' neu' : k.m === 2 ? ' weg' : k.m === 3 ? ' hell' : ''}${oeffnen ? ' klickbar' : ''}`} data-id={k.id}
          onClick={oeffnen ? () => oeffnen(k.id) : undefined}>
          {oeffnen && <title>Karte im Hauptfenster öffnen</title>}
          <rect x={k.x} y={k.y} width={k.w} height={k.h} rx={Math.min(12, k.w / 10)} />
          {k.text && k.w > fs * 2 && <text x={k.x + fs * 0.5} y={k.y + fs * 1.25} fontSize={fs} {...NICHT_UEBERSETZEN}>{k.text}</text>}
        </g>
      ))}
      {bild.kamera && <rect className="ref-kamera" x={bild.kamera.x} y={bild.kamera.y} width={bild.kamera.w} height={bild.kamera.h} />}
    </svg>
  );
}

export default function ReferentAnsicht({ stand, befehl, eingebettet, onZu }: {
  stand: ReferentStand | null; befehl: (b: ReferentBefehl) => void; eingebettet?: boolean; onZu?: () => void;
}) {
  // Notizen: was hier getippt wird, gilt, solange das Feld den Fokus hat — sonst der Stand aus dem Hauptfenster
  const [text, setText] = useState(stand?.notizen ?? '');
  const tippt = useRef(false);
  const rahmenVorher = useRef(stand?.rahmen);
  useEffect(() => {
    if (!stand) return;
    if (!tippt.current || rahmenVorher.current !== stand.rahmen) setText(stand.notizen);
    rahmenVorher.current = stand.rahmen;
  }, [stand?.notizen, stand?.rahmen]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [zu, setZu] = useState(false);

  // Tasten (nur im eigenen Fenster — eingebettet gehören sie der Reise): Weiter/Zurück/Pos1/Ende wie im Hauptfenster
  useEffect(() => {
    if (eingebettet) return;
    const taste = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      const knopf = !!t?.closest?.('button, a, summary');
      const k = e.key;
      let was: ReferentBefehl['was'] | null = null;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey && !knopf)) was = 'weiter';
      else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey && !knopf)) was = 'zurueck';
      else if (k === 'Home') was = 'erster';
      else if (k === 'End') was = 'letzter';
      if (!was) return;
      e.preventDefault();
      befehl({ was } as ReferentBefehl);
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [eingebettet, befehl]);

  const kopf = stand ? (
    <div className="ref-wo" data-taste="referent-wo">
      <span className="ref-stelle" aria-live="polite">{stand.schritte > 0 ? `Rahmen ${stand.nr}/${stand.anzahl} · Schritt ${stand.schritt}/${stand.schritte}` : `Rahmen ${stand.nr}/${stand.anzahl}`}</span>
      <span className="ref-titel" translate="no">{stand.titel}</span>
    </div>
  ) : <div className="ref-wo"><span className="ref-stelle">Keine Präsentation</span></div>;

  const steuerung = (
    <div className="ref-steuer" role="group" aria-label="Steuerung">
      <button type="button" className="ref-knopf" data-taste="referent-zurueck" disabled={!stand} onClick={() => befehl({ was: 'zurueck' })} aria-label="Zurück" title="Zurück (←)"><IChevronL size={20} /> Zurück</button>
      <button type="button" className="ref-knopf haupt" data-taste="referent-weiter" disabled={!stand} onClick={() => befehl({ was: 'weiter' })} aria-label="Weiter" title="Weiter (→, Leertaste)">Weiter <IChevronR size={20} /></button>
      <button type="button" className="ref-knopf" data-taste="referent-bearbeiten" disabled={!stand} aria-pressed={!!stand?.bearbeiten} onClick={() => befehl({ was: 'bearbeiten' })}
        title={stand?.bearbeiten ? 'Zurück zur Präsentation' : 'Im Hauptfenster kurz die Oberfläche zeigen, ohne die Reise zu verlieren'}><IPen size={16} /> {stand?.bearbeiten ? 'Weiter präsentieren' : 'Bearbeiten'}</button>
      <button type="button" className="ref-knopf leise" data-taste="referent-ende" disabled={!stand} onClick={() => befehl({ was: 'ende' })} title="Präsentation beenden">Ende</button>
    </div>
  );

  if (eingebettet) {
    return (
      <aside className={`referent-leiste${zu ? ' zu' : ''}`} role="region" aria-label="Referentenansicht" data-taste="referent-leiste">
        <header className="ref-leisten-kopf">
          <button type="button" className="ref-auf" aria-expanded={!zu} onClick={() => setZu(!zu)} data-taste="referent-aufklappen">{kopf}</button>
          {onZu && <button type="button" className="ref-knopf klein" onClick={onZu} aria-label="Referentenansicht schließen" title="Schließen"><IX size={15} /></button>}
        </header>
        {!zu && stand && <Inhalt stand={stand} text={text} setText={setText} tippt={tippt} befehl={befehl} klein />}
        {!zu && <Uhr />}
        {!zu && steuerung}
      </aside>
    );
  }
  return (
    <main className="referent" data-taste="referent" aria-label="Referentenansicht">
      <header className="ref-kopf">
        {kopf}
        <Uhr />
      </header>
      {stand ? <Inhalt stand={stand} text={text} setText={setText} tippt={tippt} befehl={befehl} />
        : <p className="ref-leer" data-taste="referent-leer">Die Präsentation ist beendet. Starte im Hauptfenster wieder die Rahmen-Reise – dieses Fenster verbindet sich von selbst.</p>}
      <footer className="ref-fuss">
        {steuerung}
        {onZu && <button type="button" className="ref-knopf leise" onClick={onZu} data-taste="referent-schliessen">Fenster schließen</button>}
      </footer>
    </main>
  );
}

function Inhalt({ stand, text, setText, tippt, befehl, klein }: {
  stand: ReferentStand; text: string; setText: (t: string) => void; tippt: { current: boolean }; befehl: (b: ReferentBefehl) => void; klein?: boolean;
}) {
  const oeffnen = (id: string) => befehl({ was: 'oeffnen', id });
  const naechster = (
    <section className="ref-teil ref-naechster" aria-label="Als Nächstes" data-taste="referent-naechster">
      <h2>{stand.naechster.kopf}</h2>
      {stand.naechster.zeilen.length > 0 && (
        <ul>
          {stand.naechster.zeilen.map((z, i) => (
            <li key={i} data-taste="referent-zeile">
              {z.wie && <span className="ref-wie">{z.wie}</span>} <span className="ref-art">{z.art}</span>
              {z.text && <> <span className="ref-text" translate="no">{z.text}</span></>} <span className="ref-verb">{z.verb}</span>
            </li>
          ))}
        </ul>
      )}
      {stand.gefolgt && <p className="ref-hinweis">Du folgst gerade einer Vorführung – Weiter und Zurück lösen dich davon.</p>}
    </section>
  );
  const notizen = (
    <section className="ref-teil ref-notizen" aria-label="Sprechernotizen">
      <label htmlFor="ref-notizen-feld" className="ref-ueber">Notizen</label>
      {stand.notizenGehen ? (
        <textarea id="ref-notizen-feld" data-taste="referent-notizen" value={text} placeholder="Was du zu diesem Rahmen sagen willst – nur du siehst es." translate="no"
          onFocus={() => { tippt.current = true; }} onBlur={() => { tippt.current = false; }}
          onChange={(e) => { setText(e.target.value); befehl({ was: 'notiz', boardId: stand.boardId, rahmen: stand.rahmen, text: e.target.value }); }} />
      ) : <p className="ref-hinweis">Notizen gibt es je Rahmen – der Aufbau des ganzen Boards hat keine.</p>}
    </section>
  );
  if (klein) return <div className="ref-inhalt klein">{naechster}{notizen}</div>;
  return (
    <div className="ref-inhalt">
      <figure className="ref-teil ref-jetzt">
        <figcaption className="ref-ueber">Jetzt</figcaption>
        <Schema bild={stand.jetzt} art="jetzt" oeffnen={oeffnen} />
      </figure>
      <div className="ref-rechts">
        {naechster}
        <figure className="ref-teil ref-danach">
          <figcaption className="ref-ueber">Danach{stand.danach && stand.danach.titel !== stand.titel && <> · <span translate="no">{stand.danach.titel}</span></>}</figcaption>
          <Schema bild={stand.danach} art="danach" />
        </figure>
      </div>
      {notizen}
    </div>
  );
}
