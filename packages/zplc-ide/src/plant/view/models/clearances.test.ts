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
import { contextOf, partModel, planScene, rotate } from './index';
import { OPERATOR } from './operator';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
/** What the second look added, and to which parts so far. */
const ADDED = /^(motor|drive|chain|cable|plug|guide|gate|tag|gland|conduit|station|stand|cylinder|valve|hose|supply|lever)/;
/** A sensor turns its plate to who opens the scene (PL-20), from one end of its belts or the other: both ways count. */
const EYES = [
  [1, 0, -1],
  [-1, 0, 1],
] as const;
const MACHINES: ReadonlySet<string> = new Set([
  ...[
    'belt',
    'sensor',
    'emitter',
    'stop-blade',
    'pusher',
    'diverter-arm',
    'chain-transfer',
    'turntable',
    'light-array',
    'scale',
    'vision-sensor',
  ],
  ...Object.keys(OPERATOR),
]);
/** What holds a stop, a pusher or an arm is new too. */
const HOLDS: Readonly<Record<string, RegExp>> = { 'stop-blade': /^bracket/, pusher: /^(leg|foot)/, 'diverter-arm': /^(leg|foot|column)/ };
/** Pieces may touch, and a bracket may bite a little into what it is bolted to. */
const TOUCH = 0.006;

interface Seen extends Solid {
  from?: number;
}
/** Two sensors as they are for one who looks from here, and for one who looks from there: they are never both so. */
const apart = (a: Seen, b: Seen): boolean => a.from !== undefined && b.from !== undefined && a.from !== b.from;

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
          const all = (view.part === 'sensor' ? EYES : EYES.slice(0, 1)).flatMap((eye, k) =>
            solidsOf(
              view,
              partModel(view, { ...contextOf(view, rest.parts), eye, scenePart: scene.parts.find((p) => p.id === view.id) }) ?? [],
            ).map((solid) => ({
              ...solid,
              from: view.part === 'sensor' ? k : undefined,
            })),
          );
          if (all.some((solid) => solid.slot === 'motor-gearbox')) driven.add(view.id);
          // Light and paint are not bodies; a name plate is one.
          return (
            all
              .filter((solid) => solid.slot.startsWith('tag') || !LIGHT.test(solid.slot))
              // A name plate is thinner than what may touch: with some room round it, one that lies on another is found.
              .map((solid) => (/^tag-(side|front|back|up|down)$/.test(solid.slot) ? grown(solid, 0.005) : solid))
              .map((solid) => ({
                ...solid,
                added: ADDED.test(solid.slot) ? MACHINES.has(view.part) : HOLDS[view.part]?.test(solid.slot) === true,
              }))
          );
        });
        // An item may be turned on its way: only the middle of it, which no turn takes away, is counted.
        // A program at random drops goods where they fall, which no layout can know.
        const goods = (withGoods ? items : []).map(({ id: item, p, size }): Seen => {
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
            const depth = other.part === added.part || apart(added, other) ? 0 : depthOf(added, other);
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

describe('PL-10 a cable that comes down to the floor', () => {
  it('ends in a floor box, in every scene: none is cut off on the bare floor', async () => {
    const wrong: string[] = [];
    let boxes = 0;
    for (const id of readdirSync(SCENES).sort()) {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const { parts, strokes } = rehearse(scene)!;
      planScene(parts, strokes);
      for (const view of parts) {
        const pieces = partModel(view, contextOf(view, parts)) ?? [];
        for (const { slot, shape, at, q } of pieces) {
          if (shape.kind !== 'tube') continue;
          const end = rotate(q ?? [0, 0, 0, 1], shape.points.at(-1)!).map((v, i) => v + at[i]!) as [number, number, number];
          if (end[1] + view.pose.p[1] > 0.03) continue;
          const lid = pieces.find((piece) => piece.slot === `${slot}-box`);
          const half = lid?.shape.kind === 'box' ? lid.shape.size.map((v) => v / 2) : [0, 0, 0];
          if (lid && end.every((v, i) => Math.abs(v - lid.at[i]!) < half[i]!)) boxes += 1;
          else wrong.push(`${id}: ${view.name}.${slot}`);
          if (lid) expect(lid.at[1] - half[1]! + view.pose.p[1]).toBeCloseTo(0, 6);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(boxes).toBeGreaterThan(30);
  }, 60_000);
});
