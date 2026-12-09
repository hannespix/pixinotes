// M443/M565: Was beide MCP-Builds teilen (werkzeug/mcp-bauen.mjs → stdio für Node, werkzeug/mcp-fern-bauen.mjs →
// Streamable HTTP für eine Edge Function): Die Modul-Logik kommt direkt aus src/ (kiPlan, kiModule, nodes, arrange …);
// jeder Import von src/store.ts wird auf den schlanken Ersatz mcp/storeShim.ts umgelenkt.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const wurzel = fileURLToPath(new URL('..', import.meta.url));
const storeDatei = path.join(wurzel, 'src', 'store.ts');
const ersatz = path.join(wurzel, 'mcp', 'storeShim.ts');

export const umlenken = {
  name: 'store-ersatz',
  setup(b) {
    b.onResolve({ filter: /store$/ }, (args) => {
      const ziel = path.resolve(args.resolveDir, args.path);
      if (ziel === storeDatei.replace(/\.ts$/, '') || ziel === storeDatei) return { path: ersatz };
      return undefined;
    });
  },
};

/**
 * Was Bibliotheken der App beim Laden vom Browser erwarten (Sprache, Speicher) — im Server leer.
 * Jede Zeile setzt nur, was fehlt, und scheitert still: In Deno gibt es einen Teil davon schon (navigator,
 * addEventListener), anderes ist dort nur lesbar.
 */
export const browserErsatz = `
(() => {
  const g = globalThis;
  const fehlt = (n) => { try { return typeof g[n] === 'undefined' || g[n] === null; } catch { return true; } };
  const setze = (n, w) => { try { Object.defineProperty(g, n, { value: w, configurable: true, writable: true }); } catch { try { g[n] = w; } catch { /* nur lesbar */ } } };
  if (fehlt('localStorage')) { const m = new Map(); setze('localStorage', { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: () => null, length: 0 }); }
  if (fehlt('window')) setze('window', g);
  if (typeof g.addEventListener !== 'function') setze('addEventListener', () => {});
  if (typeof g.removeEventListener !== 'function') setze('removeEventListener', () => {});
  if (typeof g.dispatchEvent !== 'function') setze('dispatchEvent', () => true);
  if (fehlt('location')) setze('location', { protocol: 'file:', origin: '', pathname: '/', search: '', hash: '', href: '' });
  if (fehlt('navigator')) setze('navigator', { language: 'de-DE', languages: ['de-DE'], userAgent: 'server' });
  if (fehlt('document')) setze('document', { documentElement: { lang: 'de', dataset: {}, style: { setProperty() {} } }, addEventListener() {}, removeEventListener() {}, querySelector: () => null, createElement: () => ({ style: {}, getContext: () => null }) });
})();
`;

export const importMetaEnv = JSON.stringify({ MODE: 'production', DEV: false, PROD: true, BASE_URL: '/' });
