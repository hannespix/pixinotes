// M575: Kontaktdaten aus dem erkannten Text einer Visitenkarte lesen — ohne KI, ohne DOM, ohne Store.
//
// Eine Visitenkarte ist keine Mail-Signatur: kurze Zeilen, kaum Satzzeichen, Kürzel vor den Nummern („T", „M", „F",
// „E", „W"), die Firma oft groß oben (Logo-Schrift), der Name meist die größte Schrift im Text, die Funktion direkt
// darunter. Die Texterkennung liefert je Zeile ihre Höhe (lib/ocrEngine.ts `erkenneZeilen`) — damit lässt sich der
// Name von einer gleich gebauten Firmenzeile („Nordlicht Design") unterscheiden. Zweite starke Spur: Name und Firma
// stehen fast immer noch einmal in der E-Mail-Adresse („anna.berg@nordlicht-design.de").
//
// Leitlinie: lieber eine Zeile in die Notiz als in das falsche Feld. Was sich nicht sicher zuordnen lässt oder was
// die Erkennung nur unsicher gelesen hat, kommt in `unsicher` (die Karte legt es in die Notiz bzw. schlägt es vor).
// Muster und Rufnummern-Leser teilt sich diese Datei mit der Mail-Signatur (lib/kontaktMuster.ts).
import type { KontaktData, KontaktTelefon } from '../types';
import { FIRMA_RE, LAND_RE, MAIL_RE, PLZ_ORT_RE, STRASSE_RE, WEB_RE, kurz, nameNormal, rufnummern, ziffern } from './kontaktMuster';

/** Eine erkannte Zeile: Text, Schrifthöhe (Pixel), Lage und Sicherheit der Erkennung (0–100) */
export interface VkZeile { text: string; hoehe?: number; y?: number; x?: number; conf?: number }
export interface VkGelesen {
  felder: Partial<KontaktData>;
  /** Zeilen, die sich keinem Feld sicher zuordnen ließen — gehören in die Notiz, nicht in ein falsches Feld */
  unsicher: string[];
}

/** Funktionen und Rollen (deutsch und englisch) — eine Zeile damit ist eher Funktion als Name oder Firma */
const BERUF_RE = /\b(leiter(in)?|leitung|gesch(ä|ae)ftsf(ü|ue)hr\w*|inhaber(in)?|vorstand|vorsitzende[r]?|direktor(in)?|manager(in)?|referent(in)?|sachbearbeiter(in)?|berater(in)?|ingenieur(in)?|architekt(in)?|rechtsanw(a|ä)lt(in)?|steuerberater(in)?|notar(in)?|assistent(in)?|sekret(ä|ae)r(in)?|koordinator(in)?|projekt\w*|vertrieb\w*|verkauf|einkauf|marketing|personal\w*|buchhaltung|controlling|entwickler(in)?|designer(in)?|grafiker(in)?|redakteur(in)?|journalist(in)?|fotograf(in)?|meister(in)?|techniker(in)?|kauffrau|kaufmann|fachwirt\w*|b(ü|ue)rgermeister(in)?|dezernent(in)?|amtsleiter\w*|abteilungsleiter\w*|teamleiter\w*|gruppenleiter\w*|mitarbeiter(in)?|ansprechpartner(in)?|professor(in)?|dozent(in)?|lehrer(in)?|(zahn)?(arzt|(ä|ae)rztin)|therapeut(in)?|physiotherapeut(in)?|heilpraktiker(in)?|gärtner(in)?|landschaftsarchitekt(in)?|head\s+of|chief|ceo|cfo|cto|coo|cmo|founder|co-?founder|owner|director|engineer|developer|consultant|officer|president|vp|lead|specialist|coordinator|assistant|sales|purchasing|procurement|account|executive|analyst|advisor|attorney|lawyer|designer|architect)\b/i;
/** Abteilungen: gehören zur Funktion („Leiterin Einkauf"), nicht zur Firma */
const ABTEILUNG_RE = /\b(abteilung|referat|fachbereich|bereich|dezernat|stabsstelle|department|dept\.?|division)\b/i;
/** Titel vor dem Namen */
const TITEL_RE = /^((dr|prof|dipl|mag|ing|b\.?\s?sc|m\.?\s?sc|mba|ll\.?\s?m)\.?(-[\p{L}.]+)?\s+)+/iu;
/** Kleine Namensteile („von", „van der", „de") — dürfen klein geschrieben sein */
const PARTIKEL = new Set(['von', 'van', 'der', 'den', 'de', 'zu', 'zum', 'zur', 'di', 'da', 'del', 'la', 'le', 'du', 'dos', 'ten', 'ter', 'und']);
/** Häufige Vornamen (deutsch und international) — eine Zeile, die mit einem davon beginnt, ist sehr wahrscheinlich der Name.
 *  Kein Muss: Ein seltener Vorname wird über Wortbild, Schriftgröße und E-Mail-Adresse trotzdem erkannt. */
