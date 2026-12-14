// M603: Aufbau-Schritte (lib/aufbau.ts) zeigen auf Kennungen von Karten, Verbindungen und Strichen. Bekommen diese neue
// Kennungen (Board duplizieren, Stand als Kopie, geteilter Link, Rahmen duplizieren), ziehen die Schritte mit; was nicht
// mitkam, fällt heraus. Klein und ohne Abhängigkeiten — es läuft auch im Start-Paket (Link beim Öffnen).
// M604: Punkte und Ausschnitte (`nach`, `ansicht`) beziehen sich auf den Rahmen — sie bleiben, wie sie sind. Ein
// Kamera-Schritt des ganzen Boards zeigt auf `#board` (keine Karte); der bleibt ebenso.
type Maps = Record<string, Map<string, string> | undefined>;
const umschreiben = (l: unknown[], maps: Maps): unknown[] => l.flatMap((s) => {
  const z = (s as { ziel?: { art: string; id: string } } | null)?.ziel;
  const id = z ? (z.id === '#board' ? z.id : maps[z.art]?.get(z.id)) : undefined;
  return id ? [{ ...(s as object), ziel: { ...z, id } }] : [];
});
export function aufbauIdsNeu<T extends { type?: string; data: unknown }>(
  nodes: T[], karte: Map<string, string>, kante?: Map<string, string>, strich?: Map<string, string>,
): T[] {
  const maps: Maps = { karte, kante, strich };
  return nodes.map((n) => {
    const l = n.type === 'frame' ? (n.data as { aufbau?: unknown }).aufbau : undefined;
    if (!Array.isArray(l)) return n;
    return { ...n, data: { ...(n.data as object), aufbau: umschreiben(l, maps) } };
  });
}
/** M604: Der Aufbau des ganzen Boards (`board.aufbau`) in einer Kopie — fehlt er, bleibt er weg */
export function boardAufbauNeu<A>(aufbau: A[] | undefined, karte: Map<string, string>, kante?: Map<string, string>, strich?: Map<string, string>): { aufbau?: A[] } {
  if (!Array.isArray(aufbau)) return {};
  const l = umschreiben(aufbau, { karte, kante, strich }) as A[];
  return l.length ? { aufbau: l } : {};
}
