import { LESSON_INDEX } from '../generated/lessonIndex';
import { installLessonContent, type LessonContent } from '../learn/lessonCatalog';

/** The full lesson texts and readings of the generated index, as the application loads them on use. */
export function fullLessonContent(): LessonContent {
  return Object.fromEntries(
    LESSON_INDEX.lessons.map((entry) => [entry.id, { text: entry.text, ...(entry.reading ? { reading: entry.reading } : {}) }]),
  );
}

/** Installs the full content through the same path the application uses. */
export function installFullLessonContent(): void {
  installLessonContent(fullLessonContent());
}

installFullLessonContent();
