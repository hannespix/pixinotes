import { initTelefonTastatur } from './lib/telefonTastatur';
import { initRechtschreibung } from './lib/rechtschreibung';
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import '@blocknote/mantine/style.css';
// M200: „Sehr gut lesbar" — Atkinson Hyperlegible (für Sehschwäche entworfen),
// eingebettet wie Kalam, damit die Ein-Datei-App offline bleibt
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
// M416/M420: Zwei Schriften für das ganze Tool — Geist (klar und ruhig, für Bedienung und Text) und Newsreader (eine
// zeitlose Serife mit optischen Größen für die großen Stellen). Beide frei (SIL Open Font License) und hier
// eingebunden: Es geht nichts an einen Schriften-Dienst, und das Tool sieht offline und als Einzeldatei genauso aus.
// Geist selbst wird in src/styles/70-kopfleiste-schrift-netz.css eingebunden (eigene Fassung mit angepassten Zeilenmaßen).
import '@fontsource-variable/newsreader/opsz.css';
import './index.css';
import App from './App';
const ReferentFenster = React.lazy(() => import('./components/ReferentFenster'));
import { handleOAuthRedirect } from './lib/calKonten';
import { initViewportInsets } from './lib/viewport';
import { initAnzeige } from './lib/anzeige';
import { initEinstellungen } from './lib/einstellungen';
import { initKopfmass } from './lib/kopfmass';
import { ErrorBoundary } from './components/ErrorBoundary';
import { initUebersetzung } from './lib/uebersetzung';
import { initSprache, sprache } from './lib/sprache';
import { alteNamenOhneEmoji, startNamenAufEnglisch } from './store';
import { standBereit } from './store/speicher';
import { fensterFokusStarten } from './lib/fensterFokus';
import { appInstallierenStarten } from './lib/appInstallieren';

// OAuth-Popup-Rücksprung (Kalender-Konten): Diese Seite dient dann nur als
// Redirect-Ziel — Code ans Hauptfenster melden, App gar nicht erst rendern.
// M321: Die App kommt in Teilen — Diagramme, PDF, Tabellen, E-Mail-Parser
// laden erst bei Bedarf. Nach einem Deploy tragen diese Teile neue Namen; eine
// Sitzung, die noch die alte Seite offen hat, bekäme beim ersten Bedarf ein
// „Failed to fetch dynamically imported module". Dann EINMAL neu laden (der
// Stand liegt im Speicher), nicht in Schleife: Stempel merken.
// M534: … aber nicht ohne Netz — dann hilft Neuladen nicht, und der Teil zeigt an seiner Stelle „Nochmal versuchen"
// (lib/nachLazy.tsx), statt dass die Seite mitten in der Arbeit neu startet.
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return;
  try {
    const k = 'pixinotes-neu-geladen';
    if (sessionStorage.getItem(k) === __BUILD_STAMP__) return;
    sessionStorage.setItem(k, __BUILD_STAMP__);
  } catch { /* privates Fenster o. ä. — trotzdem einmal versuchen */ }
  location.reload();
});

if (!handleOAuthRedirect()) {
  // M516: Das Angebot des Browsers („beforeinstallprompt") kommt früh und nur einmal — ab jetzt aufheben
  appInstallierenStarten();
  // M389: Fokus-Führung für alle Fenster (hinein beim Öffnen, Tab im Kreis, zurück beim Schließen)
  fensterFokusStarten();
  // M211: Tastaturhöhe als CSS-Variable — VOR dem Rendern, damit die
  // schwebenden Leisten schon beim ersten Frame richtig sitzen
  initViewportInsets();
  /**
   * M247: Vorlieben aus ihrem eigenen Speicher holen — VOR initAnzeige, sonst
   * würde die Anzeigegröße noch mit dem Stand aus dem Hauptspeicher gesetzt
   * und gleich darauf korrigiert (sichtbares Springen). Und vor dem Rendern,
   * weil ein zweites Fenster sonst kurz im falschen Design aufblitzt.
   */
  initEinstellungen();
  // M224: Anzeigegröße/Kontrast ebenfalls VOR dem ersten Frame — sonst
  // springt die Oberfläche beim Start sichtbar auf die eingestellte Größe
  initAnzeige();
  // M236: Die Kopfleiste vermisst sich selbst, statt dass das Stylesheet
  // ihre Breite errät — sonst wandert die Tab-Leiste beim Text-Zoom unter
  // die Aktionsleiste (User-Screenshot)
  // M606: Das Referentenfenster (`?referent=…`) ist dieselbe App ohne Board — nur die Referentenansicht (nachgeladen).
  // Ohne Kopfleiste nichts zu vermessen (der Messer wartete sonst Bild für Bild auf eine `.topbar`, die nie kommt).
  const referent = /[?&]referent=/.test(location.search);
  if (!referent) initKopfmass();
  // M368: Die Übersetzung des Browsers darf die Oberfläche nicht zum Absturz bringen — vor dem ersten
  // Rendern, damit jeder Knoten, den React anlegt, schon unter dem Schutz steht
  initUebersetzung();
  // M386: „Fertig" statt „Weiter" auf der Telefon-Tastatur — Felder, die mit Enter abschließen, bekommen ihr Enter
  initTelefonTastatur();
  // M482: Rechtschreibprüfung des Browsers ausdrücklich an in Feldern für freien Text, aus in Formeln, Code, Suche, Adressen
  initRechtschreibung();
  // M381: Ist Englisch gewählt, wird vor dem ersten Rendern das Wörterbuch geladen — sonst blitzte die
  // Oberfläche kurz deutsch auf. Deutsch wartet auf nichts.
  const starten = () => ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {/* M213: letzte Rettungsleine — was hier ankommt, hätte sonst eine
          weiße Seite ergeben */}
      <ErrorBoundary what="PixiNotes" full>
        {referent ? <React.Suspense fallback={null}><ReferentFenster /></React.Suspense> : <App />}
      </ErrorBoundary>
    </React.StrictMode>,
  );
  // M532: Bilder, die nicht im localStorage-Stand liegen, kommen aus dem Datei-Speicher — vor dem ersten Zeichnen
  // (ohne solche Bilder ist das sofort erledigt)
  const bereit = standBereit().then(alteNamenOhneEmoji);
  void Promise.all([bereit, initSprache()]).then(() => { if (sprache() === 'en') startNamenAufEnglisch(); }).then(starten, starten).then(() => {
    // M574: Lief beim Neuladen eine Fokus-Runde der Zeiterfassung, nimmt ihr Wecker sie wieder auf — auch wenn das
    // Board mit der Karte gerade nicht offen ist. Ohne gemerkte Runde wird nichts geladen.
    try { if (!referent && localStorage.getItem('pixinotes-fokus')) void import('./lib/fokusRunde').then((m) => m.weckerAusSpeicher()).catch(() => { /* Teil nicht ladbar: die Karte zeigt die Runde trotzdem */ }); } catch { /* privates Fenster */ }
  });
}

// PWA: Service Worker nur im Prod-Build und über http(s) registrieren —
// die portable Single-HTML (file://) und der Dev-Server bleiben außen vor.
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* z. B. privates Fenster */ });
  });
}
