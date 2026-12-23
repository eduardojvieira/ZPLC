/**
 * The carton (PL-10): a box of corrugated board with its flaps closed over the top, the tape along their seam and down both ends, and
 * the plain marks that say which way is up, to keep it dry and to handle it with care. One geometry of a unit box that every carton
 * scales to its own size; the shades below multiply the colour of the board, so it needs no texture and looks the same at every level.
 * Pure, and inside the unit box, as an item is drawn inside its collision box.
 */
import type { Vec3 } from '../contracts';

const SHADE = { board: 1, edge: 0.72, tape: 1.34, seam: 0.45, ink: 0.3 } as const;
/** How far the bare box stands in from the unit box, so that what lies on it stays inside, and the steps between what lies on it. */
const INSET = 0.004;
const STEP = 0.0012;

export interface CartonMesh {
  position: Float32Array;
  normal: Float32Array;
  colour: Float32Array;
  index: Uint16Array;
}

type Quad = readonly [Vec3, Vec3, Vec3, Vec3];

/** One face of the box to draw on: `u` to the right and `v` up as it is looked at, both from -0.5 to 0.5, and `out` from it. */
interface Face {
  u: Vec3;
  v: Vec3;
  out: Vec3;
}
const TOP: Face = { u: [1, 0, 0], v: [0, 0, -1], out: [0, 1, 0] };
const SIDES: readonly Face[] = [
  { u: [1, 0, 0], v: [0, 1, 0], out: [0, 0, 1] },
  { u: [-1, 0, 0], v: [0, 1, 0], out: [0, 0, -1] },
];
const ENDS: readonly Face[] = [
  { u: [0, 0, -1], v: [0, 1, 0], out: [1, 0, 0] },
  { u: [0, 0, 1], v: [0, 1, 0], out: [-1, 0, 0] },
];

export function cartonMesh(): CartonMesh {
  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const add = (points: readonly Vec3[], n: Vec3, shades: readonly number[]): void => {
    const first = position.length / 3;
    points.forEach((p, i) => {
      position.push(...p);
      normal.push(...n);
      const s = shades[i % shades.length]!;
      colour.push(s, s, s);
    });
    for (let i = 2; i < points.length; i++) index.push(first, first + i - 1, first + i);
  };
  const on = (f: Face, u: number, v: number, level: number): Vec3 =>
    [0, 1, 2].map((i) => f.u[i]! * u + f.v[i]! * v + f.out[i]! * (0.5 - INSET + level * STEP)) as unknown as Vec3;
  /** A rectangle on a face from (u0, v0) to (u1, v1). */
  const patch = (f: Face, u0: number, v0: number, u1: number, v1: number, shade: number, level = 1): void => {
    const quad: Quad = [on(f, u0, v0, level), on(f, u1, v0, level), on(f, u1, v1, level), on(f, u0, v1, level)];
    add(quad, f.out, [shade]);
  };
  const shape = (f: Face, points: ReadonlyArray<readonly [number, number]>, shade: number, level = 1): void =>
    add(
      points.map(([u, v]) => on(f, u, v, level)),
      f.out,
      [shade],
    );

  // The six faces: the board, a little darker towards the floor of each side, with worn edges all round.
  const h = 0.5 - INSET;
  const under: Face = { u: [1, 0, 0], v: [0, 0, 1], out: [0, -1, 0] };
  for (const f of [TOP, under, ...SIDES, ...ENDS]) {
    add(
      [on(f, -h, -h, 0), on(f, h, -h, 0), on(f, h, h, 0), on(f, -h, h, 0)],
      f.out,
      f === TOP || f === under ? [SHADE.board] : [0.93, 0.93, 1, 1],
    );
    const e = 0.006;
    patch(f, -h, -h, h, -h + e, SHADE.edge, 0.5);
    patch(f, -h, h - e, h, h, SHADE.edge, 0.5);
    patch(f, -h, -h, -h + e, h, SHADE.edge, 0.5);
    patch(f, h - e, -h, h, h, SHADE.edge, 0.5);
  }
  // The two long flaps meet along the middle of the top; the short ones show as a line across each end under them.
  patch(TOP, -h, -0.004, h, 0.004, SHADE.seam);
  // The tape over the seam, and down each end.
  const tape = 0.085;
  patch(TOP, -h, -tape, h, tape, SHADE.tape, 2);
  patch(TOP, -h, -0.0015, h, 0.0015, SHADE.board, 2.5);
  for (const f of ENDS) {
    patch(f, -tape, 0.24, tape, h, SHADE.tape, 2);
    // The mouth of the flaps under the tape, where the end closes.
    patch(f, -h, h - 0.02, h, h - 0.013, SHADE.seam);
  }
  // On both sides: two arrows over a line (this way up), an umbrella (keep dry) and a glass (fragile).
  for (const f of SIDES) {
    const [x, y, s] = [0.14, -0.27, 0.1];
    for (const dx of [0, 0.085]) {
      shape(
        f,
        [
          [x + dx - 0.033, y + 0.11],
          [x + dx + 0.033, y + 0.11],
          [x + dx, y + 0.19],
        ],
        SHADE.ink,
      );
      patch(f, x + dx - 0.01, y + 0.02, x + dx + 0.01, y + 0.115, SHADE.ink);
    }
    patch(f, x - 0.04, y, x + 0.125, y + 0.01, SHADE.ink);
    const [ux, uy] = [x + 0.2, y + 0.1];
    shape(
      f,
      Array.from(
        { length: 9 },
        (_, i) => [ux + Math.cos((i / 8) * Math.PI) * s * 0.55, uy + Math.sin((i / 8) * Math.PI) * s * 0.75] as const,
      ),
      SHADE.ink,
    );
    patch(f, ux - 0.005, y + 0.01, ux + 0.005, uy, SHADE.ink);
    patch(f, ux - 0.026, y, ux + 0.005, y + 0.012, SHADE.ink);
    const gx = x + 0.29;
    shape(
      f,
      [
        [gx - 0.012, y + 0.085],
        [gx + 0.012, y + 0.085],
        [gx + 0.034, y + 0.18],
        [gx - 0.034, y + 0.18],
      ],
      SHADE.ink,
    );
    patch(f, gx - 0.005, y + 0.01, gx + 0.005, y + 0.09, SHADE.ink);
    patch(f, gx - 0.028, y, gx + 0.028, y + 0.012, SHADE.ink);
  }
  return {
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    colour: Float32Array.from(colour),
    index: Uint16Array.from(index),
  };
}
