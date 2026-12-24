/**
 * The one edit state of the plant (spec 013 PLS-005, plan-u3 Task P1): the scene editor and the plant-map editor that every view of
 * the scene being edited reads (the editor in the plant document today; the part list, the Inspector and the signal table later).
 * An edit through the session's editor bumps `version`, so each view that reads it re-renders. Rule R-P1: begin, undo and redo do
 * nothing while the plant runs (SCN-008); the views say why from the plant state. Undo and redo take back the last edit of either
 * editor: a binding made in the plant map is a step like a part moved (SCN-010).
 *
 * One session for the whole window: while one is open, only the plant of its scene reports `running` and ends it, and another
 * begin is refused, so a second plant document never takes or discards its edits.
 */
import { create } from 'zustand';
import { t } from '../i18n';
import type { PlantMapV2 } from '../plants/plantMap';
import { sameJson } from '../project/projectModel';
import type { PlantSceneFile } from './contracts';
import { catalogue } from './core/catalogue';
import { createMapEditor, type MapEditor } from './editor/mapEditor';
import { createSceneEditor, type SceneEditor } from './editor/model';
import { offerPlantMap, onBindingsOfClosedScene } from './mapOffer';
import { readMapText } from './mapText';
import { mapWritten, saveProjectScene, saveScene, sceneFilePaths, sceneOfPath, sceneText, type KnownScene } from './persistence/sceneFiles';
import { registerSaveAllParticipant, takePlantMapOffer, usePlantMapSave, type SaveAllResult } from '../store/saveAll';
import { logSaveFailure } from '../store/saveFailure';
import { registerUnsavedSource, useIDEStore } from '../store/useIDEStore';
import { useConfigEditors } from '../store/useConfigEditors';
import { usePlantDocument } from '../store/usePlantDocument';
import { readTextAt } from '../utils/fileSystem';
import type { KnownText } from '../store/diskCheck';

/**
 * The name in `scenes/` for the edits of a scene that is not of the project (it ships with ZPLC, or is the empty floor). `own` from the
 * first save of a session on: only then, and only until Done, the two files of that name are of that session, and it writes them again.
 */
interface TakenName {
  name: string;
  own: boolean;
}

export interface PlantEditSession {
  /** Null while no scene is being edited. */
  readonly editor: SceneEditor | null;
  readonly mapEditor: MapEditor | null;
  /** Bumped after every edit, undo and redo, so views that read the editor re-render. */
  readonly version: number;
  /** The scene the session was opened on: the reference of the plant document that owns it. */
  readonly sceneRef: string | null;
  /** The plant of the open session runs, or, with none open, the plant that last said: nothing is edited (SCN-008). */
  readonly running: boolean;
  /** The scene opened with a plant map: ending keeps a map text although nothing is bound. */
  readonly hadMap: boolean;
  /** The text of a plant map that cannot be read: nothing is bound in this session, and no save writes over that file (R4-16). */
  readonly unreadableMap: string | null;
  /** The texts on disk this version was made from (RB-14): what it was read from, what it saved itself, what the person answered about. */
  readonly known: KnownScene | undefined;
  readonly taken: TakenName | null;
  /** What the scene was when it was last saved, or when it began: the session is modified when it differs (FLW-005). */
  readonly baseline: string | null;
  /** The project the session began in: what it holds is never written into another one. */
  readonly project: unknown;
  /** Scenes edited and closed with Done and not saved yet, by scene reference: they stay a target of Save and Save all (FLW-005). */
  readonly unsaved: Readonly<Record<string, UnsavedScene>>;
}

/** A scene whose edit session ended with changes that were never saved. */
export interface UnsavedScene {
  file: PlantSceneFile;
  /** The plant map text, empty when nothing is bound. */
  map: string;
  /** `map` is the text on disk that cannot be read: it is shown as that, and never written. */
  unreadableMap?: boolean;
  /** The texts on disk the edits were made from: a save over anything else asks first (RB-14). */
  known?: KnownScene | undefined;
  /** The free name its recovery copy goes under; never `own`. */
  taken?: TakenName | null;
  /** Bindings of the plant map editor were added after Done: the views read the map again once it is saved. */
  mapEdited?: boolean;
  baseline: string | null;
  /** The project it belongs to: another project never receives it. */
  project: unknown;
}

