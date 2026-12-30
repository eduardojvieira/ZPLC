/**
 * What every family of composed part models shares (PRT-009, VIS-014): the piece a builder returns, the shapes a piece may take,
 * and the helpers that make them. Pure: a builder reads one `PartView` and returns pieces in the part's own frame (x along the part,
 * y up, origin at the pose); the renderer turns them into meshes.
 *
 * Pieces that stand on the floor reach down to y = 0 of the world, so a builder needs the height of its pose: parts only turn
 * about the vertical axis, so the floor is at `-pose.p[1]` in the part's frame.
 */
import type { PartView, Quat, ScenePart, Vec3 } from '../../contracts';
import type { ControlStation } from '../controlStations';
import type { Role } from '../look';
import { engrave } from '../engraving';

export type Axis = 'x' | 'y' | 'z';

/**
 * A cross-section in metres: the points (a, b) of its outline, counter-clockwise, about the centre of the piece. Across an extrusion
 * along x, a is z and b is y; along y, a is x and b is z; along z, a is x and b is y.
 */
export type Section = ReadonlyArray<readonly [number, number]>;

export type PieceShape =
  /** A box with rounded edges of radius `bevel` (0: sharp). */
  | { kind: 'box'; size: Vec3; bevel: number }
  /** A cylinder along `axis`; `sides` 3 gives a flat triangle, the arrow head of a direction mark. */
  | { kind: 'cylinder'; radius: number; length: number; axis: Axis; sides?: number }
  /**
   * A `section` extruded `length` along `axis`, centred on the piece: a profile, a channel, a plate with a cut-out. `recessDark`
   * draws the faces that lie inside the box of the section darker, as light does not reach into the slots of a profile.
   */
  | { kind: 'extrusion'; section: Section; length: number; axis: Axis; recessDark?: boolean }
  /** A cable or a hose of `radius` through `points` (about the piece's own place), bent smoothly. */
  | { kind: 'tube'; points: readonly Vec3[]; radius: number }
  /** Engraved letters with capitals `height` tall, flat in x and y, read from +z (engraving.ts). */
  | { kind: 'text'; text: string; height: number };

export interface Piece {
  /** Stable per part: the renderer keeps one mesh per slot and only moves it, shows or hides it, or changes its role. */
  slot: string;
  shape: PieceShape;
  /** Centre of the piece in the part's frame. */
  at: Vec3;
  /** Turn about the vertical axis, in radians. */
  yaw: number;
  /** The piece's full rotation in the part's frame: when present the piece turns by it and `yaw` is ignored. */
  q?: Quat;
  role: Role;
  visible: boolean;
}

/**
 * What a model needs besides its own view: how far the band of a belt has travelled, in metres (0 under reduced motion), and for a
 * sensor where its bracket meets a belt frame (`sensorMount`), if one is in reach.
 */
export interface ModelContext {
  travel: number;
  mount?: Vec3 | null;
  /** The control station an operator control stands in (`controlStation`), if any: the stand is then the station's one body. */
  station?: ControlStation | null;
  /** The scene part this view is drawn for, where the renderer has the scene: its config holds what a view does not publish. */
  scenePart?: ScenePart | null;
  /**
   * The part views of the scene at rest. A model never works out here what depends on its neighbours: that is done once, with the
   * strokes of what moves, in `layout.ts`, and comes in `layout` and `gate`.
   */
  parts?: readonly PartView[];
  /** The part views of this moment, for a machine that publishes several and has to draw one where another is; else they are `parts`. */
  now?: readonly PartView[];
  /** What a belt has because of what stands round it (`layout.ts`); without it a belt shows no motor. */
  layout?: BeltLayout;
  /** Where an emitter has the rails of its belt, when a gate has room over them (`layout.ts`). */
  gate?: Gate;
  /** How its name plates are shown to who opens the scene, by the plate (`names.ts`). */
  names?: ReadonlyMap<string, NameFit>;
  /** What an emitter has of the belt under it (`layout.ts`). */
  zone?: Zone;
  /** Where a bin stands for the conveyor that feeds it (`layout.ts`); without it, it is a closed box of its declared size. */
  bin?: BinPlace;
  /** Which of its ways a stop or a pusher stands, or a sensor lays its cable, for what is round it (`layout.ts`). */
  way?: number;
  /** Where along a conveyor, from its middle, a stop has its cylinder between the legs: no brace of theirs goes there (`layout.ts`). */
  stops?: readonly number[];
  /** Where the model of this one part leaves the pieces that only `travel` does not change, for the next time it is asked. */
  kept?: { key?: string; pieces?: Piece[]; fan?: Piece };
  /** The direction of a running conveyor is told by still marks on it: reduced motion and high contrast (PL-24). */
  stillMarks?: boolean;
  /** Where the beam of a sensor meets an item, in metres from its lens; absent when it meets none (PL-22). */
  spot?: number | null;
  /** The colour of that item, if it has one: the light that a colour sensor gets back (PL-22). */
  spotColour?: 'red' | 'blue';
  /** The way from the scene to who looks at it when it opens: what is there to be read is on that side. */
  eye?: Vec3;
  /** The place where they stand, once the opening view is known: a sign at the edge of the picture is seen from another side. */
  from?: Vec3;
}

