/**
 * The actions of a step and the priority of a transition, as changes of the document (LNG-033). What the build says of a
 * change is asked of the transpiler (`chartProblem`): there is no rule here.
 */

import { findAction, type ActionQualifier, type SFCAction, type SFCModel, type SFCStep, type StepAction } from '../../models/sfc';
import { transpileSFCToST } from '../../transpiler/sfcToST';

/** The time a qualifier starts with when it needs one: the person changes it. */
export const FIRST_TIME = 'T#1s';
/** The time as the build reads it: a person who writes 2s means T#2s. */
export const timeText = (typed: string): string => typed.trim().replace(/^(?=[\d.])/, 'T#');
export const isTimed = (qualifier: string): boolean => qualifier === 'L' || qualifier === 'D';

const withStep = (model: SFCModel, stepId: string, change: (actions: StepAction[]) => StepAction[]): SFCModel => ({
  ...model,
  steps: model.steps.map((step) => (step.id === stepId ? { ...step, actions: change(step.actions ?? []) } : step)),
});

/** The steps that run the action, by its name or by its id. */
export function stepsRunning(model: SFCModel, action: SFCAction): SFCStep[] {
  return model.steps.filter((step) => step.actions?.some((ref) => findAction(model, ref.actionName)?.id === action.id));
}

/** The step runs one more action, the last: one of the chart, or a new one when no name is given. */
export function addStepAction(model: SFCModel, stepId: string, actionName?: string): { model: SFCModel; name: string } {
  if (actionName !== undefined)
    return { model: withStep(model, stepId, (actions) => [...actions, { qualifier: 'N', actionName }]), name: actionName };
  const taken = new Set(
    [...(model.actions ?? []).flatMap((action) => [action.id, action.name]), ...model.steps.flatMap((step) => [step.id, step.name])].map(
      (name) => name.toUpperCase(),
    ),
  );
  let number = 1;
  while (taken.has(`ACTION_${number}`)) number += 1;
  const name = `Action_${number}`;
  const action: SFCAction = { id: name.toLowerCase(), name, type: 'ST', body: '' };
  return addStepAction({ ...model, actions: [...(model.actions ?? []), action] }, stepId, name);
}

/** An action that no step runs any more and that says nothing is not kept: the build would refuse its empty body. */
function withoutEmpty(model: SFCModel, name: string): SFCModel {
  const action = findAction(model, name);
  if (!action || action.body.trim() !== '' || stepsRunning(model, action).length > 0) return model;
  return { ...model, actions: model.actions!.filter((other) => other !== action) };
}

export function removeStepAction(model: SFCModel, stepId: string, index: number): SFCModel {
  const name = model.steps.find((step) => step.id === stepId)?.actions?.[index]?.actionName;
  const next = withStep(model, stepId, (actions) => actions.filter((_, at) => at !== index));
  return name === undefined ? next : withoutEmpty(next, name);
}

export function moveStepAction(model: SFCModel, stepId: string, index: number, delta: -1 | 1): SFCModel {
  return withStep(model, stepId, (actions) => {
    const next = [...actions];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index + delta, 0, moved);
    return next;
  });
}

/** The association with another qualifier, time or action; a qualifier that takes no time loses the one it had. */
export function changeStepAction(model: SFCModel, stepId: string, index: number, change: Partial<StepAction>): SFCModel {
  const before = model.steps.find((step) => step.id === stepId)?.actions?.[index];
  const next = withStep(model, stepId, (actions) =>
    actions.map((ref, at) => {
      if (at !== index) return ref;
      const { time, ...rest } = { ...ref, ...change };
      return isTimed(rest.qualifier) ? { ...rest, time: time ?? FIRST_TIME } : rest;
    }),
  );
  return before && change.actionName !== undefined ? withoutEmpty(next, before.actionName) : next;
}

/** The action itself, for every step that runs it; a new name follows into the steps. */
export function changeAction(model: SFCModel, id: string, change: Partial<Pick<SFCAction, 'name' | 'body'>>): SFCModel {
  const before = model.actions?.find((action) => action.id === id);
  if (!before) return model;
  return {
    ...model,
    actions: model.actions!.map((action) => (action === before ? { ...action, ...change } : action)),
    ...(change.name === undefined
      ? {}
      : {
          steps: model.steps.map((step) =>
            step.actions?.some((ref) => ref.actionName === before.name)
              ? {
                  ...step,
                  actions: step.actions.map((ref) => (ref.actionName === before.name ? { ...ref, actionName: change.name! } : ref)),
                }
              : step,
          ),
        }),
  };
}

export function setPriority(model: SFCModel, transitionId: string, priority: number | undefined): SFCModel {
  return {
    ...model,
    transitions: model.transitions.map((transition) => {
      if (transition.id !== transitionId) return transition;
      const next = { ...transition, priority };
      if (priority === undefined) delete next.priority;
      return next;
    }),
  };
}

/** What the translation finds wrong with the chart after a change that it did not find before, or undefined. */
export function chartProblem(before: SFCModel, after: SFCModel): string | undefined {
  const known = new Set(transpileSFCToST(before).errors);
  return transpileSFCToST(after).errors.find((error) => !known.has(error));
}

export const QUALIFIER_LABEL = {
  N: 'declare.qualifier.N',
  S: 'declare.qualifier.S',
  R: 'declare.qualifier.R',
  L: 'declare.qualifier.L',
  D: 'declare.qualifier.D',
  P: 'declare.qualifier.P',
  P0: 'declare.qualifier.P0',
  P1: 'declare.qualifier.P1',
} as const satisfies Partial<Record<ActionQualifier, string>>;
