// M607: Der Setzer — schreibt Überschriften, Absätze, Listen, Tabellen und Bilder fortlaufend auf A4-Seiten
// (pdf-lib). Text bleibt echter Text (durchsuchbar, markierbar), Links sind anklickbar, jede Überschrift kann ein
// Lesezeichen und ein Eintrag im Inhaltsverzeichnis werden.
//
// Bewusst klein gehalten: Zeilenumbruch an Wortgrenzen (zu lange Wörter werden zerteilt), Seitenumbruch zwischen
// Zeilen bzw. Tabellenzeilen (der Tabellenkopf wiederholt sich), Bilder werden eingepasst. Was die Schrift nicht
// kennt, zeichnet schrift.ts als Vektorform.
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFNumber, PDFString, rgb, type PDFFont, type PDFImage, type PDFPage, type PDFRef, type RGB,
} from 'pdf-lib';
import { stueckBreite, stuecke, type Schnitt, type Schriften, type Stueck } from './schrift';

export interface Lauf {
  text: string;
  fett?: boolean; kursiv?: boolean; unter?: boolean; durch?: boolean; code?: boolean;
  /** Verweis: http(s), mailto, tel — der Aufrufer hat ihn geprüft */
  link?: string;
  farbe?: string; grund?: string;
}
export type Marke = { art: 'punkt' } | { art: 'nummer'; n: number } | { art: 'kasten'; an: boolean };
export interface BildDaten { bytes: Uint8Array; typ: 'png' | 'jpg' }
export type SatzBlock =
  | { art: 'titel'; text: string; ebene: 3 | 4 | 5 }
  | { art: 'text'; laeufe: Lauf[]; einzug?: number; marke?: Marke; leise?: boolean; zitat?: boolean; code?: boolean; groesse?: number; mitte?: boolean }
  | { art: 'tabelle'; zeilen: Lauf[][][]; kopf?: boolean }
  | { art: 'bild'; bild: BildDaten; maxH?: number; unterschrift?: string; anteil?: number; pxJePt?: number }
  | { art: 'abstand'; h: number }
  | { art: 'pdf'; bytes: Uint8Array; name: string };

/** Ein Eintrag für Lesezeichen und Inhaltsverzeichnis */
export interface Sprungmarke { titel: string; ebene: 1 | 2; seite: PDFPage; y: number }

export const A4 = { w: 595.28, h: 841.89 };
const RAND = 52;
const FUSS = 30;          // Platz für die Fußzeile
const VZ_ZEILE = 17;      // Zeilenhöhe im Inhaltsverzeichnis
export const SCHRIFT = rgb(0.106, 0.118, 0.137);
export const LEISE = rgb(0.37, 0.4, 0.44);
const LINK = rgb(0.2, 0.34, 0.79);
const LINIE = rgb(0.8, 0.79, 0.76);
const KOPF_GRUND = rgb(0.95, 0.945, 0.93);
const CODE_GRUND = rgb(0.955, 0.95, 0.94);

const hex = (h: string | undefined): RGB | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec((h ?? '').trim()) ?? null;
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

interface Teil { st: Stueck; w: number; lauf: Lauf; groesse: number }
interface Zeile { teile: Teil[]; w: number }

export class Setzer {
  readonly seiteW: number;
  readonly seiteH: number;
  /** Eigene Seiten (eingefügte PDF-Seiten nicht) — sie bekommen die Fußzeile */
  readonly eigene = new Set<PDFPage>();
  readonly marken: Sprungmarke[] = [];
  seite: PDFPage | null = null;
  y = 0;
  private bilder = new Map<Uint8Array, PDFImage>();

  constructor(readonly doc: PDFDocument, readonly s: Schriften, quer = false) {
    this.seiteW = quer ? A4.h : A4.w;
    this.seiteH = quer ? A4.w : A4.h;
  }

  get breite(): number { return this.seiteW - 2 * RAND; }
  get links(): number { return RAND; }
  get oben(): number { return this.seiteH - RAND; }
  private get unten(): number { return RAND + FUSS - 12; }
  /** Platz bis zum unteren Rand */
  get rest(): number { return this.seite ? this.y - this.unten : 0; }

