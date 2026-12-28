import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { nachLazy } from '../../lib/nachLazy';
import type { NodeProps } from '@xyflow/react';
import { wordEntschaerfen } from '../../lib/sicher';
import { mutedHistory, runDerived, selectActiveBoard, useBoard, useKarteFest } from '../../store';
import { istInhaltVerweis } from '../../lib/inhaltVerweis';
import type { FileNode } from '../../types';
import { formatBytes, MAX_EMBED_BYTES } from '../../lib/parseEmail';
import { triggerDownload } from '../../lib/download';
import { readFileAsDataUrl } from '../../lib/image';
import { canEmbed } from '../../lib/nodes';
import { einbettenBereit } from '../../lib/einbetten';
import { loadAttachment } from '../../lib/attachments';
import { BOARD_ZOOM, zoomStufe } from '../../lib/boardZoom';
import { pdfSeiteMasse, pdfSeiteText, renderPdfPage } from '../../lib/pdf';
import { seitenTextMelden } from '../../lib/markerZeile';
import { blasenAn, blasenSetzen, DOKUMENT_BEFEHL, letzteSeite, pdfAufgeklappt, pdfAufklappen, seiteMelden, seiteMerken, seitenKommentare, type DokumentBefehl } from '../../lib/pdfSeiten';
import { loadFile, saveFile, vorschauArt, warumKeineVorschau } from '../../lib/fileStore';

import { CardShell } from './CardShell';
import { DragTitle } from './DragTitle';
import { BildLupe, BildTextChips, bildTeileVorladen } from './bildSpaet';   // M519: nachgeladen
import { ICrop, IDownload, IX, IImage, IComment } from '../Icons';
import { bildBearbeiten } from '../BildEditorHost';

import { DateiSymbol } from '../KartenSymbol';
import { kontoDateiHolen } from '../../lib/syncStart';

/** M569: „Bearbeiten" an der Word-Karte samt der Frage davor — erst da, wenn es eine Word-Karte gibt */
const WordFrage = nachLazy(() => import('./WordFrage'));

/**
 * Datei als Karte. PDFs zeigen die erste Seite als Mini-Vorschau direkt auf
 * der Karte; Klick auf die Vorschau öffnet den Inline-Viewer mit
 * Seiten-Navigation. Andere Dateien: Icon + Name, Klick lädt herunter.
 */
