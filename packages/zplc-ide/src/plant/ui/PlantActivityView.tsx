/**
 * The body of the Plant activity of the rail (SHL-005, plan-u3 P2): the scene of the plant document with a chooser of the empty
 * floor, the shipped scenes and the project's, the parts catalogue while the scene is being edited (PartList) and the signals of the
 * scene with type, direction and binding as text (VIS-003).
 */
import { useMemo, useState } from 'react';
import { currentLocale, useT } from '../../i18n';
import { runCommand } from '../../commands/bus';
import { listIoMap } from '../../runtime/ioMap';
import { useIDEStore } from '../../store/useIDEStore';
import { usePlantDocument } from '../../store/usePlantDocument';
import { useShellLayout } from '../../store/useShellLayout';
import { useShownSecondaryView } from '../../shell/useSelection';
import { Button, EmptyState } from '../../ui';
import { catalogue } from '../core/catalogue';
import type { PlantSignalDef } from '../contracts';
import { freshIdentity } from '../editor/commands';
import { createSceneEditor } from '../editor/model';
import { PartList } from '../editor/PartList';
import { usePlantEdit } from '../editSession';
import { usePlantChoice } from './usePlantChoice';
import { SceneChooser } from './SceneChooser';
import { sceneTitle } from '../text/describe';
import { refValue, useProjectSceneTexts, useProjectScenes } from './usePlantSession';

/** The cells of the signals table: a little air between the columns, every cell read from its top. */
const CELLS = '[&_:is(th,td)]:py-0.5 [&_:is(th,td)]:pr-2 [&_:is(th,td)]:align-top';

/** A signal or program point that may break after each `.` or `_` and nowhere else (UXV F-086: never inside a word). */
const breakable = (text: string) => text.split(/(?<=[._])/).flatMap((part, i) => (i === 0 ? [part] : [<wbr key={i} />, part]));

/** What a signal's binding is, said in words and marked by a glyph (VIS-003: never colour alone). */
function BindingState({ signal, point, found }: { signal: PlantSignalDef; point: string | undefined; found: string | undefined }) {
  const { t } = useT();
  if (point === undefined) return <>{'○ ' + t('plantEditor.unbound')}</>;
  if (found !== undefined && found !== signal.type)
    return <>{breakable('⚠ ' + t('plant.activity.mismatch', { point, found, type: signal.type }))}</>;
  return <>{breakable('● ' + t('plantEditor.bound', { point }))}</>;
}

