/**
 * The factory hall round the cell (PL-02, PL-04), generated in code as plain boxes: what is seen behind the machines (racking with
 * cartons, columns, a far wall with a bright door, rows of ceiling lights), and the smaller room the machines reflect. Pure: the
 * renderer merges the boxes of each side into one unlit mesh with vertex colours, so the whole hall costs a few draws.
 *
 * The hall is not a part: it is in no snapshot, so it has no bounds, no name and cannot be picked.
 */
import type { Vec3 } from '../contracts';

export interface HallBox {
  size: Vec3;
  /** Centre, in metres, about the middle of the cell on the floor. */
  at: Vec3;
  colour: number;
  /** Gives light: its faces are not shaded. A number above 1 is brighter than white, for the room that is reflected. */
  light?: number;
}

export type Side = 'back' | 'front' | 'left' | 'right';
export const SIDES: readonly Side[] = ['back', 'front', 'left', 'right'];

export const HALL = {
  /** From the wall to the front of its racks, and the least free floor between a rack and the scene. */
  racks: 2.6,
  clear: 5,
  wallHeight: 9,
  lightHeight: 7,
  /** The least distance from the middle to a wall. */
  min: 10,
} as const;

const COLOUR = {
  wall: 0xb9bfc4,
  wainscot: 0x8d969d,
  seam: 0xa7aeb4,
  column: 0x7d868d,
  door: 0xf2f6f8,
  frame: 0x6d767d,
  upright: 0x3f5f80,
  beam: 0xc27a3a,
  deck: 0x9aa0a4,
  // Greyer than any item of a cell: what stands in the racks is not taken for what moves (PL-04).
  pallet: 0x968d80,
  cartons: [0xaba193, 0x9f9688, 0xb5ac9f, 0x938a7d],
  totes: [0x74828f, 0x7f8a90],
  lamp: 0xffffff,
  truss: 0x868e94,
} as const;

/** A repeatable stream of numbers from 0 to 1: the hall of a scene is the same every time it opens. */
export function stream(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };
}

/** How far from the middle of the cell the walls stand, for a scene that reaches `reach` metres from it and is seen from `eye` metres. */
export const hallSize = (reach: number, eye: number): number =>
  Math.max(HALL.min, reach + HALL.clear + HALL.racks, Math.ceil(eye * 1.1 + HALL.racks));

/** One bay of pallet racking, `u` along the wall and `v` out from it: two levels of loads over the one on the floor. */
function rackBay(u: number, v: number, width: number, random: () => number): HallBox[] {
  const boxes: HallBox[] = [];
  const add = (size: Vec3, at: Vec3, colour: number) => boxes.push({ size, at, colour });
  const depth = 1;
  const height = 4.6;
  for (const dv of [-depth / 2, depth / 2]) add([0.09, height, 0.07], [u - width / 2, height / 2, v + dv], COLOUR.upright);
  for (const level of [0, 1.5, 3]) {
    if (level > 0) {
      for (const dv of [-depth / 2, depth / 2]) add([width - 0.09, 0.12, 0.05], [u, level - 0.06, v + dv], COLOUR.beam);
      add([width - 0.09, 0.02, depth - 0.05], [u, level + 0.01, v], COLOUR.deck);
    }
    for (const slot of [-1, 1]) {
      if (random() < 0.16) continue; // a place is empty now and then
      const x = u + slot * width * 0.245;
      add([1.15, 0.12, 0.95], [x, level + 0.08, v], COLOUR.pallet);
      const rows = random() < 0.35 ? 1 : 2;
      const across = random() < 0.4 ? 1 : 2;
      const tone = random() < 0.8 ? COLOUR.cartons : COLOUR.totes;
      const h = 0.34 + random() * 0.14;
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < across; k++) {
          const w = 1.08 / across - 0.03;
          const shift = (random() - 0.5) * 0.04;
          add(
            [w, h, 0.86],
            [x + (k - (across - 1) / 2) * (w + 0.03) + shift, level + 0.14 + h * (r + 0.5), v + shift],
            tone[Math.floor(random() * tone.length)]!,
          );
        }
    }
  }
  return boxes;
}