export function FileCard({ id, data, selected }: NodeProps<FileNode>) {
  const showToast = useBoard((s) => s.showToast);
  // M519: ohne Namen oder Größe (alter Stand) mit Vorgaben rechnen statt auszufallen
  const file = data.name && typeof data.size === 'number' ? data : { ...data, name: data.name || 'Datei', size: data.size ?? 0 };
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  /** M263: „DB_Reservierung_762631109316.pdf" sagt niemandem etwas. */
  const eigenerTitel = !!file.titel?.trim();
  const titel = eigenerTitel ? file.titel!.trim() : file.name;
  /**
   * M259: Der Inhalt kommt aus der lokalen Ablage (IndexedDB) — oder, bei
   * kleinen Dateien und alten Ständen, weiterhin aus dem Board.
   *
   * Vorher hing JEDE Vorschau an `dataUrl`, und die gab es ab 1,5 MB nicht
   * mehr. Eine 3-MB-PDF blieb deshalb ein Dateiname mit Größenangabe — genau
   * die gemeldete Beobachtung. Jetzt entscheidet nicht die Größe, sondern
   * ob der Browser den Typ darstellen kann.
   */
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  /**
   * M269: Nach einem Sync trudeln die Dateiinhalte NACH.
   *
   * Der Beipack wird geschrieben, wenn die Boards längst stehen (siehe
   * syncFolder.ts) — ohne diesen Zähler bliebe die Karte beim Platzhalter,
   * obwohl die Datei inzwischen da ist, und man müsste die Seite neu laden.
   */
  const [nachzuegler, setNachzuegler] = useState(0);
  useEffect(() => {
    const auf = () => setNachzuegler((n) => n + 1);
    window.addEventListener('pixinotes:dateien-da', auf);
    return () => window.removeEventListener('pixinotes:dateien-da', auf);
  }, []);
  const [kontoLaedt, setKontoLaedt] = useState(false);
  useEffect(() => {
    if (file.dataUrl) return;
    let url: string | null = null;
    let weg = false;
    void loadFile(id).then(async (b) => {
      if (weg) return;
      // M329: Nicht hier, aber im PixiNotes-Konto? Dann jetzt holen (große Anhänge reisen erst beim Öffnen)
      if (!b) {
        setKontoLaedt(true);
        try { b = (await kontoDateiHolen(id)) ?? undefined; } catch { b = undefined; }
        setKontoLaedt(false);
      }
      if (!b || weg) return;
      url = URL.createObjectURL(b);
      setBlobUrl(url);
    });
    return () => {
      weg = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, file.dataUrl, file.lokal, nachzuegler]);

  /** Die Quelle für Vorschau und Download — egal, wo sie herkommt */
  const quelle = file.dataUrl ?? blobUrl ?? null;
  const art = vorschauArt(file.name, file.mime);
  const isPdf = art === 'pdf' && !!quelle;
  /** M337: Word-Dokument — Seitenkarte wie die PDF (docx-preview rendert Seiten im Browser) */
  const isWord = ext === 'docx' && !!quelle;
  const istDokument = isPdf || isWord;
  /**
   * M254: Auch eine Datei-KARTE zeigt ein Bild als Bild.
   *
   * Als Datei landet ein Foto in zwei Fällen: Es ist zu groß fürs Einbetten,
   * oder der Browser kann das Format nicht anzeigen. Im ersten Fall gibt es
   * die Daten trotzdem — dann ist eine Vorschau selbstverständlich. Der
   * gemeldete Fall („wird als Datei eingefügt, aber nicht als Bild angezeigt")
   * ist damit auch dann noch brauchbar, wenn er auftritt.
   */
  const istBild = !!quelle && art === 'bild';
  useEffect(() => { if (istBild) bildTeileVorladen(); }, [istBild]);
  /**
   * M335: PDF zugeklappt oder aufgeklappt. Zugeklappt (Standard) zeigt die
   * Karte die erste Seite klein, Seitenzahl und Anmerkungszähler; aufgeklappt
   * genau EINE Seite in Kartenbreite mit Blätterleiste — Stift, Textmarker
   * und Kommentar-Pins liegen dann seitenbezogen darauf. Der Zustand ist
   * Geräte-Ansicht (localStorage), kein Inhalt: Er wandert nicht in den Sync.
   * Im Fokus ist die Karte immer aufgeklappt.
   */
  const [auf, setAuf] = useState(() => pdfAufgeklappt(id));
  const imFokus = useBoard((s) => s.focusCard === id);
  const seitenStriche = useBoard((s) => (selectActiveBoard(s).drawings ?? []).reduce((n, d) => n + (d.anchor === id && d.seite != null ? 1 : 0), 0));
  const seitenKommentare = useBoard((s) => (selectActiveBoard(s).comments ?? []).reduce((n, c) => n + (c.nodeId === id ? 1 : 0), 0));
  const [seitenZahl, setSeitenZahl] = useState(0);
  const aufklappen = useCallback((wert: boolean) => {
    setAuf(wert);
    pdfAufklappen(id, wert);
    if (wert) {
      // Eine Seite in 240 Punkten ist zu klein zum Lesen — die Karte wird auf 420 verbreitert (nur, wenn sie schmaler ist)
      mutedHistory(() => useBoard.setState((st) => ({
        boards: st.boards.map((b) => (b.id === st.activeId
          ? { ...b, nodes: b.nodes.map((n) => (n.id === id && ((n.width as number | undefined) ?? 0) < 420 ? { ...n, width: 420 } : n)) }
          : b)),
      })));
    }
  }, [id]);
  /* M387: Der Vorführende hat diese Karte aufgeklappt — dann ist sie es hier auch, solange er sie zeigt.
     Nur für den Moment: Am Gerät gemerkt (auf/zu) wird, was man selbst wählt. */
  const [gezeigt, setGezeigt] = useState(false);
  useEffect(() => {
    const onBefehl = (e: Event) => {
      const d = (e as CustomEvent<DokumentBefehl>).detail;
      if (d?.id !== id) return;
      if (d.was === 'zeige') setGezeigt(true); else if (d.was === 'zuklappen') setGezeigt(false);
      else if (d.was === 'aufschlagen') aufklappen(true);   // M549: Treffer der Suche im Inhalt
    };
    window.addEventListener(DOKUMENT_BEFEHL, onBefehl);
    return () => window.removeEventListener(DOKUMENT_BEFEHL, onBefehl);
  }, [id, aufklappen]);
  const offen = auf || imFokus || gezeigt;
  const [bildOffen, setBildOffen] = useState(false);
  const [bildKaputt, setBildKaputt] = useState(false);
  const fest = useKarteFest((file as { von?: string }).von);   // M395: Bearbeiten nur, wo ich darf
  const [loading, setLoading] = useState(false);

  const download = () => {
    if (quelle) triggerDownload(quelle, file.name);
  };

  /** M159: Datei liegt (nur) als Kopie im Team-Ordner — von dort holen.
   *  Passt sie ins Speicher-Budget, wird sie dauerhaft eingebettet (PDF-
   *  Vorschau!), sonst wird sie direkt heruntergeladen. */
  const loadFromTeam = async () => {
    if (!file.ref || loading) return;
    setLoading(true);
    try {
      const f = await loadAttachment(file.ref);
      if (!f) {
        showToast('Im Team-Ordner nicht gefunden. Ist der Ordner verbunden?');
        return;
      }
      /**
       * M259: Was aus dem Team-Ordner kommt, bleibt hier — in jeder Größe.
       *
       * Vorher landete nur eine kleine Datei im Board und alles darüber ging
       * direkt in den Download-Ordner: Beim nächsten Öffnen war die Karte
       * wieder leer. Jetzt geht der Inhalt in die lokale Ablage, und die
       * Vorschau steht dauerhaft.
       */
      await saveFile(id, f);
      const dataUrl = f.size <= MAX_EMBED_BYTES ? await readFileAsDataUrl(f) : '';
      if (dataUrl) await einbettenBereit();   // M576
      // ohne Undo-Schritt — das Nachladen ist keine inhaltliche Bearbeitung
      mutedHistory(() => useBoard.getState().updateNodeData(id, {
        size: f.size, lokal: true,
        ...(dataUrl && canEmbed(dataUrl.length) ? { dataUrl } : {}),
      }));
      // M388: neu aus der Ablage lesen (der Lade-Effekt gibt seine Adresse selbst wieder frei). Vorher entstand hier
      // eine zweite Objekt-Adresse, die niemand freigab — jede so geladene Datei blieb bis zum Neuladen im Speicher.
      setNachzuegler((n) => n + 1);
      showToast(`„${file.name}" aus dem Team-Ordner geladen.`);
    } finally {
      setLoading(false);
    }
  };

  /**
   * M392: Ein Foto, das als DATEI abgelegt ist, sieht aus wie jedes andere Bild — rahmenlos.
   *
   * Rahmenlos (M374) waren nur eingebettete Bilder. Trägt ein Board schon einige Bilder, passt das nächste nicht
   * mehr in den Stand und geht in die Geräte-Ablage — als Datei-Karte mit Kopfzeile, Rand und kleiner Vorschau.
   * Bei Fotos war das der Normalfall: „Bilder haben immer noch einen Rahmen". Wo das Bild liegt, ist Technik;
   * auf dem Board ist es ein Bild. Mit Rahmen (als Karte) gibt es weiter über ⋯ → „Mit Rahmen".
   */
  if (istBild && !bildKaputt && file.rahmen !== true) {
    const anlegen = (e: React.SyntheticEvent<HTMLImageElement>) => {
      // M611: Der Platzhalter eines noch nicht geholten Inhalts ist nicht das Bild — seine Form nicht übernehmen
      if (istInhaltVerweis(file.dataUrl)) return;
      const el = e.currentTarget;
      if (!(el.naturalWidth > 0 && el.naturalHeight > 0)) return;
      const st = useBoard.getState();
      if (st.focusCard === id) return;
      const n = selectActiveBoard(st)?.nodes.find((k) => k.id === id);
      if (!n || typeof n.height !== 'number' || typeof n.width !== 'number') return;
      const ziel = Math.max(8, Math.round(n.width * el.naturalHeight / el.naturalWidth));
      if (Math.abs(ziel - n.height) > 2) runDerived(() => st.setNodeHeight(id, ziel));
    };
    const unterschrift = (
      <div className="meta img-name unterschrift">
        <IImage size={13} />
        <DragTitle
          className="img-titel"
          value={titel}
          placeholder="Bild benennen"
          onChange={(v) => {
            const neu = v.trim();
            useBoard.getState().updateNodeData(id, { titel: neu && neu !== file.name ? neu : undefined });
          }}
        />
      </div>
    );
    // M465: Angaben aus dem Text im Bild — nur am markierten Bild, unter ihm (wie bei der Bild-Karte)
    const ocr = selected && typeof file.ocrText === 'string' ? file.ocrText : '';
    const chips = ocr ? <BildTextChips nodeId={id} ocr={ocr} titel={titel} /> : null;
    const unter = eigenerTitel || selected ? unterschrift : undefined;
    return (
      <CardShell id={id} selected={selected} minWidth={24} minHeight={24} seitenverhaeltnis ruhig
        aussen={chips ? <div className="bild-unten">{unter}{chips}</div> : unter}
        className="image-card rahmenlos datei-bild">
        <img src={quelle!} alt={titel || 'Bild'} draggable={false} onLoad={anlegen} onError={() => setBildKaputt(true)} />
        {!fest && !/svg/i.test(`${file.mime ?? ''} ${file.name}`) && (
          <button
            className="bild-bearbeiten-auf nodrag"
            data-taste="bild-bearbeiten-auf"
            title="Bild bearbeiten – zuschneiden, drehen, gerade richten"
            aria-label="Bild bearbeiten"
            onClick={(e) => { e.stopPropagation(); bildBearbeiten(id); }}
          ><ICrop size={14} /></button>
        )}
        <button
          className="bild-lupe-auf nodrag"
          title="Groß ansehen und zoomen"
          aria-label="Bild groß ansehen"
          onClick={(e) => { e.stopPropagation(); setBildOffen(true); }}
        >⤢</button>
        {bildOffen && (
          <BildLupe quelle={quelle!} name={titel || 'Bild'} onClose={() => setBildOffen(false)} onDownload={download} />
        )}
      </CardShell>
    );
  }

  return (
    <CardShell id={id} selected={selected} minWidth={170} minHeight={50} className="file-card">
      {/* M263: Der TITEL steht oben und ist umbenennbar (Doppelklick, wie bei
          Rahmen und Formen). Der Dateiname bleibt daneben stehen, sobald er
          abweicht — er ist die Wahrheit über die Datei, nicht der Titel. */}
      <div className="file-kopf">
        <span className="file-icon"><DateiSymbol name={file.name} size={20} /></span>
        <DragTitle
          className="file-titel"
          value={titel}
          placeholder="Karte benennen"
          onChange={(v) => {
            const neu = v.trim();
            useBoard.getState().updateNodeData(id, { titel: neu && neu !== file.name ? neu : undefined });
          }}
        />
      </div>
      <button className="file-body nodrag" onClick={istDokument ? () => { setGezeigt(false); aufklappen(!offen); } : quelle ? download : loadFromTeam}
        title={istDokument ? (offen ? 'Zuklappen' : 'Aufklappen – Seite für Seite lesen und anmerken') : quelle ? 'Herunterladen' : file.ref ? 'Aus dem Team-Ordner laden' : undefined}>
        <span className="meta">
          {eigenerTitel && <><span translate="no">{file.name}</span> · </>}{formatBytes(file.size)}
          {istDokument && seitenZahl > 0 && <> · {seitenZahl} Seite{seitenZahl === 1 ? '' : 'n'}</>}
          {istDokument && seitenStriche > 0 && <> · ✎ {seitenStriche}</>}
          {istDokument && seitenKommentare > 0 && <> · <IComment size={11} /> {seitenKommentare}</>}
        </span>
      </button>
      {/* Nachladen braucht nur, wem der Inhalt fehlt — sonst liegt er schon hier */}
      {!quelle && file.ref && (
        <button className="file-teamload nodrag" disabled={loading} onClick={loadFromTeam}
          title={`Kopie liegt im Team-Ordner: ${file.ref}`}>
          {loading ? 'Lädt …' : 'Aus Team-Ordner laden'}
        </button>
      )}
      {/* M259: Dass eine Team-Kopie existiert, stand vorher NUR auf dem
          Nachlade-Knopf. Der entfällt jetzt, sobald der Inhalt lokal liegt —
          die Auskunft darf dabei nicht mit verschwinden. */}
      {quelle && file.ref && (
        <div className="file-teamnote" title={file.ref}>
          Kopie im Team-Ordner: <span translate="no">{file.ref.split('/').slice(-2).join('/')}</span>
        </div>
      )}
      {/* M264: Auch das Bild lässt sich groß ansehen und vergrößern — der
          Klick auf die Vorschau öffnet dieselbe Lupe wie beim PDF. */}
      {istBild && (
        <button className="file-thumb nodrag" onClick={() => setBildOffen(true)} title="Bild groß ansehen (zoombar)">
          <img src={quelle!} alt={titel} draggable={false}
            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
        </button>
      )}
      {bildOffen && quelle && (
        <BildLupe quelle={quelle} name={titel} onClose={() => setBildOffen(false)} onDownload={download} />
      )}
      {istDokument && !offen && (
        <>
          {isPdf && <PdfThumb dataUrl={quelle!} onOpen={() => aufklappen(true)} onSeiten={setSeitenZahl} />}
          <button className="pdf-aufklappen nodrag" onClick={() => aufklappen(true)} data-taste="pdf-aufklappen"
            title="Aufklappen: eine Seite in Kartenbreite, blättern, mit Stift und Kommentaren anmerken">
            ⤢ Aufklappen{seitenStriche + seitenKommentare > 0 ? ` · ${seitenStriche + seitenKommentare} Anmerkung${seitenStriche + seitenKommentare === 1 ? '' : 'en'}` : ''}
          </button>
        </>
      )}
      {/* M569: Word-Datei bearbeiten — wird zur Notiz, das Original bleibt an der Karte */}
      {isWord && !fest && <Suspense fallback={null}><WordFrage id={id} /></Suspense>}
      {isPdf && offen && (
        <PdfSeite id={id} dataUrl={quelle!} onSeiten={setSeitenZahl} onDownload={download}
          zuklappen={imFokus ? undefined : () => { setGezeigt(false); aufklappen(false); }} />
      )}
      {isWord && offen && (
        <WordSeite id={id} quelle={quelle!} onSeiten={setSeitenZahl} onDownload={download}
          zuklappen={imFokus ? undefined : () => { setGezeigt(false); aufklappen(false); }} />
      )}
      {/* M259: Ton und Bewegtbild kann der Browser selbst — dann soll er auch */}
      {art === 'audio' && quelle && <audio className="file-media nodrag" src={quelle} controls preload="metadata" />}
      {art === 'video' && quelle && <video className="file-media nodrag" src={quelle} controls preload="metadata" />}
      {art === 'text' && quelle && <TextVorschau quelle={quelle} />}
      {/* Ehrlich sagen, WARUM hier nichts zu sehen ist */}
      {art === 'keine' && quelle && !isWord && (
        <div className="file-nopreview">{warumKeineVorschau(file.name)}</div>
      )}
      {!quelle && !file.ref && (
        <div className="file-nopreview">
          {/* M269: Dateien reisen jetzt bis zur eingestellten Obergrenze mit.
              Bleibt eine Karte trotzdem leer, liegt es fast immer an der
              Größe — das gehört hier hin, nicht ins Handbuch. */}
          {kontoLaedt ? 'Wird gerade aus dem PixiNotes-Konto geladen … ' : ''}Der Inhalt liegt nicht auf diesem Gerät. Dateien werden bis zur eingestellten
          Obergrenze mitsynchronisiert (Einstellungen → Synchronisation); diese hier ist mit
          {' '}{formatBytes(file.size)} entweder größer oder wurde vor dieser Neuerung eingefügt.
          Auf dem Gerät mit der Datei einmal speichern – oder sie hier erneut einfügen.
        </div>
      )}
    </CardShell>
  );
}

/**
 * M392: In welcher Zoom-Stufe muss dieses Bild gemalt sein, damit es auf dem Schirm scharf ist?
 *
 * Folgt dem Board-Zoom (in Stufen, erst wenn er ruht) — aber nur, solange das Bild zu sehen ist. Eine Karte außerhalb
 * des Bildes bleibt bei Stufe 1 und fällt nach kurzer Zeit dorthin zurück: Bei 400 % Zoom wären sonst ALLE PDF-Karten
 * des Boards sechzehnmal so groß im Speicher, obwohl nur eine zu sehen ist.
 */
function useMalStufe(ref: React.RefObject<HTMLElement | null>): number {
  const [stufe, setStufe] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let sichtbar = typeof IntersectionObserver === 'undefined';
    let t: number | undefined;
    const setzen = () => setStufe(sichtbar ? zoomStufe() : 1);
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((es) => {
      sichtbar = es[es.length - 1]?.isIntersecting ?? false;
      window.clearTimeout(t);
      // Ins Bild: gleich. Aus dem Bild: erst nach einer Weile — sonst malt jedes Schwenken hin und her
      t = window.setTimeout(setzen, sichtbar ? 40 : 2000);
    }, { rootMargin: '160px' });
    io?.observe(el);
    const aufZoom = () => { if (sichtbar) setzen(); };
    window.addEventListener(BOARD_ZOOM, aufZoom);
    setzen();
    return () => { io?.disconnect(); window.clearTimeout(t); window.removeEventListener(BOARD_ZOOM, aufZoom); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return stufe;
}

/**
 * Erste PDF-Seite als Mini-Vorschau auf der Karte.
 *
 * M242: Gerendert wird in der Breite, in der die Vorschau tatsächlich zu sehen
 * ist — nicht in pauschalen 220 Punkten. Die Datei-Karte ist ja größenveränder-
 * lich; wer sie auf 600 Punkte aufzieht, bekam bisher ein 220 Punkte breites
 * Bitmap auf das Dreifache gestreckt. Das ist genau die Unschärfe aus dem
 * Screenshot.
 */
function PdfThumb({ dataUrl, onOpen, onSeiten }: { dataUrl: string; onOpen: () => void; onSeiten?: (n: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [breite, setBreite] = useState(220);
  const stufe = useMalStufe(ref);

  // Breite der Vorschau verfolgen. Entprellt und mit Totzone: Beim Ziehen an
  // der Kartenecke feuert der Beobachter sonst pro Frame ein volles
  // PDF-Rendering — die Sorte Arbeit, die M223 aus dem Netz verbannt hat.
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    let t: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const w = Math.round(el.clientWidth);
        if (w > 0) setBreite((alt) => (Math.abs(alt - w) > 12 ? w : alt));
      }, 220);
    });
    ro.observe(el);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, []);

  useEffect(() => {
    if (!ref.current) return;
    // letztes Argument false: Die Miniatur behält `width: 100 %` aus dem
    // Stylesheet und wächst mit der Karte; nur die Auflösung folgt hier nach.
    let aktiv = true;
    const h = renderPdfPage(dataUrl, 1, ref.current, breite, false, stufe);
    // Ein abgebrochener Render (neue Breite kam dazwischen) ist kein Fehler
    h.promise.then((n) => { if (aktiv) onSeiten?.(n); }).catch(() => { if (aktiv) setFailed(true); });
    return () => { aktiv = false; h.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUrl, breite, stufe]);

  if (failed) return null;
  return (
    <button className="pdf-thumb nodrag" onClick={onOpen} title="Aufklappen – Seite für Seite lesen und anmerken">
      <canvas ref={ref} />
    </button>
  );
}

