/**
 * What stands where in a scene, as boxes along the axes of the world (PL-11): a model asks it before it puts a motor or a cable where
 * another machine may be. The shipped scenes are laid out in quarter turns, where such a box is exact; a turned part takes a little
 * more room than it needs. Pure.
 */
import type { PartView, Vec3 } from '../../contracts';
import { pieceExtent, rotate, type Piece } from './shared';

export interface Solid {
  part: string;
  slot: string;
  min: Vec3;
  max: Vec3;
}

/** How far apart the points of a cable are measured, in metres. */
const STEP = 0.02;

/** A point of a part, in the world. */
const placed = ({ pose: { p, q } }: PartView, at: Vec3): Vec3 => {
  const c = rotate(q, at);
  return [p[0] + c[0], p[1] + c[1], p[2] + c[2]];
};
/** How far a box of a part goes along each axis of the world, from its middle. */
const reachOf = ({ pose: { q } }: PartView, half: Vec3): Vec3 => {
  const [ex, ey, ez] = [rotate(q, [half[0], 0, 0]), rotate(q, [0, half[1], 0]), rotate(q, [0, 0, half[2]])];
  const reach = (i: 0 | 1 | 2) => Math.abs(ex[i]) + Math.abs(ey[i]) + Math.abs(ez[i]);
  return [reach(0), reach(1), reach(2)];
};
const solid = (part: string, slot: string, x: number, y: number, z: number, [rx, ry, rz]: Vec3): Solid => ({
  part,
  slot,
  min: [x - rx, y - ry, z - rz],
  max: [x + rx, y + ry, z + rz],
});
const place = (view: PartView, slot: string, centre: Vec3, half: Vec3): Solid =>
  solid(view.id, slot, ...placed(view, centre), reachOf(view, half));

/** The box a part publishes, for one that has no model of pieces. */
export const publishedSolid = (view: PartView): Solid =>
  place(view, 'body', [0, 0, 0], view.pose.size.map((v) => v / 2) as unknown as Vec3);

/** The boxes of the pieces of a part that are there; a cable or a hose is measured along its run, not by the box round all of it. */
export function solidsOf(view: PartView, pieces: readonly Piece[]): Solid[] {
  return pieces
    .filter((piece) => piece.visible)
    .flatMap((piece) => {
      const { shape } = piece;
      if (shape.kind !== 'tube') return [place(view, piece.slot, piece.at, pieceExtent(piece))];
      const half = reachOf(view, [shape.radius, shape.radius, shape.radius]);
      const points = shape.points.map((point) => {
        const [x, y, z] = piece.q ? rotate(piece.q, point) : point;
        return placed(view, [piece.at[0] + x, piece.at[1] + y, piece.at[2] + z]);
      });
      const run: Solid[] = [];
      for (let k = 1; k < points.length; k++) {
        const [[x, y, z], to] = [points[k - 1]!, points[k]!];
        const [dx, dy, dz] = [to[0] - x, to[1] - y, to[2] - z];
        // The noise of a turn must not add a step to a run that is a whole number of them.
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / STEP - 1e-9));
        for (let s = 0; s <= steps; s++)
          run.push(solid(view.id, piece.slot, x + (dx * s) / steps, y + (dy * s) / steps, z + (dz * s) / steps, half));
      }
      return run;
    });
}

/**
 * How deep two boxes are in each other, in metres: the least they would have to move apart along one axis; negative when apart. The plan
 * of a scene and its names ask this and `blocks` some million times, so they unpack nothing and make no array.
 */
export function depthOf(a: Solid, b: Solid): number {
  const m = a.min;
  const n = a.max;
  const o = b.min;
  const p = b.max;
  const x = (n[0] < p[0] ? n[0] : p[0]) - (m[0] > o[0] ? m[0] : o[0]);
  const y = (n[1] < p[1] ? n[1] : p[1]) - (m[1] > o[1] ? m[1] : o[1]);
  const z = (n[2] < p[2] ? n[2] : p[2]) - (m[2] > o[2] ? m[2] : o[2]);
  return x < y ? (x < z ? x : z) : y < z ? y : z;
}

/** Whether a box, with `margin` metres round it, stands between two points: the straight line from one to the other goes through it. */
export function blocks(from: Vec3, to: Vec3, box: Solid, margin = 0): boolean {
  let enter = 0;
  let leave = 1;
  for (let i = 0; i < 3; i++) {
    const at = from[i]!;
    const lo = box.min[i]! - margin;
    const hi = box.max[i]! + margin;
    const way = to[i]! - at;
    if (way < 1e-9 && way > -1e-9) {
      if (at < lo || at > hi) return false;
      continue;
    }
    const a = (lo - at) / way;
    const b = (hi - at) / way;
    const near = a < b ? a : b;
    const far = a < b ? b : a;
    if (near > enter) enter = near;
    if (far < leave) leave = far;
    if (enter >= leave) return false;
  }
  return enter < leave;
}

/**
 * Of all `solids`, those that can stand between any point of the box `at` and who looks at that point: from the place `eye`, or, `along`,
 * from
 * the same way for each point. One question for the middle of the box, with its own size for a margin, in place of one for each point.
 */
export function before(at: Solid, eye: Vec3, solids: readonly Solid[], along = false): Solid[] {
  const middle: Vec3 = [(at.min[0] + at.max[0]) / 2, (at.min[1] + at.max[1]) / 2, (at.min[2] + at.max[2]) / 2];
  const margin = Math.max(at.max[0] - at.min[0], at.max[1] - at.min[1], at.max[2] - at.min[2]) / 2 + 1e-6;
  const to: Vec3 = along ? [middle[0] + eye[0], middle[1] + eye[1], middle[2] + eye[2]] : eye;
  return solids.filter((solid) => blocks(middle, to, solid, margin));
}

/** A box with `margin` metres round it. */
export const grown = (solid: Solid, margin: number): Solid => ({
  ...solid,
  min: [solid.min[0] - margin, solid.min[1] - margin, solid.min[2] - margin],
  max: [solid.max[0] + margin, solid.max[1] + margin, solid.max[2] + margin],
});

/** The box round all of `solids`: what stays out of it touches none of them. */
export function roundAll(solids: readonly Solid[]): Solid {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const solid of solids)
    for (const i of [0, 1, 2] as const) {
      min[i] = Math.min(min[i], solid.min[i]);
      max[i] = Math.max(max[i], solid.max[i]);
    }
  return { part: '', slot: '', min, max };
}
