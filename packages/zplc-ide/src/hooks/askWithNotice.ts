import { t } from '../i18n';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { STORING_TIMEOUT_MS } from '../runtime/link/deviceLink';
import { STOP_NOTICE_MS, STOP_TIMEOUT_MS } from '../runtime/serialAdapterTypes';
import { useNotifications } from '../store/notifications';

/** Longer than a reset usually takes, so that a normal one shows no notice. */
export const SLOW_ANSWER_MS = 3_000;
export const SLOW_STOP_ANSWER_MS = STOP_NOTICE_MS;

/**
 * Stops or resets the runtime. A board can save its retained values before it answers either: when it takes long, a notice says that
 * ZPLC waits. Stop says so after 2 s, while it keeps trying for the storing timeout. `run` is what ends the command for any reason
 * (the answer, a refusal, or a link gone): the timer ends with it, never after it.
 */
export async function askWithNotice(
  adapter: Pick<IDebugAdapter, 'type' | 'stop' | 'reset'>,
  command: 'stop' | 'reset',
  run: () => Promise<void> = () => adapter[command](),
): Promise<void> {
  if (adapter.type !== 'serial') return run();
  const notices = useNotifications.getState();
  let notice = '';
  const waitMs = command === 'stop' ? SLOW_STOP_ANSWER_MS : SLOW_ANSWER_MS;
  const waitS = (command === 'stop' ? STOP_TIMEOUT_MS : STORING_TIMEOUT_MS) / 1000;
  const timer = setTimeout(() => {
    notice = notices.begin({
      kind: 'run',
      title: t(`notices.${command}.waiting`),
      detail: t(`notices.${command}.waitingDetail`, { seconds: waitS }),
      details: 'output',
    });
  }, waitMs);
  try {
    await run();
  } finally {
    // the caller says how it ended
    clearTimeout(timer);
    if (notice) notices.dismiss(notice);
  }
}
