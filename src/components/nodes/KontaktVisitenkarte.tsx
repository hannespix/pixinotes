// M575: Die Visitenkarte an der Kontakt-Karte — die Bild-Seite, das Menü zum Anhängen und die Vorschläge nach dem
// Lesen. Nachgeladen (KontaktCard.tsx bleibt im Start-Paket klein); die Arbeit liegt in lib/visitenkarte.ts.
//
// Bild-Seite: die Karte im eigenen Seitenverhältnis, ruhig auf der Fläche der Kontakt-Karte. Ein Klick auf die
// markierte Karte öffnet die Lupe (M264). Bedienung (Daten, Seite, Lupe, ⋯) nur im Fokus (M421, `.kontakt-tools`).
import { useEffect, useRef, useState } from 'react';
import { useBoard } from '../../store';
import type { KontaktData } from '../../types';
import { kontaktBild } from '../../lib/sicher';
import { useVkStand, vorschlagVerwerfen } from '../../lib/visitenkarteStand';
import { vkFeldName } from '../../lib/visitenkarteStand';
import { aiReady } from '../../lib/ai';
import { BildLupe } from './BildLupe';
import { BILD_BEARBEITEN } from '../BildEditorHost';
import { triggerDownload } from '../../lib/download';
import { ICheck, ICopy, ICrop, IDrehen, IImage, IMore, IPerson, IPlus, IReload, ITrash, IWand, IX } from '../Icons';

const boardJetzt = () => useBoard.getState().activeId;
type VkSeite = 'vorne' | 'hinten';
/** Die Arbeit (Bild, Erkennung, Lesen, KI) lädt erst beim Handgriff — die Bild-Seite selbst braucht sie nicht */
const arbeit = () => import('../../lib/visitenkarte');
/** M577: Daten über einen Pfeil (Notiz → Kontakt …) — die Wahl unter mehreren Personen beantwortet die Übernahme */
const pfeil = () => import('../../lib/pfeilUebernahme');
const KI_NAMEN: Record<string, string> = { free: 'den Gratis-KI-Dienst', openrouter: 'OpenRouter', anthropic: 'Anthropic', openai: 'OpenAI', ollama: 'Ollama (eigener Rechner)', custom: 'den eingerichteten KI-Server' };

/** Erstes Bild aus einer Ablage (Ziehen, Einfügen) */
export function bildAus(dt: DataTransfer | null): File | null {
  if (!dt) return null;
  const f = Array.from(dt.files ?? []).find((x) => x.type.startsWith('image/'));
  if (f) return f;
  for (const it of Array.from(dt.items ?? [])) if (it.kind === 'file' && it.type.startsWith('image/')) { const x = it.getAsFile(); if (x) return x; }
  return null;
}

/** Anhängen über die nachgeladene Arbeit — mit dem Board, auf dem die Karte gerade liegt */
export function anhaengen(id: string, quelle: Blob, seite: VkSeite): void {
  const b = boardJetzt();
  void arbeit().then((m) => m.visitenkarteAnhaengen(b, id, quelle, seite));
}

