// M591: Der Text einer Ideen-Blase — Zeilen, die in den Kreis passen, ohne ein Wort zu trennen.
//
// Vorher setzte der Browser den Text mit `hyphens: auto` in die Blase: Lange Wörter („Schaufenster",
// „Lichtplanung") brachen mitten im Wort mit eingefügtem Strich, und weil die Zeilen eines Kreises oben und unten
// kürzer sind als in der Mitte, passte die Schrift nie genau. Jetzt rechnet die Karte die Zeilen selbst:
//   · Wörter bleiben ganz; umbrochen wird nur an Leerzeichen und hinter einem Bindestrich, der schon im Text steht.
//   · Jede Zeile bekommt so viel Breite, wie der Kreis auf ihrer Höhe hat (Sehne, nicht Durchmesser).
//   · Die Schrift wird in halben Punkten kleiner, bis alles passt (Untergrenze lesbar, 11 Punkte bei 100 %).
//   · Passt es dann noch nicht, darf die Blase ein wenig wachsen (bis WACHSEN_MAX).
//   · Reicht auch das nicht, weil ein einzelnes Wort länger ist als jede Zeile (lange Komposita wie
//     „Vaterlandsliebeleidampfhochhausmuseum"), wird dieses Wort weich getrennt — nur an Silbengrenzen (silben()),
//     mit einem gezeichneten Strich, der nicht im Text steht. Erst wenn auch das nicht passt, endet der Text mit „…".
//     (Vorher zeigte eine große Blase nur „Vaterlan…" und ließ viel Platz frei.)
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
  /** Die letzte Zeile ist ein einzelnes Wort, das selbst nicht passt — abgeschnitten vor „…" */
  wortKappen: boolean;
  /** je Zeile: endet sie mitten in einem Wort (weich getrennt)? Dann zeichnet die Karte einen Strich dahinter */
  trenn: boolean[];
  /** hervorgehoben und trotzdem zu lang: der ganze Text läuft in der Blase und lässt sich scrollen (BubblesCard) */
  scroll?: boolean;
}

/** Breite eines Textstücks in em (bei 1 Punkt Schrift) */
export type Messen = (stueck: string) => number;

/** Ein Stück, an dessen Anfang umbrochen werden darf. `fuge`: es setzt ein Wort fort (Silbe eines getrennten Worts);
 *  `schwach`: die Grenze davor ist wohl keine Wortfuge (zwischen zwei Silben mit nur einem Mitlaut: „Lie-be") */
type Stueck = { s: string; vorLeer: boolean; fuge?: boolean; schwach?: boolean };

const VOKAL = /[aeiouäöüyáàâéèêíìîóòôúùû]/;
/** Doppelvokale, die eine Silbe bilden (nicht dazwischen trennen) */
const DOPPEL = ['ie', 'ei', 'ai', 'au', 'eu', 'äu', 'ee', 'aa', 'oo'];
/** Mitlaute, die zusammengehören (nicht dazwischen trennen) */
const BUENDEL = ['sch', 'ch', 'ck', 'ph', 'th', 'qu'];
/** Mitlaut-Folgen, mit denen eine Silbe beginnen kann (sonst kommt nur der letzte Mitlaut zur nächsten Silbe) */
const ANLAUT = new Set(['bl', 'br', 'dr', 'fl', 'fr', 'gl', 'gr', 'kl', 'kn', 'kr', 'pl', 'pr', 'tr', 'zw', 'schl', 'schm', 'schn', 'schr', 'schw', 'spr', 'str']);
/** Endungen, nach denen ein „s" vor einem Vokal das Fugen-s ist (Rechnungs-ausgang, Qualitäts-ingenieur) */
const FUGEN_S = /(ung|heit|keit|schaft|tät|ion|ling|tum)$/;
/** Ab dieser Länge darf ein Wort getrennt werden */
export const TRENN_AB = 10;

/**
 * Silbengrenzen eines Worts (Stellen, an denen getrennt werden darf), nach den Grundregeln der deutschen Silbentrennung:
 * zwischen zwei Silbenkernen kommt ein Mitlaut zur nächsten Silbe (Va-ter, Lie-be), von mehreren der letzte — oder
 * eine Folge, mit der eine Silbe beginnen kann (Licht-pla-nung, Emp-fangs-tre-sen, Rind-fleisch); „sch", „ch", „ck",
 * „ph", „th", „qu" bleiben zusammen, Doppelvokale (ie, ei, au …) auch; ein Fugen-s bleibt vorn (Rechnungs-aus).
 * Am Anfang bleiben mindestens zwei, am Ende mindestens drei Zeichen. `stark`: Grenzen mit mehreren Mitlauten oder
 * Fugen-s — dort liegen meist die Wortfugen eines Kompositums. Bewusst ohne Wörterbuch: Es trifft nicht jede
 * Wortfuge, trennt aber nie innerhalb einer Silbe — und es kommt nur zum Zug, wenn ein Wort sonst abgeschnitten würde.
 */
