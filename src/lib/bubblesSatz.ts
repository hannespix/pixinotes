// M591: Der Text einer Ideen-Blase — Zeilen, die in den Kreis passen, ohne ein Wort zu trennen.
//
// Vorher setzte der Browser den Text mit `hyphens: auto` in die Blase: Lange Wörter („Schaufenster",
// „Lichtplanung") brachen mitten im Wort mit eingefügtem Strich, und weil die Zeilen eines Kreises oben und unten
// kürzer sind als in der Mitte, passte die Schrift nie genau. Jetzt rechnet die Karte die Zeilen selbst:
//   · Wörter bleiben ganz; umbrochen wird nur an Leerzeichen und hinter einem Bindestrich, der schon im Text steht.
//   · Jede Zeile bekommt so viel Breite, wie der Kreis auf ihrer Höhe hat (Sehne, nicht Durchmesser).
//   · Die Schrift wird in halben Punkten kleiner, bis alles passt (Untergrenze lesbar, 11 Punkte bei 100 %).
//   · Passt es dann noch nicht, darf die Blase ein wenig wachsen (bis WACHSEN_MAX); sonst endet der Text mit „…".
// Gemessen wird mit einer Leinwand (canvas.measureText) je Wort und Schrift einmal, danach ist alles Rechnung —
// die Karte ruft das je Textänderung bzw. neuer Zielgröße auf, nie je Physik-Bild (kein Layout-Sturm).

/** Zeilenhöhe in em (wie .bub-text) */
export const ZEILE_EM = 1.15;
/** Höchstens so viel größer darf eine Blase werden, damit ihr Text ganz hineinpasst */
export const WACHSEN_MAX = 1.35;

export interface Satz {
  /** Zeilen in Lesereihenfolge; `kappen`: die letzte Zeile wird mit „…" beendet */
  zeilen: string[];
  /** je Zeile: steht vor ihr im Text ein Leerzeichen? (beim Zusammensetzen des ganzen Texts; nach „Marken-" nicht) */
  leer: boolean[];
  /** Breite je Zeile in em (für max-width: die Zeile bleibt in ihrer Sehne, auch wenn die Messung knapp daneben liegt) */
  breiten: number[];
  /** Schriftgröße in Punkten bei dem Radius, für den gerechnet wurde */
  fs: number;
  /** Radius, für den gerechnet wurde (kann größer sein als gewünscht, siehe WACHSEN_MAX) */
  r: number;
  /** Der Text passte nicht ganz: die letzte Zeile endet mit „…" (ganzer Text steht unsichtbar dahinter) */
  gekuerzt: boolean;
  /** Text, der nach der letzten Zeile nicht mehr gezeigt wird */
  rest: string;
  /** Die letzte Zeile ist ein einzelnes Wort, das selbst nicht passt — der Browser schneidet es mit „…" ab */
  wortKappen: boolean;
}

/** Breite eines Textstücks in em (bei 1 Punkt Schrift) */
export type Messen = (stueck: string) => number;

/**
 * Teile, an denen umbrochen werden darf: Wörter (ohne Leerzeichen) und — bei Wörtern mit Bindestrich — die Stücke
 * bis einschließlich Strich. `vorLeer`: vor diesem Stück steht ein Leerzeichen (beim Zusammensetzen einer Zeile).
 */
export function stuecke(text: string): Array<{ s: string; vorLeer: boolean }> {
  const aus: Array<{ s: string; vorLeer: boolean }> = [];
  for (const wort of text.trim().split(/\s+/).filter(Boolean)) {
    const teile = wort.split(/(?<=[-–])(?=\S)/);
    teile.forEach((t, i) => aus.push({ s: t, vorLeer: i === 0 && aus.length > 0 }));
  }
  return aus;
}

/** Breite der Sehne eines Kreises mit Radius `ri` auf einer Zeile von `oben` bis `unten` (Abstand zur Mitte) */
function sehne(ri: number, oben: number, unten: number): number {
  // die Glyphen füllen die Zeile nicht ganz aus (Ober-/Unterlänge): der äußere Rand zählt nur zu 80 %
  const lh = unten - oben;
  const y = Math.max(Math.abs(oben + lh * 0.12), Math.abs(unten - lh * 0.12));
  return y >= ri ? 0 : 2 * Math.sqrt(ri * ri - y * y);
}

