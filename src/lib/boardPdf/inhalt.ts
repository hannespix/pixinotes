// M607: Karte → Satz-Blöcke für das Board-PDF. Jede Kartenart bringt ihren VOLLEN Inhalt als echten Text mit
// (Überschriften, Listen, Kästchen, Tabellen, Links); was nur als Bild Sinn hat (Diagramm, Zeitplan-Balken, HTML-App),
// kommt zusätzlich als Aufnahme der Karte. Die Werte stammen aus denselben Quellen wie die übrigen Exporte
// (lib/serialize.ts: Tabellenwerte errechnet, Kontaktzeilen, Ideen in Rangfolge).
import type { Edge } from '@xyflow/react';
import type { CommentThread } from '../../store/typen';
import { doneCol, kanbanCols, type AppNode, type KontaktData, type MinutesData } from '../../types';
import { blasenVon, bubblesDaten, rangfolge } from '../bubbles';
import { EDITOR_GRUND, EDITOR_SCHRIFT } from '../editorFarben';
import { tagesordnung } from '../minutes';
import { formatBytes } from '../parseEmail';
import { inlineText, kontaktZeilen, nodeToText, rechenBlockZeilen, sheetZeilen, type AnyBlock } from '../serialize';
import { kontaktBild } from '../sicher';
import { sprache, t } from '../sprache';
import { aufnahme, bildAusBytes, bildAusQuelle, dateiInhalt } from './bilder';
import type { Lauf, SatzBlock } from './satz';

const en = () => sprache() === 'en';
const loc = () => (en() ? 'en-GB' : 'de-DE');

/** Menschliche Namen der Kartenarten */
export function artName(typ: string | undefined): string {
  const namen: Record<string, string> = {
    note: t('Notiz'), kanban: t('Kanban'), gantt: t('Zeitplan'), calendar: t('Kalender'), sheet: t('Tabelle'),
    file: t('Datei'), image: t('Bild'), minutes: t('Protokoll'), week: t('Wochenplan'), time: t('Zeiterfassung'),
    mermaid: t('Diagramm'), shape: t('Form'), htmlapp: t('HTML-App'), bubbles: t('Ideen-Bubbles'), kontakt: t('Kontakt'), email: t('E-Mail'),
  };
  return namen[typ ?? ''] ?? t('Karte');
}

