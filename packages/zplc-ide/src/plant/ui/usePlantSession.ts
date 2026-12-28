/**
 * What the plant panel binds to (Task V4): the plant core of the chosen scene, the lock-step session over the simulation the
 * controller holds, and the snapshot both feed. While a session is bound it is the command bar's transport (spec 013 PLS-003,
 * contract C8); when the scene changes, the program is replaced or the panel closes, the transport is unregistered and the
 * session stopped, so a press of Run never drives a session nobody shows.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DebugController } from '../../hooks/debugControllerTypes';
import { t } from '../../i18n';
import { validatePlantMap, type PlantMapV2 } from '../../plants/plantMap';
import { listIoMap } from '../../runtime/ioMap';
import { plantState, plantTransport, type TransportState } from '../../runtime/transport';
import { useNotifications } from '../../store/notifications';
import { useIDEStore } from '../../store/useIDEStore';
import { registerPlantTransport } from '../../store/useTransport';
import { announce } from '../../utils/announce';
import type { PlantCore, PlantSceneFile, PlantSessionState, PlantSnapshot } from '../contracts';
import { parseScene } from '../core/scene';
import { usePlantEdit } from '../editSession';
import {
  listScenes,
  readProjectSceneTexts,
  readSceneTexts,
  sceneFilePaths,
  usePlantMapWrites,
  useSceneWrites,
} from '../persistence/sceneFiles';
import { createPlantSession, type PlantSessionHandle, type PlantSessionPorts } from '../session/plantSession';
import type { RendererUnavailable } from '../view/renderer';
import { subscribeIoMode } from '../../store/ioModeStatus';
import { shareCore, useHeldPlant } from './heldPlant';
import { loadPlantEngine, type PlantEngine } from './loadPlantEngine';
import { lastCommands, type SignalValues } from './deviceCard';

/** `project` is the `scene.json` at the project root, `file` a scene of `<project>/scenes/`, `empty` the empty floor of SCN-016. */
export type SceneRef = { kind: 'project' } | { kind: 'file'; name: string } | { kind: 'shipped'; id: string } | { kind: 'empty' };

export const PROJECT = 'project';
export const EMPTY = 'empty';
export const FILE = 'file:';

/** The value an option carries; a shipped scene's is its plain id. */
export const refValue = (ref: SceneRef): string =>
  ref.kind === 'project' ? PROJECT : ref.kind === 'empty' ? EMPTY : ref.kind === 'file' ? `${FILE}${ref.name}` : ref.id;

export const refFromValue = (value: string): SceneRef =>
  value === PROJECT
    ? { kind: 'project' }
    : value === EMPTY
      ? { kind: 'empty' }
      : value.startsWith(FILE)
        ? { kind: 'file', name: value.slice(FILE.length) }
        : { kind: 'shipped', id: value };

/** The empty floor: a template with no parts and one camera, to be built on in the editor (SCN-016). */
const EMPTY_FLOOR: SceneOverride = {
  scene: JSON.stringify({
    schemaVersion: 1,
    name: 'Empty floor',
    parts: [],
    cameras: [{ name: 'Overview', position: [0, 8, 8], target: [0, 0, 0] }],
  }),
  map: '',
};

/**
 * The project's own scene (`scene.json` and `plant-map.json` at its root): the open files when they hold them, else the root of
 * the project directory, which the Files tree does not list.
 */
export function useProjectSceneTexts(): { scene: string | undefined; map: string | undefined } {
  const handle = useIDEStore((state) => state.directoryHandle);
  const openScene = useIDEStore((state) => fileText(state.loadedFiles, 'scene.json'));
  const openMap = useIDEStore((state) => fileText(state.loadedFiles, 'plant-map.json'));
  const mapWrites = usePlantMapWrites((state) => state.revision); // a map saved by the map editor is read again
  const [read, setRead] = useState<{ handle: FileSystemDirectoryHandle; texts: { scene: string; map: string } | undefined } | undefined>();
  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    void readProjectSceneTexts(handle).then((texts) => !cancelled && setRead({ handle, texts }));
    return () => {
      cancelled = true;
    };
  }, [handle, mapWrites]);
  const rootTexts = read?.handle === handle ? read?.texts : undefined;
  return { scene: openScene ?? rootTexts?.scene, map: openMap ?? (rootTexts ? rootTexts.map || undefined : undefined) };
}

