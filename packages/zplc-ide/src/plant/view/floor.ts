/**
 * The floor of the hall (PL-03), generated in code: sealed grey concrete, smooth, with faint clouds in its finish and the joints of its
 * slabs; the painted line of the walkway round the cell; and the darkening where the machines come near it (PL-02). Pure: pixels
 * and boxes, which the renderer turns into textures and meshes.
 */
import type { Vec3 } from '../contracts';
import type { Bounds } from './camera';
import { stream } from './hall';
import { pieceExtent, type Piece } from './models/shared';

/** One tile of the floor covers this many metres and holds this many pixels a side; a slab is half a tile. */
export const FLOOR_TILE_M = 8;
const SIZE = 512;

export interface Pixels {
  /** RGBA, one row after another. */
  data: Uint8Array;
  width: number;
  height: number;
}

/** Smooth noise from 0 to 1 that repeats every `cells` cells, on a grid of SIZE pixels. */
function clouds(cells: number, random: () => number): Float32Array {
  const lattice = Float32Array.from({ length: cells * cells }, random);
  const out = new Float32Array(SIZE * SIZE);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < SIZE; y++) {
    const v = (y / SIZE) * cells;
    const [y0, fy] = [Math.floor(v), ease(v % 1)];
    const [r0, r1] = [y0 * cells, ((y0 + 1) % cells) * cells];
    for (let x = 0; x < SIZE; x++) {
      const u = (x / SIZE) * cells;
      const [x0, fx] = [Math.floor(u), ease(u % 1)];
      const x1 = (x0 + 1) % cells;
      const top = lattice[r0 + x0]! * (1 - fx) + lattice[r0 + x1]! * fx;
      const bottom = lattice[r1 + x0]! * (1 - fx) + lattice[r1 + x1]! * fx;
      out[y * SIZE + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

/** The finish: how light each point is (a grey that the floor's own colour multiplies), and how rough (in green, as three reads it). */
export function floorFinish(): { colour: Pixels; roughness: Pixels } {
  const random = stream(20261223);
  const layers = [
    { map: clouds(5, random), weight: 0.45 },
    { map: clouds(13, random), weight: 0.3 },
    { map: clouds(37, random), weight: 0.17 },
    { map: clouds(128, random), weight: 0.08 },
  ];
  const colour = new Uint8Array(SIZE * SIZE * 4).fill(255);
  const roughness = new Uint8Array(SIZE * SIZE * 4).fill(255);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const n = layers.reduce((sum, { map, weight }) => sum + map[i]! * weight, 0) - 0.5; // about -0.35 to 0.35
    const [x, y] = [i % SIZE, Math.floor(i / SIZE)];
    const half = SIZE / 2;
    const joint = x % half === 0 || y % half === 0 ? 0.74 : x % half === 1 || y % half === 1 ? 0.93 : 1;
    colour.fill(Math.round(Math.min(1, 0.95 + n * 0.14) * joint * 255), i * 4, i * 4 + 3);
    roughness[i * 4 + 1] = Math.round(Math.min(1, 0.82 + n * 0.5 + (joint < 1 ? 0.15 : 0)) * 255);
  }
  return { colour: { data: colour, width: SIZE, height: SIZE }, roughness: { data: roughness, width: SIZE, height: SIZE } };
}

/** The strips of the painted line round the cell, `gap` out from the scene: a rectangle, open nowhere, 75 mm wide. */
export function walkwayLine(scene: Bounds, gap = 1.3): Array<{ size: Vec3; at: Vec3 }> {
  const width = 0.075;
  const [x0, x1] = [scene.min[0] - gap, scene.max[0] + gap];
  const [z0, z1] = [scene.min[2] - gap, scene.max[2] + gap];
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  return [
    { size: [x1 - x0 + width, 0, width], at: [cx, 0, z0] },
    { size: [x1 - x0 + width, 0, width], at: [cx, 0, z1] },
    { size: [width, 0, z1 - z0 - width], at: [x0, 0, cz] },
    { size: [width, 0, z1 - z0 - width], at: [x1, 0, cz] },
  ];
}

/** What a thing that stands near the floor covers of it: the four corners of its box seen from above, and the height of its underside. */
export interface Footprint {
  corners: ReadonlyArray<readonly [x: number, z: number]>;
  bottom: number;
}

/** The boxes that stand for a piece over the floor, in its own frame: one, or for a cable, which is thin and wanders, one a stretch. */
export function groundBoxes(p: Piece): Array<{ at: Vec3; half: Vec3 }> {
  if (p.shape.kind !== 'tube') return [{ at: [0, 0, 0], half: pieceExtent({ ...p, yaw: 0, q: undefined }) }];
  const { points, radius } = p.shape;
  return points.slice(1).map((b, i) => {
    const a = points[i]!;
    const [at, half] = [a.map((v, k) => (v + b[k]!) / 2), a.map((v, k) => Math.abs(v - b[k]!) / 2 + radius)];
    return { at: at as unknown as Vec3, half: half as unknown as Vec3 };
  });
}

/** What a piece covers of the floor, box by box; `place` takes a point of its own frame to the world. Nothing higher than this counts. */
export function printsOf(p: Piece, place: (at: Vec3) => Vec3): Footprint[] {
  return groundBoxes(p).flatMap(({ at: c, half: e }) => {
    const at = (x: number, y: number, z: number) => place([c[0] + x * e[0], c[1] + y * e[1], c[2] + z * e[2]]);
    const bottom = Math.min(...[-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => at(x, y, z)[1]))));
    if (bottom > 1.2) return [];
    const corners = [at(-1, 0, -1), at(1, 0, -1), at(1, 0, 1), at(-1, 0, 1)].map(([x, , z]) => [x, z] as const);
    return [{ corners, bottom }];
  });
}

