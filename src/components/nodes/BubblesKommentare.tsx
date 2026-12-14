// M608: Kommentare an einzelnen Ideen der Bubbles — auf dem Board, im Fokus und in der Präsentation (auch im Vollbild).
//
// Wunsch: „Auch Kommentare sollen bei den Bubbles einblendbar sein im Präsentationsmodus." Ein Gespräch an einer Idee
// ist ein gewöhnliches Gespräch des Boards (CommentThread) mit `teil` = Kennung der Idee: Es reist mit Abgleich,
// Teilen und Versionen wie jedes andere, die Präsentations-Spalte (FolienKommentare) zeigt es mit dem Wortlaut der Idee.
//
// Anzeige, ruhig („Weniger ist mehr"):
//   - eine kleine Zahl am Rand der Idee (feste Bildschirm-Größe, M527), solange nichts eingeblendet ist;
//   - die hervorgehobene Idee (M591) trägt ihr Gespräch darunter — mit Feld zum Antworten;
//   - „Kommentare einblenden" (Knopf oben, nur wenn es Kommentare an Ideen gibt) zeigt an jeder Idee den letzten
//     Beitrag als Sprechblase; ein Tipp darauf hebt die Idee hervor.
// Lage: Ein Begleiter je Idee steht ohne Größe in der Mitte der Blase und wird von der Physik der Karte mitgeführt
// (`begleiterSetzen` aus `zeichnen`, nur wenn sich die Blase bewegt) — nichts misst sich je Bild, nichts wird mitten
// im Zug ein- oder ausgehängt (M491). Die Elemente stehen NEBEN der Blase, nicht in ihr: Die Blase ist ein Knopf
// (role="button"), und Felder in einem Knopf gibt es für Vorleseprogramme nicht.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { selectActiveBoard, selectNurLesen, useBoard, type CommentThread } from '../../store';
import { getAuthor, setAuthor } from '../../lib/autor';
import { zahlWort } from '../../lib/sprache';
import { IComment, IPen, ITrash } from '../Icons';

/** Die Lage des Begleiters einer Idee — aus der Physik der Karte (Mitte, Radius) und dem freien Teil der Bühne */
export function begleiterSetzen(el: HTMLElement, x: number, y: number, r: number, w: number, h: number): void {
  const tf = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  if (el.style.transform !== tf) el.style.transform = tf;
  const werte: [string, string][] = [['--bubk-r', `${r.toFixed(1)}px`], ['--bubk-x', `${x.toFixed(0)}px`], ['--bubk-y', `${y.toFixed(0)}px`], ['--bubk-w', `${w.toFixed(0)}px`], ['--bubk-h', `${h.toFixed(0)}px`]];
  for (const [k, v] of werte) if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v);
}

/** Gespräche dieser Karte je Idee (Kennung → Gespräche, älteste zuerst) */
export function useIdeenGespraeche(nodeId: string): Map<string, CommentThread[]> {
  const comments = useBoard((s) => selectActiveBoard(s).comments);
  return useMemo(() => {
    const m = new Map<string, CommentThread[]>();
    for (const c of comments ?? []) {
      if (c.nodeId !== nodeId || !c.teil) continue;
      const l = m.get(c.teil);
      if (l) l.push(c); else m.set(c.teil, [c]);
    }
    for (const l of m.values()) l.sort((a, b) => (a.msgs[0]?.at ?? '').localeCompare(b.msgs[0]?.at ?? '') || a.id.localeCompare(b.id));
    return m;
  }, [comments, nodeId]);
}

/** Knopf oben in der Karte: Kommentare an den Ideen einblenden (Klasse bub-ansicht → steht in den M421-Listen) */
export function BubKommentarSchalter({ n, an, onUmschalten }: { n: number; an: boolean; onUmschalten: () => void }) {
  return (
    <button className={`bub-ansicht bub-komm-schalter nodrag${an ? ' an' : ''}`} onClick={onUmschalten} aria-pressed={an}
      aria-label="Kommentare einblenden" title={an ? 'Kommentare an den Ideen ausblenden' : `Kommentare einblenden – ${zahlWort(n, 'Kommentar', 'Kommentare')} an Ideen`}
      data-taste="bub-kommentare">
      <IComment size={14} /><span className="bub-komm-n">{n}</span>
    </button>
  );
}

export interface KommentarIdee { id: string; ids: string[]; zu: boolean; gruppe?: string | null }

const zeit = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/**
 * Alle Begleiter der Karte. `anmelden(id, el)` gibt dem Begleiter seine Lage (sofort, dann mit jeder Bewegung);
 * `onHervor(id)` hebt eine Idee hervor; `onPlatz(px)` meldet, wie viel Platz das Gespräch unter der hervorgehobenen
 * Idee braucht — die Karte rückt die Idee dafür nach oben.
 */
