/**
 * The notice of a run that started ("Running in simulation") stays 6 s. When the program stops or pauses before that, the notice
 * would say the opposite of the state beside it, so it goes away with the state it names (LF-02).
 */
import { useEffect } from 'react';
import { t } from '../i18n';
import { useNotifications } from '../store/notifications';

export function useRunNotice(isRunning: boolean): void {
  useEffect(() => {
    if (isRunning) return;
    const { items, dismiss } = useNotifications.getState();
    // a run that was asked to stop before its first scan says so, and that stays true
    const held = t('studio.flow.done.hold');
    for (const item of items) if (item.kind === 'run' && item.status === 'success' && item.title !== held) dismiss(item.id);
  }, [isRunning]);
}
