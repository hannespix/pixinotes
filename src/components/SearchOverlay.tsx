import { qrZeigen } from '../lib/qr';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import uFuzzy from '@leeoniya/ufuzzy';
import { mutedHistory, useBoard } from '../store';
import { makeKanban, makeNote } from '../lib/nodes';
import { nodeToText } from '../lib/serialize';
import { vorWann, zeitLang, zeitVon } from '../lib/kartenZeit';
import { collectAllTags } from '../lib/links';
import { askBrain, brainSearch, type BrainHit } from '../lib/brain';
import { aiReady } from '../lib/ai';
import { bildText } from '../lib/textInBildern';

// Fuzzy + Multi-Token: Tippfehler-tolerant (1 Fehler pro Wort), Wörter in
// beliebiger Reihenfolge, Umlaute korrekt (Unicode-Preset für Deutsch).
const uf = new uFuzzy({
  unicode: true,
  interSplit: "[^\\p{L}\\d']+",
  intraSplit: '\\p{Ll}\\p{Lu}',
  intraBound: '\\p{L}\\d|\\d\\p{L}|\\p{Ll}\\p{Lu}',
  intraChars: "[\\p{L}\\d']",
  intraContr: "'\\p{L}{1,2}\\b",
  intraMode: 1,
  intraIns: 1,
});

import type { AppNode } from '../types';
import type { BoardDoc } from '../store';
import { t, zahlWort } from '../lib/sprache';
import { sicherungEinspielenOeffnen } from '../lib/sicherungTakt';
import { appInstallieren } from '../lib/appInstallieren';

import { IFolder, INetz, IChevronR } from './Icons';
import { KartenSymbol } from './KartenSymbol';
import { EINGANG_ID, eingangOeffnen, marke, ohneEingang } from '../lib/eingang';
import { nurBoardSetzen } from '../lib/nurBoard';
import { fensterDarueber } from '../lib/overlay';
import { falte, falteMitStellen, fundstellen } from '../lib/suchFalten';
import { suchVorab } from '../lib/suchVorab';
import { enthaeltAlle, RANG, schlagwortPasst, titelRang } from '../lib/suchRang';
import { DOK, dokumentSucheAn, dokumentText, useDokumentSucheAn, useDokumentTexteStand, type DokumentText } from '../lib/dokumentSucheStand';
import { DOKUMENT_BEFEHL, pdfAufklappen, seiteMerken } from '../lib/pdfSeiten';
interface Hit {
  /** M617: wie gut er passt (lib/suchRang.ts) */
  rang: number;
  boardId: string;
  boardName: string;
  node: AppNode;
  title: string;
  snippet: string;
  /** M452: Der Treffer steht im erkannten Text des Bildes, nicht in Name oder Titel */
  imBild?: boolean;
  /** M453: letzte inhaltliche Änderung (fehlt = unbekannt) */
  zeit?: number;
  /** M534: Karte oder Board ist archiviert */
  archiviert?: boolean;
  /** M549: Der Treffer steht im Inhalt des Dokuments (PDF, Word, Text-Datei) — auf dieser Seite (fehlt = ohne Seiten) */
  imDokument?: boolean;
  seite?: number;
  /** M549: PDF ohne Textebene — ihr Inhalt ist nicht durchsuchbar */
  gescannt?: boolean;
}

/** M534: Fundstellen der Suchwörter markieren — auch gefaltet („ubersicht" markiert „Übersicht") */
function Markiert({ text, worte }: { text: string; worte: string[] }) {
  const teile: ReactNode[] = [];
  let ab = 0;
  for (const [von, bis] of fundstellen(text, worte)) {
    if (von > ab) teile.push(text.slice(ab, von));
    teile.push(<mark key={von} className="such-treffer">{text.slice(von, bis)}</mark>);
    ab = bis;
  }
  teile.push(text.slice(ab));
  return <>{teile}</>;
}

/** M534: Mehrere Texte gefaltet durchsuchen — Wörter in beliebiger Folge, ein Tippfehler je Wort; sonst Teiltext */
function suchIn(heu: string[], q: string): number[] {
  const fq = falte(q);
  const r = uf.search(heu, fq, 1, 1000);
  let idx: number[] = [];
  if (r) {
    const [idxs, info, order] = r;
    if (idxs && info && order) idx = order.map((k) => info.idx[k]);
    else if (idxs) idx = [...idxs];
  }
  return idx.length ? idx : heu.map((h, k) => (h.includes(fq) ? k : -1)).filter((k) => k >= 0);
}

const ersteZeile = (text: string): string => text.split('\n').find((l) => l.trim()) ?? '';

/** M549: gefalteter Gesamttext eines Dokuments — einmal je Text, nicht je Öffnen der Suche */
function dokFalt(id: string, d: DokumentText): string {
  let f = DOK.falt.get(id);
  if (f === undefined) { f = falte(d.seiten.join('\n')); DOK.falt.set(id, f); }
  return f;
}
const seitenFaltMerker = new WeakMap<DokumentText, string[]>();

/**
 * M549: Wo im Dokument steht der Treffer? Erst die Seite, auf der alle Wörter stehen (wie die Suche selbst: Folge
 * egal, ein Tippfehler je Wort), sonst die erste mit einem der Wörter; darin die erste Fundstelle — gefaltet gesucht,
 * im Original angesetzt (für den Ausschnitt).
 */
