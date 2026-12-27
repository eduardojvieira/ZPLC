/**
 * Scenes saved with the project (SCN-006): `<project>/scenes/<name>.scene.json`, through the same directory handle every other
 * project file uses, so the main-process rules (containment, size caps) apply unchanged. Only a bare name is accepted, never a path.
 */
import { create } from 'zustand';
import { t } from '../../i18n';
import type { PlantSceneFile } from '../contracts';
import { parseScene } from '../core/scene';
import { assertDiskSeen, type KnownText } from '../../store/diskCheck';
import { assertAnswered } from '../../store/externalConflicts';
import { decoded, readTextAt } from '../../utils/fileSystem';

/** Plan choice: a scene is data, a megabyte holds thousands of parts. */
export const MAX_SCENE_BYTES = 1024 * 1024;

/** Counts the plant maps written by the map editor: the views that read a map from the disk read it again after each (FLW-005). */
export const usePlantMapWrites = create<{ revision: number }>(() => ({ revision: 0 }));
export const mapWritten = () => usePlantMapWrites.setState(({ revision }) => ({ revision: revision + 1 }));
/** Counts the writes in `scenes/`: a list of the scenes of the project reads the folder again after each, whoever wrote. */
export const useSceneWrites = create<{ revision: number }>(() => ({ revision: 0 }));
const SCENES_FOLDER = 'scenes';
const NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/;

function checkedName(name: string): string {
  if (!NAME.test(name) || name.includes('..') || name.endsWith('.')) {
    throw new Error(`"${name}" is not a valid scene name: use letters, digits, spaces, "-", "_" and "." (at most 64 characters).`);
  }
  return name;
}

export function sceneFilePath(name: string): string {
  return `${SCENES_FOLDER}/${checkedName(name)}.scene.json`;
}

/** The two files of a scene saved as `name`, or of the project's own scene (null). */
export const sceneFilePaths = (name: string | null): { scene: string; map: string } =>
  name === null
    ? { scene: 'scene.json', map: 'plant-map.json' }
    : { scene: `${SCENES_FOLDER}/${name}.scene.json`, map: `${SCENES_FOLDER}/${name}.plant-map.json` };

/** The scene a project path belongs to, and whether it is its plant map; undefined for any other file. */
export function sceneOfPath(path: string): { name: string | null; map: boolean } | undefined {
  if (path === 'scene.json' || path === 'plant-map.json') return { name: null, map: path === 'plant-map.json' };
  const [, name, kind] = /^scenes\/([^/]+)\.(scene|plant-map)\.json$/.exec(path) ?? [];
  return name === undefined ? undefined : { name, map: kind === 'plant-map' };
}

/**
 * What Studio last wrote itself to a project path, until the watcher reports it (AIX-012): a change whose text is the one
 * recorded here is Studio's own write, and raises no external-change notice. Every scene save records its root files here,
 * and the restore of a file replaced from outside records its own write (`store/externalChangeWatch.ts`).
 */
const ownWrites = new Map<string, string>();

export function recordOwnWrite(path: string, text: string): void {
  ownWrites.set(path, text);
}

export function forgetOwnWrite(path: string): void {
  ownWrites.delete(path);
}

/** Whether `text` on disk at `path` is what Studio wrote there itself; a match is used once. */
export function takeOwnWrite(path: string, text: string): boolean {
  const own = ownWrites.get(path);
  ownWrites.delete(path);
  return own !== undefined && own === text;
}

export function hasOwnWrite(path: string): boolean {
  return ownWrites.has(path);
}

export function clearOwnWrites(): void {
  ownWrites.clear();
}

/** The text of `scene.json` for a scene, as every save writes it. */
export const sceneText = (scene: PlantSceneFile): string => `${JSON.stringify(scene, null, 2)}\n`;

const tooLarge = (name: string) => new Error(`The scene "${name}" is larger than ${MAX_SCENE_BYTES} bytes.`);

async function write(root: FileSystemDirectoryHandle, path: string, text: string): Promise<void> {
  const name = path.split('/').at(-1)!;
  const folder = path.includes('/') ? await root.getDirectoryHandle(SCENES_FOLDER, { create: true }) : root;
  recordOwnWrite(path, text);
  try {
    const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await writable.write(text);
    await writable.close();
  } catch (error) {
    forgetOwnWrite(path);
    throw error;
  }
}

/** What the disk held of a scene when the person's version was made from it (`store/diskCheck.ts`). */
export interface KnownScene {
  scene: KnownText;
  map: KnownText;
}

/** Told of each file of a scene as soon as it is on the disk: the other one can still be refused. */
export type Wrote = (part: keyof KnownScene, text: string) => void;

/** Writes a scene, and its plant map when one is given, once the disk was seen to hold nothing that would be lost. */
async function writeScene(
  root: FileSystemDirectoryHandle,
  name: string | null,
  scene: PlantSceneFile,
  map: string | undefined,
  known: KnownScene | undefined,
  wrote?: Wrote,
): Promise<void> {
  const text = sceneText(scene);
  if (new TextEncoder().encode(text).length > MAX_SCENE_BYTES) throw tooLarge(name ?? scene.name);
  const paths = sceneFilePaths(name);
  assertAnswered(paths.scene, paths.map);
  await assertDiskSeen(root, paths.scene, known?.scene, text, { scene: { mine: text } });
  if (map) await assertDiskSeen(root, paths.map, known?.map, map, { scene: { mine: map } });
  await write(root, paths.scene, text);
  wrote?.('scene', text);
  if (name !== null) useSceneWrites.setState(({ revision }) => ({ revision: revision + 1 }));
  if (!map) return;
  await write(root, paths.map, map);
  wrote?.('map', map);
}

