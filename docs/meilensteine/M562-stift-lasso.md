# M562 — Umkreisen mit dem Stift markiert zuverlässig
PR: siehe Merge-Commit · Prüfreihe: `pruefungen/m562-stift-lasso.mjs` (Port 5562) · Datum: 2026-12-02

## Warum
Rückmeldung des Besitzers: „das multi markieren mit dem einkreisen mit dem pen funktioniert nicht immer sauber!
warum?" Das Stift-Lasso (M324) hing an drei engen Regeln: Ende nah am Anfang, nur die **Mitte** einer Karte zählt,
Schwellen in Board-Einheiten. Jede Vermutung wurde mit echten Stift-Ereignissen (`PointerEvent`, `pointerType: 'pen'`,
wie m319/m324) nachgestellt; die Prüfreihe läuft gegen den Stand davor (`PN_DIST=<alter dist>`) und ist dort an den
markierten Punkten rot.

## Ursachen — bestätigt
| Fall | Nachweis vorher | Ursache |
|---|---|---|
| Überschießende Schleife (Stift fährt über den Anfang hinaus) | B1, G1 (50 %/200 %): nichts oder nur ein Teil markiert, Strich bleibt liegen | `istSchleife` verlangte Lücke ≤ 18 % des Wegs; dazu prüfte `punktInPolygon` mit der Gerade-Ungerade-Regel — doppelt umfahrene Fläche zählte als **außen** |
| Knapp offene Schleife (gut sieben Achtel) | C1: Strich statt Auswahl | dieselbe 18-%-Lücke |
| Große Karte überwiegend, aber wacklig umkreist | D1: nicht markiert | nur die Kartenmitte zählte |
| Lasso, dessen Mitte über einer Notiz mit Text liegt | D1, H1: „5 Wörter markiert" statt Karten | Text-Geste (M325) prüfte nur, ob die Schleifen-**Mitte** über einer Notiz liegt und deren Mitte nicht umkreist ist — ein großes Lasso über einen Teil der Notiz wurde zur Wort-Markierung |
| Rahmen | E1: nur die Karten darin markiert | `n.type !== 'frame'` |
| Zoom | G2: bei 25 % markiert ein kleines „o" (Ø 22 px) auf einer Karte diese Karte | Mindestlänge/-fläche in Board-Einheiten (160 / 2500) — weit herausgezoomt winzig auf dem Bildschirm |

## Ursachen — nicht bestätigt
- **Innehalten beim Kreisen rastet eine Form ein:** rechnerisch ausgeschlossen. `formEinrasten` prüfte schon vor
  M562 zuerst die Lasso-Geste, und die Form-Erkennung (`isClosed`: Lücke < 35 % der größten Ausdehnung) greift erst bei
  Schleifen, die `istSchleife` (Lücke ≤ 18 % des Wegs ≥ 2 × Ausdehnung) schon erkennt. F1 war vorher grün. Mit der
  großzügigeren Regel hätte ein Innehalten bei ~80 % aber das Lasso **vorzeitig** ausgelöst (halbe Schleife markiert,
  Rest des Zugs verworfen) — deshalb wirkt das Lasso jetzt erst beim Absetzen (F1, F3).
- **Start auf einer Karte:** Im Auswahl-Werkzeug zeichnet der Stift auf freier Fläche und auf Notizen; Rahmenflächen
  sind durchklickbar (M150), dort beginnt der Strich ebenfalls. Auf Modulen (Kanban, Bild, Tabelle …) bleibt der Stift
  bewusst Zeiger (M325) — ein Lasso, das dort beginnt, zieht die Karte. Nicht geändert.
- Nur-lesen: Der Stift zeichnet dort gar nicht (M360), also gibt es auch kein Lasso — unverändert.

## Was
- Die Schleife darf über den Anfang hinausfahren oder knapp offen bleiben (Lücke bis 25 % des Wegs).
- Eine Karte zählt, wenn ihre Mitte in der Schleife liegt **oder** mindestens die Hälfte ihrer Fläche. Rahmen zählen
  ab 60 % ihrer Fläche (nicht schon, weil ein Lasso um ein paar ihrer Karten ihre Mitte trifft); markiert werden Rahmen
  und ihre umkreisten Karten, Ziehen nimmt den Inhalt genau einmal mit (M390/M542, E2).
- Die Schleife wird auf dem Bildschirm gemessen (160 px Weg, 2500 px² Fläche; Wort-Schleife 90 px / 600 px²).
- Das Lasso wirkt beim Absetzen; ein Innehalten mitten im Kreisen tut nichts. Liegt nichts in der Schleife, bleibt der
  Strich wie bisher eine Zeichnung (I1) — die Formen-Erkennung beim Halten bleibt (F4).
- Die Wort-Schleife (M325) gilt nur, wenn die Schleife zu ≥ 85 % in der Notiz liegt (I3 bleibt grün).

## Wie (Architektur)
- `src/lib/stiftGesten.ts`: `lassoPolygon(pts, mindestFlaeche, mindestLaenge, zoom)` — (1) Lücke ≤ max(24 px, 25 %
  des Wegs) → ganzer Weg; (2) sonst größte Teilschleife aus einem **Selbstschnitt** (`schnitt`, O(n²) mit
  Kasten-Vortest). `punktImLasso` (Umlaufzahl ≠ 0 statt Gerade-Ungerade), `anteilImLasso` (8 × 8 Proben),
  `imLasso(box, poly, pb, rahmen)`. `istSchleife` ist jetzt ein Wrapper mit `zoom`. `punktInPolygon` bleibt exportiert.
- `src/components/DrawingLayer.tsx`: `lassoTreffer(pts)` (Karten und Rahmen, nicht versteckt/archiviert) für
  `gesteAusfuehren` und `formEinrasten` (dort: Lasso möglich → nichts tun, das Absetzen entscheidet);
  `textGesteAusfuehren`: Wort-Schleife nur mit `ueberdeckung(notizBox, schirmBox) ≥ 0.85`, Treffer über `punktImLasso`.
- Leistung: Die Rechnung läuft nur beim Absetzen und bei einem Innehalten (≥ 320 ms still), nie je Zeigerbewegung.

## Grenzen / offen
- Eine tiefe offene Klammer („U", Tiefe ≥ doppelte Breite) um Karten gilt jetzt als Lasso. Ohne Karten darin bleibt sie
  eine Zeichnung.
- Die 50-%-Fläche wird an 8 × 8 Proben gemessen (±6 %).
