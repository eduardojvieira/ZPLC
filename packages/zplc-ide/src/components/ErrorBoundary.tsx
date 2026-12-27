/**
 * Keeps an exception inside the region that threw it. The rest of the window stays alive and the
 * region shows what failed with a retry action. React only supports error boundaries as classes.
 */

import { Component, type ReactNode } from 'react';
import { describeRenderError, shouldResetBoundary } from '../utils/errorMessages';
import { Button } from '../ui';
import { useT } from '../i18n';
import { feedCrashed } from '../store/feedGuard';

interface ErrorBoundaryProps {
  /** Name shown to the user: "Editor", "Panel", "ZPLC". */
  region: string;
  /** Changing it clears a shown error, so a failing file or tab does not block the next one. */
  resetKey?: unknown;
  /** A second way out for a region where retrying the same state may fail again. */
  recovery?: { label: string; run: () => void };
  fullWindow?: boolean;
  /** A bar in the flow of the window (the toolbar): its error is one row, so it never pushes the rest out of the window. */
  inline?: boolean;
  children: ReactNode;
}

/** The name each region shows, from the catalogue; a name not listed here (the product name) is shown as it is. */
const REGION_NAMES = {
  Toolbar: 'errorBoundary.region.toolbar',
  Sidebar: 'errorBoundary.region.sidebar',
  Editor: 'errorBoundary.region.editor',
  Panel: 'errorBoundary.region.panel',
} as const;

interface ErrorBoundaryState {
  error: Error | null;
  resetKey: unknown;
}

export function RegionError({
  region,
  error,
  onRetry,
  recovery,
  inline = false,
}: {
  region: string;
  error: Error;
  onRetry: () => void;
  recovery?: { label: string; run: () => void };
  fullWindow?: boolean;
  inline?: boolean;
}) {
  const { t } = useT();
  const key = REGION_NAMES[region as keyof typeof REGION_NAMES];
  const name = key ? t(key) : region;
  if (inline)
    return (
      <div
        role="alert"
        data-region-error={region}
        className={
          'flex min-h-12 w-full shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--color-surface-600)] ' +
          'bg-[var(--color-surface-900)] px-3 py-1.5'
        }
      >
        <p className="text-sm font-medium text-[var(--color-accent-red)]">{t('errorBoundary.stopped', { region: name })}</p>
        <p className="min-w-0 flex-1 break-words text-xs text-[var(--color-surface-300)]">{describeRenderError(error)}</p>
        <Button variant="primary" size="sm" onClick={onRetry}>
          {t('common.retry')}
        </Button>
        {recovery && (
          <Button
            size="sm"
            onClick={() => {
              recovery.run();
              onRetry();
            }}
          >
            {recovery.label}
          </Button>
        )}
      </div>
    );
  return (
    <div
      role="alert"
      data-region-error={region}
      className="h-full w-full flex items-center justify-center overflow-auto bg-[var(--color-surface-900)] p-6 text-center"
    >
      <div className="max-w-md">
        <p className="text-lg font-medium text-[var(--color-accent-red)]">{t('errorBoundary.stopped', { region: name })}</p>
        <p className="mt-2 break-words text-sm text-[var(--color-surface-300)]">{describeRenderError(error)}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="primary" onClick={onRetry}>
            {t('common.retry')}
          </Button>
          {recovery && (
            <Button
              onClick={() => {
                recovery.run();
                onRetry();
              }}
            >
              {recovery.label}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): { error: Error } {
    return { error: error instanceof Error ? error : new Error(describeRenderError(error)) };
  }

  static getDerivedStateFromProps(props: ErrorBoundaryProps, state: ErrorBoundaryState): Partial<ErrorBoundaryState> | null {
    return shouldResetBoundary(state.resetKey, props.resetKey) ? { error: null, resetKey: props.resetKey } : null;
  }

  componentDidCatch(): void {
    feedCrashed(this.props.region);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <RegionError
        region={this.props.region}
        error={error}
        recovery={this.props.recovery}
        fullWindow={this.props.fullWindow}
        inline={this.props.inline}
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}
