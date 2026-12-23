/**
 * The result of the last check in the Guide (GDE-004): the verdict as one sentence, then what failed, in the words of the lesson
 * (LRN-026). The scenario, the kinds and the trace addresses are in "Files and record of this lesson" (GDE-005). The Tests surface, the
 * results panel and the Trace tab stay closed. The Guide brings it into view and announces it once (Guide.tsx): it is no live region.
 */
import { Info } from 'lucide-react';
import type { Ref } from 'react';
import { runCommand } from '../../commands/bus';
import { describeFailure } from '../../learn/gradeRecord';
import { useT } from '../../i18n';
import { Button } from '../../ui';
import type { LearnLessonGrade, LearnLocale, learnLessonCatalog } from '../learnLesson';
import { TestVerdict } from '../TestVerdict';

export interface GuideResultProps {
  ref?: Ref<HTMLElement>;
  grade: LearnLessonGrade;
  /** Whether the host grades by the lesson check; without it the grade is the Tests tab's, as in 2.0. */
  checkAvailable: boolean;
  lesson: (typeof learnLessonCatalog)[LearnLocale][number];
  locale: LearnLocale;
}

export function GuideResult({ ref, grade, checkAvailable, lesson, locale }: GuideResultProps) {
  const { t, tn } = useT();
  const scenario = lesson.requiredScenario;
  const copy =
    grade.kind === 'passed'
      ? { title: t('learn.grade.passed.title'), body: tn('learn.grade.passed.body', grade.assertions) }
      : grade.kind === 'failed'
        ? {
            title: t('learn.grade.failed.title'),
            body: tn('learn.grade.failed.body', grade.assertions, { failed: grade.failures.length }),
          }
        : grade.kind === 'unrelated'
          ? { title: t('learn.grade.unrelated.title'), body: t('learn.grade.unrelated.body', { scenario }) }
          : grade.kind === 'unavailable'
            ? { title: t('learn.grade.unavailable.title'), body: t('learn.grade.unavailable.body') }
            : grade.kind === 'scenario-changed'
              ? { title: t('learn.grade.changed.title'), body: t('learn.grade.changed.body', { scenario }) }
              : checkAvailable
                ? { title: t('learn.grade.notChecked.title'), body: t('learn.grade.notChecked.body') }
                : { title: t('learn.grade.notRecorded.title'), body: t('learn.grade.notRecorded.body', { scenario }) };
  const graded = grade.kind === 'passed' || grade.kind === 'failed';
  return (
    <section
      ref={ref}
      data-learn-grade={grade.kind}
      aria-label={t('learn.lessonEvidence')}
      className="border-y border-[var(--color-surface-600)] py-3"
    >
      {graded ? (
        <div className="mb-2">
          <TestVerdict
            live={false}
            ok={grade.kind === 'passed'}
            boundary="simulation"
            sentence={t('u2Tests.verdict.counts', { passed: grade.kind === 'passed' ? 1 : 0, total: 1 })}
          />
        </div>
      ) : null}
      <div className="flex items-start gap-2">
        {!graded && <Info size={16} className="mt-0.5 shrink-0 text-[var(--color-surface-300)]" aria-hidden="true" />}
        <div className="min-w-0">
          <h3 className="font-medium text-[var(--color-surface-100)]">{copy.title}</h3>
          <p className="mt-1 leading-5 text-[var(--color-surface-300)]">{copy.body}</p>
          {grade.kind === 'failed' && (
            <>
              <ul
                data-learn-failures
                aria-label={t('learn.failedAssertions')}
                className="mt-2 list-disc space-y-1 pl-4 text-xs leading-5 text-[var(--color-surface-200)]"
              >
                {grade.failures.map((failure) => (
                  <li key={failure.index} className="break-words">
                    {describeFailure(failure, lesson.scenario.expectations[failure.index], locale)}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs leading-5 text-[var(--color-surface-300)]">
                {t('learn.grade.failed.more', {
                  tab: t('u2Panel.testResults'),
                  details: t('u2Tests.details.title'),
                  evidence: t('console.scenarioEvidenceRecordedTest'),
                })}
              </p>
              <div className="mt-2">
                <Button variant="secondary" size="sm" data-learn-open-test-results onClick={() => void runCommand('view.testResults')}>
                  {t('command.view.testResults')}
                </Button>
              </div>
            </>
          )}
          <p className="mt-2 text-xs leading-5 text-[var(--color-surface-400)]">{lesson.scope}</p>
          <p className="mt-1 text-xs leading-5 text-[var(--color-surface-400)]">
            <span className="font-medium text-[var(--color-surface-200)]">{t('learn.faultToCorrect')}</span> {lesson.faultCases.join(' ')}
          </p>
        </div>
      </div>
    </section>
  );
}
