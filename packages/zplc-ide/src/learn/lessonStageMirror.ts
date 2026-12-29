/**
 * Mirrors the latest stage open in the Guide to the main process (AIX-002): the lesson id and the stage key go to the
 * private file under `<userData>` that the assistant and `zplc-mcp --user-data` read; nothing a page sends turns hidden
 * solutions on. The file is the last stage the person had open in the lesson that is open, so it does not depend on the
 * Guide being on screen: it is replaced when another lesson opens and removed when the lesson closes or another project
 * opens (`WorkbenchShell.tsx`).
 */
import { useEffect } from 'react';

import type { LessonStage } from '../../shared/lessonStageModel';

type LessonStageBridge = {
  report(stage: LessonStage): Promise<unknown>;
  clear(): Promise<unknown>;
};

const bridge = (): LessonStageBridge | undefined => (typeof window === 'undefined' ? undefined : window.electronAPI?.lessonStage);

/** Tells the main process that the lesson is closed and no stage is open. */
export function clearLessonStage(): void {
  void bridge()
    ?.clear()
    .catch(() => undefined);
}

/**
 * Reports the stage now and on each change of lesson or stage; the file stays while the lesson stays open. With the texts of the
 * lessons not loaded there is no stage: the file goes, so that it does not name the stage of a lesson from before.
 */
export function useLessonStageMirror(lessonId: string, stage: string): void {
  useEffect(() => {
    if (stage === '') return clearLessonStage();
    void bridge()
      ?.report({ lessonId, stage })
      .catch(() => undefined);
  }, [lessonId, stage]);
}
