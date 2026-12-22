import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PlantSceneFile } from '../../src/plant/contracts';
import { createPlantCore } from '../../src/plant/core/plantCore';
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

describe('SR-03 a frame of colour-separation with a red and a blue item', () => {
  const sorter = async () => {
    const file = join(import.meta.dir, '../../plant-scenes/colour-separation/scene.json');
    const core = await createPlantCore(JSON.parse(readFileSync(file, 'utf8')) as PlantSceneFile);
    const stage = {
      core,
      run: async (ms: number, step: number) => {
        for (let t = 0; t < ms; t += step) core.advance(step);
      },
    };
    return { core, stage: stage as unknown as Stage };
  };

  it('leaves a red and a blue item on the belts, the same ones every run', async () => {
    const seen: string[] = [];
    for (let run = 0; run < 2; run++) {
      const { core, stage } = await sorter();
      try {
        await STATES['red-and-blue']!(stage);
        const items = core.snapshot().items;
        expect([...new Set(items.map((i) => i.colour))].sort()).toEqual(['blue', 'red']);
        // past the emitter at x = -2.3, short of the end of the outfeed at x = 1.85, and on the line, not fallen off it
        for (const { p } of items) {
          expect(p[0]).toBeGreaterThan(-2);
          expect(p[0]).toBeLessThan(1.85);
          expect(p[1]).toBeGreaterThan(0.5);
        }
        seen.push(JSON.stringify(items.map((i) => [i.colour, i.p])));
      } finally {
        core.dispose();
      }
    }
    expect(seen[1]).toBe(seen[0]!);
  });

  it('fails loudly when both colours never appear', async () => {
    let ran = 0;
    const stage = {
      core: { apply: () => undefined, snapshot: () => ({ items: [{ colour: 'red' }] }) },
      run: async (ms: number) => void (ran += ms),
    };
    await expect(STATES['red-and-blue']!(stage as unknown as Stage)).rejects.toThrow(/no red and blue item/);
    expect(ran).toBeLessThanOrEqual(30_000);
  });
});
