/**
 * Manipulators (plan-vis C5, C9; PL-10): the two-axis pick and place and the three-axis gantry. Each axis is a beam with guide rails, a
 * carriage on runner blocks and a servo motor; the vertical one is a telescope that hangs in front of the beam, and the gripper is at
 * its end. The part view is posed at the head, so the frame stays put in the world while the bridge, the carriage and the head move.
 *
 * Both machines are built in a frame of their own, u along the part, y up and w toward the side a person works from, and turned half
 * round where that side is the far one. Every piece keeps its shape through all the strokes, so no move makes new geometry.
 */
import type { PartView, Vec3 } from '../../contracts';
import type { Role } from '../look';
import { withFootRoom } from './operator';
import { withPlateRoom } from './sensors';
import {
  AIM,
  aboutZ,
  airHose,
  box,
  cable,
  conjugate,
  extrusion,
  FACING,
  floorBox,
  isClear,
  piece,
  pieceExtent,
  placed,
  pluggedCable,
  rod,
  rotate,
  slotted,
  TAG,
  tagPlate,
  type Aim,
  type ModelBuilder,
  type ModelContext,
  type ModelFamily,
  type Piece,
  type Section,
} from './shared';

/** The sizes of a manipulator's frame, axes and gripper, in metres. */
export const MANIPULATOR = {
  column: 0.08, // square profile of a column
  foot: { size: 0.16, thick: 0.014 }, // the plate that bolts a column to the floor
  gusset: { size: 0.09, thick: 0.05 },
  beam: 0.08, // the beam of a pick and place; the bridge of a gantry is as wide
  rail: 0.06, // a rail of a gantry
  bridge: { height: 0.1, short: 0.045 }, // the painted box girder of a gantry; it ends `short` of the middle of each rail
  truck: { width: 0.16, height: 0.06, depth: 0.16 }, // a gantry truck rides on a rail and holds an end of the bridge
  overhang: 0.2, // a column stands this far beyond the end of the stroke, so the head clears it
  above: 0.3, // the rail stands this far above the top of the Y stroke, as the core's frame does
  guideRail: { width: 0.022, height: 0.016 }, // on a rail of a gantry
  guide: { thick: 0.012, height: 0.072, rail: 0.016, beyond: 0.1 }, // two rails on one plate, on the face of a beam
  runner: 0.012, // the blocks that ride on them
  carriage: { width: 0.16, height: 0.16, thick: 0.03 },
  /**
   * The telescope: a housing on the carriage, its bottom `clear` above the bottom of the pad at the top of the stroke, and as many
   * stages as keep the travel of each within `stage`. A stage stays `hold` inside the one before; `lip` staggers their ends.
   */
  mast: { size: 0.104, clear: 0.14, stage: 0.3, hold: 0.06, lip: 0.006, slide: 0.044, step: 0.014, cover: 0.03 },
  motor: { flange: 0.012, length: 0.08, size: 0.064, cap: 0.022 },
  bearing: { length: 0.05, size: 0.07 }, // at the driven end of each rail of a gantry, joined by a shaft
  /** A cable chain: how long a link is, and how many of them lie round the bend; `spare` is the least that lies flat on each side of it. */
  chain: { pitch: 0.03, round: 5, height: 0.022, width: 0.04, notch: 0.005, spare: 0.03 },
  tray: { width: 0.052, wall: 0.014, thick: 0.003 }, // what the chain lies in
  bezel: { height: 0.028, width: 0.22, depth: 0.14 },
  /** The jaws close across the item, onto a box as wide as the core makes them (`BOX_BASE`): `closed` is half of that. */
  clamp: {
    body: [0.14, 0.034, 0.26],
    jaw: { thick: 0.026, width: 0.12, finger: 0.1 },
    arm: { width: 0.09, height: 0.02, length: 0.12 },
    pad: 0.01,
    closed: 0.15,
    travel: 0.065,
  },
  /** The cups fill the pad's own thickness under a plate, and hang `drop` lower until they hold something. */
  vacuum: { plate: 0.012, body: [0.2, 0.03, 0.13], radius: 0.022, pressed: 0.027, drop: 0.006, x: 0.11, z: 0.065 },
  /** The gripping mark: bands across the head, as deep as the bezel they lie on, and a light bar of bands along the top of the bridge. */
  mark: { bands: 5, thickness: 0.016, bar: { height: 0.04, width: 0.12, short: 0.09 } },
} as const;

/** How far behind the telescope the middle of its beam lies: the carriage, its runner blocks and the guide rails are between them. */
const BEHIND = MANIPULATOR.mast.size / 2 + MANIPULATOR.carriage.thick + MANIPULATOR.runner + MANIPULATOR.guide.thick + MANIPULATOR.beam / 2;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
/** A size without the noise of the sums it comes from: a shape that differs in the last digit would be made again at every step. */
const tidy = (v: number): number => Math.round(v * 1e6) / 1e6;
/** A cable with its points so tidied: they are sums too. */
const steady = (p: Piece): Piece =>
  p.shape.kind === 'tube'
    ? { ...p, shape: { ...p.shape, points: p.shape.points.map(([x, y, z]) => [tidy(x), tidy(y), tidy(z)] as const) } }
    : p;

// ---------------------------------------------------------------------------------------------------------------------
// Where it stands
// ---------------------------------------------------------------------------------------------------------------------

/** The two ends of a stroke, seen from the head. */
interface Span {
  lo: number;
  hi: number;
}
/** What the two machines share: the strokes and the heights, seen from the head, and where a column may stand. */
interface Site {
  /** 1 where the side a person works from is the part's +z, -1 where the machine is turned half round. */
  side: 1 | -1;
  u: Span;
  w: Span;
  floor: number;
  /** The bottom of the pad with the Y axis at zero, and how far below the top of its stroke it is now. */
  base: number;
  out: number;
  strokeY: number;
  padHalf: number;
  /** The rail of a gantry, or the beam of a pick and place. */
  track: number;
  /** Whether the rest of the scene is known: then the machine has its cables, hoses and name plate too. */
  dressed: boolean;
  /** Whether a column at (u, w) from the floor up to `top` meets no other part. */
  free(u: number, w: number, top: number): boolean;
}

