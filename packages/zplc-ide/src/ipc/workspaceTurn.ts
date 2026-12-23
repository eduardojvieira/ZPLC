/**
 * The turns of a window at its project. The main process does one build, test run, safety check, lesson check, review or assistant
 * request at a time and refuses the others as busy, so a press that came while another was running was lost. Here the second one waits:
 * it starts when the one before it ends, it is cancelled without ending that one, and it is refused as busy when its wait is too long.
 */
import { create } from 'zustand';
import { workspaceFailure, workspaceRefusalOf, type WorkspaceRefusal } from '../../shared/workspaceRefusal';
import { t } from '../i18n';
import { useIDEStore } from '../store/useIDEStore';

export type WorkspaceOperation = 'register' | 'compile' | 'run' | 'safetyCheck' | 'lessonCheck' | 'review' | 'assistant';

/** The longest wait for a turn: as long as the main process lets one operation run (TOOL_WORKER_TIMEOUT_MS). */
export const TURN_WAIT_LIMIT_MS = 120_000;

interface Turn {
  operation: WorkspaceOperation;
  /** What asked for it, when a cancel must tell it from another of the same operation (the check of the project before). */
  owner: object | undefined;
  begin(): void;
  refuse(code: WorkspaceRefusal): void;
}
interface Lane {
  active: Turn | null;
  waiting: Turn[];
}

/** One lane for each bridge: a window has one. */
const lanes = new WeakMap<object, Lane>();
function laneOf(bridge: object): Lane {
  const lane = lanes.get(bridge) ?? { active: null, waiting: [] };
  lanes.set(bridge, lane);
  return lane;
}

/** The operations that wait for their turn now, for the views that say so. */
export const useWaitingOperations = create<{ waiting: readonly WorkspaceOperation[] }>(() => ({ waiting: [] }));

export function takeTurn<T>(bridge: object, operation: WorkspaceOperation, call: () => Promise<T>, owner?: object): Promise<T> {
  const lane = laneOf(bridge);
  return new Promise<T>((resolve, reject) => {
    const timers: { limit?: ReturnType<typeof setTimeout> } = {};
    const show = (waiting: Turn[]) => {
      lane.waiting = waiting;
      useWaitingOperations.setState({ waiting: waiting.map((entry) => entry.operation) });
    };
    const leave = () => {
      clearTimeout(timers.limit);
      if (lane.waiting.includes(turn)) show(lane.waiting.filter((entry) => entry !== turn));
    };
    const turn: Turn = {
      operation,
      owner,
      begin: () => {
        leave();
        lane.active = turn;
        // an async function, so that a call that throws at once ends its turn too
        (async () => call())()
          .finally(() => {
            lane.active = null;
            lane.waiting[0]?.begin();
          })
          .then(resolve, reject);
      },
      refuse: (code) => {
        leave();
        reject(new Error(workspaceFailure(code)));
      },
    };
    if (lane.active === null) return turn.begin();
    timers.limit = setTimeout(() => turn.refuse('busy'), TURN_WAIT_LIMIT_MS);
    show([...lane.waiting, turn]);
  });
}

/**
 * Cancels an operation of this window, and with `owner` only the one it asked for: one that waits leaves the lane, and only one that runs
 * is aborted (`abort`).
 */
export async function cancelTurn(
  bridge: object,
  operation: WorkspaceOperation,
  abort: () => Promise<{ requested: boolean }>,
  owner?: object,
): Promise<{ requested: boolean }> {
  const lane = laneOf(bridge);
  const meant = (turn: Turn) => turn.operation === operation && (owner === undefined || turn.owner === owner);
  const waiting = lane.waiting.find(meant);
  if (!waiting) return lane.active !== null && meant(lane.active) ? abort() : { requested: false };
  waiting.refuse('cancelled');
  return { requested: true };
}

/** Keeps why an operation gave no answer in Output, at its detailed level, and gives the code that the views have words for. */
export function recordRefusal(operation: WorkspaceOperation, error: unknown): WorkspaceRefusal | undefined {
  const code = workspaceRefusalOf(error);
  const reason = code ?? (error instanceof Error ? error.message : String(error));
  useIDEStore.getState().addConsoleEntry({ type: 'info', message: t('u2Tests.unavailable.log', { operation, reason }), source: 'system' });
  return code;
}

/** The words for a refusal: what happened and what to do. */
export const refusalWords = (code: WorkspaceRefusal | undefined) =>
  code === undefined ? 'u2Tests.unavailable.unknown' : (`u2Tests.unavailable.${code}` as const);
