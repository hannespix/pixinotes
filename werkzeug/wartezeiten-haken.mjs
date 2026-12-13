// M585: Misst beim Lauf einer Prüfreihe, wie lange sie WIRKLICH in waitForTimeout steht – je Quelltextzeile, mit
// Schleifen und Hilfsfunktionen (die statische Liste in werkzeug/wartezeiten.mjs zählt jede Stelle nur einmal).
//
//   node werkzeug/wartezeiten.mjs --messen m383        (startet die Reihe mit diesem Haken)
//   node --import ./werkzeug/wartezeiten-haken.mjs pruefungen/m383-….mjs
//
// Am Ende steht auf stderr: Gesamtzeit der Reihe, Summe der festen Pausen und die Zeilen mit der größten Summe.
// Der Haken ändert nichts am Ablauf (er misst nur).
import { chromium } from 'playwright-core';

const t0 = Date.now();
const je = new Map();   // "datei:zeile" → { ms, n }
let gepatcht = false;
const quelle = () => {
  const z = new Error().stack.split('\n').slice(2).find((l) => /pruefungen[\\/]/.test(l) && !/wartezeiten-haken/.test(l));
  return z ? z.replace(/^.*pruefungen[\\/]/, '').replace(/:\d+\)?$/, '') : '?';
};
const patchen = (obj) => {
  if (gepatcht || !obj) return;
  const proto = Object.getPrototypeOf(obj);
  const alt = proto.waitForTimeout;
  if (typeof alt !== 'function') return;
  gepatcht = true;
  proto.waitForTimeout = async function (ms) {
    const ort = quelle(); const t = Date.now();
    try { return await alt.call(this, ms); } finally {
      const e = je.get(ort) ?? { ms: 0, n: 0 }; e.ms += Date.now() - t; e.n += 1; je.set(ort, e);
    }
  };
  // Frames teilen die Methode nicht mit Seiten – mainFrame() hat eigene
  try { const f = obj.mainFrame?.(); if (f) { const fp = Object.getPrototypeOf(f); const fa = fp.waitForTimeout; if (fa) fp.waitForTimeout = async function (ms) { const ort = quelle(); const t = Date.now(); try { return await fa.call(this, ms); } finally { const e = je.get(ort) ?? { ms: 0, n: 0 }; e.ms += Date.now() - t; e.n += 1; je.set(ort, e); } }; } } catch { /* ohne Frame */ }
};
const kontextHaken = (ctx) => {
  if (!ctx || ctx.__wzHaken) return ctx;
  ctx.__wzHaken = true;
  const np = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => { const p = await np(...a); patchen(p); return p; };
  ctx.on?.('page', patchen);
  for (const p of ctx.pages?.() ?? []) patchen(p);
  return ctx;
};
const browserHaken = (b) => {
  const nc = b.newContext.bind(b);
  b.newContext = async (...a) => kontextHaken(await nc(...a));
  const np = b.newPage.bind(b);
  b.newPage = async (...a) => { const p = await np(...a); patchen(p); return p; };
  return b;
};
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...a) => browserHaken(await launch(...a));
const lpc = chromium.launchPersistentContext.bind(chromium);
chromium.launchPersistentContext = async (...a) => kontextHaken(await lpc(...a));

process.on('exit', () => {
  const summe = [...je.values()].reduce((a, e) => a + e.ms, 0);
  const zeilen = [...je].sort((a, b) => b[1].ms - a[1].ms).slice(0, 15);
  process.stderr.write(`\n[wartezeiten] Lauf ${((Date.now() - t0) / 1000).toFixed(1)} s · davon feste Pausen ${(summe / 1000).toFixed(1)} s\n`);
  for (const [ort, e] of zeilen) process.stderr.write(`[wartezeiten]   ${(e.ms / 1000).toFixed(1).padStart(6)} s  ${String(e.n).padStart(4)}×  ${ort}\n`);
});
