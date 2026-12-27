/**
 * The project tree operations of the Explorer (IDE-004): new folder, rename, move, duplicate and delete a folder. Each
 * one changes the disk through a typed project operation, reads the tree again, and keeps what is open (buffers,
 * modified flags, tabs, breakpoints) under the new path, so that no unsaved text is lost or saved back to the old name.
 * What is open follows a rename as soon as the disk has it, before the tree is read: that read can fail, or give way to
 * another one, and Save must not write the old path meanwhile.
 * A refusal is an Error with a message for the user; nothing has changed when one is raised.
 */
import type { IDEState } from './useIDEStore';
import {
  createProjectFolder,
  projectFolderNames,
  readProjectFile,
  removeProjectEntry,
  renameProjectEntry,
  writeProjectFile,
} from '../ipc/projectOps';
import {
  copyName,
  entryNameProblem,
  expandPath,
  joinPath,
  nameClash,
  parentPath,
  remapOpenFiles,
  remapPath,
  removeOpenFiles,
  renameTaskPrograms,
  type OpenFilesState,
} from '../project/treeOperations';
import { fileTreeFileId, findFileInTree, isProgramSourceFile } from '../utils/fileSystem';
import type { FileTreeNode } from '../types';
import { flushRecovery } from './recoveryPersistence';
import { SHOW_OUTPUT } from './consoleEntries';
import { t } from '../i18n';

export interface TreeActionsHost {
  get(): IDEState;
  set(partial: Partial<IDEState>): void;
}

const refuse = (message: string): never => {
  throw new Error(message);
};

function open(host: TreeActionsHost): { tree: FileTreeNode; handle: FileSystemDirectoryHandle; session: number } {
  const state = host.get();
  if (!state.isProjectOpen || !state.fileTree || !state.directoryHandle) return refuse('Open a project first.');
  return { tree: state.fileTree, handle: state.directoryHandle, session: state.projectSession };
}

/** The node at a project-relative path; the empty path is the project folder itself. */
const nodeAt = (tree: FileTreeNode, path: string): FileTreeNode | null => (path === '' || path === '/' ? tree : findFileInTree(tree, path));

const sameName = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();

function entryAt(tree: FileTreeNode, path: string): FileTreeNode {
  const node = path === '' || path === '/' ? null : findFileInTree(tree, path);
  return node ?? refuse('That item is no longer in the project.');
}

const openFiles = (state: IDEState): OpenFilesState => ({
  loadedFiles: state.loadedFiles,
  openTabs: state.openTabs,
  activeFileId: state.activeFileId,
  breakpoints: state.debug.breakpoints,
});

type HandleAt = (path: string) => FileSystemFileHandle;

/** A handle to the file at `path` that needs no tree: it reads and writes that path when it is used. */
export const fileHandleAt = (root: FileSystemDirectoryHandle, path: string): FileSystemFileHandle => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return {
    kind: 'file',
    name,
    getFile: async () => new File([(await readProjectFile(root, path)) as BlobPart], name),
    createWritable: async () => {
      const parts: BlobPart[] = [];
      return {
        write: async (part: BlobPart) => void parts.push(part),
        close: async () => writeProjectFile(root, path, new Uint8Array(await new Blob(parts).arrayBuffer())),
      };
    },
  } as unknown as FileSystemFileHandle;
};

/** The saves and renames of one project session, one at a time, the renames done, and the files that they gave a new id. */
const noTurns = (session: number) => ({
  session,
  last: Promise.resolve(),
  moves: [] as { from: string; to: string }[],
  movedIds: new Map<string, string>(),
  /** The rename that the disk is making now, and its end. */
  renaming: null as { from: string; done: Promise<void> } | null,
});
let turns = noTurns(-1);

/**
 * Runs `work` after the saves and renames asked before it: a save that overlaps a rename would write the old path again.
 * Each project session has its own line, so one that never ends holds nothing of the next project. `work` must not wait
 * for another turn.
 */
export function inFileTurn<T>(session: number, work: () => Promise<T>): Promise<T> {
  if (turns.session !== session) turns = noTurns(session);
  const turn = turns.last.then(work);
  turns.last = turn.then(
    () => undefined,
    () => undefined,
  );
  return turn;
}

/** The id that the open file `id` has now, when a rename moved it after a save of `id` was asked. */
export function currentFileId(state: IDEState, id: string): string {
  let current = id;
  while (!state.loadedFiles.has(current) && turns.movedIds.has(current)) current = turns.movedIds.get(current)!;
  return current;
}

