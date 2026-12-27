/**
 * Mirrors the stage open in the Guide to the main process (AIX-002): the lesson id and the stage key go to the private file
 * under `<userData>` that the assistant and `zplc-mcp --user-data` read; nothing a page sends turns hidden solutions on.
 * The file is removed when the Guide closes, except while the Assistant opened from the Guide is showing (it reads the stage
 * from that file), and when the lesson closes.
 */
import { useEffect } from 'react';

import type { LessonStage } from '../../shared/lessonStageModel';
import { useSecondaryView } from '../shell/useSelection';
import { useLearnUi } from './learnUi';

type LessonStageBridge = {
  report(stage: LessonStage): Promise<unknown>;
  clear(): Promise<unknown>;
};

const bridge = (): LessonStageBridge | undefined => (typeof window === 'undefined' ? undefined : window.electronAPI?.lessonStage);

/** Tells the main process that no Guide is open. */
export function clearLessonStage(): void {
  void bridge()
    ?.clear()
    .catch(() => undefined);
}

/** Reports the stage now and on each change of lesson or stage, and clears it when the Guide unmounts or the lesson closes. */
export function useLessonStageMirror(lessonId: string, stage: string): void {
  useEffect(() => {
    void bridge()
      ?.report({ lessonId, stage })
      .catch(() => undefined);
  }, [lessonId, stage]);
  useEffect(
    () => () => {
      const choice = useSecondaryView.getState().choice;
      const workspace = useLearnUi.getState().workspace;
      // Asking the Assistant from the Guide replaces its view; the Assistant reads the stage from the file just written.
      const assistantFromGuide = choice?.view === 'assistant' && choice.lesson === workspace && workspace !== null;
      if (!assistantFromGuide) clearLessonStage();
    },
    [],
  );
}
