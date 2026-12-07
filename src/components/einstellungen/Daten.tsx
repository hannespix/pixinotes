// M563: Bereich „Sichern & Export" — eine Datei mit allem (M476), Markdown-Export, OneNote-Import, Rettungskopie.
import { useEffect, useRef, useState } from 'react';
import { useBoard } from '../../store';
import { t, zahlWort } from '../../lib/sprache';
import { exportToFolder } from '../../lib/exporter';
import { AUTO_KEY, letzteSicherung, sicherungEinspielenOeffnen } from '../../lib/sicherungTakt';
import { OneNoteImport } from '../OneNoteImport';
import RettungsKopie from '../RettungsKopie';
import { Knopf, SchalterZeile, Zeile, useLauf, type BereichProps } from './bausteine';

/** „heute" / „vor 3 Tagen" — wie lange die letzte Sicherung her ist */
export function sicherungAlter(): string {
  const l = letzteSicherung();
  if (!l) return '';
  const tage = Math.floor((Date.now() - l) / 86_400_000);
  // über t(): die Angabe wird in andere Sätze eingesetzt und muss dann schon in der Sprache der Oberfläche stehen
  return tage === 0 ? t('heute') : t(`vor ${zahlWort(tage, 'Tag', 'Tagen')}`);
}

export default function Daten({ onStand, schliessen, geheZu }: BereichProps) {
  const showToast = useBoard((s) => s.showToast);
  const { busy, lauf } = useLauf();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasFolderApi = 'showDirectoryPicker' in window;
  // M476: Anzeige „Letzte Sicherung" und der gewählte Ordner der Auto-Sicherung
  const [, setSicherTick] = useState(0);
  const [autoOrdner, setAutoOrdner] = useState('');
  const autoAn = (() => { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch { return false; } })();
  const neu = () => { setSicherTick((x) => x + 1); onStand(); };
  useEffect(() => {
    if (!autoAn) return;
    let aktiv = true;
    void import('../../lib/sicherung').then((m) => m.autoOrdner()).then((h) => { if (aktiv && h) setAutoOrdner(h.name); });
    window.addEventListener('pixinotes:sicherung-stand', neu);
    return () => { aktiv = false; window.removeEventListener('pixinotes:sicherung-stand', neu); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAn]);

  // EINE Datei (.pixinotes) mit allem; geht überall (Firefox, file://, USB-Stick, Mail-Anhang)
  const allesSichern = () => lauf(async () => {
    try { await (await import('../../lib/sicherung')).allesSichern(); }
    catch (e) { showToast(`Sichern abgebrochen: ${String((e as Error).message)}`, false, 8000); }
    neu();
  }, 'datei');
  const autoUmschalten = (an: boolean) => lauf(async () => {
    const m = await import('../../lib/sicherung');
    if (!an) { await m.autoAusschalten(); setAutoOrdner(''); neu(); return; }
    try {
      const name = await m.autoEinschalten();
      if (name) { setAutoOrdner(name); showToast(`Automatische Sicherung an – täglich in „${name}", die letzten ${m.AUTO_BEHALTEN} bleiben.`, false, 6000); }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') showToast(`Ordner nicht verfügbar: ${String((e as Error).message)}`, false, 8000);
    }
    neu();
  }, 'auto');
  const markdown = () => lauf(async () => {
    const st = useBoard.getState();
    const r = await exportToFolder(st.spaces, st.boards);
    showToast(r === 'ok' ? 'In Ordner gespeichert' : 'Markdown-Datei heruntergeladen');
  }, 'folder');

  const letzte = letzteSicherung();
  return (
    <>
      <Zeile
        name="Alles sichern" taste="letzte-sicherung" status
        hinweis={letzte ? `Letzte Sicherung: ${new Date(letzte).toLocaleString('de-DE')} (${sicherungAlter()}).` : 'Noch keine Sicherung – der Browser-Speicher ist kein Backup.'}
      >
        <Knopf art={letzte ? undefined : 'haupt'} disabled={!!busy} laeuft={busy === 'datei'} onClick={allesSichern} taste="alles-sichern">Alles sichern</Knopf>
      </Zeile>
      <Zeile name="Sicherung einspielen" hinweis="Eine .pixinotes-Datei laden – mit Vorschau, was sich ändert.">
        <Knopf disabled={!!busy} onClick={() => fileInputRef.current?.click()} taste="sicherung-einspielen">Datei wählen…</Knopf>
        <input
          ref={fileInputRef} type="file" accept=".pixinotes,.json,application/json,application/zip" style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) { schliessen(); sicherungEinspielenOeffnen(f); }
            e.target.value = '';
          }}
        />
      </Zeile>
      {hasFolderApi && (
        <SchalterZeile
          name="Automatisch sichern" taste="auto-sicherung" disabled={busy === 'auto'}
          hinweis={autoAn && autoOrdner ? `Täglich in „${autoOrdner}", die letzten 7 bleiben.` : 'Täglich in einen Ordner deiner Wahl.'}
          an={autoAn} onAn={(an) => void autoUmschalten(an)}
        />
      )}
      <Zeile name="Markdown-Export" hinweis={hasFolderApi ? 'Alle Boards als Dateien in einen Ordner, lesbar in Obsidian.' : 'Alle Boards in einer Markdown-Datei.'}>
        <Knopf disabled={!!busy} laeuft={busy === 'folder'} onClick={markdown} taste="markdown-export">Exportieren</Knopf>
      </Zeile>
      <OneNoteImport onClose={schliessen} onKonten={() => geheZu('konten')} />
      {/* M529: Rettungskopie eines unlesbaren gespeicherten Stands (nur, wenn es eine gibt) */}
      <RettungsKopie />
    </>
  );
}
