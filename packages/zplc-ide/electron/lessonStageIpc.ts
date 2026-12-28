/**
 * The handlers of the lesson stage channels (AIX-002), as entries of the table in `ipcHandlers.ts`.
 *
 * The Guide reports the lesson and stage it has open; the window clears them when the lesson closes. The main process accepts only a lesson
 * of the generated index and one of that lesson's stage keys; anything else is refused with the fixed denial. Clearing takes
 * no argument. Pure TypeScript over the store and index reader handed in.
 */
import { LESSON_STAGE_CHANNEL } from './ipcContract.js';
import type { IpcHandler } from './ipcRegistry.js';
import { IPC_DENIED } from './ipcRegistry.js';
import { parseLessonStage, type LessonStage } from '../shared/lessonStageModel.js';

export interface LessonStageWriter {
  save(next: LessonStage): Promise<void>;
  clear(): Promise<void>;
}

export interface LessonStageDeps {
  store(): LessonStageWriter | null;
  stagesOf(lessonId: string): Promise<readonly string[] | undefined>;
}

export function createLessonStageHandlers<Owner>(deps: LessonStageDeps): Record<string, IpcHandler<Owner>> {
  // One after the other, in the order they came: a report still being checked must not write after the lesson closed.
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const job = last.then(work);
    last = job.catch(() => undefined);
    return job;
  };
  return {
    [LESSON_STAGE_CHANNEL.REPORT]: {
      accepts: (args) => args.length === 1 && parseLessonStage(args[0]) !== null,
      run: async (_owner, [value]) => {
        const store = deps.store();
        if (!store) throw new Error(IPC_DENIED);
        const next = parseLessonStage(value)!;
        await inTurn(async () => {
          const stages = await deps.stagesOf(next.lessonId);
          if (!stages || !stages.includes(next.stage)) throw new Error(IPC_DENIED);
          await store.save(next);
        });
        return null;
      },
    },
    [LESSON_STAGE_CHANNEL.CLEAR]: {
      accepts: (args) => args.length === 0,
      run: async () => {
        const store = deps.store();
        if (!store) throw new Error(IPC_DENIED);
        await inTurn(() => store.clear());
        return null;
      },
    },
  };
}
