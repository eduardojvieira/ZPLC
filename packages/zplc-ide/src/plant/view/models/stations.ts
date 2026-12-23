/**
 * Stations (plan-vis C6, upgraded for C9 S3-05, S3-06 & S3-07): the stacker crane with its mast and high-bay rack, the layer
 * palletizer (skipping duplicate portals emitted by pick-place/gantry), and the CNC machining centre with its doors.
 *
 * With the rest of the scene (`context.parts`) each of them is a machine: what moves it, what holds it and what connects it (PL-10), and
 * nothing of it floats or passes through anything (PL-11, measured in stations.test.ts). Asked for alone, a model is its body only. The
 * hoist of the lift and the base of the scale are made here for conveyors.ts and sensors.ts, which draw those parts.
 */
import type { PartView, Quat, ScenePart, Vec3 } from '../../contracts';
import type { Role } from '../look';
import { STACK_LIGHT } from './operator';
import {
  aboutZ,
  AIM,
  box,
  cable,
  conjugate,
  extrusion,
  FACING,
  gearMotor,
  levellingLeg,
  piece,
  placed,
  pneumaticCylinder,
  rod,
  rotate,
  slotted,
  tagPlate,
  type ModelBuilder,
  type ModelContext,
  type ModelFamily,
  type Piece,
  type Section,
} from './shared';

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// ---------------------------------------------------------------------------------------------------------------------
// What several stations share (PL-10): where the views of one part lie from each other, and a cable chain.
// ---------------------------------------------------------------------------------------------------------------------

/** A size without the noise of the sums it comes from: a shape that differs in the last digit would be made again at every step. */
const tidy = (v: number): number => Math.round(v * 1e6) / 1e6;
const tidyPoint = ([x, y, z]: Vec3): Vec3 => [tidy(x), tidy(y), tidy(z)];
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Where `other` stands in the frame of `view`. */
const fromView = (view: PartView, other: PartView): Vec3 => {
  const [p, o] = [view.pose.p, other.pose.p];
  return tidyPoint(rotate(conjugate(view.pose.q), [o[0] - p[0], o[1] - p[1], o[2] - p[2]]));
};
/** The view of kind `part` that the scene part of `view` publishes too: `crane-mast` belongs to `crane`. */
const sibling = (view: PartView, context: ModelContext, part: string): PartView | undefined =>
  context.parts?.find((p) => p.part === part && (view.id === p.id || view.id.startsWith(`${p.id}-`)));
const shifted = (pieces: readonly Piece[], at: Vec3): Piece[] => placed(pieces, at, AIM['+z']);
/** A cable or a hose whose points are free of noise, so its shape stays the same while its machine moves. */
const steadyCable = (slot: string, points: readonly Vec3[], radius: number, role: Role = 'cable'): Piece => {
  const p = cable(slot, points.map(tidyPoint), radius, role);
  return p.shape.kind === 'tube' ? { ...p, shape: { ...p.shape, points: p.shape.points.map(tidyPoint) } } : p;
};

/** A cable chain: a link, the thickness and width of a run, the radius of its bend, and the least that lies flat beside the bend. */
export const CHAIN_GUIDE = { link: 0.03, thick: 0.02, width: 0.036, bend: 0.045, spare: 0.03 } as const;

/** The outline of `n` links in a row, with a notch between every two. */
const linksSection = (n: number): Section => {
  const { link, thick } = CHAIN_GUIDE;
  const [h, notch] = [thick / 2, 0.004];
  const edge = Array.from({ length: n }, (_, i) => (i - n / 2) * link).flatMap((x) => [
    [x, h - notch] as const,
    [x + 0.005, h - notch] as const,
    [x + 0.005, h] as const,
    [x + link, h] as const,
  ]);
  return [...edge.map(([x, y]) => [x, -y] as const), ...edge.reverse()];
};
/**
 * The runs a chain is made of: any number of links up to 63 is a sum of these, so a stroke makes nothing new. A run that is not in the sum
 * is left out and not hidden: the bounds of a model, which place the camera, hold its hidden pieces too.
 */
const RUNS = [32, 16, 8, 4, 2, 1] as const;
const RUN_SHAPES = RUNS.map((n) => extrusion(linksSection(n), CHAIN_GUIDE.width, 'z'));
/** The bend: half a turn between two runs with a link of each on it, a little thinner than the links it slides over. */
const BEND_SHAPE = (() => {
  const { link, thick, width, bend: r } = CHAIN_GUIDE;
  const h = thick / 2 - 0.002;
  const arc = (radius: number) =>
    Array.from({ length: 11 }, (_, i) => (i / 10 - 0.5) * Math.PI).map((a) => [radius * Math.cos(a), radius * Math.sin(a)] as const);
  const outline: Section = [[-link, -r - h], ...arc(r + h), [-link, r + h], [-link, r - h], ...arc(r - h).reverse(), [-link, -r + h]];
  return extrusion(outline, width - 0.004, 'z');
})();

/**
 * A cable chain in a frame of its own: two runs along x, the moving one above the one that lies still, and the bend at +x, which goes
 * half as far as the moving end. `ends` are the least and the most that the moving end reaches, and `still` is where the other end is.
 */
function cableChain(id: string, moving: number, ends: readonly [number, number], still: number): Piece[] {
  const { link, bend, spare } = CHAIN_GUIDE;
  const flat = Math.max(ends[1] - still, still - ends[0]) + 2 * spare; // both runs together: all the chain but its bend
  const turn = (flat + moving + still) / 2;
  const run = (name: string, from: number, y: number): Piece[] => {
    const links = Math.floor((turn - from) / link + 1e-6);
    let at = from;
    return RUNS.flatMap((n, i) => {
      if ((links & n) === 0) return [];
      at += n * link;
      return [piece(`${id}-${name}-${n}`, RUN_SHAPES[i]!, [at - (n * link) / 2, y, 0], 'collar')];
    });
  };
  return [...run('run', moving, bend), ...run('still', still, -bend), piece(`${id}-bend`, BEND_SHAPE, [turn, 0, 0], 'collar')];
}

/** The switch at an end of an axis: its housing and, `lampAt` from it, the lamp that says the axis is there (PL-23). */
const endSwitch = (id: string, at: Vec3, lampAt: Vec3, on: boolean): Piece[] => [
  piece(`${id}-switch`, box([0.03, 0.022, 0.022], 0), at, 'housing'),
  piece(`${id}-lamp`, box([0.012, 0.01, 0.01], 0), [at[0] + lampAt[0], at[1] + lampAt[1], at[2] + lampAt[2]], on ? 'lamp' : 'lampOff'),
];
/** What the core's switch at an end of an axis says or, in a variant that publishes no such switch, whether the axis is there. */
const atEnd = (view: PartView, signal: string, there: boolean): boolean => {
  const said = view.signals[signal];
  return typeof said === 'boolean' ? said : there;
};
const NEAR = 0.001; // as near as the core's own switches take for the end

/** The sizes of the stacker crane's frame, in metres; the cell rail sizes are the core's (they hold the stored items). */
export const STACKER = {
  upright: 0.05,
  beam: 0.09,
  beamDepth: 0.05,
  basePlate: 0.14,
  basePlateHeight: 0.012,
  cellRail: { width: 0.05, height: 0.1, length: 0.6, offset: 0.12 }, // offset: from the bay centre, as the core's rails
  aisleMargin: 0.3, // the aisle rails reach this far beyond the first and the last bay
  rail: { width: 0.08, height: 0.04 },
  truck: { width: 0.5, height: 0.055, depth: 0.24 },
  // C10: the rack's uprights rise this far over the top shelf (the mast's 0.4), so a load fits on it and the mast stands within it.
  headroom: 0.4,
  mastHead: 0.065,
  shelf: 0.02, // C10: the plate of a cell that carries a load, under the cell rails
  aisleBed: { width: 0.2, height: 0.012 },
  // C10: the frames that hold the aisle: a line of posts this far across the aisle from the end of the fork at the centre of its stroke,
  // as it travels the aisle past them (PL-11), and an end frame this far beyond each end of the crane's rail (past the aisle drive and
  // the hoist drive).
  aisleFrame: { across: 0.04, beyond: 0.15 }, // C10: the rack's floor bed under the crane's rail, tied to the rack's front uprights
  mastColumnX: 0.19,
  carriage: { width: 0.38, bedHeight: 0.026, sideWidth: 0.08, sideHeight: 0.28, depth: 0.22 },
  fork: { width: 0.05, thickness: 0.04, length: 0.6, offset: 0.055 }, // the fork plate of the core: 0.16 wide, 0.6 long, 0.04 thick
  slide: { width: 0.1, thickness: 0.024 },
  /**
   * The crane in its scene (PL-10). At level 0 the fork passes 0.03 m over the floor, so everything of the crane that lies in its way is
   * flat: the rail on its bed, the two ties that join the bogies beside it, and the members of the carriage beside those.
   */
  track: { height: 0.014, width: 0.05, end: 0.4, stop: [0.04, 0.074, 0.08] },
  bogie: { from: 0.16, length: 0.09, half: 0.05, wheel: 0.028, wheelX: 0.205, tie: { z: 0.0435, width: 0.017, y: 0.0215, height: 0.013 } },
  power: { height: 0.015, depth: 0.012, below: 0.04 }, // the conductor rail along the aisle, under its top beam
  hoist: { x: 0.285, sprocket: 0.03, motor: 0.038, low: 0.065 },
  /** The cable chain of the carriage: how far out from the mast, and the post that carries its still end. */
  supply: { x: 0.26, post: 0.02 },
  lift: { cheek: [0.06, 0.28], hanger: 0.154, member: { y: -0.028, height: 0.016, z: 0.085, width: 0.05 }, anchor: 0.271 },
  forkDrive: { x: 0.27, y: 0.11, z: 0.065, motor: 0.028, shaftY: 0.006, shaftZ: 0.115 },
} as const;
const FORK_DEFAULT_STROKE = 0.8;
const DEFAULTS = { columns: 4, bayPitchM: 1, forkStrokeM: FORK_DEFAULT_STROKE };

/** A number of the crane's scene part config, else the default. */
const setting = (context: ModelContext, key: keyof typeof DEFAULTS): number => num(context.scenePart?.config[key], DEFAULTS[key]);

/** A diagonal structural bar from `p0` to `p1` in the `xy` or `yz` plane, rotated via `q`. */
function diagBrace(slotName: string, p0: Vec3, p1: Vec3, thickness: number, role: Role, plane: 'xy' | 'yz'): Piece {
  const [dx, dy, dz] = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const len = Math.hypot(dx, dy, dz);
  const mid: Vec3 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
  const angle = plane === 'xy' ? Math.atan2(dy, dx) : -Math.atan2(dy, dz);
  const q: Quat = plane === 'xy' ? [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)] : [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
  const size: Vec3 = plane === 'xy' ? [len, thickness, thickness] : [thickness, thickness, len];
  return { ...piece(slotName, box(size, 0.002), mid, role), q };
}

/** The slide of the fork: at full stroke one end is still on the members of the carriage and the other under the fork. */
const slideLength = (stroke: number): number => tidy(Math.max(STACKER.fork.length, stroke - 0.2));
/** How far across the aisle its line of posts stands from the mast's line. */
const aisleAcross = (stroke: number): number => slideLength(stroke) / 2 + STACKER.aisleFrame.across;
/** The stroke of the fork, from how far across the aisle the core puts the back of the rack. */
const strokeFrom = (rackZ: number): number => rackZ - STACKER.cellRail.length / 2 - 0.025;

/** Another view of the same crane: its mast, its rack, or itself. */
function craneView(view: PartView, context: ModelContext, which: 'mast' | 'rack' | ''): PartView | undefined {
  const own = sibling(view, context, 'stacker-crane')?.id;
  return own === undefined ? undefined : context.parts!.find((p) => p.id === (which ? `${own}-${which}` : own));
}

