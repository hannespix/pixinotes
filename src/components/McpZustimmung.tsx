// M565: Die Zustimmungs-Seite — ein KI-Programm von außen (Claude, ChatGPT …) will auf das PixiNotes-Konto zugreifen.
//
// Der Anmelde-Server (Supabase Auth, OAuth 2.1) schickt den Nutzer mit `…/oauth/consent?authorization_id=…` her
// (public/oauth/consent.html springt mit `?mcp-zustimmung=…` in die App). Hier sieht er ruhig und klar: welches
// Programm, auf welches Konto, was es dann darf — und entscheidet. Wer nicht angemeldet ist, meldet sich zuerst an
// und landet danach wieder hier (die Anfrage bleibt gemerkt, auch über den E-Mail-Link hinweg).
//
// Nachgeladen: Die App lädt diese Datei nur, wenn eine Anfrage in der Adresse steht oder gemerkt ist (App.tsx).
import { useCallback, useEffect, useRef, useState } from 'react';
import { escDarueber } from '../lib/fensterEsc';
import { anderesKonto, anfrageLesen, entscheiden, pixiKontoAngemeldet, zustimmungAusAdresse, zustimmungMerken, zustimmungOffen, type McpAnfrage } from '../lib/mcpFern';
import { supabaseKonfiguriert } from '../lib/kontoSupabase';
import { useBoard } from '../store';
import { IX } from './Icons';

type Lage =
  | { art: 'laedt' }
  | { art: 'anmelden' }
  | { art: 'wartet' }          // die Anmeldung läuft in den Einstellungen — das Fenster tritt zurück
  | { art: 'anderes' }         // mit Google Drive oder OneDrive verbunden: dort erreicht der Server nichts
  | { art: 'anfrage'; anfrage: McpAnfrage }
  | { art: 'weiter'; wohin: string }
  | { art: 'fehler'; text: string };

/** Kennung der offenen Anfrage: aus der Adresse (dann merken), sonst die gemerkte */
function offeneAnfrage(): string | null {
  const neu = zustimmungAusAdresse();
  if (neu) { zustimmungMerken(neu); return neu; }
  return zustimmungOffen();
}
/**
 * Läuft gerade die Anmeldung, die diese Seite angestoßen hat? Am Modul gemerkt, nicht an der Komponente: Beim Anmelden
 * übernimmt die App den Stand des Kontos und baut ihre Oberfläche dabei neu auf — die Seite entsteht mittendrin neu
 * und muss wissen, dass sie hinter den Einstellungen zu warten hat.
 */
let anmeldungLaeuft = false;
const rechnerVon = (ziel: string): string => { try { const u = new URL(ziel); return u.host || u.protocol; } catch { return ''; } };

