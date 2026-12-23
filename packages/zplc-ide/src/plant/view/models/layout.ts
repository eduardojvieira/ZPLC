/**
 * Where each belt of a scene has its motor and its name plates (PL-10, PL-11, PL-20): the first way to drive it (`drivesOf`) that is
 * clear of the other machines, of its own legs and of the motors chosen before it, and the first place on each rail that is free.
 * It depends on where the parts stand, which a scene does not change while it runs, so it is worked out once and kept.
 */
import type { PartView } from '../../contracts';
import { depthOf, grown, publishedSolid, solidsOf, type Solid } from './clearance';
import { beltPlate, drivePieces, drivesOf, platesOf } from './conveyors';
import type { BeltLayout, Piece } from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** What moves (a blade, a jaw) is given this much room round where it stands when the scene opens. */
const ROOM = 0.06;
/** The room round a name plate: one beside another is read as two. */
const ROUND = 0.02;
/** The parts whose pose changes while the scene runs: they are known by their id, or the belts would be worked out at every step. */
// ponytail: a part of these kinds that is moved in the editor is not looked at again until another part moves
export const MOVES = /stop|pusher|divert|align|gantry|beam|pick|palletizer|plate|crane|mast|lift|door|machining|turntable|chain|jaw|grip/;

/** The pieces of a part, with everything it needs of the scene but a drive. */
export type Model = (view: PartView) => Piece[] | null;

function work(parts: readonly PartView[], model: Model): ReadonlyMap<string, BeltLayout> {
  const out = new Map<string, BeltLayout>();
  const belts = parts.filter((view) => view.part === 'belt');
  if (belts.length === 0) return out;
  const stands = new Map<string, Solid[]>(
    parts.map((view) => {
      const pieces = model(view);
      const solids = pieces ? solidsOf(view, pieces) : [publishedSolid(view)];
      return [view.id, MOVES.test(view.part) ? solids.map((solid) => grown(solid, ROOM)) : solids];
    }),
  );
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
    out.set(belt.id, { drive: drive ?? null, plates });
    stands.set(belt.id, [
      ...own.filter((solid) => !solid.slot.startsWith('tag')),
      ...named,
      ...(drive ? solidsOf(belt, drivePieces(belt, drive)) : []),
    ]);
  }
  return out;
}

let known: { parts: readonly PartView[]; key: string; layouts: ReadonlyMap<string, BeltLayout> } | undefined;

/** The layout of each belt, by its id; a belt with no room for a motor has none. */
export function beltLayouts(parts: readonly PartView[], model: Model): ReadonlyMap<string, BeltLayout> {
  if (known?.parts === parts) return known.layouts; // the other belts of the same snapshot
  const key = JSON.stringify(parts.map(({ id, part, pose }) => (MOVES.test(part) ? [id, part] : [id, part, pose.p, pose.q, pose.size])));
  if (known?.key !== key) known = { parts, key, layouts: work(parts, model) };
  known.parts = parts;
  return known.layouts;
}