/** The rack: `columns` bays of `levels` levels, load beams, a shelf per cell, depth ties, side/back bracing, and the aisle bed. */
const rack: ModelBuilder = (view, context) => {
  const {
    upright: u,
    beam,
    beamDepth,
    basePlate,
    basePlateHeight: bh,
    cellRail: rail,
    headroom,
    shelf,
    aisleBed,
    aisleMargin,
    aisleFrame,
  } = STACKER;
  const [w] = view.pose.size;
  // The drawn top: the core's box ends at the top shelf; the uprights rise `headroom` over it, as high as the mast.
  const yTop = view.pose.size[1] / 2 + headroom;
  const cols = Math.max(1, Math.round(num(view.state.columns, 1)));
  const levels = Math.max(1, Math.round(num(view.state.levels, 1)));
  const [bay, level] = [num(view.state.bayPitchM), num(view.state.levelPitchM)];
  const floor = -view.pose.p[1];
  const back = -0.025 - u / 2;
  const frontZ = back - rail.length + u;
  const cellMidZ = back - rail.length / 2 + u / 2;
  const faces = [
    ['front', frontZ],
    ['back', back],
  ] as const;
  const xs = [-w / 2, ...Array.from({ length: cols - 1 }, (_, i) => (i + 1.5 - (cols + 1) / 2) * bay), w / 2];
  const out: Piece[] = [];
  // Where the aisle lies comes from the core's layout: bay 0 at the foot of the mast, the rack's back face `forkStrokeM` + 0.325 m
  // across from it, and the bays at `bayPitchM` from bay 0. The crane's rail runs `aisleMargin` beyond bay 0 and the last bay.
  // In its scene, the mast says where: the renderer knows the scene part of the crane only.
  const mastView = craneView(view, context, 'mast');
  const aisleZ = mastView ? fromView(view, mastView)[2] : -(setting(context, 'forkStrokeM') + rail.length / 2 + 0.025);
  const centreX = (bay * (cols + 1)) / 2;
  const [x0, x1] = [-aisleMargin - centreX, cols * bay + aisleMargin - centreX];
  const sideZ = aisleZ - aisleAcross(strokeFrom(-aisleZ));
  const ends = [x0 - aisleFrame.beyond, x1 + aisleFrame.beyond] as const;
  const post = (slot: string, x: number, z: number) =>
    out.push(
      piece(`upright-${slot}`, box([u, yTop - floor - bh, u]), [x, (yTop + floor + bh) / 2, z], 'painted'),
      piece(`base-${slot}`, box([basePlate, bh, basePlate]), [x, floor + bh / 2, z], 'steel'),
    );

  for (const [face, z] of faces) {
    out.push(piece(`header-${face}`, box([ends[1] - ends[0], 0.05, 0.04], 0.002), [(ends[0] + ends[1]) / 2, yTop - 0.025, z], 'painted'));
    xs.forEach((x, i) => {
      out.push(piece(`upright-${face}-${i}`, box([u, yTop - floor - bh, u]), [x, (yTop + floor + bh) / 2, z], 'painted'));
      out.push(piece(`base-${face}-${i}`, box([basePlate, bh, basePlate]), [x, floor + bh / 2, z], 'steel'));
    });
  }

  for (let l = 1; l <= levels; l++) {
    const top = floor + l * level;
    for (const [face, z] of faces) out.push(piece(`beam-${face}-${l}`, box([w, beam, beamDepth]), [0, top - beam / 2, z], 'steel'));
    xs.forEach((x, i) =>
      out.push(piece(`tie-${i}-${l}`, box([0.04, 0.045, rail.length - u], 0.002), [x, top - 0.025, cellMidZ], 'painted')),
    );
    for (let c = 1; c <= cols; c++) {
      const cx = (c - (cols + 1) / 2) * bay;
      for (const side of [-1, 1])
        out.push(
          piece(
            `cell-${c}-${l}-${side < 0 ? 'a' : 'b'}`,
            box([rail.width, rail.height, rail.length]),
            [cx + side * rail.offset, top + rail.height / 2, cellMidZ],
            'steel',
          ),
        );
      // The shelf that carries the load: a plate across both rails and the whole cell, under the fork's lowest pass.
      out.push(
        piece(
          `shelf-${c}-${l}`,
          box([2 * rail.offset + rail.width, shelf, rail.length - u], 0.002),
          [cx, top + shelf / 2, cellMidZ],
          'painted',
        ),
      );
    }
  }
  xs.forEach((x, i) => out.push(piece(`tie-${i}-top`, box([0.04, 0.045, rail.length - u], 0.002), [x, yTop - 0.025, cellMidZ], 'painted')));

  // The aisle is part of the store (C10), so the mast always stands between upright frames: a line of posts across the aisle at
  // every bay boundary and at both ends, a top beam along them, an end frame closing each end over the aisle, and floor ties from
  // the rack's front face to the posts across a floor bed under the crane's rail. The fork passes between the posts of a bay.
  out.push(
    piece(
      'aisle-bed',
      box([x1 - x0, aisleBed.height, aisleBed.width], 0.002),
      [(x0 + x1) / 2, floor + aisleBed.height / 2, aisleZ],
      'painted',
    ),
    piece('aisle-beam', box([ends[1] - ends[0], 0.05, 0.04], 0.002), [(ends[0] + ends[1]) / 2, yTop - 0.025, sideZ], 'painted'),
  );
  const floorTie = (slot: string, x: number, from: number) =>
    out.push(
      piece(slot, box([0.04, aisleBed.height, from - sideZ], 0.002), [x, floor + aisleBed.height / 2, (from + sideZ) / 2], 'painted'),
    );
  xs.forEach((x, i) => {
    post(`aisle-${i}`, x, sideZ);
    floorTie(`aisle-tie-${i}`, x, frontZ);
  });
  ends.forEach((x, i) => {
    const end = i === 0 ? 'a' : 'b';
    post(`end-${end}-aisle`, x, sideZ);
    post(`end-${end}-front`, x, frontZ);
    post(`end-${end}-back`, x, back);
    floorTie(`end-tie-${end}`, x, back);
    out.push(piece(`end-top-${end}`, box([0.04, 0.045, back - sideZ], 0.002), [x, yTop - 0.025, (back + sideZ) / 2], 'painted'));
  });

  // Side end-frame Warren-truss bracing and back-face truss bracing keep all cell fronts open for stored loads.
  // The fork reaches as far as the back posts: in its scene the braces lie behind them, out of its way (PL-11).
  const braceZ = mastView ? back + u / 2 + 0.012 : back;
  const yBounds = [floor + bh, ...Array.from({ length: levels }, (_, l) => floor + (l + 1) * level), yTop - 0.025];
  for (let s = 0; s < yBounds.length - 1; s++) {
    const [y0, y1] = [yBounds[s]!, yBounds[s + 1]!];
    const [sy0, sy1] = s % 2 === 0 ? [y0, y1] : [y1, y0];
    for (const [endIdx, x] of [
      [0, xs[0]!],
      [1, xs[xs.length - 1]!],
    ] as const) {
      out.push(diagBrace(`brace-side-${endIdx}-${s}`, [x, sy0, frontZ], [x, sy1, back], 0.022, 'frame', 'yz'));
    }
    for (let i = 0; i < xs.length - 1; i++) {
      const [xa, xb] = [xs[i]!, xs[i + 1]!];
      const [ya, yb] = i % 2 === 0 ? [y0, y1] : [y1, y0];
      out.push(diagBrace(`brace-back-${i}-${s}`, [xa, ya, braceZ], [xb, yb, braceZ], 0.024, 'frame', 'xy'));
    }
  }
  if (!mastView) return out;
  const aisle = aisleTrack(view.name, { floor, top: yTop, aisleZ, sideZ, ends, bays: [-centreX, cols * bay - centreX] });
  return [...out.map(plain), ...aisle];
};

/** A piece with sharp edges: a rack is a hundred of them, and a rounded edge costs twenty-five times the triangles. */
const plain = (p: Piece): Piece => (p.shape.kind === 'box' && !p.slot.startsWith('upright') ? { ...p, shape: box(p.shape.size, 0) } : p);

/** What of the aisle belongs to the crane and stands still: its rail with a stop at each end, its conductor rail, guards and names. */
function aisleTrack(
  name: string,
  at: { floor: number; top: number; aisleZ: number; sideZ: number; ends: readonly [number, number]; bays: readonly [number, number] },
): Piece[] {
  const { track, aisleBed, power, upright: u } = STACKER;
  const { floor, top, aisleZ, sideZ, ends, bays } = at;
  const [from, to] = [bays[0] - track.end, bays[1] + track.end];
  const railY = floor + aisleBed.height;
  const inner = sideZ + u / 2;
  return [
    piece('rail-floor', box([tidy(to - from), track.height, track.width], 0), [(from + to) / 2, railY + track.height / 2, aisleZ], 'steel'),
    ...[from + track.stop[0] / 2, to - track.stop[0] / 2].map((x, i) =>
      piece(`stop-${'ab'[i]}`, box([...track.stop], 0.004), [x, railY + track.height + track.stop[1] / 2, aisleZ], 'safety'),
    ),
    piece(
      'power-rail',
      box([tidy(ends[1] - ends[0] - u), power.height, power.depth], 0),
      [(ends[0] + ends[1]) / 2, top - power.below, inner + power.depth / 2],
      'collar',
    ),
    // Guards round the posts that a truck may hit, at both ends of the aisle.
    ...ends.flatMap((x, i) => [
      piece(`guard-${'ab'[i]}`, box([0.075, 0.3, 0.075], 0.004), [x, floor + STACKER.basePlateHeight + 0.15, sideZ], 'safety'),
    ]),
    ...tagPlate('left', name, [ends[0] - 0.02, top - 0.03, (aisleZ + sideZ) / 2 + 0.1], FACING.left),
    ...tagPlate('right', name, [ends[1] + 0.02, top - 0.03, (aisleZ + sideZ) / 2 + 0.1], FACING.right),
    ...tagPlate('back', name, [(ends[0] + ends[1]) / 2, top - 0.03, sideZ - 0.02], FACING.back),
  ];
}

/** Where the part's own origin (bay 0, the foot of the mast) lies in the view's frame; the view's own place without a scene. */
function aisleOrigin(view: PartView, part: ScenePart | null | undefined): Vec3 {
  if (!part) return [0, 0, 0];
  const [x, , z] = part.position;
  const [qx, qy, qz, qw] = view.pose.q;
  return rotate([-qx, -qy, -qz, qw], [x - view.pose.p[0], 0, z - view.pose.p[2]]);
}

/**
 * The twin-column braced mast on its bogie truck and floor rail. When `context.scenePart` is missing (as in `renderer.ts` where the
 * mast view id is `<id>-mast`, or catalogue renders), `rail-floor` stays compact under the truck instead of projecting into empty space.
 */
const mast: ModelBuilder = (view, context) => {
  const carriageView = craneView(view, context, '');
  if (carriageView) return standingMast(view, carriageView, craneView(view, context, 'rack'));
  const { rail, truck, mastHead, aisleMargin, mastColumnX } = STACKER;
  const [, h] = view.pose.size;
  const floor = -view.pose.p[1];
  const top = h / 2;
  const columnBottom = floor + rail.height + truck.height;
  // C10: the whole mast, head and hoist drive included, stays within its view's box, which is as high as the rack's uprights.
  const columnTop = Math.max(columnBottom + 0.2, top - mastHead);
  const colH = columnTop - columnBottom;
  const colMidY = (columnTop + columnBottom) / 2;
  const out: Piece[] = [];

  if (context.scenePart) {
    const [ox, , oz] = aisleOrigin(view, context.scenePart);
    const length = setting(context, 'columns') * setting(context, 'bayPitchM') + 2 * aisleMargin;
    const cx = ox - aisleMargin + length / 2;
    out.push(
      piece('rail-floor', box([length, rail.height, rail.width]), [cx, floor + rail.height / 2, oz], 'steel'),
      piece('stop-a', box([0.05, 0.07, 0.11], 0.002), [ox - aisleMargin + 0.025, floor + rail.height + 0.015, oz], 'collar'),
      piece('stop-b', box([0.05, 0.07, 0.11], 0.002), [ox - aisleMargin + length - 0.025, floor + rail.height + 0.015, oz], 'collar'),
    );
  } else {
    out.push(piece('rail-floor', box([0.64, rail.height, rail.width]), [0, floor + rail.height / 2, 0], 'steel'));
  }

  // Bogie chassis, flanged rail wheels, and aisle drive motor.
  const truckY = floor + rail.height + truck.height / 2;
  out.push(
    piece('truck', box([truck.width, truck.height, truck.depth]), [0, truckY, 0], 'housing'),
    piece('drive-aisle', box([0.11, 0.1, 0.12], 0.005), [-truck.width / 2 - 0.055, truckY + 0.03, 0], 'painted'),
    piece('drive-aisle-cap', box([0.026, 0.08, 0.09], 0.003), [-truck.width / 2 - 0.123, truckY + 0.03, 0], 'collar'),
  );
  for (const [i, sx] of [-0.2, 0.2].entries())
    for (const [j, sz] of [-0.06, 0.06].entries())
      out.push(piece(`wheel-${i}-${j}`, rod(0.024, 0.03, 'z'), [sx, floor + rail.height + 0.012, sz], 'collar'));

  // Twin braced mast columns flanking the fork aperture, guide rails, top head beam, and hoist drive.
  out.push(
    piece('mast', box([0.06, colH, 0.16]), [-mastColumnX, colMidY, 0], 'painted'),
    piece('mast-b', box([0.06, colH, 0.16]), [mastColumnX, colMidY, 0], 'painted'),
    piece('mast-guide-a', box([0.016, colH, 0.04], 0.002), [-(mastColumnX - 0.038), colMidY, 0], 'steel'),
    piece('mast-guide-b', box([0.016, colH, 0.04], 0.002), [mastColumnX - 0.038, colMidY, 0], 'steel'),
    piece('mast-foot-a', box([0.1, 0.02, 0.2], 0.002), [-mastColumnX, columnBottom + 0.01, 0], 'steel'),
    piece('mast-foot-b', box([0.1, 0.02, 0.2], 0.002), [mastColumnX, columnBottom + 0.01, 0], 'steel'),
    piece('mast-head', box([0.48, mastHead, 0.2], 0.004), [0, columnTop + mastHead / 2, 0], 'housing'),
    // The hoist drive hangs on the end of the head, not on top of it.
    piece('drive-hoist', box([0.11, 0.08, 0.11], 0.005), [0.295, top - 0.04, 0], 'painted'),
    piece('drive-hoist-cap', box([0.024, 0.068, 0.085], 0.003), [0.362, top - 0.04, 0], 'collar'),
  );
  const segs = Math.max(2, Math.round(colH / 0.45));
  for (let k = 0; k < segs; k++) {
    const [y0, y1] = [columnBottom + (k * colH) / segs, columnBottom + ((k + 1) * colH) / segs];
    const [ya, yb] = k % 2 === 0 ? [y0, y1] : [y1, y0];
    for (const [id, x] of [
      ['a', -mastColumnX],
      ['b', mastColumnX],
    ] as const)
      out.push(diagBrace(`mast-brace-${id}-${k}`, [x, ya, -0.07], [x, yb, 0.07], 0.018, 'frame', 'yz'));
  }
  return out;
};