/**
 * M336/M337: Gemeinsame Bausteine der Dokument-Karten (PDF und Word).
 * Blätterleiste (‹ Seite / n ›, 💬 Kommentar an Stelle, Herunterladen,
 * Zuklappen) und die Kommentarliste unter der Seite — nummeriert wie die
 * Pins, mit Sprung zu anderen Seiten mit Kommentaren.
 */
/**
 * M352: Blättern mit der Tastatur — wie in jedem PDF-Programm.
 *
 * Welche Karte gemeint ist:
 *   · die Karte im Fokus (Zoom auf die Karte) oder die, in der der Tastatur-Fokus steht (nach einem Klick
 *     auf Seite oder Leiste): Bild↓/Bild↑, →/←, Leertaste/Umschalt+Leertaste, Pos1/Ende;
 *   · eine auf dem Board GEWÄHLTE, aufgeklappte Karte: nur Bild↓/Bild↑ — Pfeile verschieben dort die Karte,
 *     Pos1/Ende springen zur ersten/letzten Karte, Leertaste schwenkt die Ansicht (alles wie bisher).
 * Textfelder (Seitennummer, Kommentar), Menüs und Dialoge behalten ihre Tasten.
 */
/**
 * M361: Das Dokument, in dem zuletzt gearbeitet wurde — Klick auf die Seite, Stift- oder Markerstrich, Blätter-Knopf.
 * Ihm gehören ← / →, Leertaste, Pos1/Ende, auch wenn der Tastatur-Fokus inzwischen woanders liegt: Im Stift- und
 * Marker-Modus bekommt die Seite ihn nie (die Zeichenebene fängt den Griff ab), ein Werkzeug-Knopf nimmt ihn mit,
 * ein geschlossener Kommentar lässt ihn fallen. Vorher blätterten dann nur noch die Knöpfe. Ein Griff aufs Board
 * außerhalb des Dokuments (freie Fläche, Kopfzeile, andere Karte) oder Esc gibt die Pfeile wieder der Karte.
 */
