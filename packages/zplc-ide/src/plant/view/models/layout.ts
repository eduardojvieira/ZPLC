/**
 * What a part draws because of what stands round it (PL-10, PL-11, PL-20). Of each belt: where it has its motor and its name plates, the
 * first way to drive it (`drivesOf`) that is clear of the other machines, of its own legs and of the motors chosen before it, and the
 * first place on each rail that is free; and on which of its sides a guide has room. Of each emitter: whether a gate has room over the
 * belt. It is worked out once, from the scene at rest and from every place that a machine reaches (../rehearsal.ts), so none of it
 * depends on the moment: nothing that is bolted down moves, comes or goes while the scene runs.
 */
import type { PartView, Vec3 } from '../../contracts';
import { blocks, depthOf, grown, publishedSolid, solidsOf, type Solid } from './clearance';
import { beltPlate, drivePieces, drivesOf, guideRoom, platesNearEnd, platesOf } from './conveyors';
import { gateRails } from './flow';
import { LIGHT_WAYS } from './operator';
import { TRAVELS, WAYS } from './pneumatics';
import { CABLE_WAYS } from './sensors';
import { conjugate, isClear, rotate, type BeltLayout, type Gate, type ModelContext, type Piece } from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** The room round a machine that moves: its places are known every 5 cm. */
const ROOM = 0.03;
/** The room round a name plate: one beside another is read as two. */
const ROUND = 0.02;
/** No motor and no name plate of a belt, with the room round it, is further from the belt than this, but for the cable to the floor. */
const REACH = 0.1;

/** The straight conveyors: each has its motor and its name plates where the plan finds room for them. */
const DRIVEN = /^(belt|roller|chain-transfer)$/;
/** What the plan gives to one part by itself. */
type Way = Pick<ModelContext, 'way' | 'stops'>;
/** The pieces of a part, with everything it needs of the scene but a drive; `eye` as in ModelContext, or both ways without it. */
export type Model = (view: PartView, eye?: Vec3, way?: Way) => Piece[] | null;

/** The box round all of `solids`: what stays out of it touches none of them. */
function round(solids: readonly Solid[]): Solid {
  const [min, max] = [
    [Infinity, Infinity, Infinity] as [number, number, number],
    [-Infinity, -Infinity, -Infinity] as [number, number, number],
  ];
  for (const solid of solids)
    for (const i of [0, 1, 2] as const) {
      min[i] = Math.min(min[i], solid.min[i]);
      max[i] = Math.max(max[i], solid.max[i]);
    }
  return { part: '', slot: '', min, max };
}
const nearTo = (solids: readonly Solid[], others: readonly Solid[]): Solid[] => {
  const all = round(solids);
  return others.filter((other) => depthOf(all, other) > 0);
};

/** Every place that the head of a machine with linear axes comes to, as one box: it says its strokes in its state. None for any other. */
function sweptBy(view: PartView): Solid[] {
  const { strokeX, strokeY, strokeZ, x, y, z } = view.state;
  if (typeof strokeX !== 'number') return [];
  const ends = [
    [strokeX, x],
    [strokeY, y],
    [strokeZ, z],
  ].map(([stroke, now]) => [-Number(now ?? 0), Number(stroke ?? 0) - Number(now ?? 0)] as const);
  const at = ([a, b, c]: readonly number[]): Solid => {
    const way = rotate(view.pose.q, [ends[0]![a!]!, ends[1]![b!]!, ends[2]![c!]!]);
    return publishedSolid({ ...view, pose: { ...view.pose, p: view.pose.p.map((v, i) => v + way[i]!) as unknown as Vec3 } });
  };
  return [round([0, 1].flatMap((a) => [0, 1].flatMap((b) => [0, 1].map((c) => at([a, b, c])))))];
}

/** What lays its wires on the floor in one of several ways, and how many it has. */
const WIRED: Readonly<Record<string, number>> = { ...LIGHT_WAYS, ...CABLE_WAYS };
const STANCES: Readonly<Record<string, number>> = { ...WAYS, ...WIRED };

/**
 * Which conveyors have a stop between their legs, and the first way for each stop and pusher to stand clear of what is round it, and for
 * each stack light and sensor to lay its wires so. Those lie on the open floor: they also keep out of every place that the head of a
 * machine comes down to.
 */
