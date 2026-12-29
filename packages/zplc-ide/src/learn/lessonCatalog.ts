/**
 * The lesson list the start page and the Learn home read, and the full text and reading pages the application loads on
 * use (IDE-015). The catalog is the small generated list; lessonContent.json holds the stages, hints and reading pages of
 * every lesson in one chunk that loads after a project opens, not at start.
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
export type LessonContentStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Reads the generated chunk. */
async function readLessonContentChunk(): Promise<LessonContent> {
  const module = await import('../generated/lessonContent.json');
  return (module as unknown as { default: LessonContent }).default;
}

let reader: () => Promise<LessonContent> = readLessonContentChunk;
let contentLoaded = false;
let status: LessonContentStatus = 'idle';
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
const statusListeners = new Set<() => void>();

const initial = catalog as unknown as LessonIndex;
const summaries = new Map(
  initial.lessons.map((entry) => [entry.id, { text: entry.text, hasReading: entry.hasReading === true || entry.reading !== undefined }]),
);

export const LESSON_INDEX: LessonIndex = initial;

type MutableEntry = { text: LessonIndexEntry['text']; reading?: LessonReading; hasReading?: boolean };

function notifyStatus(): void {
  for (const listener of statusListeners) listener();
}

/** Whether a lesson has a reading page: the start catalog carries only the flag until the content loads. */
export const lessonHasReading = (entry: { reading?: LessonReading; hasReading?: boolean }): boolean =>
  entry.reading !== undefined || entry.hasReading === true;

/** Puts the full text and reading page of every lesson into the list that is already exported. */
export function installLessonContent(content: LessonContent): void {
  for (const entry of LESSON_INDEX.lessons) {
    const item = content[entry.id];
    if (!item) continue;
    const mutable = entry as MutableEntry;
    mutable.text = item.text;
    if (item.reading) {
      mutable.reading = item.reading;
      delete mutable.hasReading;
    } else {
      delete mutable.reading;
      delete mutable.hasReading;
    }
  }
  contentLoaded = true;
  status = 'ready';
  for (const listener of listeners) listener();
  notifyStatus();
}

/** Puts the start catalog back, for a test of the load path or a failed load. */
export function resetLessonContent(): void {
  for (const entry of LESSON_INDEX.lessons) {
    const summary = summaries.get(entry.id);
    if (!summary) continue;
    const mutable = entry as MutableEntry;
    mutable.text = summary.text;
    delete mutable.reading;
    if (summary.hasReading) mutable.hasReading = true;
    else delete mutable.hasReading;
  }
  contentLoaded = false;
  status = 'idle';
  pending = null;
  reader = readLessonContentChunk;
  for (const listener of listeners) listener();
  notifyStatus();
}

export function onLessonContentInstalled(listener: () => void): void {
  listeners.add(listener);
}

export function lessonContentLoaded(): boolean {
  return contentLoaded;
}

export function lessonContentStatus(): LessonContentStatus {
  return status;
}

export function subscribeLessonContent(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

/** Replaces the chunk reader; tests use this to make the load fail and try again. */
export function setLessonContentReader(next: () => Promise<LessonContent>): void {
  reader = next;
}

/** Loads the lesson content chunk once. A failure changes nothing and can be tried again. */
export function loadLessonContent(loader?: () => Promise<LessonContent>): Promise<void> {
  if (contentLoaded) return Promise.resolve();
  if (pending) return pending;
  status = 'loading';
  notifyStatus();
  pending = (async () => {
    try {
      installLessonContent(await (loader ?? reader)());
    } catch (error) {
      status = 'error';
      notifyStatus();
      throw error;
    } finally {
      pending = null;
    }
  })();
  return pending;
}
