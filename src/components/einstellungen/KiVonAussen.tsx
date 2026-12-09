// M565: Einstellungen → KI → „KI-Programme von außen (MCP)" — der Weg über das PixiNotes-Konto.
//
// Claude, ChatGPT & Co. sprechen das Konto über eine Adresse an (mcp/http.ts beim Konto-Backend); hier steht sie zum
// Kopieren, daneben die Programme, die schon Zugriff haben, mit „Trennen". Gezeigt wird das nur, wenn unter der
// Adresse wirklich der PixiNotes-Server antwortet (der Betreiber stellt ihn eigens bereit) — nachgesehen wird erst,
// wenn jemand den Aufklapper öffnet, nicht bei jedem Blick in die Einstellungen.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useBoard } from '../../store';
import { supabaseKonfiguriert } from '../../lib/kontoSupabase';
import { mcpAdresse, mcpBereit, pixiKontoAngemeldet, trennen, verbindungen, type McpVerbindung } from '../../lib/mcpFern';
import { Eigen, Gruppe, Knopf, Knoepfe, Notiz, Zeile } from './bausteine';

const tag = (zeit: string): string => new Date(zeit).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export function KiVonAussen({ geheZu, children }: { geheZu: (bereich: string) => void; children: ReactNode }) {
  const showToast = useBoard((s) => s.showToast);
  const anker = useRef<HTMLSpanElement>(null);
  const [bereit, setBereit] = useState(false);
  const [angemeldet, setAngemeldet] = useState(pixiKontoAngemeldet);
  const [liste, setListe] = useState<McpVerbindung[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState('');
  const [getrennt, setGetrennt] = useState(false);

  // Erst beim Aufklappen nachsehen, ob der Server da ist (ein Aufruf nach draußen — nicht ungefragt)
  useEffect(() => {
    if (!supabaseKonfiguriert()) return;
    const klappe = anker.current?.closest('details');
    if (!klappe) return;
    let aktiv = true, gefragt = false;
    const sehen = () => {
      if (!klappe.open || gefragt) return;
      gefragt = true;
      void mcpBereit().then((ja) => { if (aktiv) setBereit(ja); });
    };
    sehen();
    klappe.addEventListener('toggle', sehen);
    return () => { aktiv = false; klappe.removeEventListener('toggle', sehen); };
  }, []);

  const laden = useCallback(() => {
    if (!pixiKontoAngemeldet()) { setListe(null); return; }
    verbindungen().then((l) => { setListe(l); setFehler(''); }, (e: Error) => { setListe([]); setFehler(e.message); });
  }, []);
  useEffect(() => {
    if (!bereit) return;
    const auf = () => { setAngemeldet(pixiKontoAngemeldet()); laden(); };
    auf();
    window.addEventListener('pixinotes:konto', auf);
    window.addEventListener('pixinotes:konto-verbunden', auf);
    return () => { window.removeEventListener('pixinotes:konto', auf); window.removeEventListener('pixinotes:konto-verbunden', auf); };
  }, [bereit, laden]);

  const adresse = mcpAdresse();
  const kopieren = () => { void navigator.clipboard?.writeText(adresse).then(() => showToast('Adresse kopiert.'), () => showToast('Kopieren nicht möglich – bitte markieren.')); };
  const weg = (v: McpVerbindung) => {
    if (laeuft) return;
    setLaeuft(v.programm.id);
    trennen(v.programm.id).then(() => { setGetrennt(true); setListe((l) => (l ?? []).filter((x) => x.programm.id !== v.programm.id)); showToast('Verbindung getrennt.'); },
      (e: Error) => showToast(`Abgebrochen: ${e.message}`, false, 12000)).finally(() => setLaeuft(''));
  };

  return (
    <>
      <span ref={anker} hidden />
      {bereit && (
        <div data-taste="mcp-fern">
          <Gruppe>Über dein PixiNotes-Konto</Gruppe>
          <Notiz>Claude, ChatGPT und andere KI-Programme erreichen damit die Boards in deinem Konto – ohne etwas zu installieren. Trage im Programm diese Adresse ein:</Notiz>
          <div className="mcp-adresse">
            <pre className="mcp-code" data-taste="mcp-fern-adresse"><code translate="no">{adresse}</code></pre>
            <Knopf taste="mcp-fern-kopieren" onClick={kopieren}>Adresse kopieren</Knopf>
          </div>
          <ol className="mcp-schritte">
            <li><b>Claude:</b> Einstellungen → Connectors → „Benutzerdefinierten Connector hinzufügen", Adresse einfügen.</li>
            <li><b>ChatGPT:</b> Einstellungen → Apps und Connectors → Entwicklermodus einschalten → „Erstellen", Adresse einfügen.</li>
            <li>Beim ersten Verbinden meldest du dich hier an und erlaubst den Zugriff.</li>
          </ol>
          {!angemeldet && (
            <>
              <Notiz taste="mcp-fern-ohne-konto">Erreichbar sind nur Boards, die in deinem PixiNotes-Konto liegen – du bist gerade nicht angemeldet.</Notiz>
              <Knoepfe><Knopf taste="mcp-fern-anmelden" onClick={() => geheZu('konto')}>Zum Konto</Knopf></Knoepfe>
            </>
          )}
          {angemeldet && liste && (
            <div data-taste="mcp-fern-liste" data-anzahl={liste.length}>
              {liste.map((v) => (
                <Zeile key={v.programm.id} taste="mcp-fern-programm" name={<Eigen>{v.programm.name || v.programm.seite || 'KI-Programm'}</Eigen>}
                  hinweis={v.seit ? <><span>Verbunden seit</span> <span translate="no">{tag(v.seit)}</span></> : 'Verbunden'}>
                  <Knopf taste="mcp-fern-trennen" art="gefahr" disabled={!!laeuft} laeuft={laeuft === v.programm.id} onClick={() => weg(v)}>Trennen</Knopf>
                </Zeile>
              ))}
              {!liste.length && !fehler && <Notiz taste="mcp-fern-leer">Noch kein Programm verbunden.</Notiz>}
              {fehler && <Notiz warn taste="mcp-fern-fehler">{fehler}</Notiz>}
              {getrennt && <Notiz status taste="mcp-fern-getrennt">Getrennt. Ein laufender Zugriff endet spätestens nach einer Stunde von selbst.</Notiz>}
            </div>
          )}
          <Gruppe>Über deinen Sync-Ordner</Gruppe>
        </div>
      )}
      {children}
    </>
  );
}
