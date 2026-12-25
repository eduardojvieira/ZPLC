/**
 * The page process died (a crash, no memory): the window stays open with nothing in it (RB-19). The person is told, and one button puts
 * the page back; the recovery copies are offered when the project opens again.
 */
import type { MessageBoxOptions } from 'electron';

export interface RendererCrashHost {
  /** The text of a key in the language of the window. */
  t: (key: string) => string;
  /** Shows the question over the window and answers the index of the button. */
  ask(options: MessageBoxOptions): Promise<number>;
  reload(): void;
  /** Whether the window is still open. */
  alive(): boolean;
}

export async function offerReloadAfterCrash(reason: string, host: RendererCrashHost): Promise<void> {
  if (reason === 'clean-exit' || !host.alive()) return;
  const answer = await host.ask({
    type: 'error',
    title: host.t('store.pageGone.title'),
    message: host.t('store.pageGone.title'),
    detail: host.t('store.pageGone.detail'),
    buttons: [host.t('store.pageGone.reload'), host.t('store.pageGone.later')],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (answer === 0 && host.alive()) host.reload();
}
