/**
 * Workpieces and the nails of a pallet (PL-10). A plastic workpiece is moulded: broken edges, thin walls round a pocket with the marks of
 * the pins that pushed it out, and the line where the two halves of the mould met. A metal one is machined: chamfered edges, the passes
 * of the cutter over the top, a bore and four holes round it. One geometry of a unit box for each, scaled to every item as the carton is
 * (carton.ts), whose shades multiply the colour of the item. Pure, and inside the unit box, as an item is drawn inside its collision box.
 */
import type { BodyPose, Vec3 } from '../contracts';
import type { CartonMesh } from './carton';
import { composeMatrix, palletBoxes } from './geometry';
import { rotate } from './models/shared';

/** How far the faces stand in from the unit box, so that what lies on them stays inside, and the step between what lies on them. */
const INSET = 0.004;
const STEP = 0.0012;
const H = 0.5 - INSET;

/** How far in the edges are broken; the pocket of a moulded part: how far from the middle its walls are at the top, and how deep it is. */
const SHAPE = { plastic: { edge: 0.03 }, metal: { edge: 0.018 }, pocket: { half: 0.38, floor: 0.35, depth: 0.09 } } as const;

export function workpieceMesh(kind: 'plastic' | 'metal'): CartonMesh {
  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  /** A flat convex face, its corners in either order: it is turned to look along `out`. */
  const face = (points: readonly Vec3[], out: Vec3, shade: number): void => {
    const [p, q, r] = points as [Vec3, Vec3, Vec3];
    const [u, v] = [q, r].map((to) => to.map((x, i) => x - p[i]!)) as [number[], number[]];
    const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const ordered = cross.reduce((s, c, i) => s + c * out[i]!, 0) >= 0 ? points : [...points].reverse();
    const first = position.length / 3;
    const long = Math.hypot(...out);
    for (const at of ordered) {
      position.push(...at);
      normal.push(...out.map((c) => c / long));
      colour.push(shade, shade, shade);
    }
    for (let i = 2; i < ordered.length; i++) index.push(first, first + i - 1, first + i);
  };
  const { edge } = SHAPE[kind];
  const inner = H - edge;
  const point = (axis: number, along: number, a: number, b: number): Vec3 => {
    const at: [number, number, number] = [0, 0, 0];
    at[axis] = along;
    at[(axis + 1) % 3] = a;
    at[(axis + 2) % 3] = b;
    return at;
  };
  const rect = (axis: number, along: number, [a0, a1]: readonly [number, number], [b0, b1]: readonly [number, number]): Vec3[] => [
    point(axis, along, a0, b0),
    point(axis, along, a1, b0),
    point(axis, along, a1, b1),
    point(axis, along, a0, b1),
  ];
  const outOf = (axis: number, sign: number): Vec3 => point(axis, sign, 0, 0);
  // The six faces, all but the top of a moulded part; then the broken edges and corners between them, which catch the light.
  const bright = kind === 'metal' ? 1.25 : 1.12;
  for (const axis of [0, 1, 2])
    for (const sign of [1, -1]) {
      if (!(kind === 'plastic' && axis === 1 && sign === 1))
        face(rect(axis, sign * H, [-inner, inner], [-inner, inner]), outOf(axis, sign), 1);
      for (const other of [1, -1]) {
        const next = (axis + 1) % 3;
        const corner = (end: number, onAxis: boolean): Vec3 => {
          const at: [number, number, number] = [0, 0, 0];
          at[axis] = sign * (onAxis ? H : inner);
          at[next] = other * (onAxis ? inner : H);
          at[(axis + 2) % 3] = end * inner;
          return at;
        };
        const out: [number, number, number] = [0, 0, 0];
        out[axis] = sign;
        out[next] = other;
        face([corner(-1, true), corner(1, true), corner(1, false), corner(-1, false)], out, bright);
      }
    }
  for (const x of [1, -1])
    for (const y of [1, -1])
      for (const z of [1, -1])
        face(
          [
            [x * H, y * inner, z * inner],
            [x * inner, y * H, z * inner],
            [x * inner, y * inner, z * H],
          ],
          [x, y, z],
          bright,
        );
  const disc = (x: number, z: number, r: number, y: number, shade: number): void =>
    face(
      Array.from({ length: 16 }, (_, i): Vec3 => [x + r * Math.cos((i / 8) * Math.PI), y, z + r * Math.sin((i / 8) * Math.PI)]),
      [0, 1, 0],
      shade,
    );
  if (kind === 'plastic') {
    const { half, floor, depth } = SHAPE.pocket;
    const low = H - depth;
    // The rim, the four walls, a little drawn in towards the floor so that the part came out of its mould, and the floor in their shade.
    for (const sign of [1, -1]) {
      face(
        [
          [-inner, H, sign * half],
          [inner, H, sign * half],
          [inner, H, sign * inner],
          [-inner, H, sign * inner],
        ],
        [0, 1, 0],
        1,
      );
      face(
        [
          [sign * half, H, -half],
          [sign * inner, H, -half],
          [sign * inner, H, half],
          [sign * half, H, half],
        ],
        [0, 1, 0],
        1,
      );
      const wall = [depth, half - floor] as const;
      face(
        [
          [-half, H, sign * half],
          [half, H, sign * half],
          [floor, low, sign * floor],
          [-floor, low, sign * floor],
        ],
        [0, wall[1], -sign * wall[0]],
        0.82,
      );
      face(
        [
          [sign * half, H, -half],
          [sign * half, H, half],
          [sign * floor, low, floor],
          [sign * floor, low, -floor],
        ],
        [-sign * wall[0], wall[1], 0],
        0.82,
      );
    }
    face(
      [
        [-floor, low, -floor],
        [floor, low, -floor],
        [floor, low, floor],
        [-floor, low, floor],
      ],
      [0, 1, 0],
      0.88,
    );
    for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) disc(x, z, 0.035, low + STEP, 0.76);
    // The line where the halves of the mould met, round the four sides.
    for (const axis of [0, 2])
      for (const sign of [1, -1]) {
        const strip = (a: number, b: number): Vec3 => (axis === 0 ? [sign * (H + STEP), b, a] : [a, b, sign * (H + STEP)]);
        face([strip(-inner, -0.056), strip(inner, -0.056), strip(inner, -0.05), strip(-inner, -0.05)], outOf(axis, sign), 0.72);
      }
  } else {
    // The passes of the cutter, a bore with its bright rim, and four holes.
    const passes = 9;
    for (let i = 0; i < passes; i += 2) {
      const [a, b] = [i, i + 1].map((k) => -inner + (2 * inner * k) / passes) as [number, number];
      face(rect(1, H + STEP, [a, b], [-inner, inner]), [0, 1, 0], 0.9);
    }
    disc(0, 0, 0.21, H + 2 * STEP, 1.25);
    disc(0, 0, 0.18, H + 2.6 * STEP, 0.28);
    for (const x of [-0.34, 0.34])
      for (const z of [-0.34, 0.34]) {
        disc(x, z, 0.055, H + 2 * STEP, 1.2);
        disc(x, z, 0.042, H + 2.6 * STEP, 0.25);
      }
  }
  return {
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    colour: Float32Array.from(colour),
    index: Uint16Array.from(index),
  };
}

