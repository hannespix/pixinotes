/**
 * M574: Duette — stehen zwei Hunde nah beieinander, schauen sie sich gelegentlich an und spielen kurz.
 *
 * Kein neues Bild, keine neue Zeichnung: Ein Duett ist eine abgestimmte Folge der vorhandenen Aktionen (lib/hundeMotor.ts)
 * für zwei Hunde. Der eine fängt an, der andere antwortet ein paar Bilder später; beide schauen dabei zum anderen.
 * Aktionen, die nur eine Rasse kennt, stehen je Rasse da (der Boxer boxt, der Mops glotzt).
 * (Das Original kannte Duette in einer eigenen Datei, `regie.js`; sie lag für die Übernahme nicht vor — diese hier sind
 * im Stil der Aktionen der Büro-Fassung neu geschrieben.)
 */
import type { Rasse, Schritt } from './hundeMotor';

type Rolle = Schritt | { mops: Schritt; boxer: Schritt };
interface Duett {
  name: string;
  /** nur, wenn der Anfangende diese Rasse hat */
  nur?: Rasse;
  /** der Anfangende */
  a: Rolle[];
  /** der Antwortende, beginnt `vorlauf` Bilder später */
  b: Rolle[];
  vorlauf: number;
}

/** `zu`: in diesem Schritt wendet sich der Hund dem anderen zu (Richtung setzt lib/hundeTakt.ts ein) */
const zu = (name: string, wort?: string): Schritt => ({ name, richtung: 1, ...(wort ? { wort } : {}) });
const tu = (name: string, wort?: string, nach?: number): Schritt => ({ name, ...(wort ? { wort } : {}), ...(nach ? { nach } : {}) });

export const DUETTE: Duett[] = [
  // Einer ruft, der andere legt den Kopf schief — dann wedeln beide
  { name: 'ruf', a: [tu('wuff'), tu('wedeln', undefined, 6)], b: [zu('neigen'), tu('wedeln')], vorlauf: 6 },
  // Schnauze an Schnauze, dann ein gemeinsamer Hopser
  { name: 'stupsen', a: [zu('stupsen'), tu('hopsen', undefined, 4)], b: [zu('stupsen'), tu('hopsen')], vorlauf: 5 },
  // Spielaufforderung: Der Boxer boxt in die Luft (der Mops hopst und grunzt), der andere staunt und macht mit
  { name: 'spiel', a: [{ mops: tu('hopsen'), boxer: tu('boxen') }, { mops: tu('grunzen'), boxer: tu('wedeln') }],
    b: [{ mops: tu('glotzen'), boxer: zu('neigen') }, { mops: tu('wuff'), boxer: tu('wackeln') }], vorlauf: 8 },
  // Beide schnuppern zueinander hin
  { name: 'schnuppern', a: [zu('schnuppern'), tu('lecken')], b: [zu('schnuppern'), tu('ohren')], vorlauf: 4 },
  // Der Mops bettelt den anderen an
  { name: 'betteln', nur: 'mops', a: [tu('betteln', 'Spielen?')], b: [zu('neigen'), { mops: tu('hopsen'), boxer: tu('wackeln') }], vorlauf: 10 },
];

const fuer = (rollen: Rolle[], rasse: Rasse, richtung: number): Schritt[] => rollen.map((r) => {
  const s = 'name' in r ? r : r[rasse];
  return s.richtung ? { ...s, richtung } : s;
});

/**
 * Ein Duett für zwei Hunde auswählen. `richtungA`: wo der andere von A aus steht (−1 links, 1 rechts).
 * Liefert die Schritte beider Hunde und den Vorlauf des Antwortenden.
 */
export function duettWaehlen(a: Rasse, b: Rasse, richtungA: number, zufall: () => number = Math.random): { name: string; a: Schritt[]; b: Schritt[]; vorlauf: number } {
  const moeglich = DUETTE.filter((d) => !d.nur || d.nur === a);
  const d = moeglich[Math.floor(zufall() * moeglich.length)] ?? DUETTE[0];
  return { name: d.name, a: fuer(d.a, a, richtungA), b: fuer(d.b, b, -richtungA), vorlauf: d.vorlauf };
}
