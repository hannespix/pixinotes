// M563: Bereich „KI" — Status zuerst („Anthropic · claude-sonnet-5"), die Felder erst nach „Einrichten".
import { useState } from 'react';
import { useBoard } from '../../store';
import { aiReady } from '../../lib/ai';
import { sprache } from '../../lib/sprache';
import { VORSCHLAEGE, erlaubnisHilfe, istEinbettungsModell, zeigeGroesse } from '../../lib/ollama';
import { AuswahlZeile, Eigen, FeldZeile, Formular, Knopf, Knoepfe, Mehr, Notiz, Zeile, teile, type BereichProps } from './bausteine';
import { useLokaleModelle } from './lokaleModelle';
import { KiVonAussen } from './KiVonAussen';

const MODELS: Record<string, string[]> = {
  free: ['openai'], // anonym gibt es bei Pollinations aktuell nur dieses Modell
  openrouter: [
    'meta-llama/llama-3.3-70b-instruct:free',
    'deepseek/deepseek-r1:free',
    'qwen/qwen3-235b-a22b:free',
  ],
  anthropic: ['claude-opus-4-8', 'claude-sonnet-5', 'claude-haiku-4-5'],
  openai: ['gpt-4o', 'gpt-4o-mini'],
  // M257: Für Ollama und eigene Server steht hier NICHTS — welche Modelle es gibt, weiß nur der Server selbst
  ollama: [],
  custom: [],
  none: [],
};
const DEFAULT_BASE: Record<string, string> = {
  ollama: 'http://localhost:11434',
  custom: 'http://localhost:8080/v1',
};
const NEEDS_KEY = new Set(['anthropic', 'openai', 'openrouter', 'custom']);
const NEEDS_URL = new Set(['ollama', 'custom']);

export const ANBIETER = [
  ['none', 'Aus'],
  ['free', 'Gratis (Pollinations.ai)'],
  ['openrouter', 'OpenRouter'],
  ['anthropic', 'Anthropic (Claude)'],
  ['openai', 'OpenAI'],
  ['ollama', 'Ollama (lokal)'],
  ['custom', 'Eigener Server'],
] as const;
export const anbieterWort = (p: string): string => ANBIETER.find(([k]) => k === p)?.[1] ?? p;

/** M443: Der MCP-Server liegt neben der App; in der portablen Datei (file://) zeigt der Link auf die Website */
const MCP_DATEI = /^https?:/.test(typeof location !== 'undefined' ? location.protocol : '') ? 'pixinotes-mcp.mjs' : 'https://hannespix.github.io/pixinotes/pixinotes-mcp.mjs';
/** Der Eintrag fürs KI-Programm — als Code nicht übersetzt, darum stehen die Platzhalter gleich in der Sprache der Oberfläche */
const mcpKonfig = () => JSON.stringify({ mcpServers: { pixinotes: { command: 'node', args: sprache() === 'en'
  ? ['/path/to/pixinotes-mcp.mjs', '--ordner', '/path/to/sync-folder']
  : ['/Pfad/zu/pixinotes-mcp.mjs', '--ordner', '/Pfad/zum/Sync-Ordner'] } } }, null, 2);

