// M563: Bereich „Aussehen" — wie die App aussieht (nicht das Board: das steht unter „Board").
import { useState } from 'react';
import { useBoard } from '../../store';
import { sprache, spracheSetzen } from '../../lib/sprache';
import { eigenerLook, eigenerLookSetzen, lookAusRoh, lookRohVon, lookWort } from '../../lib/boardLook';
import { appInstallieren } from '../../lib/appInstallieren';
import { AuswahlZeile, Knopf, SchalterZeile, SegmentZeile, Zeile, type BereichProps } from './bausteine';

const FARBEN = [
  ['blau', '#4f7cff', 'Blau'],
  ['gruen', '#2e9e63', 'Grün'],
  ['violett', '#7c5cff', 'Violett'],
  ['orange', '#e0762e', 'Orange'],
  ['rosa', '#d44f6e', 'Rosa'],
] as const;
const GROESSEN = [[1, '100 %'], [1.15, '115 %'], [1.3, '130 %'], [1.5, '150 %'], [1.75, '175 %']] as const;

export const THEMEN = [['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']] as const;
export const DESIGNS = [['klassisch', 'Klassisch'], ['pixel', 'pix·el'], ['agency', 'Agency']] as const;

export default function Aussehen({ schliessen }: BereichProps) {
  const ui = useBoard((s) => s.ui);
  const setUiTheme = useBoard((s) => s.setUiTheme);
  const setUiAccent = useBoard((s) => s.setUiAccent);
  const setUiDesign = useBoard((s) => s.setUiDesign);
  const anzeige = useBoard((s) => s.anzeige);
  const setAnzeige = useBoard((s) => s.setAnzeige);
  const lesbareSchrift = useBoard((s) => s.lesbareSchrift);
  const setLesbareSchrift = useBoard((s) => s.setLesbareSchrift);
  const hoherKontrast = useBoard((s) => s.hoherKontrast);
  const setHoherKontrast = useBoard((s) => s.setHoherKontrast);
  // M509: Auf einem geteilten Board mit mitgegebenem Look gilt dieser — die Auswahl hier wirkt auf die eigenen Boards
  const boardLook = lookAusRoh(useBoard((s) => lookRohVon(s.boards, s.activeId, s.view)));
  const [eigenLookTakt, setEigenLookTakt] = useState(0);
  const lookWirkt = !!boardLook && !eigenerLook(boardLook.id) && eigenLookTakt >= 0;
  const design = ui.design ?? 'klassisch';
  const groesse = GROESSEN.find(([z]) => Math.abs(anzeige - z) < 0.02)?.[0] ?? 1;

  return (
    <>
      {lookWirkt && boardLook && (
        <div data-taste="look-hinweis">
          <Zeile name="Look dieses Boards" hinweis={`Geteilt mit dem Look des Teilenden (${lookWort(boardLook.look)}). Deine Auswahl gilt für deine Boards.`}>
            <Knopf taste="look-eigen-einst" onClick={() => { eigenerLookSetzen(boardLook.id, true); setEigenLookTakt((n) => n + 1); }}>Eigenen verwenden</Knopf>
          </Zeile>
        </div>
      )}
      <SegmentZeile name="Erscheinungsbild" wert={ui.theme} wahl={THEMEN} onWahl={setUiTheme} taste="erscheinungsbild" />
      {/* M507/M547: Klassisch, pix·el (LCD-Grün, Pixelschrift) oder Agency (Violett, weiche Rundungen) */}
      <SegmentZeile name="Design" wert={design} wahl={DESIGNS} onWahl={setUiDesign} taste="design" attr="data-design-wahl" />
      {/* pix·el und Agency bringen ihre Farbe mit — die gewählte bleibt gemerkt und gilt wieder in Klassisch */}
      <Zeile name="Akzentfarbe" art="segment">
        {design === 'pixel' ? <span className="einst-fest akzent-pixel">LCD-Grün (pix·el)</span>
          : design === 'agency' ? <span className="einst-fest akzent-agency">Violett (Agency)</span> : (
            <span className="accent-swatches" role="group" aria-label="Akzentfarbe">
              {FARBEN.map(([id, color, name]) => (
                <button
                  type="button" key={id} className={`accent-swatch ${ui.accent === id ? 'on' : ''}`} style={{ background: color }}
                  title={name} aria-label={`Akzentfarbe ${name}`} aria-pressed={ui.accent === id} onClick={() => setUiAccent(id)}
                />
              ))}
            </span>
          )}
      </Zeile>
      <AuswahlZeile
        name="Anzeigegröße" hinweis="Vergrößert Schrift, Knöpfe und Karten." taste="anzeige"
        wert={String(groesse)} wahl={GROESSEN.map(([z, label]) => [String(z), label] as const)} onWahl={(w) => setAnzeige(Number(w))}
      />
      <SchalterZeile
        name="Besser lesbar" hinweis="Klare Schrift, kräftigere Ränder." taste="besser-lesbar"
        an={lesbareSchrift || hoherKontrast} onAn={(an) => { setLesbareSchrift(an); setHoherKontrast(an); }}
      />
      {/* M381: Deutsch und Englisch — je Gerät; der Wechsel lädt die Seite neu */}
      <SegmentZeile name="Sprache" wert={sprache()} wahl={[['de', 'Deutsch'], ['en', 'English']] as const} onWahl={spracheSetzen} taste="sprache" attr="data-sprache-wahl" sprachen />
      {/* M516/M619: Installieren gehört zur App, nicht zum Board — vorher im ⋯ des Docks (Strg+K kennt es weiterhin) */}
      <Zeile name="Als App installieren">
        <Knopf taste="einst-app-installieren" onClick={() => { schliessen(); void appInstallieren(); }}>Installieren</Knopf>
      </Zeile>
    </>
  );
}