function dokFund(d: DokumentText, q: string, worte: string[]): { k: number; at: number } {
  let falt = seitenFaltMerker.get(d);
  if (!falt) { falt = d.seiten.map(falte); seitenFaltMerker.set(d, falt); }
  let k = suchIn(falt, q)[0] ?? -1;
  if (k < 0) k = falt.findIndex((f) => worte.some((w) => f.includes(w)));
  for (let i = 0; k < 0 && i < worte.length; i++) k = suchIn(falt, worte[i])[0] ?? -1;
  if (k < 0) k = 0;
  const g = falteMitStellen(d.seiten[k] ?? '');
  let pos = -1;
  for (const w of worte) { pos = g.t.indexOf(w); if (pos >= 0) break; }
  if (pos < 0) {
    // Tippfehler: die Stelle, die uFuzzy erkannt hat
    for (const nadel of [falte(q), ...worte]) {
      const r = uf.search([g.t], nadel, 1, 1000);
      const ab = r?.[1]?.ranges?.[0]?.[0];
      if (typeof ab === 'number') { pos = ab; break; }
    }
  }
  return { k, at: pos > 0 ? g.stelle[pos] : 0 };
}

/** Spotlight-Suche (Strg/Cmd+K) über alle Boards — Treffer anklicken fliegt zur Karte. */
/**
 * M216: Die Suche kann jetzt auch HANDELN, nicht nur finden.
 *
 * Bisher war Strg+K reines Nachschlagen — wer ein Modul anlegen oder die
 * Ansicht wechseln wollte, musste den passenden Knopf suchen. Die Befehle
 * stehen als eigener Block ÜBER den Treffern und tauchen nur auf, wenn die
 * Eingabe zu ihnen passt; ohne Eingabe bleibt die Suche, was sie war.
 */
interface Command {
  label: string;
  hint: string;
  /** Zusätzliche Suchwörter, unter denen der Befehl gefunden wird */
  alias: string;
  run: () => void;
}

