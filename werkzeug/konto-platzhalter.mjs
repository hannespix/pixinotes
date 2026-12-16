/**
 * M611 — Platzhalter-Bild für Inhalte, die im Dateispeicher des Kontos liegen (src/lib/kontoPlatzhalter.ts).
 *
 * Im Board-Stand des Kontos steht für ein großes eingebettetes Bild ein Verweis. Der Verweis ist selbst ein gültiges,
 * winziges PNG (data:image/png;base64,…): Eine ältere App-Fassung, die Verweise nicht kennt, zeigt es als Bild an,
 * speichert es und schreibt es unverändert zurück — sie kann den Verweis so nicht zerstören. Dieses Werkzeug zeichnet
 * das Bild (ein ruhiger grauer Kasten mit zwei Zeilen Hinweis) und schreibt es als Konstante in die Quelldatei.
 *
 * Zwei Farben (Palette mit Durchsicht), damit es wenige hundert Byte bleibt; die Länge ist durch 3 teilbar, damit der
 * Base64-Text des Bildes ein fester Anfang ist und die Marke des Verweises dahinter für sich steht.
 *
 * Aufruf: node werkzeug/konto-platzhalter.mjs   (nur nötig, wenn sich Bild oder Text ändern sollen)
 */
import { chromium } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ZIEL = path.join(fileURLToPath(new URL('..', import.meta.url)), 'src/lib/kontoPlatzhalter.ts');
const B = 320; const H = 84;
const ZEILEN = ['Inhalt liegt im PixiNotes-Konto.', 'Erscheint er nicht: PixiNotes neu laden.'];

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const seite = await browser.newPage();
/** 1 = Schrift, 0 = Grund — in der Seite gezeichnet und an der Helligkeit geschieden */
const bits = await seite.evaluate(({ B, H, ZEILEN }) => {
  const c = document.createElement('canvas'); c.width = B; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, B, H);
  x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '600 15px Arial, Helvetica, sans-serif';
  x.fillText(ZEILEN[0], B / 2, H / 2 - 12);
  x.font = '13px Arial, Helvetica, sans-serif';
  x.fillText(ZEILEN[1], B / 2, H / 2 + 12);
  const d = x.getImageData(0, 0, B, H).data;
  const aus = [];
  for (let i = 0; i < B * H; i += 1) aus.push(d[i * 4] < 140 ? 1 : 0);
  return aus;
}, { B, H, ZEILEN });
await browser.close();

const stueck = (art, daten) => {
  const kopf = Buffer.alloc(8); kopf.writeUInt32BE(daten.length, 0); kopf.write(art, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(art, 'latin1'), daten])) >>> 0, 0);
  return Buffer.concat([kopf, daten, crc]);
};
const bauen = (fuell) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(B, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 1;   // 1 Bit je Bildpunkt
  ihdr[9] = 3;   // Palette
  const zeile = Math.ceil(B / 8);
  const roh = Buffer.alloc((zeile + 1) * H);
  for (let y = 0; y < H; y += 1) for (let xx = 0; xx < B; xx += 1) if (bits[y * B + xx]) roh[y * (zeile + 1) + 1 + (xx >> 3)] |= 0x80 >> (xx & 7);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    stueck('IHDR', ihdr),
    // Grund: mittleres Grau, fast durchsichtig (auf Hell wie Dunkel ein ruhiger Kasten) · Schrift: mittleres Grau, deckend
    stueck('PLTE', Buffer.from([0x80, 0x80, 0x80, 0x78, 0x78, 0x78])),
    stueck('tRNS', Buffer.from([0x24, 0xff])),
    stueck('tEXt', Buffer.from(`Comment\0PixiNotes${'.'.repeat(fuell)}`, 'latin1')),
    stueck('IDAT', deflateSync(roh, { level: 9 })),
    stueck('IEND', Buffer.alloc(0)),
  ]);
};
let png = bauen(0);
for (let f = 1; png.length % 3 !== 0; f += 1) png = bauen(f);
const b64 = png.toString('base64');
if (b64.endsWith('=')) throw new Error('Länge nicht durch 3 teilbar');

writeFileSync(ZIEL, `// M611: ERZEUGT von werkzeug/konto-platzhalter.mjs — nicht von Hand ändern.
//
// Das Platzhalter-Bild eines Konto-Verweises (${B}×${H}, zwei Farben, ${png.length} Byte): „${ZEILEN[0]} ${ZEILEN[1]}"
// Ein Verweis ist dieses PNG, gefolgt von seiner Marke (lib/kontoInhalte.ts). Die Länge ist durch 3 teilbar — der
// Base64-Text ist darum ein fester Anfang, an dem sich ein Verweis ohne Dekodieren erkennen lässt.
// WICHTIG: Wer das Bild ändert, ändert den Anfang aller Verweise. Ältere Verweise bleiben nur lesbar, wenn ihr Anfang
// in PLATZHALTER_FRUEHER stehen bleibt.
export const PLATZHALTER_PNG = '${b64}';
/** Anfänge früherer Fassungen des Bildes — Verweise mit ihnen werden weiter gelesen */
export const PLATZHALTER_FRUEHER: string[] = [];
`);
console.log(`${ZIEL}: ${png.length} Byte, Base64 ${b64.length} Zeichen`);
