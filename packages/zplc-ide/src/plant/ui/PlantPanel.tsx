/**
 * The 3D plant as the content of the plant document (spec 013 PLS-001, Task V4). It has no run controls: while a session is bound
 * it is the command bar's transport (PLS-003, `usePlantSession`). The toolbar holds only what belongs to a plant: the view switch,
 * the camera presets, "Reset plant" and "Edit scene" (PLS-004); the faults and the items are the operate panel's. A failure of the
 * view or of the scene is said here, with the schematic offered, while the program, the plant core and grading keep running
 * (VIS-006, PLS-009); the facts are always there as text (VIS-008).
 *
 * The scene being edited is the one edit session (`usePlantEdit`): its parts are in the Plant activity, the form of the selected part
 * in the Inspector and the bindings in the plant map editor; undo and redo are the Edit menu's and the save is Save and Save all (P5).
 * Here are Done and the 3D view of the session. The scene chooser and the save sit off the toolbar until the navigator holds them (P6).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DebugController } from '../../hooks/debugControllerTypes';
import { t as tNow, useT } from '../../i18n';
import { SCENE_INDEX } from '../../generated/sceneIndex';
import { createScene, saveProjectScene, sceneFilePaths, sceneText, usePlantMapWrites, type KnownScene } from '../persistence/sceneFiles';
import { offerSceneFit } from '../../commands/bind/plant';
import { offerPlantEditing } from '../../commands/bind/plantEdit';
import { useNotifications } from '../../store/notifications';
import { savesEnded } from '../../store/saveAll';
import { notifySaveFailure, reportSaveFailure } from '../../store/saveFailure';
import { useAppSettings } from '../../store/useAppSettings';
import { useIDEStore } from '../../store/useIDEStore';
import { announce } from '../../utils/announce';
import { Button, Select, ToggleGroup } from '../../ui';
import { SaveSceneButton, SceneChooser } from './SceneChooser';
import { catalogue } from '../core/catalogue';
import { markSceneSaved, saveEditedScenes, sceneSavesEnded, usePlantEdit } from '../editSession';
import { readMapText } from '../mapText';
import { usePlantChoice } from './usePlantChoice';
import { LABEL_FONT_PX, schematicFor } from '../schematic/schematic';
import { describePlant, sceneTitle } from '../text/describe';
import type { DisplayPrefs } from '../view/displayModes';
import { qualityLevels, type QualityLevel } from '../view/quality';
import type { PlantRenderer } from '../view/renderer';
import { listIoMap } from '../../runtime/ioMap';
import { entryFacts } from '../board/entryFacts';
import { OperatePanel } from './OperatePanel';
import { PlantIoMode } from './PlantIoMode';
import { endFeedForAnotherPlant } from './boardFeed';
import { renameHeldPlant, useHeldPlant } from './heldPlant';
import { useBoardPlantIo } from './plantIoAdapter';
import { PlantCanvas } from './PlantCanvas';
import {
  refValue,
  canResetPlant,
  usePlantSession,
  useProjectSceneTexts,
  useProjectScenes,
  type CanvasFailure,
  type CanvasTiming,
  type PlantPanelDeps,
  type SceneOverride,
  type SceneRef,
} from './usePlantSession';
import type { PlantSceneFile } from '../contracts';

export interface PlantPanelProps {
  controller: DebugController | undefined;
  /** False while the document's tab is not the active one of its group (PLS-010). */
  visible: boolean;
  /** What a test replaces: the engine, the session factory and the timings of the fallbacks. */
  deps?: PlantPanelDeps & { timing?: CanvasTiming };
}

const NO_DEPS: PlantPanelDeps = {};

/**
 * The catalogue message of each camera preset name the shipped scenes store in English (display only): the select still sets
 * the stored name, and a name a learner gave is shown as stored.
 */
const CAMERA_TITLE = {
  Overview: 'plant.camera.overview',
  Aisle: 'plant.camera.aisle',
  Dock: 'plant.camera.dock',
  Lift: 'plant.camera.lift',
  Rack: 'plant.camera.rack',
  'Level 1': 'plant.camera.level1',
  'Level 2': 'plant.camera.level2',
  'Level 3': 'plant.camera.level3',
} as const;
const isShippedCamera = (name: string): name is keyof typeof CAMERA_TITLE => Object.hasOwn(CAMERA_TITLE, name);

