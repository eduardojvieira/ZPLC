/**
 * PL-11 on what the second look adds to a belt, a sensor, an emitter and an operator control (motors, cables, guides, gates, name
 * plates): in the shipped scenes it stands clear of the other machines and of the items, at rest and while the scene runs.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantSceneFile } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { LIGHT } from '../opening';
import { depthOf, grown, solidsOf, type Solid } from './clearance';
import { randomDrive } from '../randomDrive.fixtures';
import { rehearse } from '../rehearsal';
import { contextOf, partModel, planScene } from './index';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
/** What the second look added, and to which parts so far. */
const ADDED = /^(motor|drive|chain|cable|plug|guide|gate|tag|gland|conduit)/;
const MACHINES: ReadonlySet<string> = new Set(['belt', 'sensor', 'emitter', 'push-button']);
/** Pieces may touch, and a bracket may bite a little into what it is bolted to. */
const TOUCH = 0.006;

describe('PL-11 nothing passes through anything else', () => {
  for (const id of readdirSync(SCENES).sort())
    it(`${id}: motors, cables, guides, gates and plates are clear of the other machines and of the items`, async () => {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const core = await createPlantCore(scene);
      const found = new Map<string, number>();
      const driven = new Set<string>();
      const rest = rehearse(scene)!; // as the view does when it opens
      planScene(rest.parts, rest.strokes);
      const look = (withGoods = true): void => {
        const { parts, items } = core.snapshot();
        const solids = parts.flatMap((view) => {
          const all = solidsOf(view, partModel(view, contextOf(view, rest.parts)) ?? []);
          if (all.some((solid) => solid.slot === 'motor-gearbox')) driven.add(view.id);
          // Light and paint are not bodies; a name plate is one.
          return (
            all
              .filter((solid) => solid.slot.startsWith('tag') || !LIGHT.test(solid.slot))
              // A name plate is thinner than what may touch: with some room round it, one that lies on another is found.
              .map((solid) => (/^tag-(side|front|back|up|down)$/.test(solid.slot) ? grown(solid, 0.005) : solid))
              .map((solid) => ({ ...solid, added: MACHINES.has(view.part) && ADDED.test(solid.slot) }))
          );
        });
        // An item may be turned on its way: only the middle of it, which no turn takes away, is counted.
        // A program at random drops goods where they fall, which no layout can know.
        const goods = (withGoods ? items : []).map(({ id: item, p, size }): Solid => {
          const reach = Math.min(size[0], size[2]) / 2;
          return {
            part: item,
            slot: 'item',
            min: [p[0] - reach, p[1] - size[1] / 2, p[2] - reach],
            max: [p[0] + reach, p[1] + size[1] / 2, p[2] + reach],
          };
        });
        for (const added of solids.filter((solid) => solid.added))
          for (const other of [...solids, ...goods]) {
            const depth = other.part === added.part ? 0 : depthOf(added, other);
            if (depth <= TOUCH) continue;
            const key = `${added.part}.${added.slot} in ${other.slot === 'item' ? 'an item' : `${other.part}.${other.slot}`}`;
            found.set(key, Math.max(found.get(key) ?? 0, Math.round(depth * 1000)));
          }
      };
      try {
        look();
        const commands = core.signals.filter((signal) => signal.direction === 'command' && signal.type === 'BOOL');
        core.apply(Object.fromEntries(commands.map((signal) => [signal.name, true])));
        for (let second = 0; second < 8; second++) {
          core.advance(1000);
          look();
        }
        const drive = randomDrive(core, 0xc1ea);
        for (let second = 0; second < 20; second++) {
          drive();
          for (let half = 0; half < 2; half++) {
            core.advance(500);
            look(false);
          }
        }
      } finally {
        core.dispose();
      }
      expect(Object.fromEntries(found)).toEqual({});
      // Clear, and still a machine: a belt that is high enough over the floor has its motor.
      const high = scene.parts.filter((part) => part.part === 'belt' && part.position[1] >= 0.45).map((part) => part.id);
      expect(high.filter((belt) => !driven.has(belt))).toEqual([]);
    });
});