/** The part's own origin (all axes at zero, the bottom of the pad), seen from the head. */
function homeOf(view: PartView, context: ModelContext): Vec3 {
  // The core rounds the axes it publishes to the millimetre and the pose is exact: the scene's own place keeps the frame still.
  const at = context.scenePart?.position;
  if (at) return rotate(conjugate(view.pose.q), [at[0] - view.pose.p[0], at[1] - view.pose.p[1], at[2] - view.pose.p[2]]);
  return [-num(view.state.x), -num(view.state.y) - view.pose.size[1] / 2, -num(view.state.z)];
}

function siteOf(view: PartView, context: ModelContext): Site {
  const { above, foot } = MANIPULATOR;
  const [sx, sy, sz] = [num(view.state.strokeX), num(view.state.strokeY), num(view.state.strokeZ)];
  const home = homeOf(view, context);
  const floor = -view.pose.p[1];
  // Its own frame and beam are views too, and it draws them itself.
  const own = new Set([view.id, `${view.id}-frame`, `${view.id}-beam`]);
  const others = (context.parts ?? []).filter((p) => !own.has(p.id));
  const taken = others.map((p) => withFootRoom(withPlateRoom(p, others)));
  // A person works where most of the sensors and controls are, beside the middle of the stroke; the columns stand on the other side.
  let front = 0;
  for (const { pose } of others) {
    const z = rotate(conjugate(view.pose.q), [pose.p[0] - view.pose.p[0], 0, pose.p[2] - view.pose.p[2]])[2] - home[2] - sz / 2;
    if (z > 0.3) front++;
    else if (z < -0.3) front--;
  }
  const side = front < 0 ? -1 : 1;
  const span = (at: number, stroke: number): Span => (side > 0 ? { lo: at, hi: at + stroke } : { lo: -at - stroke, hi: -at });
  // A millimetre less than the plate: what only just touches it must not be in its way at one step and out of it at the next.
  const half = foot.size / 2 - 0.001;
  const padHalf = view.pose.size[1] / 2;
  return {
    side,
    u: span(home[0], sx),
    w: span(home[2], sz),
    floor,
    base: home[1],
    out: home[1] + sy + padHalf,
    strokeY: sy,
    padHalf,
    track: home[1] + sy + above,
    dressed: context.parts !== undefined,
    // ponytail: by the box each part publishes now, so a part that moves into the place of a column would move it; no scene has one.
    free: (u, w, top) => isClear(view, taken, [side * u - half, floor + 0.001, side * w - half], [side * u + half, top, side * w + half]),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The frame
// ---------------------------------------------------------------------------------------------------------------------

/** A column on the plate that bolts it to the floor. */
function column(id: string, u: number, w: number, top: number, floor: number): Piece[] {
  const { column: size, foot } = MANIPULATOR;
  const from = floor + foot.thick;
  return [
    piece(`leg-${id}`, slotted(size, size, tidy(top - from), 'y'), [u, (top + from) / 2, w], 'frame'),
    piece(`foot-${id}`, box([foot.size, foot.thick, foot.size], 0.002), [u, floor + foot.thick / 2, w], 'steel'),
  ];
}

/** The corner plate between a column and what lies on it: its square corner is up at a < 0 (`toward` 1) or at a > 0 (-1). */
const corner = (toward: 1 | -1): Section => {
  const g = MANIPULATOR.gusset.size / 2;
  return toward > 0
    ? [
        [-g, g],
        [-g, -g],
        [g, g],
      ]
    : [
        [g, g],
        [-g, g],
        [g, -g],
      ];
};

/** Where a column of a pick and place may stand: this far behind the pad, and this far in from the end of the beam. */
const BESIDE = [0.36, 0.42, 0.48, 0.54, 0.6] as const;
const INSET = [0, 0.08, 0.16, 0.24] as const;

/** Where a column stands. */
interface Stand {
  x: number;
  z: number;
}

/** The two columns of a pick and place stand behind its beam, clear of what passes under it, and hold it by an arm each. */
function cantilever({ u, track, floor, free }: Site): { pieces: Piece[]; stands: Stand[] } {
  const { column: size, beam, overhang, gusset } = MANIPULATOR;
  const top = track - beam / 2;
  const back = -BEHIND - beam / 2;
  const stands: Stand[] = [];
  const pieces = ([-1, 1] as const).flatMap((end, i) => {
    const id = 'ab'[i]!;
    const spots = INSET.flatMap((inset) => BESIDE.map((w) => [end < 0 ? u.lo - overhang + inset : u.hi + overhang - inset, -w] as const));
    const [x, z] = spots.find(([a, b]) => free(a, b, top)) ?? spots[0]!;
    stands.push({ x, z });
    const length = back - (z - size / 2);
    return [
      ...column(id, x, z, top, floor),
      piece(`arm-${id}`, slotted(size, beam, tidy(length), 'z'), [x, track, back - length / 2], 'frame'),
      piece(`gusset-${id}`, extrusion(corner(1), gusset.thick, 'x'), [x, top - gusset.size / 2, z + (size + gusset.size) / 2], 'steel'),
    ];
  });
  return { pieces, stands };
}

/** How far out of the stroke a rail of a gantry may lie: the first that lets both of its columns stand clear. */
const OUT = [MANIPULATOR.overhang, 0.26, 0.32, 0.38, 0.44, 0.5] as const;

/** How far beyond each end of its stroke the columns of a gantry may stand: the first two that leave both rails a place. */
const PAST = [MANIPULATOR.overhang, 0.27, 0.34, 0.41]
  .flatMap((lo, i, all) => all.map((hi, j) => ({ lo, hi, more: i + j })))
  .sort((a, b) => a.more - b.more);

/** The four columns of a gantry with its two rails, which lie at `far` and `near` across the part, from the first of `ends` to the last. */
function portal({ u, w, track, floor, free }: Site): { pieces: Piece[]; far: number; near: number; ends: readonly [number, number] } {
  const { column: size, rail, guideRail, gusset, bearing } = MANIPULATOR;
  const top = track - rail;
  const [back, front] = [(out: number) => w.lo - out, (out: number) => w.hi + out];
  const lay = (ends: readonly number[], at: (out: number) => number) => OUT.find((out) => ends.every((x) => free(x, at(out), top)));
  const places = PAST.map(({ lo, hi }) => [u.lo - lo, u.hi + hi] as const);
  const ends = places.find((at) => lay(at, back) !== undefined && lay(at, front) !== undefined) ?? places[0]!;
  const [far, near] = [back(lay(ends, back) ?? OUT[0]), front(lay(ends, front) ?? OUT[0])];
  const length = tidy(ends[1] - ends[0] + size);
  const mid = (ends[0] + ends[1]) / 2;
  const driven = ends[1] + size / 2;
  const pieces: Piece[] = [];
  for (const [i, x] of ends.entries())
    for (const [j, z] of [far, near].entries()) {
      const id = 'abcd'[i * 2 + j]!;
      const inward = i === 0 ? 1 : -1;
      const at: Vec3 = [x + (inward * (size + gusset.size)) / 2, top - gusset.size / 2, z];
      pieces.push(...column(id, x, z, top, floor), piece(`gusset-${id}`, extrusion(corner(inward), gusset.thick, 'z'), at, 'steel'));
    }
  for (const [id, z] of [
    ['a', far],
    ['b', near],
  ] as const)
    pieces.push(
      piece(`rail-${id}`, slotted(rail, rail, length, 'x'), [mid, track - rail / 2, z], 'frame'),
      piece(`guide-x${id}`, box([length, guideRail.height, guideRail.width], 0.002), [mid, track + guideRail.height / 2, z], 'steel'),
      piece(
        `bearing-x${id}`,
        box([bearing.length, bearing.size, bearing.size], 0.003),
        [driven + bearing.length / 2, track - rail / 2, z],
        'steel',
      ),
    );
  pieces.push(
    // One motor moves both ends of the bridge alike: a shaft carries its turn across to the other rail.
    piece('shaft-x', rod(0.012, tidy(near - far), 'z'), [driven + bearing.length / 2, track - rail / 2, (far + near) / 2], 'steel'),
    ...servo('x', [driven + bearing.length, track - rail / 2, near], '+x'),
  );
  return { pieces, far, near, ends };
}

// ---------------------------------------------------------------------------------------------------------------------
// The axes
// ---------------------------------------------------------------------------------------------------------------------

/** A servo motor: its flange is at `at`, and the square body with the encoder at its back stands out of it along `aim`. */
function servo(id: string, at: Vec3, aim: Aim): Piece[] {
  const { flange, length, size, cap } = MANIPULATOR.motor;
  return placed(
    [
      piece(`flange-${id}`, box([size + 0.008, size + 0.008, flange], 0.002), [0, 0, flange / 2], 'steel'),
      piece(`motor-${id}`, box([size, size, length], 0.006), [0, 0, flange + length / 2], 'motor'),
      piece(`motor-cap-${id}`, box([size * 0.85, size * 0.85, cap], 0.004), [0, 0, flange + length + cap / 2], 'collar'),
    ],
    at,
    AIM[aim],
  );
}

/** An axis in a frame of its own: x along its beam, z out of the face its carriage rides on, and the telescope at x = z = 0. */
interface AxisBeam {
  axis: 'x' | 'z';
  /** The stroke of the carriage, and the two ends of the beam. */
  stroke: Span;
  from: number;
  to: number;
  /** The middle of the beam. */
  y: number;
}

/** Two guide rails on the plate that joins them: a runs out of the beam, b up. */
const GUIDE: Section = (() => {
  const { thick, height, rail } = MANIPULATOR.guide;
  const [t, h] = [thick / 2, height / 2];
  return [
    [-t, -h],
    [t, -h],
    [t, -h + rail],
    [0.004 - t, -h + rail],
    [0.004 - t, h - rail],
    [t, h - rail],
    [t, h],
    [-t, h],
  ];
})();

/** The guide rails on the face of the beam, and the carriage that rides on them. */
function carriage({ axis, stroke, y }: AxisBeam): Piece[] {
  const { guide, runner, carriage: car, mast } = MANIPULATOR;
  const back = -mast.size / 2 - car.thick;
  return [
    piece(
      `guide-${axis}`,
      extrusion(GUIDE, tidy(stroke.hi - stroke.lo + 2 * guide.beyond), 'x'),
      [(stroke.lo + stroke.hi) / 2, y, back - runner - guide.thick / 2],
      'steel',
    ),
    piece('runners', box([car.width - 0.02, guide.height + 0.02, runner], 0.002), [0, y, back - runner / 2], 'steel'),
    piece('carriage', box([car.width, car.height, car.thick]), [0, y, back + car.thick / 2], 'housing'),
  ];
}

// A cable chain is drawn with shapes that never change. Its bend is a half ring of links that rolls along the run that lies still, as a
// wheel does, and goes back by one link each time it has rolled past one; each run is laid out of pieces of 1, 2, 4... links, shown or
// hidden, so that it is as many links long as it has to be. The links are the same in number at every place of the carriage.

/** The radius of the bend: as many whole links as `round` says go round half a turn. */
const BEND = (MANIPULATOR.chain.pitch * MANIPULATOR.chain.round) / Math.PI;
/** How far out of the centre it turns about the middle of the half ring lies. */
const BEND_MIDDLE = (BEND + MANIPULATOR.chain.height / 2) / 2;
const RUNS = [32, 16, 8, 4, 2, 1] as const;

/** The side view of `n` links with a notch at each joint, straight, or round the bend from its lowest point. */
function linksSection(n: number, round: boolean): Section {
  const { pitch, height, notch } = MANIPULATOR.chain;
  const h = height / 2;
  const at = (s: number, up: number): readonly [number, number] => {
    if (!round) return [tidy(s - (n * pitch) / 2), tidy(up)];
    const angle = s / BEND - Math.PI / 2;
    return [tidy((BEND - up) * Math.cos(angle) - BEND_MIDDLE), tidy((BEND - up) * Math.sin(angle))];
  };
  const face = (up: number): (readonly [number, number])[] => {
    const inner = up - Math.sign(up) * notch;
    const row = Array.from({ length: n }, (_, i) => [at(i * pitch, inner), at(i * pitch + notch, up), at((i + 1) * pitch - notch, up)]);
    return [...row.flat(), at(n * pitch, inner)];
  };
  return [...face(-h), ...face(h).reverse()];
}
const LINKS = new Map(RUNS.map((n) => [n, extrusion(linksSection(n, false), MANIPULATOR.chain.width, 'z')]));
const LINKS_ROUND = extrusion(linksSection(MANIPULATOR.chain.round, true), MANIPULATOR.chain.width, 'z');

/** Where on the carriage plate the bracket holds the moving end of a chain. */
const CHAIN_END = 0.01 - MANIPULATOR.carriage.width / 2;

/** Where a cable chain runs, in a frame with x along it and y up. */
interface ChainPlace {
  axis: 'x' | 'z';
  /** The stroke of the carriage, and where on the carriage the chain's moving end is. */
  stroke: Span;
  end: number;
  /** The bottom of its tray and the middle of the chain across it; the tray reaches `shelf` further, to what holds it. */
  bottom: number;
  across: number;
  shelf: number;
}

/** The heights of a chain over the bottom of its tray: the middle of its lower run, and the top of its upper run. */
const CHAIN_LOW = MANIPULATOR.tray.thick + 0.001 + MANIPULATOR.chain.height / 2;
const CHAIN_TOP = CHAIN_LOW + 2 * BEND + MANIPULATOR.chain.height / 2;

/** A cable chain in its tray. It is fixed in the middle of the stroke, so it is half as long as the way the carriage goes. */
function cableChain({ axis, stroke, end, bottom, across, shelf }: ChainPlace): Piece[] {
  const { chain, tray } = MANIPULATOR;
  const { pitch } = chain;
  const id = `chain-${axis}`;
  const travel = tidy(stroke.hi - stroke.lo);
  const flat = Math.ceil((travel / 2 + 2 * chain.spare) / pitch - 1e-9); // the links that are not in the bend
  const fixed = (stroke.lo + stroke.hi) / 2 + end;
  const lower = (flat * pitch + end - fixed) / 2; // how much of it lies still now
  const longest = (flat * pitch + travel / 2) / 2;
  const count = Math.round(lower / pitch);
  const low = bottom + CHAIN_LOW;
  const turn = aboutZ((count * pitch - lower) / BEND);
  const out = rotate(turn, [BEND_MIDDLE, 0, 0]);
  const run = (name: string, from: number, links: number, y: number): Piece[] => {
    let laid = 0;
    return RUNS.filter((n) => n <= Math.round(longest / pitch)).map((n) => {
      const on = links - laid >= n;
      const x = (on ? from + laid * pitch : fixed) + (n * pitch) / 2;
      if (on) laid += n;
      return piece(`${id}-${name}-${n}`, LINKS.get(n)!, [x, on ? y : low, across], 'collar', on);
    });
  };
  const trayFrom = fixed - 0.02;
  const trayTo = fixed + longest + BEND + chain.height / 2 + 0.008;
  const w = tray.width / 2;
  const floor: [number, number][] = [
    [-w, 0],
    [w + shelf, 0],
    [w + shelf, tray.thick],
    ...(shelf > 0 ? ([[w, tray.thick]] as [number, number][]) : []),
    [w, tray.wall],
    [w - tray.thick, tray.wall],
    [w - tray.thick, tray.thick],
    [tray.thick - w, tray.thick],
    [tray.thick - w, tray.wall],
    [-w, tray.wall],
  ];
  return [
    piece(
      `tray-${axis}`,
      extrusion(
        floor.map(([a, b]) => [tidy(a - shelf / 2), tidy(b - tray.wall / 2)] as const),
        tidy(trayTo - trayFrom),
        'x',
      ),
      [(trayFrom + trayTo) / 2, bottom + tray.wall / 2, across + shelf / 2],
      'steel',
    ),
    ...run('lower', fixed, count, low),
    { ...piece(`${id}-bend`, LINKS_ROUND, [fixed + lower + out[0], low + BEND + out[1], across], 'collar'), q: turn },
    ...run('upper', end, flat - count, low + 2 * BEND),
  ];
}

/** The bracket that carries the moving end of a chain: from the top of the carriage back over what lies between, down onto its links. */
function chainArm(carriageTop: number, over: number, place: ChainPlace): Piece {
  const { mast, carriage: car } = MANIPULATOR;
  const thick = 0.012;
  const front = -mast.size / 2 - 0.008;
  const [near, far] = [place.across + 0.02, place.across - 0.02];
  const links = place.bottom + CHAIN_TOP;
  const top = Math.max(over, links) + thick;
  const outline: [number, number][] = [
    [far, links],
    [near, links],
    ...(top - thick > links ? ([[near, top - thick]] as [number, number][]) : []),
    [front - thick, top - thick],
    [front - thick, carriageTop],
    [front, carriageTop],
    [front, top],
    [far, top],
  ];
  const [z, y] = [(far + front) / 2, (Math.min(links, carriageTop) + top) / 2];
  return piece(
    `chain-arm-${place.axis}`,
    extrusion(
      outline.map(([a, b]) => [tidy(a - z), tidy(b - y)] as const),
      0.05,
      'x',
    ),
    [-car.width / 2 + 0.025, y, z],
    'steel',
  );
}

/** How far in front of the telescope its motor stands. */
const IN_FRONT = (MANIPULATOR.mast.size + MANIPULATOR.motor.size) / 2 + 0.01;

/** The housing of a telescope: how high its two ends are, how many stages come out of it, and how far each goes. */
interface Telescope {
  bottom: number;
  top: number;
  count: number;
  reach: number;
}
export function mastOf({ base, strokeY }: Pick<Site, 'base' | 'strokeY'>): Telescope {
  const { mast } = MANIPULATOR;
  const count = Math.max(1, Math.ceil(strokeY / mast.stage - 1e-9));
  const reach = tidy(strokeY / count);
  const bottom = base + strokeY + mast.clear;
  return { bottom, top: bottom + tidy(reach + mast.hold + 0.01), count, reach };
}

/** What comes out of that housing, `out` metres of the stroke now: its stages, and the last one, `last` long, that stands at `foot`. */
export function telescopeStages({ bottom, count, reach }: Telescope, out: number, foot: number, last: number): Piece[] {
  const { mast } = MANIPULATOR;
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

/** The vertical axis: a telescope that a servo motor in front of its housing drives, its last stage on the head at `headTop`. */
function telescope(site: Site, headTop: number): Piece[] {
  const { mast, motor } = MANIPULATOR;
  const tube = mastOf(site);
  const { bottom, top } = tube;
  const { size } = mast;
  const last = tidy(tidy(tube.reach + mast.hold) + mast.clear - site.padHalf - headTop);
  return [
    piece('mast', box([size, tidy(top - bottom), size]), [0, (top + bottom) / 2, 0], 'painted'),
    piece('guide-y', box([size + 0.016, 0.02, size + 0.016], 0.003), [0, bottom + 0.01, 0], 'steel'),
    // The belt from the motor to the spindle of the telescope runs under this cover.
    piece(
      'drive-y',
      box([size, mast.cover, size + motor.size + 0.01], 0.006),
      [0, top + mast.cover / 2, (motor.size + 0.01) / 2],
      'housing',
    ),
    ...servo('y', [0, top, IN_FRONT], '-y'),
    ...telescopeStages(tube, site.out, headTop, last),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The gripper
// ---------------------------------------------------------------------------------------------------------------------

const isClamp = (view: PartView): boolean => view.state.gripper === 'clamp';
const isHolding = (view: PartView): boolean => view.state.holding === true;
/** What its lamps say (PL-23): the signal `gripped`, as the program reads it, also when the sensor is broken; without it, the truth. */
const saysGripped = (view: PartView): boolean => {
  const signal = view.signals.gripped;
  return typeof signal === 'boolean' ? signal : isHolding(view);
};

/** Where the plate the telescope ends on is, and the top of the bezel that lies over it, seen from the middle of the pad. */
function headOf(view: PartView): { top: number; bezel: number } {
  const { vacuum, clamp, bezel } = MANIPULATOR;
  const half = view.pose.size[1] / 2;
  const top = isClamp(view) ? half : half + vacuum.plate;
  return { top, bezel: top + (isClamp(view) ? clamp : vacuum).body[1] + bezel.height };
}

/** One jaw of the clamp: an arm that slides in the body, the finger down the side of the item, and the rubber that meets it. */
function jaw(id: 'a' | 'b', half: number, close: number, lift: number): Piece[] {
  const { body, jaw: j, arm, pad, closed, travel } = MANIPULATOR.clamp;
  const reach = closed + travel * (1 - close); // the face of the rubber
  const armY = half + body[1] / 2;
  const top = armY + arm.height / 2;
  const tall = tidy(top + half + j.finger);
  const end = reach + pad + j.thick;
  const pieces = [
    piece(`jaw-${id}`, box([j.width, tall, j.thick], 0.004), [0, top - tall / 2 + lift, end - j.thick / 2], 'painted'),
    piece(`jaw-arm-${id}`, box([arm.width, arm.height, arm.length], 0.002), [0, armY, end - 0.004 - arm.length / 2], 'chrome'),
    piece(
      `jaw-pad-${id}`,
      box([j.width - 0.016, j.finger - 0.02, pad], 0.002),
      [0, -half - j.finger / 2 + lift, reach + pad / 2],
      'rubber',
    ),
  ];
  return id === 'b' ? pieces : placed(pieces, [0, 0, 0], AIM['-z']);
}

/** The gripper with its status lamp: jaws that close across the item, or cups that sit on it. What it holds touches the pad's bottom. */
function gripper(view: PartView, site: Site): Piece[] {
  const [w, , d] = view.pose.size;
  const { vacuum, clamp, bezel } = MANIPULATOR;
  const { padHalf: half } = site;
  const head = headOf(view);
  const lamp: Role = saysGripped(view) ? 'lamp' : 'lampOff';
  const body = (isClamp(view) ? clamp : vacuum).body;
  const bezelY = head.bezel - bezel.height / 2;
  const out: Piece[] = [
    piece('gripper-bezel', box([bezel.width, bezel.height, bezel.depth], 0.004), [0, bezelY, 0], 'collar'),
    piece('gripper-lamp', box([bezel.width + 0.012, 0.016, bezel.depth + 0.012], 0.003), [0, bezelY + 0.002, 0], lamp),
    piece('gripper-front-lamp', box([body[0] - 0.04, 0.014, 0.008], 0.002), [0, head.top + body[1] / 2, body[2] / 2 + 0.003], lamp),
  ];
  if (isClamp(view)) {
    const close = clamp01(num(view.state.closeFraction));
    // The fingers ride up in the last centimetres over the floor: they are never below it.
    const lift = Math.max(0, clamp.jaw.finger + 0.005 + half + site.floor);
    out.push(
      piece('head', box(view.pose.size), [0, 0, 0], 'steel'),
      piece('gripper-body', box(body, 0.004), [0, head.top + body[1] / 2, 0], 'housing'),
      ...jaw('a', half, close, lift),
      ...jaw('b', half, close, lift),
    );
    return out;
  }
  const held = isHolding(view);
  // Free, a cup hangs a little lower; what it takes presses it flat and wide against the plate.
  const drop = held ? 0 : Math.max(0, Math.min(vacuum.drop, -half - site.floor));
  const tall = tidy(2 * half + (held ? 0 : vacuum.drop));
  out.push(
    piece('head', box([w, vacuum.plate, d], 0.003), [0, half + vacuum.plate / 2, 0], 'steel'),
    piece('gripper-manifold', box(body, 0.004), [0, head.top + body[1] / 2, 0], 'housing'),
    ...[0, 1, 2, 3].map((i) =>
      piece(
        `cup-${i}`,
        rod(held ? vacuum.pressed : vacuum.radius, tall, 'y'),
        [i % 2 === 0 ? -vacuum.x : vacuum.x, tall / 2 - half - drop, i < 2 ? -vacuum.z : vacuum.z],
        'rubber',
      ),
    ),
  );
  return out;
}

/**
 * The gripping mark of a gantry (C10), lit and rubber bands in turn while the gripper holds and all dark while it is open. A gantry
 * stands tall and is seen from far away, so the bands lie across its head and along a light bar on the bridge, whose top is `deck`.
 */
function gripMark(view: PartView, deck: number, far: number, near: number): Piece[] {
  const { bezel, mark } = MANIPULATOR;
  const { bands, thickness, bar } = mark;
  const across = view.pose.size[0] / bands;
  const along = tidy((near - far - 2 * bar.short) / bands);
  const top = headOf(view).bezel;
  // Flush with the face of the bridge that the carriage rides on, and out over its back.
  const u = -BEHIND + MANIPULATOR.beam / 2 - bar.width / 2;
  return Array.from({ length: bands }, (_, i) => {
    const role: Role = !saysGripped(view) ? 'lampOff' : i % 2 === 0 ? 'lamp' : 'rubber';
    const n = i + 0.5;
    return [
      piece(`grip-mark-${i}`, box([across, thickness, bezel.depth], 0.002), [across * (n - bands / 2), top + thickness / 2, 0], role),
      piece(`grip-bar-${i}`, box([bar.width, bar.height, along], 0.003), [u, deck + bar.height / 2, far + bar.short + along * n], role),
    ];
  }).flat();
}

// ---------------------------------------------------------------------------------------------------------------------
// What connects it, and what it says: cables, the air, the switches at the ends of its strokes and its name
// ---------------------------------------------------------------------------------------------------------------------

const CABLE = { motor: 0.0035, supply: 0.006, air: 0.005 } as const;
/** The middle of the body of a servo motor, out of what it is bolted to. */
const MOTOR_MIDDLE = MANIPULATOR.motor.flange + MANIPULATOR.motor.length / 2;

/** A cable that ends down the face of a column, from `y` at (x, z): over the plate it stands on, away by `out`, to a box beside it. */
function downTo(way: readonly Vec3[], [x, y, z]: Vec3, out: readonly [number, number], floor: number, radius: number): Vec3[] {
  const on = floor + MANIPULATOR.foot.thick + radius + 0.001;
  const off = (d: number, h: number): Vec3 => [x + out[0] * d, h, z + out[1] * d];
  return [
    ...way,
    [x, y, z],
    [x, (y + floor) / 2, z],
    [x, floor + 0.1, z],
    off(0.012, on + 0.012),
    off(0.045, on),
    off(0.09, floor + 0.016),
  ];
}
/** A path with a point every 0.3 m at least: a stretch much longer than the one beside it makes the curve swing out and fold back. */
const held = (path: readonly Vec3[]): Vec3[] =>
  path.flatMap((b, i) => {
    const a = path[i - 1] ?? b;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.3));
    return Array.from({ length: steps }, (_, n) => a.map((v, k) => v + ((b[k]! - v) * (n + 1)) / steps) as unknown as Vec3);
  });
/** The supply of the machine along a path, with the box it comes from. */
const supplyCable = (path: Vec3[], floor: number): Piece[] => [
  cable('supply', held(path), CABLE.supply),
  ...floorBox('supply', path.at(-1)!, floor),
];

/** The cable of the motor at the end of a beam or a rail, whose flange is at `at`: out of its underside and down the column there. */
function motorCable([x, y, z]: Vec3, stand: Stand, floor: number): Piece[] {
  const { column: size, motor } = MANIPULATOR;
  const from = x + MOTOR_MIDDLE;
  const face = stand.x + size / 2 + CABLE.motor + 0.001;
  const path = downTo([[from - 0.004, y - 0.12, z]], [face, y - 0.26, stand.z], [1, 0], floor, CABLE.motor);
  return [...pluggedCable('cable-x', [from, y - motor.size / 2, z], '-y', path, CABLE.motor), ...floorBox('cable-x', path.at(-1)!, floor)];
}

/** In the frame of an axis: the cable of the vertical axis's motor, round the housing to the bracket of the chain, whose top is `end`. */
function mastCable(site: Site, end: number): Piece[] {
  const { mast, motor, carriage: car } = MANIPULATOR;
  const y = mastOf(site).top - MOTOR_MIDDLE;
  const x = -mast.size / 2 - 0.034;
  const path: Vec3[] = [
    [x, y, 0.06],
    [x, (y + end) / 2 + 0.01, 0],
    [x + 0.008, end + 0.03, -0.06],
    [-car.width / 2 + 0.025, end + CABLE.motor, -0.085],
  ];
  return pluggedCable('cable-y', [-motor.size / 2, y, IN_FRONT], '-x', path, CABLE.motor);
}

/** The air of the gripper, which comes down inside the telescope: from the bezel round to the side of the body under it. */
function gripHose(view: PartView): Piece {
  const { bezel, clamp, vacuum } = MANIPULATOR;
  const body = (isClamp(view) ? clamp : vacuum).body;
  const head = headOf(view);
  const [low, high] = [head.top + body[1] / 2, head.bezel - bezel.height / 2];
  const out = bezel.width / 2 + 0.03;
  return airHose(
    'hose-grip',
    [
      [body[0] / 2, low, 0.02],
      [out - 0.008, low, 0.02],
      [out, (low + high) / 2, 0.02],
      [out - 0.008, high, 0.02],
      [bezel.width / 2, high, 0.02],
    ],
    CABLE.air,
  );
}

/** A proximity switch at an end of a stroke, with the lamp that says the carriage is there (PL-23); its lamp looks along `facing`. */
function endSwitch(view: PartView, axis: 'x' | 'y' | 'z', end: 'Min' | 'Max', at: Vec3, size: Vec3, facing: 1 | -1): Piece[] {
  const id = `limit-${axis}-${end.toLowerCase()}`;
  const lit = view.signals[`${axis}At${end}`] === true;
  return [
    piece(id, box(size, 0.002), at, 'collar'),
    piece(`${id}-lamp`, box([0.01, 0.01, 0.006], 0.001), [at[0], at[1], at[2] + facing * (size[2] / 2 + 0.002)], lit ? 'lamp' : 'lampOff'),
  ];
}

/** The switches at both ends of `stroke`: `place` says where one stands, `forward` whether the axis grows from `lo` to `hi`. */
function endSwitches(
  view: PartView,
  axis: 'x' | 'z',
  forward: boolean,
  place: (end: 'lo' | 'hi') => Vec3,
  size: Vec3,
  facing: 1 | -1,
): Piece[] {
  return (['Min', 'Max'] as const).flatMap((end) =>
    endSwitch(view, axis, end, place((end === 'Min') === forward ? 'lo' : 'hi'), size, facing),
  );
}

/** In the frame of an axis: the switches under its beam, a few millimetres from the carriage at each end, and those on the telescope. */
function axisSwitches(view: PartView, site: Site, { axis, stroke, y }: AxisBeam, height: number, forward: boolean): Piece[] {
  const { carriage: car, beam, mast } = MANIPULATOR;
  const size: Vec3 = [0.03, 0.02, 0.06];
  const off = car.width / 2 + 0.004 + size[0] / 2;
  const { bottom, top } = mastOf(site);
  const side = mast.size / 2 + 0.006;
  return [
    ...endSwitches(
      view,
      axis,
      forward,
      (end) => [end === 'lo' ? stroke.lo - off : stroke.hi + off, y - height / 2 - size[1] / 2, -BEHIND + beam / 2 + 0.016],
      size,
      1,
    ),
    ...endSwitch(view, 'y', 'Min', [side, bottom + 0.045, 0], [0.012, 0.03, 0.03], 1),
    ...endSwitch(view, 'y', 'Max', [side, top - 0.03, 0], [0.012, 0.03, 0.03], 1),
  ];
}

const isDigital = (view: PartView): boolean => view.state.variant === 'digital';

// ---------------------------------------------------------------------------------------------------------------------
// The two machines
// ---------------------------------------------------------------------------------------------------------------------

function pickPlace(view: PartView, site: Site): Piece[] {
  const { beam, column: size, overhang, carriage: car } = MANIPULATOR;
  const { u, track } = site;
  const axis: AxisBeam = { axis: 'x', stroke: u, from: u.lo - overhang - size / 2, to: u.hi + overhang + size / 2, y: track };
  const chain: ChainPlace = { axis: 'x', stroke: u, end: CHAIN_END, bottom: track + beam / 2, across: -BEHIND, shelf: 0 };
  const { pieces, stands } = cantilever(site);
  const arm = chainArm(track + car.height / 2, 0, chain);
  const connect = (): Piece[] => {
    const [a, b] = [stands[0]!, stands[1]!];
    const on = track + beam / 2 + CABLE.supply;
    const start = (u.lo + u.hi) / 2 + CHAIN_END;
    const behind = a.z - size / 2 - CABLE.supply - 0.001;
    return [
      ...cableChain(chain),
      arm,
      ...mastCable(site, arm.at[1] + pieceExtent(arm)[1]),
      ...motorCable([axis.to, track, -BEHIND], b, site.floor),
      // The supply of the machine: up a column, along its arm and the top of the beam, and into the fixed end of the chain.
      ...supplyCable(
        downTo(
          [
            [start - 0.003, chain.bottom + CHAIN_LOW, -BEHIND],
            [start - 0.05, on, -BEHIND],
            [start - 0.1, on, -BEHIND],
            [a.x + 0.04, on, -BEHIND],
            [a.x, on, -BEHIND - 0.05],
            [a.x, on, a.z],
          ],
          [a.x, track - 0.05, behind],
          [0, -1],
          site.floor,
          CABLE.supply,
        ),
        site.floor,
      ),
      ...(isDigital(view) ? axisSwitches(view, site, axis, beam, site.side > 0) : []),
      gripHose(view),
      ...tagPlate('name', view.name, [axis.from + 0.07, track, -BEHIND + beam / 2], FACING.front, 0.09),
    ];
  };
  return [
    ...pieces,
    piece('beam', slotted(beam, beam, tidy(axis.to - axis.from), 'x'), [(axis.from + axis.to) / 2, track, -BEHIND], 'frame'),
    piece('idler-x', box([0.018, 0.09, 0.086], 0.002), [axis.from - 0.009, track, -BEHIND], 'steel'),
    ...servo('x', [axis.to, track, -BEHIND], '+x'),
    ...carriage(axis),
    ...telescope(site, headOf(view).top),
    ...(site.dressed ? connect() : []),
    ...gripper(view, site),
  ];
}

function gantry(view: PartView, site: Site): Piece[] {
  const { beam, bridge, truck, guideRail, rail, tray, mark, motor, bearing, column: size, gusset, carriage: car } = MANIPULATOR;
  const { u, w, track } = site;
  const { pieces, far, near, ends } = portal(site);
  // The bridge hangs between the rails with its top level with their guides, so from above it reads as the bar of an H (C10).
  const deck = track + guideRail.height;
  const axis: AxisBeam = {
    axis: 'z',
    stroke: { lo: -w.hi, hi: -w.lo },
    from: -near + bridge.short,
    to: -far - bridge.short,
    y: deck - bridge.height / 2,
  };
  const truckY = deck + truck.height / 2;
  // The chain of the bridge lies on a shelf behind it, clear of the light bar on its top; that of the rails on the outside of one.
  const behind = mark.bar.width - beam / 2 + tray.width / 2;
  const chainZ: ChainPlace = {
    axis: 'z',
    stroke: axis.stroke,
    end: CHAIN_END,
    bottom: deck - bridge.height,
    across: -BEHIND - behind,
    shelf: behind - beam / 2 - tray.width / 2,
  };
  const chainX: ChainPlace = {
    axis: 'x',
    stroke: u,
    end: truck.width / 2 - BEHIND,
    bottom: track - 0.056,
    across: near + (rail + tray.width) / 2,
    shelf: 0,
  };
  const arm = chainArm(axis.y + car.height / 2, deck + mark.bar.height + 0.006, chainZ);
  const connect = (): Piece[] => {
    const end = ends[1] + size / 2; // of the rails
    const start = (u.lo + u.hi) / 2 + chainX.end;
    const under = track - rail - CABLE.supply - 0.001;
    const beside = near + gusset.thick / 2 + CABLE.supply + 0.001; // past the gusset of the column
    const face = near + size / 2 + CABLE.supply + 0.001;
    const truckTop = truckY + truck.height / 2;
    const plate = { from: ends[0] - size / 2, to: start - 0.09 };
    return [
      ...cableChain(chainX),
      ...motorCable([end + bearing.length, track - rail / 2, near], { x: end - size / 2, z: near }, site.floor),
      // From the bridge's motor back over the truck, where the chain of the rails ends.
      ...pluggedCable(
        'cable-z',
        [-BEHIND, truckY + motor.size / 2, near + truck.depth / 2 + MOTOR_MIDDLE],
        '+y',
        [
          [-BEHIND, truckTop + 0.045, near + truck.depth / 2 + 0.02],
          [-BEHIND, truckTop + 0.03, near + 0.05],
          [-BEHIND, truckTop + CABLE.motor, near + 0.02],
        ],
        CABLE.motor,
      ),
      // The supply of the machine: up a column, along the underside of the rail and straight into the fixed end of the chain.
      ...supplyCable(
        downTo(
          [
            [start - 0.003, chainX.bottom + CHAIN_LOW, chainX.across],
            [start - 0.05, chainX.bottom + CHAIN_LOW, chainX.across],
            [start - 0.12, under, beside],
            [ends[0] + size / 2 + 0.08, under, beside],
          ],
          [ends[0], under - 0.05, face],
          [0, 1],
          site.floor,
          CABLE.supply,
        ),
        site.floor,
      ),
      ...(isDigital(view)
        ? endSwitches(
            view,
            'x',
            site.side > 0,
            (at) => [(at === 'lo' ? u.lo + 0.06 : u.hi - 0.06) - BEHIND, deck - 0.014, near - rail / 2 - 0.015],
            [0.03, 0.02, 0.03],
            -1,
          )
        : []),
      gripHose(view),
      ...tagPlate(
        'name',
        view.name,
        [(plate.from + plate.to) / 2, track - rail / 2, near + rail / 2],
        FACING.front,
        Math.min(TAG.widest, plate.to - plate.from - 0.06),
      ),
    ];
  };
  // The bridge's own frame turned to face along the rails: its x runs to -w and its face looks to +u.
  const crossed = [
    piece('bridge', box([tidy(axis.to - axis.from), bridge.height, beam], 0.004), [(axis.from + axis.to) / 2, axis.y, -BEHIND], 'painted'),
    ...carriage(axis),
    ...telescope(site, headOf(view).top),
    ...(site.dressed ? [...cableChain(chainZ), arm, ...mastCable(site, arm.at[1] + pieceExtent(arm)[1])] : []),
    ...(site.dressed && isDigital(view) ? axisSwitches(view, site, axis, bridge.height, site.side < 0) : []),
  ];
  return [
    ...pieces,
    piece('truck-a', box([truck.width, truck.height, truck.depth], 0.004), [-BEHIND, truckY, far], 'housing'),
    piece('truck-b', box([truck.width, truck.height, truck.depth], 0.004), [-BEHIND, truckY, near], 'housing'),
    ...servo('z', [-BEHIND, truckY, near + truck.depth / 2], '+z'),
    ...(site.dressed ? connect() : []),
    ...placed(crossed, [0, 0, 0], AIM['+x']),
    ...gripper(view, site),
    ...gripMark(view, deck, far, near),
  ];
}

const build =
  (machine: (view: PartView, site: Site) => Piece[]): ModelBuilder =>
  (view, context) => {
    const site = siteOf(view, context);
    const pieces = machine(view, site).map(steady);
    return site.side > 0 ? pieces : placed(pieces, [0, 0, 0], AIM['-z']);
  };

export const MANIPULATORS: ModelFamily = { 'pick-place': build(pickPlace), gantry: build(gantry) };
