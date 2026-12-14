import { useId } from 'react';

/**
 * M598: Das App-Zeichen in der Kopfleiste – dasselbe Motiv wie die PWA-Symbole (M583): Verlauf Blau → Violett, weißes P,
 * schräg liegender gelber Zettel. Die eine Quelle der Form ist `werkzeug/app-zeichen.mjs`; Pfad und Farben stehen hier
 * noch einmal, weil das Werkzeug Playwright lädt und nicht ins Start-Paket gehört. Prüfreihe m598 vergleicht beides.
 *
 * Inline-SVG statt PNG: ein paar hundert Bytes, auf jeder Pixeldichte scharf. Die Rundung der Kachel kommt nicht aus
 * dem SVG, sondern aus dem Rahmen (`.logo-zeichen`, Token `--logo-zeichen-rund`) – so kann jeder Look sie setzen,
 * ohne das Motiv anzufassen.
 *
 * `eckig` (Look pix·el): harte Kanten statt Rundung – das P mit gekappten Ecken statt Bogen, Zettel gerade und ohne
 * Rundung. Farben und Motiv bleiben, damit man die App wiedererkennt.
 */
const BLAU = '#4f7cff';
const VIOLETT = '#7c5cff';
const ZETTEL = '#ffd56b';
const P_PFAD = 'M33 77V25h19a16.5 16.5 0 0 1 0 33H33';
const P_PFAD_ECKIG = 'M33 77V25h22l8 8v17l-8 8H33';

export function AppZeichen({ eckig = false }: { eckig?: boolean }) {
  // jede Kopie braucht ihren eigenen Verlauf, sonst nimmt eine der anderen die Farbe weg (wie pnz-<px> in M583)
  const id = `pnz-logo-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  return (
    <span className="logo-zeichen" aria-hidden="true">
      <svg viewBox="0 0 100 100" focusable="false">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={BLAU} />
            <stop offset="1" stopColor={VIOLETT} />
          </linearGradient>
        </defs>
        <rect width="100" height="100" fill={`url(#${id})`} />
        {eckig ? (
          <>
            <path d={P_PFAD_ECKIG} fill="none" stroke="#fff" strokeWidth="12" strokeLinejoin="miter" strokeLinecap="square" />
            <rect x="60" y="60" width="29" height="29" fill={ZETTEL} />
          </>
        ) : (
          <>
            <path d={P_PFAD} fill="none" stroke="#fff" strokeWidth="10.5" strokeLinejoin="round" strokeLinecap="round" />
            <rect x="60" y="59" width="29" height="29" rx="5" fill={ZETTEL} transform="rotate(-8 74.5 73.5)" />
          </>
        )}
      </svg>
    </span>
  );
}
