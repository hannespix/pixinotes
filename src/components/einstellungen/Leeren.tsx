// M563: Bereich „Zurücksetzen" — das eine Gefährliche steht für sich, am Ende, mit doppelter Rückfrage.
import { useBoard } from '../../store';
import { disconnectSync, getSyncHandle, syncSupported } from '../../lib/syncFolder';
import { clearWebdav, loadWebdav } from '../../lib/webdav';
import { kontoAbmelden, loadKonto } from '../../lib/kontoSync';
import { Knopf, Zeile, type BereichProps } from './bausteine';

export default function Leeren({ schliessen }: BereichProps) {
  const showToast = useBoard((s) => s.showToast);

  /** Alles leeren — bewusst zweistufig (Bestätigung + Tipp-Wort), kein Undo */
  const allesLeeren = async () => {
    // M390: EIN Text (kein zusammengesetzter) — nur so findet ihn das Wörterbuch
    if (!window.confirm(`Wirklich ALLES leeren?\n\nAlle Bereiche, Projekte, Boards, Karten, Versionen und Vorlagen werden gelöscht. Ein verbundener Sync-Ordner wird getrennt (seine Dateien bleiben unangetastet). KI-Einstellungen bleiben erhalten.\n\nTipp: Vorher unter „Sichern & Export" „Alles sichern" – die Datei enthält auch Vorlagen, große Dateien und eigene Tools.`)) return;
    const word = window.prompt('Zur Bestätigung bitte LEEREN eingeben:');
    if ((word ?? '').trim().toUpperCase() !== 'LEEREN') {
      showToast('Abgebrochen – nichts wurde gelöscht.');
      return;
    }
    // Sync trennen, BEVOR geleert wird — sonst würde der Auto-Sync den leeren Stand in den Ordner, auf den Server
    // oder ins Konto schreiben und die Kopie dort überschreiben
    if (syncSupported() && await getSyncHandle().catch(() => null)) await disconnectSync().catch(() => {});
    if (loadWebdav()) clearWebdav();
    if (loadKonto()) kontoAbmelden();
    useBoard.getState().resetAll();
    schliessen();
  };

  return (
    <Zeile name="Alles leeren" hinweis="Löscht alle Boards, Karten und Vorlagen – ohne Rückgängig. Vorher sichern." gefahr>
      <Knopf art="gefahr" onClick={() => void allesLeeren()} taste="alles-leeren">Alles leeren…</Knopf>
    </Zeile>
  );
}