/**
 * The scenes of the open project (`scenes/*.scene.json`), listed from its directory and not from the open files, with those that a crash
 * left unsaved before they were ever written.
 */
export function useProjectScenes(): string[] {
  const handle = useIDEStore((state) => state.directoryHandle);
  const [listed, setListed] = useState<{ handle: FileSystemDirectoryHandle; names: string[] } | undefined>();
  const writes = useSceneWrites((state) => state.revision);
  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    void listScenes(handle)
      .then((names) => {
        if (cancelled) return;
        setListed((before) => (before?.handle === handle && before.names.join('/') === names.join('/') ? before : { handle, names }));
      })
      .catch(() => !cancelled && setListed({ handle, names: [] }));
    return () => {
      cancelled = true;
    };
  }, [handle, writes]);
  const unsaved = usePlantEdit((state) => state.unsaved);
  const saved = listed?.handle === handle && handle ? listed.names : NO_NAMES;
  return useMemo(() => {
    const own = Object.entries(unsaved).filter(([ref, scene]) => ref.startsWith(FILE) && scene.project === handle);
    const fresh = own.map(([ref]) => ref.slice(FILE.length)).filter((name) => !saved.includes(name));
    return fresh.length > 0 ? [...saved, ...fresh].sort() : saved;
  }, [unsaved, saved, handle]);
}
const NO_NAMES: string[] = [];

/** What a test replaces: the engine (three and Jolt) and the session factory. */
export interface PlantPanelDeps {
  loadEngine?: () => Promise<PlantEngine>;
  createSession?: (ports: PlantSessionPorts) => PlantSessionHandle;
}

type RuntimePort = PlantSessionPorts['runtime'];

/** The native runtime adapter has the scan-stepping calls of contract C5; a serial or plain adapter does not. */
const isRuntimePort = (adapter: unknown): adapter is RuntimePort =>
  typeof adapter === 'object' &&
  adapter !== null &&
  ['setClockMode', 'scenarioStep', 'getInfo', 'peek', 'pokeN', 'reset'].every(
    (name) => typeof (adapter as Record<string, unknown>)[name] === 'function',
  );

const parseMap = (text: string): PlantMapV2 | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return validatePlantMap(value).length === 0 && (value as { schemaVersion?: unknown }).schemaVersion === 2
      ? (value as PlantMapV2)
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * `map` is what a run needs, complete; `sceneText` and `mapText` what the files hold, for the editors (`plant/mapText.ts`), and
 * `mapFile` its name.
 */
export interface ReadyPlant {
  phase: 'ready';
  engine: PlantEngine;
  scene: PlantSceneFile;
  core: PlantCore;
  map: PlantMapV2 | undefined;
  sceneText: string;
  mapText: string;
  mapFile: string;
  /** The last value the program gave to each command of the plant (PL-21). */
  commands: () => SignalValues;
}

type Load =
  | { phase: 'loading' }
  /** `scene` when the text was read (its schematic can be drawn); `at` where the text stops being JSON when it was not (PLS-009). */
  | { phase: 'failed'; detail: string; scene?: PlantSceneFile | undefined; at?: { line: number; column: number } | undefined }
  | ReadyPlant;

/** The snapshots, pushed to whoever draws them. Not React state: a scan arrives far more often than the interface needs to repaint. */
export interface SnapshotFeed {
  latest(): PlantSnapshot | undefined;
  subscribe(listener: (snapshot: PlantSnapshot) => void): () => void;
  /** How many snapshots arrived so far; the frame-rate check reads the rate from it. */
  count(): number;
}

/** What the canvas reports about the view (VIS-006), and the limits it judges by: 3 s without a restored context, 5 s under 30 fps. */
export type CanvasFailure =
  { kind: 'unavailable'; cause: RendererUnavailable['cause']; detail?: string } | { kind: 'lost' } | { kind: 'slow' };
export interface CanvasTiming {
  lostMs: number;
  slowMs: number;
  sampleMs: number;
}
export const LOST_MS = 3000;
export const SLOW_MS = 5000;
export const MIN_FPS = 30;
export const DEFAULT_TIMING: CanvasTiming = { lostMs: LOST_MS, slowMs: SLOW_MS, sampleMs: 1000 };

