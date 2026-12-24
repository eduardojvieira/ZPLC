/** What a save outside `saveFile` says when it fails (RB-11): the reason in Output, which the notifications send the person to. */
import { t } from '../i18n';
import { useNotifications } from './notifications';
import { useIDEStore } from './useIDEStore';

/** Writes the failure in Output; returns the reason. */
export function logSaveFailure(name: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  useIDEStore.getState().addConsoleEntry({ type: 'error', message: t('store.saveFileFailed', { name, message }), source: 'system' });
  return message;
}

/** The notification of a failed save whose reason is in Output already: it offers to try again, as Ctrl+S shows it. */
export function notifySaveFailure(name: string, reason: string, again: () => void): void {
  useNotifications.getState().report({
    kind: 'save',
    status: 'error',
    title: t('toolbarMsg.couldNotSave', { name }),
    detail: reason,
    details: 'output',
    recover: { label: t('toolbarMsg.trySavingAgain'), run: again },
  });
}

/** For a Save button of its own: the failure in Output and in the notification. */
export function reportSaveFailure(name: string, error: unknown, again: () => void): void {
  notifySaveFailure(name, logSaveFailure(name, error), again);
}
