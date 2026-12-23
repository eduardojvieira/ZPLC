import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantSceneFile } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { MOVES } from './layout';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');

describe('PL-07 the parts that move while a scene runs', () => {
  it('are known as such in the 21 scenes: any other part that moves makes the view look at the whole scene again', async () => {
    const unknown = new Set<string>();
    const moving = new Set<string>();
    for (const id of readdirSync(SCENES)) {
      const core = await createPlantCore(JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile);
      try {
        const at = () => {
          const { parts, items } = core.snapshot();
          const goods = new Set(items.map((item) => item.id)); // a part that is an item too is drawn as the item
          const machines = parts.filter((view) => !goods.has(view.id));
          return new Map(machines.map((view) => [view.id, { part: view.part, pose: JSON.stringify(view.pose) }]));
        };
        const commands = core.signals.filter((signal) => signal.direction === 'command');
        const drive = (on: (name: string, k: number) => boolean) =>
          core.apply(
            Object.fromEntries(
              commands.map((s, k) => [s.name, s.type === 'BOOL' ? on(s.name, k) : on(s.name, k) ? (s.range?.max ?? 1) : 0]),
            ),
          );
        let before = at();
        // All on; then every other one, so that two opposite commands of an axis do not hold it; then the others.
        for (const on of [() => true, (_: string, k: number) => k % 2 === 0, (_: string, k: number) => k % 2 === 1])
          for (let step = 0; step < 4; step++) {
            if (step === 0) drive(on);
            core.advance(500);
            const now = at();
            for (const [part, { part: kind, pose }] of now)
              if (before.get(part)?.pose !== pose) (MOVES.test(kind) ? moving : unknown).add(kind);
            before = now;
          }
      } finally {
        core.dispose();
      }
    }
    expect([...unknown].sort()).toEqual([]);
    expect(moving.size).toBeGreaterThan(5); // the run does move them
  }, 60_000);
});