/** The bogie under one column: a channel over its wheel, which runs on the rail, a buffer at its outer end, and the foot of the column. */
function bogie(id: string, side: 1 | -1, floor: number): Piece[] {
  const { aisleBed, track, bogie: b, truck, rail, mastColumnX } = STACKER;
  const top = rail.height + truck.height;
  const x = side * (b.from + b.length / 2);
  const channel: Section = [
    [-b.half, b.tie.y + b.tie.height / 2],
    [-b.half + 0.015, b.tie.y + b.tie.height / 2],
    [-b.half + 0.015, top - 0.01],
    [b.half - 0.015, top - 0.01],
    [b.half - 0.015, b.tie.y + b.tie.height / 2],
    [b.half, b.tie.y + b.tie.height / 2],
    [b.half, top],
    [-b.half, top],
  ];
  return [
    piece(`truck-${id}`, extrusion(channel, b.length, 'x'), [x, floor, 0], 'painted'),
    piece(`wheel-${id}`, rod(b.wheel, 0.05, 'z'), [side * b.wheelX, floor + aisleBed.height + track.height + b.wheel, 0], 'steel'),
    piece(`axle-${id}`, rod(0.008, 0.104, 'z'), [side * b.wheelX, floor + aisleBed.height + track.height + b.wheel, 0], 'steel'),
    piece(`buffer-${id}`, rod(0.018, 0.02, 'x'), [side * (b.from + b.length + 0.01), floor + 0.07, 0], 'rubber'),
    piece(`mast-foot-${id}`, box([0.09, 0.012, 0.18], 0), [side * (mastColumnX + 0.01), floor + top + 0.006, 0], 'steel'),
  ];
}

/**
 * The hoist: a motor on the head of the mast that turns the upper sprocket of an endless chain, whose inner run lifts the carriage. The
 * whole loop is drawn, so it does not change while the carriage travels: the motor and the carriage tell that it moves.
 */
function hoist(floor: number, top: number, height: number): Piece[] {
  const { hoist: h, bogie: b } = STACKER;
  const [upper, lower] = [top - 0.045, floor + h.low];
  const gearZ = 0.02 + h.motor;
  const motor = gearMotor('hoist', [h.x, upper, gearZ], {
    ...{ aim: '-z', radius: h.motor, body: 0.12, shaft: 0.014, boxSide: -1 },
    turned: height / h.sprocket,
  });
  const [gx, gy, gz] = motor.gland;
  return [
    ...motor.pieces,
    piece('hoist-bracket', box([0.012, 0.05, 0.07], 0), [0.243, upper + 0.012, gearZ], 'steel'),
    ...[lower, upper].map((y, i) => piece(`sprocket-${'ab'[i]}`, rod(h.sprocket - 0.002, 0.012, 'z'), [h.x, y, 0], 'steel')),
    piece('sprocket-bracket', box([0.05, 0.02, 0.008], 0), [b.from + b.length + 0.023, lower, -0.011], 'steel'),
    ...[-1, 1].map((side, i) =>
      piece(
        `hoist-chain-${'ab'[i]}`,
        box([0.008, tidy(upper - lower), 0.012], 0),
        [h.x + side * h.sprocket, (upper + lower) / 2, 0],
        'collar',
      ),
    ),
    steadyCable(
      'hoist-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.03, gz],
        [0.21, upper - 0.06, gz - 0.06],
        [0.2, upper - 0.025, 0.09],
      ],
      0.004,
    ),
  ];
}

/** The travel motor on the first bogie, the shaft into its wheel, and the cable along the bogie to the post of the cable chain. */
function travelDrive(floor: number, along: number): Piece[] {
  const { aisleBed, track, bogie: b, supply } = STACKER;
  const [r, y] = [0.034, floor + aisleBed.height + track.height + b.wheel];
  const gearZ = b.half + 0.002 + r;
  const motor = gearMotor('drive-x', [-b.wheelX, y, gearZ], {
    ...{ aim: '-z', radius: r, body: 0.11, shaft: 0.02, boxSide: 1 },
    turned: along / b.wheel,
  });
  const [gx, gy, gz] = motor.gland;
  return [
    ...motor.pieces,
    steadyCable(
      'drive-x-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.008, gz - 0.01],
        [-supply.x - 0.03, floor + 0.05, 0.13],
        [-supply.x, floor + 0.11, 0.122],
      ],
      0.0035,
    ),
  ];
}

/** The post outside the first column and the cable chain between it and the carriage, whose anchor is at `anchor` over the floor. */
function supplyChain(floor: number, top: number, anchor: number, reach: readonly [number, number]): Piece[] {
  const { supply, rail, truck, mastHead } = STACKER;
  const { bend, thick } = CHAIN_GUIDE;
  const middle = (reach[0] + reach[1]) / 2;
  const postZ = 2 * bend + thick / 2 + supply.post / 2;
  const [low, high] = [floor + rail.height + truck.height, top];
  const chain = cableChain('chain-y', -anchor, [-reach[1], -reach[0]], -middle);
  return [
    ...placed(placed(chain, [0, 0, 0], aboutZ(-Math.PI / 2)), [-supply.x, floor, bend], AIM['+x']),
    piece('chain-post', box([supply.post, tidy(high - low), supply.post], 0), [-supply.x, (high + low) / 2, postZ], 'frame'),
    piece('chain-post-foot', box([0.05, 0.012, 0.05], 0), [-supply.x + 0.015, low + 0.006, postZ - 0.02], 'steel'),
    piece('chain-post-head', box([0.05, 0.02, 0.04], 0), [-supply.x + 0.015, top - mastHead / 2, postZ - 0.01], 'steel'),
    piece('chain-clip', box([0.036, 0.03, 0.008], 0), [-supply.x, floor + middle + 0.015, postZ - supply.post / 2 - 0.004], 'steel'),
  ];
}

/** The mast in its scene (PL-10): two columns on bogies and their head, the travel motor, the hoist and the chain of the carriage. */
function standingMast(view: PartView, carriageView: PartView, rackView: PartView | undefined): Piece[] {
  const { rail, truck, mastHead, mastColumnX, bogie: b, lift, power, upright } = STACKER;
  const floor = tidy(-view.pose.p[1]);
  const top = tidy(view.pose.size[1] / 2);
  const height = fromView(view, carriageView)[1] - floor; // of the fork over the floor
  const [low, high] = [floor + rail.height + truck.height + 0.012, top - mastHead];
  const columnY = (low + high) / 2;
  // The fork is lowest at level 0, and the core's mast ends 0.5 m over the shelf of the top level.
  const reach = [0.05 + lift.anchor, view.pose.size[1] - 0.5 + 0.05 + 0.06 + lift.anchor] as const;
  const [rackX, , rackZ] = rackView ? fromView(view, rackView) : ([0, 0, 0] as const);
  const arm = tidy(aisleAcross(strokeFrom(rackZ)) - upright / 2 - power.depth - 0.1); // from the head to the conductor rail
  return [
    ...bogie('a', -1, floor),
    ...bogie('b', 1, floor),
    ...[-1, 1].map((side, i) =>
      piece(
        `truck-tie-${'ab'[i]}`,
        box([2 * (b.from + b.length), b.tie.height, b.tie.width], 0),
        [0, floor + b.tie.y, side * b.tie.z],
        'steel',
      ),
    ),
    ...[-1, 1].map((side, i) =>
      piece(i === 0 ? 'mast' : 'mast-b', box([0.06, tidy(high - low), 0.16]), [side * mastColumnX, columnY, 0], 'painted'),
    ),
    piece('mast-head', box([0.48, mastHead, 0.2], 0.004), [0, top - mastHead / 2, 0], 'housing'),
    piece('collector', box([0.03, 0.008, arm], 0), [0.1, top - power.below, -0.1 - arm / 2], 'collar'),
    ...travelDrive(floor, -rackX),
    ...hoist(floor, top, height),
    ...supplyChain(floor, top, height + lift.anchor, reach),
  ];
}

/** What lifts and guides the carriage, about the middle of the mast at the height of the fork: hangers, cheeks, rollers and members. */
function carriageFrame(): Piece[] {
  const { lift, mastColumnX, hoist: h } = STACKER;
  const [y0, y1] = lift.cheek;
  const { member } = lift;
  const low = member.y - member.height / 2;
  // Open at the bottom, where the rail and the ties of the bogies pass between its feet at level 0.
  const hanger: Section = [
    [-0.1, low],
    [-0.058, low],
    [-0.058, y0],
    [0.058, y0],
    [0.058, low],
    [0.1, low],
    [0.1, y1],
    [-0.1, y1],
  ];
  const inner = lift.hanger + 0.003;
  const cheek: Section = [
    [inner, -0.1],
    [0.229, -0.1],
    [0.229, 0.1],
    [inner, 0.1],
    [inner, 0.084],
    [0.223, 0.084],
    [0.223, -0.084],
    [inner, -0.084],
  ];
  return [
    ...[-1, 1].map((side, i) =>
      piece(
        `carriage-member-${'ab'[i]}`,
        box([2 * lift.hanger, member.height, member.width], 0),
        [0, member.y, side * member.z],
        'housing',
      ),
    ),
    ...[-1, 1].flatMap((side, i) => [
      piece(`hanger-${'ab'[i]}`, extrusion(hanger, 0.006, 'x'), [side * lift.hanger, 0, 0], 'housing'),
      piece(
        `carriage-side-${'ab'[i]}`,
        extrusion(side > 0 ? cheek : cheek.map(([x, z]) => [-x, -z] as const), y1 - y0, 'y'),
        [0, (y0 + y1) / 2, 0],
        'housing',
      ),
      ...[-1, 1].map((face, j) =>
        piece(`roller-${'ab'[i]}${'ab'[j]}`, rod(0.014, 0.05, 'x'), [side * mastColumnX, y1 + 0.014, face * 0.094], 'steel'),
      ),
    ]),
    piece(
      'hoist-lug',
      box([h.x - h.sprocket - 0.0045 - 0.229, 0.05, 0.03], 0),
      [(h.x - h.sprocket - 0.0045 + 0.229) / 2, 0.17, 0],
      'steel',
    ),
  ];
}

/** What drives the fork: a motor on the cheek, its shaft down to a bevel box, and a shaft across to the pinion beside the fork. */
function forkDrive(reach: number): Piece[] {
  const { forkDrive: f, lift, supply } = STACKER;
  const motor = gearMotor('drive-fork', [-f.x, f.y, -f.z], {
    ...{ aim: '-y', radius: f.motor, body: 0.09, shaft: f.y - f.motor - f.shaftY - 0.018, boxSide: -1 },
    turned: reach / 0.02,
  });
  const [gx, gy, gz] = motor.gland;
  const bevelZ = -f.shaftZ + 0.012;
  return [
    ...motor.pieces,
    piece('drive-fork-bracket', box([f.x - f.motor - 0.227, 0.05, 0.04], 0), [-(f.x - f.motor + 0.227) / 2, f.y, -f.z], 'steel'),
    piece('drive-fork-bevel', box([0.04, 0.04, 0.09], 0), [-f.x, f.shaftY, bevelZ + 0.015], 'motor'),
    piece('drive-fork-shaft-b', rod(0.006, 0.12, 'x'), [-f.x + 0.07, f.shaftY, -f.shaftZ], 'steel'),
    piece('drive-fork-pinion', box([0.066, 0.038, 0.03], 0), [-0.12, -0.003, -f.shaftZ - 0.009], 'motor'),
    // The arm over the cable chain, and the cable from it to the motor.
    piece('chain-arm', box([supply.x + 0.018 - 0.223, 0.018, 0.03], 0), [-(supply.x + 0.018 + 0.223) / 2, lift.anchor + 0.009, 0], 'steel'),
    steadyCable(
      'drive-fork-cable',
      [
        [gx, gy, gz],
        [gx, gy, gz - 0.012],
        [gx + 0.01, lift.anchor + 0.02, gz + 0.02],
        [-supply.x, lift.anchor + 0.019, -0.01],
      ],
      0.0035,
    ),
  ];
}

/** The fork in three stages (PL-23): the members of the carriage, a slide that goes half as far as the fork, and the two tines on it. */
function telescope(reach: number, stroke: number): Piece[] {
  const { fork } = STACKER;
  const half = fork.thickness / 2; // the core's plate holds both: the tines above, the slide they run on below
  return [
    ...[-1, 1].map((side, i) => piece(`fork-${'ab'[i]}`, box([fork.width, half, fork.length]), [side * fork.offset, half / 2, 0], 'fork')),
    ...[-1, 1].map((end, i) =>
      piece(`fork-tie-${'ab'[i]}`, box([2 * (fork.offset - fork.width / 2), half - 0.004, 0.03], 0), [0, half / 2, end * 0.28], 'fork'),
    ),
    piece('slide', box([2 * fork.offset + 0.04, half - 0.002, slideLength(stroke)], 0.002), [0, -half / 2, -reach / 2], 'steel'),
  ];
}

/** The sensor that sees a box on the fork, on the cheek: its lamp is what `loaded` says (PL-23). */
function loadEye(loaded: boolean): Piece[] {
  const x = STACKER.mastColumnX;
  return [
    piece('load-eye', box([0.03, 0.03, 0.022], 0), [x, 0.2, -0.111], 'lens'),
    piece('load-eye-lamp', box([0.014, 0.012, 0.004], 0), [x, 0.205, -0.124], loaded ? 'lamp' : 'lampOff'),
  ];
}

