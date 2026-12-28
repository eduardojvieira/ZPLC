import { useT } from '../i18n';
import { loadLessonContent } from '../learn/lessonCatalog';
import { useLessonContentStatus } from '../learn/useLessonContent';
import { Button } from '../ui';

/** Words in the interface language while the lesson texts load, and the retry when the chunk could not load. */
export function LessonContentNotice() {
  const { t } = useT();
  const status = useLessonContentStatus();
  if (status === 'ready') return null;
  if (status === 'error')
    return (
      <div role="alert" data-lesson-content-error className="rounded border border-[var(--color-accent-red)] p-3 text-sm">
        <p className="leading-5 text-[var(--color-surface-200)]">{t('learn.content.failed')}</p>
        <Button
          size="sm"
          variant="secondary"
          className="mt-2"
          data-lesson-content-retry
          onClick={() => void loadLessonContent().catch(() => undefined)}
        >
          {t('learn.content.retry')}
        </Button>
      </div>
    );
  return (
    <p role="status" data-lesson-content-loading className="p-3 text-sm leading-5 text-[var(--color-surface-300)]">
      {t('learn.content.loading')}
    </p>
  );
}
