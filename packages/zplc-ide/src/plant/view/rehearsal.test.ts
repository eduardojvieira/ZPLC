import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BodyPose, PartView, PlantSceneFile } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { randomDrive } from './randomDrive.fixtures';
import { rehearse } from './rehearsal';

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const load = (id: string) => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
const place = ({ id, p }: BodyPose) => [id, ...p.map((v) => Math.round(v * 1e5) / 1e5)];
const pose = ({ id, part, pose: p }: PartView) => [id, part, ...[...p.p, ...p.q, ...p.size].map((v) => Math.round(v * 1e5) / 1e5 + 0)];

describe('PL-11 a scene before it runs', () => {
  it('is, from its file alone, what the plant core publishes at the start, in the 21 scenes', async () => {
    expect(IDS.length).toBe(21);
    for (const id of IDS) {
      const scene = load(id);
      const core = await createPlantCore(scene);
      try {
        const { parts, items } = core.snapshot();
        const rest = rehearse(scene)!;
        expect([id, rest.parts.map(pose)]).toEqual([id, parts.map(pose)]);
        expect([id, rest.parts.map((view) => view.state)]).toEqual([id, parts.map((view) => view.state)]);
        expect([id, rest.items.map(place)]).toEqual([id, items.map(place)]);
      } finally {
        core.dispose();
      }
    }
  }, 60_000);

  it('knows every place a machine goes: a run at random finds no part away from its strokes', async () => {
    const away: string[] = [];
    let moved = 0;
    for (const id of IDS) {
      const scene = load(id);
      const { parts, strokes } = rehearse(scene)!;
      const places = new Map(parts.map((view) => [view.id, [view, ...strokes.filter((other) => other.id === view.id)]]));
      const core = await createPlantCore(scene);
      try {
        const goods = new Set(core.snapshot().items.map((item) => item.id));
        const drive = randomDrive(core, 0x5eed);
        for (let second = 0; second < 40; second++) {
          drive();
          core.advance(1000);
          for (const view of core.snapshot().parts) {
            if (goods.has(view.id)) continue; // goods go where they are taken
            const known = places.get(view.id)!;
            if (known.length > 1) moved++;
            // Along each axis of the world: a carriage goes along two of them at once, and its strokes are known one by one.
            const far = [0, 1, 2].map((i) => Math.min(...known.map((at) => Math.abs(at.pose.p[i]! - view.pose.p[i]!))));
            if (Math.max(...far) > 0.06) away.push(`${id} ${view.id} ${far.map((v) => v.toFixed(2)).join(' ')}`);
          }
        }
      } finally {
        core.dispose();
      }
    }
    expect([...new Set(away.map((line) => line.split(' ').slice(0, 2).join(' ')))]).toEqual([]);
    expect(moved).toBeGreaterThan(1000);
  }, 120_000);

  it('knows the tallest item that the belts may carry, also when an emitter draws its height at random', () => {
    const goods = (id: string) => rehearse(load(id))!.goods;
    // Three heights at random, one chosen, the height of a workpiece, and a tank with no item at all.
    expect(['height-sorting-chain', 'belt-to-belt-transfer', 'colour-separation', 'tank-level-control'].map(goods)).toEqual([
      0.4, 0.2, 0.1, 0,
    ]);
    expect(goods('latch-two-sensors')).toBe(0.3); // no emitter: the box that is in the scene from the start
  });

  it('knows where a crate is while it is filled: on the lift that holds it up, in the one scene that has crates', () => {
    const crates = IDS.flatMap((id) =>
      rehearse(load(id))!.crates.map(({ id: crate, p, size }) => ({ scene: id, crate, x: p[0], z: p[2], size })),
    );
    expect(crates).toEqual([{ scene: 'lift-stacking', crate: 'lift-crate', x: 0, z: 0, size: [0.8, 0.25, 0.6] }]);
    const [crate] = rehearse(load('lift-stacking'))!.crates;
    expect(Math.abs(crate!.p[1] - (0.5 + 0.6 + 0.125))).toBeLessThan(0.06); // its floor on the platform at level 2, to one step of a stroke
  });

  it('takes no longer than a scene may take to open', () => {
    for (const id of IDS) rehearse(load(id)); // warm
    const from = performance.now();
    for (const id of IDS) rehearse(load(id));
    expect((performance.now() - from) / IDS.length).toBeLessThan(150);
  }, 60_000);
});
