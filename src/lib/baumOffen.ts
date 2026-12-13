// M584: Welche Boards im Navigationsbaum ihre Karten zeigen — eine Einstellung dieses Geräts.
//
// Bis M583 klappte jedes Board, das man öffnete, im Baum seine Karten auf und blieb offen: nach ein paar
// Wechseln standen links mehrere Listen mit 20, 45 Karten untereinander. Jetzt sind die Karten zu, bis man
// den Pfeil an der Board-Zeile drückt — und was man aufgeklappt hat, bleibt offen, auch nach dem Neuladen.
//
// Bewusst nicht im Board-Stand und nicht im Abgleich: Wie die Seitenleiste aussieht, ist Sache des Geräts,
// nicht des Boards. Ein anderes Gerät (oder ein Kollege im selben Board) bekommt davon nichts mit.

const KEY = 'pixinotes-baum-offen';
/** Höchstens so viele Boards merken — ältere Einträge (gelöschte Boards) fallen vorn heraus */
const MAX = 200;

/** Die aufgeklappten Boards dieses Geräts */
export function baumOffenLesen(): Set<string> {
  try {
    const roh = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(roh) ? roh.filter((x): x is string => typeof x === 'string') : []);
  } catch { return new Set(); }
}

/** Merken, was aufgeklappt ist; `gibtEs` lässt Boards weg, die es nicht mehr gibt */
export function baumOffenSchreiben(offen: Set<string>, gibtEs?: (id: string) => boolean): void {
  const liste = [...offen].filter((id) => !gibtEs || gibtEs(id)).slice(-MAX);
  try { localStorage.setItem(KEY, JSON.stringify(liste)); } catch { /* privates Fenster: gilt dann bis zum Neuladen */ }
}

/** Boards, deren lange Kartenliste in dieser Sitzung ganz gezeigt wird („Alle 45 Karten zeigen") */
export const baumAlleKarten = new Set<string>();

/** So viele Karten zeigt ein aufgeklapptes Board, bevor es kürzt … */
export const KARTEN_KURZ = 8;
/** … gekürzt wird erst ab dieser Zahl (eine Zeile „Alle 9 Karten zeigen" für eine einzige Karte lohnt nicht) */
export const KARTEN_GRENZE = 10;