let aktivesDokument: string | null = null;
/** M390: Gehören ← → gerade dem Blättern in diesem Dokument? (Dann schieben sie die Karte nicht.) */
export const dokumentHatPfeile = (id: string): boolean => aktivesDokument === id;
/** Bedienflächen über dem Board — ein Griff dorthin (Werkzeug wählen, Farbe wechseln) beendet das Blättern nicht */
const BEDIENUNG = '.draw-palette, .dock, .dock-menu, .sel-toolbar, .sel-toolbar-dock, .karten-knopf, .modal-backdrop, .ebenen-menu, .topbar, .top-actions, .tabs, .react-flow__minimap, .toast, .focus-head, .focus-nav, .schrift-vorschlag, .lese-band';

function useBlaetterTasten(id: string, barRef: React.RefObject<HTMLDivElement | null>, seite: number, seiten: number, blaettern: (zu: number) => void): void {
  useEffect(() => {
    const onZeiger = (e: PointerEvent) => {
      const wrap = barRef.current?.closest('.pdf-seite-wrap');
      if (!wrap) return;
      const t = e.target as HTMLElement | null;
      const r = wrap.getBoundingClientRect();
      const drin = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const bedienung = !!t?.closest?.(BEDIENUNG);
      // Auch wenn die Zeichenebene den Griff abfängt (Stift, Marker, Radierer): Er lag auf diesem Dokument
      if (drin && (wrap.contains(t) || !bedienung)) { aktivesDokument = id; return; }
      if (aktivesDokument === id && !bedienung && t?.closest?.('.react-flow')) aktivesDokument = null;
    };
    window.addEventListener('pointerdown', onZeiger, true);
    return () => { window.removeEventListener('pointerdown', onZeiger, true); if (aktivesDokument === id) aktivesDokument = null; };
  }, [id, barRef]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const st = useBoard.getState();
      if (st.view !== 'board' || st.presenting || st.searchOpen || st.settingsOpen || st.helpOpen || st.tasksOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && typeof t.closest === 'function' && t.closest('input, textarea, select, [contenteditable="true"], .modal, [role="dialog"], [role="menu"]')) return;
      if (document.querySelector('.modal-backdrop, .sel-menu-fixed, .kontext-menue, .bn-suggestion-menu')) return;
      // Esc (nicht in einem Textfeld oder Menü) gibt die Pfeile wieder der Karte
      if (e.key === 'Escape') { if (aktivesDokument === id) aktivesDokument = null; return; }
      const wrap = barRef.current?.closest('.pdf-seite-wrap');
      if (!wrap) return;
      // Liegt der Tastatur-Fokus in einem ANDEREN Dokument, gehören die Tasten jenem
      const fremd = t && typeof t.closest === 'function' ? t.closest('.pdf-seite-wrap') : null;
      const zuletztHier = aktivesDokument === id && !st.focusCard && !(fremd && fremd !== wrap)
        && !selectActiveBoard(st).nodes.some((n) => n.selected && n.id !== id);
      const voll = st.focusCard === id || (!!t && wrap.contains(t)) || zuletztHier;
      if (!voll) {
        const gewaehlt = selectActiveBoard(st).nodes.filter((n) => n.selected);
        if (gewaehlt.length !== 1 || gewaehlt[0].id !== id) return;
      }
      let zu: number | null = null;
      if (e.key === 'PageDown') zu = seite + 1;
      else if (e.key === 'PageUp') zu = seite - 1;
      else if (voll && !e.shiftKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) zu = seite + (e.key === 'ArrowRight' ? 1 : -1);
      else if (voll && e.key === ' ') zu = seite + (e.shiftKey ? -1 : 1);
      else if (voll && !e.shiftKey && e.key === 'Home') zu = 1;
      else if (voll && !e.shiftKey && e.key === 'End') zu = seiten;
      if (zu === null) return;
      // Die Taste gehört jetzt dem Blättern — auch am Anfang/Ende (sonst schwenkte die Leertaste los
      // oder Pos1 spränge zur ersten Karte)
      e.preventDefault(); e.stopPropagation();
      const ziel = Math.min(seiten, Math.max(1, zu));
      if (ziel !== seite) blaettern(ziel);
    };
    // M363: Blättern von außerhalb der Karte (Fokus-Leiste, Wisch über die Seite)
    const onBefehl = (e: Event) => {
      const d = (e as CustomEvent<DokumentBefehl>).detail;
      if (d?.id !== id) return;
      if (d.was === 'vor' && seite < seiten) blaettern(seite + 1);
      else if (d.was === 'zurueck' && seite > 1) blaettern(seite - 1);
      else if ((d.was === 'gehe' || d.was === 'zeige') && d.zu) blaettern(d.zu);
      // M549: Die Seite ist vorher am Gerät gemerkt — eine eben erst aufgeklappte Seite kennt ihre Seitenzahl noch nicht
      // (blättern begrenzte sonst auf Seite 1); dann gilt die gemerkte Seite
      else if (d.was === 'aufschlagen' && d.zu && d.zu <= seiten && d.zu !== seite) blaettern(d.zu);
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener(DOKUMENT_BEFEHL, onBefehl);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener(DOKUMENT_BEFEHL, onBefehl); };
  }, [id, barRef, seite, seiten, blaettern]);
}

