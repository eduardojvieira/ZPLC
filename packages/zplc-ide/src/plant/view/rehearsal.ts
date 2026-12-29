/**
 * A scene before it runs, from its file alone: where every part stands at rest, and where each part that moves can be. The runtimes of
 * the plant core place and move the bodies of their parts; here they do it in a world made of paper, that keeps the pose of a body and
 * knows no weight, no contact and no goods. So a view that opens in the middle of a run finds the same scene as one opened at rest, and
 * what depends on the neighbours of a part (models/layout.ts) is worked out once, with the whole stroke of what moves.
 */
import type { BodyPose, PartView, PlantSceneFile, Quat, ScenePart, Vec3 } from '../contracts';
import { catalogue } from '../core/catalogue';
import { trackedItems, yawQuat, type ItemInfo, type PartRuntime, type RuntimePartDefinition } from '../core/parts/items';
import type { PhysicsWorld } from '../core/world';

export interface Rehearsal {
  parts: readonly PartView[];
  items: readonly BodyPose[];
  /** Views of the parts that move, all along their strokes. */
  strokes: readonly PartView[];
  /** The height of the tallest item that the scene has or that its emitters can make; 0 for none. */
  goods: number;
  /** Where the crates of the scene are while something fills them: what is seen of their inside is what a person watches. */
  crates: readonly BodyPose[];
}

const STEP_MS = 5;
/** The longest that a part is driven one way, and how long its pose must hold still to be at the end of a stroke. */
const DRIVE_MS = 20_000;
const STILL_MS = 400;
/** A view is kept when it is this far, or turned this much, from the last one kept. */
const APART_M = 0.05;
const APART_TURN = 0.04;

function paperWorld(): PhysicsWorld {
  let timeMs = 0;
  const bodies = new Map<string, { id: string; p: Vec3; q: Quat; v: Vec3; asleep: boolean; moves: boolean }>();
  const belts = new Map<string, number>();
  return {
    get timeMs() {
      return timeMs;
    },
    addBody: ({ id, position, rotationYDeg, motion }) =>
      void bodies.set(id, { id, p: position, q: yawQuat(rotationYDeg), v: [0, 0, 0], asleep: false, moves: motion !== 'static' }),
    removeBody: (id) => void bodies.delete(id),
    addBelt: ({ id }) => void belts.set(id, 0),
    setBeltTarget: (id, speed) => void belts.set(id, speed),
    setBeltAxis: () => undefined,
    beltSpeed: (id) => belts.get(id) ?? 0,
    setKinematicPose(id, p, q) {
      const body = bodies.get(id);
      if (body) Object.assign(body, { p, q });
    },
    step: (ms) => void (timeMs += ms),
    rayHit: () => null,
    has: (id) => bodies.has(id),
    bodiesInBox: () => [],
    gapBelow: () => Infinity,
    attach: () => undefined,
    detach: () => undefined,
    attachedTo: () => null,
    bodies: () => [...bodies.values()].filter((body) => body.moves),
    capture: () => new Uint8Array(),
    restore: () => undefined,
    dispose: () => undefined,
  };
}

const definitionOf = (part: ScenePart) => catalogue.get(part.part) as Partial<RuntimePartDefinition> | undefined;

function built(part: ScenePart, world: PhysicsWorld): PartRuntime {
  const runtime = definitionOf(part)!.runtime!(part, () => 0.5);
  runtime.build(world, part);
  return runtime;
}

const isApart = (a: PartView, b: PartView): boolean =>
  Math.hypot(...a.pose.p.map((v, i) => v - b.pose.p[i]!)) >= APART_M ||
  Math.hypot(...a.pose.q.map((v, i) => v - b.pose.q[i]!)) >= APART_TURN;
const samePoses = (a: readonly PartView[], b: readonly PartView[]): boolean =>
  a.every(({ pose }, i) => pose.p.every((v, k) => v === b[i]!.pose.p[k]) && pose.q.every((v, k) => v === b[i]!.pose.q[k]));

