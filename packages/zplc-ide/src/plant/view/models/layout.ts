/**
 * What a part draws because of what stands round it (PL-10, PL-11, PL-20). Of each belt: where it has its motor and its name plates, the
 * first way to drive it (`drivesOf`) that is clear of the other machines, of its own legs and of the motors chosen before it, and the
 * first place on each rail that is free; and on which of its sides a guide has room. Of each emitter: whether a gate has room over the
 * belt. It is worked out once, from the scene at rest and from every place that a machine reaches (../rehearsal.ts), so none of it
 * depends on the moment: nothing that is bolted down moves, comes or goes while the scene runs.
 */
import type { PartView, Vec3 } from '../../contracts';
import { blocks, depthOf, grown, publishedSolid, roundAll, solidsOf, type Solid } from './clearance';
import { beltPlate, drivePieces, drivesOf, guideRoom, platesNearEnd, platesOf } from './conveyors';
import { binPlace, gateRails, zoneOf } from './flow';
import { TRAVELS, WAYS } from './pneumatics';
import { CABLE_WAYS } from './sensors';
import {
  conjugate,
  isClear,
  rotate,
  tagSize,
  turned,
  type BeltLayout,
  type Gate,
  type ModelContext,
  type NameFit,
  type Piece,
  type Zone,
} from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** The room round a machine that moves: its places are known every 5 cm. */
const ROOM = 0.03;
/** The room round a name plate: one beside another is read as two. And what one may still grow, for who looks from far. */
const ROUND = 0.02;
const GROWS = 0.1;
/** No motor and no name plate of a belt, with the room round it, is further from the belt than this, but for the cable to the floor. */
const REACH = 0.1;

/** The straight conveyors: each has its motor and its name plates where the plan finds room for them. */
const DRIVEN = /^(belt|roller|chain-transfer)$/;
/** What the plan gives to one part by itself. */
type Way = Pick<ModelContext, 'way' | 'stops' | 'bin'>;
/** The pieces of a part, with everything it needs of the scene but a drive; `eye` as in ModelContext, or both ways without it. */
export type Model = (view: PartView, eye?: Vec3, way?: Way) => Piece[] | null;

/** The bodies of a part as `model` draws it, or the box that it publishes. */
const bodiesOf =
  (model: Model) =>
  (view: PartView): Solid[] => {
    const pieces = model(view);
    return pieces ? solidsOf(view, pieces) : [publishedSolid(view)];
  };

const nearTo = (solids: readonly Solid[], others: readonly Solid[]): Solid[] => {
  const all = roundAll(solids);
  return others.filter((other) => depthOf(all, other) > 0);
};

/** What stands, or lays its cable on the floor, in one of several ways, and how many it has. */
const STANCES: Readonly<Record<string, number>> = { ...WAYS, ...CABLE_WAYS };

/**
 * Which conveyors have a stop between their legs, where each bin stands, and the first way for each stop and pusher to stand clear of
 * what is round it, and for each sensor to lay its cable so.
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
  for (const view of parts) {
    const bin = view.part === 'remover' ? binPlace(view, parts) : null;
    if (bin) out.set(view.id, { bin });
  }
  // The cables first: the stops and the pushers make room for them.
  const devices = [...parts.filter(({ part }) => CABLE_WAYS[part]), ...parts.filter(({ part }) => WAYS[part])];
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
  for (const view of devices) {
    let best = { way: 0, mine: [] as Solid[], depth: Infinity };
    // The first that touches nothing, or the one that bites the least.
    for (let way = 0; way < STANCES[view.part]! && best.depth > 0; way++) {
      const mine = solids(view, { way });
      const near = nearTo(mine, round);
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

/**
 * What stands at every place of what moves, by machine. Most pieces of one stay where they are while another moves: such a piece is in it
 * once. To model a machine all along its strokes is most of what a plan costs, and the names ask for the same (names.ts).
 */
function sweep(strokes: readonly PartView[], solidsAt: (view: PartView) => Solid[]): Map<string, Solid[]> {
  const out = new Map<string, Solid[]>();
  const firsts = new Map<string, readonly Solid[]>();
  const same = (a: Vec3, b: Vec3): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  for (const view of strokes) {
    const solids = solidsAt(view);
    const first = firsts.get(view.id);
    if (first) out.get(view.id)!.push(...solids.filter((s, i) => !first[i] || !same(s.min, first[i].min) || !same(s.max, first[i].max)));
    else {
      firsts.set(view.id, solids);
      out.set(view.id, [...solids]);
    }
  }
  return out;
}

