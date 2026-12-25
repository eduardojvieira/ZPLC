/**
 * The selected element of a chart (LNG-033): the actions of a step, each with its qualifier, its time and its body, and the
 * priority of a transition. Each change is one step of the history; one the build refuses is not made, except in the body of an
 * action, which is kept as it is typed, with what the build says of it.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useT } from '../../i18n';
import { SFC_QUALIFIERS, findAction, type ActionQualifier, type SFCModel, type SFCStep, type SFCTransition } from '../../models/sfc';
import { Button, IconButton, MenuButton, Select, cx } from '../../ui';
import { diagramWords } from '../../langsvc/compilerMessageText';
import { elementNames } from '../../models/elementNames';
import { announce } from '../../utils/announce';
import {
  QUALIFIER_LABEL,
  addStepAction,
  changeAction,
  changeStepAction,
  chartProblem,
  isTimed,
  moveStepAction,
  removeStepAction,
  setPriority,
  stepsRunning,
  timeText,
} from '../sfc/stepActions';
import { openProjectFiles } from '../useProjectBlocks';
import { CommitField } from './CommitField';
import { Refusal } from './Refusal';
import { bodyRefusal } from './rules';

interface PanelProps {
  model: SFCModel;
  readOnly: boolean;
  onChange: (model: SFCModel) => void;
}

export function ChartElementPanel({ step, transition, ...rest }: PanelProps & { step?: SFCStep; transition?: SFCTransition }) {
  const { t } = useT();
  if (step) return <StepPanel key={step.id} step={step} {...rest} />;
  if (transition) return <TransitionPanel key={transition.id} transition={transition} {...rest} />;
  return <p className="px-1 py-2 text-xs text-[var(--text-secondary)]">{t('declare.selectElement.hint')}</p>;
}

function TransitionPanel({ model, transition, readOnly, onChange }: PanelProps & { transition: SFCTransition }) {
  const { t } = useT();
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <div className="max-w-md min-h-0 overflow-auto">
      <CommitField
        label={t('declare.priority')}
        hint={t('declare.priority.hint')}
        value={transition.priority === undefined ? '' : String(transition.priority)}
        readOnly={readOnly}
        className="w-24"
        field="priority"
        onRevert={() => setRefusal(null)}
        onCommit={(text) => {
          const typed = text.trim();
          const next = setPriority(model, transition.id, typed === '' ? undefined : Number(typed));
          if (typed !== '' && !Number.isFinite(Number(typed))) {
            setRefusal(t('declare.priority.refused'));
            return undefined;
          }
          setRefusal(null);
          onChange(next);
          return typed === '' ? '' : String(Number(typed));
        }}
      />
      <Refusal text={refusal ?? undefined} />
    </div>
  );
}

function StepPanel({ model, step, readOnly, onChange }: PanelProps & { step: SFCStep }) {
  const { t, tn, locale } = useT();
  const refs = step.actions ?? [];
  const [chosen, setChosen] = useState(0);
  const [refusal, setRefusal] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    if (wanted.current === null) return;
    const target = root.current?.querySelector<HTMLElement>(`[data-declare-field="${wanted.current}"]`);
    wanted.current = null;
    (target?.matches('div') ? target.querySelector('button') : target)?.focus();
    if (target instanceof HTMLInputElement) target.select();
  });
  const at = Math.min(chosen, refs.length - 1);
  const current = refs[at];
  const action = current && findAction(model, current.actionName);
  const actions = model.actions ?? [];
  const others = action ? stepsRunning(model, action).filter((other) => other.id !== step.id).length : 0;
  const inWords = (problem: string) => diagramWords(problem, elementNames(JSON.stringify(model)), locale);
  const bodyProblem = useMemo(() => action && bodyRefusal(model, action, openProjectFiles()), [model, action]);
  const said =
    refusal ??
    (bodyProblem !== undefined && action?.body.trim() !== '' ? t('declare.refused.said', { reason: inWords(bodyProblem) }) : undefined);
  const hintId = useId();
  const actionName = (name: string) => findAction(model, name)?.name ?? name;

  /** Makes the change when the build accepts it, and says why when it does not. */
  const change = (next: SFCModel, said?: string, refused = t('declare.action.refused')): boolean => {
    const problem = chartProblem(model, next);
    if (problem !== undefined) {
      setRefusal(`${refused} ${t('declare.refused.said', { reason: inWords(problem) })}`);
      return false;
    }
    setRefusal(null);
    // the same text written in another way, such as 1s for T#1s, is not a step of the history
    if (JSON.stringify(next) !== JSON.stringify(model)) onChange(next);
    if (said) announce(said);
    return true;
  };

  const add = (name?: string) => {
    const added = addStepAction(model, step.id, name);
    setRefusal(null);
    setChosen(refs.length);
    // a new action is named and written next; its empty body is what the build says until then
    wanted.current = name === undefined ? 'action:name' : `action:${refs.length}:qualifier`;
    onChange(added.model);
    announce(t('declare.done.actionAdded', { name: actionName(added.name) }));
  };
  const move = (index: number, delta: -1 | 1) => {
    setChosen(index + delta);
    const last = delta === 1 ? index + delta === refs.length - 1 : index + delta === 0;
    wanted.current = `action:${index + delta}:${last ? 'qualifier' : delta === 1 ? 'down' : 'up'}`;
    change(moveStepAction(model, step.id, index, delta), t('declare.done.actionMoved', { name: actionName(refs[index]!.actionName) }));
  };

  return (
    <>
      <div ref={root} className="flex min-h-0 flex-wrap gap-4 overflow-auto" data-step-actions>
        <div className="min-w-[380px] flex-1">
          {refs.length === 0 && <p className="px-1 py-2 text-xs text-[var(--text-secondary)]">{t('declare.actions.empty')}</p>}
          <ul aria-label={t('declare.actions')} className="space-y-1">
            {refs.map((ref, index) => {
              const name = actionName(ref.actionName);
              const label = (control: Parameters<typeof t>[0]) => t('declare.action.ofRow', { control: t(control), name });
              return (
                <li
                  key={index}
                  data-chosen={index === at || undefined}
                  onFocus={() => setChosen(index)}
                  onClick={() => setChosen(index)}
                  className={cx(
                    'flex flex-wrap items-center gap-1 rounded border px-1 py-1',
                    index === at ? 'border-[var(--color-accent-blue)]' : 'border-[var(--border-color)]',
                  )}
                >
                  <Select
                    aria-label={label('declare.action.qualifier')}
                    value={ref.qualifier}
                    disabled={readOnly}
                    data-applied=""
                    data-declare-field={`action:${index}:qualifier`}
                    className="w-56"
                    onChange={(event) =>
                      change(changeStepAction(model, step.id, index, { qualifier: event.target.value as ActionQualifier }))
                    }
                  >
                    {SFC_QUALIFIERS.map((qualifier) => (
                      <option key={qualifier} value={qualifier}>
                        {t(QUALIFIER_LABEL[qualifier])}
                      </option>
                    ))}
                  </Select>
                  {isTimed(ref.qualifier) && (
                    <CommitField
                      aria-label={label('declare.action.time')}
                      value={ref.time ?? ''}
                      readOnly={readOnly}
                      className="w-20 font-mono"
                      field={`action:${index}:time`}
                      onRevert={() => setRefusal(null)}
                      onCommit={(text) => {
                        const time = timeText(text);
                        const refused = t('declare.action.timeRefused', { value: text.trim() });
                        return change(changeStepAction(model, step.id, index, { time }), undefined, refused) ? time : undefined;
                      }}
                    />
                  )}
                  {/* the name and its buttons take the next line together when they do not fit beside the qualifier */}
                  <div className="flex max-w-full flex-auto items-center gap-1">
                    <Select
                      aria-label={label('declare.action.action')}
                      value={name}
                      disabled={readOnly}
                      data-applied=""
                      className="w-auto min-w-0 flex-auto font-mono"
                      onChange={(event) => change(changeStepAction(model, step.id, index, { actionName: event.target.value }))}
                    >
                      {!actions.some((other) => other.name === name) && <option value={name}>{name}</option>}
                      {actions.map((other) => (
                        <option key={other.id} value={other.name}>
                          {other.name}
                        </option>
                      ))}
                    </Select>
                    {!readOnly && (
                      <>
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={label('declare.action.up')}
                          icon={<ArrowUp size={14} aria-hidden="true" />}
                          disabled={index === 0}
                          data-declare-field={`action:${index}:up`}
                          onClick={() => move(index, -1)}
                        />
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={label('declare.action.down')}
                          icon={<ArrowDown size={14} aria-hidden="true" />}
                          disabled={index === refs.length - 1}
                          data-declare-field={`action:${index}:down`}
                          onClick={() => move(index, 1)}
                        />
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={label('declare.action.remove')}
                          icon={<X size={14} aria-hidden="true" />}
                          onClick={() => {
                            setRefusal(null);
                            wanted.current = 'action:add';
                            onChange(removeStepAction(model, step.id, index));
                            announce(t('declare.done.actionRemoved', { name }));
                          }}
                        />
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!readOnly && (
            <div className="mt-1" data-declare-field="action:add">
              {actions.length === 0 ? (
                <Button size="sm" onClick={() => add()}>
                  <Plus size={14} aria-hidden="true" />
                  {t('declare.action.add')}
                </Button>
              ) : (
                <MenuButton
                  size="sm"
                  label={t('declare.action.add')}
                  items={[
                    { id: 'new', label: t('declare.action.new'), onSelect: () => add() },
                    ...actions.map((other, index) => ({
                      id: `action:${other.id}`,
                      label: other.name,
                      separatorBefore: index === 0,
                      onSelect: () => add(other.name),
                    })),
                  ]}
                >
                  <Plus size={14} aria-hidden="true" />
                  {t('declare.action.add')}
                </MenuButton>
              )}
            </div>
          )}
        </div>
        {action && (
          <div key={action.id} className="min-w-[260px] flex-1 space-y-1">
            <CommitField
              label={t('declare.action.name')}
              value={action.name}
              readOnly={readOnly}
              className="w-full font-mono"
              field="action:name"
              onRevert={() => setRefusal(null)}
              onCommit={(text) => (change(changeAction(model, action.id, { name: text.trim() })) ? text.trim() : undefined)}
            />
            <p id={hintId} className="text-xs text-[var(--text-secondary)]">
              {t('declare.action.bodyHint', { code: 'Motor := FALSE;' })}
            </p>
            <CommitField
              area
              label={t('declare.action.body')}
              value={action.body}
              readOnly={readOnly}
              className="w-full font-mono"
              field="action:body"
              aria-describedby={hintId}
              placeholder={t('declare.action.bodyExample')}
              onCommit={(text) => {
                onChange(changeAction(model, action.id, { body: text }));
                return text;
              }}
            />
            {others > 0 && <p className="text-xs text-[var(--text-secondary)]">{tn('declare.action.shared', others)}</p>}
          </div>
        )}
      </div>
      {/* under what scrolls, so that it is seen however low the pane is */}
      {said !== undefined && (
        <div className="flex shrink-0 pt-1">
          <Refusal text={said} />
        </div>
      )}
    </>
  );
}
