// M563: Bereich „Synchronisation" — Status zuerst (womit verbunden, letzter Abgleich, Trennen), der Weg und seine
// Felder erst nach „Verbinden". Die Wege selbst sind unverändert: Konto (PixiNotes-Konto, Google Drive, OneDrive),
// Ordner (Cloud-Client), WebDAV (Server), Datei (Dateien-App) — dazu Team-Ordner je Projekt.
import { Fragment, useEffect, useRef, useState } from 'react';
import { useBoard } from '../../store';
import { ablageVorab } from '../../store/speicher';
import { oauthAvailable } from '../../lib/calAccounts';
import {
  applySync, checkSyncRemote, disconnectSync, ensurePermission, getSyncHandle, knownStamp,
  permissionState, pickSyncFolder, readSync, syncSupported, writeSync,
  type SyncDirHandle,
} from '../../lib/syncFolder';
import {
  applyWebdav, clearWebdav, loadWebdav, saveWebdav, webdavRead, webdavStamp,
  webdavTest, webdavWrite, type WebdavConfig,
} from '../../lib/webdav';
import {
  applyKonto, bekannteClientId, bekannterTenant, kontoAbmelden, kontoAnmelden, kontoAnmeldenSupabase, kontoDateiMaxMb, kontoIstEigenes, kontoLabel, kontoLesen, kontoLiveVerbunden, kontoLoeschen, kontoStamp,
  kontoVerbinden, kontoWrite, loadKonto, type Anbieter, type KontoSitzung, type VerbindenErgebnis,
} from '../../lib/kontoSync';
import { AnbieterAusFehler, sbAnbieterAn, sbLinkSenden, sbOAuthStarten, sbPasswortAnmelden, sbRegistrieren, supabaseKonfig, supabaseKonfigSpeichern, supabaseKonfiguriert, type SbSitzung } from '../../lib/kontoSupabase';
import {
  applyFilesSync, filesSyncDirty, filesSyncStamp, isAppleTouch,
  isStandalone, readSyncFile, saveViaFiles,
} from '../../lib/filesSync';
import {
  applyProjectPayload, connectProjectSync, disconnectProjectSync,
  joinProjectFolder, projectHandle, projectStamp, projectSyncMeta, readProjectFile, writeProjectSync,
} from '../../lib/projectSync';
import { corsRequestText } from '../../lib/webdavCorsText';
import { fehltImBau, imBau } from '../../lib/betreiberWerte';
import { buildInviteMailto, buildInviteText } from '../../lib/projektEinladung';
import { zahlWort } from '../../lib/sprache';
import KontoAufraeumen from '../KontoAufraeumen';
import { AuswahlZeile, Eigen, Fehler, FeldZeile, Formular, Knoepfe, Knopf, Mehr, Notiz, SegmentZeile, Zeile, teile, useLauf, wann, type BereichProps } from './bausteine';

// Sync-Audit M81: Import ist erst „fertig", wenn er auch in localStorage liegt — vorher log der Erfolgs-Toast bei
// vollem Speicher (Stand nur im RAM, nach Neustart wieder weg). Jetzt wird ehrlich gewarnt und KEIN Stempel gesetzt.
export const QUOTA_IMPORT_MSG =
  'Geladen, aber NICHT dauerhaft gespeichert – der Browser-Speicher ist voll! '
  + 'Bitte Platz schaffen (z. B. große Bilder löschen) und erneut laden, sonst ist der Stand nach dem Schließen weg.';

