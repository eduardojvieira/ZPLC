import { describe, expect, it } from 'bun:test';

import { IPC_INVOKE_CHANNELS, LESSON_STAGE_CHANNEL } from './ipcContract';
import { createLessonStageHandlers, type LessonStageDeps } from './lessonStageIpc';

const LESSON = 'ld-no-nc-contacts';
const STAGES = ['objective', 'predict', 'edit', 'run', 'observe', 'reflect'];

function harness(stages: Record<string, string[]> = { [LESSON]: STAGES }) {
  const saved: unknown[] = [];
  let cleared = 0;
  const deps: LessonStageDeps = {
    store: () => ({
      save: async (next) => {
        saved.push(next);
      },
      clear: async () => {
        cleared += 1;
      },
    }),
    stagesOf: async (id) => stages[id],
  };
  return { handlers: createLessonStageHandlers(deps), saved, cleared: () => cleared };
}

describe('AIX-002 the main process checks the stage the Guide reports', () => {
  it('accepts the lesson and a stage of it, and clearing with no argument', async () => {
    const h = harness();
    const report = h.handlers[LESSON_STAGE_CHANNEL.REPORT]!;
    const clear = h.handlers[LESSON_STAGE_CHANNEL.CLEAR]!;
    expect(Object.keys(h.handlers).sort()).toEqual([LESSON_STAGE_CHANNEL.REPORT, LESSON_STAGE_CHANNEL.CLEAR].sort());
    expect(report.accepts([{ lessonId: LESSON, stage: 'edit' }])).toBe(true);
    expect(clear.accepts([])).toBe(true);
    await report.run({}, [{ lessonId: LESSON, stage: 'edit' }]);
    expect(h.saved).toEqual([{ lessonId: LESSON, stage: 'edit' }]);
    await clear.run({}, []);
    expect(h.cleared()).toBe(1);
  });

  it('refuses a wrong shape, a lesson that is not in the index, a stage the lesson does not have, and no store', async () => {
    const h = harness();
    const report = h.handlers[LESSON_STAGE_CHANNEL.REPORT]!;
    const clear = h.handlers[LESSON_STAGE_CHANNEL.CLEAR]!;
    for (const bad of [
      [],
      [null],
      [{ lessonId: LESSON, stage: 'edit', extra: 1 }],
      [{ lessonId: LESSON }],
      [{ lessonId: '../escape', stage: 'edit' }],
    ])
      expect(report.accepts(bad), JSON.stringify(bad)).toBe(false);
    for (const bad of [[null], [{ lessonId: LESSON, stage: 'edit' }], ['x']]) expect(clear.accepts(bad)).toBe(false);
    await expect(report.run({}, [{ lessonId: 'no-such-lesson', stage: 'edit' }])).rejects.toThrow();
    await expect(report.run({}, [{ lessonId: LESSON, stage: 'not-a-stage' }])).rejects.toThrow();
    expect(h.saved).toEqual([]);
    const missingStore = createLessonStageHandlers({ store: () => null, stagesOf: async () => STAGES });
    await expect(missingStore[LESSON_STAGE_CHANNEL.REPORT]!.run({}, [{ lessonId: LESSON, stage: 'edit' }])).rejects.toThrow();
    await expect(missingStore[LESSON_STAGE_CHANNEL.CLEAR]!.run({}, [])).rejects.toThrow();
  });

  it('removes the stage of a lesson that closed while its report was still being checked', async () => {
    const order: string[] = [];
    let checked: (stages: string[]) => void = () => {};
    const handlers = createLessonStageHandlers({
      store: () => ({ save: async () => void order.push('save'), clear: async () => void order.push('clear') }),
      stagesOf: () => new Promise((resolve) => (checked = resolve)),
    });
    const report = handlers[LESSON_STAGE_CHANNEL.REPORT]!.run({}, [{ lessonId: LESSON, stage: 'edit' }]);
    const clear = handlers[LESSON_STAGE_CHANNEL.CLEAR]!.run({}, []);
    await Bun.sleep(1);
    checked(STAGES);
    await Promise.all([report, clear]);
    expect(order).toEqual(['save', 'clear']);
  });

  it('is part of the invoke contract and names no physical operation', () => {
    expect(IPC_INVOKE_CHANNELS).toContain(LESSON_STAGE_CHANNEL.REPORT);
    expect(IPC_INVOKE_CHANNELS).toContain(LESSON_STAGE_CHANNEL.CLEAR);
    expect(LESSON_STAGE_CHANNEL.REPORT).not.toMatch(/flash|deploy|serial|shell|:force|:run-?program|:stop$/);
  });
});
