// M159: EINE Import-Pipeline für lokale Dateien — gefüttert vom Drag & Drop
// aufs Board UND vom „Datei einfügen"-Dialog im ＋-Menü (am Smartphone gibt es
// kein Drag & Drop). Die Weiche kennt alle integrierbaren Typen: Kalender
// (.ics), Board-/Voll-Exporte (.json), E-Mails (.eml/.msg), eigene Apps
// (.html), Markdown/Text als Notiz (M332), Bilder — und alles andere als
// Datei-Karte (PDF mit Vorschau).
// Jede LOKALE Datei wird zusätzlich in den Team-Ordner gespiegelt, wenn das
// aktive Board zu einem verbundenen Team-Projekt gehört (attachments.ts).
import { mutedHistory, useBoard, selectActiveBoard } from '../store';
import { guessMime, MAX_EMBED_BYTES, parseEml, parseMsg } from './parseEmail';
import { bildMasse, imageFileToDataUrl, readFileAsDataUrl } from './image';
import { canEmbed, einbettenPruefen, makeCalendar, makeEmail, makeFile, makeHtmlApp, makeImage, makeKontakt, makeNote, makeSheet } from './nodes';
import { einbettenBereit } from './einbetten';
// M184: statisch importiert (kein dynamic import) — vite-plugin-singlefile
// backt alles in EINE Datei; ein nachgeladener Zusatz-Brocken wäre dort nach
// dem Deploy nicht auffindbar (dieselbe Falle wie beim Mermaid-Modul, M90).
import { docxToBlocks } from './docx';
import { boardDateienUebernehmen, cloneSharedBoard, parseBoardDatei } from './share';
import { gestaltLaden } from './sicher';
import { sicherungEinspielenOeffnen } from './sicherungTakt';
import type { IcsEvent } from './ics';
import { vcardLesen, vcardText, VCARD_MAX } from './vcard';
import { saveHtml } from './htmlStore';
import { saveFile } from './fileStore';
import { mirrorAttachment } from './attachments';
import { textZuBloecken, wirdNotiz } from './textNotiz';
import { sofortStartenVormerken, VIBE_STUDIO, vibeStudioVorlage } from './vibeStudio';

/** M337: Word beim Import als Notiz statt als Dokument-Karte? Nein — die Umwandlung gibt es auf Wunsch (textNotiz.ts) */
const WORD_ALS_NOTIZ = false;
import type { AppNode } from '../types';
import { zahlWort } from './sprache';

/** Kopie in den Team-Ordner legen und den Pfad an der Karte vermerken —
 *  bewusst fire-and-forget: der Import wartet nicht auf den Cloud-Ordner */
function mirror(file: File, nodeId: string | null, note: { done: boolean }): void {
  void mirrorAttachment(file)
    .then((ref) => {
      if (!ref) return;
      // ohne Undo-Schritt: der Pfad-Vermerk ist Buchhaltung, keine Bearbeitung
      if (nodeId) mutedHistory(() => useBoard.getState().updateNodeData(nodeId, { ref }));
      if (!note.done) {
        note.done = true;
        useBoard.getState().showToast(`Kopie im Team-Ordner abgelegt (${ref.split('/').slice(0, -1).join('/')}/)`);
      }
    })
    .catch(() => {});
}

/**
 * M425: Neue Präsentation (Vibe Studio) als App-Karte — startet sofort, der Editor ist mit „Bearbeiten" (E) bereit.
 * Die Karte ist eine ganz normale eigene App: Team-Ordner-Kopie, Speicherstand, „Im eigenen Tab", Herunterladen.
 */
