// M373: Entscheidungs-Bubbles — die Karte. Daten und das verlustfreie Vereinigen stehen in lib/bubbles.ts.
//
// Die Blasen bewegen sich wie im Vorbild (pix-el.de/interactive) mit einer kleinen Physik: Jede zieht es zu
// ihrem Anker (die Mitte, oder der Platz ihrer Gruppe), keine zwei überlappen. Gerechnet wird direkt auf den
// DOM-Elementen — 60-mal je Sekunde durch React zu gehen, wäre für fünfzig Blasen zu teuer —, und sobald alles
// ruht, hört die Rechnung auf (kein Dauerlauf im Hintergrund). Die Lage der Blasen gehört dem Gerät: Geteilt
// werden Ideen, Stimmen und Gruppen, nicht Koordinaten.
//
// M378 — ausgebaut für Workshops und große Runden:
//   · Physik: Blasen haben Masse (große weichen kleinen kaum), lassen sich werfen, prallen weich von den Wänden;
//     Gruppen stehen in einem Raster nebeneinander statt auf einem Kreis, freie Ideen haben ihr eigenes Feld.
//   · Gruppieren mit der Hand: eine Blase auf eine Gruppe ziehen (hinein), auf eine andere Blase (neue Gruppe
//     aus beiden — oder verschmelzen), ins Freie (heraus). Gruppen lassen sich umbenennen, verschieben, auflösen.
//   · Moderation: vier Schritte (Sammeln · Gruppieren · Abstimmen · Ergebnis), für alle sichtbar; verdeckt und
//     anonym sammeln; Zwischenstand beim Abstimmen verbergen; Liste statt Blasen; Ergebnis als Notiz; Timer.
//
// M415 — Tropfen: Eine Gruppe ist ein Tropfen, der sich um ihre Ideen legt, freie Ideen sind eigene Tropfen. Unter
// den Blasen liegt dafür eine Schicht einfacher Scheiben, die ein SVG-Filter zu flüssigen Formen schmilzt (weich
// zeichnen, dann hart abschneiden), mit Farbverlauf, wo Farben sich treffen, dünner Kontur und etwas Plastik.
// Zieht man eine Idee aus ihrer Gruppe, zieht sie einen Hals und reißt ab; nähert man sie einer anderen Gruppe,
// fließt sie hinein. Ideen in einer Gruppe bleiben einzeln lesbar (Pastell, Kontur, Schein). Angeregt vom Look des
// Verantwortungsplaners (github.com/matthiassuetterlin) — dessen Code ist ohne Lizenz und hier nicht übernommen.
// „Klar" (⋯) zeigt die Blasen wie bisher.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { NodeProps } from '@xyflow/react';
import { gruppeVon, GRUPPE_EREIGNIS, mutedHistory, selectActiveBoard, useBoard, useKarteFest } from '../../store';
import type { BubblesNode } from '../../types';
import { uid } from '../../types';
import { ich, liveAuf, meineKennung } from '../../lib/liveStand';
import { timerStart } from '../../lib/gruppenraum';
import { makeNote } from '../../lib/nodes';
import { aiReady, askAi } from '../../lib/ai';
import {
  beteiligte, blasenRadius, blasenVon, BUBBLE_FARBEN, bubblesAlsBloecke, bubblesDaten, bubblesSchritt, geordnet, KI_WIRBEL_MS, meinePunkte, rangfolge,
  type Blase, type BubbleRegeln, type BubbleSchritt, type BubblesData,
} from '../../lib/bubbles';
import { CardShell } from './CardShell';
import { DragTitle } from './DragTitle';

