// M612: Was hält das (nachgebaute) PixiNotes-Konto wirklich? — für Prüfreihen, die auf den Server schauen.
//
// Seit M611 steht ein großer eingebetteter Inhalt (data-URL ab 10 000 Zeichen) in der Board-Zeile nur noch als Verweis,
// der Inhalt selbst liegt als Objekt `inhalt-<Kennung>` im Dateispeicher. Wer prüfen will, ob ein Bild vollständig im
// Konto ist, muss beides zusammennehmen: `kontoStand` ersetzt jeden Verweis durch sein Objekt und nennt die, zu denen
// es keins gibt (das wäre ein verlorenes Bild). Gelesen wird der Verweis mit dem Code der App (src/lib/kontoVerweis.ts).
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const repo = fileURLToPath(new URL('..', import.meta.url));
const { outputFiles } = await build({ entryPoints: [path.join(repo, 'src', 'lib', 'kontoVerweis.ts')], bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error' });
export const { INHALT_AB, kennungVon, verweisKennung, verweisVon } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);

/**
 * @param {string} zeile  Inhalt der Board-Zeile (JSON-Text)
 * @param {(kennung: string) => string | undefined} objekt  Text des Objekts `inhalt-<Kennung>` im Dateispeicher
 * @returns {{ board: any, verweise: string[], ohneObjekt: string[] }} ohneObjekt: Verweise ohne (oder mit falschem) Inhalt
 */
export function kontoStand(zeile, objekt) {
  const verweise = []; const ohneObjekt = [];
  const board = JSON.parse(zeile, (_k, v) => {
    const kennung = verweisKennung(v);
    if (!kennung) return v;
    verweise.push(kennung);
    const text = objekt(kennung);
    if (typeof text === 'string' && kennungVon(text) === kennung) return text;
    ohneObjekt.push(kennung);
    return v;
  });
  return { board, verweise, ohneObjekt };
}
