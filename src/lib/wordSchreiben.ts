// M569: Notiz-Blöcke → Word-Datei (.docx) — der eigene Schreiber, das Gegenstück zum Leser (lib/wordLesen.ts).
//
// Anlass: Eine Word-Datei soll sich als Notiz bearbeiten lassen und danach wieder eine Word-Datei sein. Die Notiz ist
// dabei die Wahrheit (Bearbeiten, Rückgängig, gemeinsames Tippen, Abgleich je Feld gibt es dort schon); die .docx wird
// aus ihr ABGELEITET — bei jedem Herunterladen frisch, auf jedem Gerät gleich.
//
// Darum ist die wichtigste Eigenschaft dieses Schreibers nicht Schönheit, sondern BESTIMMTHEIT: Derselbe Notiz-Stand
// ergibt auf jedem Gerät dieselben Bytes. Keine Uhrzeit (das ZIP trägt ein festes Datum), keine Zufallskennungen
// (Beziehungen und Bilder zählen in der Reihenfolge ihres Auftretens), keine Sprache des Geräts, kein Kompressor
// (gespeichert wird ungepackt — Kompressoren liefern je Browser andere Bytes). So kann aus dem Ableiten nie ein
// Abgleich-Kreisel werden: Es gibt nichts, was zwei Geräte verschieden schreiben könnten.
//
// Was getragen wird: Überschriften (1–3), Absätze, Aufzählungen, Nummerierungen und Checklisten in Ebenen, Zitate,
// Quelltext, Tabellen (auch verbundene Zellen, Kopfzeilen, Zellfarbe), Bilder im Fluss mit Unterschrift, fett, kursiv,
// unterstrichen, durchgestrichen, Schrift- und Grundfarbe, Schriftgröße/-art der Notiz, Links, Ausrichtung, Einzug.
// Alles andere kennt die Notiz nicht — und was die Notiz nicht kennt, kann der Schreiber nicht erfinden.
import { zipBauen, type ZipEintrag } from './zip';
import { EDITOR_GRUND, EDITOR_SCHRIFT } from './editorFarben';
import { rechenBlockZeilen } from './serialize';

/** Was vom Seitenbild des Originals mitreist (in Twips bzw. halben Punkt) — steht an der Karte, nicht im Gerät */
export interface WordLayout {
  /** Seitenmaß [Breite, Höhe] in Twips (A4 hoch: 11906 × 16838) */
  seite?: [number, number];
  /** Ränder [oben, rechts, unten, links] in Twips */
  rand?: [number, number, number, number];
  /** Grundschrift des Dokuments (z. B. „Calibri") */
  schrift?: string;
  /** Grundgröße in halben Punkt (22 = 11 pt) */
  groesse?: number;
}

type Satz = Record<string, unknown>;
interface Block { type?: string; props?: Satz; content?: unknown; children?: unknown[] }
interface Stueck { text: string; stile: Satz; href?: string }

export { WORD_MIME } from './wordBezug';
/** Eine Einzugsstufe (½ Zoll) — Leser und Schreiber rechnen mit derselben Zahl */
export const EINZUG = 720;
const SEITE: [number, number] = [11906, 16838];
const RAND: [number, number, number, number] = [1417, 1417, 1134, 1417];
/** Schriftgrößen der Notiz (klein/groß/riesig, lib/typo.ts) als Vielfaches der Grundgröße */
export const GROESSEN: Record<string, number> = { klein: 0.85, gross: 1.3, riesig: 1.7 };
/** Schriftarten der Notiz → eine Schrift, die Word kennt (der Leser liest dieselbe Tabelle rückwärts) */
export const SCHRIFTEN: Record<string, string> = { serif: 'Georgia', lesbar: 'Atkinson Hyperlegible', hand: 'Segoe Print', mono: 'Consolas' };
export const KASTEN_AUF = '☐';
export const KASTEN_ZU = '☑';

