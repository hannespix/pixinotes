import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { t } from '../lib/sprache';
import { useBoard } from '../store';
import { fensterDarueber } from '../lib/overlay';
import { sichtbaresBoardMuster } from '../lib/boardMuster';
import { getSyncHandle, syncSupported } from '../lib/syncFolder';
import { loadWebdav } from '../lib/webdav';
import { kontoLabel, loadKonto } from '../lib/kontoSync';
import { filesSyncStamp } from '../lib/filesSync';
import { loadCalAccounts } from '../lib/calAccounts';
import { letzteSicherung } from '../lib/sicherungTakt';
import { rechtschreibungAn } from '../lib/rechtschreibung';
import { browserErkenntHandschrift } from '../lib/handschrift';
import { useInhaltSucheAn } from '../lib/inhaltSucheStand';
import { IChevronR, ISearch } from './Icons';
import { SuchKontext, teile, type BereichProps } from './einstellungen/bausteine';
import Aussehen, { DESIGNS, THEMEN } from './einstellungen/Aussehen';
import BoardBereich, { EINRASTEN, MUSTER } from './einstellungen/BoardBereich';
import Schreiben from './einstellungen/Schreiben';
import Suche from './einstellungen/Suche';
import Ki, { anbieterWort } from './einstellungen/Ki';
import Sync from './einstellungen/Sync';
import Konten from './einstellungen/Konten';
import Daten, { sicherungAlter } from './einstellungen/Daten';
import Leeren from './einstellungen/Leeren';

/**
 * M563: Die Einstellungen als ein Blatt aus aufklappbaren Bereichen.
 *
 * Vorher drei Reiter (Darstellung · Daten · Dienste) mit zusammen gut 700 Wörtern auf einmal. Jetzt neun Bereiche,
 * jeder mit einer Kopfzeile (Titel links, kurzer Stand rechts); beim Öffnen ist nur „Aussehen" aufgeklappt — oder
 * der Bereich, auf den ein Verweis zeigt. Jede Option steht an genau einem Ort, bei dem, wozu sie gehört
 * (Rechtschreibung beim Schreiben, Gehirn bei der Suche). Die Zeilen folgen einem Muster (einstellungen/bausteine).
 */
type BereichId = 'aussehen' | 'board' | 'schreiben' | 'suche' | 'ki' | 'sync' | 'konten' | 'daten' | 'leeren';

interface BereichDef {
  id: BereichId;
  titel: string;
  /** Wonach man sucht, wenn man diesen Bereich meint (die Namen seiner Optionen) */
  worte: string[];
  Inhalt: ComponentType<BereichProps>;
  gefahr?: boolean;
}

const BEREICHE: BereichDef[] = [
  { id: 'aussehen', titel: 'Aussehen', Inhalt: Aussehen, worte: ['Erscheinungsbild', 'Hell', 'Dunkel', 'Design', 'Akzentfarbe', 'Anzeigegröße', 'Besser lesbar', 'Sprache', 'Als App installieren'] },
  { id: 'board', titel: 'Board', Inhalt: BoardBereich, worte: ['Hintergrund', 'Einrasten', 'Fanglinien', 'Raster', 'Weg hervorheben', 'Verbindungen'] },
  { id: 'schreiben', titel: 'Schreiben & Stift', Inhalt: Schreiben, worte: ['Rechtschreibung prüfen', 'Handschrift vorschlagen', ...(browserErkenntHandschrift() ? [] : ['Handschrift online erkennen'])] },
  { id: 'suche', titel: 'Suche', Inhalt: Suche, worte: ['Gehirn', 'Bilder und Dokumente durchsuchen', 'Index'] },
  { id: 'ki', titel: 'KI', Inhalt: Ki, worte: ['KI-Assistent', 'Anbieter', 'Modell', 'API-Schlüssel', 'Ollama', 'KI-Programme von außen (MCP)'] },
  { id: 'sync', titel: 'Synchronisation', Inhalt: Sync, worte: ['Konto', 'Ordner', 'WebDAV', 'Datei', 'Anmelden', 'Projekte im Team teilen', 'Google Drive', 'OneDrive'] },
  { id: 'konten', titel: 'Konten & Kalender', Inhalt: Konten, worte: ['Google', 'Microsoft 365', 'Kalender', 'OneNote'] },
  { id: 'daten', titel: 'Sichern & Export', Inhalt: Daten, worte: ['Alles sichern', 'Sicherung einspielen', 'Automatisch sichern', 'Markdown-Export', 'OneNote-Import'] },
  { id: 'leeren', titel: 'Zurücksetzen', Inhalt: Leeren, worte: ['Alles leeren'], gefahr: true },
];