  neueSeite(): PDFPage {
    this.seite = this.doc.addPage([this.seiteW, this.seiteH]);
    this.eigene.add(this.seite);
    this.y = this.oben;
    return this.seite;
  }
  /** Sicherstellen, dass `h` Punkte auf die Seite passen (sonst neue Seite) */
  platz(h: number): PDFPage {
    if (!this.seite || this.y - h < this.unten) this.neueSeite();
    return this.seite!;
  }
  /** Die nächste Ausgabe beginnt auf einer neuen Seite */
  seitenwechsel(): void { this.seite = null; }

  marke(titel: string, ebene: 1 | 2): void {
    if (!this.seite) this.neueSeite();
    this.marken.push({ titel, ebene, seite: this.seite!, y: Math.min(this.seiteH, this.y + 6) });
  }

  // ───────────── Text ─────────────
  private schnitt(l: Lauf): Schnitt { return l.fett ? (l.kursiv ? 'fettKursiv' : 'fett') : (l.kursiv ? 'kursiv' : 'normal'); }

  /** Läufe in Zeilen der Breite `breite` brechen */
  zeilen(laeufe: Lauf[], breite: number, groesse: number): Zeile[] {
    // Wörter: zusammenhängende Nicht-Leerzeichen über Lauf-Grenzen hinweg, damit „**fett**er" nicht zerfällt
    type Gruppe = { teile: Teil[]; w: number; leer: boolean; bruch: boolean };
    const gruppen: Gruppe[] = [];
    let wort: Gruppe | null = null;
    for (const lauf of laeufe) {
      for (const stueck of lauf.text.split(/(\n| +)/)) {
        if (!stueck) continue;
        if (stueck === '\n') { wort = null; gruppen.push({ teile: [], w: 0, leer: false, bruch: true }); continue; }
        const leer = /^ +$/.test(stueck);
        const teile = stuecke(leer ? ' ' : stueck, this.s, this.schnitt(lauf)).map((st) => ({ st, w: stueckBreite(st, groesse), lauf, groesse }));
        if (!teile.length) continue;
        const w = teile.reduce((a, t) => a + t.w, 0);
        if (leer) { wort = null; gruppen.push({ teile, w, leer: true, bruch: false }); continue; }
        if (wort) { wort.teile.push(...teile); wort.w += w; } else { wort = { teile, w, leer: false, bruch: false }; gruppen.push(wort); }
      }
    }
    const aus: Zeile[] = [];
    let z: Zeile = { teile: [], w: 0 };
    const fertig = () => {
      while (z.teile.length && z.teile[z.teile.length - 1].st.text === ' ') z.w -= z.teile.pop()!.w;
      aus.push(z); z = { teile: [], w: 0 };
    };
    for (const g of gruppen) {
      if (g.bruch) { fertig(); continue; }
      if (g.leer) { if (z.teile.length) { z.teile.push(...g.teile); z.w += g.w; } continue; }
      if (z.w + g.w <= breite || !z.teile.length) {
        if (g.w <= breite) { z.teile.push(...g.teile); z.w += g.w; continue; }
        // zu langes Wort: Zeichen für Zeichen auf mehrere Zeilen
        for (const t of g.teile) {
          for (const zeichen of t.st.symbol ? [t.st.text] : Array.from(t.st.text)) {
            const st: Stueck = t.st.symbol ? t.st : { text: zeichen, font: t.st.font };
            const w = stueckBreite(st, t.groesse);
            if (z.w + w > breite && z.teile.length) fertig();
            const letzt = z.teile[z.teile.length - 1];
            if (letzt && !st.symbol && letzt.st.font === st.font && letzt.lauf === t.lauf && !letzt.st.symbol) { letzt.st = { ...letzt.st, text: letzt.st.text + zeichen }; letzt.w += w; } else z.teile.push({ st, w, lauf: t.lauf, groesse: t.groesse });
            z.w += w;
          }
        }
        continue;
      }
      fertig();
      z.teile.push(...g.teile); z.w += g.w;
    }
    if (z.teile.length || !aus.length) fertig();
    return aus;
  }

