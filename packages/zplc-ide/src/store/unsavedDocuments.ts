/**
 * The unsaved work outside the open text files, for what protects it (R4-14): the project settings, the scenes and their plant maps.
 * The recovery copies keep them, a restart after a crash puts them back, and autosave writes them, as "Save all" does.
 */
import { restoreSceneFile, unsavedSceneFiles, usePlantEdit } from '../plant/editSession';
import { sceneFilePaths } from '../plant/persistence/sceneFiles';
import { t } from '../i18n';
import { parseAndMigrateProject } from '../project/projectModel';
import type { ZPLCProjectV2 } from '../types';
import { fileTreeFileId } from '../utils/fileSystem';
import { useExternalConflicts } from './externalConflicts';
import { useNotifications } from './notifications';
import type { ModifiedFile } from './recoveryPersistence';
import { saveAllDocuments, usePlantMapSave } from './saveAll';
import { useIDEStore } from './useIDEStore';

const CONFIG = 'zplc.json';

/** Each document with unsaved changes, by the path Save gives it and the text it would hold. */
export function unsavedDocuments(): ModifiedFile[] {
  const { projectConfig, projectConfigDirty } = useIDEStore.getState();
  return [
    ...(projectConfig && projectConfigDirty ? [{ path: CONFIG, content: JSON.stringify(projectConfig, null, 2) }] : []),
    ...unsavedSceneFiles(),
    ...Object.values(usePlantMapSave.getState().offers).map(({ key, text }) => ({
      path: sceneFilePaths(key === 'project' ? null : key.slice('file:'.length)).map,
      content: text,
    })),
  ];
}

/** A crash would lose the unsaved work from now on: said where a failed save is said (RB-13). */
export function tellRecoveryNotKept(): void {
  useNotifications.getState().report({ kind: 'save', status: 'warning', title: t('store.recoveryNotKept'), details: 'output' });
}

/** Only the settings of a `zplc.json` that was changed in both places are among the copies. */
export function tellKeptOnce(): void {
  useNotifications.getState().report({ kind: 'save', status: 'warning', title: t('store.recoveryKeptOnce'), details: 'output' });
}

/** Calls `changed` whenever one of those documents may have changed. */
export function watchUnsavedDocuments(changed: () => void): () => void {
  const stops = [
    useIDEStore.subscribe((state, previous) => {
      if (state.projectConfig !== previous.projectConfig || state.projectConfigDirty !== previous.projectConfigDirty) changed();
    }),
    usePlantEdit.subscribe((state, previous) => {
      if (state.version !== previous.version || state.unsaved !== previous.unsaved || state.baseline !== previous.baseline) changed();
    }),
    usePlantMapSave.subscribe(changed),
    // An answered question lets the file be saved again.
    useExternalConflicts.subscribe((state, previous) => {
      if (state.conflicts !== previous.conflicts) changed();
    }),
  ];
  return () => stops.forEach((stop) => stop());
}

/** Puts what a recovery copy holds back as unsaved work, in the document or the text file it belongs to. False when it could not. */
export async function restoreUnsaved(path: string, content: string): Promise<boolean> {
  if (path === CONFIG && restoreSettings(content)) return true; // text that is no settings goes back to its tab
  if (await restoreSceneFile(path, content)) return true;
  const fileId = fileTreeFileId(path);
  await useIDEStore.getState().openFile(fileId);
  if (!useIDEStore.getState().loadedFiles.has(fileId)) return false;
  useIDEStore.getState().updateFileContent(fileId, content);
  return true;
}

function restoreSettings(content: string): boolean {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return false;
  }
  const parsed = parseAndMigrateProject(value);
  if (!parsed.ok && (typeof value !== 'object' || value === null || !('tasks' in value))) return false;
  // Settings that were half typed do not pass the model; they go back as they were, and Save says what is wrong with them.
  const projectConfig = parsed.ok ? parsed.project : (value as ZPLCProjectV2);
  useIDEStore.setState({ projectConfig, projectName: projectConfig.name });
  useIDEStore.getState().updateProjectConfig({});
  return true;
}

/**
 * What autosave does (IDE-007): "Save all", except while a question about a file that changed outside is open, and without the settings
 * that only a person can save: half typed ones, and those of a project whose migration was not accepted yet.
 */
export async function autosaveDocuments(): Promise<void> {
  if (useExternalConflicts.getState().conflicts.length > 0) return;
  const { projectConfig, projectMigrationPreview } = useIDEStore.getState();
  const settings = projectMigrationPreview === null && parseAndMigrateProject(projectConfig).ok;
  await saveAllDocuments({ settings });
}
