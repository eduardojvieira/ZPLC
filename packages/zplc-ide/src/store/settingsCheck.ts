/**
 * `zplc.json` against the settings the window holds (RB-14, RB-22): asked about when both changed, and never written over when the one
 * on disk cannot be read.
 */
import { t } from '../i18n';
import type { ZPLCProjectConfig, ZPLCProjectV2 } from '../types';
import { readProjectConfig, type ProjectConfigReadResult } from '../utils/fileSystem';
import { seenSettings } from '../utils/seenSettings';
import { unseenOnDisk } from './diskCheck';
import { ask, assertAnswered, type ExternalConflict } from './externalConflicts';

const PATH = 'zplc.json';

/** What to say of a `zplc.json` that cannot be read, with its first problem. */
export function unreadableSettings(read: Extract<ProjectConfigReadResult, { kind: 'invalid' }>): string {
  const [first] = read.diagnostics;
  return t('store.configUnreadable', { place: first?.path ?? '$', reason: first?.message ?? '-' });
}

/** The question about unsaved settings when the ones on disk are others. */
export const settingsQuestion = (mine: ZPLCProjectConfig, disk: ZPLCProjectV2, known?: string): ExternalConflict => ({
  path: PATH,
  name: PATH,
  disk: JSON.stringify(disk, null, 2),
  settings: { mine: JSON.stringify(mine, null, 2), config: disk, known },
});

/** Throws, with the reason to show, when saving `mine` would replace settings nobody here has seen; it asks about them when it can. */
export async function assertSettingsSeen(root: FileSystemDirectoryHandle, mine: ZPLCProjectConfig): Promise<void> {
  assertAnswered(PATH);
  const known = seenSettings(root); // the next read notes the text it finds
  if ((await unseenOnDisk(root, PATH, known, JSON.stringify(mine))) === null) return;
  const read = await readProjectConfig(root);
  if (read.kind === 'invalid') throw new Error(unreadableSettings(read));
  if (read.kind === 'valid') ask(settingsQuestion(mine, read.config, known));
  assertAnswered(PATH);
}