/** Verweise von außen (Toasts, Menüs, Karten, der Status-Chip) — auch die Namen der früheren Reiter landen im passenden Bereich */
const ZIEL: Record<string, BereichId> = {
  design: 'aussehen', daten: 'daten', dienste: 'ki', ki: 'ki', kalender: 'konten', export: 'daten', sync: 'sync', konto: 'sync',
  aussehen: 'aussehen', board: 'board', schreiben: 'schreiben', suche: 'suche', gehirn: 'suche', konten: 'konten', leeren: 'leeren',
};

/** Welche Bereiche offen sind, merkt sich die Sitzung (auch über den Sprachwechsel hinweg, der die Seite neu lädt) */
const MERK = 'pixinotes-einst-offen';
function gemerkt(): Set<BereichId> {
  try {
    const roh = JSON.parse(sessionStorage.getItem(MERK) ?? 'null') as unknown;
    if (Array.isArray(roh)) return new Set(roh.filter((x): x is BereichId => BEREICHE.some((b) => b.id === x)));
  } catch { /* kein Speicher: dann der Standard */ }
  return new Set<BereichId>(['aussehen']);
}
function merken(s: Set<BereichId>): void {
  try { sessionStorage.setItem(MERK, JSON.stringify([...s])); } catch { /* dann eben nur für jetzt */ }
}

const wort = <W extends string>(liste: ReadonlyArray<readonly [W, string]>, w: string): string => liste.find(([k]) => k === w)?.[1] ?? '';