/** The lifting carriage wrapping the twin mast columns, its guide rollers, fork drive, and telescopic forks. */
const carriage: ModelBuilder = (view, context) => {
  const { carriage: car, fork, slide, mastColumnX } = STACKER;
  const mastView = craneView(view, context, 'mast');
  if (mastView) {
    const rackView = craneView(view, context, 'rack');
    const stroke = rackView ? strokeFrom(fromView(mastView, rackView)[2]) : setting(context, 'forkStrokeM');
    const reach = -fromView(view, mastView)[2]; // how far the fork stands from the mast
    const carried = [...carriageFrame(), ...forkDrive(reach), ...loadEye(view.signals.loaded === true)];
    return [...telescope(reach, stroke), ...shifted(carried, [0, 0, -reach])];
  }
  const reach = Math.max(-1, Math.min(1, num(view.state.fraction))) * setting(context, 'forkStrokeM');
  // The fork bed stays above the floor even at level 0 (pose.p[1] = 0.05), while side cheeks rise around the twin mast columns.
  const out: Piece[] = [
    piece('carriage', box([car.width, car.bedHeight, car.depth]), [0, -fork.thickness / 2 - car.bedHeight / 2, -reach], 'housing'),
    piece('carriage-side-a', box([car.sideWidth, car.sideHeight, car.depth]), [-mastColumnX, 0.1, -reach], 'housing'),
    piece('carriage-side-b', box([car.sideWidth, car.sideHeight, car.depth]), [mastColumnX, 0.1, -reach], 'housing'),
    piece('drive-fork', box([0.08, 0.085, 0.1], 0.004), [mastColumnX + 0.08, 0.1, -reach], 'painted'),
    piece('drive-fork-cap', box([0.024, 0.068, 0.08], 0.003), [mastColumnX + 0.132, 0.1, -reach], 'collar'),
  ];
  for (const [i, sx] of [-mastColumnX, mastColumnX].entries())
    for (const [j, sy] of [0.02, 0.2].entries())
      for (const [k, sz] of [-0.085, 0.085].entries())
        out.push(piece(`roller-${i}-${j}-${k}`, box([0.095, 0.036, 0.042], 0.002), [sx, sy, -reach + sz], 'steel'));

  for (const side of [-1, 1]) {
    const label = side < 0 ? 'a' : 'b';
    out.push(
      piece(`fork-${label}`, box([fork.width, fork.thickness, fork.length]), [side * fork.offset, 0, 0], 'fork'),
      piece(
        `tine-rail-${label}`,
        box([fork.width * 0.72, 0.018, fork.length * 0.92], 0.002),
        [side * fork.offset, -fork.thickness / 2 - 0.009, 0],
        'collar',
      ),
    );
  }
  const shown = Math.abs(reach) > 0.01;
  out.push(
    piece(
      'slide',
      box([slide.width, slide.thickness, Math.max(Math.abs(reach), 0.02)]),
      [0, -fork.thickness / 2 - slide.thickness / 2, -reach / 2],
      'fork',
      shown,
    ),
  );
  return out;
};

// ---------------------------------------------------------------------------------------------------------------------
// Layer palletizer: a portal over the belt and the pallet, a carriage with a mast that rises through it, a clamp whose jaws are combs, a
// pusher on its stand, and the two forming plates. The jaws pass between the strips of the pusher and of the side plate (PL-11).
// ---------------------------------------------------------------------------------------------------------------------

/** The sizes of the layer palletizer's parts that its views do not give, in metres (the core's pad, clamp window and rails). */
export const PALLETIZER = {
  padThickness: 0.03,
  jaw: { thickness: 0.02, depth: 0.25, open: 0.14 }, // open: how far a jaw stands off the layer when the clamp is open
  railGap: 0.12, // each of the two rails lies this far from the line the column follows
  rail: 0.05,
  carriage: { length: 0.14, height: 0.1, width: 0.3 },
  pusher: { face: 0.012, rod: 0.012, rodLength: 0.3 },
  rim: { thickness: 0.03, height: 0.04 },
  /** The core's: how far out the retracted pusher stands, and the rails over the head at the top of its stroke. */
  squareStroke: 0.15,
  railAbove: 0.33,
  /** The clamp in its scene: open, its jaws clear the frame of the belt under the head. The fingers of a jaw, and their slots. */
  clamp: {
    stroke: 0.17,
    radius: 0.022,
    gap: 0.03,
    fingers: 3,
    /** Of the way from one finger to the next: the slot, and of the slot, the finger. The bars between are narrow, so the jaws are seen. */
    slot: 0.75,
    finger: 0.6,
    arm: { width: 0.05, thick: 0.014, bar: 0.02, reach: 0.2 },
  },
  /** From the zone to the end beams of the portal; from the zone to its legs, and the least those stand from the middle. */
  portal: { endBeam: 0.03, legs: 0.26, legsFrom: 0.56 },
  mast: { size: 0.05, foot: 0.01, above: 0.17 }, // above: over the rails with the head down
  drive: { x: 0.045, z: 0.036, pulley: 0.022, pinion: 0.018 }, // the radii of the motors and of what they turn
  /** The pusher's yokes: past the open jaws, and over and under the middle; its cylinder and the bushings of its guide rods. */
  yoke: { from: 0.18, depth: 0.04, height: 0.03, low: -0.12, high: 0.16 },
  push: { radius: 0.026, gap: 0.03, y: 0.02, bushing: 0.24 },
  /** The beam that holds the side plate, from the zone, and the posts of the plates. */
  hold: { beam: 0.24, post: 0.04 },
} as const;

/** What the views of one palletizer have in common, seen from one of them. */
interface PalletizerCell {
  /** The part's own origin: on the belt, under the head's home. */
  origin: Vec3;
  width: number;
  depth: number;
  strokeX: number;
  strokeY: number;
  x: number;
  y: number;
  /** The middle of the rails, and the floor, over the origin. */
  railY: number;
  floor: number;
  /** How far the legs of the portal stand from the middle. */
  legZ: number;
  head: PartView;
}

/** The cell as seen from `view`; null for a model asked for without the rest of the scene. */
function palletizerCell(view: PartView, context: ModelContext): PalletizerCell | null {
  const head = sibling(view, context, 'layer-palletizer');
  if (!head) return null;
  const { padThickness, railAbove, portal: p } = PALLETIZER;
  const [width, , depth] = head.pose.size;
  const [x, y, strokeX, strokeY] = [num(head.state.x), num(head.state.y), num(head.state.strokeX), num(head.state.strokeY)];
  const at = fromView(view, head);
  const origin = tidyPoint([at[0] - x, at[1] - y - padThickness / 2, at[2]]);
  const legZ = tidy(Math.max(depth / 2 + p.legs, p.legsFrom));
  return {
    ...{ origin, width, depth, strokeX, strokeY, x, y, legZ, head },
    railY: tidy(strokeY + railAbove),
    floor: tidy(-view.pose.p[1] - origin[1]),
  };
}

/** Where the fingers of a jaw are along the layer. */
const fingerXs = (width: number): number[] => {
  const { fingers } = PALLETIZER.clamp;
  return Array.from({ length: fingers }, (_, i) => tidy(((i - (fingers - 1) / 2) * width) / fingers));
};
const slotWidth = (width: number): number => (PALLETIZER.clamp.slot * width) / PALLETIZER.clamp.fingers;
/** The strips that a plate is made of, between the slots for those fingers: the middle and the width of each. */
function strips(width: number): (readonly [number, number])[] {
  const slot = slotWidth(width);
  const edges = [-width / 2, ...fingerXs(width).flatMap((x) => [x - slot / 2, x + slot / 2]), width / 2];
  return Array.from({ length: edges.length / 2 }, (_, i) => {
    const [from, to] = [edges[2 * i]!, edges[2 * i + 1]!];
    return [tidy((from + to) / 2), tidy(to - from)] as const;
  });
}

/** The frame of the portal: two rails on two end beams, four legs with their gussets. */
function portalFrame({ railY, legZ, floor }: PalletizerCell, [xa, xb]: readonly [number, number]): Piece[] {
  const { rail, railGap } = PALLETIZER;
  const beamY = railY - rail;
  const out = [-railGap, railGap].map((z, i) =>
    piece(`rail-${'ab'[i]}`, slotted(rail, rail, tidy(xb - xa + rail), 'x'), [(xa + xb) / 2, railY, z], 'frame'),
  );
  for (const [i, x] of [xa, xb].entries()) {
    out.push(piece(`beam-${'ab'[i]}`, slotted(rail, rail, 2 * legZ + rail, 'z'), [x, beamY, 0], 'frame'));
    for (const [j, z] of [-legZ, legZ].entries()) {
      const id = `${'ab'[i]}${'ab'[j]}`;
      out.push(...levellingLeg(id, x, z, beamY - rail / 2, floor, rail));
      out.push(diagBrace(`gusset-${id}`, [x, beamY - 0.2, z], [x, beamY, z - Math.sign(z) * 0.18], 0.024, 'steel', 'yz'));
    }
  }
  return out;
}

/** What pulls the carriage along: a toothed belt on the outer face of the front rail, its pulleys, its motor and its guard. */
function portalDrive(cell: PalletizerCell, [xa, xb]: readonly [number, number], name: string): Piece[] {
  const { rail, railGap, drive } = PALLETIZER;
  const { railY, legZ, floor, x, strokeX } = cell;
  const face = railGap + rail / 2;
  const [beltZ, pulleyY, r] = [face + 0.016, railY + 0.035, drive.pulley];
  const out: Piece[] = [];
  for (const [i, px] of [xa, xb].entries())
    out.push(
      piece(`pulley-${'ab'[i]}`, rod(r, 0.022, 'z'), [px, pulleyY, beltZ], 'steel'),
      piece(`pulley-pin-${'ab'[i]}`, rod(0.006, 0.034, 'z'), [px, pulleyY, beltZ - 0.004], 'steel'),
      piece(`pulley-plate-${'ab'[i]}`, box([0.05, 0.08, 0.004], 0), [px, railY + 0.015, face + 0.002], 'steel'),
    );
  for (const [i, side] of [-1, 1].entries())
    out.push(
      piece(`belt-x-${'ab'[i]}`, box([tidy(xb - xa), 0.003, 0.02], 0), [(xa + xb) / 2, pulleyY + side * (r + 0.0015), beltZ], 'rubber'),
    );
  const gearZ = beltZ + 0.02 + drive.x;
  const motor = gearMotor('drive-x', [xb, pulleyY, gearZ], {
    ...{ aim: '-z', radius: drive.x, body: 0.14, shaft: 0.02, boxSide: -1 },
    turned: x / r,
  });
  const [gx, gy, gz] = motor.gland;
  const [seat, under] = [railY - rail / 2, pulleyY - drive.x];
  const down = xb + rail / 2 + 0.008; // the cable follows the outer face of the leg
  out.push(
    ...motor.pieces,
    piece('drive-x-foot', box([rail, tidy(under - seat), 0.08], 0), [xb, (under + seat) / 2, gearZ], 'steel'),
    steadyCable(
      'drive-x-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.05, gz],
        [down, railY - 0.16, legZ - 0.04],
        [down, railY - 0.26, legZ],
        [down, floor + 0.05, legZ],
        [down + 0.03, floor + 0.007, legZ],
      ],
      0.006,
    ),
  );
  // An angle over the belt, bolted under it to the rail, with the name of the machine on it.
  const guard: Section = [
    [0, 0],
    [0.036, 0],
    [0.036, 0.09],
    [0.032, 0.09],
    [0.032, 0.006],
    [0, 0.006],
  ];
  const y = railY - 0.024;
  return [
    ...out,
    piece('guard', extrusion(guard, 0.56, 'x'), [strokeX / 2, y, face], 'painted'),
    ...tagPlate('front', name, [strokeX / 2, y + 0.045, face + 0.036], FACING.front),
  ];
}

/** The cable chain of the carriage in its tray on the outer face of the back rail, and the switches under the front one. */
function portalChain({ railY, strokeX, x, head }: PalletizerCell, name: string): Piece[] {
  const { rail, railGap } = PALLETIZER;
  const { bend, thick, spare } = CHAIN_GUIDE;
  const back = -railGap - rail / 2;
  const y = railY + 0.027 - thick / 2 - bend; // its top touches the arm of the carriage
  const tray: Section = [
    [0, 0],
    [0, 0.09],
    [-0.004, 0.09],
    [-0.004, 0.004],
    [-0.052, 0.004],
    [-0.052, 0.066],
    [-0.056, 0.066],
    [-0.056, 0],
  ];
  const trayY = y - bend - thick / 2 - 0.004;
  const [from, to] = [strokeX / 2 - 0.03, strokeX + spare + bend + 0.04];
  const under = railY - rail / 2 - 0.011;
  return [
    ...shifted(cableChain('chain-x', x, [0, strokeX], strokeX / 2), [0, y, back - 0.028]),
    piece('tray', extrusion(tray, tidy(to - from), 'x'), [(from + to) / 2, trayY, back], 'steel'),
    ...tagPlate('back', name, [(from + to) / 2, trayY + 0.033, back - 0.056], FACING.back),
    ...endSwitch('x-min', [0, under, railGap], [0, 0, 0.016], atEnd(head, 'xAtMin', x <= NEAR)),
    ...endSwitch('x-max', [strokeX, under, railGap], [0, 0, 0.016], atEnd(head, 'xAtMax', x >= strokeX - NEAR)),
  ];
}

/**
 * The stand behind the pusher: its cylinder, the bushings of its guide rods, and the valve on a shelf between two legs. The portal draws
 * it, as it stands still: what the pusher draws is drawn again for each step it moves.
 */
function pusherStand({ depth, width, floor }: PalletizerCell, pusher: PartView, z: number): Piece[] {
  const { yoke, push, squareStroke, hold } = PALLETIZER;
  const [, h, t] = pusher.pose.size;
  const squared = clamp01(1 - (z - depth / 2 - t / 2) / squareStroke);
  const y = h / 2 + push.y;
  const front = tidy((depth + t) / 2 + squareStroke + yoke.from + yoke.depth + 0.02 + push.gap);
  const cylinder = pneumaticCylinder('push', [0, y, front], {
    ...{ aim: '-z', radius: push.radius, gap: push.gap, stroke: squareStroke },
    extended: squared,
  });
  const guideX = pushGuide(width);
  const legX = guideX + 0.08;
  const shelfTop = y - push.radius;
  const middle = front + 0.11;
  const valve: Vec3 = [guideX / 2, shelfTop + 0.02, middle + 0.02];
  const hose = (end: 'rear' | 'front'): Piece => {
    const [hx, hy, hz] = cylinder.air[end];
    const inlet = valve[2] + (end === 'rear' ? 0.012 : -0.012);
    return steadyCable(
      `push-hose-${end}`,
      [
        [hx, hy, hz],
        [hx, hy + 0.03, hz],
        [valve[0], valve[1] + 0.05, inlet],
        [valve[0], valve[1] + 0.02, inlet],
      ],
      0.004,
      'hose',
    );
  };
  const outer = middle + hold.post / 2 + 0.005;
  return [
    ...cylinder.pieces,
    ...[-1, 1].flatMap((side, i) => [
      piece(`bushing-${'ab'[i]}`, box([0.04, 0.046, 0.05], 0), [side * guideX, shelfTop + 0.023, front + 0.04], 'housing'),
      ...levellingLeg(`push-${'ab'[i]}`, side * legX, middle, y, floor, hold.post),
    ]),
    piece('shelf', box([tidy(2 * legX - hold.post), 0.01, 0.2], 0), [0, shelfTop - 0.005, middle], 'steel'),
    piece('valve', box([0.07, 0.04, 0.05], 0), valve, 'collar'),
    hose('rear'),
    hose('front'),
    steadyCable(
      'push-supply',
      [
        [valve[0], shelfTop + 0.008, valve[2] + 0.025],
        [valve[0], shelfTop + 0.006, middle + 0.095],
        [valve[0] + 0.02, shelfTop - 0.03, middle + 0.107],
        [legX, y - 0.12, outer],
        [legX, floor + 0.09, outer],
        [legX, floor + 0.0055, outer + 0.055],
      ],
      0.005,
      'hose',
    ),
  ];
}

