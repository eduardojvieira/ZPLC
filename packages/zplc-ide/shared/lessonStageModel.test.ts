// AIX-002: the reader of the last stage the person had open in the Guide. It accepts only one small, regular, unlinked
// file under <userData> holding exactly the lesson id and the stage key; everything else is refused.
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { LESSON_STAGE_FILENAME, LESSON_STAGE_MAX_BYTES, parseLessonStage, readLessonStage, readLessonStageText } from './lessonStageModel';

const LESSON = 'ld-no-nc-contacts';
const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function folderWith(content?: string): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'zplc-lesson-stage-'));
  temporary.push(folder);
  if (content !== undefined) await writeFile(path.join(folder, LESSON_STAGE_FILENAME), content);
  return folder;
}

describe('AIX-002 the reader of the open stage', () => {
  test('accepts exactly the lesson id and the stage key, and nothing else', () => {
    expect(parseLessonStage({ lessonId: LESSON, stage: 'edit' })).toEqual({ lessonId: LESSON, stage: 'edit' });
    expect(parseLessonStage({ lessonId: LESSON, stage: 'objective' })).toEqual({ lessonId: LESSON, stage: 'objective' });
    expect(parseLessonStage({ lessonId: LESSON, stage: 'edit', title: 'Change the rung' })).toBeNull();
    expect(parseLessonStage({ lessonId: LESSON })).toBeNull();
    expect(parseLessonStage({ stage: 'edit' })).toBeNull();
    expect(parseLessonStage({ lessonId: 'Not A Lesson', stage: 'edit' })).toBeNull();
    expect(parseLessonStage({ lessonId: LESSON, stage: '' })).toBeNull();
    expect(parseLessonStage({ lessonId: LESSON, stage: 3 })).toBeNull();
    expect(parseLessonStage([LESSON, 'edit'])).toBeNull();
    expect(parseLessonStage(null)).toBeNull();
  });

  test('the text of the file reads only valid JSON of that shape', () => {
    expect(readLessonStageText(JSON.stringify({ lessonId: LESSON, stage: 'run' }))).toEqual({ lessonId: LESSON, stage: 'run' });
    expect(readLessonStageText('')).toBeUndefined();
    expect(readLessonStageText('{')).toBeUndefined();
    expect(readLessonStageText('[]')).toBeUndefined();
    expect(readLessonStageText('null')).toBeUndefined();
    expect(readLessonStageText(JSON.stringify({ lessonId: LESSON, stage: 'run', extra: 1 }))).toBeUndefined();
    expect(readLessonStageText(JSON.stringify({ lessonId: LESSON, stage: 'run' }) + ' '.repeat(LESSON_STAGE_MAX_BYTES))).toBeUndefined();
  });

  test('reads a right file, and tells a missing one from one it cannot trust', async () => {
    expect(LESSON_STAGE_MAX_BYTES).toBe(1024);
    expect(await readLessonStage(await folderWith(JSON.stringify({ lessonId: LESSON, stage: 'observe' })))).toEqual({
      status: 'ok',
      stage: { lessonId: LESSON, stage: 'observe' },
    });
    expect(await readLessonStage(await folderWith())).toEqual({ status: 'missing' });
    expect(await readLessonStage(undefined)).toEqual({ status: 'missing' });
    expect(await readLessonStage(path.join(tmpdir(), 'zplc-no-such-user-data-folder'))).toEqual({ status: 'missing' });
    for (const bad of [
      '',
      '{',
      '[]',
      JSON.stringify({ lessonId: LESSON, stage: 'edit', title: 'x' }),
      JSON.stringify({ lessonId: 'bad id', stage: 'edit' }),
    ])
      expect(await readLessonStage(await folderWith(bad)), bad).toEqual({ status: 'unreadable' });
  });

  test('refuses an oversized file, a linked file and a folder in its place', async () => {
    const valid = JSON.stringify({ lessonId: LESSON, stage: 'edit' });
    expect(await readLessonStage(await folderWith(valid + ' '.repeat(LESSON_STAGE_MAX_BYTES)))).toEqual({ status: 'unreadable' });

    const target = await folderWith(valid);
    const linked = await folderWith();
    await symlink(path.join(target, LESSON_STAGE_FILENAME), path.join(linked, LESSON_STAGE_FILENAME));
    expect(await readLessonStage(linked)).toEqual({ status: 'unreadable' });

    const withFolder = await folderWith();
    await mkdir(path.join(withFolder, LESSON_STAGE_FILENAME));
    expect(await readLessonStage(withFolder)).toEqual({ status: 'unreadable' });
  });
});
