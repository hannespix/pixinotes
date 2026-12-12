// M575: Visitenkarte an einen Kontakt hängen, auslesen, übernehmen — und aus einer Bild-Karte einen Kontakt machen.
//
// Nachgeladen (aus KontaktCard.tsx, BildTextChips.tsx); Bildarbeit in lib/visitenkarteBild.ts, Lesen der Felder in
// lib/visitenkarteText.ts, Texterkennung in lib/ocrEngine.ts (tesseract.js, lokal — das Bild verlässt das Gerät nicht).
//
// Schritte im Verlauf (Strg+Z):
//   · Bild anhängen = ein Schritt.
//   · Übernahme der gelesenen Felder = EIN weiterer Schritt (ein Strg+Z nimmt alles Übernommene zurück, das Bild bleibt).
//   · Jeder angenommene Vorschlag = ein eigener Schritt.
//   · „Als Kontakt" aus einer Bild-Karte = ein Schritt (Karte, Bild, Felder und Pfeil zusammen).
// Nichts wird stillschweigend überschrieben: Leeres wird gefüllt, wo schon etwas steht, entsteht ein Vorschlag
// (lib/visitenkarteText.ts `vkZusammenfuehren`). Der erkannte Rohtext ist abgeleitet (runDerived — löst kein Hochladen
// aus, wie der Text von Bild-Karten, M452/M524).
import { mutedHistory, runDerived, useBoard, type BoardDoc } from '../store';
import type { AppNode, KontaktData } from '../types';
import { kontaktBild, kontaktVonAussen, textVonAussen } from './sicher';
import { kontaktDaten } from './vcard';
import { einbettenPruefen, makeKontakt } from './nodes';
import { einbettenBereit } from './einbetten';
import { findFreeSpot, sizeOf } from './arrange';
import { visitenkarteVorbereiten, type VkBild } from './visitenkarteBild';
import { visitenkarteLesen, vkZusammenfuehren, type VkGelesen, type VkZeile } from './visitenkarteText';
import { vkAendern, vkFeldName, vkSetzen, vkStand } from './visitenkarteStand';
import { kontaktMitAdresse, kontaktMitNamen } from './kontaktAusMail';
import { loadFile } from './fileStore';
import { aiReady } from './ai';
import { zahlWort } from './sprache';

export type VkSeite = 'vorne' | 'hinten';
const FELD = { vorne: 'karteVorne', hinten: 'karteHinten' } as const;

const toast = (t: string, undo = false, ms?: number) => useBoard.getState().showToast(t, undo, ms);
const board = (boardId: string): BoardDoc | undefined => useBoard.getState().boards.find((b) => b.id === boardId);
const karte = (boardId: string, id: string): AppNode | undefined => board(boardId)?.nodes.find((n) => n.id === id);

