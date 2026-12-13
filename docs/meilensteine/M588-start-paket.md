# M588 — Start-Paket wieder unter die Grenze
PR: #292 · Prüfreihe: `pruefungen/m588-start-paket.mjs` (Port 5588) · Datum: 2026-12-13

## Warum
m502 (A1), m570 (O2) und m574 (L2) waren auf dem Hauptzweig rot: Das Start-JS lag bei **2 066 325 B**, die Grenze
(M502) ist 2 065 000 B. Die Grenze bleibt, wie sie ist („Schweres nachladen", M321); das Paket musste kleiner werden.

## Ursache (gemessen)
Gemessen mit einem Mess-Plugin, das in `generateBundle` je Chunk die Module samt `renderedLength` ausgibt, einmal auf
M580 (`4622a7e`, eigener Worktree) und einmal auf dem Hauptzweig (`05872a9`). Von den fünf Start-Dateien
(`index`, `bubbles`, `react`, `fluss`, `editor`) hat sich nur `index` verändert: 713 524 → 715 552 B (+2 028 B).
Darin gewachsen (Quelltext vor dem Verkleinern):

| Modul | M580 | jetzt | Anlass |
|---|---:|---:|---|
| `components/Navigation.tsx` | 11 009 | 13 737 | M584: Symbol je Kartenart, Kürzen langer Listen |
| `lib/baumOffen.ts` | — | 586 | M584: aufgeklappte Boards je Gerät |
| `components/pfeilTasten.ts` | 12 225 | 12 259 | M584 (klein) |

Alles andere seit M580 lädt schon nach: das Zu-groß-Band und `abgleichGroesse` (M581) stecken in nachgeladenen
Teilen bzw. waren schon im Start, die Diagramm-Farben (M582) in `lib/mermaid.ts`, Hund und Kreisgeste (M587) in der
Hund-Karte. Der in M580 notierte Stand (2 061 855 B) war bereits knapp; mit den gut 2 KB aus M584 und dem Rest der
Zwischenstände lag der Hauptzweig 1,3 KB über der Grenze.

## Was nachlädt
Vier Teile, die beim Start nicht zu sehen sind. Jeweils bleibt im Start nur eine kleine Hülle, die entscheidet, ob der
Teil gebraucht wird (Rollup zerteilt kein Modul, deshalb eigene Dateien, M535). Geladen wird über `nachLazy`
(zweiter Versuch, Ersatz mit „Nochmal versuchen", M534); im Leerlauf holt `imLeerlaufVorladen()` (App.tsx) die ersten
drei still nach, damit der erste Aufruf nicht wartet und alles offline da ist.

| Teil | Datei (neu) | Hülle im Start | Bytes nachgeladen |
|---|---|---|---:|
| Rechtsklick-Menü für Fläche und Verbindung (M350) | `components/KontextmenueBoard.tsx` | `BoardKontextmenue` in `Kontextmenue.tsx`: abonniert das Ziel, hängt den Inhalt erst mit einem Ziel ein; `useKontextSperre` bleibt im Start | 3 613 |
| Backlinks-Leiste (M204) | `components/BacklinksPanel.tsx` (jetzt mit Prop `backlinks`) | `components/Backlinks.tsx`: zählt die Verweise, hängt die Leiste ein, wenn es welche gibt oder das Gehirn an ist, und lässt sie danach eingehängt | 2 797 |
| Kartenliste unter einem aufgeklappten Board (M584) | `components/NavKarten.tsx` | `Navigation.tsx` zeigt den Baum; die Karten erst, wenn ein Board aufgeklappt ist | 2 449 |
| Begrüßung beim allerersten Start (M217) | `components/Onboarding.tsx` | App.tsx: nur mit `isFirstRun`; nie im Leerlauf | 1 815 |

## Zahlen (wie m502 A: Summe der beim Start geladenen JS-Dateien)

| | vorher | nachher |
|---|---:|---:|
| `index-*.js` | 715 552 B | 707 443 B |
| `bubbles`, `react`, `fluss`, `editor` | 1 350 773 B | 1 350 773 B |
| **Start-JS** | **2 066 325 B** | **2 058 216 B** |
| Luft bis 2 065 000 B | −1 325 B | 6 784 B |

Beiträge der umgezogenen Module zum Start (Quelltext vor dem Verkleinern): `Kontextmenue.tsx` 8 833 → Hülle,
`BacklinksPanel.tsx` 4 388 → `Backlinks.tsx`, `Navigation.tsx` 13 737 → ohne Kartenliste, `Onboarding.tsx` 2 785 → 0.

## Verhalten
Unverändert. Rechtsklick, Backlinks und Aufklappen funktionieren beim ersten Mal auch ohne Vorladen (Datensparmodus):
Der Teil erscheint, sobald er da ist (lokal wenige Millisekunden). Ein gemerkt aufgeklapptes Board (M584) holt die
Kartenliste gleich beim Start.

## Prüfung
- `pruefungen/m588-start-paket.mjs` (neu): A Start ≤ 2 060 000 B und keiner der vier Teile im Start; B bei Bedarf
  (Menü an Fläche und Verbindung, „Notiz hier", „Verbindung löschen", Kartenliste mit Symbol, Kürzen, Sprung);
  C Backlinks mit [[Wikilink]], Sprung zur Quelle; D Begrüßung beim ersten Start; E Vorladen im Leerlauf.
- Grün: m502, m570, m574, m581, m584, m587, m350, m483 sowie die Reihen, die Baum, Kontextmenü, Backlinks oder
  Begrüßung berühren (m285, m287, m297, m301, m309, m312, m345, m357, m368, m370, m381, m389, m447, m456, m523, m530,
  m547, m561).
- m368 (A3) war schon vor diesem Meilenstein rot, seit M584 die Karten im Baum nicht mehr aufklappt: Die Reihe sucht
  den Notiztext auch in der Seitenleiste. Sie klappt das Board jetzt über `pixinotes-baum-offen` auf (wie ein Gerät, das
  es sich gemerkt hat) — damit prüft sie nebenbei, dass die nachgeladene Kartenliste beim Start sofort erscheint.

## Für später
Die Luft ist endlich: Wer Start-Code ergänzt, misst nach (m502 A1, m588 A1). Weitere Kandidaten mit Hülle wären die
Menüinhalte der ⋯-Menüs (`EbenenMenu.tsx`, 22 KB Quelltext) — dort misst `insBild` aber die Größe beim Öffnen, ein
später kommender Inhalt bräuchte eine zweite Messung.
