/**
 * Refuses a force by name on a board that ZPLC does not know holds the build of the debug map (S2). The check lives here so every
 * caller of `toggleForceValue` (Watch table, value cell, faceplate) goes through the one rule; a release never calls it.
 */
import { t } from '../i18n';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { boardMapHeld, useBoardProgram } from '../store/boardProgram';
import { useIDEStore } from '../store/useIDEStore';

/** Nothing was sent: the board may hold another program than the one the debug map belongs to. */
export class BoardProgramMismatchError extends Error {
  constructor() {
    super(t('panel.watch.forceHint.otherProgram'));
    this.name = 'BoardProgramMismatchError';
  }
}

/** Throws when `adapter` is a board that is not known to hold the build that the current debug map belongs to. */
export function refuseForceUnlessBoardHolds(adapter: IDebugAdapter): void {
  if (adapter.type !== 'serial') return;
  const { debugMap } = useIDEStore.getState().debug;
  if (!boardMapHeld(useBoardProgram.getState(), adapter, debugMap)) throw new BoardProgramMismatchError();
}