export interface PlantBinding {
  load: Load;
  /** What `load` was built from. */
  key: string;
  /** Where the first line of text and the panel parts come from; refreshed at most every `UI_TICK_MS`. */
  feed: SnapshotFeed;
  /** The snapshot for the text and the panel parts, refreshed at most every `UI_TICK_MS`. */
  snapshot: PlantSnapshot | undefined;
  state: TransportState;
  /** The one message of PLT-016 in force; undefined at real time. */
  slowdownMessage: string | undefined;
  /** A session is registered as the command bar's transport. */
  bound: boolean;
  /** Takes a snapshot of the core now, after a person changed it while no scan ran. */
  publish(): void;
}

export const UI_TICK_MS = 100;

let boundMap: PlantMapV2 | undefined;
const mapListeners = new Set<() => void>();

/** Records the plant map the session now bound runs by (PLS-007); the returned function clears it. */
export function bindPlantMap(map: PlantMapV2): () => void {
  boundMap = map;
  mapListeners.forEach((listener) => listener());
  return () => {
    if (boundMap === map) {
      boundMap = undefined;
      mapListeners.forEach((listener) => listener());
    }
  };
}

/** The map of the plant session that is bound now, whatever scene it came from; none while no plant session is bound. */
export function useBoundPlantMap(): PlantMapV2 | undefined {
  return useSyncExternalStore(
    (listener) => {
      mapListeners.add(listener);
      return () => void mapListeners.delete(listener);
    },
    () => boundMap,
  );
}

const fileText = (files: ReadonlyMap<string, { path: string; content: string }>, path: string): string | undefined =>
  [...files.values()].find((file) => file.path === path)?.content;
const NEVER = () => () => undefined;

/** The texts of a scene edited in the panel: what the plant core is rebuilt from when editing ends (SCN-008). */
export interface SceneOverride {
  scene: string;
  map: string;
  /** The file `map` was read from, when it is not the one beside the scene. */
  mapFile?: string;
}

/**
 * Where a text stops being JSON, as a 1-based line and column, or undefined when it is JSON. Bun's parse error names no position, so
 * this walks the grammar once: the first character no JSON value accepts, or the end when the text stops early.
 */
export function jsonBreakAt(text: string): { line: number; column: number } | undefined {
  let i = 0;
  const fail = (): never => {
    throw i;
  };
  const space = () => {
    while (i < text.length && ' \t\n\r'.includes(text[i]!)) i += 1;
  };
  const string = () => {
    i += 1;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) fail();
    i += 1;
  };
  const list = (close: string, item: () => void) => {
    i += 1;
    space();
    if (text[i] === close) return void (i += 1);
    for (;;) {
      item();
      space();
      if (text[i] === close) return void (i += 1);
      if (text[i] !== ',') fail();
      i += 1;
    }
  };
  const value = (): void => {
    space();
    const c = text[i];
    if (c === '{')
      return list('}', () => {
        space();
        if (text[i] !== '"') fail();
        string();
        space();
        if (text[i] !== ':') fail();
        i += 1;
        value();
      });
    if (c === '[') return list(']', value);
    if (c === '"') return string();
    const word = /^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?)/.exec(text.slice(i))?.[0];
    if (!word) fail();
    i += word!.length;
  };
  try {
    value();
    space();
    if (i >= text.length) return undefined;
  } catch {
    // `i` is where the value broke
  }
  const before = text.slice(0, i);
  return { line: before.split('\n').length, column: i - before.lastIndexOf('\n') };
}

/** Reset plant is offered only while the program is stopped: the Plant toolbar button and the action of the plant-continues notice
 * follow this one rule. */
export const canResetPlant = (state: TransportState): boolean => state === 'stopped';