/** The two rails of the manipulator on their columns; ignores duplicate 0.06 m secondary views emitted by pick-place/gantry. */
const palletizerRails: ModelBuilder = (view, context) => {
  if (Math.abs(view.pose.size[1] - 0.06) < 1e-6 && Math.abs(view.pose.size[2] - 0.06) < 1e-6) return [];
  const cell = palletizerCell(view, context);
  if (cell) {
    const reach = cell.width / 2 + PALLETIZER.portal.endBeam;
    const ends = [-reach, cell.strokeX + reach] as const;
    const pusher = context.parts?.find((p) => p.part === 'layer-pusher' && p.id.startsWith(`${cell.head.id}-`));
    const pieces = [
      ...portalFrame(cell, ends),
      ...portalDrive(cell, ends, view.name),
      ...portalChain(cell, view.name),
      ...(pusher ? pusherStand(cell, pusher, fromView(view, pusher)[2] - cell.origin[2]) : []),
    ];
    return shifted(pieces, cell.origin);
  }
  const { rail, railGap } = PALLETIZER;
  const [length] = view.pose.size;
  const floor = -view.pose.p[1];
  const out: Piece[] = [];
  for (const [i, z] of [-railGap, railGap].entries())
    out.push(piece(`rail-${'ab'[i]}`, slotted(rail, rail, length, 'x'), [0, 0, z], 'frame'));
  for (const [i, x] of [-1, 1].entries())
    for (const [j, z] of [-railGap, railGap].entries())
      out.push(...levellingLeg(`${'ab'[i]}${'ab'[j]}`, x * (length / 2 - rail / 2), z, -rail / 2, floor, rail));
  return out;
};

/**
 * The mast that carries the head, over the part's origin and at the height of the head. It keeps its length and rises through the
 * carriage, so it stands out over the portal while the head is up, as a real one does.
 */
function palletizerMast({ railY, y, strokeY }: PalletizerCell, plateBottom: number, switchY: number): Piece[] {
  const { padThickness, mast } = PALLETIZER;
  const { bend, thick } = CHAIN_GUIDE;
  const w = mast.size;
  const low = padThickness + mast.foot;
  const high = railY + mast.above;
  const length = tidy(high - low);
  const middle = low + y + length / 2;
  const hoseZ = -w / 2 - 0.004;
  const chain = cableChain('chain-z', -(high + y), [-(high + strokeY), -high], -plateBottom);
  return [
    piece('column', slotted(w, w, length, 'y'), [0, middle, 0], 'frame'),
    piece('rack-z', box([0.006, tidy(length - 0.02), 0.02], 0), [w / 2 + 0.003, middle, 0], 'steel'),
    piece('mast-arm', box([0.11, 0.012, 0.04], 0), [-0.03, high + y + 0.006, 0], 'steel'),
    // The flags that the switches of the vertical axis see.
    piece('flag-min', box([0.012, 0.03, 0.004], 0), [-0.018, switchY + y, w / 2 + 0.002], 'steel'),
    piece('flag-max', box([0.012, 0.03, 0.004], 0), [0.018, switchY + y - strokeY, w / 2 + 0.002], 'steel'),
    steadyCable(
      'mast-hose',
      [
        [-0.008, high + y, hoseZ],
        [-0.008, middle, hoseZ],
        [-0.008, low + y + 0.158, hoseZ],
      ],
      0.004,
      'hose',
    ),
    ...placed(chain, [-w / 2 - 0.02 - thick / 2 - bend, 0, 0], aboutZ(-Math.PI / 2)),
  ];
}

/** The carriage on the rails: a plate with a slot for the mast and its chain, its bearings, the motor and pinion of the mast. */
function palletizerCarriage(cell: PalletizerCell, [bottom, top]: readonly [number, number], switchY: number): Piece[] {
  const { rail, railGap, mast, drive } = PALLETIZER;
  const { railY, y, strokeY, head } = cell;
  const { bend, thick: chainThick } = CHAIN_GUIDE;
  const [middle, thick, half] = [(bottom + top) / 2, tidy(top - bottom), mast.size / 2];
  const [x0, x1, z, slot] = [-0.16, 0.13, railGap + rail / 2, 0.036];
  const outline: Section = [
    [x0, -z],
    [x1, -z],
    [x1, z],
    [x0, z],
    [x0, slot],
    [half + 0.01, slot],
    [half + 0.01, -slot],
    [x0, -slot],
  ];
  // From the plate over the rail to the upper run of the toothed belt.
  const lug: Section = [
    [0, 0],
    [0.044, 0],
    [0.044, 0.015],
    [0.066, 0.015],
    [0.066, 0.025],
    [0, 0.025],
  ];
  const [r, pinionX, pinionY] = [drive.z, half + 0.006 + drive.pinion, railY + 0.105];
  const gearZ = -0.03 - r;
  const motor = gearMotor('drive-z', [pinionX, pinionY, gearZ], { radius: r, body: 0.1, shaft: 0.03, turned: -y / drive.pinion });
  const [gx, gy, gz] = motor.gland;
  const seat = tidy(pinionY - r - top);
  return [
    piece('carriage', extrusion(outline, thick, 'y'), [0, middle, 0], 'housing'),
    ...[-1, 1].flatMap((sx) =>
      [-1, 1].map((sz) =>
        piece(
          `bearing-${sx}${sz}`,
          box([0.06, 0.045, 0.022], 0),
          [sx * 0.085, bottom - 0.0225, sz * (railGap - rail / 2 - 0.013)],
          'steel',
        ),
      ),
    ),
    piece('lug', extrusion(lug, 0.06, 'x'), [0, top, 0.105], 'steel'),
    ...motor.pieces,
    piece('drive-z-foot', box([0.07, seat, 0.06], 0), [pinionX, top + seat / 2, gearZ], 'steel'),
    piece('pinion', rod(drive.pinion, 0.022, 'z'), [pinionX, pinionY, 0], 'steel'),
    // Where the two chains end: the vertical one at the plate's slot, that of the X axis under an arm behind.
    piece('chain-anchor', box([0.03, thick, 2 * slot], 0), [-half - 0.02 - chainThick / 2 - 2 * bend, middle, 0], 'steel'),
    piece('chain-arm', box([0.05, thick, 0.06], 0), [0.025, middle, -z - 0.03], 'steel'),
    steadyCable(
      'drive-z-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.012, gz],
        [gx - 0.02, top + 0.005, gz + 0.03],
        [0.03, top + 0.004, -z - 0.02],
      ],
      0.004,
    ),
    ...endSwitch('y-min', [-0.02, switchY, half + 0.018], [0, 0.016, 0], atEnd(head, 'yAtMin', y <= NEAR)),
    ...endSwitch('y-max', [0.018, switchY, half + 0.018], [0, 0.016, 0], atEnd(head, 'yAtMax', y >= strokeY - NEAR)),
  ];
}

/** The column the pad hangs from; ignores duplicate 0.08 m secondary views emitted by pick-place/gantry. */
const palletizerColumn: ModelBuilder = (view, context) => {
  if (Math.abs(view.pose.size[0] - 0.08) < 1e-6 && Math.abs(view.pose.size[1] - 0.08) < 1e-6) return [];
  const cell = palletizerCell(view, context);
  if (cell) {
    const railTop = cell.railY + PALLETIZER.rail / 2;
    const plate = [railTop + 0.002, railTop + 0.02] as const;
    const switchY = plate[1] + 0.011;
    const pieces = [...palletizerMast(cell, plate[0], switchY), ...palletizerCarriage(cell, plate, switchY)];
    return shifted(pieces, [cell.origin[0] + cell.x, cell.origin[1], cell.origin[2]]);
  }
  const { carriage: car } = PALLETIZER;
  const [w, h] = view.pose.size;
  return [
    piece('column', slotted(w, w, h, 'y'), [0, 0, 0], 'frame'),
    piece('carriage', box([car.length, car.height, car.width]), [0, h / 2, 0], 'housing'),
  ];
};

/** What joins the strips of the pusher behind the open jaws: two yokes, the plate that the cylinder pushes, and the guide rods. */
function pusherYokes([w, , t]: Vec3): Piece[] {
  const { yoke, push } = PALLETIZER;
  const half = w / 2 - 0.02;
  const teeth = strips(w).flatMap(([x]) => [
    [x - 0.015, yoke.from] as const,
    [x - 0.015, t / 2] as const,
    [x + 0.015, t / 2] as const,
    [x + 0.015, yoke.from] as const,
  ]);
  const back = yoke.from + yoke.depth;
  const comb: Section = [[-half, yoke.from], ...teeth, [half, yoke.from], [half, back], [-half, back]];
  const guideX = pushGuide(w);
  return [
    ...[yoke.low, yoke.high].map((y, i) => piece(`yoke-${'ab'[i]}`, extrusion(comb, yoke.height, 'y'), [0, y, 0], 'painted')),
    piece('link', box([0.06, yoke.high - yoke.low + yoke.height, 0.02], 0), [0, (yoke.high + yoke.low) / 2, back + 0.01], 'steel'),
    piece('link-bar', box([2 * guideX + 0.05, 0.04, 0.016], 0), [0, push.y, back + 0.01], 'steel'),
    ...[-1, 1].map((side, i) => piece(`guide-rod-${'ab'[i]}`, rod(0.008, 0.3, 'z'), [side * guideX, push.y, back + 0.168], 'chrome')),
  ];
}
/** How far from the middle the guide rods of a pusher `width` wide run. */
const pushGuide = (width: number): number => Math.min(PALLETIZER.push.bushing, width / 2 - 0.08);

/** The squaring pusher: a bar with a rubber face toward the layer (-z) on two guide rods behind it, all moving with the pose. */
const palletizerPusher: ModelBuilder = (view, context) => {
  const { face, rod: r, rodLength } = PALLETIZER.pusher;
  const [w, h, t] = view.pose.size;
  if (sibling(view, context, 'layer-palletizer'))
    return [
      ...strips(w).flatMap(([x, width], i) => [
        piece(`bar-${i}`, box([width, h, t - face]), [x, 0, face / 2], 'painted'),
        piece(`face-${i}`, box([tidy(width - 0.01), h - 0.06, face], 0.002), [x, 0, -(t - face) / 2], 'rubber'),
      ]),
      ...pusherYokes(view.pose.size),
    ];
  const out: Piece[] = [
    piece('bar', box([w, h, t - face]), [0, 0, face / 2], 'painted'),
    piece('face', box([w - 0.04, h - 0.06, face]), [0, 0, -(t - face) / 2], 'rubber'),
  ];
  for (const [i, side] of [-1, 1].entries())
    out.push(piece(`guide-${'ab'[i]}`, rod(r, rodLength, 'z'), [side * (w / 4), 0, t / 2 + rodLength / 2], 'steel'));
  return out;
};

/** The far plate on two posts behind it, its rim on the outside: the head comes down inside the zone. */
function farPlate(view: PartView): Piece[] {
  const { rim, hold } = PALLETIZER;
  const [w, h, d] = view.pose.size;
  return [
    piece('plate', box(view.pose.size), [0, 0, 0], 'steel'),
    piece('rim', box([rim.thickness, rim.height, d]), [(w + rim.thickness) / 2, h / 2 - rim.height / 2, 0], 'steel'),
    ...[-1, 1].flatMap((side, i) =>
      levellingLeg(`far-${'ab'[i]}`, (w + hold.post) / 2, side * (d / 2 - 0.06), 0.1, -view.pose.p[1], hold.post),
    ),
  ];
}

/** The side plate: strips on arms that reach back past the open jaws to a beam, bolted to the portal's leg and to a post. */
function sidePlate(view: PartView, cell: PalletizerCell): Piece[] {
  const { hold, rail, portal: p } = PALLETIZER;
  const [w, h, d] = view.pose.size;
  const beamZ = d / 2 - hold.beam;
  const armTo = beamZ + hold.post / 2;
  const tied = cell.legZ - (cell.depth / 2 + p.legs) < 1e-6; // else the portal stands wider, and the beam has a post at this end too
  const from = tied ? -w / 2 - p.endBeam + rail / 2 : -w / 2;
  const post = (id: string, x: number) => levellingLeg(id, x, beamZ, -hold.post / 2, -view.pose.p[1], hold.post);
  return [
    ...strips(w).flatMap(([x, width], i) => [
      piece(`plate-${i}`, box([width, h, d]), [x, 0, 0], 'steel'),
      piece(`arm-${i}`, box([0.03, 0.04, tidy(-d / 2 - armTo)], 0), [x, 0, (armTo - d / 2) / 2], 'steel'),
    ]),
    piece('beam', slotted(hold.post, hold.post, tidy(w / 2 - from), 'x'), [(w / 2 + from) / 2, 0, beamZ], 'frame'),
    ...post('side-b', w / 2 - hold.post / 2),
    ...(tied ? [] : post('side-a', -w / 2 + hold.post / 2)),
  ];
}