function standing(parts: readonly PartView[], model: Model): Map<string, Way> {
  const out = new Map<string, Way>();
  for (const view of parts) {
    if (!DRIVEN.test(view.part)) continue;
    const back = conjugate(view.pose.q);
    const stops = parts
      .filter(({ part }) => part === 'stop-blade')
      .map(({ pose: { p } }) => rotate(back, [p[0] - view.pose.p[0], p[1] - view.pose.p[1], p[2] - view.pose.p[2]]))
      .filter(([x, , z]) => Math.abs(x) < view.pose.size[0] / 2 && Math.abs(z) < view.pose.size[2] / 2)
      .map(([x]) => x);
    if (stops.length > 0) out.set(view.id, { stops });
  }
  // The wires first: the stops and the pushers make room for them.
  const devices = [...parts.filter(({ part }) => WIRED[part]), ...parts.filter(({ part }) => WAYS[part])];
  if (devices.length === 0) return out;
  // A name plate is thinner than what may touch: it counts with some room round it.
  const solids = (view: PartView, way?: Way) =>
    solidsOf(view, model(view, undefined, way) ?? [])
      .filter(({ slot }) => !TRAVELS.test(slot))
      .map((solid) => (solid.slot.startsWith('tag') ? grown(solid, ROUND / 2) : solid));
  // The name plate of a conveyor finds its place after them.
  const round = parts
    .filter((view) => !STANCES[view.part])
    .flatMap((view) => solids(view, out.get(view.id)).filter(({ slot }) => !DRIVEN.test(view.part) || !slot.startsWith('tag')));
  const reached = parts.flatMap(sweptBy);
  for (const view of devices) {
    let best = { way: 0, mine: [] as Solid[], depth: Infinity };
    // The first that touches nothing, or the one that bites the least.
    for (let way = 0; way < STANCES[view.part]! && best.depth > 0; way++) {
      const mine = solids(view, { way });
      const near = nearTo(mine, WIRED[view.part] ? [...round, ...reached] : round);
      const depth = mine.reduce((sum, a) => sum + near.reduce((s, b) => s + Math.max(0, depthOf(a, b) - TOUCH), 0), 0);
      if (depth < best.depth - 1e-9) best = { way, mine, depth };
    }
    out.set(view.id, { way: best.way });
    round.push(...best.mine);
  }
  return out;
}

/** Where the motor, its cable and the name plates of a belt may be: what never comes in there is in the way of none of them. */
export function roomOf(belt: PartView): Solid {
  const { min, max, ...rest } = grown(publishedSolid(belt), REACH);
  return { ...rest, min: [min[0], -Infinity, min[2]], max };
}

