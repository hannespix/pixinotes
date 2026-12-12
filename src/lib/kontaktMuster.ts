// M575: Muster und kleine Helfer zum Lesen von Kontaktdaten aus Text — gemeinsam für die Mail-Signatur (M457,
// lib/kontaktAusMail.ts) und die Visitenkarte (M575, lib/visitenkarteText.ts). Ohne Store, ohne DOM: So lässt sich
// der Leser auch in einer Prüfreihe mit esbuild unter Node ausführen.
import { findPhoneNumbersInText } from 'libphonenumber-js';
import type { KontaktTelefon } from '../types';

/** Rechtsformen und Behörden: diese Zeile ist die Firma */
export const FIRMA_RE = /\b(GmbH|gGmbH|AG|KG|KGaA|OHG|GbR|UG|SE|e\.\s?V\.|eG|mbH|Co\.|Ltd\.?|Limited|LLC|LLP|Inc\.?|Corp\.?|Corporation|plc|S\.A\.|S\.à\s?r\.l\.|B\.V\.|N\.V\.|Sàrl|Stiftung|Verband|Verein|Amt|Behörde|Ministerium|Regierungspräsidium|Landratsamt|Landesamt|Stadtverwaltung|Gemeinde|Universität|Hochschule|University|College|Kanzlei|Praxis|Klinik|Klinikum|Bank|Sparkasse|Versicherung|Holding|Group|Gruppe)\b/;
/** Bezeichnungen vor Rufnummern → Art auf der Kontakt-Karte (M575: auch „Fon", „Mob.", „Cell", „Tel.-Nr.") */
export const TEL_ART: Array<[RegExp, string]> = [
  [/^(mobil|mobile|handy|cell|cellphone|mob|m)\b\.?/i, 'Mobil'],
  [/^(fax|telefax|f)\b\.?/i, 'Fax'],
  [/^(tel|telefon|fon|phone|ph|t|direkt|direct|durchwahl|office|büro|zentrale|switchboard|p)\b\.?/i, 'Dienstlich'],
];
export const MAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
export const WEB_RE = /\b(?:https?:\/\/[^\s<>"'|]+|www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s<>"'|]*)?)/i;
/** PLZ + Ort: Deutschland (5 Ziffern), Österreich und Schweiz (4 Ziffern), mit oder ohne Länderkürzel */
export const PLZ_ORT_RE = /^(?:(?:D|DE|A|AT|CH)\s?-\s?)?\d{4,5}\s+\p{Lu}[\p{L} .'()/-]+$/u;
export const LAND_RE = /^(deutschland|germany|österreich|oesterreich|austria|schweiz|switzerland|suisse|svizzera)$/i;
export const STRASSE_RE = /(stra(ß|ss)e|str\.|weg|platz|allee|gasse|ring|damm|ufer|markt|steig|pfad|chaussee|postfach|p\.?\s?o\.?\s?box|street|road|avenue|lane)\b|\d+\s?[a-z]?$/i;

export const kurz = (s: string): string => s.replace(/\s+/g, ' ').trim();
export const ziffern = (s: string): string => s.replace(/\D/g, '');
export const nameNormal = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zß ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Sieht die Zeile wie ein Personenname aus? 2–4 Wörter mit großen Anfangsbuchstaben, keine Ziffern */
export const istName = (z: string): boolean => {
  const w = z.replace(/^(dr\.|prof\.|dipl\.-?\S*|mag\.|ing\.)\s*/gi, '').split(/\s+/).filter(Boolean);
  return w.length >= 2 && w.length <= 4 && !/\d|@/.test(z) && w.every((x) => /^\p{Lu}[\p{L}'.-]*$/u.test(x));
};

/** Rufnummern einer Zeile samt Art (aus der Bezeichnung davor) */
export function rufnummern(teil: string): KontaktTelefon[] {
  const label = /^([\p{L}.]+)\s*[:.]?\s*/u.exec(teil);
  const art = label ? TEL_ART.find(([re]) => re.test(label[1]))?.[1] : undefined;
  const aus: KontaktTelefon[] = [];
  try {
    for (const p of findPhoneNumbersInText(teil, 'DE')) {
      const nummer = kurz(teil.slice(p.startsAt, p.endsAt));
      if (ziffern(nummer).length < 6) continue;
      aus.push({ nummer, ...(art ? { art } : {}) });
    }
  } catch { /* Erkennung ist Komfort */ }
  // Eine benannte Nummer, die libphonenumber nicht nimmt (Durchwahl mit Bindestrich, Fax-Kurzform) – Ziffernmuster
  if (!aus.length && art) {
    const m = /\+?\(?\d[\d\s()/.-]{5,}\d/.exec(teil.slice(label![0].length));
    if (m && ziffern(m[0]).length >= 6) aus.push({ nummer: kurz(m[0]), art });
  }
  return aus;
}
