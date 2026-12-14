// M606: Referentenansicht — der Draht zwischen Hauptfenster (Publikum, Rahmen-Reise) und Referentenfenster.
//
// Beide Fenster laufen auf demselben Rechner und derselben Herkunft; es geht nichts übers Netz. Gesendet wird auf zwei
// Wegen zugleich, empfangen nur einmal (je Absender laufende Nummer):
//   · BroadcastChannel — findet jedes Fenster derselben Herkunft, auch nach einem Neuladen;
//   · postMessage an das Gegenüber (window.opener bzw. das geöffnete Fenster) — trägt auch dort, wo BroadcastChannel
//     fehlt oder nicht verbindet (die portable Datei unter file:// hat eine undurchsichtige Herkunft).
// Gesendet wird nur bei einer Änderung (lib/referent.ts vergleicht den Stand) — keine Dauerlast im Hauptfenster.
// Nachgeladen: mit der Rahmen-Reise bzw. mit dem Referentenfenster, nie im Start-Paket.

/** Ein Kasten der Vorschau (Board-Punkte, bezogen auf den Rahmen) */
export interface ReferentKasten {
  id: string; x: number; y: number; w: number; h: number;
  /** kurzer Inhalt (Inhalt des Nutzers) */
  text: string;
  /** 1: erscheint im nächsten Schritt · 2: verschwindet im nächsten Schritt · 3: tritt hervor */
  m?: 1 | 2 | 3;
}
export interface ReferentBild {
  /** Umriss der Fläche (Rahmen bzw. alle Karten des Boards) */
  w: number; h: number;
  kaesten: ReferentKasten[];
  /** Linien zwischen sichtbaren Kästen (Mitte zu Mitte) */
  linien: Array<[number, number, number, number]>;
  /** Kamera-Ausschnitt, falls die Kamera gerade auf einem steht */
  kamera?: { x: number; y: number; w: number; h: number };
  titel: string;
}
export interface ReferentStand {
  boardId: string;
  rahmen: string;
  /** Platz in der Reise (1 = erster Rahmen) und Zahl der Rahmen */
  nr: number; anzahl: number;
  titel: string;
  schritt: number; schritte: number;
  /** Was als Nächstes kommt: Überschrift und Zeilen („Diagramm · Form", „Prüfen", „wächst") */
  naechster: { kopf: string; zeilen: Array<{ art: string; text: string; verb: string; wie?: string }> };
  notizen: string;
  /** Notizen gibt es je Rahmen (nicht beim Aufbau des ganzen Boards) */
  notizenGehen: boolean;
  jetzt: ReferentBild | null;
  danach: ReferentBild | null;
  bearbeiten: boolean;
  /** Ich folge einem anderen (dann steuert er) */
  gefolgt: boolean;
}
export type ReferentBefehl =
  | { was: 'weiter' | 'zurueck' | 'erster' | 'letzter' | 'ende' | 'bearbeiten' }
  | { was: 'oeffnen'; id: string }
  | { was: 'notiz'; boardId: string; rahmen: string; text: string };

type Typ = 'stand' | 'befehl' | 'hallo' | 'wer' | 'tschuess';
interface Paket { pn: 'referent'; sid: string; von: string; n: number; typ: Typ; inhalt?: unknown }

export const REFERENT_PARAM = 'referent';

export interface Kanal { senden: (typ: Typ, inhalt?: unknown) => void; gegenueber: (w: Window | null) => void; zu: () => void }

export function kanalOeffnen(sid: string, empfang: (typ: Typ, inhalt: unknown) => void): Kanal {
  const von = Math.random().toString(36).slice(2, 10);
  let n = 0;
  const zuletzt = new Map<string, number>();
  const annehmen = (p: Paket | undefined) => {
    if (!p || p.pn !== 'referent' || p.sid !== sid || p.von === von || typeof p.n !== 'number') return;
    if ((zuletzt.get(p.von) ?? 0) >= p.n) return;      // derselbe Brief auf dem zweiten Weg
    zuletzt.set(p.von, p.n);
    empfang(p.typ, p.inhalt);
  };
  let bc: BroadcastChannel | null = null;
  try { bc = new BroadcastChannel(`pixinotes-referent-${sid}`); bc.onmessage = (e) => annehmen(e.data as Paket); } catch { bc = null; }
  const fenster = new Set<Window>();
  const eigen = location.origin;
  const nachricht = (e: MessageEvent) => {
    // Nur Briefe derselben Herkunft (file:// meldet „null" auf beiden Seiten)
    if (e.origin !== eigen) return;
    const p = e.data as Paket | undefined;
    if (p?.pn !== 'referent' || p.sid !== sid) return;
    const q = e.source as Window | null;
    if (q && q !== window && typeof (q as Window).postMessage === 'function') fenster.add(q);
    annehmen(p);
  };
  window.addEventListener('message', nachricht);
  return {
    senden(typ, inhalt) {
      const p: Paket = { pn: 'referent', sid, von, n: ++n, typ, inhalt };
      try { bc?.postMessage(p); } catch { /* geschlossen */ }
      const ziel = eigen === 'null' ? '*' : eigen;
      for (const w of fenster) {
        if (w.closed) { fenster.delete(w); continue; }
        try { w.postMessage(p, ziel); } catch { /* weg */ }
      }
    },
    gegenueber(w) { if (w && w !== window) fenster.add(w); },
    zu() { window.removeEventListener('message', nachricht); try { bc?.close(); } catch { /* schon zu */ } fenster.clear(); },
  };
}