/** Where a belt is driven from: which end (0: from its middle), which side the gearbox is on, and the way of its cable. */
export interface Drive {
  end: 1 | -1 | 0;
  side: 1 | -1;
  /** Where the axis of the motor is along the belt, from its middle. */
  x: number;
  /** Down which leg the cable goes: how far along the belt, and on which side; null straight down from the motor. */
  leg: readonly [x: number, side: 1 | -1] | null;
}

export interface BeltLayout {
  drive: Drive | null;
  /** How far along the belt, from its middle, the name plate is on the rail at -z and on the one at +z. */
  plates: readonly [back: number, front: number];
  /** Whether there is room for a guide along the rail at -z and along the one at +z. */
  guides: readonly [back: boolean, front: boolean];
}

/** The width of the band under an emitter, and the height of its rails over the emitter. */
export interface Gate {
  width: number;
  rail: number;
}

/**
 * A name plate beside the one that is made: how many times as large (0: it is not drawn), how far it is moved, the stem it then stands on
 * (0: none), and whether an arm holds it out from its post.
 */
export interface NameFit {
  scale: number;
  along: number;
  up: number;
  stem: number;
  arm?: boolean;
}

/**
 * The belt under an emitter, in the emitter's frame: how far the flat of its band goes, how far down it is, and, where no gate has room,
 * the name of the emitter on the rails of that belt.
 */
export interface Zone {
  min: readonly [x: number, z: number];
  max: readonly [x: number, z: number];
  down: number;
  plates: readonly Piece[];
}

/**
 * Where a bin stands, in its frame, and the side its goods come in by, off a conveyor with its `top` and the foot of its frame there.
 * `over`: it stands round the end of the conveyor, whose legs are where its floor would be; `perched`: on the rails of that end, narrower.
 */
export interface BinPlace {
  min: readonly [x: number, z: number];
  max: readonly [x: number, z: number];
  mouth: { side: 'n' | 's' | 'w' | 'e'; top: number; under: number; over: boolean; perched: boolean };
}

export type ModelBuilder = (view: PartView, context: ModelContext) => Piece[];
/** The builders of one family file, by the catalogue id a part view publishes. */
export type ModelFamily = Readonly<Record<string, ModelBuilder>>;

export const piece = (slot: string, shape: PieceShape, at: Vec3, role: Role, visible = true, yaw = 0): Piece => ({
  slot,
  shape,
  at,
  yaw,
  role,
  visible,
});

/** `v` turned by the unit quaternion `q`. */
export const rotate = ([x, y, z, w]: Quat, [vx, vy, vz]: Vec3): Vec3 => {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};

export const conjugate = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];

/** Whether no other part of the scene reaches into the box from `lo` to `hi` of the part's own frame (by the box each one publishes). */
export function isClear(view: PartView, parts: readonly PartView[], lo: Vec3, hi: Vec3): boolean {
  const back = conjugate(view.pose.q);
  return parts.every((other) => {
    if (other.id === view.id) return true;
    const [p, o, size] = [view.pose.p, other.pose.p, other.pose.size];
    const centre = rotate(back, [o[0] - p[0], o[1] - p[1], o[2] - p[2]]);
    // Most of them are far: the ball round the other one tells it without a turn of its box.
    const ball = Math.hypot(size[0], size[1], size[2]) / 2;
    for (const i of [0, 1, 2] as const) if (centre[i] + ball <= lo[i] || centre[i] - ball >= hi[i]) return true;
    const half = [0, 0, 0];
    for (const axis of [0, 1, 2] as const) {
      const edge: [number, number, number] = [0, 0, 0];
      edge[axis] = size[axis] / 2;
      rotate(back, rotate(other.pose.q, edge)).forEach((v, i) => (half[i]! += Math.abs(v)));
    }
    return [0, 1, 2].some((i) => centre[i]! + half[i]! <= lo[i]! || centre[i]! - half[i]! >= hi[i]!);
  });
}