export const VORNAMEN = new Set(('anna maria emma mia hannah hanna lena lea leah sophie sofia sophia marie laura julia lisa sarah sara katharina '
  + 'christina kristina claudia sabine susanne petra andrea stefanie stephanie nicole melanie jessica jennifer nina carina karin karina '
  + 'monika barbara ursula renate helga gabriele birgit martina heike silke anke anja tanja sandra simone daniela manuela kerstin '
  + 'christine angelika elke ute ulrike eva clara klara mira charlotte johanna paula luisa louisa ella emilia amelie greta frieda '
  + 'ida alina jana janina lara selina vanessa franziska theresa teresa veronika victoria viktoria antonia carla carolin caroline '
  + 'helene jasmin jule judith kathrin katrin lina marion mareike miriam nadine natalie nathalie pia ronja rebecca rebekka svenja '
  + 'verena yvonne inga ina irina olga elena anastasia ayse fatma zeynep elif '
  + 'peter thomas michael andreas stefan stephan markus marcus martin frank klaus jürgen juergen uwe wolfgang dieter hans '
  + 'christian christoph matthias tobias sebastian alexander daniel david jan jonas lukas lucas leon finn felix paul max maximilian '
  + 'moritz niklas nils noah elias ben benjamin tim timo tom florian philipp phillip simon fabian julian johannes jakob jacob '
  + 'kai lars sven torsten thorsten jens dirk ralf rolf bernd holger volker karl carl heinz horst günter guenter gerhard manfred '
  + 'werner walter helmut josef joseph georg robert richard rainer reinhard norbert hubert herbert harald oliver patrick dominik '
  + 'marco mario marc mark kevin dennis sascha marcel rene rené matthäus mathias benedikt valentin vincent anton emil oskar oscar '
  + 'theo theodor konstantin leonard leopold adrian aaron erik eric henrik hendrik henry heinrich friedrich fritz ludwig otto '
  + 'mehmet mustafa ali ahmet ahmed hasan hassan ibrahim yusuf murat emre can deniz '
  + 'john james william george charles thomas edward mary elizabeth jane emily olivia ava isabella grace chloe '
  + 'pierre jean luc marc louis lucie camille giulia giuseppe marco luca francesca alessandro lorenzo pablo carlos javier lucia').split(' '));