/**
 * Reads the file at `path`, which is not open yet, and gives the path it has at the end. A rename of it meanwhile may have left another
 * file under the path that was read, so it is read again where it went, until no rename touched it during the read.
 */
export async function readFollowingRenames<T>(session: number, path: string, read: (path: string) => Promise<T>): Promise<[string, T]> {
  for (;;) {
    const before = turns.session === session ? turns.moves.length : 0;
    const answer = await Promise.allSettled([read(path)]);
    while (turns.session === session && turns.renaming && remapPath(path, turns.renaming.from, '') !== null) await turns.renaming.done;
    let now: string | null = null;
    if (turns.session === session) for (const { from, to } of turns.moves.slice(before)) now = remapPath(now ?? path, from, to) ?? now;
    if (now !== null) path = now;
    else if (answer[0].status === 'rejected') throw answer[0].reason;
    else return [path, answer[0].value];
  }
}

/** The open file at `path` is known to have no file on disk: its save makes one, and asks about none (`externalChanges.ts`). */
function withNoFile(open: OpenFilesState, path: string): OpenFilesState {
  const id = fileTreeFileId(path);
  const file = open.loadedFiles.get(id);
  return file ? { ...open, loadedFiles: new Map(open.loadedFiles).set(id, { ...file, diskContent: null }) } : open;
}

/**
 * Makes room at `to`, where the disk now has what was at `from`: an open file with unsaved text whose name was taken gets a
 * free one next to it, so both texts stay open and each one is saved to its own file; one without unsaved text is closed.
 * `onDisk` has the names in each folder, or null when it could not be read: then any name may be taken.
 */
function makeRoom(
  host: TreeActionsHost,
  open: OpenFilesState,
  from: string,
  to: string,
  onDisk: ReadonlyMap<string, readonly string[] | null>,
  handleAt: HandleAt,
): OpenFilesState {
  const tree = host.get().fileTree;
  let next = open;
  for (const file of open.loadedFiles.values()) {
    if (remapPath(file.path, to, '') === null) continue;
    if (!file.isModified) {
      next = removeOpenFiles(next, file.path);
      continue;
    }
    const names = onDisk.get(parentPath(file.path)) ?? null;
    const isOnDisk = (name: string) => names === null || names.some((other) => sameName(other, name));
    const source = remapPath(file.path, to, from);
    if (!isOnDisk(file.name) && !(source !== null && open.loadedFiles.has(fileTreeFileId(source)))) {
      next = withNoFile(next, file.path);
      continue;
    }
    const pathOf = (name: string) => joinPath(parentPath(file.path), name);
    // The tree and the open files still have the old path of what moved.
    const isTaken = (path: string | null) =>
      path !== null && (next.loadedFiles.has(fileTreeFileId(path)) || (tree !== null && findFileInTree(tree, path) !== null));
    const name = copyName(
      file.name,
      (candidate) =>
        !isOnDisk(candidate) &&
        !isTaken(pathOf(candidate)) &&
        !isTaken(remapPath(pathOf(candidate), to, from)) &&
        !(tree !== null && nameClash(tree, candidate, null)),
    );
    next = withNoFile(
      remapOpenFiles(next, file.path, pathOf(name), () => null, handleAt),
      pathOf(name),
    );
    report(host, 'warning', t('store.renameKeptText', { path: file.path, other: pathOf(name) }));
    host.set(SHOW_OUTPUT);
  }
  return next;
}

/** Waits for its turn, renames the entry on disk and moves what is open under it to the new path. */
function relocate(host: TreeActionsHost, root: FileSystemDirectoryHandle, session: number, from: string, to: string): Promise<void> {
  return inFileTurn(session, () => {
    const mine = turns;
    const work = relocateNow(host, root, session, from, to);
    const end = () => void (mine.renaming = null);
    mine.renaming = { from, done: work.then(end, end) };
    return work;
  });
}

