/**
 * What the language service may do to the application: read and change project files through the editor's store, and
 * show a place of a file. The files it changes become modified files of the editor, as an edit of the author would,
 * and are saved only by the author (a rename across files is reviewed in the tabs it opens). A plant map has no tab: it
 * waits as the unsaved bindings of the plant map editor do, which Save all, Run and the close guard know.
 */

import { listScenes, saveProjectPlantMap, saveScenePlantMap } from '../plant/persistence/sceneFiles';
import { t } from '../i18n';
import { useNotifications } from '../store/notifications';
import { offerPlantMapSave, takePlantMapOffer, usePlantMapSave } from '../store/saveAll';
import { useAppSettings } from '../store/useAppSettings';
import { useIDEStore } from '../store/useIDEStore';
import type { FileTreeNode } from '../types';
import { findFileInTree, loadFileFromTree, readFileContent } from '../utils/fileSystem';
import type { ProjectBridge } from './monacoProviders';
import { WATCH_DOCUMENT } from './pathPlaces';
import type { OtherFile } from './renameElsewhere';

const NOT_TEXT: ReadonlySet<string> = new Set(['IL', 'LD', 'FBD', 'SFC']);
const SCENARIO = /\.scenario\.json$/i;

/** The scene a plant map belongs to, by the key its unsaved bindings are offered under; undefined for any other file. */
function mapKeyOf(path: string): string | undefined {
  if (path === 'plant-map.json') return 'project';
  const name = /^scenes\/(.+)\.plant-map\.json$/.exec(path)?.[1];
  return name === undefined ? undefined : `file:${name}`;
}

/** The text of a file the tree does not list, from the folder of the project; undefined when there is none. */
async function onDisk(path: string): Promise<string | undefined> {
  const parts = path.split('/');
  try {
    let folder = useIDEStore.getState().directoryHandle;
    for (const name of parts.slice(0, -1)) folder = (await folder?.getDirectoryHandle(name)) ?? null;
    return folder ? await readFileContent(await folder.getFileHandle(parts[parts.length - 1]!)) : undefined;
  } catch (error) {
    if (error instanceof Error && error.name === 'NotFoundError') return undefined;
    throw new Error(path, { cause: error });
  }
}

async function writeMap(path: string, key: string, content: string): Promise<boolean> {
  const root = useIDEStore.getState().directoryHandle;
  if (!root) return false;
  if (content === (await onDisk(path))) takePlantMapOffer(key);
  else {
    const withdraw = offerPlantMapSave({
      key,
      text: content,
      name: path.split('/').pop()!,
      save: async () => {
        if (key === 'project') await saveProjectPlantMap(root, content);
        else await saveScenePlantMap(root, key.slice('file:'.length), content);
        withdraw();
      },
    });
  }
  usePlantMapSave.setState(({ rewritten }) => ({ rewritten: rewritten + 1 }));
  return true;
}

export const ideBridge: ProjectBridge = {
  indentSize: () => useAppSettings.getState().settings.editorTabSize,

  async readFile(path) {
    const state = useIDEStore.getState();
    if (path === WATCH_DOCUMENT) return JSON.stringify(state.debug.watchVariables);
    const loaded = [...state.loadedFiles.values()].find((file) => file.path === path);
    if (loaded) return loaded.content;
    const key = mapKeyOf(path);
    if (key !== undefined) return usePlantMapSave.getState().offers[key]?.text ?? (await onDisk(path));
    const node = state.fileTree ? findFileInTree(state.fileTree, path) : null;
    if (!node || node.type !== 'file') return undefined;
    return (await loadFileFromTree(node))?.content;
  },

  async writeFile(path, content) {
    if (path === WATCH_DOCUMENT) {
      useIDEStore.setState(({ debug }) => ({ debug: { ...debug, watchVariables: JSON.parse(content) as string[] } }));
      return true;
    }
    let state = useIDEStore.getState();
    let file = [...state.loadedFiles.values()].find((candidate) => candidate.path === path);
    const key = mapKeyOf(path);
    if (!file && key !== undefined) return writeMap(path, key, content);
    if (!file) {
      const node = state.fileTree ? findFileInTree(state.fileTree, path) : null;
      if (!node || node.type !== 'file') return false;
      // behind: showing a diagram, even for a moment, closes the text editor that asked for the rename, and its own edits are lost
      await state.openFile(node.id, { behind: true });
      state = useIDEStore.getState();
      file = state.loadedFiles.get(node.id);
    }
    if (!file) return false;
    state.updateFileContent(file.id, content);
    return true;
  },

  renameEnded(refusal) {
    const notices = useNotifications.getState();
    if (!refusal) return notices.dismissKind('rename');
    const title = t('rename.refused', { name: refusal.name });
    notices.report({ kind: 'rename', status: 'warning', title, detail: refusal.reason, details: 'output' });
    useIDEStore.getState().addConsoleEntry({ type: 'warning', message: `${title}. ${refusal.reason}`, source: 'system' });
  },

  open: (path, line, column) => useIDEStore.getState().navigateToCompilerDiagnostic(path, line, column),

  async otherFiles() {
    const { fileTree, loadedFiles, projectConfig, directoryHandle, debug } = useIDEStore.getState();
    const found: OtherFile[] = [{ path: WATCH_DOCUMENT, language: 'JSON', content: JSON.stringify(debug.watchVariables) }];
    if (projectConfig) found.push({ path: 'zplc.json', language: 'JSON', content: JSON.stringify(projectConfig) });
    const visit = async (node: FileTreeNode): Promise<void> => {
      for (const child of node.children ?? []) await visit(child);
      const language = NOT_TEXT.has(node.language ?? '') ? node.language! : SCENARIO.test(node.path) ? 'JSON' : undefined;
      if (node.type !== 'file' || language === undefined) return;
      const file = loadedFiles.get(node.id) ?? (await loadFileFromTree(node).catch(() => null));
      if (!file) throw new Error(node.path);
      found.push({ path: node.path, language, content: file.content });
    };
    if (fileTree) await visit(fileTree);
    if (!directoryHandle) return found;
    // the tree lists no plant map. One whose scene is being edited, or was and is not saved, has a copy in that session: it stays
    const { usePlantEdit } = await import('../plant/editSession');
    const { sceneRef, unsaved } = usePlantEdit.getState();
    for (const path of ['plant-map.json', ...(await listScenes(directoryHandle)).map((name) => `scenes/${name}.plant-map.json`)]) {
      const content = await ideBridge.readFile(path);
      const key = mapKeyOf(path)!;
      if (content !== undefined) found.push({ path, language: 'JSON', content, locked: sceneRef === key || key in unsaved });
    }
    return found;
  },
};
