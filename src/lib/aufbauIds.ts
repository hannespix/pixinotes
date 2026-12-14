// M603: Aufbau-Schritte (lib/aufbau.ts) zeigen auf Kennungen von Karten, Verbindungen und Strichen. Bekommen diese neue
// Kennungen (Board duplizieren, Stand als Kopie, geteilter Link, Rahmen duplizieren), ziehen die Schritte mit; was nicht
// mitkam, fällt heraus. Klein und ohne Abhängigkeiten — es läuft auch im Start-Paket (Link beim Öffnen).
export function aufbauIdsNeu<T extends { type?: string; data: unknown }>(
  nodes: T[], karte: Map<string, string>, kante?: Map<string, string>, strich?: Map<string, string>,
): T[] {
  const maps: Record<string, Map<string, string> | undefined> = { karte, kante, strich };
  return nodes.map((n) => {
    const l = n.type === 'frame' ? (n.data as { aufbau?: unknown }).aufbau : undefined;
    if (!Array.isArray(l)) return n;
    const aufbau = l.flatMap((s) => {
      const id = s?.ziel ? maps[s.ziel.art]?.get(s.ziel.id) : undefined;
      return id ? [{ ...s, ziel: { ...s.ziel, id } }] : [];
    });
    return { ...n, data: { ...(n.data as object), aufbau } };
  });
}