const esc = (s: string): string => s
  // was XML nicht tragen darf (Steuerzeichen), fällt weg — eine einzige solche Stelle machte die Datei unlesbar
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hex = (f: string): string => f.replace('#', '').toUpperCase();
const istSatz = (v: unknown): v is Satz => !!v && typeof v === 'object' && !Array.isArray(v);
const farbName = (v: unknown, tabelle: Record<string, string>): string | null =>
  (typeof v === 'string' && tabelle[v] ? hex(tabelle[v]) : null);
/** Nur Adressen, die man gefahrlos anklickbar weitergeben kann (wie lib/serializeFormate.ts) */
const sichereAdresse = (h: unknown): string | null =>
  (typeof h === 'string' && /^(https?:|mailto:|tel:)/i.test(h.trim()) ? h.trim() : null);

/** Inline-Inhalt eines Blocks (Text, Liste aus Stücken und Links) als flache Liste von Stücken */
function stuecke(inhalt: unknown, href?: string): Stueck[] {
  if (typeof inhalt === 'string') return inhalt ? [{ text: inhalt, stile: {}, href }] : [];
  if (!Array.isArray(inhalt)) return istSatz(inhalt) && Array.isArray(inhalt.content) ? stuecke(inhalt.content, href) : [];
  const aus: Stueck[] = [];
  for (const c of inhalt) {
    if (typeof c === 'string') { if (c) aus.push({ text: c, stile: {}, href }); continue; }
    if (!istSatz(c)) continue;
    if (c.type === 'link') { aus.push(...stuecke(c.content, sichereAdresse(c.href) ?? href)); continue; }
    if (typeof c.text === 'string' && c.text) aus.push({ text: c.text, stile: istSatz(c.styles) ? c.styles : {}, href });
  }
  return aus;
}

/** Hat der Block sichtbaren Inhalt? (ein leerer Absatz am Ende ist nur der Schreibplatz des Editors) */
const leer = (b: Block): boolean =>
  (b.type === 'paragraph' || !b.type) && stuecke(b.content).length === 0 && !(Array.isArray(b.children) && b.children.length);

/** Maße eines Bildes aus seinen ersten Bytes (PNG, JPEG, GIF, BMP, WebP) — ohne Zeichenfläche, also auf jedem Gerät gleich */
export function bildMasse(b: Uint8Array): { w: number; h: number } | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (b[0] === 0x89 && b[1] === 0x50) return { w: v.getUint32(16), h: v.getUint32(20) };
    if (b[0] === 0x47 && b[1] === 0x49) return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
    if (b[0] === 0x42 && b[1] === 0x4d) return { w: Math.abs(v.getInt32(18, true)), h: Math.abs(v.getInt32(22, true)) };
    if (b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i += 1; continue; }
        const m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
        i += 2 + v.getUint16(i + 2);
      }
    }
    if (b[0] === 0x52 && b[8] === 0x57) {   // RIFF … WEBP
      const art = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (art === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
      if (art === 'VP8 ') return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
      if (art === 'VP8L') { const n = v.getUint32(21, true); return { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
    }
  } catch { /* abgeschnittene Datei */ }
  return null;
}

const BILD_ENDUNG: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif', 'image/bmp': 'bmp',
  'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/tiff': 'tiff',
};
/** data:-Adresse → Bytes und Typ (nur Bilder, nur Base64 oder Klartext-SVG) */
function bildAusAdresse(url: string): { bytes: Uint8Array; mime: string } | null {
  const m = /^data:([^;,]+)((?:;[^;,]+)*),(.*)$/s.exec(url);
  if (!m || !BILD_ENDUNG[m[1].toLowerCase()]) return null;
  try {
    if (/;base64/i.test(m[2])) {
      const bin = atob(m[3]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, mime: m[1].toLowerCase() };
    }
    return { bytes: new TextEncoder().encode(decodeURIComponent(m[3])), mime: m[1].toLowerCase() };
  } catch { return null; }
}