/** A fixed forming plate with a low rim along its top on the side of the layer (-x for the far plate, +z for the side plate). */
const palletizerPlate: ModelBuilder = (view, context) => {
  const { thickness, height } = PALLETIZER.rim;
  const [w, h, d] = view.pose.size;
  const cell = palletizerCell(view, context);
  if (cell) return d > w ? farPlate(view) : sidePlate(view, cell);
  const rim =
    d > w
      ? piece('rim', box([thickness, height, d]), [-(w + thickness) / 2, h / 2 - height / 2, 0], 'steel')
      : piece('rim', box([w, height, thickness]), [0, h / 2 - height / 2, (d + thickness) / 2], 'steel');
  return [piece('plate', box(view.pose.size), [0, 0, 0], 'steel'), rim];
};

/**
 * One side of the clamp: a yoke that slides on the pad, its arms out through the slots of the plates to the fingers that hang from them,
 * and the cylinder over it that pushes it by a lug.
 */
function clampSide(id: string, side: 1 | -1, [w, , d]: Vec3, close: number): Piece[] {
  const { padThickness, jaw, clamp } = PALLETIZER;
  const { stroke, radius, gap, arm } = clamp;
  const finger = tidy(clamp.finger * slotWidth(w));
  const [top, open] = [padThickness / 2, stroke * (1 - close)];
  const xs = fingerXs(w);
  const [half, reach] = [xs.at(-1)! + arm.width / 2, Math.min(arm.reach, d / 2 - 0.05)];
  // From the bar of the yoke (z = 0) to the fingers, each side looking outward.
  const yoke: Section = [
    [-half, 0],
    [half, 0],
    ...xs
      .toReversed()
      .flatMap((x) => [
        ...(x + arm.width / 2 < half ? [[x + arm.width / 2, arm.bar] as const] : []),
        [x + arm.width / 2, reach] as const,
        [x - arm.width / 2, reach] as const,
        ...(x - arm.width / 2 > -half ? [[x - arm.width / 2, arm.bar] as const] : []),
      ]),
  ];
  const out = (z: number): number => side * z;
  const x = -side * xs.at(-1)!; // over a finger: where it reaches past a small layer, it lies in the slots of the plates
  const bar = d / 2 - reach + open;
  const y = top + arm.thick + 0.008 + radius;
  const front = d / 2 - reach - gap;
  const cylinder = pneumaticCylinder(`clamp-${id}`, [x, y, out(front)], {
    ...{ aim: side > 0 ? '+z' : '-z', radius, gap, stroke },
    extended: 1 - close,
  });
  const valve: Vec3 = [-side * 0.025, 0.15, -0.045];
  const fingerTop = top + arm.thick + 0.01;
  const length = fingerTop + top + jaw.depth;
  return [
    piece(
      `jaw-${id}`,
      extrusion(side > 0 ? yoke : yoke.map(([a, b]) => [-a, -b] as const), arm.thick, 'y'),
      [0, top + arm.thick / 2, out(bar)],
      'painted',
    ),
    ...xs.map((fx, i) =>
      piece(
        `jaw-${id}-finger-${i}`,
        box([finger, length, jaw.thickness], 0.002),
        [fx, fingerTop - length / 2, out(d / 2 + open + jaw.thickness / 2)],
        'painted',
      ),
    ),
    piece(`jaw-${id}-lug`, box([0.03, 0.05, 0.014], 0), [x, top + arm.thick + 0.025, out(bar + 0.007)], 'steel'),
    // The tie rods of these small cylinders are left out: each piece of a head that moves is a draw of its own.
    ...cylinder.pieces.filter((p) => !p.slot.includes('-tie-')),
    piece(`clamp-${id}-foot`, box([0.044, arm.thick + 0.008, 0.06], 0), [x, top + (arm.thick + 0.008) / 2, 0], 'steel'),
    ...(['rear', 'front'] as const).map((end, i) => {
      const [hx, hy, hz] = cylinder.air[end];
      const inlet = valve[1] - 0.012 + i * 0.024;
      return steadyCable(
        `clamp-${id}-hose-${end}`,
        [
          [hx, hy, hz],
          [hx, hy + 0.025, hz],
          [(hx + valve[0]) / 2, inlet, (hz + valve[2]) / 2],
          [valve[0], inlet, valve[2]],
        ],
        0.004,
        'hose',
      );
    }),
  ];
}

/**
 * The pad of the clamp head with its two jaws, which close on the layer by the grip's close fraction. No base is drawn: this view
 * is the moving head, and the forming zone lies over the infeed belt.
 */
const palletizerHead: ModelBuilder = (view, context) => {
  const { padThickness, jaw, mast } = PALLETIZER;
  const [w, , d] = view.pose.size;
  const close = clamp01(num(view.state.closeFraction));
  const pad = piece('pad', box([w, padThickness, d]), [0, 0, 0], 'steel');
  if (context.parts)
    return [
      pad,
      piece('mast-foot', box([0.1, mast.foot, 0.1], 0), [0, (padThickness + mast.foot) / 2, 0], 'steel'),
      piece('valve', box([0.05, 0.07, 0.04], 0), [0, 0.15, -0.045], 'collar'),
      ...clampSide('a', -1, view.pose.size, close),
      ...clampSide('b', 1, view.pose.size, close),
    ];
  const out: Piece[] = [pad];
  for (const [i, side] of [-1, 1].entries())
    out.push(
      piece(
        `jaw-${'ab'[i]}`,
        box([w - 0.04, jaw.depth, jaw.thickness]),
        [0, -(padThickness + jaw.depth) / 2, side * (d / 2 + jaw.thickness / 2 + jaw.open * (1 - close))],
        'painted',
      ),
    );
  return out;
};

/** The sizes of the machining centre's housing, in metres; its length, height and width are the view's. */
export const MACHINING = {
  wall: 0.022,
  inset: 0.76, // the body's share of the view's width: neighbouring machines on adjacent lines stand apart
  roof: { thickness: 0.035, crownHeight: 0.04 },
  plinth: { height: 0.045, depth: 0.038 },
  pillar: 0.15,
  sill: 0.065,
  header: 0.055,
  mullion: 0.018,
  spindle: { radius: 0.038, length: 0.11, drop: 0.1 }, // drop: how far a running cycle lowers the head
  table: { height: 0.04, depth: 0.15 },
  pendant: { size: [0.14, 0.21, 0.045] as const },
  /** The machine in its scene (PL-10): its belt, the swing clamps, the motors, and the electrical panel on its back. */
  bed: { band: 0.012, half: 0.19, rail: 0.012, pulley: 0.02 },
  clamp: { x: 0.062, half: 0.008, y: 0.083, blank: 0.1 }, // blank: half the width of what they hold
  product: 0.152, // half the width of the widest product, which leaves between the plinths
  column: { width: 0.09, depth: 0.04 },
  tool: 0.093, // at the bottom of its stroke it is on a blank 0.1 m high
  feed: { motor: 0.03, inset: 0.045, drop: 0.095 },
  panel: { size: [0.26, 0.26, 0.05] as const, x: 0.25, down: 0.2 },
  /** The guides of a door outside its edges, and the rodless cylinder beside one of them: its shuttle is the lug of the door. */
  door: { gap: 0.0025, plate: 0.006, flange: 0.015, barrel: 0.028, barrelX: 0.02, travel: 0.32, over: 0.014, lug: 0.036 },
} as const;

/**
 * What a door goes up in: a channel at each edge, tied to the body. It begins over the belts that meet the machine: the core lowers the
 * door between them, and there is no room for a guide down there. `out` is -1 at the inlet.
 */
function doorGuides(id: string, out: 1 | -1, x: number, [t, h, w]: Vec3, lo: number): Piece[] {
  const { gap, plate, flange, over } = MACHINING.door;
  const [half, web] = [t / 2 + gap, w / 2 + 0.003];
  const channel: Section = [
    [-half - plate, w / 2 - flange],
    [-half, w / 2 - flange],
    [-half, web],
    [half, web],
    [half, w / 2 - flange],
    [half + plate, w / 2 - flange],
    [half + plate, web + plate],
    [-half - plate, web + plate],
  ];
  const [low, high] = [lo + over, lo + h + 0.005];
  const bodyZ = (w * MACHINING.inset) / 2;
  return [-1, 1].flatMap((side, i) => {
    const section = side > 0 ? channel : channel.map(([a, b]) => [-a, -b] as const);
    return [
      piece(`guide-${id}-${'ab'[i]}`, extrusion(section, tidy(high - low), 'y'), [x, (high + low) / 2, 0], 'frame'),
      ...[0.06, h - 0.06].map((y, k) =>
        piece(
          `guide-tie-${id}-${'ab'[i]}${k}`,
          box([0.028, 0.03, tidy(w / 2 - flange - bodyZ)], 0),
          [x - out * (half + 0.014), lo + y, (side * (w / 2 - flange + bodyZ)) / 2],
          'steel',
        ),
      ),
    ];
  });
}

/**
 * The rodless cylinder that lifts a door, on the outside of its front guide, with its valve on the body and the switch at each end
 * (PL-23): `raised` is how far up the door is, and `closed` what the machine says of it.
 */
function doorLift(id: string, out: 1 | -1, x: number, [, h, w]: Vec3, lo: number, hi: number, raised: number, closed: boolean): Piece[] {
  const { barrel, barrelX, travel, plate, over, lug } = MACHINING.door;
  const { inset, panel } = MACHINING;
  const low = lo + over;
  const high = lo + h + lug + 0.05;
  const [bx, z] = [x + out * barrelX, w / 2 + 0.003 + plate + 0.001 + barrel / 2];
  const front = z + barrel / 2;
  const body = (w * inset) / 2;
  const valve: Vec3 = [x - out * 0.075, hi - 0.06, body + 0.014];
  const hose = (end: 'low' | 'high'): Piece => {
    const from = end === 'low' ? low + 0.01 : high - 0.01;
    const inlet: Vec3 = [valve[0] + out * 0.02, valve[1] + (end === 'low' ? -0.006 : 0.006), valve[2]];
    const hx = bx - out * (barrel / 2 + 0.004);
    return steadyCable(
      `${id}-hose-${end}`,
      end === 'low'
        ? [[hx, from, z + 0.004], [hx, from + 0.04, z + 0.004], [hx, h + lo + 0.03, z + 0.004], inlet]
        : [[hx + out * 0.002, from, z], [hx - out * 0.012, from, z - 0.01], inlet],
      0.0035,
      'hose',
    );
  };
  const edge = body - 0.012; // over the edge of the roof, beside the crown
  return [
    piece(`${id}-barrel`, box([barrel, tidy(high - low - 0.04), barrel], 0), [bx, (high + low) / 2, z], 'frame'),
    ...[low + 0.01, high - 0.01].map((y, i) =>
      piece(`${id}-cap-${i === 0 ? 'low' : 'high'}`, box([barrel, 0.02, barrel], 0), [bx, y, z], 'housing'),
    ),
    ...(['low', 'high'] as const).flatMap((end) => {
      const [y, on] = end === 'low' ? [low + 0.045, raised <= 0] : [low + 0.03 + travel, closed];
      return [
        piece(`${id}-${end}-switch`, box([0.02, 0.026, 0.01], 0), [bx, y, front + 0.005], 'collar'),
        piece(`${id}-${end}-lamp`, box([0.01, 0.01, 0.004], 0), [bx, y + 0.005, front + 0.012], on ? 'lamp' : 'lampOff'),
      ];
    }),
    piece(`${id}-valve`, box([0.04, 0.03, 0.028], 0), valve, 'collar'),
    hose('low'),
    hose('high'),
    steadyCable(
      `${id}-air`,
      [
        [valve[0], valve[1] + 0.015, valve[2]],
        [valve[0], hi + 0.004, valve[2] - 0.002],
        [valve[0], hi + 0.0045, edge - 0.02],
        [valve[0], hi + 0.0045, -edge],
        [panel.x + out * 0.08, hi + 0.003, -edge - 0.02],
        [panel.x + out * 0.08, hi - panel.down + panel.size[1] / 2, -body - 0.034],
      ],
      0.004,
      'hose',
    ),
  ];
}

/** The belt of the machine under its chamber, and the motor that drives it from under the end where the work leaves. */
function machineBelt([length]: Vec3, lo: number, floor: number): Piece[] {
  const { bed, feed } = MACHINING;
  const [axle, under] = [length / 2 - bed.pulley - 0.002, lo - bed.band - 0.018];
  const [x, y] = [length / 2 - feed.inset, lo - feed.drop];
  const motor = gearMotor('drive-feed', [x, y, 0.06], { radius: feed.motor, body: 0.09, shaft: 0.02, boxSide: -1 });
  const [gx, gy, gz] = motor.gland;
  const hang = tidy(under - (y + feed.motor));
  return [
    piece('band', box([2 * axle, bed.band, 2 * bed.half], 0.002), [0, lo - bed.band / 2, 0], 'band'),
    piece('bed', box([length - 0.1, 0.018, 2 * bed.half + 0.02], 0), [0, under + 0.009, 0], 'housing'),
    ...[-1, 1].flatMap((side, i) => [
      piece(
        `bed-rail-${'ab'[i]}`,
        box([length - 0.02, 0.03, bed.rail], 0),
        [0, lo - 0.015, side * (bed.half + 0.004 + bed.rail / 2)],
        'steel',
      ),
      piece(`pulley-${'ab'[i]}`, rod(bed.pulley, 2 * bed.half + 0.008, 'z'), [side * axle, lo - bed.band - bed.pulley, 0], 'steel'),
    ]),
    ...motor.pieces,
    piece('drive-feed-bracket', box([0.034, hang, 0.05], 0), [length / 2 - 0.068, under - hang / 2, 0.06], 'steel'),
    piece('feed-chain-cover', box([0.04, 0.1, 0.012], 0), [x, lo - 0.066, 0.06 + feed.motor + 0.018], 'collar'),
    steadyCable(
      'drive-feed-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.04, gz],
        [gx - 0.01, floor + 0.05, gz],
        [gx - 0.04, floor + 0.0055, gz - 0.02],
      ],
      0.004,
    ),
  ];
}