/** Bezeichnungen, die allein auf einer Zeile stehen (Kürzel ohne Wert) */
const NUR_LABEL_RE = /^(e-?mail|mail|web|internet|www|tel\.?|telefon|fon|fax|mobil|mobile|phone|t|m|f|e|w|p)\s*[:.]?$/i;
/** Kürzel vor einem Wert mitten in einer Zeile: dort beginnt eine neue Angabe („T 0761 1 F 0761 2") */
const LABEL_TRENNER = /\s+(?=(?:T|M|F|P|Tel\.?|Telefon|Fon|Fax|Telefax|Mobil|Mob\.?|Mobile|Handy|Phone|Cell|Direkt|Zentrale)\s*[:.]?\s*(?:\+|\(?0)\d)|\s+(?=(?:E|E-?Mail|Mail|W|Web|Internet)\s*[:.]\s*\S)|\s+(?=(?:E|E-?Mail|Mail)\s+[\w.+-]+@)|\s+(?=(?:W|Web|Internet)\s+(?:www\.|https?:))/g;

/** Von der Texterkennung oft verlesene Ziffern in Rufnummern (O → 0, l/I/| → 1) */
function ziffernRichten(t: string): string {
  return t
    .replace(/(?<=[\d\s+()/.-])[Oo](?=[\d\s()/.-]|$)/g, '0')
    .replace(/(?<=[\d\s+()/.-])[lI|](?=[\d\s()/.-]|$)/g, '1')
    .replace(/[–—]/g, '-');
}

/** Zeile säubern: Rauschen vorn und hinten (Symbole der Karte), Leerzeichen um „@" und in „www . beispiel . de" */
export function zeileSaeubern(roh: string): string {
  let t = roh.normalize('NFC').replace(/[​-‏‪-‮⁦-⁩]/g, '');
  t = t.replace(/\s*[([]\s*at\s*[)\]]\s*/gi, '@').replace(/\s*@\s*/g, '@');
  t = t.replace(/\b(www)\s*\.\s*/gi, '$1.').replace(/(?<=[a-z0-9-])\s*\.\s*(?=(de|com|org|net|eu|at|ch|info|io|biz|gov|edu|bund|fr|it|nl|uk)\b)/gi, '.');
  // Rauschen vorn: einzelne Symbole und Striche, wie sie Icons (Telefon, Brief, Globus) hinterlassen
  t = t.replace(/^(?:[^\p{L}\d+(@]+|\b[\p{L}]\b(?=\s+[^\p{L}\d\s+(]))+/u, '');
  t = t.replace(/[^\p{L}\d).»"'/]+$/u, '');
  return kurz(t);
}

/** Großbuchstaben-Zeilen („ANNA BERG") als Namen lesbar schreiben („Anna Berg"); gemischte bleiben */
export function nameSchreibweise(n: string): string {
  if (n !== n.toUpperCase() || !/\p{Lu}{2}/u.test(n)) return n;
  return n.toLowerCase().replace(/(^|[\s\-'])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(Von|Van|Der|Den|De|Zu|Zum|Zur)\b(?=\s)/g, (w) => w.toLowerCase());
}

/** Wie ein Personenname: 2–4 Wörter, groß beginnend (Partikel klein erlaubt), keine Ziffern, kein „@" */
export function wieName(z: string): boolean {
  if (/\d|@|[:;!?&+=]/.test(z) || z.length > 48) return false;
  const w = z.replace(TITEL_RE, '').split(/\s+/).filter(Boolean);
  if (w.length < 2 || w.length > 4) return false;
  const gross = w.filter((x) => /^\p{Lu}[\p{L}'’.-]*$/u.test(x));
  return gross.length >= 2 && w.every((x) => /^\p{Lu}[\p{L}'’.-]*$/u.test(x) || PARTIKEL.has(x.toLowerCase()));
}

/** Wörter eines Textes zum Vergleich (klein, Umlaute ausgeschrieben, ohne Akzente) */
function worte(s: string): string[] {
  return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter((x) => x.length >= 2);
}

interface Teil { text: string; hoehe: number; conf: number; zeile: number; nr: number; x?: number }

/** Eine Zeile in Angaben zerlegen: Trenner (|, ·, •, große Lücken) und Kürzel mitten in der Zeile */
function zerlegen(z: string): string[] {
  return z.split(/\s*[|¦·•]\s*|\s+[-–—]\s+|\s{3,}|\t+/)
    .flatMap((t) => t.split(LABEL_TRENNER))
    .map((t) => kurz(t))
    .filter((t) => t && (t.match(/[\p{L}\d]/gu) ?? []).length >= 2);
}

/** Bezeichnung vorn wegnehmen („E-Mail: …", „W …") */
const ohneLabel = (t: string): string => t.replace(/^(e-?mail|mail|e|web|internet|w|homepage|site)\s*[:.]?\s+/i, '');

/** Deutsche Mobilfunknummern (015x/016x/017x, auch international) — ohne Kürzel davor gilt die Art „Mobil" */
const istMobil = (n: string): boolean => {
  let d = ziffern(n);
  if (n.trim().startsWith('+') || d.startsWith('00')) {
    d = d.replace(/^00/, '');
    if (!d.startsWith('49')) return false;
    d = d.slice(2).replace(/^0/, '');
  } else if (d.startsWith('0')) d = d.slice(1);
  else return false;
  return /^1[5-7]\d/.test(d);
};

/**
 * Kontaktdaten aus den Zeilen einer Visitenkarte (Vorderseite zuerst, dann Rückseite). Rückgabe ist noch ungeprüft —
 * sie läuft danach durch `kontaktVonAussen` (lib/sicher.ts), wie alles, was von außen kommt.
 */
export function visitenkarteLesen(zeilen0: VkZeile[], opt: { notiz?: boolean } = {}): VkGelesen {
  // M577: Text aus einer Notiz ist keine Visitenkarte — dazwischen steht Fließtext, und deutsche Hauptwörter sehen
  // wie Namen aus („Neue Kunden"). Dort zählt ein Name nur mit Beleg (bekannter Vorname oder Spur in der E-Mail),
  // Funktion und Firma nur nahe beim Namen, und Zeilen ohne eigenes Merkmal werden nicht geraten.
  const notiz = !!opt.notiz;
  const zeilen = zeilen0.map((z) => ({ ...z, text: zeileSaeubern(String(z.text ?? '')) })).filter((z) => (z.text.match(/[\p{L}\d]/gu) ?? []).length >= 2);
  const teile: Teil[] = [];
  zeilen.forEach((z, zi) => {
    for (const t of zerlegen(z.text)) teile.push({ text: t, hoehe: z.hoehe ?? 0, conf: z.conf ?? 90, zeile: zi, nr: teile.length, x: z.x });
  });
  const vergeben = new Set<number>();
  /** Nächster Teil davor/danach (höchstens sechs weit), der die Bedingung erfüllt und in derselben Spalte steht */
  const gleicheSpalte = (i: number, richtung: 1 | -1, passt: (t: Teil) => boolean): number => {
    for (let j = i + richtung, n = 0; j >= 0 && j < teile.length && n < 6; j += richtung, n += 1) {
      const a = teile[i]; const b = teile[j];
      if (vergeben.has(j)) continue;
      const spalte = a.x === undefined || b.x === undefined || Math.abs(a.x - b.x) < Math.max(a.hoehe, b.hoehe, 10) * 2.5;
      if (spalte && (b.zeile !== a.zeile || Math.abs(j - i) === 1) && passt(b)) return j;
    }
    return -1;
  };
  const straesseVor = (i: number): number => gleicheSpalte(i, -1, (t) => STRASSE_RE.test(t.text) && !t.text.includes('@') && !rufnummern(t.text).length && !/^(tel|fon|fax|mobil|phone|mobile|e-?mail|t|m|f|e|w)\b/i.test(t.text));

  // 1. Anschrift: PLZ + Ort, davor die Straße (eigener Teil, oder im selben Teil durch Komma bzw. Lücke), danach das Land
  let adresse = '';
  for (let i = 0; i < teile.length && !adresse; i += 1) {
    const t = teile[i].text.replace(/^(adresse|anschrift|address)\s*[:.]?\s*/i, '');
    const stuecke = t.split(/\s*,\s*/);
    let j = stuecke.findIndex((s) => PLZ_ORT_RE.test(s));
    const z: string[] = [];
    if (j < 0) {
      // „Hauptstraße 5 79098 Freiburg" in einem Stück
      const m = /^(.*?\S)\s+((?:(?:D|DE|A|AT|CH)\s?-\s?)?\d{4,5}\s+\p{Lu}[\p{L} .'()/-]+)$/u.exec(t);
      if (!m || !STRASSE_RE.test(m[1]) || !PLZ_ORT_RE.test(m[2])) continue;
      z.push(m[1], m[2]); j = 0;
    } else {
      if (j > 0) z.push(stuecke.slice(0, j).join(', '));
      else {
        // Die Straße steht davor — auf einer zweispaltigen Karte nicht im Teil direkt davor, sondern in derselben Spalte
        const s = straesseVor(i);
        if (s >= 0) { z.push(teile[s].text); vergeben.add(s); }
      }
      z.push(stuecke[j]);
    }
    const rest = stuecke.slice(j + 1).join(', ');
    if (rest && LAND_RE.test(rest)) z.push(rest);
    else {
      const l = gleicheSpalte(i, 1, (t) => LAND_RE.test(t.text));
      if (l >= 0) { z.push(teile[l].text); vergeben.add(l); }
    }
    vergeben.add(i);
    adresse = z.join('\n');
  }

  // 2. E-Mail, Webseite, Rufnummern
  const emails: string[] = [];
  let web = '';
  const telefone: KontaktTelefon[] = [];
  teile.forEach((tl, i) => {
    if (vergeben.has(i)) return;
    const t = tl.text;
    let treffer = false;
    for (const m0 of t.match(MAIL_RE) ?? []) {
      const m = m0.replace(/[.,;:]+$/, '');
      if (!emails.some((e) => e.toLowerCase() === m.toLowerCase())) emails.push(m);
      treffer = true;
    }
    const ohneMail = ohneLabel(t.replace(MAIL_RE, ' ')).trim();
    const w = WEB_RE.exec(ohneMail);
    if (w) { if (!web) web = w[0].replace(/[.,;:)]+$/, ''); treffer = true; }
    else if (/^[a-z0-9][a-z0-9-]*(\.[a-z0-9-]+)*\.(de|com|org|net|eu|at|ch|info|io|biz)(\/\S*)?$/i.test(ohneMail)) {
      if (!web) web = ohneMail.toLowerCase(); treffer = true;
    }
    const nummernText = ziffernRichten(ohneMail.replace(WEB_RE, ' ')).trim();
    if (/\d{3}/.test(nummernText)) {
      for (const r of rufnummern(nummernText)) {
        if (telefone.some((x) => ziffern(x.nummer) === ziffern(r.nummer))) continue;
        telefone.push(r.art ? r : { ...r, ...(istMobil(r.nummer) ? { art: 'Mobil' } : {}) });
        treffer = true;
      }
    }
    if (treffer) vergeben.add(i);
  });

  // 3. Übrige Textteile: Name, Funktion, Firma
  const lokal = new Set(emails.flatMap((m) => worte(m.split('@')[0])));
  const domains = new Set([...emails.map((m) => m.split('@')[1] ?? ''), web.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]]
    .flatMap((d) => worte(d.replace(/\.[a-z]{2,6}$/i, ''))).filter((x) => x.length >= 3 && !['www', 'mail', 'info', 'kontakt', 'office'].includes(x)));
  const rest = teile.filter((t, i) => !vergeben.has(i) && !NUR_LABEL_RE.test(t.text) && t.text.length <= 90);
  const hoehen = rest.map((t) => t.hoehe).filter((h) => h > 0).sort((a, b) => a - b);
  const mitte = hoehen.length ? hoehen[Math.floor(hoehen.length / 2)] : 0;
  const rel = (t: Teil) => (mitte && t.hoehe ? t.hoehe / mitte : 1);
  const istFirmaArt = (t: string) => FIRMA_RE.test(t) || /\s&\s|\bund\s+partner\b/i.test(t);
  const domainTreffer = (t: string) => worte(t).some((w) => domains.has(w) || [...domains].some((d) => d.length >= 5 && (d.includes(w) && w.length >= 4)));
  const lokalTreffer = (t: string) => worte(t.replace(TITEL_RE, '')).filter((w) => lokal.has(w)).length;

  // Name: die Zeile, die am meisten nach Person aussieht — Wortbild, Spur in der E-Mail-Adresse, Schriftgröße
  let name: Teil | undefined;
  let bester = notiz ? 5 : 2.5;
  for (const t of rest) {
    if (!wieName(t.text)) continue;
    const vorname = VORNAMEN.has(worte(t.text.replace(TITEL_RE, ''))[0] ?? '');
    let s = 3 + 2.5 * lokalTreffer(t.text) + (vorname ? 2.5 : 0) + (rel(t) >= 1.15 ? 1.5 : 0) + (rel(t) >= 1.5 ? 0.5 : 0);
    if (istFirmaArt(t.text)) s -= 5;
    if (BERUF_RE.test(t.text) || ABTEILUNG_RE.test(t.text)) s -= 3;
    if (domainTreffer(t.text) && !lokalTreffer(t.text) && !vorname) s -= 2.5;
    if (t.conf < 50) s -= 1.5;
    if (s > bester) { bester = s; name = t; }
  }
  const benutzt = new Set<Teil>(name ? [name] : []);

  // Funktion: Zeilen mit einer Rolle oder Abteilung — die beim Namen zuerst; zwei (zweisprachige Karte) werden verbunden
  const nachbarn = (t: Teil) => (name ? Math.abs(t.nr - name.nr) : 99);
  const berufe = rest.filter((t) => !benutzt.has(t) && !istFirmaArt(t.text) && (BERUF_RE.test(t.text) || ABTEILUNG_RE.test(t.text)) && !/\d{3}/.test(t.text) && t.conf >= 45
    && (!notiz || ((!name || nachbarn(t) <= 2) && t.text.length <= 60 && !/[.!?]$/.test(t.text))))
    // eine Rolle („Sachbearbeiter") geht der Abteilung („Fachbereich Bauen") vor
    .sort((a, b) => Number(!BERUF_RE.test(a.text)) - Number(!BERUF_RE.test(b.text)) || nachbarn(a) - nachbarn(b) || a.nr - b.nr);
  // die zweite Rollen-Zeile nur, wenn sie direkt an der ersten steht (zweisprachig: „Leiter Vertrieb" / „Head of Sales")
  let funktionTeile = berufe.slice(0, 1);
  const zweite = berufe.slice(1).find((t) => Math.abs(t.nr - berufe[0].nr) === 1 && (!name || Math.abs(t.nr - name.nr) <= 3)
    && BERUF_RE.test(t.text) === BERUF_RE.test(berufe[0].text));
  if (zweite) funktionTeile = [berufe[0], zweite].sort((a, b) => a.nr - b.nr);
  // Ohne Rollen-Wort: die Zeile direkt unter dem Namen, wenn sie klein, kurz und keine Firma ist
  if (!funktionTeile.length && name && !notiz) {
    const unter = rest.find((t) => t.nr === name!.nr + 1);
    if (unter && !istFirmaArt(unter.text) && !domainTreffer(unter.text) && !wieName(unter.text) && rel(unter) <= 1.05 && unter.text.length <= 60 && !/\d/.test(unter.text) && unter.conf >= 60) funktionTeile = [unter];
  }
  for (const t of funktionTeile) benutzt.add(t);
  const funktion = funktionTeile.map((t) => t.text).join(' / ');

  // Firma: Rechtsform oder Behörde, sonst die Spur in Domain/Webseite, sonst die größte übrige Schrift
  const firmaKand = rest.filter((t) => !benutzt.has(t) && /\p{L}{2}/u.test(t.text) && t.conf >= 45
    && (!notiz || ((!name || nachbarn(t) <= 3) && t.text.length <= 70 && !/[!?]$/.test(t.text))));
  const firmaWert = (t: Teil) => (istFirmaArt(t.text) ? 6 : 0) + (domainTreffer(t.text) ? 4 : 0) + (rel(t) >= 1.15 ? 1.5 : 0) + (rel(t) >= 1.6 ? 1 : 0) - t.nr * 0.05;
  const firmaSortiert = [...firmaKand].sort((a, b) => firmaWert(b) - firmaWert(a));
  let firmaTeil: Teil | undefined = firmaSortiert[0] && firmaWert(firmaSortiert[0]) >= 1.3 ? firmaSortiert[0] : undefined;
  // Nur eine einzige Zeile übrig, und sie steht über dem Namen (Logo-Schrift): Firma
  if (!firmaTeil && !notiz && name && firmaKand.length === 1 && firmaKand[0].nr < name.nr && !/\d/.test(firmaKand[0].text)) firmaTeil = firmaKand[0];
  let firma = '';
  if (firmaTeil) {
    benutzt.add(firmaTeil);
    firma = firmaTeil.text;
    // Zweite Firmenzeile direkt darunter, wenn sie zur Firma gehört („Stadtwerke Beispiel" + „GmbH")
    const dazu = rest.find((t) => t.nr === firmaTeil!.nr + 1 && !benutzt.has(t) && /^(gmbh|ag|kg|mbh|e\.\s?v\.|gbr|ug|se|ltd\.?|inc\.?|& co\.? kg)$/i.test(t.text));
    if (dazu) { benutzt.add(dazu); firma = `${firma} ${dazu.text}`; }
    // Erste Firmenzeile direkt darüber, gleich groß gesetzt („Bergquell" + „Getränke AG" im Logo-Feld)
    const ft = firmaTeil;
    // direkt davor oder — bei zweispaltigen Karten — die nächste Zeile darüber in derselben Spalte
    const davor = [...rest].reverse().find((t) => t.nr < ft.nr && t.nr >= ft.nr - 3 && !benutzt.has(t)
      && (t.nr === ft.nr - 1 || (t.x !== undefined && ft.x !== undefined && Math.abs(t.x - ft.x) < ft.hoehe * 2.5 && t.zeile !== ft.zeile)));
    if (davor && worte(firma).length <= 3 && worte(davor.text).length <= 3 && !/\d|@/.test(davor.text) && !wieName(davor.text)
      && !BERUF_RE.test(davor.text) && ft.hoehe && davor.hoehe && Math.abs(davor.hoehe - ft.hoehe) <= ft.hoehe * 0.2
      && !rufnummern(davor.text).length && !/www\.|https?:|\.[a-z]{2,4}\b/i.test(davor.text)) {
      benutzt.add(davor); firma = `${davor.text} ${firma}`;
    }
  }

  // Alles andere (Leitspruch, Öffnungszeiten, unsicher Gelesenes) → Notiz statt falsches Feld
  const unsicher = rest.filter((t) => !benutzt.has(t) && (t.text.match(/\p{L}/gu) ?? []).length >= 3).map((t) => t.text);

  const nameText = name ? nameSchreibweise(name.text) : '';
  return {
    felder: {
      ...(nameText ? { name: nameText } : {}),
      ...(funktion ? { funktion } : {}),
      ...(firma ? { firma } : {}),
      ...(telefone.length ? { telefone } : {}),
      ...(emails.length ? { emails } : {}),
      ...(adresse ? { adresse } : {}),
      ...(web ? { web } : {}),
    },
    unsicher: [...new Set(unsicher)].slice(0, 8),
  };
}

/** Name zum Vergleichen (Anreden/Titel, Groß-/Kleinschreibung, Umlaute egal) */
const vergleich = (s: string): string => nameNormal(s.replace(TITEL_RE, ''));

export interface VkVorschlag { feld: 'name' | 'funktion' | 'firma' | 'adresse' | 'web' | 'notiz' | 'telefone' | 'emails'; alt: string; neu: string; patch: Partial<KontaktData> }


/**
 * Gelesenes mit dem vorhandenen Kontakt zusammenführen — NICHTS stillschweigend überschreiben:
 * leere Felder werden gefüllt (`patch`), wo schon etwas anderes steht, entsteht ein Vorschlag. Neue Rufnummern und
 * E-Mails kommen in eine leere Liste direkt, zu einer vorhandenen nur als Vorschlag „dazunehmen". Unsicheres geht in
 * eine leere Notiz bzw. als Vorschlag ans Ende einer vorhandenen.
 */
export function vkZusammenfuehren(alt: KontaktData, neu: Partial<KontaktData>, unsicher: string[]): { patch: Partial<KontaktData>; gefuellt: VkVorschlag['feld'][]; vorschlaege: VkVorschlag[] } {
  const patch: Partial<KontaktData> = {};
  const gefuellt: VkVorschlag['feld'][] = [];
  const vorschlaege: VkVorschlag[] = [];
  for (const f of ['name', 'funktion', 'firma', 'adresse', 'web'] as const) {
    const w = typeof neu[f] === 'string' ? (neu[f] as string).trim() : '';
    if (!w) continue;
    const a = (alt[f] ?? '').trim();
    if (!a) { patch[f] = w; gefuellt.push(f); continue; }
    const gleich = f === 'name' ? vergleich(a) === vergleich(w)
      : f === 'web' ? a.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase() === w.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase()
        : kurz(a).toLowerCase() === kurz(w).toLowerCase();
    if (!gleich) vorschlaege.push({ feld: f, alt: a, neu: w, patch: { [f]: w } });
  }
  const altTel = alt.telefone.filter((t) => t.nummer.trim());
  const neuTel = (neu.telefone ?? []).filter((t) => !altTel.some((x) => ziffern(x.nummer) === ziffern(t.nummer)));
  if (neuTel.length) {
    if (!altTel.length) { patch.telefone = neuTel; gefuellt.push('telefone'); }
    else vorschlaege.push({ feld: 'telefone', alt: altTel.map((t) => t.nummer).join(', '), neu: neuTel.map((t) => `${t.nummer}${t.art ? ` (${t.art})` : ''}`).join(', '), patch: { telefone: [...altTel, ...neuTel] } });
  }
  const altMail = alt.emails.filter((m) => m.trim());
  const neuMail = (neu.emails ?? []).filter((m) => !altMail.some((x) => x.trim().toLowerCase() === m.trim().toLowerCase()));
  if (neuMail.length) {
    if (!altMail.length) { patch.emails = neuMail; gefuellt.push('emails'); }
    else vorschlaege.push({ feld: 'emails', alt: altMail.join(', '), neu: neuMail.join(', '), patch: { emails: [...altMail, ...neuMail] } });
  }
  const notizAlt = (alt.notiz ?? '').trim();
  const fehlend = unsicher.filter((z) => !notizAlt.toLowerCase().includes(z.toLowerCase()));
  if (fehlend.length) {
    const text = fehlend.join('\n');
    if (!notizAlt) { patch.notiz = text; gefuellt.push('notiz'); }
    else vorschlaege.push({ feld: 'notiz', alt: notizAlt, neu: text, patch: { notiz: `${notizAlt}\n${text}` } });
  }
  return { patch, gefuellt, vorschlaege };
}
