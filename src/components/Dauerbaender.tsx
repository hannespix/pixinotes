// M511: Dauerbänder — Meldungen, die stehen bleiben, solange ein Zustand gilt („Nur lesen", „… führt vor", Timer,
// „anderes Fenster"). Sie liegen in EINEM Stapel (`.dauerbaender` in App.tsx):
//   · am Desktop ist der Stapel `display: contents` — jedes Band sitzt wie bisher an seiner Stelle;
//   · am Telefon ist er eine Spalte UNTER Kopfzeile und Live-Leiste, eine Ebene tiefer als die Bedienung
//     (--ebene-dauerband in 00-tokens.css). Vorher lag „Nur lesen" mitten über der Live-Leiste und damit über dem
//     Reaktions-Knopf: Gäste konnten am Telefon nicht reagieren.
import { useEffect, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { useBoard } from '../store';
import { KONTO_ZEILE_MAX, mbText, ZU_GROSS_EREIGNIS, zuGrossStand, type ZuGross } from '../lib/abgleichGroesse';
import { ICloudAlert, IChevronL, IChevronR, ILock } from './Icons';

/** Nach so vielen Millisekunden schrumpft ein Dauerband am Telefon auf sein Kurzwort */
export const BAND_KURZ_NACH = 6000;

/**
 * Ein Band klappt nach `ms` von selbst auf seine Kurzform; antippen zeigt es wieder ganz (und es klappt danach
 * wieder zu). Ändert sich `schluessel` (neuer Zustand, z. B. anderes Board), steht es zuerst wieder ganz da.
 * Die Kurzform wirkt nur am Telefon (CSS); am Desktop bleibt das Band, wie es war.
 */
export function useBandKurz(schluessel: string, ms = BAND_KURZ_NACH): [boolean, (kurz: boolean) => void] {
  const [kurz, setKurz] = useState(false);
  const [lauf, setLauf] = useState(0);
  useEffect(() => { setKurz(false); setLauf((n) => n + 1); }, [schluessel]);
  useEffect(() => {
    if (kurz) return;
    const t = window.setTimeout(() => setKurz(true), ms);
    return () => window.clearTimeout(t);
  }, [kurz, lauf, ms]);
  const setzen = (k: boolean) => { setKurz(k); if (!k) setLauf((n) => n + 1); };
  return [kurz, setzen];
}

/** M360: Nur lesend geteiltes Board — sagen, warum nichts geht, und den Ausweg anbieten */
export function LeseBand({ id, von }: { id: string; von?: string }) {
  const [kurz, setKurz] = useBandKurz(id);
  return (
    <div className={`lese-band${kurz ? ' kurz' : ''}`} role="status" data-taste="lese-band"
      onClick={kurz ? () => setKurz(false) : undefined}>
      <span><ILock size={13} /> <b>Nur lesen</b><span className="band-mehr"> · {von ? `geteilt von ${von}` : 'geteiltes Board'}</span></span>
      <button onClick={() => useBoard.getState().duplicateBoard(id)} data-taste="lese-kopie">Eigene Kopie anlegen</button>
      <button className="band-klapp" data-taste="lese-klapp" aria-expanded={!kurz}
        aria-label={kurz ? 'Hinweis ganz zeigen' : 'Hinweis verkleinern'} title={kurz ? 'Hinweis ganz zeigen' : 'Hinweis verkleinern'}
        onClick={(e) => { e.stopPropagation(); setKurz(!kurz); }}>
        {kurz ? <IChevronR size={14} /> : <IChevronL size={14} />}
      </button>
    </div>
  );
}

/**
 * M581: Das aktive Board ist zu groß für den Konto-Abgleich (über 6 MiB Zeichen, meist Bilder). Der Abgleich lässt es
 * aus (lib/kontoSync.ts), die anderen Boards gleichen weiter ab; hier bleibt es vollständig. Das Band sagt, wie groß es
 * ist, und zeigt auf Wunsch die Karten, die am meisten Platz brauchen — löschen oder auf ein anderes Board legen macht
 * es wieder abgleichbar. Nichts wird von selbst geändert.
 */
export function ZuGrossBand() {
  const activeId = useBoard((s) => s.activeId);
  const [stand, setStand] = useState<Readonly<Record<string, ZuGross>>>(zuGrossStand);
  useEffect(() => {
    const neu = () => setStand(zuGrossStand());
    window.addEventListener(ZU_GROSS_EREIGNIS, neu);
    neu();
    return () => window.removeEventListener(ZU_GROSS_EREIGNIS, neu);
  }, []);
  const z = stand[activeId];
  const [kurz, setKurz] = useBandKurz(`${activeId}:${z?.zeichen ?? 0}`);
  const { fitView } = useReactFlow();
  if (!z) return null;
  const zeigen = () => {
    const st = useBoard.getState();
    const board = st.boards.find((b) => b.id === activeId);
    if (!board) return;
    // Karten nach ihrem Platz im Board (mit Bildern) — so viele, bis zusammen der Überhang erreicht ist
    const groessen = board.nodes.map((n) => ({ id: n.id, n: JSON.stringify(n).length })).sort((a, b) => b.n - a.n);
    const ueber = z.zeichen - KONTO_ZEILE_MAX;
    const wahl: string[] = []; let summe = 0;
    for (const g of groessen) { if (summe > ueber && wahl.length) break; wahl.push(g.id); summe += g.n; }
    const ids = new Set(wahl);
    st.onNodesChange(board.nodes.filter((n) => !!n.selected !== ids.has(n.id)).map((n) => ({ type: 'select' as const, id: n.id, selected: ids.has(n.id) })));
    void fitView({ nodes: wahl.map((id) => ({ id })), padding: 0.2, duration: 380 });
    st.showToast(wahl.length === 1
      ? `Diese Karte braucht ${mbText(summe)} – löschen oder auf ein anderes Board legen, dann gleicht das Board wieder ab.`
      : `Diese ${wahl.length} Karten brauchen zusammen ${mbText(summe)} – löschen oder auf ein anderes Board legen, dann gleicht das Board wieder ab.`, false, 9000);
  };
  return (
    <div className={`lese-band zu-gross-band${kurz ? ' kurz' : ''}`} role="status" data-taste="zu-gross-band" data-zeichen={z.zeichen}
      onClick={kurz ? () => setKurz(false) : undefined}>
      <span>
        <ICloudAlert size={13} /> <b>Zu groß für den Abgleich</b>
        <span className="band-mehr">{z.imKonto ? ` · ${mbText(z.zeichen)}, Grenze 6 MB · Änderungen bleiben auf diesem Gerät` : ` · ${mbText(z.zeichen)}, Grenze 6 MB · bleibt nur auf diesem Gerät`}</span>
      </span>
      <button onClick={(e) => { e.stopPropagation(); zeigen(); }} data-taste="zu-gross-zeigen">Größte Karten zeigen</button>
      <button className="band-klapp" data-taste="zu-gross-klapp" aria-expanded={!kurz}
        aria-label={kurz ? 'Hinweis ganz zeigen' : 'Hinweis verkleinern'} title={kurz ? 'Hinweis ganz zeigen' : 'Hinweis verkleinern'}
        onClick={(e) => { e.stopPropagation(); setKurz(!kurz); }}>
        {kurz ? <IChevronR size={14} /> : <IChevronL size={14} />}
      </button>
    </div>
  );
}