/** What is up to `under` metres over the floor darkens it by `strength`, spread over `blur` metres: sharp at a foot, faint under a bed. */
const BANDS = [
  { under: 0.03, strength: 0.62, blur: 0.035 },
  { under: 0.35, strength: 0.4, blur: 0.12 },
  { under: 1.1, strength: 0.3, blur: 0.34 },
] as const;
const CONTACT_MARGIN = 1;
/** How high over the floor the sheet with that darkening lies: what lies on the floor and must be seen is over it. */
export const SHADE_SHEET_M = 0.002;
/**
 * What lies on the floor is a hair over it: from across the cell the depth buffer cannot tell which of the two is in front.
 * By a fixed step and none for the slope: that one grew with the distance, and drew the sheet over the foot plates, 10 mm thick.
 */
export const OVER_FLOOR = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 } as const;

/**
 * The darkening of the floor under and round the machines, as the alpha of a black sheet that lies on it: light from the whole hall
 * reaches a point of the floor less the more of the hall is hidden from it.
 */
export function contactShade(
  prints: readonly Footprint[],
  scene: Bounds,
  side = 384,
): Pixels & { centre: [number, number]; size: [number, number] } {
  const x0 = scene.min[0] - CONTACT_MARGIN;
  const z0 = scene.min[2] - CONTACT_MARGIN;
  const w = scene.max[0] + CONTACT_MARGIN - x0;
  const d = scene.max[2] + CONTACT_MARGIN - z0;
  const cell = Math.max(w, d) / side;
  const width = Math.max(8, Math.round(w / cell));
  const height = Math.max(8, Math.round(d / cell));
  const light = new Float32Array(width * height).fill(1);
  let from = -Infinity;
  for (const { under, strength, blur } of BANDS) {
    const cover = new Float32Array(width * height);
    for (const print of prints)
      if (print.bottom >= from && print.bottom < under) fillPolygon(cover, width, height, print, x0, z0, w / width, d / height);
    from = under;
    const radius = Math.max(1, Math.round(blur / cell));
    for (let pass = 0; pass < 2; pass++) blurRows(blurRows(cover, width, height, radius, 1, width), height, width, radius, width, 1);
    for (let i = 0; i < light.length; i++) light[i]! *= 1 - strength * cover[i]!;
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < light.length; i++) data[i * 4 + 3] = Math.round((1 - light[i]!) * 255);
  return { data, width, height, centre: [x0 + w / 2, z0 + d / 2], size: [w, d] };
}

/** Marks the cells whose middle lies in the print; one narrower than a cell still marks the cells it passes through. */
function fillPolygon(
  out: Float32Array,
  width: number,
  height: number,
  { corners }: Footprint,
  x0: number,
  z0: number,
  cw: number,
  ch: number,
): void {
  const pts = corners.map(([x, z]) => [(x - x0) / cw - 0.5, (z - z0) / ch - 0.5] as const);
  const clampTo = (v: number, most: number) => Math.min(most, Math.max(0, v));
  const [xs, zs] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [c0, c1] = [clampTo(Math.round(Math.min(...xs)), width - 1), clampTo(Math.round(Math.max(...xs)), width - 1)];
  const [r0, r1] = [clampTo(Math.round(Math.min(...zs)), height - 1), clampTo(Math.round(Math.max(...zs)), height - 1)];
  const small = c1 - c0 < 2 || r1 - r0 < 2;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const signs = pts.map((a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        return (b[0] - a[0]) * (r - a[1]) - (b[1] - a[1]) * (c - a[0]);
      });
      if (small || signs.every((s) => s >= 0) || signs.every((s) => s <= 0)) out[r * width + c] = 1;
    }
}

/** A box blur along the lines of a grid, in place: `count` lines of `length` cells, `step` to the next cell, `line` to the next line. */
function blurRows(cells: Float32Array, length: number, count: number, radius: number, step: number, line: number): Float32Array {
  const row = new Float32Array(length);
  const n = 2 * radius + 1;
  for (let l = 0; l < count; l++) {
    for (let i = 0; i < length; i++) row[i] = cells[l * line + i * step]!;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += i >= 0 && i < length ? row[i]! : 0;
    for (let i = 0; i < length; i++) {
      cells[l * line + i * step] = sum / n;
      sum += (i + radius + 1 < length ? row[i + radius + 1]! : 0) - (i - radius >= 0 ? row[i - radius]! : 0);
    }
  }
  return cells;
}
