/**
 * Composed part models (PRT-009, VIS-014, VIS-016): each part kind that has one is drawn as several bevelled pieces generated in
 * code, and the state of the part moves or shows pieces, so every state keeps a cue other than colour (VIS-003). A part kind with no
 * builder keeps the single shape of `partShape`.
 *
 * One file per family (plan-vis C1 to C7), so one writer can work on each family without touching another; `shared.ts` holds what
 * they all use. This module only joins the families.
 */
import type { PartView, Vec3 } from '../../contracts';
import { CONVEYORS } from './conveyors';
import { FLOW } from './flow';
import { planOf } from './layout';
import { MANIPULATORS } from './manipulators';
import { fitNames, withNames, type Onlooker } from './names';
import { OPERATOR } from './operator';
import { PROCESS } from './process';
import { controlStation } from '../controlStations';
import { SENSORS, sensorMount } from './sensors';
import { pieceExtent, type ModelContext, type ModelFamily, type Piece } from './shared';
import { STATIONS } from './stations';

export { BELT } from './conveyors';
export { EMITTER } from './flow';
export { PUSH_BUTTON } from './operator';
export { beamHit, beamSpot, SENSOR, sensorMount } from './sensors';
export { pieceExtent, rotate, type ModelContext, type Piece, type PieceShape, type Section } from './shared';

/** The families in the order of plan-vis C1 to C7. */
export const FAMILIES: readonly ModelFamily[] = [CONVEYORS, FLOW, SENSORS, OPERATOR, MANIPULATORS, STATIONS, PROCESS];

/** The model builders by the catalogue id a part view publishes: every family's together. */
export const MODELS: ModelFamily = Object.assign({}, ...FAMILIES);

const STILL: ModelContext = { travel: 0 };

/**
 * What the other parts of a scene mean to the model of `view`: where it is mounted, the station it stands in, what is in its way. `parts`
 * is the scene at rest, not of this moment, and its plan is made once for the list: `planScene` makes it with the strokes of what moves.
 */
export function contextOf(view: PartView, parts: readonly PartView[], travel = 0): ModelContext {
  const { belts, gates, zones, ways, names: shown, from } = planScene(parts);
  const [layout, gate, zone, names] = [belts.get(view.id), gates.get(view.id), zones.get(view.id), shown.get(view.id)];
  return {
    ...placeOf(view, parts),
    travel,
    ...(names ? { names } : {}),
    ...(from ? { from } : {}),
    ...(layout ? { layout } : {}),
    ...(gate ? { gate } : {}),
    ...(zone ? { zone } : {}),
    ...ways.get(view.id),
  };
}
/**
 * What a part means to the choice of the opening view (opening.ts). A bin counts as the volume that it is in the plant: how it is drawn
 * round the end of a conveyor, and the name on its walls, turn no view; and neither does the name of an emitter on a rail.
 */
export function viewContextOf(view: PartView, parts: readonly PartView[]): ModelContext {
  if (view.part === 'remover') return STILL;
  const context = contextOf(view, parts);
  if (view.part === 'emitter') delete context.zone;
  return context;
}
export const planScene = (parts: readonly PartView[], strokes?: readonly PartView[]) =>
  planOf(
    parts,
    (view, towards, way) => {
      // The plate and the cable of a sensor may be on either side of it: what is laid out round it leaves both free.
      const eyes: ReadonlyArray<Vec3 | undefined> = view.part === 'sensor' && !towards ? EYES : [towards];
      const pieces = eyes.map((eye) => partModel(view, { ...placeOf(view, parts), eye, ...way }));
      return pieces[0] ? pieces.flatMap((all) => all ?? []) : null;
    },
    strokes,
  );
/**
 * Has the names of a planned scene read by `who`, in the direction `eye` of ModelContext: each plate finds its place, and then its size
 * (names.ts). The opening view is chosen before, with the plates as they are made, so none of it turns a view.
 */
export function showNames(parts: readonly PartView[], eye: Vec3, who: Onlooker): void {
  const plan = planScene(parts);
  plan.names = new Map();
  plan.from = who.at;
  plan.turnTo(eye, who.at);
  plan.names = fitNames(parts, plan.strokes, (view) => partModel(view, { ...contextOf(view, parts), eye }) ?? [], who);
}
const EYES: readonly Vec3[] = [
  [1, 0, -1],
  [-1, 0, 1],
];
const placeOf = (view: PartView, parts: readonly PartView[]): ModelContext => ({
  travel: 0,
  mount: sensorMount(view, parts),
  station: controlStation(view, parts),
  parts,
});

/** The pieces of a part view, or null for a part kind drawn as a single shape. */
export function partModel(view: PartView, context: ModelContext = STILL): Piece[] | null {
  const pieces = MODELS[view.part]?.(view, context) ?? null;
  return pieces && context.names ? withNames(pieces, context.names) : pieces;
}

/**
 * The box that holds every piece of a model at rest (marks and beams included), in the part's frame; null for no model. With the
 * other parts of the snapshot, a sensor is measured on the bracket that mounts it to a belt.
 */
export function modelBounds(view: PartView, parts: readonly PartView[] = []): { min: Vec3; max: Vec3 } | null {
  const pieces = partModel(view, contextOf(view, parts));
  if (!pieces || pieces.length === 0) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of pieces) {
    const e = pieceExtent(p);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, p.at[i]! - e[i]!);
      max[i] = Math.max(max[i]!, p.at[i]! + e[i]!);
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
}
