/**
 * The notification list (IDE-021): what the model of `store/notifications.ts` looks like on screen. Presentational only (no
 * store), so it renders in a test without a window.
 */
import { AlertCircle, CheckCircle, CircleSlash, Info, LoaderCircle, TriangleAlert, X } from 'lucide-react';

import type { AppNotification, NotificationStatus } from '../store/notifications';
import type { ConsoleTab } from '../types';
import { Button, IconButton } from '../ui';
import { useT, type MessageKey } from '../i18n';

const PANEL_NAMES: Partial<Record<ConsoleTab, MessageKey>> = {
  output: 'panel.output',
  problems: 'panel.problems',
  tests: 'u2Panel.testResults',
  // the review notice's details open the review document, where the Changes tab went (SHL-004)
  changes: 'review.title',
  trace: 'panel.trace',
  watch: 'panel.watch',
};

const TONE: Record<NotificationStatus, string> = {
  running: 'border-[var(--color-accent-blue)]',
  success: 'border-[var(--color-accent-green)]',
  info: 'border-[var(--color-accent-blue)]',
  warning: 'border-[var(--color-accent-yellow)]',
  error: 'border-[var(--color-accent-red)]',
  cancelled: 'border-[var(--color-surface-500)]',
};

function Icon({ status }: { status: NotificationStatus }) {
  const common = { size: 14, 'aria-hidden': true, className: 'shrink-0' } as const;
  if (status === 'running')
    return <LoaderCircle {...common} className="shrink-0 animate-spin motion-reduce:animate-none text-[var(--color-accent-blue)]" />;
  if (status === 'success') return <CheckCircle {...common} className="shrink-0 text-[var(--color-accent-green)]" />;
  if (status === 'info') return <Info {...common} className="shrink-0 text-[var(--color-accent-blue)]" />;
  if (status === 'warning') return <TriangleAlert {...common} className="shrink-0 text-[var(--color-accent-yellow)]" />;
  if (status === 'error') return <AlertCircle {...common} className="shrink-0 text-[var(--color-accent-red)]" />;
  return <CircleSlash {...common} className="shrink-0 text-[var(--color-surface-300)]" />;
}

export function NotificationList({
  items,
  onOpenDetails,
  onDismiss,
}: {
  items: AppNotification[];
  onOpenDetails: (tab: ConsoleTab) => void;
  onDismiss: (id: string) => void;
}) {
  const { t } = useT();
  if (items.length === 0) return null;
  return (
    // The notices take room in the status rail and lie over nothing, so no notice can cover a control (ST-09, UXV F-041, F-067). One
    // short notice fits in the line of the rail; a long one, or several, make the rail taller, up to a limit and then they scroll.
    <section aria-label={t('notifications.label')} className="flex max-h-40 min-w-0 flex-[1_1_20rem] flex-col gap-1 overflow-y-auto">
      {items.map((entry) => {
        const panelKey = PANEL_NAMES[entry.details];
        const panel = panelKey ? t(panelKey) : entry.details;
        return (
          <div
            key={entry.id}
            data-notification={entry.kind}
            data-status={entry.status}
            aria-busy={entry.status === 'running'}
            className={
              `flex shrink-0 items-center gap-2 border-l-4 bg-[var(--color-surface-800)] pl-2 text-xs ` +
              `${TONE[entry.status]} text-[var(--color-surface-100)]`
            }
          >
            <Icon status={entry.status} />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
              <p className="min-w-0 font-medium break-words">{entry.title}</p>
              {entry.detail && <p className="min-w-0 whitespace-pre-line break-words text-[var(--color-surface-300)]">{entry.detail}</p>}
              {entry.status === 'running' && (
                <div
                  role="progressbar"
                  aria-label={entry.title}
                  aria-valuetext={t('notifications.inProgress')}
                  className="h-1 w-16 shrink-0 overflow-hidden bg-[var(--color-surface-700)]"
                >
                  <div className="h-full w-1/3 bg-[var(--color-accent-blue)]" />
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              data-details={entry.details}
              aria-label={t('notifications.detailsLabel', { title: entry.title, panel })}
              onClick={() => onOpenDetails(entry.details)}
            >
              {t('notifications.details')}
            </Button>
            {entry.recover && (
              <Button variant="secondary" size="sm" data-recover disabled={entry.recover.disabled} onClick={entry.recover.run}>
                {entry.recover.label}
              </Button>
            )}
            {entry.status === 'running' && entry.cancel && (
              <Button variant="ghost" size="sm" aria-label={t('notifications.cancelLabel', { title: entry.title })} onClick={entry.cancel}>
                {t('common.cancel')}
              </Button>
            )}
            <IconButton
              label={t('notifications.dismiss', { title: entry.title })}
              variant="ghost"
              size="sm"
              icon={<X size={14} aria-hidden="true" />}
              className="shrink-0"
              data-dismiss
              onClick={() => onDismiss(entry.id)}
            />
          </div>
        );
      })}
    </section>
  );
}
