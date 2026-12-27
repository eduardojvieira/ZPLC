import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { LESSON_STAGE_FILENAME, createLessonStageStore } from './lessonStage';

const LESSON = 'ld-no-nc-contacts';
const OTHER = 'first-blink-simulation';
const directories: string[] = [];
const scratch = async (): Promise<string> => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'zplc-lesson-stage-store-'));
  directories.push(directory);
  return directory;
};
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('AIX-002 the store of the open stage in <userData>', () => {
  it('writes the lesson and stage atomically, private, with no temporary file left', async () => {
    const userData = await scratch();
    const store = createLessonStageStore(userData);
    await store.save({ lessonId: LESSON, stage: 'edit' });
    await store.settled();
    const file = path.join(userData, LESSON_STAGE_FILENAME);
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ lessonId: LESSON, stage: 'edit' });
    expect(await readdir(userData)).toEqual([LESSON_STAGE_FILENAME]);
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await store.read()).toEqual({ status: 'ok', stage: { lessonId: LESSON, stage: 'edit' } });
  });

  it('replaces the file, and two writes in a row end with the last one', async () => {
    const userData = await scratch();
    const store = createLessonStageStore(userData);
    await store.save({ lessonId: LESSON, stage: 'objective' });
    await store.save({ lessonId: LESSON, stage: 'run' });
    expect(JSON.parse(await readFile(path.join(userData, LESSON_STAGE_FILENAME), 'utf8'))).toEqual({
      lessonId: LESSON,
      stage: 'run',
    });
    const first = store.save({ lessonId: OTHER, stage: 'objective' });
    const second = store.save({ lessonId: LESSON, stage: 'reflect' });
    await Promise.all([first, second]);
    expect(await store.read()).toEqual({ status: 'ok', stage: { lessonId: LESSON, stage: 'reflect' } });
    expect(await readdir(userData)).toEqual([LESSON_STAGE_FILENAME]);
  });

  it('a failed write rejects, leaves no temporary file and keeps the old file as it was', async () => {
    const userData = await scratch();
    const store = createLessonStageStore(userData);
    await store.save({ lessonId: LESSON, stage: 'edit' });
    const failingWrite = (async () => {
      throw new Error('ENOSPC: no space left on device');
    }) as unknown as typeof writeFile;
    const failing = createLessonStageStore(userData, { writeFile: failingWrite });
    await expect(failing.save({ lessonId: OTHER, stage: 'run' })).rejects.toThrow('ENOSPC');
    expect(await readdir(userData)).toEqual([LESSON_STAGE_FILENAME]);
    expect(JSON.parse(await readFile(path.join(userData, LESSON_STAGE_FILENAME), 'utf8'))).toEqual({
      lessonId: LESSON,
      stage: 'edit',
    });
  });

  it('read waits for a write in flight', async () => {
    const userData = await scratch();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slowRename = (async (from: string, to: string) => {
      await gate;
      await rename(from, to);
    }) as unknown as typeof rename;
    const store = createLessonStageStore(userData, { rename: slowRename });
    const saving = store.save({ lessonId: LESSON, stage: 'observe' });
    const reading = store.read();
    release();
    await saving;
    expect(await reading).toEqual({ status: 'ok', stage: { lessonId: LESSON, stage: 'observe' } });
  });

  it('removes the file when the Guide or the lesson closes, and removing it when absent succeeds', async () => {
    const userData = await scratch();
    const store = createLessonStageStore(userData);
    await store.save({ lessonId: LESSON, stage: 'observe' });
    await store.clear();
    expect(await readdir(userData)).toEqual([]);
    expect(await store.read()).toEqual({ status: 'missing' });
    await store.clear();
    expect(await readdir(userData)).toEqual([]);
  });
});
