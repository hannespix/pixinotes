// M607: Ein ganzes Board als PDF — in drei Aufteilungen:
//   eins    Ein Dokument: Deckblatt (Name, Datum, Bild des Boards), Inhaltsverzeichnis mit Seitenzahlen und
//           Lesezeichen, je Rahmen ein Kapitel (Bild des Rahmens, dann jede Karte mit vollem Inhalt als Text),
//           zuletzt „Weitere Karten".
//   rahmen  Je Rahmen eine PDF (Aufbau wie ein Kapitel) in einer ZIP.
//   karten  Je Karte eine Datei in einer ZIP — auf Wunsch im Originalformat (Bild, Datei, Tabelle als CSV,
//           Kontakt als vCard, Notiz zusätzlich als Word), sonst als PDF.
//
// Alles im Browser, ohne Netz: pdf-lib setzt die Seiten, die Schrift reist im Paket mit (schrift.ts), Bilder kommen
// aus der Fläche (lib/exporter.ts) oder aus den Karten selbst. Gearbeitet wird in Häppchen mit Pausen — die Seite
// bleibt bedienbar, der Fortschritt steht im Dialog, „Abbrechen" greift nach dem laufenden Schritt.
import { PDFDocument } from 'pdf-lib';
import type { BoardDoc } from '../../store/typen';
import type { AppNode, KontaktData } from '../../types';
import { triggerDownload } from '../download';
import { flaechenSchriften } from '../exporter';
import { allesZeigen } from '../fernRuhe';
import { sheetZeilen } from '../serialize';
import { sprache, t, zahlWort } from '../sprache';
import { zipBauen, type ZipEintrag } from '../zip';
import { aufnahme, dateiInhalt } from './bilder';
import { artName, kartenBloecke, kartenTitel, type KartenHilfe } from './inhalt';
import { dateiName, gliederung, type Kapitel } from './plan';
import { lesezeichenSetzen, Setzer } from './satz';
import { schriftenEinbetten } from './schrift';

export type Aufteilung = 'eins' | 'rahmen' | 'karten';
export interface PdfOptionen {
  aufteilung: Aufteilung;
  quer: boolean;
  kommentare: boolean;
  archiv: boolean;
  /** nur die markierten Karten bzw. Rahmen */
  auswahl: Set<string> | null;
  /** je Karte: Originalformate, wo sinnvoll */
  original: boolean;
  /** je Karte: Notizen zusätzlich als Word */
  word: boolean;
  /** M606: Sprechernotizen der Rahmen unter das Rahmenbild (Standard aus — sie sind für den Vortragenden) */
  sprechernotizen?: boolean;
}
export interface Fortschritt { fertig: number; von: number; was: string }
export interface Ergebnis { datei: string; bytes: number; dateien: number }

export class Abgebrochen extends Error { constructor() { super('abgebrochen'); } }

const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
const heute = () => new Date().toLocaleDateString(sprache() === 'en' ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const seiteText = (n: number, von: number) => t(`Seite ${n} von ${von}`);

/** Dateiname ohne Zeichen, die ein Dateisystem ablehnt */
export function dateiBasis(name: string): string {
  // eslint-disable-next-line no-control-regex
  return name.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Board';
}

async function neuesDokument(titel: string, quer: boolean): Promise<Setzer> {
  const doc = await PDFDocument.create();
  doc.setTitle(titel, { showInWindowTitleBar: true });
  doc.setAuthor('PixiNotes');
  doc.setCreator('PixiNotes');
  doc.setProducer('PixiNotes (pdf-lib)');
  doc.setLanguage(sprache() === 'en' ? 'en' : 'de');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());
  return new Setzer(doc, await schriftenEinbetten(doc), quer);
}

