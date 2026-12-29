/**
 * PL-11 on what the second look adds to a belt, a sensor, an emitter and an operator control (motors, cables, guides, gates, name
 * plates): in the shipped scenes it stands clear of the other machines and of the items, at rest and while the scene runs.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BodyPose, PlantSceneFile, Vec3 } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { LIGHT } from '../opening';
import arrivals from './arrivals.fixtures.json';
import { depthOf, grown, solidsOf, type Solid } from './clearance';
import { binPlace } from './flow';
import { randomDrive } from '../randomDrive.fixtures';
import { rehearse } from '../rehearsal';
import { contextOf, partModel, planScene, rotate } from './index';
import { OPERATOR } from './operator';

/** What the reference program of each scene with a bin tells the plant and when, but for its lights: the goods come as they do there. */
const ARRIVALS = arrivals as unknown as Readonly<Record<string, { endMs: number; log: ReadonlyArray<readonly unknown[]> }>>;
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

/** How deep an item, the turned box that it is, goes into a box along the axes of the world: the least way out; 0 when they are apart. */
function biteOf({ p, q, size }: BodyPose, { min, max }: Solid): number {
  const world: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const own = world.map((axis) => rotate(q, axis));
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let least = Infinity;
  for (const axis of [...world, ...own, ...world.flatMap((a) => own.map((b) => cross(a, b)))]) {
    const long = Math.hypot(...axis);
    if (long < 1e-6) continue;
    const half = size.reduce((sum, v, i) => sum + (v / 2) * Math.abs(dot(own[i]!, axis)), 0);
    const room = min.reduce((sum, v, i) => sum + ((max[i]! - v) / 2) * Math.abs(axis[i]!), 0);
    const apart = min.reduce((sum, v, i) => sum + ((v + max[i]!) / 2 - p[i]!) * axis[i]!, 0);
    least = Math.min(least, (half + room - Math.abs(apart)) / long);
    if (least <= 0) return 0;
  }
  return least;
}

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

describe('PL-11 the strokes that a scene is planned with', () => {
  // The plan has the views of a stroke and not the settings of the scene: a pusher of 1 m had its legs walk 0.4 m with its plate, and no
  // name found a free place where they went.
  it('leave what is bolted down where it stands', () => {
    const wrong = new Set<string>();
    let looked = 0;
    for (const id of readdirSync(SCENES).sort()) {
      const { parts, strokes } = rehearse(JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile)!;
      planScene(parts, strokes);
      const still = (view: (typeof parts)[number]) =>
        solidsOf(view, partModel(view, contextOf(view, parts)) ?? []).filter(({ slot }) =>
          /^(leg|foot|column|stand-rail|bracket)/.test(slot),
        );
      for (const view of strokes.filter(({ part }) => /^(pusher|diverter-arm|stop-blade)$/.test(part))) {
        const rest = still(parts.find((part) => part.id === view.id)!);
        for (const [k, solid] of still(view).entries()) {
          looked += 1;
          // From middle to middle: the box round a thing that is turned twice is larger.
          const gone = Math.hypot(...solid.min.map((v, i) => (v + solid.max[i]! - rest[k]!.min[i]! - rest[k]!.max[i]!) / 2));
          if (gone > 0.002) wrong.add(`${id}: ${view.name}.${solid.slot}`);
        }
      }
    }
    expect([...wrong]).toEqual([]);
    expect(looked).toBeGreaterThan(200);
  }, 60_000);
});