function work(
  parts: readonly PartView[],
  strokes: readonly PartView[],
  swept: ReadonlyMap<string, readonly Solid[]>,
  model: Model,
  gated: ReadonlyMap<string, Gate>,
  ways: Map<string, Way>,
): Pick<ScenePlan, 'belts' | 'zones' | 'turnTo'> {
  const out = new Map<string, BeltLayout>();
  const belts = parts.filter((view) => DRIVEN.test(view.part));
  /** The belts with a side on which no place is free while a sensor may have its plate on either side of it. */
  const crowded: PartView[] = [];
  const solidsAt = bodiesOf(model);
  const stands = new Map<string, Solid[]>(parts.map((view) => [view.id, solidsAt(view)]));
  /** What moves, where it is at rest. */
  const rest = new Map(strokes.map(({ id }) => [id, stands.get(id) ?? []]));
  // No motor goes inside a bin or under it: who empties the bin could not reach either.
  const bins = parts.flatMap((view): Solid[] => {
    if (view.part !== 'remover') return [];
    const { min, max, ...rest } = publishedSolid(view);
    return [{ ...rest, min: [min[0], 0, min[2]], max }];
  });
  const asked = belts.map(roomOf);
  // Most pieces of a machine stay where they are while one of them moves: each place is kept once.
  for (const [id, along] of swept) {
    const once = new Map<string, Solid>();
    for (const places of [stands.get(id) ?? [], along])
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
      const near = nearTo(solids, [...others, ...bins]);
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
  const zones = new Map<string, Zone>();
  for (const view of parts) {
    const found = view.part === 'emitter' ? zoneOf(view, parts) : null;
    if (!found) continue;
    const plates = gated.has(view.id) ? [] : railName(view, found.belt, stands);
    zones.set(view.id, { ...found.zone, plates });
    stands.set(view.id, [...stands.get(view.id)!, ...solidsOf(view, plates)]);
  }
  /**
   * The name of an emitter on both rails of its belt, each in the free place that is the nearest to it of those where the least of it
   * is lost to sight, and right beside a machine when no other is free. A turntable turns and a lift goes away: neither carries it.
   */
  function railName(
    view: PartView,
    belt: PartView,
    stands: ReadonlyMap<string, readonly Solid[]>,
    lostAt: (belt: PartView, side: 1 | -1, x: number) => number = () => 0,
  ): Piece[] {
    if (!belts.includes(belt)) return [];
    const named = { ...belt, name: view.name };
    const back = conjugate(view.pose.q);
    const [length] = belt.pose.size;
    const from = rotate(conjugate(belt.pose.q), [0, 1, 2].map((i) => view.pose.p[i]! - belt.pose.p[i]!) as unknown as Vec3)[0];
    const end = length / 2 - 0.21 - tagSize(view.name, length * 0.4).width / 2;
    const places = Array.from({ length: Math.max(0, Math.floor((2 * end) / 0.03)) + 1 }, (_, k) => k * 0.03 - end)
      .filter((x) => Math.abs(x - from) < 0.7)
      .sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
    const others = [...stands].flatMap(([id, solids]) =>
      id === belt.id ? solids.filter(({ slot }) => slot === 'chain-cover' || slot.startsWith('tag')) : solids,
    );
    // With room for another name beside it to grow (names.ts), or else without; two emitters on one belt need all there is.
    const alone = parts.filter((other) => other.part === 'emitter' && zoneOf(other, parts)?.belt === belt).length === 1;
    const roomy = others.map((solid) => (alone && solid.slot.startsWith('tag') ? grown(solid, GROWS) : solid));
    return ([-1, 1] as const).flatMap((side) => {
      const wide = places.filter((x) => isFree(named, side, x, roomy));
      const free = wide.length > 0 ? wide : places.filter((x) => isFree(named, side, x, others));
      const beside = free.length > 0 ? free : places.filter((x) => isFree(named, side, x, others, true));
      const lost = beside.map((x) => lostAt(named, side, x));
      const x = beside[lost.indexOf(Math.min(...lost))];
      return x === undefined
        ? []
        : beltPlate(named, side, x).map((p) => {
            const at = rotate(belt.pose.q, p.at).map((v, i) => v + belt.pose.p[i]! - view.pose.p[i]!) as unknown as Vec3;
            const slot = p.slot.replace(/^tag-/, 'tag-rail');
            return { ...p, slot, at: rotate(back, at), q: turned(back, turned(belt.pose.q, p.q ?? [0, 0, 0, 1])) };
          });
    });
  }
  const turnTo = (eye: Vec3, at?: Vec3): void => {
    const sensors = new Map(parts.filter(({ part }) => part === 'sensor').map((view) => [view.id, solidsOf(view, model(view, eye) ?? [])]));
    // A bin round the end of a conveyor is wider than its volume: where that hides a stack light from who looks, it goes on the rails.
    for (const view of at ? parts : []) {
      const bin = ways.get(view.id)?.bin;
      if (!at || !bin?.mouth.over || bin.mouth.perched) continue;
      const lamps = parts.flatMap(({ id, part }) =>
        part === 'stack-light' ? stands.get(id)!.filter(({ slot }) => /^(ring|cap)/.test(slot)) : [],
      );
      const hides = (solids: readonly Solid[]) =>
        lamps.filter(({ min, max }) => {
          const middle: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
          return solids.some((solid) => blocks(middle, at, solid));
        }).length;
      if (hides(stands.get(view.id)!) <= hides([publishedSolid(view)])) continue;
      ways.set(view.id, { ...ways.get(view.id), bin: binPlace(view, parts, true)! });
      stands.set(view.id, solidsAt(view));
      // Its posts are then where a guide would be.
      for (const belt of belts)
        if (depthOf(publishedSolid(belt), publishedSolid(view)) > 0) out.set(belt.id, { ...out.get(belt.id)!, guides: [false, false] });
    }
    // The names of the emitters on the rails find their place after those of the belts.
    const now = new Map(
      [...stands].map(([id, solids]) => [id, sensors.get(id) ?? solids.filter(({ slot }) => !slot.startsWith('tag-rail'))]),
    );
    for (const belt of crowded) {
      // Of the belt itself only what stands in front of a rail.
      const others = [...now].flatMap(([id, solids]) => (id === belt.id ? solids.filter(({ slot }) => slot === 'chain-cover') : solids));
      const near = (side: 1 | -1) => freeFrom(belt, side, others) ?? freeFrom(belt, side, others, true);
      const { plates, ...rest } = out.get(belt.id)!;
      out.set(belt.id, { ...rest, plates: [near(-1) ?? plates[0], near(1) ?? plates[1]] });
    }
    // A name that something hides from there goes to the first free place where nothing does: a sensor on the rail, or, for who stands
    // `at` a place, any machine between the two, where it is at rest.
    const before = new Map(at ? [...now].map(([id, solids]) => [id, rest.get(id) ?? solids]) : sensors);
    /** How many of nine points of each piece of a plate are hidden there. */
    const lostAt = (belt: PartView, side: 1 | -1, x: number): number => {
      const hiding = [...before].flatMap(([id, solids]) => (id === belt.id ? [] : solids));
      let lost = 0;
      for (const { min, max } of solidsOf(belt, beltPlate(belt, side, x)))
        for (const u of [0.1, 0.5, 0.9])
          for (const v of [0.2, 0.5, 0.8]) {
            const from: Vec3 = [min[0] + u * (max[0] - min[0]), min[1] + v * (max[1] - min[1]), min[2] + u * (max[2] - min[2])];
            const to: Vec3 = at ?? [from[0] + eye[0], from[1] + eye[1], from[2] + eye[2]];
            if (hiding.some((solid) => blocks(from, to, solid))) lost += 1;
          }
      return lost;
    };
    for (const belt of belts) {
      const side = rotate(conjugate(belt.pose.q), eye)[2] < 0 ? -1 : 1;
      const { plates, ...others } = out.get(belt.id)!;
      const k = side === -1 ? 0 : 1;
      if (lostAt(belt, side, plates[k]) > 0) {
        const round = [...now].flatMap(([id, solids]) => (id === belt.id ? [] : solids));
        const x = [...platesOf(belt), ...platesNearEnd(belt)].find((x) => lostAt(belt, side, x) === 0 && isFree(belt, side, x, round));
        if (x !== undefined) out.set(belt.id, { ...others, plates: k === 0 ? [x, plates[1]] : [plates[0], x] });
      }
      const [back, front] = out.get(belt.id)!.plates;
      now.set(belt.id, [
        ...now.get(belt.id)!.filter(({ slot }) => !slot.startsWith('tag')),
        ...solidsOf(belt, [...beltPlate(belt, -1, back), ...beltPlate(belt, 1, front)]),
      ]);
    }
    for (const view of parts) {
      const found = zones.has(view.id) && !gated.has(view.id) ? zoneOf(view, parts) : null;
      if (!found) continue;
      const plates = railName(view, found.belt, now, lostAt);
      zones.set(view.id, { ...found.zone, plates });
      now.set(view.id, [...now.get(view.id)!, ...solidsOf(view, plates)]);
    }
  };
  return { belts: out, zones, turnTo };
}

export interface ScenePlan {
  belts: ReadonlyMap<string, BeltLayout>;
  /** Of each emitter that has one: where the rails of the belt under it are. */
  gates: ReadonlyMap<string, Gate>;
  /** Of each emitter over a belt: that belt, and the name on its rails of one that has no gate. */
  zones: ReadonlyMap<string, Zone>;
  /** Of each conveyor with a stop under it, of each bin, and of each stop and pusher: how it makes room. */
  ways: ReadonlyMap<string, Way>;
  /**
   * Once it is known from where the scene is looked at (`eye` of ModelContext, and the place `at` which who looks stands), finds a place
   * for the plates that had none.
   */
  turnTo(eye: Vec3, at?: Vec3): void;
  /** What stands at every place of what moves, but for its name plates. */
  moving: readonly Solid[];
  /** How the plates are shown to who looks, once that is known (`showNames` in index.ts). */
  names: ReadonlyMap<string, ReadonlyMap<string, NameFit>>;
  /** Where who looks stands, as `from` of ModelContext. */
  from?: Vec3;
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
  const swept = sweep(strokes, bodiesOf(placed));
  const moving = [...swept.values()].flat().filter(({ slot }) => !slot.startsWith('tag'));
  const plan: ScenePlan = { ...work(parts, strokes, swept, placed, gates, ways), gates, ways, moving, names: new Map() };
  PLANS.set(parts, plan);
  return plan;
}