export function silben(wort: string): { stellen: number[]; stark: Set<number> } {
  const w = wort.toLowerCase();
  const leer = { stellen: [], stark: new Set<number>() };
  if (w.length < TRENN_AB || !/^[a-zäöüßáàâéèêíìîóòôúùû]+$/.test(w)) return leer;
  // in Einheiten zerlegen: [Anfang, Länge, Vokal?]
  const ein: Array<[number, number, boolean]> = [];
  for (let i = 0; i < w.length;) {
    const b = BUENDEL.find((x) => w.startsWith(x, i));
    if (b) { ein.push([i, b.length, false]); i += b.length; continue; }
    const d = DOPPEL.find((x) => w.startsWith(x, i));
    if (d) { ein.push([i, 2, true]); i += 2; continue; }
    ein.push([i, 1, VOKAL.test(w[i])]); i += 1;
  }
  const stellen: number[] = []; const stark = new Set<number>();
  let letzterKern = -1;
  for (let k = 0; k < ein.length; k++) {
    if (!ein[k][2]) continue;
    if (letzterKern >= 0) {
      const mit = k - letzterKern - 1;   // Mitlaut-Einheiten dazwischen
      if (mit >= 1) {
        let stelle = ein[k - 1][0];      // vor dem letzten Mitlaut …
        let fuge = mit >= 2;
        if (w[stelle] === 's' && FUGEN_S.test(w.slice(0, stelle))) { stelle += 1; fuge = true; }   // … Fugen-s bleibt vorn …
        else if (mit >= 2) {             // … oder vor einer Folge, mit der eine Silbe beginnen kann
          const zwei = w.slice(ein[k - 2][0], ein[k][0]);
          if (ANLAUT.has(zwei)) stelle = ein[k - 2][0];
        }
        if (stelle >= 2 && w.length - stelle >= 3 && stelle - (stellen[stellen.length - 1] ?? 0) >= 2) {
          stellen.push(stelle);
          if (fuge) stark.add(stelle);
        }
      }
    }
    letzterKern = k;
  }
  return { stellen, stark };
}

/**
 * Teile, an denen umbrochen werden darf: Wörter (ohne Leerzeichen) und — bei Wörtern mit Bindestrich — die Stücke
 * bis einschließlich Strich. `vorLeer`: vor diesem Stück steht ein Leerzeichen (beim Zusammensetzen einer Zeile).
 */
export function stuecke(text: string): Stueck[] {
  const aus: Stueck[] = [];
  for (const wort of text.trim().split(/\s+/).filter(Boolean)) {
    const teile = wort.split(/(?<=[-–])(?=\S)/);
    teile.forEach((t, i) => aus.push({ s: t, vorLeer: i === 0 && aus.length > 0 }));
  }
  return aus;
}

/** Die Stücke mit getrennten langen Wörtern (null: kein Wort lässt sich trennen). `zuLang`: nur Wörter, die allein in
 *  keine Zeile passen, werden getrennt — alle anderen bleiben ganz und brechen wie bisher an Leerzeichen um */
function getrennt(teile: Stueck[], zuLang: (wort: string) => boolean): Stueck[] | null {
  const aus: Stueck[] = []; let etwas = false;
  for (const t of teile) {
    const { stellen, stark } = zuLang(t.s) ? silben(t.s) : { stellen: [] as number[], stark: new Set<number>() };
    if (!stellen.length) { aus.push(t); continue; }
    etwas = true;
    [0, ...stellen].forEach((a, i, alle) => aus.push({ s: t.s.slice(a, alle[i + 1] ?? t.s.length), vorLeer: i === 0 && t.vorLeer, fuge: i > 0, schwach: i > 0 && !stark.has(a) }));
  }
  return etwas ? aus : null;
}

/** Breite der Sehne eines Kreises mit Radius `ri` auf einer Zeile von `oben` bis `unten` (Abstand zur Mitte) */
function sehne(ri: number, oben: number, unten: number): number {
  // die Glyphen füllen die Zeile nicht ganz aus (Ober-/Unterlänge): der äußere Rand zählt nur zu 80 %
  const lh = unten - oben;
  const y = Math.max(Math.abs(oben + lh * 0.12), Math.abs(unten - lh * 0.12));
  return y >= ri ? 0 : 2 * Math.sqrt(ri * ri - y * y);
}

