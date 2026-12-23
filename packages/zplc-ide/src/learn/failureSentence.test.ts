import { describe, expect, it } from 'bun:test';

import type { DebugMap } from '../compiler';
import { SCENARIO_KINDS, compileScenario, runScenario, type ScenarioRuntimePort } from '../test-engine';
import { describeFailure, failedAssertionsOf } from './gradeRecord';
import type { ScenarioFile } from './lessonPackage';

// The sentence of a failed check never says that what was expected is what was observed (ST-03 of the review of 2026-12-22): every kind
// the engine has is run and failed here, and the sentence is written from what the engine reports.
const bit = (addr: number, region: string) => ({ addr, bitOffset: 0, type: 'BOOL', region, size: 1 });
const outputs = Array.from({ length: 10 }, (_, index) => `Out${index}`);
const map = {
  version: '1.0.0',
  programName: 'P',
  compilerVersion: 'test',
  generatedAt: '',
  memoryLayout: { ipiBase: 0, ipiSize: 1, opiBase: 0x1000, opiSize: 11, workBase: 0x2000, workSize: 1, retainBase: 0x3000, retainSize: 1 },
  pou: {
    P: {
      type: 'PROGRAM',
      sourceMap: [],
      breakpoints: [],
      vars: {
        Stop: bit(0, 'IPI'),
        Lamp: bit(0x1000, 'OPI'),
        ...Object.fromEntries(outputs.map((name, index) => [name, bit(0x1001 + index, 'OPI')])),
      },
    },
  },
} as unknown as DebugMap;

/** Lamp is ON from `on` to `off`; Out9 follows it, and the other outputs stay OFF. */
const runtime = (on: number, off: number): ScenarioRuntimePort => {
  let now = 0;
  return {
    loadProgram: async () => undefined,
    reset: async () => undefined,
    hasForces: async () => false,
    setInput: async () => undefined,
    step: async (atMs) => {
      now = atMs;
    },
    readOutput: async (address) => (address === 0x1000 || address === 0x100a) && now >= on && now < off,
  };
};

type Expectation = ScenarioFile['expectations'][number];
async function fail(expectation: Expectation, [on, off]: [number, number], events: unknown[] = []) {
  const scenario = {
    schemaVersion: 1,
    id: 's',
    tickMs: 10,
    durationMs: 100,
    events,
    expectations: [expectation],
  } as unknown as ScenarioFile;
  const run = await runScenario(compileScenario(scenario, map), new Uint8Array([1]), runtime(on, off));
  expect(run.passed).toBe(false);
  const [failure] = failedAssertionsOf(scenario, run.assertions, run.trace, 'a'.repeat(64));
  return { checks: run.assertions[0]!.checks!, say: (locale: 'en' | 'es') => describeFailure(failure!, expectation, locale) };
}