describe('PL-11 a bin and the conveyor that feeds it', () => {
  // The plant takes an item away in a volume that reaches over the end of the conveyor: a closed box drawn there had its legs in the band
  // and the cartons came in through its wall.
  it('stands clear of every conveyor, is open where the goods come in, and has its name on its walls', () => {
    const wrong: string[] = [];
    let bins = 0;
    for (const id of readdirSync(SCENES).sort()) {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const { parts, strokes } = rehearse(scene)!;
      planScene(parts, strokes);
      const solidsAt = (view: (typeof parts)[number]) => solidsOf(view, partModel(view, contextOf(view, parts)) ?? []);
      // As it stands, and on the rails, where one goes that would hide a stack light.
      const both = parts.filter(({ part }) => part === 'remover').flatMap((bin) => [false, true].map((perched) => ({ bin, perched })));
      for (const { bin, perched } of both) {
        bins += 1;
        const context = { ...contextOf(bin, parts), bin: binPlace(bin, parts, perched)! };
        const mine = solidsOf(bin, partModel(bin, context)!).filter(({ slot }) => slot.startsWith('tag') || !LIGHT.test(slot));
        const names = mine.filter(({ slot }) => /^tag-(front|back|left|right)$/.test(slot));
        if (names.length !== 3) wrong.push(`${id}: ${bin.name} has ${names.length} names`);
        let fed = false;
        for (const belt of parts.filter(({ part }) => part === 'belt')) {
          // A belt with a bin on its rails has no guide (`turnTo` in layout.ts).
          for (const solid of solidsAt(belt).filter(({ slot }) => !LIGHT.test(slot) && !(perched && slot.startsWith('guide'))))
            for (const piece of mine) {
              const depth = depthOf(solid, piece);
              if (depth > TOUCH)
                wrong.push(`${id}: ${bin.name}.${piece.slot} in ${belt.name}.${solid.slot} by ${Math.round(depth * 1000)} mm`);
            }
          const [length, thickness] = belt.pose.size;
          const end = rotate(belt.pose.q, [length / 2, thickness / 2, 0]).map((v, i) => v + belt.pose.p[i]!);
          const way = rotate(belt.pose.q, [1, 0, 0]);
          const [i, j] = Math.abs(way[0]) > 0.5 ? [0, 2] : [2, 0];
          const to = bin.pose.p[i]! - (Math.sign(way[i]!) * bin.pose.size[i]!) / 2;
          if (Math.abs(end[j]! - bin.pose.p[j]!) < 0.1 && Math.abs(end[i]! - to) < 0.55) fed = true;
        }
        if (!fed) wrong.push(`${id}: ${bin.name} is fed by no belt`);
      }
    }
    expect(wrong).toEqual([]);
    expect(bins).toBeGreaterThan(40);
  }, 60_000);
});

describe('PL-11 a bin and the goods that come into it', () => {
  // A carton in the middle of the band found nothing in its way: the arm of vision-sorting sends one in turned and at the edge, 85 mm into
  // a post, and the crate of lift-stacking came out through the far wall.
  // A person who edits a scene may give it smaller goods: the arm sends those to the edge of the band too, 65 mm into a post.
  for (const [id, run, kind] of [
    ...Object.entries(ARRIVALS).map(([id, run]) => [id, run, undefined] as const),
    ['vision-sorting', ARRIVALS['vision-sorting']!, 'workpiece'] as const,
  ])
    it(`${id}${kind ? ` with ${kind}s` : ''}: none goes into a post, a wall or a name of a bin while its program runs`, async () => {
      const file = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const made = (part: PlantSceneFile['parts'][number]) =>
        kind && part.part === 'emitter' ? { ...part, config: { ...part.config, kind } } : part;
      const scene = { ...file, parts: file.parts.map(made) };
      const { parts, strokes } = rehearse(scene)!;
      planScene(parts, strokes);
      const bins = parts
        .filter(({ part }) => part === 'remover')
        .flatMap((bin) =>
          [false, true].map((perched) => {
            const pieces = partModel(bin, { ...contextOf(bin, parts), bin: binPlace(bin, parts, perched)! })!;
            return { bin, perched, solids: solidsOf(bin, pieces).filter(({ slot }) => slot.startsWith('tag') || !LIGHT.test(slot)) };
          }),
        );
      const core = await createPlantCore(scene);
      const found = new Map<string, number>();
      const taken = () => core.snapshot().parts.flatMap(({ part, state }) => (part === 'remover' ? [Number(state.delivered)] : []));
      try {
        const log = [...run.log];
        for (let ms = 0; ms <= run.endMs; ms += 10) {
          while (log.length > 0 && Number(log[0]![0]) <= ms) {
            const [, what, ...rest] = log.shift()!;
            (core[what as 'apply'] as (...args: unknown[]) => void)(...rest);
          }
          if (ms % 50 === 0)
            for (const item of core.snapshot().items)
              for (const { bin, perched, solids } of bins) {
                if (Math.hypot(...item.p.map((v, i) => v - bin.pose.p[i]!)) > 1.2) continue;
                for (const solid of solids) {
                  const depth = biteOf(item, solid);
                  if (depth <= TOUCH) continue;
                  const key = `${bin.name}${perched ? ' on the rails' : ''}.${solid.slot}`;
                  found.set(key, Math.max(found.get(key) ?? 0, Math.round(depth * 1000)));
                }
              }
          core.advance(10);
        }
        // The run is still the one that fills them: every bin takes something.
        expect(taken().filter((count) => !(count > 0))).toEqual([]);
      } finally {
        core.dispose();
      }
      expect(Object.fromEntries(found)).toEqual({});
    }, 60_000);

  it('is looked at in every scene that has a bin', () => {
    const ids = readdirSync(SCENES).filter((id) => readFileSync(join(SCENES, id, 'scene.json'), 'utf8').includes('"remover"'));
    expect(Object.keys(ARRIVALS).sort()).toEqual(ids.sort());
  });
});