function buildCommands(): Command[] {
  const st = () => useBoard.getState();
  const center = () => ({ x: 160, y: 160 });
  const add = (make: () => AppNode, was: string) => () => {
    const s = st();
    s.pushHistory();
    const node = make();
    mutedHistory(() => s.addNode(node));
    s.focusNode(s.activeId, node.id);
    s.showToast(`${was} angelegt.`);
  };
  return [
    { label: '＋ Notiz', hint: 'Neue Notiz auf diesem Board', alias: 'note text zettel',
      run: add(() => makeNote(center()), 'Notiz') },
    { label: '＋ Kanban', hint: 'Neues Kanban-Board', alias: 'ticket spalten board',
      run: add(() => makeKanban(center()), 'Kanban') },
    // M379: Vorlagen sind auch über Strg+K zu finden — unter dem Namen jeder Vorlage
    { label: 'Board aus Vorlage', hint: 'Besprechung, Rückblick, Projektplan, Brainstorming …', alias: 'vorlage template neues board besprechung meeting retro rückblick projektplan brainstorming workshop swot entscheidung',
      run: () => window.dispatchEvent(new CustomEvent('pixinotes:vorlagen', { detail: {} })) },
    // M385: Einladungslink als QR-Code einblenden
    { label: 'QR-Code zum Mitmachen', hint: 'Einladungslink groß einblenden – das Publikum scannt ihn', alias: 'qr code scannen publikum audience mitmachen teilnehmen einladen abstimmung workshop join',
      // M391: Gibt es noch keinen Link, geht gleich der Dialog auf, der ihn anlegt (vorher: ein Hinweis, wo er zu finden wäre)
      run: () => { if (!qrZeigen()) { window.dispatchEvent(new CustomEvent('pixinotes:freigabe-oeffnen', { detail: {} })); st().showToast('Dieses Board hat noch keinen Einladungslink – hier legst du ihn an.', false, 5000); } } },
    { label: 'Gemeinsam bearbeiten', hint: 'Andere per Link einladen – live im selben Board', alias: 'einladen teilen team gruppe gruppenarbeit zusammenarbeit freigeben freigabe share invite collaborate live link gast gäste',
      run: () => window.dispatchEvent(new CustomEvent('pixinotes:freigabe-oeffnen', { detail: {} })) },
    { label: 'Zur Übersicht', hint: 'Alle Bereiche, Projekte und Boards', alias: 'home start mission',
      run: () => { st().setOverviewMode('hierarchie'); st().setTasksOpen(false); st().setView('overview'); } },   // M523: wie der Knopf — nicht ins zuletzt gezeigte Netz
    { label: 'Netz-Ansicht', hint: 'Boards als Graph', alias: 'graph netz verbindungen',
      run: () => { st().setOverviewMode('netz'); st().setView('overview'); } },
    { label: 'Aufgaben-Zentrale', hint: 'Alle offenen Aufgaben aller Boards', alias: 'tasks todo fristen',
      run: () => st().setTasksOpen(true) },
    // M444: Lage des aktiven Boards als neue Notiz (Dock legt sie neben den sichtbaren Ausschnitt)
    { label: 'Board-Briefing', hint: 'Lage des Boards: Fristen, Entscheidungen, Inhalte, Risiken', alias: 'briefing lage zusammenfassung überblick ueberblick fristen überfällig was ist wichtig heute status summary',
      run: () => { st().setView('board'); setTimeout(() => window.dispatchEvent(new CustomEvent('pixinotes:board-briefing')), 120); } },
    { label: '▶ Präsentieren', hint: 'Karten als Folien zeigen', alias: 'presenter folien vortrag',
      run: () => st().setPresenting(true) },
    // M510: nur das Board zeigen – Leisten, Menüs, Rahmen und Anfasser weg (Alt+B, Esc holt sie zurück)
    { label: 'Oberfläche ausblenden', hint: 'Nur das Board zeigen – zum Teilen des Bildschirms; Esc holt sie zurück', alias: 'nur board ui ausblenden menüs leisten verstecken bildschirm teilen übertragen sharing screen clean sauber vollbild zen',
      run: () => { st().setView('board'); st().setFocusCard(null); nurBoardSetzen(true); } },
    // M408: das Archiv per Suche ein- und ausblenden
    { label: st().showArchived ? 'Archiv ausblenden' : 'Archiv einblenden', hint: 'Archivierte Karten und Boards zeigen oder verbergen', alias: 'archiv archiviert archive wiederfinden verschwunden weg restore',
      run: () => st().setShowArchived(!st().showArchived) },
    // M478: was von außen kam und noch einsortiert werden will
    { label: 'Eingang', hint: 'Aus Browser, Teilen und Outlook – einsortieren', alias: 'eingang inbox ablage schnellablage später geteilt erweiterung browser sortieren einsortieren',
      run: () => eingangOeffnen() },
    // M466: Mails aus Microsoft 365 aufs Board holen (Fenster wird erst jetzt geladen)
    { label: 'Outlook', hint: 'Mails aus Microsoft 365 als E-Mail-Karte aufs Board holen', alias: 'outlook mail mails e-mail email postfach posteingang inbox microsoft 365 exchange graph',
      run: () => window.dispatchEvent(new CustomEvent('pixinotes:outlook')) },
    // M449: frühere Stände des offenen Boards
    { label: 'Versionen', hint: 'Frühere Stände dieses Boards ansehen und wiederherstellen', alias: 'version versionen verlauf history zeitreise früher gestern stand wiederherstellen zurückholen backup sicherung snapshot',
      run: () => window.dispatchEvent(new CustomEvent('pixinotes:versionen', { detail: { boardId: st().activeId } })) },
    // M476: Sicherung — alles in eine Datei, dieses Board, oder eine Sicherung einspielen (Code lädt erst jetzt)
    { label: 'Alles sichern', hint: 'Alle Boards mit Anhängen als eine Datei (ohne KI-Schlüssel)', alias: 'sicherung sichern backup alles export datei herunterladen speichern umzug',
      run: () => { void import('../lib/sicherung').then((m) => m.allesSichern()); } },
    { label: 'Sicherung dieses Boards', hint: 'Das offene Board mit Anhängen als Datei herunterladen', alias: 'sicherung sichern backup board datei herunterladen export',
      run: () => { void import('../lib/sicherung').then((m) => m.boardSichern(st().activeId)); } },
    { label: 'Sicherung einspielen', hint: 'Eine .pixinotes-Datei als Kopie hinzufügen oder Vorhandenes ersetzen', alias: 'sicherung einspielen backup laden wiederherstellen import datei restore',
      run: () => sicherungEinspielenOeffnen() },
    // M516: Installieren — Dialog des Browsers, sonst Diagnose mit Anleitung
    { label: 'Als App installieren', hint: 'Eigenes Fenster, offline, im Startmenü – oder sehen, warum der Browser es nicht anbietet', alias: 'app installieren install pwa startmenü startmenu taskleiste dock desktop home-bildschirm homescreen offline fenster verknüpfung shortcut',
      run: () => { void appInstallieren(); } },
    { label: 'Einstellungen', hint: 'Aussehen, Board, Sync, KI, Sicherung', alias: 'settings optionen ki sync dunkel hell dark light aussehen design farbe schrift sprache language',
      run: () => st().setSettingsOpen(true) },
    { label: 'Hilfe', hint: 'Anleitung zu allen Funktionen', alias: 'help anleitung',
      run: () => st().setHelpOpen(true, 'start') },
  ];
}

/** M617: eine Zeile der Liste — gleich gebaut für alle Arten, damit ↑/↓, Enter, Zeiger und Vorlese-Programm dasselbe meinen */
type Zeile =
  | { art: 'board'; id: string; b: BoardDoc }
  | { art: 'befehl'; id: string; c: Command }
  | { art: 'karte'; id: string; h: Hit }
  | { art: 'sinn'; id: string; s: BrainHit };
interface Abschnitt { kopf: string; ordnung: number; zeilen: Zeile[] }
const zeilenId = (z: Zeile): string => `such-${z.id.replace(/[^\w-]+/g, '_')}`;