/** A bevelled box: edges rounded to `bevel` metres (0: sharp). */
export const box = (size: Vec3, bevel = 0.004): PieceShape => ({ kind: 'box', size, bevel });
export const rod = (radius: number, length: number, axis: Axis): PieceShape => ({ kind: 'cylinder', radius, length, axis });
export const extrusion = (section: Section, length: number, axis: Axis): PieceShape => ({ kind: 'extrusion', section, length, axis });
/**
 * The gap of a seven-segment readout that holds the decimal point: the point, `dot` wide, with 1.4 strokes of a digit free on each side.
 * With less, the point merges with the digits at the opening view of a scene, where a stroke is about one pixel wide.
 */
export const pointGap = (dot: number, stroke: number): number => dot + 2 * 1.4 * stroke;
/** A cable or a hose through `points` of the part's frame: the piece stands in the middle of the box that holds them. */
export function cable(slot: string, points: readonly Vec3[], radius: number, role: Role = 'cable'): Piece {
  const at = [0, 1, 2].map((i) => {
    const along = points.map((p) => p[i]!);
    return (Math.min(...along) + Math.max(...along)) / 2;
  }) as unknown as Vec3;
  const about = points.map((p) => p.map((v, i) => v - at[i]!) as unknown as Vec3);
  return piece(slot, { kind: 'tube', points: about, radius }, at, role);
}

/**
 * The box on the floor that the cable `id` ends in (PL-10): its last point is `end`, in the frame of a part whose floor is at `floor`. A
 * cable that comes down to the floor goes into one, and is not cut off on it. Slots `<id>-box` and `<id>-box-lid`.
 */
export function floorBox(id: string, end: Vec3, floor: number): Piece[] {
  const [size, height] = [0.075, 0.03];
  return [
    piece(`${id}-box`, box([size, height, size], 0.005), [end[0], floor + height / 2, end[2]], 'collar'),
    piece(`${id}-box-lid`, box([size - 0.014, 0.003, size - 0.014], 0), [end[0], floor + height + 0.0015, end[2]], 'steel'),
  ];
}

/** A quaternion that turns `angle` radians about the z axis of a part. */
export const aboutZ = (angle: number): Quat => [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];

/** The turn `b`, and `a` after it. */
export const turned = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];

/** The engraved plates (PL-20): how tall their capitals are, the widest a text may be, the thickness and the border of a plate. */
export const TAG = { capital: 0.03, widest: 0.42, thick: 0.004, border: 0.012 } as const;

/** The height of the capitals of a plate with this name, and the size of the plate. */
export function tagSize(name: string, widest: number = TAG.widest): { capital: number; width: number; height: number } {
  const natural = engrave(name, TAG.capital).width;
  const capital = natural > widest ? (TAG.capital * widest) / natural : TAG.capital;
  return { capital, width: engrave(name, capital).width + 2 * TAG.border, height: capital * 1.35 + 2 * TAG.border * 0.8 };
}

/** Where a plate is read from: the way its face looks, as a turn about the vertical (0: from +z). */
export const FACING = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 } as const;

/**
 * The plate with the name of a part, the middle of its back at `at`, read from where `facing` says: a pale plate with dark letters cut
 * into it and a screw at each end. Slots `tag-<id>`, `tag-<id>-text` and `tag-<id>-screw-*`.
 */
export function tagPlate(id: string, name: string, at: Vec3, facing: number = FACING.front, widest?: number): Piece[] {
  const { capital, width, height } = tagSize(name, widest);
  const q: Quat = [0, Math.sin(facing / 2), 0, Math.cos(facing / 2)];
  const put = (slot: string, shape: PieceShape, along: number, out: number, role: Role): Piece => {
    const o = rotate(q, [along, 0, out]);
    return { ...piece(slot, shape, [at[0] + o[0], at[1], at[2] + o[2]], role), ...(facing === 0 ? {} : { q }) };
  };
  return [
    put(`tag-${id}`, box([width + 0.016, height, TAG.thick], 0.0008), 0, TAG.thick / 2, 'plate'),
    put(`tag-${id}-text`, { kind: 'text', text: name, height: capital }, 0, TAG.thick + 0.0006, 'ink'),
    ...[-1, 1].map((k) =>
      put(`tag-${id}-screw-${k > 0 ? 'b' : 'a'}`, rod(0.0035, 0.002, 'z'), k * (width / 2 + 0.002), TAG.thick + 0.001, 'steel'),
    ),
  ];
}