export default function McpZustimmung() {
  const [id] = useState(offeneAnfrage);
  const [lage, setLage] = useState<Lage>(() => (anmeldungLaeuft && !pixiKontoAngemeldet() ? { art: 'wartet' } : { art: 'laedt' }));
  const [laeuft, setLaeuft] = useState<'' | 'erlauben' | 'ablehnen'>('');
  const [zu, setZu] = useState(false);
  const fenster = useRef<HTMLDivElement>(null);

  const lesen = useCallback(() => {
    if (!id) return;
    if (!supabaseKonfiguriert()) { setLage({ art: 'fehler', text: 'Diese Fassung von PixiNotes kennt kein Konto – öffne die Verbindung in der Web-App.' }); return; }
    if (anderesKonto()) { setLage({ art: 'anderes' }); return; }
    if (!pixiKontoAngemeldet()) { setLage((l) => (l.art === 'wartet' ? l : { art: 'anmelden' })); return; }
    // Angemeldet: Die Einstellungen, die für die Anmeldung aufgingen, treten zurück — zu sehen ist nur die Anfrage
    if (anmeldungLaeuft) { anmeldungLaeuft = false; useBoard.getState().setSettingsOpen(false); }
    setLage({ art: 'laedt' });
    anfrageLesen(id).then((r) => {
      if (r.art === 'weiter') { zustimmungMerken(null); setLage({ art: 'weiter', wohin: rechnerVon(r.ziel) }); location.assign(r.ziel); return; }
      setLage({ art: 'anfrage', anfrage: r.anfrage });
    }).catch((e: Error) => setLage({ art: 'fehler', text: e.message }));
  }, [id]);

  useEffect(() => {
    lesen();
    // Nach der Anmeldung (auch in einem anderen Reiter: der E-Mail-Link) geht es von selbst weiter
    window.addEventListener('pixinotes:konto-verbunden', lesen);
    return () => window.removeEventListener('pixinotes:konto-verbunden', lesen);
  }, [lesen]);

  // Einstellungen ohne Anmeldung wieder geschlossen → die Anfrage zeigt sich wieder (sie ist nicht beantwortet)
  const einstOffen = useBoard((s) => s.settingsOpen);
  useEffect(() => {
    if (einstOffen || !anmeldungLaeuft) return;
    anmeldungLaeuft = false;
    if (pixiKontoAngemeldet()) lesen(); else setLage({ art: 'anmelden' });
  }, [einstOffen, lesen]);

  const schliessen = useCallback(() => { zustimmungMerken(null); setZu(true); }, []);
  const offen = !!id && !zu && lage.art !== 'wartet';
  useEffect(() => {
    if (!offen) return;
    fenster.current?.focus();
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape' && !escDarueber(fenster.current, e)) { e.stopPropagation(); schliessen(); } };
    window.addEventListener('keydown', taste, true);
    return () => window.removeEventListener('keydown', taste, true);
  }, [offen, schliessen]);

  if (!offen) return null;

  const tun = (erlauben: boolean) => {
    if (lage.art !== 'anfrage' || laeuft) return;
    setLaeuft(erlauben ? 'erlauben' : 'ablehnen');
    entscheiden(lage.anfrage.id, erlauben).then((ziel) => {
      zustimmungMerken(null);
      setLage({ art: 'weiter', wohin: rechnerVon(ziel) });
      location.assign(ziel);
    }).catch((e: Error) => { setLaeuft(''); setLage({ art: 'fehler', text: e.message }); });
  };
  const anmelden = () => { anmeldungLaeuft = true; setLage({ art: 'wartet' }); useBoard.getState().setSettingsOpen(true, 'konto'); };
  const programm = lage.art === 'anfrage' ? (lage.anfrage.programm.name || 'Ein KI-Programm') : '';

  return (
    <div className="modal-backdrop mcp-zu-hintergrund">
      <div className="modal mcp-zu" role="dialog" aria-modal="true" aria-labelledby="mcp-zu-titel" data-taste="mcp-zustimmung" data-lage={lage.art} tabIndex={-1} ref={fenster}>
        <div className="modal-head">
          <h2 id="mcp-zu-titel">KI-Programm verbinden</h2>
          <button className="modal-x" onClick={schliessen} aria-label="Schließen" data-taste="mcp-zu-schliessen"><IX size={16} /></button>
        </div>
        <div className="modal-body">
          <section className="modal-section">
            {lage.art === 'laedt' && <p className="mcp-zu-satz" role="status">Die Anfrage wird geladen …</p>}

            {lage.art === 'anmelden' && (
              <>
                <p className="mcp-zu-satz"><b>Ein KI-Programm möchte auf dein PixiNotes-Konto zugreifen.</b></p>
                <p className="mcp-zu-satz">Melde dich zuerst an – danach siehst du hier, welches Programm es ist, und entscheidest.</p>
                <div className="modal-buttons mcp-zu-knoepfe">
                  <button onClick={schliessen} data-taste="mcp-zu-abbrechen">Abbrechen</button>
                  <button className="primaer" onClick={anmelden} data-taste="mcp-zu-anmelden">Anmelden</button>
                </div>
              </>
            )}

            {lage.art === 'anderes' && (
              <>
                <p className="mcp-zu-satz"><b>Ein KI-Programm möchte auf ein PixiNotes-Konto zugreifen.</b></p>
                <p className="mcp-zu-satz">Du gleichst gerade mit einem anderen Konto ab (Google Drive oder OneDrive). Von außen erreichbar sind nur Boards, die im PixiNotes-Konto liegen.</p>
                <div className="modal-buttons mcp-zu-knoepfe"><button onClick={schliessen} data-taste="mcp-zu-abbrechen">Schließen</button></div>
              </>
            )}

            {lage.art === 'anfrage' && (
              <>
                <p className="mcp-zu-wer" data-taste="mcp-zu-wer"><b translate="no">{programm}</b> <span>möchte auf dein PixiNotes-Konto zugreifen.</span></p>
                <dl className="mcp-zu-angaben">
                  <div><dt>Konto</dt><dd translate="no" data-taste="mcp-zu-konto">{lage.anfrage.konto}</dd></div>
                  {lage.anfrage.zurueck && <div><dt>Führt zurück zu</dt><dd translate="no" data-taste="mcp-zu-zurueck">{lage.anfrage.zurueck}</dd></div>}
                </dl>
                <p className="mcp-zu-darf">Das Programm darf dann in deinem Namen</p>
                <ul className="mcp-zu-liste" data-taste="mcp-zu-darf">
                  <li>deine Boards und ihre Karten lesen</li>
                  <li>Boards und Karten anlegen und ändern</li>
                  <li>Karten und Boards löschen</li>
                </ul>
                <p className="modal-note">Den Namen nennt das Programm selbst. Erlaube nur, wenn du die Verbindung gerade selbst gestartet hast. Trennen kannst du jederzeit unter Einstellungen → KI.</p>
                <div className="modal-buttons mcp-zu-knoepfe">
                  <button onClick={() => tun(false)} disabled={!!laeuft} data-taste="mcp-zu-ablehnen">{laeuft === 'ablehnen' ? '…' : 'Ablehnen'}</button>
                  <button className="primaer" onClick={() => tun(true)} disabled={!!laeuft} data-taste="mcp-zu-erlauben">{laeuft === 'erlauben' ? '…' : 'Erlauben'}</button>
                </div>
              </>
            )}

            {lage.art === 'weiter' && (
              <p className="mcp-zu-satz" role="status" data-taste="mcp-zu-weiter"><span>Erledigt – es geht zurück zum KI-Programm</span>{lage.wohin ? <> (<span translate="no">{lage.wohin}</span>)</> : null}<span>. Dieses Fenster kannst du danach schließen.</span></p>
            )}

            {lage.art === 'fehler' && (
              <>
                <div className="modal-error" role="alert" data-taste="mcp-zu-fehler">{lage.text}</div>
                <div className="modal-buttons mcp-zu-knoepfe"><button onClick={schliessen} data-taste="mcp-zu-abbrechen">Schließen</button></div>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
