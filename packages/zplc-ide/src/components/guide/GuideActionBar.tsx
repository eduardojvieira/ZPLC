import { BookOpen, Eye, FlaskConical, RotateCcw, SkipForward } from 'lucide-react';
import type { Ref } from 'react';
import { useT } from '../../i18n';
import { Button } from '../../ui';

export interface GuideActionBarProps {
  /** Why the last attempt to start the next lesson failed, shown beside the button. */
  error?: string | null;
  check: { available: boolean; running: boolean; canRun: boolean; onCheck(): void; onCancel(): void };
  /** Where the host has no lesson check, the way to a result is the Tests tab, as in 2.0. */
  onOpenTests(): void;
  resetRef: Ref<HTMLButtonElement>;
  reset: { enabled: boolean; working: boolean; onReset(): void };
  onReadAgain: (() => void) | null;
  /** `null` when the learner turned solutions off or the solution is already shown. */
  onSolution: (() => void) | null;
  /** After a pass, the next lesson of the path (GDE-008); `null` when there is none. */
  next?: { title: string; disabled: boolean; onNext(): void } | null;
  /** The last check passed, so the next lesson is the step to take; in any other state it is not the button that stands out. */
  passed: boolean;
}

/** Fixed at the bottom edge of the sidebar: Check first (primary), then Reset, Read again and Solution (GDE-003). */
export function GuideActionBar({ error, check, onOpenTests, resetRef, reset, onReadAgain, onSolution, next, passed }: GuideActionBarProps) {
  const { t } = useT();
  return (
    <section
      data-guide-actions
      aria-label={t('learn.lessonActions')}
      className="shrink-0 border-t border-[var(--color-surface-600)] bg-[var(--color-surface-900)] p-2"
    >
      {/* in a narrow sidebar a button wider than the row wraps its own text instead of running out of the panel */}
      <div
        className={
          'flex flex-wrap gap-2 [&>button]:h-auto [&>button]:max-w-full [&>button]:py-1 [&>button]:whitespace-normal [&>button]:text-left'
        }
      >
        {/* a row of its own above the others: the button that was pressed stays under the pointer when this one appears */}
        {next && (
          <Button
            variant={passed ? 'primary' : 'secondary'}
            size="sm"
            data-guide-next-lesson
            className="w-full"
            disabled={next.disabled}
            onClick={next.onNext}
          >
            <SkipForward size={14} aria-hidden="true" />
            {t('u3Guide.nextLesson')}: {next.title}
          </Button>
        )}
        {check.available ? (
          <Button
            variant="primary"
            size="sm"
            data-learn-check
            onClick={check.onCheck}
            disabled={!check.canRun}
            aria-disabled={check.running || undefined}
          >
            <FlaskConical size={14} aria-hidden="true" />
            {check.running ? t('interlock.checking') : t('learn.check')}
          </Button>
        ) : (
          <Button variant="primary" size="sm" onClick={onOpenTests}>
            <FlaskConical size={14} aria-hidden="true" />
            {t('learn.openTests')}
          </Button>
        )}
        {check.available && check.running && (
          <Button variant="secondary" size="sm" onClick={check.onCancel}>
            {t('common.cancel')}
          </Button>
        )}
        <Button
          ref={resetRef}
          variant="secondary"
          size="sm"
          data-learn-reset
          disabled={!reset.enabled || reset.working}
          onClick={reset.onReset}
        >
          <RotateCcw size={14} aria-hidden="true" />
          {t('learn.reset')}
        </Button>
        {onReadAgain && (
          <Button variant="secondary" size="sm" data-learn-read-again onClick={onReadAgain}>
            <BookOpen size={14} aria-hidden="true" />
            {t('learnReading.view.readAgain')}
          </Button>
        )}
        {onSolution && (
          <Button variant="secondary" size="sm" data-learn-show-solution onClick={onSolution}>
            <Eye size={14} aria-hidden="true" />
            {t('u3Guide.solution')}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" data-guide-start-error className="mt-2 break-words text-xs text-[var(--color-accent-red)]">
          {error}
        </p>
      )}
    </section>
  );
}