function TrefferZeile({ z, worte }: { z: Zeile; worte: string[] }) {
  if (z.art === 'befehl') return (
    <>
      <span className="hit-icon"><IChevronR size={15} /></span>
      <span className="hit-main"><span className="hit-title">{z.c.label}</span><span className="hit-snippet">{z.c.hint}</span></span>
    </>
  );
  if (z.art === 'board') return (
    <>
      <span className="hit-icon"><IFolder size={15} /></span>
      <span className="hit-main">
        <span className="hit-title" translate="no"><Markiert text={z.b.name} worte={worte} /></span>
        <span className="hit-snippet">
          {z.b.archived && <span className="hit-archiviert">archiviert</span>}
          {`${zahlWort(z.b.nodes.length, 'Karte', 'Karten')} · Board öffnen`}
        </span>
      </span>
    </>
  );
  if (z.art === 'sinn') return (
    <>
      <span className="hit-icon"><INetz size={15} /></span>
      <span className="hit-main">
        <span className="hit-title" translate={z.s.title ? 'no' : undefined}>{z.s.title || '(ohne Titel)'}</span>
        <span className="hit-snippet">inhaltlich verwandt · {Math.round(z.s.score * 100)} %</span>
      </span>
      <span className="hit-board" translate="no">{z.s.boardName}</span>
    </>
  );
  const h = z.h;
  // M617: beginnt der Ausschnitt mit dem Titel, steht der nicht noch einmal darunter
  const auszug = h.title && h.snippet.startsWith(h.title) ? h.snippet.slice(h.title.length).trim() : h.snippet;
  return (
    <>
      <span className="hit-icon"><KartenSymbol art={h.node.type} size={15} /></span>
      <span className="hit-main">
        <span className="hit-title" translate={h.title ? 'no' : undefined}>{h.title ? <Markiert text={h.title} worte={worte} /> : '(ohne Titel)'}</span>
        <span className="hit-snippet">
          {h.archiviert && <span className="hit-archiviert">archiviert</span>}
          {h.imBild && <span className="hit-im-bild">Treffer im Bild</span>}
          {h.imDokument && <span className="hit-im-bild" data-taste="treffer-im-dokument">{h.seite ? `Seite ${h.seite}` : 'Im Dokument'}</span>}
          {h.gescannt && <span className="hit-archiviert" title="Diese PDF hat keine Textebene (vermutlich gescannt) – ihr Inhalt ist nicht durchsuchbar">gescannt, kein Text</span>}
          <span translate="no"><Markiert text={auszug} worte={worte} /></span>
        </span>
      </span>
      {h.zeit !== undefined && <span className="hit-alter" title={`Zuletzt geändert: ${zeitLang(h.zeit)}`}>{vorWann(h.zeit)}</span>}
      <span className="hit-board" translate="no">{h.boardName}</span>
    </>
  );
}

