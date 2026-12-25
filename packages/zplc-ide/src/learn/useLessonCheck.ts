/**
 * The lesson check as the panel uses it (LRN-022, LRN-026): one press grades the saved program of the open project against
 * the reference scenario of the lesson package, in the tool worker of the main process, and answers a grade record.
 *
 * The request carries a lesson id and nothing else of the learner's; the id of the shown folder is added by the shown
 * project bridge, so the check can only reach the project on screen. The answer is validated here again, and a result that
 * arrives after the project changed is dropped. The record is handed to `onRecord`, which persists it.
 *
 * The check is in the store of Learn and not in the component: the Guide is closed and opened while it runs (the Inspector takes its
 * place, the sidebar is hidden), and the one that is open shows it. There is one check at a time, of one lesson in one project.
 */
import { useEffect } from 'react';

import { parseLessonCheckAnswer } from '../../electron/lessonCheckProtocol';
import { isMirroredErrorCode } from '../../electron/errorCodes.generated';
import type { GradeRecord } from '../../shared/learnProgressModel';
import type { LessonMisfit } from '../../shared/lessonMisfit';
import type { LocatedFault } from '../../shared/programFault';
import { workspaceFailure, type WorkspaceRefusal } from '../../shared/workspaceRefusal';
import type { LearnLessonGrade } from '../components/learnLesson';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { shownProjectBridge } from '../ipc/shownProjectBridge';
import { runCommand } from '../commands/bus';
import { recordRefusal, refusalWords, useWaitingOperations } from '../ipc/workspaceTurn';
import { prepareProjectTestRun, type RunRefusal } from '../projectTests/runProjectTests';
import { sayTests, useProjectTests } from '../projectTests/useProjectTests';
import { t, tn, type Translator } from '../i18n';
import { faultText } from '../runtime/programFault';
import { useSceneUnsaved } from '../plant/editSession';
import { useNotifications } from '../store/notifications';
import { useIDEStore } from '../store/useIDEStore';
import { linkProjectWorkspace } from '../utils/workspaceTestLink';
import { useLearnUi } from './learnUi';

type Refused = { status: 'refused'; reason: string; codes: readonly string[]; fault?: LocatedFault; misfit?: LessonMisfit };
type Outcome =
  | 'running'
  | { status: 'done'; record: GradeRecord; testResult?: unknown }
  | Refused
  | { status: 'declined'; why: RunRefusal }
  /** No answer; `code` is the cause the main process gave, when it gave one. */
  | { status: 'error'; code?: WorkspaceRefusal };

export interface LessonCheckState {
  lessonId: string;
  projectSession: number;
  outcome: Outcome;
}

export interface LessonCheckOptions {
  /**
   * `per-preference` (the Guide, FLW-006): Check saves an unsaved document by the preference "Save before build and run"
   * and then runs. Without it the panel of 2.0 keeps its gate: an unsaved document is refused.
   */
  save?: 'per-preference';
}

/** A check that ended without a grade for a cause that has words of its own, not a fault of the build. */
const stoppedCheck = (code: WorkspaceRefusal): Outcome => ({
  status: 'error',
  code: recordRefusal('lessonCheck', new Error(workspaceFailure(code))),
});

/** The check stopped at the errors of the program, which a build finds, with their places. */
const doesNotBuild = (outcome: Outcome): boolean =>
  typeof outcome === 'object' &&
  outcome.status === 'refused' &&
  outcome.codes.some((code) => code === 'COMPILE_FAILED' || code === 'PROGRAM_NOT_FOUND' || isMirroredErrorCode(code));

/** What to say of each cause that is not of the build. The codes themselves are for Output, never for the Guide. */
const REFUSAL_WORDS = {
  SCENE_INVALID: 'learn.refusal.sceneFile',
  SCENE_MAP_INVALID: 'learn.refusal.map',
  SCENE_BINDING_INVALID: 'learn.refusal.scene',
  SCENE_FACT_UNKNOWN: 'learn.refusal.scene',
  TEST_SCENARIO_INVALID: 'learn.refusal.program',
  PROJECT_INVALID: 'learn.refusal.settings',
  SCENARIO_TICK_MISMATCH: 'learn.refusal.tasks',
  SIMULATION_UNSUPPORTED_PROJECT: 'learn.refusal.tasks',
  SIMULATOR_UNAVAILABLE: 'learn.refusal.simulator',
  RUNTIME_FAILED: 'u2Tests.unavailable.run-failed',
} as const;
const wordsOf = (code: string) =>
  Object.hasOwn(REFUSAL_WORDS, code)
    ? REFUSAL_WORDS[code as keyof typeof REFUSAL_WORDS]
    : code.startsWith('WORKSPACE_')
      ? 'learn.refusal.files'
      : undefined;

