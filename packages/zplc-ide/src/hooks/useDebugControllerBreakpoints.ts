/**
 * @file useDebugControllerBreakpoints.ts
 * @brief Breakpoint synchronisation between the IDE and the runtime, for useDebugController.
 *
 * The IDE keeps breakpoint lines; the runtime keeps its own table of PCs and drops it on
 * program.load and execution.reset. Two code paths used to push the IDE list into the runtime
 * (loadProgram and the "sync" effect) and both ran right after a load: their clear/add calls
 * interleaved and the second `breakpoint.add` of a pc was refused by the runtime.
 * Every push now goes through one syncer: one round at a time, and a round that would leave the
 * runtime in the state it is already known to be in is skipped.
 */

import type { IDebugAdapter } from '../runtime/debugAdapter';
import type { NewConsoleEntry } from '../store/consoleEntries';
import { t } from '../i18n';
import { refusalText } from '../runtime/refusalText';
import { useAppSettings } from '../store/useAppSettings';
import { useIDEStore } from '../store/useIDEStore';

export type BreakpointSyncTarget = Pick<IDebugAdapter, 'clearBreakpoints' | 'setBreakpoint'>;

export interface BreakpointSyncOutcome {
  /** The distinct PCs the IDE asked the runtime to stop at, ascending. */
  pcs: number[];
  /** Why the runtime does not hold them; null when it does. */
  error: unknown;
  /** False when an earlier round had already left the runtime in this state, so nothing was sent. */
  sent: boolean;
}

export interface BreakpointSyncer {
  /**
   * The runtime lost its table (program.load, execution.reset, a new session): the next sync must
   * send even a list that did not change, and a round already in flight must not count as done.
   */
  invalidate(): void;
  /**
   * Make the runtime hold exactly the PCs `readPcs` returns when this call's turn comes.
   * Resolves null when `isCurrent` turned false (adapter replaced or disconnected): nothing to report.
   */
  sync(target: BreakpointSyncTarget, readPcs: () => number[], isCurrent: () => boolean): Promise<BreakpointSyncOutcome | null>;
}

export function createBreakpointSyncer(): BreakpointSyncer {
  let queue: Promise<unknown> = Promise.resolve();
  let epoch = 0;
  // What the runtime is known to hold (or to have refused) for `target`; null = unknown.
  let known: { target: BreakpointSyncTarget; key: string; error: unknown } | null = null;

  async function round(
    target: BreakpointSyncTarget,
    readPcs: () => number[],
    isCurrent: () => boolean,
  ): Promise<BreakpointSyncOutcome | null> {
    if (!isCurrent()) return null;
    const pcs = [...new Set(readPcs())].sort((a, b) => a - b);
    const key = pcs.join(',');
    if (known?.target === target && known.key === key) {
      return { pcs, error: known.error, sent: false };
    }

    known = null;
    const startedAt = epoch;
    const remember = (error: unknown) => {
      if (epoch === startedAt) known = { target, key, error };
    };
    try {
      await target.clearBreakpoints();
      for (const pc of pcs) {
        if (!isCurrent()) return null;
        await target.setBreakpoint(pc);
      }
      if (!isCurrent()) return null;
      remember(null);
      return { pcs, error: null, sent: true };
    } catch (error) {
      if (!isCurrent()) return null;
      remember(error);
      // All or nothing: a half-set table would stop at some dots and not at others.
      await target.clearBreakpoints().catch(() => undefined);
      return { pcs, error, sent: true };
    }
  }

  return {
    invalidate() {
      epoch += 1;
      known = null;
    },
    sync(target, readPcs, isCurrent) {
      const result = queue.then(() => round(target, readPcs, isCurrent));
      queue = result.catch(() => undefined);
      return result;
    },
  };
}

/** What the owner reads and what the editor shows on a dot when the runtime did not take the breakpoints. */
export function describeBreakpointSyncFailure(error: unknown): string {
  const message = refusalText(error, t);
  // native_runtime_session.c refuses every breakpoint.* request while more than one task is configured.
  return message === t('refusal.simulation.BREAKPOINTS_ONE_TASK') ? message : t('debugger.breakpointsRefused', { message });
}

export interface BreakpointSyncReportSinks {
  addConsoleEntry: (entry: NewConsoleEntry) => void;
  setBreakpointsInactiveReason: (reason: string | null) => void;
  /** Tells the person, wherever they look: the program runs on past every dot. Null when the dots are active again. */
  notify?: (reason: string | null) => void;
}

/**
 * Tell the owner what a round did. Only a round that sent something speaks: a skipped one changed
 * nothing, a stale one belongs to an adapter that is gone. With no dots there is nothing to be inactive.
 */
/** Stops the reason of the last round from following the language; a new round replaces it. */
let followLanguage: (() => void) | undefined;

export function reportBreakpointSync(outcome: BreakpointSyncOutcome | null, sinks: BreakpointSyncReportSinks): void {
  if (!outcome?.sent) return;
  followLanguage?.();
  followLanguage = undefined;
  if (!outcome.error || outcome.pcs.length === 0) {
    sinks.setBreakpointsInactiveReason(null);
    sinks.notify?.(null);
    return;
  }
  const error = outcome.error;
  let reason = describeBreakpointSyncFailure(error);
  sinks.setBreakpointsInactiveReason(reason);
  sinks.notify?.(reason);
  // UXV F-091: the kept reason is said again in the new language, while the store still holds the one this round set.
  followLanguage = useAppSettings.subscribe((state, previous) => {
    if (state.settings.language === previous.settings.language) return;
    if (useIDEStore.getState().debug.breakpointsInactiveReason !== reason) return;
    reason = describeBreakpointSyncFailure(error);
    sinks.setBreakpointsInactiveReason(reason);
  });
  sinks.addConsoleEntry({
    type: 'warning',
    message: t('debugger.breakpointsInactive', { reason }),
    source: 'debugger',
  });
}
