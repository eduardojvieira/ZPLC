/**
 * The question before the plant that feeds a board goes away (LNK-008): closing its tab, the project or the window, or opening another
 * project. The mode installs it while it runs (`plant/ui/boardFeed.ts`); what is about to take the plant away asks here first and
 * goes on only with a yes, which has stopped the mode by then. With no mode running there is nothing to ask.
 */
import { useSyncExternalStore } from 'react';

/** What the safe answer keeps: the plant's tab, the window, the project, or the plant in view (a page that would cover it). */
export type Stay = 'tab' | 'window' | 'project' | 'plant';
type Ask = (stay: Stay) => Promise<boolean>;
let ask: Ask | undefined;
let crashed: ((region: string) => void) | undefined;
const listeners = new Set<() => void>();

/** Installs the question and what to do when a region of the window fails, or takes both away. */
export function guardFeed(next: Ask | undefined, onCrash?: (region: string) => void): void {
  ask = next;
  crashed = onCrash;
  listeners.forEach((listener) => listener());
}

/** A board is being fed. A caller that must not lose a turn asks this before it awaits the question. */
export const feedGuarded = (): boolean => ask !== undefined;

/** Whether the plant may go: true at once when it feeds no board. */
export const mayLeavePlant = (stay: Stay): Promise<boolean> => ask?.(stay) ?? Promise.resolve(true);

/** An error took a region of the window away (`ErrorBoundary`). */
export const feedCrashed = (region: string): void => crashed?.(region);

/** Runs `go` now when no board is fed, else only after the person agreed to stop. */
export function whenPlantMayGo(stay: Stay, go: () => void): void {
  if (!ask) return go();
  void ask(stay).then((yes) => {
    if (yes) go();
  });
}

/** A board is being fed, so leaving asks. */
export const useFeedGuarded = (): boolean =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, feedGuarded);