export async function praesentationAnlegen(pos: { x: number; y: number }, fertig?: { html: string; name: string }): Promise<string | null> {
  const { addNode, showToast } = useBoard.getState();
  let html: string;
  if (fertig) html = fertig.html;   // M427: von der KI gebaut (aiActions.ts → kiPraesentation.ts)
  else {
    try {
      html = await vibeStudioVorlage();
    } catch {
      showToast('Die Vorlage für Präsentationen ist gerade nicht erreichbar – bitte mit Internet erneut versuchen.');
      return null;
    }
  }
  const node = makeHtmlApp(pos, { name: fertig?.name || 'Präsentation', size: html.length });
  // 16 : 9 und Platz für die Werkzeugleiste des Editors
  node.width = 800;
  node.height = 520;
  node.data.vorlage = VIBE_STUDIO;
  await saveHtml(node.id, html);
  sofortStartenVormerken(node.id);
  addNode(node);
  if (!fertig) showToast('Präsentation angelegt – „Bearbeiten" in der Folie (oder E) öffnet den Editor, gespeichert wird in der Karte.');
  mirror(new File([html], `${(fertig?.name || 'Präsentation').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Präsentation'}.html`, { type: 'text/html' }), node.id, { done: false });
  return node.id;
}

/**
 * M164: HTML-App von einer URL holen. Zwei Wege, automatisch gewählt:
 * - KOPIE: Die Quelle erlaubt browserübergreifendes Lesen (CORS — z. B.
 *   GitHub Raw, Gists, CDNs) → die App wird eine ganz normale lokale
 *   App-Karte (offline, Team-Spiegel, Speicherstand); die URL bleibt als
 *   Quelle vermerkt („Von der Quelle neu laden").
 * - LIVE: Die Quelle verweigert das Lesen → die Karte bettet die URL direkt
 *   ein (iframe). Immer aktuell, braucht aber Internet; die Seite läuft
 *   unter IHRER Herkunft — die Browser-Same-Origin-Policy hält sie von
 *   PixiNotes fern. Adressen mit PixiNotes' EIGENER Herkunft werden
 *   abgelehnt (sie bekämen sonst im Live-Modus unseren Speicher zu sehen).
 */
export async function importHtmlAppFromUrl(rawUrl: string, pos: { x: number; y: number }): Promise<'kopie' | 'live' | null> {
  const { addNode, showToast } = useBoard.getState();
  let u: URL;
  try {
    u = new URL(rawUrl.trim());
  } catch {
    showToast('Das ist keine gültige Adresse (URL).');
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    showToast('Nur http(s)-Adressen sind möglich.');
    return null;
  }
  const last = decodeURIComponent(u.pathname.split('/').pop() ?? '');
  const name = /\.html?$/i.test(last) ? last : (last || u.hostname);
  try {
    const res = await fetch(u.href, { mode: 'cors' });
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    if (!/<[a-z!]/i.test(text)) throw new Error('kein HTML');
    const node = makeHtmlApp(pos, { name, size: text.length });
    (node.data as { url?: string }).url = u.href;
    await saveHtml(node.id, text);
    addNode(node);
    showToast(`„${name}" von der Adresse kopiert – mit ▶ starten (läuft auch offline).`);
    mirror(new File([text], name, { type: 'text/html' }), node.id, { done: false });
    return 'kopie';
  } catch {
    // M165: GLEICHE Herkunft wie PixiNotes (z. B. eigene GitHub-Pages-Seite
    // neben der PixiNotes-Instanz) darf zwar KOPIERT werden (oben — dort
    // greift die strikte Sandbox), aber nie LIVE eingebettet: mit
    // allow-same-origin sähe sie unseren Speicher. Scheitert hier also
    // ausgerechnet der Kopier-Weg, gibt es keinen sicheren Live-Ausweg.
    if (u.origin === window.location.origin) {
      showToast('Diese Adresse lässt sich weder kopieren noch einbetten.');
      return null;
    }
    const node = makeHtmlApp(pos, { name, size: 0 });
    Object.assign(node.data, { url: u.href, live: true });
    addNode(node);
    showToast('Die Quelle erlaubt kein Kopieren, die App wird live eingebettet.');
    return 'live';
  }
}

/** M392: „Speicher fast voll" wird je Sitzung einmal gesagt, nicht bei jedem Foto */
/** M576: je Grund einmal je Sitzung gemeldet ('voll' = Browser-Speicher, 'board' = Board zu groß für den Abgleich) */
const vollGemeldet = new Set<string>();