/**
 * Blöcke einer Notiz als Word-Datei. Rein rechnend (kein Netz, kein DOM, keine Uhr) — derselbe Inhalt ergibt
 * dieselben Bytes. `layout`: Seitenmaß, Ränder und Grundschrift des Originals, wenn die Notiz aus einer Word-Datei kam.
 */
export async function docxAusBloecken(bloecke: unknown[] | undefined, layout: WordLayout = {}): Promise<Uint8Array> {
  const seite = layout.seite ?? SEITE;
  const rand = layout.rand ?? RAND;
  const schrift = layout.schrift || 'Calibri';
  const grund = layout.groesse && layout.groesse >= 12 && layout.groesse <= 96 ? layout.groesse : 22;
  const satzBreite = Math.max(2000, seite[0] - rand[1] - rand[3]);

  /** Beziehungen des Dokuments in der Reihenfolge ihres Auftretens: rId1–3 sind fest, danach Links und Bilder */
  const bez: string[] = [];
  const linkIds = new Map<string, string>();
  const bildIds = new Map<string, { rid: string; name: string; w: number; h: number }>();
  const medien: ZipEintrag[] = [];
  const endungen = new Set<string>();
  let naechste = 4;
  let bildNr = 0;
  let zeichnung = 0;
  /** Nummerierungen: 1 = Aufzählung, ab 2 je Nummernliste eine eigene (sonst zählte die zweite Liste weiter) */
  const nummern: Array<{ id: number; start: number; ebene: number }> = [];
  let hatListe = false;

  const linkId = (ziel: string): string => {
    let id = linkIds.get(ziel);
    if (!id) {
      id = `rId${naechste++}`;
      linkIds.set(ziel, id);
      bez.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(ziel)}" TargetMode="External"/>`);
    }
    return id;
  };
  const bildId = (url: string): { rid: string; name: string; w: number; h: number } | null => {
    const da = bildIds.get(url);
    if (da) return da;
    const bild = bildAusAdresse(url);
    if (!bild) return null;
    const endung = BILD_ENDUNG[bild.mime];
    bildNr += 1;
    const name = `image${bildNr}.${endung}`;
    const masse = bildMasse(bild.bytes) ?? { w: 640, h: 480 };
    const eintrag = { rid: `rId${naechste++}`, name, w: Math.max(1, masse.w), h: Math.max(1, masse.h) };
    bildIds.set(url, eintrag);
    endungen.add(endung);
    medien.push({ name: `word/media/${name}`, daten: bild.bytes });
    bez.push(`<Relationship Id="${eintrag.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
    return eintrag;
  };

  /** Zeichen-Eigenschaften eines Stücks; `blockFarbe`: die Schriftfarbe des ganzen Blocks (gilt, wo das Stück keine eigene hat) */
  const zeichen = (st: Satz, href: string | undefined, blockFarbe: string | null): string => {
    let p = '';
    if (st.code) p += '<w:rStyle w:val="InlineCode"/>';
    else if (href) p += '<w:rStyle w:val="Hyperlink"/>';
    const art = typeof st.textFont === 'string' ? SCHRIFTEN[st.textFont] : undefined;
    if (art && !st.code) p += `<w:rFonts w:ascii="${art}" w:hAnsi="${art}" w:cs="${art}"/>`;
    if (st.bold) p += '<w:b/>';
    if (st.italic) p += '<w:i/>';
    if (st.strike) p += '<w:strike/>';
    const farbe = farbName(st.textColor, EDITOR_SCHRIFT) ?? blockFarbe;
    if (farbe) p += `<w:color w:val="${farbe}"/>`;
    const faktor = typeof st.textSize === 'string' ? GROESSEN[st.textSize] : undefined;
    if (faktor) { const g = Math.round(grund * faktor); p += `<w:sz w:val="${g}"/><w:szCs w:val="${g}"/>`; }
    if (st.underline) p += '<w:u w:val="single"/>';
    const fuellung = farbName(st.backgroundColor, EDITOR_GRUND);
    if (fuellung) p += `<w:shd w:val="clear" w:color="auto" w:fill="${fuellung}"/>`;
    return p ? `<w:rPr>${p}</w:rPr>` : '';
  };
  /** Text eines Stücks: Zeilenwechsel und Tabulatoren sind in Word eigene Elemente */
  const textLauf = (text: string, rPr: string): string => {
    let aus = '';
    for (const teil of text.split(/(\n|\t)/)) {
      if (teil === '\n') aus += `<w:r>${rPr}<w:br/></w:r>`;
      else if (teil === '\t') aus += `<w:r>${rPr}<w:tab/></w:r>`;
      else if (teil) aus += `<w:r>${rPr}<w:t xml:space="preserve">${esc(teil)}</w:t></w:r>`;
    }
    return aus;
  };
  const laeufe = (inhalt: unknown, blockFarbe: string | null): string => {
    let aus = '';
    const liste = stuecke(inhalt);
    for (let i = 0; i < liste.length; i++) {
      const s = liste[i];
      if (!s.href) { aus += textLauf(s.text, zeichen(s.stile, undefined, blockFarbe)); continue; }
      // aufeinanderfolgende Stücke desselben Links gehören in EINEN Hyperlink
      let innen = '';
      let j = i;
      while (j < liste.length && liste[j].href === s.href) { innen += textLauf(liste[j].text, zeichen(liste[j].stile, s.href, blockFarbe)); j += 1; }
      aus += `<w:hyperlink r:id="${linkId(s.href)}" w:history="1">${innen}</w:hyperlink>`;
      i = j - 1;
    }
    return aus;
  };

  /** Absatz-Eigenschaften in der Reihenfolge des Schemas: Vorlage, Nummer, Füllung, Einzug, Ausrichtung, Absatzmarke */
  const absatzPr = (o: { vorlage?: string; num?: { id: number; ebene: number }; b: Block; einzug?: number; haengend?: number }): { pPr: string; farbe: string | null } => {
    const p = istSatz(o.b.props) ? o.b.props : {};
    let s = '';
    if (o.vorlage) s += `<w:pStyle w:val="${o.vorlage}"/>`;
    if (o.num) s += `<w:numPr><w:ilvl w:val="${o.num.ebene}"/><w:numId w:val="${o.num.id}"/></w:numPr>`;
    const fuellung = farbName(p.backgroundColor, EDITOR_GRUND);
    if (fuellung) s += `<w:shd w:val="clear" w:color="auto" w:fill="${fuellung}"/>`;
    if (o.einzug || o.haengend) s += `<w:ind w:left="${(o.einzug ?? 0) + (o.haengend ?? 0)}"${o.haengend ? ` w:hanging="${o.haengend}"` : ''}/>`;
    const a = p.textAlignment;
    if (a === 'center' || a === 'right') s += `<w:jc w:val="${a}"/>`;
    else if (a === 'justify') s += '<w:jc w:val="both"/>';
    const farbe = farbName(p.textColor, EDITOR_SCHRIFT);
    if (farbe) s += `<w:rPr><w:color w:val="${farbe}"/></w:rPr>`;
    return { pPr: s ? `<w:pPr>${s}</w:pPr>` : '', farbe };
  };
  const absatz = (o: Parameters<typeof absatzPr>[0], vorweg = ''): string => {
    const { pPr, farbe } = absatzPr(o);
    return `<w:p>${pPr}${vorweg}${laeufe(o.b.content, farbe)}</w:p>`;
  };

  /** Tabelle: Zeilen aus Zellen (Inline-Listen oder tableCell-Objekte mit colspan/rowspan) */
  const tabelle = (zeilen: unknown[][], kopfZeilen: number, tiefe: number, weiten: unknown[] = []): string => {
    interface Zelle { inhalt: unknown; breit: number; hoch: number; fuellung: string | null; farbe: string | null; ausrichtung: unknown }
    // Belegung des Rasters: Eine Zelle über mehrere Spalten belegt die folgenden Spalten ('breit'), eine über
    // mehrere Zeilen dieselben Spalten in den folgenden Zeilen ('weiter' an ihrer ersten Spalte)
    const raster: Array<Array<Zelle | 'weiter' | 'breit' | undefined>> = zeilen.map(() => []);
    zeilen.forEach((reihe, r) => {
      let s = 0;
      for (const roh of reihe) {
        while (raster[r][s] !== undefined) s += 1;
        const o = istSatz(roh) && roh.type === 'tableCell' ? roh : null;
        const p = o && istSatz(o.props) ? o.props : {};
        const breit = Math.min(63, Math.max(1, Math.floor(Number(p.colspan) || 1)));
        const hoch = Math.min(zeilen.length - r, Math.max(1, Math.floor(Number(p.rowspan) || 1)));
        raster[r][s] = { inhalt: o ? o.content : roh, breit, hoch, fuellung: farbName(p.backgroundColor, EDITOR_GRUND), farbe: farbName(p.textColor, EDITOR_SCHRIFT), ausrichtung: p.textAlignment };
        for (let dr = 0; dr < hoch; dr++) {
          for (let ds = 0; ds < breit; ds++) if (dr || ds) raster[r + dr][s + ds] = ds === 0 ? 'weiter' : 'breit';
        }
        s += breit;
      }
    });
    const spalten = Math.max(1, ...raster.map((reihe) => reihe.length));
    const einzug = tiefe * EINZUG;
    const gleich = Math.max(300, Math.floor((satzBreite - einzug) / spalten));
    // Spaltenbreiten der Notiz (Pixel) gelten auch in Word; zusammen nie breiter als der Satzspiegel
    let breiten: number[] = Array.from({ length: spalten }, (_, i) => { const px = Number(weiten[i]); return px > 0 ? Math.round(px * 15) : gleich; });
    const summe = breiten.reduce((a, c) => a + c, 0);
    if (summe > satzBreite - einzug) breiten = breiten.map((w) => Math.max(200, Math.floor(w * (satzBreite - einzug) / summe)));
    const weite = (s: number, breit: number): number => breiten.slice(s, s + breit).reduce((a, c) => a + c, 0);
    let aus = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="0" w:type="auto"/>${einzug ? `<w:tblInd w:w="${einzug}" w:type="dxa"/>` : ''}<w:tblLook w:val="04A0"/></w:tblPr><w:tblGrid>${breiten.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;
    for (let r = 0; r < zeilen.length; r++) {
      aus += `<w:tr>${r < kopfZeilen ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}`;
      for (let s = 0; s < spalten;) {
        const z = raster[r][s];
        if (z === 'breit') { s += 1; continue; }   // gehört zur Zelle links daneben
        if (z === 'weiter') {
          // Fortsetzung einer Zelle von oben: so breit wie die Zelle, die sie fortsetzt
          let oben = r - 1;
          while (oben >= 0 && raster[oben][s] === 'weiter') oben -= 1;
          const kopf = raster[oben]?.[s];
          const breit = kopf && typeof kopf === 'object' ? kopf.breit : 1;
          aus += `<w:tc><w:tcPr><w:tcW w:w="${weite(s, breit)}" w:type="dxa"/>${breit > 1 ? `<w:gridSpan w:val="${breit}"/>` : ''}<w:vMerge/></w:tcPr><w:p/></w:tc>`;
          s += breit;
          continue;
        }
        const zelle: Zelle = z ?? { inhalt: [], breit: 1, hoch: 1, fuellung: null, farbe: null, ausrichtung: undefined };
        const breit = Math.min(zelle.breit, spalten - s);
        const a = zelle.ausrichtung;
        const jc = a === 'center' || a === 'right' ? `<w:jc w:val="${a}"/>` : a === 'justify' ? '<w:jc w:val="both"/>' : '';
        aus += `<w:tc><w:tcPr><w:tcW w:w="${weite(s, breit)}" w:type="dxa"/>${breit > 1 ? `<w:gridSpan w:val="${breit}"/>` : ''}${zelle.hoch > 1 ? '<w:vMerge w:val="restart"/>' : ''}${zelle.fuellung ? `<w:shd w:val="clear" w:color="auto" w:fill="${zelle.fuellung}"/>` : ''}</w:tcPr>`
          + `<w:p>${jc ? `<w:pPr>${jc}</w:pPr>` : ''}${laeufe(zelle.inhalt, zelle.farbe)}</w:p></w:tc>`;
        s += breit;
      }
      aus += '</w:tr>';
    }
    return `${aus}</w:tbl>`;
  };

  /** Bild im Fluss: so breit wie in der Notiz gezeigt, höchstens die Satzbreite */
  const bild = (b: Block, tiefe: number): string => {
    const p = istSatz(b.props) ? b.props : {};
    const e = typeof p.url === 'string' ? bildId(p.url) : null;
    const einzug = tiefe * EINZUG;
    const pPr = absatzPr({ b: { props: { textAlignment: p.textAlignment } }, einzug }).pPr;
    let aus = '';
    if (e) {
      const maxPx = Math.floor((satzBreite - einzug) / 15);
      const wunsch = Number(p.previewWidth) > 0 ? Number(p.previewWidth) : e.w;
      const w = Math.max(8, Math.min(maxPx, Math.round(wunsch)));
      const h = Math.max(8, Math.round(w * e.h / e.w));
      zeichnung += 1;
      const name = esc(String(p.name || p.caption || `Bild ${zeichnung}`));
      aus += `<w:p>${pPr}<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${w * 9525}" cy="${h * 9525}"/><wp:docPr id="${zeichnung}" name="${name}"/>`
        + '<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
        + '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
        + `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${zeichnung}" name="${e.name}"/><pic:cNvPicPr/></pic:nvPicPr>`
        + `<pic:blipFill><a:blip r:embed="${e.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
        + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * 9525}" cy="${h * 9525}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
        + '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    } else if (typeof p.url === 'string' && sichereAdresse(p.url)) {
      // ein Bild, das nur als Adresse im Netz steht: Die Datei lädt nichts nach — die Adresse bleibt als Link
      aus += absatz({ b: { content: [{ type: 'link', href: p.url, content: [{ type: 'text', text: String(p.name || p.url), styles: {} }] }] }, einzug });
    }
    if (typeof p.caption === 'string' && p.caption.trim()) aus += absatz({ vorlage: 'Caption', b: { content: p.caption }, einzug });
    return aus;
  };

  /** Eine Ebene Blöcke. Die Listen-Ebene in Word ist die Schachtelungstiefe in der Notiz — so steht ein Punkt unter
   *  einem Absatz genauso eingerückt wie ein Punkt unter einem Punkt, und der Leser findet die Tiefe wieder. */
  const ebene = (bs: Block[], tiefe: number): string => {
    let aus = '';
    let lauf: number | null = null;   // die Nummernliste, die gerade zählt (aufeinanderfolgende Punkte = eine Liste)
    for (const b of bs) {
      if (!istSatz(b)) continue;
      const kinder = Array.isArray(b.children) ? (b.children as Block[]) : [];
      const art = typeof b.type === 'string' ? b.type : 'paragraph';
      const eig: Satz = istSatz(b.props) ? b.props : {};
      if (art !== 'numberedListItem') lauf = null;
      const einzug = tiefe * EINZUG;
      switch (art) {
        case 'heading': {
          const stufe = Math.min(3, Math.max(1, Math.floor(Number(eig.level) || 3)));
          aus += absatz({ vorlage: `Heading${stufe}`, b, einzug }) + ebene(kinder, tiefe + 1);
          break;
        }
        case 'bulletListItem':
        case 'numberedListItem': {
          hatListe = true;
          const stufe = Math.min(8, tiefe);
          let id = 1;
          if (art === 'numberedListItem') {
            if (lauf === null) {
              lauf = nummern.length + 2;
              nummern.push({ id: lauf, start: Math.max(1, Math.floor(Number(eig.start) || 1)), ebene: stufe });
            }
            id = lauf;
          }
          aus += absatz({ vorlage: 'ListParagraph', num: { id, ebene: stufe }, b }) + ebene(kinder, tiefe + 1);
          break;
        }
        case 'checkListItem': {
          const an = eig.checked === true;
          const kasten = `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI Symbol" w:hAnsi="Segoe UI Symbol" w:cs="Segoe UI Symbol"/></w:rPr><w:t xml:space="preserve">${an ? KASTEN_ZU : KASTEN_AUF} </w:t></w:r>`;
          aus += absatz({ b, einzug, haengend: 360 }, kasten) + ebene(kinder, tiefe + 1);
          break;
        }
        case 'quote':
          aus += absatz({ vorlage: 'Quote', b, einzug }) + ebene(kinder, tiefe + 1);
          break;
        case 'codeBlock': {
          const text = stuecke(b.content).map((s) => s.text).join('');
          aus += absatz({ vorlage: 'Code', b: { content: text }, einzug });
          break;
        }
        case 'table': {
          const c = istSatz(b.content) ? b.content : {};
          const zeilen = (Array.isArray(c.rows) ? c.rows : []).map((r) => (istSatz(r) && Array.isArray(r.cells) ? r.cells : [])).filter((r) => r.length > 0);
          if (zeilen.length) aus += tabelle(zeilen, Math.min(zeilen.length, Math.max(0, Math.floor(Number(c.headerRows) || 0))), tiefe, Array.isArray(c.columnWidths) ? c.columnWidths : []);
          break;
        }
        case 'rechentabelle': {
          // M283: mit Werten statt Formeln — in Word rechnet „=SUMME(B2:B9)" niemand
          const zeilen = rechenBlockZeilen(eig);
          if (zeilen.length) aus += tabelle(zeilen.map((r) => r.map((z) => (z ? [{ type: 'text', text: z, styles: {} }] : []))), 0, tiefe);
          break;
        }
        case 'image':
          aus += bild(b, tiefe);
          break;
        default:
          aus += absatz({ b, einzug }) + ebene(kinder, tiefe + 1);
      }
    }
    return aus;
  };

  const alle = (Array.isArray(bloecke) ? bloecke.filter(istSatz) : []) as Block[];
  while (alle.length && leer(alle[alle.length - 1])) alle.pop();   // der leere Schluss-Absatz des Editors
  let rumpf = ebene(alle, 0);
  // Word verlangt nach einer Tabelle am Ende einen Absatz; ein ganz leeres Dokument braucht ebenfalls einen
  if (!rumpf || rumpf.endsWith('</w:tbl>')) rumpf += '<w:p/>';

  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const quer = seite[0] > seite[1];
  const dokument = `${KOPF}<w:document ${NS} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${rumpf}`
    + `<w:sectPr><w:pgSz w:w="${seite[0]}" w:h="${seite[1]}"${quer ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${rand[0]}" w:right="${rand[1]}" w:bottom="${rand[2]}" w:left="${rand[3]}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const g = (faktor: number): string => { const n = Math.round(grund * faktor); return `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`; };
  const f = esc(schrift);
  const vorlage = (id: string, name: string, pPr: string, rPr: string, mehr = '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'): string =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${mehr}${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}</w:style>`;
  const stile = `${KOPF}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>${g(1)}</w:rPr></w:rPrDefault>`
    + '<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + vorlage('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>', `<w:b/>${g(1.7)}`)
    + vorlage('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/>', `<w:b/>${g(1.4)}`)
    + vorlage('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="2"/>', `<w:b/>${g(1.15)}`)
    + vorlage('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/><w:contextualSpacing/>', '')
    + vorlage('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="C9C6BD"/></w:pBdr><w:ind w:left="240"/>', '<w:i/><w:color w:val="555555"/>')
    + vorlage('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F4F3EF"/><w:spacing w:after="120" w:line="240" w:lineRule="auto"/>', `<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/>${g(0.9)}`, '<w:basedOn w:val="Normal"/><w:qFormat/>')
    + vorlage('Caption', 'caption', '<w:spacing w:after="200"/>', `<w:i/><w:color w:val="666666"/>${g(0.85)}`)
    + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
    + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:color w:val="0B62A8"/><w:u w:val="single"/></w:rPr></w:style>'
    + '<w:style w:type="character" w:styleId="InlineCode"><w:name w:val="Inline Code"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:shd w:val="clear" w:color="auto" w:fill="F1F1EF"/></w:rPr></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:tblPr><w:tblBorders>'
    + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('')
    + '</w:tblBorders></w:tblPr></w:style></w:styles>';

  const stufen = (zeichenJe: (i: number) => string): string => Array.from({ length: 9 }, (_, i) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/>${zeichenJe(i)}<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${EINZUG * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
  const PUNKTE = ['•', '◦', '▪'];
  const nummerierung = `${KOPF}<w:numbering ${NS}>`
    + `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${stufen((i) => `<w:numFmt w:val="bullet"/><w:lvlText w:val="${PUNKTE[i % 3]}"/>`)}</w:abstractNum>`
    + `<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${stufen((i) => `<w:numFmt w:val="decimal"/><w:lvlText w:val="%${i + 1}."/>`)}</w:abstractNum>`
    + '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>'
    + nummern.map((n) => `<w:num w:numId="${n.id}"><w:abstractNumId w:val="1"/>${Array.from({ length: 9 }, (_, i) => `<w:lvlOverride w:ilvl="${i}"><w:startOverride w:val="${i === n.ebene ? n.start : 1}"/></w:lvlOverride>`).join('')}</w:num>`).join('')
    + '</w:numbering>';

  const einstellungen = `${KOPF}<w:settings ${NS}><w:defaultTabStop w:val="${EINZUG}"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const beziehungen = `${KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/settings" Target="settings.xml"/>`
    + (hatListe ? `<Relationship Id="rId3" Type="${REL}/numbering" Target="numbering.xml"/>` : '')
    + `${bez.join('')}</Relationships>`;
  const BILD_TYP: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tiff: 'image/tiff' };
  const W = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const typen = `${KOPF}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + [...endungen].sort().map((e) => `<Default Extension="${e}" ContentType="${BILD_TYP[e]}"/>`).join('')
    + `<Override PartName="/word/document.xml" ContentType="${W}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${W}.styles+xml"/><Override PartName="/word/settings.xml" ContentType="${W}.settings+xml"/>`
    + (hatListe ? `<Override PartName="/word/numbering.xml" ContentType="${W}.numbering+xml"/>` : '')
    + '</Types>';
  const wurzel = `${KOPF}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`;

  const enc = new TextEncoder();
  const teile: ZipEintrag[] = [
    { name: '[Content_Types].xml', daten: enc.encode(typen) },
    { name: '_rels/.rels', daten: enc.encode(wurzel) },
    { name: 'word/document.xml', daten: enc.encode(dokument) },
    { name: 'word/_rels/document.xml.rels', daten: enc.encode(beziehungen) },
    { name: 'word/styles.xml', daten: enc.encode(stile) },
    { name: 'word/settings.xml', daten: enc.encode(einstellungen) },
    ...(hatListe ? [{ name: 'word/numbering.xml', daten: enc.encode(nummerierung) }] : []),
    ...medien,
  ];
  // Festes Datum (1.1.1980, aus Ortszeit-Teilen gebaut — die Zeitzone des Geräts spielt damit keine Rolle)
  return new Uint8Array(await zipBauen(teile, new Date(1980, 0, 1, 0, 0, 0)).arrayBuffer());
}