async function relocateNow(
  host: TreeActionsHost,
  root: FileSystemDirectoryHandle,
  session: number,
  from: string,
  to: string,
): Promise<void> {
  // A file deleted outside can still be open with unsaved text under the name that is now free: that text is not replaced.
  const waiting = (isAsked: (path: string) => boolean = () => true) =>
    [...host.get().loadedFiles.values()].find((file) => file.isModified && remapPath(file.path, to, '') !== null && isAsked(file.path));
  const refuseFor = (name: string) => refuse(t('store.nameOpenUnsaved', { name }));
  if (host.get().projectSession !== session) refuse(t('store.renameProjectChanged'));
  const before = waiting();
  if (before) refuseFor(before.name);
  await renameProjectEntry(root, from, to);
  if (host.get().projectSession !== session) return;
  const typedMeanwhile = waiting();
  if (typedMeanwhile) {
    const undone = await renameProjectEntry(root, to, from).then(
      () => true,
      () => false,
    );
    if (undone) refuseFor(typedMeanwhile.name);
  }
  const onDisk = new Map<string, string[] | null>();
  for (let file = waiting(); file; file = waiting((path) => !onDisk.has(parentPath(path)))) {
    const folder = parentPath(file.path);
    onDisk.set(folder, await projectFolderNames(root, folder).catch(() => null));
  }
  if (host.get().projectSession !== session) return;
  // From here to the end nothing waits: the disk has the new path, and what is open follows it in one step.
  const handleAt = (path: string) => fileHandleAt(root, path);
  const kept = makeRoom(host, openFiles(host.get()), from, to, onDisk, handleAt);
  const state = host.get();
  turns.moves.push({ from, to });
  for (const [id, file] of state.loadedFiles) {
    const path = remapPath(file.path, from, to);
    if (path === null) continue;
    turns.movedIds.delete(fileTreeFileId(path)); // moved back: no circle
    turns.movedIds.set(id, fileTreeFileId(path));
  }
  const next = remapOpenFiles(
    kept,
    from,
    to,
    (path) => ({ id: fileTreeFileId(path), name: path, type: 'file', path, handle: handleAt(path) }),
    handleAt,
  );
  host.set({
    loadedFiles: next.loadedFiles,
    openTabs: next.openTabs,
    activeFileId: next.activeFileId,
    debug: { ...state.debug, breakpoints: next.breakpoints },
  });
  // The copy kept for a crash is still under the old path, where the next start would find no file and drop it.
  void flushRecovery();
}

/** Reads the tree again with the folders as they were open, plus `reveal`, and gives the files that moved the handles of the new tree. */
async function settle(
  host: TreeActionsHost,
  session: number,
  change: { from: string; to: string } | { removed: string } | null,
  reveal: string | null,
): Promise<void> {
  await host.get().refreshFileTree();
  const state = host.get();
  if (state.projectSession !== session || !state.fileTree) return;
  const tree = reveal !== null ? expandPath(state.fileTree, reveal) : state.fileTree;
  const open = openFiles(state);
  const next =
    // A tree that still has the old path was read before the rename: it says nothing about the new one.
    change === null || ('from' in change && findFileInTree(tree, change.from) !== null)
      ? open
      : 'removed' in change
        ? removeOpenFiles(open, change.removed)
        : remapOpenFiles(
            open,
            change.to,
            change.to,
            (path) => findFileInTree(tree, path),
            (path) => fileHandleAt(state.directoryHandle!, path),
          );
  host.set({
    fileTree: tree,
    loadedFiles: next.loadedFiles,
    openTabs: next.openTabs,
    activeFileId: next.activeFileId,
    debug: { ...state.debug, breakpoints: next.breakpoints },
    ...(change === null
      ? {}
      : {
          compilerMessages: [],
          compilerMessagesChecked: false,
          compilerResultsFromEarlierBuild: false,
          compilerNavigationTarget: null,
          compilerRunId: state.compilerRunId + 1,
        }),
  });
}

const report = (host: TreeActionsHost, type: 'success' | 'warning', message: string) =>
  host.get().addConsoleEntry({ type, message, source: 'system' });

export async function createFolder(host: TreeActionsHost, parent: string, rawName: string): Promise<void> {
  const name = rawName.trim();
  const problem = entryNameProblem(name);
  if (problem) refuse(problem);
  const { tree, handle, session } = open(host);
  const parentNode = nodeAt(tree, parent);
  if (!parentNode || parentNode.type !== 'directory') refuse('Choose an existing folder.');
  if (parentNode!.children?.some((child) => sameName(child.name, name))) refuse(`${name} already exists.`);
  const path = joinPath(parent === '/' ? '' : parent, name);
  await createProjectFolder(handle, path);
  await settle(host, session, null, path);
  report(host, 'success', `Created folder: ${name}`);
}

