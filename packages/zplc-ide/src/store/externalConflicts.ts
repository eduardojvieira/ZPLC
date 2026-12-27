/**
 * The open questions about files that changed outside ZPLC while the person had another version of them (IDE-004), apart from the
 * watch that asks them (`externalChangeWatch.ts`), so that every writer of a project file can see them: a file whose question is
 * open is not written until the person answers (R4-17).
 */
import { create } from 'zustand';
import { t } from '../i18n';
import type { ZPLCProjectV2 } from '../types';

export interface ExternalConflict {
  path: string;
  name: string;
  /** The text on disk, or null when the file was deleted. */ disk: string | null;
  /**
   * For `zplc.json` with unsaved Project Settings: the person's settings as text, the settings on disk to load, and the text the person's
   * were made from, when it is known.
   */
  settings?: { mine: string; config: ZPLCProjectV2; known?: string };
  /** For `scene.json` or `plant-map.json` with unsaved edits of the project's scene: the person's version as text. */
  scene?: { mine: string };
}

/**
 * A file replaced from outside. `before` is what Studio had, when it knew (`kind: 'file'` only): with it the notice shows
 * what changed and can restore it. A `plant` or `project` notice only names the file.
 */
export interface ExternalNotice {
  path: string;
  name: string;
  kind: 'file' | 'plant' | 'project';
  before?: string;
  after?: string;
  /** Why the last Restore did not happen, as the notice says it. */
  error?: string;
}

/** What "What changed" shows: the text Studio had against the text on disk. */
export interface ExternalReview {
  path: string;
  name: string;
  before: string;
  after: string;
}

export const useExternalConflicts = create<{ conflicts: ExternalConflict[]; notices: ExternalNotice[]; review: ExternalReview | null }>(
  () => ({ conflicts: [], notices: [], review: null }),
);

/** Asks about a file, in place of an earlier question about it. */
export function ask(conflict: ExternalConflict): void {
  useExternalConflicts.setState((state) => ({
    conflicts: [...state.conflicts.filter((item) => item.path !== conflict.path), conflict],
  }));
}

/** Throws, with the reason to show, while the person has not answered which version of one of `paths` to keep. */
export function assertAnswered(...paths: string[]): void {
  const asked = useExternalConflicts.getState().conflicts.find((conflict) => paths.includes(conflict.path));
  if (asked) throw new Error(t('store.saveWaitsForAnswer', { path: asked.path }));
}
