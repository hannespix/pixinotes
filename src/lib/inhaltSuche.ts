// M564: Der eine Schalter „Bilder und Dokumente durchsuchen" — umlegen und beide Leser anstoßen.
// Der Stand selbst liegt in lib/inhaltSucheStand.ts (klein, am Start); diese Datei kennt die beiden Leser und wird nur
// von den Einstellungen gebraucht.
import { bildTextUmgestellt } from './textInBildern';
import { dokumentSucheUmgestellt } from './dokumentSucheStand';
import { inhaltSucheMerken } from './inhaltSucheStand';

/** An: Bilder (Texterkennung) und Dokumente (PDF, Word, Excel, Text) werden im Leerlauf gelesen und sind in Strg+K
 *  zu finden. Aus: nichts wird mehr gelesen, die ausgelesenen Dokument-Texte werden gelöscht. */
export function setInhaltSucheAn(an: boolean): void {
  inhaltSucheMerken(an);
  bildTextUmgestellt(an);
  dokumentSucheUmgestellt(an);
}
