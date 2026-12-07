// M257/M563: Was der lokale Server (Ollama, eigener Server) WIRKLICH kann — Liste, Ladezustand, Fehler.
// Der Server ist die einzige verlässliche Quelle: Eine Liste im Quelltext veraltet in dem Moment, in dem jemand
// `ollama pull` tippt. KI-Bereich und Gehirn (Einbettungs-Modell) teilen sich diese Abfrage.
import { useEffect, useState } from 'react';
import { useBoard } from '../../store';
import { befrageServer, istEinbettungsModell, type Lage, type OllamaModell } from '../../lib/ollama';

export interface LokaleModelle {
  lokal: OllamaModell[];
  laedt: boolean;
  fehler: string;
  /** M258: nicht nur DASS es scheiterte, sondern WORAN */
  lage: Lage | 'leer' | '';
  /** Wurde der Server schon einmal gefragt? (Vorher sagt die Liste nichts.) */
  gefragt: boolean;
  laden: (still?: boolean) => Promise<void>;
}

/** `aktiv` = der Bereich zeigt gerade Felder eines lokalen Servers — dann wird einmal von selbst nachgesehen */
export function useLokaleModelle(aktiv: boolean): LokaleModelle {
  const ai = useBoard((s) => s.ai);
  const updateAi = useBoard((s) => s.updateAi);
  const [lokal, setLokal] = useState<OllamaModell[]>([]);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState('');
  const [lage, setLage] = useState<Lage | 'leer' | ''>('');
  const [geprueft, setGeprueft] = useState('');

  const laden = async (still = false) => {
    const url = ai.baseUrl?.trim();
    if (!url) { setFehler('Erst die Server-URL eintragen.'); return; }
    setLaedt(true);
    if (!still) { setFehler(''); setLage(''); }
    try {
      const b = await befrageServer(url, ai.provider === 'ollama' ? 'ollama' : 'openai', ai.apiKey);
      setLokal(b.modelle);
      setLage(b.lage === 'ok' && b.modelle.length === 0 ? 'leer' : b.lage);
      setFehler(b.lage === 'fehler' ? (b.text ?? '') : '');
      // Nach dem Anbieterwechsel ist das Feld leer. Steht ein taugliches Modell bereit, wird es eingetragen —
      // eine bestehende Wahl aber nie überschrieben.
      if (!useBoard.getState().ai.model?.trim()) {
        const erstes = b.modelle.find((m) => !istEinbettungsModell(m.name));
        if (erstes) updateAi({ model: erstes.name });
      }
    } finally {
      setGeprueft(`${ai.provider}|${url}`);
      setLaedt(false);
    }
  };

  /* Einmal automatisch nachsehen — wer die Felder öffnet, will die Liste sehen, nicht erst einen Knopf suchen. Kurz
     abwarten: Beim Tippen der Adresse entstünde sonst pro Zeichen eine Anfrage an eine halbfertige URL. */
  useEffect(() => {
    if (!aktiv) return;
    if (ai.provider !== 'ollama' && ai.provider !== 'custom') return;
    if (!ai.baseUrl?.trim()) return;
    if (geprueft === `${ai.provider}|${ai.baseUrl.trim()}`) return;
    const timer = setTimeout(() => void laden(true), 700);
    return () => clearTimeout(timer);
    // `laden` hängt an denselben Werten wie die Bedingung oben
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktiv, ai.provider, ai.baseUrl, geprueft]);

  return { lokal, laedt, fehler, lage, gefragt: geprueft !== '', laden };
}
