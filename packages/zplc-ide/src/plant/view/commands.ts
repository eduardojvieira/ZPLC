/**
 * What the program told each part, for the 3D view (PL-23). The plant core latches its commands and publishes only what they do, and a
 * valve shows more than that: it is open, whether or not anything runs through it. Pure.
 */
import type { PlantSignalDef, PlantSnapshot } from '../contracts';

/**
 * The snapshot with the commands of each part among its signals: the value `told` last, and off (or 0) before anything was told, as the
 * core has it. For drawing only: the facts and the cues are read from the snapshot as the core made it.
 */
export function withCommands(
  snapshot: PlantSnapshot,
  signals: readonly PlantSignalDef[],
  told: Readonly<Record<string, boolean | number>>,
): PlantSnapshot {
  const byPart = new Map<string, Record<string, boolean | number>>();
  for (const { name, direction, type } of signals) {
    if (direction !== 'command') continue;
    const part = name.slice(0, name.lastIndexOf('.'));
    byPart.set(part, { ...byPart.get(part), [name]: told[name] ?? (type === 'BOOL' ? false : 0) });
  }
  const parts = snapshot.parts.map((view) => {
    const commands = byPart.get(view.name);
    return commands ? { ...view, signals: { ...commands, ...view.signals } } : view;
  });
  return { ...snapshot, parts };
}