  /** Eine fertige Zeile an der Grundlinie `y` zeichnen */
  private zeileZeichnen(page: PDFPage, z: Zeile, x0: number, y: number, farbe: RGB): void {
    let x = x0;
    const links: Array<{ x1: number; x2: number; ziel: string }> = [];
    for (const t of z.teile) {
      const g = t.groesse;
      const f = t.lauf.link ? LINK : (hex(t.lauf.farbe) ?? farbe);
      const grund = t.lauf.code ? CODE_GRUND : hex(t.lauf.grund);
      if (grund && t.st.text !== ' ') page.drawRectangle({ x: x - 0.5, y: y - g * 0.25, width: t.w + 1, height: g * 1.18, color: grund });
      if (t.st.symbol) {
        page.drawSvgPath(t.st.symbol.pfad, {
          x, y: y + g * 0.78, scale: g / 10,
          ...(t.st.symbol.fuellen ? { color: f } : { borderColor: f, borderWidth: 0.9 }),
        });
      } else if (t.st.font && t.st.text.trim()) {
        page.drawText(t.st.text, { x, y, size: g, font: t.st.font as PDFFont, color: f });
      }
      if (t.lauf.unter || t.lauf.link) page.drawLine({ start: { x, y: y - g * 0.14 }, end: { x: x + t.w, y: y - g * 0.14 }, thickness: Math.max(0.4, g * 0.05), color: f });
      if (t.lauf.durch) page.drawLine({ start: { x, y: y + g * 0.3 }, end: { x: x + t.w, y: y + g * 0.3 }, thickness: Math.max(0.4, g * 0.05), color: f });
      if (t.lauf.link) {
        const l = links[links.length - 1];
        if (l && l.ziel === t.lauf.link && Math.abs(l.x2 - x) < 0.5) l.x2 = x + t.w; else links.push({ x1: x, x2: x + t.w, ziel: t.lauf.link });
      }
      x += t.w;
    }
    const g = z.teile[0]?.groesse ?? 10;
    for (const l of links) this.verweis(page, [l.x1, y - g * 0.3, l.x2, y + g * 0.95], { uri: l.ziel });
  }