export default function Ki({ ziel, geheZu }: BereichProps) {
  const ai = useBoard((s) => s.ai);
  const updateAi = useBoard((s) => s.updateAi);
  const showToast = useBoard((s) => s.showToast);
  // Wer hergeschickt wurde, um die KI einzurichten, sieht die Felder gleich
  const [offen, setOffen] = useState(ziel === 'ki' && !aiReady(ai));
  const lokalerServer = NEEDS_URL.has(ai.provider);
  const { lokal, laedt, fehler, lage, laden } = useLokaleModelle(offen && lokalerServer);
  const chat = lokal.filter((m) => !istEinbettungsModell(m.name));

  const stand = ai.provider === 'none' ? 'Aus'
    : aiReady(ai) ? teile(anbieterWort(ai.provider), ai.model ? <Eigen>{ai.model}</Eigen> : null)
      : teile(anbieterWort(ai.provider), 'noch nicht fertig eingerichtet');
  const hinweis = ai.provider === 'free' ? 'Ohne Konto, aber langsam; Inhalte gehen an Pollinations.ai.'
    : ai.provider === 'openrouter' ? 'Schlüssel auf openrouter.ai anlegen; Modelle mit „:free" kosten nichts.'
      : ai.provider === 'ollama' ? 'Ollama muss auf dem Rechner laufen (ollama serve).'
        : NEEDS_KEY.has(ai.provider) && ai.provider !== 'custom' && !ai.apiKey ? 'Ohne Schlüssel bleiben die KI-Aktionen ausgeblendet.' : '';

  return (
    <>
      <Zeile name="KI-Assistent" hinweis={stand} taste="ki-stand" status>
        <Knopf onClick={() => setOffen((o) => !o)} taste="ki-einrichten" art={ai.provider === 'none' && !offen ? 'haupt' : undefined}>
          {offen ? 'Fertig' : ai.provider === 'none' ? 'Einrichten' : 'Ändern'}
        </Knopf>
      </Zeile>
      {offen && (
        <Formular taste="ki-formular">
          <AuswahlZeile
            name="Anbieter" taste="ki-anbieter" wert={ai.provider} wahl={ANBIETER}
            onWahl={(w) => {
              const provider = w as typeof ai.provider;
              // apiKey IMMER zurücksetzen: sonst ginge z. B. ein OpenAI-Key beim Wechsel auf „Eigener Server" an
              // eine fremde URL (Audit R6-K2)
              updateAi({ provider, model: MODELS[provider]?.[0] ?? '', baseUrl: DEFAULT_BASE[provider] ?? '', apiKey: '' });
            }}
          />
          {ai.provider !== 'none' && (
            <>
              {lokalerServer ? (
                <>
                  <FeldZeile name="Server-URL" wert={ai.baseUrl} onWert={(v) => updateAi({ baseUrl: v })} platzhalter="http://localhost:11434" taste="ki-url" />
                  {/* Freies Feld MIT Vorschlagsliste: jedes installierte Modell per Klick, jeder andere Name per Hand */}
                  <FeldZeile name="Modell" wert={ai.model} onWert={(v) => updateAi({ model: v })} platzhalter="z. B. gemma3:12b" liste="lokale-modelle" taste="ki-modell">
                    <Knopf onClick={() => void laden()} disabled={laedt} laeuft={laedt} title="Modelle vom Server laden" taste="ki-modelle-laden">Laden</Knopf>
                  </FeldZeile>
                  <datalist id="lokale-modelle">
                    {lokal.map((m) => <option key={m.name} value={m.name} />)}
                  </datalist>
                  {chat.length > 0 && (
                    <div className="modell-liste">
                      {chat.map((m) => (
                        <button type="button" key={m.name} className={`modell-zeile ${ai.model === m.name ? 'aktiv' : ''}`} aria-pressed={ai.model === m.name} onClick={() => updateAi({ model: m.name })}>
                          <b translate="no">{m.name}</b>
                          <span translate="no">{[m.groesse, m.quant, zeigeGroesse(m.bytes)].filter(Boolean).join(' · ')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {/* M258: Für jede Lage genau eine Aussage — und die dazu passende Anleitung */}
                  {lage === 'verboten' && (
                    <div className="einst-notiz warn ollama-hilfe">
                      <b>Der Server läuft, aber der Browser darf nicht zugreifen.</b>
                      <p>{erlaubnisHilfe().hinweis}</p>
                      <pre>{erlaubnisHilfe().befehle.join('\n')}</pre>
                    </div>
                  )}
                  {lage === 'weg' && (
                    <div className="einst-notiz warn ollama-hilfe">
                      <b>Unter dieser Adresse antwortet nichts.</b>
                      <p>
                        Läuft der Dienst? Prüfen mit <code>ollama serve</code>. Von einem anderen Gerät die Netzwerkadresse des
                        Rechners eintragen und Ollama mit <code>OLLAMA_HOST=0.0.0.0</code> starten.
                      </p>
                    </div>
                  )}
                  {lage === 'leer' && <Notiz warn>Der Server antwortet, hat aber kein Modell installiert.</Notiz>}
                  {fehler && <Notiz warn>{fehler}</Notiz>}
                  {ai.provider === 'ollama' && (
                    <Mehr titel="Modell-Vorschläge" taste="ki-vorschlaege">
                      {VORSCHLAEGE.map((v) => (
                        <div key={v.name} className="modell-tipp">
                          <code>ollama pull {v.name}</code>
                          <span className="modell-tipp-platz">{v.platz}</span>
                          <span className="modell-tipp-zweck">{v.zweck}</span>
                          <Knopf onClick={() => updateAi({ model: v.name })}>Eintragen</Knopf>
                        </div>
                      ))}
                    </Mehr>
                  )}
                </>
              ) : (
                <AuswahlZeile name="Modell" taste="ki-modell" wert={ai.model} wahl={MODELS[ai.provider].map((m) => [m, m] as const)} onWahl={(v) => updateAi({ model: v })} />
              )}
              {NEEDS_KEY.has(ai.provider) && (
                <FeldZeile name={ai.provider === 'custom' ? 'API-Schlüssel (optional)' : 'API-Schlüssel'} typ="password" wert={ai.apiKey} onWert={(v) => updateAi({ apiKey: v })} platzhalter="sk-…" taste="ki-schluessel" />
              )}
              {hinweis && <Notiz>{hinweis}</Notiz>}
            </>
          )}
        </Formular>
      )}
      {/* M443: Von außen — KI-Programme legen über den MCP-Server Boards an und füllen sie */}
      <Mehr titel="KI-Programme von außen (MCP)" taste="mcp">
        {/* M565: zuerst der Weg über das Konto (nur wenn der Betreiber ihn bereitgestellt hat), darunter der über den Sync-Ordner */}
        <KiVonAussen geheZu={geheZu}>
        <Notiz>Claude, Cursor und andere KI-Programme legen damit Boards an, lesen und füllen sie – über deinen Sync-Ordner.</Notiz>
        <ol className="mcp-schritte">
          <li><a href={MCP_DATEI} download="pixinotes-mcp.mjs">pixinotes-mcp.mjs laden</a> (braucht Node.js 18 oder neuer).</li>
          <li>Im KI-Programm als MCP-Server eintragen, die Pfade durch deine ersetzen:</li>
        </ol>
        <pre className="mcp-code"><code>{mcpKonfig()}</code></pre>
        <Knoepfe>
          <Knopf taste="mcp-kopieren" onClick={() => { void navigator.clipboard?.writeText(mcpKonfig()).then(() => showToast('Eintrag kopiert.'), () => showToast('Kopieren nicht möglich – bitte markieren.')); }}>Eintrag kopieren</Knopf>
        </Knoepfe>
        <Notiz>Ohne Sync-Ordner: statt --ordner das Argument --konto und PIXINOTES_EMAIL/PIXINOTES_PASSWORT als Umgebung.</Notiz>
        </KiVonAussen>
      </Mehr>
    </>
  );
}