/** Menü „Visitenkarte": Foto aufnehmen (Telefon), Bild wählen, aus der Zwischenablage — oder ziehen/Strg+V */
export function VkMenue({ id, seite, onZu }: { id: string; seite: VkSeite; onZu: () => void }) {
  const showToast = useBoard((s) => s.showToast);
  const dateiRef = useRef<HTMLInputElement>(null);
  const kameraRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const finger = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const nimm = (f: Blob | null | undefined) => { if (!f) return; onZu(); anhaengen(id, f, seite); };
  useEffect(() => {
    // Solange das Menü offen ist, fügt Strg+V ein Bild als Visitenkarte ein (vor dem Board, das sonst eine Bild-Karte anlegte)
    const einfuegen = (e: ClipboardEvent) => {
      const f = bildAus(e.clipboardData);
      if (!f) return;
      e.preventDefault(); e.stopImmediatePropagation();
      nimm(f);
    };
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onZu(); } };
    const daneben = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      // der Knopf, der das Menü öffnet, schließt es selbst (sonst ginge es zu und sofort wieder auf)
      if (boxRef.current && !boxRef.current.contains(t) && !t?.closest?.('[data-taste="vk-knopf"], [data-taste="vk-rueckseite"], [data-taste="vk-vorderseite"]')) onZu();
    };
    window.addEventListener('paste', einfuegen, true);
    window.addEventListener('keydown', taste, true);
    document.addEventListener('pointerdown', daneben, true);
    boxRef.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => { window.removeEventListener('paste', einfuegen, true); window.removeEventListener('keydown', taste, true); document.removeEventListener('pointerdown', daneben, true); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ausZwischenablage = async () => {
    try {
      const teile = await navigator.clipboard.read();
      for (const t of teile) {
        const art = t.types.find((x) => x.startsWith('image/'));
        if (art) { nimm(await t.getType(art)); return; }
      }
      showToast('In der Zwischenablage liegt kein Bild.');
    } catch {
      showToast('Der Browser gibt die Zwischenablage nicht frei – Strg+V drücken, solange das Menü offen ist.', false, 6000);
    }
  };
  return (
    <div className="vk-menue nodrag nowheel" ref={boxRef} role="menu" aria-label={seite === 'hinten' ? 'Rückseite der Visitenkarte' : 'Visitenkarte anhängen'} onPointerDown={(e) => e.stopPropagation()}>
      <div className="vk-menue-titel">{seite === 'hinten' ? 'Rückseite der Visitenkarte' : 'Visitenkarte anhängen'}</div>
      {finger && <button role="menuitem" data-taste="vk-kamera" onClick={() => kameraRef.current?.click()}><IImage size={14} /> Foto aufnehmen</button>}
      <button role="menuitem" data-taste="vk-datei" onClick={() => dateiRef.current?.click()}><IPlus size={14} /> Bild wählen …</button>
      <button role="menuitem" data-taste="vk-zwischenablage" onClick={() => void ausZwischenablage()}><ICopy size={14} /> Aus der Zwischenablage</button>
      <p className="vk-menue-hinweis">Oder ein Bild auf die Karte ziehen · Strg+V. Gelesen wird auf diesem Gerät, das Bild bleibt hier.</p>
      <input ref={dateiRef} type="file" accept="image/*" hidden data-taste="vk-datei-feld" onChange={(e) => { nimm(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={kameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { nimm(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

/** Bedienung der Bild-Seite: Daten zeigen, Seite wechseln, Lupe, ⋯ (zuschneiden, neu lesen, KI, Rückseite, entfernen) */
export function VkWerkzeug({ id, k, rueck, setRueck, lupe, setLupe, selected, darf, onDaten }: {
  id: string; k: KontaktData; rueck: boolean; setRueck: (r: boolean) => void; lupe: boolean; setLupe: (l: boolean) => void;
  selected: boolean; darf: boolean; onDaten: () => void;
}) {
  const stand = useVkStand(id);
  const [mehr, setMehr] = useState(false);
  const [menue, setMenue] = useState<VkSeite | null>(null);
  const [kiFrage, setKiFrage] = useState(false);
  const showToast = useBoard((s) => s.showToast);
  const ai = useBoard((s) => s.ai);
  const vorne = kontaktBild(k.karteVorne);
  const hinten = kontaktBild(k.karteHinten);
  const seite: VkSeite = rueck && hinten ? 'hinten' : 'vorne';
  const bild = seite === 'hinten' ? hinten : vorne;
  const wer = k.name || k.firma || 'Kontakt';
  useEffect(() => { if (!selected) { setMehr(false); setKiFrage(false); } }, [selected]);
  if (!bild) return null;
  const zu = () => { setMehr(false); setKiFrage(false); };
  const los = (f: (m: Awaited<ReturnType<typeof arbeit>>, b: string) => unknown) => { const b = boardJetzt(); void arbeit().then((m) => f(m, b)); };
  return (
    <>
      <div className="kontakt-tools vk-tools">
        <button className="kontakt-knopf nodrag" data-taste="vk-daten" onClick={onDaten} title="Kontaktdaten zeigen" aria-label="Kontaktdaten zeigen"><IPerson size={15} /></button>
        {hinten && <button className="kontakt-knopf nodrag" data-taste="vk-seite" onClick={() => setRueck(!rueck)} title={rueck ? 'Vorderseite zeigen' : 'Rückseite zeigen'} aria-label={rueck ? 'Vorderseite zeigen' : 'Rückseite zeigen'}><IDrehen size={15} /></button>}
        <button className="kontakt-knopf nodrag" data-taste="vk-lupe" onClick={() => setLupe(true)} title="Groß ansehen und zoomen" aria-label="Visitenkarte groß ansehen">⤢</button>
        <button className="kontakt-knopf nodrag" data-taste="vk-mehr" onClick={() => setMehr(!mehr)} title="Mehr zur Visitenkarte" aria-label="Mehr zur Visitenkarte" aria-expanded={mehr}><IMore size={15} /></button>
      </div>
      {mehr && (
        <div className="vk-menue vk-mehr nodrag nowheel" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          {kiFrage ? (
            <div className="vk-ki-frage">
              <p>Das Bild der Visitenkarte und der erkannte Text gehen an {KI_NAMEN[ai.provider] ?? 'den KI-Dienst'}. Sonst bleibt alles auf diesem Gerät.</p>
              <button role="menuitem" data-taste="vk-ki-senden" onClick={() => { zu(); los((m, b) => m.visitenkarteKi(b, id)); }}><IWand size={14} /> Senden und lesen</button>
              <button role="menuitem" onClick={() => setKiFrage(false)}><IX size={14} /> Abbrechen</button>
            </div>
          ) : (
            <>
              {darf && <button role="menuitem" data-taste="vk-zuschneiden" onClick={() => { zu(); window.dispatchEvent(new CustomEvent(BILD_BEARBEITEN, { detail: { id, feld: seite === 'hinten' ? 'karteHinten' : 'karteVorne' } })); }}><ICrop size={14} /> Zuschneiden und gerade richten</button>}
              {darf && <button role="menuitem" data-taste="vk-neu-lesen" disabled={!!stand.liest} onClick={() => { zu(); los((m, b) => m.visitenkarteNeuLesen(b, id)); }}><IReload size={14} /> Noch einmal lesen</button>}
              {darf && aiReady(ai) && <button role="menuitem" data-taste="vk-ki" disabled={!!stand.liest} onClick={() => setKiFrage(true)}><IWand size={14} /> Mit KI genauer lesen …</button>}
              {typeof k.karteText === 'string' && k.karteText.trim() && (
                <button role="menuitem" data-taste="vk-text-kopieren" onClick={() => { zu(); void navigator.clipboard.writeText(k.karteText ?? '').then(() => showToast('Erkannten Text der Visitenkarte kopiert'), () => showToast('Kopieren ging nicht')); }}><ICopy size={14} /> Erkannten Text kopieren</button>
              )}
              {darf && <button role="menuitem" data-taste="vk-rueckseite" onClick={() => { zu(); setMenue('hinten'); }}><IPlus size={14} /> {hinten ? 'Rückseite ersetzen …' : 'Rückseite hinzufügen …'}</button>}
              {darf && <button role="menuitem" data-taste="vk-vorderseite" onClick={() => { zu(); setMenue('vorne'); }}><IImage size={14} /> Vorderseite ersetzen …</button>}
              <button role="menuitem" data-taste="vk-herunterladen" onClick={() => { zu(); triggerDownload(bild, `Visitenkarte ${wer}${seite === 'hinten' ? ' Rueckseite' : ''}.jpg`.replace(/[^\w .-]/g, '_')); }}><ICheck size={14} /> Bild herunterladen</button>
              {darf && <button role="menuitem" className="gefahr" data-taste="vk-entfernen" onClick={() => { zu(); if (seite === 'vorne' && !hinten) onDaten(); if (seite === 'hinten') setRueck(false); los((m, b) => m.visitenkarteEntfernen(b, id, seite)); }}><ITrash size={14} /> {seite === 'hinten' ? 'Rückseite entfernen' : 'Visitenkarte entfernen'}</button>}
            </>
          )}
        </div>
      )}
      {menue && <VkMenue id={id} seite={menue} onZu={() => setMenue(null)} />}
      {lupe && <BildLupe quelle={bild} name={`Visitenkarte ${wer}`} onClose={() => setLupe(false)} />}
    </>
  );
}

/** Unter den Daten: „wird gelesen", Hinweise und Vorschläge (Felder, in denen schon etwas stand) */
export function VkHinweise({ id, darf }: { id: string; darf: boolean }) {
  const stand = useVkStand(id);
  const v = stand.vorschlaege ?? [];
  const wahl = stand.wahl;
  if (!stand.liest && !stand.hinweis && !v.length && !wahl) return null;
  // M577: Vorschläge können auch aus einer verbundenen Notiz, Mail oder einem Bild kommen
  const aus = stand.quelle ? `Aus ${stand.quelle}` : 'Von der Visitenkarte';   // „Von der Visitenkarte – hier stand schon etwas:" bleibt wörtlich
  return (
    <div className="vk-hinweise nodrag nowheel" onPointerDown={(e) => e.stopPropagation()}>
      {stand.liest && <p className="vk-status" role="status">{stand.liest === 'ki' ? 'Die KI liest die Visitenkarte …' : stand.liest === 'pfeil' ? 'Verbundene Karte wird gelesen …' : 'Visitenkarte wird gelesen …'}</p>}
      {wahl && (
        <div className="vk-vorschlaege vk-wahl" role="group" aria-label="Welche Person gehört zu diesem Kontakt?">
          <p className="vk-vorschlaege-titel">{wahl.titel}</p>
          {wahl.kandidaten.map((k, i) => (
            <div className="vk-vorschlag" key={`w${i}`}>
              <div className="vk-vorschlag-text">
                <span className="vk-neu-wert" translate="no">{k.label}</span>
                {k.unter && <span className="vk-alt" translate="no">{k.unter}</span>}
              </div>
              {darf && (
                <span className="vk-vorschlag-knoepfe">
                  <button className="kontakt-dazu" data-taste="pfeil-wahl" onClick={() => void pfeil().then((m) => m.wahlTreffen(id, i))}>Übernehmen</button>
                </span>
              )}
            </div>
          ))}
          {darf && (
            <div className="vk-vorschlag-alle">
              <button className="kontakt-dazu" data-taste="pfeil-wahl-keine" onClick={() => void pfeil().then((m) => m.wahlTreffen(id, null))}>Keine davon</button>
            </div>
          )}
        </div>
      )}
      {stand.hinweis && <p className="vk-status">{stand.hinweis}</p>}
      {v.length > 0 && (
        <div className="vk-vorschlaege" role="group" aria-label={stand.quelle ? `Vorschläge aus ${stand.quelle}` : 'Vorschläge aus der Visitenkarte'}>
          <p className="vk-vorschlaege-titel">{`${aus} – hier stand schon etwas:`}</p>
          {v.map((x, i) => (
            <div className="vk-vorschlag" key={`${x.feld}${i}`} data-feld={x.feld}>
              <div className="vk-vorschlag-text">
                <span className="vk-feld">{vkFeldName(x.feld)}</span>
                <span className="vk-neu-wert" translate="no">{x.feld === 'telefone' || x.feld === 'emails' || x.feld === 'notiz' ? `+ ${x.neu}` : x.neu}</span>
                {x.feld !== 'telefone' && x.feld !== 'emails' && x.feld !== 'notiz' && <span className="vk-alt" translate="no">bisher: {x.alt}</span>}
              </div>
              {darf && (
                <span className="vk-vorschlag-knoepfe">
                  <button className="kontakt-dazu" data-taste="vk-annehmen" onClick={() => { const b = boardJetzt(); void arbeit().then((m) => m.vorschlagAnnehmen(b, id, i)); }}>{x.feld === 'telefone' || x.feld === 'emails' || x.feld === 'notiz' ? 'Dazunehmen' : 'Übernehmen'}</button>
                  <button className="kontakt-dazu" data-taste="vk-verwerfen" onClick={() => vorschlagVerwerfen(id, i)}>Verwerfen</button>
                </span>
              )}
            </div>
          ))}
          {darf && v.length > 1 && (
            <div className="vk-vorschlag-alle">
              <button className="kontakt-dazu" data-taste="vk-alle-annehmen" onClick={() => { const b = boardJetzt(); void arbeit().then((m) => m.vorschlagAnnehmen(b, id, 'alle')); }}>Alle übernehmen</button>
              <button className="kontakt-dazu" data-taste="vk-alle-verwerfen" onClick={() => vorschlagVerwerfen(id, 'alle')}>Alle verwerfen</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
