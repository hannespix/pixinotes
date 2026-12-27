import { tagLokal } from '../../lib/tag';
import { useEffect, useRef, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useBoard } from '../../store';
import { useKartenAnsicht } from '../../lib/kartenAnsicht';
import { uid, type TimeData, type TimeNode, type TimeSeg, type WeekData } from '../../types';
import { fmtDiff, linkedOfType, sollForDate } from '../../lib/moduleFeeds';
import { CardShell } from './CardShell';
import { DragTitle } from './DragTitle';
import { IChevronL, IChevronR, IPlus, IX } from '../Icons';
import { kwText, t as uebersetze } from '../../lib/sprache';
import {
  FOKUS_LAENGEN, PAUSE_MIN, fokusMerken, fokusStand, fokusStarten, karteGibtEs, laufendenSchliessen, pauseStarten, phaseSeit, restText,
  uhrzeit, weiterArbeiten,
} from '../../lib/fokusRunde';
import { phaseMelden } from '../../lib/arbeitsEreignis';
import { nachZug, zugLaeuft } from '../../lib/zugAnzeige';

/** Erfassungs-Arten: [Schlüssel, Label, Farbe]. Seit M171 bewusst nur noch
 *  Arbeit & Pause — Besonderheiten (Fahrzeit, Ortstermin …) gehören in die
 *  Bemerkung der Zeile; „zählt als Arbeitszeit" = alles außer Pause. */
// M492: Farben als Tokens (styles/00-tokens.css) — als Schrift braucht das Dunkle eine hellere Stufe
const KINDS: Array<[TimeSeg['kind'], string, string]> = [
  ['arbeit', 'Arbeit', 'var(--zeit-arbeit)'],
  ['pause', 'Pause', 'var(--zeit-pause)'],
];
const schrift = (farbe: string) => farbe.replace(/\)$/, '-schrift)');
const kindLabel = (k: TimeSeg['kind']) => KINDS.find(([key]) => key === k)?.[1] ?? k;
const kindColor = (k: TimeSeg['kind']) => KINDS.find(([key]) => key === k)?.[2] ?? '#5b6470';

/** Ansichtsmodi (M161): Tag = editierbares Protokoll, Woche/Monat/Jahr =
 *  verdichtete Summen mit Absprung in die jeweils feinere Ebene */
type TimeView = 'tag' | 'woche' | 'monat' | 'jahr';
// M520: Der Hinweis am Knopf steht ausgeschrieben da — zusammengesetzt aus „Wort + es-Ansicht" hieß er „Wochees-Ansicht"
const VIEWS: Array<[TimeView, string, string]> = [['tag', 'Tag', 'Tagesansicht'], ['woche', 'Woche', 'Wochenansicht'], ['monat', 'Monat', 'Monatsansicht'], ['jahr', 'Jahr', 'Jahresansicht']];

