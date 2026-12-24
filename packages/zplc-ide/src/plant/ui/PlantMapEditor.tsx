/**
 * The plant map as a configuration editor (spec 013 PLS-006, plan-u3 P4): the signals of the scene with a bind control and the type
 * check (`SignalTable`), each unbound or mismatched signal as a problem that opens its row (SCN-012; published for the Problems tab
 * in `plantMapProblems`), and "Create the declarations" for the open program (SCN-013). The action adds names and types and never
 * an address (LNK-002); binding stays a person's explicit act.
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { runCommand } from '../../commands/bus';
import { useT } from '../../i18n';
import { listIoMap, type IoMap } from '../../runtime/ioMap';
import { usePlantMapSave } from '../../store/saveAll';
import { notifySaveFailure, reportSaveFailure } from '../../store/saveFailure';
import { useIDEStore } from '../../store/useIDEStore';
import { announce } from '../../utils/announce';
import { Button, EmptyState } from '../../ui';
import type { PlantMap } from '../../plants/plantMap';
import type { PlantSceneFile } from '../contracts';
import { catalogue } from '../core/catalogue';
// The shipped parts register when plantCore loads: the map must not wait for the plant document to have been opened.
import '../core/plantCore';
import { parseScene } from '../core/scene';
import { closedMapOf, saveEditedScenes, usePlantEdit } from '../editSession';
import { declarationsFor, type DeclarationLanguage } from '../editor/declarations';
import { createMapEditor } from '../editor/mapEditor';
import { createSceneEditor } from '../editor/model';
import { SignalTable } from '../editor/SignalTable';
import type { ProblemAt } from '../editor/validate';
import { offerPlantMap } from '../mapOffer';
import { readMapText } from '../mapText';
import { applyDeclarations, plantMapProblems, usePlantMapProblems, type PlantMapProblem } from './plantMapProblems';
import { usePlantChoice } from './usePlantChoice';
import { useProjectSceneTexts } from './usePlantSession';
import { sceneTitle } from '../text/describe';

const NO_IO: IoMap = { inputs: [], outputs: [] };

export interface PlantMapEditorProps {
  /** What a test or a host gives; by default the scene the plant document shows, else the project's own scene. */
  scene?: PlantSceneFile;
  map?: PlantMap;
  ioMap?: IoMap;
}

