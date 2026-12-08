// M563: Die Bausteine der Einstellungen — EIN Zeilenmuster für alle Optionen.
//
// Jede Option ist eine Zeile: Bezeichnung links, höchstens ein kurzer Satz darunter, Bedienelement rechts. Es gibt
// genau drei Arten von Bedienelementen: Schalter (an/aus), Segment (zwei bis vier Alternativen) und Auswahlfeld
// (mehr). Formulare (Anmelden, Verbinden) folgen demselben Muster: eine Statuszeile mit einem Knopf, die Felder
// erscheinen erst nach dem Klick. Wer eine neue Option baut, nimmt einen dieser Bausteine — keine eigenen Kästen.
import { Fragment, createContext, useContext, useId, useState, type ReactNode } from 'react';
import { t } from '../../lib/sprache';
import { useBoard } from '../../store';

/** Suchwort der Einstellungen (klein geschrieben, leer = keine Suche): Zeilen mit passendem Namen heben sich hervor */
export const SuchKontext = createContext('');

const passt = (such: string, name: ReactNode): boolean => !!such && typeof name === 'string' && t(name).toLowerCase().includes(such);

interface ZeileProps {
  name: ReactNode;
  /** höchstens ein kurzer Satz */
  hinweis?: ReactNode;
  children?: ReactNode;
  taste?: string;
  /** Art der Zeile (für Stil und Prüfreihe): schalter · segment · auswahl · feld · knopf */
  art?: string;
  nameId?: string;
  hinweisId?: string;
  /** Status-Meldung (role=status), z. B. „Angemeldet als …" */
  status?: boolean;
  gefahr?: boolean;
}

/** Die eine Zeile: links Name (+ Satz), rechts das Bedienelement */
export function Zeile({ name, hinweis, children, taste, art = 'knopf', nameId, hinweisId, status, gefahr }: ZeileProps) {
  const such = useContext(SuchKontext);
  return (
    <div className="einst-zeile" data-zeile={art} data-taste={taste} data-treffer={passt(such, name) || undefined} data-gefahr={gefahr || undefined}>
      <span className="einst-zeile-text">
        <span className="einst-name" id={nameId}>{name}</span>
        {hinweis ? <span className="einst-hinweis" id={hinweisId} role={status ? 'status' : undefined}>{hinweis}</span> : null}
      </span>
      {children ? <span className="einst-wert">{children}</span> : null}
    </div>
  );
}

/** Schalter für an/aus — ein echtes Kästchen mit role=switch, die ganze Zeile schaltet */
export function SchalterZeile({ name, hinweis, an, onAn, taste, disabled }: {
  name: ReactNode; hinweis?: ReactNode; an: boolean; onAn: (an: boolean) => void; taste?: string; disabled?: boolean;
}) {
  const such = useContext(SuchKontext);
  const nid = useId();
  const hid = useId();
  return (
    <label className="einst-zeile" data-zeile="schalter" data-treffer={passt(such, name) || undefined}>
      <span className="einst-zeile-text">
        <span className="einst-name" id={nid}>{name}</span>
        {hinweis ? <span className="einst-hinweis" id={hid}>{hinweis}</span> : null}
      </span>
      <span className="einst-wert">
        <input
          type="checkbox" role="switch" className="einst-schalter" checked={an} disabled={disabled}
          onChange={(e) => onAn(e.target.checked)} aria-labelledby={nid} aria-describedby={hinweis ? hid : undefined} data-taste={taste}
        />
      </span>
    </label>
  );
}

/** Segment für zwei bis vier Alternativen */
export function SegmentZeile<W extends string | number>({ name, hinweis, wert, wahl, onWahl, taste, attr, segKlasse, sprachen }: {
  name: ReactNode; hinweis?: ReactNode; wert: W; wahl: ReadonlyArray<readonly [W, string]>; onWahl: (w: W) => void;
  taste?: string;
  /** Name eines data-Attributs je Knopf (z. B. „data-design-wahl") */
  attr?: string;
  segKlasse?: string;
  /** Die Knöpfe sind Sprachnamen: nicht übersetzen, jeder in seiner Sprache ausgezeichnet */
  sprachen?: boolean;
}) {
  const nid = useId();
  return (
    <Zeile name={name} hinweis={hinweis} art="segment" nameId={nid}>
      {/* data-teile: Am engen Telefon stehen vier Teile als 2 × 2 (47-einstellungen.css, M564) */}
      <span className={`seg ${segKlasse ?? ''}`} role="group" aria-labelledby={nid} data-taste={taste} data-teile={wahl.length} translate={sprachen ? 'no' : undefined}>
        {wahl.map(([w, label]) => (
          <button
            type="button" key={String(w)} className={wert === w ? 'on' : ''} aria-pressed={wert === w}
            lang={sprachen ? String(w) : undefined} {...(attr ? { [attr]: String(w) } : {})} onClick={() => onWahl(w)}
          >{label}</button>
        ))}
      </span>
    </Zeile>
  );
}

/** Auswahlfeld für mehr als vier Alternativen */
export function AuswahlZeile({ name, hinweis, wert, wahl, onWahl, taste, disabled }: {
  name: ReactNode; hinweis?: ReactNode; wert: string; wahl: ReadonlyArray<readonly [string, string]>; onWahl: (w: string) => void; taste?: string; disabled?: boolean;
}) {
  const nid = useId();
  return (
    <Zeile name={name} hinweis={hinweis} art="auswahl" nameId={nid}>
      <select className="einst-auswahl" value={wert} disabled={disabled} onChange={(e) => onWahl(e.target.value)} aria-labelledby={nid} data-taste={taste}>
        {wahl.map(([w, label]) => <option key={w} value={w}>{label}</option>)}
      </select>
    </Zeile>
  );
}