describe('PL-20 an emitter on a conveyor', () => {
  // Only a scene that a person edits has one over these: over a turntable the marks lay under its arrow.
  it.each(['chain-transfer', 'turntable', 'lift'])('lays its marks over all that is drawn on a %s', (kind) => {
    const at = { position: [0, 0.5, 0] as [number, number, number], rotationYDeg: 0, config: {} };
    const { parts, strokes } = rehearse({
      schemaVersion: 1,
      name: 'One',
      cameras: [],
      parts: [
        { ...at, id: 'under', part: kind, name: 'Under1' },
        { ...at, id: 'emitter', part: 'emitter', name: 'Source1' },
      ],
    } as unknown as PlantSceneFile)!;
    planScene(parts, strokes);
    const drawn = (id: string) => {
      const view = parts.find((part) => part.id === id)!;
      return solidsOf(view, partModel(view, { ...contextOf(view, parts), stillMarks: true })!);
    };
    const marks = drawn('emitter').filter(({ slot }) => slot.startsWith('corner'));
    const under = drawn('under').filter(({ min, max }) =>
      marks.some((mark) => [0, 2].every((i) => min[i]! < mark.max[i]! && max[i]! > mark.min[i]!)),
    );
    expect(marks).toHaveLength(8);
    expect(Math.min(...marks.map(({ min }) => min[1]))).toBeGreaterThan(Math.max(...under.map(({ max }) => max[1])));
  });

  // Over rollers, which only a scene that a person edits has, it had no name and its marks lay under them.
  it.each(['belt', 'roller'])(
    'lays its marks on the flat of a %s, never over its end or its side, and has its name',
    (kind) => {
      const wrong: string[] = [];
      let emitters = 0;
      for (const id of readdirSync(SCENES).sort()) {
        const file = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
        const scene = { ...file, parts: file.parts.map((part) => (part.part === 'belt' ? { ...part, part: kind } : part)) };
        const { parts, strokes } = rehearse(scene)!;
        planScene(parts, strokes);
        for (const view of parts.filter(({ part }) => part === 'emitter')) {
          const [x, y, z] = view.pose.p;
          const under = parts.filter(({ part, pose }) => {
            const reach = rotate(pose.q, [pose.size[0] / 2, 0, pose.size[2] / 2]).map(Math.abs);
            const top = pose.p[1] + pose.size[1] / 2;
            const over = y - top > -0.02 && y - top < 0.3;
            return part === kind && over && Math.abs(x - pose.p[0]) < reach[0]! && Math.abs(z - pose.p[2]) < reach[2]!;
          });
          if (under.length === 0) continue;
          emitters += 1;
          const [belt] = under;
          const pieces = partModel(view, contextOf(view, parts))!;
          const flat = rotate(belt!.pose.q, [belt!.pose.size[0] / 2 - 0.05, 0, belt!.pose.size[2] / 2]).map(Math.abs);
          for (const mark of solidsOf(view, pieces).filter(({ slot }) => slot.startsWith('corner'))) {
            const high = mark.min[1] - (belt!.pose.p[1] + belt!.pose.size[1] / 2);
            if (Math.abs(high) > 0.01 || (kind === 'roller' && high < 0.0015))
              wrong.push(`${id}: ${view.name}.${mark.slot} is ${Math.round(high * 1000)} mm over ${belt!.name}`);
            for (const i of [0, 2] as const) {
              const past = Math.max(mark.max[i] - belt!.pose.p[i], belt!.pose.p[i] - mark.min[i]) - flat[i]!;
              if (past > 1e-6)
                wrong.push(`${id}: ${view.name}.${mark.slot} is ${Math.round(past * 1000)} mm off the band of ${belt!.name}`);
            }
          }
          if (!pieces.some(({ slot, shape }) => slot.startsWith('tag-') && shape.kind === 'text'))
            wrong.push(`${id}: ${view.name} has no name`);
        }
      }
      expect(wrong).toEqual([]);
      expect(emitters).toBeGreaterThan(15);
    },
    60_000,
  );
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