export function PlantMapEditor(props: PlantMapEditorProps) {
  const { t, locale } = useT();
  const [tick, refresh] = useReducer((n: number) => n + 1, 0);
  const [notes, setNotes] = useState<ProblemAt[]>([]);
  const [status, setStatus] = useState<string | undefined>();
  const shown = usePlantChoice((state) => state.shown);
  const project = useProjectSceneTexts();
  const handle = useIDEStore((state) => state.directoryHandle);
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const session = usePlantEdit();
  const focusAsk = usePlantMapProblems((state) => state.row);
  const table = useRef<HTMLDivElement>(null);

  const ioMap = useMemo(() => props.ioMap ?? (debugMap ? listIoMap(debugMap) : NO_IO), [props.ioMap, debugMap]);
  const projectScene = useMemo(() => {
    const parsed = project.scene ? parseScene(project.scene) : undefined;
    return parsed && 'scene' in parsed ? parsed.scene : undefined;
  }, [project.scene]);
  const scene = props.scene ?? shown?.scene ?? projectScene;
  // The parsed map is memoized on its text: a new object each render would rebuild the map editor and drop the bindings made in it.
  const projectMap = useMemo(() => readMapText(project.map), [project.map]);
  const map = props.map ?? (props.scene ? undefined : shown ? shown.map : (projectMap.map ?? undefined));
  const key = props.scene ? undefined : (shown?.key ?? 'project');

  const local = useMemo(() => {
    if (!scene) return undefined;
    const signals = createSceneEditor(catalogue, scene).signals();
    const mapEditor = createMapEditor(signals, scene.name);
    // Unsaved bindings of this scene's map, made before its tab was left, are the working copy (FLW-005: never dropped silently).
    const draft = key === undefined ? undefined : (usePlantMapSave.getState().offers[key]?.text ?? closedMapOf(key));
    if (draft) mapEditor.load(JSON.parse(draft) as PlantMap);
    else if (map) mapEditor.load(map);
    return { signals, mapEditor };
  }, [scene, map, key]);
  // While the scene is being edited the session's map editor is the one every view shows (PLS-005).
  const editing = !props.scene && session.editor && session.mapEditor && shown && session.sceneRef === shown.key ? session : undefined;
  const signals = editing?.editor ? editing.editor.signals() : local?.signals;
  const mapEditor = editing?.mapEditor ?? local?.mapEditor;
  // A map that cannot be read is no map with nothing bound: nothing is edited or saved over it (R4-16). Bindings that were made before,
  // or that a crash gave back, are the person's own version and stay.
  const offered = usePlantMapSave((state) => key !== undefined && key in state.offers);
  const drafted = offered || (key !== undefined && closedMapOf(key) !== undefined);
  const projectProblem = projectMap.problem === null ? undefined : { file: 'plant-map.json', problem: projectMap.problem };
  const unreadable =
    props.scene || drafted || (editing && editing.unreadableMap === null) ? undefined : shown ? shown.unreadable : projectProblem;
  const disabled = unreadable !== undefined || (editing ? editing.running : false);

  // `tick` and the session's `version` stand for "a binding changed": the problems are read from the editor each time.
  const problems = useMemo<PlantMapProblem[]>(
    () => (mapEditor ? plantMapProblems(mapEditor, ioMap) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mapEditor, ioMap, tick, session.version],
  );
  const problemKey = JSON.stringify(problems);
  useEffect(() => {
    usePlantMapProblems.getState().publish(problems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemKey]);
  useEffect(() => () => usePlantMapProblems.getState().publish([]), []);

  const focusRow = (signal: string) => table.current?.querySelector<HTMLElement>(`tr[data-signal="${signal}"] input`)?.focus();
  useEffect(() => {
    if (focusAsk) focusRow(focusAsk.signal);
  }, [focusAsk, signals]);

  const saveTarget = !editing && !unreadable && handle && key && (key === 'project' || key.startsWith('file:')) ? key : undefined;
  const dirty = saveTarget !== undefined && (offered || saveTarget in session.unsaved);

  if (!scene || !signals || !mapEditor)
    return (
      <EmptyState
        title={t('plantMap.noPlant')}
        description={t('plantMap.noPlantHint')}
        action={<Button onClick={() => runCommand('view.plant')}>{t('plant.activity.add')}</Button>}
      />
    );

  // Every change outside a scene edit offers the bindings to Save, Save all and the guards, through the writer of the Save button.
  const changed = () => {
    if (editing) return editing.touch();
    refresh();
    if (!handle || !saveTarget) return;
    const text = JSON.stringify(mapEditor.map());
    offerPlantMap(handle, saveTarget, text, shown ? shown.mapOnDisk : (project.map ?? null), () => {
      // The next bindings are made from what was saved now, also while the plant runs and its map is not read again.
      usePlantChoice.setState((state) => (state.shown?.key === saveTarget ? { shown: { ...state.shown, mapOnDisk: text } } : {}));
      saidSaved();
    });
  };
  const saidSaved = () => {
    const message = t('plantMap.saved');
    setStatus(message);
    announce(message);
  };
  const save = () => {
    const offer = saveTarget && usePlantMapSave.getState().offers[saveTarget];
    if (offer) offer.save().catch((error: unknown) => reportSaveFailure(offer.name, error, save));
    else if (saveTarget)
      // The bindings belong to a scene that Done closed and nobody saved: they are saved with it.
      void saveEditedScenes(saveTarget).then(({ failed }) =>
        failed[0] === undefined ? saidSaved() : notifySaveFailure(projectProblem?.file ?? 'plant-map.json', failed[0], save),
      );
  };
  const act = (fn: () => ProblemAt | ProblemAt[] | null | void) => {
    if (disabled) return;
    const result = fn();
    setNotes(result ? (Array.isArray(result) ? result : [result]) : []);
    changed();
  };
  const bindings = Object.fromEntries(Object.entries(mapEditor.map().signals).map(([name, s]) => [name, s.point]));

  const createDeclarations = (asked: DeclarationLanguage) => {
    const { loadedFiles, activeFileId, updateFileContent } = useIDEStore.getState();
    const open = activeFileId ? loadedFiles.get(activeFileId) : undefined;
    const language = open && open.language !== 'SCENARIO' ? open.language : asked;
    const declarations = declarationsFor(signals, language);
    const applied =
      open && open.language !== 'SCENARIO'
        ? applyDeclarations(open.content, declarations, Object.values(mapEditor.map().signals)[0]?.point.split('.')[0])
        : null;
    if (open && applied) {
      if (applied.added > 0) updateFileContent(open.id, applied.content);
      const text =
        applied.added > 0 ? t('plantMap.declared', { count: applied.added, file: open.name }) : t('plantMap.declNone', { file: open.name });
      setStatus(text);
      announce(text);
      return;
    }
    // A program that cannot take the text here: the declaration is copied, and the person is told.
    const copy =
      declarations.kind === 'text' ? declarations.block : declarations.rows.map((r) => `${r.name} : ${r.type} (${r.direction})`).join('\n');
    void navigator.clipboard?.writeText(copy)?.catch(() => undefined);
    setStatus(t('plantMap.declCopied'));
    announce(t('plantMap.declCopied'));
  };

  return (
    <div ref={table} data-plant-map-editor className="flex flex-col gap-4">
      <p className="text-sm text-[var(--color-surface-300)]">
        {t('plantMap.scene', { name: sceneTitle(scene.name, locale === 'es' ? 'es' : 'en') })}
      </p>
      {unreadable && (
        <p role="alert" data-plant-map-unreadable className="text-sm">
          {t('plantMap.unreadable', unreadable)}
        </p>
      )}
      {!unreadable && problems.length > 0 && (
        <section aria-label={t('plantMap.problems')} data-plant-map-problems>
          <h2 className="text-sm font-medium">{t('plantMap.problems')}</h2>
          <ul>
            {problems.map((problem) => (
              <li key={`${problem.signal}:${problem.kind}:${problem.message}`}>
                <Button
                  variant="ghost"
                  size="sm"
                  data-problem-signal={problem.signal}
                  data-problem-kind={problem.kind}
                  onClick={() => focusRow(problem.signal)}
                >
                  {problem.kind === 'unbound'
                    ? '○ ' + t('plantMap.problem.unbound', { signal: problem.signal })
                    : problem.kind === 'mismatch' && problem.detail
                      ? '⚠ ' + t('plantMap.problem.mismatch', { signal: problem.signal, ...problem.detail })
                      : '⚠ ' + problem.message}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SignalTable
        signals={signals}
        bindings={bindings}
        problems={notes}
        disabled={disabled}
        onBind={(signal, point, range, type) => act(() => mapEditor.bind(signal, point, range, type))}
        onUnbind={(signal) => act(() => void mapEditor.unbind(signal))}
        onCreateDeclarations={createDeclarations}
      />
      {saveTarget && (
        <div>
          <Button data-plant-map-save disabled={!dirty} onClick={save}>
            {t('plantMap.save')}
          </Button>
        </div>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
