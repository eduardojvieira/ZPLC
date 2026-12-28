/**
 * The full-screen reading page of a lesson (LRN-039): opened by starting a lesson that has one, over the whole workbench (GDE-006:
 * the shell mounts it at its root, and raises `useLearnLayout.reading` while it shows). It only renders; the try-it labs inside the
 * page reach the simulator through their own seam. Practice shows the exercise in the lesson layout (GDE-007; it starts the lesson
 * when its workspace is not open yet), Escape closes the page, and both hand the focus to the lesson panel; Back to course opens
 * the Learn home.
 */
import { BookOpen } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { LESSON_INDEX } from '../learn/lessonCatalog';
import { useLessonContentStatus } from '../learn/useLessonContent';
import { LessonContentNotice } from './LessonContentNotice';
import { useT } from '../i18n';
import { buildCourseView } from '../learn/course';
import { useLearnUi } from '../learn/learnUi';
import { useLearnProgress } from '../learn/progressState';
import { useFeedGuarded } from '../store/feedGuard';
import { useAppSettings } from '../store/useAppSettings';
import { applyLessonLayout, useLearnLayout } from '../store/useLearnLayout';
import { useIDEStore } from '../store/useIDEStore';
import { ReadingPage } from '../learn/reading/ReadingPage';
import { lessonImageUrl } from '../learn/reading/lessonImages';
import { parseReading } from '../learn/readingMarkdown';
import { Button } from '../ui';
import { trapTabKey } from '../ui/logic/focusTrap';

export function LearnReadingView() {
  const lessonId = useLearnUi((state) => state.reading);
  return lessonId === null ? null : <ReadingSurface key={lessonId} lessonId={lessonId} />;
}

function ReadingSurface({ lessonId }: { lessonId: string }) {
  const { t, locale } = useT();
  const contentStatus = useLessonContentStatus();
  // A board that is fed keeps its stop in the status bar, above this page: the keyboard has to reach it (LNK-008).
  const feeding = useFeedGuarded();
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const leaving = useRef<'panel' | 'home'>('panel');
  const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === lessonId);
  const entryFound = useRef(entry !== undefined);
  const page = entry?.reading?.[locale];
  // The React Compiler memoizes this on `page`; the lab does not depend on it, since it is told apart by content (useLdTry.ts).
  const parsed = page === undefined ? null : parseReading(page);
  const progress = useLearnProgress((state) => state.document);
  const unlockAll = useAppSettings((state) => state.settings.unlockAllLessons);
  // R-G3: the place in the path the lesson belongs to, else in its module.
  const course = buildCourseView(LESSON_INDEX, progress, { locale, unlockAll });
  const path = course.paths.find((candidate) => candidate.lessons.some((item) => item.id === lessonId));
  const siblings = path?.lessons ?? course.modules.find((module) => module.id === entry?.module)?.lessons ?? [];
  const position = { n: siblings.findIndex((item) => item.id === lessonId) + 1, total: siblings.length };
  const moduleTitle = LESSON_INDEX.course.modules.find((module) => module.id === entry?.module)?.title[locale] ?? '';

  // Practice shows the exercise: with the lesson's workspace open it only closes the page; otherwise (a page opened from the course
  // outline) it starts the lesson, and closes the page once the workspace is open (`startLesson` reopens it for a lesson that has one;
  // Read again in the Guide brings it back). A start that does not open leaves the page where it was.
  const practice = (): void => {
    leaving.current = 'panel';
    const ui = useLearnUi.getState();
    if (ui.workspace?.lessonId === lessonId && ui.workspace.session === useIDEStore.getState().projectSession) {
      ui.closeReading();
      applyLessonLayout(lessonId);
      return;
    }
    if (ui.starting) return;
    void ui.startLesson(lessonId).then((opened) => {
      if (!opened) return;
      useLearnUi.getState().closeReading();
      applyLessonLayout(lessonId);
    });
  };
  const back = (): void => {
    leaving.current = 'home';
    useLearnUi.getState().showHome();
  };
  useEffect(() => {
    // A lesson missing from the index shows nothing, so it covers nothing.
    if (entryFound.current) useLearnLayout.getState().setReading(true);
    heading.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        leaving.current = 'panel';
        useLearnUi.getState().closeReading();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      useLearnLayout.getState().setReading(false, leaving.current === 'panel');
      // The panel takes the keyboard when the page closes; the home takes it itself when that is where the learner went.
      if (leaving.current === 'panel') document.getElementById('learn-title')?.focus();
    };
  }, []);
  if (!entry) return null;
  return (
    <section
      ref={root}
      role="dialog"
      aria-modal={feeding ? undefined : 'true'}
      aria-labelledby="learn-reading-title"
      data-learn-reading={lessonId}
      onKeyDown={(event) => root.current && !feeding && trapTabKey(root.current, event)}
      className={
        'absolute inset-0 z-40 overflow-y-auto bg-[var(--color-surface-900)] px-4 py-6 font-sans text-sm ' +
        'text-[var(--color-surface-200)]'
      }
    >
      <div className="mx-auto max-w-[70ch]">
        <div data-reading-header className="border-b border-[var(--color-surface-600)] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="secondary" data-learn-reading-back onClick={back}>
              {t('learnReading.view.back')}
            </Button>
            <Button variant="primary" data-learn-reading-practice onClick={practice}>
              {t('learnReading.view.practice')}
            </Button>
          </div>
          <p className="mt-3 text-xs text-[var(--color-surface-400)]">
            {t('learn.home.module', { number: entry.module, title: moduleTitle })} ·{' '}
            {t('learnReading.view.minutes', { minutes: entry.estimatedMinutes })}
            {position.n > 0 && (
              <>
                {' '}
                · <span data-reading-position>{t('u3Guide.position', position)}</span>
              </>
            )}
          </p>
          <h1
            id="learn-reading-title"
            ref={heading}
            tabIndex={-1}
            className="mt-1 flex items-center gap-2 text-2xl font-semibold text-[var(--color-surface-100)]"
          >
            <BookOpen size={22} aria-hidden="true" />
            {entry.text[locale].title}
          </h1>
        </div>
        {contentStatus !== 'ready' ? (
          <div className="mt-4">
            <LessonContentNotice />
          </div>
        ) : parsed && parsed.errors.length === 0 && entry.reading ? (
          <>
            <ReadingPage
              lessonId={lessonId}
              blocks={parsed.blocks}
              files={entry.reading.files}
              resolveImage={(src) => lessonImageUrl(lessonId, src)}
            />
            {/* A long page scrolls its header away, so the way on is offered again where the reading ends. */}
            <div className="mt-8 flex justify-end border-t border-[var(--color-surface-600)] pb-4 pt-4">
              <Button variant="primary" data-learn-reading-practice-end onClick={practice}>
                {t('learnReading.view.practiceEnd')}
              </Button>
            </div>
          </>
        ) : (
          <p role="alert" className="mt-4 text-xs text-[var(--color-accent-red)]">
            {t('learnReading.view.error')}
          </p>
        )}
      </div>
    </section>
  );
}
