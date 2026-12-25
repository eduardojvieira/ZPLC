import { LESSON_INDEX } from '../generated/lessonIndex';
import { useT } from '../i18n';
import { useIDEStore } from '../store/useIDEStore';
import { useLearnUi } from './learnUi';

/** What the window calls the open project: the title of the lesson while its workspace is open, else the project's own name. */
export function useProjectTitle(): string | null {
  const { locale } = useT();
  const projectName = useIDEStore((state) => state.projectName);
  const session = useIDEStore((state) => state.projectSession);
  const workspace = useLearnUi((state) => state.workspace);
  const lesson = workspace?.session === session ? LESSON_INDEX.lessons.find((entry) => entry.id === workspace.lessonId) : undefined;
  return lesson?.text[locale].title ?? projectName;
}
