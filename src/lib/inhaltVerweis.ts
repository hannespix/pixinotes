/**
 * M611: Billige Erkennung eines Verweises auf einen Inhalt im Dateispeicher des Kontos — fürs Start-Paket.
 *
 * Ein Verweis (lib/kontoVerweis.ts, nachgeladen) ist ein kleines gültiges Platzhalter-Bild, an dessen Ende die Kennung
 * des Inhalts steht. Bleibt er einmal unaufgelöst (das Objekt fehlt gerade), zeigt die Karte den Platzhalter. Was eine
 * Karte von selbst aus ihrem Bild ableitet (Höhe anlegen, Text erkennen), darf den Platzhalter nicht für das Bild
 * halten: Sonst reiste seine Höhe und sein Text mit dem nächsten Schreiben ins Konto und zu allen Geräten.
 *
 * Erkannt wird am festen Anfang der angehängten Kennung (Base64 von „pixinotes-inhalt:1", an einer Dreier-Grenze),
 * ohne das Platzhalter-Bild selbst ins Start-Paket zu ziehen.
 */
export const istInhaltVerweis = (s: unknown): boolean =>
  typeof s === 'string' && s.length < 2000 && s.includes('cGl4aW5vdGVzLWluaGFsdDox');