/** What works on the blank: the head on its column, the spindle with its tool, and a swing clamp at each side of the belt. */
function machineHead(lo: number, hi: number, front: number, grip: number, turned: number): Piece[] {
  const { wall, roof, spindle, plinth, clamp, column, tool } = MACHINING;
  const bodyH = hi - lo - roof.thickness;
  const back = -front + wall / 2;
  const y = hi - roof.thickness - 0.03 - spindle.length / 2 - grip * spindle.drop;
  const nose = y - spindle.length / 2;
  const columnDepth = tidy(Math.min(column.depth, -back - MACHINING.product)); // behind the widest product
  const depth = tidy(0.05 - back - columnDepth);
  const clampZ = -back - clamp.half - 0.001; // beside the wall
  const arm = tidy(clampZ - clamp.blank + clamp.half);
  const reach = arm / 2 - clamp.half;
  return [
    piece(
      'column',
      box([column.width, bodyH - 0.06, columnDepth], 0.004),
      [0, lo + (bodyH - 0.06) / 2, back + columnDepth / 2],
      'housing',
    ),
    piece('spindle-head', box([0.15, 0.06, depth], 0.004), [0, y + 0.055, 0.05 - depth / 2], 'housing'),
    piece('spindle', rod(spindle.radius, spindle.length, 'y'), [0, y, 0], 'steel'),
    // Six flats, so that it is seen to turn.
    piece('chuck', { kind: 'cylinder', radius: 0.026, length: 0.032, axis: 'y', sides: 6 }, [0, nose - 0.016, 0], 'collar', true, turned),
    piece('tool', rod(0.009, tool, 'y'), [0, nose - 0.032 - tool / 2, 0], 'steel'),
    ...[-1, 1].flatMap((side, i) => {
      const swing = side * grip * (Math.PI / 2); // from along the belt to across it
      const at: Vec3 = [clamp.x + reach * Math.cos(swing), lo + clamp.y, side * clampZ - reach * Math.sin(swing)];
      return [
        piece(
          `clamp-post-${'ab'[i]}`,
          rod(clamp.half, clamp.y - 0.008 - plinth.height, 'y'),
          [clamp.x, lo + (clamp.y - 0.008 + plinth.height) / 2, side * clampZ],
          'steel',
        ),
        piece(`vise-${'ab'[i]}`, box([arm, 2 * clamp.half, 2 * clamp.half], 0.002), at, 'collar', true, swing),
      ];
    }),
  ];
}

/** What feeds the machine: the spindle's motor on its crown, the electrical panel on its back, and the cables of both. */
function machineSupply(name: string, hi: number, front: number, floor: number, turned: number): Piece[] {
  const { roof, wall, panel } = MACHINING;
  const [r, crown] = [0.032, hi + roof.crownHeight];
  const motor = gearMotor('drive-spindle', [0, crown + 0.012 + r, -front + 0.062], {
    aim: '-y',
    radius: r,
    body: 0.08,
    shaft: 0.012,
    turned,
  });
  const [gx, gy, gz] = motor.gland;
  const [pw, ph, pd] = panel.size;
  const back = -front - wall / 2 - 0.01; // the outer casing
  const [px, py, pz] = [panel.x, hi - panel.down, back - pd / 2];
  const low = py - ph / 2;
  return [
    ...motor.pieces,
    piece('drive-spindle-foot', box([0.09, 0.012, 0.09], 0), [0, crown + 0.006, -front + 0.062], 'steel'),
    piece('panel', box([...panel.size], 0.004), [px, py, pz], 'housing'),
    piece('panel-door', box([pw - 0.03, ph - 0.03, 0.004], 0), [px, py, back - pd - 0.002], 'painted'),
    ...tagPlate('back', name, [px, py + 0.06, back - pd - 0.004], FACING.back, pw - 0.06),
    steadyCable(
      'drive-spindle-cable',
      [
        [gx, gy, gz],
        [gx, gy, gz - 0.03],
        [px - 0.06, crown + 0.02, pz],
        [px, py + ph / 2, pz],
      ],
      0.004,
    ),
    steadyCable(
      'supply',
      [
        [px, low, pz],
        [px, floor + 0.08, pz],
        [px + 0.04, floor + 0.0095, pz - 0.01],
      ],
      0.008,
    ),
  ];
}

/** The pieces of the enclosure alone that the machine in its scene draws in its own way. */
const REPLACED = /^(table|vise|spindle|chuck|tool|column|base-)/;

/** What a machining centre has in its scene besides its enclosure (PL-10). */
function machineWorks(view: PartView, context: ModelContext): Piece[] {
  const { inset, wall, roof, header } = MACHINING;
  const [length, h, viewWidth] = view.pose.size;
  const [lo, hi, floor] = [-h / 2, h / 2, tidy(-view.pose.p[1])];
  const width = viewWidth * inset;
  const front = width / 2 - wall / 2;
  const doors = context.parts!.filter((p) => p.part === 'machining-door' && p.id.startsWith(`${view.id}-`));
  const raised = Math.min(1, ...doors.map((d) => clamp01(num(d.state.fraction))));
  const busy = view.state.busy === true;
  const grip = busy && doors.length > 0 ? raised : 0; // the clamps and the head come in as the doors close
  const turned = busy && !context.stillMarks ? clamp01(num(view.state.fraction)) * 60 : 0;
  const [cabLow, cabHigh] = [floor + 0.07, lo - 0.03];
  const cabinet = tidy(cabHigh - cabLow);
  return [
    ...machineBelt(view.pose.size, lo, floor),
    ...machineHead(lo, hi, front, grip, turned),
    ...machineSupply(view.name, hi, front, floor, turned),
    // The base stops short of the end where the feed motor hangs.
    piece('base-cabinet', box([length - 0.22, cabinet, width - 0.07], 0.006), [-0.03, (cabLow + cabHigh) / 2, 0], 'painted'),
    piece(
      'base-door',
      box([length * 0.44, cabinet * 0.72, 0.012], 0.002),
      [-0.03, (cabLow + cabHigh) / 2, (width - 0.07) / 2 + 0.004],
      'collar',
    ),
    ...tagPlate('front', view.name, [0, hi - roof.thickness - header / 2, front + wall / 2], FACING.front),
    // What the lamps of the stack light stand on, one ring under each.
    ...[0, 1, 2].map((k) =>
      piece(
        `beacon-ring-${k}`,
        rod(STACK_LIGHT.off, STACK_LIGHT.cap, 'y'),
        [length / 2 - 0.11, hi + roof.crownHeight + 0.072 + k * STACK_LIGHT.segment + STACK_LIGHT.cap / 2, front - 0.08],
        'collar',
      ),
    ),
    ...doors.flatMap((door) => {
      const x = fromView(view, door)[0];
      const out = x < 0 ? -1 : 1;
      const id = out < 0 ? 'in' : 'out';
      const up = clamp01(num(door.state.fraction));
      return [
        ...doorGuides(id, out, x, door.pose.size, lo),
        ...doorLift(`lift-${id}`, out, x, door.pose.size, lo, hi, up, view.signals.doorClosed === true),
      ];
    }),
  ];
}

/** The signal role of a stack light lamp, lit or not. */
const lamp = (colour: 'green' | 'amber' | 'red', on: boolean): Role =>
  `signal${colour[0]!.toUpperCase()}${colour.slice(1)}${on ? '' : 'Off'}` as Role;

/**
 * The enclosed CNC machining centre: grounded base cabinet on levelling feet, coolant-tray plinth, painted enclosure panels with a
 * darker housing stepped crown, framed front viewing window, spindle head + chuck + tool over a ribbed clamping table, front-facing
 * operator control console, and a roof 3-colour stack light on a short pole. Door openings remain completely clear.
 */
const machiningCentre: ModelBuilder = (view, context) => {
  const { wall, inset, roof, plinth, pillar, sill, header, mullion, spindle, table, pendant } = MACHINING;
  const { segment, off, lit, cap } = STACK_LIGHT;
  const [length, h, viewWidth] = view.pose.size;
  const width = viewWidth * inset;
  const [lo, hi] = [-h / 2, h / 2];
  const floor = -view.pose.p[1];
  const front = width / 2 - wall / 2;
  const busy = view.state.busy === true;
  const done = !busy && view.state.text === 'done';

  const bodyH = h - roof.thickness;
  const winW = Math.max(0.2, length - 2 * pillar);
  const glassH = Math.max(0.08, bodyH - sill - header);
  const winCenterY = lo + sill + glassH / 2;
  const spindleZ = -front + wall + 0.085;
  const headY = hi - roof.thickness - 0.03 - spindle.length / 2 - (busy ? spindle.drop : 0);
  const tableTop = lo + plinth.height + 0.03 + table.height;
  const plinthDepth = Math.min(plinth.depth, front - wall / 2 - MACHINING.product);

  const out: Piece[] = [
    // Enclosure back, front pillars/apron/header, upper end bulkheads above doors, and stepped crown.
    piece('wall-back', box([length, bodyH, wall]), [0, lo + bodyH / 2, -front], 'housing'),
    piece('casing-back', box([length - 0.08, bodyH - 0.05, 0.012], 0.002), [0, lo + bodyH / 2, -front - wall / 2 - 0.004], 'painted'),
    piece('pillar-front-a', box([pillar, bodyH, wall]), [-(length / 2 - pillar / 2), lo + bodyH / 2, front], 'painted'),
    piece('pillar-front-b', box([pillar, bodyH, wall]), [length / 2 - pillar / 2, lo + bodyH / 2, front], 'painted'),
    piece(
      'endcap-a',
      box([0.024, Math.max(0.04, bodyH - 0.3), width]),
      [-(length / 2 - 0.012), lo + 0.3 + (bodyH - 0.3) / 2, 0],
      'painted',
    ),
    piece('endcap-b', box([0.024, Math.max(0.04, bodyH - 0.3), width]), [length / 2 - 0.012, lo + 0.3 + (bodyH - 0.3) / 2, 0], 'painted'),
    piece('sill', box([winW, sill, wall]), [0, lo + sill / 2, front], 'painted'),
    piece('header', box([winW, header, wall]), [0, lo + bodyH - header / 2, front], 'painted'),
    piece('roof', box([length, roof.thickness, width], 0.006), [0, hi - roof.thickness / 2, 0], 'housing'),
    piece('crown-trim', box([length - 0.1, 0.012, width - 0.06], 0.002), [0, hi + 0.002, 0], 'collar'),
    piece('crown', box([length - 0.12, roof.crownHeight, width - 0.08], 0.01), [0, hi + roof.crownHeight / 2, 0], 'housing'),

    // Framed front viewing window with dark mullions.
    piece('window', box([winW - 2 * mullion, glassH - 2 * mullion, wall / 2]), [0, winCenterY, front], 'glass'),
    piece('mullion-top', box([winW, mullion, wall + 0.004], 0.002), [0, lo + sill + glassH - mullion / 2, front], 'collar'),
    piece('mullion-bottom', box([winW, mullion, wall + 0.004], 0.002), [0, lo + sill + mullion / 2, front], 'collar'),
    piece(
      'mullion-left',
      box([mullion, glassH - 2 * mullion, wall + 0.004], 0.002),
      [-(winW / 2 - mullion / 2), winCenterY, front],
      'collar',
    ),
    piece(
      'mullion-right',
      box([mullion, glassH - 2 * mullion, wall + 0.004], 0.002),
      [winW / 2 - mullion / 2, winCenterY, front],
      'collar',
    ),

    // Coolant-tray base plinth.
    piece('plinth-front', box([length, plinth.height, plinthDepth]), [0, lo + plinth.height / 2, front - plinthDepth / 2], 'housing'),
    piece('plinth-back', box([length, plinth.height, plinthDepth]), [0, lo + plinth.height / 2, -front + plinthDepth / 2], 'housing'),

    // Interior headstock column, ribbed work table with clamping vise, and spindle/chuck/tool.
    piece('column', box([0.16, bodyH - 0.06, 0.08], 0.004), [0, lo + (bodyH - 0.06) / 2, -front + wall / 2 + 0.04], 'housing'),
    piece('table-bed', box([length * 0.42, 0.03, table.depth * 0.85]), [0, lo + plinth.height + 0.015, spindleZ], 'housing'),
    piece('table', box([length * 0.44, table.height, table.depth]), [0, tableTop - table.height / 2, spindleZ], 'steel'),
    piece('table-rib-a', box([length * 0.4, 0.012, 0.02], 0.002), [0, tableTop + 0.006, spindleZ - 0.035], 'collar'),
    piece('table-rib-b', box([length * 0.4, 0.012, 0.02], 0.002), [0, tableTop + 0.006, spindleZ + 0.035], 'collar'),
    piece('vise-a', box([0.04, 0.04, 0.075], 0.002), [-0.085, tableTop + 0.02, spindleZ], 'collar'),
    piece('vise-b', box([0.04, 0.04, 0.075], 0.002), [0.085, tableTop + 0.02, spindleZ], 'collar'),
    piece('spindle-head', box([0.17, 0.06, 0.13], 0.004), [0, headY + 0.055, spindleZ], 'housing'),
    piece('spindle', rod(spindle.radius, spindle.length, 'y'), [0, headY, spindleZ], 'steel'),
    piece('chuck', rod(0.024, 0.032, 'y'), [0, headY - spindle.length / 2 - 0.016, spindleZ], 'collar'),
    piece('tool', rod(0.009, 0.04, 'y'), [0, headY - spindle.length / 2 - 0.052, spindleZ], 'steel'),
  ];

  // Grounded machine base cabinet and levelling feet down to floor.
  if (lo - floor > 0.12) {
    const legTop = lo - 0.03;
    const lx = length / 2 - 0.09;
    const lz = width / 2 - 0.06;
    for (const [id, sx, sz] of [
      ['a', -lx, -lz],
      ['b', lx, -lz],
      ['c', -lx, lz],
      ['d', lx, lz],
    ] as const)
      out.push(...levellingLeg(id, sx, sz, legTop, floor, 0.045));
    const cabBot = floor + 0.07;
    const cabH = legTop - cabBot;
    if (cabH > 0.06) {
      out.push(
        piece('base-cabinet', box([length - 0.16, cabH, width - 0.07], 0.006), [0, cabBot + cabH / 2, 0], 'painted'),
        piece('base-door', box([length * 0.44, cabH * 0.72, 0.012], 0.002), [0, cabBot + cabH / 2, (width - 0.07) / 2 + 0.004], 'collar'),
      );
    }
  }

  // Front-right operator control console (visible from the first 3/4 view).
  const px = length / 2 - 0.1;
  const pz = front + wall / 2 + 0.046;
  out.push(
    piece('pendant-arm', box([0.04, 0.04, 0.034], 0.002), [px, 0.02, front + wall / 2 + 0.014], 'steel'),
    piece('pendant', box([...pendant.size], 0.005), [px, 0.02, pz], 'housing'),
    piece('pendant-bezel', box([0.116, 0.096, 0.01], 0.002), [px, 0.065, pz + pendant.size[2] / 2 + 0.003], 'collar'),
    piece('pendant-screen', box([0.094, 0.07, 0.006], 0.001), [px, 0.065, pz + pendant.size[2] / 2 + 0.007], 'zone'),
    piece('pendant-btn-start', rod(0.013, 0.012, 'z'), [px - 0.032, -0.035, pz + pendant.size[2] / 2 + 0.005], 'signalGreen'),
    piece('pendant-btn-stop', rod(0.013, 0.012, 'z'), [px, -0.035, pz + pendant.size[2] / 2 + 0.005], 'signalRed'),
    piece('pendant-btn-estop', rod(0.015, 0.012, 'z'), [px + 0.034, -0.035, pz + pendant.size[2] / 2 + 0.005], 'safety'),
  );

  // Roof 3-colour stack light on a short pole (green=busy, amber=done, red=off).
  const beaconX = length / 2 - 0.11;
  const beaconZ = front - 0.08;
  const crownTop = hi + roof.crownHeight;
  const stackBase = crownTop + 0.072;
  out.push(
    piece('beacon-base', rod(0.034, 0.012, 'y'), [beaconX, crownTop + 0.006, beaconZ], 'collar'),
    piece('beacon-pole', rod(0.011, 0.06, 'y'), [beaconX, crownTop + 0.042, beaconZ], 'steel'),
  );
  for (const [k, colour] of (['green', 'amber', 'red'] as const).entries()) {
    const on = colour === 'green' ? busy : colour === 'amber' ? done : false;
    const base = stackBase + k * segment;
    out.push(
      piece(
        `light-${colour}`,
        rod(on ? lit : off, segment - cap, 'y'),
        [beaconX, base + cap + (segment - cap) / 2, beaconZ],
        lamp(colour, on),
      ),
    );
  }
  out.push(piece('beacon-cap', rod(lit, cap, 'y'), [beaconX, stackBase + 3 * segment + cap / 2, beaconZ], 'collar'));
  return context.parts ? [...out.filter((p) => !REPLACED.test(p.slot)), ...machineWorks(view, context)] : out;
};