/** A plate that stands in the open, with a steel back `tag-<id>-backing`: from behind, a pale one looks like a name that is missing. */
export function openPlate(id: string, name: string, at: Vec3, facing: number = FACING.front, widest?: number): Piece[] {
  const [plate, ...rest] = tagPlate(id, name, at, facing, widest) as [Piece, ...Piece[]];
  const { width, height } = tagSize(name, widest);
  const out = [Math.sin(facing) * 0.0005, Math.cos(facing) * 0.0005] as const;
  const middle: Vec3 = [at[0] - out[0], at[1], at[2] - out[1]];
  return [
    plate,
    { ...plate, ...{ slot: `tag-${id}-backing`, role: 'steel', at: middle, shape: box([width + 0.016, height, 0.001], 0) } },
    ...rest,
  ];
}

/**
 * The cross-section of a slotted aluminium profile `width` by `height` (a across, b up): T-slots on every face, one per module of
 * its narrow side (a 30 by 130 mm frame has four on each long face and one on each short face), and chamfered corners. The
 * proportions keep the slots of two faces apart at any size, so the outline is always one simple loop.
 */
export function slottedSection(width: number, height: number): Section {
  const m = Math.min(width, height);
  const opening = 0.27 * m; // the slot's mouth
  const neck = 0.07 * m; // the lips either side of the mouth
  const inner = 0.5 * m; // the width of the T under the lips
  const depth = 0.24 * m; // from the face to the bottom of the T
  const chamfer = 0.04 * m;
  const [hw, hh] = [width / 2, height / 2];
  const out: [number, number][] = [];
  // The four faces counter-clockwise from the bottom left corner: where each starts, the way it runs, and the way into the metal.
  const faces: Array<{ from: [number, number]; run: [number, number]; into: [number, number]; length: number }> = [
    { from: [-hw, -hh], run: [1, 0], into: [0, 1], length: width },
    { from: [hw, -hh], run: [0, 1], into: [-1, 0], length: height },
    { from: [hw, hh], run: [-1, 0], into: [0, -1], length: width },
    { from: [-hw, hh], run: [0, -1], into: [1, 0], length: height },
  ];
  for (const { from, run, into, length } of faces) {
    const at = (along: number, inward: number): [number, number] => [
      from[0] + run[0] * along + into[0] * inward,
      from[1] + run[1] * along + into[1] * inward,
    ];
    out.push(at(chamfer, 0));
    const slots = Math.max(1, Math.floor(length / m + 1e-9));
    for (let i = 0; i < slots; i++) {
      const c = ((i + 0.5) * length) / slots;
      out.push(
        at(c - opening / 2, 0),
        at(c - opening / 2, neck),
        at(c - inner / 2, neck),
        at(c - inner / 2, depth),
        at(c + inner / 2, depth),
        at(c + inner / 2, neck),
        at(c + opening / 2, neck),
        at(c + opening / 2, 0),
      );
    }
    out.push(at(length - chamfer, 0));
  }
  return out;
}

/** A slotted aluminium profile `width` by `height` (across and up, as in `Section`), `length` long along `axis`. */
export const slotted = (width: number, height: number, length: number, axis: Axis): PieceShape => ({
  kind: 'extrusion',
  section: slottedSection(width, height),
  length,
  axis,
  recessDark: true,
});

/** Below this height there is no room for a leg or a post: the part rests on the floor. */
export const MIN_STAND = 0.05;

/**
 * The levelling foot under a leg: a rubber pad on the floor and a threaded stem up into the leg. Two meshes, as the plain leg's foot
 * plate was one more: every leg of a scene is drawn each frame.
 */
export const LEVELLING_FOOT = { rise: 0.06, pad: 0.04, padHeight: 0.012, stem: 0.008 } as const;

/**
 * A leg of square slotted profile `size` from `top` down to a levelling foot that stands on the floor at `floor`, at (x, z) of the
 * part's frame (concept-station). For a leg taller than `MIN_STAND`; the foot takes at most half of it. Its slots are `leg-<id>`,
 * `stem-<id>` and `foot-<id>`.
 */
