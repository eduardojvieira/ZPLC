import { t } from '../i18n';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { STORING_TIMEOUT_MS } from '../runtime/link/deviceLink';
import { useNotifications } from '../store/notifications';

/** Longer than a stop or a reset usually takes, so that a normal one shows no notice. */
export const SLOW_ANSWER_MS = 3_000;

/**
 * Stops or resets the runtime. A board can save its retained values before it answers either: when it takes long, a notice says that
 * ZPLC waits.
 */
export async function askWithNotice(adapter: Pick<IDebugAdapter, 'type' | 'stop' | 'reset'>, command: 'stop' | 'reset'): Promise<void> {
  if (adapter.type !== 'serial') return adapter[command]();
  const notices = useNotifications.getState();
  let notice = '';
  const timer = setTimeout(() => {
    notice = notices.begin({
      kind: 'run',
      title: t(`notices.${command}.waiting`),
      detail: t(`notices.${command}.waitingDetail`, { seconds: STORING_TIMEOUT_MS / 1000 }),
      details: 'output',
    });
  }, SLOW_ANSWER_MS);
  try {
    await adapter[command]();
  } finally {
    // the caller says how it ended
    clearTimeout(timer);
    if (notice) notices.dismiss(notice);
  }
}
