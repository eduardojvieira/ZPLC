/**
 * The last stage the person had open in the lesson Guide, as the main process holds it (AIX-002): the lesson id and the
 * key of the stage, in one small private file under `<userData>`. Studio writes it from the Guide (src/learn/lessonStageMirror.ts);
 * the assistant and `zplc-mcp --user-data` read it here or through shared/lessonStageModel.ts. The file says the last stage the
 * person had open in the lesson that is open: it stays while that lesson stays open (also with the Guide hidden, or after ZPLC
 * closes) and is removed when the lesson closes or another project opens. The file can be old after a crash or from another
 * window or copy of ZPLC: its reader checks only the shape, and every caller matches the lesson id and stage key against the
 * lesson before using them.
 */
import { createPrivateFile, type PrivateFileIo } from './privateFile.js';
import {
  LESSON_STAGE_FILENAME,
  parseLessonStage,
  readLessonStage,
  type LessonStage,
  type LessonStageRead,
} from '../shared/lessonStageModel.js';

export {
  LESSON_STAGE_FILENAME,
  LESSON_STAGE_MAX_BYTES,
  parseLessonStage,
  readLessonStage,
  readLessonStageText,
  readOpenLessonStage,
  type LessonStage,
  type LessonStageRead,
} from '../shared/lessonStageModel.js';

export type LessonStageIo = PrivateFileIo;

export function createLessonStageStore(userDataPath: string, override: Partial<LessonStageIo> = {}) {
  const file = createPrivateFile(userDataPath, LESSON_STAGE_FILENAME, override);
  return {
    /** Writes the stage atomically after any earlier write or clear; rejects when the write fails. */
    save(next: LessonStage): Promise<void> {
      const parsed = parseLessonStage(next);
      if (!parsed) return Promise.reject(new Error('Invalid lesson stage'));
      const text = JSON.stringify({ lessonId: parsed.lessonId, stage: parsed.stage });
      return file.serial(() => file.replace(text));
    },
    /** Removes the file after any write in flight; one that is already gone is not an error. */
    clear(): Promise<void> {
      return file.serial(() => file.remove());
    },
    /** The file after any write or clear in flight, with the same check as the shared reader. */
    async read(): Promise<LessonStageRead> {
      await file.settled();
      return readLessonStage(userDataPath);
    },
    settled(): Promise<void> {
      return file.settled();
    },
  };
}