function work(parts: readonly PartView[], strokes: readonly PartView[], model: Model): Pick<ScenePlan, 'belts' | 'turnTo'> {
  const out = new Map<string, BeltLayout>();
  const belts = parts.filter((view) => DRIVEN.test(view.part));
  /** The belts with a side on which no place is free while a sensor may have its plate on either side of it. */
  const crowded: PartView[] = [];
  if (belts.length === 0) return { belts: out, turnTo: () => undefined };
  const solidsAt = (view: PartView): Solid[] => {
    const pieces = model(view);
    return pieces ? solidsOf(view, pieces) : [publishedSolid(view)];
  };
  const stands = new Map<string, Solid[]>(parts.map((view) => [view.id, solidsAt(view)]));
  const asked = belts.map(roomOf);
  // Most pieces of a machine stay where they are while one of them moves: each place is kept once.
  for (const id of new Set(strokes.map((view) => view.id))) {
    const once = new Map<string, Solid>();
    for (const places of [stands.get(id) ?? [], ...strokes.filter((view) => view.id === id).map(solidsAt)])
      for (const place of places) {
        const solid = grown(place, ROOM);
        if (asked.some((all) => depthOf(all, solid) > 0))
          once.set([...place.min, ...place.max].map((v) => Math.round(v * 200)).join(), solid);
      }
    stands.set(id, [...once.values()]);
  }
  const everywhere = [...parts, ...strokes];
  /** Whether a plate has room there; `close` lets it stand right beside a machine, but never beside another plate. */
  const isFree = (belt: PartView, side: 1 | -1, x: number, others: readonly Solid[], close = false): boolean =>
    solidsOf(belt, beltPlate(belt, side, x)).every((solid) => {
      const round = grown(solid, ROUND);
      return others.every((other) => {
        if (depthOf(round, other) <= 0) return true;
        return close && !other.slot.startsWith('tag') && depthOf(solid, other) <= TOUCH;
      });
    });
  const freeFrom = (belt: PartView, side: 1 | -1, others: readonly Solid[], close = false): number | undefined =>
    platesOf(belt).find((x) => isFree(belt, side, x, others, close));
  for (const belt of belts) {
    const own = stands.get(belt.id)!;
    const others = [...stands].flatMap(([id, solids]) => (id === belt.id ? [] : solids));
    const legs = own.filter((solid) => /^(leg|foot|brace|lift|cylinder|valve|hose|supply)/.test(solid.slot));
    const free = [freeFrom(belt, -1, others), freeFrom(belt, 1, others)] as const;
    if (free.includes(undefined)) crowded.push(belt);
    const plates = [free[0] ?? platesOf(belt)[0]!, free[1] ?? platesOf(belt)[0]!] as const;
    const named = [...solidsOf(belt, beltPlate(belt, -1, plates[0])), ...solidsOf(belt, beltPlate(belt, 1, plates[1]))];
    const drive = drivesOf(belt).find((drive) => {
      const solids = solidsOf(belt, drivePieces(belt, drive));
      const near = nearTo(solids, others);
      return solids.every(
        (solid) =>
          near.every((other) => depthOf(solid, other) <= TOUCH) &&
          (/^(motor|drive)/.test(solid.slot) ? legs : solid.slot === 'chain-cover' ? named : []).every((s) => depthOf(solid, s) <= TOUCH),
      );
    });
    const [lo, hi] = [guideRoom(belt, -1), guideRoom(belt, 1)];
    const guided = belt.part === 'belt';
    const guides = [guided && isClear(belt, everywhere, ...lo), guided && isClear(belt, everywhere, ...hi)] as const;
    out.set(belt.id, { drive: drive ?? null, plates, guides });
    stands.set(belt.id, [
      ...own.filter((solid) => !solid.slot.startsWith('tag')),
      ...named,
      ...(drive ? solidsOf(belt, drivePieces(belt, drive)) : []),
    ]);
  }
  const turnTo = (eye: Vec3): void => {
    const turned = new Map(parts.filter(({ part }) => part === 'sensor').map((view) => [view.id, solidsOf(view, model(view, eye) ?? [])]));
    for (const belt of crowded) {
      // Of the belt itself only what stands in front of a rail.
      const others = [...stands].flatMap(([id, solids]) =>
        id === belt.id ? solids.filter(({ slot }) => slot === 'chain-cover') : (turned.get(id) ?? solids),
      );
      const near = (side: 1 | -1) => freeFrom(belt, side, others) ?? freeFrom(belt, side, others, true);
      const { plates, ...rest } = out.get(belt.id)!;
      out.set(belt.id, { ...rest, plates: [near(-1) ?? plates[0], near(1) ?? plates[1]] });
    }
    // A name that a sensor hides from there goes to the first free place where none does.
    const before = [...turned.values()].flat();
    for (const belt of belts) {
      const side = rotate(conjugate(belt.pose.q), eye)[2] < 0 ? -1 : 1;
      const seen = (x: number) =>
        solidsOf(belt, beltPlate(belt, side, x)).every(({ min, max }) =>
          [0.1, 0.5, 0.9].every((u) =>
            [0.2, 0.5, 0.8].every((v) => {
              const from: Vec3 = [min[0] + u * (max[0] - min[0]), min[1] + v * (max[1] - min[1]), min[2] + u * (max[2] - min[2])];
              const to: Vec3 = [from[0] + eye[0], from[1] + eye[1], from[2] + eye[2]];
              return !before.some((solid) => blocks(from, to, solid));
            }),
          ),
        );
      const { plates, ...rest } = out.get(belt.id)!;
      const k = side === -1 ? 0 : 1;
      if (seen(plates[k])) continue;
      const others = [...stands].flatMap(([id, solids]) => (id === belt.id ? [] : (turned.get(id) ?? solids)));
      const x = [...platesOf(belt), ...platesNearEnd(belt)].find((x) => seen(x) && isFree(belt, side, x, others));
      if (x !== undefined) out.set(belt.id, { ...rest, plates: k === 0 ? [x, plates[1]] : [plates[0], x] });
    }
  };
  return { belts: out, turnTo };
}

export interface ScenePlan {
  belts: ReadonlyMap<string, BeltLayout>;
  /** Of each emitter that has one: where the rails of the belt under it are. */
  gates: ReadonlyMap<string, Gate>;
  /** Of each conveyor with a stop under it, and of each stop and pusher: how it makes room. */
  ways: ReadonlyMap<string, Way>;
  /** Once it is known from where the scene is looked at (`eye` of ModelContext), finds a place for the plates that had none. */
  turnTo(eye: Vec3): void;
}

/** By the list of parts that a scene is drawn with: the same list is the same scene. */
const PLANS = new WeakMap<readonly PartView[], ScenePlan>();

export function planOf(parts: readonly PartView[], model: Model, strokes: readonly PartView[] = []): ScenePlan {
  const made = PLANS.get(parts);
  if (made) return made;
  const everywhere = [...parts, ...strokes];
  const gates = new Map<string, Gate>();
  for (const view of parts) {
    const gate = view.part === 'emitter' ? gateRails(view, everywhere) : null;
    if (gate) gates.set(view.id, gate);
  }
  const ways = standing(parts, model);
  const placed: Model = (view, eye) => model(view, eye, ways.get(view.id));
  const plan = { ...work(parts, strokes, placed), gates, ways };
  PLANS.set(parts, plan);
  return plan;
}
