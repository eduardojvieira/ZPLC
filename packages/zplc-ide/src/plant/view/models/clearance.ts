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

const place = (view: PartView, slot: string, centre: Vec3, half: Vec3): Solid => {
  const c = rotate(view.pose.q, centre);
  const turned = ([0, 1, 2] as const).map((axis) => {
    const edge: [number, number, number] = [0, 0, 0];
    edge[axis] = half[axis];
    return rotate(view.pose.q, edge);
  });
  const reach = (i: number) => turned.reduce((sum, edge) => sum + Math.abs(edge[i]!), 0);
  const corner = (sign: 1 | -1) => [0, 1, 2].map((i) => view.pose.p[i]! + c[i]! + sign * reach(i)) as unknown as Vec3;
  return { part: view.id, slot, min: corner(-1), max: corner(1) };
};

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
      const r = shape.radius;
      return shape.points.slice(1).flatMap((to, k) => {
        const from = shape.points[k]!;
        const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / STEP));
        return Array.from({ length: steps + 1 }, (_, s) => {
          const local = [0, 1, 2].map((i) => from[i]! + ((to[i]! - from[i]!) * s) / steps) as unknown as Vec3;
          const turned = piece.q ? rotate(piece.q, local) : local;
          return place(view, piece.slot, [0, 1, 2].map((i) => piece.at[i]! + turned[i]!) as unknown as Vec3, [r, r, r]);
        });
      });
    });
}

/** How deep two boxes are in each other, in metres: the least they would have to move apart along one axis; negative when apart. */
export const depthOf = (a: Solid, b: Solid): number =>
  Math.min(...[0, 1, 2].map((i) => Math.min(a.max[i]!, b.max[i]!) - Math.max(a.min[i]!, b.min[i]!)));

/** Whether a box stands between two points: the straight line from one to the other goes through it. */
export function blocks(from: Vec3, to: Vec3, { min, max }: Solid): boolean {
  let [enter, leave] = [0, 1];
  for (let i = 0; i < 3; i++) {
    const way = to[i]! - from[i]!;
    if (Math.abs(way) < 1e-9) {
      if (from[i]! < min[i]! || from[i]! > max[i]!) return false;
      continue;
    }
    const [a, b] = [(min[i]! - from[i]!) / way, (max[i]! - from[i]!) / way];
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

/** A box with `margin` metres round it. */
export const grown = (solid: Solid, margin: number): Solid => ({
  ...solid,
  min: solid.min.map((v) => v - margin) as unknown as Vec3,
  max: solid.max.map((v) => v + margin) as unknown as Vec3,
});
