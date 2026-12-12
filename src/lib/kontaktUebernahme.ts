// M577: Die Kontakt-Karte als Ziel einer Pfeil-Übernahme (lib/pfeilUebernahme.ts) — dieselbe Regel wie die
// Visitenkarte (M575): Leeres füllen und kurz markieren, Abweichendes als Vorschlag, nichts still überschreiben,
// Unsicheres nicht raten. Die Vorschläge und die Wahl zeigt die Karte unter den Daten (KontaktVisitenkarte.tsx
// `VkHinweise`), der Stand dafür liegt in lib/visitenkarteStand.ts (nur dieses Gerät).
import { mutedHistory, useBoard } from '../store';
import type { AppNode, KontaktData } from '../types';
import { kontaktVonAussen } from './sicher';
import { kontaktDaten } from './vcard';
import { personSchluessel } from './kontaktAusMail';
import { gleichePerson } from './kontaktAusText';
import { vkZusammenfuehren } from './visitenkarteText';
import { vkAendern, vkFeldName } from './visitenkarteStand';
import { zahlWort } from './sprache';
import type { PfeilKandidat, PfeilZiel } from './pfeilUebernahme';

/** Ein Schritt im Verlauf — auch wenn die Karte auf einem anderen als dem offenen Board liegt */
function schritt(boardId: string, f: () => void): void {
  const st = useBoard.getState();
  if (st.activeId === boardId) st.pushHistory(); else st.pushHistoryBoards([boardId]);
  mutedHistory(f);
}

const felderVon = (k: PfeilKandidat): Partial<KontaktData> => kontaktVonAussen(k.felder);

export const kontaktZiel: PfeilZiel = {
  art: 'kontakt',
  datenWort: 'Kontaktdaten',

  waehlen(ziel: AppNode, kandidaten: PfeilKandidat[]) {
    const k = kontaktDaten(ziel.data as Partial<KontaktData>);
    const felder = kandidaten.map(felderVon);
    // Gehört der Kontakt zu einem der Kandidaten (Name, E-Mail oder Rufnummer)? Dann der — auch wenn es mehrere gibt.
    const passend = felder.findIndex((f) => gleichePerson(k, f, personSchluessel));
    if (passend >= 0) return passend;
    const hatPerson = !!(k.name.trim() || k.emails.some((m) => m.trim()) || k.telefone.some((t) => t.nummer.trim()));
    if (kandidaten.length === 1) {
      // Leerer Kontakt: füllen. Ein Kandidat ohne eigenen Namen (nur Rufnummer, E-Mail): gehört zu dem, mit dem ihn der
      // Nutzer eben verbunden hat. Nennt die Quelle eine ANDERE Person, wird gefragt statt gemischt.
      if (!hatPerson || !felder[0].name || !k.name.trim()) return 0;
      return 'frage';
    }
    return 'frage';
  },

  uebernehmen(boardId, zielId, kandidat, aus) {
    const n = useBoard.getState().boards.find((b) => b.id === boardId)?.nodes.find((x) => x.id === zielId);
    if (!n || n.type !== 'kontakt') return { text: 'Der Kontakt ist nicht mehr da.', geaendert: false };
    const alt = kontaktDaten(n.data as Partial<KontaktData>);
    // Unsicheres wird nicht geraten: aus einer Notiz kommt nichts in das Notizfeld des Kontakts
    const { patch, gefuellt, vorschlaege } = vkZusammenfuehren(alt, felderVon(kandidat), []);
    const geaendert = Object.keys(patch).length > 0;
    if (geaendert) schritt(boardId, () => useBoard.getState().updateNodeDataOnBoard(boardId, zielId, patch));
    vkAendern(zielId, (s) => ({ ...s, liest: undefined, wahl: undefined, hinweis: undefined, neu: gefuellt, vorschlaege, quelle: aus }));
    const REIHE = ['name', 'funktion', 'firma', 'telefone', 'emails', 'adresse', 'web', 'notiz'];
    const felder = [...gefuellt].sort((x, y) => REIHE.indexOf(x) - REIHE.indexOf(y)).map((f) => vkFeldName(f));
    const vor = vorschlaege.length ? ` · ${zahlWort(vorschlaege.length, 'Vorschlag', 'Vorschläge')} zum Prüfen` : '';
    if (geaendert) return { text: `Aus ${aus} übernommen: ${felder.join(', ')}${vor}`, geaendert };
    if (vorschlaege.length) return { text: `Aus ${aus} gelesen – ${zahlWort(vorschlaege.length, 'Vorschlag', 'Vorschläge')} zum Prüfen, nichts überschrieben`, geaendert };
    return { text: `Aus ${aus} gelesen – nichts Neues für diesen Kontakt`, geaendert };
  },

  wahlAnbieten(zielId, titel, kandidaten) {
    vkAendern(zielId, (s) => ({ ...s, liest: undefined, wahl: kandidaten.length ? { titel, kandidaten: kandidaten.map((k) => ({ label: k.label, unter: k.unter })) } : undefined }));
  },

  liest(zielId, an) {
    vkAendern(zielId, (s) => ({ ...s, liest: an ? 'pfeil' : (s.liest === 'pfeil' ? undefined : s.liest) }));
  },
};