export interface PlantEditActions {
  begin(ready: { scene: PlantSceneFile; map: PlantMapV2 | null; unreadableMap?: string | null; known?: KnownScene }, ref: string): void;
  /** The texts the plant core is rebuilt from (the SceneOverride of usePlantSession), or null when nothing was edited. */
  end(): { scene: string; map: string } | null;
  undo(): void;
  redo(): void;
  setMapEditor(mapEditor: MapEditor): void;
  /** From the plant of scene `ref`; ignored while a session of another scene is open. */
  setRunning(running: boolean, ref?: string): void;
  touch(): void;
}

const CLOSED = {
  editor: null,
  mapEditor: null,
  sceneRef: null,
  hadMap: false,
  unreadableMap: null,
  known: undefined,
  taken: null,
  baseline: null,
  project: null,
} as const;

/** What a scene that is not of the project was made from: no file at all. */
const NO_FILES: KnownScene = { scene: null, map: null };
const isOwnRef = (ref: string) => ref === 'project' || ref.startsWith('file:');

/** The map Save writes for a scene closed with Done; empty when it writes none. */
const mapToSave = (scene: UnsavedScene): string => (scene.unreadableMap ? '' : scene.map);

/** The scene and the plant map of a session as Save writes them, and the text that tells whether they changed. */
function textsOf(editor: SceneEditor, mapEditor: MapEditor, hadMap: boolean): { file: PlantSceneFile; map: string; text: string } {
  const file = editor.toFile();
  const map = mapEditor.map();
  const bound = Object.keys(map.signals).length > 0 || hadMap;
  return { file, map: bound ? JSON.stringify(map) : '', text: JSON.stringify([file, bound ? map : null]) };
}

let recorded = 0;
/** How many edits the session has recorded as steps so far: a form tells from it whether what it applied was taken. */
export const recordedSteps = (): number => recorded;

