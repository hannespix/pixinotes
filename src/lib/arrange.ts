// Maße, freie Plätze und Rahmen-Mitglieder der Karten. Das Anordnen selbst (Fluss, Raster, Bahnen …) steht seit M615 in
// anordnen.ts und lädt nach.
import type { AppNode } from '../types';

const DEF_W: Record<string, number> = {
  note: 280, email: 320, image: 260, file: 240, kanban: 440, portal: 200,
  shape: 160, mermaid: 400, gantt: 580, calendar: 460, pdf: 280,
};
const DEF_H: Record<string, number> = {
  note: 170, email: 240, image: 200, file: 120, kanban: 260, portal: 150,
  shape: 70, mermaid: 270, gantt: 250, calendar: 350, pdf: 300,
};

interface Size { w: number; h: number }
export function sizeOf(n: AppNode): Size {
  return {
    w: n.measured?.width ?? (typeof n.width === 'number' ? n.width : undefined) ?? DEF_W[n.type ?? ''] ?? 280,
    h: n.measured?.height ?? (typeof n.height === 'number' ? n.height : undefined) ?? DEF_H[n.type ?? ''] ?? 170,
  };
}

/**
 * Freien Platz für eine neue Karte suchen (M130): Wunschposition behalten,
 * wenn dort nichts liegt — sonst in wachsenden Ringen darum die nächste
 * kollisionsfreie Stelle finden. So landet kein neues (KI-)Modul mehr
 * einfach ÜBER bestehenden Karten.
 */
export function findFreeSpot(
  existing: AppNode[],
  desired: { x: number; y: number },
  size: { w: number; h: number },
  gap = 48,
): { x: number; y: number } {
  const rects = existing
    // Rahmen zählen nicht als Hindernis — IN einen Frame legen ist erwünscht (M149)
    .filter((n) => !n.archived && n.type !== 'frame')
    .map((n) => { const s = sizeOf(n); return { x: n.position.x, y: n.position.y, w: s.w, h: s.h }; });
  const collides = (x: number, y: number) => rects.some((r) =>
    x < r.x + r.w + gap && x + size.w + gap > r.x && y < r.y + r.h + gap && y + size.h + gap > r.y);
  if (!collides(desired.x, desired.y)) return desired;
  const STEP = 80;
  for (let ring = 1; ring <= 40; ring++) {
    const r = ring * STEP;
    const samples = Math.max(8, ring * 6);
    for (let i = 0; i < samples; i++) {
      // Start rechts (Leserichtung), dann im Uhrzeigersinn; leicht gestaucht,
      // damit die Suche eher in die Breite als in die Tiefe ausweicht
      const a = (i / samples) * 2 * Math.PI;
      const x = desired.x + Math.cos(a) * r;
      const y = desired.y + Math.sin(a) * r * 0.8;
      if (!collides(x, y)) return { x, y };
    }
  }
  return desired;
}

/** Mitglieder eines Rahmens (M150): alle Karten, deren MITTELPUNKT im Rahmen
 *  liegt — sie gelten als „eingefangen" und wandern mit dem Rahmen mit.
 *  includeFrames: auch KLEINERE Rahmen einsammeln (verschachtelte Bereiche). */
export function frameMembers(frame: AppNode, nodes: AppNode[], includeFrames = false, mitArchiv = false): AppNode[] {
  const fs = sizeOf(frame);
  const fArea = fs.w * fs.h;
  return nodes.filter((n) => {
    // M390 `mitArchiv`: Beim BEWEGEN des Rahmens wandern auch archivierte Karten mit — sonst lagen sie nach dem
    // Zurückholen außerhalb. Zählen und Anordnen sehen sie weiterhin nicht.
    if (n.id === frame.id || (n.archived && !mitArchiv)) return false;
    if (n.type === 'frame') {
      if (!includeFrames) return false;
      const os = sizeOf(n);
      if (os.w * os.h >= fArea) return false; // nur kleinere Rahmen sind Mitglieder
    }
    const s = sizeOf(n);
    const cx = n.position.x + s.w / 2;
    const cy = n.position.y + s.h / 2;
    return cx >= frame.position.x && cx <= frame.position.x + fs.w
      && cy >= frame.position.y && cy <= frame.position.y + fs.h;
  });
}