export const BubKommentare = memo(function BubKommentare({ nodeId, ideen, hervor, einblenden, gross, anmelden, onHervor, onPlatz }: {
  nodeId: string; ideen: KommentarIdee[]; hervor: string | null; einblenden: boolean; gross: boolean;
  anmelden: (id: string, el: HTMLElement | null) => void; onHervor: (id: string) => void; onPlatz: (px: number) => void;
}) {
  const gespraeche = useIdeenGespraeche(nodeId);
  const nurLesen = useBoard(selectNurLesen);
  const jeIdee = useMemo(() => ideen.filter((b) => !b.zu).map((b) => {
    const faeden = b.ids.flatMap((i) => gespraeche.get(i) ?? []);
    return { b, faeden, n: faeden.reduce((s, f) => s + (f.resolved ? 0 : f.msgs.length), 0) };
  }), [ideen, gespraeche]);
  const hier = jeIdee.find((x) => x.b.id === hervor);
  const [schreibt, setSchreibt] = useState(false);
  useEffect(() => { setSchreibt(false); }, [hervor]);
  // Platz unter der hervorgehobenen Idee nur für ein Gespräch (oder das offene Feld) — der kleine Knopf „Kommentieren"
  // passt in den Rand, den M591 ohnehin lässt; so steht eine Idee ohne Kommentar genau wie bisher (m591 K3)
  const platz = hier && (hier.faeden.length || schreibt) ? (gross ? 230 : 160) : 0;
  useEffect(() => { onPlatz(platz); }, [platz, onPlatz]);
  useEffect(() => () => onPlatz(0), [onPlatz]);
  return (
    <>
      {/* M605: `data-teil` wie an der Idee – im Aufbau-Modus verschwindet der Kommentar mit seiner Idee */}
      {jeIdee.filter((x) => x.faeden.length || x.b.id === hervor).map(({ b, faeden, n }) => (
        <div key={b.id} className={`bubk${b.id === hervor ? ' hervor' : ''}`} data-idee={b.id}
          data-teil={b.id} data-teil-gruppe={b.gruppe ?? undefined} ref={(el) => anmelden(b.id, el)}>
          {b.id === hervor ? (
            <IdeeGespraech nodeId={nodeId} idee={b.id} faeden={faeden} nurLesen={nurLesen} schreibt={schreibt} setSchreibt={setSchreibt} />
          ) : einblenden && faeden.length ? (
            <Sprechblase faeden={faeden} onTipp={() => onHervor(b.id)} />
          ) : n > 0 ? (
            <button className="bubk-zahl" data-taste="bub-kommentar-zahl" onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onHervor(b.id); }}
              aria-label={`${zahlWort(n, 'Kommentar', 'Kommentare')} zu dieser Idee`} title={`${zahlWort(n, 'Kommentar', 'Kommentare')} – zeigen`}>{n}</button>
          ) : null}
        </div>
      ))}
    </>
  );
});

/** Eingeblendet: der letzte Beitrag als kleine Sprechblase unter der Idee */
function Sprechblase({ faeden, onTipp }: { faeden: CommentThread[]; onTipp: () => void }) {
  const offen = faeden.filter((f) => !f.resolved);
  const quelle = offen.length ? offen : faeden;
  const alle = quelle.flatMap((f) => f.msgs);
  const letzte = alle.reduce((a, m) => (!a || m.at > a.at ? m : a), alle[0]);
  if (!letzte) return null;
  return (
    <button className={`bubk-sprech${offen.length ? '' : ' erledigt'}`} data-taste="bub-kommentar-blase" onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onTipp(); }} title="Gespräch zu dieser Idee zeigen">
      <span className="bubk-sprech-text" translate="no"><b>{letzte.author}:</b> {letzte.text}</span>
      {alle.length > 1 && <span className="bubk-sprech-mehr">{zahlWort(alle.length, 'Beitrag', 'Beiträge')}</span>}
    </button>
  );
}