export function Settings() {
  const open = useBoard((s) => s.settingsOpen);
  const setOpen = useBoard((s) => s.setSettingsOpen);
  const wunsch = useBoard((s) => s.settingsSection);
  const [offen, setOffen] = useState<Set<BereichId>>(gemerkt);
  const [such, setSuch] = useState('');
  /** Wohin gerollt werden soll (Verweis von außen, „Konto verbinden" aus einem anderen Bereich) */
  const [sprung, setSprung] = useState<{ id: BereichId; n: number } | null>(null);
  const [takt, setTakt] = useState(0);
  const neuerStand = () => setTakt((n) => n + 1);

  // ---- Der Stand rechts in den Kopfzeilen ----
  const ui = useBoard((s) => s.ui);
  const gridSnap = useBoard((s) => s.gridSnap);
  const fangLinien = useBoard((s) => s.fangLinien);
  const boardMuster = useBoard((s) => sichtbaresBoardMuster(s.boardMuster, s.gridSnap));
  const ai = useBoard((s) => s.ai);
  const gehirnAn = useBoard((s) => s.brain.on);
  const inhaltAn = useInhaltSucheAn();   // M564: Bilder und Dokumente, ein Schalter
  const [ordner, setOrdner] = useState('');
  useEffect(() => {
    if (!open || !syncSupported()) return;
    let aktiv = true;
    void getSyncHandle().then((h) => { if (aktiv) setOrdner(h?.name ?? ''); }).catch(() => {});
    return () => { aktiv = false; };
  }, [open, takt]);

  // Esc schließt — wie überall sonst (Suche, Aufgaben, Präsentation)
  const huelle = useRef<HTMLDivElement>(null);
  const koerper = useRef<HTMLDivElement>(null);
  // M616: beim Einhängen hören, nicht erst nach dem Zeichnen — nachgeladen verpasste das Fenster sonst ein schnelles Esc
  useLayoutEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // M523: nur, wenn kein anderes Fenster darüber liegt (Hilfe, Suche) — Esc schloss sonst beide auf einmal
      if (e.key === 'Escape' && !fensterDarueber(huelle.current, e)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  // Ein Verweis von außen klappt genau seinen Bereich auf und rollt dorthin.
  // M617: vor dem ersten Bild, nicht danach — sonst stand das Fenster kurz mit dem zuletzt offenen Bereich da und sprang um
  // (Nachtlauf m563 E4: der Status-Chip öffnete für ein Bild „Daten" statt „Synchronisation").
  useLayoutEffect(() => {
    if (!open) { setSuch(''); return; }
    const ziel = wunsch ? ZIEL[wunsch] : undefined;
    if (!ziel) return;
    setOffen(() => { const s = new Set<BereichId>([ziel]); merken(s); return s; });
    setSprung((v) => ({ id: ziel, n: (v?.n ?? 0) + 1 }));
  }, [open, wunsch]);
  useLayoutEffect(() => {
    if (!open || !sprung || !koerper.current) return;
    const kopf = koerper.current.querySelector<HTMLElement>(`[data-bereich="${sprung.id}"]`);
    if (!kopf) return;
    koerper.current.scrollTop += kopf.getBoundingClientRect().top - koerper.current.getBoundingClientRect().top;
  }, [open, sprung]);

  if (!open) return null;

  const umschalten = (id: BereichId) => setOffen((alt) => {
    const s = new Set(alt);
    if (s.has(id)) s.delete(id); else s.add(id);
    merken(s);
    return s;
  });
  const geheZu = (bereich: string) => {
    const id = ZIEL[bereich];
    if (!id) return;
    setOffen((alt) => { const s = new Set(alt).add(id); merken(s); return s; });
    setSprung((v) => ({ id, n: (v?.n ?? 0) + 1 }));
  };

  const konto = loadKonto();
  const kal = loadCalAccounts();
  const letzte = letzteSicherung();
  const stand: Record<BereichId, ReactNode> = {
    aussehen: teile(wort(THEMEN, ui.theme), <span translate="no">{wort(DESIGNS, ui.design ?? 'klassisch')}</span>),
    board: teile(wort(MUSTER, boardMuster), wort(EINRASTEN, gridSnap ? 'raster' : fangLinien ? 'fang' : 'aus')),
    schreiben: teile(rechtschreibungAn() ? 'Rechtschreibung an' : 'Rechtschreibung aus'),
    suche: gehirnAn || inhaltAn ? teile(gehirnAn && 'Gehirn', inhaltAn && 'Bilder und Dokumente') : teile('Nur Text'),
    ki: teile(ai.provider === 'none' ? 'Aus' : anbieterWort(ai.provider)),
    sync: konto || ordner || loadWebdav() || (!syncSupported() && filesSyncStamp())
      ? teile(konto && kontoLabel(konto), ordner && 'Ordner', loadWebdav() && 'WebDAV', !syncSupported() && filesSyncStamp() && 'Datei')
      : teile('Nicht verbunden'),
    konten: kal.google?.token || kal.ms?.token || kal.ms?.refreshToken
      ? teile(kal.google?.token && 'Google', (kal.ms?.token || kal.ms?.refreshToken) && 'Microsoft 365')
      : teile('Nicht verbunden'),
    daten: teile(letzte ? `Gesichert ${sicherungAlter()}` : 'Noch nie gesichert'),
    leeren: null,
  };

  const q = such.trim().toLowerCase();
  const trifft = (b: BereichDef): boolean => !q || [b.titel, ...b.worte].some((w) => t(w).toLowerCase().includes(q));
  const sichtbar = BEREICHE.filter(trifft);

  return (
    <div className="modal-backdrop" ref={huelle} onClick={() => setOpen(false)}>
      <div className="modal einst" role="dialog" aria-modal="true" aria-label="Einstellungen" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head einst-kopfleiste">
          <h2>Einstellungen</h2>
          <label className="einst-suche">
            <ISearch size={14} />
            <input type="search" value={such} onChange={(e) => setSuch(e.target.value)} placeholder="Suchen …" aria-label="Einstellung suchen" data-taste="einst-suche" />
          </label>
          <button className="modal-x" onClick={() => setOpen(false)} aria-label="Schließen">✕</button>
        </div>

        {/* M263: Nur DIESER Bereich läuft über — die Fensterschale bleibt geschlossen (overflow: hidden), Kopfzeile
            und Suche bleiben stehen. */}
        <div className="modal-body einst-liste" ref={koerper}>
          <SuchKontext.Provider value={q}>
            {sichtbar.map((b) => {
              // Während der Suche sind die Treffer aufgeklappt — der gemerkte Zustand bleibt unberührt
              const auf = q ? true : offen.has(b.id);
              const { Inhalt } = b;
              return (
                <section key={b.id} className="einst-bereich" data-bereich={b.id} data-offen={auf || undefined} data-gefahr={b.gefahr || undefined}>
                  <h3 className="einst-kopf-h">
                    <button
                      type="button" className="einst-kopf" id={`einst-kopf-${b.id}`} aria-expanded={auf} aria-controls={`einst-inhalt-${b.id}`}
                      onClick={() => { if (!q) umschalten(b.id); }}
                    >
                      <IChevronR size={14} className="einst-pfeil" />
                      <span className="einst-kopf-titel">{b.titel}</span>
                      {stand[b.id] ? <span className="einst-kopf-stand">{stand[b.id]}</span> : null}
                    </button>
                  </h3>
                  <div className="einst-inhalt" id={`einst-inhalt-${b.id}`} role="region" aria-labelledby={`einst-kopf-${b.id}`} hidden={!auf}>
                    {auf && <Inhalt ziel={wunsch} onStand={neuerStand} schliessen={() => setOpen(false)} geheZu={geheZu} />}
                  </div>
                </section>
              );
            })}
            {sichtbar.length === 0 && <p className="einst-leer" role="status">Keine Einstellung gefunden.</p>}
          </SuchKontext.Provider>
        </div>
      </div>
    </div>
  );
}