export function PlantActivityView() {
  const { t } = useT();
  const open = usePlantDocument((state) => state.open);
  const shown = usePlantChoice((state) => state.shown);
  const ask = usePlantChoice((state) => state.ask);
  const session = usePlantEdit();
  const [refused, setRefused] = useState<string | undefined>();
  const [blocked, setBlocked] = useState(false);
  const rootScene = useProjectSceneTexts().scene !== undefined;
  const saved = useProjectScenes();
  const secondaryVisible = useShellLayout((state) => state.secondaryVisible);
  const { shown: secondaryShown } = useShownSecondaryView();
  const inspectorShown = secondaryVisible && secondaryShown === 'inspector';
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const ioMap = useMemo(() => listIoMap(debugMap), [debugMap]);

  const editing = session.editor && session.mapEditor && shown && session.sceneRef === shown.key ? session : undefined;
  // While editing, the session's scene and map; else the scene the document shows.
  const signals = useMemo(
    () => (editing?.editor ?? (shown ? createSceneEditor(catalogue, shown.scene) : undefined))?.signals() ?? [],
    // `version` changes after every edit of the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing?.editor, editing?.version, shown],
  );
  const bound = editing?.mapEditor?.map().signals ?? shown?.map?.signals ?? {};

  if (!open && !shown)
    return (
      <div role="region" aria-label={t('plant.activity.region')}>
        <EmptyState
          title={t(rootScene ? 'plant.activity.closed' : 'plant.activity.empty')}
          description={t(rootScene ? 'plant.activity.closedHint' : 'plant.activity.emptyHint')}
          action={<Button onClick={() => runCommand('view.plant')}>{t(rootScene ? 'plant.activity.open' : 'plant.activity.add')}</Button>}
        />
      </div>
    );

  const sceneKey = shown?.key ?? '';
  const state = editing?.editor?.state();
  const locale = currentLocale();
  return (
    <div role="region" aria-label={t('plant.activity.region')} className="flex flex-col gap-4 p-2">
      {shown && (
        <h3>{t('plant.activity.sceneName', { name: sceneTitle((state?.scene ?? shown.scene).name, locale === 'es' ? 'es' : 'en') })}</h3>
      )}
      <SceneChooser
        value={sceneKey}
        rootScene={rootScene}
        saved={saved}
        onChoose={(ref) => {
          if (refValue(ref) === sceneKey) return;
          setBlocked(!!editing);
          if (!editing) ask(ref);
        }}
      />
      {blocked && editing && <p role="status">{t('plant.activity.finishEditing')}</p>}
      {editing?.editor && state ? (
        <>
          <PartList
            idPrefix="plant-activity-"
            parts={state.scene.parts}
            catalogue={catalogue.list()}
            locale={locale}
            selection={state.selection}
            problems={state.problems}
            disabled={editing.running}
            onSelect={(id) => editing.editor?.select(id)}
            onAdd={(id) => {
              if (editing.running) return;
              const placed = editing.editor?.place(freshIdentity(state.scene, { id }).id, id, [0, 0, 0]);
              setRefused(typeof placed === 'object' ? placed.problem : undefined);
            }}
            onDuplicate={(id) => {
              if (!editing.running) editing.editor?.duplicate(id);
            }}
            onRemove={(id) => {
              if (!editing.running) editing.editor?.remove(id);
            }}
          />
          {state.selection && !inspectorShown && (
            <div className="flex flex-col items-start gap-1">
              <p>
                {t('plantEditor.settingsInInspector', {
                  name: state.scene.parts.find((part) => part.id === state.selection)?.name ?? state.selection,
                })}
              </p>
              <Button size="sm" onClick={() => runCommand('view.showInspector')}>
                {t('command.view.showInspector')}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p>{t('plant.activity.catalogueHint')}</p>
      )}
      {refused && editing && <p role="alert">{refused}</p>}
      <section aria-labelledby="plant-activity-signals">
        <h3 id="plant-activity-signals">{t('plant.activity.signals')}</h3>
        {signals.length === 0 ? (
          <p>{t('plant.activity.noSignals')}</p>
        ) : (
          // Two columns, so it fits the sidebar at its narrowest (UXV F-086): the type and the direction go under the name, and a
          // long name or point breaks after a `.` or `_`, never inside a word.
          <table data-plant-signal-list className={`w-full text-left text-[length:var(--font-size-label)] ${CELLS}`}>
            <thead>
              <tr>
                <th scope="col">{t('plant.activity.colSignal')}</th>
                <th scope="col">{t('plant.activity.colBinding')}</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((signal) => {
                const point = bound[signal.name]?.point;
                const io = point === undefined ? undefined : [...ioMap.inputs, ...ioMap.outputs].find((entry) => entry.path === point);
                const direction = signal.direction === 'command' ? t('plantEditor.dirCommand') : t('plantEditor.dirSensor');
                return (
                  <tr key={signal.name} data-signal={signal.name}>
                    <th scope="row">
                      {breakable(signal.name)}
                      <span className="block font-normal text-[var(--text-tertiary)]">
                        <span className="sr-only">{t('plant.activity.colType')} </span>
                        {signal.type}
                        {' · '}
                        <span className="sr-only">{t('plant.activity.colDirection')} </span>
                        {direction}
                      </span>
                    </th>
                    <td>
                      <BindingState signal={signal} point={point} found={io?.type} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
