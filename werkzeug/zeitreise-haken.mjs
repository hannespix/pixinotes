// M612: Eine Prüfreihe so laufen lassen, als wäre heute in N Tagen (`node werkzeug/alle-pruefungen.mjs … --zeitreise 60`).
//
// Reihen mit festen Terminen („bis 15.12.2026") laufen grün, bis der Tag vorbei ist – dann wird der Nachtlauf rot, ohne
// dass sich in der App etwas geändert hat (m465). Mit diesem Haken sieht man das vorher. Verschoben wird die Uhr in Node
// (die Reihe und ihre nachgebauten Server) und in jeder Seite; Timer und performance.now laufen normal weiter. Reihen, die
// ihre Uhr selbst feststellen, bleiben bei ihrer. Nicht verschoben: Worker, die Datei-Zeiten des Rechners und Programme,
// die eine Reihe selbst startet – m463 C6 (MCP-Server) ist auf Zeitreise deshalb rot, ohne dass ein Termin abläuft.
import { chromium } from 'playwright-core';

const TAGE = Number(process.env.PN_ZEITREISE || 0);
/** Läuft in Node und – als Text übergeben – in jeder Seite */
const verschieben = (ms) => {
  if (globalThis.__zeitreise) return;
  globalThis.__zeitreise = ms;
  const Echt = Date; const jetzt = Echt.now.bind(Echt);
  Echt.now = () => jetzt() + ms;
  globalThis.Date = new Proxy(Echt, {
    construct: (T, a, neu) => Reflect.construct(T, a.length ? a : [jetzt() + ms], neu),
    apply: () => new Echt(jetzt() + ms).toString(),
  });
};
if (TAGE) {
  const ms = TAGE * 86_400_000;
  verschieben(ms);
  const vorbereiten = async (ctx) => { await ctx.addInitScript(verschieben, ms); return ctx; };
  const starten = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const b = await starten(...a);
    const kontext = b.newContext.bind(b);
    b.newContext = async (...k) => vorbereiten(await kontext(...k));
    // browser.newPage legt den Kontext innen an – hier über den eigenen, damit auch er die Uhr bekommt
    b.newPage = async (...k) => { const c = await b.newContext(...k); const p = await c.newPage(); const zu = p.close.bind(p); p.close = async (...z) => { await zu(...z); await c.close().catch(() => {}); }; return p; };
    return b;
  };
  const dauerhaft = chromium.launchPersistentContext.bind(chromium);
  chromium.launchPersistentContext = async (...a) => vorbereiten(await dauerhaft(...a));
  console.log(`[zeitreise] heute ist der ${new Date().toLocaleDateString('de-DE')} (+${TAGE} Tage)`);
}