import { IBubbles, IQr, ITrash, IWand } from '../Icons';
import { BubblesQr, MitmachenBuehne, useMitmachenStand } from '../BubblesQr';
import { hierBeendet, hierGastgeber, mitmachenOeffnen, mitmachenVon } from '../../lib/mitmachen';
import { supabaseKonfiguriert } from '../../lib/kontoSupabase';
import { zahlWort } from '../../lib/sprache';
import { lesbareSchrift, tokenFarbe, useThema } from '../../lib/lesbareSchrift';
import { blasenSatz, type Satz } from '../../lib/bubblesSatz';
import { konfetti, KONFETTI_MS, platzen } from '../../lib/bubblesEffekte';
import { treppchenPlan, type Klotz } from '../../lib/bubblesTreppchen';
import { gewonnenMelden } from '../../lib/arbeitsEreignis';
import { fensterDarueber, overlayOffen } from '../../lib/overlay';
import { BubKommentare, BubKommentarSchalter, begleiterSetzen, useIdeenGespraeche } from './BubblesKommentare';
import type { FormLage, TropfenGl } from '../../lib/bubblesGl';
import {
  anstossen, atmen, geleeNeu, geleeSchritt, halsDicke, halsScheiben, HALS_N, HALS_RISS, reichweite, RISS_MS, schubsen, verformung,
  type Gelee, type Hals, type Riss,
} from '../../lib/bubblesFluessig';
/** M415: Lage und Größe eines Elements setzen — nur, was sich geändert hat (unveränderte Schreibvorgänge kosten im Tropfen-Look den ganzen Filter) */
function setzen(el: HTMLElement, x: number, y: number, b: number, h: number, extra = ''): void {
  const tf = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${extra}`; const bw = `${b.toFixed(1)}px`; const hh = `${h.toFixed(1)}px`;
  if (el.style.transform !== tf) el.style.transform = tf;
  if (el.style.width !== bw) el.style.width = bw;
  if (el.style.height !== hh) el.style.height = hh;
}
/**
 * M596: Lage der Scheiben der Formen-Schicht — dieselben Zahlen, die `setzen` ins DOM schreibt, für den WebGL-Zeichner
 * (lib/bubblesGl.ts). So rechnet er nichts doppelt, und der Filter bleibt jederzeit als Rückfall bereit.
 */
const FORM_LAGE = new WeakMap<Element, FormLage>();
function formSetzen(el: HTMLElement, x: number, y: number, b: number, h: number, vf = ''): void {
  setzen(el, x, y, b, h, vf);
  const l = FORM_LAGE.get(el);
  if (l) { l.x = x; l.y = y; l.b = b; l.h = h; l.vf = vf; } else FORM_LAGE.set(el, { x, y, b, h, vf });
}
/** M596: Wie die Tropfen gezeichnet werden — `gl` (Standard) oder `filter` (SVG, wie bis M591); zum Testen per localStorage */
export const BUB_RENDER = 'pixinotes:bub-render';
const bubRenderWahl = (): 'gl' | 'filter' => {
  try { return localStorage.getItem('pixinotes-bub-render') === 'filter' ? 'filter' : 'gl'; } catch { return 'gl'; }
};
/** M415: So weit legt sich der Tropfen einer Gruppe um ihre Ideen (wie der Ring: Radius bis zur äußersten + 12) */
const TROPFEN_RAND = 12;
/** M496: Takt der Physik (ms je Schritt, wie bisher ein Bild bei 60 Hz) und wie viel Zeit ein Bild höchstens nachholt */
const SCHRITT_MS = 1000 / 60;
const SCHRITT_MAX_MS = 100;
/** M496: Gleiten der Gruppennamen — Zeitkonstante (ms; bei 60 Hz ein gutes Fünftel des Wegs je Bild) und Höchsttempo
 *  (Punkte je ms; 0,3 = 5 Punkte je Bild bei 60 Hz, 300 je Sekunde) */
const NAME_TAU = 67;
const NAME_TEMPO = 0.3;
/**
 * M543: Wirbel, solange die KI gruppiert. Die Blasen kreisen langsam um die Mitte der Bühne (eine Runde in WIRBEL_RUNDE_MS)
 * — als Kraft in der vorhandenen Physik, nicht als Drehung der Karte: Überlappungen und Wände gelten weiter, und kommt das
 * Ergebnis, fließen die Blasen aus dem Kreisen heraus zu ihren neuen Gruppen. WIRBEL_ANLAUF_MS: so lange wächst er an.
 */
const WIRBEL_RUNDE_MS = 11000;
const WIRBEL_ANLAUF_MS = 900;
/** M543: Diese Sitzung — wer den Eintrag „KI gruppiert" geschrieben hat, zeigt den Wirbel nach seinem eigenen Zustand */
const KI_SITZUNG = uid();
/** M543: Wann dieses Gerät einen fremden Eintrag „KI gruppiert" zuerst gesehen hat (Karte|Stempel|Sitzung → ms) — damit
 *  ein Neuaufbau der Karte (Board gewechselt und zurück) den Wirbel nicht von vorn beginnen lässt */
const KI_GESEHEN = new Map<string, number>();
/** M543: Wie lange andere Geräte höchstens kreisen (Prüfreihen kürzen es) */
const kiWirbelMs = (): number => {
  const w = (globalThis as { __pnKiWirbelMs?: number }).__pnKiWirbelMs;
  return typeof w === 'number' && w > 0 ? w : KI_WIRBEL_MS;
};
/** M543: So schnell legt sich der Tropfen-Rand um eine Idee (ms; Zeitkonstante) — er wächst und schmilzt, statt zu springen */
const RAND_TAU = 260;
/** M591: kleinste Schrift in einer Blase (Punkte bei 100 % Zoom) — darunter wächst die Blase oder der Text endet mit „…" */
const SCHRIFT_MIN = 11;
const SCHRIFT_MIN_GROSS = 14;
/** M422: Platz über einem Tropfen für die Kuppe mit dem Gruppennamen (Zeilenhöhe + Polster) */
const TROPFEN_KUPPE = 26;
/** M415: Pastell aus einer Kartenfarbe — auf hellem und dunklem Grund (die Bühne gibt --bub-grund vor) */
const pastell = (farbe: string, anteil: number): string => `color-mix(in srgb, ${farbe} ${anteil}%, var(--bub-grund))`;
/** `rand` (M543): wie weit der Tropfen-Rand seiner Gruppe gerade um die Idee liegt (0 = frei, 1 = ganz in der Gruppe) */
/** `gel` (M591): Verformung wie Gelee; `ph`: eigene Phase fürs Atmen; `ox/oy`: die Form streckt sich einem Nachbarn entgegen */
interface Koerper { x: number; y: number; vx: number; vy: number; r: number; ziel: number; g: string | null; rand: number; gel: Gelee; ph: number; ox: number; oy: number; leb: number; vr: number }
/** M591: freie Ideen bekommen eine eigene sanfte Farbe aus dieser Palette (Tokens --bub-frei-1 … in 00-tokens.css) */
const FREI_FARBEN = 8;
const freiFarbe = (bid: string): number => {
  // FNV-1a mit Durchmischung am Ende (Kennungen unterscheiden sich oft nur im letzten Zeichen — ohne sie bekämen
  // benachbarte Ideen fast immer dieselbe Farbe)
  let h = 2166136261;
  for (let i = 0; i < bid.length; i++) { h ^= bid.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return 1 + ((h >>> 0) % FREI_FARBEN);
};

/**
 * M422/M591: Breite eines Textstücks je Punkt Schriftgröße — gemessen, nicht geschätzt (fett, 700: etwas breiter als
 * die 650 des Tropfen-Looks, so passt es sicher). Je Stück und Schrift einmal; der Satz der Blase (lib/bubblesSatz.ts)
 * rechnet danach nur noch.
 */
const WORT_MASS = new Map<string, number>();
let wortCtx: CanvasRenderingContext2D | null | undefined;
function wortBreite(stueck: string, schrift: string): number {
  const key = `${schrift}|${stueck}`;
  const da = WORT_MASS.get(key);
  if (da !== undefined) return da;
  if (wortCtx === undefined) { try { wortCtx = document.createElement('canvas').getContext('2d'); } catch { wortCtx = null; } }
  let b = stueck.length * 0.66;
  if (wortCtx) { wortCtx.font = `700 100px ${schrift}`; b = wortCtx.measureText(stueck).width / 100; }
  WORT_MASS.set(key, b);
  return b;
}
/** M591: zählt hoch, sobald Schriften nachgeladen sind — gemessene Breiten (Wörter, Gruppennamen) gelten dann nicht mehr */
let schriftStand = 0;
if (typeof document !== 'undefined' && document.fonts?.addEventListener) document.fonts.addEventListener('loadingdone', () => { WORT_MASS.clear(); schriftStand += 1; });
/**
 * M378: Radius des Kreises, den eine Gruppe mit diesen Blasen braucht (samt Luft für den Ring). Eine Blase: sie
 * selbst; zwei: nebeneinander; mehr: dichte Packung (Kreise füllen einen Kreis zu gut 60 %).
 */
function feldRadius(rs: number[]): number {
  if (rs.length === 0) return 30;
  if (rs.length === 1) return rs[0] + 12;
  if (rs.length === 2) return rs[0] + rs[1] + 2 + 12;
  return Math.sqrt(rs.reduce((s, r) => s + (r + 2) * (r + 2), 0) / 0.6) + 12;
}
const SCHRITTE: Array<[BubbleSchritt, string, string]> = [
  ['sammeln', 'Sammeln', 'Alle tragen Ideen ein'],
  ['gruppieren', 'Gruppieren', 'Die Sammlung ist geschlossen – Ideen ordnen und zusammenfassen'],
  ['abstimmen', 'Abstimmen', 'Jede Person vergibt ihre Punkte'],
  ['ergebnis', 'Ergebnis', 'Die Rangfolge steht fest'],
];

/** Zahl aus einer Kennung — gleiche Kennung, gleiche Zahl, auf jedem Gerät (für den Startplatz einer Blase) */
const zahlAus = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };

export function BubblesBody({ id, data: roh, gross = false }: { id: string; data: Partial<BubblesData>; gross?: boolean }) {
  const d = useMemo(() => bubblesDaten(roh), [roh]);
  const updateRoh = useBoard((s) => s.updateNodeData);
  /** Tabellen immer mit sortierten Schlüsseln schreiben (siehe lib/bubbles.ts: geordnet) */
  const updateNodeData = useCallback((kid: string, p: Partial<BubblesData>) => {
    const q: Record<string, unknown> = { ...p };
    if (p.ideen) q.ideen = geordnet(p.ideen);
    if (p.stimmen) q.stimmen = geordnet(p.stimmen);
    if (p.gruppen) q.gruppen = geordnet(p.gruppen);
    updateRoh(kid, q);
  }, [updateRoh]);
  const showToast = useBoard((s) => s.showToast);
  const boardId = useBoard((s) => s.activeId);
  const ai = useBoard((s) => s.ai);
  const fest = useKarteFest((roh as { von?: string }).von);
  // Wer bin ich in diesem Board? (In der Gruppe die Kennung der Gruppe, sonst die des Kontos oder Geräts)
  const [, gruppenTakt] = useState(0);
  useEffect(() => {
    const auf = () => gruppenTakt((n) => n + 1);
    window.addEventListener(GRUPPE_EREIGNIS, auf);
    return () => window.removeEventListener(GRUPPE_EREIGNIS, auf);
  }, []);
  const gruppe = gruppeVon(boardId);
  const wer = gruppe?.ich ?? meineKennung(false);
  /** Leiten (Abstimmung steuern, fremde Ideen löschen, Gruppen bilden) dürfen alle außer Gästen mit eingeschränktem Recht */
  const leiten = !fest && (!gruppe || !gruppe.gast || gruppe.recht === 'alles');

  const regeln: BubbleRegeln = d.regeln ?? { t: 0 };
  const schritt0 = bubblesSchritt(d);
  /** Verdeckt gesammelt wird nur, solange die Sammlung offen ist — mit dem nächsten Schritt liegt alles offen */
  const verdeckt = !!regeln.verdeckt && schritt0 === 'sammeln';
  /** Zwischenstand verbergen: beim Abstimmen zählt für die Anzeige nur, was ich selbst vergeben habe */
  const still = !!regeln.still && d.abstimmung.phase === 'offen';
  const blasen = useMemo(() => {
    const roh1 = blasenVon(d, wer, { jeAutor: verdeckt });
    return still ? roh1.map((b) => ({ ...b, punkte: b.meine })) : roh1;
  }, [d, wer, verdeckt, still]);
  /** Eine Blase, deren Wortlaut ich (noch) nicht sehe */
  const zu = useCallback((b: Blase) => verdeckt && !b.von.includes(wer), [verdeckt, wer]);
  const personen = useMemo(() => beteiligte(d), [d]);
  const gruppen = useMemo(() => Object.entries(d.gruppen).filter(([, g]) => g && !g.weg).sort((a, b) => a[1].t - b[1].t || a[0].localeCompare(b[0])), [d.gruppen]);
  const phase = d.abstimmung.phase;
  const vergeben = useMemo(() => meinePunkte(d, wer), [d, wer]);
  const uebrig = Math.max(0, d.abstimmung.punkte - vergeben);
  const rang = useMemo(() => (phase === 'fertig' ? rangfolge(blasen).filter((b) => b.punkte > 0) : []), [blasen, phase]);
  /**
   * Platz je Blase nach dem Auswerten: Die meisten Punkte sind Platz 1, gleiche Punktzahl teilt sich den Platz
   * (zwei Zweite, dann folgt der Vierte). Eine nackte Zahl an der Blase wurde als Platz gelesen, meinte aber
   * Punkte — darum steht jetzt beides ausdrücklich da: „1." für den Platz, „5 Punkte" für die Punkte.
   */
  const platz = useMemo(() => {
    const m = new Map<string, number>();
    rang.forEach((b, i) => m.set(b.id, i > 0 && rang[i - 1].punkte === b.punkte ? m.get(rang[i - 1].id)! : i + 1));
    return m;
  }, [rang]);
  // M520: über zahlWort (M461) — die englische Oberfläche zeigte im Ergebnis sonst weiter „2 Punkte"
  const punkteText = (n: number) => zahlWort(n, 'Punkt', 'Punkte');

  const [eingabe, setEingabe] = useState('');
  const [wahl, setWahl] = useState<string | null>(null);
  const [menue, setMenue] = useState(false);
  /** M415: Tropfen (Standard) oder klar wie bisher — gehört zur Karte, alle sehen dasselbe */
  const tropfen = (roh as { stil?: string }).stil !== 'klar';
  const [neuGruppe, setNeuGruppe] = useState('');
  const [bearbeite, setBearbeite] = useState<string | null>(null);
  const [kiLaeuft, setKiLaeuft] = useState(false);
  /* M543: Gruppiert gerade ein anderes Gerät mit der KI (es hat „KI gruppiert" in die Karte geschrieben)? Dann kreisen
     die Blasen auch hier — höchstens kiWirbelMs() nach dem Empfang, gezählt nach der hiesigen Uhr (die beiden Uhren müssen
     nicht übereinstimmen), und nur bei frischen Einträgen: Ein Board, das Stunden später geöffnet wird, kreist nicht. */
  const ki = d.ki;
  const [fremdWirbel, setFremdWirbel] = useState(false);
  useEffect(() => {
    if (!ki?.an || ki.von === KI_SITZUNG || Math.abs(Date.now() - ki.t) > 10 * 60_000) { setFremdWirbel(false); return; }
    const schluessel = `${id}|${ki.t}|${ki.von ?? ''}`;
    if (!KI_GESEHEN.has(schluessel)) { if (KI_GESEHEN.size > 50) KI_GESEHEN.clear(); KI_GESEHEN.set(schluessel, Date.now()); }
    const rest = kiWirbelMs() - (Date.now() - KI_GESEHEN.get(schluessel)!);
    if (rest <= 0) { setFremdWirbel(false); return; }
    setFremdWirbel(true);
    const z = window.setTimeout(() => setFremdWirbel(false), rest);
    return () => window.clearTimeout(z);
  }, [id, ki?.an, ki?.t, ki?.von]);
  /** M543: Hinweis „KI gruppiert …" in der Karte (auch bei reduzierter Bewegung) */
  const kiSichtbar = kiLaeuft || fremdWirbel;
  /** M378: gewählte Gruppe (Pille zum Umbenennen/Auflösen), Listenansicht, Frage nach dem Fallenlassen auf eine Blase */
  const [gWahl, setGWahl] = useState<string | null>(null);
  const [liste, setListe] = useState(false);
  const [fallen, setFallen] = useState<{ was: string; auf: string } | null>(null);
  /** M415: Doppelklick auf die Fläche — hier eine Idee eintragen (in der Gruppe, deren Tropfen dort liegt) */
  const [hier, setHier] = useState<{ x: number; y: number; g: string | null } | null>(null);
  /** M415: neue Ideen, die an einer bestimmten Stelle entstehen sollen (statt vom Rand hereinzufliegen) */
  const startHier = useRef(new Map<string, { x: number; y: number }>());
  /** M591: neue Ideen, die hier eingetippt wurden — sie steigen aus dem Eingabefeld auf */
  const startAuf = useRef(new Set<string>());
  const gewaehlt = wahl ? blasen.find((b) => b.id === wahl) ?? null : null;
  /* M591: Hervorheben — eine Idee wächst, bis ihr ganzer Text lesbar ist (Rückmeldung: „Lange Inhalte werden einfach mit
     … abgeschnitten"). Außerhalb der Abstimmung ist es die gewählte Idee (Klick, Enter); beim Abstimmen bleibt der Klick
     die Stimme — dort hebt ein langer Druck (oder die Leertaste) hervor (`lupe`). Nur auf diesem Gerät. */
  const [lupe, setLupe] = useState<string | null>(null);
  const hervor0 = phase === 'offen' ? lupe : wahl;
  const hervor = hervor0 && blasen.some((b) => b.id === hervor0 && !zu(b)) ? hervor0 : null;
  useEffect(() => { if (phase !== 'offen') setLupe(null); }, [phase]);
  /* M608: Kommentare an den Ideen — Zahl am Rand, Gespräch unter der hervorgehobenen Idee, auf Wunsch alle eingeblendet
     (BubblesKommentare.tsx). Einblenden gilt nur auf diesem Gerät, wie das Hervorheben. */
  const ideenGespraeche = useIdeenGespraeche(id);
  const kommZahl = useMemo(() => blasen.reduce((s, b) => s + (zu(b) ? 0 : b.ids.reduce((t, i) => t + (ideenGespraeche.get(i) ?? []).reduce((u, f) => u + (f.resolved ? 0 : f.msgs.length), 0), 0)), 0), [blasen, zu, ideenGespraeche]);
  const [kommEin, setKommEin] = useState(false);
  const kommIdeen = useMemo(() => blasen.map((b) => ({ id: b.id, ids: b.ids, zu: zu(b), gruppe: b.gruppe })), [blasen, zu]);
  const kommHervor = useCallback((bid: string) => { if (phase === 'offen') setLupe(bid); else { setWahl(bid); setGWahl(null); } }, [phase]);
  useEffect(() => {
    if (!hervor) return;
    // M608: In der Präsentation (selbst ein „Fenster") zählt nur, was ÜBER ihr liegt — vorher schloss Esc dort nie die Hervorhebung
    const taste = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (bubEl.current?.closest('.presenter') ? fensterDarueber(null, e) : overlayOffen()) return;
      setWahl(null); setLupe(null);
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [hervor]);
  // M513: Mitmachen per QR — nur diese Karte teilen (Teilnehmer-Seite mitmachen.html, Gastgeber: lib/mitmachenHost.ts)
  const mit = mitmachenVon(roh, id);   // M520: nur die Runde DIESER Karte (eine Kopie trägt das Feld ihres Originals)
  // M531: Ging die Runde hier zu Ende (Karte gelöscht, mit Strg+Z zurück), läuft sie nirgends mehr — die Karte zeigt sie
  // nicht als laufend, „Mitmachen per QR" startet ohne Rückfrage neu
  const mitAn = !!mit?.an && !hierBeendet(mit.token, id);
  const mitHier = mitAn && hierGastgeber(mit!.token, id);
  const mitStand = useMitmachenStand(mitAn ? mit!.token : undefined);
  const [qrOffen, setQrOffen] = useState(false);
  const titel = typeof (roh as { title?: unknown }).title === 'string' ? (roh as { title: string }).title : '';
  const mitmachen = async () => {
    if (!leiten) return;
    if (mitHier) { setQrOffen(true); return; }
    if (!supabaseKonfiguriert()) { showToast('Mitmachen per QR braucht den Live-Server (Einstellungen → Synchronisation) – hier ist keiner eingerichtet.', false, 8000); return; }
    if (mitAn && !window.confirm('Die Mitmach-Runde dieser Karte läuft auf einem anderen Gerät. Hier neu starten? Der bisherige Code gilt dann nicht mehr.')) return;
    try {
      await mitmachenOeffnen(boardId, id, (m) => updateRoh(id, { mitmachen: m }));
      setQrOffen(true);
    } catch { showToast('Mitmachen ging nicht los – der Browser erzeugt hier keine Schlüssel (sichere Verbindung nötig).', false, 7000); }
  };
  const mitBuehne = (an: boolean) => { if (mit && leiten) updateRoh(id, { mitmachen: { ...mit, buehne: an || undefined } }); };
  const mitBeenden = () => {
    if (!mit || !leiten) return;
    updateRoh(id, { mitmachen: { ...mit, an: false, buehne: undefined, t: Date.now() } });
    setQrOffen(false);
    showToast('Mitmachen beendet – der Code gilt nicht mehr. Die Beiträge bleiben in der Karte.');
  };
  useEffect(() => { if (wahl && !blasen.some((b) => b.id === wahl)) setWahl(null); }, [wahl, blasen]);

  // ───── Ändern: immer nur die betroffenen Einträge, mit frischem Zeitstempel ─────
  const jetzt = () => Date.now();
  const ideeDazu = () => {
    const text = eingabe.trim().slice(0, 140);
    if (!text || fest) return;
    if (regeln.zu && !leiten) { showToast('Die Sammlung ist geschlossen – gerade wird gruppiert oder abgestimmt.'); return; }
    // anonym: der Name wird gar nicht erst vermerkt
    const neu = uid();
    // M591: sie steigt aus dem Eingabefeld als Blase auf (nur hier, wo sie eingetragen wurde; andere sehen sie vom Rand kommen)
    startAuf.current.add(neu);
    updateNodeData(id, { ideen: { ...d.ideen, [neu]: { text, von: wer, ...(regeln.anonym ? {} : { name: ich().name }), t: jetzt() } } });
    setEingabe('');
  };
  /** M415: Idee an der Stelle des Doppelklicks — dort entsteht sie, in der Gruppe, in deren Tropfen geklickt wurde */
  const ideeHier = (text0: string) => {
    const text = text0.trim().slice(0, 140);
    const h = hier;
    setHier(null);
    if (!text || !h || fest) return;
    if (regeln.zu && !leiten) { showToast('Die Sammlung ist geschlossen – gerade wird gruppiert oder abgestimmt.'); return; }
    const neu = uid();
    startHier.current.set(neu, { x: h.x, y: h.y });
    updateNodeData(id, { ideen: { ...d.ideen, [neu]: { text, von: wer, ...(regeln.anonym ? {} : { name: ich().name }), t: jetzt(), ...(h.g && d.gruppen[h.g] && !d.gruppen[h.g].weg ? { g: h.g } : {}) } } });
  };
  /** M415: Farbe einer Gruppe ändern */
  const gruppeFarbe = (gid: string, farbe: number) => {
    if (fest || !d.gruppen[gid] || d.gruppen[gid].farbe === farbe) return;
    updateNodeData(id, { gruppen: { ...d.gruppen, [gid]: { ...d.gruppen[gid], farbe, t: jetzt() } } });
  };
  const ideenAendern = (ids: string[], p: (alt: BubblesData['ideen'][string]) => Partial<BubblesData['ideen'][string]>) => {
    const ideen = { ...d.ideen };
    for (const i of ids) if (ideen[i]) ideen[i] = { ...ideen[i], ...p(ideen[i]), t: jetzt() };
    updateNodeData(id, { ideen });
  };
  const darfAendern = (b: Blase) => !fest && (leiten || b.von.every((v) => v === wer));
  const loeschen = (b: Blase) => { if (darfAendern(b)) { ideenAendern(b.ids, () => ({ weg: true })); setWahl(null); } };
  const inGruppe = (b: Blase, g: string | null) => { if (!fest) ideenAendern(b.ids, () => ({ g })); };
  /** Zwei Blasen in dieselbe (eben angelegte) Gruppe — `auf` steckt schon darin, `was` kommt dazu */
  const inGruppeMit = (was: Blase, auf: Blase, gid: string) => {
    if (fest) return;
    const t = jetzt();
    const ideen = { ...d.ideen };
    for (const i of [...was.ids, ...auf.ids]) if (ideen[i]) ideen[i] = { ...ideen[i], g: gid, t };
    // die Gruppe selbst steht seit gruppeAnlegen im Speicher, aber noch nicht in `d` — sie darf hier nicht überschrieben werden
    updateNodeData(id, { ideen });
  };
  const gruppeAnlegen = (name: string, fuer?: Blase): string | null => {
    const n = name.trim().slice(0, 40);
    if (!n || fest) return null;
    const gid = uid();
    const farbe = (gruppen.length ? Math.max(...gruppen.map(([, g]) => g.farbe)) + 1 : 0) % BUBBLE_FARBEN.length;
    const patch: Partial<BubblesData> = { gruppen: { ...d.gruppen, [gid]: { name: n, farbe, t: jetzt() } } };
    if (fuer) { const ideen = { ...d.ideen }; for (const i of fuer.ids) if (ideen[i]) ideen[i] = { ...ideen[i], g: gid, t: jetzt() }; patch.ideen = ideen; }
    updateNodeData(id, patch);
    return gid;
  };
  const gruppeWeg = (gid: string) => { if (leiten && d.gruppen[gid]) { updateNodeData(id, { gruppen: { ...d.gruppen, [gid]: { ...d.gruppen[gid], weg: true, t: jetzt() } } }); setGWahl(null); } };
  const gruppeUmbenennen = (gid: string, name: string) => {
    const n = name.trim().slice(0, 40);
    if (!n || fest || !d.gruppen[gid] || d.gruppen[gid].name === n) return;
    updateNodeData(id, { gruppen: { ...d.gruppen, [gid]: { ...d.gruppen[gid], name: n, t: jetzt() } } });
  };
  /** Zwei Ideen zu einer machen: Die gezogene übernimmt den Wortlaut der anderen — gleiche Texte verschmelzen von selbst */
  const verschmelzen = (was: Blase, auf: Blase) => {
    if (fest || !darfAendern(was)) { showToast('Verschmelzen kannst du nur deine eigenen Ideen – oder wer die Runde leitet.'); return; }
    ideenAendern(was.ids, () => ({ text: auf.text, g: auf.gruppe ?? null }));
    setWahl(auf.id);
  };
  const regelnSetzen = (p: Partial<BubbleRegeln>) => { if (leiten) updateNodeData(id, { regeln: { ...regeln, ...p, t: Math.max(jetzt(), regeln.t + 1) } }); };
  /** Zum Schritt wechseln (wer leitet): Sammeln öffnet die Eingabe, ab Gruppieren ist sie geschlossen */
  const schrittSetzen = (ziel: BubbleSchritt) => {
    if (!leiten || ziel === schritt0) return;
    const t = jetzt();
    const zuNeu = ziel !== 'sammeln';
    const phaseNeu: BubblesData['abstimmung']['phase'] = ziel === 'abstimmen' ? 'offen' : ziel === 'ergebnis' ? 'fertig' : 'aus';
    updateNodeData(id, {
      ...(zuNeu !== !!regeln.zu ? { regeln: { ...regeln, ...(zuNeu ? { zu: true } : { zu: false }), t: Math.max(t, regeln.t + 1) } } : {}),
      ...(phaseNeu !== d.abstimmung.phase ? { abstimmung: { ...d.abstimmung, phase: phaseNeu, t: Math.max(t, d.abstimmung.t + 1) } } : {}),
    });
  };
  /** Das Ergebnis als Notiz neben die Karte legen */
  const alsNotiz = () => {
    const st = useBoard.getState();
    const hier = selectActiveBoard(st)?.nodes.find((n) => n.id === id);
    const pos = hier ? { x: hier.position.x + ((hier.measured?.width ?? hier.width ?? 560) as number) + 40, y: hier.position.y } : { x: 0, y: 0 };
    st.addNode(makeNote(pos, { color: 'white', blocks: bubblesAlsBloecke(d) as never }));
    showToast('Ergebnis als Notiz neben die Karte gelegt.');
  };
  const stimme = (b: Blase, dazu: 1 | -1) => {
    if (fest || phase !== 'offen') return;
    if (dazu === 1 && uebrig <= 0) { showToast(`Alle ${d.abstimmung.punkte} Punkte sind vergeben – tippe auf deine Punkte an einer Blase, um einen zurückzunehmen.`); return; }
    // Meine Punkte liegen an der Idee, auf die ich getippt habe; beim Zurücknehmen von irgendeiner in dieser Blase
    const stimmen = { ...d.stimmen };
    if (dazu === 1) {
      const k = `${b.id}|${wer}`;
      stimmen[k] = { n: (stimmen[k]?.n ?? 0) + 1, t: jetzt() };
    } else {
      const k = b.ids.map((i) => `${i}|${wer}`).find((x) => (stimmen[x]?.n ?? 0) > 0);
      if (!k) return;
      stimmen[k] = { n: stimmen[k].n - 1, t: jetzt() };
    }
    updateNodeData(id, { stimmen });
  };
  const phaseSetzen = (p: BubblesData['abstimmung']['phase']) => { if (leiten) updateNodeData(id, { abstimmung: { ...d.abstimmung, phase: p, t: jetzt() } }); };
  const punkteSetzen = (n: number) => { if (leiten) updateNodeData(id, { abstimmung: { ...d.abstimmung, punkte: Math.min(10, Math.max(1, n)), t: jetzt() } }); };
  const stimmenWeg = () => {
    if (!leiten) return;
    const stimmen: BubblesData['stimmen'] = {};
    for (const [k, s] of Object.entries(d.stimmen)) stimmen[k] = { n: 0, t: Math.max(jetzt(), s.t + 1) };
    updateNodeData(id, { stimmen, abstimmung: { ...d.abstimmung, phase: 'aus', t: jetzt() } });
  };
  const allesWeg = () => {
    if (!leiten) return;
    const ideen: BubblesData['ideen'] = {};
    for (const [k, i] of Object.entries(d.ideen)) ideen[k] = { ...i, weg: true, t: Math.max(jetzt(), i.t + 1) };
    updateNodeData(id, { ideen });
    setWahl(null);
  };

  /** Die KI schlägt Gruppen vor (nur mit hinterlegtem KI-Zugang; die Texte gehen dann an diesen Anbieter) */
  const kiGruppen = async () => {
    if (kiLaeuft || blasen.length < 3 || !leiten) return;
    setKiLaeuft(true);
    /* M543: „KI gruppiert" in die Karte schreiben — so kreisen die Blasen auch bei den anderen. Ohne eigenen Schritt im
       Verlauf (mutedHistory), und vor dem Ergebnis wieder aus: Der Verlaufsschritt des Ergebnisses sichert so den Stand
       ohne Wirbel, ein Strg+Z ließe sonst bei den anderen die Blasen noch einmal kreisen. */
    const kiAb = jetzt();
    // ins Board, in dem gefragt wurde (wer währenddessen das Board wechselt, ließe den Eintrag sonst stehen)
    const kiBoard = boardId;
    const kiSetzen = (an: boolean) => mutedHistory(() => useBoard.getState().updateNodeDataOnBoard(kiBoard, id, { ki: { an, t: an ? kiAb : Math.max(jetzt(), kiAb + 1), von: KI_SITZUNG } }));
    const kiAus = () => kiSetzen(false);
    kiSetzen(true);
    try {
      const liste = blasen.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
      const antwort = await askAi(`Ordne diese Ideen aus einem Workshop in 2 bis 6 thematische Gruppen. Jede Idee in genau eine Gruppe. Gruppennamen kurz (1–3 Wörter), in der Sprache der Ideen.\n${d.frage ? `Fragestellung: ${d.frage}\n` : ''}\nIdeen:\n${liste}\n\nAntworte NUR mit JSON in dieser Form, ohne Erklärung: [{"name":"…","ideen":[1,2]}]`);
      const roh0 = antwort.slice(antwort.indexOf('['), antwort.lastIndexOf(']') + 1);
      const vorschlag = JSON.parse(roh0) as Array<{ name?: unknown; ideen?: unknown }>;
      const t = jetzt();
      const neueGruppen = { ...d.gruppen };
      for (const [gid, g] of Object.entries(neueGruppen)) if (!g.weg) neueGruppen[gid] = { ...g, weg: true, t };
      const ideen = { ...d.ideen };
      let n = 0;
      for (const v of vorschlag) {
        if (typeof v.name !== 'string' || !Array.isArray(v.ideen)) continue;
        const gid = uid();
        neueGruppen[gid] = { name: v.name.trim().slice(0, 40) || 'Gruppe', farbe: n % BUBBLE_FARBEN.length, t: t + n };
        n += 1;
        for (const nr of v.ideen) {
          const b = blasen[Number(nr) - 1];
          if (b) for (const i of b.ids) if (ideen[i]) ideen[i] = { ...ideen[i], g: gid, t };
        }
      }
      if (!n) throw new Error('leer');
      kiAus();
      updateNodeData(id, { gruppen: neueGruppen, ideen });
    } catch {
      kiAus();
      showToast('Die KI hat keine brauchbaren Gruppen geliefert – bitte noch einmal versuchen oder von Hand gruppieren.');
    } finally { setKiLaeuft(false); }
  };

  // ───── Physik ─────
  const buehne = useRef<HTMLDivElement | null>(null);
  const koerper = useRef(new Map<string, Koerper>());
  const knoten = useRef(new Map<string, HTMLElement>());
  /** M415: die Scheiben der Tropfen-Schicht — je Idee eine, dazu eine je leere Gruppe */
  const formen = useRef(new Map<string, HTMLElement>());
  /** je Gruppe eine Kern-Scheibe: füllt die Lücken zwischen ihren Ideen (leer: der Platz zum Hineinziehen) */
  const kernFormen = useRef(new Map<string, HTMLElement>());
  /** je Gruppe eine Kuppe oben am Tropfen, in der ihr Name steht (er läge sonst über den Ideen) */
  const kopfFormen = useRef(new Map<string, HTMLElement>());
  const tropfenRef = useRef(tropfen);
  tropfenRef.current = tropfen;
  const ringe = useRef(new Map<string, HTMLElement>());
  const namen = useRef(new Map<string, HTMLElement>());
  const mass = useRef({ w: 600, h: 360 });
  /** M591: so viel der Bühne (unten, Layout-Maß) deckt gerade die Leiste einer gewählten Idee zu. Die Blasen weichen
      darüber aus: Seit ein Tipp die Idee hervorhebt, ordnen sich die übrigen neu — und landeten sonst unter der Leiste,
      wo sie niemand mehr antippen kann. */
  const leiste = useRef(0);
  /** Höhe, in der die Blasen liegen dürfen (ohne die Leiste; bleibt zu wenig, die ganze Bühne) */
  const hoeheFrei = (h: number) => (leiste.current && h - leiste.current >= 96 ? h - leiste.current : h);
  /* M608: Kommentare an Ideen (BubblesKommentare.tsx) — `kommPlatz` = so viel Platz braucht das Gespräch unter der
     hervorgehobenen Idee (die Idee rückt dafür nach oben), `begleiter` = je Idee das Element, das die Physik mitführt */
  const kommPlatz = useRef(0);
  const [kommPlatzTakt, setKommPlatzTakt] = useState(0);
  const kommPlatzMelden = useCallback((px: number) => { if (kommPlatz.current !== px) { kommPlatz.current = px; setKommPlatzTakt(px); } }, []);
  const begleiter = useRef(new Map<string, HTMLElement>());
  const kommAnmelden = useCallback((bid: string, el: HTMLElement | null) => {
    if (!el) { begleiter.current.delete(bid); return; }
    begleiter.current.set(bid, el);
    const k = koerper.current.get(bid);
    if (k) begleiterSetzen(el, k.x, k.y, k.r, mass.current.w, hoeheFrei(mass.current.h));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const zug = useRef<{ id: string; dx: number; dy: number; bewegt: boolean; vx: number; vy: number; px: number; py: number; pt: number } | null>(null);
  /** M378: Gruppen, die ich auf DIESEM Gerät von Hand verschoben habe (Board-unabhängig, nicht geteilt) */
  const versatz = useRef(new Map<string, { x: number; y: number }>());
  /** gibt es freie Blasen neben Gruppen? Dann bekommen sie ein eigenes Feld im Raster */
  const freiRef = useRef(false);
  /** worüber die gezogene Blase gerade schwebt (nur Anzeige: Ziel hervorheben) */
  const zielEl = useRef<HTMLElement | null>(null);
  const lauf = useRef<number | null>(null);
  const ruhe = useRef(0);
  const gruppenRef = useRef<string[]>([]);
  gruppenRef.current = gruppen.map(([g]) => g);
  const ruhig = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  /** M543: seit wann der Wirbel läuft (performance.now) — null: kein Wirbel */
  const wirbelAb = useRef<number | null>(null);
  /** M543: Liegt die Bühne im Bild? Nur dann kreist es (außerhalb hält der Wirbel an und rechnet nichts) */
  const imBild = useRef(true);
  /** M543: wie weit der langsamste Tropfen-Rand noch von seinem Ziel weg ist (solange rechnet die Bühne weiter) */
  const randRest = useRef(0);
  /** M591: Ebene für kurze Effekte (Platzen, Konfetti) — lib/bubblesEffekte.ts hängt dort Stücke ein und wieder aus */
  const effekte = useRef<HTMLDivElement | null>(null);
  /** M591: der Stand der Ideen (war eine verschwundene Blase gelöscht?) und ob der Zwischenstand verborgen ist */
  const ideenRef = useRef(d.ideen);
  ideenRef.current = d.ideen;
  const stillRef = useRef(still);
  stillRef.current = still;
  /** M591: wo eine Blase geplatzt ist — kommt sie mit Strg+Z zurück, entsteht sie dort */
  const geplatzt = useRef(new Map<string, { x: number; y: number; r: number; farbe: string; t: number }>());
  /** M591: Siegertreppchen — an? Plätze, Anker je Idee, Klötze zum Zeichnen */
  const treppRef = useRef(false);
  const platzRef = useRef<ReadonlyMap<string, number>>(new Map());
  const podAnker = useRef(new Map<string, { x: number; y: number }>());
  const kloetzeRef = useRef<Klotz[]>([]);
  const [kloetze, setKloetze] = useState<Klotz[]>([]);
  /** M591: die hervorgehobene Idee (siehe `hervor`) */
  const hervorRef = useRef<string | null>(null);

  /**
   * Wo eine Blase hingehört. Ohne Gruppen: die Mitte. Mit Gruppen bekommt jede ein eigenes Feld der Bühne — so
   * groß, wie ihre Blasen Platz brauchen — und, wenn es freie Ideen gibt, auch diese eines (felderLegen). Der
   * Anker ist die Mitte des Felds. Eine von Hand verschobene Gruppe bleibt, wo man sie hingelegt hat.
   */
  const felder = useRef(new Map<string, { x: number; y: number }>());
  const anker = useCallback((g: string | null): { x: number; y: number } => {
    const { w, h } = mass.current;
    if (g) { const v = versatz.current.get(g); if (v) return { x: Math.min(Math.max(v.x, 30), w - 30), y: Math.min(Math.max(v.y, 30), h - 30) }; }
    return felder.current.get(g ?? '') ?? { x: w / 2, y: h / 2 };
  }, []);
  /**
   * Die Bühne in Felder teilen: Die Felder werden nach Gewicht (Fläche der Blasen) in zwei etwa gleich schwere
   * Hälften geteilt, das Rechteck entlang seiner längeren Seite im selben Verhältnis — und so weiter, bis jedes
   * Feld allein steht. Große Gruppen bekommen viel Platz, kleine wenig, und alle Felder bleiben annähernd
   * quadratisch. (Ein Raster gleich großer Felder ließe eine große Gruppe über ihre Nachbarn quellen.)
   */
  const felderLegen = useCallback(() => {
    const { w, h } = mass.current;
    felder.current.clear();
    const gs = gruppenRef.current;
    if (!gs.length) return;
    const mitglieder = new Map<string, number[]>();
    for (const g of gs) mitglieder.set(g, []);
    const freie: number[] = [];
    for (const k of koerper.current.values()) { if (k.g && mitglieder.has(k.g)) mitglieder.get(k.g)!.push(k.ziel); else freie.push(k.ziel); }
    // Gewicht = die Fläche des Kreises, den die Gruppe braucht (nicht die ihrer Blasen)
    const zonen: Array<{ k: string; m: number }> = gs.map((g) => ({ k: g, m: feldRadius(mitglieder.get(g)!) ** 2 }));
    if (freiRef.current) zonen.push({ k: '', m: feldRadius(freie) ** 2 });
    const teilen = (liste: Array<{ k: string; m: number }>, x: number, y: number, bw: number, bh: number): void => {
      if (liste.length === 1) { felder.current.set(liste[0].k, { x: x + bw / 2, y: y + bh / 2 }); return; }
      const summe = liste.reduce((s0, z) => s0 + z.m, 0);
      // Reihenfolge der Gruppen bleibt (links/oben die ersten): an der Stelle teilen, die den Hälften am nächsten kommt
      let bis = 1; let links = liste[0].m; let beste = Math.abs(summe / 2 - links);
      for (let i = 1, lauf0 = links; i < liste.length - 1; i++) { lauf0 += liste[i].m; const ab = Math.abs(summe / 2 - lauf0); if (ab < beste) { beste = ab; bis = i + 1; links = lauf0; } }
      const anteil = Math.min(0.8, Math.max(0.2, links / summe));
      if (bw >= bh) { teilen(liste.slice(0, bis), x, y, bw * anteil, bh); teilen(liste.slice(bis), x + bw * anteil, y, bw * (1 - anteil), bh); }
      else { teilen(liste.slice(0, bis), x, y, bw, bh * anteil); teilen(liste.slice(bis), x, y + bh * anteil, bw, bh * (1 - anteil)); }
    };
    teilen(zonen, 0, 0, w, h);
  }, []);

  /** Die Gruppe als Scheibe: Mitte ihrer Blasen und der Radius bis zur äußersten (mit etwas Luft) — oder null, wenn leer */
  const scheibe = useCallback((gid: string, ohne?: string): { x: number; y: number; r: number } => {
    // Mitte nach Fläche gewichtet: Eine große Blase zieht die Mitte zu sich — so bleibt der Ring eng um die Gruppe
    let n = 0; let sx = 0; let sy = 0;
    for (const [kid, k] of koerper.current) if (k.g === gid && kid !== ohne) { const m = k.r * k.r; n += m; sx += k.x * m; sy += k.y * m; }
    if (!n) { const a = anker(gid); return { x: a.x, y: a.y, r: 30 }; }   // leere Gruppe: ein Platz zum Hineinziehen
    const x = sx / n; const y = sy / n;
    let r = 0;
    for (const [kid, k] of koerper.current) if (k.g === gid && kid !== ohne) r = Math.max(r, Math.hypot(k.x - x, k.y - y) + k.r);
    return { x, y, r: r + 12 };
  }, [anker]);

  // ───── M596: die Tropfen mit WebGL (lib/bubblesGl.ts, nachgeladen) ─────
  const glRef = useRef<TropfenGl | null>(null);
  const leinwand = useRef<HTMLCanvasElement | null>(null);
  const formenEl = useRef<HTMLDivElement | null>(null);
  const bubEl = useRef<HTMLDivElement | null>(null);
  /** zeichnet gerade WebGL (sonst der Filter: Wahl, kein Kontext frei, Kontext verloren) */
  const [glAn, setGlAn] = useState(false);
  const [renderWahl, setRenderWahl] = useState(bubRenderWahl);
  /** je Anlauf eine neue Leinwand: Ein freigegebener Kontext bleibt an seiner Leinwand verloren */
  const [glSitzung, setGlSitzung] = useState(0);
  useEffect(() => {
    const f = () => setRenderWahl(bubRenderWahl());
    window.addEventListener(BUB_RENDER, f);
    return () => window.removeEventListener(BUB_RENDER, f);
  }, []);
  const glGewuenscht = tropfen && !liste && renderWahl === 'gl';
  useEffect(() => {
    if (!glGewuenscht) return;
    let aus = false;
    let z: TropfenGl | null = null;
    void import('../../lib/bubblesGl').then(({ tropfenGl }) => {
      if (aus || !leinwand.current || !formenEl.current || !bubEl.current || !buehne.current) return;
      z = tropfenGl(leinwand.current, { buehne: buehne.current, formen: formenEl.current, bub: bubEl.current, lage: FORM_LAGE, ruhig, modus: setGlAn });
      if (!z) return;   // kein WebGL oder kein Kontext mehr frei: der Filter bleibt
      glRef.current = z;
      setGlAn(true);
    }).catch(() => { /* nicht geladen (offline, alter Stand): der Filter bleibt */ });
    return () => { aus = true; if (z) { z.freigeben(); setGlSitzung((n) => n + 1); } glRef.current = null; setGlAn(false); };
  }, [glGewuenscht, ruhig]);
  // erst wenn die Leinwand sichtbar und der Filter aus ist, im selben Bild malen (kein Aufblitzen, keine leere Stelle)
  useLayoutEffect(() => { if (glAn) { glRef.current?.ansicht(); glRef.current?.zeichnen(); } }, [glAn]);

  // ───── M591: flüssig — Gelee, Hals, Atmen (lib/bubblesFluessig.ts) ─────
  const hals = useRef<Hals | null>(null);
  const riss = useRef<Riss | null>(null);
  const halsEls = useRef<Array<HTMLElement | null>>([]);
  /** wie viel Gelee noch schwingt (größte Auslenkung) */
  const geleeRest = useRef(0);
  /** Farbe der Form einer Idee, wie sie gerade gezeichnet ist — der Hals läuft von der einen zur anderen */
  // M596: der Wert aus data-f (wie geschrieben) — der WebGL-Zeichner kennt ihn schon und mischt den Hals ohne Stil-Lesen
  const formFarbe = (bid: string): string => { const f = formen.current.get(bid); return f?.dataset.f || f?.style.background || 'var(--bub-frei-1)'; };
  const rissStarten = (h: Hals) => {
    riss.current = { a: h.a, b: h.b, t: performance.now(), dicke: Math.max(h.dicke, 6), fa: h.fa, fb: h.fb };
    const A = koerper.current.get(h.a); const B = koerper.current.get(h.b);
    if (A && B) {
      // Rückschnellen: beide waren einander entgegengestreckt — sie federn zurück (und etwas darüber hinaus)
      const w = Math.atan2(B.y - A.y, B.x - A.x);
      schubsen(A.gel, w, -0.07); schubsen(B.gel, w, -0.06);
    }
  };
  const fluessigRuht = useCallback(() => geleeRest.current < 0.003 && !(hals.current?.an) && !riss.current, []);
  /** Ein Schritt (1/60 s): Hals zur nächsten Blase, Strecken nach Tempo, Atmen, Federn */
  const fluessigSchritt = useCallback((ks: Array<[string, Koerper]>, gezogen: string | undefined) => {
    const z = zug.current;
    const A = z?.bewegt ? koerper.current.get(z.id) : undefined;
    let h = hals.current;
    let ziel: { id: string; ox: number; oy: number } | null = null;
    let zielA: { ox: number; oy: number } | null = null;
    if (A && z) {
      // die nächste Blase (Randabstand); ein bestehender Hals hält, bis er reißt
      let beste: string | null = null; let luecke = Infinity;
      for (const [bid, k] of ks) {
        if (bid === z.id) continue;
        const l = Math.hypot(k.x - A.x, k.y - A.y) - k.r - A.r;
        if (l < luecke) { luecke = l; beste = bid; }
      }
      if (h?.an && h.a === z.id && koerper.current.has(h.b)) {
        const B0 = koerper.current.get(h.b)!;
        const l0 = Math.hypot(B0.x - A.x, B0.y - A.y) - B0.r - A.r;
        if (l0 < reichweite(A.r, B0.r).aus && !(beste && luecke < l0 - 24)) { beste = h.b; luecke = l0; }
      }
      if (beste) {
        const B = koerper.current.get(beste)!;
        const { ein, aus } = reichweite(A.r, B.r);
        if (!h || h.a !== z.id || h.b !== beste) {
          if (h?.an) rissStarten(h);
          h = hals.current = { a: z.id, b: beste, an: false, dicke: 0, naehe: 0, fa: formFarbe(z.id), fb: formFarbe(beste) };
        }
        const w = Math.atan2(B.y - A.y, B.x - A.x);
        if (!h.an && luecke < ein) {
          // Verbinden: die Fäden greifen — mit einem kleinen Ruck zueinander
          h.an = true; h.fa = formFarbe(z.id); h.fb = formFarbe(beste);
          schubsen(A.gel, w, 0.05); schubsen(B.gel, w, 0.05);
        }
        const soll = h.an ? halsDicke(A.r, B.r, luecke) : 0;
        h.dicke += (soll - h.dicke) * 0.3;
        h.naehe = Math.max(0, Math.min(1, 1 - Math.max(0, luecke) / aus));
        if (h.an && luecke > ein && (luecke > aus || (h.dicke < HALS_RISS && soll < HALS_RISS))) { rissStarten(h); h.an = false; h.dicke = 0; }
        // beide strecken sich einander entgegen — schon bevor der Hals greift, je näher, desto mehr
        const m = 0.13 * h.naehe ** 1.6;
        anstossen(A.gel, w, m); anstossen(B.gel, w, m * 0.8);
        const ux = Math.cos(w); const uy = Math.sin(w);
        zielA = { ox: ux * A.r * 0.1 * h.naehe ** 1.4, oy: uy * A.r * 0.1 * h.naehe ** 1.4 };
        ziel = { id: beste, ox: -ux * B.r * 0.1 * h.naehe ** 1.4, oy: -uy * B.r * 0.1 * h.naehe ** 1.4 };
      }
    } else if (h) {
      // losgelassen: ein bestehender Hals zieht sich in die Tropfen zurück
      if (h.an) rissStarten(h);
      hals.current = h = null;
    }
    if (riss.current && performance.now() - riss.current.t > RISS_MS) riss.current = null;
    // Tempo, Atmen, Federn
    const jetzt0 = performance.now();
    let rest = 0;
    for (const [bid, k] of ks) {
      const vx = bid === gezogen && z ? z.vx : k.vx; const vy = bid === gezogen && z ? z.vy : k.vy;
      const v = Math.hypot(vx, vy);
      // eine schnelle Blase zieht sich in Flugrichtung lang
      if (v > 0.5) anstossen(k.gel, Math.atan2(vy, vx), Math.min(0.15, (v - 0.5) * 0.02));
      // Atmen nur, wo sich etwas bewegt (und kurz danach) — eine ruhende Blase wird nicht neu geschrieben
      k.leb = Math.max(Math.min(1, v / 3), k.leb * 0.975);
      if (k.leb < 0.05) k.leb = 0;
      atmen(k.gel, k.ph, jetzt0, k.leb);
      rest = Math.max(rest, geleeSchritt(k.gel));
      // die Neigung zum Nachbarn folgt weich (und geht zurück, wenn niemand mehr nah ist)
      const o = bid === ziel?.id ? ziel : bid === z?.id && zielA ? zielA : null;
      k.ox += ((o?.ox ?? 0) - k.ox) * 0.25; k.oy += ((o?.oy ?? 0) - k.oy) * 0.25;
      if (Math.abs(k.ox) < 0.05) k.ox = 0; if (Math.abs(k.oy) < 0.05) k.oy = 0;
      rest = Math.max(rest, Math.abs(k.ox) / 20, Math.abs(k.oy) / 20);
    }
    geleeRest.current = rest;
  }, []);
  /** Der Hals (oder seine Reste nach dem Riss) — feste Zahl Scheiben, ohne Hals mit Größe 0 */
  const halsZeichnen = useCallback(() => {
    const els = halsEls.current;
    const h = hals.current; const ri = riss.current;
    let sch: ReturnType<typeof halsScheiben> | null = null; let fa = ''; let fb = '';
    const paar = (a: string, b: string) => { const A = koerper.current.get(a); const B = koerper.current.get(b); return A && B ? [A, B] as const : null; };
    if (h?.an && h.dicke > 0.3) {
      const p = paar(h.a, h.b);
      if (p) { sch = halsScheiben(p[0].x + p[0].ox, p[0].y + p[0].oy, p[0].r, p[1].x + p[1].ox, p[1].y + p[1].oy, p[1].r, h.dicke); fa = h.fa; fb = h.fb; }
    } else if (ri) {
      const e = (performance.now() - ri.t) / RISS_MS;
      const p = paar(ri.a, ri.b);
      if (p && e < 1) { sch = halsScheiben(p[0].x, p[0].y, p[0].r, p[1].x, p[1].y, p[1].r, ri.dicke * (1 - e), e); fa = ri.fa; fb = ri.fb; }
    }
    for (let i = 0; i < HALS_N; i++) {
      const el = els[i]; if (!el) continue;
      const sc = sch?.[i];
      if (!sc || sc.r < 0.5) { if (el.style.width !== '0px') { el.style.width = '0px'; el.style.height = '0px'; } FORM_LAGE.delete(el); continue; }
      formSetzen(el, sc.x - sc.r, sc.y - sc.r, sc.r * 2, sc.r * 2);
      // Farbverlauf an der Naht: von der Farbe der einen Blase in die der anderen
      const anteil = Math.round((1 - sc.anteil) * 100);
      const f = `color-mix(in srgb, ${fa} ${anteil}%, ${fb})`;
      // M596: die beiden Enden und der Anteil auch einzeln — der WebGL-Zeichner mischt selbst (lib/bubblesGl.ts)
      if (el.dataset.f !== f) { el.dataset.f = f; el.dataset.fa = fa; el.dataset.fb = fb; el.dataset.p = String(anteil); el.style.background = f; }
    }
  }, []);

  /** M415: zuletzt gezeichnete Lage je Blase — was sich nicht sichtbar bewegt, wird nicht neu geschrieben */
  const gezeichnet = useRef(new Map<string, { x: number; y: number; r: number; vf: string }>());
  /** zeichnet und sagt, wie weit sich die Blasen sichtbar bewegt haben (größter Weg in Punkten) */
  /* M429: Lage der Gruppen-Namen, wie sie gerade gezeichnet ist — der Name gleitet zu seinem Ziel, statt zu springen.
     `namenRest`: wie weit der am weitesten entfernte Name noch von seinem Ziel weg ist (solange rechnet die Bühne weiter).
     `namenSeite`: oben oder unten am Ring (ohne Tropfen) — mit Spielraum, damit der Name an der Grenze nicht pendelt.
     `gruppeImZug`: die Gruppe, die gerade am Namen gezogen wird — ihr Name folgt der Hand ohne Verzug. */
  const namenLage = useRef(new Map<string, { x: number; y: number }>());
  const namenMass = useRef(new Map<string, { k: string; w: number; h: number }>());
  const namenRest = useRef(0);
  const namenSeite = useRef(new Map<string, 'o' | 'u' | 'k'>());
  const gruppeImZug = useRef<string | null>(null);
  /** zeichnet; `dt` = Zeit seit dem letzten gezeichneten Bild in ms (M496: das Gleiten der Namen rechnet nach der Uhr) */
  const zeichnen = useCallback((sofort = false, dt = SCHRITT_MS): number => {
    let weit = 0;
    for (const [bid, k] of koerper.current) {
      const el = knoten.current.get(bid);
      if (!el) continue;
      const alt = gezeichnet.current.get(bid);
      // M591: die Verformung (Gelee) gehört zur Lage — ändert sie sich, wird neu geschrieben
      // (die Blase selbst erst ab sichtbarer Stärke — eine freie im Tropfen-Look zeigt die Form ohnehin darunter)
      const vf = verformung(k.gel, k.g || !tropfenRef.current ? 0.012 : 0.05);
      const weg = alt ? Math.max(Math.abs(alt.x - k.x), Math.abs(alt.y - k.y), Math.abs(alt.r - k.r), alt.vf === vf ? 0 : 1) : Infinity;
      weit = Math.max(weit, weg);
      const dm = `${(k.r * 2).toFixed(1)}px`;
      // M591: Die Schrift wird je Textänderung einmal gesetzt (satzRef, radienSetzen); hier wächst sie nur mit dem
      // Radius mit — reine Rechnung, keine Messung je Bild (vorher getComputedStyle je Größenänderung)
      const st = satzRef.current.get(bid);
      const massKey = `${dm}|${st ? st.fs / st.r : 0}`;
      if (weg < 0.2 && el.style.transform && el.dataset.mass === massKey) continue;
      gezeichnet.current.set(bid, { x: k.x, y: k.y, r: k.r, vf });
      el.style.transform = `translate(${(k.x - k.r).toFixed(1)}px, ${(k.y - k.r).toFixed(1)}px)${vf}`;
      const bg = begleiter.current.get(bid);   // M608: das Gespräch der Idee geht mit
      if (bg) begleiterSetzen(bg, k.x, k.y, k.r, mass.current.w, hoeheFrei(mass.current.h));
      if (el.dataset.mass !== massKey) {
        el.dataset.mass = massKey;
        el.style.width = dm; el.style.height = dm;
        if (st) el.style.fontSize = `${Math.max(1, (st.fs * k.r) / st.r).toFixed(2)}px`;
      }
    }
    // M415: Tropfen — eine Scheibe je Idee; in einer Gruppe um den Rand der Gruppe größer (die Scheiben einer Gruppe
    // fließen so zu einem Tropfen zusammen), die gezogene ohne Rand: Sie löst sich sichtbar und fließt woanders hinein.
    /* M543: Der Rand wächst und schmilzt mit der Zeit (RAND_TAU), statt zu springen: Beginnt der Wirbel, lösen sich die
       Tropfen der Gruppen in einzelne Blasen; kommt das Ergebnis der KI, fließen sie zu neuen Tropfen zusammen. Die
       gezogene Idee löst sich wie bisher sofort (sie soll sichtbar abreißen). */
    const wirbel = wirbelAb.current != null;
    const gezogen = zug.current?.bewegt ? zug.current.id : null;
    const fr = sofort ? 1 : 1 - Math.exp(-dt / RAND_TAU);
    randRest.current = 0;
    /** je Gruppe: wie weit ihr Tropfen steht (Mittel der Ränder ihrer Ideen) — Kern und Kuppe wachsen mit */
    const gruppeDa = new Map<string, number>();
    const gruppeN = new Map<string, number>();
    for (const [bid, k] of koerper.current) {
      const soll = !wirbel && k.g && bid !== gezogen && gruppenRef.current.includes(k.g) ? 1 : 0;
      k.rand = bid === gezogen ? 0 : k.rand + (soll - k.rand) * fr;
      if (Math.abs(soll - k.rand) < 0.02) k.rand = soll;
      randRest.current = Math.max(randRest.current, Math.abs(soll - k.rand));
      if (k.g && bid !== gezogen) { gruppeDa.set(k.g, (gruppeDa.get(k.g) ?? 0) + k.rand); gruppeN.set(k.g, (gruppeN.get(k.g) ?? 0) + 1); }
    }
    const daVon = (gid: string): number => { const n = gruppeN.get(gid); return n ? gruppeDa.get(gid)! / n : wirbel ? 0 : 1; };
    if (tropfenRef.current) {
      for (const [bid, k] of koerper.current) {
        const f = formen.current.get(bid);
        if (!f) continue;
        const R = k.r + TROPFEN_RAND * k.rand;
        // M591: die Form streckt sich (Gelee) und neigt sich einem nahen Tropfen entgegen (ox/oy)
        formSetzen(f, k.x + k.ox - R, k.y + k.oy - R, R * 2, R * 2, verformung(k.gel));
      }
      halsZeichnen();
      for (const [gid, f] of kernFormen.current) {
        const n = gruppeN.get(gid) ?? 0;
        const s0 = scheibe(gid, gezogen ?? undefined);
        // leer: der ganze Platz; ab drei Ideen ein Kern in der Mitte (zwischen drei Kreisen bliebe sonst ein Loch)
        // M543: Der Kern wächst erst, wenn der Tropfen steht (beim Hereinfliegen wäre der Kreis um die Gruppe riesig)
        const da = daVon(gid);
        const r = (n === 0 ? s0.r : n >= 3 ? 0.42 * (s0.r - TROPFEN_RAND) : 0) * da * da;
        formSetzen(f, s0.x - r, s0.y - r, r * 2, r * 2);
      }
    }
    // Ringe um die Gruppen: Mitte der Mitglieder, Radius bis zur äußersten Blase. Der Name sitzt am oberen Rand
    // des Rings — aber immer in der Bühne, auch wenn der Ring oben hinausragt.
    const { w, h } = mass.current;
    namenRest.current = 0;
    for (const gid of gruppenRef.current) {
      const el = ringe.current.get(gid); const nm = namen.current.get(gid);
      const s0 = scheibe(gid, zug.current?.bewegt ? zug.current.id : undefined);
      if (el) {
        el.style.opacity = '1';
        setzen(el, s0.x - s0.r, s0.y - s0.r, s0.r * 2, s0.r * 2);
      }
      if (nm) {
        nm.style.opacity = '1';
        /* M591: Größe des Namens nur messen, wenn sich Text, Schriftgröße oder Schrift geändert haben — vorher las jedes
           Bild offsetWidth und erzwang damit mitten im Zeichnen eine Stilrechnung für alle eben gesetzten Blasen */
        const mk = `${nm.textContent}|${nm.style.fontSize}|${schriftStand}`;
        let nmm = namenMass.current.get(gid);
        if (!nmm || nmm.k !== mk || !nmm.w) { nmm = { k: mk, w: nm.offsetWidth, h: nm.offsetHeight }; namenMass.current.set(gid, nmm); }
        const nmW = nmm.w;
        const halb = nmW / 2;
        // oben am Ring; ragt der Ring oben hinaus, unten — und wenn auch das nicht passt, oben an der Kante der Bühne
        // M415: Im Tropfen-Look am oberen Rand des Tropfens (der Kreis um die Gruppe ist dort größer als die Form)
        let obenRand = s0.y - s0.r;
        let mitteX = s0.x;
        if (tropfenRef.current) {
          /* über der obersten Idee: Dort ist die Form oben rund, und die Kuppe wächst sauber aus ihr heraus.
             M429: nicht genau über DER obersten — liegen zwei fast gleich hoch, wechselte „die oberste" von Bild zu
             Bild, und der Name sprang zwischen beiden hin und her. Jetzt die Mitte der oberen Ideen, gewichtet danach,
             wie weit oben sie liegen: Sie wandert stetig, wenn eine Idee aufsteigt oder absinkt. */
          const gezogenId = zug.current?.bewegt ? zug.current.id : null;
          let o = Infinity;
          for (const [bid, k] of koerper.current) if (k.g === gid && bid !== gezogenId) o = Math.min(o, k.y - k.r - TROPFEN_RAND);
          if (o < Infinity) {
            let sw = 0; let sx = 0;
            for (const [bid, k] of koerper.current) {
              if (k.g !== gid || bid === gezogenId) continue;
              const g = Math.exp(-(k.y - k.r - TROPFEN_RAND - o) / 12);
              sw += g; sx += g * k.x;
            }
            obenRand = o; mitteX = sx / sw;
          }
        }
        // im Tropfen wächst oben eine Kuppe aus der Form, in der der Name steht; sonst sitzt er auf dem Ring
        const lh = nmm.h || 18;
        const oben = tropfenRef.current ? obenRand - lh + 10 : obenRand - 9; const unten = s0.y + s0.r - 9;
        // M422: Die Kuppe ist 9 Punkte breiter und 5 höher als der Name — so weit muss er vom Rand der Bühne bleiben
        const rk = tropfenRef.current ? 13 : 4; const ok = tropfenRef.current ? 8 : 3;
        let zy: number;
        if (tropfenRef.current) zy = Math.max(oben, ok);   // die Physik hält Platz für die Kuppe frei (M422)
        else {
          // M429: oben oder unten am Ring — mit Spielraum, sonst pendelt der Name an der Grenze zwischen beiden
          const vorher = namenSeite.current.get(gid) ?? 'o';
          const seite = (vorher === 'o' ? oben >= ok - 4 : oben >= ok + 8) ? 'o' : unten <= h - 22 ? 'u' : 'k';
          namenSeite.current.set(gid, seite);
          zy = seite === 'o' ? Math.max(oben, ok) : seite === 'u' ? unten : ok;
        }
        const zx = Math.min(Math.max(mitteX - halb, rk), Math.max(rk, w - nmW - rk));
        // M429: gleiten statt springen (nach ~⅓ s da); beim Ziehen der Gruppe direkt
        /* M496: nach der Uhr statt je Bild — vorher ein gutes Fünftel des Wegs JE BILD, ohne Obergrenze. Beim
           Einschwingen fliegen die Ideen vom Rand herein, das Ziel des Namens lief bis 1 500 Punkte je Sekunde
           voraus, und der Name folgte mit 25 Punkten je Bild (gemessen, schon ohne Last). Jetzt exponentiell mit
           Zeitkonstante NAME_TAU (bei 60 Hz wie bisher ein gutes Fünftel je Bild) und höchstens NAME_TEMPO Punkte je
           Millisekunde: Der Name gleitet hinterher, statt zu fliegen — auf jedem Gerät gleich schnell. */
        const alt = namenLage.current.get(gid);
        let x = zx; let y = zy;
        if (!sofort && alt && gruppeImZug.current !== gid) {
          const f = 1 - Math.exp(-dt / NAME_TAU);
          let sx = (zx - alt.x) * f; let sy = (zy - alt.y) * f;
          const weg = Math.hypot(sx, sy); const max = NAME_TEMPO * dt;
          if (weg > max) { sx *= max / weg; sy *= max / weg; }
          x = alt.x + sx; y = alt.y + sy;
        }
        if (Math.abs(zx - x) < 0.15) x = zx;
        if (Math.abs(zy - y) < 0.15) y = zy;
        namenLage.current.set(gid, { x, y });
        namenRest.current = Math.max(namenRest.current, Math.abs(zx - x), Math.abs(zy - y));
        const tf = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        if (nm.style.transform !== tf) nm.style.transform = tf;
        const kf = kopfFormen.current.get(gid);
        // M543: die Kuppe wächst mit ihrem Tropfen (und schmilzt im Wirbel weg)
        if (kf) { const da = daVon(gid); const kb = (nmW + 18) * da; const kh = (lh + 10) * da; formSetzen(kf, x - 9 + (nmW + 18 - kb) / 2, y - 5 + (lh + 10 - kh) / 2, kb, kh); }
      }
    }
    // M596: die Tropfen im selben Bild malen (WebGL) — nur, wenn sich ihr Bild geändert hat
    if (tropfenRef.current) glRef.current?.zeichnen();
    return weit;
  }, [gross, scheibe]);

  /* M429: Zeitpunkt des letzten Anstoßes (neue Idee, Ziehen, andere Größe). Danach klingt die Bewegung ab: Anziehung
     zum eigenen Feld, Abstoßung der Gruppen und das Auflösen von Überlappungen gleichen sich auf großer Bühne nie
     ganz aus — die Gruppen drehten sich endlos langsam umeinander („ein stetiges Wabern").
     M616: gezählt in GERECHNETER Zeit (`SCHRITT_MS` je Schritt, siehe bild), nicht mehr nach der Uhr: Braucht ein Bild
     länger als SCHRITT_MAX_MS, läuft die Physik in Zeitlupe — die Kräfte waren dann nach der Uhr schon abgeklungen, bevor
     die Blasen angekommen waren, und sie blieben unterwegs stehen (auf dem GitHub-Rechner 23 Punkte neben ihrer
     Ruhelage). Solange kein Bild länger braucht, ist beides dasselbe; dauert es noch viel länger, zählt die halbe Uhr. */
  const alter = useRef(0);
  const schritt = useCallback((): number => {
    const { w, h } = mass.current;
    const t0 = alter.current;
    /* erst lebendig (1,5 s), dann klingen die Kräfte ab und sind nach 5 s aus — nach der Zeit, nicht nach Bildern: Ein
       langsames Gerät zeichnet weniger Bilder je Sekunde und käme sonst viel später zur Ruhe. Nur die
       Geschwindigkeit zu dämpfen genügte nicht: Die Kräfte schoben Blase gegen Blase, das Auflösen der Überlappung
       schob zurück — und dabei rutschten sie seitlich aneinander vorbei, die Gruppen kreisten weiter. */
    const kuehl = t0 < 1500 ? 1 : Math.max(0, 1 - (t0 - 1500) / 3500);
    /** M591: Gelee und Hals — nur im Tropfen-Look und ohne „Bewegung reduzieren" */
    const fluessig = tropfenRef.current && !ruhig;
    const daempfung = 0.86 * (0.55 + 0.45 * kuehl);
    const v0 = new Map<string, [number, number]>();
    for (const [bid, k] of koerper.current) v0.set(bid, [k.vx, k.vy]);
    const ks = [...koerper.current.entries()];
    const gezogen = zug.current?.id;
    // 1) Kräfte: jede Blase zu ihrem Anker — große etwas stärker (sie sammeln sich in der Mitte, kleine legen sich
    //    außen an); Gruppen als Ganzes auseinander, in sich zusammen; freie aus den Feldern der Gruppen
    let rMax = 1;
    for (const [, k] of ks) if (k.ziel > rMax) rMax = k.ziel;
    /* M543: Wirbel — statt zu ihren Feldern kreisen alle Blasen um die Mitte der Bühne (eine Runde in WIRBEL_RUNDE_MS)
       und legen sich dabei sanft auf einen Kreis: ein Karussell. Auf einen Haufen in der Mitte gezogen, verkeilten sie
       sich (die inneren standen still, die äußeren schoben sich vorbei); auf dem Kreis laufen alle frei. Die Kraft ist so
       bemessen, dass die Dämpfung genau die gewünschte Geschwindigkeit stehen lässt; sie wächst in WIRBEL_ANLAUF_MS an. */
    const wb = wirbelAb.current;
    const anlauf = wb == null ? 0 : Math.min(1, (performance.now() - wb) / WIRBEL_ANLAUF_MS);
    const omega = ((2 * Math.PI) / WIRBEL_RUNDE_MS) * SCHRITT_MS * anlauf;
    // etwas unter der Mitte: oben links steht der Hinweis „KI gruppiert …"
    const unter = Math.min(18, h * 0.05);
    const kreis = Math.max(20, Math.min(Math.min(w, h) * 0.3, Math.min(w, h) / 2 - rMax - 14 - unter));
    for (const [bid, k] of ks) {
      // M591: Größe federt (eine neue Blase ploppt mit etwas Überschwingen auf, Stimmen lassen sie weich wachsen);
      // bei „Bewegung reduzieren" wie bisher ohne Überschwingen
      if (ruhig) k.r += (k.ziel - k.r) * 0.18;
      else { k.vr = (k.vr + (k.ziel - k.r) * 0.09) * 0.75; k.r += k.vr; if (Math.abs(k.vr) < 0.01 && Math.abs(k.ziel - k.r) < 0.05) { k.r = k.ziel; k.vr = 0; } }
      if (bid === gezogen) { k.vx = 0; k.vy = 0; continue; }
      if (wb != null) {
        const dx = k.x - w / 2; const dy = k.y - (h / 2 + unter); const dist = Math.hypot(dx, dy) || 1;
        const schub = omega * Math.max(dist, kreis * 0.5) * ((1 - daempfung) / daempfung);
        const hin = (kreis - dist) * 0.003 * anlauf;
        k.vx += (-dy / dist) * schub + (dx / dist) * hin;
        k.vy += (dx / dist) * schub + (dy / dist) * hin;
        continue;
      }
      // M591: auf dem Treppchen hat jede Idee ihren eigenen Platz (fester gezogen, sie soll dort stehen)
      const pa = podAnker.current.get(bid);
      const a = pa ?? anker(treppRef.current ? null : k.g);
      const zugkraft = pa ? 0.03 : 0.0045 + 0.004 * (k.ziel / rMax);
      k.vx += (a.x - k.x) * zugkraft; k.vy += (a.y - k.y) * zugkraft;
    }
    const gs = gruppenRef.current;
    if (gs.length && wb == null && !treppRef.current) {
      /* M543: Wie fest steht jede Gruppe schon (Mittel der Tropfen-Ränder ihrer Ideen, 0…1)? Bekommen verstreute Ideen eine
         neue Gruppe (Ergebnis der KI), ist der Kreis um sie riesig — als Ganzes abgestoßen und in die Bühne geschoben,
         flogen sie im ersten Augenblick bis zu 40 Punkte je Bild. Diese Kräfte wachsen jetzt mit der Gruppe heran; bis
         dahin zieht jede Idee allein zu ihrem Feld. In Ruhe sind alle Gruppen fest (1) — dort ändert sich nichts. */
      const festSumme = new Map<string, number>(); const festZahl = new Map<string, number>();
      for (const [bid, k] of ks) if (k.g && bid !== gezogen) { festSumme.set(k.g, (festSumme.get(k.g) ?? 0) + k.rand); festZahl.set(k.g, (festZahl.get(k.g) ?? 0) + 1); }
      const fest = (g: string): number => { const n = festZahl.get(g); return n ? festSumme.get(g)! / n : 1; };
      const sch = gs.map((g) => ({ g, s: scheibe(g, zug.current?.bewegt ? zug.current.id : undefined), f: fest(g) }));
      for (let i = 0; i < sch.length; i++) {
        for (let j = i + 1; j < sch.length; j++) {
          const a = sch[i].s; const b = sch[j].s;
          let dx = b.x - a.x; let dy = b.y - a.y; let dist = Math.hypot(dx, dy);
          // M415: Tropfen brauchen Luft, sonst flössen benachbarte Gruppen ineinander
          const tiefe = a.r + b.r + (tropfenRef.current ? 30 : 8) - dist;
          if (tiefe <= 0) continue;
          if (dist < 0.01) { dx = 1; dy = 0; dist = 1; }
          // M429: sanfter als zuvor (0,11) — die Gruppen schoben sich gegenseitig an, statt nur Abstand zu halten
          const ff = sch[i].f * sch[j].f;
          // M543: höchstens 50 Punkte Tiefe — ein riesiger Kreis um eben verstreute Ideen schleuderte sie sonst davon
          const tf = Math.min(tiefe, 50);
          const sx = (dx / dist) * tf * 0.08 * ff; const sy = (dy / dist) * tf * 0.08 * ff;
          for (const [bid, k] of ks) {
            if (bid === gezogen) continue;
            if (k.g === sch[i].g) { k.vx -= sx; k.vy -= sy; } else if (k.g === sch[j].g) { k.vx += sx; k.vy += sy; }
          }
        }
      }
      for (const { g, s: c, f } of sch) {
        // … und als Ganzes in die Bühne: Ragt der Ring über einen Rand, rückt die ganze Gruppe herein
        // M422: im Tropfen-Look oben mit Platz für die Kuppe des Namens
        const oben = tropfenRef.current ? 3 + TROPFEN_KUPPE : 3;
        const rx = c.x - c.r < 3 ? 3 - (c.x - c.r) : c.x + c.r > w - 3 ? (w - 3) - (c.x + c.r) : 0;
        const ry = c.y - c.r < oben ? oben - (c.y - c.r) : c.y + c.r > h - 3 ? (h - 3) - (c.y + c.r) : 0;
        const rxf = Math.max(-50, Math.min(50, rx)) * 0.05 * f; const ryf = Math.max(-50, Math.min(50, ry)) * 0.05 * f;   // M543: ebenso begrenzt
        for (const [bid, k] of ks) if (k.g === g && bid !== gezogen && bid !== hervorRef.current) { k.vx += (c.x - k.x) * 0.012 + rxf; k.vy += (c.y - k.y) * 0.012 + ryf; }
      }
      for (const [bid, k] of ks) {
        if (k.g || bid === gezogen) continue;
        // Freie Blasen gehören in ihr eigenes Feld: aus den Feldern der Gruppen hinaus — und dabei nicht nur von
        // deren Mitte weg, sondern auch auf das eigene Feld zu (sonst bliebe eine zwischen zwei Gruppen stecken)
        const a = anker(null); const ax = a.x - k.x; const ay = a.y - k.y; const an = Math.hypot(ax, ay) || 1;
        for (const { s: c, f } of sch) {
          const dx = k.x - c.x; const dy = k.y - c.y; const dist = Math.hypot(dx, dy) || 1;
          const tiefe = (c.r + k.r + (tropfenRef.current ? 22 : 4) - dist) * f;
          if (tiefe > 0) { const tf = Math.min(tiefe, 60); k.vx += (dx / dist) * tf * 0.05 + (ax / an) * Math.min(tiefe, 40) * 0.05; k.vy += (dy / dist) * tf * 0.05 + (ay / an) * Math.min(tiefe, 40) * 0.05; }   // M543: begrenzt wie oben
        }
      }
    }
    // 2) Bewegen (gedämpft) — M429: die Kräfte dieses Bilds nur zum Anteil, den das Abklingen noch zulässt
    let energie = 0;
    for (const [bid, k] of ks) {
      if (bid !== gezogen) {
        const vorKraft = v0.get(bid);
        if (vorKraft && kuehl < 1) { k.vx = vorKraft[0] + (k.vx - vorKraft[0]) * kuehl; k.vy = vorKraft[1] + (k.vy - vorKraft[1]) * kuehl; }
        k.vx *= daempfung; k.vy *= daempfung;
        if (kuehl === 0) { k.vx = 0; k.vy = 0; }
        // nie schneller als gut ein Radius je Bild (sonst spränge eine geworfene Blase durch andere hindurch)
        const v = Math.hypot(k.vx, k.vy); const vMax = Math.max(18, k.r * 1.2);
        if (v > vMax) { k.vx *= vMax / v; k.vy *= vMax / v; }
        k.x += k.vx; k.y += k.vy;
      }
      energie += k.vx * k.vx + k.vy * k.vy + Math.abs(k.ziel - k.r) * 0.05 + Math.abs(k.vr);
    }
    // 3) Überlappungen auflösen — als Letztes und zweimal, damit im Ruhezustand wirklich keine bleibt —, dann die
    //    Wände. Jede Blase weicht im umgekehrten Verhältnis ihrer Masse (Fläche): Eine große schiebt eine kleine
    //    beiseite und rührt sich selbst kaum. Die gezogene Blase schwebt über den anderen — sie soll irgendwo
    //    fallen gelassen werden können (auf eine Gruppe, auf eine andere Blase), statt alles vor sich herzuschieben.
    for (let runde = 0; runde < 2; runde++) {
      for (let i = 0; i < ks.length; i++) {
        if (ks[i][0] === gezogen) continue;
        for (let j = i + 1; j < ks.length; j++) {
          if (ks[j][0] === gezogen) continue;
          const a = ks[i][1]; const b = ks[j][1];
          let dx = b.x - a.x; let dy = b.y - a.y; let dist = Math.hypot(dx, dy);
          // gleiche Gruppe: dicht an dicht; freie Tropfen mit Luft (sonst verschmölzen sie); sonst etwas Abstand
          const soll = a.r + b.r + (a.g === b.g ? (a.g || !tropfenRef.current ? 4 : 18) : tropfenRef.current ? 22 : 12);
          if (dist >= soll) continue;
          if (dist < 0.01) { dx = zahlAus(ks[i][0]) - 0.5; dy = zahlAus(ks[j][0]) - 0.5; dist = Math.hypot(dx, dy) || 1; }
          const nx = dx / dist; const ny = dy / dist; const tiefe = soll - dist;
          // M591: In einer Gruppe platten sich zwei Blasen beim Schieben aneinander ab (Gelee), statt hart abzuprallen
          if (fluessig && runde === 0 && a.g && a.g === b.g) {
            const q = Math.min(0.13, (tiefe / Math.min(a.r, b.r)) * 0.9); const w = Math.atan2(ny, nx);
            anstossen(a.gel, w, -q); anstossen(b.gel, w, -q);
          }
          const ma = a.r * a.r; const mb = b.r * b.r;
          const ta = mb / (ma + mb);          // Anteil, den a weicht
          a.x -= nx * tiefe * ta; a.y -= ny * tiefe * ta;
          b.x += nx * tiefe * (1 - ta); b.y += ny * tiefe * (1 - ta);
          // was aufeinander zuläuft, tauscht Schwung (nach Masse) und verliert dabei etwas — sonst federten die Blasen ewig
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) { const st = rel * 0.9; a.vx += nx * st * ta; a.vy += ny * st * ta; b.vx -= nx * st * (1 - ta); b.vy -= ny * st * (1 - ta); }
        }
      }
      const hu = hoeheFrei(h);
      for (const [bid, k] of ks) {
        if (bid === gezogen) continue;
        // M422: Im Tropfen-Look ragt die Form einer Gruppe um TROPFEN_RAND über ihre Ideen hinaus, und oben wächst die
        // Kuppe mit dem Namen heraus. Beides gehört in die Bühne — sonst schnitt deren Kante den Tropfen glatt ab
        // (und der Name wich nach unten aus, mitten in die Nachbargruppe).
        // M543: so weit, wie der Tropfen-Rand gerade steht (k.rand) — sonst stieß die Wand eine Idee, die eben in eine
        // Gruppe kam, in einem Bild um Rand und Kuppe (40 Punkte) zurück
        const anteil = tropfenRef.current && k.g ? k.rand : 0;
        const rand = (TROPFEN_RAND + 2) * anteil;
        const kuppe = TROPFEN_KUPPE * anteil;
        const xMin = k.r + 4 + rand; const xMax = Math.max(xMin, w - k.r - 4 - rand);
        const yMin = k.r + 4 + rand + kuppe; const yMax = Math.max(yMin, hu - k.r - 4 - rand);
        // weich von der Wand zurück
        if (k.x < xMin) { k.x = xMin; if (k.vx < 0) k.vx *= -0.35; } else if (k.x > xMax) { k.x = xMax; if (k.vx > 0) k.vx *= -0.35; }
        if (k.y < yMin) { k.y = yMin; if (k.vy < 0) k.vy *= -0.35; } else if (k.y > yMax) { k.y = yMax; if (k.vy > 0) k.vy *= -0.35; }
      }
    }
    if (fluessig) fluessigSchritt(ks, gezogen);
    return ks.length ? energie / ks.length : 0;
  }, [anker, scheibe, fluessigSchritt, ruhig]);

  /** M415: Lage aller Blasen vor 20 Bildern — für die Ruhe über ein Fenster (siehe bild) */
  const fenster = useRef<{ n: number; lage: Map<string, [number, number]> }>({ n: 0, lage: new Map() });
  const wecken = useCallback(() => {
    ruhe.current = 0;
    alter.current = 0;
    fenster.current = { n: 0, lage: new Map() };
    if (ruhig) { for (let i = 0; i < 400; i++) if (schritt() < 0.002 && i > 30) break; zeichnen(true); return; }
    if (lauf.current != null) return;
    /* M496: Die Physik rechnet in festen Schritten von SCHRITT_MS (je Schritt dieselben Kräfte, Dämpfung und
       Höchsttempo wie zuvor je Bild bei 60 Hz). Vorher genau ein Schritt je Bild: Auf einem langsamen Gerät mit
       30 Bildern je Sekunde liefen die Blasen halb so schnell, während das Abklingen nach der Uhr lief — sie kamen
       an anderer Stelle zur Ruhe als auf einem schnellen. Jetzt so viele Schritte, wie Zeit vergangen ist; mehr als
       SCHRITT_MAX_MS am Stück holt sie nicht nach (dann lieber Zeitlupe als ein Satz über die halbe Bühne).
       Gerundet, nicht abgeschnitten: Bei 60 Hz schwankt der Abstand der Bilder um 16,7 ms — mit `while (vorrat ≥
       Schritt)` fielen dann mal zwei Schritte, mal keiner in ein Bild (gemessen: doppelter Satz einer Blase). Der
       Rest bleibt so zwischen −½ und +½ Schritt, und bei 60 Hz rechnet jedes Bild genau einen. */
    let letzt: number | null = null; let vorrat = 0;
    const bild = (jetzt: number) => {
      const echt = letzt == null ? SCHRITT_MS : Math.max(0, jetzt - letzt);
      const dt = Math.min(SCHRITT_MAX_MS, echt);
      letzt = jetzt; vorrat += dt;
      const fe = fenster.current;
      const schritte = Math.round(vorrat / SCHRITT_MS);
      vorrat -= schritte * SCHRITT_MS;
      for (let n = 0; n < schritte; n++) {
        const vor = [...koerper.current.values()].map((k) => [k.x, k.y, k.r]);
        const e = schritt(); alter.current += SCHRITT_MS;
        // M415: Ruhe auch dann, wenn sich je Schritt kaum noch etwas bewegt — vorher krochen die Blasen um
        // Hundertstel Punkte weiter (zwei Kräfte im Gleichgewicht), und die Rechnung lief endlos; im Tropfen-Look
        // zeichnete der Filter so jedes Bild neu
        let schub = 0; let i = 0;
        for (const k of koerper.current.values()) { const v = vor[i++]; if (v) schub = Math.max(schub, Math.abs(k.x - v[0]), Math.abs(k.y - v[1]), Math.abs(k.r - v[2])); }
        // M429: … und kein Name gleitet noch zu seinem Platz
        ruhe.current = (e < 0.004 || schub < 0.1) && !zug.current && namenRest.current < 0.3 && randRest.current === 0 && fluessigRuht() ? ruhe.current + 1 : 0;
        // M415: … oder über 20 Schritte hinweg hat sich keine Blase um mehr als einen Punkt bewegt. Eine Blase, die
        // gegen ihre Nachbarin drückt, pendelt sonst im Takt weniger Schritte auf der Stelle (Energie hoch, Weg null).
        if (++fe.n % 20 === 0) {
          let netto = 0;
          for (const [kid, k] of koerper.current) { const alt = fe.lage.get(kid); netto = Math.max(netto, alt ? Math.hypot(k.x - alt[0], k.y - alt[1]) : Infinity); fe.lage.set(kid, [k.x, k.y]); }
          if (fe.n >= 60 && netto < 1 && !zug.current && namenRest.current < 0.3 && randRest.current === 0 && fluessigRuht()) ruhe.current = 46;
        }
      }
      // M616: Zeitlupe höchstens auf das Doppelte — nach zehn Sekunden sind die Kräfte auch auf dem langsamsten Gerät aus
      alter.current += Math.max(0, Math.min(1000, echt) / 2 - schritte * SCHRITT_MS);
      zeichnen(false, dt);
      /* M543: Wirbel — die Kräfte klingen nicht ab, die Bühne kommt nicht zur Ruhe, solange die KI rechnet. Liegt die
         Bühne außerhalb des Bilds, hält er an (kein Rechnen für niemanden); zurück im Bild läuft er weiter (wecken). */
      if (wirbelAb.current != null) {
        alter.current = 0; ruhe.current = 0;
        lauf.current = imBild.current ? requestAnimationFrame(bild) : null;
        return;
      }
      // M429: Sind die Kräfte ausgeklungen (fünf Sekunden nach dem letzten Anstoß), steht alles — sofern gerade nichts
      // gezogen wird und kein Name mehr zu seinem Platz gleitet
      if (alter.current > 5000 && !zug.current && namenRest.current < 0.3 && randRest.current === 0 && fluessigRuht()) ruhe.current = 46;
      if (ruhe.current > 45) { lauf.current = null; return; }   // alles ruht: Schluss mit Rechnen
      lauf.current = requestAnimationFrame(bild);
    };
    lauf.current = requestAnimationFrame(bild);
  }, [ruhig, schritt, zeichnen, fluessigRuht]);
  useEffect(() => () => { if (lauf.current != null) cancelAnimationFrame(lauf.current); }, []);
  // M415: Darstellung gewechselt (oder Liste zu): neue Abstände, und die Scheiben der Tropfen brauchen ihre Lage
  useEffect(() => { wecken(); }, [tropfen, liste, wecken]);
  /* M543: Wirbel an und aus. Aus heißt: Die Kräfte zu den Feldern greifen wieder, die Blasen fließen aus dem Kreisen
     zu ihren (neuen) Gruppen — oder bei einem Fehler ruhig an ihren alten Platz. Bei reduzierter Bewegung kein Wirbel. */
  const wirbelt = kiSichtbar && !liste && !ruhig;
  useEffect(() => {
    wirbelAb.current = wirbelt ? performance.now() : null;
    wecken();
    if (!wirbelt) return;
    const el = buehne.current;
    const io = el && typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((e) => { imBild.current = e.some((x) => x.isIntersecting); if (imBild.current) wecken(); }, { rootMargin: '120px' })
      : null;
    if (el && io) io.observe(el);
    return () => { io?.disconnect(); imBild.current = true; };
  }, [wirbelt, wecken]);

  /**
   * Radien an den Platz anpassen: Die Blasen sollen die Bühne gut füllen, aber nie überfüllen — zusammen höchstens
   * gut ein Drittel der Fläche (bei Gruppen etwas weniger, die Ringe brauchen Luft). Wenige Blasen auf einer
   * großen Bühne (Folie) dürfen wachsen.
   */
  const blasenRef = useRef(blasen);
  blasenRef.current = blasen;
  /** M591: der Satz je Blase (Zeilen, Schrift) — gerechnet in radienSetzen, gezeichnet in der Blase */
  const satzRef = useRef(new Map<string, Satz & { text: string }>());
  const [, setSatzTakt] = useState(0);
  const zuRef = useRef(zu);
  zuRef.current = zu;
  /**
   * M591: Der Satz einer hervorgehobenen Idee: der ganze Text bei mindestens 16 Punkten (Folie 22), die Blase so groß
   * wie nötig (aber mindestens gut ein Drittel größer als sonst, höchstens 44 % der kurzen Bühnenseite). Unten bleibt
   * ein Rand für Punkte und Gruppe (`.bub-detail`): Die Zeilen werden für 86 % des Radius gesetzt.
   */
  const satzHervor = useCallback((text: string, r0: number, schrift: string): Satz => {
    // M608: unter der Idee steht ihr Gespräch — die Blase wächst nur in den Platz darüber
    const { w } = mass.current; const h = Math.max(120, hoeheFrei(mass.current.h) - kommPlatz.current);
    const fsMin = gross ? 22 : 16;
    const rMax = Math.max(20, Math.min(Math.min(w, h) * 0.44, Math.min(w, h) / 2 - 6));   // nie über den Rand der Bühne
    let rr = Math.min(rMax, Math.max(r0 * 1.35, 56));
    const satz = (r: number) => blasenSatz(text, r * 0.86, { fsMax: fsMin + 4, fsMin, messen: (x) => wortBreite(x, schrift), wachsen: false });
    let s = satz(rr);
    // wächst, bis der Text ganz drin steht — und vor einer Trennung im Wort lieber noch ein Stück (höchstens um die Hälfte)
    const rTrenn = Math.min(rMax, rr * 1.5);
    while ((s.gekuerzt && rr < rMax) || (s.trenn.some(Boolean) && rr < rTrenn)) {
      const r2 = Math.min(s.gekuerzt ? rMax : rTrenn, rr * 1.1);
      const s2 = satz(r2);
      if (!s.gekuerzt && s2.trenn.some(Boolean) && r2 >= rTrenn) break;   // auch größer bliebe die Trennung: dann die kleinere
      rr = r2; s = s2;
    }
    // passt es auch so nicht (sehr langer Text), läuft der ganze Text in der Blase und lässt sich dort lesen (scrollen)
    return { ...s, r: rr, ...(s.gekuerzt ? { scroll: true } : {}) };
  }, [gross]);
  const radienSetzen = useCallback(() => {
    const { w, h } = mass.current;
    const bs = blasenRef.current;
    // M591: Stimmen machen eine Blase größer — aber nicht, solange der Zwischenstand verborgen ist (sonst verriete
    // die Größe, was die anderen vergeben haben; auch die eigenen Punkte zeigen sich nur an der Blase)
    const roh = bs.map((b) => blasenRadius(stillRef.current ? { ...b, punkte: 0 } : b, bs.length, 1));
    const flaeche = roh.reduce((s, r) => s + Math.PI * r * r, 0);
    const voll = flaeche / Math.max(1, w * h);
    freiRef.current = gruppenRef.current.length > 0 && bs.some((b) => !b.gruppe);
    const anzahlFelder = gruppenRef.current.length + (freiRef.current ? 1 : 0);
    const ziel = anzahlFelder > 1 ? 0.3 : 0.38;
    let f = voll > ziel ? Math.sqrt(ziel / voll) : gross ? Math.min(1.7, Math.sqrt(ziel / Math.max(voll, 0.01))) : 1;
    // keine Blase breiter als die halbe kurze Seite
    const groesste = Math.max(0, ...roh) * f;
    if (groesste > Math.min(w, h) * 0.3) f *= (Math.min(w, h) * 0.3) / groesste;
    // Mit Gruppen zählt nicht die Fläche der Blasen, sondern die der FELDER: Jede Gruppe braucht den Kreis um ihre
    // Blasen (zwei Blasen nebeneinander füllen ihn nur zur Hälfte). Alle Felder zusammen sollen gut die halbe
    // Bühne belegen — dann stehen sie nebeneinander, ohne über den Rand oder ineinander zu ragen.
    if (anzahlFelder > 1) {
      const zonen = new Map<string, number[]>();
      for (const g of gruppenRef.current) zonen.set(g, []);
      bs.forEach((b, i) => { const k = b.gruppe && zonen.has(b.gruppe) ? b.gruppe : ''; if (!zonen.has(k)) zonen.set(k, []); zonen.get(k)!.push(roh[i]); });
      const belegt = (ff: number): number => { let a = 0; for (const rs of zonen.values()) { const r = feldRadius(rs.map((x) => x * ff)); a += Math.PI * r * r; } return a; };
      // M422: im Tropfen-Look ohne den Streifen, den Rand und Namenskuppe an den Kanten brauchen
      const platz = (tropfenRef.current ? Math.max(1, w - 2 * (TROPFEN_RAND + 6)) * Math.max(1, h - 2 * (TROPFEN_RAND + 6) - TROPFEN_KUPPE) : w * h) * 0.5;
      if (belegt(f) > platz) {
        let lo = f * 0.25; let hi = f;
        for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (belegt(m) > platz) hi = m; else lo = m; }
        f = lo;
      }
    }
    const schrift = getComputedStyle(document.body).fontFamily;
    /* M591: Keine Blase größer, als die Bühne hoch und breit ist (abzüglich Wandabstand) — in einer kleinen Karte, deren
       Schrittleiste umbricht, wuchs eine Blase für ihren Text über die Unterkante hinaus und wurde angeschnitten */
    const rGrenze = Math.max(10, Math.min(w, h) / 2 - 6);
    const da = new Set(bs.map((b) => b.id));
    const effektAn = !ruhig && imBild.current && !!effekte.current;
    for (const [kid, k] of [...koerper.current.entries()]) {
      if (da.has(kid)) continue;
      // M591: gelöscht (nicht nur verschmolzen oder verdeckt) — die Blase platzt; Strg+Z holt sie rückwärts zurück
      if (ideenRef.current[kid]?.weg) {
        const farbe = formen.current.get(kid)?.style.background || knoten.current.get(kid)?.style.getPropertyValue('--bub-farbe') || 'var(--bub-frei-1)';
        if (effektAn) platzen(effekte.current!, k.x, k.y, k.r, farbe);
        if (geplatzt.current.size > 40) geplatzt.current.clear();
        geplatzt.current.set(kid, { x: k.x, y: k.y, r: k.r, farbe, t: Date.now() });
      }
      koerper.current.delete(kid);
    }
    // M591: Siegertreppchen — die besten Ideen bekommen ihren Platz auf dem Podest, die übrigen rücken klein nach oben
    podAnker.current.clear();
    let plan: ReturnType<typeof treppchenPlan> | null = null;
    if (treppRef.current) {
      plan = treppchenPlan(w, h, platzRef.current);
      for (const b of bs) { const a = plan.anker.get(b.id); podAnker.current.set(b.id, a ?? plan.rest); }
    }
    // M591: die hervorgehobene Idee rückt in die Mitte (über die Leiste unten, die beim Wählen erscheint)
    // M608: … mit Gespräch darunter in die Mitte des Platzes darüber
    if (hervorRef.current) podAnker.current.set(hervorRef.current, { x: w / 2, y: kommPlatz.current ? Math.max(60, hoeheFrei(h) - kommPlatz.current) * 0.5 : hoeheFrei(h) * 0.47 });
    const kl = plan ? plan.kloetze : [];
    if (JSON.stringify(kl) !== JSON.stringify(kloetzeRef.current)) { kloetzeRef.current = kl; setKloetze(kl); }
    for (const k of [...satzRef.current.keys()]) if (!da.has(k)) satzRef.current.delete(k);
    let satzNeu = false;
    bs.forEach((b, i) => {
      /* M591: Der Text wird gesetzt, statt getrennt: Zeilen an Wortgrenzen, Schrift so groß wie möglich (mindestens
         SCHRIFT_MIN), wenn nötig wächst die Blase ein wenig, sonst endet der Text mit „…" (lib/bubblesSatz.ts). Einmal
         je Text und Zielgröße — zeichnen() skaliert die Schrift danach nur noch mit dem Radius. */
      const text = zuRef.current(b) ? '•••' : b.text;
      const pa = plan?.anker.get(b.id);
      const rz0 = plan ? (pa ? Math.min(roh[i] * f * 1.2, pa.rMax) : roh[i] * f * 0.6) : roh[i] * f;
      // M591: Hebt jemand eine Idee hervor, treten die anderen zurück (kleiner, gedimmt per CSS)
      const rz = hervorRef.current && hervorRef.current !== b.id ? rz0 * 0.72 : rz0;
      const satz = hervorRef.current === b.id ? satzHervor(text, rz0, schrift) : blasenSatz(text, Math.min(rGrenze, Math.max(14, rz)), { fsMax: gross ? 26 : 16, fsMin: gross ? SCHRIFT_MIN_GROSS : SCHRIFT_MIN, messen: (x) => wortBreite(x, schrift), rMax: rGrenze });
      const zielR = satz.r;
      const alt0 = satzRef.current.get(b.id);
      if (!alt0 || alt0.text !== text || alt0.zeilen.join('\n') !== satz.zeilen.join('\n') || alt0.gekuerzt !== satz.gekuerzt) satzNeu = true;
      satzRef.current.set(b.id, { ...satz, text });
      const auf = b.ids.some((x) => startAuf.current.has(x));
      for (const x of b.ids) startAuf.current.delete(x);
      const k = koerper.current.get(b.id);
      if (k) {
        // M591: in eine Gruppe gefallen — der Tropfen schwappt nach, die Nachbarn in der Gruppe wackeln mit
        if (b.gruppe && k.g !== b.gruppe && tropfenRef.current && !ruhig) {
          schubsen(k.gel, zahlAus(`${b.id}|${b.gruppe}`) * Math.PI, 0.11);
          for (const o of koerper.current.values()) if (o !== k && o.g === b.gruppe) schubsen(o.gel, Math.atan2(o.y - k.y, o.x - k.x), 0.05);
        }
        k.ziel = zielR; k.g = b.gruppe; return;
      }
      // M591: eben hier eingetippt — sie steigt aus dem Eingabefeld (unten) in einem kleinen Bogen auf und ploppt auf
      if (auf && !ruhig) {
        const seit = (zahlAus(`auf|${b.id}`) - 0.5) * 2;
        const kn: Koerper = { x: w / 2 + seit * w * 0.12, y: h - zielR * 0.25, vx: -seit * 3, vy: -Math.min(17, h * 0.045), r: zielR * 0.3, ziel: zielR, g: b.gruppe, rand: b.gruppe ? 1 : 0, gel: geleeNeu(), ph: zahlAus(`ph|${b.id}`), ox: 0, oy: 0, leb: 1, vr: 0 };
        schubsen(kn.gel, Math.PI / 2, 0.14);   // wackelt beim Aufsteigen
        koerper.current.set(b.id, kn);
        return;
      }
      // M591: mit Strg+Z zurückgeholt — sie entsteht, wo sie geplatzt ist, die Tröpfchen kommen zusammen
      const alt = geplatzt.current.get(b.id);
      if (alt && Date.now() - alt.t < 120_000) {
        geplatzt.current.delete(b.id);
        if (effektAn) platzen(effekte.current!, alt.x, alt.y, alt.r, alt.farbe, true);
        koerper.current.set(b.id, { x: alt.x, y: alt.y, vx: 0, vy: 0, r: ruhig ? zielR : zielR * 0.25, ziel: zielR, g: b.gruppe, rand: b.gruppe ? 1 : 0, gel: geleeNeu(), ph: zahlAus(`ph|${b.id}`), ox: 0, oy: 0, leb: 0, vr: 0 });
        return;
      }
      // Neue fliegen vom Rand herein — von einer Stelle, die aus ihrer Kennung folgt (auf jedem Gerät dieselbe)
      const winkel = zahlAus(b.id) * Math.PI * 2;
      // M415: per Doppelklick angelegt — sie entsteht genau dort
      const st = b.ids.map((x) => startHier.current.get(x)).find(Boolean);
      for (const x of b.ids) startHier.current.delete(x);
      koerper.current.set(b.id, st
        ? { x: st.x, y: st.y, vx: 0, vy: 0, r: zielR * 0.3, ziel: zielR, g: b.gruppe, rand: b.gruppe ? 1 : 0, gel: geleeNeu(), ph: zahlAus(`ph|${b.id}`), ox: 0, oy: 0, leb: 0, vr: 0 }
        : { x: w / 2 + Math.cos(winkel) * w * 0.42, y: h / 2 + Math.sin(winkel) * h * 0.42, vx: 0, vy: 0, r: zielR * 0.4, ziel: zielR, g: b.gruppe, rand: b.gruppe ? 1 : 0, gel: geleeNeu(), ph: zahlAus(`ph|${b.id}`), ox: 0, oy: 0, leb: 0, vr: 0 });
    });
    felderLegen();
    if (satzNeu) setSatzTakt((n) => n + 1);
    wecken();
  }, [gross, wecken, felderLegen, ruhig, satzHervor]);

  // Größe der Bühne (Layout-Maß, unabhängig vom Zoom des Boards)
  useEffect(() => {
    const el = buehne.current;
    if (!el) return;
    const messen = () => {
      const w = el.offsetWidth || 600; const h = el.offsetHeight || 360;
      if (w !== mass.current.w || h !== mass.current.h) { mass.current = { w, h }; versatz.current.clear(); radienSetzen(); }
    };
    messen();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(messen);
    ro.observe(el);
    return () => ro.disconnect();
  }, [radienSetzen]);

  // Blasen ↔ Körper abgleichen: Verschwundene fallen weg, Radius und Gruppe folgen
  // M415: nur, wenn sich an den Blasen wirklich etwas geändert hat — die Liste ist nach jedem Neuzeichnen ein neues
  // Objekt, und jedes Mal die Physik zu wecken, ließ die Blasen nie zur Ruhe kommen
  // M591: der ganze Text (nicht nur seine Länge) und ob er verdeckt ist — beides ändert den Satz der Blase
  const blasenStand = useMemo(() => JSON.stringify(blasen.map((b) => [b.id, b.gruppe, b.text, b.mal, b.punkte, zu(b)])), [blasen, zu]);
  useEffect(() => { radienSetzen(); }, [blasenStand, radienSetzen, gruppen.length]);

  // ───── M591: das Ergebnis feiern, dann das Siegertreppchen ─────
  /** von Hand zurück zur bisherigen Ansicht (gilt bis zum nächsten Wechsel der Phase) */
  const [treppchenAus, setTreppchenAus] = useState(false);
  /** gerade läuft die Feier (Siegerblase leuchtet, Konfetti) — danach stellt sich das Treppchen auf */
  const [feiert, setFeiert] = useState(false);
  const treppchen = phase === 'fertig' && rang.length > 0 && !liste && !treppchenAus && !feiert;
  treppRef.current = treppchen;
  platzRef.current = platz;
  const platzStand = useMemo(() => JSON.stringify([...platz]), [platz]);
  useEffect(() => { radienSetzen(); }, [treppchen, platzStand, radienSetzen]);
  // M591: hervorheben — neu setzen; die Blase bläht sich flüssig auf (Gelee-Schubs, die Größe federt)
  hervorRef.current = hervor;
  // M591: Leiste unten messen (nach jedem Zeichnen; sie erscheint mit einer Wahl und wächst mit ihrem Inhalt)
  useLayoutEffect(() => {
    const st = buehne.current;
    if (!st) return;
    const p = st.closest('.bub')?.querySelector<HTMLElement>('.bub-pille:not(.am-schirm)');
    let neu = 0;
    if (p && st.offsetHeight) {
      const sr = st.getBoundingClientRect(); const pr = p.getBoundingClientRect();
      neu = Math.max(0, Math.round((sr.bottom - pr.top) / (sr.height / st.offsetHeight || 1)));
    }
    if (Math.abs(neu - leiste.current) < 3) return;
    leiste.current = neu;
    radienSetzen(); wecken();
  });
  useEffect(() => {
    const k = hervor ? koerper.current.get(hervor) : undefined;
    if (k && !ruhig && tropfenRef.current) schubsen(k.gel, Math.PI / 2, 0.09);
    radienSetzen();
  }, [hervor, radienSetzen, ruhig, kommPlatzTakt]);
  const rangRef = useRef(rang);
  rangRef.current = rang;
  const phaseVor = useRef(phase);
  useEffect(() => {
    const vor = phaseVor.current;
    phaseVor.current = phase;
    if (vor === phase) return;
    setTreppchenAus(false);
    // gefeiert wird nur, wenn das Ergebnis hier gerade feststeht (nicht beim Öffnen eines ausgewerteten Boards)
    const erste = rangRef.current.filter((b) => platzRef.current.get(b.id) === 1);
    if (phase !== 'fertig' || !erste.length) return;
    // Pixi (falls er auf dem Board steht) schaut zur Siegerblase und freut sich
    const el = knoten.current.get(erste[0].id);
    if (el) { const r = el.getBoundingClientRect(); gewonnenMelden(r.left + r.width / 2, r.top + r.height / 2); }
    if (ruhig || !imBild.current || !effekte.current) return;
    setFeiert(true);
    const { w, h } = mass.current;
    // Konfetti in den Farben der Karte: der Siegerideen und der Plätze dahinter
    const farben = rangRef.current.slice(0, 4).map((b) => knoten.current.get(b.id)?.style.getPropertyValue('--bub-farbe') || '').filter(Boolean);
    const k = koerper.current.get(erste[0].id);
    konfetti(effekte.current, w, h, farben.length ? farben : ['var(--accent)'], k ? { x: k.x, y: k.y } : undefined);
    const z = window.setTimeout(() => setFeiert(false), Math.round(KONFETTI_MS * 0.75));
    return () => { window.clearTimeout(z); setFeiert(false); };
  }, [phase, ruhig]);

  // Ziehen: die Blase folgt dem Zeiger; losgelassen über einer anderen Gruppe wechselt sie dorthin
  const punkt = (e: { clientX: number; clientY: number }) => {
    const el = buehne.current!; const r = el.getBoundingClientRect();
    const s = r.width / (el.offsetWidth || 1) || 1;
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  };
  /** Was liegt an dieser Stelle der Bühne? Eine andere Blase, sonst eine Gruppe, sonst nichts (das Freie) */
  const zielAn = (p: { x: number; y: number }, ausser: string): { blase?: string; gruppe?: string } => {
    let beste: string | undefined; let ab = Infinity;
    for (const [kid, k] of koerper.current) {
      if (kid === ausser) continue;
      const a = Math.hypot(p.x - k.x, p.y - k.y);
      if (a < k.r && a < ab) { ab = a; beste = kid; }
    }
    if (beste) return { blase: beste };
    let gBeste: string | undefined; ab = Infinity;
    for (const gid of gruppenRef.current) {
      const c = scheibe(gid, ausser);     // ohne die gezogene selbst — sonst zöge sie den Ring ihrer Gruppe einfach mit
      const a = Math.hypot(p.x - c.x, p.y - c.y);
      if (a < c.r + 8 && a < ab) { ab = a; gBeste = gid; }
    }
    return gBeste ? { gruppe: gBeste } : {};
  };
  const zielZeigen = (z: { blase?: string; gruppe?: string }) => {
    const el = z.blase ? knoten.current.get(z.blase) : z.gruppe ? ringe.current.get(z.gruppe) : null;
    if (el === zielEl.current) return;
    zielEl.current?.classList.remove('ziel');
    zielEl.current = el ?? null;
    el?.classList.add('ziel');
  };
  const ziehStart = (e: React.PointerEvent, b: Blase) => {
    if (e.button !== 0) return;
    const k = koerper.current.get(b.id); if (!k) return;
    const p = punkt(e);
    zug.current = { id: b.id, dx: k.x - p.x, dy: k.y - p.y, bewegt: false, vx: 0, vy: 0, px: p.x, py: p.y, pt: e.timeStamp };
    const start = { x: e.clientX, y: e.clientY };
    const el = knoten.current.get(b.id);
    // M591: beim Abstimmen hebt ein langer Druck ohne Bewegung hervor (der kurze Klick bleibt die Stimme)
    let lang = false;
    const langZeit = phase === 'offen' && !zu(b) ? window.setTimeout(() => { if (zug.current && !zug.current.bewegt) { lang = true; setLupe((l) => (l === b.id ? null : b.id)); } }, 450) : 0;
    const bewegen = (ev: PointerEvent) => {
      const z = zug.current; if (!z) return;
      if (!z.bewegt && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
      if (!z.bewegt) { z.bewegt = true; el?.classList.add('zieht'); window.clearTimeout(langZeit); }
      const q = punkt(ev); const kk = koerper.current.get(z.id);
      if (kk) { kk.x = q.x + z.dx; kk.y = q.y + z.dy; }
      // Schwung mitschreiben (geglättet) — beim Loslassen fliegt die Blase weiter
      const jetzt0 = ev.timeStamp; const dt = Math.max(8, jetzt0 - z.pt);
      z.vx = z.vx * 0.6 + ((q.x - z.px) / dt) * 16 * 0.4; z.vy = z.vy * 0.6 + ((q.y - z.py) / dt) * 16 * 0.4;
      z.px = q.x; z.py = q.y; z.pt = jetzt0;
      if (!fest) zielZeigen(zielAn(q, z.id));
      wecken();
    };
    const ende = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', bewegen); window.removeEventListener('pointerup', ende); window.removeEventListener('pointercancel', ende);
      const z = zug.current; zug.current = null;
      el?.classList.remove('zieht'); zielZeigen({});
      window.clearTimeout(langZeit);
      if (!z) return;
      if (!z.bewegt) { if (!lang) tippen(b); return; }
      const kk = koerper.current.get(z.id);
      // Wurf: nur, wenn der Zeiger bis zuletzt in Bewegung war (M616: Zeit der Ereignisse, nicht der Verarbeitung — hängt das
      // Gerät dazwischen kurz, wurde aus dem Wurf sonst ein Ablegen)
      if (kk && ev.timeStamp - z.pt < 90) { kk.vx = Math.max(-32, Math.min(32, z.vx * 1.3)); kk.vy = Math.max(-32, Math.min(32, z.vy * 1.3)); }
      if (kk && !fest && ev.type !== 'pointercancel') {
        const ziel = zielAn(punkt(ev), z.id);
        if (ziel.blase) {
          const andere = blasenRef.current.find((x) => x.id === ziel.blase);
          if (andere?.gruppe) { if (andere.gruppe !== b.gruppe) inGruppe(b, andere.gruppe); }
          else if (andere) setFallen({ was: b.id, auf: andere.id });    // zwei freie Ideen: nachfragen, was gemeint ist
        } else if (ziel.gruppe) { if (ziel.gruppe !== b.gruppe) inGruppe(b, ziel.gruppe); }
        else if (b.gruppe) inGruppe(b, null);                           // ins Freie gezogen: heraus aus der Gruppe
      }
      wecken();
    };
    window.addEventListener('pointermove', bewegen); window.addEventListener('pointerup', ende); window.addEventListener('pointercancel', ende);
  };
  /** Eine Gruppe an ihrem Namen fassen und verschieben (nur auf diesem Gerät); ein Tipp öffnet ihre Möglichkeiten */
  const gruppeZiehen = (e: React.PointerEvent, gid: string) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    const c0 = scheibe(gid); const p0 = punkt(e);
    let bewegt = false;
    const bewegen = (ev: PointerEvent) => {
      if (!bewegt && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
      bewegt = true;
      const q = punkt(ev);
      versatz.current.set(gid, { x: c0.x + (q.x - p0.x), y: c0.y + (q.y - p0.y) });
      gruppeImZug.current = gid;
      wecken();
    };
    const ende = () => {
      gruppeImZug.current = null;
      window.removeEventListener('pointermove', bewegen); window.removeEventListener('pointerup', ende); window.removeEventListener('pointercancel', ende);
      if (!bewegt) { setGWahl((g) => (g === gid ? null : gid)); setWahl(null); setMenue(false); setFallen(null); }
    };
    window.addEventListener('pointermove', bewegen); window.addEventListener('pointerup', ende); window.addEventListener('pointercancel', ende);
  };
  const tippen = (b: Blase) => {
    if (phase === 'offen' && !fest) { stimme(b, 1); return; }
    if (zu(b)) { showToast('Diese Idee ist noch verdeckt – sie wird sichtbar, sobald die Sammlung endet.'); return; }
    setWahl((w) => (w === b.id ? null : b.id)); setMenue(false); setBearbeite(null); setGWahl(null); setFallen(null);
  };
  // Verschwundenes vergessen
  // (Eine eben angelegte Gruppe kommt erst mit dem nächsten Durchlauf in den Daten an — darum wird die Wahl hier
  //  nicht „aufgeräumt": gGewaehlt ist einfach leer, solange es die Gruppe nicht gibt.)
  useEffect(() => { if (fallen && !(blasen.some((b) => b.id === fallen.was) && blasen.some((b) => b.id === fallen.auf))) setFallen(null); }, [fallen, blasen]);
  // Eine Idee wurde ein weiteres Mal genannt (oder hat Punkte bekommen): Die Blase gibt einen kurzen Puls ab
  const gewicht = useRef(new Map<string, number>());
  useEffect(() => {
    for (const b of blasen) {
      const neu = b.mal * 1000 + b.punkte; const alt = gewicht.current.get(b.id);
      gewicht.current.set(b.id, neu);
      if (alt !== undefined && neu > alt && !ruhig) {
        knoten.current.get(b.id)?.animate?.([{ boxShadow: '0 0 0 0 rgba(255,255,255,.95)' }, { boxShadow: '0 0 0 16px rgba(255,255,255,0)' }], { duration: 620, easing: 'ease-out' });
      }
    }
  }, [blasen, ruhig]);
  const fallenWas = fallen ? blasen.find((b) => b.id === fallen.was) ?? null : null;
  const fallenAuf = fallen ? blasen.find((b) => b.id === fallen.auf) ?? null : null;
  const gGewaehlt = gWahl ? gruppen.find(([g]) => g === gWahl) ?? null : null;
  /** Für die Liste: Gruppen der Reihe nach, darin die Ideen nach Punkten, zuletzt die freien */
  const abschnitte = useMemo(() => {
    if (!liste) return [];
    const sortiert = rangfolge(blasen);
    const aus = gruppen.map(([gid, g]) => ({ gid: gid as string | null, name: g.name, farbe: BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], ideen: sortiert.filter((b) => b.gruppe === gid) }));
    const frei = sortiert.filter((b) => !b.gruppe);
    if (frei.length || !aus.length) aus.push({ gid: null, name: gruppen.length ? 'Ohne Gruppe' : '', farbe: '#7b8494', ideen: frei });
    return aus;
  }, [liste, blasen, gruppen]);

  /* M591: Eine freie Idee trägt eine sanfte eigene Farbe (vorher grau, sobald es Gruppen gab, sonst kräftig nach ihrer
     Stelle in der Liste — die wechselte, wenn eine Idee davor gelöscht wurde). Die Farbe folgt aus der Kennung: auf
     jedem Gerät dieselbe, nichts davon wird gespeichert. Gruppen behalten ihre kräftigen Farben. */
  const thema = useThema();
  // M596: Thema gewechselt — die Tropfen lösen ihre Farben neu auf; nach jedem Zeichnen der Karte (neue Farbe einer
  // Gruppe, Treppchen, neue Idee) sieht der Zeichner nach, ob sich sein Bild ändert (sonst malt er nicht)
  useEffect(() => { glRef.current?.thema(); }, [thema]);
  useEffect(() => { glRef.current?.zeichnen(); });
  const freiSchrift = useMemo(() => Array.from({ length: FREI_FARBEN }, (_, i) => lesbareSchrift(tokenFarbe(`--bub-frei-${i + 1}`, '#dfe7fb'))), [thema]);   // eslint-disable-line react-hooks/exhaustive-deps
  const farbeVon = (b: Blase): string => {
    const g = b.gruppe ? d.gruppen[b.gruppe] : null;
    return g ? BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length] : `var(--bub-frei-${freiFarbe(b.id)})`;
  };
  /** M591: Der Text einer Blase in den gesetzten Zeilen (vor dem ersten Satz: einfach der Text) */
  const textVon = (b: Blase): ReactNode => {
    const text = zu(b) ? '•••' : b.text;
    const st = satzRef.current.get(b.id);
    if (!st || st.text !== text || !st.zeilen.length) return text;
    // M591: hervorgehoben und auch groß zu lang — der ganze Text, in der Blase scrollbar
    if (st.scroll) return <span className="bub-z-voll" tabIndex={0}>{text}</span>;
    const n = st.zeilen.length;
    // M591: Eine Zeile = ein schlichtes Inline-Stück, getrennt durch <br>. Ein Block je Zeile hätte einen eigenen Kasten
    // über dem Text (wer Zeilen zählt, sähe zwei je Zeile); umbrochen wird innerhalb einer Zeile nie (nowrap). Das
    // Leerzeichen am Zeilenanfang hält textContent gleich dem Text, gezeichnet wird es nicht (fällt nach <br> weg).
    return st.zeilen.map((z, i) => {
      const letzte = i === n - 1;
      return (
        <Fragment key={i}>
          {i > 0 ? <br /> : null}
          <span className={`bub-z${letzte && st.gekuerzt ? ' ende' : st.trenn[i] ? ' trenn' : ''}`}>
            {(st.leer[i] ? ' ' : '') + z}{letzte && st.rest ? <span className="bub-z-rest">{st.rest}</span> : null}
          </span>
        </Fragment>
      );
    });
  };

  return (
    <div ref={bubEl} className={`bub ${gross ? 'gross' : ''}${tropfen ? ' tropfen' : ''}${glAn && tropfen && !liste ? ' gl' : ''}${wirbelt ? ' wirbelt' : ''}${treppchen ? ' treppchen' : ''}${feiert ? ' feiert' : ''}${hervor ? ' hat-hervor' : ''}${kommEin ? ' komm-ein' : ''}`} data-ohne-sperre="" data-taste="bubbles" data-phase={phase}
      data-esc-zuerst={hervor ? '' : undefined /* M608: Esc löst zuerst die Hervorhebung (Präsentation, Reise, Fokus warten) */}>
      <div className="bub-frage">
        <input
          className="bub-frage-feld nodrag" value={d.frage ?? ''} disabled={fest} placeholder="Worum geht es? Frage hier eintragen …" translate="no"
          onChange={(e) => updateNodeData(id, { frage: e.target.value.slice(0, 160) })} data-taste="bub-frage"
          enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        {mitAn && (
          <button className="bub-mit-stand nodrag" data-taste="bub-mit-stand" disabled={!leiten} onClick={() => setQrOffen(true)}
            title={leiten ? 'Mitmachen per QR läuft – Code zeigen' : 'Mitmachen per QR läuft'}>
            <IQr size={13} aria-hidden="true" />{mitHier ? (mitStand.dabei ? `${mitStand.dabei} dabei` : 'QR offen') : 'QR offen'}
          </button>
        )}
        <span className="bub-zahl" data-taste="bub-zahl">{zahlWort(blasen.length, 'Idee', 'Ideen')}{personen > 1 ? ` · ${personen} Personen` : ''}</span>
        <button className={`bub-ansicht nodrag${liste ? ' an' : ''}`} onClick={() => { setListe((l) => !l); setWahl(null); setGWahl(null); setFallen(null); }} aria-pressed={liste}
          title={liste ? 'Zurück zu den Blasen' : 'Als Liste zeigen – nach Gruppen und Punkten geordnet'} data-taste="bub-ansicht">{liste ? <IBubbles size={15} /> : '☰'}</button>
        {/* M608: Kommentare an den Ideen einblenden — nur, wenn es welche gibt */}
        {kommZahl > 0 && !liste && <BubKommentarSchalter n={kommZahl} an={kommEin} onUmschalten={() => setKommEin((v) => !v)} />}
        {/* M591: nach dem Auswerten zwischen Siegertreppchen und der bisherigen Ansicht (Gruppen) wechseln */}
        {phase === 'fertig' && rang.length > 0 && !liste && (
          <button className={`bub-ansicht nodrag${treppchen ? ' an' : ''}`} onClick={() => { setFeiert(false); setTreppchenAus(treppchen); }} aria-pressed={treppchen}
            title={treppchen ? 'Zurück zur bisherigen Ansicht' : 'Siegertreppchen zeigen'} data-taste="bub-treppchen">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 20v-6h6v6M9 20V8h6v12M15 20v-9h6v9M2 20h20" /></svg>
          </button>
        )}
        {/* M513: nur diese Karte teilen — oben neben der Ansicht (die Leiste unten ist schon voll) */}
        {leiten && (
          <button className={`bub-ansicht bub-mitmachen nodrag${mitAn ? ' an' : ''}`} onClick={() => void mitmachen()} aria-label="Mitmachen per QR"
            title="Mitmachen per QR – nur diese Karte teilen: Teilnehmende reichen Ideen ein und stimmen ab, ohne das ganze Board" data-taste="bub-mitmachen"><IQr size={14} /></button>
        )}
      </div>
      {/* M378: Wo steht die Runde? Für alle sichtbar; wer leitet, schaltet weiter */}
      <div className="bub-schritte nodrag" role="group" aria-label="Ablauf" data-taste="bub-schritte">
        {SCHRITTE.map(([k, name, hinweis], i) => (
          <button key={k} className={`bub-schritt${k === schritt0 ? ' jetzt' : ''}${SCHRITTE.findIndex(([x]) => x === schritt0) > i ? ' war' : ''}`} disabled={!leiten}
            aria-current={k === schritt0 ? 'step' : undefined} title={leiten ? `${hinweis} – hierhin schalten` : hinweis} data-taste="bub-schritt" data-schritt={k}
            onClick={() => schrittSetzen(k)}><i>{i + 1}</i>{name}</button>
        ))}
        {(regeln.verdeckt || regeln.anonym || regeln.still) && (
          <span className="bub-regeln" data-taste="bub-regeln" title="So ist diese Runde eingestellt (⋯)">
            {[regeln.verdeckt ? 'verdeckt' : '', regeln.anonym ? 'anonym' : '', regeln.still ? 'Stand verborgen' : ''].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      <div className="bub-mitte">
      <div className="bub-buehne nodrag nopan" ref={buehne} onPointerDown={(e) => { if (e.target === e.currentTarget) { setWahl(null); setLupe(null); setMenue(false); setGWahl(null); setFallen(null); } }}
        onDoubleClick={(e) => {
          // M415: Doppelklick auf die Fläche (oder einen Tropfen) — hier eine Idee eintragen
          if (e.target !== e.currentTarget || fest || liste || (regeln.zu && !leiten)) return;
          const p = punkt(e);
          const z = zielAn(p, '');
          if (z.blase) return;
          setWahl(null); setGWahl(null); setFallen(null);
          setHier({ x: p.x, y: p.y, g: z.gruppe ?? null });
        }}>
        {tropfen && !liste && (
          <>
            <svg className="bub-filter" aria-hidden="true" focusable="false">
              <defs>
                {/* Eigene Fassung des bekannten „Gooey"-Kniffs: Form = Weichzeichnung der Deckkraft, hart abgeschnitten;
                    Farbe = stärker weichgezeichnet und deckend gemacht (dort entsteht der Verlauf), in die Form geschnitten;
                    dazu eine dünne Kontur um die Form. Flach, ohne Schatten (M419: „Der 3D-Effekt passt nicht zum
                    sleeken Flat-Design") — das spart zugleich vier Filterschritte je Bild. */}
                <filter id={`bub-tropfen-${id}`} x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
                  <feGaussianBlur in="SourceAlpha" stdDeviation="7" result="weich" />
                  <feColorMatrix in="weich" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 26 -12" result="form" />
                  <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="farbeWeich" />
                  <feColorMatrix in="farbeWeich" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 60 0" result="farbe" />
                  <feComposite in="farbe" in2="form" operator="in" result="fuellung" />
                  {/* M591: Kein Glanz im Filter: jeder weitere Filterschritt läuft über die ganze Bühne, gemessen halbierte das die
                      Bildrate beim Ziehen (Software-Zeichnen). Lichtkante und Tiefe trägt die Blase selbst (66-entscheidungs-bubbles.css). */}
                  <feMorphology in="form" operator="dilate" radius="1.3" result="dick" />
                  <feComposite in="dick" in2="form" operator="out" result="rand" />
                  <feFlood style={{ floodColor: 'var(--bub-kontur)' }} result="randFarbe" />
                  <feComposite in="randFarbe" in2="rand" operator="in" result="kontur" />
                  <feMerge><feMergeNode in="fuellung" /><feMergeNode in="kontur" /></feMerge>
                </filter>
              </defs>
            </svg>
            {/* M596: Filter über eine Variable — im WebGL-Weg ist er aus (die Leinwand malt), beim Export und Drucken wieder an */}
            <div className="bub-formen" aria-hidden="true" ref={formenEl} style={{ ['--bub-filter' as string]: `url(#bub-tropfen-${id})` }} data-taste="bub-formen">
              {gruppen.map(([gid, g]) => (
                <i key={`kern-${gid}`} data-teil={`gruppe:${gid}`} className="bub-form" style={{ background: pastell(BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], 24) }} data-f={pastell(BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], 24)}
                  ref={(el) => { if (el) kernFormen.current.set(gid, el); else kernFormen.current.delete(gid); }} />
              ))}
              {gruppen.map(([gid, g]) => (
                <i key={`kopf-${gid}`} data-teil={`gruppe:${gid}`} className="bub-form kuppe" style={{ background: pastell(BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], 24) }} data-f={pastell(BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], 24)}
                  ref={(el) => { if (el) kopfFormen.current.set(gid, el); else kopfFormen.current.delete(gid); }} />
              ))}
              {blasen.map((b) => (
                <i key={b.id} className="bub-form" data-idee={b.id} data-teil={b.id} data-teil-gruppe={b.gruppe ?? undefined} style={{ background: b.gruppe ? pastell(farbeVon(b), 24) : farbeVon(b) }} data-f={b.gruppe ? pastell(farbeVon(b), 24) : farbeVon(b)}
                  ref={(el) => { if (el) formen.current.set(b.id, el); else formen.current.delete(b.id); }} />
              ))}
              {/* M591: der Hals zwischen zwei Tropfen — feste Zahl Scheiben, ohne Hals Größe 0 (lib/bubblesFluessig.ts) */}
              {Array.from({ length: HALS_N }, (_, i) => (
                <i key={`hals-${i}`} className="bub-hals" data-taste="bub-hals" ref={(el) => { halsEls.current[i] = el; }} />
              ))}
            </div>
            {/* M596: dieselben Tropfen mit WebGL — scharf in jeder Zoomstufe, auf jeder Engine gleich (lib/bubblesGl.ts) */}
            <canvas key={glSitzung} className="bub-gl" ref={leinwand} aria-hidden="true" data-taste="bub-gl" />
          </>
        )}
        {/* M591: die Klötze des Siegertreppchens — schlichte Flächen unter den Blasen, die darauf stehen */}
        {treppchen && kloetze.map((k) => {
          const pkt = blasen.find((b) => b.id === k.ids[0])?.punkte ?? 0;
          return (
            <div key={k.platz} className={`bub-klotz p${k.platz}`} data-taste="bub-klotz" data-platz={k.platz} data-ideen={k.ids.length}
              style={{ left: k.x - k.breite / 2, top: k.y, width: k.breite, height: k.hoehe }}>
              <b>{k.platz}.</b><span>{punkteText(pkt)}</span>{k.ids.length > 1 && <small>Gleichstand</small>}
            </div>
          );
        })}
        {gruppen.map(([gid, g]) => (
          <div key={gid} className={`bub-ring${gWahl === gid ? ' gewaehlt' : ''}`} ref={(el) => { if (el) ringe.current.set(gid, el); else ringe.current.delete(gid); }}
            style={{ borderColor: BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], background: `color-mix(in srgb, ${BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length]} 9%, transparent)` }} data-taste="bub-ring" data-gruppe={gid} data-teil={`gruppe:${gid}`} />
        ))}
        {blasen.map((b) => (
          <div
            key={b.id} className={`bub-blase ${wahl === b.id ? 'gewaehlt' : ''} ${(platz.get(b.id) ?? 9) <= 3 ? 'vorn' : ''}${zu(b) ? ' verdeckt' : ''}${phase === 'fertig' && platz.get(b.id) === 1 ? ' sieger' : ''}${hervor === b.id ? ' hervor' : ''}`}
            ref={(el) => { if (el) knoten.current.set(b.id, el); else knoten.current.delete(b.id); }}
            // M415: Im Tropfen-Look trägt eine Idee in einer Gruppe ihre Fläche selbst (Pastell, Kontur); eine freie ist
            // der Tropfen darunter — die Blase darüber nur Schrift und Bedienung
            style={tropfen
              ? { background: b.gruppe ? pastell(farbeVon(b), 46) : 'transparent', ['--bub-farbe' as string]: farbeVon(b), ...(b.gruppe ? {} : { color: freiSchrift[freiFarbe(b.id) - 1] }) }
              : { background: farbeVon(b), ...(b.gruppe ? {} : { color: freiSchrift[freiFarbe(b.id) - 1] }) }}
            data-farbe={b.gruppe ? undefined : freiFarbe(b.id)}
            data-frei={tropfen && !b.gruppe ? '' : undefined}
            data-gruppe={b.gruppe ?? undefined}
            role="button" tabIndex={0} data-taste="bub-blase" data-id={b.id} data-teil={b.id} data-teil-gruppe={b.gruppe ?? undefined} data-punkte={b.punkte} data-mal={b.mal}
            title={zu(b) ? 'Idee von jemand anderem – noch verdeckt' : b.namen.length && !regeln.anonym ? `${b.text} – von ${b.namen.join(', ')}` : b.text}
            aria-label={zu(b) ? 'Idee von jemand anderem – noch verdeckt' : b.text}
            data-verdeckt={zu(b) ? '' : undefined}
            onPointerDown={(e) => ziehStart(e, b)}
            // M591: beim Abstimmen stimmt Enter ab, die Leertaste hebt hervor; sonst wählen beide (= hervorheben)
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (e.key === ' ' && phase === 'offen') { if (!zu(b)) setLupe((l) => (l === b.id ? null : b.id)); } else tippen(b); } }}
            aria-expanded={hervor === b.id}
          >
            <span className="bub-text" translate="no">{textVon(b)}</span>
            {/* M591: hervorgehoben — Punkte, Gruppe, Namen; hier ist später auch Platz für Beschreibung oder Kommentare */}
            {hervor === b.id && (
              <span className="bub-detail" data-taste="bub-detail">
                {phase !== 'aus' || b.punkte > 0 ? <span>{punkteText(b.punkte)}</span> : null}
                {b.gruppe && d.gruppen[b.gruppe] ? <span translate="no">{d.gruppen[b.gruppe].name}</span> : null}
                {!regeln.anonym && b.namen.length ? <span translate="no">{b.namen.slice(0, 3).join(', ')}</span> : null}
              </span>
            )}
            {b.mal > 1 && <span className="bub-mal" title={`${b.mal}-mal genannt`}>×{b.mal}</span>}
            {/* Beim Abstimmen: die Punkte, als Punkte kenntlich. Nach dem Auswerten: der Platz groß, die Punkte darunter. */}
            {b.punkte > 0 && phase !== 'fertig' && <span className="bub-punkte" data-taste="bub-punkte" title={punkteText(b.punkte)}><i aria-hidden="true">●</i>{b.punkte}</span>}
            {phase === 'fertig' && platz.has(b.id) && (
              <>
                <span className={`bub-platz p${Math.min(platz.get(b.id)!, 4)}`} data-taste="bub-platz" data-platz={platz.get(b.id)} title={`${platz.get(b.id)}. Platz – ${punkteText(b.punkte)}`}>{platz.get(b.id)}.</span>
                <span className="bub-punkte unten" data-taste="bub-punkte">{punkteText(b.punkte)}</span>
              </>
            )}
            {phase === 'offen' && b.meine > 0 && (
              <button className="bub-meine" title="Einen meiner Punkte zurücknehmen" data-taste="bub-zurueck"
                onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); stimme(b, -1); }}>
                {'●'.repeat(Math.min(b.meine, 5))}{b.meine > 5 ? `+${b.meine - 5}` : ''}
              </button>
            )}
          </div>
        ))}
        {gruppen.map(([gid, g]) => (
          <span key={gid} className={`bub-ring-name${gWahl === gid ? ' gewaehlt' : ''}`} translate="no" ref={(el) => { if (el) namen.current.set(gid, el); else namen.current.delete(gid); }}
            style={{ color: BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], ['--g' as string]: BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length], ...(tropfen ? { fontSize: `${Math.min(19, 12.5 + blasen.filter((b) => b.gruppe === gid).length * 0.9).toFixed(1)}px` } : {}) }} data-taste="bub-ring-name" data-gruppe={gid}
            data-teil={`gruppe:${gid}`} title="Ziehen verschiebt die Gruppe · Tippen: umbenennen, auflösen" onPointerDown={(e) => gruppeZiehen(e, gid)}>{g.name}</span>
        ))}
        {/* M608: Kommentare an den Ideen (Zahl, Sprechblasen, Gespräch unter der hervorgehobenen Idee) */}
        {!liste && (
          <BubKommentare nodeId={id} ideen={kommIdeen} hervor={hervor} einblenden={kommEin} gross={gross} anmelden={kommAnmelden}
            onHervor={kommHervor} onPlatz={kommPlatzMelden} />
        )}
        {/* M591: Ebene für Platzen und Konfetti (leer, solange nichts passiert) */}
        <div className="bub-effekte" ref={effekte} aria-hidden="true" />
        {/* M543: zeigt einen Zustand (wie „Mitmachen läuft") — auch außerhalb des Fokus und bei reduzierter Bewegung */}
        {kiSichtbar && (
          <div className="bub-ki-hinweis" role="status" data-taste="bub-ki-hinweis">
            <IWand size={13} aria-hidden="true" />KI gruppiert …
          </div>
        )}
        {hier && (
          <input className="bub-hier" autoFocus maxLength={140} translate="no" data-taste="bub-hier" enterKeyHint="done"
            placeholder={hier.g && d.gruppen[hier.g] ? `Idee für „${d.gruppen[hier.g].name}“ …` : 'Neue Idee …'}
            style={{ left: Math.max(8, Math.min(hier.x - 90, mass.current.w - 188)), top: Math.max(8, Math.min(hier.y - 16, mass.current.h - 40)) }}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Enter') ideeHier((e.target as HTMLInputElement).value); if (e.key === 'Escape') setHier(null); }}
            onBlur={(e) => ideeHier(e.target.value)} />
        )}
        {blasen.length === 0 && (
          <div className="bub-leer" data-taste="bub-leer">
            {/* M591: ein paar halb durchsichtige Platzhalter-Blasen, die leicht schweben (endlich, nicht bei reduzierter Bewegung) */}
            <span className="bub-leer-blasen" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={`bub-leer-blase n${n}`} />)}</span>
            <b>Noch keine Ideen</b>
            <span>{tropfen
              ? 'Erste Idee eintragen und Enter – sie steigt als Blase auf. Oder doppelt auf die Fläche klicken. Gleiche Ideen verschmelzen und wachsen.'
              : 'Erste Idee eintragen und Enter – sie steigt als Blase auf. Gleiche Ideen verschmelzen und wachsen.'}</span>
          </div>
        )}
        {!fest && !kiSichtbar && phase === 'aus' && blasen.length > 0 && !gewaehlt && !gGewaehlt && !fallen && (
          <button className="bub-gruppe-neu" data-taste="bub-gruppe-neu" title="Leere Gruppe anlegen – Ideen hineinziehen"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => { const gid = gruppeAnlegen(`Gruppe ${gruppen.length + 1}`); if (gid) { setGWahl(gid); setWahl(null); } }}>＋ Gruppe</button>
        )}
        {fallenWas && fallenAuf && (
          <Pille taste="bub-fallen">
            <span className="bub-pille-text" translate="no">„{fallenWas.text}" auf „{fallenAuf.text}"</span>
            <button className="an" data-taste="bub-fallen-gruppe" onClick={() => {
              const gid = gruppeAnlegen(`Gruppe ${gruppen.length + 1}`, fallenAuf);
              if (gid) { inGruppeMit(fallenWas, fallenAuf, gid); setGWahl(gid); }
              setFallen(null);
            }}>＋ Gruppe aus beiden</button>
            <button data-taste="bub-fallen-eins" title="Beide meinen dasselbe: zu einer Idee machen (sie zählt dann doppelt)" onClick={() => { verschmelzen(fallenWas, fallenAuf); setFallen(null); }}>Verschmelzen</button>
            <button onClick={() => setFallen(null)} aria-label="Abbrechen">✕</button>
          </Pille>
        )}
        {gGewaehlt && !fallen && (
          <Pille taste="bub-gruppen-pille">
            <span className="bub-pille-punkt" style={{ background: BUBBLE_FARBEN[gGewaehlt[1].farbe % BUBBLE_FARBEN.length] }} />
            <input key={gGewaehlt[0]} className="bub-pille-feld" defaultValue={gGewaehlt[1].name} disabled={fest} maxLength={40} translate="no" aria-label="Name der Gruppe" data-taste="bub-gruppe-name"
              autoFocus onFocus={(e) => e.target.select()} enterKeyHint="done"
              onBlur={(e) => gruppeUmbenennen(gGewaehlt[0], e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { gruppeUmbenennen(gGewaehlt[0], (e.target as HTMLInputElement).value); setGWahl(null); } if (e.key === 'Escape') setGWahl(null); }} />
            <span className="bub-pille-zahl">{zahlWort(blasen.filter((b) => b.gruppe === gGewaehlt[0]).length, 'Idee', 'Ideen')}</span>
            {/* M415: Farbe der Gruppe */}
            {!fest && (
              <span className="bub-farben" role="group" aria-label="Farbe der Gruppe" data-taste="bub-gruppe-farben">
                {BUBBLE_FARBEN.map((f, i) => (
                  <button key={f} className={`bub-farbe${gGewaehlt[1].farbe % BUBBLE_FARBEN.length === i ? ' an' : ''}`} style={{ ['--f' as string]: f }}
                    aria-label={`Farbe ${i + 1}`} aria-pressed={gGewaehlt[1].farbe % BUBBLE_FARBEN.length === i} onClick={() => gruppeFarbe(gGewaehlt[0], i)} data-farbe={i} />
                ))}
              </span>
            )}
            {leiten && <button onClick={() => gruppeWeg(gGewaehlt[0])} title="Gruppe auflösen – die Ideen bleiben, frei" data-taste="bub-gruppe-weg">Auflösen</button>}
            <button onClick={() => setGWahl(null)} aria-label="Schließen">✕</button>
          </Pille>
        )}
        {liste && (
          <div className="bub-liste" data-taste="bub-liste" onPointerDown={(e) => e.stopPropagation()}>
            {abschnitte.map((a) => (
              <section key={a.gid ?? 'frei'}>
                {a.name && <h5 style={{ color: a.farbe }} translate={a.gid ? 'no' : undefined}><span className="bub-pille-punkt" style={{ background: a.farbe }} />{a.name} <i>{a.ideen.length}</i></h5>}
                {a.ideen.map((b) => (
                  <button key={b.id} className={`bub-zeile${wahl === b.id ? ' gewaehlt' : ''}`} data-taste="bub-zeile" data-id={b.id} onClick={() => tippen(b)}>
                    <span className="bub-zeile-text" translate="no">{zu(b) ? '••• (noch verdeckt)' : b.text}</span>
                    {b.mal > 1 && <span className="bub-zeile-mal">×{b.mal}</span>}
                    {!regeln.anonym && !zu(b) && b.namen.length > 0 && <span className="bub-zeile-von" translate="no">{b.namen.slice(0, 2).join(', ')}{b.namen.length > 2 ? ` +${b.namen.length - 2}` : ''}</span>}
                    {b.punkte > 0 && <span className="bub-zeile-punkte">{phase === 'fertig' && platz.has(b.id) ? <b className={`bub-platz klein p${Math.min(platz.get(b.id)!, 4)}`}>{platz.get(b.id)}.</b> : null}{punkteText(b.punkte)}</span>}
                  </button>
                ))}
                {a.ideen.length === 0 && <div className="bub-zeile-leer">keine Ideen</div>}
              </section>
            ))}
          </div>
        )}
        {gewaehlt && phase !== 'offen' && !fallen && (
          <Pille taste="bub-pille">
            {bearbeite === gewaehlt.id ? (
              <IdeeFeld text={gewaehlt.text} onFertig={(neu) => {
                const t = (neu ?? '').trim().slice(0, 140);
                if (neu !== null && t && t !== gewaehlt.text) ideenAendern(gewaehlt.ids, () => ({ text: t }));
                setBearbeite(null);
              }} />
            ) : (
              <>
                <span className="bub-pille-text" translate="no">{gewaehlt.text}</span>
                {!fest && gruppen.map(([gid, g]) => (
                  <button key={gid} className={gewaehlt.gruppe === gid ? 'an' : ''} style={{ borderColor: BUBBLE_FARBEN[g.farbe % BUBBLE_FARBEN.length] }}
                    onClick={() => inGruppe(gewaehlt, gewaehlt.gruppe === gid ? null : gid)} translate="no" data-taste="bub-in-gruppe">{g.name}</button>
                ))}
                {!fest && (
                  <input className="bub-pille-feld kurz" placeholder="＋ Neue Gruppe" value={neuGruppe} onChange={(e) => setNeuGruppe(e.target.value)} data-taste="bub-neue-gruppe"
                    enterKeyHint="done" maxLength={40}
                    onKeyDown={(e) => { if (e.key === 'Enter' && neuGruppe.trim()) { gruppeAnlegen(neuGruppe, gewaehlt); setNeuGruppe(''); } }} />
                )}
                {/* M386: ohne Enter-Taste (Telefon) legt dieser Knopf die Gruppe an */}
                {!fest && neuGruppe.trim() && <button className="bub-pille-ok" onClick={() => { gruppeAnlegen(neuGruppe, gewaehlt); setNeuGruppe(''); }} title="Gruppe anlegen" aria-label="Gruppe anlegen" data-taste="bub-neue-gruppe-ok">✓</button>}
                {darfAendern(gewaehlt) && <button onClick={() => setBearbeite(gewaehlt.id)} title="Text ändern" aria-label="Text ändern" data-taste="bub-idee-aendern">✎</button>}
                {darfAendern(gewaehlt) && <button onClick={() => loeschen(gewaehlt)} title="Idee löschen" data-taste="bub-loeschen"><ITrash size={14} /></button>}
              </>
            )}
          </Pille>
        )}
      </div>
      {/* M513: der Code groß neben den Blasen — die Bühne macht ihm Platz (die Physik misst die kleinere Fläche) */}
      {mitAn && mit!.buehne && <MitmachenBuehne karte={id} titel={titel} m={mit!} zu={leiten ? () => mitBuehne(false) : undefined} />}
      </div>
      {qrOffen && mitAn && leiten && <BubblesQr karte={id} titel={titel} m={mit!} onClose={() => setQrOffen(false)} buehneSetzen={mitBuehne} beenden={mitBeenden} />}
      {phase === 'fertig' && rang.length > 0 && (
        <div className="bub-ergebnis" data-taste="bub-ergebnis">
          {rang.slice(0, 5).map((b) => (
            <span key={b.id} data-platz={platz.get(b.id)}><b className={`bub-platz klein p${Math.min(platz.get(b.id) ?? 4, 4)}`}>{platz.get(b.id)}.</b> <span translate="no">{b.text}</span> <i>{punkteText(b.punkte)}</i></span>
          ))}
        </div>
      )}
      <div className="bub-leiste nodrag">
        <input
          className="bub-eingabe" value={eingabe} disabled={fest || (!!regeln.zu && !leiten)} maxLength={140} translate="no" data-taste="bub-eingabe"
          placeholder={fest ? 'Diese Karte gehört jemand anderem – du kannst sie nur ansehen.' : regeln.zu && !leiten ? 'Die Sammlung ist geschlossen.' : verdeckt ? 'Idee eintragen und Enter … (die anderen sehen sie erst später)' : 'Idee eintragen und Enter …'}
          enterKeyHint="send"
          onChange={(e) => setEingabe(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ideeDazu(); } }}
        />
        <button className="bub-dazu" onClick={ideeDazu} disabled={fest || !eingabe.trim() || (!!regeln.zu && !leiten)} title="Idee hinzufügen" data-taste="bub-dazu">＋</button>
        {phase === 'offen' && <span className="bub-rest" data-taste="bub-rest">{uebrig} von {d.abstimmung.punkte} Punkten übrig – auf Blasen tippen</span>}
        {leiten && phase === 'aus' && <button className="bub-knopf" onClick={() => phaseSetzen('offen')} disabled={blasen.length < 2} title={`Punkte-Abstimmung: jede Person vergibt ${zahlWort(d.abstimmung.punkte, 'Punkt', 'Punkte')}`} data-taste="bub-abstimmen">Abstimmen</button>}
        {leiten && phase === 'offen' && <button className="bub-knopf an" onClick={() => phaseSetzen('fertig')} data-taste="bub-auswerten">✓ Auswerten</button>}
        {leiten && phase === 'fertig' && <button className="bub-knopf" onClick={() => phaseSetzen('offen')} title="Abstimmung wieder öffnen" data-taste="bub-weiter">↺ Weiter abstimmen</button>}
        {leiten && (
          <div className="bub-mehr">
            <button className="bub-knopf" onClick={() => setMenue((m) => !m)} aria-label="Weitere Funktionen" title="Weitere Funktionen" data-taste="bub-mehr">⋯</button>
            {menue && (
              <div className="bub-menue" data-taste="bub-menue">
                <label>Punkte je Person
                  <span className="bub-stufen">
                    <button onClick={() => punkteSetzen(d.abstimmung.punkte - 1)} aria-label="Weniger Punkte">−</button>
                    <b data-taste="bub-punktzahl">{d.abstimmung.punkte}</b>
                    <button onClick={() => punkteSetzen(d.abstimmung.punkte + 1)} aria-label="Mehr Punkte">＋</button>
                  </span>
                </label>
                <label className="bub-schalter"><input type="checkbox" checked={!!regeln.verdeckt} onChange={(e) => regelnSetzen({ verdeckt: e.target.checked })} data-taste="bub-regel-verdeckt" /> Verdeckt sammeln <small>jeder sieht zuerst nur Eigenes</small></label>
                <label className="bub-schalter"><input type="checkbox" checked={!!regeln.anonym} onChange={(e) => regelnSetzen({ anonym: e.target.checked })} data-taste="bub-regel-anonym" /> Namen ausblenden <small>neue Ideen ohne Namen</small></label>
                <label className="bub-schalter"><input type="checkbox" checked={!!regeln.still} onChange={(e) => regelnSetzen({ still: e.target.checked })} data-taste="bub-regel-still" /> Zwischenstand verbergen <small>Punkte erst beim Auswerten</small></label>
                {liveAuf(boardId) && (
                  <span className="bub-timer" data-taste="bub-timer">Timer für alle
                    {[1, 3, 5].map((m) => <button key={m} onClick={() => { setMenue(false); timerStart(boardId, m); }} data-min={m}>{m} min</button>)}
                  </span>
                )}
                {/* M415: Darstellung der Karte (für alle) */}
                <span className="bub-timer" data-taste="bub-stil">Darstellung
                  <button className={tropfen ? 'an' : ''} aria-pressed={tropfen} onClick={() => updateRoh(id, { stil: 'tropfen' })} data-stil="tropfen" title="Gruppen als Tropfen, die ineinanderfließen">Tropfen</button>
                  <button className={tropfen ? '' : 'an'} aria-pressed={!tropfen} onClick={() => updateRoh(id, { stil: 'klar' })} data-stil="klar" title="Kräftige Blasen in Ringen (wie bisher)">Klar</button>
                </span>
                <button onClick={() => { setMenue(false); alsNotiz(); }} disabled={!blasen.length} data-taste="bub-als-notiz">Ergebnis als Notiz ablegen</button>
                {aiReady(ai) && <button onClick={() => { setMenue(false); void kiGruppen(); }} disabled={kiLaeuft || blasen.length < 3} title="Die Texte der Ideen gehen dafür an den hinterlegten KI-Anbieter"><IWand size={14} /> {kiLaeuft ? 'KI gruppiert …' : 'Mit KI gruppieren'}</button>}
                {gruppen.map(([gid, g]) => <button key={gid} onClick={() => gruppeWeg(gid)}>Gruppe „<span translate="no">{g.name}</span>" auflösen</button>)}
                <button onClick={() => { setMenue(false); stimmenWeg(); }} disabled={!Object.keys(d.stimmen).length} data-taste="bub-stimmen-weg">Alle Punkte zurücksetzen</button>
                <button onClick={() => { setMenue(false); if (window.confirm('Alle Ideen dieser Karte löschen?')) allesWeg(); }} disabled={!blasen.length}>Alle Ideen löschen</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}


/** Schmaler Bildschirm (Telefon)? */
function useSchmal(): boolean {
  const [schmal, setSchmal] = useState(() => typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches);
  useEffect(() => {
    const m = matchMedia('(max-width: 720px)');
    const auf = () => setSchmal(m.matches);
    m.addEventListener('change', auf);
    return () => m.removeEventListener('change', auf);
  }, []);
  return schmal;
}
/**
 * Die Leiste zu einer gewählten Blase oder Gruppe. Am Rechner liegt sie unten in der Karte. Am Telefon (M386)
 * reicht die Karte oft über den Bildschirm hinaus oder ist verkleinert — die Knöpfe lägen außerhalb oder wären
 * winzig. Dort steht die Leiste darum fest am unteren Bildschirmrand, in voller Größe, über der Tastatur.
 */
function Pille({ taste, children }: { taste: string; children: ReactNode }) {
  const schmal = useSchmal();
  const el = (
    <div className={`bub-pille${schmal ? ' am-schirm' : ''}`} data-taste={taste} onPointerDown={(e) => e.stopPropagation()}>{children}</div>
  );
  return schmal ? createPortal(el, document.body) : el;
}

/**
 * M386: Den Text einer Idee ändern. Übernommen wird mit Enter, mit ✓ und beim Verlassen des Felds; ✕ und Esc
 * verwerfen. Vorher zählte nur die Enter-Taste — am Telefon gibt es die oft nicht (die Tastatur bietet „Weiter",
 * das nur ins nächste Feld springt), und ohne Knopf ließ sich die Änderung dort gar nicht abschließen.
 */
function IdeeFeld({ text, onFertig }: { text: string; onFertig: (neu: string | null) => void }) {
  const feld = useRef<HTMLInputElement | null>(null);
  const erledigt = useRef(false);
  const fertig = (neu: string | null) => { if (erledigt.current) return; erledigt.current = true; onFertig(neu); };
  // Die Knöpfe nehmen dem Feld den Fokus nicht weg — sonst gälte schon das als „Feld verlassen" und ✕ übernähme
  const haltFokus = (e: { preventDefault: () => void }) => e.preventDefault();
  return (
    <>
      <input ref={feld} autoFocus className="bub-pille-feld" defaultValue={text} maxLength={140} translate="no" enterKeyHint="done"
        aria-label="Text der Idee" data-taste="bub-idee-feld"
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); fertig(e.currentTarget.value); }
          else if (e.key === 'Escape') { e.stopPropagation(); fertig(null); }
        }}
        onBlur={(e) => fertig(e.currentTarget.value)} />
      <button className="bub-pille-ok" onPointerDown={haltFokus} onMouseDown={haltFokus} onClick={() => fertig(feld.current?.value ?? null)}
        title="Übernehmen" aria-label="Text übernehmen" data-taste="bub-idee-ok">✓</button>
      <button onPointerDown={haltFokus} onMouseDown={haltFokus} onClick={() => fertig(null)} title="Abbrechen" aria-label="Abbrechen" data-taste="bub-idee-abbruch">✕</button>
    </>
  );
}
export function BubblesCard({ id, data, selected }: NodeProps<BubblesNode>) {
  const updateNodeData = useBoard((s) => s.updateNodeData);
  return (
    <CardShell id={id} selected={selected} minWidth={360} minHeight={320} className="bubbles-card">
      <div className="bub-kopf">
        <IBubbles size={16} aria-hidden="true" />
        <DragTitle className="bub-titel" value={data.title ?? ''} onChange={(v) => updateNodeData(id, { title: v })} placeholder="Ideen" />
      </div>
      <BubblesBody id={id} data={data} />
    </CardShell>
  );
}
