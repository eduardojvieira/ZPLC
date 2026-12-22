/**
 * The question before the plant that feeds a board goes away (LNK-008): closing its tab, the project or the window, or opening another
 * project. The mode installs it while it runs (`plant/ui/boardFeed.ts`); what is about to take the plant away asks here first and
 * goes on only with a yes, which has stopped the mode by then. With no mode running there is nothing to ask.
 */
import { useSyncExternalStore } from 'react';

type Ask = () => Promise<boolean>;
let ask: Ask | undefined;
const listeners = new Set<() => void>();

/** Installs the question, or takes it away. */
export function guardFeed(next: Ask | undefined): void {
  ask = next;
  listeners.forEach((listener) => listener());
}

/** A board is being fed. A caller that must not lose a turn asks this before it awaits the question. */
export const feedGuarded = (): boolean => ask !== undefined;

/** Whether the plant may go: true at once when it feeds no board. */
export const mayLeavePlant = (): Promise<boolean> => ask?.() ?? Promise.resolve(true);

/** Runs `go` now when no board is fed, else only after the person agreed to stop. */
export function whenPlantMayGo(go: () => void): void {
  if (!ask) return go();
  void ask().then((yes) => {
    if (yes) go();
  });
}

/** A board is being fed, so leaving asks. */
export const useFeedGuarded = (): boolean =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, feedGuarded);
