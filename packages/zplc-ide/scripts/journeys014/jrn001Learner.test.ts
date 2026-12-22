import { describe, expect, test } from 'bun:test';

import { NotPossible, type App } from '../journeyApp';
import { step } from './jrn001Learner';

describe('a step of golden journey 1 that does not finish', () => {
  const failing = (error: Error, number = 14) =>
    step({} as App, number, 'the plant', () => Promise.reject(error)).then(
      () => undefined,
      (reason: Error) => reason,
    );

  test('names its number and what it was', async () => {
    const reason = await failing(new Error('nothing drew'));
    expect(reason).not.toBeInstanceOf(NotPossible);
    expect(reason?.message).toBe('Step 14: the plant: nothing drew');
  });

  test('stays not possible, so a window without WebGL 2 is listed as not measured and not as a failure', async () => {
    const reason = await failing(new NotPossible('no WebGL 2'));
    expect(reason).toBeInstanceOf(NotPossible);
    expect(reason?.message).toBe('Step 14: the plant: no WebGL 2');
  });

  test('is a failure before step 14, whatever it says: only the plant is excused where there is no WebGL 2', async () => {
    expect(await failing(new NotPossible('no window'), 13)).not.toBeInstanceOf(NotPossible);
  });
});