export function levellingLeg(id: string, x: number, z: number, top: number, floor: number, size = 0.04): Piece[] {
  const { pad, padHeight, stem } = LEVELLING_FOOT;
  const legBottom = floor + Math.min(LEVELLING_FOOT.rise, (top - floor) / 2);
  const stemLength = legBottom - floor - padHeight;
  return [
    piece(`leg-${id}`, slotted(size, size, top - legBottom, 'y'), [x, (top + legBottom) / 2, z], 'frame'),
    piece(`stem-${id}`, rod(stem, stemLength, 'y'), [x, floor + padHeight + stemLength / 2, z], 'steel'),
    piece(`foot-${id}`, rod(pad, padHeight, 'y'), [x, floor + padHeight / 2, z], 'rubber'),
  ];
}

/** The half extents of a piece along x, y and z of the part's frame. */
export function pieceExtent(p: Piece): Vec3 {
  const s = p.shape;
  let half: Vec3;
  if (s.kind === 'box') half = [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
  else if (s.kind === 'tube') half = [0, 1, 2].map((i) => Math.max(...s.points.map((q) => Math.abs(q[i]!))) + s.radius) as unknown as Vec3;
  else if (s.kind === 'text') half = [engrave(s.text, s.height).width / 2, s.height * 0.75, 0.0005];
  else {
    const along = s.length / 2;
    // A section reaches as far as its farthest point from the centre on each side.
    const [a, b] =
      s.kind === 'cylinder'
        ? [s.radius, s.radius]
        : [Math.max(...s.section.map((p) => Math.abs(p[0]))), Math.max(...s.section.map((p) => Math.abs(p[1])))];
    half = s.axis === 'x' ? [along, b, a] : s.axis === 'y' ? [a, along, b] : [a, b, along];
  }
  if (p.q) {
    const out = [0, 0, 0];
    // A turned extrusion reaches as far as the points of its section do, not as far as the corners of the box round them.
    if (s.kind === 'extrusion')
      for (const [a, b] of s.section)
        for (const end of [-s.length / 2, s.length / 2]) {
          const c = rotate(p.q, s.axis === 'x' ? [end, b, a] : s.axis === 'y' ? [a, end, b] : [a, b, end]);
          for (let i = 0; i < 3; i++) out[i] = Math.max(out[i]!, Math.abs(c[i]!));
        }
    if (s.kind === 'extrusion') return [out[0]!, out[1]!, out[2]!];
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const c = rotate(p.q, [sx * half[0], sy * half[1], sz * half[2]]);
          for (let i = 0; i < 3; i++) out[i] = Math.max(out[i]!, Math.abs(c[i]!));
        }
    return [out[0]!, out[1]!, out[2]!];
  }
  if (p.yaw === 0) return half;
  const flat = Math.hypot(half[0], half[2]);
  return [flat, half[1], flat];
}

// ---------------------------------------------------------------------------------------------------------------------
// What moves a machine and what feeds it (PL-10): a gear motor, a pneumatic cylinder, an air hose, and a cable with its connector. Each
// is made in a frame of its own, its shaft or its rod along +z, and `placed` puts it into the part's frame. Geometry only, so they are
// the same at every quality level and in every display mode.
// ---------------------------------------------------------------------------------------------------------------------

/** The turn that aims the +z of a component along an axis of the part, keeping its top up where it can. */
export const AIM = {
  '+z': [0, 0, 0, 1],
  '-z': [0, 1, 0, 0],
  '+x': [0, Math.SQRT1_2, 0, Math.SQRT1_2],
  '-x': [0, -Math.SQRT1_2, 0, Math.SQRT1_2],
  '+y': [-Math.SQRT1_2, 0, 0, Math.SQRT1_2],
  '-y': [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
} as const satisfies Readonly<Record<string, Quat>>;
export type Aim = keyof typeof AIM;

const product = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** A point of a component's frame in the part's, for a component that stands at `at` turned by `q`. */
export const placedPoint = (point: Vec3, at: Vec3, q: Quat): Vec3 => plus(at, rotate(q, point));

/** The pieces of a component moved into the part's frame: turned by `q` about its origin, which goes to `at`. */
export const placed = (pieces: readonly Piece[], at: Vec3, q: Quat): Piece[] => {
  if (q[0] === 0 && q[1] === 0 && q[2] === 0) return pieces.map((p) => ({ ...p, at: plus(at, p.at) }));
  return pieces.map((p) => ({
    ...p,
    at: placedPoint(p.at, at, q),
    yaw: 0,
    q: product(q, p.q ?? [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]),
  }));
};

/** The section of a housing with cooling fins, `radius` to their tips. */
const finned = (radius: number): Section =>
  Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * 2 * Math.PI;
    const reach = i % 4 < 2 ? radius : radius * 0.88;
    return [reach * Math.cos(a), reach * Math.sin(a)] as const;
  });