export const usePlantEdit = create<PlantEditSession & PlantEditActions>()((set, get) => {
  // The map editor knows the signals it was built with: when parts change them, it is rebuilt with the bindings kept.
  const signalKey = (editor: SceneEditor) =>
    editor
      .signals()
      .map((signal) => `${signal.name}:${signal.type}:${signal.direction}`)
      .join('|');
  let keyed = '';
  // The editors as they were created; the session hands out the observed ones, which record each edit as a step.
  let sceneEditor: SceneEditor | null = null;
  let rawMap: MapEditor | null = null;
  let unreadable: string | null = null;
  // One undo stack for both editors (SCN-010): each step holds the map as it was before it, and a scene step is undone by the scene
  // editor's own history too. A part that goes, or gets another name, takes its bindings with it, so undo has to bring them back (R4-18).
  type Step = { scene: boolean; map: PlantMapV2 };
  let undoable: Step[] = [];
  let redoable: Step[] = [];
  const record = (step: Step) => {
    recorded += 1;
    undoable.push(step);
    redoable = [];
  };
  const followSignals = () => {
    const { editor } = get();
    if (!editor || !rawMap || signalKey(editor) === keyed) return;
    keyed = signalKey(editor);
    const old = rawMap.map();
    const next = createMapEditor(editor.signals(), 'scene' in old.target ? old.target.scene : editor.state().scene.name);
    next.load(old);
    set({ mapEditor: observedMap(next) });
  };
  const touch = () => {
    followSignals();
    set((state) => ({ version: state.version + 1 }));
  };
  // Each change made through the session's editor is seen by every view of it.
  const after =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): R => {
      const result = fn(...args);
      touch();
      return result;
    };
  // An edit the scene editor kept in its history (a refused one is not) is a step of the session.
  const edit =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): R => {
      const before = sceneEditor?.state().past;
      const map = rawMap?.map();
      const result = fn(...args);
      if (map && sceneEditor?.state().past !== before) record({ scene: true, map });
      touch();
      return result;
    };
  const observed = (editor: SceneEditor): SceneEditor => ({
    ...editor,
    select: after(editor.select),
    place: edit(editor.place),
    move: edit(editor.move),
    rotate: edit(editor.rotate),
    duplicate: edit(editor.duplicate),
    remove: edit(editor.remove),
    configure: edit(editor.configure),
    load: (file) => {
      editor.load(file);
      undoable = [];
      redoable = [];
      touch();
    },
    undo: () => get().undo(),
    redo: () => get().redo(),
  });
  // A binding that changes the map is a step, whichever view made it (the plant map editor, the signal list).
  const mapEdit =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    (...args: A): R => {
      const before = rawMap?.map();
      const result = fn(...args);
      if (before && JSON.stringify(before) !== JSON.stringify(rawMap?.map())) record({ scene: false, map: before });
      touch();
      return result;
    };
  const observedMap = (mapEditor: MapEditor): MapEditor => {
    rawMap = mapEditor;
    if (unreadable !== null) {
      const refused = (signal: string) => ({ partId: null, path: `signals.${signal}`, message: t('plantMap.unreadable.refused') });
      return { ...mapEditor, bind: refused, unbind: () => undefined, load: () => undefined };
    }
    return { ...mapEditor, bind: mapEdit(mapEditor.bind), unbind: mapEdit(mapEditor.unbind), load: mapEdit(mapEditor.load) };
  };
  const step = (from: Step[], to: Step[], direction: 'undo' | 'redo') => {
    if (get().running || !get().editor || !sceneEditor || !rawMap) return;
    const last = from.pop();
    if (last === undefined) return;
    to.push({ scene: last.scene, map: rawMap.map() });
    if (last.scene) {
      sceneEditor[direction]();
      followSignals(); // the map editor knows the signals of the scene as it is now
    }
    rawMap.load(last.map);
    touch();
  };

  return {
    ...CLOSED,
    unsaved: {},
    version: 0,
    running: false,
    begin(ready, ref) {
      if (get().running || get().editor) return;
      const editor = createSceneEditor(catalogue, ready.scene);
      const mapEditor = createMapEditor(editor.signals(), ready.scene.name);
      if (ready.map) mapEditor.load(ready.map);
      const hadMap = ready.map !== null;
      const fresh = textsOf(editor, mapEditor, hadMap).text;
      // Bindings made in the plant map editor and not saved become this session's (one owner of them): an edit, not the baseline.
      const draft = takePlantMapOffer(ref);
      const closed = get().unsaved[ref];
      const working = draft?.text ?? (closed && mapToSave(closed)); // newer than what the document was drawn from
      unreadable = working ? null : (ready.unreadableMap ?? null);
      if (working) mapEditor.load(JSON.parse(working) as PlantMapV2);
      keyed = signalKey(editor);
      sceneEditor = editor;
      undoable = [];
      redoable = [];
      set((state) => {
        // A scene that was edited, closed and not saved goes on from what the disk holds, not from what it was closed with.
        const { [ref]: pending, ...others } = state.unsaved;
        return {
          editor: observed(editor),
          mapEditor: observedMap(mapEditor),
          sceneRef: ref,
          hadMap,
          unreadableMap: unreadable,
          known: !isOwnRef(ref)
            ? NO_FILES
            : (pending?.known ?? (ready.known && draft ? { ...ready.known, map: draft.known } : ready.known)),
          taken: null,
          baseline: pending ? pending.baseline : fresh,
          project: useIDEStore.getState().directoryHandle,
          unsaved: others,
          version: state.version + 1,
        };
      });
      reserveName(ref);
    },
    end() {
      const { editor, mapEditor, hadMap, sceneRef, baseline, project, unreadableMap, known } = get();
      if (!editor || !mapEditor || sceneRef === null) return null;
      const { file, map: bound, text } = textsOf(editor, mapEditor, hadMap);
      const map = unreadableMap ?? bound;
      // `taken` stays behind: the files a session created are of that session only, and what it leaves unsaved gets files of its own.
      const closed: UnsavedScene = {
        file,
        map,
        baseline,
        project,
        known,
        ...(unreadableMap === null ? {} : { unreadableMap: true }),
      };
      set((state) => ({
        ...CLOSED,
        unsaved: text === baseline ? state.unsaved : { ...state.unsaved, [sceneRef]: closed },
        version: state.version + 1,
      }));
      reserveName(sceneRef);
      return { scene: JSON.stringify(file), map };
    },
    undo: () => step(undoable, redoable, 'undo'),
    redo: () => step(redoable, undoable, 'redo'),
    setMapEditor: (mapEditor) => set({ mapEditor: observedMap(mapEditor) }),
    setRunning(running, ref) {
      const { editor, sceneRef } = get();
      if (editor && ref !== undefined && ref !== sceneRef) return;
      editor?.setRunning(running);
      set({ running });
    },
    touch,
  };
});

