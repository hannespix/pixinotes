// M605: Welche Teile einer Karte gerade versteckt sind oder erscheinen — für Zeichner, die kein CSS lesen.
//
// Versteckt wird über ein Stylesheet (lib/aufbauAnzeige.ts). Die Tropfen der Ideen-Bubbles malt aber WebGL
// (lib/bubblesGl.ts, M596) aus Zahlen, nicht aus dem gezeichneten DOM: Ein Stylesheet mit `opacity: 0` sieht die
// Leinwand nicht. Darum meldet die Anzeige hier dieselbe Menge (Schlüssel `<karte>#<teil>`) und die laufenden Ein- und
// Ausblendungen (Beginn und Dauer nach performance.now()); der Zeichner fragt je Scheibe `teilAnteil` und malt sie mit
// diesem Anteil an Deckkraft. Keine Uhr läuft hier: Wer zeichnet, plant sich selbst nach, solange ein Anteil zwischen
// 0 und 1 liegt (Leerlauf 0 Bilder, M535). Klein und ohne Abhängigkeiten — nachgeladen mit Anzeige bzw. Zeichner.
type Lauf = { ab: number; ms: number; raus: boolean };
let aus: ReadonlySet<string> = new Set();
const laeufe = new Map<string, Lauf>();
const abos = new Set<() => void>();
const melden = () => { for (const f of abos) f(); };

/** Diese Teile sind jetzt versteckt (nur Teile, Schlüssel `<karte>#<teil>`) */
export function teilVersteckSetzen(neu: ReadonlySet<string>): void {
  if (neu.size === aus.size && [...neu].every((k) => aus.has(k))) return;
  aus = new Set(neu);
  for (const [k, l] of laeufe) if (l.raus && aus.has(k)) laeufe.delete(k);
  melden();
}
/** Ein Teil erscheint (bzw. geht) ab `ab` über `ms` (performance.now()) */
export function teilLauf(schluessel: string, ab: number, ms: number, raus = false): void {
  laeufe.set(schluessel, { ab, ms: Math.max(1, ms), raus });
  melden();
}
/** Alles Laufende an sein Ende (Zurück, Sprung, Ende der Reise) */
export function teilLaeufeEnde(): void {
  if (!laeufe.size) return;
  laeufe.clear();
  melden();
}
/** Nichts versteckt, nichts läuft — dann muss niemand je Scheibe fragen */
export const teilRuhig = (): boolean => !aus.size && !laeufe.size;
/** Läuft noch ein Übergang (auch einer, der erst beginnt)? Dann zeichnet der Zeichner im nächsten Bild noch einmal */
export function teilLaeuft(jetzt: number): boolean {
  for (const l of laeufe.values()) if (l.ab + l.ms > jetzt) return true;
  return false;
}
/** Deckkraft-Anteil eines Teils jetzt (0 versteckt, 1 zu sehen, dazwischen im Übergang) */
export function teilAnteil(schluessel: string, jetzt: number): number {
  if (aus.has(schluessel)) return 0;
  const l = laeufe.get(schluessel);
  if (!l) return 1;
  const t = (jetzt - l.ab) / l.ms;
  // Ein fertig ausgeblendeter Teil bleibt bei 0, bis ihn das Versteck übernimmt (kein Aufblitzen dazwischen)
  if (t >= 1) { if (!l.raus) laeufe.delete(schluessel); return l.raus ? 0 : 1; }
  const a = Math.max(0, t);
  return l.raus ? 1 - a : a;
}
export function teilAbo(f: () => void): () => void {
  abos.add(f);
  return () => { abos.delete(f); };
}
