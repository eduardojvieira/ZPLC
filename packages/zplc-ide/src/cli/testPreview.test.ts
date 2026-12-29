// The evidence table of a run keeps 24 samples; a lesson sends the learner to the ones where an output changes (review 4, CS-07).
import { describe, expect, it } from 'bun:test';

import { testPreview } from './testPreview';

/** A passed run of `length` scans of 10 ms whose only output changes at the given times. */
const shownTimes = (
  length: number,
  changesAt: readonly number[],
  checkedAt: readonly number[] = [],
  namedAt: readonly number[] = [],
  failedAt: readonly number[] = [],
) => {
  const trace = Array.from({ length }, (_, scan) => ({
    atMs: scan * 10,
    outputs: { 'P.Lamp': changesAt.filter((at) => at <= scan * 10).length % 2 === 1 },
  }));
  const run = {
    id: 'P',
    path: 'tests/p.scenario.json',
    passed: true,
    trace,
    assertions: [
      ...checkedAt.map((atMs) => ({ kind: 'AT' as const, passed: true, atMs })),
      ...failedAt.map((atMs) => ({ kind: 'AT' as const, passed: false, atMs })),
    ],
    namedTimes: namedAt,
  };
  return testPreview([run], '0'.repeat(64)).scenarios[0]!.samples.map((sample) => sample.atMs);
};

describe('the samples of the evidence table', () => {
  it('keeps every sample where an output changes', () => {
    const changes = [70, 80, 370, 420, 810];
    const shown = shownTimes(200, changes);
    expect(shown).toHaveLength(24);
    for (const at of [0, ...changes, 1990]) expect(shown).toContain(at);
  });

  it('keeps the instants that the scenario checks, after the changes', () => {
    const shown = shownTimes(200, [70, 80], [450, 1230]);
    expect(shown).toHaveLength(24);
    for (const at of [70, 80, 450, 1230]) expect(shown).toContain(at);
  });

  it('keeps the instants the lesson text names even when the output changes do not fit', () => {
    const shown = shownTimes(
      200,
      Array.from({ length: 60 }, (_, n) => (n + 1) * 10),
      [],
      [500, 900],
    );
    expect(shown).toHaveLength(24);
    for (const at of [500, 900]) expect(shown).toContain(at);
  });

  it('keeps the instants the lesson text names even when the failures do not fit', () => {
    const failed = Array.from({ length: 40 }, (_, n) => (n + 1) * 100);
    const named = [550, 950];
    const shown = shownTimes(500, [], [], named, failed);
    expect(shown).toHaveLength(24);
    for (const at of named) expect(shown).toContain(at);
  });

  it('spaces the samples evenly when the changes do not fit', () => {
    const even = shownTimes(200, []);
    expect(
      shownTimes(
        200,
        Array.from({ length: 60 }, (_, n) => (n + 1) * 10),
      ),
    ).toEqual(even);
  });
});