const lamp = { 'P.Lamp': true };
const never = [500, 500] as [number, number];
const cases: Array<[name: string, Expectation, lampOn: [number, number], en: string, es: string]> = [
  [
    'AT',
    { kind: 'AT', atMs: 50, condition: lamp },
    never,
    'At 50 ms: expected P.Lamp = ON; it was OFF.',
    'A los 50 ms: se esperaba P.Lamp = ON; el valor era OFF.',
  ],
  [
    'FOR',
    { kind: 'FOR', fromMs: 20, forMs: 40, condition: lamp },
    [0, 40],
    'From 20 to 60 ms: expected P.Lamp = ON all the time; at 40 ms it was OFF.',
    'De 20 a 60 ms: se esperaba P.Lamp = ON todo el tiempo; a los 40 ms el valor era OFF.',
  ],
  [
    'WITHIN',
    { kind: 'WITHIN', fromMs: 20, withinMs: 40, condition: lamp },
    never,
    'Between 20 and 60 ms: expected P.Lamp = ON at least once, and it never happened; at 60 ms it was OFF.',
    'Entre 20 y 60 ms: se esperaba P.Lamp = ON al menos una vez y no ocurrió; a los 60 ms el valor era OFF.',
  ],
  [
    'EVENTUALLY',
    { kind: 'EVENTUALLY', fromMs: 20, withinMs: 40, condition: lamp },
    never,
    'Between 20 and 60 ms: expected P.Lamp = ON at least once, and it never happened; at 60 ms it was OFF.',
    'Entre 20 y 60 ms: se esperaba P.Lamp = ON al menos una vez y no ocurrió; a los 60 ms el valor era OFF.',
  ],
  [
    'ALWAYS',
    { kind: 'ALWAYS', condition: lamp },
    [0, 40],
    'At every moment: expected P.Lamp = ON; at 40 ms it was OFF.',
    'En todo momento: se esperaba P.Lamp = ON; a los 40 ms el valor era OFF.',
  ],
  [
    'NEVER',
    { kind: 'NEVER', condition: lamp },
    [40, 60],
    'This must never happen: P.Lamp = ON. It happened at 40 ms.',
    'Esto nunca debe ocurrir: P.Lamp = ON. Ocurrió a los 40 ms.',
  ],
  [
    'UNTIL',
    { kind: 'UNTIL', fromMs: 0, condition: lamp, until: { 'P.Stop': true } },
    [0, 200],
    'From 0 ms: expected P.Lamp = ON until P.Stop = ON, but P.Stop = ON never happened.',
    'Desde los 0 ms: se esperaba P.Lamp = ON hasta P.Stop = ON, pero P.Stop = ON nunca ocurrió.',
  ],
  [
    'RISING',
    { kind: 'RISING', fromMs: 20, withinMs: 40, condition: lamp },
    [0, 200],
    'Between 20 and 60 ms: P.Lamp never changed from OFF to ON; at 60 ms it was ON.',
    'Entre 20 y 60 ms: P.Lamp no cambió de OFF a ON; a los 60 ms el valor era ON.',
  ],
  [
    'FALLING',
    { kind: 'FALLING', fromMs: 20, withinMs: 40, condition: { 'P.Lamp': false } },
    never,
    'Between 20 and 60 ms: P.Lamp never changed from ON to OFF; at 60 ms it was OFF.',
    'Entre 20 y 60 ms: P.Lamp no cambió de ON a OFF; a los 60 ms el valor era OFF.',
  ],
];

describe('the sentence of a failed check', () => {
  it('has a case for every kind the engine accepts', () => {
    expect(cases.map(([kind]) => kind).sort()).toEqual([...SCENARIO_KINDS].sort());
  });

  for (const [kind, expectation, on, en, es] of cases)
    it(`${kind} says what failed, in both languages`, async () => {
      const { say } = await fail(expectation, on);
      expect(say('en')).toBe(en);
      expect(say('es')).toBe(es);
    });

  it('UNTIL that broke before its end gives the value it had', async () => {
    const expectation = { kind: 'UNTIL', fromMs: 0, condition: lamp, until: { 'P.Stop': true } };
    const { say } = await fail(expectation, [0, 40], [{ atMs: 80, set: { 'P.Stop': true } }]);
    expect(say('en')).toBe('From 0 ms until P.Stop = ON: expected P.Lamp = ON; at 40 ms it was OFF.');
  });

  it('of several signals it names as observed only those that were not as expected', async () => {
    const { say } = await fail({ kind: 'AT', atMs: 50, condition: { 'P.Lamp': true, 'P.Out0': true } }, [0, 200]);
    expect(say('en')).toBe('At 50 ms: expected P.Lamp = ON, P.Out0 = ON; it was P.Out0 = OFF.');
  });

  it('the engine reports the signal that failed even when eight others come first', async () => {
    const condition = Object.fromEntries(outputs.map((name) => [`P.${name}`, false]));
    const { checks } = await fail({ kind: 'AT', atMs: 50, condition }, [0, 200]);
    expect(checks).toHaveLength(8);
    expect(checks).toContainEqual({ signal: 'P.Out9', expected: false, observed: true });
  });
});