/** Why there is no grade: the fault of the program when it stopped with one, what does not fit the lesson, else what the codes mean. */
export function lessonRefusalText(refusal: Refused, say: Translator['t']): string {
  if (refusal.fault) return say('fault.check', { fault: faultText(refusal.fault, say) });
  if (refusal.misfit) {
    const { kind, names, of = '' } = refusal.misfit;
    return say(`learn.misfit.${kind}`, { names: names.join(', '), of });
  }
  if (doesNotBuild(refusal)) return say('learn.grade.notBuilt.body');
  if (refusal.reason !== 'not-graded') return say('learn.refusal.lesson');
  return say(refusal.codes.map(wordsOf).find((words) => words !== undefined) ?? 'learn.refusal');
}

/** The Guide says how a check ended; when it was closed before that, a notice says it. */
function sayWithoutGuide(outcome: Outcome): void {
  if (typeof outcome !== 'object') return;
  if (outcome.status === 'done') {
    const { result, assertions, failedAssertions } = outcome.record;
    if (result === 'passed') sayTests('success', t('learn.grade.passed.title'), tn('learn.grade.passed.body', assertions.total));
    else
      sayTests(
        'error',
        t('learn.grade.failed.title'),
        tn('learn.grade.failed.body', assertions.total, { failed: failedAssertions.length }),
      );
  } else if (outcome.status === 'error' && outcome.code !== 'cancelled')
    sayTests('error', t('learn.noResult'), t(refusalWords(outcome.code)));
  else if (doesNotBuild(outcome)) sayTests('error', t('learn.grade.notBuilt.title'), t('learn.grade.notBuilt.body'));
  else if (outcome.status === 'refused') sayTests('error', t('learn.noResult'), lessonRefusalText(outcome, t));
}

/** How many Guides are open: with none, nobody shows how a check ended. */
let guides = 0;

