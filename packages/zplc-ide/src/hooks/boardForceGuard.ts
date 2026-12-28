/**
 * Refuses a force by name on a board that ZPLC does not know holds the build of the debug map (S2). The check lives here so every
 * caller of `toggleForceValue` (Watch table, value cell, faceplate) goes through the one rule; a release never calls it.
 */
import { t, type MessageKey } from '../i18n';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { boardMapHeld, boardMapProblem, useBoardProgram, type BoardMapProblem } from '../store/boardProgram';
import { useIDEStore } from '../store/useIDEStore';

export const BOARD_PROBLEM_KEY = {
  other: 'panel.watch.forceHint.otherProgram',
  unknown: 'panel.watch.forceHint.unknownProgram',
  silent: 'panel.watch.forceHint.silentBoard',
} as const satisfies Record<BoardMapProblem, MessageKey>;

/** Nothing was sent: the board may hold another program than the one the debug map belongs to. */
export class BoardProgramMismatchError extends Error {
  readonly problem: BoardMapProblem;

  constructor(problem: BoardMapProblem = 'other') {
    super(t(BOARD_PROBLEM_KEY[problem]));
    this.name = 'BoardProgramMismatchError';
    this.problem = problem;
  }
}

/** Throws when `adapter` is a board that is not known to hold the build that the current debug map belongs to. */
export function refuseForceUnlessBoardHolds(adapter: IDebugAdapter): void {
  if (adapter.type !== 'serial') return;
  const { debugMap } = useIDEStore.getState().debug;
  const problem = boardMapProblem(useBoardProgram.getState(), adapter, debugMap);
  if (problem !== null) throw new BoardProgramMismatchError(problem);
}