/** Textfeld in einem Formular — dieselbe Zeile, das Feld steht rechts */
export function FeldZeile({ name, hinweis, wert, onWert, typ = 'text', platzhalter, taste, autoComplete, liste, children }: {
  name: ReactNode; hinweis?: ReactNode; wert: string; onWert: (w: string) => void; typ?: string; platzhalter?: string; taste?: string;
  autoComplete?: string; liste?: string;
  /** ein kleiner Knopf hinter dem Feld (z. B. „Modelle laden") */
  children?: ReactNode;
}) {
  const nid = useId();
  return (
    <Zeile name={name} hinweis={hinweis} art="feld" nameId={nid}>
      <input
        className="einst-feld" type={typ} value={wert} placeholder={platzhalter} autoComplete={autoComplete} list={liste}
        onChange={(e) => onWert(e.target.value)} aria-labelledby={nid} data-taste={taste}
      />
      {children}
    </Zeile>
  );
}

/** Ein Knopf im Stil der Einstellungen; „haupt" = die eine wichtige Aktion, „gefahr" = löscht etwas */
export function Knopf({ children, onClick, art, disabled, taste, title, laeuft }: {
  children: ReactNode; onClick: () => void; art?: 'haupt' | 'gefahr'; disabled?: boolean; taste?: string; title?: string;
  /** zeigt „…" statt der Beschriftung, solange die Aktion läuft */
  laeuft?: boolean;
}) {
  return (
    <button type="button" className={`einst-knopf ${art ?? ''}`} disabled={disabled} onClick={onClick} data-taste={taste} title={title}>
      {laeuft ? '…' : children}
    </button>
  );
}

/** Knöpfe nebeneinander unter einer Statuszeile */
export const Knoepfe = ({ children }: { children: ReactNode }) => <div className="einst-knoepfe">{children}</div>;

/** Ein kurzer Hinweis unter einer Zeile oder einem Formular (eine Art für alle; „warn" färbt ihn) */
export const Notiz = ({ children, warn, taste, status }: { children: ReactNode; warn?: boolean; taste?: string; status?: boolean }) => (
  <p className={`einst-notiz ${warn ? 'warn' : ''}`} data-taste={taste} role={status ? 'status' : undefined}>{children}</p>
);

/** Fehlermeldung, die stehen bleibt (der Toast ist unter dem Fenster schnell aus dem Blick) */
export const Fehler = ({ children }: { children: ReactNode }) => (children ? <div className="modal-error" role="alert">{children}</div> : null);

/** Felder eines Formulars — erscheinen erst nach dem Klick auf den Knopf der Statuszeile */
export const Formular = ({ children, taste }: { children: ReactNode; taste?: string }) => <div className="einst-formular" data-taste={taste}>{children}</div>;

/** Der kleine Aufklapper für Seltenes (zweite Ebene — tiefer wird nicht geschachtelt) */
export function Mehr({ titel = 'Erweitert', children, taste, offen }: { titel?: ReactNode; children: ReactNode; taste?: string; offen?: boolean }) {
  return (
    <details className="einst-mehr" data-taste={taste} open={offen || undefined}>
      <summary>{titel}</summary>
      <div className="einst-mehr-inhalt">{children}</div>
    </details>
  );
}

/** Unterüberschrift innerhalb eines Bereichs (selten nötig: nur, wo zwei Dinge nebeneinander stehen) */
export const Gruppe = ({ children }: { children: ReactNode }) => <h4 className="einst-gruppe">{children}</h4>;

/**
 * Aktionen eines Bereichs laufen nacheinander: `lauf(fn, marke)` sperrt die Knöpfe, zeigt Fehler als langen Toast
 * (Fehlertexte von WebDAV/CORS sind lang — 12 s Lesezeit) und gibt wieder frei.
 */
export function useLauf(): { busy: string; lauf: (fn: () => Promise<unknown>, marke: string) => Promise<void> } {
  const [busy, setBusy] = useState('');
  const lauf = async (fn: () => Promise<unknown>, marke: string) => {
    setBusy(marke);
    try { await fn(); } catch (e) { useBoard.getState().showToast(`Abgebrochen: ${String((e as Error).message)}`, false, 12000); }
    setBusy('');
  };
  return { busy, lauf };
}

/** Mehrere kurze Angaben hintereinander, mit „ · " getrennt — jede ein eigener Textknoten, damit sie einzeln
 *  übersetzt werden (ein zusammengesetzter Satz stünde in keinem Wörterbuch) */
export const teile = (...angaben: ReactNode[]): ReactNode[] => angaben.filter(Boolean)
  .flatMap((x, i) => (i ? [' · ', <Fragment key={i}>{x}</Fragment>] : [<Fragment key={i}>{x}</Fragment>]));

/** Ein Name von außen (Konto, Ordner, Modell): wird nicht übersetzt */
export const Eigen = ({ children }: { children: ReactNode }) => <span translate="no">{children}</span>;

/** Was jeder Bereich von der Hülle bekommt */
export interface BereichProps {
  /** Der Verweis, mit dem die Einstellungen geöffnet wurden (z. B. „konto", „ki") — oder null */
  ziel: string | null;
  /** Die Kopfzeilen neu rechnen (Status rechts), z. B. nach Anmelden oder Trennen */
  onStand: () => void;
  /** Einstellungen schließen */
  schliessen: () => void;
  /** Einen anderen Bereich aufklappen und dorthin rollen */
  geheZu: (bereich: string) => void;
}

/** Datum und Uhrzeit kurz, in der Schreibweise der Oberfläche */
export const wann = (zeit: number | string): string => new Date(zeit).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
