/**
 * The notice of a run that started ("Running in simulation") stays 6 s. When the program stops or pauses before that, the notice
 * would say the opposite of the state beside it, so it goes away with the state it names (LF-02).
 */
import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { useNotifications } from '../store/notifications';

export function useRunNotice(state: 'running' | 'paused' | 'stopped'): void {
  // a run that was asked to stop before its first scan says so, and that stays true
  const told = useNotifications(
    ({ items }) => items.find((item) => item.kind === 'run' && item.status === 'success' && item.title !== t('studio.flow.done.hold'))?.id,
  );
  const before = useRef(state);
  useEffect(() => {
    const changed = before.current !== state;
    before.current = state;
    // A breakpoint of the first scan can pause the program before the notice of its start is told, so a paused program has none.
    // A stopped one may be about to run: its notice is told a moment before the state changes.
    if (told !== undefined && (state === 'paused' || (state === 'stopped' && changed))) useNotifications.getState().dismiss(told);
  }, [state, told]);
}
