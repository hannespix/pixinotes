// M581: Boards, die zu groß für den Konto-Abgleich sind.
//
// Das PixiNotes-Konto legt jedes Board als eine Zeile `board-<id>.json` ab; die Tabelle nimmt höchstens 6 MiB Zeichen
// je Zeile (supabase/migrations/20261106120000_konto_dateien.sql, Bedingung `konto_dateien_groesse`). `konto_schreiben`
// schreibt alle geänderten Boards eines Zugs in EINER Transaktion: Ein einziges zu großes Board ließ bis M581 den ganzen
// Abgleich scheitern („Schreiben fehlgeschlagen (HTTP 400)"), auch die Änderungen auf allen anderen Boards blieben auf
// dem Gerät. Die Speicherbremse (M576) hält Bilder beim Einbetten unter 5 Mio. Zeichen je Board, über Abgleich,
// Sicherung und Import kommt ein Board aber trotzdem darüber.
//
// Seit M581 lässt der Abgleich (lib/kontoSync.ts) ein solches Board beim Hochladen aus — es bleibt vollständig auf
// diesem Gerät, im Konto bleibt seine letzte Fassung — und meldet es hier. Ein Band am Board (components/Dauerbaender.tsx)
// sagt es dem Nutzer. Das Modul ist klein und ohne den Abgleich, damit das Band ihn nicht in den Start zieht (M459).

/** So viele Zeichen nimmt die Tabelle des Kontos je Board-Zeile (6 MiB) */
export const KONTO_ZEILE_MAX = 6 * 1024 * 1024;

export interface ZuGross {
  /** Länge des Boards, wie es reisen würde (Zeichen, mit allen Bildern) */
  zeichen: number;
  /** Liegt im Konto schon eine ältere Fassung (true) oder ist das Board dort noch gar nicht (false)? */
  imKonto: boolean;
}

export const ZU_GROSS_EREIGNIS = 'pixinotes:board-zu-gross';
let stand: Record<string, ZuGross> = {};

/** Die zuletzt beim Abgleich ausgelassenen Boards (Kennung → Größe) */
export const zuGrossStand = (): Readonly<Record<string, ZuGross>> => stand;

/** Nach jedem Schreibversuch: Welche Boards blieben diesmal zurück? Meldet nur, wenn sich etwas geändert hat */
export function zuGrossSetzen(neu: Record<string, ZuGross>): void {
  const a = Object.keys(stand); const b = Object.keys(neu);
  if (a.length === b.length && b.every((id) => stand[id]?.zeichen === neu[id].zeichen && stand[id]?.imKonto === neu[id].imKonto)) return;
  stand = neu;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ZU_GROSS_EREIGNIS, { detail: neu }));
}

/** „7,2 MB" — gezählt in MiB wie die Grenze (6 MiB = „6 MB") */
export function mbText(zeichen: number): string {
  return `${(zeichen / (1024 * 1024)).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}
