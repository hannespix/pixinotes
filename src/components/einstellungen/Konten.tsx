// M563: Bereich „Konten & Kalender" — Google und Microsoft 365 liefern Termine in die Kalender-Karten, Microsoft auf
// Wunsch auch OneNote. Statuszeile + ein Knopf; die Felder erscheinen erst nach „Verbinden".
import { useState } from 'react';
import { useBoard } from '../../store';
import {
  connectGoogle, connectMicrosoft, disconnect as disconnectCalAccount,
  invalidateAccountEvents, loadCalAccounts, msHasMail, msHasNotes, oauthAvailable, patchCalAccounts, type CalAccounts,
} from '../../lib/calAccounts';
import { bekannteClientId, bekannterTenant } from '../../lib/kontoSync';
import { imBau } from '../../lib/betreiberWerte';
import { FeldZeile, Formular, Knoepfe, Knopf, Mehr, Notiz, SchalterZeile, Zeile, teile, useLauf, type BereichProps } from './bausteine';

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Konten({ onStand }: BereichProps) {
  const showToast = useBoard((s) => s.showToast);
  const { busy, lauf } = useLauf();
  // Kalender-Konten leben in einem EIGENEN localStorage-Schlüssel (nie im Board-Store)
  const [calAcc, setCalAcc] = useState<CalAccounts>(() => loadCalAccounts());
  // M442: Die Client-IDs kommen vom Betreiber (Build) — Nutzer tippen sie nicht
  const [gClientId, setGClientId] = useState(() => loadCalAccounts().google?.clientId || bekannteClientId('google'));
  /** M442: Nur die E-Mail-Adresse — Google wählt damit das Konto vor */
  const [gMail, setGMail] = useState('');
  const [msClientId, setMsClientId] = useState(() => loadCalAccounts().ms?.clientId || bekannteClientId('ms'));
  const [msTenant, setMsTenant] = useState(() => loadCalAccounts().ms?.tenant ?? '');
  // Microsoft: beim Verbinden gleich den OneNote-Lesezugriff mitnehmen?
  const [msMitNotes, setMsMitNotes] = useState(false);
  const [gOffen, setGOffen] = useState(false);
  const [msOffen, setMsOffen] = useState(false);

  const neu = () => { setCalAcc(loadCalAccounts()); onStand(); };
  const doConnectGoogle = () => lauf(async () => {
    const name = await connectGoogle(gClientId.trim(), MAIL.test(gMail.trim()) ? gMail.trim() : undefined);
    neu(); setGOffen(false);
    showToast(`Google verbunden: ${name}`);
  }, 'google');
  const doConnectMs = () => lauf(async () => {
    // M564: Bringt der Build die App-ID mit, gibt es kein Tenant-Feld — dann gilt der Tenant des Builds
    const name = await connectMicrosoft(msClientId.trim(), msTenant.trim() || (imBau('ms') ? bekannterTenant() : 'common'), msMitNotes);
    neu(); setMsOffen(false);
    showToast(`Microsoft 365 verbunden: ${name}`);
  }, 'ms');
  /** M300: OneNote nachträglich freischalten — dieselbe App-ID, ein weiteres Bestätigen */
  const doMsNotes = () => lauf(async () => {
    const acc = loadCalAccounts().ms;
    if (!acc) return;
    const name = await connectMicrosoft(acc.clientId, acc.tenant ?? 'common', true);
    neu();
    showToast(`OneNote freigeschaltet: ${name}`);
  }, 'ms');
  const toggleGoogleCalendar = (calId: string, enabled: boolean) => {
    const g = loadCalAccounts().google;
    if (!g) return;
    patchCalAccounts({ google: { ...g, calendars: (g.calendars ?? []).map((c) => (c.id === calId ? { ...c, enabled } : c)) } });
    invalidateAccountEvents();
    neu();
  };

  const google = calAcc.google?.token ? calAcc.google : null;
  const ms = (calAcc.ms?.token || calAcc.ms?.refreshToken) ? calAcc.ms : null;

  return (
    <>
      {!oauthAvailable() && <Notiz>Die Einzeldatei kann sich nicht anmelden – dafür die gehostete App nutzen. Ohne Anmeldung: ICS-Abo in der Kalender-Karte.</Notiz>}

      {google ? (
        <>
          <Zeile name="Google" hinweis={google.connectedAs ? `Verbunden als „${google.connectedAs}"` : 'Verbunden'} taste="google-stand" status>
            <Knopf onClick={() => { disconnectCalAccount('google'); neu(); showToast('Google-Konto getrennt.'); }} taste="google-trennen">Trennen</Knopf>
          </Zeile>
          {(google.calendars ?? []).map((c) => (
            <SchalterZeile key={c.id} name={<span translate="no">{c.name}</span>} an={c.enabled} onAn={(an) => toggleGoogleCalendar(c.id, an)} />
          ))}
        </>
      ) : (
        <>
          {/* M442: Für Nutzer nur die E-Mail-Adresse und ein Knopf — die Client-ID richtet der Betreiber einmal ein */}
          <Zeile
            name="Google" status taste={gClientId.trim() ? 'google-stand' : 'google-nicht-eingerichtet'}
            hinweis={gClientId.trim() ? 'Nicht verbunden' : 'Auf dieser Installation noch nicht eingerichtet – Termine kommen per ICS-Abo.'}
          >
            {gClientId.trim() ? <Knopf onClick={() => setGOffen((o) => !o)} taste="google-oeffnen">{gOffen ? 'Schließen' : 'Verbinden'}</Knopf> : null}
          </Zeile>
          {gOffen && gClientId.trim() && (
            <Formular taste="google-formular">
              <FeldZeile name="Google-Konto" typ="email" autoComplete="email" platzhalter="name@gmail.com (optional)" wert={gMail} onWert={setGMail} taste="google-mail" />
              <Knoepfe>
                <Knopf art="haupt" disabled={!oauthAvailable() || busy === 'google'} laeuft={busy === 'google'} onClick={doConnectGoogle} taste="google-verbinden">Mit Google verbinden</Knopf>
              </Knoepfe>
            </Formular>
          )}
          {!imBau('google') && (
            <Mehr titel="Für Betreiber: Google-Anmeldung einrichten" taste="google-betreiber">
              <FeldZeile name="Client-ID" platzhalter="xxxxx.apps.googleusercontent.com" wert={gClientId} onWert={setGClientId} hinweis={`OAuth-Client „Webanwendung", JavaScript-Quelle ${location.origin}`} />
              <Notiz>Am besten als Repository-Variable <code>VITE_GOOGLE_CLIENT_ID</code> hinterlegen – dann sieht kein Nutzer dieses Feld.</Notiz>
            </Mehr>
          )}
        </>
      )}

      {ms ? (
        <>
          <Zeile
            name="Microsoft 365" taste="ms-stand" status
            hinweis={teile(ms.connectedAs ? `Verbunden als „${ms.connectedAs}"` : 'Verbunden', 'Kalender', msHasNotes(ms) ? 'OneNote' : '', msHasMail(ms) ? 'Postfach' : '')}
          >
            <Knopf onClick={() => { disconnectCalAccount('ms'); neu(); showToast('Microsoft-Konto getrennt.'); }} taste="ms-trennen">Trennen</Knopf>
          </Zeile>
          {!msHasNotes(ms) && (
            <Knoepfe>
              <Knopf disabled={!oauthAvailable() || busy === 'ms'} laeuft={busy === 'ms'} onClick={doMsNotes} taste="ms-onenote">OneNote freischalten</Knopf>
            </Knoepfe>
          )}
        </>
      ) : (
        <>
          {/* M564: wie bei Google — für Nutzer ein Knopf; App-ID und Tenant richtet der Betreiber ein (Build), sonst im Aufklapper */}
          <Zeile
            name="Microsoft 365" status taste={msClientId.trim() ? 'ms-stand' : 'ms-nicht-eingerichtet'}
            hinweis={msClientId.trim() ? 'Nicht verbunden' : 'Auf dieser Installation noch nicht eingerichtet – Termine kommen per ICS-Abo.'}
          >
            {msClientId.trim() ? <Knopf onClick={() => setMsOffen((o) => !o)} taste="ms-oeffnen">{msOffen ? 'Schließen' : 'Verbinden'}</Knopf> : null}
          </Zeile>
          {msOffen && msClientId.trim() && (
            <Formular taste="ms-formular">
              <SchalterZeile name="Auch OneNote lesen" an={msMitNotes} onAn={setMsMitNotes} taste="ms-mit-notes" />
              <Knoepfe>
                <Knopf art="haupt" disabled={!oauthAvailable() || busy === 'ms'} laeuft={busy === 'ms'} onClick={doConnectMs} taste="ms-verbinden">Mit Microsoft verbinden</Knopf>
              </Knoepfe>
            </Formular>
          )}
          {!imBau('ms') && (
            <Mehr titel="Für Betreiber: Microsoft-Anmeldung einrichten" taste="ms-betreiber">
              <FeldZeile name="App-ID (Client)" platzhalter="00000000-0000-0000-0000-000000000000" wert={msClientId} onWert={setMsClientId} taste="ms-app-id" hinweis={`App-Registrierung „Single-Page-Anwendung", Umleitungs-URI ${location.origin + location.pathname}`} />
              <FeldZeile name="Tenant (optional)" platzhalter="common (oder eure Tenant-ID)" wert={msTenant} onWert={setMsTenant} taste="ms-tenant" />
              <Notiz>Am besten als Repository-Variable <code>VITE_MS_CLIENT_ID</code> (und <code>VITE_MS_TENANT</code>) hinterlegen – dann sieht kein Nutzer diese Felder.</Notiz>
            </Mehr>
          )}
        </>
      )}
    </>
  );
}