/** Datum 2026-12-01 → 01.12.2026 (bzw. 01/12/2026) */
export function datum(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** Nur Adressen, die man gefahrlos anklickbar weitergibt (wie lib/serializeFormate.ts) */
function sichereAdresse(h: unknown): string | null {
  if (typeof h !== 'string') return null;
  const s = h.trim();
  if (!/^(https?:|mailto:|tel:)/i.test(s)) return null;
  try { return /^https?:/i.test(s) ? new URL(s).href : encodeURI(decodeURI(s)); } catch { return null; }
}

const farbe = (v: unknown, tab: Record<string, string>): string | undefined => {
  if (typeof v !== 'string' || !v || v === 'default') return undefined;
  if (tab[v]) return tab[v];
  return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
};

/** Inline-Inhalt eines Blocks als Läufe (fett, kursiv, Farben, Links) */
export function laeufe(content: unknown, basis: Partial<Lauf> = {}): Lauf[] {
  if (!content) return [];
  if (typeof content === 'string') return [{ ...basis, text: content }];
  if (!Array.isArray(content)) {
    const o = content as { content?: unknown };
    return o && typeof o === 'object' && o.content !== undefined ? laeufe(o.content, basis) : [{ ...basis, text: inlineText(content) }];
  }
  const aus: Lauf[] = [];
  for (const c of content) {
    if (typeof c === 'string') { aus.push({ ...basis, text: c }); continue; }
    if (!c || typeof c !== 'object') continue;
    const o = c as { type?: string; text?: unknown; styles?: Record<string, unknown>; href?: unknown; content?: unknown };
    if (o.type === 'link') {
      const ziel = sichereAdresse(o.href);
      const innen = laeufe(o.content, ziel ? { ...basis, link: ziel } : basis);
      aus.push(...(innen.length ? innen : [{ ...basis, text: String(o.href ?? ''), ...(ziel ? { link: ziel } : {}) }]));
      continue;
    }
    if (typeof o.text !== 'string') { if (o.content) aus.push(...laeufe(o.content, basis)); continue; }
    const st = o.styles ?? {};
    aus.push({
      ...basis, text: o.text,
      ...(st.bold ? { fett: true } : {}), ...(st.italic ? { kursiv: true } : {}), ...(st.underline ? { unter: true } : {}),
      ...(st.strike ? { durch: true } : {}), ...(st.code ? { code: true } : {}),
      ...(farbe(st.textColor, EDITOR_SCHRIFT) ? { farbe: farbe(st.textColor, EDITOR_SCHRIFT) } : {}),
      ...(farbe(st.backgroundColor, EDITOR_GRUND) ? { grund: farbe(st.backgroundColor, EDITOR_GRUND) } : {}),
    });
  }
  return aus;
}

const txt = (text: string, mehr: Partial<Lauf> = {}): Lauf[] => [{ text, ...mehr }];
const zelle = (text: string, mehr: Partial<Lauf> = {}): Lauf[] => [{ text, ...mehr }];

/** BlockNote-Blöcke (Notiz, Protokoll-Sitzung) → Satz-Blöcke */
export async function notizBloecke(blocks: unknown[] | undefined, o: { ersteUeberschriftWeg?: boolean } = {}): Promise<SatzBlock[]> {
  const aus: SatzBlock[] = [];
  const alle = [...((blocks ?? []) as AnyBlock[])];
  while (alle.length && (alle[alle.length - 1].type === 'paragraph' || !alle[alle.length - 1].type) && !inlineText(alle[alle.length - 1].content) && !alle[alle.length - 1].children?.length) alle.pop();
  if (o.ersteUeberschriftWeg && alle[0]?.type === 'heading') alle.shift();
  const walk = async (bs: AnyBlock[], tiefe: number) => {
    let nummer = 0;
    for (const b of bs) {
      const einzug = tiefe * 16;
      if (b.type === 'numberedListItem') nummer = nummer === 0 ? (Number(b.props?.start) || 1) : nummer + 1; else nummer = 0;
      switch (b.type) {
        case 'heading': {
          const lv = Math.min(3, Math.max(1, Number(b.props?.level ?? 2)));
          aus.push({ art: 'titel', text: inlineText(b.content) || ' ', ebene: (lv + 2) as 3 | 4 | 5 });
          break;
        }
        case 'checkListItem': aus.push({ art: 'text', laeufe: laeufe(b.content), einzug, marke: { art: 'kasten', an: !!b.props?.checked } }); break;
        case 'bulletListItem': aus.push({ art: 'text', laeufe: laeufe(b.content), einzug, marke: { art: 'punkt' } }); break;
        case 'numberedListItem': aus.push({ art: 'text', laeufe: laeufe(b.content), einzug, marke: { art: 'nummer', n: nummer } }); break;
        case 'quote': aus.push({ art: 'text', laeufe: laeufe(b.content), einzug, zitat: true, leise: true }); break;
        case 'codeBlock': aus.push({ art: 'text', laeufe: txt(inlineText(b.content)), einzug, code: true, groesse: 9.4 }); break;
        case 'table': {
          const rows = (b.content as { rows?: Array<{ cells: unknown[] }> } | undefined)?.rows ?? [];
          if (rows.length) aus.push({ art: 'tabelle', zeilen: rows.map((r) => r.cells.map((c) => laeufe((c as { content?: unknown })?.content ?? c))), kopf: false });
          break;
        }
        case 'rechentabelle': {
          const z = rechenBlockZeilen(b.props);
          if (z.length) aus.push({ art: 'tabelle', zeilen: z.map((r) => r.map((c) => zelle(c))), kopf: false });
          break;
        }
        case 'image': {
          const p = (b.props ?? {}) as { url?: string; caption?: string; name?: string };
          const bild = await bildAusQuelle(p.url);
          if (bild) aus.push({ art: 'bild', bild, unterschrift: p.caption || undefined, maxH: 420, pxJePt: 1 });
          else aus.push({ art: 'text', laeufe: txt(`[${t('Bild')}: ${p.caption || p.name || t('ohne Namen')}]`), einzug, leise: true });
          break;
        }
        default: {
          const l = laeufe(b.content);
          if (l.some((x) => x.text.trim())) aus.push({ art: 'text', laeufe: l, einzug });
          else if (tiefe === 0) aus.push({ art: 'abstand', h: 6 });
        }
      }
      if (b.children?.length) await walk(b.children, tiefe + 1);
    }
  };
  await walk(alle, 0);
  return aus;
}

/** Titel einer Karte (für Überschrift, Inhaltsverzeichnis, Dateiname) */
export function kartenTitel(n: AppNode): string {
  const d = (n.data ?? {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  switch (n.type) {
    case 'note': {
      const erste = ((d.blocks as AnyBlock[] | undefined) ?? []).find((b) => inlineText(b.content).trim());
      return erste ? inlineText(erste.content).trim().replace(/\s+/g, ' ').slice(0, 80) : t('Notiz');
    }
    case 'email': return s(d.subject) || t('E-Mail');
    case 'image': return s(d.titel) || s(d.name) || t('Bild');
    case 'file': return s(d.titel) || s(d.name) || t('Datei');
    case 'kontakt': return s(d.name) || s(d.firma) || t('Kontakt');
    case 'shape': return s(d.text).split('\n')[0] || t('Form');
    case 'mermaid': return t('Diagramm');
    default: return s(d.title) || s(d.name) || artName(n.type);
  }
}

export interface KartenHilfe {
  edges: Edge[];
  fontEmbedCSS?: string;
  kommentare: CommentThread[] | null;
}

/** Der Inhalt einer Karte als Satz-Blöcke */
export async function kartenBloecke(n: AppNode, h: KartenHilfe): Promise<SatzBlock[]> {
  const aus: SatzBlock[] = [];
  const d = (n.data ?? {}) as Record<string, unknown>;
  const kartenBild = async (rand = 14) => aufnahme([n], { rand, fontEmbedCSS: h.fontEmbedCSS });
  switch (n.type) {
    case 'note': {
      const blocks = d.blocks as AnyBlock[] | undefined;
      aus.push(...await notizBloecke(blocks, { ersteUeberschriftWeg: true }));
      break;
    }
    case 'email': {
      const von = `${s(d.fromName)}${s(d.fromAddress) ? ` <${s(d.fromAddress)}>` : ''}`;
      if (von) aus.push({ art: 'text', laeufe: [{ text: `${t('Von')}: `, fett: true }, { text: von }] });
      if (s(d.date)) aus.push({ art: 'text', laeufe: [{ text: `${t('Datum')}: `, fett: true }, { text: zeitText(s(d.date)) }] });
      aus.push({ art: 'abstand', h: 4 });
      for (const absatz of s(d.text).split(/\n{2,}/)) if (absatz.trim()) aus.push({ art: 'text', laeufe: txt(absatz.trim()) });
      const anh = Array.isArray(d.attachments) ? (d.attachments as Array<{ name?: string; size?: number }>) : [];
      if (anh.length) {
        aus.push({ art: 'titel', text: t('Anhänge'), ebene: 5 });
        for (const a of anh) aus.push({ art: 'text', laeufe: txt(`${a.name ?? ''}${a.size ? ` (${formatBytes(a.size)})` : ''}`), marke: { art: 'punkt' } });
      }
      break;
    }
    case 'kanban': {
      const k = n.data as import('../../types').KanbanData;
      const cols = kanbanCols(k); const fertig = doneCol(k);
      cols.forEach((col, i) => {
        const items = k.items.filter((it) => Math.min(Math.max(0, it.col), fertig) === i);
        aus.push({ art: 'titel', text: `${col} (${items.length})`, ebene: 4 });
        if (!items.length) aus.push({ art: 'text', laeufe: txt('—'), leise: true });
        for (const it of items) {
          aus.push({ art: 'text', laeufe: [{ text: it.text }], marke: { art: 'kasten', an: i === fertig } });
          const meta = [
            it.due ? `${t('fällig')} ${datum(it.due)}` : '',
            it.who ? `@${it.who}` : '',
            it.prio ? `${t('Priorität')} ${it.prio === 1 ? t('hoch') : it.prio === 2 ? t('mittel') : t('niedrig')}` : '',
          ].filter(Boolean).join(' · ');
          if (meta) aus.push({ art: 'text', laeufe: txt(meta), einzug: 16, leise: true, groesse: 9 });
          if (it.note?.trim()) aus.push({ art: 'text', laeufe: txt(it.note.trim()), einzug: 16, groesse: 9.6 });
          for (const sub of it.subs ?? []) aus.push({ art: 'text', laeufe: txt(sub.text), einzug: 16, marke: { art: 'kasten', an: !!sub.done }, groesse: 9.6 });
        }
      });
      const arch = k.archiv ?? [];
      if (arch.length) {
        aus.push({ art: 'titel', text: `${t('Archiv')} (${arch.length})`, ebene: 4 });
        for (const it of arch) aus.push({ art: 'text', laeufe: txt(`${it.text}${it.who ? ` @${it.who}` : ''}`), marke: { art: 'kasten', an: true }, leise: true });
      }
      break;
    }
    case 'gantt': {
      const g = n.data as import('../../types').GanttData;
      const bild = await kartenBild();
      if (bild) aus.push({ art: 'bild', bild, maxH: 360 });
      if (g.rows.length) {
        aus.push({
          art: 'tabelle', kopf: true,
          zeilen: [
            [zelle(t('Vorgang')), zelle(t('Beginn')), zelle(t('Ende')), zelle(t('Fortschritt')), zelle(t('Wer'))],
            ...g.rows.map((r) => [zelle(`${r.start === r.end ? '◆ ' : ''}${r.name}`), zelle(datum(r.start)), zelle(datum(r.end)), zelle(Number(r.progress) > 0 ? `${Math.round(Number(r.progress))} %` : ''), zelle(r.who ?? '')]),
          ],
        });
      }
      break;
    }
    case 'week': {
      const w = n.data as import('../../types').WeekData;
      // Wochentage in der Sprache der Oberfläche (1. Januar 2024 war ein Montag)
      const tage = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'long' }));
      const cols = w.cols?.length ? w.cols : tage.slice(0, w.days === 7 ? 7 : 5);
      const fmt = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      const slot = (m: number) => w.slots?.[m / 60] ?? `${t('Zeile')} ${m / 60 + 1}`;
      const wann = (e: { start: number; dur: number }) => (w.axis === 'slots'
        ? (e.dur <= 60 ? slot(e.start) : `${slot(e.start)}–${slot(e.start + e.dur - 60)}`)
        : `${fmt(e.start)}–${fmt(e.start + e.dur)}`);
      const eintraege = [...(w.entries ?? [])].sort((a, b) => a.day - b.day || a.start - b.start);
      if (eintraege.length) {
        aus.push({
          art: 'tabelle', kopf: true,
          zeilen: [[zelle(t('Tag')), zelle(w.axis === 'slots' ? t('Zeile') : t('Zeit')), zelle(t('Eintrag')), zelle(t('Wer'))],
            ...eintraege.map((e) => [zelle(cols[e.day] ?? '?'), zelle(wann(e)), zelle(e.text), zelle(e.who ?? '')])],
        });
      } else aus.push({ art: 'text', laeufe: txt('—'), leise: true });
      break;
    }
    case 'minutes': {
      const mn = n.data as MinutesData;
      const sitzungen = [...(mn.entries ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
      for (const e of sitzungen) {
        aus.push({ art: 'titel', text: `${e.title?.trim() || t('Sitzung')} · ${datum(e.date)}`, ebene: 3 });
        if (e.attendees?.trim()) aus.push({ art: 'text', laeufe: [{ text: `${t('Teilnehmende')}: `, fett: true }, { text: e.attendees.trim() }] });
        const tops = tagesordnung(e);
        if (tops.length) {
          aus.push({ art: 'titel', text: t('Tagesordnung'), ebene: 5 });
          tops.forEach((top, i) => aus.push({ art: 'text', laeufe: txt(top.text), marke: { art: 'nummer', n: i + 1 } }));
        }
        const inhalt = await notizBloecke(e.blocks);
        if (inhalt.length) { aus.push({ art: 'titel', text: t('Verlauf und Aufgaben'), ebene: 5 }); aus.push(...inhalt); }
        const bes = e.decisions ?? [];
        if (bes.length) {
          aus.push({ art: 'titel', text: t('Beschlüsse'), ebene: 5 });
          for (const b of bes) aus.push({ art: 'text', laeufe: [{ text: b.text }, ...(b.topText ? [{ text: `  (${b.topText})`, kursiv: true }] : [])], marke: { art: 'punkt' } });
        }
      }
      if (!sitzungen.length) aus.push({ art: 'text', laeufe: txt('—'), leise: true });
      break;
    }
    case 'sheet': {
      const z = sheetZeilen(n.data as import('../../types').SheetData);
      if (z.length) aus.push({ art: 'tabelle', kopf: true, zeilen: z.map((r) => r.map((c) => zelle(c))) });
      else aus.push({ art: 'text', laeufe: txt('—'), leise: true });
      break;
    }
    case 'kontakt': {
      const k = n.data as KontaktData;
      const [, ...rest] = kontaktZeilen(k);
      for (const z of rest) {
        const mail = /^E-Mail: (.+)$/.exec(z); const web = /^Web: (.+)$/.exec(z); const tel = /^Tel\.[^:]*: (.+)$/.exec(z);
        const ziel = mail ? sichereAdresse(`mailto:${mail[1]}`) : web ? sichereAdresse(/^https?:/i.test(web[1]) ? web[1] : `https://${web[1]}`) : tel ? sichereAdresse(`tel:${tel[1].replace(/[^\d+]/g, '')}`) : null;
        const pos = z.indexOf(': ');
        if (ziel && pos > 0) aus.push({ art: 'text', laeufe: [{ text: `${z.slice(0, pos + 2)}` }, { text: z.slice(pos + 2), link: ziel }] });
        else aus.push({ art: 'text', laeufe: txt(z) });
      }
      for (const feld of ['karteVorne', 'karteHinten'] as const) {
        const src = kontaktBild(k[feld]);
        const bild = src ? await bildAusQuelle(src) : null;
        if (bild) aus.push({ art: 'bild', bild, anteil: 0.6, maxH: 240, pxJePt: 1 });
      }
      break;
    }
    case 'bubbles': {
      const b = bubblesDaten(n.data as never);
      if (b.frage?.trim()) aus.push({ art: 'text', laeufe: txt(b.frage.trim(), { kursiv: true }) });
      const blasen = rangfolge(blasenVon(b, ''));
      const zeile = (x: (typeof blasen)[number]) => ({
        art: 'text' as const, marke: { art: 'punkt' as const },
        laeufe: [{ text: x.text }, ...(x.mal > 1 ? [{ text: ` (${x.mal}×)` }] : []), ...(x.punkte ? [{ text: ` – ${x.punkte} ${x.punkte === 1 ? t('Punkt') : t('Punkte')}`, fett: true }] : [])],
      });
      const gruppen = Object.entries(b.gruppen).filter(([, g]) => g && !g.weg).sort((a, c) => a[1].t - c[1].t);
      for (const [id, g] of gruppen) {
        const drin = blasen.filter((x) => x.gruppe === id);
        if (!drin.length) continue;
        aus.push({ art: 'titel', text: g.name || t('Gruppe'), ebene: 4 });
        aus.push(...drin.map(zeile));
      }
      const frei = blasen.filter((x) => !x.gruppe);
      if (frei.length) {
        if (gruppen.length) aus.push({ art: 'titel', text: t('Ohne Gruppe'), ebene: 4 });
        aus.push(...frei.map(zeile));
      }
      if (!blasen.length) aus.push({ art: 'text', laeufe: txt('—'), leise: true });
      break;
    }
    case 'mermaid': {
      const bild = await kartenBild(10);
      if (bild) aus.push({ art: 'bild', bild });
      else aus.push({ art: 'text', laeufe: txt(String(d.code ?? '')), code: true, groesse: 9 });
      break;
    }
    case 'htmlapp': {
      aus.push({ art: 'text', laeufe: txt(`${t('Eigene App')} „${s(d.name)}“ – ${t('läuft nur live auf dem Board.')}`), leise: true });
      const bild = await kartenBild(10);
      if (bild) aus.push({ art: 'bild', bild, maxH: 420 });
      break;
    }
    case 'calendar': {
      const bild = await kartenBild(10);
      if (bild) aus.push({ art: 'bild', bild, maxH: 420 });
      break;
    }
    case 'image': {
      const inhalt = await dateiInhalt(n);
      const bild = inhalt ? await bildAusBytes(inhalt.bytes, inhalt.mime) : await bildAusQuelle(d.src);
      if (bild) aus.push({ art: 'bild', bild, unterschrift: s(d.titel) && s(d.name) ? s(d.name) : undefined, pxJePt: 1 });
      else aus.push({ art: 'text', laeufe: txt(t('Das Bild liegt nicht auf diesem Gerät.')), leise: true });
      if (s(d.ocrText)) aus.push({ art: 'text', laeufe: txt(s(d.ocrText)), leise: true, groesse: 9 });
      break;
    }
    case 'file': {
      const name = s(d.name);
      aus.push({ art: 'text', laeufe: txt(`${t('Datei')}: ${name}${typeof d.size === 'number' ? ` (${formatBytes(d.size as number)})` : ''}`), leise: true });
      const inhalt = await dateiInhalt(n);
      if (inhalt && (inhalt.mime === 'application/pdf' || /\.pdf$/i.test(name))) {
        aus.push({ art: 'pdf', bytes: inhalt.bytes, name });
      } else if (inhalt && (/^image\//.test(inhalt.mime) || /\.(png|jpe?g|gif|webp)$/i.test(name))) {
        const bild = await bildAusBytes(inhalt.bytes, inhalt.mime || 'image/png');
        if (bild) aus.push({ art: 'bild', bild, pxJePt: 1 });
      } else if (!inhalt) {
        aus.push({ art: 'text', laeufe: txt(t('Der Inhalt dieser Datei liegt nicht auf diesem Gerät.')), leise: true });
      }
      break;
    }
    case 'shape':
      if (s(d.text)) aus.push({ art: 'text', laeufe: txt(s(d.text)) });
      break;
    default: {
      const text = nodeToText(n);
      for (const z of text.split('\n').slice(1)) if (z.trim()) aus.push({ art: 'text', laeufe: txt(z) });
    }
  }
  // Eigenschaften (schlüssel: wert)
  const attrs = d.attrs as Record<string, string> | undefined;
  if (attrs && Object.keys(attrs).length) {
    aus.push({ art: 'tabelle', kopf: false, zeilen: Object.entries(attrs).map(([k, v]) => [zelle(k, { fett: true }), zelle(String(v))]) });
  }
  // Kommentare
  const threads = (h.kommentare ?? []).filter((c) => c.nodeId === n.id && c.msgs?.length);
  if (threads.length) {
    aus.push({ art: 'titel', text: `${t('Kommentare')} (${threads.length})`, ebene: 5 });
    for (const c of threads) {
      c.msgs.forEach((m, i) => {
        const kopf = `${m.author || t('Unbekannt')}, ${zeitText(m.at)}${c.seite ? ` · ${t('Seite')} ${c.seite}` : ''}${i === 0 && c.resolved ? ` · ${t('erledigt')}` : ''}: `;
        aus.push({ art: 'text', laeufe: [{ text: kopf, fett: true }, { text: m.text }], einzug: i === 0 ? 0 : 16, groesse: 9.4, ...(c.resolved ? { leise: true } : {}) });
      });
    }
  }
  return aus;
}

const s = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function zeitText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(loc(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
