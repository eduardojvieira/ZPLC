/**
 * The unsaved work outside the open text files, for what protects it (R4-14): the project settings, the scenes and their plant maps.
 * The recovery copies keep them, a restart after a crash puts them back, and autosave writes them, as "Save all" does.
 */
import { sha256Text } from '../components/candidateSources';
import { restoreSceneFile, sceneEditText, unsavedSceneFiles, usePlantEdit } from '../plant/editSession';
import { sceneFilePaths } from '../plant/persistence/sceneFiles';
import { t } from '../i18n';
import { parseAndMigrateProject } from '../project/projectModel';
import type { ZPLCProjectV2 } from '../types';
import { fileTreeFileId, readProjectConfig, readTextAt } from '../utils/fileSystem';
import { seenText } from '../utils/seenOnDisk';
import { sameContent } from './diskCheck';
import { ask, useExternalConflicts } from './externalConflicts';
import { useNotifications } from './notifications';
import type { ModifiedFile } from './recoveryPersistence';
import { saveAllDocuments, usePlantMapSave } from './saveAll';
import { settingsQuestion } from './settingsCheck';
import { useIDEStore } from './useIDEStore';

const CONFIG = 'zplc.json';

/** Each document with unsaved changes, by the path Save gives it and the text it would hold. */
export function unsavedDocuments(): ModifiedFile[] {
  const { projectConfig, projectConfigDirty, directoryHandle } = useIDEStore.getState();
  // While the question about the settings is open the disk has a version the person did not take: the next start has to ask again.
  const asked = useExternalConflicts.getState().conflicts.some((conflict) => conflict.path === CONFIG);
  const settingsDisk = asked ? null : directoryHandle ? seenText(directoryHandle, CONFIG) : undefined;
  return [
    ...(projectConfig && projectConfigDirty ? [{ path: CONFIG, content: JSON.stringify(projectConfig, null, 2), disk: settingsDisk }] : []),
    ...unsavedSceneFiles(),
    ...Object.values(usePlantMapSave.getState().offers).map(({ key, text, known }) => {
      const path = sceneFilePaths(key === 'project' ? null : key.slice('file:'.length)).map;
      return { path, content: text, disk: (directoryHandle && seenText(directoryHandle, path)) ?? known };
    }),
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

/** The text on disk when it is none that the copy was made from (`RecoveryEntry.disk`): a save of the copy would lose it. */
async function strangerOnDisk(path: string, content: string, mark: string | null | undefined): Promise<string | null> {
  const { directoryHandle } = useIDEStore.getState();
  const disk = directoryHandle && (await readTextAt(directoryHandle, path));
  if (!disk || disk.trim() === '' || sameContent(disk, content)) return null;
  return mark && (await sha256Text(disk)) === mark ? null : disk;
}

/**
 * Puts what a recovery copy holds back as unsaved work, in the document or the text file it belongs to. False when it could not. A file
 * that changed on disk since the copy was made is asked about at once, and no save writes it before the answer.
 */
export async function restoreUnsaved(path: string, content: string, mark?: string | null): Promise<boolean> {
  const session = useIDEStore.getState().projectSession;
  const disk = await strangerOnDisk(path, content, mark);
  if (useIDEStore.getState().projectSession !== session) return false;
  if (!(await putBack(path, content, disk !== null))) return false;
  if (disk !== null) await askAboutDisk(path, disk);
  return true;
}

/** The question about the version on disk, as the watch of the folder asks it for the same document. */
async function askAboutDisk(path: string, disk: string): Promise<void> {
  const { directoryHandle, projectConfig, projectConfigDirty } = useIDEStore.getState();
  if (path === CONFIG && projectConfigDirty && projectConfig && directoryHandle) {
    const read = await readProjectConfig(directoryHandle);
    if (read.kind === 'valid') ask(settingsQuestion(projectConfig, read.config)); // one that cannot be read stops the save by itself
    return;
  }
  const edits = sceneEditText(path);
  ask({ path, name: path.split('/').at(-1)!, disk, ...(edits === undefined ? {} : { scene: { mine: edits } }) });
}

/** `stranger`: the disk has a version the copy was not made from, so it is not recorded as the base of what is put back. */
async function putBack(path: string, content: string, stranger: boolean): Promise<boolean> {
  if (path === CONFIG && restoreSettings(content)) return true; // text that is no settings goes back to its tab
  if (await restoreSceneFile(path, content, stranger)) return true;
  const fileId = fileTreeFileId(path);
  await useIDEStore.getState().openFile(fileId);
  if (!useIDEStore.getState().loadedFiles.has(fileId)) return false;
  useIDEStore.getState().updateFileContent(fileId, content);
  if (stranger) {
    const { loadedFiles } = useIDEStore.getState();
    useIDEStore.setState({ loadedFiles: new Map(loadedFiles).set(fileId, { ...loadedFiles.get(fileId)!, diskContent: null }) });
  }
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