export async function boardPdfErstellen(board: BoardDoc, o: PdfOptionen, melde: (f: Fortschritt) => void, abbruch: () => boolean): Promise<Ergebnis> {
  const nodes = board.nodes as AppNode[];
  const hatRahmen = nodes.some((n) => n.type === 'frame' && (o.archiv || !n.archived));
  const plan = gliederung(nodes, board.edges, {
    archiv: o.archiv, auswahl: o.auswahl,
    weitereTitel: hatRahmen ? t('Weitere Karten') : t('Karten'), ohneRahmenTitel: t('Rahmen'),
  });
  const karten = plan.kapitel.flatMap((k) => k.karten);
  if (!karten.length && !plan.kapitel.length) throw new Error(t('Keine Karten zum Exportieren.'));

  let fertig = 0;
  const von = o.aufteilung === 'eins' ? 2 + plan.kapitel.filter((k) => k.rahmen).length + karten.length
    : o.aufteilung === 'rahmen' ? 1 + plan.kapitel.length + karten.length : 1 + karten.length;
  const schritt = async (was: string) => {
    if (abbruch()) throw new Abgebrochen();
    melde({ fertig, von, was });
    await pause();
    if (abbruch()) throw new Abgebrochen();
  };
  const geschafft = () => { fertig = Math.min(von, fertig + 1); };

  await schritt(t('Vorbereiten …'));
  const wieder = await allesZeigen();
  try {
    const fontEmbedCSS = await flaechenSchriften();
    const hilfe: KartenHilfe = { edges: board.edges, fontEmbedCSS, kommentare: o.kommentare ? (board.comments ?? []) : null };

    /** Eine Karte setzen: Überschrift (mit Lesezeichen), Inhalt, zum Schluss ein wenig Luft */
    const karteSetzen = async (s: Setzer, n: AppNode, ebene: 1 | 2) => {
      await schritt(`${t('Karte')}: ${kartenTitel(n)}`);
      s.ueberschrift(kartenTitel(n), ebene, { marke: true, zusatz: artName(n.type) });
      for (const b of await kartenBloecke(n, hilfe)) {
        if (b.art === 'pdf') {
          try {
            const zahl = await s.pdfAnhaengen(b.bytes);
            if (!zahl) s.text([{ text: t('Die PDF hat keine Seiten.') }], { leise: true });
          } catch {
            s.text([{ text: t('Diese PDF ließ sich nicht einfügen (verschlüsselt oder beschädigt).') }], { leise: true });
          }
          continue;
        }
        await s.block(b);
      }
      s.abstand(ebene === 2 ? 10 : 0);
      geschafft();
    };

    /** Ein Kapitel: Überschrift, Bild des Rahmens, dann die Karten */
    const kapitelSetzen = async (s: Setzer, k: Kapitel) => {
      s.seitenwechsel();
      s.ueberschrift(k.titel, 1, { marke: true, zusatz: zahlWort(k.karten.length, 'Karte', 'Karten') });
      if (k.rahmen && k.bild.length) {
        await schritt(`${t('Bild')}: ${k.titel}`);
        const bild = await aufnahme(k.bild, { edges: board.edges, rand: 24, fontEmbedCSS });
        if (bild) await s.bild(bild, { maxH: Math.max(200, s.rest - 20) });
        geschafft();
      }
      const notizen = o.sprechernotizen && k.rahmen ? String((k.rahmen.data as { notizen?: unknown }).notizen ?? '').trim() : '';
      if (notizen) {
        s.ueberschrift(t('Sprechernotizen'), 3);
        for (const z of notizen.split(/\n+/)) if (z.trim()) s.text([{ text: z.trim() }], { zitat: true, nach: 3 });
        s.abstand(8);
      }
      for (const n of k.karten) await karteSetzen(s, n, 2);
    };

    const dateiTitel = board.name || t('Board');
    if (o.aufteilung === 'eins') {
      const s = await neuesDokument(dateiTitel, o.quer);
      // Deckblatt
      await schritt(t('Deckblatt'));
      const deck = s.neueSeite();
      s.eigene.delete(deck);
      s.abstand(30);
      s.text([{ text: dateiTitel, fett: true }], { groesse: 30, nach: 6 });
      s.text([{ text: heute() }], { groesse: 13, leise: true, nach: 2 });
      const rahmenZahl = plan.kapitel.filter((k) => k.rahmen).length;
      s.text([{ text: [rahmenZahl ? zahlWort(rahmenZahl, 'Rahmen', 'Rahmen') : '', zahlWort(karten.length, 'Karte', 'Karten'), o.auswahl ? t('Auswahl') : ''].filter(Boolean).join(' · ') }], { groesse: 10.5, leise: true, nach: 18 });
      const gesamt = await aufnahme(plan.nodes, { edges: board.edges, rand: 40, fontEmbedCSS });
      if (gesamt && s.seite === deck) await s.bild(gesamt, { maxH: Math.max(160, s.rest - 40) });
      s.y = 104; s.seite = deck;
      s.text([{ text: t('Erstellt mit PixiNotes') }], { groesse: 9, leise: true });
      geschafft();
      for (const k of plan.kapitel) await kapitelSetzen(s, k);
      // Inhaltsverzeichnis hinter dem Deckblatt
      await schritt(t('Inhaltsverzeichnis'));
      const marken = [...s.marken];
      let zahl = 1; let rest = marken.length - s.verzeichnisZeilen(true);
      while (rest > 0) { zahl += 1; rest -= s.verzeichnisZeilen(false); }
      const vz = Array.from({ length: zahl }, (_, i) => s.doc.insertPage(1 + i, [s.seiteW, s.seiteH]));
      s.verzeichnis(vz, t('Inhalt'), marken);
      lesezeichenSetzen(s.doc, [{ titel: t('Inhalt'), ebene: 1, seite: vz[0], y: s.seiteH }, ...marken]);
      s.fusszeilen(dateiTitel, seiteText);
      geschafft();
      const bytes = await s.doc.save({ useObjectStreams: true });
      const datei = `${dateiBasis(dateiTitel)}.pdf`;
      herunterladen(bytes, datei, 'application/pdf');
      return { datei, bytes: bytes.length, dateien: 1 };
    }

    const eintraege: ZipEintrag[] = [];
    const vergeben = new Set<string>();
    if (o.aufteilung === 'rahmen') {
      const stellen = String(plan.kapitel.length).length > 2 ? 3 : 2;
      for (const [i, k] of plan.kapitel.entries()) {
        const s = await neuesDokument(`${dateiTitel} - ${k.titel}`, o.quer);
        await kapitelSetzen(s, k);
        lesezeichenSetzen(s.doc, s.marken);
        s.fusszeilen(`${dateiTitel} · ${k.titel}`, seiteText);
        eintraege.push({ name: dateiName(i + 1, k.titel, 'pdf', vergeben, stellen), daten: await s.doc.save({ useObjectStreams: true }) });
        await pause();
      }
    } else {
      const stellen = String(karten.length).length > 2 ? 3 : 2;
      for (const [i, n] of karten.entries()) {
        const nr = i + 1;
        const titel = kartenTitel(n);
        const original = o.original ? await originalDatei(n) : null;
        if (original) {
          await schritt(`${t('Karte')}: ${titel}`);
          eintraege.push({ name: dateiName(nr, titel, original.endung, vergeben, stellen), daten: original.bytes });
          geschafft();
        } else {
          const s = await neuesDokument(titel, o.quer);
          await karteSetzen(s, n, 1);
          lesezeichenSetzen(s.doc, s.marken);
          s.fusszeilen(`${dateiTitel} · ${titel}`, seiteText);
          eintraege.push({ name: dateiName(nr, titel, 'pdf', vergeben, stellen), daten: await s.doc.save({ useObjectStreams: true }) });
        }
        if (o.original && o.word && n.type === 'note') {
          const docx = await notizAlsWord(n);
          if (docx) eintraege.push({ name: dateiName(nr, titel, 'docx', vergeben, stellen), daten: docx });
        }
        await pause();
      }
    }
    await schritt(t('ZIP schreiben …'));
    const zip = zipBauen(eintraege);
    // Bindestrich statt Gedankenstrich: Chromium verwirft Dateinamen mit „–“ (der Download hieße „download“)
    const datei = `${dateiBasis(dateiTitel)} - ${o.aufteilung === 'rahmen' ? t('PDF je Rahmen') : t('Datei je Karte')}.zip`;
    triggerDownload(URL.createObjectURL(zip), datei);
    geschafft();
    melde({ fertig, von, was: '' });
    return { datei, bytes: zip.size, dateien: eintraege.length };
  } finally {
    wieder();
  }
}

