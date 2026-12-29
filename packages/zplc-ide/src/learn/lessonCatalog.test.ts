import { afterEach, describe, expect, it } from 'bun:test';
import { fullLessonContent, installFullLessonContent } from '../test/lessonContent';
import { LESSON_INDEX, lessonContentLoaded, lessonContentStatus, loadLessonContent, resetLessonContent } from './lessonCatalog';
import { learnLessonCatalog } from '../components/learnLesson';

afterEach(() => {
  installFullLessonContent();
});

const first = () => LESSON_INDEX.lessons[0]!;

const summary = () =>
  JSON.stringify(LESSON_INDEX.lessons.map((entry) => [entry.id, entry.text, entry.reading ?? null, entry.hasReading ?? false]));

describe('lesson content loading', () => {
  it('installs the full text and readings and rebuilds the Learn catalog', async () => {
    resetLessonContent();
    expect(lessonContentStatus()).toBe('idle');
    expect(first().text.en.stages).toHaveLength(0);
    expect(first().reading).toBeUndefined();
    await loadLessonContent(async () => fullLessonContent());
    expect(lessonContentStatus()).toBe('ready');
    expect(lessonContentLoaded()).toBe(true);
    expect(first().text.en.stages.length).toBeGreaterThan(0);
    expect(first().reading?.en.length).toBeGreaterThan(0);
    expect(learnLessonCatalog.en.find(({ id }) => id === first().id)?.stages.length).toBeGreaterThan(0);
  });

  it('changes nothing when the load fails, and a second try works', async () => {
    resetLessonContent();
    const before = summary();
    const failed = loadLessonContent(async () => {
      throw new Error('chunk missing');
    });
    expect(lessonContentStatus()).toBe('loading');
    await expect(failed).rejects.toThrow('chunk missing');
    expect(lessonContentStatus()).toBe('error');
    expect(lessonContentLoaded()).toBe(false);
    expect(summary()).toBe(before);
    expect(first().text.en.stages).toHaveLength(0);
    expect(first().reading).toBeUndefined();
    await loadLessonContent(async () => fullLessonContent());
    expect(lessonContentStatus()).toBe('ready');
    expect(first().text.en.stages.length).toBeGreaterThan(0);
    expect(first().reading?.en.length).toBeGreaterThan(0);
  });
});
