/**
 * The grade of a lesson in simulation (LRN-023) and the account of a failed check (LRN-026). Pure: it takes what the
 * test engine reported and the reference scenario, and returns the record the progress store keeps.
 *
 * A record is a function of the program and of the scenario: running the same program against the same scenario gives
 * the same record, whatever the time of day, except for `time`, which the caller passes in.
 */
import type { FailedAssertion, GradeRecord, NumericExpect } from '../../shared/learnProgressModel';
import type { ScenarioExpectation, ScenarioFile } from './lessonPackage';
import { unmetSignals } from '../test-engine';
import { translate } from '../i18n/translate';

export interface ObservedAssertion {
  kind: string;
  passed: boolean;
  atMs?: number;
  /** The numeric and boolean checks the engine reports on a failed assertion. */
  checks?: ReadonlyArray<{ signal: string; expected: boolean | NumericExpect; observed?: boolean | number }>;
}
export interface TraceSample {
  atMs: number;
  outputs: Record<string, boolean>;
}

/** The address of one sample of a recorded trace in the replay resource (`zplc://runtime/snapshot/...`). */
export function snapshotUri(scenarioId: string, cursor: number, traceSha256: string): string {
  return `zplc://runtime/snapshot/${scenarioId}/${cursor}/${traceSha256}`;
}

/**
 * The failed assertions of one run. `trace` is the full trace of the scenario (one sample per tick, from 0), `traceSha256`
 * the hash of the trace evidence that holds it. An assertion carries the instant the engine found it failing, the values
 * it required, the values the trace holds then (null where the samples handed in do not hold them), and the address of
 * that sample in the trace.
 */
export function failedAssertionsOf(
  scenario: ScenarioFile,
  assertions: readonly ObservedAssertion[],
  trace: readonly TraceSample[],
  traceSha256: string,
): FailedAssertion[] {
  const result: FailedAssertion[] = [];
  assertions.forEach((assertion, index) => {
    if (assertion.passed) return;
    const expected = scenario.expectations[index]?.condition ?? {};
    const atMs = assertion.atMs ?? null;
    // The trace of a scenario has one sample per tick from 0, so a sample's index is its time over the tick. The samples
    // handed in may be a subset (a preview keeps some of them), which is why the index is computed and not searched.
    const onTimeline = atMs !== null && atMs % scenario.tickMs === 0 && atMs <= scenario.durationMs;
    const cursor = onTimeline ? atMs / scenario.tickMs : -1;
    const sample = onTimeline ? trace.find((item) => item.atMs === atMs) : undefined;
    const observed: Record<string, boolean | number | null> = {};
    for (const signal of Object.keys(expected))
      observed[signal] = sample && typeof sample.outputs[signal] === 'boolean' ? sample.outputs[signal]! : null;
    const required: Record<string, boolean | NumericExpect> = { ...expected };
    for (const check of assertion.checks ?? []) {
      if (typeof check.expected === 'boolean') continue;
      required[check.signal] = check.expected;
      observed[check.signal] = typeof check.observed === 'number' ? check.observed : null;
    }
    result.push({
      index,
      kind: assertion.kind,
      atMs,
      expected: required,
      observed,
      trace: onTimeline ? { scenarioId: scenario.id, traceSha256, cursor, atMs, uri: snapshotUri(scenario.id, cursor, traceSha256) } : null,
    });
  });
  return result;
}

type Value = boolean | number | NumericExpect;

const valueText = (value: Value | null | undefined, locale: 'en' | 'es'): string => {
  if (value === null || value === undefined) return translate(locale, 'learn.failure.unknown');
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  if (typeof value === 'number') return String(value);
  const { min, max } = value;
  if (min !== undefined && max !== undefined) return translate(locale, 'learn.grade.range.between', { min, max });
  if (min !== undefined) return translate(locale, 'learn.grade.range.atLeast', { min });
  return translate(locale, 'learn.grade.range.atMost', { max: max ?? '' });
};

const valuesText = (values: Record<string, Value | null | undefined>, locale: 'en' | 'es'): string =>
  Object.entries(values)
    .map(([signal, value]) => `${signal}${typeof value === 'object' && value !== null ? ' ' : ' = '}${valueText(value, locale)}`)
    .join(', ');

/**
 * One failed assertion as a sentence for the learner: what the lesson expected, when, and what happened. What is wrong is not always a
 * value: NEVER fails because its condition held, RISING and FALLING because no change came, UNTIL also because its end never came. The
 * value at the instant of the failure is then the expected one, so it is never set against it.
 */
export function describeFailure(failure: FailedAssertion, expectation: ScenarioExpectation | undefined, locale: 'en' | 'es'): string {
  const { expected, observed, kind, atMs } = failure;
  const say = (key: string, values: Record<string, string | number> = {}) =>
    translate(locale, `learn.failure.${key}` as Parameters<typeof translate>[1], { at: atMs ?? '', ...values });
  const wrong = unmetSignals(Object.entries(expected).map(([signal, value]) => ({ signal, expected: value, observed: observed[signal] })));
  const seen =
    Object.keys(expected).length === 1
      ? valueText(Object.values(observed)[0], locale)
      : valuesText(Object.fromEntries(wrong.map(({ signal }) => [signal, observed[signal]])), locale);
  const wanted = valuesText(expected, locale);
  if (kind === 'NEVER') return say(atMs === null ? 'NEVER.plain' : 'NEVER', { wanted });
  const from = expectation?.fromMs;
  if (expectation && from !== undefined && atMs !== null) {
    const window = { from, to: from + (expectation.withinMs ?? expectation.forMs ?? 0) };
    if (kind === 'RISING' || kind === 'FALLING') return say(kind, { ...window, signal: Object.keys(expected)[0] ?? '', seen });
    if (kind === 'UNTIL') {
      const until = valuesText(expectation.until ?? {}, locale);
      return say(wrong.length > 0 ? 'UNTIL' : 'UNTIL.open', { ...window, wanted, until, seen });
    }
    if (wrong.length > 0) {
      if (kind === 'FOR') return say('FOR', { ...window, wanted, seen });
      if (kind === 'WITHIN' || kind === 'EVENTUALLY') return say('WITHIN', { ...window, wanted, seen });
    }
  }
  if (wrong.length === 0) return say('plain', { wanted });
  if (kind === 'ALWAYS' && atMs !== null) return say('ALWAYS', { wanted, seen });
  return say(atMs === null ? 'untimed' : 'AT', { wanted, seen });
}

export interface GradeInput {
  lessonId: string;
  lessonVersion: number;
  scenario: ScenarioFile;
  scenarioSha256: string;
  programSha256: string;
  runtimeVersion: string;
  time: Date;
  assertions: readonly ObservedAssertion[];
  trace: readonly TraceSample[];
  traceSha256: string;
}

export function gradeRecordOf(input: GradeInput): GradeRecord {
  const failures = failedAssertionsOf(input.scenario, input.assertions, input.trace, input.traceSha256);
  const total = input.assertions.length;
  return {
    schemaVersion: 1,
    lessonId: input.lessonId,
    lessonVersion: input.lessonVersion,
    track: 'simulation',
    scenarioId: input.scenario.id,
    scenarioSha256: input.scenarioSha256,
    programSha256: input.programSha256,
    runtimeVersion: input.runtimeVersion,
    time: input.time.toISOString(),
    result: failures.length === 0 && total > 0 ? 'passed' : 'failed',
    assertions: { total, passed: total - input.assertions.filter((assertion) => !assertion.passed).length },
    failedAssertions: failures,
  };
}