/** Versucht, `teile` bei Schrift `fs` in den Kreis mit Radius `r` zu setzen — null, wenn es nicht passt */
function setzen(teile: Stueck[], r: number, fs: number, messen: Messen, kappen: boolean):
  { zeilen: string[]; leer: boolean[]; breiten: number[]; rest: string; wortKappen: boolean; trenn: boolean[] } | null {
  // innen bleibt etwas Luft zum Rand (Kontur, Punkte-Marken)
  const ri = r - Math.max(2, fs * 0.42);
  const lh = fs * ZEILE_EM;
  const leer = messen(' ');
  const strich = messen('-');
  // n Zeilen, mittig: Zeile i reicht von -n/2·lh + i·lh bis +lh
  const breitenVon = (n: number) => Array.from({ length: n }, (_, i) => sehne(ri, -n * lh / 2 + i * lh, -n * lh / 2 + (i + 1) * lh));
  // so viele Zeilen, wie der Kreis hergibt (jede mindestens etwas breiter als ein Zeichen)
  let maxZeilen = 1;
  while (maxZeilen < 12 && breitenVon(maxZeilen + 1).every((b) => b > fs * 2)) maxZeilen += 1;
  for (let n = 1; n <= maxZeilen; n++) {
    const breiten = breitenVon(n);
    const zeilen: string[] = []; const leerVor: boolean[] = []; const trenn: boolean[] = [];
    let i = 0; let passt = true;
    for (let z = 0; z < n && i < teile.length; z++) {
      let zeile = ''; let w = 0; const anfang = i;
      leerVor.push(z > 0 && teile[i].vorLeer);
      while (i < teile.length) {
        const t = teile[i];
        const dazu = (zeile && t.vorLeer ? leer : 0) + messen(t.s);
        // endet die Zeile womöglich hier mitten im Wort, braucht der Strich noch Platz
        if (w + dazu + (teile[i + 1]?.fuge ? strich : 0) > breiten[z] / fs) break;
        zeile += (zeile && t.vorLeer ? ' ' : '') + t.s; w += dazu; i += 1;
      }
      if (!zeile) { passt = false; break; }   // ein Stück passt allein nicht in diese Zeile
      // Endet die Zeile an einer schwachen Silbengrenze („Lie-be"), lieber an einer früheren Wortfuge oder einem
      // Leerzeichen umbrechen — sofern die Zeile dann noch knapp zur Hälfte gefüllt ist
      if (i < teile.length && teile[i].schwach) {
        let ww = 0; let zz = ''; let beste = -1; let besteZeile = '';
        for (let k = anfang; k < i; k++) {
          if (k > anfang && (!teile[k].fuge || !teile[k].schwach) && ww >= (breiten[z] / fs) * 0.45) { beste = k; besteZeile = zz; }
          ww += (zz && teile[k].vorLeer ? leer : 0) + messen(teile[k].s);
          zz += (zz && teile[k].vorLeer ? ' ' : '') + teile[k].s;
        }
        if (beste > 0) { i = beste; zeile = besteZeile; }
        // eine kaum gefüllte Zeile, die mitten in einer Silbenfolge endet („Va-"): lieber kleinere Schrift
        else if (w < (breiten[z] / fs) * 0.45) { passt = false; break; }
      }
      zeilen.push(zeile);
      trenn.push(i < teile.length && !!teile[i].fuge);
    }
    if (passt && i >= teile.length) return { zeilen, leer: leerVor, breiten: breiten.map((b) => b / fs), rest: '', wortKappen: false, trenn };
    if (kappen && n === maxZeilen) {
      // Gekürzt: so viele Zeilen wie möglich, die letzte endet mit „…" an einer Wortgrenze
      const aus: string[] = []; const leer2: boolean[] = []; const trenn2: boolean[] = []; let j = 0;
      for (let z = 0; z < n && j < teile.length; z++) {
        leer2.push(z > 0 && teile[j].vorLeer);
        const grenze = breiten[z] / fs - (z === n - 1 ? messen('…') : 0);
        let zeile = ''; let w = 0;
        while (j < teile.length) {
          const t = teile[j];
          const dazu = (zeile && t.vorLeer ? leer : 0) + messen(t.s);
          if (w + dazu + (z < n - 1 && teile[j + 1]?.fuge ? strich : 0) > grenze) break;
          zeile += (zeile && t.vorLeer ? ' ' : '') + t.s; w += dazu; j += 1;
        }
        if (!zeile) {
          // ein Wort, länger als die ganze Zeile: es steht allein, abgeschnitten vor „…" (der Rest bleibt im Text)
          const k = kuerzen(teile[j].s, grenze, messen);
          aus.push(teile[j].s.slice(0, k));
          return { zeilen: aus, leer: leer2, breiten: breiten.slice(0, aus.length).map((b) => b / fs), rest: teile[j].s.slice(k) + restAb(teile, j + 1), wortKappen: true, trenn: [...trenn2, false] };
        }
        aus.push(zeile);
        // die letzte Zeile endet mit „…", nie mit einem Strich
        trenn2.push(z < n - 1 && j < teile.length && !!teile[j].fuge);
      }
      return { zeilen: aus, leer: leer2, breiten: breiten.slice(0, aus.length).map((b) => b / fs), rest: restAb(teile, j), wortKappen: false, trenn: trenn2 };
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
const restAb = (teile: Stueck[], ab: number): string =>
  teile.slice(ab).map((t) => (t.vorLeer ? ' ' : '') + t.s).join('');

/**
 * Den Text in eine Blase mit Radius `r` setzen. `fsMax`/`fsMin` in Punkten; `messen` liefert die Breite eines Stücks
 * in em. Erst die größte Schrift, die passt; dann (bei `fsMin`) etwas mehr Radius; zuletzt gekürzt mit „…".
 */
export function blasenSatz(text: string, r0: number, opt: { fsMax: number; fsMin: number; messen: Messen; wachsen?: boolean; rMax?: number }): Satz {
  const teile = stuecke(text);
  // M591: nie größer, als die Bühne Platz hat (sonst stünde die Blase über den Rand hinaus und würde angeschnitten)
  const rMax = opt.rMax ?? Infinity;
  const r = Math.min(r0, rMax);
  const { fsMax, fsMin, messen } = opt;
  if (!teile.length) return { zeilen: [], leer: [], breiten: [], fs: fsMin, r, gekuerzt: false, rest: '', wortKappen: false, trenn: [] };
  // Obergrenze auch nach Länge: eine kurze Idee in einer großen Blase soll nicht riesig werden
  const top = Math.max(fsMin, Math.min(fsMax, r * 0.46));
  const radien = opt.wachsen === false ? [r] : [r, ...[r * 1.12, r * 1.24, r * WACHSEN_MAX].filter((x) => x <= rMax)];
  const versuchen = (tt: Stueck[]): Satz | null => {
    for (const rr of radien) {
      const anfang = rr === r ? top : fsMin;   // beim Wachsen nur die kleinste Schrift (sonst wüchse die Blase für große Schrift)
      for (let fs = anfang; fs >= fsMin - 1e-6; fs -= 0.5) {
        const s = setzen(tt, rr, fs, messen, false);
        if (s) return { ...s, fs, r: rr, gekuerzt: false };
      }
    }
    return null;
  };
  const ganz = versuchen(teile);
  if (ganz) return ganz;
  // Ein Wort länger als jede Zeile: weich trennen (an Silbengrenzen) — besser als „Vaterlan…" in einer halb leeren Blase
  // zu lang heißt: auch bei kleinster Schrift breiter als die breiteste Zeile der größtmöglichen Blase
  const tt = getrennt(teile, (wort) => messen(wort) * fsMin > 2 * radien[radien.length - 1] * 0.92);
  const mitTrennung = tt && versuchen(tt);
  if (mitTrennung) return mitTrennung;
  // Passt der Text auch dann nicht: Die Blase bleibt, wie sie ist (größer würde sie nichts zeigen), der Text endet mit
  // „…" — an einer Wortgrenze; nur wenn dort ein einzelnes Wort abgeschnitten würde, mit den getrennten Silben
  const rr = r;
  let s = setzen(teile, rr, fsMin, messen, true);
  if ((!s || s.wortKappen) && tt) s = setzen(tt, rr, fsMin, messen, true) ?? s;
  if (s) return { ...s, fs: fsMin, r: rr, gekuerzt: true };
  // gar keine Zeile (winzige Blase): das erste Wort allein, abgeschnitten
  const breite = Math.max(1, (rr * 1.6) / fsMin);
  const k = kuerzen(teile[0].s, breite - messen('…'), messen);
  return { zeilen: [teile[0].s.slice(0, k)], leer: [false], breiten: [breite], fs: fsMin, r: rr, gekuerzt: true, rest: teile[0].s.slice(k) + restAb(teile, 1), wortKappen: true, trenn: [false] };
}
