/**
 * What a part draws because of what stands round it (PL-10, PL-11, PL-20). Of each belt: where it has its motor and its name plates, the
 * first way to drive it (`drivesOf`) that is clear of the other machines, of its own legs and of the motors chosen before it, and the
 * first place on each rail that is free; and on which of its sides a guide has room. Of each emitter: whether a gate has room over the
 * belt. It is worked out once, from the scene at rest and from every place that a machine reaches (../rehearsal.ts), so none of it
 * depends on the moment: nothing that is bolted down moves, comes or goes while the scene runs.
 */
import type { PartView } from '../../contracts';
import { depthOf, grown, publishedSolid, solidsOf, type Solid } from './clearance';
import { beltPlate, drivePieces, drivesOf, guideRoom, platesOf } from './conveyors';
import { gateRails } from './flow';
import { isClear, type BeltLayout, type Gate, type Piece } from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** The room round a machine that moves: its places are known every 5 cm. */
const ROOM = 0.03;
/** The room round a name plate: one beside another is read as two. */
const ROUND = 0.02;

/** The pieces of a part, with everything it needs of the scene but a drive. */
export type Model = (view: PartView) => Piece[] | null;

function work(parts: readonly PartView[], strokes: readonly PartView[], model: Model): ReadonlyMap<string, BeltLayout> {
  const out = new Map<string, BeltLayout>();
  const belts = parts.filter((view) => view.part === 'belt');
  if (belts.length === 0) return out;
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
  for (const belt of belts) {
    const own = stands.get(belt.id)!;
    const others = [...stands].flatMap(([id, solids]) => (id === belt.id ? [] : solids));
    const legs = own.filter((solid) => /^(leg|foot|brace)/.test(solid.slot));
    const plateAt = (side: 1 | -1): number => {
      const places = platesOf(belt);
      const free = (x: number) =>
        solidsOf(belt, beltPlate(belt, side, x)).every((solid) => others.every((other) => depthOf(grown(solid, ROUND), other) <= 0));
      return places.find(free) ?? places[0]!;
    };
    const plates = [plateAt(-1), plateAt(1)] as const;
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
  return out;
}

export interface ScenePlan {
  belts: ReadonlyMap<string, BeltLayout>;
  /** Of each emitter that has one: where the rails of the belt under it are. */
  gates: ReadonlyMap<string, Gate>;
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
  const plan = { belts: work(parts, strokes, model), gates };
  PLANS.set(parts, plan);
  return plan;
}