/** The edits a scene file of the project belongs to: `project`, or `file:<name>`. */
const refOfPath = (path: string): string | undefined => {
  const at = sceneOfPath(path);
  return at && (at.name === null ? 'project' : `file:${at.name}`);
};

/** The unsaved version of the scene that `path` is a file of: the session open on it, else the edits closed with Done. */
export function sceneEditsOf(path: string): { scene: string; map: string } | undefined {
  const ref = refOfPath(path);
  if (ref === undefined) return undefined;
  const { editor, mapEditor, sceneRef, hadMap, unsaved } = usePlantEdit.getState();
  if (editor && mapEditor && sceneRef === ref) {
    const { file, map } = textsOf(editor, mapEditor, hadMap);
    return { scene: sceneText(file), map };
  }
  const closed = unsaved[ref];
  return closed && closed.project === useIDEStore.getState().directoryHandle
    ? { scene: sceneText(closed.file), map: mapToSave(closed) }
    : undefined;
}

/**
 * The person was asked about the version `disk` of a file of a scene (RB-14). With "mine" the unsaved version may go over it from now on.
 * With "disk" a session that had created that file leaves it, and saves under another name.
 */
export function answerSceneFile(path: string, disk: string, choice: 'mine' | 'disk'): void {
  const at = sceneOfPath(path);
  const ref = refOfPath(path);
  if (!at || ref === undefined) return;
  const knows = (known: KnownScene | undefined): KnownScene => ({ ...(known ?? NO_FILES), [at.map ? 'map' : 'scene']: disk });
  const { sceneRef, known, taken, unsaved } = usePlantEdit.getState();
  if (taken?.own && taken.name === at.name) {
    usePlantEdit.setState(choice === 'mine' ? { known: knows(known) } : { taken: null, known: NO_FILES, baseline: null });
    if (choice === 'disk' && sceneRef !== null) reserveName(sceneRef);
  }
  if (choice === 'disk') return;
  if (sceneRef === ref) usePlantEdit.setState({ known: knows(known) });
  const closed = unsaved[ref];
  if (closed) usePlantEdit.setState((state) => ({ unsaved: { ...state.unsaved, [ref]: { ...closed, known: knows(closed.known) } } }));
  const offer = at.map ? usePlantMapSave.getState().offers[ref] : undefined;
  if (offer) offer.known = disk;
}

/** The unsaved map of a scene of the open project that Done closed; undefined when there is none to edit. */
export function closedMapOf(ref: string): string | undefined {
  const closed = usePlantEdit.getState().unsaved[ref];
  return (closed && isOwnRef(ref) && closed.project === useIDEStore.getState().directoryHandle && mapToSave(closed)) || undefined;
}

// Bindings the plant map editor made to a scene that Done closed belong to that unsaved version: there is one unsaved map of a scene.
onBindingsOfClosedScene((handle, ref, map) => {
  const closed = usePlantEdit.getState().unsaved[ref];
  if (!closed || closed.project !== handle) return false;
  const next: UnsavedScene = { ...closed, map, unreadableMap: false, mapEdited: true };
  usePlantEdit.setState((state) => ({ unsaved: { ...state.unsaved, [ref]: next } }));
  return true;
});

/** The unsaved text of one file of a scene: of the session, of the edits closed with Done, or of the bindings of the plant map editor. */
export function sceneEditText(path: string): string | undefined {
  const at = sceneOfPath(path);
  if (!at) return undefined;
  const edits = sceneEditsOf(path);
  if (!at.map) return edits?.scene;
  return edits?.map || usePlantMapSave.getState().offers[refOfPath(path)!]?.text;
}