function SeitenLeiste({ id, seite, seiten, blaettern, pinModus, setPinModus, anzahlHier, onDownload, zuklappen }: {
  id: string; seite: number; seiten: number; blaettern: (zu: number) => void; pinModus: boolean; setPinModus: (f: (p: boolean) => boolean) => void;
  anzahlHier: number; onDownload: () => void; zuklappen?: () => void;
}) {
  const [eingabe, setEingabe] = useState('');
  const barRef = useRef<HTMLDivElement>(null);
  useBlaetterTasten(id, barRef, seite, seiten, blaettern);
  // M363: „Kommentar an eine Stelle" lässt sich auch von der Fokus-Leiste aus einschalten
  useEffect(() => {
    const onBefehl = (e: Event) => { const d = (e as CustomEvent<DokumentBefehl>).detail; if (d?.id === id && d.was === 'pin') setPinModus((p) => !p); };
    window.addEventListener(DOKUMENT_BEFEHL, onBefehl);
    return () => window.removeEventListener(DOKUMENT_BEFEHL, onBefehl);
  }, [id, setPinModus]);
  return (
    <div className="pdf-seite-bar nowheel" ref={barRef}>
      {/* M361: aria-disabled statt disabled — wird ein Knopf mit Tastatur-Fokus „disabled", verschluckt der Browser danach ALLE Tasten */}
      <button onClick={() => { if (seite > 1) blaettern(seite - 1); }} aria-disabled={seite <= 1} aria-label="Vorherige Seite" title="Vorherige Seite" data-taste="pdf-zurueck">‹</button>
      <input
        className="pdf-seite-nr" inputMode="numeric" aria-label="Seite" data-taste="pdf-seite-nr"
        value={eingabe || String(seite)}
        onFocus={() => setEingabe(String(seite))}
        onChange={(e) => setEingabe(e.target.value.replace(/[^0-9]/g, ''))}
        onBlur={() => { const z = parseInt(eingabe, 10); if (z) blaettern(z); setEingabe(''); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
      <span className="pdf-seite-von">/ {seiten}</span>
      <button onClick={() => { if (seite < seiten) blaettern(seite + 1); }} aria-disabled={seite >= seiten} aria-label="Nächste Seite" title="Nächste Seite" data-taste="pdf-vor">›</button>
      <span className="pdf-seite-luft" />
      <button className={pinModus ? 'on' : ''} onClick={() => setPinModus((p) => !p)} data-taste="pdf-kommentar"
        title={pinModus ? 'Abbrechen' : 'Kommentar an eine Stelle der Seite setzen – danach auf die Stelle tippen'} aria-pressed={pinModus} aria-label="Kommentar an Stelle">
        <IComment size={14} />{anzahlHier > 0 && <span className="pdf-kommentar-zahl" data-taste="pdf-seite-kommentare">{anzahlHier}</span>}
      </button>
      <button onClick={onDownload} title="Herunterladen" aria-label="Herunterladen"><IDownload size={13} /></button>
      {zuklappen && <button onClick={zuklappen} title="Zuklappen" aria-label="Zuklappen" data-taste="pdf-zuklappen"><IX size={13} /></button>}
    </div>
  );
}

function SeitenKommentare({ id, seite, blaettern }: { id: string; seite: number; blaettern: (zu: number) => void }) {
  // Stabile Referenz aus dem Store (ein neues Array je Aufruf ließe die Karte endlos neu rendern)
  const alleKommentare = useBoard((s) => selectActiveBoard(s).comments);
  const kommentare = (alleKommentare ?? []).filter((c) => c.nodeId === id);
  const aufDieserSeite = seitenKommentare(kommentare, id, seite);
  const anderSeiten = [...new Set(kommentare.filter((c) => c.seite != null && c.seite !== seite).map((c) => c.seite as number))].sort((a, b) => a - b);
  const ohneSeite = kommentare.filter((c) => c.seite == null);
  const [blasen, setBlasen] = useState(() => blasenAn());
  const setCommentOpen = useBoard((s) => s.setCommentOpen);
  const offenerThread = useBoard((s) => s.commentOpen);
  if (aufDieserSeite.length === 0 && anderSeiten.length === 0 && ohneSeite.length === 0) return null;
  return (
    <div className="pdf-kommentare nowheel" data-taste="pdf-kommentare">
      <div className="pdf-kommentare-kopf">
        <span>{aufDieserSeite.length === 0 ? 'Keine Kommentare auf dieser Seite' : `Kommentare auf Seite ${seite} (${aufDieserSeite.length})`}</span>
        <button className={blasen ? 'on' : ''} onClick={() => { blasenSetzen(!blasen); setBlasen(!blasen); }} aria-pressed={blasen}
          title="Textblasen neben den Pins auf der Seite ein- oder ausblenden" data-taste="pdf-blasen">Blasen</button>
      </div>
      {aufDieserSeite.map((c, i) => (
        <button key={c.id} className={`pdf-kommentar ${c.resolved ? 'resolved' : ''} ${offenerThread === c.id ? 'open' : ''}`}
          onClick={() => setCommentOpen(c.id)} title="Kommentar öffnen" data-taste="pdf-kommentar-eintrag">
          <span className="pdf-kommentar-nr">{c.resolved ? '✓' : i + 1}</span>
          <span className="pdf-kommentar-text"><b translate="no">{c.msgs[0]?.author}</b> <span translate="no">{c.msgs[0]?.text}</span>{c.msgs.length > 1 ? ` · ${c.msgs.length} Beiträge` : ''}</span>
        </button>
      ))}
      {anderSeiten.length > 0 && (
        <div className="pdf-kommentare-andere">
          Weitere auf Seite{anderSeiten.length > 1 ? 'n' : ''}{' '}
          {anderSeiten.map((n) => (
            <button key={n} onClick={() => blaettern(n)} title={`Zu Seite ${n} blättern`} data-taste="pdf-kommentar-seite">{n}</button>
          ))}
        </div>
      )}
      {ohneSeite.length > 0 && (
        <div className="pdf-kommentare-andere">
          {ohneSeite.length} an der Karte (ohne Seite){' '}
          <button onClick={() => setCommentOpen(ohneSeite[0].id)} title="Kommentar an der Karte öffnen">öffnen</button>
        </div>
      )}
    </div>
  );
}

/** Anzahl Kommentare der Karte auf dieser Seite — für den Zähler in der Leiste */
function useKommentareAufSeite(id: string, seite: number): number {
  const alle = useBoard((s) => selectActiveBoard(s).comments);
  return seitenKommentare(alle, id, seite).length;
}

/** Lage eines Seiten-Elements in der Karte melden: Versatz über die offsetParent-Kette bis zum Knoten */
function seitenLageMelden(id: string, el: HTMLElement, seite: number, seiten: number, breitePt: number, hoehePt: number, breitePx: number): void {
  const knoten = el.closest('.react-flow__node') as HTMLElement | null;
  if (!knoten || breitePx <= 0 || breitePt <= 0) return;
  let dx = 0; let dy = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== knoten) { dx += cur.offsetLeft; dy += cur.offsetTop; cur = cur.offsetParent as HTMLElement | null; }
  seiteMelden(id, { seite, seiten, dx, dy, k: breitePx / breitePt, breite: breitePt, hoehe: hoehePt });
}

/**
 * M335: Eine Seite der PDF in der Karte — aufgeklappt.
 *
 * Gerendert wird genau die aufgeschlagene Seite in Kartenbreite (scharf, s.
 * M242); beim Blättern wechselt nur die Seite, die Karte bleibt so hoch wie
 * eine Seite. Nach jedem Rendern meldet die Karte, wo die Seite in ihr liegt
 * (pdfSeiten.ts) — Zeichen- und Kommentar-Ebene legen die seitenbezogenen
 * Anmerkungen dann exakt darüber. 💬 setzt einen Kommentar an eine STELLE
 * der Seite: nächster Tipp auf die Seite öffnet die Blase dort.
 */
function PdfSeite({ id, dataUrl, zuklappen, onSeiten, onDownload }: {
  id: string; dataUrl: string; zuklappen?: () => void; onSeiten?: (n: number) => void; onDownload: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // M358: dort weiter, wo man zuletzt war (am Gerät gemerkt)
  const [seite, setSeite] = useState(() => letzteSeite(id));
  useEffect(() => { seiteMerken(id, seite); }, [id, seite]);
  const [seiten, setSeiten] = useState(1);
  const [masse, setMasse] = useState<{ breite: number; hoehe: number } | null>(null);
  const [breite, setBreite] = useState(300);
  const stufe = useMalStufe(ref);
  const [pinModus, setPinModus] = useState(false);
  const [failed, setFailed] = useState(false);
  const anzahlHier = useKommentareAufSeite(id, seite);

  // Kartenbreite verfolgen — entprellt, wie bei der Miniatur (M242)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let t: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const w = Math.round(el.clientWidth);
        if (w > 0) setBreite((alt) => (Math.abs(alt - w) > 6 ? w : alt));
      }, 150);
    });
    ro.observe(el);
    const w = Math.round(el.clientWidth);
    if (w > 0) setBreite(w);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, []);

  useEffect(() => {
    let weg = false;
    pdfSeiteMasse(dataUrl, seite).then((m) => {
      if (weg) return;
      setSeiten(m.seiten); setMasse({ breite: m.breite, hoehe: m.hoehe }); onSeiten?.(m.seiten);
      if (seite > m.seiten) setSeite(m.seiten);   // M358: gemerkte Seite gibt es nicht (mehr) — auf die letzte
      // M356: Textlage der Seite — darauf rastet der Textmarker ein (fehlt sie, wird nur begradigt)
      pdfSeiteText(dataUrl, seite).then((rects) => { if (!weg) seitenTextMelden(id, { seite, breite: m.breite, rects }); }).catch(() => {});
    }).catch(() => setFailed(true));
    return () => { weg = true; seitenTextMelden(id, null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataUrl, seite]);

  const melden = useCallback(() => {
    const canvas = ref.current;
    if (!canvas || !masse) return;
    seitenLageMelden(id, canvas, seite, seiten, masse.breite, masse.hoehe, canvas.clientWidth || breite);
  }, [id, seite, seiten, masse, breite]);

  useEffect(() => {
    if (!ref.current) return;
    let aktiv = true;
    const h = renderPdfPage(dataUrl, seite, ref.current, breite, true, stufe);
    // Ein abgebrochener Render (Blättern oder neue Breite kam dazwischen) ist kein Fehler
    h.promise.then(() => { if (aktiv) melden(); }).catch(() => { if (aktiv) setFailed(true); });
    return () => { aktiv = false; h.cancel(); };
  }, [dataUrl, seite, breite, stufe, melden]);
  // Beim Zuklappen/Abbauen: keine offene Seite mehr — Anmerkungen verschwinden, der Zähler bleibt
  useEffect(() => () => seiteMelden(id, null), [id]);
  // Kopfzeile oder Titel ändern die Lage der Seite in der Karte — nachmelden
  useEffect(() => {
    const knoten = ref.current?.closest('.react-flow__node');
    if (!knoten || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => melden());
    ro.observe(knoten);
    return () => ro.disconnect();
  }, [melden]);

  const blaettern = (zu: number) => { setSeite(Math.min(seiten, Math.max(1, zu))); setPinModus(false); };
  const aufSeiteTippen = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinModus || !masse || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * masse.breite;
    const py = ((e.clientY - r.top) / r.height) * masse.hoehe;
    setPinModus(false);
    useBoard.getState().setCommentOpen(`new:${id}`, { seite, px: Math.round(px * 10) / 10, py: Math.round(py * 10) / 10 });
  };

  if (failed) return <div className="file-nopreview">Diese PDF lässt sich nicht darstellen.</div>;
  return (
    <div className="pdf-seite-wrap nodrag" ref={wrapRef} data-taste="pdf-seite-wrap">
      <SeitenLeiste id={id} seite={seite} seiten={seiten} blaettern={blaettern} pinModus={pinModus} setPinModus={setPinModus}
        anzahlHier={anzahlHier} onDownload={onDownload} zuklappen={zuklappen} />
      {pinModus && <div className="pdf-pin-hinweis">Auf die Stelle tippen, zu der der Kommentar gehört</div>}
      <div className={`pdf-seite ${pinModus ? 'pin-modus' : ''}`} onClick={aufSeiteTippen} data-seite={seite} tabIndex={-1}>
        <canvas ref={ref} />
      </div>
      <SeitenKommentare id={id} seite={seite} blaettern={blaettern} />
    </div>
  );
}