export function SearchOverlay() {
  const boards = useBoard((s) => s.boards);
  const focusNode = useBoard((s) => s.focusNode);
  const openBoard = useBoard((s) => s.openBoard);
  const setView = useBoard((s) => s.setView);
  const open = useBoard((s) => s.searchOpen);
  const setOpen = useBoard((s) => s.setSearchOpen);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  // M453: Treffer nach „zuletzt geändert" ordnen statt nach Relevanz; ohne Eingabe: die zuletzt geänderten Karten
  const [nachZeit, setNachZeit] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // M549: Inhalte von Dokumenten — liegen nach dem ersten Öffnen im Arbeitsspeicher; neue Texte ziehen sofort nach
  const dokAn = useDokumentSucheAn();
  const dokStand = useDokumentTexteStand();
  useEffect(() => {
    if (open && dokAn && !DOK.geladen) void import('../lib/dokumentSuche').then((m) => m.dokumentTexteLaden()).catch(() => {});
  }, [open, dokAn]);

  // M616: beim Einhängen hören, nicht erst nach dem Zeichnen — nachgeladen verpasste das Fenster sonst ein schnelles Esc
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useBoard.getState().searchOpen);
        setQuery('');
        setCursor(0);
      } else if (e.key === 'Escape') {
        // M523: nur die Suche selbst — liegt ein Fenster darüber (Einstellungen, Hilfe), gehört Esc ihm
        if (fensterDarueber(document.querySelector('.search-backdrop'), e)) return;
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useLayoutEffect(() => {
    if (!open) return;
    // Fokus hart erzwingen — auch wenn gerade ein anderes Eingabefeld fokussiert war
    // M617: und was bis dahin getippt wurde, ins Feld holen (lib/suchVorab.ts)
    const grab = () => { inputRef.current?.focus(); const t = suchVorab.text; if (t) { suchVorab.text = ''; setQuery((q) => q + t); } };
    grab();
    const raf = requestAnimationFrame(grab);
    const t = setTimeout(() => { grab(); suchVorab.da = true; }, 80);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [open]);

  // Index: jede Karte als durchsuchbarer Text (inkl. Board-Name).
  // Nur bei geöffneter Suche bauen — sonst liefe das bei jedem Tastendruck
  // in irgendeiner Karte über alle Boards (Audit PERF-1).
  const entries = useMemo(() => {
    const list: { boardId: string; boardName: string; node: AppNode; text: string; ocr: string; falt: string; eigen: number; umfeld: number; archiviert: boolean; dok?: DokumentText }[] = [];
    if (!open) return list;
    for (const b of boards) {
      for (const n of b.nodes) {
        // M452: Bild-Karten tragen den Text, den die Erkennung im Bild gefunden hat — er zählt mit
        const ocr = bildText(n);
        const text = ocr ? `${nodeToText(n)}\n${ocr}` : nodeToText(n);
        // M549: … Datei-Karten den Inhalt ihres Dokuments (PDF-Textebene, Word, Text) — eigener Teil, damit der
        // Treffer sagen kann, dass er aus dem Inhalt kommt und von welcher Seite
        const dok = n.type === 'file' ? dokumentText(n) : undefined;
        const inhalt = dok?.seiten.length ? ` ${dokFalt(n.id, dok)}` : '';
        // M534: gefaltet durchsucht (Umlaute, ß) — einmal je Öffnen, nicht je Tastendruck
        // M617: `eigen` = Länge des Karten-Texts darin, `umfeld` = Ende des Board-Namens (danach der Inhalt des Dokuments)
        const eigenText = falte(text); const kern = falte(`${text} ${b.name}`);
        if (text.trim()) list.push({ boardId: b.id, boardName: b.name, node: n, text, ocr, falt: kern + inhalt, eigen: eigenText.length, umfeld: kern.length, archiviert: !!(b.archived || n.archived), dok });
      }
    }
    return list;
    // dokStand: ein Dokument ist fertig ausgelesen (oder die Einstellung umgeschaltet) — Index neu
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boards, open, dokStand, dokAn]);

  const hits = useMemo<Hit[]>(() => {
    const q = query.trim();
    // M453: ohne Eingabe, aber nach Zeit sortiert — die zuletzt geänderten Karten aller Boards
    if (!q && nachZeit) {
      return entries
        .map((e) => ({ e, z: zeitVon(e.node) }))
        .filter((x): x is { e: typeof entries[number]; z: number } => x.z !== undefined)
        .sort((a, b) => b.z - a.z)
        .slice(0, 15)
        .map(({ e, z }) => {
          const zeilen = e.text.split('\n').map((l) => l.trim()).filter(Boolean);
          return { rang: RANG.text, boardId: e.boardId, boardName: e.boardName, node: e.node, title: (zeilen[0] ?? '').slice(0, 70), snippet: zeilen.slice(1).join(' ').slice(0, 100), zeit: z };
        });
    }
    if (!q) return [];
    // uFuzzy: outOfOrder=1 → Multi-Token in beliebiger Reihenfolge; M534: auf dem gefalteten Text (Umlaute, ß);
    // Sicherheitsnetz: simple Teilstring-Suche, falls fuzzy nichts liefert
    let resultIdxs = suchIn(entries.map((e) => e.falt), q);
    // M617: nach der Stelle, an der es passt — Name vor Fließtext vor Board-Name vor ähnlicher Schreibweise; innerhalb bleibt die Relevanz
    const raenge = new Map(resultIdxs.map((i) => {
      const e = entries[i];
      return [i, titelRang(ersteZeile(e.text), q)
        ?? (enthaeltAlle(e.falt.slice(0, e.eigen), q) || (e.falt.length > e.umfeld && enthaeltAlle(e.falt.slice(e.umfeld), q)) ? RANG.text : enthaeltAlle(e.falt, q) ? RANG.umfeld : RANG.aehnlich)];
    }));
    if (!nachZeit) resultIdxs = [...resultIdxs].sort((a, b) => (raenge.get(a) ?? 9) - (raenge.get(b) ?? 9));

    // M453: nach Zeit — neueste zuerst, Karten ohne bekannte Änderung ans Ende (Relevanz bleibt die zweite Ordnung)
    if (nachZeit) {
      const rang = new Map(resultIdxs.map((i, r) => [i, r]));
      resultIdxs = [...resultIdxs].sort((a, b) => ((zeitVon(entries[b].node) ?? -1) - (zeitVon(entries[a].node) ?? -1)) || ((rang.get(a) ?? 0) - (rang.get(b) ?? 0)));
    }
    const worte = q.split(/\s+/).filter(Boolean).map(falte);
    return resultIdxs.slice(0, 15).map((i) => {
      const e = entries[i];
      const firstLine = ersteZeile(e.text);
      const rang = raenge.get(i) ?? RANG.aehnlich;
      // M452: Steht keines der Suchwörter in Name/Titel/Board, kam der Treffer aus dem Bild — dann zeigt
      // der Ausschnitt die Stelle im erkannten Text und die Zeile sagt es dazu
      const basis = falte(`${e.ocr ? e.text.slice(0, e.text.length - e.ocr.length) : e.text} ${e.boardName}`);
      const imBild = !!e.ocr && !worte.some((w) => basis.includes(w));
      // M549: … ebenso aus dem Inhalt des Dokuments: Ausschnitt von der Seite, auf der es steht
      const imDokument = !!e.dok?.seiten.length && !worte.some((w) => basis.includes(w) || (!!e.ocr && falte(e.ocr).includes(w)));
      if (imDokument && e.dok) {
        const { k, at } = dokFund(e.dok, q, worte);
        const seite = e.dok.seiten[k] ?? '';
        const start = Math.max(0, at - 30);
        return {
          rang,
          boardId: e.boardId,
          boardName: e.boardName,
          node: e.node,
          title: firstLine.slice(0, 70),
          snippet: (start > 0 ? '…' : '') + seite.slice(start, at + 70).replace(/\s+/g, ' '),
          imDokument: true,
          seite: e.dok.nummern ? k + 1 : undefined,
          zeit: zeitVon(e.node),
          archiviert: e.archiviert,
        };
      }
      const quelle = imBild ? e.ocr : e.text;
      // M534: Ausschnitt um die erste Fundstelle — gefaltet gesucht, im Original angesetzt
      const gefaltet = falteMitStellen(quelle);
      const pos = gefaltet.t.indexOf(worte[0] ?? '');
      const at = pos > 0 ? gefaltet.stelle[pos] : 0;
      const start = Math.max(0, at - 30);
      return {
        rang,
        boardId: e.boardId,
        boardName: e.boardName,
        node: e.node,
        title: firstLine.slice(0, 70),
        snippet: (start > 0 ? '…' : '') + quelle.slice(start, at + 70).replace(/\n/g, ' '),
        imBild,
        zeit: zeitVon(e.node),
        archiviert: e.archiviert,
        gescannt: !!e.dok?.gescannt,
      };
    });
  }, [query, entries, nachZeit]);

  // M549: Gescannte PDFs ohne Textebene — ihr Inhalt ist nicht durchsuchbar; das sagt die Suche, statt still nichts zu finden
  const gescannte = useMemo(() => (dokumentSucheAn() ? entries.filter((e) => e.dok?.gescannt) : []), [entries]);

  const jump = (hit: Hit) => {
    setOpen(false);
    // M478: Eine Karte im Eingang liegt auf keinem Board — die Eingangs-Liste öffnet sich bei ihrem Eintrag
    if (hit.boardId === EINGANG_ID) { eingangOeffnen(marke(hit.node)?.gruppe ?? hit.node.id); return; }
    // M549: Treffer im Inhalt eines PDF- oder Word-Dokuments — die Karte aufgeklappt auf dieser Seite öffnen. Seite und
    // „aufgeklappt" sind Geräte-Ansicht (wie ein Klick auf „Aufklappen"); eine schon offene Karte blättert dorthin.
    const seite = hit.seite;
    const id = hit.node.id;
    if (seite) { pdfAufklappen(id, true); seiteMerken(id, seite); }
    focusNode(hit.boardId, id);
    if (seite) {
      const befehl = () => window.dispatchEvent(new CustomEvent(DOKUMENT_BEFEHL, { detail: { id, was: 'aufschlagen', zu: seite } }));
      window.setTimeout(befehl, 60);
      window.setTimeout(befehl, 700);
    }
  };

  // M204: Suche nach BEDEUTUNG — läuft entprellt neben der Fuzzy-Suche her,
  // sobald das Gehirn (Einstellungen → Suche) eingeschaltet ist
  const brainOn = useBoard((s) => s.brain.on);
  const [semHits, setSemHits] = useState<BrainHit[]>([]);
  useEffect(() => {
    const q = query.trim();
    if (!open || !brainOn || q.length < 3 || q === '#') { setSemHits([]); return; }
    let stale = false;
    const t = setTimeout(() => {
      brainSearch(q, 6)
        .then((r) => { if (!stale) setSemHits(r); })
        .catch(() => { if (!stale) setSemHits([]); });
    }, 350);
    return () => { stale = true; clearTimeout(t); };
  }, [query, open, brainOn]);
  // Doppelte raus: Was die Fuzzy-Suche schon zeigt, braucht der 🧠-Block nicht
  const semOnly = semHits.filter((h) => !hits.some((x) => x.boardId === h.boardId && x.node.id === h.nodeId));

  // M206: „Frag dein Gehirn" — Antwort aus den EIGENEN Karten, mit Quellen
  const ai = useBoard((s) => s.ai);
  const canAsk = brainOn && aiReady(ai);
  const [answer, setAnswer] = useState<{ text: string; sources: BrainHit[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const frageLauf = useRef(0);
  const queryRef = useRef(query);
  queryRef.current = query;
  const ask = async () => {
    const q = query.trim();
    if (!q || asking) return;
    setAsking(true);
    setAnswer(null);
    const lauf = ++frageLauf.current;
    try {
      const res = await askBrain(q);
      // M388: Wurde inzwischen weitergetippt oder neu gefragt, gehört die Antwort zu einer alten Frage
      if (lauf !== frageLauf.current || queryRef.current.trim() !== q) return;
      setAnswer({
        text: res.answer || 'Dazu steht nichts in deinen Karten.',
        sources: res.sources,
      });
    } catch (e) {
      if (lauf === frageLauf.current) setAnswer({ text: `Antwort fehlgeschlagen: ${(e as Error).message}`, sources: [] });
    } finally {
      if (lauf === frageLauf.current) setAsking(false);
    }
  };
  // Frage-Ergebnis verwerfen, sobald weitergetippt wird
  useEffect(() => { setAnswer(null); }, [query]);

  // M216: passende Befehle zur Eingabe (nur bei Eingabe, nie im Weg)
  const commands = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    // M381: auch englisch; M534: umlaut- und tippfehlertolerant wie die Karten
    // M617: Name vor Schlagwort; die Beschreibung („… und Projekte") und ähnliche Schreibweisen nur, wenn sonst kein Befehl passt
    const liste = buildCommands();
    const mit = liste.flatMap((c) => {
      const rang = Math.min(titelRang(c.label, q) ?? 9, titelRang(t(c.label), q) ?? 9, schlagwortPasst(`${c.alias} ${t(c.alias)}`, q) ? RANG.schlagwort : 9);
      return rang < 9 ? [{ c, rang }] : [];
    });
    if (!mit.length) {
      mit.push(...suchIn(liste.map((c) => falte(`${c.label} ${c.hint} ${c.alias} ${t(c.label)} ${t(c.hint)} ${t(c.alias)}`)), q).map((k) => ({ c: liste[k], rang: RANG.aehnlich as number })));
    }
    return mit.sort((x, y) => x.rang - y.rang).slice(0, 4);
  }, [query]);

  // M312: Das Suchfeld im Baum öffnet diese Suche — also muss sie auch Boards
  // nach Namen finden, nicht nur Karten (vorher filterte der Baum selbst).
  const boardHits = useMemo(() => {
    const q = query.trim();
    if (!q || q === '#') return [];
    // M534: umlaut- und tippfehlertolerant; archivierte Boards bleiben auffindbar (mit Marke), stehen aber hinten
    const liste = ohneEingang(boards);
    return suchIn(liste.map((b) => falte(b.name)), q).map((k) => ({ b: liste[k], rang: titelRang(liste[k].name, q) ?? RANG.aehnlich }))
      .sort((x, y) => Number(!!x.b.archived) - Number(!!y.b.archived) || x.rang - y.rang).slice(0, 5);
  }, [query, boards]);

  /**
   * M617: EINE Liste über alle Arten. Die Abschnitte stehen nach ihrem besten Treffer; erst alles, dessen Name passt,
   * dann Befehle über ein Schlagwort, dann der Fließtext. ↑/↓ gehen durch alle Zeilen, die erste ist vorgewählt.
   */
  const abschnitte = useMemo(() => {
    const zeit = nachZeit;   // „Zuletzt geändert zuerst": die Karten in ihrer Zeit-Folge, am Stück und zuerst
    const teile: Abschnitt[] = [];
    const dazu = (kopf: string, rang: number, art: number, zeilen: Zeile[]) => { if (zeilen.length) teile.push({ kopf, ordnung: rang * 10 + art, zeilen }); };
    const beste = (l: { rang: number }[]) => l[0]?.rang ?? 9;
    // Ähnliche Schreibweisen helfen beim Vertippen; steht das Gesuchte oft genug wörtlich da, sind sie nur Rauschen („reise" → „Versionen")
    const woertlich = [...boardHits, ...commands, ...hits].filter((x) => x.rang < RANG.umfeld).length;
    const ende = woertlich >= 3 ? RANG.umfeld : RANG.aehnlich;
    for (const [von, bis] of [[0, RANG.titel], [RANG.schlagwort, ende]]) {
      const drin = <T extends { rang: number }>(l: T[]) => l.filter((x) => x.rang >= von && x.rang <= bis);
      const bo = drin(boardHits); const be = drin(commands); const ka = zeit ? [] : drin(hits);
      dazu('Boards', beste(bo), 0, bo.map(({ b }) => ({ art: 'board', id: `b-${b.id}`, b })));
      dazu('Befehle', beste(be), 1, be.map(({ c }) => ({ art: 'befehl', id: `c-${c.label}`, c })));
      dazu(von && !zeit && hits.some((h) => h.rang <= RANG.titel) ? 'Weitere Karten' : 'Karten', beste(ka), 2, ka.map((h) => ({ art: 'karte', id: `k-${h.boardId}-${h.node.id}`, h })));
    }
    if (zeit) dazu('Karten', -1, 0, hits.map((h) => ({ art: 'karte', id: `k-${h.boardId}-${h.node.id}`, h })));
    if (query.trim() && query.trim() !== '#') dazu('Nach Bedeutung', 9, 9, semOnly.map((s) => ({ art: 'sinn', id: `s-${s.boardId}-${s.nodeId}`, s })));
    return teile.sort((a, b) => a.ordnung - b.ordnung);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardHits, commands, hits, nachZeit, semHits, query]);
  const zeilen = abschnitte.flatMap((a) => a.zeilen);
  const wahl = zeilen[Math.min(cursor, zeilen.length - 1)] as Zeile | undefined;

  const ausfuehren = (z: Zeile) => {
    if (z.art === 'karte') { jump(z.h); return; }
    setOpen(false);
    if (z.art === 'befehl') z.c.run();
    else if (z.art === 'board') { setView('board'); openBoard(z.b.id); }
    else focusNode(z.s.boardId, z.s.nodeId);
  };

  // M617: Die gewählte Zeile bleibt ganz im Bild — bei der ersten samt Überschrift darüber
  const listeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const l = listeRef.current; if (!l) return;
    if (cursor === 0) l.scrollTop = 0;
    else l.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor, query, wahl?.id]);

  const queryWorte = query.trim().split(/\s+/).filter(Boolean);
  if (!open) return null;

  return (
    <div className="search-backdrop" onClick={() => setOpen(false)}>
      <div className="search-box" role="dialog" aria-modal="true" aria-label="Kartensuche" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          placeholder="Karten, Boards und Befehle suchen …"
          role="combobox" aria-label="Suchen" aria-autocomplete="list" aria-expanded={zeilen.length > 0}
          aria-controls="such-liste" aria-activedescendant={wahl ? zeilenId(wahl) : undefined}
          autoComplete="off" autoCorrect="off" spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.max(0, Math.min(c + 1, zeilen.length - 1))); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(Math.min(c, zeilen.length - 1) - 1, 0)); }
            // M206: Strg+Enter fragt das Gehirn, statt zum Treffer zu springen
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canAsk) { e.preventDefault(); void ask(); return; }
            // M617: Enter tut, was die hervorgehobene Zeile sagt — Board, Befehl oder Karte (vorher immer die erste Karte)
            if (e.key === 'Enter' && wahl) { e.preventDefault(); ausfuehren(wahl); }
          }}
        />
        {canAsk && query.trim().length >= 3 && query.trim() !== '#' && (
          <button className="search-ask" onClick={() => void ask()} disabled={asking}>
            {asking ? 'denkt nach …' : 'Frag dein Gehirn (Strg+Enter)'}
          </button>
        )}
        {answer && (
          <div className="search-answer">
            <div className="search-answer-text">{answer.text}</div>
            {answer.sources.length > 0 && (
              <div className="search-answer-src">
                {answer.sources.map((s, i) => (
                  <button
                    key={`${s.boardId}-${s.nodeId}`}
                    className="search-src-chip"
                    translate="no"
                    title={`${s.boardName} · ${s.title}`}
                    onClick={() => { setOpen(false); focusNode(s.boardId, s.nodeId); }}
                  >
                    [{i + 1}] {s.title.slice(0, 26) || s.boardName}
                  </button>
                ))}
              </div>
            )}
            <div className="search-answer-foot">Antwort nur aus deinen Karten – Quellen anklicken springt hin.</div>
          </div>
        )}
        {query.trim() === '#' && (
          <div className="search-tags">
            {collectAllTags(useBoard.getState().boards).slice(0, 24).map(({ tag, count }) => (
              <button key={tag} className="search-tag" translate="no" onClick={() => { setQuery(tag); setCursor(0); }}>
                {tag} <span>{count}</span>
              </button>
            ))}
            {collectAllTags(useBoard.getState().boards).length === 0 && (
              <div className="search-empty">Noch keine #Tags – einfach #stichwort in eine Notiz schreiben.</div>
            )}
          </div>
        )}
        {((query.trim() && query.trim() !== '#') || (!query.trim() && nachZeit)) && (
          <div className="search-results" id="such-liste" role={zeilen.length ? 'listbox' : undefined} aria-label={zeilen.length ? 'Treffer' : undefined} ref={listeRef}>
            {zeilen.length === 0 && <div className="search-empty" role="status">{query.trim() ? 'Keine Treffer' : 'Noch keine Karte mit bekanntem Änderungsdatum – das kommt mit der nächsten Änderung.'}</div>}
            {abschnitte.map((a, k) => (
              <div key={a.kopf} role="group" aria-labelledby={`such-kopf-${k}`} className={a.zeilen[0].art === 'sinn' ? 'search-sem' : a.zeilen[0].art === 'karte' ? 'search-karten' : 'search-cmds'}>
                <div className="search-sem-head" id={`such-kopf-${k}`}>{a.kopf}</div>
                {a.zeilen.map((z) => (
                  <button
                    key={z.id} id={zeilenId(z)} type="button" role="option" aria-selected={z === wahl} tabIndex={-1}
                    className={`${z.art === 'karte' || z.art === 'sinn' ? 'search-hit' : 'search-cmd'}${z === wahl ? ' active' : ''}`}
                    title={z.art === 'befehl' ? z.c.hint : undefined} data-taste={z.art === 'board' ? 'suche-board' : undefined}
                    // M617: erst bei Bewegung — lag der ruhende Zeiger über der Liste, nahm er beim Tippen die Vorwahl an sich
                    onMouseMove={() => { if (z !== wahl) setCursor(zeilen.indexOf(z)); }}
                    onClick={() => ausfuehren(z)}
                  >
                    <TrefferZeile z={z} worte={queryWorte} />
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {gescannte.length > 0 && query.trim() && query.trim() !== '#' && (
          <div className="search-dok-hinweis" data-taste="gescannte-pdfs" title={gescannte.map((e) => e.text.split('\n')[0]).join('\n')}>
            <span>{zahlWort(gescannte.length, 'gescannte PDF', 'gescannte PDFs')}</span> ohne Textebene – ihr Inhalt wird nicht durchsucht:{' '}
            <span translate="no">{gescannte.slice(0, 3).map((e) => (e.node.type === 'file' ? (e.node.data.titel?.trim() || e.node.data.name) : '')).join(', ')}{gescannte.length > 3 ? ' …' : ''}</span>
          </div>
        )}
        {query.trim() !== '#' && (
          <div className="search-footer" title="Sucht in allen Boards, tippfehlertolerant, auch ohne Umlaute">
            {/* M617: eine Zeile; Tasten nur, wo es welche gibt (CSS) */}
            <span className="such-tasten">↑↓ wählen · Enter öffnet · # Tags · Esc schließt</span>
            <span className="such-umfang">{dokAn ? 'auch im Inhalt von PDFs' : 'in allen Boards'}</span>
            <button type="button" className={`such-zeit${nachZeit ? ' an' : ''}`} aria-pressed={nachZeit} data-taste="suche-nach-zeit"
              title={nachZeit ? 'Wieder nach Relevanz ordnen' : 'Treffer nach der letzten Änderung ordnen – ohne Suchwort: die zuletzt geänderten Karten'}
              onClick={() => { setNachZeit((v) => !v); setCursor(0); inputRef.current?.focus(); }}>
              Zuletzt geändert zuerst
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