/** Fingerabdruck eines Bildes (wie lib/textInBildern.ts) — gehört der gespeicherte Text noch zu diesem Bild? */
function streuwert(s: string): string {
  let h = 5381;
  const schritt = Math.max(1, Math.floor(s.length / 4096));
  for (let i = 0; i < s.length; i += schritt) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}-${h.toString(36)}`;
}
export const vkFingerabdruck = (d: Partial<KontaktData>): string => [d.karteVorne, d.karteHinten].filter((x): x is string => typeof x === 'string').map(streuwert).join('+');

/** Ein Schritt im Verlauf — auch wenn die Karte auf einem anderen als dem offenen Board liegt */
function schritt(boardId: string, f: () => void): void {
  const st = useBoard.getState();
  if (st.activeId === boardId) st.pushHistory(); else st.pushHistoryBoards([boardId]);
  mutedHistory(f);
}

/** Texterkennung mit Zeilen-Geometrie; die Engine lädt nach (rund 9 MB beim ersten Mal, danach offline) */
async function erkennen(ocr: Blob): Promise<{ text: string; zeilen: VkZeile[] }> {
  const engine = await import('./ocrEngine');
  const alsZeilen = (r: Awaited<ReturnType<typeof engine.erkenneZeilen>>): VkZeile[] =>
    r.zeilen.map((z) => ({ text: z.text, hoehe: z.hoehe, y: z.y, x: z.x, conf: z.conf }));
  const r = await engine.erkenneZeilen(ocr);
  const zeilen = alsZeilen(r);
  if (visitenkarteLesen(zeilen).felder.name) return { text: r.text, zeilen };
  // Kein Name gefunden: Visitenkarten setzen ihn oft gesperrt in Versalien oder frei neben das Logo — die
  // Seitenanalyse übersieht solche Zeilen. Ein zweiter Durchgang „verstreuter Text" holt sie; was er zusätzlich
  // findet, kommt dazu (nichts wird ersetzt).
  const r2 = await engine.erkenneZeilen(ocr, { verstreut: true });
  const schon = new Set(zeilen.map((z) => z.text.replace(/\s+/g, '').toLowerCase()));
  const dazu = alsZeilen(r2).filter((z) => {
    const k = z.text.replace(/\s+/g, '').toLowerCase();
    return k.length > 2 && ![...schon].some((s) => s.includes(k) || k.includes(s));
  });
  if (!dazu.length) return { text: r.text, zeilen };
  const alle = [...zeilen, ...dazu].sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
  return { text: `${r.text}\n${dazu.map((z) => z.text).join('\n')}`, zeilen: alle };
}

/** Test- und Fehlersuch-Haken: was zuletzt erkannt und gelesen wurde (nur Text, kein Bild) */
const letzte = (x: unknown) => { (window as unknown as { __pnVkLetzte?: unknown }).__pnVkLetzte = x; };

/** Gelesenes in die Karte übernehmen: Leeres füllen (ein Schritt), Abweichendes als Vorschlag. Rückgabe: Meldung */
function uebernehmen(boardId: string, id: string, gelesen: VkGelesen): { text: string; geaendert: boolean } {
  const n = karte(boardId, id);
  if (!n || n.type !== 'kontakt') return { text: 'Der Kontakt ist nicht mehr da.', geaendert: false };
  const alt = kontaktDaten(n.data as Partial<KontaktData>);
  const neu = kontaktVonAussen(gelesen.felder);
  const unsicher = gelesen.unsicher.map((z) => textVonAussen(z, 160)).filter(Boolean);
  const { patch, gefuellt, vorschlaege } = vkZusammenfuehren(alt, neu, unsicher);
  const geaendert = Object.keys(patch).length > 0;
  if (geaendert) schritt(boardId, () => useBoard.getState().updateNodeDataOnBoard(boardId, id, patch));
  vkAendern(id, (s) => ({ ...s, liest: undefined, neu: gefuellt, vorschlaege, hinweis: undefined, quelle: undefined, wahl: undefined }));
  const felder = gefuellt.filter((f) => f !== 'notiz').map((f) => vkFeldName(f));
  if (gefuellt.includes('notiz')) felder.push('Notiz');
  const vor = vorschlaege.length ? ` · ${zahlWort(vorschlaege.length, 'Vorschlag', 'Vorschläge')} zum Prüfen` : '';
  if (geaendert) return { text: `Von der Visitenkarte übernommen: ${felder.join(', ')}${vor}`, geaendert };
  if (vorschlaege.length) return { text: `Visitenkarte gelesen – ${zahlWort(vorschlaege.length, 'Vorschlag', 'Vorschläge')} zum Prüfen, nichts überschrieben`, geaendert };
  return { text: 'Visitenkarte gelesen – nichts Neues gefunden', geaendert };
}

/** Rohtext ablegen (abgeleitet: kein Verlauf, kein Hochladen) */
function textAblegen(boardId: string, id: string, text: string): void {
  const n = karte(boardId, id);
  if (!n) return;
  runDerived(() => mutedHistory(() => useBoard.getState().updateNodeDataOnBoard(boardId, id, {
    karteText: textVonAussen(text, 4000), karteTextFuer: vkFingerabdruck(n.data as Partial<KontaktData>),
  })));
}

/** Gespeicherte Seiten lesen (Vorderseite zuerst) */
async function seitenLesen(d: Partial<KontaktData>, bilder: Partial<Record<VkSeite, VkBild>> = {}): Promise<{ text: string; gelesen: VkGelesen; zeilen: VkZeile[] }> {
  const texte: string[] = [];
  const zeilen: VkZeile[] = [];
  for (const seite of ['vorne', 'hinten'] as const) {
    const url = kontaktBild(d[FELD[seite]]);
    if (!url) continue;
    const ocr = bilder[seite]?.ocr ?? (await visitenkarteVorbereiten(url, { zuschneiden: false })).ocr;
    const r = await erkennen(ocr);
    texte.push(r.text);
    zeilen.push(...r.zeilen);
  }
  const gelesen = visitenkarteLesen(zeilen);
  letzte({ zeilen, gelesen });
  return { text: texte.join('\n---\n'), gelesen, zeilen };
}

/**
 * Bild als Vorder- oder Rückseite anhängen und gleich auslesen. Das Bild wird zugeschnitten, gerade gedreht und
 * verkleinert (lib/visitenkarteBild.ts).
 */
export async function visitenkarteAnhaengen(boardId: string, id: string, quelle: Blob | string, seite: VkSeite = 'vorne'): Promise<void> {
  if (vkStand(id).liest) { toast('Die Visitenkarte wird gerade gelesen – einen Moment.'); return; }
  vkAendern(id, () => ({ liest: seite }));
  try {
    let bild: VkBild;
    try { bild = await visitenkarteVorbereiten(quelle); } catch {
      vkSetzen(id, null);
      toast('Dieses Bild lässt sich nicht als Visitenkarte verwenden (Format nicht lesbar).');
      return;
    }
    // M576: Die Ablage erst bereit machen — sonst rechnete das erste Bild einer Sitzung mit allen Bildern im Arbeitsspeicher
    await einbettenBereit();
    const n = karte(boardId, id);
    if (!n || n.type !== 'kontakt') { vkSetzen(id, null); return; }
    const platz = einbettenPruefen(bild.dataUrl.length, boardId);
    if (platz !== 'ok') { vkSetzen(id, null); toast(platz === 'board' ? 'Dieses Board ist zu groß für den Abgleich (über 5 MB, meist Bilder) – die Visitenkarte passt nicht mehr hinein. Bilder hier löschen oder den Kontakt auf ein anderes Board legen.' : 'Browser-Speicher fast voll – die Visitenkarte passt nicht mehr hinein. Nicht mehr gebrauchte Boards löschen (vorher Einstellungen → Sichern & Export → „Alles sichern“).', false, 9000); return; }
    schritt(boardId, () => useBoard.getState().updateNodeDataOnBoard(boardId, id, { [FELD[seite]]: bild.dataUrl }));
    const d = karte(boardId, id)?.data as Partial<KontaktData> | undefined;
    if (!d) { vkSetzen(id, null); return; }
    let r: Awaited<ReturnType<typeof seitenLesen>>;
    try { r = await seitenLesen(d, { [seite]: bild }); } catch {
      vkAendern(id, (s) => ({ ...s, liest: undefined, hinweis: 'Texterkennung nicht verfügbar – Felder bitte von Hand eintragen.' }));
      toast('Visitenkarte angehängt. Die Texterkennung ließ sich nicht laden (ohne Netz beim ersten Mal?) – Felder bitte von Hand eintragen.', false, 7000);
      return;
    }
    if (!karte(boardId, id)) { vkSetzen(id, null); return; }
    textAblegen(boardId, id, r.text);
    if (!r.zeilen.length) {
      vkAendern(id, (s) => ({ ...s, liest: undefined, hinweis: 'Auf dem Bild war kein Text zu erkennen.' }));
      toast('Visitenkarte angehängt – auf dem Bild war kein Text zu erkennen.');
      return;
    }
    const m = uebernehmen(boardId, id, r.gelesen);
    toast(m.text, m.geaendert, 6000);
  } catch (e) {
    vkSetzen(id, null);
    toast(`Die Visitenkarte ließ sich nicht verarbeiten (${String((e as Error)?.message ?? e).slice(0, 80)}).`);
  }
}

/** Gespeicherte Visitenkarte noch einmal lesen (z. B. nach dem Zuschneiden) */
export async function visitenkarteNeuLesen(boardId: string, id: string): Promise<void> {
  const n = karte(boardId, id);
  if (!n || n.type !== 'kontakt' || vkStand(id).liest) return;
  vkAendern(id, (s) => ({ ...s, liest: 'vorne', hinweis: undefined }));
  try {
    const r = await seitenLesen(n.data as Partial<KontaktData>);
    textAblegen(boardId, id, r.text);
    const m = uebernehmen(boardId, id, r.gelesen);
    toast(m.text, m.geaendert, 6000);
  } catch {
    vkAendern(id, (s) => ({ ...s, liest: undefined }));
    toast('Die Texterkennung ließ sich nicht laden – bitte später noch einmal versuchen.');
  }
}

/** Ist eine KI eingerichtet? Nur dann bietet die Karte „Mit KI lesen" an (nie von selbst) */
export const vkKiBereit = (): boolean => aiReady(useBoard.getState().ai);

/** Mit der eingerichteten KI lesen: Bild(er) UND erkannter Text gehen an den KI-Dienst des Nutzers */
export async function visitenkarteKi(boardId: string, id: string): Promise<void> {
  const n = karte(boardId, id);
  if (!n || n.type !== 'kontakt' || !vkKiBereit() || vkStand(id).liest) return;
  const d = n.data as Partial<KontaktData>;
  const bilder = [kontaktBild(d.karteVorne), kontaktBild(d.karteHinten)].filter((x): x is string => !!x);
  if (!bilder.length) return;
  vkAendern(id, (s) => ({ ...s, liest: 'ki', hinweis: undefined }));
  try {
    const { askJson } = await import('./aiActions');
    const antwort = await askJson<Record<string, unknown>>(
      'Du bekommst das Foto einer Visitenkarte (Vorderseite, ggf. Rückseite) und den Text, den eine Texterkennung darin gefunden hat. '
      + 'Lies daraus die Kontaktdaten der PERSON auf der Karte. Antworte NUR mit JSON, exakt in dieser Form (fehlende Angaben leer lassen, nichts erfinden):\n'
      + '{"name":"Vorname Nachname","funktion":"Funktion oder Rolle","firma":"Firma, Behörde oder Organisation","telefone":[{"nummer":"+49 761 1234","art":"Dienstlich|Mobil|Fax|Privat"}],"emails":["adresse@beispiel.de"],"adresse":"Straße Nr\\nPLZ Ort\\nLand (nur wenn genannt)","web":"www.beispiel.de","notiz":"was sonst wichtig ist (kurz)"}\n'
      + `Text der Texterkennung:\n${String(d.karteText ?? '').slice(0, 2500)}`,
      bilder,
    );
    const notiz = textVonAussen(antwort?.notiz, 400);
    const m = uebernehmen(boardId, id, { felder: kontaktVonAussen(antwort), unsicher: notiz ? notiz.split('\n') : [] });
    toast(`${m.text} (KI)`, m.geaendert, 6000);
  } catch (e) {
    vkAendern(id, (s) => ({ ...s, liest: undefined }));
    toast(`KI nicht erreichbar (${String((e as Error)?.message ?? e).slice(0, 80)}) – die Felder aus der Texterkennung bleiben.`, false, 7000);
  }
}

/** Vorschlag annehmen (ein Schritt) oder verwerfen; `alle` nimmt alle offenen an */
export function vorschlagAnnehmen(boardId: string, id: string, i: number | 'alle'): void {
  const v = vkStand(id).vorschlaege ?? [];
  const welche = i === 'alle' ? v : v[i] ? [v[i]] : [];
  if (!welche.length) return;
  const patch = Object.assign({}, ...welche.map((x) => x.patch)) as Partial<KontaktData>;
  schritt(boardId, () => useBoard.getState().updateNodeDataOnBoard(boardId, id, patch));
  vkAendern(id, (s) => ({ ...s, vorschlaege: i === 'alle' ? [] : (s.vorschlaege ?? []).filter((_, j) => j !== i), neu: [...new Set([...(s.neu ?? []), ...welche.map((x) => x.feld)])] }));
}

/** Seite entfernen (ein Schritt) — ohne Rückseite rückt nichts nach; ohne Vorderseite wird die Rückseite zur Vorderseite */
export function visitenkarteEntfernen(boardId: string, id: string, seite: VkSeite): void {
  const n = karte(boardId, id);
  if (!n) return;
  const d = n.data as Partial<KontaktData>;
  const patch: Partial<KontaktData> = seite === 'vorne'
    ? { karteVorne: kontaktBild(d.karteHinten) ?? undefined, karteHinten: undefined, karteText: undefined, karteTextFuer: undefined }
    : { karteHinten: undefined, karteText: undefined, karteTextFuer: undefined };
  schritt(boardId, () => useBoard.getState().updateNodeDataOnBoard(boardId, id, patch));
  vkSetzen(id, null);
}

/** Quelle einer Bild- oder Datei-Karte (data-Adresse oder Blob aus der Geräte-Ablage) */
async function bildQuelle(n: AppNode): Promise<string | Blob | null> {
  if (n.type === 'image') return typeof n.data.src === 'string' && n.data.src ? n.data.src : null;
  if (n.type === 'file') return (typeof n.data.dataUrl === 'string' && n.data.dataUrl) ? n.data.dataUrl : (await loadFile(n.id)) ?? null;
  return null;
}

/**
 * Aus einer Bild-Karte (Foto einer Visitenkarte) einen Kontakt machen: zuschneiden, lesen, Kontakt neben dem Bild mit
 * Pfeil „Visitenkarte". Steht dieselbe Person (E-Mail oder Name) schon als Kontakt auf dem Board, wird sie ergänzt
 * (leere Felder, sonst Vorschläge) und bekommt die Visitenkarte, wenn sie noch keine hat. Rückgabe: Meldung.
 */
export async function bildAlsKontakt(boardId: string, bildId: string): Promise<{ text: string; geaendert: boolean }> {
  const nein = (text: string) => ({ text, geaendert: false });
  const n0 = karte(boardId, bildId);
  if (!n0) return nein('Das Bild ist nicht mehr da.');
  const quelle = await bildQuelle(n0);
  if (!quelle) return nein('Das Bild liegt nicht auf diesem Gerät – zum Übernehmen erst laden.');
  vkSetzen(bildId, { liest: 'bild' });
  let bild: VkBild; let r: { text: string; zeilen: VkZeile[] };
  try {
    bild = await visitenkarteVorbereiten(quelle);
    r = await erkennen(bild.ocr);
  } catch {
    vkSetzen(bildId, null);
    return nein('Das Bild ließ sich nicht lesen – Texterkennung nicht verfügbar oder Format nicht lesbar.');
  } finally { vkSetzen(bildId, null); }
  await einbettenBereit();   // M576: vor dem Blick aufs Board — danach wartet nichts mehr
  const gelesen = visitenkarteLesen(r.zeilen);
  letzte({ zeilen: r.zeilen, gelesen });
  const felder = kontaktVonAussen(gelesen.felder);
  const dk = kontaktDaten(felder);
  if (!dk.name && !dk.firma && !dk.telefone.length && !dk.emails.length) return nein('Auf dem Bild stehen keine Kontaktdaten, die sich lesen ließen.');
  const b = board(boardId);
  const bildJetzt = b?.nodes.find((x) => x.id === bildId);
  if (!b || !bildJetzt) return nein('Das Bild ist nicht mehr da.');
  const anzeige = dk.name || dk.firma || dk.emails[0] || 'Kontakt';
  const perAdresse = kontaktMitAdresse(b.nodes, dk.emails);
  const vorhanden = perAdresse ?? kontaktMitNamen(b.nodes, dk.name);
  const st = useBoard.getState();
  const pfeilFehlt = (k: string) => !b.edges.some((e) => (e.source === bildId && e.target === k) || (e.source === k && e.target === bildId));
  if (vorhanden) {
    const hatKarte = !!kontaktBild((vorhanden.data as Partial<KontaktData>).karteVorne);
    const pfeilWar = pfeilFehlt(vorhanden.id) && st.activeId === boardId;
    if (!hatKarte || pfeilFehlt(vorhanden.id)) {
      schritt(boardId, () => {
        if (!hatKarte) st.updateNodeDataOnBoard(boardId, vorhanden.id, { karteVorne: bild.dataUrl });
        if (pfeilFehlt(vorhanden.id) && st.activeId === boardId) st.addLabeledEdge(bildId, vorhanden.id, 'Visitenkarte');
      });
    }
    textAblegen(boardId, vorhanden.id, r.text);
    const m = uebernehmen(boardId, vorhanden.id, gelesen);
    return { text: `„${anzeige}" steht schon als Kontakt auf dem Board${hatKarte ? '' : ' – Visitenkarte angehängt'}. ${m.text}`, geaendert: m.geaendert || !hatKarte || pfeilWar };
  }
  const platz = einbettenPruefen(bild.dataUrl.length, boardId);
  if (platz !== 'ok') return nein(platz === 'board' ? 'Dieses Board ist zu groß für den Abgleich (über 5 MB, meist Bilder) – die Visitenkarte passt nicht mehr hinein. Bilder hier löschen oder den Kontakt auf ein anderes Board legen.' : 'Browser-Speicher fast voll – die Visitenkarte passt nicht mehr hinein. Nicht mehr gebrauchte Boards löschen (vorher Einstellungen → Sichern & Export → „Alles sichern“).');
  const unsicher = gelesen.unsicher.map((z) => textVonAussen(z, 160)).filter(Boolean);
  const pos = findFreeSpot(b.nodes, { x: bildJetzt.position.x + sizeOf(bildJetzt).w + 60, y: bildJetzt.position.y }, { w: 300, h: 240 });
  const neu = makeKontakt(pos, { ...dk, ...(unsicher.length ? { notiz: unsicher.join('\n') } : {}), karteVorne: bild.dataUrl });
  (neu.data as Partial<KontaktData>).karteTextFuer = vkFingerabdruck(neu.data as Partial<KontaktData>);
  (neu.data as Partial<KontaktData>).karteText = textVonAussen(r.text, 4000);
  if (st.activeId !== boardId) return nein('Das Board wurde inzwischen gewechselt – bitte noch einmal versuchen.');
  schritt(boardId, () => {
    st.addNode(neu);
    st.addLabeledEdge(bildId, neu.id, 'Visitenkarte');
  });
  vkSetzen(neu.id, { neu: Object.keys(felder).concat(unsicher.length ? ['notiz'] : []) });
  const teile = [dk.funktion && 'Funktion', dk.firma && 'Firma', dk.telefone.length && zahlWort(dk.telefone.length, 'Rufnummer', 'Rufnummern'), dk.emails.length && 'E-Mail', dk.adresse && 'Anschrift', dk.web && 'Webseite'].filter(Boolean);
  return { text: `Kontakt „${anzeige}" aus der Visitenkarte angelegt${teile.length ? ` – mit ${teile.join(', ')}` : ''}`, geaendert: true };
}
