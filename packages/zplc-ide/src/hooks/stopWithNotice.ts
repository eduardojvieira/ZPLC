import { t } from '../i18n';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { STORING_TIMEOUT_MS } from '../runtime/link/deviceLink';
import { useNotifications } from '../store/notifications';

/** Longer than a stop usually takes, so that a normal one shows no notice. */
export const STOP_NOTICE_MS = 3_000;

/** Stops the program. A board can save its retained values before it answers: when it takes long, a notice says that ZPLC waits. */
export async function stopWithNotice(adapter: Pick<IDebugAdapter, 'type' | 'stop'>): Promise<void> {
  if (adapter.type !== 'serial') return adapter.stop();
  const notices = useNotifications.getState();
  let notice = '';
  const timer = setTimeout(() => {
    notice = notices.begin({
      kind: 'run',
      title: t('notices.stop.waiting'),
      detail: t('notices.stop.waitingDetail', { seconds: STORING_TIMEOUT_MS / 1000 }),
      details: 'output',
    });
  }, STOP_NOTICE_MS);
  try {
    await adapter.stop();
  } finally {
    // the caller says how it ended
    clearTimeout(timer);
    if (notice) notices.dismiss(notice);
  }
}