const parsedOrNull = (text: string | null): unknown => {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
};

/** A baseline (the pair of `textsOf`) with another map: what the scene was when the disk had that map. */
const withMap = (baseline: string | null, map: unknown): string | null => {
  const before = parsedOrNull(baseline);
  return Array.isArray(before) ? JSON.stringify([before[0], map]) : baseline;
};

/**
 * The person took the disk's version of one file of a scene of the project (R4-15). Only the edits of that file go: the scene file ends
 * the session and leaves the bindings that were made to the plant map editor; the map leaves the parts as they were edited.
 */
export function takeSceneFromDisk(path: string, disk: string): void {
  const ref = refOfPath(path);
  const handle = useIDEStore.getState().directoryHandle;
  if (ref === undefined || !handle) return;
  const { editor, mapEditor, sceneRef, baseline: liveBaseline, unsaved, unreadableMap } = usePlantEdit.getState();
  const live = editor !== null && sceneRef === ref;
  if (!sceneOfPath(path)!.map) {
    const map = sceneEditsOf(path)?.map;
    const knownMap = (live ? usePlantEdit.getState().known : unsaved[ref]?.known)?.map;
    const before = parsedOrNull(live ? liveBaseline : (unsaved[ref]?.baseline ?? null));
    if (live) usePlantEdit.setState((state) => ({ ...CLOSED, version: state.version + 1 }));
    markSceneSaved(ref);
    if (map && !(Array.isArray(before) && sameJson(before[1], JSON.parse(map)))) offerPlantMap(handle, ref, map, knownMap);
  } else {
    takePlantMapOffer(ref);
    const { map, problem } = readMapText(disk);
    if (live && mapEditor && map && unreadableMap === null) {
      mapEditor.load(map);
      usePlantEdit.setState((state) => ({
        hadMap: true,
        baseline: withMap(liveBaseline, mapEditor.map()),
        known: { scene: state.known?.scene ?? null, map: disk },
      }));
      return; // the session goes on: the document is not mounted again under it
    }
    if (live) usePlantEdit.getState().end();
    const closed = usePlantEdit.getState().unsaved[ref];
    if (closed) {
      const baseline = withMap(closed.baseline, map);
      if (JSON.stringify([closed.file, map]) === baseline) markSceneSaved(ref);
      else {
        const next = {
          ...closed,
          map: map ? JSON.stringify(map) : problem ? disk : '',
          unreadableMap: problem !== null,
          baseline,
          known: { scene: closed.known?.scene ?? null, map: disk },
        };
        usePlantEdit.setState((state) => ({ unsaved: { ...state.unsaved, [ref]: next } }));
      }
    }
  }
  usePlantDocument.getState().notifyExternalPlantChange();
}

/** Whether the scene of `ref` has edits that Save would write: a session in progress that changed, or one closed and not saved. */
export function hasEditedScene(ref: string): boolean {
  const { editor, mapEditor, sceneRef, hadMap, baseline, unsaved } = usePlantEdit.getState();
  if (editor && mapEditor && sceneRef === ref) return textsOf(editor, mapEditor, hadMap).text !== baseline;
  return ref in unsaved;
}

/** Whether a plant view is the active document: the plant document, or the plant map editor whose bindings belong to its scene. */
export const plantInView = (): boolean => usePlantDocument.getState().active || useConfigEditors.getState().active === 'plantMap';

/**
 * The scene Save writes (FLW-005): the one being edited, else `shown`, when the active document is the plant document or the plant map
 * editor, whose bindings are saved with the scene, and that scene has edits. Null leaves Save to the active file.
 */
export function sceneToSave(shown: string | undefined): string | null {
  const ref = usePlantEdit.getState().sceneRef ?? shown;
  // Project Settings outrank the plant views in the editor area: with them shown, Save is zplc.json's (`saveActiveConfiguration`).
  if (useIDEStore.getState().showSettings) return null;
  return ref !== undefined && plantInView() && hasEditedScene(ref) ? ref : null;
}