/** The nails of one pallet: two through each of its five deck boards into each of its three runners. */
export const NAILS = 30;
/** Bare iron, dark on the wood in every display mode. */
export const NAIL_COLOUR = 0x3a3d42;
const NAIL = { head: 0.011, thick: 0.001 } as const;

/** Where the head of each nail is, from the middle of the pallet: flush with the top of the boards. */
export function palletNails(size: Vec3): Vec3[] {
  const boxes = palletBoxes(size);
  const y = size[1] / 2 - NAIL.thick / 2;
  return boxes.slice(0, 5).flatMap((board) =>
    boxes.slice(5).flatMap((runner) =>
      // Not one behind the other along the grain, as a board splits there.
      [-1, 1].map((k): Vec3 => [board.centre[0] + k * board.size[0] * 0.24, y, runner.centre[2] + k * runner.size[2] * 0.2]),
    ),
  );
}

/** The heads of the nails of every pallet, `NAILS` matrices for each in the order of the items: bars of the mesh its boards are of. */
export function palletNailMatrices(items: readonly BodyPose[], out?: Float32Array): Float32Array {
  const pallets = items.filter((i) => i.kind === 'pallet');
  const m = out && out.length >= pallets.length * NAILS * 16 ? out : new Float32Array(pallets.length * NAILS * 16);
  // A hair over the wood, or the two would fight for the same place; no more than the rounding of what lies on it.
  pallets.forEach((p, i) =>
    palletNails(p.size).forEach((at, k) => {
      const o = rotate(p.q, [at[0], at[1] + 0.0004, at[2]]);
      composeMatrix([p.p[0] + o[0], p.p[1] + o[1], p.p[2] + o[2]], p.q, [NAIL.head, NAIL.thick, NAIL.head], m, (i * NAILS + k) * 16);
    }),
  );
  return m;
}
