/**
 * The question before a person ends the session with a board (R4-10, R4-11). Disconnect, the change of target and the Terminal ask it
 * from here. Nothing in it acts on the board: it says what the end of the session does there.
 */
import { t } from '../i18n';
import type { VMState } from '../runtime/debugAdapter';
import { confirmAction } from '../store/actionConfirm';
import { useIDEStore } from '../store/useIDEStore';

/** What happens on the board: its program is not stopped, and the forces are released. Null when nothing there moves or is held. */
export function boardLeft(state: VMState): string | null {
  const { breakpoints, forcedValues, forcesUnconfirmed, mode } = useIDEStore.getState().debug;
  const parts = [
    ...(state === 'running' ? [t('studio.flow.leaveBoard.running')] : state === 'paused' ? [t('studio.flow.leaveBoard.paused')] : []),
    // The board keeps its breakpoints, and a later hit pauses the program with its outputs in the safe state.
    ...(state === 'running' && [...breakpoints.values()].some((lines) => lines.size > 0) ? [t('studio.flow.leaveBoard.breakpoints')] : []),
    // The list is of the session of the command bar: with a link that the Terminal opened, it can be the one of a simulation.
    ...(mode === 'hardware' && (forcedValues.size > 0 || forcesUnconfirmed) ? [t('studio.flow.leaveBoard.forces')] : []),
  ];
  return parts.length === 0 ? null : parts.join(' ');
}

/** True when the session with the board can end: nothing there moves or is held, or the person said yes. */
export async function confirmDisconnect(state: VMState): Promise<boolean> {
  const left = boardLeft(state);
  return (
    left === null ||
    confirmAction({
      title: t('studio.flow.leaveBoard.disconnect.title'),
      description: left,
      actionLabel: t('studio.flow.leaveBoard.disconnect.action'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    })
  );
}
