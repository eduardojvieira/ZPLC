/**
 * Where each belt of a scene has its motor (PL-10, PL-11): the first way to drive it (`drivesOf`) that is clear of the other machines, of
 * its own legs and of the motors chosen before it. It depends on where the parts stand, which a scene does not change while it runs, so
 * it is worked out once and kept.
 */
import type { PartView } from '../../contracts';
import { depthOf, grown, publishedSolid, solidsOf, type Solid } from './clearance';
import { drivePieces, drivesOf } from './conveyors';
import type { Drive, Piece } from './shared';

/** Pieces may touch, and a plate may bite this much into what stands beside it. */
const TOUCH = 0.004;
/** What moves (a blade, a jaw) is given this much room round where it stands when the scene opens. */
const ROOM = 0.06;
/** The parts whose pose changes while the scene runs: they are known by their id, or the drives would be worked out at every step. */
// ponytail: a part of these kinds that is moved in the editor is not looked at again until another part moves; key on the scene if it matters
const MOVES = /stop|pusher|divert|align|gantry|pick|palletizer|crane|lift|door|machining|turntable|chain|jaw|grip/;

/** The pieces of a part, with everything it needs of the scene but a drive. */
export type Model = (view: PartView) => Piece[] | null;

function work(parts: readonly PartView[], model: Model): ReadonlyMap<string, Drive> {
  const out = new Map<string, Drive>();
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
    const mine = (slots: RegExp) => own.filter((solid) => slots.test(solid.slot));
    const [legs, plates] = [mine(/^(leg|foot|brace)/), mine(/^tag/)];
    const chosen = drivesOf(belt).find((drive) =>
      solidsOf(belt, drivePieces(belt, drive)).every(
        (solid) =>
          others.every((other) => depthOf(solid, other) <= TOUCH) &&
          (solid.slot.startsWith('motor') ? legs : solid.slot === 'chain-cover' ? plates : []).every((s) => depthOf(solid, s) <= TOUCH),
      ),
    );
    if (!chosen) continue;
    out.set(belt.id, chosen);
    own.push(...solidsOf(belt, drivePieces(belt, chosen)));
  }
  return out;
}

let known: { parts: readonly PartView[]; key: string; drives: ReadonlyMap<string, Drive> } | undefined;

/** The drive of each belt, by its id; a belt with no room for a motor has none. */
export function drivesIn(parts: readonly PartView[], model: Model): ReadonlyMap<string, Drive> {
  if (known?.parts === parts) return known.drives; // the other belts of the same snapshot
  const key = JSON.stringify(parts.map(({ id, part, pose }) => (MOVES.test(part) ? [id, part] : [id, part, pose.p, pose.q, pose.size])));
  if (known?.key !== key) known = { parts, key, drives: work(parts, model) };
  known.parts = parts;
  return known.drives;
}
