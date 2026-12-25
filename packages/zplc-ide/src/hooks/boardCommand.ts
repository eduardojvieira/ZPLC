/**
 * A command that makes a machine safer (Stop, Pause, Reset, the release of the forces) and whose answer never came because the link to the
 * board went away. The board may not have done it, and nothing on the screen can know: the person is told to look at the machine.
 */
import { t } from '../i18n';
import { connectionManager } from '../runtime/connectionManager';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { useIDEStore } from '../store/useIDEStore';
import { useNotifications } from '../store/notifications';

export type SafeCommand = 'stop' | 'pause' | 'reset' | 'release';

/** The notice of it is on the screen already (`linkLost`): whoever catches this has nothing more to say. */
export class LinkLostError extends Error {
  constructor(command: SafeCommand) {
    super(`The connection to the board was lost before it confirmed: ${command}`);
    this.name = 'LinkLostError';
  }
}

/** Says that the board did not confirm the command. The notice stays until the person closes it or a board is connected again. */
export function linkLost(command: SafeCommand): LinkLostError {
  const title = t(command === 'stop' || command === 'reset' ? `refusal.title.${command}` : `refusal.lost.title.${command}`);
  const detail = t(command === 'release' ? 'refusal.lost.detail.release' : 'refusal.lost.detail');
  useNotifications.getState().report({ kind: 'board', status: 'error', title, detail, details: 'output' });
  useIDEStore.getState().addConsoleEntry({ type: 'error', message: `${title}. ${detail}`, source: 'debugger' });
  return new LinkLostError(command);
}

/** Runs the command; on a board, a link that is lost before the answer ends it at once, and is told. */
export function confirmedByBoard(command: SafeCommand, adapter: IDebugAdapter, run: () => Promise<void>): Promise<void> {
  if (adapter.type !== 'serial') return run();
  if (!adapter.connected) return Promise.reject(linkLost(command)); // it went while the command waited for its turn
  return new Promise<void>((resolve, reject) => {
    let open = true;
    let stopWatching = () => {};
    const end = (finish: () => void) => {
      if (!open) return;
      open = false;
      stopWatching();
      finish();
    };
    const lost = () => end(() => reject(linkLost(command)));
    let first = true; // the manager says at once how it is now; only a change is a loss
    stopWatching = connectionManager.onConnectionChange((connected) => {
      if (!first && !connected) lost();
    });
    first = false;
    run().then(
      () => end(resolve),
      (error: unknown) => (adapter.connected ? end(() => reject(error)) : lost()),
    );
  });
}
