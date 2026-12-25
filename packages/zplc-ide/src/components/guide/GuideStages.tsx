import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useT } from '../../i18n';
import { Button } from '../../ui';

interface Stage {
  key?: string;
  title: string;
  body: string;
  checkpoint: string;
}

/**
 * One stage at a time, with Back, Next and a list to jump to any stage; the stage keeps its expected checkpoint.
 * Objective and Predict ask the learner to find the fault; the text of Edit says it, and the stages after Edit repeat it here.
 * Reflect, found by its stage key, is listed but locked until `reflectOpen`; the locked item stays focusable so the reason can be read.
 */
export function GuideStages({
  stages,
  reflectOpen,
  fault,
  onStage,
}: {
  stages: readonly Stage[];
  reflectOpen: boolean;
  fault?: string;
  /** Told the key of the stage the learner opens, for a question to the Assistant (AIX-002). */
  onStage?: (key: string | undefined) => void;
}) {
  const { t } = useT();
  const [at, setAtIndex] = useState(0);
  const setAt = (index: number) => {
    setAtIndex(index);
    onStage?.(stages[index]?.key);
  };
  const reflectAt = stages.findIndex((candidate) => candidate.key === 'reflect');
  const editAt = stages.findIndex((candidate) => candidate.key === 'edit');
  const lockedAt = reflectOpen ? -1 : reflectAt;
  const stage = stages[Math.min(at, stages.length - 1)];
  // Next stops before a locked Reflect; a stage after Reflect is reached by Next only once Reflect is open.
  const nextAt = at + 1;
  const backAt = at - 1 === lockedAt ? at - 2 : at - 1;
  if (!stage) return null;
  return (
    <section aria-label={t('learn.lessonSteps')} className="border-b border-[var(--color-surface-700)] pb-3">
      <div role="group" aria-label={t('u3Guide.stages')} className="ui-toggle-group">
        {stages.map((_, index) => (
          <Button
            key={index}
            size="sm"
            variant={index === at ? 'primary' : 'secondary'}
            aria-pressed={index === at}
            aria-label={t('u3Guide.jump', { n: index + 1 })}
            aria-disabled={index === lockedAt ? true : undefined}
            aria-describedby={index === lockedAt ? 'guide-stage-locked' : undefined}
            onClick={() => index !== lockedAt && setAt(index)}
          >
            {index + 1}
            {index === lockedAt && <Lock size={12} aria-hidden="true" />}
          </Button>
        ))}
      </div>
      {lockedAt >= 0 && (
        <p id="guide-stage-locked" data-guide-stage-locked className="mt-1 text-xs text-[var(--color-surface-400)]">
          {t('u3Guide.reflectLocked', { stage: stages[lockedAt]!.title })}
        </p>
      )}
      <div data-guide-stage className="mt-3">
        <p className="text-xs text-[var(--color-surface-400)]">{t('u3Guide.stage', { n: at + 1, total: stages.length })}</p>
        <h3 className="font-medium text-[var(--color-surface-100)]">{stage.title}</h3>
        <p className="mt-1 leading-5 text-[var(--color-surface-300)]">{stage.body}</p>
        <details key={at} className="mt-2 text-xs text-[var(--color-surface-300)]">
          <summary
            aria-label={t('learn.showExpectedCheckpointFor', { stage: stage.title })}
            className="cursor-pointer select-none font-medium text-[var(--color-accent-blue)]"
          >
            {t('learn.showExpectedCheckpoint')}
          </summary>
          <p className="mt-1 leading-5">{stage.checkpoint}</p>
        </details>
        {fault && editAt >= 0 && at > editAt && (
          <p data-guide-fault className="mt-2 text-xs leading-5 text-[var(--color-surface-400)]">
            <span className="font-medium text-[var(--color-surface-200)]">{t('learn.faultToCorrect')}</span> {fault}
          </p>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        <Button variant="secondary" size="sm" disabled={backAt < 0} onClick={() => setAt(backAt)}>
          {t('u3Guide.back')}
        </Button>
        <Button variant="secondary" size="sm" disabled={nextAt >= stages.length || nextAt === lockedAt} onClick={() => setAt(nextAt)}>
          {t('u3Guide.next')}
        </Button>
      </div>
    </section>
  );
}