/**
 * The door panel with its glass window; it follows the pose the core moves. Alone it has a handle on its +x face; in its machine a
 * cylinder lifts it, by a lug that stands on it and reaches round the guide: over the belts, also while the door is down between them.
 */
const machiningDoor: ModelBuilder = (view, context) => {
  const [t, h, w] = view.pose.size;
  const body = [
    piece('panel', box(view.pose.size), [0, 0, 0], 'painted'),
    piece('window', box([t + 0.004, h * 0.4, w * 0.6]), [0, h * 0.15, 0], 'glass'),
  ];
  const centre = sibling(view, context, 'machining-centre');
  if (centre) {
    const out = fromView(centre, view)[0] < 0 ? -1 : 1;
    const { gap, plate, flange, lug: rise } = MACHINING.door;
    const over = t / 2 + gap + plate + 0.0025;
    const [y, high] = [h / 2 + rise, 0.044];
    const lug: Section = [
      [-t / 2, w / 2 - flange - 0.03],
      [over + 0.011, w / 2 - flange - 0.03],
      [over + 0.011, w / 2 + 0.045],
      [over, w / 2 + 0.045],
      [over, w / 2 - flange - 0.005],
      [-t / 2, w / 2 - flange - 0.005],
    ];
    const section = out > 0 ? lug : lug.map(([x, z]) => [-x, z] as const).reverse();
    return [
      ...body,
      piece('stem', box([0.02, rise, 0.025], 0), [0, h / 2 + rise / 2, w / 2 - flange - 0.0175], 'steel'),
      piece('lug', extrusion(section, high, 'y'), [0, y + high / 2, 0], 'steel'),
    ];
  }
  return [...body, piece('handle', box([0.02, h * 0.3, 0.02]), [t / 2 + 0.01, -h * 0.1, w * 0.4], 'steel')];
};

// ---------------------------------------------------------------------------------------------------------------------
// The hoist of a lift and the base of a scale (PL-10). The parts themselves are drawn in conveyors.ts and sensors.ts, which add these.
// ---------------------------------------------------------------------------------------------------------------------

/** The hoist: the radius of its sprockets, its motor and how far that stands from the shaft, and the least room it needs. */
export const LIFT_HOIST = { sprocket: 0.028, chain: 0.012, motor: 0.05, motorX: 0.14, beam: 0.04, room: 0.3 } as const;

/** Where the frame of a lift is, in the frame of its platform, which travels. */
export interface LiftFrame {
  floor: number;
  /** The underside of the top beams, and the top of the sills between the posts. */
  postTop: number;
  sillTop: number;
  /** The middle of the platform's side rails, and how far out their outer faces are. */
  railY: number;
  railFace: number;
  /** The middle of a post, along and across, and its thickness. */
  postX: number;
  postZ: number;
  post: number;
}

/** One side of the hoist: an endless chain from the shaft up to a sprocket under the beam, and the lug that joins the platform to it. */
function hoistSide(id: 'a' | 'b', frame: LiftFrame): Piece[] {
  const { sprocket: r, chain } = LIFT_HOIST;
  const side = id === 'a' ? -1 : 1;
  const { railFace, postZ, postTop, sillTop, railY } = frame;
  const z = side * ((railFace + postZ - frame.post / 2) / 2);
  const [low, high] = [sillTop + 0.03, postTop - 0.045];
  const inner = Math.abs(z) - chain / 2;
  return [
    piece(`hoist-bearing-${id}`, box([0.05, 0.06, 0.04], 0), [0, sillTop + 0.03, side * postZ], 'housing'),
    piece(`hoist-hanger-${id}`, box([0.05, 0.07, 0.02], 0), [0, postTop - 0.035, side * postZ], 'steel'),
    piece(`hoist-pin-${id}`, rod(0.008, tidy(postZ - Math.abs(z) + 0.012), 'z'), [0, high, (z + side * postZ) / 2], 'steel'),
    ...[low, high].map((y, i) => piece(`hoist-sprocket-${id}${'ab'[i]}`, rod(r - 0.002, chain, 'z'), [0, y, z], 'steel')),
    ...[-1, 1].map((k, i) =>
      piece(`hoist-chain-${id}${'ab'[i]}`, box([0.006, tidy(high - low), chain], 0), [k * r, (high + low) / 2, z], 'collar'),
    ),
    piece(
      `hoist-lug-${id}`,
      box([0.04, 0.05, tidy(inner - railFace - 0.0015)], 0),
      [r, railY, (side * (inner - 0.0015 + railFace)) / 2],
      'steel',
    ),
  ];
}

/**
 * The hoist of a lift, in the frame of its platform: under the lowest level, so that nothing hangs over the load, one motor turns the
 * shaft of both chains. On a post, a switch at each level sees the flag of the platform, and its lamp says that the lift is there (PL-23).
 * None where the lowest level leaves no room for it.
 */
export function liftHoist(view: PartView, frame: LiftFrame): Piece[] {
  const { sprocket, motor: radius, motorX, beam, room } = LIFT_HOIST;
  const { floor, postTop, sillTop, railY, railFace, postX, postZ, post } = frame;
  const rise = num(view.state.fraction) * num(view.state.strokeM); // of the platform over its first level
  const low = railY - rise;
  if (low - floor < room) return [];
  const shaftY = sillTop + 0.03;
  const axis = sillTop + 0.004 + radius;
  const coverZ = -(railFace - 0.02);
  const gearZ = coverZ + 0.012 + radius;
  const drive = gearMotor('hoist', [motorX, axis, gearZ], {
    ...{ aim: '-z', radius, body: 0.16, shaft: 0.012, boxSide: -1 },
    turned: rise / sprocket,
  });
  const [gx, gy, gz] = drive.gland;
  const levels = Array.from({ length: 4 }, (_, i) => view.signals[`atLevel${i + 1}`]).filter((on) => typeof on === 'boolean');
  const switchX = postX - post / 2 - 0.015;
  return [
    ...hoistSide('a', frame),
    ...hoistSide('b', frame),
    piece('hoist-shaft-x', rod(0.011, tidy(2 * postZ + 0.03), 'z'), [0, shaftY, 0], 'steel'),
    ...drive.pieces,
    piece('hoist-shaft-cover', box([motorX + 0.09, 0.09, 0.016], 0.002), [motorX / 2, (shaftY + axis) / 2, coverZ], 'painted'),
    piece('hoist-foot', box([0.08, 0.0045, 0.08], 0), [motorX, sillTop + 0.002, gearZ], 'steel'),
    // The beam under the motor also ties the two sides of the frame.
    piece('hoist-beam', slotted(beam, beam, tidy(2 * postZ - beam), 'z'), [motorX, sillTop - beam / 2, 0], 'frame'),
    steadyCable(
      'hoist-cable',
      [
        [gx, gy, gz],
        [gx, gy - 0.04, gz],
        [gx + 0.01, floor + 0.05, gz],
        [gx + 0.05, floor + 0.0065, gz + 0.03],
      ],
      0.005,
    ),
    ...levels.flatMap((on, i) => {
      const y = tidy(low + i * num(view.state.levelPitchM));
      return [
        piece(`level-${i + 1}-switch`, box([0.03, 0.022, 0.022], 0), [switchX, y, postZ], 'housing'),
        piece(`level-${i + 1}-lamp`, box([0.012, 0.01, 0.006], 0), [switchX, y, postZ + 0.014], on ? 'lamp' : 'lampOff'),
      ];
    }),
    piece(
      'level-flag',
      box([0.01, 0.03, tidy(postZ - 0.013 - railFace)], 0),
      [switchX - 0.008, railY, (postZ - 0.013 + railFace) / 2],
      'steel',
    ),
    ...tagPlate('front', view.name, [0.1 - postX, postTop + post / 2, postZ + post / 2], FACING.front),
    ...tagPlate('back', view.name, [0.1 - postX, postTop + post / 2, -postZ - post / 2], FACING.back),
  ];
}

/** The base of a scale that stands alone: the load cells under its platform, the frame they stand on, and its legs. */
export const SCALE_BASE = { platform: 0.02, cell: 0.03, cellRadius: 0.022, frame: 0.04, inset: 0.05 } as const;

/** What holds a scale whose platform is not on a belt (T9): four load cells on a frame, its legs, the junction box and its cable. */
export function scaleBase(view: PartView): Piece[] {
  const { platform, cell, cellRadius, frame, inset } = SCALE_BASE;
  const [length, , width] = view.pose.size;
  const floor = -view.pose.p[1];
  const [x, z] = [length / 2 - inset, width / 2 - inset];
  const top = -platform - cell;
  const under = top - frame;
  const corners = [
    [-x, -z],
    [x, -z],
    [-x, z],
    [x, z],
  ] as const;
  const stands = under - floor > 0.05;
  const boxY = top - frame / 2;
  return [
    ...corners.flatMap(([cx, cz], i) => [
      piece(`cell-${i}`, rod(cellRadius, cell, 'y'), [cx, top + cell / 2, cz], 'chrome'),
      ...(stands
        ? levellingLeg(`scale-${i}`, cx, cz, under, floor, frame)
        : [piece(`pad-${i}`, box([0.06, under - floor, 0.06], 0), [cx, (under + floor) / 2, cz], 'rubber')]),
    ]),
    ...[-z, z].map((fz, i) => piece(`frame-${'ab'[i]}`, slotted(frame, frame, 2 * x + frame, 'x'), [0, boxY, fz], 'frame')),
    ...[-x, x].map((fx, i) => piece(`frame-${'cd'[i]}`, slotted(frame, frame, 2 * z - frame, 'z'), [fx, boxY, 0], 'frame')),
    piece('junction', box([0.09, 0.034, 0.05], 0.003), [x - 0.11, boxY, z - frame / 2 - 0.025], 'housing'),
    steadyCable(
      'junction-cable',
      [
        [x - 0.155, boxY, z - 0.045],
        [x - 0.19, boxY - 0.004, z - 0.045],
        [x - 0.2, (boxY + floor) / 2, z - 0.05],
        [x - 0.22, floor + 0.0055, z - 0.09],
      ],
      0.004,
    ),
    ...tagPlate('front', view.name, [0, boxY, z + frame / 2], FACING.front, length * 0.5),
  ];
}

export const STATIONS: ModelFamily = {
  'stacker-crane': carriage,
  'stacker-mast': mast,
  'stacker-rack': rack,
  'layer-palletizer': palletizerHead,
  'manipulator-frame': palletizerRails,
  'manipulator-beam': palletizerColumn,
  'layer-pusher': palletizerPusher,
  'layer-plate': palletizerPlate,
  'machining-centre': machiningCentre,
  'machining-door': machiningDoor,
};