/** Whether the folder has neither a scene nor a map of this name. The folder says it, never a list that was read before. */
export async function sceneNameFree(root: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  const paths = sceneFilePaths(checkedName(name));
  const files = await Promise.all([readTextAt(root, paths.scene), readTextAt(root, paths.map)]);
  return files.every((text) => text === null);
}

/**
 * Makes a scene of the project that is new: the one way in for a name the person types. A name that has files is refused.
 *
 * ponytail: another program can still make the file between the look and the write (`store/diskCheck.ts`).
 */
export async function createScene(root: FileSystemDirectoryHandle, name: string, scene: PlantSceneFile, map?: string): Promise<void> {
  if (!(await sceneNameFree(root, name))) throw new Error(t('plant.panel.saveExists', { name }));
  await writeScene(root, name, scene, map, { scene: null, map: null });
}

/** Saves the scene, and its plant map next to it (`<name>.plant-map.json`) when one is given. */
export async function saveScene(
  root: FileSystemDirectoryHandle,
  name: string,
  scene: PlantSceneFile,
  map?: string,
  known?: KnownScene,
  wrote?: Wrote,
): Promise<void> {
  await writeScene(root, checkedName(name), scene, map, known, wrote);
}

/**
 * Saves the project's own scene: `scene.json` and `plant-map.json` at the project root, where a scene lesson's Check and the Tool API
 * read them. Creates no folder.
 */
export async function saveProjectScene(
  root: FileSystemDirectoryHandle,
  scene: PlantSceneFile,
  map?: string,
  known?: KnownScene,
  wrote?: Wrote,
): Promise<void> {
  await writeScene(root, null, scene, map, known, wrote);
}

/** Saves only the plant map of the project's own scene: `scene.json` is not touched. */
export async function saveProjectPlantMap(root: FileSystemDirectoryHandle, map: string, known?: KnownText): Promise<void> {
  await assertDiskSeen(root, 'plant-map.json', known, map, { scene: { mine: map } });
  await write(root, 'plant-map.json', map);
  mapWritten();
}

/** Saves only the plant map of a scene saved in the project (`scenes/<name>.plant-map.json`). */
export async function saveScenePlantMap(root: FileSystemDirectoryHandle, name: string, map: string, known?: KnownText): Promise<void> {
  const path = sceneFilePaths(checkedName(name)).map;
  await assertDiskSeen(root, path, known, map, { scene: { mine: map } });
  await write(root, path, map);
  mapWritten();
}

/**
 * The texts of the project's own scene at its root (`plant-map.json` empty when it has none), or none when the project has no `scene.json`.
 */
export async function readProjectSceneTexts(root: FileSystemDirectoryHandle): Promise<{ scene: string; map: string } | undefined> {
  const read = async (file: string) => {
    const opened = await (await root.getFileHandle(file)).getFile();
    if (opened.size > MAX_SCENE_BYTES) throw tooLarge(file);
    return (await decoded(opened)).text;
  };
  try {
    return { scene: await read('scene.json'), map: await read('plant-map.json').catch(() => '') };
  } catch {
    return undefined;
  }
}

/** The names of the scenes saved in the project, sorted; none when the project has no scenes folder. */
export async function listScenes(root: FileSystemDirectoryHandle): Promise<string[]> {
  const folder = await root.getDirectoryHandle(SCENES_FOLDER).catch(() => undefined);
  if (!folder) return [];
  const names: string[] = [];
  for await (const entry of folder.values()) {
    const name = entry.kind === 'file' && entry.name.endsWith('.scene.json') ? entry.name.slice(0, -'.scene.json'.length) : '';
    if (NAME.test(name)) names.push(name);
  }
  return names.sort();
}

/** The texts of a saved scene and of its plant map (empty when it has none), for the plant core to be built from. */
export async function readSceneTexts(root: FileSystemDirectoryHandle, name: string): Promise<{ scene: string; map: string }> {
  sceneFilePath(name);
  const folder = await root.getDirectoryHandle(SCENES_FOLDER);
  const read = async (file: string) => {
    const opened = await (await folder.getFileHandle(file)).getFile();
    if (opened.size > MAX_SCENE_BYTES) throw tooLarge(name);
    return (await decoded(opened)).text;
  };
  return { scene: await read(`${name}.scene.json`), map: await read(`${name}.plant-map.json`).catch(() => '') };
}

/** The scene, or its located problems; an older schema opens through the migration, a newer one names its version. */
export async function openScene(root: FileSystemDirectoryHandle, name: string): Promise<ReturnType<typeof parseScene>> {
  sceneFilePath(name);
  const folder = await root.getDirectoryHandle(SCENES_FOLDER);
  const file = await (await folder.getFileHandle(`${name}.scene.json`)).getFile();
  if (file.size > MAX_SCENE_BYTES) throw tooLarge(name);
  return parseScene((await decoded(file)).text);
}