export async function renameEntry(host: TreeActionsHost, path: string, rawName: string): Promise<void> {
  const name = rawName.trim();
  const problem = entryNameProblem(name);
  if (problem) refuse(problem);
  const { tree, handle, session } = open(host);
  const node = entryAt(tree, path);
  if (name === node.name) return;
  const parent = parentPath(path);
  const siblings = nodeAt(tree, parent)?.children ?? [];
  if (siblings.some((sibling) => sibling.path !== path && sameName(sibling.name, name))) refuse(`${name} already exists.`);
  const clash = node.type === 'file' ? nameClash(tree, name, path) : null;
  if (clash)
    refuse(
      `${clash.name} already exists in ${parentPath(clash.path) || 'the project'}, and the build reads it as the same name as ${name}.`,
    );
  const to = joinPath(parent, name);
  await relocate(host, handle, session, path, to);
  await settle(host, session, { from: path, to }, parent);
  report(host, 'success', `Renamed ${node.name} to ${name}`);
  if (node.type === 'file') await followTasks(host, session, node.name, name);
}

/** Tasks name their programs by file name, so a renamed program must be renamed there too, or the build loses it. */
async function followTasks(host: TreeActionsHost, session: number, oldName: string, newName: string): Promise<void> {
  const state = host.get();
  if (state.projectSession !== session || !state.projectConfig) return;
  const { tasks, changed } = renameTaskPrograms(state.projectConfig.tasks, oldName, newName);
  if (changed === 0) return;
  const wasDirty = state.projectConfigDirty;
  state.updateProjectConfig({ tasks });
  if (wasDirty) {
    report(
      host,
      'warning',
      `${
        changed === 1 ? 'A task' : `${changed} tasks`
      } now run${changed === 1 ? 's' : ''} ${newName}. Save the project settings to keep it.`,
    );
    return;
  }
  await host.get().saveProjectConfig();
}

export async function moveEntry(host: TreeActionsHost, path: string, targetFolder: string): Promise<void> {
  const { tree, handle, session } = open(host);
  const node = entryAt(tree, path);
  const folder = targetFolder === '/' ? '' : targetFolder;
  const targetNode = nodeAt(tree, folder);
  if (!targetNode || targetNode.type !== 'directory') refuse('Choose an existing folder.');
  if (node.type === 'directory' && remapPath(folder, path, '') !== null) refuse(`${node.name} cannot be moved into itself.`);
  if (folder === parentPath(path)) refuse(`${node.name} is already there.`);
  if (targetNode!.children?.some((child) => sameName(child.name, node.name))) refuse(`${node.name} already exists in that folder.`);
  const to = joinPath(folder, node.name);
  await relocate(host, handle, session, path, to);
  await settle(host, session, { from: path, to }, folder);
  report(host, 'success', `Moved ${node.name} to ${folder || 'the project folder'}`);
  if (isProgramSourceFile(node.name) && folder !== 'src')
    report(host, 'warning', `${node.name} is outside src: the build reads only the files directly in src.`);
}

/** Copies the file under a free name next to it, from what the editor shows when it is open. Returns the path of the copy. */
export async function duplicateEntry(host: TreeActionsHost, path: string): Promise<string> {
  const { tree, handle, session } = open(host);
  const node = entryAt(tree, path);
  if (node.type !== 'file') refuse('Only files can be duplicated.');
  const parent = parentPath(path);
  const siblings = nodeAt(tree, parent)?.children ?? [];
  const name = copyName(
    node.name,
    (candidate) => !siblings.some((sibling) => sameName(sibling.name, candidate)) && !nameClash(tree, candidate, null),
  );
  const loaded = host.get().loadedFiles.get(fileTreeFileId(path));
  const bytes = loaded ? new TextEncoder().encode(loaded.content) : await readProjectFile(handle, path);
  const to = joinPath(parent, name);
  await writeProjectFile(handle, to, bytes);
  await settle(host, session, null, parent);
  report(host, 'success', `Created: ${name} (a copy of ${node.name})`);
  return to;
}

export async function deleteFolder(host: TreeActionsHost, path: string): Promise<void> {
  const { tree, handle, session } = open(host);
  const node = entryAt(tree, path);
  if (node.type !== 'directory') refuse('Only folders can be deleted here.');
  await removeProjectEntry(handle, path, true);
  await settle(host, session, { removed: path }, null);
  report(host, 'success', `Deleted folder: ${node.name}`);
}