/** Dateien importieren; gibt die Zahl der angelegten/verarbeiteten Karten zurück */
export async function importFilesToBoard(
  files: File[], basePos: { x: number; y: number },
  /** M478: `ablegen` nimmt die fertigen Karten entgegen, statt sie aufs aktive Board zu legen (Eingang). Dann gibt
   *  es keine Sonderwege, die das aktive Board ändern (Termine in dessen Kalender, Board-Dateien) und keinen
   *  Team-Spiegel — die Datei wird eine Karte wie jede andere und erst beim Einsortieren Teil eines Boards. */
  opts?: { ablegen?: (node: AppNode) => void },
): Promise<number> {
  const { addNode: aufsBoard, showToast } = useBoard.getState();
  const addNode = opts?.ablegen ?? aufsBoard;
  const spiegeln: typeof mirror = opts?.ablegen ? () => {} : mirror;
  const mirrorNote = { done: false };
  let offset = 0;
  let placed = 0;
  // M576: Rechnet canEmbed schon mit der Geräte-Ablage? (Sonst zählten Bilder mit, die gar nicht im localStorage liegen)
  await einbettenBereit();

  for (const file of files) {
    const pos = { x: basePos.x + offset, y: basePos.y + offset };
    offset += 36;
    const ext = file.name.split('.').pop()?.toLowerCase();
    /**
     * M254: Der Dateityp aus der Endung, wenn das System keinen mitgibt.
     *
     * iOS liefert beim Weg über die Dateien-App (und bei iCloud-Dateien)
     * regelmäßig einen LEEREN `type`. Die alte Prüfung `file.type.startsWith
     * ('image/')` schlug dann fehl, und jedes Foto landete als Datei-Karte
     * statt als Bild — genau der gemeldete Fall.
     */
    const mime = file.type || guessMime(file.name);
    const istBild = mime.startsWith('image/');

    try {
      if (ext === 'ics' && !opts?.ablegen) {
        // Outlook/Google/Apple-Kalender: Termine in die Kalender-Karte mergen
        // M473: Der ICS-Leser (mit Zeitzonen und Serien) lädt erst hier nach — er gehört nicht in den Start (m446)
        const { mergeEvents, parseIcs } = await import('./ics');
        const events = parseIcs(await file.text());
        if (events.length === 0) { showToast('Keine Termine in der .ics-Datei gefunden.'); continue; }
        const st = useBoard.getState();
        let cal: AppNode | undefined = selectActiveBoard(st).nodes.find((n) => n.type === 'calendar');
        if (!cal) { cal = makeCalendar(pos); st.addNode(cal); }
        const cur = (cal.data.icsEvents as IcsEvent[] | undefined) ?? [];
        st.updateNodeData(cal.id, { icsEvents: mergeEvents(cur, events) });
        showToast(`${zahlWort(events.length, 'Termin', 'Termine')} in die Kalender-Karte importiert`);
        placed++;
        continue;
      }
      if (ext === 'vcf' || ext === 'vcard' || /^text\/(x-)?vcard/i.test(file.type)) {
        // M450: Visitenkarten (Outlook, Apple, Android, Google) → eine Kontakt-Karte je Kontakt, nebeneinander.
        const kontakte = vcardLesen(vcardText(await file.arrayBuffer()));
        if (kontakte.length === 0) { showToast(`In „${file.name}" steht kein Kontakt.`); continue; }
        kontakte.forEach((k, i) => addNode(makeKontakt({ x: pos.x + (i % 4) * 320, y: pos.y + Math.floor(i / 4) * 230 }, k)));
        showToast(kontakte.length === 1
          ? `Kontakt „${kontakte[0].name}" übernommen.`
          : `${zahlWort(kontakte.length, 'Kontakt', 'Kontakte')} übernommen${kontakte.length >= VCARD_MAX ? ` (höchstens ${VCARD_MAX} je Datei)` : ''}.`);
        placed++;
        continue;
      }
      if (ext === 'pixinotes' && !opts?.ablegen) {
        // M476: Eine Sicherung (ein Board oder alles) — erst die Vorschau, dann einspielen
        sicherungEinspielenOeffnen(file);
        placed++;
        continue;
      }
      if (ext === 'json' && !opts?.ablegen) {
        // Geteiltes Board (.pixiboard.json) oder Voll-Export importieren
        const text = await file.text();
        const datei = parseBoardDatei(text);
        const shared = datei?.board;
        if (shared) {
          const idMap = new Map<string, string>();
          await gestaltLaden().catch(() => null);   // M522: die Gestalt-Prüfung für cloneSharedBoard
          useBoard.getState().importBoard(cloneSharedBoard(shared, idMap));
          void boardDateienUebernehmen(datei?.dateien, idMap);   // M390: große Dateien und Tools aus der Datei
          showToast(`Geteiltes Board „${shared.name}" importiert`);
          placed++;
          continue;
        }
        const full = JSON.parse(text);
        if (full?.app === 'pixinotes' && Array.isArray(full.boards) && full.boards.length > 0) {
          // M476: Ein kompletter Stand ersetzt nicht mehr ungefragt alles — die Vorschau zeigt, was drin ist,
          // und bietet „als Kopie" (Standard) oder „vorhandene ersetzen" (mit Versionen und Rückgängig)
          sicherungEinspielenOeffnen(file);
          placed++;
          continue;
        }
        showToast('JSON erkannt, aber keine PixiNotes-Datei – als Datei-Karte abgelegt.');
      }
      if (ext === 'docx' && WORD_ALS_NOTIZ) {
        // M184: Word-Dokument → Notiz-Karte. Das ist zugleich der kontofreie
        // OneNote-Weg: „Datei → Exportieren → Word" und die Datei hier ablegen.
        // M337: Standard ist jetzt die DOKUMENT-Karte (Datei-Karte mit Seiten,
        // wie PDF); die Notiz gibt es per Auswahl → ⋯ → „Als Notiz übernehmen".
        const res = await docxToBlocks(file);
        if (res.blocks.length === 0) { showToast(`„${file.name}" enthält keinen lesbaren Text.`); continue; }
        const note = makeNote(pos, { blocks: res.blocks });
        note.width = 340;
        addNode(note);
        let imgOffset = 0;
        for (const img of res.images.slice(0, 8)) {
          imgOffset += 1;
          if (!canEmbed(img.src.length)) break;
          addNode(makeImage({ x: pos.x + 380, y: pos.y + (imgOffset - 1) * 220 }, img.src, img.alt ?? file.name));
        }
        showToast(`„${res.title || file.name}" als Notiz übernommen${res.images.length ? ` (+ ${zahlWort(Math.min(res.images.length, 8), 'Bild', 'Bilder')})` : ''}.`);
        spiegeln(file, note.id, mirrorNote);
        placed++;
        continue;
      }
      if (ext === 'xlsx' || ext === 'xlsm') {
        /**
         * M256: Excel-Liste → Rechen-Tabelle, die weiterrechnet.
         *
         * Übernommen werden Werte UND Formeln. Wer danach eine Zahl ändert,
         * sieht die Summe sofort mitwandern — es ist keine tote Momentaufnahme.
         */
        const puffer = await file.arrayBuffer();
        // M409: Der Excel-Leser (samt Stilen und Zahlenformaten) wird erst geladen, wenn eine Excel-Datei kommt
        const { blattNamen, leseXlsx } = await import('./xlsx');
        const namen = await blattNamen(puffer);
        /**
         * M406: Das Original bleibt bei der Tabelle – wer die Datei wieder braucht (weitergeben, in Excel öffnen),
         * lädt sie von der Karte herunter. Jede Karte trägt es selbst (so bleibt es beim Verschieben, Kopieren und
         * Löschen einzelner Blätter erhalten): immer in der Geräte-Ablage, und im Board, solange es klein genug ist.
         */
        const blaetter = Math.max(1, Math.min(namen.length || 1, 8));
        let original: string | undefined = file.size * blaetter <= MAX_EMBED_BYTES ? await readFileAsDataUrl(file) : undefined;
        if (original && !canEmbed(original.length * blaetter)) original = undefined;
        // Jedes Blatt wird eine eigene Karte — nebeneinander abgelegt
        let erste: string | null = null;
        let gesetzt = 0;
        for (let i = 0; i < Math.max(1, Math.min(namen.length || 1, 8)); i += 1) {
          const blatt = await leseXlsx(puffer, i);
          if (Object.keys(blatt.zellen).length === 0) continue;
          const spalten = Math.min(26, blatt.spalten);
          const node = makeSheet({ x: pos.x + gesetzt * 60, y: pos.y + gesetzt * 60 }, {
            title: blatt.name || file.name.replace(/\.xls[xm]$/i, ''),
            cells: blatt.zellen,
            cols: spalten,
            rows: blatt.zeilen,
            quelle: namen.length > 1 ? `${file.name} · ${blatt.name}` : file.name,
            datei: file.name, mime, size: file.size, lokal: true, ...(original ? { dataUrl: original } : {}),
            // M407: Links der Zellen; und trägt das Blatt einen Filter oder eine „Tabelle", kommt sie als Datentabelle an
            ...(blatt.links ? { links: blatt.links } : {}),
            ...(blatt.kopf ? { kopf: blatt.kopf, bis: blatt.bis, filterAn: true } : {}),
            // M409: Aussehen der Zellen, Spaltenbreiten, verbundene Zellen
            ...(blatt.stilListe ? { stilListe: blatt.stilListe, stile: blatt.stile } : {}),
            ...(blatt.colW ? { colW: blatt.colW } : {}),
            ...(blatt.verbunden ? { verbunden: blatt.verbunden } : {}),
          });
          try {
            await saveFile(node.id, file);
          } catch (e) {
            // Gerätespeicher voll: Die Tabelle kommt trotzdem – das Original nur, wenn es im Board Platz hat
            console.error('Datei-Ablage fehlgeschlagen:', e);
            delete node.data.lokal;
            if (!original) { delete node.data.datei; delete node.data.mime; delete node.data.size; }
          }
          // Breite der Karte: die Spalten in ihrer Breite aus der Datei (sonst 96 Punkte je Spalte)
          node.width = Math.min(920, Math.max(300, 62 + Array.from({ length: spalten }, (_, sp) => blatt.colW?.[String.fromCharCode(65 + sp)] ?? 96).reduce((a, b) => a + b, 0)));
          node.height = Math.min(620, 120 + blatt.zeilen * 30);
          addNode(node);
          erste = erste ?? node.id;
          gesetzt += 1;
        }
        if (!gesetzt) { showToast(`„${file.name}" enthält keine gefüllten Zellen.`); continue; }
        showToast(gesetzt > 1
          ? `${gesetzt} Blätter aus „${file.name}" übernommen – Formeln inklusive.`
          : `„${file.name}" als Rechen-Tabelle übernommen – Formeln inklusive.`);
        spiegeln(file, erste, mirrorNote);
        placed++;
        continue;
      }
      if (wirdNotiz(file.name, file.size)) {
        // M332: Markdown und kurze Textdateien werden formatierte Notizen —
        // Überschriften, Listen und Checklisten bleiben, was sie sind. Vorher
        // lagen sie als Datei-Karten mit rohen „##" und „- [ ]" im Text.
        const blocks = await textZuBloecken(file.name, await file.text());
        if (blocks.length === 0) { showToast(`„${file.name}" enthält keinen Text.`); continue; }
        const note = makeNote(pos, { blocks });
        note.width = 340;
        addNode(note);
        showToast(/\.(md|markdown|mdown|mkd)$/i.test(file.name)
          ? `„${file.name}" als Notiz übernommen – formatiert, nicht als Rohtext.`
          : `„${file.name}" als Notiz übernommen.`);
        spiegeln(file, note.id, mirrorNote);
        placed++;
        continue;
      }
      if (ext === 'html' || ext === 'htm') {
        // Eigene App (M158): Quelltext nach IndexedDB — NICHT ins Board
        // (mehrere MB würden den localStorage-Stand sprengen, s. canEmbed)
        const node = makeHtmlApp(pos, { name: file.name, size: file.size });
        await saveHtml(node.id, await file.text());
        addNode(node);
        showToast(`„${file.name}" als App-Karte abgelegt – mit ▶ starten.`);
        spiegeln(file, node.id, mirrorNote);
        placed++;
        continue;
      }
      if (ext === 'eml' || file.type === 'message/rfc822') {
        const email = await parseEml(await file.arrayBuffer());
        addNode(makeEmail(pos, email));
        showToast(`„${email.subject}" importiert – ${zahlWort(email.attachments.length, 'Anhang', 'Anhänge')} als Chips`);
        spiegeln(file, null, mirrorNote);
      } else if (ext === 'msg') {
        const email = await parseMsg(await file.arrayBuffer());
        addNode(makeEmail(pos, email));
        showToast(`Outlook-Mail „${email.subject}" importiert`);
        spiegeln(file, null, mirrorNote);
      } else if (istBild) {
        const src = await imageFileToDataUrl(file, mime);
        if (src === null) {
          // Dieser Browser kann das Format nicht dekodieren (z. B. HEIC außerhalb
          // von Safari). Lieber eine ehrliche Datei-Karte als ein leerer Rahmen.
          const node = makeFile(pos, { name: file.name, size: file.size, mime,
            dataUrl: file.size <= MAX_EMBED_BYTES ? await readFileAsDataUrl(file) : undefined });
          addNode(node);
          showToast(`„${file.name}": Dieses Bildformat kann der Browser nicht anzeigen – als Datei abgelegt.`);
          spiegeln(file, node.id, mirrorNote);
          placed++;
          continue;
        }
        const platz = einbettenPruefen(src.length);
        if (platz !== 'ok') {
          // M303: Zu groß fürs Board — als Datei-Karte in der Geräte-Ablage
          // (IndexedDB, M259), NICHT als Base64 im Stand: Der hätte danach
          // jeden Speichervorgang scheitern lassen, genau das, was canEmbed
          // verhindern soll. Über den Team-Ordner bleibt das Bild außerdem
          // erreichbar (M159).
          const node = makeFile(pos, { name: file.name, size: file.size, mime, lokal: true });
          try {
            await saveFile(node.id, file);
          } catch (e) {
            console.error('Datei-Ablage fehlgeschlagen:', e);
            delete node.data.lokal;
          }
          addNode(node);
          // M392: Das Bild erscheint wie jedes andere (rahmenlos) — der Hinweis nennt nur noch den Zustand, einmal je Sitzung
          if (!vollGemeldet.has(platz)) {
            vollGemeldet.add(platz);
            showToast(platz === 'board'
              ? 'Dieses Board ist zu groß für den Abgleich (über 5 MB) – neue Bilder liegen hier ab jetzt in der Geräte-Ablage statt im Board.'
              : 'Speicher fast voll – neue Bilder liegen ab jetzt in der Geräte-Ablage statt im Board.', false, 7000);
          }
          spiegeln(file, node.id, mirrorNote);
        } else {
          const node = makeImage(pos, src, file.name, await bildMasse(src));
          addNode(node);
          spiegeln(file, node.id, mirrorNote);
        }
      } else {
        /**
         * M259: Der Inhalt geht IMMER in die lokale Ablage (IndexedDB) —
         * daher gibt es die Vorschau jetzt in jeder Größe.
         *
         * Im Board-Stand bleibt er nur, solange er klein genug ist: Der
         * Stand liegt im localStorage und reist über Sync, Export und
         * Teilen-Links mit; eine 40-MB-PDF darin würde jeden weiteren
         * Speichervorgang des ganzen Boards zerstören (canEmbed).
         */
        let dataUrl = file.size <= MAX_EMBED_BYTES ? await readFileAsDataUrl(file) : undefined;
        if (dataUrl && !canEmbed(dataUrl.length)) dataUrl = undefined;
        const node = makeFile(pos, {
          name: file.name, size: file.size, mime, dataUrl,
          lokal: true,       // Inhalt liegt auf diesem Gerät — s. fileStore.ts
        });
        try {
          await saveFile(node.id, file);
        } catch (e) {
          // Kein Platz mehr oder privater Modus: ehrlich melden statt eine
          // Karte anzulegen, die eine Vorschau verspricht, die nie kommt.
          console.error('Datei-Ablage fehlgeschlagen:', e);
          delete node.data.lokal;
          showToast(`„${file.name}" konnte nicht abgelegt werden – der Gerätespeicher ist voll.`);
        }
        addNode(node);
        spiegeln(file, node.id, mirrorNote);
      }
      placed++;
    } catch (err) {
      console.error('Import fehlgeschlagen:', err);
      showToast(`„${file.name}" konnte nicht gelesen werden`);
    }
  }
  return placed;
}