/** The proportions of a gear motor whose housing has a radius of 1. */
const MOTOR = { gearbox: 2, flange: 0.22, cover: 0.8, box: [0.9, 1.35, 1.45] } as const;

export interface GearMotorOptions {
  /** Where its shaft points; its fan is at the other end. */
  aim?: Aim;
  /** Radius of the finned housing, in metres; everything else follows it. */
  radius?: number;
  /** Length of the finned housing. */
  body?: number;
  /** How far the shaft stands out of the gearbox. */
  shaft?: number;
  /** The side of the terminal box, looked at along the shaft with the motor's top up: right (1) or left (-1). */
  boxSide?: 1 | -1;
  /** How far the shaft has turned, in radians: the fan turns with it, so a motor that runs is seen to run (PL-23). */
  turned?: number;
}

/**
 * A gear motor: the gearbox with its shaft, the finned housing of the motor, the fan under its guard, and the terminal box with the gland
 * its cable goes into. `at` is the middle of the gearbox. Slots `<id>-*`; only `<id>-fan` moves while it runs. `gland` is where the
 * cable starts, just under the terminal box, and `length` how far it reaches from the front of the gearbox to its fan's guard.
 */
export function gearMotor(id: string, at: Vec3, options: GearMotorOptions = {}): { pieces: Piece[]; gland: Vec3; length: number } {
  const { aim = '+z', radius: r = 0.055, body = 0.2, shaft = 0.04, boxSide = 1, turned = 0 } = options;
  const gear = MOTOR.gearbox * r;
  const bodyZ = -gear / 2 - body / 2;
  const cover = MOTOR.cover * r;
  const fanZ = bodyZ - body / 2 - cover / 2;
  const guard = fanZ - cover / 2;
  const [bw, bh, bd] = MOTOR.box.map((v) => v * r) as [number, number, number];
  const boxX = boxSide * (0.88 * r + bw / 2);
  const blades: Section = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * 2 * Math.PI;
    const reach = r * (i % 2 === 0 ? 0.82 : 0.2);
    return [reach * Math.cos(a), reach * Math.sin(a)] as const;
  });
  const bar = r * 1.75;
  const pieces: Piece[] = [
    piece(`${id}-gearbox`, box([gear, gear, gear], 0.012), [0, 0, 0], 'motor'),
    piece(`${id}-shaft`, rod(0.25 * r, shaft + 0.01, 'z'), [0, 0, gear / 2 + shaft / 2 - 0.005], 'steel'),
    piece(`${id}-seat`, rod(0.55 * r, 0.006, 'z'), [0, 0, gear / 2 + 0.002], 'steel'),
    piece(`${id}-flange`, rod(0.84 * r, MOTOR.flange * r, 'z'), [0, 0, -gear / 2 - 0.004], 'steel'),
    piece(`${id}-body`, extrusion(finned(r), body, 'z'), [0, 0, bodyZ], 'motor'),
    piece(`${id}-cover`, rod(1.04 * r, cover, 'z'), [0, 0, fanZ], 'motor'),
    piece(`${id}-well`, rod(0.88 * r, 0.001, 'z'), [0, 0, guard - 0.0002], 'lens'),
    { ...piece(`${id}-fan`, extrusion(blades, 0.002, 'z'), [0, 0, guard - 0.0016], 'plate'), q: aboutZ(-turned) },
    piece(`${id}-hub`, rod(0.22 * r, 0.004, 'z'), [0, 0, guard - 0.002], 'collar'),
    ...[-0.36, 0.36].map((d, k) => piece(`${id}-guard-${k}`, box([bar, 0.003, 0.003], 0), [0, d * r, guard - 0.004], 'collar')),
    ...[-0.36, 0.36].map((d, k) => piece(`${id}-guard-${k + 2}`, box([0.003, bar, 0.003], 0), [d * r, 0, guard - 0.0045], 'collar')),
    piece(`${id}-box`, box([bw, bh, bd], 0.005), [boxX, 0.22 * r, bodyZ + 0.02], 'motor'),
    piece(`${id}-lid`, box([0.006, bh * 0.88, bd * 0.88], 0.001), [boxX + boxSide * (bw / 2 + 0.002), 0.22 * r, bodyZ + 0.02], 'collar'),
    piece(`${id}-gland`, rod(0.16 * r, 0.02, 'y'), [boxX, 0.22 * r - bh / 2 - 0.009, bodyZ + 0.02], 'collar'),
  ];
  const q = AIM[aim];
  const gland: Vec3 = [boxX, 0.22 * r - bh / 2 - 0.018, bodyZ + 0.02];
  return { pieces: placed(pieces, at, q), gland: placedPoint(gland, at, q), length: gear / 2 - guard + 0.006 };
}

