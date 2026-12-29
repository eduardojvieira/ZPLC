/**
 * Bounded preview of completed test scenarios for the IDE and CLI (IDE-031, TST-003).
 * Shared by `toolApi.ts` and `lessonCheck.ts` so both produce identical preview shapes.
 */
import type { ScenarioAssertionResult, ScenarioKind, ScenarioRunResult } from '../test-engine';

export interface TestRunPreview {
  schemaVersion: 1;
  backend: 'native-posix';
  mode: 'logical-cyclic-task-set-scan';
  traceEvidenceSha256: string;
  totalScenarioCount: number;
  scenarios: Array<{
    id: string;
    path: string;
    passed: boolean;
    totalSamples: number;
    totalSignals: number;
    totalAssertions: number;
    truncated: boolean;
    assertions: Array<{ kind: ScenarioKind; passed: boolean; atMs?: number; index?: number; checks?: ScenarioAssertionResult['checks'] }>;
    samples: Array<{
      atMs: number;
      outputs: Record<string, boolean>;
      plant?:
        | { kind: 'motor-v1'; atSpeedInput: boolean; speedPermilleAfterTick: number }
        | {
            kind: 'conveyor-v1';
            seed: 0;
            partAtClassifierInput: boolean;
            metalDetectedInput: boolean;
            partAtDiverterInput: boolean;
            jamDetectedInput: boolean;
            classifiedCountAfterTick: number;
          }
        | { kind: 'tank-v1'; levelLowInput: boolean; levelHighInput: boolean; levelPermilleAfterTick: number }
        | { kind: 'pedestrian-v1'; requestInput: boolean; phaseAfterTick: 'approaching' | 'waiting' | 'crossing' | 'cleared' };
    }>;
  }>;
}

const SAMPLE_CAP = 24;

function selectIndexes(length: number, cap: number, required: number[] = []): number[] {
  if (length <= cap) return Array.from({ length }, (_, index) => index);
  const selected = new Set([0, length - 1]);
  for (const index of required) if (selected.size < cap && index > 0 && index < length - 1) selected.add(index);
  for (let slot = 1; selected.size < cap && slot < cap; slot += 1) selected.add(Math.floor((slot * (length - 1)) / (cap - 1)));
  for (let index = 0; selected.size < cap && index < length; index += 1) selected.add(index);
  return [...selected].sort((left, right) => left - right);
}

function previewScenario(scenario: {
  id: string;
  path: string;
  passed: boolean;
  trace: ScenarioRunResult['trace'];
  assertions: ScenarioRunResult['assertions'];
  namedTimes?: readonly number[];
}) {
  const signals = [...new Set(scenario.trace.flatMap((sample) => Object.keys(sample.outputs)))].sort();
  const selectedSignals = signals.slice(0, 8);
  const assertionIndexes = selectIndexes(
    scenario.assertions.length,
    32,
    scenario.assertions.flatMap((assertion, index) => (assertion.passed ? [] : [index])),
  );
  const assertions = assertionIndexes
    .map((index) => scenario.assertions[index]!)
    .map(({ kind, passed, atMs, index, checks }) => ({
      kind,
      passed,
      ...(atMs === undefined ? {} : { atMs }),
      ...(index === undefined || !checks ? {} : { index, checks }),
    }));
  const failureTimes = scenario.assertions.flatMap((assertion) =>
    !assertion.passed && assertion.atMs !== undefined ? [scenario.trace.findIndex((sample) => sample.atMs === assertion.atMs)] : [],
  );
  const changes = scenario.trace.flatMap(({ outputs }, index) =>
    index > 0 && selectedSignals.some((signal) => outputs[signal] !== scenario.trace[index - 1]!.outputs[signal]) ? [index] : [],
  );
  const judged = scenario.assertions.flatMap(({ kind, atMs }) =>
    kind === 'AT' && atMs !== undefined ? [scenario.trace.findIndex((sample) => sample.atMs === atMs)] : [],
  );
  const named = (scenario.namedTimes ?? []).flatMap((atMs) => {
    const index = scenario.trace.findIndex((sample) => sample.atMs === atMs);
    return index < 0 ? [] : [index];
  });
  // The evidence contract allows 24 samples, so the table always keeps the instants the lesson text sends the learner to.
  // It then keeps the failures when they fit, and the instants the scenario names and where the outputs change when the
  // whole group fits beside the two ends; even spacing shows more of the run when a group does not fit.
  const required = [named, failureTimes, judged, changes].reduce((kept, group) => {
    const wider = [...new Set([...kept, ...group])];
    if (group === named || group === failureTimes) return wider;
    return wider.length <= SAMPLE_CAP - 2 ? wider : kept;
  }, []);
  const sampleIndexes = selectIndexes(scenario.trace.length, SAMPLE_CAP, required);
  const samples = sampleIndexes
    .map((index) => scenario.trace[index]!)
    .map((sample) => {
      if (selectedSignals.some((signal) => typeof sample.outputs[signal] !== 'boolean')) throw new Error('Scenario trace is incomplete');
      return {
        atMs: sample.atMs,
        outputs: Object.fromEntries(selectedSignals.map((signal) => [signal, sample.outputs[signal]!])),
        ...(sample.plant ? { plant: sample.plant } : {}),
      };
    });
  return {
    id: scenario.id,
    path: scenario.path,
    passed: scenario.passed,
    totalSamples: scenario.trace.length,
    totalSignals: signals.length,
    totalAssertions: scenario.assertions.length,
    truncated:
      signals.length > selectedSignals.length || scenario.assertions.length > assertions.length || scenario.trace.length > samples.length,
    assertions,
    samples,
  };
}

/** Builds the bounded preview of up to 8 scenarios (failed first) for TestRunResult. */
export function testPreview(
  completed: Array<{
    id: string;
    path: string;
    passed: boolean;
    trace: ScenarioRunResult['trace'];
    assertions: ScenarioRunResult['assertions'];
    namedTimes?: readonly number[];
  }>,
  traceEvidenceSha256: string,
): TestRunPreview {
  const selected = [...completed.filter((scenario) => !scenario.passed), ...completed.filter((scenario) => scenario.passed)].slice(0, 8);
  const scenarios = completed.filter((scenario) => selected.includes(scenario)).map(previewScenario);
  return {
    schemaVersion: 1,
    backend: 'native-posix',
    mode: 'logical-cyclic-task-set-scan',
    traceEvidenceSha256,
    totalScenarioCount: completed.length,
    scenarios,
  };
}
