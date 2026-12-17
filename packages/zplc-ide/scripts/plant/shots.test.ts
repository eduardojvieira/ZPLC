import { describe, expect, it } from 'bun:test';

import { STATES } from './shots';
import type { Stage } from './stage';

/** A stage of the commands of a scene with one stack light: what a state applies, and nothing drawn. */
function stub() {
  const applied: Array<Record<string, boolean | number>> = [];
  const signals = ['StackLight1.red', 'StackLight1.amber', 'StackLight1.green', 'Belt1.run'].map((name) => ({
    name,
    direction: 'command',
    type: 'BOOL',
  }));
  const stage = {
    core: { signals, apply: (values: Record<string, boolean | number>) => applied.push(values) },
    run: async () => undefined,
  };
  return { stage: stage as unknown as Stage, applied };
}

describe('XR-21 the stack light lit, one lamp at a time', () => {
  it.each(['red', 'amber', 'green'])('lamp-%s lights that lamp of every stack light and no other', async (colour) => {
    const { stage, applied } = stub();
    await STATES[`lamp-${colour}`]!(stage);
    expect(Object.assign({}, ...applied)).toEqual({ [`StackLight1.${colour}`]: true });
  });
});