const sceneFileName = (name: string) => name.replace(/[^A-Za-z0-9._ -]/g, '-').slice(0, 64);
/** The name in `scenes/` that Save gives the scene of `ref`; null for the project's own scene, whose files are at the root. */
const saveNameOf = (ref: string, file: PlantSceneFile): string | null =>
  ref === 'project' ? null : ref.startsWith('file:') ? ref.slice('file:'.length) : sceneFileName(file.name);

/**
 * A name with no scene and no map of its own on the disk, and that no unsaved version is about to take. Whose a file is never follows from
 * what is in it: ZPLC may have written it for another version of the person.
 */
async function freeName(root: FileSystemDirectoryHandle, ref: string, file: PlantSceneFile): Promise<string> {
  const base = saveNameOf(ref, file)!;
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base} ${n}`;
    const { sceneRef, taken, unsaved } = usePlantEdit.getState();
    const others = Object.entries(unsaved).filter(([other]) => other !== ref);
    if (sceneRef !== ref && taken?.name === name) continue;
    if (sceneRef === `file:${name}` || others.some(([other, scene]) => other === `file:${name}` || scene.taken?.name === name)) continue;
    const paths = sceneFilePaths(name);
    const files = await Promise.all([readTextAt(root, paths.scene), readTextAt(root, paths.map)]);
    if (files.every((text) => text === null)) return name;
  }
}

/** Looks for the name of the version of `ref`, which its recovery copies need before the first save. */
function reserveName(ref: string): void {
  const { editor, sceneRef, unsaved, project } = usePlantEdit.getState();
  const closed = unsaved[ref];
  const file = sceneRef === ref ? editor?.toFile() : closed?.file;
  const root = (sceneRef === ref ? project : closed?.project) as FileSystemDirectoryHandle | null | undefined;
  if (isOwnRef(ref) || !file || !root) return;
  void freeName(root, ref, file).then(
    (name) =>
      usePlantEdit.setState((state) => {
        if (sceneRef === ref)
          return state.editor === editor && !state.taken ? { taken: { name, own: false }, version: state.version + 1 } : {};
        const now = state.unsaved[ref];
        return now === closed ? { unsaved: { ...state.unsaved, [ref]: { ...now!, taken: { name, own: false } } } } : {};
      }),
    () => undefined, // the first save looks again
  );
}

/** One unsaved version as a save writes it. `editor` is that of the session, undefined for a version that Done closed. */
interface SaveTarget {
  ref: string;
  file: PlantSceneFile;
  map: string;
  text: string;
  known: KnownScene | undefined;
  editor?: SceneEditor;
  taken: TakenName | null;
}

/** The version of `ref` was written as `written`: it is saved, or goes on from there when it changed meanwhile. */
function settle(target: SaveTarget, written: KnownScene): void {
  const { editor, sceneRef, unsaved } = usePlantEdit.getState();
  const { ref, text } = target;
  if (sceneRef === ref && (isOwnRef(ref) || editor === target.editor)) return usePlantEdit.setState({ baseline: text, known: written });
  const closed = unsaved[ref];
  if (!closed) return;
  if (sceneText(closed.file) === sceneText(target.file) && mapToSave(closed) === target.map) {
    markSceneSaved(ref);
    if (closed.mapEdited) mapWritten();
  } else if (isOwnRef(ref))
    usePlantEdit.setState((state) => ({ unsaved: { ...state.unsaved, [ref]: { ...closed, baseline: text, known: written } } }));
}

async function saveTarget(root: FileSystemDirectoryHandle, target: SaveTarget): Promise<string> {
  const { ref, file, known } = target;
  const map = target.map || undefined;
  const written: KnownScene = { scene: sceneText(file), map: map ?? known?.map };
  if (ref === 'project') await saveProjectScene(root, file, map, known);
  else if (isOwnRef(ref)) await saveScene(root, saveNameOf(ref, file)!, file, map, known);
  else {
    const name = target.taken?.own ? target.taken.name : await freeName(root, ref, file);
    // Taken before the first byte is written: a save that fails half way is tried again in the same files.
    if (!target.taken?.own && target.editor && usePlantEdit.getState().editor === target.editor)
      usePlantEdit.setState({ taken: { name, own: true }, known: NO_FILES });
    await saveScene(root, name, file, map, known);
    settle(target, written);
    return `${name}.scene.json`;
  }
  settle(target, written);
  return ref === 'project' ? 'scene.json' : `${saveNameOf(ref, file)}.scene.json`;
}

let turn: Promise<unknown> = Promise.resolve();
/**
 * Saves the scenes with unsaved edits, or only the one of `only`: the project's own scene at the project root, a saved scene under its
 * name, any other under a name of its own, each with its plant map once anything is bound. Nothing else is written. One save at a time:
 * the next one sees what this one wrote.
 */
export function saveEditedScenes(only?: string): Promise<SaveAllResult & { names: string[] }> {
  const result = turn.then(() => writeEditedScenes(only));
  turn = result.catch(() => undefined);
  return result;
}

async function writeEditedScenes(only?: string): Promise<SaveAllResult & { names: string[] }> {
  const handle = useIDEStore.getState().directoryHandle;
  const result = { saved: 0, failed: [] as string[], names: [] as string[] };
  if (!handle) return result;
  const targets: SaveTarget[] = [];
  const live = usePlantEdit.getState();
  if (live.editor && live.mapEditor && live.sceneRef !== null && live.project === handle && hasEditedScene(live.sceneRef)) {
    const { sceneRef: ref, known, editor, taken } = live;
    targets.push({ ref, known, editor, taken, ...textsOf(editor, live.mapEditor, live.hadMap) });
  }
  for (const [ref, scene] of Object.entries(live.unsaved)) {
    const map = mapToSave(scene);
    if (scene.project !== handle) usePlantEdit.setState((state) => omit(state, ref));
    else {
      const text = JSON.stringify([scene.file, map ? JSON.parse(map) : null]);
      targets.push({ ref, file: scene.file, map, text, known: scene.known, taken: null });
    }
  }
  for (const target of targets.filter((candidate) => only === undefined || candidate.ref === only)) {
    try {
      result.names.push(await saveTarget(handle, target));
      result.saved += 1;
    } catch (error) {
      result.failed.push(logSaveFailure(sceneFilePaths(saveNameOf(target.ref, target.file)).scene, error));
    }
  }
  return result;
}

/**
 * The files that hold edits nobody saved, as Save would write them (R4-14): of a scene the project already has, only the file that
 * changed; of any other, the scene and its map.
 */
export function unsavedSceneFiles(): Array<{ path: string; content: string; disk: KnownText }> {
  const handle = useIDEStore.getState().directoryHandle;
  const { editor, mapEditor, sceneRef, hadMap, baseline, project, known, taken, unsaved } = usePlantEdit.getState();
  const scenes = Object.entries(unsaved).filter(([ref]) => ref !== sceneRef);
  if (editor && mapEditor && sceneRef !== null) {
    const { file, map, text } = textsOf(editor, mapEditor, hadMap);
    if (text !== baseline) scenes.push([sceneRef, { file, map, baseline, project, known, taken }]);
  }
  return scenes.flatMap(([ref, scene]) => {
    if (scene.project !== handle) return [];
    const before = isOwnRef(ref) ? parsedOrNull(scene.baseline) : null;
    const changed = (index: 0 | 1, now: unknown) => !(Array.isArray(before) && sameJson(before[index], now));
    const name = isOwnRef(ref) ? saveNameOf(ref, scene.file) : scene.taken?.name;
    if (name === undefined) return []; // the name is being looked for (`reserveName`): the list is asked again when it is there
    const paths = sceneFilePaths(name);
    return [
      ...(changed(0, scene.file) ? [{ path: paths.scene, content: sceneText(scene.file), disk: scene.known?.scene }] : []),
      ...(mapToSave(scene) && changed(1, JSON.parse(scene.map)) ? [{ path: paths.map, content: scene.map, disk: scene.known?.map }] : []),
    ];
  });
}

/**
 * Puts a file of a scene that a crash left unsaved back among the unsaved edits (R4-14), beside what the disk has of the other one:
 * the plant document and the plant map editor show it, and Save writes it. False when `path` is no file of a scene or its text no JSON.
 * `stranger`: the file on disk is one the copy was not made from, so a save has to ask about it.
 */
export async function restoreSceneFile(path: string, content: string, stranger = false): Promise<boolean> {
  const handle = useIDEStore.getState().directoryHandle;
  const at = sceneOfPath(path);
  const value = parsedOrNull(content);
  if (!handle || !at || value === null) return false;
  const paths = sceneFilePaths(at.name);
  const ref = refOfPath(path)!;
  const [diskScene, diskMap] = await Promise.all([readTextAt(handle, paths.scene), readTextAt(handle, paths.map)]);
  if (useIDEStore.getState().directoryHandle !== handle) return false;
  const pending = usePlantEdit.getState().unsaved[ref];
  if (at.map && !pending) offerPlantMap(handle, ref, content, stranger ? null : diskMap);
  else {
    const scene = parsedOrNull(diskScene);
    const { map, problem } = readMapText(diskMap ?? undefined);
    const draft = at.map || pending ? undefined : takePlantMapOffer(ref);
    const unknown = stranger ? (at.map ? { map: null } : { scene: null }) : {};
    const next: UnsavedScene = pending
      ? {
          ...pending,
          ...(at.map ? { map: content, unreadableMap: false } : { file: value as PlantSceneFile }),
          known: pending.known && { ...pending.known, ...unknown },
        }
      : {
          file: value as PlantSceneFile,
          map: draft?.text ?? (map ? JSON.stringify(map) : (diskMap ?? '')),
          unreadableMap: !draft && problem !== null,
          baseline: scene ? JSON.stringify([scene, map]) : null,
          known: { scene: diskScene, map: draft ? draft.known : diskMap, ...unknown },
          project: handle,
        };
    usePlantEdit.setState((state) => ({ unsaved: { ...state.unsaved, [ref]: next } }));
  }
  usePlantDocument.getState().notifyExternalPlantChange(); // a plant already on screen shows it
  return true;
}

/** The scene of `ref` was written by something else than Save (the panel's own "Save to project"): its closed edits are not pending. */
export function markSceneSaved(ref: string): void {
  usePlantEdit.setState((state) => omit(state, ref));
}

const omit = (state: { unsaved: Readonly<Record<string, UnsavedScene>> }, ref: string) => ({
  unsaved: Object.fromEntries(Object.entries(state.unsaved).filter(([key]) => key !== ref)),
});

// A scene being edited, or closed with Done and not saved, joins "Save all" whether or not the plant document is mounted (FLW-005).
registerSaveAllParticipant(async () => {
  const { saved, failed } = await saveEditedScenes();
  return { saved, failed };
});

/** The names of the scenes with edits that were never saved: the one being edited, if it changed, and those closed with Done. */
function unsavedNames(state: ReturnType<typeof usePlantEdit.getState>): string[] {
  const { editor, mapEditor, sceneRef, hadMap, baseline, unsaved } = state;
  const live =
    editor && mapEditor && sceneRef !== null && textsOf(editor, mapEditor, hadMap).text !== baseline ? [editor.toFile().name] : [];
  return [
    ...live,
    ...Object.entries(unsaved)
      .filter(([ref]) => ref !== sceneRef)
      .map(([, scene]) => scene.file.name),
  ];
}

export const unsavedSceneNames = (): string[] => unsavedNames(usePlantEdit.getState());

/** Whether a scene has edits that were not saved, for the modified mark of the plant tab; read again after every edit. */
export const useSceneUnsaved = (): boolean => usePlantEdit((state) => unsavedNames(state).length > 0);

/** Drops every edit that was not saved: the session in progress without recording it, and the scenes closed with Done. */
export function discardEditedScenes(): void {
  usePlantEdit.setState({ ...CLOSED, unsaved: {}, version: usePlantEdit.getState().version + 1 });
}

// The window close, the project close, the lesson Check and the other guards ask the store: a scene is unsaved work like a modified file.
registerUnsavedSource({ has: () => unsavedSceneNames().length > 0, names: unsavedSceneNames, discard: discardEditedScenes });