  /** Klickbarer Bereich: Webadresse oder Sprung zu einer Seite */
  verweis(page: PDFPage, rect: [number, number, number, number], ziel: { uri?: string; seite?: PDFRef; y?: number }): void {
    const ctx = this.doc.context;
    const annot = ctx.obj({
      Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0],
      ...(ziel.uri
        ? { A: { Type: 'Action', S: 'URI', URI: PDFString.of(ziel.uri) } }
        : { Dest: [ziel.seite!, PDFName.of('XYZ'), PDFNull, PDFNumber.of(Math.round(ziel.y ?? this.seiteH)), PDFNull] }),
    });
    const ref = ctx.register(annot);
    const vorhanden = page.node.lookup(PDFName.of('Annots'));
    if (vorhanden instanceof PDFArray) vorhanden.push(ref);
    else page.node.set(PDFName.of('Annots'), ctx.obj([ref]));
  }

  /** Absatz (auch Listenpunkt, Zitat, Code) */
  text(laeufe: Lauf[], o: { einzug?: number; marke?: Marke; leise?: boolean; zitat?: boolean; code?: boolean; groesse?: number; mitte?: boolean; farbe?: RGB; nach?: number } = {}): void {
    const g = o.groesse ?? 10.5;
    const zh = g * 1.42;
    const markeW = o.marke ? (o.marke.art === 'nummer' ? Math.max(14, g * 0.62 * String(o.marke.n).length + g * 0.7) : g * 1.25) : 0;
    const einzug = (o.einzug ?? 0) + (o.zitat ? 12 : 0) + (o.code ? 6 : 0);
    const breite = this.breite - einzug - markeW - (o.code ? 6 : 0);
    const ls = o.code ? laeufe.map((l) => ({ ...l, code: false })) : laeufe;
    const zeilen = this.zeilen(ls.length ? ls : [{ text: '' }], breite, g);
    const farbe = o.farbe ?? (o.leise ? LEISE : SCHRIFT);
    zeilen.forEach((z, i) => {
      const page = this.platz(zh);
      const yb = this.y - g;   // Grundlinie
      const x = this.links + einzug + markeW + (o.mitte ? Math.max(0, (breite - z.w) / 2) : 0);
      if (o.code) page.drawRectangle({ x: this.links + einzug - 6, y: this.y - zh, width: breite + 12, height: zh, color: CODE_GRUND });
      if (o.zitat) page.drawLine({ start: { x: this.links + einzug - 9, y: this.y }, end: { x: this.links + einzug - 9, y: this.y - zh }, thickness: 2, color: LINIE });
      if (i === 0 && o.marke) this.markeZeichnen(page, o.marke, this.links + einzug, yb, g, farbe);
      this.zeileZeichnen(page, z, x, yb, farbe);
      this.y -= zh;
    });
    this.y -= o.nach ?? g * 0.35;
  }

  private markeZeichnen(page: PDFPage, m: Marke, x: number, yb: number, g: number, farbe: RGB): void {
    if (m.art === 'punkt') {
      page.drawCircle({ x: x + g * 0.35, y: yb + g * 0.3, size: g * 0.14, color: farbe });
    } else if (m.art === 'nummer') {
      const t = `${m.n}.`;
      const f = this.s.normal[0].font;
      page.drawText(t, { x, y: yb, size: g, font: f, color: farbe });
    } else {
      const k = g * 0.78;
      page.drawRectangle({ x, y: yb - g * 0.04, width: k, height: k, borderColor: farbe, borderWidth: 0.8 });
      if (m.an) {
        page.drawSvgPath('M1.6 5.1 L4 7.4 L8.4 2.2', { x, y: yb - g * 0.04 + k, scale: k / 10, borderColor: farbe, borderWidth: 1.6 });
      }
    }
  }

  /** Überschrift; `ebene` 1 = Kapitel, 2 = Karte, 3–5 = innerhalb einer Karte */
  ueberschrift(text: string, ebene: 1 | 2 | 3 | 4 | 5, o: { marke?: boolean; zusatz?: string } = {}): void {
    const g = [0, 21, 14.5, 13, 11.8, 10.8][ebene];
    const vor = [0, 0, 14, 9, 7, 5][ebene];
    // nicht allein am Seitenende: Platz für die Überschrift und zwei Zeilen danach
    if (this.seite && this.y < this.oben - 1) this.y -= vor;
    this.platz(g * 1.4 + (ebene <= 2 ? 72 : 34));
    if (o.marke && (ebene === 1 || ebene === 2)) this.marke(text, ebene);
    this.text([{ text, fett: true }], { groesse: g, nach: o.zusatz ? 1 : (ebene <= 2 ? 6 : 3) });
    if (o.zusatz) this.text([{ text: o.zusatz }], { groesse: 8.8, leise: true, nach: 6 });
    if (ebene === 1) {
      const page = this.seite!;
      page.drawLine({ start: { x: this.links, y: this.y + 3 }, end: { x: this.links + this.breite, y: this.y + 3 }, thickness: 1.2, color: LINIE });
      this.y -= 10;
    }
  }

  abstand(h: number): void { if (this.seite) this.y -= h; }

  linie(): void {
    const page = this.platz(8);
    page.drawLine({ start: { x: this.links, y: this.y - 3 }, end: { x: this.links + this.breite, y: this.y - 3 }, thickness: 0.5, color: LINIE });
    this.y -= 10;
  }

  // ───────────── Tabelle ─────────────
  tabelle(zeilen: Lauf[][][], o: { kopf?: boolean; einzug?: number } = {}): void {
    if (!zeilen.length) return;
    const spalten = Math.max(...zeilen.map((z) => z.length));
    const g = spalten > 6 ? 8.2 : spalten > 4 ? 9 : 9.6;
    const pad = 4;
    const verfuegbar = this.breite - (o.einzug ?? 0);
    // natürliche Breite je Spalte (höchstens 230 pt) und längstes Wort
    const natur = new Array<number>(spalten).fill(24);
    const wort = new Array<number>(spalten).fill(16);
    for (const z of zeilen) z.forEach((zelle, i) => {
      const ls = o.kopf && z === zeilen[0] ? zelle.map((l) => ({ ...l, fett: true })) : zelle;
      const ein = this.zeilen(ls, 1e6, g).reduce((a, x) => Math.max(a, x.w), 0);
      natur[i] = Math.max(natur[i], Math.min(230, ein + 2 * pad));
      for (const w of ls.flatMap((l) => l.text.split(/\s+/))) wort[i] = Math.max(wort[i], Math.min(120, this.s.normal[0].font.widthOfTextAtSize(w.replace(/[^\u0000-ÿ]/g, 'x'), g) + 2 * pad));
    });
    let breiten = natur.map((n, i) => Math.max(n, Math.min(wort[i], 120)));
    const summe = breiten.reduce((a, b) => a + b, 0);
    if (summe > verfuegbar) {
      const min = breiten.map((b) => Math.min(b, 36));
      const frei = verfuegbar - min.reduce((a, b) => a + b, 0);
      const ueber = breiten.map((b, i) => b - min[i]);
      const uSumme = ueber.reduce((a, b) => a + b, 0) || 1;
      breiten = min.map((m, i) => m + Math.max(0, frei) * (ueber[i] / uSumme));
    } else if (summe > verfuegbar * 0.62) {
      breiten = breiten.map((b) => (b * verfuegbar) / summe);
    }
    const zh = g * 1.32;
    const x0 = this.links + (o.einzug ?? 0);
    const zeileSetzen = (z: Lauf[][], kopf: boolean) => {
      const inhalt = breiten.map((b, i) => this.zeilen((z[i] ?? []).map((l) => (kopf ? { ...l, fett: true } : l)), b - 2 * pad, g));
      const maxZeilen = Math.floor((this.seiteH - 2 * RAND - FUSS - 2 * pad) / zh) - 2;
      const n = Math.min(maxZeilen, Math.max(1, ...inhalt.map((c) => c.length)));
      const h = n * zh + 2 * pad;
      return { inhalt, h, n };
    };
    const kopfZeile = o.kopf ? zeilen[0] : null;
    const zeichnen = (z: Lauf[][], kopf: boolean, neu = true) => {
      const r = zeileSetzen(z, kopf);
      const vorher = this.seite;
      const page = this.platz(r.h);
      if (neu && kopfZeile && !kopf && page !== vorher && vorher !== null) { zeichnen(kopfZeile, true, false); }
      const p = this.seite!;
      let x = x0;
      const yo = this.y;
      if (kopf) p.drawRectangle({ x: x0, y: yo - r.h, width: breiten.reduce((a, b) => a + b, 0), height: r.h, color: KOPF_GRUND });
      breiten.forEach((b, i) => {
        r.inhalt[i].slice(0, r.n).forEach((zl, k) => this.zeileZeichnen(p, zl, x + pad, yo - pad - g - k * zh + g * 0.12, SCHRIFT));
        p.drawRectangle({ x, y: yo - r.h, width: b, height: r.h, borderColor: LINIE, borderWidth: 0.6 });
        x += b;
      });
      this.y -= r.h;
    };
    zeilen.forEach((z, i) => zeichnen(z, !!o.kopf && i === 0));
    this.y -= 8;
  }

  // ───────────── Bilder ─────────────
  async bildEinbetten(b: BildDaten): Promise<PDFImage> {
    let img = this.bilder.get(b.bytes);
    if (!img) {
      img = b.typ === 'jpg' ? await this.doc.embedJpg(b.bytes) : await this.doc.embedPng(b.bytes);
      this.bilder.set(b.bytes, img);
    }
    return img;
  }

  /**
   * Bild einpassen: höchstens Seitenbreite (bzw. `anteil` davon) und `maxH`; ein Bild aus einer Aufnahme mit
   * Faktor 2 wird nicht über seine natürliche Größe gestreckt. Passt es nicht mehr auf die Seite und wäre stark
   * verkleinert, beginnt es auf einer neuen.
   */
  async bild(b: BildDaten, o: { maxH?: number; unterschrift?: string; anteil?: number; pxJePt?: number; mitte?: boolean } = {}): Promise<void> {
    const img = await this.bildEinbetten(b);
    const voll = this.seiteH - 2 * RAND - FUSS - (o.unterschrift ? 18 : 6);
    const maxW = this.breite * (o.anteil ?? 1);
    const natW = img.width / (o.pxJePt ?? 2);
    // kleine Bilder aus Karten nicht briefmarkengroß: mindestens 160 pt breit (höchstens doppelt vergrößert)
    let w = Math.min(maxW, (o.pxJePt ?? 2) <= 1 ? Math.max(natW, Math.min(160, natW * 2)) : natW);
    let h = (w * img.height) / img.width;
    const grenzeH = Math.min(o.maxH ?? voll, voll);
    if (h > grenzeH) { h = grenzeH; w = (h * img.width) / img.height; }
    const platzDa = this.seite ? this.rest - (o.unterschrift ? 18 : 6) : 0;
    if (h > platzDa) {
      const passend = platzDa > 0 ? platzDa / h : 0;
      if (passend >= 0.7 && platzDa > 120) { h *= passend; w *= passend; } else this.neueSeite();
    }
    const page = this.seite!;
    const x = this.links + (o.mitte !== false ? Math.max(0, (this.breite - w) / 2) : 0);
    page.drawImage(img, { x, y: this.y - h, width: w, height: h });
    page.drawRectangle({ x, y: this.y - h, width: w, height: h, borderColor: LINIE, borderWidth: 0.5 });
    this.y -= h + 4;
    if (o.unterschrift) this.text([{ text: o.unterschrift }], { groesse: 8.6, leise: true, mitte: true, nach: 8 });
    else this.y -= 8;
  }

  /** Seiten einer anderen PDF als echte Seiten anhängen (nicht abfotografiert). Gibt die Zahl der Seiten zurück. */
  async pdfAnhaengen(bytes: Uint8Array): Promise<number> {
    const quelle = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const seiten = await this.doc.copyPages(quelle, quelle.getPageIndices());
    for (const p of seiten) this.doc.addPage(p);
    this.seite = null;
    return seiten.length;
  }

  /** Einen Satz-Block ausgeben */
  async block(b: SatzBlock): Promise<void> {
    switch (b.art) {
      case 'titel': this.ueberschrift(b.text, b.ebene); break;
      case 'text': this.text(b.laeufe, b); break;
      case 'tabelle': this.tabelle(b.zeilen, { kopf: b.kopf }); break;
      case 'bild': await this.bild(b.bild, { maxH: b.maxH, unterschrift: b.unterschrift, anteil: b.anteil, pxJePt: b.pxJePt }); break;
      case 'abstand': this.abstand(b.h); break;
      case 'pdf': await this.pdfAnhaengen(b.bytes); break;
    }
  }

  /** Zeilen je Seite im Inhaltsverzeichnis */
  verzeichnisZeilen(ersteSeite: boolean): number {
    return Math.max(4, Math.floor((this.seiteH - 2 * RAND - FUSS - (ersteSeite ? 56 : 0)) / VZ_ZEILE));
  }

  /**
   * Inhaltsverzeichnis auf schon eingefügte Seiten schreiben: je Eintrag Titel, Punktlinie, Seitenzahl — jede Zeile
   * springt beim Klick zur Stelle (interner Verweis).
   */
  verzeichnis(seiten: PDFPage[], titel: string, marken: Sprungmarke[]): void {
    const alle = this.doc.getPages();
    const f = this.s.normal[0].font;
    let k = 0;
    seiten.forEach((page, si) => {
      this.eigene.add(page);
      this.seite = page; this.y = this.oben;
      if (si === 0) this.ueberschrift(titel, 1);
      const n = this.verzeichnisZeilen(si === 0);
      for (let i = 0; i < n && k < marken.length; i += 1, k += 1) {
        const m = marken[k];
        const g = m.ebene === 1 ? 10.8 : 9.8;
        const einzug = m.ebene === 1 ? 0 : 16;
        const nr = String(alle.indexOf(m.seite) + 1);
        const nrW = f.widthOfTextAtSize(nr, g);
        const platzTitel = this.breite - einzug - nrW - 24;
        const lauf: Lauf = { text: m.titel, fett: m.ebene === 1 };
        let z = this.zeilen([lauf], platzTitel, g)[0];
        if (this.zeilen([lauf], platzTitel, g).length > 1) {
          let txt = m.titel;
          while (txt.length > 4 && this.zeilen([{ ...lauf, text: `${txt}…` }], platzTitel, g).length > 1) txt = txt.slice(0, -2);
          z = this.zeilen([{ ...lauf, text: `${txt.trimEnd()}…` }], platzTitel, g)[0];
        }
        const yb = this.y - g - (m.ebene === 1 && i > 0 ? 4 : 0);
        const x = this.links + einzug;
        this.zeileZeichnen(page, z, x, yb, m.ebene === 1 ? SCHRIFT : LEISE);
        // Punktlinie bis zur Seitenzahl
        const von = x + z.w + 6; const bis = this.links + this.breite - nrW - 6;
        for (let px = von; px < bis; px += 4) page.drawCircle({ x: px, y: yb + 2, size: 0.45, color: LINIE });
        page.drawText(nr, { x: this.links + this.breite - nrW, y: yb, size: g, font: f, color: SCHRIFT });
        this.verweis(page, [x, yb - 4, this.links + this.breite, yb + g], { seite: m.seite.ref, y: m.y });
        this.y = yb - (VZ_ZEILE - g);
      }
    });
    this.seite = null;
  }

  /** Fußzeile auf allen eigenen Seiten: links der Titel, rechts „Seite x von y" */
  fusszeilen(titel: string, seiteText: (n: number, von: number) => string): void {
    const alle = this.doc.getPages();
    const f = this.s.normal[0].font;
    alle.forEach((p, i) => {
      if (!this.eigene.has(p)) return;
      const rechts = seiteText(i + 1, alle.length);
      const y = RAND - 22;
      const g = 8;
      const linksText = stuecke(titel, this.s, 'normal').filter((st) => st.font === f).map((st) => st.text).join('').slice(0, 90);
      if (linksText) p.drawText(linksText, { x: RAND, y, size: g, font: f, color: LEISE });
      p.drawText(rechts, { x: p.getWidth() - RAND - f.widthOfTextAtSize(rechts, g), y, size: g, font: f, color: LEISE });
    });
  }
}