/** The catalogue message for each reason the 3D view cannot be built (VIS-006). */
const UNAVAILABLE_REASON = {
  noWebgl2: 'plant.panel.noWebgl2',
  noContext: 'plant.panel.noContext',
  notLoaded: 'plant.panel.notLoaded',
} as const;

/** A scene name as `sceneFilePath` accepts it, from a scene's display name. */
const saveName = (name: string) =>
  name
    .replace(/[^A-Za-z0-9._ -]/g, '-')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 64);

function Schematic({ scene }: { scene: PlantSceneFile }) {
  const { t, locale } = useT();
  const model = useMemo(() => schematicFor(scene, catalogue), [scene]);
  return (
    <svg
      data-plant-schematic
      role="img"
      aria-label={t('plant.panel.schematic', { scene: sceneTitle(scene.name, locale === 'es' ? 'es' : 'en') })}
      viewBox={`0 0 ${model.width} ${model.height}`}
      className="h-full min-h-64 w-full bg-[var(--color-surface-800)]"
    >
      {model.shapes.map((shape) => (
        <rect
          key={shape.id}
          x={shape.x}
          y={shape.y}
          width={shape.w}
          height={shape.h}
          transform={`rotate(${shape.rotationDeg} ${shape.x + shape.w / 2} ${shape.y + shape.h / 2})`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
      ))}
      {model.labels.map(
        ({ leader }, index) =>
          leader && <line key={`leader:${index}`} {...leader} stroke="currentColor" strokeWidth={1} strokeDasharray="3 2" />,
      )}
      {model.labels.map((label) => (
        <text
          key={`${label.x}:${label.y}:${label.text}`}
          x={label.x}
          y={label.y}
          fontSize={LABEL_FONT_PX}
          textAnchor="middle"
          fill="currentColor"
        >
          {label.text}
        </text>
      ))}
    </svg>
  );
}

const prefersReduced = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function PlantPanel({ controller, visible, deps = NO_DEPS }: PlantPanelProps) {
  const { t, locale } = useT();
  const hasProjectScene = useProjectSceneTexts().scene !== undefined;
  const theme = useIDEStore((state) => state.theme);
  const quality = useAppSettings((state) => state.settings.plantQuality);
  const handle = useIDEStore((state) => state.directoryHandle);
  const savedNames = useProjectScenes();
  // Until a person chooses, the panel shows the project's own scene, else its first saved one, else the first shipped scene.
  // While a board is fed, the panel shows the plant that feeds it, also a panel the layout built after the mode started.
  const held = useHeldPlant();
  const [choice, setChoice] = useState<SceneRef | undefined>(held?.ref);
  const panelId = useId();
  const first = savedNames[0];
  const ref: SceneRef =
    choice ??
    held?.ref ??
    (hasProjectScene ? { kind: 'project' } : first ? { kind: 'file', name: first } : { kind: 'shipped', id: SCENE_INDEX[0]?.id ?? '' });
  const [view, setView] = useState<'3d' | 'schematic'>('3d');
  // A failure belongs to the scene it was reported for.
  const [failed, setFailed] = useState<{ key: string; failure: CanvasFailure } | undefined>();
  const [renderer, setRenderer] = useState<PlantRenderer | undefined>();
  // The part whose control in the operate panel has the keyboard focus: the 3D view marks it and names its signals (VIS-003).
  const [focusedPart, setFocusedPart] = useState<string | undefined>();
  // Once editing ends, the edited scene the plant core is rebuilt from.
  const [edited, setEdited] = useState<{ key: string; texts: SceneOverride; writes: number } | undefined>();
  const mapWrites = usePlantMapWrites((state) => state.revision);
  const refKey = refValue(ref);
  // The scene being edited (SCN-008) is the session's, when it was opened on this scene; `version` re-renders its views.
  const session = usePlantEdit();
  const editing =
    session.editor && session.mapEditor && session.sceneRef === refKey
      ? { editor: session.editor, mapEditor: session.mapEditor }
      : undefined;
  // A scene edited, closed with Done and not saved is shown as it was edited, also when the document is closed and opened again.
  const pending = usePlantEdit((state) => state.unsaved[refKey]);
  if (pending && edited?.key !== refKey)
    setEdited({ key: refKey, texts: { scene: sceneText(pending.file), map: pending.map }, writes: mapWrites });
  const binding = usePlantSession(controller, ref, deps, edited?.key === refKey ? edited.texts : undefined);
  const { load, snapshot, state } = binding;
  const ready = load.phase === 'ready' ? load : undefined;
  const fed = held !== undefined && refValue(held.ref) === refKey;
  /** A person chose a scene: another one than the plant that feeds a board ends the mode, which says so. */
  const setRef = (next: SceneRef) => {
    if (held && refValue(next) !== refValue(held.ref)) endFeedForAnotherPlant();
    setChoice(next);
  };
  const chooseRef = useRef(setRef);
  useEffect(() => {
    chooseRef.current = setRef;
  });
  // Plant I/O mode (PLS-008): offered only with a connected board that can be fed and no simulation driving this core.
  const debugMap = useIDEStore((store) => store.debug.debugMap);
  const ioMap = useMemo(() => listIoMap(debugMap), [debugMap]);
  const [plantMap, commands] = [ready?.map, ready?.commands];
  const signals = useMemo(() => (commands ? { map: plantMap, ioMap, commands } : undefined), [plantMap, ioMap, commands]);
  const projectConfig = useIDEStore((store) => store.projectConfig);
  const entry = useMemo(
    () => (ready?.map ? entryFacts(ready.map, ioMap, debugMap, projectConfig) : undefined),
    [ready, ioMap, debugMap, projectConfig],
  );
  const feed = useBoardPlantIo({
    core: ready?.core,
    map: ready?.map,
    ioMap,
    idle: state === 'stopped',
    visible,
    shortestPulseMs: ready?.scene.shortestPulseMs,
    plant: ready && { ref, key: binding.key, load: ready },
  });

  const display = useMemo<DisplayPrefs>(() => {
    const dark =
      theme === 'system'
        ? typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches
        : theme === 'dark';
    return { mode: theme === 'high-contrast' ? 'high-contrast' : dark ? 'dark' : 'light', reducedMotion: prefersReduced() };
  }, [theme]);

  const failure = failed?.key === refKey ? failed.failure : undefined;
  const setFailure = (next: CanvasFailure | undefined) => setFailed(next && { key: refKey, failure: next });

  // The facts as live text, announced only when the situation changes, not on every scan (VIS-008).
  const facts = useMemo(
    () => (ready && snapshot ? describePlant(snapshot, ready.scene, locale === 'es' ? 'es' : 'en') : undefined),
    [ready, snapshot, locale],
  );
  const announced = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!facts) return;
    if (announced.current !== undefined && announced.current !== facts.key) announce(facts.text);
    announced.current = facts.key;
  }, [facts]);

  // "Fit scene" of the palette and the menu fits this view while it is the 3D view on screen (VIS-002, FND-002).
  useEffect(
    () => (renderer && visible && view === '3d' ? offerSceneFit(() => renderer.fitScene?.()) : undefined),
    [renderer, visible, view],
  );

  // A scene the Plant activity asked this panel for is taken once; a panel that edits keeps its scene (the activity says why).
  useEffect(
    () =>
      usePlantChoice.subscribe((next) => {
        if (next.request?.panel !== panelId) return;
        const taken = usePlantChoice.getState().take(panelId);
        const own = usePlantEdit.getState();
        if (taken && own.sceneRef !== refKey) chooseRef.current(taken);
      }),
    [panelId, refKey],
  );
  const shownScene = ready?.scene;
  const mapFile = ready?.mapFile ?? '';
  const reading = useMemo(() => readMapText(ready?.mapText), [ready?.mapText]);
  const shownMap = reading.map ?? undefined;
  // What the disk held of this scene when it was read (RB-14): edits that were closed and not saved remember it themselves. A scene that
  // ships with ZPLC has no file of its own yet, and one without a map of its own shows the project's.
  const own = ref.kind === 'project' || ref.kind === 'file';
  const ownMap = own && mapFile === sceneFilePaths(ref.kind === 'file' ? ref.name : null).map ? ready?.mapText || null : null;
  const known: KnownScene = pending?.known ?? { scene: own ? ready?.sceneText : null, map: ownMap };
  useEffect(() => {
    if (!shownScene) return;
    const mapOnDisk = known.map;
    const unreadable = reading.problem === null ? undefined : { file: mapFile, problem: reading.problem };
    usePlantChoice.getState().show({ panel: panelId, key: refKey, scene: shownScene, map: shownMap, mapOnDisk, unreadable });
    return () => {
      if (usePlantChoice.getState().shown?.panel === panelId) usePlantChoice.getState().show(undefined);
    };
  }, [panelId, refKey, shownScene, shownMap, reading, mapFile, known.map]);

  const stopped = state === 'stopped' && !fed;
  // Once it is saved, an edited scene of the project is shown from its files again when its map was written since: the texts of the edit
  // are older then, and an edit that began from them would lose the bindings.
  if (own && edited?.key === refKey && edited.writes !== mapWrites && !pending && !editing && stopped) setEdited(undefined);
  // The edits of a shipped scene (or of the empty floor) became a scene of the project: the panel that shows them goes on with that one,
  // so the next edit writes to it, and the shipped scene is as it was again. A running plant is not changed under the run: after Stop.
  // The layout can build the panel again while the plant feeds a board: the session keeps the move until a panel has taken it.
  const [moved, setMoved] = useState<typeof session.movedTo>(held ? session.movedTo : null);
  const [goesOn, setGoesOn] = useState<typeof session.movedTo>(null); // the last one it went on with, which is told once
  useEffect(() => usePlantEdit.subscribe((next, previous) => void (next.movedTo !== previous.movedTo && setMoved(next.movedTo))), []);
  useEffect(() => {
    if (!moved && usePlantEdit.getState().movedTo) usePlantEdit.setState({ movedTo: null });
  }, [moved]);
  if (moved && (moved.ref !== refKey || (stopped && !editing))) {
    setMoved(null);
    if (edited?.key === moved.ref) setEdited(undefined);
    if (moved.ref === refKey) {
      setChoice({ kind: 'file', name: moved.name });
      setGoesOn(moved);
    }
  }
  // The notice is announced too, so it waits for the facts of that scene: they are announced when it is ready, and the last one is heard.
  const shownOrFailed = facts !== undefined || load.phase === 'failed';
  const told = useRef<typeof goesOn>(null);
  useEffect(() => {
    if (!goesOn || !shownOrFailed || told.current === goesOn) return;
    told.current = goesOn;
    const tell = () => {
      const [title, detail] = [tNow('plant.panel.goesOn', { name: goesOn.name }), tNow('plant.panel.goesOnDetail')];
      useIDEStore.getState().addConsoleEntry({ type: 'info', message: `${title}. ${detail}`, step: true, source: 'system' });
      useNotifications.getState().report({ kind: 'save', status: 'success', title, detail, details: 'output' });
    };
    // After the save that moved it, whose own result ("Saved…") is told first: a later success takes the place of this one.
    void Promise.all([sceneSavesEnded(), savesEnded()]).then(() => setTimeout(tell, 0));
  }, [goesOn, shownOrFailed]);
  const { setRunning } = session;
  useEffect(() => setRunning(!stopped, refKey), [setRunning, stopped, refKey]);
  // The session belongs to the panel of its scene: it closes with that panel or its scene, never with another one.
  const endOwn = () => {
    const own = usePlantEdit.getState();
    if (own.sceneRef === refKey) own.end();
  };
  useEffect(
    () => () => {
      const own = usePlantEdit.getState();
      if (own.sceneRef === refKey) own.end();
    },
    [refKey],
  );
  const startEditing = () => {
    if (!ready || session.editor) return;
    if (!stopped) return announce(t('plantEditor.running')); // SCN-008: the command says why it did nothing
    setRunning(!stopped, refKey);
    setRef(ref); // the first save makes a scene of the project: the document stays on the one being edited
    session.begin({ scene: ready.scene, map: reading.map, unreadableMap: reading.problem === null ? null : ready.mapText, known }, refKey);
  };
  const finishEditing = () => {
    if (usePlantEdit.getState().sceneRef !== refKey) return;
    if (!stopped) return announce(t('plantEditor.running')); // SCN-008: ending the edit rebuilds the plant, which cannot run
    const texts = session.end();
    if (texts) setEdited({ key: refKey, texts, writes: mapWrites });
  };
  // The commands `plant.edit` and `plant.endEdit` (the Edit menu and the palette) do what the button and Done do, on the plant on screen.
  const latest = useRef({ start: startEditing, finish: finishEditing });
  useEffect(() => {
    latest.current = { start: startEditing, finish: finishEditing };
  });
  useEffect(
    () => (visible ? offerPlantEditing({ edit: () => latest.current.start(), done: () => latest.current.finish() }) : undefined),
    [visible],
  );
  const message =
    failure?.kind === 'unavailable'
      ? t('plant.panel.unavailable', { reason: t(UNAVAILABLE_REASON[failure.cause], { detail: failure.detail ?? '' }) })
      : failure?.kind === 'lost'
        ? t('plant.panel.contextLost')
        : failure?.kind === 'slow'
          ? t('plant.panel.slowFrames')
          : undefined;
  const saveProject = async () => {
    if (!handle || !ready) return;
    if (pending) {
      // The unsaved version is saved as Save does it: its bindings can be newer than the ones the plant was built with.
      const { failed } = await saveEditedScenes(refKey);
      if (failed[0] !== undefined) return notifySaveFailure('scene.json', failed[0], () => void saveProject());
      announce(t('plant.panel.saved', { name: 'scene.json' }));
      return;
    }
    try {
      await saveProjectScene(handle, ready.scene, ready.map ? JSON.stringify(ready.map) : undefined, known);
    } catch (error) {
      return reportSaveFailure('scene.json', error, () => void saveProject());
    }
    markSceneSaved(refKey);
    announce(t('plant.panel.saved', { name: 'scene.json' }));
  };
  const saveToProject = async (name: string) => {
    if (!handle || !ready) return;
    await createScene(handle, name, ready.scene, ready.map ? JSON.stringify(ready.map) : undefined);
    markSceneSaved(refKey);
    if (fed) renameHeldPlant({ kind: 'file', name });
    setChoice({ kind: 'file', name });
    announce(t('plant.panel.saved', { name }));
  };

  return (
    <div data-plant-panel data-visible={visible} className="flex min-h-0 flex-1 flex-col">
      <div role="toolbar" aria-label={t('plant.panel.toolbar')} className="flex flex-wrap items-end gap-3 p-2">
        <ToggleGroup
          label={t('plant.panel.view')}
          options={[
            { value: '3d', label: t('plant.panel.view3d') },
            { value: 'schematic', label: t('plant.panel.viewSchematic') },
          ]}
          value={view}
          onValueChange={(value) => {
            setView(value === 'schematic' ? 'schematic' : '3d');
            setFailure(undefined);
          }}
        />
        <Button
          data-plant-reset
          disabled={!ready || !canResetPlant(state)}
          onClick={() => {
            ready?.core.reset();
            binding.publish();
          }}
        >
          {t('plant.panel.resetPlant')}
        </Button>
        <Button data-plant-edit-scene aria-pressed={!!editing} disabled={!stopped || !ready || !!session.editor} onClick={startEditing}>
          {t('plant.panel.editScene')}
        </Button>
        {/* Controls that appear with the scene come last: appending never moves the ones already there. */}
        {ready && view === '3d' && ready.scene.cameras.length > 0 && (
          <Select
            label={t('plant.panel.camera')}
            disabled={!renderer}
            defaultValue={ready.scene.cameras[0]?.name}
            onChange={(event) => renderer?.setCameraPreset(event.target.value)}
          >
            {ready.scene.cameras.map((camera) => (
              <option key={camera.name} value={camera.name}>
                {isShippedCamera(camera.name) ? t(CAMERA_TITLE[camera.name]) : camera.name}
              </option>
            ))}
          </Select>
        )}
        {ready && view === '3d' && (
          <Button data-command="view.fitPlantScene" disabled={!renderer} onClick={() => renderer?.fitScene?.()}>
            {t('command.view.fitPlantScene')}
          </Button>
        )}
        <PlantIoMode
          boardConnected={feed.available}
          {...(feed.blocked ? { blocked: feed.blocked } : {})}
          {...(entry ? { facts: entry } : {})}
        />
      </div>
      {editing && (
        <div data-plant-editor className="flex flex-col gap-3 p-2">
          <div className="flex flex-wrap gap-3">
            <Button data-plant-edit-done disabled={!stopped} onClick={finishEditing}>
              {t('plantEditor.done')}
            </Button>
          </div>
          {!stopped && <p role="status">{t('plantEditor.running')}</p>}
        </div>
      )}
      {message && (
        <div role="alert" data-plant-failure={failure?.kind} className="flex flex-wrap items-center gap-3 p-2 text-sm">
          <span>{message}</span>
          {view === '3d' && (
            <Button
              data-plant-show-schematic
              onClick={() => {
                setView('schematic');
                setFailure(undefined);
              }}
            >
              {t('plant.panel.showSchematic')}
            </Button>
          )}
        </div>
      )}
      {reading.problem !== null && (
        <p role="alert" data-plant-map-unreadable className="p-2 text-sm">
          {t('plantMap.unreadable', { file: mapFile, problem: reading.problem })}
        </p>
      )}
      {binding.slowdownMessage && (
        <p data-plant-slowdown className="p-2 text-sm">
          {binding.slowdownMessage}
        </p>
      )}
      {load.phase === 'loading' && <p className="p-2 text-sm">{t('plant.panel.loading')}</p>}
      {load.phase === 'failed' && (
        <div role="alert" data-plant-load-failed className="flex flex-wrap items-center gap-3 p-2 text-sm">
          <span>
            {t('plant.panel.sceneFailed', { scene: refKey, detail: load.detail })}
            {load.at && ` (${t('plant.panel.breaksAt', load.at)})`}
          </span>
          {load.scene && view === '3d' && (
            <Button data-plant-show-schematic onClick={() => setView('schematic')}>
              {t('plant.panel.showSchematic')}
            </Button>
          )}
        </div>
      )}
      {load.phase === 'failed' && load.scene && view === 'schematic' && <Schematic scene={load.scene} />}
      {ready && (
        <>
          {editing && view === '3d' && (
            <p data-plant-drag-hint className="px-2 text-sm text-[var(--text-secondary)]">
              {t('plant.panel.dragHint')}
            </p>
          )}
          {/* Without WebGL the canvas has nothing to show: its place goes to the buttons, so the lesson fits 1366x768 (SU-14). */}
          <div className="min-h-64 flex-1" hidden={view === '3d' && failure?.kind === 'unavailable'}>
            {view === '3d' ? (
              <PlantCanvas
                engine={ready.engine}
                scene={ready.scene}
                feed={binding.feed}
                visible={visible}
                quality={qualityLevels.includes(quality as QualityLevel) ? (quality as QualityLevel) : undefined}
                display={display}
                {...(focusedPart ? { focusedPart } : {})}
                {...(signals ? { signals } : {})}
                label={t('plant.panel.canvas', { scene: sceneTitle(ready.scene.name, locale === 'es' ? 'es' : 'en') })}
                {...(deps.timing ? { timing: deps.timing } : {})}
                {...(editing ? { edit: { editor: editing.editor, catalogue, onEdited: session.touch } } : {})}
                onRenderer={setRenderer}
                onFailure={setFailure}
              />
            ) : (
              <Schematic scene={ready.scene} />
            )}
          </div>
          {!editing && (
            <OperatePanel
              scene={ready.scene}
              core={ready.core}
              snapshot={snapshot}
              onChange={binding.publish}
              onFocusPart={setFocusedPart}
            />
          )}
          {!editing && !binding.bound && (
            <p data-plant-unbound className="px-2 text-sm text-[var(--text-secondary)]">
              {ready.map ? t('plant.panel.waitingRun') : t('plant.panel.noRuntime')}
            </p>
          )}
          {!editing && (
            <section aria-label={t('plant.panel.facts')} className="p-2 text-sm">
              <p data-plant-text>{facts?.text}</p>
            </section>
          )}
        </>
      )}
      {/* The choice of the scene comes last: at 1366x768 the machine and the buttons that work it share the first screen (SU-14). */}
      <div role="group" aria-label={t('plant.panel.sceneFile')} data-plant-scene-file className="flex flex-wrap items-end gap-3 p-2">
        <SceneChooser
          value={refKey}
          rootScene={hasProjectScene}
          saved={savedNames}
          onChoose={(next) => {
            endOwn();
            setRef(next);
          }}
        />
        {handle && ready && ref.kind === 'project' && !editing && (
          <Button data-plant-save-scene onClick={() => void saveProject()}>
            {t('plant.panel.saveToProject')}
          </Button>
        )}
        {handle && ready && ref.kind !== 'file' && ref.kind !== 'project' && !editing && (
          <SaveSceneButton initialName={saveName(ready.scene.name)} existing={savedNames} onSave={saveToProject} />
        )}
      </div>
    </div>
  );
}
