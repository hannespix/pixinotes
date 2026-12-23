import { useEffect, useMemo, useState } from 'react';
import { detectDates, downloadIcs, formatDue, useFristenStand, type DetectedDate } from '../../lib/dates';
import { useBoard } from '../../store';
import { ICalendar } from '../Icons';

/**
 * Fristen-Chips unter einer Karte: automatisch erkannte Datumsangaben
 * mit Countdown-Färbung. Klick → .ics-Kalendereintrag.
 */
export function DueChips({ text, context, fristen }: { text: string; context: string; /** M390: Notizen lesen ihre Fristen Block für Block (mit Anker) */ fristen?: () => DetectedDate[] }) {
  const showToast = useBoard((s) => s.showToast);
  // Countdown bleibt aktuell, auch wenn die App lange offen ist (N5)
  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNowTick((x) => x + 1), 10 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  // M459: neu lesen, sobald die nachgeladene Erkennung da ist
  const fristenStand = useFristenStand();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dates = useMemo(() => (fristen ? fristen() : detectDates(text)), [text, nowTick, fristen, fristenStand]);
  if (dates.length === 0) return null;

  return (
    <div className="due-chips" data-tipp-oeffnet="">
      {dates.map((d, i) => (
        <button
          key={i}
          className={`due-chip due-${d.urgency} nodrag`}
          title={`„${d.label}" erkannt – Klick erstellt Kalendereintrag (.ics)`}
          onClick={() => {
            downloadIcs(context, d.date);
            showToast('Kalendereintrag erstellt – in Outlook öffnen und speichern');
          }}
        >
          <ICalendar size={11} /> {formatDue(d)}
        </button>
      ))}
    </div>
  );
}