/** Lesezeichen (Gliederung) des Dokuments aus den Sprungmarken: Kapitel mit ihren Karten darunter */
export function lesezeichenSetzen(doc: PDFDocument, marken: Sprungmarke[]): void {
  if (!marken.length) return;
  const ctx = doc.context;
  const wurzel = ctx.nextRef();
  type Knoten = { m: Sprungmarke; ref: PDFRef; kinder: Knoten[] };
  const oben: Knoten[] = [];
  for (const m of marken) {
    const k: Knoten = { m, ref: ctx.nextRef(), kinder: [] };
    if (m.ebene === 2 && oben.length) oben[oben.length - 1].kinder.push(k); else oben.push(k);
  }
  const schreiben = (liste: Knoten[], eltern: PDFRef) => {
    liste.forEach((k, i) => {
      const obj = PDFDict.withContext(ctx);
      obj.set(PDFName.of('Title'), pdfText(k.m.titel));   // UTF-16: Umlaute, ß und € im Lesezeichen
      obj.set(PDFName.of('Parent'), eltern);
      obj.set(PDFName.of('Dest'), ctx.obj([k.m.seite.ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(Math.round(k.m.y)), PDFNull]));
      if (i > 0) obj.set(PDFName.of('Prev'), liste[i - 1].ref);
      if (i < liste.length - 1) obj.set(PDFName.of('Next'), liste[i + 1].ref);
      if (k.kinder.length) {
        obj.set(PDFName.of('First'), k.kinder[0].ref);
        obj.set(PDFName.of('Last'), k.kinder[k.kinder.length - 1].ref);
        obj.set(PDFName.of('Count'), PDFNumber.of(-k.kinder.length));
      }
      ctx.assign(k.ref, obj);
      schreiben(k.kinder, k.ref);
    });
  };
  schreiben(oben, wurzel);
  ctx.assign(wurzel, ctx.obj({ Type: 'Outlines', First: oben[0].ref, Last: oben[oben.length - 1].ref, Count: PDFNumber.of(oben.length) }));
  doc.catalog.set(PDFName.of('Outlines'), wurzel);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

/** Text für PDF-Wörterbücher (Lesezeichen) — UTF-16 mit BOM, damit Umlaute, ß und € stimmen */
const pdfText = (s: string) => PDFHexString.fromText(s);