/** What stands along one wall of a hall whose walls are `half` from the middle: `u` runs along the wall, `v` out from the middle. */
function wall(half: number, side: Side): HallBox[] {
  const random = stream(0x5eed + SIDES.indexOf(side) * 977 + Math.round(half * 10));
  const boxes: HallBox[] = [];
  const add = (size: Vec3, at: Vec3, colour: number, light?: number) => boxes.push({ size, at, colour, ...(light ? { light } : {}) });
  const h = HALL.wallHeight;
  add([2 * half, h - 1.3, 0.1], [0, (h + 1.3) / 2, half + 0.05], COLOUR.wall);
  add([2 * half, 1.3, 0.14], [0, 0.65, half + 0.05], COLOUR.wainscot);
  for (let y = 2.6; y < h; y += 1.6) add([2 * half, 0.03, 0.02], [0, y, half - 0.01], COLOUR.seam);
  const columns = Math.max(2, Math.round((2 * half) / 6));
  for (let i = 0; i <= columns; i++) add([0.28, h, 0.3], [-half + (2 * half * i) / columns, h / 2, half - 0.16], COLOUR.column);
  // The wall behind and the left one are racking; the right one has a bright door between racks, and the front one is left open.
  const door = side === 'right' ? 0 : side === 'front' ? half * 0.35 : null;
  if (door !== null) {
    add([4.4, 4.6, 0.12], [door, 2.3, half - 0.05], COLOUR.frame);
    add([4, 4.3, 0.14], [door, 2.15, half - 0.05], COLOUR.door, 1);
    for (let y = 0.7; y < 4.2; y += 0.7) add([4, 0.03, 0.16], [door, y, half - 0.05], COLOUR.wall);
  }
  const bay = 2.7;
  const bays = Math.floor((2 * half - 2 * HALL.racks) / bay);
  for (let i = 0; i < bays; i++) {
    const u = (i - (bays - 1) / 2) * bay;
    if (door !== null && Math.abs(u - door) < 3.8) continue;
    if (side === 'front' && i % 2 === 1) continue;
    boxes.push(...rackBay(u, half - 1.5, bay, random));
  }
  return boxes;
}

/** Turns what was laid out along the wall behind (u to the right, v away) to its side; a quarter turn swaps the sides of a box. */
function turned(box: HallBox, side: Side): HallBox {
  const [w, h, d] = box.size;
  const [u, y, v] = box.at;
  switch (side) {
    case 'back':
      return { ...box, at: [u, y, -v] };
    case 'front':
      return { ...box, at: [-u, y, v] };
    case 'left':
      return { ...box, size: [d, h, w], at: [-v, y, -u] };
    case 'right':
      return { ...box, size: [d, h, w], at: [v, y, u] };
  }
}

export const hallSide = (half: number, side: Side): HallBox[] => wall(half, side).map((box) => turned(box, side));

/** The rows of lights and the trusses that carry them: over the view, and seen as soft bars in the floor. */
export function hallCeiling(half: number): HallBox[] {
  const boxes: HallBox[] = [];
  const y = HALL.lightHeight;
  const rows = Math.max(3, Math.round((2 * half) / 4.5));
  for (let i = 0; i < rows; i++) {
    const z = -half + (2 * half * (i + 0.5)) / rows;
    for (let x = -half + 2; x < half - 1; x += 3.6) boxes.push({ size: [2.4, 0.08, 0.22], at: [x, y, z], colour: COLOUR.lamp, light: 1 });
    boxes.push({ size: [2 * half, 0.22, 0.12], at: [0, y + 0.45, z + 0.5], colour: COLOUR.truss });
  }
  return boxes;
}

/**
 * The room that the machines reflect, about the eye of the reflection (its floor is 1.2 m under it): long bright lamps in rows, a bright
 * door on one side and a paler one across, dark walls and darker racking between, so metal is bright and dark at once (PL-02).
 */
export function reflectedRoom(): HallBox[] {
  const [half, floor, top] = [11, -1.2, 5];
  const boxes: HallBox[] = [
    { size: [2 * half, 0.1, 2 * half], at: [0, floor, 0], colour: 0x9a9ea2, light: 0.55 },
    { size: [2 * half, 0.1, 2 * half], at: [0, top + 0.6, 0], colour: 0x5c6266, light: 0.32 },
  ];
  for (const [sx, sz] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const) {
    const size = (w: number, h: number): Vec3 => (sx === 0 ? [w, h, 0.1] : [0.1, h, w]);
    const at = (u: number, y: number, v: number): Vec3 => (sx === 0 ? [u, y, sz * v] : [sx * v, y, u]);
    boxes.push({ size: size(2 * half, 3.4), at: at(0, 4, half), colour: 0xc4c8cb, light: 2.3 });
    boxes.push({ size: size(2 * half, 3.6), at: at(0, 0.6, half), colour: 0xb4b9bd, light: 2.1 });
    for (let u = -9; u <= 9; u += 3) boxes.push({ size: size(0.5, 6.4), at: at(u, 2, half - 0.2), colour: 0x24282b, light: 0.4 });
  }
  for (let z = -8; z <= 8; z += 3.2)
    for (let x = -7.5; x <= 7.5; x += 5) boxes.push({ size: [4, 0.06, 0.45], at: [x, top, z], colour: 0xffffff, light: 11 });
  boxes.push({ size: [0.1, 4.4, 5], at: [half - 0.3, 1.2, -2], colour: 0xeaf2ff, light: 5.5 });
  boxes.push({ size: [3.4, 3, 0.1], at: [-4, 0.8, half - 0.3], colour: 0xfff4e6, light: 2.6 });
  return boxes;
}

/** How bright each face of an unlit box is drawn (its normal along x, y or z), as light from above and one side leaves it. */
export const faceShade = (nx: number, ny: number, nz: number): number =>
  ny > 0.5 ? 1 : ny < -0.5 ? 0.42 : Math.abs(nx) > 0.5 ? (nx > 0 ? 0.86 : 0.66) : nz > 0 ? 0.78 : 0.72;
