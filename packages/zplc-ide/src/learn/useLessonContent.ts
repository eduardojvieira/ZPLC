import { useSyncExternalStore } from 'react';
import { lessonContentStatus, subscribeLessonContent } from './lessonCatalog';

/** The lesson content load state, for the surfaces that show the lesson text. */
export function useLessonContentStatus() {
  return useSyncExternalStore(subscribeLessonContent, lessonContentStatus, lessonContentStatus);
}