/**
 * M337: Ein Word-Dokument als Seitenkarte — wie die PDF, nur gerendert aus
 * dem .docx selbst (docx-preview, im Browser). Alle Seiten werden einmal
 * aufgebaut, sichtbar ist genau eine; Seitenpunkte sind die CSS-Punkte (pt)
 * der Word-Seite, so dass Striche und Pins wie bei der PDF an der Stelle
 * bleiben. Ein Dokument ohne Seitenumbrüche ist eine lange Seite.
 */
function WordSeite({ id, quelle, zuklappen, onSeiten, onDownload }: {
  id: string; quelle: string; zuklappen?: () => void; onSeiten?: (n: number) => void; onDownload: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inhaltRef = useRef<HTMLDivElement>(null);
  const stilRef = useRef<HTMLDivElement>(null);
  // M358: dort weiter, wo man zuletzt war (am Gerät gemerkt)
  const [seite, setSeite] = useState(() => letzteSeite(id));
  useEffect(() => { seiteMerken(id, seite); }, [id, seite]);
  const [seiten, setSeiten] = useState(1);
  const [status, setStatus] = useState<'laedt' | 'fertig' | 'fehler'>('laedt');
  const [breite, setBreite] = useState(300);
  const [pinModus, setPinModus] = useState(false);
  const [masse, setMasse] = useState<{ breitePt: number; hoehePt: number; breitePx: number } | null>(null);
  const anzahlHier = useKommentareAufSeite(id, seite);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let t: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => { const w = Math.round(el.clientWidth); if (w > 0) setBreite((alt) => (Math.abs(alt - w) > 6 ? w : alt)); }, 60);
    });
    ro.observe(el);
    const w = Math.round(el.clientWidth);
    if (w > 0) setBreite(w);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, []);

  // Dokument einmal rendern (alle Abschnitte/Seiten), danach nur noch blättern
  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        const [{ renderAsync }, blob] = await Promise.all([import('docx-preview'), (await fetch(quelle)).blob()]);
        if (weg || !inhaltRef.current) return;
        inhaltRef.current.innerHTML = '';
        await renderAsync(blob, inhaltRef.current, stilRef.current ?? undefined, {
          inWrapper: false, breakPages: true, ignoreLastRenderedPageBreak: false, useBase64URL: true,
          renderHeaders: true, renderFooters: true, renderFootnotes: true, renderComments: false, className: 'docx',
          renderAltChunks: false,   // M388: eingebettetes HTML (altChunk) käme als Rahmen ohne Sandbox — mit Zugriff auf PixiNotes
        });
        if (inhaltRef.current) wordEntschaerfen(inhaltRef.current);
        if (weg) return;
        const abschnitte = inhaltRef.current.querySelectorAll<HTMLElement>('section.docx');
        setSeiten(Math.max(1, abschnitte.length)); onSeiten?.(Math.max(1, abschnitte.length));
        setSeite((alt) => Math.min(alt, Math.max(1, abschnitte.length)));   // M358: gemerkte Seite begrenzen
        setStatus('fertig');
      } catch (e) {
        console.warn('Word-Dokument lässt sich nicht darstellen:', e);
        if (!weg) setStatus('fehler');
      }
    })();
    return () => { weg = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quelle]);

  // Sichtbare Seite setzen, Maßstab an die Kartenbreite anpassen, Lage melden
  const auslegen = useCallback(() => {
    const inhalt = inhaltRef.current;
    if (!inhalt || status !== 'fertig') return;
    const abschnitte = [...inhalt.querySelectorAll<HTMLElement>('section.docx')];
    if (abschnitte.length === 0) return;
    const nr = Math.min(seite, abschnitte.length);
    abschnitte.forEach((a, i) => { a.style.display = i === nr - 1 ? '' : 'none'; });
    const akt = abschnitte[nr - 1];
    // Seitenbreite in CSS-Punkten (Word-Seitenmaß) — ohne Angabe A4
    const breitePt = parseFloat(akt.style.width) || 595.3;
    inhalt.style.transform = 'none';
    const roh = akt.offsetWidth || breitePt * (96 / 72);
    // Die Seite ist mindestens so hoch wie ihr Seitenmaß (min-height in pt) — auch wenn der
    // Browser den Abschnitt gerade erst aufbaut und noch zu klein meldet
    const minHoehePx = (parseFloat(akt.style.minHeight) || 0) * (96 / 72);
    const rohHoehe = Math.max(akt.offsetHeight || 0, minHoehePx) || breitePt * (96 / 72) * 1.414;
    const s = breite / roh;
    inhalt.style.transform = `scale(${s})`;
    inhalt.style.transformOrigin = '0 0';
    inhalt.style.width = `${roh}px`;
    if (wrapRef.current) {
      const seiteEl = wrapRef.current.querySelector<HTMLElement>('.pdf-seite');
      if (seiteEl) seiteEl.style.height = `${Math.round(rohHoehe * s)}px`;
    }
    const hoehePt = rohHoehe * (breitePt / roh);
    setMasse({ breitePt, hoehePt, breitePx: breite });
    const seiteEl = wrapRef.current?.querySelector<HTMLElement>('.pdf-seite');
    if (seiteEl) seitenLageMelden(id, seiteEl, nr, abschnitte.length, breitePt, hoehePt, breite);
  }, [id, seite, status, breite]);
  useEffect(() => {
    auslegen();
    // Zweiter Durchgang, sobald Layout und Schriften stehen — die erste Messung kann zu früh kommen
    const raf = requestAnimationFrame(() => requestAnimationFrame(auslegen));
    const schriften = typeof document !== 'undefined' && 'fonts' in document ? document.fonts.ready.then(() => auslegen()).catch(() => {}) : null;
    void schriften;
    return () => cancelAnimationFrame(raf);
  }, [auslegen]);
  useEffect(() => () => seiteMelden(id, null), [id]);
  useEffect(() => {
    const knoten = wrapRef.current?.closest('.react-flow__node');
    if (!knoten || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => auslegen());
    ro.observe(knoten);
    return () => ro.disconnect();
  }, [auslegen]);

  const blaettern = (zu: number) => { setSeite(Math.min(seiten, Math.max(1, zu))); setPinModus(false); };
  const aufSeiteTippen = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinModus || !masse) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * masse.breitePt;
    const py = ((e.clientY - r.top) / r.height) * masse.hoehePt;
    setPinModus(false);
    useBoard.getState().setCommentOpen(`new:${id}`, { seite, px: Math.round(px * 10) / 10, py: Math.round(py * 10) / 10 });
  };

  if (status === 'fehler') return <div className="file-nopreview">Dieses Word-Dokument lässt sich nicht darstellen – „Als Notiz übernehmen" (Auswahl → ⋯) holt den Text.</div>;
  return (
    <div className="pdf-seite-wrap nodrag" ref={wrapRef} data-taste="pdf-seite-wrap" data-art="word">
      <SeitenLeiste id={id} seite={seite} seiten={seiten} blaettern={blaettern} pinModus={pinModus} setPinModus={setPinModus}
        anzahlHier={anzahlHier} onDownload={onDownload} zuklappen={zuklappen} />
      {pinModus && <div className="pdf-pin-hinweis">Auf die Stelle tippen, zu der der Kommentar gehört</div>}
      <div className={`pdf-seite word-seite ${pinModus ? 'pin-modus' : ''}`} onClick={aufSeiteTippen} data-seite={seite} tabIndex={-1}>
        {status === 'laedt' && <div className="word-laedt">Dokument wird aufgebaut …</div>}
        <div ref={stilRef} className="word-stile" />
        <div ref={inhaltRef} className="word-inhalt" translate="no" />
      </div>
      <SeitenKommentare id={id} seite={seite} blaettern={blaettern} />
    </div>
  );
}