export function usePlantSession(
  controller: DebugController | undefined,
  ref: SceneRef,
  deps: PlantPanelDeps,
  override?: SceneOverride,
): PlantBinding {
  const { scene: projectScene, map: projectMap } = useProjectSceneTexts();
  const mapWrites = usePlantMapWrites((state) => state.revision);
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const ioMap = useMemo(() => listIoMap(debugMap), [debugMap]);
  const adapter = controller?.adapter ?? null;

  const latest = useRef<PlantSnapshot | undefined>(undefined);
  const arrived = useRef(0);
  const listeners = useRef(new Set<(snapshot: PlantSnapshot) => void>());
  const feed = useMemo<SnapshotFeed>(
    () => ({
      latest: () => latest.current,
      subscribe: (listener) => {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
      count: () => arrived.current,
    }),
    [],
  );
  const push = useCallback((next: PlantSnapshot) => {
    latest.current = next;
    arrived.current += 1;
    listeners.current.forEach((listener) => listener(next));
  }, []);

  // A map that changed (opened, or saved by the map editor) is read again only while the plant is stopped: a running plant is never
  // rebuilt under the run (SCN-008), and the saved map is used from the next start.
  const mapNow = JSON.stringify([projectMap, mapWrites]);
  const [mapRead, setMapRead] = useState(mapNow);
  // The core of the scene. A result belongs to the scene (and, for the project's, the files) it was built for;
  // for any other it reads as loading.
  const base =
    ref.kind === 'project'
      ? JSON.stringify(['project', projectScene, mapRead])
      : ref.kind === 'file'
        ? JSON.stringify(['file', ref.name, mapRead])
        : ref.kind === 'empty'
          ? 'empty'
          : `shipped:${ref.id}`;
  // The plant that feeds a board is shown as it is until the mode ends: like a running one, it is never rebuilt under the run.
  const plant = useHeldPlant();
  const fed = plant && refValue(plant.ref) === refValue(ref) ? plant : undefined;
  const key = fed ? fed.key : override ? JSON.stringify([base, override]) : base;
  const [loaded, setLoaded] = useState<{ key: string; load: Load } | undefined>();
  const load: Load = fed ? fed.load : loaded?.key === key ? loaded.load : { phase: 'loading' };
  // A panel built while the mode runs takes the plant over, so that it stays on screen when the mode ends.
  if (fed && loaded?.key !== key) setLoaded({ key, load: fed.load });
  const loadEngine = deps.loadEngine ?? loadPlantEngine;
  useEffect(() => {
    let cancelled = false;
    let giveBack: (() => void) | undefined;
    if (fed) {
      giveBack = shareCore(fed.load.core);
      push(fed.load.core.snapshot());
      return giveBack;
    }
    // A saved scene brings its own plant map, else the project's.
    const sceneTexts = async (engine: PlantEngine): Promise<SceneOverride | undefined> => {
      if (ref.kind === 'empty') return EMPTY_FLOOR;
      if (ref.kind === 'shipped') return (await engine.shippedScene(ref.id)) ?? undefined;
      if (ref.kind === 'file') {
        const handle = useIDEStore.getState().directoryHandle;
        if (!handle) return undefined;
        const saved = await readSceneTexts(handle, ref.name);
        return saved.map ? saved : { scene: saved.scene, map: projectMap ?? '', mapFile: 'plant-map.json' };
      }
      if (projectScene === undefined) return undefined;
      // Read now: what this document read when it was opened can be older than what an edit saved since.
      const { directoryHandle, loadedFiles } = useIDEStore.getState();
      const now = directoryHandle ? await readProjectSceneTexts(directoryHandle) : undefined;
      return {
        scene: fileText(loadedFiles, 'scene.json') ?? now?.scene ?? projectScene,
        map: fileText(loadedFiles, 'plant-map.json') ?? now?.map ?? projectMap ?? '',
      };
    };
    let read: PlantSceneFile | undefined;
    let at: { line: number; column: number } | undefined;
    void (async () => {
      const engine = await loadEngine();
      const texts = override ?? (await sceneTexts(engine));
      if (!texts) throw new Error(ref.kind === 'shipped' ? ref.id : ref.kind === 'file' ? ref.name : 'scene.json');
      const parsed = parseScene(texts.scene);
      if ('problems' in parsed) {
        at = jsonBreakAt(texts.scene);
        throw new Error(
          parsed.problems.map((problem) => (problem.path ? `${problem.path}: ${problem.message}` : problem.message)).join('; '),
        );
      }
      read = parsed.scene;
      const core = await engine.createPlantCore(parsed.scene);
      if (cancelled) return core.dispose();
      giveBack = shareCore(core);
      const commands = lastCommands(core);
      latest.current = undefined;
      push(core.snapshot());
      const mapFile = texts.mapFile ?? sceneFilePaths(ref.kind === 'file' ? ref.name : null).map;
      setLoaded({
        key,
        load: {
          phase: 'ready',
          engine,
          scene: parsed.scene,
          core,
          map: parseMap(texts.map),
          sceneText: texts.scene,
          mapText: texts.map,
          mapFile,
          commands,
        },
      });
    })().catch((error: unknown) => {
      if (!cancelled)
        setLoaded({ key, load: { phase: 'failed', detail: error instanceof Error ? error.message : String(error), scene: read, at } });
    });
    return () => {
      cancelled = true;
      giveBack?.();
    };
    // `key` stands for `ref`, the project's texts and the plant that feeds the board.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loadEngine, push]);

  // The board drives the plant: each exchange moves it, and no simulation session reports it.
  const fedCore = fed?.load.core;
  useEffect(() => (fedCore ? subscribeIoMode(() => push(fedCore.snapshot())) : undefined), [fedCore, push]);

  // The session over the simulation the controller holds, bound as the command bar's transport while this panel shows its plant.
  const core = load.phase === 'ready' ? load.core : undefined;
  const map = load.phase === 'ready' ? load.map : undefined;
  const createSession = deps.createSession ?? createPlantSession;
  const session = useMemo(
    () => (core && map && isRuntimePort(adapter) ? createSession({ core, runtime: adapter, map, ioMap }) : undefined),
    [core, map, adapter, ioMap, createSession],
  );
  const transport = useMemo(() => (session ? plantTransport(session) : undefined), [session]);
  const isPlantInitial = (target: PlantCore): boolean => target.snapshot().timeMs === 0 && (target.isInitial ? target.isInitial() : true);

  const [slow, setSlow] = useState<{ of: object; message: string | undefined } | undefined>();
  useEffect(() => {
    if (!session || !transport || !core) return;
    const unregister = registerPlantTransport(transport);
    const unbind = bindPlantMap(map!);
    let prevState: PlantSessionState = session.state;
    const off = session.onChange((event) => {
      if (event.kind === 'scan') push(event.snapshot);
      if (event.kind === 'slowdown') {
        setSlow({ of: session, message: event.factor < 1 ? event.message : undefined });
        announce(event.message);
      }
      if (event.kind === 'state') {
        const prev = prevState;
        prevState = event.state;
        const resettable = canResetPlant(plantState(event.state));
        const startingNewRun =
          (prev === 'idle' || prev === 'stopped' || prev === 'faulted') && (event.state === 'running' || event.state === 'paused');
        if (startingNewRun && !isPlantInitial(core)) {
          useNotifications.getState().report({
            kind: 'plant',
            status: 'warning',
            title: t('plant.session.continues'),
            detail: t('plant.session.continuesDetail'),
            details: 'output',
            recover: {
              label: t('plant.panel.resetPlant'),
              disabled: !resettable,
              run: () => {
                core.reset();
                push(core.snapshot());
                useNotifications.getState().dismissKind('plant');
              },
            },
          });
        } else if (event.state === 'idle') {
          useNotifications.getState().dismissKind('plant');
        } else {
          useNotifications.getState().setRecoveryDisabled('plant', !resettable);
        }
      }
    });
    return () => {
      off();
      unbind();
      unregister();
      useNotifications.getState().dismissKind('plant');
      if (session.state !== 'idle' && session.state !== 'stopped') void session.stop().catch(() => undefined);
    };
  }, [session, transport, core, push, map]);
  const state = useSyncExternalStore(
    useCallback((notify: () => void) => (transport ? transport.onChange(notify) : NEVER()), [transport]),
    () => transport?.state ?? 'stopped',
  );
  if (canResetPlant(state) && mapRead !== mapNow) setMapRead(mapNow); // adjusted while rendering, as React advises for derived state
  const snapshot = useSyncExternalStore(
    (notify) => {
      const timer = setInterval(notify, UI_TICK_MS);
      return () => clearInterval(timer);
    },
    () => latest.current,
  );

  const publish = useCallback(() => {
    if (!core) return;
    push(core.snapshot());
    if (isPlantInitial(core)) useNotifications.getState().dismissKind('plant');
  }, [core, push]);
  const slowdownMessage = state === 'stopped' || slow?.of !== session ? undefined : slow?.message;
  return { load, key, feed, snapshot, state, slowdownMessage, bound: session !== undefined, publish };
}