type SyncWeg = 'konto' | 'ordner' | 'webdav' | 'datei';
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Sync({ ziel, onStand }: BereichProps) {
  const showToast = useBoard((s) => s.showToast);
  const setOpen = useBoard((s) => s.setSettingsOpen);
  const spaces = useBoard((s) => s.spaces);
  const { busy, lauf } = useLauf();

  // ---- Stand: womit ist dieses Gerät verbunden? ----
  const [syncHandle, setSyncHandle] = useState<SyncDirHandle | null>(null);
  const [syncPerm, setSyncPerm] = useState<'granted' | 'prompt'>('granted');
  const [davCfg, setDavCfg] = useState<WebdavConfig | null>(() => loadWebdav());
  const [kontoSitz, setKontoSitz] = useState<KontoSitzung | null>(() => loadKonto());
  // Team-Ordner (M145): welche Projekte hängen an welchem Ordner (nur Namen, keine Geheimnisse)
  const [psMeta, setPsMeta] = useState<Record<string, { folder: string }>>(() => projectSyncMeta());
  const [psPick, setPsPick] = useState('');
  const [filesTick, setFilesTick] = useState(0);   // erzwingt Neuanzeige nach Sichern/Laden
  const filesSyncRef = useRef<HTMLInputElement>(null);

  // ---- Formular: erst nach „Verbinden" (M360: wer einer Einladung folgt, landet direkt bei der Anmeldung) ----
  const [formOffen, setFormOffen] = useState(ziel === 'konto' && !loadKonto());
  const wegManuell = useRef(false);
  // Weg-Vorwahl: das Konto zuerst, dann WebDAV, sonst der Ordner (wo möglich), sonst die Datei
  const [weg, setWeg] = useState<SyncWeg>(() => (loadKonto() || ziel === 'konto' ? 'konto' : loadWebdav() ? 'webdav' : syncSupported() ? 'ordner' : 'datei'));
  const waehleWeg = (w: SyncWeg) => { wegManuell.current = true; setWeg(w); };
  // WebDAV-Fehler dauerhaft IM Fenster zeigen — der Toast liegt unterm Einstellungsfenster schnell außerhalb des Blicks
  const [davError, setDavError] = useState('');
  const [davUrl, setDavUrl] = useState(() => loadWebdav()?.url ?? '');
  const [davUser, setDavUser] = useState(() => loadWebdav()?.user ?? '');
  const [davSecret, setDavSecret] = useState(() => loadWebdav()?.secret ?? '');
  // M317: Konto-Sync (Google Drive / OneDrive); M328: eigenes PixiNotes-Konto — E-Mail-Link oder Passwort
  const [kontoError, setKontoError] = useState('');
  const [kontoGid, setKontoGid] = useState(() => bekannteClientId('google'));
  const [kontoMsid, setKontoMsid] = useState(() => bekannteClientId('ms'));
  const [kontoTenant, setKontoTenant] = useState(() => bekannterTenant());
  const [kontoMail, setKontoMail] = useState('');
  const [kontoPass, setKontoPass] = useState('');
  const [kontoLinkWeg, setKontoLinkWeg] = useState(false);
  // M479: „Mit Google anmelden" am PixiNotes-Konto (Supabase-OAuth): welche Anbieter an sind, Hinweis wenn aus
  const [sbWege, setSbWege] = useState<Record<string, boolean> | null>(null);
  const [sbAus, setSbAus] = useState('');
  const [sbUrl, setSbUrl] = useState(() => supabaseKonfig().url);
  const [sbKey, setSbKey] = useState(() => supabaseKonfig().key);

  // Verbundenen Sync-Ordner + Berechtigung zeigen (der Zugriff überlebt Neustarts über IndexedDB)
  useEffect(() => {
    if (!syncSupported()) return;
    getSyncHandle()
      .then(async (h) => {
        setSyncHandle(h ?? null);
        if (h) setSyncPerm(await permissionState(h));
        if (h && !wegManuell.current && !loadKonto() && !loadWebdav()) setWeg('ordner');
      })
      .catch(() => {});
  }, []);

  // M479: Einmal still nachsehen, welche Anbieter das Konto-Backend kennt — Microsoft zeigt sich nur, wenn es an ist
  useEffect(() => {
    if (!formOffen || weg !== 'konto' || kontoSitz || !supabaseKonfiguriert() || !oauthAvailable()) return;
    let aktiv = true;
    void sbAnbieterAn().then((w) => { if (aktiv) setSbWege(w); });
    return () => { aktiv = false; };
  }, [formOffen, weg, kontoSitz]);

  // M328: Die Rückkehr vom E-Mail-Link meldet an, während das Fenster vielleicht offen ist
  useEffect(() => {
    const auf = () => setKontoSitz(loadKonto());
    window.addEventListener('pixinotes:konto', auf);
    return () => window.removeEventListener('pixinotes:konto', auf);
  }, []);

  // Die Kopfzeile des Bereichs zeigt den Stand — nach jeder Änderung neu rechnen lassen
  useEffect(() => { onStand(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [kontoSitz, davCfg, syncHandle]);

  const dateiWeg = !syncSupported();
  const dateiGesichert = dateiWeg && !!filesSyncStamp() && filesTick >= 0;
  const verbunden = !!kontoSitz || !!syncHandle || !!davCfg || dateiGesichert;

  // ---- WebDAV ----
  const doDav = (marke: string, fn: () => Promise<unknown>) => lauf(async () => {
    setDavError('');
    try { await fn(); } catch (e) { setDavError(String((e as Error).message)); throw e; }
  }, marke);
  const davConnect = () => doDav('dav', async () => {
    const cfg: WebdavConfig = { url: davUrl.trim(), user: davUser.trim(), secret: davSecret, auto: true };
    const state = await webdavTest(cfg);
    saveWebdav(cfg);
    setDavCfg(cfg);
    setFormOffen(false);
    if (state === 'vorhanden') {
      showToast('Verbunden – auf dem Server liegt bereits ein Stand. „Vom Server laden" holt ihn.');
    } else {
      await webdavWrite(cfg);
      showToast('Verbunden – aktueller Stand wurde hochgeladen. Änderungen syncen ab jetzt automatisch.');
    }
  });
  const davPush = () => doDav('davpush', async () => {
    const stamp = await webdavWrite(davCfg!);
    showToast(`Hochgeladen (${new Date(stamp).toLocaleTimeString('de-DE')}).`);
  });
  const davPull = () => doDav('davpull', async () => {
    const p = await webdavRead(davCfg!);
    if (!p) { showToast('Auf dem Server liegt (noch) keine PixiNotes-Datei.'); return; }
    if (!window.confirm(`Stand vom ${new Date(p.savedAt).toLocaleString('de-DE')} laden? Der lokale Stand wird ersetzt (Strg+Z geht danach nicht zurück).`)) return;
    await ablageVorab(p.boards); // M532: Bilder zuerst in den Datei-Speicher
    if (!applyWebdav(p)) { showToast(QUOTA_IMPORT_MSG); return; }
    showToast('Stand vom WebDAV-Server geladen.');
  });
  const davDisconnect = () => {
    clearWebdav();
    setDavCfg(null);
    setDavSecret('');
    showToast('WebDAV getrennt – Zugangsdaten gelöscht, Daten bleiben lokal erhalten.');
  };
  const copyCorsText = async () => {
    const text = corsRequestText(davCfg ?? (davUrl.trim() ? { url: davUrl.trim(), user: '', secret: '', auto: false } : null));
    try {
      await navigator.clipboard.writeText(text);
      showToast('Text für die IT kopiert – er enthält keine Zugangsdaten.');
    } catch {
      // Zwischenablage verweigert (Safari ohne Nutzergeste o. Ä.) → als Mail öffnen
      const [subject, ...rest] = text.split('\n');
      location.href = `mailto:?subject=${encodeURIComponent(subject.replace(/^Betreff:\s*/, ''))}&body=${encodeURIComponent(rest.join('\n').trim())}`;
    }
  };

  // ---- Konto ----
  const doKonto = (marke: string, fn: () => Promise<unknown>) => lauf(async () => {
    setKontoError('');
    try { await fn(); } catch (e) { setKontoError(String((e as Error).message)); throw e; }
  }, marke);
  const kontoMeldung = (r: VerbindenErgebnis, wo: string) => {
    if (r === 'hochgeladen') showToast(`Angemeldet – der aktuelle Stand liegt jetzt in ${wo}. Änderungen gleichen sich ab jetzt automatisch ab.`);
    else if (r === 'uebernommen') showToast(`Angemeldet – der Stand aus ${wo} wurde übernommen.`);
    else if (r === 'zusammengefuehrt') showToast(`Angemeldet – Stand mit ${wo} zusammengeführt.`);
    else if (r === 'konflikt') showToast(`In ${wo} liegt schon ein Stand und hier Eigenes. „Vom Konto laden" oder „Jetzt hochladen" wählen.`, false, 9000);
    else showToast(`Angemeldet bei ${wo} – alles auf dem gleichen Stand.`);
  };
  const mailOk = MAIL.test(kontoMail.trim());
  const kontoConnect = (anbieter: Anbieter) => doKonto('konto', async () => {
    // M442: Die E-Mail wählt das Konto beim Anbieter vor
    const sitz = await kontoAnmelden(anbieter, anbieter === 'google' ? kontoGid : kontoMsid, kontoTenant.trim() || 'common', mailOk ? kontoMail.trim() : undefined);
    setKontoSitz(sitz);
    setFormOffen(false);
    kontoMeldung(await kontoVerbinden(), kontoLabel(sitz));
  });
  const kontoSbFertig = async (sitz: SbSitzung) => {
    const s = await kontoAnmeldenSupabase(sitz);
    setKontoSitz(s);
    setKontoPass('');
    setFormOffen(false);
    kontoMeldung(await kontoVerbinden(), kontoLabel(s));
  };
  const kontoMailLink = () => doKonto('konto', async () => {
    await sbLinkSenden(kontoMail);
    setKontoLinkWeg(true);
    showToast(`Link an ${kontoMail.trim()} geschickt – ein Tipp darauf meldet dieses Gerät an.`, false, 8000);
  });
  // M479: Weiterleitung zu Google bzw. Microsoft; die eingetippte E-Mail wählt dort das Konto vor
  const kontoOAuth = (anbieter: 'google' | 'azure') => doKonto('konto', async () => {
    setSbAus('');
    try { await sbOAuthStarten(anbieter, mailOk ? kontoMail.trim() : undefined); }
    catch (e) { if (e instanceof AnbieterAusFehler) { setSbAus(e.message); return; } throw e; }
  });
  const kontoMailPasswort = () => doKonto('konto', async () => kontoSbFertig(await sbPasswortAnmelden(kontoMail, kontoPass)));
  const kontoMailRegistrieren = () => doKonto('konto', async () => {
    const s = await sbRegistrieren(kontoMail, kontoPass);
    if (!s) { setKontoLinkWeg(true); showToast('Konto angelegt – bitte den Bestätigungs-Link aus der Mail öffnen, dann ist dieses Gerät angemeldet.', false, 9000); return; }
    await kontoSbFertig(s);
  });
  const sbKonfigSichern = () => {
    supabaseKonfigSpeichern({ url: sbUrl, key: sbKey });
    showToast(supabaseKonfiguriert() ? 'Konto-Backend hinterlegt – Nutzer können sich jetzt mit E-Mail anmelden.' : 'Konto-Backend entfernt.');
  };
  const kontoEigenesLoeschen = () => doKonto('kontoweg', async () => {
    if (!window.confirm('Das PixiNotes-Konto und alle dort gespeicherten Boards endgültig löschen? Die Daten auf diesem Gerät bleiben erhalten.')) return;
    await kontoLoeschen();
    setKontoSitz(null);
    showToast('Konto gelöscht – die Daten bleiben nur noch auf diesem Gerät.');
  });
  const kontoPush = () => doKonto('kontopush', async () => {
    const st = await kontoWrite();
    showToast(`Hochgeladen (${new Date(st).toLocaleTimeString('de-DE')}).`);
  });
  const kontoPull = () => doKonto('kontopull', async () => {
    const r = await kontoLesen();
    if (!r) { showToast(`In ${kontoLabel()} liegt (noch) kein PixiNotes-Stand.`); return; }
    if (!window.confirm(`Stand vom ${new Date(r.payload.savedAt).toLocaleString('de-DE')} laden? Der lokale Stand wird ersetzt (Strg+Z geht danach nicht zurück).`)) return;
    if (!applyKonto(r.payload)) { showToast(QUOTA_IMPORT_MSG); return; }
    showToast(`Stand aus ${kontoLabel()} geladen.`);
  });
  const kontoLogout = () => {
    kontoAbmelden();
    setKontoSitz(null);
    showToast('Abgemeldet – die Daten bleiben lokal und im Konto erhalten.');
  };

  // ---- M190: Datei (iPad/iPhone & jeder Browser ohne Ordner-Zugriff) ----
  const filesSave = () => lauf(async () => {
    try {
      const way = await saveViaFiles();
      setFilesTick((n) => n + 1);
      showToast(way === 'geteilt'
        ? 'Teilen-Blatt geöffnet – „In Dateien sichern" → den Nextcloud-Ordner wählen und die vorhandene pixinotes-daten.json ersetzen.'
        : 'pixinotes-daten.json gespeichert – in den Nextcloud-Ordner legen (vorhandene Datei ersetzen).', false, 9000);
    } catch (e) {
      if ((e as Error).message === 'abgebrochen') { showToast('Nicht gesichert – Vorgang abgebrochen.'); return; }
      throw e;
    }
  }, 'filessave');
  const filesLoad = async (file: File) => {
    const p = await readSyncFile(file);
    if (!p) { showToast('Das ist keine gültige pixinotes-daten.json.'); return; }
    if (!window.confirm(`Stand vom ${new Date(p.savedAt).toLocaleString('de-DE')} laden? Die aktuellen Boards werden ersetzt (Strg+Z geht danach nicht zurück).`)) return;
    if (!applyFilesSync(p)) { showToast(QUOTA_IMPORT_MSG); return; }
    setFilesTick((n) => n + 1);
    showToast('Stand aus der Dateien-App geladen.');
  };

  // ---- Ordner ----
  const connectSync = async () => {
    const handle = await pickSyncFolder();
    setSyncHandle(handle);
    setFormOffen(false);
    const remote = await readSync(handle);
    if (remote && window.confirm(
      `Im Ordner liegt bereits ein PixiNotes-Stand (${new Date(remote.savedAt).toLocaleString('de-DE')}).\n\nOK = diesen Stand LADEN (ersetzt die lokalen Boards)\nAbbrechen = lokalen Stand in den Ordner schreiben`,
    )) {
      await ablageVorab(remote.boards); // M532
      if (!applySync(remote)) { showToast(QUOTA_IMPORT_MSG); return; }
      showToast('Stand aus dem Sync-Ordner geladen');
    } else {
      await writeSync(handle);
      showToast(`Verbunden – Änderungen werden automatisch nach „${handle.name}" gespeichert`);
    }
  };
  const loadFromSync = async () => {
    if (!syncHandle || !(await ensurePermission(syncHandle, true))) return;
    const remote = await readSync(syncHandle);
    if (!remote) { showToast('Keine (gültige) pixinotes-daten.json im Ordner gefunden.'); return; }
    await ablageVorab(remote.boards); // M532
    if (!applySync(remote)) { showToast(QUOTA_IMPORT_MSG); return; }
    showToast('Stand aus dem Sync-Ordner geladen');
  };
  const saveToSync = async () => {
    if (!syncHandle || !(await ensurePermission(syncHandle, true))) return;
    await writeSync(syncHandle);
    showToast('In den Sync-Ordner gespeichert');
  };
  const zugriffErlauben = () => lauf(async () => {
    if (syncHandle && await ensurePermission(syncHandle, true)) {
      setSyncPerm('granted');
      showToast('Zugriff erlaubt – Auto-Sync läuft wieder.');
      // Direkt prüfen: liegt im Ordner ein neuerer Stand, wird er jetzt gefahrlos übernommen (Fast-Forward)
      await checkSyncRemote();
    } else {
      showToast('Zugriff nicht erteilt – Sync bleibt pausiert.');
    }
  }, 'syncperm');
  const ordnerTrennen = () => lauf(async () => {
    await disconnectSync();
    setSyncHandle(null);
    showToast('Sync-Ordner getrennt – Daten bleiben lokal erhalten.');
  }, 'syncoff');

  // ---- Team-Ordner (M145): einzelne Projekte in eigene Sync-Ordner ----
  const psConnect = (projectId: string, projectName: string) => lauf(async () => {
    const res = await connectProjectSync(projectId);
    setPsMeta(projectSyncMeta());
    if (res.state === 'vorhanden') showToast(`Im Ordner liegt schon ein Stand von „${projectName}". Unten laden oder überschreiben.`);
    else showToast(`„${projectName}" wird jetzt nach „${res.folder}" gespiegelt.`);
  }, `psc-${projectId}`);
  const psSave = (projectId: string) => lauf(async () => {
    const stamp = await writeProjectSync(projectId);
    showToast(`Projekt in den Team-Ordner gespeichert (${new Date(stamp).toLocaleTimeString('de-DE')}).`);
  }, `pss-${projectId}`);
  const psLoad = (projectId: string, projectName: string) => lauf(async () => {
    const handle = await projectHandle(projectId);
    if (!handle || !(await ensurePermission(handle, true))) return;
    const p = await readProjectFile(handle, projectId);
    if (!p) { showToast('Im Team-Ordner liegt (noch) kein Paket dieses Projekts.'); return; }
    if (!window.confirm(`Team-Stand von „${projectName}" vom ${new Date(p.savedAt).toLocaleString('de-DE')} laden? Ersetzt die Boards dieses Projekts (andere Projekte bleiben unberührt).`)) return;
    setOpen(true, 'sync'); // der Import baut die App neu auf — den Bereich beibehalten
    await ablageVorab(p.boards); // M532
    if (!applyProjectPayload(p)) { showToast(QUOTA_IMPORT_MSG); return; }
    showToast(`Team-Projekt „${p.project.name}" geladen.`);
  }, `psl-${projectId}`);
  const psOff = (projectId: string) => lauf(async () => {
    await disconnectProjectSync(projectId);
    setPsMeta(projectSyncMeta());
    showToast('Team-Ordner getrennt – das Projekt bleibt lokal erhalten.');
  }, `pso-${projectId}`);
  const psJoin = () => lauf(async () => {
    const res = await joinProjectFolder();
    setOpen(true, 'sync'); // der Import baut die App neu auf — den Bereich beibehalten
    setPsMeta(projectSyncMeta());
    if (!res.persisted) { showToast(QUOTA_IMPORT_MSG); return; }
    showToast(`Beigetreten: ${res.names.map((n) => `„${n}"`).join(', ')} aus Ordner „${res.folder}" – Abgleich läuft ab jetzt automatisch.`);
  }, 'psjoin');
  /** M300: Ein Knopf — der Text landet in der Zwischenablage UND als E-Mail-Entwurf */
  const psInvite = (projectId: string, projectName: string) => {
    const folder = psMeta[projectId]?.folder ?? 'Team-Ordner';
    navigator.clipboard?.writeText(buildInviteText(projectName, folder)).catch(() => {});
    window.location.href = buildInviteMailto(projectName, folder);
    showToast('Einladung kopiert und als E-Mail geöffnet – nur noch den Freigabe-Link einfügen.');
  };
  const projekte = spaces.flatMap((sp) => sp.projects.map((p) => ({ sp, p })));
  const verbundene = projekte.filter(({ p }) => psMeta[p.id]);
  const freieProjekte = projekte.filter(({ p }) => !psMeta[p.id]);
  const psWahl = freieProjekte.some(({ p }) => p.id === psPick) ? psPick : (freieProjekte[0]?.p.id ?? '');

  const wege: Array<readonly [SyncWeg, string]> = [['konto', 'Konto']];
  if (syncSupported()) wege.push(['ordner', 'Ordner']);
  wege.push(['webdav', 'WebDAV']);
  if (dateiWeg) wege.push(['datei', isAppleTouch() ? 'Dateien-App' : 'Datei']);

  const dateiBlock = (
    <div key={filesTick}>
      <Zeile
        name={isAppleTouch() ? 'Dateien-App' : 'Datei'} taste="datei-stand" status
        hinweis={filesSyncDirty()
          ? `Ungesicherte Änderungen${filesSyncStamp() ? ` – zuletzt gesichert ${wann(filesSyncStamp()!)}` : ''}.`
          : filesSyncStamp() ? `Gesichert ${wann(filesSyncStamp()!)} – seitdem keine Änderungen.` : 'Noch nichts gesichert.'}
      >
        <Knopf disabled={!!busy} laeuft={busy === 'filessave'} onClick={filesSave} art={filesSyncDirty() ? 'haupt' : undefined}>Stand sichern</Knopf>
      </Zeile>
      <Knoepfe>
        <Knopf disabled={!!busy} onClick={() => filesSyncRef.current?.click()}>Stand laden…</Knopf>
        <input
          ref={filesSyncRef} type="file" accept=".json,application/json" style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void filesLoad(f); e.target.value = ''; }}
        />
      </Knoepfe>
      {isAppleTouch() && !isStandalone() && (
        <Notiz warn>Safari löscht Daten von Webseiten nach 7 Tagen ohne Nutzung. Über Teilen → „Zum Home-Bildschirm" gilt das nicht mehr.</Notiz>
      )}
    </div>
  );

  return (
    <>
      {/* ---- Status: womit verbunden ---- */}
      {!verbunden && (
        <Zeile name="Nicht verbunden" hinweis="Der Stand liegt nur in diesem Browser." taste="sync-stand" status>
          <Knopf art={formOffen ? undefined : 'haupt'} onClick={() => setFormOffen((o) => !o)} taste="sync-verbinden">{formOffen ? 'Schließen' : 'Verbinden'}</Knopf>
        </Zeile>
      )}
      {kontoSitz && (
        <>
          <Zeile
            name={kontoLabel(kontoSitz)} taste="konto-stand" status
            hinweis={teile(
              kontoSitz.name ? `Angemeldet als „${kontoSitz.name}"` : 'Angemeldet',
              kontoStamp() ? `letzter Abgleich ${wann(kontoStamp()!)}` : '',
              kontoIstEigenes(kontoSitz) ? (kontoLiveVerbunden() ? 'live verbunden' : 'Abgleich alle zehn Sekunden') : '',
              `Anhänge bis ${kontoDateiMaxMb(kontoSitz)} MB`,
            )}
          >
            <Knopf disabled={!!busy} onClick={kontoLogout} taste="konto-abmelden">Abmelden</Knopf>
          </Zeile>
          <Knoepfe>
            <Knopf disabled={!!busy} laeuft={busy === 'kontopush'} onClick={kontoPush}>Jetzt hochladen</Knopf>
            <Knopf disabled={!!busy} laeuft={busy === 'kontopull'} onClick={kontoPull}>Vom Konto laden</Knopf>
          </Knoepfe>
          {/* M529: Dateien im Konto, auf die nichts mehr verweist — anzeigen, erst nach Bestätigung löschen */}
          {kontoIstEigenes(kontoSitz) && (
            <Mehr titel="Konto verwalten" taste="konto-aufraeumen">
              <KontoAufraeumen />
              <Zeile name="Konto löschen" hinweis="Löscht das Konto und alle dort gespeicherten Boards." gefahr>
                <Knopf art="gefahr" disabled={!!busy} laeuft={busy === 'kontoweg'} onClick={kontoEigenesLoeschen} taste="konto-loeschen">Konto löschen</Knopf>
              </Zeile>
            </Mehr>
          )}
        </>
      )}
      {syncHandle && (
        <>
          <Zeile
            name={<>Ordner <Eigen>„{syncHandle.name}"</Eigen></>} taste="ordner-stand" status
            hinweis={syncPerm === 'prompt'
              ? 'Der Browser hat den Zugriff nach dem Neustart zurückgesetzt – der Abgleich pausiert.'
              : teile('Abgleich in beide Richtungen', knownStamp() ? `letzter Abgleich ${wann(knownStamp()!)}` : '')}
          >
            {syncPerm === 'prompt'
              ? <Knopf art="haupt" disabled={!!busy} laeuft={busy === 'syncperm'} onClick={zugriffErlauben} taste="ordner-erlauben">Zugriff erlauben</Knopf>
              : <Knopf disabled={!!busy} laeuft={busy === 'syncoff'} onClick={ordnerTrennen} taste="ordner-trennen">Trennen</Knopf>}
          </Zeile>
          <Knoepfe>
            <Knopf disabled={!!busy} laeuft={busy === 'syncsave'} onClick={() => lauf(saveToSync, 'syncsave')}>Jetzt speichern</Knopf>
            <Knopf disabled={!!busy} laeuft={busy === 'syncload'} onClick={() => lauf(loadFromSync, 'syncload')}>Vom Ordner laden</Knopf>
            {syncPerm === 'prompt' && <Knopf disabled={!!busy} laeuft={busy === 'syncoff'} onClick={ordnerTrennen} taste="ordner-trennen">Trennen</Knopf>}
          </Knoepfe>
        </>
      )}
      {davCfg && (
        <>
          <Zeile
            name={<>WebDAV <Eigen>{davCfg.url.replace(/^https?:\/\//, '').split('/')[0]}</Eigen></>} taste="webdav-stand" status
            hinweis={teile('Lädt automatisch hoch', webdavStamp() ? `letzter Abgleich ${wann(webdavStamp()!)}` : '')}
          >
            <Knopf disabled={!!busy} onClick={davDisconnect} taste="webdav-trennen">Trennen</Knopf>
          </Zeile>
          <Knoepfe>
            <Knopf disabled={!!busy} laeuft={busy === 'davpush'} onClick={davPush}>Jetzt hochladen</Knopf>
            <Knopf disabled={!!busy} laeuft={busy === 'davpull'} onClick={davPull}>Vom Server laden</Knopf>
          </Knoepfe>
        </>
      )}
      {dateiGesichert && dateiBlock}
      {verbunden && (
        <Zeile name="Weiterer Weg" hinweis="Zusätzlich über Konto, Ordner oder WebDAV abgleichen.">
          <Knopf onClick={() => setFormOffen((o) => !o)} taste="sync-verbinden">{formOffen ? 'Schließen' : 'Verbinden'}</Knopf>
        </Zeile>
      )}
      <Fehler>{kontoError || davError}</Fehler>

      {/* ---- Formular: Weg wählen, Felder des Wegs ---- */}
      {formOffen && (
        <Formular taste="sync-formular">
          <SegmentZeile name="Weg" hinweis="Ein Weg genügt." wert={weg} wahl={wege} onWahl={waehleWeg} segKlasse="seg-weg" taste="sync-weg" />

          {weg === 'konto' && (kontoSitz ? <Notiz>Schon angemeldet – der Stand steht oben.</Notiz> : (
            <>
              {!oauthAvailable() && <Notiz>Die Einzeldatei meldet nur mit E-Mail und Passwort an – alles andere braucht die gehostete App.</Notiz>}
              {/* M328: Eigenes Konto — E-Mail-Link als Standard, Passwort darunter */}
              {supabaseKonfiguriert() && (
                <div className="konto-mail" data-taste="konto-mail">
                  <FeldZeile name="E-Mail" typ="email" autoComplete="email" platzhalter="du@example.de" wert={kontoMail} onWert={(v) => { setKontoMail(v); setKontoLinkWeg(false); }} taste="konto-email" />
                  <Knoepfe>
                    <Knopf art="haupt" disabled={!oauthAvailable() || !mailOk || busy === 'konto'} laeuft={busy === 'konto'} onClick={kontoMailLink} taste="konto-link">Anmelde-Link per E-Mail</Knopf>
                    {/* M479: gleichrangig zum E-Mail-Link — Anmeldung am PixiNotes-Konto über Google (Supabase-OAuth) */}
                    {oauthAvailable() && <Knopf disabled={busy === 'konto'} laeuft={busy === 'konto'} onClick={() => kontoOAuth('google')} taste="konto-sb-google">Mit Google anmelden</Knopf>}
                    {oauthAvailable() && sbWege?.azure && <Knopf disabled={busy === 'konto'} laeuft={busy === 'konto'} onClick={() => kontoOAuth('azure')} taste="konto-sb-ms">Mit Microsoft anmelden</Knopf>}
                  </Knoepfe>
                  {kontoLinkWeg && <Notiz status>Link verschickt – ein Tipp darauf meldet dieses Gerät an.</Notiz>}
                  {sbAus && (
                    <>
                      <Notiz warn status taste="konto-google-aus">{sbAus}</Notiz>
                      <Mehr titel="Für Betreiber" taste="konto-google-betreiber">
                        <Notiz>
                          Supabase → Authentication → Sign In / Providers → Google einschalten (Client-ID und Secret aus einem OAuth-Client „Webanwendung" in der Google Cloud Console,
                          autorisierte Weiterleitungs-URI <code>{supabaseKonfig().url}/auth/v1/callback</code>). Unter Authentication → URL Configuration die App-Adresse <code>{location.origin + location.pathname}</code> als Redirect-URL erlauben.
                        </Notiz>
                      </Mehr>
                    </>
                  )}
                  <Mehr titel="Mit Passwort anmelden oder Konto erstellen" taste="konto-passwort-weg">
                    <FeldZeile name="Passwort" typ="password" autoComplete="current-password" platzhalter="mindestens 6 Zeichen" wert={kontoPass} onWert={setKontoPass} taste="konto-pass" />
                    <Knoepfe>
                      <Knopf disabled={!mailOk || kontoPass.length < 6 || busy === 'konto'} laeuft={busy === 'konto'} onClick={kontoMailPasswort} taste="konto-passwort">Anmelden</Knopf>
                      <Knopf disabled={!mailOk || kontoPass.length < 6 || busy === 'konto'} laeuft={busy === 'konto'} onClick={kontoMailRegistrieren} taste="konto-neu">Konto erstellen</Knopf>
                    </Knoepfe>
                  </Mehr>
                </div>
              )}
              {/* M479: Mit PixiNotes-Konto heißen diese Knöpfe nach ihrem Ziel – sonst stünde „Mit Google anmelden" zweimal da */}
              <Zeile name="Eigener Speicher" hinweis="Der Stand liegt im App-Ordner deines Google Drive oder OneDrive.">
                <Knopf disabled={!oauthAvailable() || !kontoGid.trim() || busy === 'konto'} laeuft={busy === 'konto'} onClick={() => kontoConnect('google')} taste="konto-google">
                  {supabaseKonfiguriert() ? 'Google Drive' : 'Mit Google anmelden'}
                </Knopf>
                <Knopf disabled={!oauthAvailable() || !kontoMsid.trim() || busy === 'konto'} laeuft={busy === 'konto'} onClick={() => kontoConnect('ms')} taste="konto-ms">
                  {supabaseKonfiguriert() ? 'OneDrive' : 'Mit Microsoft anmelden'}
                </Knopf>
              </Zeile>
              {/* M564: Ein Feld gibt es nur für einen Wert, den der Build nicht mitbringt (lib/betreiberWerte.ts). Bringt er
                  alle mit, ist alles bekannt und der Aufklapper fehlt. Früher von Hand Eingetragenes gilt weiter. */}
              {(!supabaseKonfiguriert() || !kontoGid.trim() || !kontoMsid.trim()) && (
                <Mehr titel="Für Betreiber: Konto-Backend und Client-IDs" taste="konto-betreiber" offen={!supabaseKonfiguriert() && !kontoGid.trim() && !kontoMsid.trim()}>
                  <Notiz>
                    Einmalig, am besten im Build ({fehltImBau().map((v, i) => <Fragment key={v}>{i ? ', ' : ''}<code>{v}</code></Fragment>)}) – oder hier. Dieselben IDs gelten für die Kalender-Konten.
                  </Notiz>
                  {!supabaseKonfiguriert() && (
                    <>
                      <FeldZeile name="Supabase-URL" typ="url" platzhalter="https://xxxx.supabase.co" wert={sbUrl} onWert={setSbUrl} taste="sb-url" />
                      <FeldZeile name="Anon-Key" platzhalter="eyJ… (öffentlicher Schlüssel)" wert={sbKey} onWert={setSbKey} taste="sb-key" />
                      <Knoepfe>
                        <Knopf disabled={!sbUrl.trim() || !sbKey.trim()} onClick={sbKonfigSichern} taste="sb-sichern">Konto-Backend hinterlegen</Knopf>
                      </Knoepfe>
                      <Notiz>
                        Supabase-Projekt anlegen, die Migrationen aus <code>supabase/migrations</code> ausführen, E-Mail-Anmeldung einschalten, Site-URL <code>{location.origin + location.pathname}</code>. Der Anon-Key ist öffentlich; die Daten schützt Row Level Security.
                      </Notiz>
                    </>
                  )}
                  {!imBau('google') && <FeldZeile name="Google Client-ID" platzhalter="xxxxx.apps.googleusercontent.com" wert={kontoGid} onWert={setKontoGid} taste="konto-gid" hinweis={`OAuth-Client „Webanwendung", JavaScript-Quelle ${location.origin}`} />}
                  {!imBau('ms') && (
                    <>
                      <FeldZeile name="Microsoft App-ID" platzhalter="00000000-0000-0000-0000-000000000000" wert={kontoMsid} onWert={setKontoMsid} taste="konto-msid" hinweis={`App-Registrierung „Single-Page-Anwendung", Berechtigung Files.ReadWrite.AppFolder`} />
                      <FeldZeile name="Tenant" platzhalter="common" wert={kontoTenant} onWert={setKontoTenant} taste="konto-tenant" />
                    </>
                  )}
                </Mehr>
              )}
            </>
          ))}

          {weg === 'ordner' && (syncHandle ? <Notiz>Schon verbunden – der Stand steht oben.</Notiz> : (
            <Zeile name="Sync-Ordner" hinweis="Ein Ordner deines Cloud-Clients (Nextcloud, OneDrive, Dropbox) – Abgleich in beide Richtungen.">
              <Knopf art="haupt" disabled={!!busy} laeuft={busy === 'sync'} onClick={() => lauf(connectSync, 'sync')} taste="ordner-verbinden">Ordner wählen…</Knopf>
            </Zeile>
          ))}

          {weg === 'webdav' && (davCfg ? <Notiz>Schon verbunden – der Stand steht oben.</Notiz> : (
            <>
              <FeldZeile name="Ordner-URL" hinweis="Direkt auf den Server (Nextcloud, ownCloud), auch am Tablet." platzhalter="https://cloud…/remote.php/dav/files/BENUTZER/PixiNotes" wert={davUrl} onWert={setDavUrl} taste="webdav-url" />
              {davUrl.trim() !== '' && !davUrl.includes('remote.php') && (
                <Notiz warn>Das sieht nicht nach einer WebDAV-Adresse aus. Bei Nextcloud meist: <code>https://DEINE-CLOUD/remote.php/dav/files/BENUTZERNAME/PixiNotes</code></Notiz>
              )}
              <FeldZeile name="Benutzer" platzhalter="vorname.name" wert={davUser} onWert={setDavUser} taste="webdav-benutzer" />
              <FeldZeile name="App-Passwort" typ="password" platzhalter="xxxxx-xxxxx-xxxxx" wert={davSecret} onWert={setDavSecret} taste="webdav-passwort" />
              <Knoepfe>
                <Knopf art="haupt" disabled={!davUrl.trim() || !davUser.trim() || !davSecret || busy === 'dav'} laeuft={busy === 'dav'} onClick={davConnect} taste="webdav-verbinden">Verbinden &amp; testen</Knopf>
              </Knoepfe>
              <Mehr titel="Wird blockiert? Freigabe am Server (CORS)" taste="webdav-cors">
                <Notiz>
                  Nextcloud erlaubt Browser-Zugriffe auf <code>/remote.php/dav</code> erst, wenn eure IT diese Herkunft freigibt (App „WebAppPassword"): <code>{location.origin}</code>
                </Notiz>
                <Knoepfe>
                  <Knopf onClick={() => void copyCorsText()} taste="webdav-cors-text">Text für die IT kopieren</Knopf>
                </Knoepfe>
              </Mehr>
            </>
          ))}

          {/* M190: Sync über die Dateien-App — der Weg, der auf iPad/iPhone geht */}
          {weg === 'datei' && (
            <>
              <Notiz>Dieselbe Datei wie beim Sync-Ordner am Rechner – im selben Cloud-Ordner gleichen sich beide ab.</Notiz>
              {isAppleTouch() && <Notiz>Einmalig: die Nextcloud-App installieren und anmelden – dann erscheint sie in der Dateien-App als Speicherort.</Notiz>}
              {!dateiGesichert && dateiBlock}
            </>
          )}
        </Formular>
      )}

      {/* ---- Team-Ordner: ein Projekt in einen fürs Team freigegebenen Ordner spiegeln ---- */}
      <Mehr titel={verbundene.length ? `Projekte im Team teilen (${zahlWort(verbundene.length, 'Projekt', 'Projekte')})` : 'Projekte im Team teilen'} taste="team-sync" offen={verbundene.length > 0}>
        {syncSupported() ? (
          <>
            <AuswahlZeile
              name="Projekt" hinweis="Wird in einen fürs Team freigegebenen Ordner gespiegelt." taste="team-projekt"
              wert={psWahl} disabled={freieProjekte.length === 0} onWahl={setPsPick}
              wahl={freieProjekte.length === 0 ? [['', 'Alle Projekte sind verbunden']] : freieProjekte.map(({ sp, p }) => [p.id, `${sp.name} › ${p.name}`] as const)}
            />
            <Knoepfe>
              <Knopf disabled={!!busy || !psWahl} laeuft={busy.startsWith('psc-')} onClick={() => { const z = freieProjekte.find((x) => x.p.id === psWahl); if (z) void psConnect(z.p.id, z.p.name); }} taste="team-verbinden">Mit Team-Ordner verbinden…</Knopf>
              <Knopf disabled={!!busy} laeuft={busy === 'psjoin'} onClick={psJoin} title="Freigegebenen Team-Ordner wählen und das Projekt übernehmen" taste="team-beitreten">Projekt beitreten…</Knopf>
            </Knoepfe>
            {verbundene.map(({ sp, p }) => (
              <div className="psync-row" key={p.id}>
                <Zeile
                  name={<Eigen>{sp.name} › {p.name}</Eigen>}
                  hinweis={<Eigen>„{psMeta[p.id].folder}"{projectStamp(p.id) ? ` · ${wann(projectStamp(p.id)!)}` : ''}</Eigen>}
                >
                  <Knopf disabled={!!busy} laeuft={busy === `pso-${p.id}`} onClick={() => psOff(p.id)}>Trennen</Knopf>
                </Zeile>
                <Knoepfe>
                  <Knopf disabled={!!busy} laeuft={busy === `pss-${p.id}`} onClick={() => psSave(p.id)}>Jetzt speichern</Knopf>
                  <Knopf disabled={!!busy} laeuft={busy === `psl-${p.id}`} onClick={() => psLoad(p.id, p.name)}>Vom Ordner laden</Knopf>
                  <Knopf onClick={() => psInvite(p.id, p.name)} title="Einladung kopieren und als E-Mail öffnen">Einladen…</Knopf>
                </Knoepfe>
              </div>
            ))}
          </>
        ) : (
          <Notiz>{isAppleTouch()
            ? 'Team-Ordner brauchen einen Ordner-Zugriff, den iPadOS keiner Webseite erlaubt – dafür einen Rechner mit Chrome oder Edge nutzen.'
            : 'Dieser Browser kann keine Ordner anbinden (Chrome und Edge können das).'}</Notiz>
        )}
      </Mehr>
    </>
  );
}