export function useLessonCheck(onRecord: (record: GradeRecord) => void, options: LessonCheckOptions = {}) {
  const perPreference = options.save === 'per-preference';
  const bridge = shownProjectBridge(window.electronAPI?.workspaceTests);
  const available = typeof window.electronAPI?.workspaceTests?.lessonCheck === 'function';
  const projectSession = useIDEStore((state) => state.projectSession);
  const isProjectOpen = useIDEStore((state) => state.isProjectOpen);
  const sceneUnsaved = useSceneUnsaved();
  const unsaved = useIDEStore((state) => state.hasUnsavedChanges()) || sceneUnsaved;
  const check = useLearnUi((state) => state.check);
  const waiting = useWaitingOperations((state) => state.waiting.includes('lessonCheck'));
  useEffect(() => {
    if (!perPreference) return;
    guides += 1;
    return () => {
      guides -= 1;
    };
  }, [perPreference]);

  const current = (lessonId: string): Outcome | undefined =>
    check && check.lessonId === lessonId && check.projectSession === projectSession ? check.outcome : undefined;

  const run = async (lessonId: string): Promise<void> => {
    const store = useIDEStore.getState();
    const last = useLearnUi.getState().check;
    if (last?.outcome === 'running' && last.projectSession === store.projectSession) return;
    if (!bridge || !store.isProjectOpen || (!perPreference && store.hasUnsavedChanges())) return;
    const session = store.projectSession;
    let runCompilerRunId = store.compilerRunId;
    const mine: LessonCheckState = { lessonId, projectSession: session, outcome: 'running' };
    /** False once it was cancelled, or another check took its place: what comes later is of nobody. */
    const stands = () => useLearnUi.getState().check === mine;
    useLearnUi.setState({ check: mine });
    let outcome: Outcome = { status: 'error' };
    try {
      let link = store.workspaceScenarioLink?.projectSession === session ? store.workspaceScenarioLink : await linkProjectWorkspace();
      if (perPreference) {
        // the same ask, save and link sequence as the tests (FLW-006); a refusal is the way it stopped
        const prepared = await prepareProjectTestRun(() => void run(lessonId));
        // another project may have been opened while the question was on screen: nothing runs on it
        if (prepared.ok && prepared.run.projectSession !== session) {
          link = null;
          outcome = { status: 'declined', why: 'noProject' };
        } else if (prepared.ok) link = { workspaceId: prepared.run.workspaceId, projectSession: prepared.run.projectSession };
        else {
          link = null;
          outcome = { status: 'declined', why: prepared.refusal };
        }
      }
      if (link && stands()) {
        runCompilerRunId = useIDEStore.getState().compilerRunId;
        const answer = parseLessonCheckAnswer(await bridge.lessonCheck({ workspaceId: link.workspaceId, lessonId }, mine));
        if (answer?.ok)
          outcome = {
            status: 'done',
            record: answer.record,
            ...(answer.testResult === undefined ? {} : { testResult: answer.testResult }),
          };
        else if (answer?.codes.includes('TEST_TIMEOUT')) outcome = stoppedCheck('timeout');
        else if (answer?.codes.includes('TEST_CANCELLED')) outcome = stoppedCheck('cancelled');
        else if (answer) {
          recordRefusal('lessonCheck', new Error(answer.codes.join(', ') || answer.reason)); // the codes, for Output
          outcome = {
            status: 'refused',
            reason: answer.reason,
            codes: answer.codes,
            ...(answer.fault ? { fault: answer.fault } : {}),
            ...(answer.misfit ? { misfit: answer.misfit } : {}),
          };
        } else outcome = stoppedCheck('run-failed');
      }
    } catch (error) {
      outcome = { status: 'error', code: recordRefusal('lessonCheck', error) };
    }
    if (!stands()) return;
    if (useIDEStore.getState().projectSession !== session) {
      useLearnUi.setState({ check: null });
      return;
    }
    useLearnUi.setState({ check: { ...mine, outcome } });
    const { selected } = useLearnUi.getState();
    if (perPreference && (guides === 0 || (selected !== null && selected !== lessonId))) sayWithoutGuide(outcome);
    // the answer holds only codes: the build shows each error with its place, in Problems (SHL-010)
    if (doesNotBuild(outcome)) runCommand('build.compile');
    if (typeof outcome === 'object' && outcome.status === 'done') {
      onRecord(outcome.record);
      if (useIDEStore.getState().compilerRunId === runCompilerRunId) useNotifications.getState().programBuilt();
      if (outcome.testResult !== undefined && useIDEStore.getState().compilerRunId === runCompilerRunId) {
        const scenarioPath = LESSON_INDEX.lessons.find((entry) => entry.id === lessonId)?.scenario.path ?? outcome.record.scenarioId;
        useProjectTests.getState().publishResult(outcome.testResult, {
          projectSession: session,
          compilerRunId: runCompilerRunId,
          target: { id: outcome.record.scenarioId, path: scenarioPath },
          announced: perPreference,
        });
      }
    }
  };

  const cancel = (): void => {
    const mine = useLearnUi.getState().check;
    if (mine?.outcome !== 'running') return;
    void bridge
      ?.cancel('lessonCheck', mine)
      .then((answer) => {
        // nothing to stop yet: the project is being saved or linked, and the check goes no further
        if (answer?.requested === false && useLearnUi.getState().check === mine)
          useLearnUi.setState({ check: { ...mine, outcome: stoppedCheck('cancelled') } });
      })
      .catch(() => undefined);
  };

  /** The grade of the last check of this lesson in this project, in the shape the panel already shows. */
  const gradeOf = (lessonId: string): LearnLessonGrade | undefined => {
    const outcome = current(lessonId);
    if (outcome === undefined || outcome === 'running' || outcome.status === 'declined') return undefined;
    if (outcome.status !== 'done') return { kind: doesNotBuild(outcome) ? 'not-built' : 'unavailable' };
    const { record } = outcome;
    return record.result === 'passed'
      ? { kind: 'passed', assertions: record.assertions.total }
      : { kind: 'failed', assertions: record.assertions.total, failures: record.failedAssertions };
  };

  return {
    available,
    running: (lessonId: string) => current(lessonId) === 'running',
    /** The check of another lesson runs in this project: this one cannot start until it ends. */
    otherRuns: (lessonId: string) => check?.outcome === 'running' && check.projectSession === projectSession && check.lessonId !== lessonId,
    /** Why the last check of this lesson gave no grade, when it gave none. */
    refusal: (lessonId: string) => {
      const outcome = current(lessonId);
      return typeof outcome === 'object' && outcome.status === 'refused' ? outcome : undefined;
    },
    /** Where the last check of this lesson stopped before it ran, when the preference or the project stopped it. */
    declined: (lessonId: string) => {
      const outcome = current(lessonId);
      return typeof outcome === 'object' && outcome.status === 'declined' ? outcome.why : undefined;
    },
    /** The words for a check of this lesson that gave no answer, as their key. */
    failed: (lessonId: string) => {
      const outcome = current(lessonId);
      return typeof outcome === 'object' && outcome.status === 'error' ? refusalWords(outcome.code) : undefined;
    },
    /** The check waits for a build, a test run or another operation of the project to end. */
    waiting: (lessonId: string) => waiting && current(lessonId) === 'running',
    gradeOf,
    /** The end of the last check of this lesson, whatever it gave: one object per check, so that a caller can act once on each. */
    settled: (lessonId: string) => {
      const outcome = current(lessonId);
      return typeof outcome === 'object' ? outcome : undefined;
    },
    canRun: isProjectOpen && (perPreference || !unsaved),
    unsaved,
    isProjectOpen,
    run,
    cancel,
  };
}
