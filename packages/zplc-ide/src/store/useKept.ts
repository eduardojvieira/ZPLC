/**
 * What a view of a sidebar holds for the person and must not lose when it is made anew: a view goes when its sidebar hides, when the
 * activity changes, and when the window crosses the width of the small one, which takes it to the other sidebar (UX-023). It is held for
 * the project that is open, in the memory of the window only: another project starts empty, and nothing is written to disk.
 */
import { useCallback } from 'react';
import { create } from 'zustand';
import { useIDEStore } from './useIDEStore';

interface KeptState {
  session: number | null;
  values: Readonly<Record<string, unknown>>;
}
export const useKeptValues = create<KeptState>(() => ({ session: null, values: {} }));

type Next<T> = T | ((current: T) => T);

/** As `useState`, under a name. `initial` is a constant: it is compared, and used again while nothing is held. */
export function useKept<T>(name: string, initial: T): [T, (next: Next<T>) => void] {
  const session = useIDEStore((state) => state.projectSession);
  const value = useKeptValues((state) => (state.session === session && name in state.values ? (state.values[name] as T) : initial));
  const set = useCallback(
    (next: Next<T>): void => {
      // an answer to a project that was closed meanwhile has no place in the one that is open
      if (useIDEStore.getState().projectSession !== session) return;
      useKeptValues.setState((state) => {
        const values = state.session === session ? state.values : {};
        const current = name in values ? (values[name] as T) : initial;
        return { session, values: { ...values, [name]: typeof next === 'function' ? (next as (current: T) => T)(current) : next } };
      });
    },
    [name, session, initial],
  );
  return [value, set];
}
