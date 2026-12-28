/**
 * The lesson list the start page and the Learn home read, and the full text and reading pages the application loads on
 * use (IDE-015). The catalog is the small generated list; lessonContent.json holds the stages, hints and reading pages of
 * every lesson in one chunk that loads before the workbench shows, not at start.
 */
import catalog from '../generated/lessonCatalog.json';
import { LESSON_IDS, type LessonId } from '../generated/lessonIds';
import type { LessonIndex, LessonIndexEntry } from './lessonPackage';
import type { LessonReading } from './readingTypes';

export { LESSON_IDS };
export type { LessonId };

export type LessonContentEntry = {
  text: LessonIndexEntry['text'];
  reading?: LessonReading;
};
export type LessonContent = Record<string, LessonContentEntry>;

let initial: LessonIndex = catalog as unknown as LessonIndex;
let contentLoaded = false;
const listeners = new Set<() => void>();

// Bun runs the tests on the full generated index, so a test that checks a lesson's text or reading sees the shipped one.
// Vite replaces `process.env.NODE_ENV` with the build mode and drops this branch from the application.
if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
  initial = (await import('../generated/lessonIndex')).LESSON_INDEX as LessonIndex;
  contentLoaded = true;
}

export const LESSON_INDEX: LessonIndex = initial;

/** Whether a lesson has a reading page: the start catalog carries only the flag until the content loads. */
export const lessonHasReading = (entry: { reading?: LessonReading; hasReading?: boolean }): boolean =>
  entry.reading !== undefined || entry.hasReading === true;

/** Puts the full text and reading page of every lesson into the list that is already exported. */
export function installLessonContent(content: LessonContent): void {
  for (const entry of LESSON_INDEX.lessons) {
    const item = content[entry.id];
    if (!item) continue;
    const mutable = entry as { text: LessonIndexEntry['text']; reading?: LessonReading; hasReading?: boolean };
    mutable.text = item.text;
    if (item.reading) {
      mutable.reading = item.reading;
      mutable.hasReading = true;
    } else {
      delete mutable.reading;
      delete mutable.hasReading;
    }
  }
  contentLoaded = true;
  for (const listener of listeners) listener();
}

export function onLessonContentInstalled(listener: () => void): void {
  listeners.add(listener);
}

export function lessonContentLoaded(): boolean {
  return contentLoaded;
}

let pending: Promise<void> | null = null;

/** Loads the lesson content chunk once. A failure can be tried again. */
export function loadLessonContent(): Promise<void> {
  if (contentLoaded) return Promise.resolve();
  pending ??= import('../generated/lessonContent.json').then(
    (module) => installLessonContent((module as unknown as { default: LessonContent }).default),
    (error: unknown) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}
