/**
 * Stations (plan-vis C6, upgraded for C9 S3-05, S3-06 & S3-07): the stacker crane with its mast and high-bay rack, the layer
 * palletizer (skipping duplicate portals emitted by pick-place/gantry), and the CNC machining centre with its doors.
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
  // C10: the frames that hold the aisle: a line of posts this far across the aisle from the mast's line (past the carriage and
  // the mast head), and an end frame this far beyond each end of the crane's rail (past the aisle drive and the hoist drive).
  aisleFrame: { across: 0.2, beyond: 0.15 }, // C10: the rack's floor bed under the crane's rail, tied to the rack's front uprights
  mastColumnX: 0.19,
  carriage: { width: 0.38, bedHeight: 0.026, sideWidth: 0.08, sideHeight: 0.28, depth: 0.22 },
  fork: { width: 0.05, thickness: 0.04, length: 0.6, offset: 0.055 }, // the fork plate of the core: 0.16 wide, 0.6 long, 0.04 thick
  slide: { width: 0.1, thickness: 0.024 },
} as const;
const FORK_DEFAULT_STROKE = 0.8;
const DEFAULTS = { columns: 4, bayPitchM: 1, forkStrokeM: FORK_DEFAULT_STROKE };

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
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
  const aisleZ = -(setting(context, 'forkStrokeM') + rail.length / 2 + 0.025);
  const centreX = (bay * (cols + 1)) / 2;
  const [x0, x1] = [-aisleMargin - centreX, cols * bay + aisleMargin - centreX];
  const sideZ = aisleZ - aisleFrame.across;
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
      out.push(diagBrace(`brace-back-${i}-${s}`, [xa, ya, back], [xb, yb, back], 0.024, 'frame', 'xy'));
    }
  }
  return out;
};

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

/** The lifting carriage wrapping the twin mast columns, its guide rollers, fork drive, and telescopic forks. */
const carriage: ModelBuilder = (view, context) => {
  const { carriage: car, fork, slide, mastColumnX } = STACKER;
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
/** The runs a chain is made of: any number of links up to 63 is a sum of these, so a stroke shows and hides and makes nothing new. */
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
  const most = Math.floor((flat - spare) / link + 1e-6);
  const run = (name: string, from: number, y: number): Piece[] => {
    const links = Math.floor((turn - from) / link + 1e-6);
    let at = from;
    return RUNS.flatMap((n, i) => {
      if (n > most) return [];
      const shown = (links & n) !== 0;
      const p = piece(`${id}-${name}-${n}`, RUN_SHAPES[i]!, [at + (n * link) / 2, y, 0], 'collar', shown);
      if (shown) at += n * link;
      return [p];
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
    finger: 0.04,
    slot: 0.064,
    arm: { width: 0.03, thick: 0.014, bar: 0.02, reach: 0.2 },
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
/** The strips that a plate is made of, between the slots for those fingers: the middle and the width of each. */
function strips(width: number): (readonly [number, number])[] {
  const { slot } = PALLETIZER.clamp;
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
        [valve[0] + 0.035, valve[1], valve[2]],
        [valve[0] + 0.07, valve[1], valve[2] + 0.02],
        [legX, y - 0.09, outer],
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
  const { stroke, radius, gap, finger, arm } = clamp;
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
  const x = -side * Math.min(0.13, w / 4);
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
} as const;

/** The signal role of a stack light lamp, lit or not. */
const lamp = (colour: 'green' | 'amber' | 'red', on: boolean): Role =>
  `signal${colour[0]!.toUpperCase()}${colour.slice(1)}${on ? '' : 'Off'}` as Role;

/**
 * The enclosed CNC machining centre: grounded base cabinet on levelling feet, coolant-tray plinth, painted enclosure panels with a
 * darker housing stepped crown, framed front viewing window, spindle head + chuck + tool over a ribbed clamping table, front-facing
 * operator control console, and a roof 3-colour stack light on a short pole. Door openings remain completely clear.
 */
const machiningCentre: ModelBuilder = (view) => {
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
    piece('plinth-front', box([length, plinth.height, plinth.depth]), [0, lo + plinth.height / 2, front - plinth.depth / 2], 'housing'),
    piece('plinth-back', box([length, plinth.height, plinth.depth]), [0, lo + plinth.height / 2, -front + plinth.depth / 2], 'housing'),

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
  return out;
};

/** The door panel with its glass window and a handle on its +x face; it follows the pose the core moves. */
const machiningDoor: ModelBuilder = (view) => {
  const [t, h, w] = view.pose.size;
  return [
    piece('panel', box(view.pose.size), [0, 0, 0], 'painted'),
    piece('window', box([t + 0.004, h * 0.4, w * 0.6]), [0, h * 0.15, 0], 'glass'),
    piece('handle', box([0.02, h * 0.3, 0.02]), [t / 2 + 0.01, -h * 0.1, w * 0.4], 'steel'),
  ];
};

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