/** Unter der hervorgehobenen Idee: das ganze Gespräch, antworten, bearbeiten, löschen, erledigen */
function IdeeGespraech({ nodeId, idee, faeden, nurLesen, schreibt, setSchreibt }: {
  nodeId: string; idee: string; faeden: CommentThread[]; nurLesen: boolean; schreibt: boolean; setSchreibt: (v: boolean) => void;
}) {
  const addCommentMsg = useBoard((s) => s.addCommentMsg);
  const toggleCommentResolved = useBoard((s) => s.toggleCommentResolved);
  const [text, setText] = useState('');
  const [name, setName] = useState(getAuthor());
  const feld = useRef<HTMLTextAreaElement | null>(null);
  const liste = useRef<HTMLDivElement | null>(null);
  const anzahl = faeden.reduce((s, f) => s + f.msgs.length, 0);
  useEffect(() => { liste.current?.scrollTo({ top: liste.current.scrollHeight }); }, [anzahl]);
  const offen = faeden.find((f) => !f.resolved);
  const senden = () => {
    if (!text.trim() || !name.trim()) return;
    setAuthor(name);
    // an das offene Gespräch der Idee anhängen — sonst ein neues beginnen (ein erledigtes bleibt erledigt)
    addCommentMsg(offen ? { threadId: offen.id } : { nodeId, teil: idee }, name, text);
    setText('');
  };
  if (!faeden.length && !schreibt) {
    if (nurLesen) return null;
    return (
      <button className="bubk-neu" data-taste="bub-kommentar-neu" onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); setSchreibt(true); requestAnimationFrame(() => feld.current?.focus()); }}>
        <IComment size={13} />Kommentieren
      </button>
    );
  }
  return (
    <div className="bubk-faden nowheel" role="group" aria-label="Kommentare zu dieser Idee" data-taste="bub-kommentar-faden"
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
      // Tasten gehören dem Gespräch (Leertaste, Pfeile, Enter blättern sonst den Vortrag weiter) — nur Tab und Esc nicht
      onKeyDown={(e) => { if (e.key !== 'Tab' && e.key !== 'Escape') e.stopPropagation(); }}>
      {faeden.length > 0 && (
        <div className="bubk-liste" ref={liste}>
          {faeden.map((f) => (
            <div key={f.id} className={`bubk-gespraech${f.resolved ? ' erledigt' : ''}`} data-faden={f.id}>
              {f.msgs.map((m) => <Beitrag key={`${m.author}\u0000${m.at}`} faden={f} m={m} nurLesen={nurLesen} />)}
              {!nurLesen && (
                <button className="bubk-erledigt" data-taste="bub-kommentar-erledigt" onClick={() => toggleCommentResolved(f.id)}>
                  {f.resolved ? 'Wieder öffnen' : 'Erledigt'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {!nurLesen && (
        <div className="bubk-schreiben">
          {!getAuthor() && (
            <input className="bubk-name" placeholder="Dein Name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Dein Name" />
          )}
          <textarea ref={feld} className="bubk-eingabe" data-taste="bub-kommentar-text" rows={1} value={text}
            placeholder={offen ? 'Antworten…' : 'Kommentar zu dieser Idee…'} aria-label={offen ? 'Antworten' : 'Kommentar zu dieser Idee'}
            enterKeyHint="send"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); senden(); }
              // Esc verlässt erst das Feld — die Hervorhebung und der Vortrag bleiben
              else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!faeden.length && !text.trim()) setSchreibt(false); e.currentTarget.blur(); }
            }} />
          <button className="bubk-senden" data-taste="bub-kommentar-senden" disabled={!text.trim() || !name.trim()} onClick={senden}>Senden</button>
        </div>
      )}
    </div>
  );
}

function Beitrag({ faden, m, nurLesen }: { faden: CommentThread; m: CommentThread['msgs'][number]; nurLesen: boolean }) {
  const editCommentMsg = useBoard((s) => s.editCommentMsg);
  const removeCommentMsg = useBoard((s) => s.removeCommentMsg);
  const [bearbeite, setBearbeite] = useState(false);
  const [entwurf, setEntwurf] = useState('');
  const [frage, setFrage] = useState(false);
  const speichern = () => { if (entwurf.trim()) editCommentMsg(faden.id, m.at, m.author, entwurf); setBearbeite(false); };
  return (
    <div className="bubk-beitrag">
      <span className="bubk-meta">
        <span><b translate="no">{m.author}</b> · {zeit(m.at)}{m.bearbeitet ? ' · bearbeitet' : ''}</span>
        {!nurLesen && !bearbeite && !frage && (
          <span className="bubk-werkzeug">
            <button aria-label="Kommentar bearbeiten" title="Kommentar bearbeiten" data-taste="bub-kommentar-bearbeiten"
              onClick={() => { setEntwurf(m.text); setBearbeite(true); }}><IPen size={11} /></button>
            <button aria-label="Diesen Beitrag löschen" title="Diesen Beitrag löschen" data-taste="bub-kommentar-loeschen" onClick={() => setFrage(true)}><ITrash size={11} /></button>
          </span>
        )}
      </span>
      {bearbeite ? (
        <textarea className="bubk-eingabe" autoFocus value={entwurf} rows={2} aria-label="Kommentar bearbeiten" data-taste="bub-kommentar-entwurf"
          onFocus={(e) => { const n = e.currentTarget.value.length; e.currentTarget.setSelectionRange(n, n); }}
          onChange={(e) => setEntwurf(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); speichern(); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBearbeite(false); }
          }} />
      ) : (
        <span className="bubk-text" translate="no">{m.text}</span>
      )}
      {frage && (
        <span className="bubk-frage" role="alert" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setFrage(false); } }}>
          <span>Löschen?</span>
          <button className="bubk-ja" autoFocus data-taste="bub-kommentar-loeschen-ja" onClick={() => { setFrage(false); removeCommentMsg(faden.id, m.at, m.author); }}>Löschen</button>
          <button onClick={() => setFrage(false)}>Behalten</button>
        </span>
      )}
    </div>
  );
}