export interface CylinderOptions {
  /** Where its rod comes out. */
  aim?: Aim;
  /** Half the width of its square end caps; the barrel is as thick. */
  radius?: number;
  /** How far its rod travels, in metres: the barrel is as long as that and a little more, as the rod goes back into it. */
  stroke: number;
  /** How far the rod is out, 0 to 1 of the stroke. */
  extended: number;
  /** How much of the rod shows when it is in. */
  gap?: number;
  /** The side the air goes in on, seen with the cylinder's top up. */
  ports?: 'top' | 'bottom' | 'left' | 'right';
  /** What the signals of its switches say, in and out: the lamps are lit when the program reads TRUE. Without one, where the rod is. */
  told?: readonly [rear: unknown, front: unknown];
}

/**
 * A pneumatic cylinder: a barrel between two square caps with their tie rods, the rod with the nut at its end, a fitting for the air at
 * each end, and a position switch on the barrel whose lamp says which end the rod is at (PL-23). `at` is the front face of the front
 * cap, and the rod runs from there along its aim. Slots `<id>-*`; the rod and its nut move and keep their shape, so the picture of a
 * stroke costs no new geometry. `tip` is the end of the rod, for what it pushes, and `air` the mouth of the rear and front fittings.
 */
export function pneumaticCylinder(
  id: string,
  at: Vec3,
  options: CylinderOptions,
): { pieces: Piece[]; tip: Vec3; air: { rear: Vec3; front: Vec3 }; length: number } {
  const { aim = '+z', radius: r = 0.032, stroke, gap = 0.03, ports = 'top', told = [undefined, undefined] } = options;
  const f = Math.min(1, Math.max(0, options.extended));
  const cap = 0.9 * r;
  const barrel = stroke + 0.02;
  const length = barrel + 2 * cap;
  const out = f * stroke + gap;
  // As long as it must be to reach out and still end inside the barrel.
  const reach = stroke + gap + cap + 0.01;
  const thick = 0.3 * r;
  const side: Record<NonNullable<CylinderOptions['ports']>, readonly [number, number]> = {
    top: [0, 1],
    bottom: [0, -1],
    right: [1, 0],
    left: [-1, 0],
  };
  const [ux, uy] = side[ports];
  const axis: Axis = ux === 0 ? 'y' : 'x';
  const on = (d: number, z: number): Vec3 => [ux * d, uy * d, z];
  const fitting = (end: 'rear' | 'front', z: number): Piece[] => [
    piece(`${id}-fitting-${end}`, rod(0.0085, 0.016, axis), on(r + 0.008, z), 'steel'),
    piece(`${id}-ring-${end}`, rod(0.0075, 0.005, axis), on(r + 0.0185, z), 'hose'),
  ];
  const [rearZ, frontZ] = [-length + cap / 2, -cap / 2];
  const tie = 0.72 * r;
  const lamp = (end: 'rear' | 'front', z: number, lit: boolean): Piece[] => [
    piece(
      `${id}-switch-${end}`,
      box([ux === 0 ? 0.012 : 0.03, ux === 0 ? 0.03 : 0.012, 0.028], 0.001),
      [uy * 0.9 * r, -ux * 0.9 * r, z],
      'collar',
    ),
    piece(
      `${id}-lamp-${end}`,
      box([0.006, 0.006, 0.006], 0.001),
      [uy * (0.9 * r + 0.006), -ux * (0.9 * r + 0.006), z],
      lit ? 'lamp' : 'lampOff',
    ),
  ];
  const pieces: Piece[] = [
    piece(`${id}-barrel`, rod(0.82 * r, barrel, 'z'), [0, 0, -length / 2], 'frame'),
    piece(`${id}-cap-rear`, box([2 * r, 2 * r, cap], 0.004), [0, 0, rearZ], 'housing'),
    piece(`${id}-cap-front`, box([2 * r, 2 * r, cap], 0.004), [0, 0, frontZ], 'housing'),
    ...[-1, 1].flatMap((x) =>
      [-1, 1].map((y) => piece(`${id}-tie-${x}${y}`, rod(0.0035, length + 0.008, 'z'), [x * tie, y * tie, -length / 2], 'steel')),
    ),
    piece(`${id}-gland`, rod(thick * 1.7, 0.006, 'z'), [0, 0, 0.003], 'steel'),
    piece(`${id}-rod`, rod(thick, reach, 'z'), [0, 0, out - reach / 2], 'chrome'),
    piece(`${id}-nut`, { kind: 'cylinder', radius: thick * 1.8, length: 0.008, axis: 'z', sides: 6 }, [0, 0, out - 0.005], 'steel'),
    ...fitting('rear', rearZ),
    ...fitting('front', frontZ),
    ...lamp('rear', rearZ + cap / 2 + 0.02, typeof told[0] === 'boolean' ? told[0] : f <= 0.001),
    ...lamp('front', frontZ - cap / 2 - 0.02, typeof told[1] === 'boolean' ? told[1] : f >= 0.999),
  ];
  const q = AIM[aim];
  return {
    pieces: placed(pieces, at, q),
    tip: placedPoint([0, 0, out], at, q),
    air: { rear: placedPoint(on(r + 0.021, rearZ), at, q), front: placedPoint(on(r + 0.021, frontZ), at, q) },
    length,
  };
}