/**
 * Auszug aus einer Textdatei.
 *
 * Bewusst nur der Anfang: Eine 200-MB-Protokolldatei komplett in eine Karte zu
 * legen würde die Ansicht lahmlegen — und beantwortet die Frage „was steckt da
 * drin?" auch nicht besser als die ersten Zeilen. Die ganze Datei gibt es
 * weiterhin per Download.
 */
const AUSZUG_ZEICHEN = 4000;

function TextVorschau({ quelle }: { quelle: string }) {
  const [text, setText] = useState<string | null>(null);
  const [mehr, setMehr] = useState(false);

  useEffect(() => {
    let weg = false;
    void fetch(quelle)
      .then((r) => r.blob())
      .then((b) => b.slice(0, AUSZUG_ZEICHEN * 4).text())
      .then((t) => {
        if (weg) return;
        setText(t.slice(0, AUSZUG_ZEICHEN));
        setMehr(t.length > AUSZUG_ZEICHEN);
      })
      .catch(() => { if (!weg) setText(null); });
    return () => { weg = true; };
  }, [quelle]);

  if (text === null) return null;
  return (
    <div className="file-text nodrag">
      <pre translate="no">{text}</pre>
      {mehr && <div className="file-text-mehr">… weiter geht es in der Datei selbst (Download)</div>}
    </div>
  );
}
