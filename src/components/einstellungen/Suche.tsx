// M563: Bereich „Suche" — alles, was die Suche (Strg+K) klüger macht: Gehirn, Text in Bildern, Inhalte von Dokumenten.
import { useEffect, useState } from 'react';
import { useBoard } from '../../store';
import { zahlWort } from '../../lib/sprache';
import { brainStatus, rebuildBrainIndex, syncBrainIndex } from '../../lib/brain';
import { setBildTextAn, useBildTextAn } from '../../lib/textInBildern';
import { setDokumentSucheAn, useDokumentSucheAn } from '../../lib/dokumentSucheStand';
import { EINBETTUNGS_VORSCHLAEGE, istEinbettungsModell } from '../../lib/ollama';
import { AuswahlZeile, Eigen, FeldZeile, Gruppe, Knopf, Mehr, Notiz, SchalterZeile, Zeile, teile } from './bausteine';
import { useLokaleModelle } from './lokaleModelle';

const GEHIRN_ANBIETER = [
  ['auto', 'Automatisch (wie die KI)'],
  ['ollama', 'Ollama (lokal)'],
  ['browser', 'Im Browser (einmaliger Download)'],
  ['cloud', 'Cloud (OpenAI/OpenRouter)'],
] as const;

export default function Suche() {
  const ai = useBoard((s) => s.ai);
  // M204: Gehirn-Einstellungen + Live-Status (der Indexer meldet sich per Ereignis)
  const brain = useBoard((s) => s.brain);
  const updateBrain = useBoard((s) => s.updateBrain);
  const brainOffSpaces = useBoard((s) => s.brainOffSpaces);
  const toggleBrainSpace = useBoard((s) => s.toggleBrainSpace);
  const spaces = useBoard((s) => s.spaces);
  const boards = useBoard((s) => s.boards);
  const bildTextAn = useBildTextAn();   // M452
  const dokSucheAn = useDokumentSucheAn();   // M549
  const [info, setInfo] = useState(brainStatus());
  useEffect(() => {
    const on = () => setInfo(brainStatus());
    window.addEventListener('pixinotes:brain', on);
    const takt = setInterval(on, 2000);
    return () => { window.removeEventListener('pixinotes:brain', on); clearInterval(takt); };
  }, []);
  const mitOllama = brain.provider === 'ollama' || (brain.provider === 'auto' && ai.provider === 'ollama');
  const { lokal, laedt, gefragt, fehler, laden } = useLokaleModelle(brain.on && mitOllama);
  const einbettungen = lokal.filter((m) => istEinbettungsModell(m.name));

  const index = info.busy ? `Indexiere … (${zahlWort(info.indexed, 'Karte', 'Karten')} fertig)`
    : info.error ? `${info.error}` : `${zahlWort(info.indexed, 'Karte', 'Karten')} im Index`;

  return (
    <>
      <SchalterZeile
        name="Gehirn" taste="gehirn-an"
        hinweis={brain.on ? index : 'Findet nach Bedeutung und zeigt verwandte Karten.'}
        an={brain.on}
        onAn={(an) => { updateBrain({ on: an }); if (an) setTimeout(() => void syncBrainIndex(), 300); }}
      />
      {/* M452: Screenshots und Fotos werden durchsuchbar — gelesen, wenn der Rechner ruhig ist */}
      <SchalterZeile
        name="Text in Bildern" taste="bild-text-an"
        hinweis={import.meta.env.MODE === 'single'
          ? 'Macht Screenshots durchsuchbar. Lädt die Erkennung (8 MB) beim ersten Mal aus dem Netz.'
          : 'Macht Screenshots und Fotos durchsuchbar – auf diesem Gerät.'}
        an={bildTextAn} onAn={setBildTextAn}
      />
      {/* M549: Wörter in PDFs, Word-, Excel- und Text-Dateien der Karten */}
      <SchalterZeile
        name="Inhalte von Dokumenten" hinweis="Findet Wörter in PDFs, Word- und Excel-Dateien, mit Seitenzahl." taste="dokument-suche-an"
        an={dokSucheAn} onAn={setDokumentSucheAn}
      />
      {brain.on && (
        <Mehr titel="Gehirn: Bereiche, Anbieter, Index" taste="gehirn-erweitert">
          {/* M220: Bereiche einzeln aus dem Gehirn nehmen — so bleibt Privates aus dienstlichen Antworten heraus */}
          <Gruppe>Bereiche im Gehirn</Gruppe>
          <div className="brain-scope">
            {spaces.map((sp) => {
              const karten = sp.projects.flatMap((p) => p.boardIds).reduce((n, id) => n + (boards.find((b) => b.id === id)?.nodes.length ?? 0), 0);
              return (
                <SchalterZeile
                  key={sp.id} name={<span translate="no">{sp.name}</span>} hinweis={zahlWort(karten, 'Karte', 'Karten')}
                  an={!brainOffSpaces.includes(sp.id)} onAn={() => toggleBrainSpace(sp.id)}
                />
              );
            })}
          </div>
          <AuswahlZeile name="Anbieter" hinweis="Nach einem Wechsel den Index neu aufbauen." taste="gehirn-anbieter" wert={brain.provider} wahl={GEHIRN_ANBIETER} onWahl={(w) => updateBrain({ provider: w as typeof brain.provider })} />
          {/* M257: Auch das Einbettungs-Modell ist wählbar — bge-m3 versteht Deutsch besser, all-minilm passt überall */}
          {mitOllama && (
            <>
              <FeldZeile
                name="Einbettungs-Modell" wert={brain.embedModel ?? ''} onWert={(v) => updateBrain({ embedModel: v })} platzhalter="nomic-embed-text" liste="lokale-einbettungen"
                hinweis={einbettungen.length ? <>Installiert: <Eigen>{einbettungen.map((m) => m.name).join(', ')}</Eigen></> : gefragt ? 'Noch keines installiert.' : undefined}
              >
                <Knopf onClick={() => void laden()} disabled={laedt} laeuft={laedt} title="Modelle vom Server laden">Laden</Knopf>
              </FeldZeile>
              {fehler && <Notiz warn>{fehler}</Notiz>}
              <datalist id="lokale-einbettungen">
                {einbettungen.map((m) => <option key={m.name} value={m.name} />)}
              </datalist>
              <Notiz>Nachladen mit <code>ollama pull</code>: <Eigen>{EINBETTUNGS_VORSCHLAEGE.map((v) => `${v.name} (${v.platz})`).join(' · ')}</Eigen></Notiz>
            </>
          )}
          <Zeile name="Index" hinweis={info.busy || info.error ? index : teile(index, info.provider === 'ollama' ? 'Ollama (lokal)' : info.provider === 'browser' ? 'im Browser' : 'Cloud')} taste="gehirn-index" status>
            <Knopf onClick={() => void rebuildBrainIndex()} taste="gehirn-neu">Neu aufbauen</Knopf>
          </Zeile>
        </Mehr>
      )}
    </>
  );
}