const todayIso = () => tagLokal();   // M388: nach der Uhr des Geräts, nicht nach Weltzeit
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const toHM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const fromHM = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Math.min(1439, Number(m[1]) * 60 + Number(m[2])) : null;
};
export const fmtDur = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
/** Kompakt für Zellen (Monat/Jahr): 7:30 statt „7:30 h" */
const fmtCell = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const fmtDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtDayShort = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
// M390: Kalender-Rechnen bleibt in der Ortszeit. Über toISOString() lag der lokale Mittag ab UTC+13 (Neuseeland im
// Sommer) am Vortag — „Weiter" blieb auf demselben Tag stehen, die Woche begann am Samstag.
const addDaysIso = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return tagLokal(d); };
/** M531: Der Tag bleibt beim Blättern in Monat/Jahr — oder wird der letzte des Monats (31.1. → 28.2.), statt der 15. */
const tagImMonat = (monat: string, tag: number): string => {
  const [j, m] = monat.split('-').map(Number);
  return `${monat}-${String(Math.min(tag, new Date(j, m, 0).getDate())).padStart(2, '0')}`;
};
const addMonthsIso = (iso: string, n: number): string => {
  const d = new Date(`${iso.slice(0, 7)}-15T12:00:00`);
  d.setMonth(d.getMonth() + n);
  return tagImMonat(tagLokal(d).slice(0, 7), Number(iso.slice(8, 10)) || 1);
};
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** Montag der Woche eines ISO-Datums */
const mondayOf = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`);
  const off = (d.getDay() + 6) % 7;
  return addDaysIso(iso, -off);
};
const isoWeekNo = (iso: string): number => {
  // M520: ab Mitternacht (UTC) rechnen, nicht ab Mittag. Der halbe Tag schob die Woche um eins weiter, sobald der
  // Donnerstag der Woche auf einen durch 7 teilbaren Tag des Jahres fällt — also in jedem Jahr, das an einem Freitag
  // beginnt (2027, 2038 …): Dort hieß die Woche vom 4. Januar „KW 2", und so das ganze Jahr hindurch.
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - y0.getTime()) / 864e5 + 1) / 7);
};

/** Dauer eines Abschnitts — läuft er noch, zählt er bis JETZT */
/** M390: Läuft ein Abschnitt seit GESTERN (über Mitternacht gearbeitet), zählt er bis Mitternacht plus die Zeit seither. */
const laeuftSeitGestern = (s: TimeSeg): boolean => s.end === undefined && s.date === addDaysIso(todayIso(), -1);
const durOf = (s: TimeSeg): number => (laeuftSeitGestern(s)
  ? 1440 - s.start + nowMin()
  : Math.max(0, (s.end ?? (s.date === todayIso() ? nowMin() : s.start)) - s.start));

/**
 * Zeiterfassung (M157/M161): so unkompliziert wie möglich.
 * - LIVE: Ein Klick auf eine Art startet sie; Klick auf eine andere Art
 *   beendet die laufende und startet nahtlos die neue. Stop beendet ohne
 *   Nachfolger — die Erfassungs-Leiste ist in JEDER Ansicht da.
 * - NACHERFASSEN: Tages-Ansicht, alle Zeilen direkt editierbar.
 * - ANSICHTEN (M161): Tag / Woche / Monat / Jahr — Woche zeigt Tageszeilen
 *   mit Arten-Aufteilung, Monat ein Kalenderraster mit Tagessummen, Jahr
 *   die Monatssummen. Klick auf Tag/Monat springt eine Ebene tiefer.
 *   Alle Summen ohne Pausen.
 */
export function TimeCard({ id, data, selected }: NodeProps<TimeNode>) {
  return (
    <CardShell id={id} selected={selected} minWidth={380} minHeight={300} className="time-card">
      <TimeBody id={id} data={data} />
    </CardShell>
  );
}

/** M380: Der Inhalt ohne Kartenhülle — derselbe auf dem Board und als Folie in der Präsentation */
/** M520: nur Ansicht — gilt in einem Board, das man nicht ändern darf, lokal (lib/kartenAnsicht.ts) */
const ZEIT_ANSICHT = ['view'] as const;
export function TimeBody({ id, data: daten }: { id: string; data: TimeData }) {
  const [data, updateNodeData] = useKartenAnsicht(id, daten, ZEIT_ANSICHT);
  const showToast = useBoard((s) => s.showToast);
  const [day, setDay] = useState(todayIso());
  const view: TimeView = (data.view as TimeView) ?? 'tag';
  const setView = (v: TimeView) => updateNodeData(id, { view: v });
  // Live-Ticker: laufender Abschnitt zählt sichtbar hoch (minutengenau)
  const [, tick] = useState(0);
  const segs = data.segs ?? [];
  const running = segs.find((s) => s.end === undefined);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [running]);

  const patch = (next: TimeSeg[]) => updateNodeData(id, { segs: next });
  const patchSeg = (sid: string, p: Partial<TimeSeg>) =>
    patch(segs.map((s) => (s.id === sid ? { ...s, ...p } : s)));

  /** Laufenden Abschnitt beenden (falls über Mitternacht vergessen: bei 23:59) — M574: lib/fokusRunde.ts, auch die Fokus-Runde bucht so */
  const closeRunning = (list: TimeSeg[]): TimeSeg[] => laufendenSchliessen(list);

  /** Art anklicken: laufende Art nochmal = Stop, sonst nahtlos umschalten */
  const record = (kind: TimeSeg['kind']) => {
    if (running && running.kind === kind) { stop(); return; }
    const next = closeRunning(segs);
    next.push({ id: uid(), date: todayIso(), start: nowMin(), kind });
    // M574: Wer von Hand umschaltet, beendet damit die Fokus-Runde bzw. die vorgeschlagene Pause
    if (data.fokus) updateNodeData(id, { segs: next, fokus: undefined }); else patch(next);
    setDay(todayIso());
    if (!running) showToast(`${kindLabel(kind)} läuft – Stop oder andere Art beendet den Eintrag.`);
  };

  const stop = () => {
    if (!running) return;
    if (data.fokus) updateNodeData(id, { segs: closeRunning(segs), fokus: undefined }); else patch(closeRunning(segs));
    showToast(`${kindLabel(running.kind)} beendet (${fmtDur(durOf(running))}).`);
  };

  // ---------- M574: Fokus-Runde (lib/fokusRunde.ts) ----------
  const stand = fokusStand(data);
  const [wahl, setWahl] = useState(false);
  const [aufgabe, setAufgabe] = useState('');
  const starteFokus = (min: number) => {
    updateNodeData(id, fokusStarten(data, min, aufgabe));
    setWahl(false); setAufgabe(''); setDay(todayIso());
    showToast(aufgabe.trim() ? `Fokus-Runde läuft: ${min} Minuten an „${aufgabe.trim()}“.` : `Fokus-Runde läuft: ${min} Minuten.`);
  };
  const fokusKnopf = () => {
    if (!stand) { setWahl((w) => !w); return; }
    updateNodeData(id, { fokus: undefined });
    if (stand.laeuft) showToast(stand.fokus.art === 'pause' ? 'Pausen-Uhr beendet – die Pause läuft weiter, bis du umschaltest.' : 'Fokus-Runde beendet – die Zeit läuft weiter.');
  };
  // Der Wecker (ein Zeitgeber für alle Runden) erfährt die Runde von der Karte — auch von der eines anderen Geräts,
  // sobald der Abgleich sie bringt. Er bleibt gestellt, wenn die Karte aus dem Bild geht (Board gewechselt).
  const fokusBis = stand?.fokus.bis; const fokusArt = stand?.fokus.art;
  useEffect(() => { fokusMerken(id, stand?.fokus ?? null); }, [id, fokusBis, fokusArt]);
  // Am Ende der Runde neu zeichnen (aus der Restzeit wird der Vorschlag) — sonst zeichnet hier nichts im Sekundentakt
  useEffect(() => {
    if (!fokusBis || fokusBis <= Date.now()) return;
    const t = window.setTimeout(() => tick((n) => n + 1), Math.min(2_000_000_000, fokusBis - Date.now() + 60));
    return () => window.clearTimeout(t);
  }, [fokusBis]);
  // Seit wann ohne Pause gearbeitet wird — für „nach 50 Minuten bettelt der Mops" (lib/hundeTakt.ts). Nur eine Zahl in
  // einem Merker; ohne Hund auf dem Board hört niemand zu.
  const phase = phaseSeit(segs);
  useEffect(() => { phaseMelden(id, phase); }, [id, phase]);
  useEffect(() => () => { if (!karteGibtEs(id)) { phaseMelden(id, null); fokusMerken(id, null); } }, [id]);

  /** Nacherfassen: neue Zeile nach dem letzten Eintrag des angezeigten Tages */
  const addManual = () => {
    const dayRows = segs.filter((s) => s.date === day);
    const lastEnd = dayRows.reduce((m, s) => Math.max(m, s.end ?? s.start), 0);
    const start = dayRows.length ? Math.min(lastEnd, 1379) : 8 * 60;
    patch([...segs, { id: uid(), date: day, start, end: Math.min(start + 60, 1439), kind: 'arbeit' }]);
  };

  // ---------- Summen-Helfer (alle „ohne Pausen" außer je-Art-Aufteilung) ----------
  const workIn = (from: string, to: string) =>
    segs.filter((s) => s.date >= from && s.date <= to && s.kind !== 'pause').reduce((a, s) => a + durOf(s), 0);
  const kindsIn = (from: string, to: string) => {
    const m = new Map<TimeSeg['kind'], number>();
    for (const s of segs) if (s.date >= from && s.date <= to) m.set(s.kind, (m.get(s.kind) ?? 0) + durOf(s));
    return m;
  };

  /** M618: letzter Tag mit erfasster Zeit (vor dem gezeigten, sonst überhaupt) */
  const letzterTag = segs.reduce((m, s) => (s.kind !== 'pause' && s.date < day && s.date > m ? s.date : m), '') || segs.reduce((m, s) => (s.kind !== 'pause' && s.date > m ? s.date : m), '');

  const monday = mondayOf(day);
  const sunday = addDaysIso(monday, 6);
  const month = day.slice(0, 7);
  const monthDays = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0).getDate();
  const year = day.slice(0, 4);

  // ---------- Navigation je Ansicht ----------
  const step = (dir: 1 | -1) => {
    if (view === 'tag') setDay(addDaysIso(day, dir));
    else if (view === 'woche') setDay(addDaysIso(day, 7 * dir));
    else if (view === 'monat') setDay(addMonthsIso(day, dir));
    else setDay(addMonthsIso(day, 12 * dir));
  };
  const navLabel =
    view === 'tag' ? fmtDay(day)
      : view === 'woche' ? `${kwText(isoWeekNo(day))} · ${fmtDayShort(monday)} – ${fmtDayShort(sunday)}`
        : view === 'monat' ? `${uebersetze(MONTHS[Number(day.slice(5, 7)) - 1])} ${year}`   // M455: Monat + Jahr als Ganzes kennt das Wörterbuch nicht
          : year;
  const notToday =
    view === 'tag' ? day !== todayIso()
      : view === 'woche' ? mondayOf(todayIso()) !== monday
        : view === 'monat' ? todayIso().slice(0, 7) !== month
          : todayIso().slice(0, 4) !== year;

  // ---------- Tages-Ansicht ----------
  const rows = segs.filter((s) => s.date === day).sort((a, b) => a.start - b.start);
  const daySums = kindsIn(day, day);
  const dayWork = workIn(day, day);
  const weekWork = workIn(monday, sunday);

  // M170: Soll/Ist aus VERBUNDENEN Wochenplänen — die geplanten Blöcke des
  // Dienstplans sind das Soll je Wochentag (nur bei Wochentags-Spalten und
  // Uhrzeit-Zeilen ableitbar). Pfeil löschen blendet den Vergleich aus.
  const boards = useBoard((s) => s.boards);
  const linkedWeeks = linkedOfType(boards, id, 'week').map((n) => n.data as WeekData);
  const sollOf = (iso: string): number | null => (linkedWeeks.length ? sollForDate(linkedWeeks, iso) : null);
  const daySoll = sollOf(day);
  const weekSoll = (() => {
    if (linkedWeeks.length === 0) return null;
    let sum = 0;
    let any = false;
    for (let i = 0; i < 7; i++) {
      const s = sollOf(addDaysIso(monday, i));
      if (s !== null) { sum += s; any = true; }
    }
    return any ? sum : null;
  })();

  return (
    <>
      <div className="time-wrap">
        <div className="time-head">
          <DragTitle
            className="time-title"
            value={data.title}
            onChange={(v) => updateNodeData(id, { title: v })}
            placeholder="Zeiterfassung"
          />
          {stand ? (
            /* M574: In der Fokus-Runde zählt die Restzeit — „Arbeit seit …" steht solange im Hinweis am Zeiger */
            <span
              className="time-live time-fokus"
              data-art={stand.fokus.art}
              data-laeuft={stand.laeuft ? '' : undefined}
              style={{ color: schrift(kindColor(stand.fokus.art === 'pause' ? 'pause' : 'arbeit')) }}
              title={!stand.laeuft ? undefined : stand.fokus.art === 'pause' ? `Pause bis ${uhrzeit(stand.fokus.bis)} Uhr` : `Fokus-Runde bis ${uhrzeit(stand.fokus.bis)} Uhr`}
            >
              ● {stand.fokus.art === 'pause' ? 'Pause' : 'Fokus'}{stand.laeuft ? <> · <FokusRest bis={stand.fokus.bis} /></> : null}
            </span>
          ) : running && (
            <span className="time-live" style={{ color: schrift(kindColor(running.kind)) }}>
              ● {kindLabel(running.kind)} · seit {toHM(running.start)} · {fmtDur(durOf(running))}
            </span>
          )}
        </div>
        {stand && !stand.laeuft && (
          /* M574: Die Runde ist zu Ende — ein Vorschlag, kein Zwang. Bleibt sichtbar (ein Zustand, M421), bis gewählt ist */
          <div className="time-fokus-ende nodrag" data-art={stand.fokus.art} role="status">
            <span className="time-fokus-text">
              {stand.fokus.art === 'pause'
                ? 'Die Pause ist vorbei.'
                : stand.fokus.aufgabe ? `${stand.fokus.min} Minuten an „${stand.fokus.aufgabe}“ geschafft. Zeit für eine kurze Pause.` : `Fokus-Runde geschafft: ${stand.fokus.min} Minuten. Zeit für eine kurze Pause.`}
            </span>
            {stand.fokus.art === 'fokus' && (
              <button className="time-fokus-ja" title={`Arbeit beenden und ${PAUSE_MIN} Minuten Pause erfassen`} onClick={() => updateNodeData(id, pauseStarten(data))}>{`${PAUSE_MIN} Minuten Pause`}</button>
            )}
            {stand.fokus.art === 'pause' && (
              <button className="time-fokus-ja" title={`Pause beenden und die nächste Fokus-Runde starten: ${stand.fokus.runde ?? FOKUS_LAENGEN[0]} Minuten`} onClick={() => updateNodeData(id, weiterArbeiten(data, new Date(), stand.fokus.runde ?? FOKUS_LAENGEN[0]))}>Nächste Runde</button>
            )}
            <button
              title={stand.fokus.art === 'pause' ? 'Pause beenden, Arbeit läuft wieder' : 'Ohne Pause weiterarbeiten – die Zeit läuft weiter'}
              onClick={() => updateNodeData(id, weiterArbeiten(data))}
            >Weiter arbeiten</button>
          </div>
        )}
        {/* Live-Erfassung: in JEDER Ansicht verfügbar — die laufende Art ist gefüllt */}
        <div className="time-rec nodrag">
          {KINDS.map(([k, label, color]) => (
            <button
              key={k}
              className={`time-kind ${running?.kind === k ? 'on' : ''}`}
              style={running?.kind === k ? { background: color, borderColor: color } : { color: schrift(color) }}
              title={running?.kind === k ? `${label} läuft – Klick beendet` : running ? `Nahtlos zu ${label} wechseln` : `${label} jetzt starten`}
              onClick={() => record(k)}
            >
              {label}
            </button>
          ))}
          {/* M574: Fokus-Runde — ein Knopf; Länge und Aufgabe erst, wenn man ihn drückt */}
          <button
            className={`time-kind time-fokus-knopf ${stand ? 'on' : ''}`}
            aria-expanded={stand ? undefined : wahl}
            title={stand ? (stand.laeuft ? 'Fokus-Runde läuft – Klick beendet sie (die Zeit läuft weiter)' : 'Vorschlag schließen') : 'Fokus-Runde: 25 oder 50 Minuten an einer Sache, danach ein Pausenhinweis'}
            onClick={fokusKnopf}
          >
            Fokus
          </button>
          <button className="time-stop" disabled={!running} title="Laufenden Eintrag beenden" onClick={stop}>
            Stop
          </button>
          {wahl && !stand && (
            <form className="time-fokus-wahl" onSubmit={(e) => { e.preventDefault(); starteFokus(FOKUS_LAENGEN[0]); }}>
              <input
                className="time-fokus-aufgabe"
                autoFocus
                placeholder="Woran arbeitest du? (optional)"
                aria-label="Aufgabe der Fokus-Runde"
                value={aufgabe}
                maxLength={200}
                onChange={(e) => setAufgabe(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setWahl(false); } }}
              />
              {FOKUS_LAENGEN.map((min) => (
                <button type="button" key={min} title={`Fokus-Runde starten: ${min} Minuten`} onClick={() => starteFokus(min)}>{`${min} min`}</button>
              ))}
            </form>
          )}
        </div>
        {/* Navigation + Ansichts-Umschalter */}
        <div className="time-nav nodrag">
          <button title="Zurück" onClick={() => step(-1)}><IChevronL size={14} /></button>
          <b>{navLabel}</b>
          <button title="Weiter" onClick={() => step(1)}><IChevronR size={14} /></button>
          {notToday && <button className="time-today" onClick={() => setDay(todayIso())}>Heute</button>}
          <span className="time-flex" />
          <span className="time-views">
            {VIEWS.map(([v, label, hinweis]) => (
              <button key={v} className={view === v ? 'on' : ''} title={hinweis} onClick={() => setView(v)}>{label}</button>
            ))}
          </span>
          {view === 'tag' && (
            <button className="time-add" title="Eintrag nacherfassen (Zeile unten direkt editieren)" onClick={addManual}>
              <IPlus size={13} /> Eintrag
            </button>
          )}
        </div>

        {view === 'tag' && (
          /* Tages-Liste: alle Zeilen direkt editierbar = Nacherfassen & Korrigieren */
          <div className="time-rows nodrag">
            {/* M618: Ein Tag ohne Einträge zeigte in Ruhe nur leeres Papier — der Satz gehörte zur Bedienung (M421) und war mit ihr
                ausgeblendet. Jetzt steht der Stand immer da, mit dem letzten Tag, an dem etwas erfasst wurde. */}
            {rows.length === 0 && (
              <div className="time-ruhe">
                <b>{!segs.length ? 'Noch keine Zeiten' : day === todayIso() ? 'Heute noch keine Zeiten' : 'Keine Zeiten an diesem Tag'}</b>
                {letzterTag && <button className="time-zuletzt" title="Diesen Tag zeigen" onClick={() => setDay(letzterTag)}>Zuletzt: <span>{fmtDay(letzterTag)}</span> · <span>{fmtDur(workIn(letzterTag, letzterTag))}</span></button>}
                <span className="time-empty">Oben starten oder über „Eintrag" nachtragen.</span>
              </div>
            )}
            {rows.map((s) => (
              <div className="time-row" key={s.id} style={{ borderLeftColor: kindColor(s.kind) }}>
                <select value={s.kind} onChange={(e) => patchSeg(s.id, { kind: e.target.value as TimeSeg['kind'] })}>
                  {KINDS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
                <input
                  type="time"
                  value={toHM(s.start)}
                  onChange={(e) => { const m = fromHM(e.target.value); if (m !== null) patchSeg(s.id, { start: m, ...(s.end !== undefined && s.end < m ? { end: m } : {}) }); }}
                />
                <span className="time-sep">–</span>
                {s.end === undefined ? (
                  <span className="time-runlabel">läuft…</span>
                ) : (
                  <input
                    type="time"
                    value={toHM(s.end)}
                    onChange={(e) => { const m = fromHM(e.target.value); if (m !== null) patchSeg(s.id, { end: Math.max(m, s.start) }); }}
                  />
                )}
                <input
                  className="time-note"
                  placeholder="Bemerkung (Ort, Anlass …)"
                  value={s.note ?? ''}
                  onChange={(e) => patchSeg(s.id, { note: e.target.value })}
                />
                {/* M580: Fokus-Runde auf ein Ticket — Rückverweis (Daten von außen: nur Texte zählen) */}
                {s.ticket && typeof s.ticket.boardId === 'string' && typeof s.ticket.nodeId === 'string' && (
                  <button
                    className="time-ticket nodrag"
                    data-taste="zeit-ticket"
                    title="Zum Ticket im Kanban springen"
                    aria-label="Zum Ticket im Kanban springen"
                    onClick={() => { const t = s.ticket as NonNullable<TimeSeg['ticket']>; useBoard.getState().openBoard(t.boardId); useBoard.getState().focusNode(t.boardId, t.nodeId); }}
                  >Ticket ↗</button>
                )}
                <span className="time-dur">{fmtDur(durOf(s))}</span>
                <button className="time-del" title="Eintrag löschen" onClick={() => patch(segs.filter((x) => x.id !== s.id))}><IX size={12} /></button>
              </div>
            ))}
          </div>
        )}

        {view === 'woche' && (
          /* Wochen-Ansicht: eine Zeile je Tag mit Arten-Aufteilung — Klick = Tages-Protokoll */
          <div className="time-rows nodrag">
            {Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i)).map((d) => {
              const total = workIn(d, d);
              const ks = kindsIn(d, d);
              return (
                <button
                  key={d}
                  className={`time-wday ${d === todayIso() ? 'is-today' : ''} ${total === 0 ? 'is-empty' : ''}`}
                  title="Klick öffnet das Tages-Protokoll"
                  onClick={() => { setDay(d); setView('tag'); }}
                >
                  <span className="time-wday-name">{fmtDayShort(d)}</span>
                  <span className="time-wday-kinds">
                    {KINDS.filter(([k]) => ks.get(k)).map(([k, label, color]) => (
                      <span key={k} style={{ color: schrift(color) }} title={label}>{label} {fmtCell(ks.get(k)!)}</span>
                    ))}
                  </span>
                  <span className="time-wday-total">{total ? fmtDur(total) : '—'}</span>
                </button>
              );
            })}
          </div>
        )}

        {view === 'monat' && (
          /* Monats-Raster: Tagessummen ohne Pausen — Klick = Tages-Protokoll */
          <div className="time-month nodrag">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => <span key={w} className="time-month-wd">{w}</span>)}
            {Array.from({ length: (new Date(`${month}-01T12:00:00`).getDay() + 6) % 7 }, (_, i) => <span key={`pad${i}`} />)}
            {Array.from({ length: monthDays }, (_, i) => {
              const d = `${month}-${String(i + 1).padStart(2, '0')}`;
              const total = workIn(d, d);
              return (
                <button
                  key={d}
                  className={`time-mday ${d === todayIso() ? 'is-today' : ''}`}
                  title={`${fmtDay(d)}${total ? ` – ${fmtDur(total)} (ohne Pausen)` : ''} · Klick öffnet den Tag`}
                  onClick={() => { setDay(d); setView('tag'); }}
                >
                  <span>{i + 1}</span>
                  {total > 0 && <b>{fmtCell(total)}</b>}
                </button>
              );
            })}
          </div>
        )}

        {view === 'jahr' && (
          /* Jahres-Übersicht: Monatssummen — Klick = Monats-Raster */
          <div className="time-year nodrag">
            {MONTHS.map((name, i) => {
              const m = `${year}-${String(i + 1).padStart(2, '0')}`;
              const last = new Date(Number(year), i + 1, 0).getDate();
              const total = workIn(`${m}-01`, `${m}-${String(last).padStart(2, '0')}`);
              return (
                <button
                  key={m}
                  className={`time-ymonth ${todayIso().slice(0, 7) === m ? 'is-today' : ''}`}
                  title={`${name} ${year}${total ? ` – ${fmtDur(total)} (ohne Pausen)` : ''} · Klick öffnet den Monat`}
                  onClick={() => { setDay(tagImMonat(m, Number(day.slice(8, 10)) || 1)); setView('monat'); }}
                >
                  <span>{name.slice(0, 3)}</span>
                  <b>{total ? fmtCell(total) : '—'}</b>
                </button>
              );
            })}
          </div>
        )}

        {/* Summen-Fuß je Ansicht (immer ohne Pausen; je-Art-Aufteilung im Tag) */}
        <div className="time-sums">
          {view === 'tag' && KINDS.filter(([k]) => daySums.get(k)).map(([k, label, color]) => (
            <span key={k} className="time-sum" style={{ color: schrift(color) }}>{label} {fmtDur(daySums.get(k)!)}</span>
          ))}
          {view === 'woche' && KINDS.filter(([k]) => k !== 'pause' && kindsIn(monday, sunday).get(k)).map(([k, label, color]) => (
            <span key={k} className="time-sum" style={{ color: schrift(color) }}>{label} {fmtDur(kindsIn(monday, sunday).get(k)!)}</span>
          ))}
          <span className="time-flex" />
          {view === 'tag' && (
            <>
              <span className="time-total" title="Tagessumme ohne Pausen">Tag: <b>{fmtDur(dayWork)}</b></span>
              {daySoll !== null && daySoll > 0 && (
                <span className="time-soll" title="Soll aus dem verbundenen Wochenplan und Differenz zur erfassten Zeit">
                  Soll {fmtDur(daySoll)} · Δ <b>{fmtDiff(dayWork - daySoll)}</b>
                </span>
              )}
              <span className="time-total" title="Wochensumme ohne Pausen (Mo–So der angezeigten Woche)">Woche: <b>{fmtDur(weekWork)}</b></span>
            </>
          )}
          {view === 'woche' && (
            <>
              {weekSoll !== null && weekSoll > 0 && (
                <span className="time-soll" title="Wochen-Soll aus dem verbundenen Wochenplan und Differenz zur erfassten Zeit">
                  Soll {fmtDur(weekSoll)} · Δ <b>{fmtDiff(weekWork - weekSoll)}</b>
                </span>
              )}
              <span className="time-total">Woche: <b>{fmtDur(weekWork)}</b></span>
            </>
          )}
          {view === 'monat' && <span className="time-total" title="Monatssumme ohne Pausen">Monat: <b>{fmtDur(workIn(`${month}-01`, `${month}-${String(monthDays).padStart(2, '0')}`))}</b></span>}
          {view === 'jahr' && <span className="time-total" title="Jahressumme ohne Pausen">Jahr: <b>{fmtDur(workIn(`${year}-01-01`, `${year}-12-31`))}</b></span>}
        </div>
      </div>
    </>
  );
}

/**
 * M574: Restzeit der Fokus-Runde als mm:ss. Tickt selbst und schreibt nur den Text dieses einen Knotens — die Karte
 * zeichnet dafür nicht neu. Ruht im verdeckten Tab und während eine Karte gezogen wird (M491/M535); gestellt wird
 * immer genau auf den nächsten Sekundenwechsel, gerechnet wird aus dem gespeicherten Ende (nichts zählt herunter).
 */
function FokusRest({ bis }: { bis: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // EIN Textknoten bleibt, nur sein Inhalt wechselt (kein Ein- und Aushängen im Sekundentakt)
    const text = document.createTextNode(restText(bis - Date.now()));
    el.replaceChildren(text);
    let timer = 0;
    let weg = false;
    const plane = () => {
      window.clearTimeout(timer); timer = 0;
      if (weg) return;
      const rest = bis - Date.now();
      const neu = restText(rest);
      if (text.data !== neu) text.data = neu;
      if (rest <= 0 || document.hidden) return;
      if (zugLaeuft()) { nachZug(plane); return; }
      timer = window.setTimeout(plane, (rest % 1000 || 1000) + 20);
    };
    plane();
    document.addEventListener('visibilitychange', plane);
    return () => { weg = true; window.clearTimeout(timer); document.removeEventListener('visibilitychange', plane); };
  }, [bis]);
  return <span ref={ref} className="time-fokus-rest" translate="no" />;
}