/** Every way one part goes: each of its commands alone, all of them together, and every other one, which no opposite one holds. */
function strokesOf(part: ScenePart): PartView[] {
  const commands = definitionOf(part)!.signals!(part).filter((signal) => signal.direction === 'command');
  if (commands.length === 0 || definitionOf(part)!.family === 'sources') return [];
  const world = paperWorld();
  const runtime = built(part, world);
  const kept = new Map<string, PartView[]>(runtime.views().map((view) => [view.id, [view]]));
  const drive = (on: (k: number) => boolean) => {
    const values = Object.fromEntries(
      commands.map(({ name, type, range }, k) => [name, type === 'BOOL' ? on(k) : on(k) ? (range?.max ?? 1) : (range?.min ?? 0)]),
    );
    let before = runtime.views();
    for (let ms = 0, still = 0; ms < DRIVE_MS && still < STILL_MS; ms += STEP_MS) {
      runtime.beforeStep(values);
      world.step(STEP_MS);
      runtime.afterStep();
      const now = runtime.views();
      still = samePoses(now, before) ? still + STEP_MS : 0;
      before = now;
      for (const view of now) {
        const seen = kept.get(view.id);
        if (seen?.every((other) => isApart(view, other))) seen.push(view);
      }
    }
  };
  for (const on of [
    ...commands.map((_, only) => (k: number) => k === only),
    () => true,
    (k: number) => k % 2 === 0,
    (k: number) => k % 2 === 1,
  ]) {
    drive(on);
    drive(() => false);
  }
  return [...kept.values()].flatMap((seen) => seen.slice(1)); // the first is the part at rest
}

/** What an emitter makes, the tallest when it draws the height at random; nothing for another part. */
function madeBy(part: ScenePart): ItemInfo[] {
  const definition = definitionOf(part)!;
  if (definition.family !== 'sources') return [];
  const world = paperWorld();
  const runtime = definition.runtime!(part, () => 0.999);
  runtime.build(world, part);
  for (const { name } of definition.signals!(part)) runtime.beforeStep({ [name]: true });
  return [...trackedItems(world).values()];
}

/** The crates that are filled: one on each lift, held up as high as it goes, in a scene that has crates or makes them. */
function filled(goods: readonly ItemInfo[], views: readonly PartView[]): BodyPose[] {
  const crate = goods.find(({ tag }) => tag === 'crate');
  if (!crate) return [];
  const top = new Map<string, BodyPose>();
  for (const { part, id, pose } of views) if (part === 'lift' && !(pose.p[1] <= (top.get(id)?.p[1] ?? -Infinity))) top.set(id, pose);
  return [...top].map(([id, { p, q, size }]) => ({
    id: `${id}-crate`,
    part: 'crate',
    kind: 'item',
    tag: 'crate',
    size: crate.size,
    p: [p[0], p[1] + (size[1] + crate.size[1]) / 2, p[2]],
    q,
  }));
}

type Footprint = readonly [length: number, width: number];
/** By the list of parts of a scene at rest, as its plan is (models/layout.ts). */
const CARRIED = new WeakMap<readonly PartView[], readonly Footprint[]>();
/** How long and how wide each of the goods is that a rehearsed scene has or makes; none for a list of parts that was not rehearsed. */
export const footprintsOf = (parts: readonly PartView[]): readonly Footprint[] => CARRIED.get(parts) ?? [];

/** The scene at rest and the strokes of its parts; undefined when a part of it is not one of the plant core. */
export function rehearse(scene: PlantSceneFile): Rehearsal | undefined {
  if (scene.parts.some((part) => !definitionOf(part)?.runtime)) return undefined;
  const world = paperWorld();
  const parts = scene.parts.flatMap((part) => built(part, world).views());
  const known = trackedItems(world);
  const items = world.bodies().flatMap(({ id, p, q }): BodyPose[] => {
    const info = known.get(id);
    return info ? [{ id, part: info.kind === 'pallet' ? 'pallet' : 'box', kind: info.kind, size: info.size, p, q }] : [];
  });
  const goods = [...known.values(), ...scene.parts.flatMap(madeBy)];
  const strokes = scene.parts.flatMap(strokesOf);
  CARRIED.set(
    parts,
    goods.map(({ size }) => [size[0], size[2]]),
  );
  return { parts, items, strokes, goods: Math.max(0, ...goods.map(({ size }) => size[1])), crates: filled(goods, [...parts, ...strokes]) };
}
