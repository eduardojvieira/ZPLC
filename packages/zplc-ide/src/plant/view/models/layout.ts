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
import { conjugate, isClear, rotate, type BeltLayout, type Gate, type Piece } from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** The room round a machine that moves: its places are known every 5 cm. */
const ROOM = 0.03;
/** The room round a name plate: one beside another is read as two. */
const ROUND = 0.02;

/** The pieces of a part, with everything it needs of the scene but a drive; `eye` as in ModelContext, or both ways without it. */
export type Model = (view: PartView, eye?: Vec3) => Piece[] | null;

function work(parts: readonly PartView[], strokes: readonly PartView[], model: Model): Pick<ScenePlan, 'belts' | 'turnTo'> {
  const out = new Map<string, BeltLayout>();
  const belts = parts.filter((view) => view.part === 'belt');
  /** The belts with a side on which no place is free while a sensor may have its plate on either side of it. */
  const crowded: PartView[] = [];
  if (belts.length === 0) return { belts: out, turnTo: () => undefined };
  const solidsAt = (view: PartView): Solid[] => {
    const pieces = model(view);
    return pieces ? solidsOf(view, pieces) : [publishedSolid(view)];
  };
  const stands = new Map<string, Solid[]>(parts.map((view) => [view.id, solidsAt(view)]));
  // Most pieces of a machine stay where they are while one of them moves: each place is kept once.
  for (const id of new Set(strokes.map((view) => view.id))) {
    const places = [stands.get(id) ?? [], ...strokes.filter((view) => view.id === id).map(solidsAt)].flat();
    const once = new Map(places.map((solid) => [[...solid.min, ...solid.max].map((v) => Math.round(v * 200)).join(), solid]));
    stands.set(
      id,
      [...once.values()].map((solid) => grown(solid, ROOM)),
    );
  }
  const everywhere = [...parts, ...strokes];
  /** Whether a plate has room there; `close` lets it stand right beside a machine, but never beside another plate. */
  const isFree = (belt: PartView, side: 1 | -1, x: number, others: readonly Solid[], close = false): boolean =>
    solidsOf(belt, beltPlate(belt, side, x)).every((solid) =>
      others.every((other) =>
        close && !other.slot.startsWith('tag') ? depthOf(solid, other) <= TOUCH : depthOf(grown(solid, ROUND), other) <= 0,
      ),
    );
  const freeFrom = (belt: PartView, side: 1 | -1, others: readonly Solid[], close = false): number | undefined =>
    platesOf(belt).find((x) => isFree(belt, side, x, others, close));
  for (const belt of belts) {
    const own = stands.get(belt.id)!;
    const others = [...stands].flatMap(([id, solids]) => (id === belt.id ? [] : solids));
    const legs = own.filter((solid) => /^(leg|foot|brace)/.test(solid.slot));
    const free = [freeFrom(belt, -1, others), freeFrom(belt, 1, others)] as const;
    if (free.includes(undefined)) crowded.push(belt);
    const plates = [free[0] ?? platesOf(belt)[0]!, free[1] ?? platesOf(belt)[0]!] as const;
    const named = [...solidsOf(belt, beltPlate(belt, -1, plates[0])), ...solidsOf(belt, beltPlate(belt, 1, plates[1]))];
    const drive = drivesOf(belt).find((drive) =>
      solidsOf(belt, drivePieces(belt, drive)).every(
        (solid) =>
          others.every((other) => depthOf(solid, other) <= TOUCH) &&
          (solid.slot.startsWith('motor') ? legs : solid.slot === 'chain-cover' ? named : []).every((s) => depthOf(solid, s) <= TOUCH),
      ),
    );
    const [lo, hi] = [guideRoom(belt, -1), guideRoom(belt, 1)];
    const guides = [isClear(belt, everywhere, ...lo), isClear(belt, everywhere, ...hi)] as const;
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
  const plan = { ...work(parts, strokes, model), gates };
  PLANS.set(parts, plan);
  return plan;
}