/** Versucht, `teile` bei Schrift `fs` in den Kreis mit Radius `r` zu setzen — null, wenn es nicht passt */
function setzen(teile: Array<{ s: string; vorLeer: boolean }>, r: number, fs: number, messen: Messen, kappen: boolean):
  { zeilen: string[]; leer: boolean[]; breiten: number[]; rest: string; wortKappen: boolean } | null {
  // innen bleibt etwas Luft zum Rand (Kontur, Punkte-Marken)
  const ri = r - Math.max(2, fs * 0.42);
  const lh = fs * ZEILE_EM;
  const leer = messen(' ');
  // n Zeilen, mittig: Zeile i reicht von -n/2·lh + i·lh bis +lh
  const breitenVon = (n: number) => Array.from({ length: n }, (_, i) => sehne(ri, -n * lh / 2 + i * lh, -n * lh / 2 + (i + 1) * lh));
  // so viele Zeilen, wie der Kreis hergibt (jede mindestens etwas breiter als ein Zeichen)
  let maxZeilen = 1;
  while (maxZeilen < 12 && breitenVon(maxZeilen + 1).every((b) => b > fs * 2)) maxZeilen += 1;
  for (let n = 1; n <= maxZeilen; n++) {
    const breiten = breitenVon(n);
    const zeilen: string[] = []; const leerVor: boolean[] = [];
    let i = 0; let passt = true;
    for (let z = 0; z < n && i < teile.length; z++) {
      let zeile = ''; let w = 0;
      leerVor.push(z > 0 && teile[i].vorLeer);
      while (i < teile.length) {
        const t = teile[i];
        const dazu = (zeile && t.vorLeer ? leer : 0) + messen(t.s);
        if (w + dazu > breiten[z] / fs) break;
        zeile += (zeile && t.vorLeer ? ' ' : '') + t.s; w += dazu; i += 1;
      }
      if (!zeile) { passt = false; break; }   // ein Stück passt allein nicht in diese Zeile
      zeilen.push(zeile);
    }
    if (passt && i >= teile.length) return { zeilen, leer: leerVor, breiten: breiten.map((b) => b / fs), rest: '', wortKappen: false };
    if (kappen && n === maxZeilen) {
      // Gekürzt: so viele Zeilen wie möglich, die letzte endet mit „…" an einer Wortgrenze
      const aus: string[] = []; const leer2: boolean[] = []; let j = 0;
      for (let z = 0; z < n && j < teile.length; z++) {
        leer2.push(z > 0 && teile[j].vorLeer);
        const grenze = breiten[z] / fs - (z === n - 1 ? messen('…') : 0);
        let zeile = ''; let w = 0;
        while (j < teile.length) {
          const t = teile[j];
          const dazu = (zeile && t.vorLeer ? leer : 0) + messen(t.s);
          if (w + dazu > grenze) break;
          zeile += (zeile && t.vorLeer ? ' ' : '') + t.s; w += dazu; j += 1;
        }
        if (!zeile) {
          // ein Wort, länger als die ganze Zeile: es steht allein, abgeschnitten vor „…" (der Rest bleibt im Text)
          const k = kuerzen(teile[j].s, grenze, messen);
          aus.push(teile[j].s.slice(0, k));
          return { zeilen: aus, leer: leer2, breiten: breiten.slice(0, aus.length).map((b) => b / fs), rest: teile[j].s.slice(k) + restAb(teile, j + 1), wortKappen: true };
        }
        aus.push(zeile);
      }
      return { zeilen: aus, leer: leer2, breiten: breiten.slice(0, aus.length).map((b) => b / fs), rest: restAb(teile, j), wortKappen: false };
    }
  }
  return null;
}
/** Wie viele Zeichen eines Worts in `grenze` (em) passen — mindestens eins (M591: gekürzt wird hier, nicht vom Browser:
 *  eine Zeile ist ein schlichtes Inline-Stück ohne eigene Breite, damit wer Zeilen zählt, je Zeile genau einen Kasten sieht) */
function kuerzen(wort: string, grenze: number, messen: Messen): number {
  let k = wort.length;
  while (k > 1 && messen(wort.slice(0, k)) > grenze) k -= 1;
  return k;
}
const restAb = (teile: Array<{ s: string; vorLeer: boolean }>, ab: number): string =>
  teile.slice(ab).map((t) => (t.vorLeer ? ' ' : '') + t.s).join('');

/**
 * Den Text in eine Blase mit Radius `r` setzen. `fsMax`/`fsMin` in Punkten; `messen` liefert die Breite eines Stücks
 * in em. Erst die größte Schrift, die passt; dann (bei `fsMin`) etwas mehr Radius; zuletzt gekürzt mit „…".
 */
export function blasenSatz(text: string, r: number, opt: { fsMax: number; fsMin: number; messen: Messen; wachsen?: boolean }): Satz {
  const teile = stuecke(text);
  const { fsMax, fsMin, messen } = opt;
  if (!teile.length) return { zeilen: [], leer: [], breiten: [], fs: fsMin, r, gekuerzt: false, rest: '', wortKappen: false };
  // Obergrenze auch nach Länge: eine kurze Idee in einer großen Blase soll nicht riesig werden
  const top = Math.max(fsMin, Math.min(fsMax, r * 0.46));
  for (const rr of opt.wachsen === false ? [r] : [r, r * 1.12, r * 1.24, r * WACHSEN_MAX]) {
    const anfang = rr === r ? top : fsMin;   // beim Wachsen nur die kleinste Schrift (sonst wüchse die Blase für große Schrift)
    for (let fs = anfang; fs >= fsMin - 1e-6; fs -= 0.5) {
      const s = setzen(teile, rr, fs, messen, false);
      if (s) return { ...s, fs, r: rr, gekuerzt: false };
    }
  }
  // Passt der Text auch mit mehr Platz nicht: Die Blase bleibt, wie sie ist (größer würde sie nichts zeigen), der Text
  // endet mit „…"
  const rr = r;
  const s = setzen(teile, rr, fsMin, messen, true);
  if (s) return { ...s, fs: fsMin, r: rr, gekuerzt: true };
  // gar keine Zeile (winzige Blase): das erste Wort allein, abgeschnitten
  const breite = Math.max(1, (rr * 1.6) / fsMin);
  const k = kuerzen(teile[0].s, breite - messen('…'), messen);
  return { zeilen: [teile[0].s.slice(0, k)], leer: [false], breiten: [breite], fs: fsMin, r: rr, gekuerzt: true, rest: teile[0].s.slice(k) + restAb(teile, 1), wortKappen: true };
}