/** An air hose through `points`: from the mouth of a fitting to a valve, a post or the floor. */
export const airHose = (slot: string, points: readonly Vec3[], radius = 0.004): Piece => cable(slot, points, radius, 'hose');

/**
 * The connector of a device and its cable: a knurled nut and a moulded plug that stand out of the device at `at` along `aim`, and the
 * cable from there through `path`. Slots `<id>-nut`, `<id>-plug` and `<id>`.
 */
export function pluggedCable(id: string, at: Vec3, aim: Aim, path: readonly Vec3[], radius = 0.0028): Piece[] {
  const [nut, plug] = [3.2 * radius, 5.7 * radius];
  const q = AIM[aim];
  return [
    ...placed(
      [
        piece(`${id}-nut`, rod(2.85 * radius, nut, 'z'), [0, 0, nut / 2], 'steel'),
        piece(`${id}-plug`, rod(2.3 * radius, plug, 'z'), [0, 0, nut + plug / 2], 'collar'),
      ],
      at,
      q,
    ),
    cable(id, [placedPoint([0, 0, nut + plug - radius], at, q), placedPoint([0, 0, nut + plug + 4 * radius], at, q), ...path], radius),
  ];
}

/** A size without the noise of the sums it comes from: a shape that differs in the last digit would be made again at every step. */
export const tidy = (v: number): number => Math.round(v * 1e6) / 1e6;

/**
 * The telescope of a vertical axis: a housing on the carriage, its bottom `clear` above the bottom of the head at the top of the stroke,
 * and as many stages as keep the travel of each within `stage`. A stage stays `hold` inside the one before; `lip` staggers their ends.
 */
export const TELESCOPE = { size: 0.104, clear: 0.14, stage: 0.3, hold: 0.06, lip: 0.006, slide: 0.044, step: 0.014, cover: 0.03 } as const;

/** The housing of a telescope: how high its two ends are, how many stages come out of it, and how far each goes. */
export interface Telescope {
  bottom: number;
  top: number;
  count: number;
  reach: number;
}
export function mastOf({ base, strokeY }: { base: number; strokeY: number }): Telescope {
  const mast = TELESCOPE;
  const count = Math.max(1, Math.ceil(strokeY / mast.stage - 1e-9));
  const reach = tidy(strokeY / count);
  const bottom = base + strokeY + mast.clear;
  return { bottom, top: bottom + tidy(reach + mast.hold + 0.01), count, reach };
}

/** What comes out of that housing, `out` metres of the stroke now: its stages, and the last one, `last` long, that stands at `foot`. */
export function telescopeStages({ bottom, count, reach }: Telescope, out: number, foot: number, last: number): Piece[] {
  const mast = TELESCOPE;
  const tall = tidy(reach + mast.hold);
  return [
    ...Array.from({ length: count - 1 }, (_, i) => {
      const k = i + 1;
      const wide = tidy(mast.slide + mast.step * (count - k));
      const end = bottom - mast.lip * k - (out * k) / count;
      return piece(`stage-${k}`, box([wide, tall, wide], 0.003), [0, end + tall / 2, 0], 'steel');
    }),
    piece('slide', slotted(mast.slide, mast.slide, last, 'y'), [0, foot + last / 2, 0], 'frame'),
  ];
}