function herunterladen(bytes: Uint8Array, name: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  triggerDownload(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const ENDUNG: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp',
  'application/pdf': 'pdf',
};

/** Originalformat einer Karte, wo es eines gibt — sonst null (dann wird sie eine PDF) */
async function originalDatei(n: AppNode): Promise<{ bytes: Uint8Array; endung: string } | null> {
  const d = (n.data ?? {}) as Record<string, unknown>;
  if (n.type === 'image' || n.type === 'file') {
    const inhalt = await dateiInhalt(n);
    if (!inhalt) return null;
    const name = typeof d.name === 'string' ? d.name : '';
    const ausName = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();
    const endung = (n.type === 'file' ? ausName : undefined) ?? ENDUNG[inhalt.mime] ?? ausName ?? 'bin';
    return { bytes: inhalt.bytes, endung };
  }
  if (n.type === 'sheet') {
    const zeilen = sheetZeilen(n.data as import('../../types').SheetData);
    const feld = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    // BOM, Semikolon: so öffnet Excel die Datei mit Umlauten in deutschen Einstellungen richtig (wie „Als CSV speichern")
    return { bytes: new TextEncoder().encode(`﻿${zeilen.map((r) => r.map(feld).join(';')).join('\r\n')}`), endung: 'csv' };
  }
  if (n.type === 'kontakt') {
    const { kontaktDaten, vcardSammeln } = await import('../vcard');
    return { bytes: new TextEncoder().encode(vcardSammeln([kontaktDaten(n.data as Partial<KontaktData>)])), endung: 'vcf' };
  }
  return null;
}

/** Notiz als Word-Datei (wie „Als Word herunterladen") */
async function notizAlsWord(n: AppNode): Promise<Uint8Array | null> {
  try {
    const d = n.data as { blocks?: unknown[]; word?: unknown };
    if (d.word) {
      const w = await (await import('../wordNotiz')).wordAktuell(n.id);
      if (w) return w.bytes;
    }
    return await (await import('../wordSchreiben')).docxAusBloecken(d.blocks);
  } catch { return null; }
}
