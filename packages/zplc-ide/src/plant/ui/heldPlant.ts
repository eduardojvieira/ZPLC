/**
 * The plant that feeds a board (LNK-007), kept apart from the panel that shows it. The layout rebuilds a panel at any time (a narrow
 * window, a tab moved or closed); the plant core of a running mode must outlive it, and a panel built meanwhile shows that same core.
 */
import { useSyncExternalStore } from 'react';
import type { PlantCore } from '../contracts';
import type { ReadyPlant, SceneRef } from './usePlantSession';

export interface HeldPlant {
  ref: SceneRef;
  /** The key the scene was built under (`usePlantSession`): with the same texts, a panel goes on with the core when the mode ends. */
  key: string;
  load: ReadyPlant;
}

const leases = new Map<PlantCore, number>();

/** Takes a share in a core; it is disposed when the last share is given back. The returned function gives this one back, once. */
export function shareCore(core: PlantCore): () => void {
  leases.set(core, (leases.get(core) ?? 0) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const left = leases.get(core)! - 1;
    if (left > 0) return void leases.set(core, left);
    leases.delete(core);
    core.dispose();
  };
}

let held: HeldPlant | undefined;
const listeners = new Set<() => void>();
const set = (next: HeldPlant | undefined) => {
  held = next;
  listeners.forEach((listener) => listener());
};

/** Holds the plant while the mode runs. The returned function lets it go. */
export function holdPlant(plant: HeldPlant): () => void {
  const giveBack = shareCore(plant.load.core);
  set(plant);
  return () => {
    set(undefined);
    // a step of the loop that just ended may still be finishing on this core
    setTimeout(giveBack, 0);
  };
}

export const heldPlant = (): HeldPlant | undefined => held;

/** The held plant has another name now (it was saved into the project): it is still the same plant. */
export const renameHeldPlant = (ref: SceneRef): void => {
  if (held) set({ ...held, ref });
};

export function useHeldPlant(): HeldPlant | undefined {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, heldPlant);
}
