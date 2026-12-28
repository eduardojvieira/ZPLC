/**
 * What the Learn surfaces share besides the progress (LRN-001, LRN-004): whether the Learn home is showing, and the lesson the
 * lesson surface of the sidebar shows. Both are about the window, not about the learner, so they are not saved: a restart
 * opens the shell as it was, and the progress says which lesson to continue.
 */
import { create } from 'zustand';
import { LESSON_INDEX, lessonHasReading } from './lessonCatalog';
import { useIDEStore } from '../store/useIDEStore';
import { useShellLayout } from '../store/useShellLayout';
import { writeProjectConfig } from '../utils/fileSystem';
import { parseAndMigrateProject } from '../project/projectModel';
import { loadProject, loadProjectAssets } from '../utils/projectLoader';
import { feedGuarded, mayLeavePlant } from '../store/feedGuard';
import { openLessonWorkspaceFolder } from './managedWorkspace';
import { createWorkspaceMemory, openLessonWorkspace, type WorkspaceDeps } from './lessonWorkspace';
import { restoreStarterFiles } from './restoreStarter';
import { useLearnProgress } from './progressState';
import type { LessonCheckState } from './useLessonCheck';

export interface LearnUiState {
  homeOpen: boolean;
  /** The lesson the sidebar shows; null until the learner or the home picks one, then the last lesson of the progress is used. */
  selected: string | null;
  showHome(): void;
  hideHome(): void;
  /** The lesson whose reading page is showing full screen (LRN-039); null when none is. It never shows together with the home. */
  reading: string | null;
  openReading(id: string): void;
  closeReading(): void;
  select(id: string | null): void;
  /**
   * A lesson is being started: the workspace is being made or reopened (Restore the starter included). The project session changes
   * before the workspace of the new session is set, so a session change while this is true is not the lesson being left.
   */
  starting: boolean;
  /**
   * Starts a lesson: its workspace opens, the lesson is noted as started, the home closes, the sidebar shows it and, when
   * the lesson has a reading page, that page opens (LRN-039). False when it did not
   * open.
   */
  startLesson(id: string): Promise<boolean>;
  /** The lesson whose workspace the window has open, and the project session it was opened in; a new session means it is no longer open. */
  workspace: { lessonId: string; session: number } | null;
  /** The stage the learner opened in the Guide, with its lesson: the Guide that shows it goes when it changes sidebar or is closed. */
  stage: { lessonId: string; index: number } | null;
  /** The check that runs, or the last one that ended (useLessonCheck.ts): it goes on when the Guide that started it is closed. */
  check: LessonCheckState | null;
  /** Puts the starter files of the open workspace back and reloads the project. False when it could not. */
  restoreLesson(id: string): Promise<boolean>;
}

let startLessonRequest = 0;

const memory = createWorkspaceMemory(
  typeof window === 'undefined'
    ? undefined
    : (() => {
        try {
          return window.localStorage;
        } catch {
          return undefined;
        }
      })(),
);

/** True where the main process owns the lesson workspaces: the desktop app, whose preload offers the one typed operation. */
const managedWorkspaces = (): boolean =>
  typeof window !== 'undefined' && window.electronAPI?.learnWorkspace !== undefined && window.electronAPI?.projectFiles !== undefined;

/** The steps of opening a lesson workspace, over the store of the window and its recent folders. */
const workspaceDeps = (): WorkspaceDeps => ({
  memory,
  recents: async () => {
    await useIDEStore.getState().refreshRecentProjects();
    return useIDEStore.getState().recentProjects;
  },
  openRecent: (recentId) => useIDEStore.getState().openRecentProject(recentId),
  createWorkspace: (project) => useIDEStore.getState().copyExampleProjectToFolder(project),
  ...(managedWorkspaces() ? { openManaged: (lessonId: string, project: string) => openLessonWorkspaceFolder(lessonId, project) } : {}),
  now: () => Date.now(),
  wait: (ms) =>
    new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    }),
});

export const useLearnUi = create<LearnUiState>()((set, get) => ({
  homeOpen: false,
  selected: null,
  stage: null,
  check: null,
  showHome: () => set({ homeOpen: true, reading: null }),
  hideHome: () => set({ homeOpen: false }),
  reading: null,
  openReading: (id) => set({ reading: id, homeOpen: false }),
  closeReading: () => set({ reading: null }),
  select: (selected) => set({ selected }),
  starting: false,
  async startLesson(id) {
    const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === id);
    if (!entry) return false;
    const request = ++startLessonRequest;
    set({ starting: true });
    try {
      const outcome = await openLessonWorkspace(workspaceDeps(), id, entry.starter.project);
      if (request !== startLessonRequest || outcome === 'cancelled') return false;
      void useLearnProgress.getState().note({ lessonId: id, started: true, last: true });
      set({
        selected: id,
        stage: null,
        homeOpen: false,
        reading: lessonHasReading(entry) ? id : null,
        workspace: { lessonId: id, session: useIDEStore.getState().projectSession },
      });
      useShellLayout.getState().showActivity('learn');
      return true;
    } finally {
      if (request === startLessonRequest) set({ starting: false });
    }
  },
  workspace: null,
  async restoreLesson(id) {
    const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === id);
    if (!entry) return false;
    let loaded: Awaited<ReturnType<typeof loadProject>> = null;
    let assets: Awaited<ReturnType<typeof loadProjectAssets>> = null;
    try {
      [loaded, assets] = await Promise.all([loadProject(entry.starter.project), loadProjectAssets(entry.starter.project)]);
    } catch {
      return false;
    }
    const { workspace } = get();
    const store = useIDEStore.getState();
    const managed = managedWorkspaces();
    const recentId = memory.get(id);
    // The starter's project file without its `$schema`, as the copy of a new workspace writes it.
    const portable: Record<string, unknown> | null = loaded ? { ...loaded.zplcConfig } : null;
    if (portable) delete portable.$schema;
    const parsed = portable ? parseAndMigrateProject(portable) : null;
    if (
      !workspace ||
      workspace.lessonId !== id ||
      workspace.session !== store.projectSession ||
      (!managed && !recentId) ||
      !store.directoryHandle ||
      !assets ||
      !parsed?.ok
    )
      return false;
    if (feedGuarded() && !(await mayLeavePlant('project'))) return false;
    try {
      await restoreStarterFiles(store.directoryHandle, assets);
      await writeProjectConfig(store.directoryHandle, parsed.project);
    } catch {
      return false;
    }
    set({ starting: true });
    try {
      // The editor reads the folder again: closing discards the buffers of the files that were just rewritten, which is what was confirmed.
      if (!store.closeProject({ discardUnsaved: true })) return false;
      const reopened = managed
        ? (await openLessonWorkspaceFolder(id, entry.starter.project)) !== false
        : await useIDEStore.getState().openRecentProject(recentId!);
      if (reopened) set({ workspace: { lessonId: id, session: useIDEStore.getState().projectSession } });
      return reopened;
    } finally {
      set({ starting: false });
    }
  },
}));

/** The one way in from the Welcome screen, the rail and the Help menu: the home over the editor, the lessons in the sidebar. */
export function openLearnHome(): void {
  useLearnUi.getState().showHome();
  useShellLayout.getState().showActivity('learn');
}
